<#
 نسخ احتياطي لـ NCDC CMS: قاعدة MySQL + ملفات Directus (uploads) + الإعدادات.
 التشغيل (PowerShell):   .\backup.ps1 -DirectusDir "H:\NCDC-CMS\Directus" -OutDir "H:\NCDC-CMS\Backups"
 يقرأ بيانات الاتصال من ملف .env داخل مجلد Directus ولا يطبعها. احفظ مجلد النسخ في مكان محمي (يحوي .env).
#>
param(
  [string]$DirectusDir = "H:\NCDC-CMS\Directus",
  [string]$OutDir      = "H:\NCDC-CMS\Backups",
  [string]$MysqlBin    = "C:\Program Files\MySQL\MySQL Server 8.4\bin",
  [int]$KeepDays       = 30
)
$ErrorActionPreference = "Stop"
$envMap = @{}; Get-Content "$DirectusDir\.env" | Where-Object { $_ -match '^\s*[A-Z_]+=' } | ForEach-Object { $k,$v = $_ -split '=',2; $envMap[$k.Trim()] = $v.Trim() }
$stamp = Get-Date -Format "yyyyMMdd-HHmmss"; $dest = Join-Path $OutDir $stamp
New-Item -ItemType Directory -Force -Path $dest | Out-Null

# كلمة المرور عبر ملف خيارات مؤقت حتى لا تظهر في سطر الأوامر
$cnf = Join-Path $env:TEMP "ncdc-backup.cnf"
"[client]`nuser=$($envMap['DB_USER'])`npassword=$($envMap['DB_PASSWORD'])`nhost=$($envMap['DB_HOST'])`nport=$($envMap['DB_PORT'])" | Set-Content $cnf -Encoding ascii
try {
  & "$MysqlBin\mysqldump.exe" "--defaults-extra-file=$cnf" --single-transaction --no-tablespaces --routines --default-character-set=utf8mb4 $envMap['DB_DATABASE'] --result-file="$dest\database.sql"
  if ($LASTEXITCODE -ne 0) { throw "فشل mysqldump" }
} finally { Remove-Item $cnf -Force -ErrorAction SilentlyContinue }

$uploads = if ($envMap['STORAGE_LOCAL_ROOT']) { Join-Path $DirectusDir $envMap['STORAGE_LOCAL_ROOT'] } else { Join-Path $DirectusDir "uploads" }
if (Test-Path $uploads) { robocopy $uploads "$dest\uploads" /MIR /NFL /NDL /NJH /NJS | Out-Null }
Copy-Item "$DirectusDir\.env" "$dest\env.backup" -Force
Copy-Item "$DirectusDir\extensions" "$dest\extensions" -Recurse -Force

Get-ChildItem -Recurse $dest -File | Get-FileHash -Algorithm SHA256 | ForEach-Object { "$($_.Hash)  $($_.Path.Substring($dest.Length+1))" } | Set-Content "$dest\SHA256SUMS.txt"
Get-ChildItem $OutDir -Directory | Where-Object { $_.LastWriteTime -lt (Get-Date).AddDays(-$KeepDays) } | Remove-Item -Recurse -Force
Write-Host "تم النسخ الاحتياطي إلى: $dest  (يجب اختبار الاستعادة: restore.ps1 -TestOnly)"
