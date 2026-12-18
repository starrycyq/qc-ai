/**
 * 快捷指令模板
 */
import { ref, computed } from 'vue';

export type QuickType = 'excel' | 'ppt' | 'pdf' | 'analyze' | 'search' | 'modify'
    | 'xiaohongshu' | 'wechat' | 'douyin' | 'news' | 'image';

interface Template {
    type: QuickType;
    title: string;
    placeholder: string;
    defaultFileName: string;
    icon: 'grid' | 'presentation' | 'doc' | 'chart' | 'search' | 'edit';
    isContent?: boolean;
    isImage?: boolean;
}

export const QUICK_TEMPLATES: Template[] = [
    { type: 'excel', title: 'Excel 报表', placeholder: '如：销售报表、员工名单、数据汇总', defaultFileName: 'report.xlsx', icon: 'grid' },
    { type: 'ppt', title: 'PPT 演示', placeholder: '如：产品介绍、项目汇报、培训课件', defaultFileName: 'presentation.pptx', icon: 'presentation' },
    { type: 'pdf', title: 'PDF 文档', placeholder: '如：合同、报告、说明书', defaultFileName: 'document.pdf', icon: 'doc' },
    { type: 'analyze', title: '数据分析', placeholder: '如：分析销售趋势、统计用户数据', defaultFileName: '', icon: 'chart' },
    { type: 'search', title: '搜索文件', placeholder: '如：查找所有 Excel 文件', defaultFileName: '', icon: 'search' },
    { type: 'modify', title: '修改文件', placeholder: '如：修改报表中的数据', defaultFileName: '', icon: 'edit' },
    { type: 'image', title: '生成图片', placeholder: '如：一只小猫，赛博朋克风', defaultFileName: '', icon: 'edit', isImage: true },
    { type: 'xiaohongshu', title: '小红书', placeholder: '如：iPhone16、平价精华、通勤包包', defaultFileName: '', icon: 'edit', isContent: true },
    { type: 'wechat', title: '公众号', placeholder: '如：职场成长、副业赚钱、时间管理', defaultFileName: '', icon: 'doc', isContent: true },
    { type: 'douyin', title: '抖音', placeholder: '如：AI科普、美食探店、生活妙招', defaultFileName: '', icon: 'presentation', isContent: true },
    { type: 'news', title: '资讯', placeholder: '如：科技、财经、人工智能', defaultFileName: '', icon: 'chart', isContent: true },
];

const TEMPLATE_MAP: Record<QuickType, Template> = QUICK_TEMPLATES.reduce(
    (acc, t) => ({ ...acc, [t.type]: t }),
    {} as Record<QuickType, Template>,
);

const visible = ref(false);
const currentType = ref<QuickType | null>(null);
const fileName = ref('');
const description = ref('');
const requirements = ref('');

function show(type: QuickType) {
    const tmpl = TEMPLATE_MAP[type];
    currentType.value = type;
    fileName.value = tmpl.defaultFileName;
    description.value = '';
    requirements.value = '';
    visible.value = true;
}

function hide() {
    visible.value = false;
    currentType.value = null;
}

function buildXiaohongshuPrompt(product: string, style: string): string {
    return `【系统角色】
你是资深小红书内容创作者，擅长写出爆款种草笔记。
你的笔记风格：真实、有温度、不说教、像朋友分享。
你精通：吸引眼球的标题、走心的文案、精准的标签。

【任务】
请为产品/主题「${product}」创作一篇小红书种草笔记${style ? `，风格：${style}` : ''}

【输出格式】
请严格按照以下格式输出，每个字段用XML标签包裹：

<标题> [必需] - 吸引点击的标题，带表情符号，20字以内
</标题>

<正文> [必需] - 种草笔记正文，300-500字，多用表情符号
</正文>

<亮点> [必需] - 产品核心亮点，3-5个，用换行分隔
</亮点>

<标签> [必需] - 话题标签，格式 #标签名，5-8个
</标签>

<互动> [必需] - 结尾互动引导语，引导评论点赞
</互动>

【约束】
- 标题必须有吸引力，带1-2个表情符号
- 正文要像朋友聊天，不要广告腔
- 亮点要具体，不要空洞
- 标签要覆盖热门话题

【请按要求输出】`;
}

function buildWechatPrompt(topic: string, tone: string): string {
    return `【系统角色】
你是资深公众号主笔，擅长写出10w+爆款文章。
你的风格：观点鲜明、逻辑清晰、有深度有温度。
你精通：爆款标题、引人入胜的开头、引发共鸣的内容。

【任务】
请为主题「${topic}」创作一篇公众号文章${tone ? `，风格：${tone}` : ''}

【输出格式】
请严格按照以下格式输出，每个字段用XML标签包裹：

<爆款标题> [必需] - 吸引点击的标题，20字以内
</爆款标题>

<摘要> [必需] - 文章摘要，50字以内，概括核心价值
</摘要>

<开头> [必需] - 开头引入，100字以内，吸引读者
</开头>

<正文> [必需] - 文章正文，1500-2000字，分小标题
</正文>

<结尾> [必需] - 结尾升华，100字左右，引导关注
</结尾>

<金句> [必需] - 文章金句，2-3句，适合做海报
</金句>

【约束】
- 开头3秒内要抓住读者
- 小标题要有吸引力
- 段落简短，每段不超过4行
- 金句要能引发共鸣和转发

【请按要求输出】`;
}

