# 文档存储与版本管理（doc-store）
# 三个不变量：原件只读 / 版本只追加 / LLM 永远知道自己在第几版
# 用法：
#   python doc-store.py store <上传文件> [doc-id]      上传 → 原件 + v1 + 契约
#   python doc-store.py rewrite <doc-id> <简报文件>   状态感知改写 → 新版本
#   python doc-store.py rollback <doc-id> <版本号>    回滚（旧版内容成为新当前版）
#   python doc-store.py versions <doc-id>             查看版本链
import sys, os, json, re, time, subprocess, urllib.request
sys.stdout.reconfigure(encoding='utf-8')

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'user-docs')
SCRIPT_DIR = os.path.dirname(os.path.abspath(__file__))
PROBE_PPTX = os.path.join(SCRIPT_DIR, 'probe-uploaded.py')
PROBE_DOCX = os.path.join(SCRIPT_DIR, 'probe-docx.py')
PROBE_XLSX = os.path.join(SCRIPT_DIR, 'probe-xlsx.py')
PROBE_PDF = os.path.join(SCRIPT_DIR, 'probe-pdf.py')
BUILD_PPTX = os.path.join(SCRIPT_DIR, 'build-pptx.py')
BUILD_DOCX = os.path.join(SCRIPT_DIR, 'build-docx.py')
BUILD_XLSX = os.path.join(SCRIPT_DIR, 'build-xlsx.py')
BUILD_PDF = os.path.join(SCRIPT_DIR, 'build-pdf.py')

def probe_contract(doc_path, out_json):
    """按扩展名分发探查：pptx/docx/xlsx/pdf"""
    ext = doc_path.lower().rsplit('.', 1)[-1]
    if ext == 'docx':
        subprocess.run(['python', PROBE_DOCX, doc_path, out_json],
                       capture_output=True, check=True)
    elif ext == 'xlsx':
        subprocess.run(['python', PROBE_XLSX, doc_path, out_json],
                       capture_output=True, check=True)
    elif ext == 'pdf':
        subprocess.run(['python', PROBE_PDF, doc_path, out_json],
                       capture_output=True, check=True)
    else:
        subprocess.run(['python', PROBE_PPTX, doc_path, out_json],
                       capture_output=True, check=True)
    return json.load(open(out_json, encoding='utf-8'))

def doc_dir(doc_id):
    return os.path.join(ROOT, doc_id)

def load_meta(doc_id):
    with open(os.path.join(doc_dir(doc_id), 'meta.json'), encoding='utf-8') as f:
        return json.load(f)

def save_meta(doc_id, meta):
    with open(os.path.join(doc_dir(doc_id), 'meta.json'), 'w', encoding='utf-8') as f:
        json.dump(meta, f, ensure_ascii=False, indent=1)

def llm_config():
    """LLM 配置：优先 PPT_LLM 环境变量，没设则读 qc-ai 的 data/config.json（统一配置源）"""
    base = os.environ.get('PPT_LLM_BASE_URL')
    key = os.environ.get('PPT_LLM_API_KEY')
    model = os.environ.get('PPT_LLM_MODEL', 'agnes-3.0-flash')
    if base and key:
        return base, key, model
    # 多路径查找 config.json：QC_DATA_DIR → resources/data → 脚本相对路径
    cfg_candidates = []
    qc_data_dir = os.environ.get('QC_DATA_DIR', '')
    if qc_data_dir:
        cfg_candidates.append(os.path.join(qc_data_dir, 'data', 'config.json'))
    # resources/data（打包版：__file__ 在 resources/scripts/ 下）
    script_dir = os.path.dirname(os.path.abspath(__file__))
    cfg_candidates.append(os.path.join(os.path.dirname(script_dir), 'data', 'config.json'))
    # cwd/data（开发模式）
    cfg_candidates.append(os.path.join(os.getcwd(), 'data', 'config.json'))
    for cfg_path in cfg_candidates:
        if os.path.exists(cfg_path):
            try:
                cfg = json.load(open(cfg_path, encoding='utf-8'))
                base = base or cfg.get('baseUrl') or cfg.get('base_url') or ''
                key = key or cfg.get('apiKey') or cfg.get('api_key') or ''
                model = model or cfg.get('model') or 'agnes-3.0-flash'
                if base and key:
                    return base, key, model
            except Exception:
                pass
    return base, key, model  # 可能都空，调用方会报错

