<#
  Run a second, isolated BitBull alongside the live one: its own port, its own containers and
  its own data folder, from whatever is in this checkout right now. For trying a branch
  before merging it, without going anywhere near ~/bitbull-data.

      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1            # start on 8788
      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1 -Check     # assert the sandbox walls
      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1 -Check -Live   # ...on the live stack
      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1 -Logs
      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1 -Down      # stop, keep its data
      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1 -Destroy   # stop and delete its data

  The live stack on 8787 is never touched. Inside the bitbull distro this uses:
      ~/BitBull-test   code      ~/bitbull-data-test   data      compose project "bitbull-test"
#>
param(
  [string]$Distro = "bitbull",
  [int]$Port = 8788,
  [string]$Name = "test",
  [switch]$Down,
  [switch]$Destroy,
  [switch]$Logs,
  [switch]$Check,
  [switch]$Live     # with -Check: check the live stack (bitbull-agent) instead of the test one
)
$ErrorActionPreference = "Stop"
# -Name and -Distro reach a .cmd line and an sh -c string below: plain characters only.
if ($Name -notmatch '^[a-z0-9-]{1,20}$') { throw "-Name must be lowercase letters, digits and '-' (got '$Name')" }
if ($Distro -notmatch '^[A-Za-z0-9._-]{1,40}$') { throw "bad distro name: $Distro" }
$env:WSL_UTF8 = "1"
$Repo = (Resolve-Path "$PSScriptRoot\..\..").Path
$dir = "~/BitBull-$Name"
$proj = "bitbull-$Name"
# Ask the distro where its default user lives rather than assuming: in the bitbull distro that
# user is not uid 1000 (uid 1000 is the image's own "ubuntu"), and root's $HOME is /root.
$userHome = (& wsl.exe -d $Distro --exec sh -c 'printf %s "$HOME"')
if (-not $userHome) { throw "could not read the default user's home in the $Distro distro" }
$data = "$userHome/bitbull-data-$Name"

# The script goes in through stdin: PowerShell mangles multi-line arguments to `sh -c`.
function Invoke-Sh([string]$script, [string]$cd = $dir, [switch]$AsRoot) {
  $f = Join-Path $env:TEMP "bitbull-$Name-step.sh"
  [System.IO.File]::WriteAllText($f, ($script -replace "`r`n", "`n"))
  $runner = Join-Path $env:TEMP "bitbull-$Name-step.cmd"
  $user = if ($AsRoot) { "-u root " } else { "" }
  Set-Content -LiteralPath $runner -Encoding ASCII -Value "@type `"$f`" | wsl.exe -d $Distro $user--cd $cd --exec sh"
  & cmd.exe /c $runner
  if ($LASTEXITCODE -ne 0) { throw "step failed ($LASTEXITCODE)" }
}

$envLine = "export COMPOSE_FILE=docker-compose.yml:docker-compose.dev.yml BITBULL_SUFFIX=-$Name BITBULL_TAG=$Name BITBULL_PORT=$Port BITBULL_DATA_DIR=$data BITBULL_HOST_DATA_DIR=$data BITBULL_LINKS_DIR=/srv/bitbull-links COMPOSE_PROJECT_NAME=$proj"

if ($Logs) {
  Invoke-Sh "$envLine`ndocker compose logs -f --tail 80 bitbull-agent"
  return
}

