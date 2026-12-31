$ErrorActionPreference='Stop'
Set-Location $PSScriptRoot
$bin=Split-Path (Get-Command mysql.exe).Source
$state=Join-Path $PSScriptRoot '.runtime'
$dir=Join-Path $state 'mysql'
New-Item -ItemType Directory -Force $state | Out-Null
$secret=Join-Path $state 'db-password'
if (!(Test-Path $secret)){[IO.File]::WriteAllText($secret,[guid]::NewGuid().ToString('N'))}
$pw=[IO.File]::ReadAllText($secret)
if (!(Test-Path $dir)){
 & "$bin\mysqld.exe" --no-defaults --initialize-insecure "--datadir=$dir"
 if ($LASTEXITCODE){throw 'MySQL initialization failed'}
}
$env:MYSQL_PWD=$pw
& "$bin\mysql.exe" --no-defaults '--host=127.0.0.1' -P18736 -ucheckup -e "SELECT 1" checkup 2>$null
if($LASTEXITCODE){
 $init=Join-Path $state 'bootstrap.sql'
 $sql="ALTER USER 'root'@'localhost' IDENTIFIED BY '$pw';`nCREATE DATABASE IF NOT EXISTS checkup CHARACTER SET utf8mb4;`nCREATE USER IF NOT EXISTS 'checkup'@'127.0.0.1' IDENTIFIED BY '$pw';`nGRANT ALL ON checkup.* TO 'checkup'@'127.0.0.1';"
 [IO.File]::WriteAllText($init,$sql)
 Start-Process "$bin\mysqld.exe" -WindowStyle Hidden -ArgumentList @('--no-defaults',"--datadir=`"$dir`"",'--bind-address=127.0.0.1','--port=18736','--mysqlx=OFF','--skip-name-resolve',"--init-file=`"$init`"")
 $ok=$false
 for($i=0;$i -lt 45;$i++){Start-Sleep -Seconds 1
 & "$bin\mysql.exe" --no-defaults '--host=127.0.0.1' -P18736 -ucheckup -e "SELECT 1" checkup 2>$null
 if(!$LASTEXITCODE){$ok=$true;break}}
 if(!$ok){throw 'MySQL did not start; see .runtime/mysql error log'}
}
Remove-Item Env:MYSQL_PWD
$env:CHECKUP_DB_URL='jdbc:mysql://127.0.0.1:18736/checkup?allowPublicKeyRetrieval=true&useSSL=false&serverTimezone=Asia/Shanghai'
$env:CHECKUP_DB_USER='checkup'
$env:CHECKUP_DB_PASSWORD=$pw