def call_llm(system_prompt, user_prompt):
    base, key, model = llm_config()
    if not key:
        raise RuntimeError('LLM 配置缺失：设 PPT_LLM_API_KEY 环境变量，或在 data/config.json 配置 apiKey')
    payload = json.dumps({'model': model,
        'messages': [{'role': 'system', 'content': system_prompt},
                     {'role': 'user', 'content': user_prompt}],
        'temperature': 0.3}).encode()
    # 显式代理检测：有系统代理走代理，无代理直连
    _proxies = urllib.request.getproxies()
    if _proxies:
        urllib.request.install_opener(urllib.request.build_opener(urllib.request.ProxyHandler(_proxies)))
    # 429 容量限流退避重试（模型访问量过大是常见瞬时状态）
    import time as _time
    last_err = None
    for attempt in range(4):
        req = urllib.request.Request(f'{base}/chat/completions', data=payload,
            headers={'Authorization': f'Bearer {key}', 'Content-Type': 'application/json'})
        try:
            with urllib.request.urlopen(req, timeout=300) as r:
                content = json.loads(r.read().decode())['choices'][0]['message']['content']
            return json.loads(re.search(r'\{[\s\S]*\}', content).group(0))
        except urllib.error.HTTPError as e:
            last_err = e
            if e.code == 429 and attempt < 3:
                delay = 2 ** attempt  # 1s, 2s, 4s
                print(f'LLM 429 限流，{delay}s 后重试 ({attempt + 1}/3)...')
                _time.sleep(delay)
                continue
            body = e.read().decode()[:200]
            raise RuntimeError(f'LLM 调用失败 {e.code}: {body}')
    raise RuntimeError(f'LLM 重试耗尽: {last_err}')

def memory_path():
    # 优先 QC_DATA_DIR（与 decision agent 一致），回退 __file__ 相对路径
    qc_data_dir = os.environ.get('QC_DATA_DIR', '')
    if qc_data_dir:
        return os.path.join(qc_data_dir, 'data', 'task_memory.json')
    project_root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(project_root, 'data', 'task_memory.json')

def register_in_memory(doc_id, name, description):
    """注册进长期记忆（MemoryAgent 的 file_registry）——跨会话可检索
    名字保留首次注册的（改写后不覆盖成"文档 vN"，指代才稳定）"""
    mp = memory_path()
    registry = []
    if os.path.exists(mp):
        try:
            registry = json.load(open(mp, encoding='utf-8')).get('file_registry', [])
        except Exception:
            registry = []
    entry = next((r for r in registry if r.get('doc_id') == doc_id), None)
    if entry:
        # 只更新描述，名字保持首次注册
        entry['description'] = description
        entry['type'] = entry.get('type', 'pptx')
    else:
        entry = {'doc_id': doc_id, 'name': name, 'description': description,
                 'path': f'user-docs/{doc_id}', 'created_at': time.strftime('%Y-%m-%d %H:%M:%S'),
                 'type': 'pptx'}
        registry.append(entry)
    os.makedirs(os.path.dirname(mp), exist_ok=True)
    with open(mp, 'w', encoding='utf-8') as f:
        json.dump({'summaries': [], 'user_preferences': {}, 'file_registry': registry}, f, ensure_ascii=False, indent=1)

def cmd_remember(doc_id, fact):
    """用户说「记住 xx」→ 事实写进长期记忆（跨会话可检索）
    不依赖文档 meta（记住的事实可能先于文档存在）"""
    mp = memory_path()
    mem = {'summaries': [], 'user_preferences': {}, 'file_registry': []}
    if os.path.exists(mp):
        try:
            mem = json.load(open(mp, encoding='utf-8'))
        except Exception:
            pass
    entry = {
        'task_id': f'remember-{int(time.time())}',
        'time': time.strftime('%Y-%m-%d %H:%M:%S'),
        'intent': '记住',
        'description': fact,
        'files_created': [f'user-docs/{doc_id}'],
        'key_facts': [fact],
        'tags': ['记住', doc_id],
    }
    mem.setdefault('summaries', []).append(entry)
    # 控制长度：保留最近 50 条
    if len(mem['summaries']) > 50:
        mem['summaries'] = mem['summaries'][-50:]
    os.makedirs(os.path.dirname(mp), exist_ok=True)
    with open(mp, 'w', encoding='utf-8') as f:
        json.dump(mem, f, ensure_ascii=False, indent=1)
    print(f'已记住: {fact}')

