<#
  Make sure the bitbull distro can look up names, and fix it if it can't.

  WSL writes /etc/resolv.conf inside the distro itself, pointing at its own DNS relay through
  Windows. With some VPNs that relay stops answering, and then nothing in the distro can find
  the package registry or Docker Hub: a build sits for minutes and fails with EAI_AGAIN or
  "Could not resolve host". WSL rewrites the file on every start, so a fix by hand does not last.

  This checks a lookup. If it fails, it tells WSL to stop writing the file
  (generateResolvConf = false in the distro's /etc/wsl.conf) and writes one that names public
  DNS servers. Lookups still travel through your VPN; they are answered by those servers
  instead of by Windows.

      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\ensure-dns.ps1            # check, fix if broken
      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\ensure-dns.ps1 -Force     # apply the fix regardless
      powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\ensure-dns.ps1 -Restore   # hand DNS back to WSL
      ... -Servers 9.9.9.9,149.112.112.112                                                   # your own choice of servers

  deploy.ps1, test-stack.ps1 and start.ps1 run the check before they need the network.
#>
param(
  [string]$Distro = "bitbull",
  [string[]]$Servers = @("1.1.1.1", "8.8.8.8"),
  [switch]$Force,
  [switch]$Restore,
  [switch]$Quiet
)
$ErrorActionPreference = "Stop"
$env:WSL_UTF8 = "1"
if ($Distro -notmatch '^[A-Za-z0-9._-]{1,40}$') { throw "bad distro name" }
# The servers end up in a file inside the distro: plain IPv4 addresses only, nothing else.
foreach ($s in $Servers) {
  if ($s -notmatch '^(25[0-5]|2[0-4]\d|1?\d?\d)(\.(25[0-5]|2[0-4]\d|1?\d?\d)){3}$') { throw "DNS server '$s' is not an IPv4 address" }
}

# Fixed scripts go in through stdin (PowerShell mangles multi-line arguments to sh -c).
function Invoke-DistroSh([string]$script, [switch]$AsRoot) {
  $f = Join-Path $env:TEMP "bitbull-dns-step.sh"
  [System.IO.File]::WriteAllText($f, ($script -replace "`r`n", "`n"))
  $runner = Join-Path $env:TEMP "bitbull-dns-step.cmd"
  $user = if ($AsRoot) { "-u root " } else { "" }
  Set-Content -LiteralPath $runner -Encoding ASCII -Value "@type `"$f`" | wsl.exe -d $Distro $user--cd / --exec sh"
  $out = & cmd.exe /c $runner
  return @{ code = $LASTEXITCODE; out = (($out | Out-String).Trim()) }
}

# One lookup, given a few seconds. The distro's own resolver, exactly as a build would use it.
$check = @'
if timeout 8 getent hosts registry.npmjs.org >/dev/null 2>&1; then echo DNS_OK; else echo DNS_BAD; fi
'@

if ($Restore) {
  $r = Invoke-DistroSh -AsRoot @'
set -e
conf=/etc/wsl.conf
[ -f "$conf" ] && sed -i '/^generateResolvConf[[:space:]]*=/d' "$conf"
rm -f /etc/resolv.conf
echo RESTORED
'@
  if ($r.code -ne 0 -or $r.out -notmatch 'RESTORED') { throw "could not restore WSL's DNS settings in $Distro" }
  Write-Host "DNS in $Distro handed back to WSL. It takes effect when the distro next restarts (start.ps1 -Stop, then Start)." -ForegroundColor Green
  return
}

if (-not $Force) {
  $c = Invoke-DistroSh $check
  if ($c.out -match 'DNS_OK') {
    if (-not $Quiet) { Write-Host "DNS in $Distro is working." -ForegroundColor Green }
    return
  }
  Write-Host "!  $Distro can't look up names (WSL's DNS relay isn't answering; a VPN is the usual cause)." -ForegroundColor Yellow
}

$lines = ($Servers | ForEach-Object { "nameserver $_" }) -join "`n"
# The only values placed in this script are the addresses checked above.
$fix = @"
set -e
conf=/etc/wsl.conf
touch "`$conf"
sed -i '/^generateResolvConf[[:space:]]*=/d' "`$conf"
if grep -q '^\[network\]' "`$conf"; then
  sed -i '/^\[network\]/a generateResolvConf = false' "`$conf"
else
  printf '\n[network]\ngenerateResolvConf = false\n' >> "`$conf"
fi
rm -f /etc/resolv.conf
cat > /etc/resolv.conf <<'RESOLV'
# Written by BitBull (scripts/bitbull-wsl/ensure-dns.ps1): WSL's own DNS relay was not answering.
# To hand DNS back to WSL: ensure-dns.ps1 -Restore
$lines
RESOLV
chmod 644 /etc/resolv.conf
echo FIXED
"@
$r = Invoke-DistroSh -AsRoot $fix
if ($r.code -ne 0 -or $r.out -notmatch 'FIXED') { throw "could not write DNS settings in $Distro ($($r.out))" }

$c = Invoke-DistroSh $check
if ($c.out -match 'DNS_OK') {
  Write-Host ("   Fixed: $Distro now asks " + ($Servers -join ", ") + " directly, and keeps doing so after a restart.") -ForegroundColor Green
  Write-Host "   (ensure-dns.ps1 -Restore undoes this; -Servers picks different ones.)" -ForegroundColor DarkGray
} else {
  Write-Host ("!  Still no name lookups in $Distro after pointing it at " + ($Servers -join ", ") + ".") -ForegroundColor Red
  Write-Host "   Your VPN or firewall may only allow its own DNS server. Run again with -Servers <that address>," -ForegroundColor Red
  Write-Host "   or disconnect the VPN for the build." -ForegroundColor Red
  throw "no DNS in $Distro"
}
