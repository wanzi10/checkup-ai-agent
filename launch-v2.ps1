param([int]$Port=18735,[int]$AgentPort=18737)
$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
. .\start-mysql.ps1
$env:PORT="$Port"
$env:CHECKUP_BACKEND="http://127.0.0.1:$Port"
$env:CHECKUP_AGENT_URL="http://127.0.0.1:$AgentPort"
if(!$env:CHECKUP_CHAT_URL){$env:CHECKUP_CHAT_URL='http://127.0.0.1:11434/v1/chat/completions';$env:CHECKUP_CHAT_MODEL='qwen3:8b'}
$baseLibs=Join-Path $PSScriptRoot '.runtime\agent-libs'
$vectorLibs=Join-Path $PSScriptRoot '.runtime\vector-libs'
$env:PYTHONPATH="$baseLibs;$vectorLibs"
if(!$env:CHECKUP_EMBEDDING_PROVIDER){$env:CHECKUP_EMBEDDING_PROVIDER='fastembed'}
$python=if ($env:CHECKUP_PYTHON){$env:CHECKUP_PYTHON}else{'D:\python\Python314Full\python.exe'}
$healthy=$false
try {$healthy=(Invoke-RestMethod "$env:CHECKUP_AGENT_URL/health" -TimeoutSec 2).service -eq 'checkup-agent'}catch{}
if(!$healthy){
 $agent=Start-Process $python -ArgumentList @('-m','uvicorn','agent.service:app','--host','127.0.0.1','--port',"$AgentPort") -WindowStyle Hidden -RedirectStandardOutput ".runtime/agent-$AgentPort.log" -RedirectStandardError ".runtime/agent-$AgentPort.err" -PassThru
 $agent.Id | Set-Content ".runtime/agent-$AgentPort.pid"
}
$jar=Join-Path $PSScriptRoot 'target/checkup-center-2.0.0.jar'
$process=Start-Process java -ArgumentList @('-jar',"`"$jar`"") -WindowStyle Hidden -RedirectStandardOutput ".runtime/app-$Port.log" -RedirectStandardError ".runtime/app-$Port.err" -PassThru
$process.Id | Set-Content ".runtime/app-$Port.pid"
for($i=0;$i -lt 40;$i++){Start-Sleep -Seconds 1
 if($process.HasExited){throw "Application failed: .runtime/app-$Port.log"}
 try{ $html=Invoke-WebRequest "$env:CHECKUP_BACKEND/workspace.js" -UseBasicParsing -TimeoutSec 2
 if($html.Content.Contains('streamChat') -and (Invoke-RestMethod "$env:CHECKUP_AGENT_URL/health").service -eq 'checkup-agent'){Write-Output "Ready $env:CHECKUP_BACKEND";return}
 }catch{}
}
throw 'Service readiness timed out. See .runtime logs.'