def cmd_state(doc_id):
    """输出文档状态文本（版本链 + 当前版 diff）——给上层组装记忆用"""
    meta = load_meta(doc_id)
    d = doc_dir(doc_id)
    lines = [f'文档 {doc_id}，当前版本 v{meta["current_version"]}（{meta["created"]}）']
    for v in meta['versions']:
        tag = ' ←当前' if v['version'] == meta['current_version'] else ''
        lines.append(f"  v{v['version']}: {v['note']}{tag}")
    cur = meta['versions'][-1]
    if cur['edits']:
        lines.append('最近一次改动：')
        for e in cur['edits']:
            lines.append(f"  slide{e['slide']}/{e['slot_id']} → 「{e['new_text'][:30]}」")
    print('\n'.join(lines))

# ---------- 命令 ----------

def cmd_store(src, doc_id=None):
    doc_id = doc_id or f'doc-{int(time.time())}'
    d = doc_dir(doc_id)
    os.makedirs(d, exist_ok=True)
    ext = 'pptx'
    lower = src.lower()
    if lower.endswith('.docx'):
        ext = 'docx'
    elif lower.endswith('.xlsx'):
        ext = 'xlsx'
    elif lower.endswith('.pdf'):
        ext = 'pdf'
    original = os.path.join(d, f'original.{ext}')
    import shutil
    shutil.copy(src, original)  # 原件：只读不可变
    contract_path = os.path.join(d, 'contract.json')
    contract = probe_contract(original, contract_path)
    v1 = os.path.join(d, 'versions', f'v1.{ext}')
    os.makedirs(os.path.dirname(v1), exist_ok=True)
    shutil.copy(original, v1)  # v1 = 原件快照
    meta = {
        'doc_id': doc_id, 'created': time.strftime('%Y-%m-%d %H:%M:%S'),
        'current_version': 1, 'source_name': os.path.basename(src),
        'versions': [{'version': 1, 'file': f'v1.{ext}', 'time': time.strftime('%Y-%m-%d %H:%M:%S'),
                      'note': '初始版本（原件）', 'edits': []}],
    }
    save_meta(doc_id, meta)
    register_in_memory(doc_id, os.path.basename(src), f'用户上传文档，{sum(len(p["text_slots"]) for p in contract["pages"])} 个文字位')
    print(f'已留存: {d}')
    print(f'  原件 original.{ext}（只读）+ v1 + 契约（{sum(len(p["text_slots"]) for p in contract["pages"])} 槽）')
    return doc_id