if ($Check) {
  # Assert the sandbox walls on the running test stack. These are properties of the compose
  # topology rather than of any one line of code, so nothing in `npm test` can catch them
  # breaking: the agent container reaches the network only through squid, and has no name
  # resolution of its own. Verified by hand on 5 Nov 2026 (threat model R4); kept here so a
  # later compose change that quietly gives the agent a routable network fails loudly.
  $target = if ($Live) { "bitbull-agent" } else { "bitbull-agent-$Name" }
  Write-Host "==> Checking the sandbox walls on $target" -ForegroundColor Cyan
  # from "~", not $dir: these checks only talk to a running container, and ~/BitBull-test does
  # not exist unless a test stack was built (with -Live it never does)
  Invoke-Sh -cd "~" @"
$envLine
c=$target
docker inspect -f '{{.State.Status}}' "`$c" >/dev/null 2>&1 || { echo "`$c is not running - start the stack first"; exit 1; }
fail=0
# ck <name> <yes|no: should the command succeed?> <command...>
ck() {
  n=`$1; want=`$2; shift 2
  if "`$@" >/dev/null 2>&1; then got=yes; else got=no; fi
  if [ "`$got" = "`$want" ]; then
    echo "  ok    `$n"
  else
    echo "  FAIL  `$n (expected `$want, got `$got)"; fail=1
  fi
}
ck "no DNS for an arbitrary name"            no  docker exec "`$c" getent hosts example.com
ck "no DNS even for an allowed name"         no  docker exec "`$c" getent hosts github.com
ck "allowed host reachable via the proxy"    yes docker exec "`$c" curl -sS -o /dev/null --max-time 20 https://github.com
ck "host outside the allowlist refused"      no  docker exec "`$c" curl -sS -o /dev/null --max-time 20 https://example.com
ck "no docker socket in the container"       no  docker exec "`$c" test -S /var/run/docker.sock
if [ `$fail -eq 0 ]; then
  echo "sandbox checks passed"
else
  echo "sandbox checks FAILED"; exit 1
fi
"@
  Write-Host "Walls intact." -ForegroundColor Green
  return
}

if ($Down -or $Destroy) {
  Invoke-Sh "$envLine`ndocker compose down --remove-orphans || true"
  if ($Destroy) {
    # The data folder belongs to the remapped container uid, so only root can remove it
    Invoke-Sh -AsRoot -cd "/" "rm -rf '$data' && echo 'data removed: $data'"
    Invoke-Sh "rm -rf $dir && echo 'code removed: $dir'" "~"
    Write-Host "Destroyed." -ForegroundColor Green
  } else {
    Write-Host "Stopped. Its data is kept in $data." -ForegroundColor Green
  }
  return
}

# A build needs name lookups inside the distro; WSL's DNS relay can stop answering (a VPN is the
# usual cause). Check first; fix if broken. See ensure-dns.ps1.
& (Join-Path $PSScriptRoot "ensure-dns.ps1") -Distro $Distro -Quiet

Write-Host "==> Copying this checkout into $dir" -ForegroundColor Cyan
$items = Get-ChildItem -Force -LiteralPath $Repo |
  Where-Object { $_.Name -notin @("data", "node_modules", "dist", ".git") } |
  ForEach-Object { $_.Name }
# These names land in a .cmd line, and this script exists to try branches BEFORE they are
# trusted: a contributor's file called `x & calc.exe` would otherwise run on the host the moment
# the branch is tested. Same rule as deploy.ps1: plain characters, no leading dash, then quoted
# with -- ending tar's options. (2026-11 swarm: qwen3.8-27b.)
foreach ($n in $items) {
  if ($n -notmatch '^[A-Za-z0-9 _.,()+\-]+$' -or $n.StartsWith("-")) { throw "Refusing to copy: top-level name '$n' is not safe in a .cmd line" }
}
$quotedItems = ($items | ForEach-Object { '"{0}"' -f $_ }) -join ' '
$unpack = "rm -rf $dir.new && mkdir $dir.new && tar -xf - -C $dir.new && sed -i 's/\r`$//' $dir.new/.env $dir.new/egress/* && rm -rf $dir && mv $dir.new $dir"
$cmdFile = Join-Path $env:TEMP "bitbull-$Name-copy.cmd"
Set-Content -LiteralPath $cmdFile -Encoding ASCII -Value "@tar -cf - --exclude=node_modules --exclude=dist -C `"$Repo`" -- $quotedItems | wsl.exe -d $Distro --exec sh -c `"$unpack`""
& cmd.exe /c $cmdFile
if ($LASTEXITCODE -ne 0) { throw "copy failed ($LASTEXITCODE)" }

# Record what this build came from (as deploy.ps1 does), marked as a test stack: the page shows
# "Test BitBull, running branch X" across the top, and the launcher can read the commit.
$sha = (& git -C $Repo rev-parse --short HEAD 2>$null)
$branch = (& git -C $Repo rev-parse --abbrev-ref HEAD 2>$null)
$when = (& git -C $Repo log -1 --format=%cI 2>$null)
$dirty = [bool]((& git -C $Repo status --porcelain 2>$null) | Where-Object { $_ })
if (-not $sha) { $sha = "unknown"; $branch = "unknown"; $when = "" }
$info = [ordered]@{
  commit     = "$sha"
  branch     = "$branch"
  committed  = "$when"
  dirty      = $dirty
  deployedAt = (Get-Date).ToUniversalTime().ToString("o")
  stack      = "test"
} | ConvertTo-Json -Compress
$infoFile = Join-Path $env:TEMP "bitbull-$Name-build-info.json"
[System.IO.File]::WriteAllText($infoFile, $info)
$infoCmd = Join-Path $env:TEMP "bitbull-$Name-build-info.cmd"
Set-Content -LiteralPath $infoCmd -Encoding ASCII -Value "@type `"$infoFile`" | wsl.exe -d $Distro --exec sh -c `"cat > $dir/build-info.json`""
& cmd.exe /c $infoCmd
if ($LASTEXITCODE -ne 0) { throw "could not write build-info.json ($LASTEXITCODE)" }
Write-Host ("  building from {0} on {1}{2}" -f $sha, $branch, $(if ($dirty) { " (uncommitted changes)" } else { "" }))

Write-Host "==> Building and starting the $Name stack on 127.0.0.1:$Port" -ForegroundColor Cyan
# Docker here runs with userns-remap, so the data folder must belong to the remapped uid
# that container uid 1000 (node) appears as - exactly what provision.sh does for ~/bitbull-data.
# Only root can hand a folder to another uid, so this step runs as root.
Invoke-Sh -AsRoot -cd "/" @"
set -e
mkdir -p "$data"
start=`$(awk -F: '`$1=="dockremap"{print `$2}' /etc/subuid)
[ -n "`$start" ] || { echo "dockremap subuid range not found: is this the bitbull distro?"; exit 1; }
uid=`$((start + 1000))
chown -R "`$uid:`$uid" "$data"
chmod 700 "$data"
echo "$data owned by remapped uid `$uid"
"@

Invoke-Sh @"
$envLine
# A failed build must stop here and say so. (It used to fall through to `docker compose ps`,
# which succeeds, so the script printed the address of a BitBull that was never built.)
# One more go first: the usual cause is the network dropping while npm downloads packages.
if ! docker compose up -d --build --remove-orphans; then
  echo "The build failed. Trying once more in 15 seconds..."
  sleep 15
  docker compose up -d --build --remove-orphans || { echo "BUILD FAILED: the test stack was not started. The error is above."; exit 1; }
fi
# `up -d` leaves a container that is already crash-looping alone, so an earlier failed
# attempt would keep failing even once its cause is fixed. Nudge it if it isn't running.
sleep 2
state=`$(docker inspect -f '{{.State.Status}}' bitbull-agent-$Name 2>/dev/null || echo missing)
[ "`$state" = "running" ] || docker compose restart bitbull-agent
docker compose ps
"@

Write-Host ""
Write-Host "Test BitBull:  http://localhost:$Port   (live BitBull is untouched on 8787)" -ForegroundColor Green
Write-Host "Its data: $data inside the $Distro distro, empty until you use it." -ForegroundColor Green
Write-Host "Same APP_TOKEN as the live one, because it was copied from the same .env." -ForegroundColor DarkGray
