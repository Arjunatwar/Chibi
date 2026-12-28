param(
  [string]$Runtime = "$env:LOCALAPPDATA\Programs\KIRA-Companion",
  [string]$Binary = 'C:\Users\Public\myraa_target\release\kira-companion.exe',
  [string]$Compiler = "$env:LOCALAPPDATA\Programs\Inno Setup 6\ISCC.exe",
  [string]$Output = (Join-Path $PSScriptRoot 'output')
)
$ErrorActionPreference='Stop'
$repo=Split-Path $PSScriptRoot
$stage=Join-Path $env:TEMP ('chibi-stage-'+[guid]::NewGuid().ToString('N'))
$app=Join-Path $stage 'resources\app'
New-Item -ItemType Directory -Path $app -Force | Out-Null
New-Item -ItemType Directory -Path $Output -Force | Out-Null
Copy-Item -LiteralPath $Binary -Destination (Join-Path $stage 'Chibi.exe')
foreach ($file in 'node.exe','WebView2Loader.dll') { Copy-Item -LiteralPath (Join-Path $Runtime $file) -Destination $stage }
foreach ($folder in 'node_modules','bin','skills') {
  $from=Join-Path "$Runtime\resources\app" $folder
  robocopy $from (Join-Path $app $folder) /E /XJ /R:1 /W:1 /NFL /NDL /NJH /NJS /NP /XF '.env*' '*.key' '*.pem' 'secrets*.json' '*.db' '*.log' | Out-Null
  if ($LASTEXITCODE -gt 7) {throw "Packaging failed for $folder"}
}
if(!(Test-Path "$app\node_modules\playwright-core\index.js")) {
  Copy-Item -LiteralPath "$repo\node_modules\playwright-core" -Destination "$app\node_modules" -Recurse
}
New-Item -ItemType Directory -Path "$app\build" | Out-Null
Copy-Item -LiteralPath "$repo\build\icon.ico","$repo\build\icon.png" -Destination "$app\build"
Copy-Item -LiteralPath "$repo\dist" -Destination $app -Recurse
Copy-Item -LiteralPath "$repo\package.json" -Destination $app
foreach ($required in 'dist\server.cjs','dist\voice\recognize.ps1','dist\voice\window.ps1','dist\voice\ChromeSearch.cs','dist\voice\chrome.cjs','dist\voice\vision.cjs','dist\assets\mochi.js','dist\workspace\index.cjs','bin\chibi-audio.exe','bin\myraa-screen.exe','bin\myraa-desktop.exe','bin\obscura.exe') {
  if(!(Test-Path -LiteralPath (Join-Path $app $required))) {throw "Missing runtime component $required"}
}
$unsafe=Get-ChildItem -LiteralPath $stage -Recurse -File -Force | Where-Object {$_.Name -match '^(\.env|secrets.*\.json|memories\.json|workspace\.db|activity\.jsonl)|\.(key|pem)$'}
if ($unsafe) { throw 'User-specific file in installer stage.' }
& $Compiler '/Qp' "/DStageDir=$stage" "/O$Output" "$PSScriptRoot\chibi_installer.iss"
if($LASTEXITCODE -ne 0){throw 'Inno Setup failed'}
Get-ChildItem -LiteralPath $Output -Filter 'Chibi_Setup*' | Select-Object Name,Length