def cmd_rewrite(doc_id, brief_file, memory_ctx_file=None):
    meta = load_meta(doc_id)
    d = doc_dir(doc_id)
    brief = open(brief_file, encoding='utf-8').read()
    contract = json.load(open(os.path.join(d, 'contract.json'), encoding='utf-8'))
    cur_v = meta['current_version']
    cur = meta['versions'][-1]

    # ---- 状态上下文：当前版 + 与上一版的 diff ----
    state_ctx = ''
    if cur_v == 1:
        state_ctx = f'\n\n这是初始版本 v{cur_v}（原件），还没有任何改动。'
    elif cur['edits']:
        diff_lines = []
        for e in cur['edits']:
            slot = next((s for p in contract['pages'] for s in p['text_slots']
                        if s['slot_id'] == e['slot_id']), None)
            old = slot['current_text'][:20] if slot else '?'
            diff_lines.append(f"  slide{e['slide']}/{e['slot_id']}: 「{old}」→「{e['new_text'][:24]}」")
        state_ctx = f'\n\n上一版（v{cur_v}）相对再上一版的改动：\n' + '\n'.join(diff_lines)
    else:
        m = re.match(r'回滚到 v(\d+)', cur['note'])
        target = f'v{m.group(1)}' if m else cur['note']
        state_ctx = f'\n\n当前版本 v{cur_v} 是回滚快照（内容来自 {target}），基于它继续改写。'

    # ---- 三层记忆组装：长期记忆（检索命中）+ 文档状态（版本链/diff）----
    memory_ctx = ''
    if memory_ctx_file and os.path.exists(memory_ctx_file):
        memory_ctx = open(memory_ctx_file, encoding='utf-8').read().strip()

    system_prompt = f"""你是 PPT 定向改写专家。根据契约 detail.json 生成 edits.json。
当前文档版本：v{cur_v}。{state_ctx}
{memory_ctx}
规则：
1. 只输出 JSON：{{"edits": [{{"slide": N, "slot_id": "...", "new_text": "..."}}]}}
2. 只能编辑 editable=true 的 slot；editable=false 绝对不动
3. 只改简报要求的内容，其余保持原文
4. 遵守 max_chars 容量上限"""

    user_prompt = f"""契约 detail.json（JSON）：
{json.dumps(contract, ensure_ascii=False)}

用户简报：
{brief}

请生成 edits.json（只输出 JSON 本身）。"""

    edits = call_llm(system_prompt, user_prompt)

    # 静默 no-op 防护：用户要求改动但 LLM 产出 0 编辑 → 友好提示，绝不静默建版本
    if not edits.get('edits'):
        print('没有产生改动——文档可能已经是目标状态（内容无需变化）')
        print('如果是要改别的位置，请说得更具体（如"把正文第一句改成XX"）')
        sys.exit(2)  # 退出码 2：no-op（区别于其他错误的 1）

    # 校验
    valid = {}
    for page in contract['pages']:
        for s in page['text_slots']:
            valid[(page['slide_number'], s['slot_id'])] = s.get('editable', True)
    bad = [f"{e['slide']}/{e['slot_id']}" for e in edits['edits']
           if (e['slide'], e['slot_id']) not in valid or not valid[(e['slide'], e['slot_id'])]]
    if bad:
        print(f'校验失败: {bad}')
        sys.exit(1)

    # 新版本追加（旧版本不动）
    new_v = cur_v + 1
    ext = 'pptx'
    lower = meta.get('source_name', '').lower()
    if lower.endswith('.docx'):
        ext = 'docx'
    elif lower.endswith('.xlsx'):
        ext = 'xlsx'
    elif lower.endswith('.pdf'):
        ext = 'pdf'
    new_file = os.path.join(d, 'versions', f'v{new_v}.{ext}')
    edits_json = os.path.join(d, f'edits-v{new_v}.json')
    with open(edits_json, 'w', encoding='utf-8') as f:
        json.dump(edits, f, ensure_ascii=False)
    if ext == 'docx':
        r = subprocess.run(['python', BUILD_DOCX,
            os.path.join(d, 'versions', f'v{cur_v}.{ext}'),
            edits_json, new_file, os.path.join(d, 'contract.json')],
            capture_output=True, text=True, encoding='utf-8')
    elif ext == 'xlsx':
        r = subprocess.run(['python', BUILD_XLSX,
            os.path.join(d, 'versions', f'v{cur_v}.{ext}'),
            edits_json, new_file, os.path.join(d, 'contract.json')],
            capture_output=True, text=True, encoding='utf-8')
    elif ext == 'pdf':
        r = subprocess.run(['python', BUILD_PDF,
            os.path.join(d, 'versions', f'v{cur_v}.{ext}'),
            edits_json, new_file, os.path.join(d, 'contract.json')],
            capture_output=True, text=True, encoding='utf-8')
    else:
        r = subprocess.run(['python', BUILD_PPTX, os.path.join(d, 'versions', f'v{cur_v}.{ext}'),
            edits_json, new_file, os.path.join(d, 'contract.json')],
            capture_output=True, text=True, encoding='utf-8')
    if r.returncode != 0:
        print(f'构建失败: {(r.stderr or r.stdout)[-300:]}')
        sys.exit(1)
    if not os.path.exists(new_file):
        print(f'构建后文件不存在: {new_file}')
        sys.exit(1)
    warns = [l for l in r.stdout.splitlines() if '偏长' in l or 'WARN' in l or '越界' in l]
    meta['versions'].append({'version': new_v, 'file': f'v{new_v}.pptx',
        'time': time.strftime('%Y-%m-%d %H:%M:%S'), 'note': brief.split('\n')[0][:30],
        'edits': edits['edits']})
    # 刷新契约：改写过的槽位 current_text 更新为新值（否则 LLM 看到的是 v1 旧值，语义混乱）
    for e in edits['edits']:
        for p in contract['pages']:
            for s in p['text_slots']:
                if s['slot_id'] == e['slot_id']:
                    s['current_text'] = e['new_text']
    with open(os.path.join(d, 'contract.json'), 'w', encoding='utf-8') as f:
        json.dump(contract, f, ensure_ascii=False, indent=1)

    meta['current_version'] = new_v
    save_meta(doc_id, meta)
    register_in_memory(doc_id, f'文档 v{new_v}', f'{brief.split(chr(10))[0][:30]}（v{new_v}）')
    print(f'v{new_v} 已生成（{len(edits["edits"])} 处改写，出框提示 {len(warns)} 条）')
    for w in warns[:2]:
        print(' ', w[:90])
    return new_v

