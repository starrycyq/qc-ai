# docx 改写 v2：段落 + 表格单元格（按契约 address kind 分发）
import sys, json
sys.stdout.reconfigure(encoding='utf-8')
from docx import Document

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

doc = Document(template)
replaced = 0
for e in edits.get('edits', []):
    slot_id = e['slot_id']
    new_text = e['new_text']
    addr = addr_map.get(slot_id)
    if not addr:
        print(f'WARN: slot {slot_id} 不在契约')
        continue

    kind = addr.get('kind', 'paragraph')
    if kind == 'paragraph':
        paras = doc.paragraphs
        para_idx = addr['index']
        if para_idx >= len(paras):
            print(f'WARN: paragraph {para_idx} 越界')
            continue
        para = paras[para_idx]
        run_idx = addr.get('run', 0)
    else:  # table
        tables = doc.tables
        t_idx = addr['table']
        if t_idx >= len(tables):
            print(f'WARN: table {t_idx} 越界')
            continue
        table = tables[t_idx]
        try:
            row = table.rows[addr['row']]
            cell = row.cells[addr['col']]
            paras = cell.paragraphs
            para_idx = addr.get('para', 0)
        except (IndexError, KeyError):
            print(f'WARN: table cell 越界 ({addr})')
            continue
        para = paras[para_idx] if para_idx < len(paras) else paras[0]
        run_idx = addr.get('run', 0)

    if run_idx >= len(para.runs):
        print(f'WARN: run {run_idx} 越界（{kind} {addr.get("index", addr.get("row"))}）')
        continue

    # 替换首个非空 run 的文字，清空同段其余 run（保持首 run 样式）
    first_filled = False
    for r in para.runs:
        if r.text.strip() and not first_filled:
            r.text = new_text
            first_filled = True
        elif r.text.strip() and first_filled:
            r.text = ''
    if not first_filled:
        para.runs[0].text = new_text
    replaced += 1
    print(f'OK {kind}: -> {new_text[:30]}')

doc.save(out_path)
print(f'Saved {out_path} with {replaced} edits')
