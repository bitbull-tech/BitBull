<#
  Start the bitbull distro in the background and keep it running (WSL stops idle distros,
  which would stop Docker and BitBull with them). Containers come back on their own.
      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\start.ps1
      ... -InstallAtLogin    also start it every time you log in to Windows
      ... -Stop              shut BitBull and the distro down
#>
param([string]$Distro = "bitbull", [int]$Port = 8787, [switch]$InstallAtLogin, [switch]$Stop)
$env:WSL_UTF8 = "1"

# Native commands here write to stderr in normal operation (docker's "No swap limit support"),
# and this script checks $LASTEXITCODE itself rather than relying on errors being thrown. Set
# this explicitly: invoked with & from a script that sets Stop (setup.ps1), a child script
# INHERITS that preference, and a stderr warning becomes a terminating NativeCommandError.
$ErrorActionPreference = 'Continue'

$helperScript = Join-Path $PSScriptRoot "link-helper.ps1"
if ($Stop) {
  Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.CommandLine -like "*link-helper.ps1*" } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
  & wsl.exe -d $Distro --cd ~/BitBull --exec sh -c "docker compose stop" 2>$null
  & wsl.exe --terminate $Distro
  Write-Host "BitBull stopped."
  return
}

# One plain argument string: Windows PowerShell's Start-Process doesn't quote array items.
# Docker itself is started by the [boot] command in the distro's /etc/wsl.conf.
Start-Process wsl.exe -WindowStyle Hidden -ArgumentList "-d $Distro -u root --exec sleep infinity"
# The link helper (folder picker, Open in Explorer, vault key for BitBull's page). A running one
# is replaced, so a deploy never leaves an old helper behind.
Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
  Where-Object { $_.CommandLine -like "*link-helper.ps1*" } |
  ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Milliseconds 500
Start-Process powershell.exe -WindowStyle Hidden -ArgumentList "-NoProfile -ExecutionPolicy Bypass -STA -File `"$helperScript`" -Distro $Distro"
Write-Host "bitbull distro starting in the background (this window can be closed afterwards)..."
# -Stop uses `docker compose stop`, an explicit stop that the containers' restart policy honours,
# so they do not come back by themselves: wait for Docker, then bring them up (idempotent).
$dockerUp = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 2
  & wsl.exe -d $Distro --exec docker info *> $null
  if ($LASTEXITCODE -eq 0) { $dockerUp = $true; break }
}
if ($dockerUp) {
  # Without name lookups in the distro BitBull starts but can reach nothing (WSL's DNS relay can
  # stop answering behind a VPN). Check, fix if broken; never stop the start over it.
  try { & (Join-Path $PSScriptRoot "ensure-dns.ps1") -Distro $Distro -Quiet } catch { Write-Host "DNS check: $($_.Exception.Message)" -ForegroundColor Yellow }
  # The data folder is owned by the container's remapped uid; make it traversable so Explorer
  # (\\wsl.localhost, which reads as the distro's default user) can open it. Files inside keep
  # their own modes (settings.local.json and vault.json stay 600).
  & wsl.exe -d $Distro -u root --exec sh -c 'for d in /home/*/bitbull-data; do [ -d "$d" ] && chmod 755 "$d"; done; true' 2>$null
  & wsl.exe -d $Distro --exec sh -c 'test -f ~/BitBull/docker-compose.yml' 2>$null
  if ($LASTEXITCODE -eq 0) {
    Write-Host "Starting the containers..."
    & wsl.exe -d $Distro --cd ~/BitBull --exec sh -c 'BITBULL_DATA_DIR=$HOME/bitbull-data BITBULL_HOST_DATA_DIR=$HOME/bitbull-data BITBULL_LINKS_DIR=/srv/bitbull-links docker compose up -d 2>&1 | tail -n 4'
  } else {
    Write-Host "No deployed code in the distro yet: run deploy.ps1 (or Deploy in the launcher)." -ForegroundColor Yellow
  }
} else {
  Write-Host "Docker in the $Distro distro didn't start within 60s." -ForegroundColor Yellow
}
# A first start on freshly built images (or a first run on a new machine) does real work:
# migrations, mirroring skills into every workspace. 90s was too short and the failure message
# said nothing useful, which is exactly the moment someone new needs telling what went wrong.
$ok = $false
$deadline = (Get-Date).AddMinutes(4)
while ((Get-Date) -lt $deadline) {
  Start-Sleep -Seconds 2
  try {
    $r = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "http://127.0.0.1:$Port/api/health"
    if ($r.StatusCode -eq 200) { $ok = $true; break }
  } catch {}
}
if ($ok) {
  Write-Host "BitBull is up: http://localhost:$Port" -ForegroundColor Green
} else {
  Write-Host "BitBull didn't answer within 4 minutes. What the containers say:" -ForegroundColor Yellow
  & wsl.exe -d $Distro --cd ~/BitBull --exec docker compose ps -a
  Write-Host "`nLast lines from the server:" -ForegroundColor Yellow
  & wsl.exe -d $Distro --cd ~/BitBull --exec docker compose logs --tail 15 bitbull-agent
  Write-Host "`nIf a container is missing or restarting, the full log is:" -ForegroundColor DarkGray
  Write-Host "  wsl -d $Distro --cd ~/BitBull --exec docker compose logs --tail 80" -ForegroundColor DarkGray
}

# The link helper has no window, so say here whether it came up: without it BitBull's page can't
# link a folder, open one in Explorer, or apply a change you approved to a linked folder.
$helperUp = $false
for ($i = 0; $i -lt 5; $i++) {
  try {
    $h = Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 -Uri "http://localhost:8790/status"
    if ($h.StatusCode -eq 200) { $helperUp = $true; break }
  } catch {}
  Start-Sleep -Seconds 1
}
if ($helperUp) {
  Write-Host "Link helper is running (folders: link, open, apply approved changes)." -ForegroundColor Green
} else {
  $helperLog = Join-Path (Join-Path $env:LOCALAPPDATA "BitBull") "link-helper.log"
  Write-Host "The link helper didn't start, so linking folders and applying changes to them won't work." -ForegroundColor Yellow
  if (Test-Path -LiteralPath $helperLog) {
    Write-Host "What it logged last ($helperLog):" -ForegroundColor Yellow
    Get-Content -LiteralPath $helperLog -Tail 5 | ForEach-Object { Write-Host "  $_" }
  }
  Write-Host "To see the error itself, run it in this window:" -ForegroundColor DarkGray
  Write-Host "  powershell -NoProfile -ExecutionPolicy Bypass -STA -File `"$helperScript`" -Distro $Distro" -ForegroundColor DarkGray
}

if ($InstallAtLogin) {
  $startup = [Environment]::GetFolderPath("Startup")
  $lnk = Join-Path $startup "BitBull.lnk"
  $sh = New-Object -ComObject WScript.Shell
  $s = $sh.CreateShortcut($lnk)
  $s.TargetPath = "powershell.exe"
  $s.Arguments = "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$PSCommandPath`" -Distro $Distro"
  $s.WindowStyle = 7
  $s.Save()
  Write-Host "Added to Startup: $lnk"
}
