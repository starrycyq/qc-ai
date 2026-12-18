﻿﻿$base = "http://localhost:3000"
$pass = 0; $fail = 0
$sessionId = $null

function Send-Chat($msg, $agent) {
    $bodyObj = @{ message = $msg; stream = $true }
    if ($agent) { $bodyObj.agent = $agent }
    if ($sessionId) { $bodyObj.sessionId = $sessionId }
    $bodyJson = $bodyObj | ConvertTo-Json
    try {
        $r = Invoke-WebRequest -Uri "$base/api/chat" -Method POST -ContentType "application/json" -Body $bodyJson -TimeoutSec 120 -UseBasicParsing
        $c = $r.Content
        # 提取 sessionId
        if ($c -match '"sessionId":"([^"]+)"') { $script:sessionId = $matches[1] }
        if ($c -match '"error"') { return "ERR" }
        if ($c -match '"done":true') {
            if ($c -match '"files"') { return "FILES" }
            if ($c -match '"chunk":"') { return "OK" }
            return "EMPTY"
        }
        return "NODONE"
    } catch {
        return "EX"
    }
}

$tests = @(
    @(1,  "做一个3页PPT，主题AI技术趋势：标题页、大语言模型介绍、AI Agent介绍", "ppt", "PPT"),
    @(2,  "什么是大语言模型？", "", "聊天"),
    @(3,  "修改刚才的PPT，第二页加入三个特点：上下文学习、思维链推理、多模态理解", "ppt", "改PPT"),
    @(4,  "AI Agent和传统应用有什么区别？", "", "聊天"),
    @(5,  "生成Excel销售报表，产品名/销量/单价/总价，5行", "excel", "Excel"),
    @(6,  "思维链推理怎么工作？", "", "聊天"),
    @(7,  "修改Excel，加一列利润率", "excel", "改Excel"),
    @(8,  "生成PDF文档，AI技术简介三个章节", "pdf", "PDF"),
    @(9,  "Transformer核心是什么？", "", "聊天"),
    @(10, "重新生成PPT，加一页AI未来展望", "ppt", "再改PPT"),
    @(11, "参数量和性能什么关系？", "", "聊天"),
    @(12, "生成Excel员工名单，姓名/部门/职位/入职日期", "excel", "再Excel"),
    @(13, "什么是涌现能力？", "", "聊天"),
    @(14, "修改PDF，第一章加GPT介绍", "pdf", "改PDF"),
    @(15, "总结讨论的AI要点", "", "聊天"),
    @(16, "生成PPT，5页产品发布会演示", "ppt", "PPT2"),
    @(17, "RLHF是什么？", "", "聊天"),
    @(18, "修改PPT，第三页加产品规格表格", "ppt", "改PPT2"),
    @(19, "生成Excel季度财务报表，收入/支出/净利润", "excel", "Excel2"),
    @(20, "LoRA微调的原理？", "", "聊天"),
    @(21, "修改Excel，加汇总行", "excel", "改Excel2"),
    @(22, "生成PDF，API接口文档，含3个接口说明", "pdf", "PDF2"),
    @(23, "RAG和微调哪个好？", "", "聊天"),
    @(24, "修改PPT，加一页竞品对比", "ppt", "改PPT3"),
    @(25, "什么是Agent的Planning能力？", "", "聊天"),
    @(26, "生成Excel项目进度表，任务/负责人/状态/截止日期", "excel", "Excel3"),
    @(27, "多模态模型怎么处理不同输入？", "", "聊天"),
    @(28, "修改PDF，加一节关于安全注意事项", "pdf", "改PDF2"),
    @(29, "AI Agent的记忆机制有哪些？", "", "聊天"),
    @(30, "回顾这30轮对话，列出所有生成的文件类型", "", "总结")
)

Write-Host "===== 30轮同会话长程测试 ====="
foreach ($t in $tests) {
    $n = $t[0]; $msg = $t[1]; $agent = $t[2]; $desc = $t[3]
    Write-Host -NoNewline "R$($n) $($desc): "
    $r = Send-Chat $msg $agent
    if ($r -eq "OK" -or $r -eq "FILES") {
        Write-Host "PASS ($r)" -ForegroundColor Green; $pass++
    } else {
        Write-Host "FAIL ($r)" -ForegroundColor Red; $fail++
    }
}
Write-Host "Session: $sessionId"
Write-Host "===== $pass/$($pass+$fail) 通过 ====="
