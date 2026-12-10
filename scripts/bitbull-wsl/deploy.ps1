<#
  Ship the code from this Windows checkout into the bitbull distro and rebuild.
  Your chats and files (~/bitbull-data inside bitbull) are not touched.
      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\deploy.ps1
#>
param([string]$Distro = "bitbull")
$ErrorActionPreference = "Stop"
$env:WSL_UTF8 = "1"
if ($Distro -notmatch '^[A-Za-z0-9._-]{1,40}$') { throw "bad distro name" }
$Repo = (Resolve-Path "$PSScriptRoot\..\..").Path

# Top-level entries to ship (never data/, node_modules/, dist/, .git/, the desktop app or Claude exports)
$items = Get-ChildItem -Force -LiteralPath $Repo |
  Where-Object { $_.Name -notin @("data", "node_modules", "dist", ".git", "desktop", "claude-export") } |
  ForEach-Object { $_.Name }
# These names land in a .cmd line: reject anything cmd could read as syntax (a hostile
# contributor filename must not execute at deploy time). Plain characters only, never a
# leading dash (tar would parse it as an option), then quoted, with -- as end-of-options.
foreach ($n in $items) {
  if ($n -notmatch '^[A-Za-z0-9 _.,()+\-]+$' -or $n.StartsWith("-")) { throw "Refusing to deploy: top-level name '$n' is not safe in a .cmd line" }
}
$quotedItems = ($items | ForEach-Object { '"{0}"' -f $_ }) -join ' '

# A build needs name lookups inside the distro. WSL's DNS relay can stop answering (a VPN is the
# usual cause), and then the build hangs for minutes and fails with EAI_AGAIN. Check first; fix if broken.
& (Join-Path $PSScriptRoot "ensure-dns.ps1") -Distro $Distro -Quiet

Write-Host "==> Copying code into $Distro" -ForegroundColor Cyan
# cmd's pipe keeps the tar stream binary-safe (Windows PowerShell's doesn't)
$unpack = "rm -rf ~/BitBull.new && mkdir ~/BitBull.new && tar -xf - -C ~/BitBull.new && sed -i 's/\r`$//' ~/BitBull.new/.env ~/BitBull.new/egress/* && rm -rf ~/BitBull && mv ~/BitBull.new ~/BitBull"
# A .cmd file sidesteps PowerShell's native-argument quoting differences between 5.1 and 7
$cmdFile = Join-Path $env:TEMP "bitbull-deploy.cmd"
Set-Content -LiteralPath $cmdFile -Encoding ASCII -Value "@tar -cf - --exclude=node_modules --exclude=dist -C `"$Repo`" -- $quotedItems | wsl.exe -d $Distro --exec sh -c `"$unpack`""
& cmd.exe /c $cmdFile
if ($LASTEXITCODE -ne 0) { throw "copy failed ($LASTEXITCODE)" }

# Record what this build came from. The image has no .git (it is excluded above), so without
# this there is no way to tell which commit the running containers were built against — which
# is exactly how you lose track after a few deploys.
$sha = (& git -C $Repo rev-parse --short HEAD 2>$null)
$branch = (& git -C $Repo rev-parse --abbrev-ref HEAD 2>$null)
$when = (& git -C $Repo log -1 --format=%cI 2>$null)
$dirty = [bool]((& git -C $Repo status --porcelain 2>$null) | Where-Object { $_ })
if (-not $sha) { $sha = "unknown"; $branch = "unknown"; $when = "" }
$info = [ordered]@{
  commit    = "$sha"
  branch    = "$branch"
  committed = "$when"
  dirty     = $dirty
  deployedAt = (Get-Date).ToUniversalTime().ToString("o")
} | ConvertTo-Json -Compress
$infoFile = Join-Path $env:TEMP "bitbull-build-info.json"
[System.IO.File]::WriteAllText($infoFile, $info)
$infoCmd = Join-Path $env:TEMP "bitbull-build-info.cmd"
Set-Content -LiteralPath $infoCmd -Encoding ASCII -Value "@type `"$infoFile`" | wsl.exe -d $Distro --exec sh -c `"cat > ~/BitBull/build-info.json`""
& cmd.exe /c $infoCmd
if ($LASTEXITCODE -ne 0) { throw "could not write build-info.json ($LASTEXITCODE)" }
Write-Host ("  building from {0} on {1}{2}" -f $sha, $branch, $(if ($dirty) { " (uncommitted changes)" } else { "" }))

Write-Host "==> Rebuilding" -ForegroundColor Cyan
# The allowlist is bind-mounted as a single FILE, so the container holds its inode. This
# deploy replaces the whole directory, which gives the file a new inode: the running proxy
# keeps reading the old, deleted one, and `squid -k reconfigure` changes nothing. So compare
# what the container actually sees and recreate it only when the list has changed:
# reconfigure alone, which doesn't drop connections, stays the common path.
#
# The script goes in through stdin: a multi-line argument to `sh -c` gets mangled by
# PowerShell's native-argument quoting (see docs/HANDOFF.md).
$rebuild = @'
set -e
# build from this checkout rather than pulling the published images
export COMPOSE_FILE=docker-compose.yml:docker-compose.dev.yml
export BITBULL_DATA_DIR=$HOME/bitbull-data BITBULL_HOST_DATA_DIR=$HOME/bitbull-data BITBULL_LINKS_DIR=/srv/bitbull-links
docker compose up -d --build --remove-orphans
if docker compose exec -T egress cat /etc/squid/allowlist.txt 2>/dev/null | diff -q - egress/allowlist.txt >/dev/null 2>&1; then
  docker compose exec -T egress squid -k reconfigure -f /etc/squid/squid.conf 2>/dev/null || docker compose restart egress
else
  echo "==> allowlist changed: recreating the proxy so it sees the new file"
  docker compose up -d --force-recreate egress
fi
docker compose ps
'@ -replace "`r`n", "`n"
$shFile = Join-Path $env:TEMP "bitbull-rebuild.sh"
[System.IO.File]::WriteAllText($shFile, $rebuild)
$runFile = Join-Path $env:TEMP "bitbull-rebuild.cmd"
Set-Content -LiteralPath $runFile -Encoding ASCII -Value "@type `"$shFile`" | wsl.exe -d $Distro --cd ~/BitBull --exec sh"
& cmd.exe /c $runFile
if ($LASTEXITCODE -ne 0) { throw "docker compose failed ($LASTEXITCODE)" }
Write-Host "Deployed. http://localhost:8787" -ForegroundColor Green
