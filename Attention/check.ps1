# 语法检查：play/js 下全部 JS 文件（由 AI 维护，自动枚举）
$root = Split-Path -Parent $PSScriptRoot
$fail = 0; $count = 0
Get-ChildItem -Path (Join-Path $root "play/js") -Filter *.js | ForEach-Object {
    $count++
    node --check $_.FullName 2>$null
    if ($LASTEXITCODE -ne 0) { Write-Host "SYNTAX FAIL: $($_.Name)" -ForegroundColor Red; $fail++ }
}
Write-Host "检查完成：$count 个文件，失败 $fail 个"
if ($fail -gt 0) { exit 1 }
