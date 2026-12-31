param([int]$Port=18738,[int]$AgentPort=18739)
$ErrorActionPreference='Stop'
$root=$PSScriptRoot
foreach($entry in @(@("app-$Port","java.exe",'checkup-center-2.0.0.jar'),@("agent-$AgentPort","python.exe","--port $AgentPort"))){
 $file=Join-Path $root ('.runtime/'+$entry[0]+'.pid')
 if(Test-Path $file){
  $procId=[int](Get-Content $file)
  $item=Get-CimInstance Win32_Process -Filter "ProcessId=$procId"
  if($item -and $item.Name -eq $entry[1] -and $item.CommandLine.Contains($entry[2])){
   if($entry[1] -eq 'java.exe' -and !$item.CommandLine.Contains($root)){throw 'Different Java project'}
   if($entry[1] -eq 'python.exe' -and !$item.CommandLine.Contains('agent.service:app')){throw 'Different Python project'}
   Stop-Process -Id $procId -ErrorAction Stop
  }
 }
}

