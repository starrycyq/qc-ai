# PDF 改写：按契约 address（page/block/line）替换文本块 → 输出新 pdf
# pymupdf redaction 方式：删除原文本，在同位置插入新文本
import sys, json
sys.stdout.reconfigure(encoding='utf-8')
import fitz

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

doc = fitz.open(template)
replaced = 0
for e in edits.get('edits', []):
    slot_id = e['slot_id']
    new_text = e['new_text']
    addr = addr_map.get(slot_id)
    if not addr:
        print(f'WARN: slot {slot_id} 不在契约')
        continue
    page_idx = addr['page']
    if page_idx >= len(doc):
        print(f'WARN: page {page_idx} 越界')
        continue
    page = doc[page_idx]
    kind = addr.get('kind', 'text')
    if kind == 'table':
        # 表格单元格：find_tables 定位单元格 → redaction
        try:
            tables = page.find_tables()
            found = False
            for t in tables:
                if r_idx := addr.get('row'):
                    row_cells = t.extract()[addr['row']] if addr['row'] < len(t.extract()) else []
                    for c_idx, cell_text in enumerate(row_cells):
                        if c_idx == addr['col'] and cell_text and str(cell_text).strip() == slot['current_text'][:50]:
                            # 定位到单元格区域（表格 bbox 按行列比例分割）
                            bbox = t.bbox
                            n_rows = len(t.extract())
                            n_cols = len(row_cells)
                            cell_w = (bbox[2] - bbox[0]) / max(n_cols, 1)
                            cell_h = (bbox[3] - bbox[1]) / max(n_rows, 1)
                            rect = fitz.Rect(
                                bbox[0] + addr['col'] * cell_w,
                                bbox[1] + addr['row'] * cell_h,
                                bbox[0] + (addr['col'] + 1) * cell_w,
                                bbox[1] + (addr['row'] + 1) * cell_h,
                            )
                            page.add_redact_annot(rect)
                            page.apply_redactions()
                            page.insert_text((rect.x0, rect.y0 + 8), new_text,
                                         fontsize=10, fontname='china-s', color=(0, 0, 0))
                            found = True
                            break
                if found:
                    break
            if not found:
                print(f'WARN: 表格单元格 {slot_id} 未定位到')
                continue
        except Exception as ex:
            print(f'WARN: 表格改写失败 {slot_id}: {ex}')
            continue
    # 文本块：优先用契约 bbox 坐标精确定位（多文本块同词时 search_for 会定位错）
    slot = None
    for s in (contract['pages'][0]['text_slots'] if contract else []):
        if s['slot_id'] == slot_id:
            slot = s
            break
    if not slot:
        print(f'WARN: 找不到 slot {slot_id} 的原文')
        continue
    bbox = slot['address'].get('bbox')
    if bbox and len(bbox) == 4:
        rect = fitz.Rect(bbox)
    else:
        # 无 bbox：search_for 兜底
        rects = page.search_for(slot['current_text'][:30])
        if not rects:
            print(f'WARN: 原文 "{slot["current_text"][:20]}" 未定位到')
            continue
        rect = rects[0]
    # redaction 删除原文
    page.add_redact_annot(rect)
    page.apply_redactions()
    # 在同位置插入新文本（保持原字号）
    font_size = slot.get('font_size_pt', 11) or 11
    page.insert_text((rect.x0, rect.y0 + font_size * 0.8), new_text,
                     fontsize=font_size, fontname='china-s', color=(0, 0, 0))
    replaced += 1
    print(f'OK {kind} page{page_idx}: -> {new_text[:30]}')

doc.save(out_path)
print(f'Saved {out_path} with {replaced} edits')
