# PDF 探查 v2：任意 .pdf → 语义契约（文本块 + 表格单元格，address 带 kind）
import sys, json, os, re
sys.stdout.reconfigure(encoding='utf-8')
import fitz  # pymupdf

PDF = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else PDF.replace('.pdf', '.detail.base.json')

doc = fitz.open(PDF)
slots = []

def add_slot(role, addr, text, font_size):
    is_decor = bool(re.match(r'^\d{1,2}%?$|^\d{1,2}$|^%$', text))
    if role == '装饰序号' or (is_decor and font_size >= 14):
        role = '装饰序号'
    capacity = sum(2 if ord(ch) > 0x2E80 else 1 for ch in text)
    slots.append({
        'slot_id': f'p{len(slots)}',
        'role': role,
        'address': addr,
        'current_text': text,
        'editable': role != '装饰序号',
        'guidance': '装饰序号，保持不改' if role == '装饰序号' else '',
        'font_size_pt': font_size,
        'max_chars': capacity,
    })

for page_idx in range(len(doc)):
    page = doc[page_idx]
    # 先探表格（记录表格区域，文本块探查时跳过——避免重复）
    table_rects = []
    try:
        for table in page.find_tables():
            table_rects.append(fitz.Rect(table.bbox))
            for r_idx, row in enumerate(table.extract()):
                for c_idx, cell_text in enumerate(row):
                    text = str(cell_text).strip() if cell_text else ''
                    if not text:
                        continue
                    add_slot('body', {'kind': 'table', 'page': page_idx, 'row': r_idx, 'col': c_idx},
                         text, 11)
    except Exception:
        pass
    # 文本块（跳过表格区域内的——表格文字已由表格探查覆盖）
    for block in page.get_text('dict')['blocks']:
        if block.get('type') != 0:
            continue
        block_rect = fitz.Rect(block.get('bbox', (0, 0, 0, 0)))
        if any(block_rect.intersects(tr) for tr in table_rects):
            continue  # 表格区域内的文本块跳过
        for line in block.get('lines', []):
            text = ''.join(span['text'] for span in line.get('spans', [])).strip()
            if not text:
                continue
            font_size = 0
            for span in line.get('spans', []):
                font_size = max(font_size, span.get('size', 0))
            is_title = font_size >= 18
            role = 'title' if is_title else 'body'
            # 坐标精确定位：line bbox（改写时按坐标 redaction，不再 search_for 搜索）
            line_bbox = line.get('bbox', (0, 0, 0, 0))
            add_slot(role, {'kind': 'text', 'page': page_idx, 'block': block.get('number', 0), 'line': len(slots),
                           'bbox': [round(line_bbox[0], 1), round(line_bbox[1], 1), round(line_bbox[2], 1), round(line_bbox[3], 1)]},
                     text, font_size)

contract = {
    '$schema': 'pdf-template-detail/v1',
    'slug': os.path.basename(PDF).replace('.pdf', ''),
    'name': f'用户上传文档 {os.path.basename(PDF)}',
    'slide_count': len(doc),
    'pages': [{'slide_number': 1, 'text_slots': slots}],
}
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(contract, f, ensure_ascii=False, indent=1)
print(f'PDF 探查完成: {OUT}')
print(f'  {len(slots)} 个文字位（文本块 + 表格）')
