# Excel 探查 v2：任意 .xlsx → 语义契约（单元格=槽，读字号/表头样式/合并单元格）
import sys, json, os, re
sys.stdout.reconfigure(encoding='utf-8')
from openpyxl import load_workbook

XLSX = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else XLSX.replace('.xlsx', '.detail.base.json')

wb = load_workbook(XLSX, data_only=True)
slots = []

def cell_font_size(cell):
    """读单元格字号（openpyxl cell.font.size）"""
    try:
        sz = cell.font.size
        return float(sz) if sz else 0
    except Exception:
        return 0

def in_merged_range(cell, merged_ranges):
    """单元格是否在合并区域内（合并区域=视觉容器，文字位属于合并区域）"""
    for mr in merged_ranges:
        if (cell.row >= mr.min_row and cell.row <= mr.max_row and
                cell.column >= mr.min_col and cell.column <= mr.max_col):
            return True
    return False

for s_idx, sheet in enumerate(wb.worksheets):
    merged = list(sheet.merged_cells.ranges)
    for row in sheet.iter_rows():
        for cell in row:
            if cell.value is None:
                continue
            text = str(cell.value).strip()
            if not text:
                continue
            # 角色：表头行（第一行）或加粗/大字 → title；合并区域 → title（视觉容器）
            is_header = (cell.row == 1)
            font_size = cell_font_size(cell)
            is_bold = bool(cell.font.bold)
            is_merged = in_merged_range(cell, merged)
            is_decor = bool(re.match(r'^\d{1,2}%?$|^\d{1,2}$|^%$', text))
            is_title = is_header or is_bold or font_size >= 14 or is_merged
            role = '装饰序号' if (is_decor and len(text) <= 4) else ('title' if is_title else 'body')
            capacity = sum(2 if ord(ch) > 0x2E80 else 1 for ch in text)
            slots.append({
                'slot_id': f'p{len(slots)}',
                'role': role,
                'address': {'kind': 'cell', 'sheet': s_idx, 'row': cell.row - 1, 'col': cell.column - 1},
                'current_text': text,
                'editable': role != '装饰序号',
                'guidance': '装饰序号，保持不改' if role == '装饰序号' else '',
                'font_size_pt': font_size,
                'max_chars': capacity,
                # 合并区域标记（LLM 知道这是视觉容器，改写时保持合并）
                'merged': is_merged,
            })

contract = {
    '$schema': 'xlsx-template-detail/v1',
    'slug': os.path.basename(XLSX).replace('.xlsx', ''),
    'name': f'用户上传文档 {os.path.basename(XLSX)}',
    'slide_count': 1,
    'pages': [{'slide_number': 1, 'text_slots': slots}],
}
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(contract, f, ensure_ascii=False, indent=1)
print(f'Excel 探查完成: {OUT}')
print(f'  {len(slots)} 个文字位')
