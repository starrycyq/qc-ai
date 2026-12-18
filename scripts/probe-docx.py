# Word 探查 v2：任意 .docx → 语义契约（段落 + 表格单元格）
# address: {'kind':'paragraph','index':N,'run':R} 或 {'kind':'table','table':T,'row':R,'col':C,'run':R}
import sys, json, os, re
sys.stdout.reconfigure(encoding='utf-8')
from docx import Document

DOCX = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else DOCX.replace('.docx', '.detail.base.json')

doc = Document(DOCX)
slots = []

def add_slot(role, addr, text, font_size, bold):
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

# 段落
for p_idx, para in enumerate(doc.paragraphs):
    text = ''.join(run.text for run in para.runs).strip()
    if not text:
        continue
    addr = None
    font_size = 0
    bold = False
    for r_idx, run in enumerate(para.runs):
        if run.text.strip():
            addr = {'kind': 'paragraph', 'index': p_idx, 'run': r_idx}
            font_size = run.font.size.pt if run.font.size else 0
            bold = bool(run.font.bold)
            break
    if addr is None:
        continue
    style_name = (para.style.name or '').lower()
    is_title = ('heading' in style_name or 'title' in style_name or font_size >= 18)
    role = 'title' if is_title else 'body'
    add_slot(role, addr, text, font_size, bold)

# 表格单元格
for t_idx, table in enumerate(doc.tables):
    for r_idx, row in enumerate(table.rows):
        for c_idx, cell in enumerate(row.cells):
            for p_idx, para in enumerate(cell.paragraphs):
                text = ''.join(run.text for run in para.runs).strip()
                if not text:
                    continue
                addr = None
                font_size = 0
                for r_idx2, run in enumerate(para.runs):
                    if run.text.strip():
                        addr = {'kind': 'table', 'table': t_idx, 'row': r_idx, 'col': c_idx, 'para': p_idx, 'run': r_idx2}
                        font_size = run.font.size.pt if run.font.size else 0
                        break
                if addr is None:
                    continue
                add_slot('body', addr, text, font_size, False)

contract = {
    '$schema': 'docx-template-detail/v1',
    'slug': os.path.basename(DOCX).replace('.docx', ''),
    'name': f'用户上传文档 {os.path.basename(DOCX)}',
    'slide_count': 1,
    'pages': [{'slide_number': 1, 'text_slots': slots}],
}
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(contract, f, ensure_ascii=False, indent=1)
print(f'Word 探查完成: {OUT}')
print(f'  {len(slots)} 个文字位（段落 + 表格）')