def cmd_rollback(doc_id, to_v):
    meta = load_meta(doc_id)
    d = doc_dir(doc_id)
    v = int(to_v)
    if not any(x['version'] == v for x in meta['versions']):
        print(f'版本 v{v} 不存在')
        sys.exit(1)
    # 回滚 = 旧版内容成为新的当前版（追加为新版本，不覆盖历史）
    new_v = meta['current_version'] + 1
    ext = 'pptx'
    lower = meta.get('source_name', '').lower()
    if lower.endswith('.docx'):
        ext = 'docx'
    elif lower.endswith('.xlsx'):
        ext = 'xlsx'
    elif lower.endswith('.pdf'):
        ext = 'pdf'
    import shutil
    new_file = os.path.join(d, 'versions', f'v{new_v}.{ext}')
    shutil.copy(os.path.join(d, 'versions', f'v{v}.{ext}'), new_file)
    meta['versions'].append({'version': new_v, 'file': f'v{new_v}.{ext}',
        'time': time.strftime('%Y-%m-%d %H:%M:%S'),
        'note': f'回滚到 v{v}', 'edits': []})
    meta['current_version'] = new_v
    save_meta(doc_id, meta)
    print(f'已回滚: v{new_v} = v{v} 的内容（v{v} 及之前版本全部保留）')

def cmd_save_template(doc_id, name):
    """标记留存文档为模板候选：留存文档本身即模板（契约已在 doc 目录）"""
    meta = load_meta(doc_id)
    d = doc_dir(doc_id)
    cur = meta['versions'][-1]
    ext = (meta.get('source_name', '') or 'doc').lower().rsplit('.', 1)[-1]
    contract_path = os.path.join(d, 'contract.json')
    n_slots = 0
    if os.path.exists(contract_path):
        contract = json.load(open(contract_path, encoding='utf-8'))
        n_slots = sum(len(p['text_slots']) for p in contract['pages'])
    print(f'留存文档 {doc_id}（{name}）已标记为模板候选')
    print(f'  当前 v{cur["version"]} / {ext} / {n_slots} 槽——ppt_generate 可基于它生成')

def cmd_versions(doc_id):
    meta = load_meta(doc_id)
    print(f'文档 {doc_id}，当前版本 v{meta["current_version"]}')
    for v in meta['versions']:
        print(f"  v{v['version']}: {v['time']} | {v['note']}")

if __name__ == '__main__':
    try:
        cmd = sys.argv[1]
        if cmd == 'store':
            cmd_store(sys.argv[2], sys.argv[3] if len(sys.argv) > 3 else None)
        elif cmd == 'rewrite':
            cmd_rewrite(sys.argv[2], sys.argv[3],
                      sys.argv[4] if len(sys.argv) > 4 else None)
        elif cmd == 'rollback':
            cmd_rollback(sys.argv[2], sys.argv[3])
        elif cmd == 'save-template':
            cmd_save_template(sys.argv[2], sys.argv[3])
        elif cmd == 'state':
            cmd_state(sys.argv[2])
        elif cmd == 'remember':
            cmd_remember(sys.argv[2], sys.argv[3])
        elif cmd == 'versions':
            cmd_versions(sys.argv[2])
        else:
            print(f'未知命令: {cmd}')
            sys.exit(1)
    except Exception as e:
        # 任何失败必须显式报错，绝不静默
        import traceback
        print(f'失败: {type(e).__name__}: {e}')
        traceback.print_exc()
        sys.exit(1)
