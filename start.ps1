$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
try {
 $existing=Invoke-WebRequest 'http://127.0.0.1:18735/' -TimeoutSec 2 -UseBasicParsing
 if ($existing.Content.Contains('青禾体检')){Write-Output 'Checkup Center is running at http://127.0.0.1:18735/';return}
} catch {}
. .\start-mysql.ps1
if (!$env:CHECKUP_CHAT_URL){
 try{
  $models=(Invoke-RestMethod 'http://127.0.0.1:11434/api/tags' -TimeoutSec 2).models.name
  if ($models -contains 'qwen3:8b'){
   $env:CHECKUP_CHAT_URL='http://127.0.0.1:11434/v1/chat/completions'
   $env:CHECKUP_CHAT_MODEL='qwen3:8b'
  }
 }catch{}
}
$jar=Join-Path $PSScriptRoot 'target/checkup-center-1.0.0.jar'
if(!(Test-Path $jar)){throw 'Build the jar first (see README.md)'}
Start-Process java -ArgumentList @('-jar',"`"$jar`"") -WindowStyle Hidden -RedirectStandardOutput '.runtime/app.log' -RedirectStandardError '.runtime/app.err' -PassThru | Select-Object Id
for ($attempt=0;$attempt -lt 30;$attempt++){
 Start-Sleep -Seconds 1
 try {
  $homePage=Invoke-WebRequest 'http://127.0.0.1:18735/' -TimeoutSec 2 -UseBasicParsing
  if($homePage.Content.Contains('青禾体检')){Write-Output 'Open http://127.0.0.1:18735/';return}
 } catch {}
}
throw 'Application unavailable. See .runtime/app.log'