function buildDouyinPrompt(topic: string, style: string): string {
    return `【系统角色】
你是资深短视频编导，擅长创作爆款抖音内容。
你的风格：节奏紧凑、金句频出、引导互动。
你精通：3秒吸引法则、情绪调动、话题引爆。

【任务】
请为主题「${topic}」创作一个60秒抖音脚本${style ? `，风格：${style}` : ''}

【输出格式】
请严格按照以下格式输出，每个字段用XML标签包裹：

<标题> [必需] - 视频标题，吸引点击，15字以内
</标题>

<分镜> [必需] - 分镜脚本，包含镜头、画面、时长
</分镜>

<台词> [必需] - 完整台词，口语化，带时间标注
</台词>

<BGM> [必需] - 背景音乐推荐，3首，含推荐理由
</BGM>

<封面文案> [必需] - 封面文字，吸引眼球，10字以内
</封面文案>

<话题标签> [必需] - 热门话题标签，5个
</话题标签>

<互动引导> [必需] - 评论区引导语
</互动引导>

【约束】
- 开头3秒必须抓住注意力
- 台词要口语化，像聊天
- 结尾要有明确的互动引导
- BGM要符合视频调性

【请按要求输出】`;
}

function buildNewsPrompt(topic: string, _style: string): string {
    const today = new Date().toLocaleDateString('zh-CN');
    return `【系统角色】
你是专业资讯编辑，擅长快速提炼新闻要点。
你的风格：简洁、准确、有价值。
你精通：信息筛选、要点提炼、价值判断。

【任务】
请整理${today}「${topic}」领域的重要资讯

【输出格式】
请严格按照以下格式输出，每个字段用XML标签包裹：

<头条> [必需] - 最重要的一条资讯，50字
</头条>

<资讯列表> [必需] - 3-5条资讯，每条30字含标题和要点
</资讯列表>

<深度解读> [必需] - 一条深度解读，200字
</深度解读>

<趋势分析> [必需] - 行业趋势简析，100字
</趋势分析>

【约束】
- 资讯要准确可靠
- 要点提炼要精准
- 趋势分析要有依据

【请按要求输出】`;
}

function buildPrompt(): { prompt: string; agent: string } | null {
    if (!description.value.trim()) return null;

    const desc = description.value.trim();
    const reqs = requirements.value.trim();
    const name = fileName.value.trim();
    const type = currentType.value;
    if (!type) return null;

    const agentMap: Record<QuickType, string> = {
        excel: 'excel',
        ppt: 'ppt',
        pdf: 'pdf',
        analyze: 'data',
        search: 'chat',
        modify: 'code',
        xiaohongshu: 'chat',
        wechat: 'chat',
        douyin: 'chat',
        news: 'chat',
        image: 'chat',
    };

    switch (type) {
        case 'excel':
            return { prompt: `生成一个 Excel 文件"${name || 'report.xlsx'}"，内容要求：${desc}${reqs ? '，特殊要求：' + reqs : ''}`, agent: agentMap[type] };
        case 'ppt':
            return { prompt: `生成一个 PPT 演示文稿"${name || 'presentation.pptx'}"，内容要求：${desc}${reqs ? '，特殊要求：' + reqs : ''}`, agent: agentMap[type] };
        case 'pdf':
            return { prompt: `生成一个 PDF 文档"${name || 'document.pdf'}"，内容要求：${desc}${reqs ? '，特殊要求：' + reqs : ''}`, agent: agentMap[type] };
        case 'analyze':
            return { prompt: `分析数据：${desc}${reqs ? '，分析要求：' + reqs : ''}`, agent: agentMap[type] };
        case 'search':
            return { prompt: `搜索文件：${desc}`, agent: agentMap[type] };
        case 'modify':
            return { prompt: `修改文件：${desc}${reqs ? '，修改要求：' + reqs : ''}`, agent: agentMap[type] };
        case 'xiaohongshu':
            return { prompt: buildXiaohongshuPrompt(desc, reqs), agent: 'chat' };
        case 'wechat':
            return { prompt: buildWechatPrompt(desc, reqs), agent: 'chat' };
        case 'douyin':
            return { prompt: buildDouyinPrompt(desc, reqs), agent: 'chat' };
        case 'news':
            return { prompt: buildNewsPrompt(desc, reqs), agent: 'chat' };
        case 'image':
            return { prompt: `画 ${desc}`, agent: 'chat' };
        default:
            return null;
    }
}

export function useQuickTemplate() {
    const currentTemplate = computed(() => (currentType.value ? TEMPLATE_MAP[currentType.value] : null));
    return {
        visible,
        currentType,
        currentTemplate,
        fileName,
        description,
        requirements,
        show,
        hide,
        buildPrompt,
    };
}
