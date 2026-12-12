#!/bin/sh
# Squid external ACL helper: for a host that isn't on allowlist.txt, ask BitBull whether the
# user has approved it (Settings -> Network, or an agent request they allowed).
# One host per line in, OK or ERR out. Anything unexpected is ERR: the proxy fails closed.
# Started with the argument "mail" for port 993: BitBull then answers only for a mailbox the owner added.
# Started with "dav" for port 2080: only for a server the owner connected a calendar on.
# Started with "tg" for Telegram's own addresses: only while the owner's Telegram account is signed in.
BITBULL_URL="${BITBULL_URL:-http://bitbull-agent:8787}"
case "$1" in mail) extra="&mail=1" ;; dav) extra="&dav=1" ;; tg) extra="&tg=1" ;; *) extra="" ;; esac
while read -r host rest; do
  case "$host" in
    ''|*[!A-Za-z0-9.-]*) echo ERR; continue ;;
  esac
  r=$(curl -s -m 3 --noproxy '*' "$BITBULL_URL/internal/egress/check?host=$host$extra" 2>/dev/null)
  if [ "$r" = "OK" ]; then echo OK; else echo ERR; fi
done
