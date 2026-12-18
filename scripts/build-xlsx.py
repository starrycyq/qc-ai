# xlsx 改写：按契约 address（sheet/row/col）改单元格 → 输出新 xlsx
import sys, json
sys.stdout.reconfigure(encoding='utf-8')
from openpyxl import load_workbook

template = sys.argv[1]
edits_path = sys.argv[2]
out_path = sys.argv[3]
contract_path = sys.argv[4] if len(sys.argv) > 4 else None

edits = json.load(open(edits_path, encoding='utf-8'))
contract = json.load(open(contract_path, encoding='utf-8')) if contract_path else None

addr_map = {}
if contract:
    for p in contract['pages']:
        for s in p['text_slots']:
            addr_map[s['slot_id']] = s['address']

wb = load_workbook(template)
replaced = 0
for e in edits.get('edits', []):
    slot_id = e['slot_id']
    new_text = e['new_text']
    addr = addr_map.get(slot_id)
    if not addr:
        print(f'WARN: slot {slot_id} 不在契约')
        continue
    if addr['sheet'] >= len(wb.worksheets):
        print(f'WARN: sheet {addr["sheet"]} 越界')
        continue
    ws = wb.worksheets[addr['sheet']]
    # openpyxl 行/列是 1-based，契约存 0-based
    row = addr['row'] + 1
    col = addr['col'] + 1
    try:
        ws.cell(row=row, column=col).value = new_text
    except Exception as ex:
        print(f'WARN: cell ({row},{col}) 写入失败: {ex}')
        continue
    replaced += 1
    print(f'OK sheet{addr["sheet"]} ({row},{col}): -> {new_text[:30]}')

wb.save(out_path)
print(f'Saved {out_path} with {replaced} edits')
