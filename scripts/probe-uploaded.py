# 自动探查：任意 .pptx → 语义契约 detail.base.json
# 启发式角色判定 + 装饰槽识别，输出与 compute_capacity.py / build_pptx.py 兼容的契约
import sys, json, re, os
sys.stdout.reconfigure(encoding='utf-8')
from pptx import Presentation
from pptx.util import Emu

PPTX = sys.argv[1]
OUT = sys.argv[2] if len(sys.argv) > 2 else PPTX.replace('.pptx', '.detail.base.json')

# 装饰性文字：纯序号/百分比（小面积或纯数字）
DECOR_RE = re.compile(r'^\d{1,2}%?$|^\d{1,2}$|^%$')

prs = Presentation(PPTX)
pages = []
for num, slide in enumerate(prs.slides, 1):
    slots = []
    seq = 0
    for shape in slide.shapes:
        if not shape.has_text_frame:
            continue
        # 形状面积（判断是否为小装饰元素）
        try:
            w_in = shape.width / 914400
            h_in = shape.height / 914400
        except Exception:
            w_in = h_in = 1.0
        small = w_in < 1.2 and h_in < 1.2
        for p_idx, para in enumerate(shape.text_frame.paragraphs):
            runs = [(r.text, r.font.size.pt if r.font.size else 0,
                     bool(r.font.bold)) for r in para.runs]
            text = ''.join(r[0] for r in runs).strip()
            if not text:
                continue
            # 找首个非空 run 的地址（run 级精确地址）
            addr = None
            font_pt = 0
            for r_idx, r in enumerate(para.runs):
                if r.text.strip():
                    addr = {'shape_id': shape.shape_id, 'paragraph': p_idx, 'run': r_idx}
                    font_pt = r.font.size.pt if r.font.size else 0
                    break
            if addr is None:
                continue
            # 角色判定
            is_decor = bool(DECOR_RE.match(text)) and (small or font_pt >= 40)
            if font_pt >= 25:
                role = '装饰序号' if is_decor else '大标题'
            elif font_pt >= 15:
                role = '小标题'
            else:
                role = '正文'
            slots.append({
                'slot_id': f's{num}_{seq}',
                'role': role,
                'address': addr,
                'current_text': text,
                'editable': not is_decor,
                'guidance': '装饰序号，保持不改' if is_decor else '',
                'font_size_pt': font_pt,
            })
            seq += 1
    pages.append({'slide_number': num, 'role': 'content', 'text_slots': slots})

contract = {
    '$schema': 'ppt-template-detail/v1',
    'slug': os.path.basename(PPTX).replace('.pptx', ''),
    'name': f'用户上传文档 {os.path.basename(PPTX)}',
    'slide_count': len(pages),
    'slide_size_cm': [round(prs.slide_width / 360000, 2), round(prs.slide_height / 360000, 2)],
    'aspect': '16:9' if abs(prs.slide_width / prs.slide_height - 16 / 9) < 0.05 else 'other',
    'pages': pages,
}
os.makedirs(os.path.dirname(OUT) or '.', exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump(contract, f, ensure_ascii=False, indent=1)
total = sum(len(p['text_slots']) for p in pages)
decor = sum(1 for p in pages for s in p['text_slots'] if not s['editable'])
print(f'探查完成: {OUT}')
print(f'  {len(pages)} 页, {total} 个文字位, {decor} 个装饰位(不可改)')
