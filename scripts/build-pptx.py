# pptx 改写：按契约 address（shape_id/paragraph/run）改 run 文字 → 输出新 pptx
# python-pptx 实现（与 build-docx.py 同构）
import sys, json
sys.stdout.reconfigure(encoding='utf-8')
from pptx import Presentation

template = sys.argv[1]
edits_path = sys.argv[2]
out_path = sys.argv[3]
contract_path = sys.argv[4] if len(sys.argv) > 4 else None

edits = json.load(open(edits_path, encoding='utf-8'))
contract = json.load(open(contract_path, encoding='utf-8')) if contract_path else None

# slot_id → address 映射
addr_map = {}
if contract:
    for p in contract['pages']:
        for s in p['text_slots']:
            addr_map[s['slot_id']] = s['address']

prs = Presentation(template)
replaced = 0
for e in edits.get('edits', []):
    slot_id = e['slot_id']
    new_text = e['new_text']
    addr = addr_map.get(slot_id)
    if not addr:
        print(f'WARN: slot {slot_id} 不在契约')
        continue
    shape_id = addr['shape_id']
    para_idx = addr['paragraph']
    run_idx = addr.get('run', 0)
    # 找形状（按 shape_id）
    shape = None
    for s in prs.slides:
        for sh in s.shapes:
            if sh.shape_id == shape_id:
                shape = sh
                break
        if shape:
            break
    if shape is None or not shape.has_text_frame:
        print(f'WARN: shape {shape_id} 未找到或无文字')
        continue
    para = shape.text_frame.paragraphs[para_idx]
    if run_idx >= len(para.runs):
        print(f'WARN: run {run_idx} 越界（shape {shape_id}）')
        continue
    # 替换首个非空 run，清空同段其余 run（保持首 run 样式）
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
    print(f'OK shape{shape_id}: -> {new_text[:30]}')

prs.save(out_path)
print(f'Saved {out_path} with {replaced} edits')
