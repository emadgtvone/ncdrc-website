<#
 استعادة نسخة NCDC CMS.
 اختبار آمن (لا يمس القاعدة الحية):  .\restore.ps1 -BackupDir "H:\NCDC-CMS\Backups\20261210-120000" -TestOnly
 استعادة فعلية (تستبدل البيانات الحالية):  أوقف Directus أولاً ثم  .\restore.ps1 -BackupDir "..." -Confirm
#>
param(
  [Parameter(Mandatory=$true)][string]$BackupDir,
  [string]$DirectusDir = "H:\NCDC-CMS\Directus",
  [string]$MysqlBin    = "C:\Program Files\MySQL\MySQL Server 8.4\bin",
  [switch]$TestOnly, [switch]$Confirm
)
$ErrorActionPreference = "Stop"
if (-not ($TestOnly -or $Confirm)) { throw "حدد -TestOnly للاختبار أو -Confirm للاستعادة الفعلية." }
$envMap = @{}; Get-Content "$DirectusDir\.env" | Where-Object { $_ -match '^\s*[A-Z_]+=' } | ForEach-Object { $k,$v = $_ -split '=',2; $envMap[$k.Trim()] = $v.Trim() }
$db = if ($TestOnly) { "$($envMap['DB_DATABASE'])_restore_test" } else { $envMap['DB_DATABASE'] }

# التحقق من سلامة الملفات
Get-Content "$BackupDir\SHA256SUMS.txt" | ForEach-Object { $h,$f = $_ -split '  ',2; if ((Get-FileHash "$BackupDir\$f" -Algorithm SHA256).Hash -ne $h) { throw "ملف تالف: $f" } }
$cnf = Join-Path $env:TEMP "ncdc-restore.cnf"
"[client]`nuser=$($envMap['DB_USER'])`npassword=$($envMap['DB_PASSWORD'])`nhost=$($envMap['DB_HOST'])`nport=$($envMap['DB_PORT'])" | Set-Content $cnf -Encoding ascii
try {
  & "$MysqlBin\mysql.exe" "--defaults-extra-file=$cnf" -e "DROP DATABASE IF EXISTS ``$db``; CREATE DATABASE ``$db`` CHARACTER SET utf8mb4;"
  cmd /c "`"$MysqlBin\mysql.exe`" --defaults-extra-file=$cnf --default-character-set=utf8mb4 $db < `"$BackupDir\database.sql`""
  if ($LASTEXITCODE -ne 0) { throw "فشل استيراد قاعدة البيانات" }
  $n = & "$MysqlBin\mysql.exe" "--defaults-extra-file=$cnf" -N -e "SELECT (SELECT COUNT(*) FROM $db.content_items), (SELECT COUNT(*) FROM $db.workflow_history), (SELECT COUNT(*) FROM $db.directus_files)"
  Write-Host "عدد (المواد، سجل التدقيق، الملفات) في القاعدة المستعادة: $n"
} finally { Remove-Item $cnf -Force -ErrorAction SilentlyContinue }
if ($Confirm -and (Test-Path "$BackupDir\uploads")) { robocopy "$BackupDir\uploads" (Join-Path $DirectusDir "uploads") /MIR /NFL /NDL /NJH /NJS | Out-Null }
if ($TestOnly) { Write-Host "نجح اختبار الاستعادة على القاعدة $db. قارن الأعداد أعلاه بالقاعدة الحية ثم احذف $db." }
