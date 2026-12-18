﻿﻿$base = "http://localhost:3000"
$pass = 0; $fail = 0

function Send-Chat($msg, $agent) {
    $bodyObj = @{ message = $msg; stream = $true }
    if ($agent) { $bodyObj.agent = $agent }
    $bodyJson = $bodyObj | ConvertTo-Json
    try {
        $r = Invoke-WebRequest -Uri "$base/api/chat" -Method POST -ContentType "application/json" -Body $bodyJson -TimeoutSec 120 -UseBasicParsing
        $c = $r.Content
        if ($c -match '"error"') { return "ERR" }
        if ($c -match '"done":true') {
            if ($c -match '"files"') { return "FILES" }
            if ($c -match '"chunk":"') { return "OK" }
            return "EMPTY"
        }
        return "NODONE"
    } catch {
        return "EX: " + ($_.Exception.Message.Substring(0, [Math]::Min(50, $_.Exception.Message.Length)))
    }
}

$tests = @(
    @(1,  "做一个3页PPT，主题AI技术趋势：标题页、大语言模型介绍、AI Agent介绍", "ppt", "生成PPT"),
    @(2,  "什么是大语言模型？", "", "聊天"),
    @(3,  "修改PPT，第二页加入三个特点：上下文学习、思维链推理、多模态理解", "ppt", "修改PPT"),
    @(4,  "AI Agent和传统应用有什么区别？", "", "聊天"),
    @(5,  "生成一个Excel销售报表，包含产品名、销量、单价、总价，5行数据", "excel", "生成Excel"),
    @(6,  "思维链推理是怎么工作的？", "", "聊天"),
    @(7,  "修改Excel，加一列利润率", "excel", "修改Excel"),
    @(8,  "生成一个PDF文档，内容是AI技术简介，包含三个章节", "pdf", "生成PDF"),
    @(9,  "Transformer架构的核心是什么？", "", "聊天"),
    @(10, "重新生成PPT，加一页关于AI未来展望", "ppt", "再改PPT"),
    @(11, "大语言模型的参数量和性能是什么关系？", "", "聊天"),
    @(12, "生成一个Excel员工名单，包含姓名、部门、职位、入职日期", "excel", "再生成Excel"),
    @(13, "什么是涌现能力？", "", "聊天"),
    @(14, "修改PDF，在第一章加入一段关于GPT的介绍", "pdf", "修改PDF"),
    @(15, "总结一下我们这次讨论的AI技术要点", "", "聊天总结")
)

Write-Host "===== 15轮长程测试 ====="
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
Write-Host "===== $pass/$($pass+$fail) 通过 ====="
