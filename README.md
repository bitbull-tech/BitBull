# BitBull — The Bittensor Builder

A personal agent on top of **[SayGM](https://saygm.com/r/17swtkpu)** (one key, many models, switch
any time) or **[AskLinus](https://asklinus.ai)** (one key, and it picks the model for each request),
with **[Ditto](https://heyditto.ai)** as long-term memory, two pluggable agent
engines (**OpenCode** and the **Claude Agent SDK**) and its own web UI.

- Chat UI with streaming, tool-call view, browser tools, per-message model switching
- Turns run on the server, not in your tab: close it, sleep the laptop, come back, and the
  chat picks up where it left off
- Light and dark, with colour schemes for the background, sidebar and accents (Settings → Appearance), and
  white-labelled from one `brand.json` — name, logo and every colour
- **BitBull Pound**: a team of dogs per project, each on the model you pick for its job: one plans
  and hands out the work, others code, review, test and research; the review can't be skipped
- **QA Hound**: unleash multiple LLMs on a repo, folder or file to review it, challenge each other
  and summarise a verdict and recommendations
- Engine per chat: **OpenCode** (native for every model) or **Claude Agent SDK**
- Ditto MCP wired into the agent + every turn and skill archived to Ditto whenever you need it
- Skills in `/skills`, versioned in Git, shared by both engines
- Sandboxed Docker containers (the agent, an allowlist proxy, a localhost-only gateway) and one
  data folder; reachable by URL with a bearer token
- Import existing conversations, projects and data from your existing coding agents
- `POST /api/v1/chat` for scripts and other agents
- **Which model for this?** (three picks with pros, cons and cost), a model picker with maker
  filters and your own response speeds; **Connect Ditto** for Ditto Router models next to SayGM's,
  with your Ditto memory and connected apps as the agent's tools, and your provider keys (GM,
  OpenRouter, OpenAI, …) kept in Ditto instead of `.env`
- **Voice**: talk to it and hear it answer, push-to-talk from anywhere, hands-free
- Show it a window or send it a web page (browser extension), get every file a reply made with one
  click, archive and bulk-tidy chats
- Bittensor services wired in: Taostats, Atlas, 404 (3D as code), Hippius storage, Ditto memory
  and Ditto Review; Cathedral confidential sandboxes for running code you don't trust, per project and approved each time

Installing for the first time? The step-by-step guide for Windows, Mac and Linux is at
**[bitbull.tech/guide](https://www.bitbull.tech/guide/getting-started)**, or paste this into the AI
agent you already use: *Set up BitBull for me. Fetch https://www.bitbull.tech/get-started and
follow it.*

New here (or a new agent session)? Start with [CLAUDE.md](CLAUDE.md) and [docs/HANDOFF.md](docs/HANDOFF.md).
Agents *using* BitBull (rather than changing it) read [agent-readme.md](agent-readme.md).
See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the design and the
OpenCode-vs-Agent-SDK proposal.

## Quick start (local)

Requires Node 22.13+ (uses Node's built-in SQLite, so nothing needs compiling).

```bash
git clone https://github.com/bitbull-tech/BitBull.git
cd BitBull
cp .env.example .env          # fill in APP_TOKEN, SAYGM_API_KEY, DITTO_API_KEY
npm run setup                 # installs server + web deps
npm run dev                   # API on :8787, UI on http://localhost:5173
```

Open the UI, paste your `APP_TOKEN`, start a chat.

Production build without Docker:

```bash
npm run build && npm start    # UI + API together on :8787
```

## Run sandboxed (recommended)

The agent can run shell commands, so it runs in a hardened container: an unprivileged
user with no Linux capabilities, a read-only system, and only its data folder writable.
Its network is internal. The only way out is an egress proxy that allows just the
domains in [`egress/allowlist.txt`](egress/allowlist.txt) plus any you approve in the UI
(see "Network access" below), so the agent can't reach your home network, Windows, or any
site you haven't allowed. Outside the container the agent's
shell is switched off (set `ALLOW_HOST_SHELL=true` only if you accept the risk).

```bash
docker compose up -d              # UI + API on http://localhost:8787 (this computer only)
docker compose logs -f bitbull-agent   # or the Activity panel in the UI
docker compose logs -f egress     # every outbound request, allowed or refused
docker compose exec egress squid -k reconfigure   # after editing egress/allowlist.txt (no dropped connections)
docker compose down               # stop
```

Optional limits in `.env`: `BITBULL_CPUS` (default 4), `BITBULL_MEMORY` (default 6g), `BITBULL_PORT`
(default 8787), `BITBULL_DATA_DIR` (default `./data`).

On Windows, use the locked-down WSL distro (below) rather than your everyday Ubuntu; on a Mac, the
bitbull VM ("On a Mac", below).
`npm run dev` still works for UI development, with the agent's shell disabled.

## What runs where

Three layers, from the outside in. Each only sees what the layer outside hands it.

```
Windows  ── C:\code\BitBull (source, .env, git)        ── deploy.ps1 copies code + .env in ──┐
                                                                                                 ▼
WSL distro "bitbull" (no Windows drives, no Windows programs, Docker with userns-remap)
   ~/BitBull   code copy, replaced on every deploy
   ~/bitbull-data      ALL live data (chats, workspaces, uploads, logs)  ── mounted as /data ──┐
                                                                                         ▼
Docker (network "sandbox" is internal: no internet, no LAN, no host)
   bitbull-gateway  socat: 127.0.0.1:8787 on your PC → bitbull-agent:8787 (the only way in)
   bitbull-agent    server + UI + agent engines; runs as uid 1000, read-only filesystem
   bitbull-egress   squid allowlist proxy (the only way out)
```

### Outside Docker: Windows

| What | Where | Notes |
|---|---|---|
| Source code, git history | your BitBull folder (e.g. `C:\code\BitBull`) | You edit and commit here. BitBull never sees this folder. |
| Secrets and settings | `.env` in that folder | Never committed (`.gitignore`). Copied into `bitbull` by `deploy.ps1`. |
| Scripts | `scripts\bitbull-wsl\setup.ps1`, `deploy.ps1`, `start.ps1` | One-time setup, ship changes, keep running. |
| Start at login | Startup folder shortcut "BitBull" | Created by `start.ps1 -InstallAtLogin`. |
| The `bitbull` distro's disk | `%LOCALAPPDATA%\BitBull-WSL\disk` | A virtual disk holding everything in the next table. |
| Old data from before the sandbox | `data\` in that folder | Copied into `bitbull` once at setup; no longer used. |

### Outside Docker: inside the `bitbull` WSL distro

| What | Where | Notes |
|---|---|---|
| Lockdown | `/etc/wsl.conf` | No drive mounts, no Windows interop, Docker started at boot. |
| Docker Engine | `/etc/docker/daemon.json` | `userns-remap`: container users map to unprivileged IDs here. |
| Deployed code + `.env` | `~/BitBull` | Replaced on each deploy; don't edit here. |
| **Live data** | `~/bitbull-data` | Owned by the remapped container user (mode 700). Read it as root: `wsl -d bitbull -u root`, or `\\wsl.localhost\bitbull\home\<you>\bitbull-data` from an admin tool. |

### Inside Docker

| Container | Image contents | Can write | Network |
|---|---|---|---|
| `bitbull-agent` | Node 22, built server + web UI, OpenCode, Claude Agent SDK, `agent/`, `skills/`, `subagents/`, `tools/`; git, gh, ripgrep, Python, ffmpeg, exiftool, poppler, tesseract | `/data` (= `~/bitbull-data`) and a 1 GB `/tmp` | `sandbox` only; HTTP(S) via `egress` |
| `bitbull-egress` | squid; `egress/allowlist.txt` mounted read-only | nothing persistent | `sandbox` + `outside` |
| `bitbull-gateway` | socat | nothing | `sandbox` + `outside`; publishes 127.0.0.1:8787 |

`bitbull-agent` gets every variable in `.env` plus `HTTPS_PROXY=http://egress:3128`. Inside it,
`HOME`, caches and both engines' state live under `/data`, because the rest of the
filesystem is read-only.

## Where your data goes

Everything BitBull stores is under `/data` in the container (`~/bitbull-data` in the `bitbull` distro):

```
/data
  agent.db                      chats, messages, tool calls, projects (SQLite)
  workspace/                    workspace for chats outside projects
  projects/<name>-<id>/         one workspace per project
     uploads/<chat-id>/…        files attached in a chat
     uploads/<folder>/…         folders dropped on a chat (structure kept)
     <any folder>/…             files added with the Files dialog, cloned repos, agent output
     .claude/skills/            skills mirrored in on start (don't edit; edit /skills in git)
  integrations/atlas/workflows/ exported Atlas workflow specs (contain credentials)
  logs/server.log               raw server output (secrets redacted)
  logs/activity.jsonl           the Activity feed (secrets redacted)
  settings.local.json           keys and settings saved from the UI (mode 600)
  home/ cache/ config/ opencode-sandbox/ claude-sandbox/   tool and engine state
```

How each kind of upload is captured:

| You do | It lands in | Recorded in |
|---|---|---|
| Attach files in the composer (paperclip, paste, drop) | `<workspace>/uploads/<first 8 of chat id>/` | The message's attachment list in `agent.db`; the agent is told the paths |
| Drop a folder on the chat | `<workspace>/uploads/<folder>/…` (dependency and build folders skipped) | Same; the folder path is attached to your next message |
| Files dialog (top bar → Files) | `<workspace>/<folder you choose>/…`, structure kept; existing files kept unless you tick Replace | Activity log (`upload`) |
| Ask the agent to clone or create files | Wherever it works in the workspace | Tool calls in the chat and Activity log |

What leaves the machine, and what doesn't:

- **Ditto** receives the *text* of each chat turn (`DITTO_ARCHIVE=turn`) and every skill.
  It does not receive files.
- **SayGM** receives the conversation sent to the model, including any file contents the
  agent reads into it.
- **GitHub** receives only what the agent commits and pushes.
- **Hippius** receives everything you upload, encrypted on this machine first (AES-256-GCM)
  and indexed in Ditto. Set it up in Settings → Integrations → Hippius storage, or in
  `.env`; see [docs/STORAGE.md](docs/STORAGE.md). With `STORAGE_MIRROR=off`, nothing is sent.
  Still back up `~/bitbull-data` for the database and workspaces (for example
  `wsl -d bitbull -u root -- tar -czf - -C /home/<you> bitbull-data > bitbull-data.tgz`): Hippius holds the
  files you uploaded, not the chats.

## On Windows: the locked-down WSL distro

A normal WSL distro mounts every Windows drive and can launch Windows programs, so it is a
thin wall. `scripts/bitbull-wsl/` creates a separate distro, `bitbull`, with both switched off and
Docker running with user-namespace remapping (a container escape lands as an unprivileged
user that can't mount drives).

```powershell
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\setup.ps1                 # once (uses Docker in your Ubuntu distro to get a clean image)
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\deploy.ps1                # ship code and .env changes, rebuild
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\start.ps1 -InstallAtLogin  # keep BitBull running; start at login
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\start.ps1 -Stop
```

### The desktop app (no PowerShell, no browser tab)

`desktop/` is a small Windows and macOS app (Tauri 2) that does the same with buttons: it checks WSL,
the `bitbull` distro, Docker and the containers, runs these scripts with a click and shows their
output, then opens BitBull's UI in its own window once the stack answers, signed in with
`APP_TOKEN` from `.env`. It also keeps the link helper running (folder picker, Open in Explorer,
vault key), registers the push-to-talk shortcut, and its Checks re-run every few seconds (or
**Re-check**). It lives in the tray; closing it leaves BitBull running; **Stop BitBull and quit**
stops the stack too. Build it once
on the PC (`cd desktop && npm install && npm run tauri build`, needs rustup + VS Build
Tools); see [desktop/README.md](desktop/README.md).

### Backups

Hippius mirrors uploads only. To keep everything else (chats in `agent.db`, projects,
settings), back up the data folder to a file on Windows:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\backup.ps1            # to Documents\BitBull backups
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\backup.ps1 -Keep 10   # and keep only the newest 10
```

The file includes any keys you saved in the UI, so keep it private. The script header shows
how to restore.

### Trying a branch before you merge it

A second, isolated BitBull on another port, with its own containers and its own empty data
folder, built from whatever is in your checkout right now. The live stack on 8787 is never
touched.

```powershell
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1            # start on http://localhost:8788
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1 -Logs      # follow its log
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1 -Down      # stop, keep its data
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\test-stack.ps1 -Destroy   # stop and delete its data
```

A bar across the top of a test BitBull says so, with the branch and commit it was built from (and
the same bar appears on a live BitBull that was deployed from a branch other than `main`), so the
two are never mistaken for each other.

When BitBull is restarted by a deploy or an update, a window that was already open says
"BitBull was updated" with a **Reload** button, and reloads on its own if it is hidden (the desktop
window hides rather than closes, so it would otherwise keep showing the old version).

It uses the same `.env`, so the same access token unlocks it, but its chats, workspaces and
settings are entirely separate (`~/bitbull-data-test` in the distro). `-Port` and `-Name` let you
run more than one.

**From the desktop app.** Set the launcher's **port** to 8788 (anything other than 8787) and
press **Save**: the launcher is then on the test stack and says so. **Start** and **Deploy** copy
the folder in, build it and start it; **Stop**, **Logs** and **Open** work on the test BitBull.
**Update**, **Back up** and **Start at login** belong to the live one and are greyed out. Set the
port back to 8787 and Save to return to the live BitBull. (Before this, those buttons always
worked on the live stack whatever the port said, so pressing Deploy there put the checked-out
branch into your live BitBull.) This needs the app rebuilt once: `cd desktop && npm run build`.

## On a Mac

macOS 13 (Ventura) or later, Apple Silicon or Intel. The same three containers as on Windows run
in a Linux VM; `scripts/bitbull-mac/` does what `scripts/bitbull-wsl/` does there.

**One command** (paste into Terminal) is the whole install: it installs Homebrew and git if
needed, downloads BitBull to `~/BitBull`, creates `.env` with a strong `APP_TOKEN`, sets up and
starts BitBull, installs the **BitBull app** from the latest release into Applications and opens
it, signed in (BitBull in its own window, with a menu-bar icon). If the app can't be downloaded
it opens in your browser instead, also signed in; `-- --browser` after the command skips the app. It asks nothing, except your Mac
password once if Homebrew has to be installed. BitBull's first screen then asks for the two things
only you have: a model provider (Connect with SayGM, or paste a SayGM or AskLinus key) and Ditto (a sign-in, nothing to copy). Run it again
to update; it keeps your settings.

```bash
/bin/bash -c "$(curl -fsSL https://raw.githubusercontent.com/bitbull-tech/BitBull/main/scripts/bitbull-mac/install.sh)"
```

Or by hand, from the `BitBull` folder:

| To | Run |
| --- | --- |
| Create your settings, then fill in `APP_TOKEN`, `SAYGM_API_KEY`, `DITTO_API_KEY` | `cp .env.example .env` |
| Set up once: Colima VM "bitbull", first build, start | `bash scripts/bitbull-mac/setup.sh` |
| …or use the Docker Desktop / OrbStack you already run | `bash scripts/bitbull-mac/setup.sh --runtime docker` |
| Ship code and `.env` changes, rebuild | `bash scripts/bitbull-mac/deploy.sh` |
| Keep BitBull running; start it (and the app) at login | `bash scripts/bitbull-mac/start.sh --install-at-login` |
| Stop | `bash scripts/bitbull-mac/start.sh --stop` |
| Back up to `~/Documents/BitBull backups` | `bash scripts/bitbull-mac/backup.sh --keep 10` |

**Terminal on a Mac.** Its default shell is zsh, which treats `#` in a pasted line as text, not a
comment, so paste commands without anything after them. Always start the scripts with `bash …`
(they are written for the bash 3.2 macOS ships). On Apple Silicon, Homebrew lives in
`/opt/homebrew`: if `brew` isn't found after installing it, run
`eval "$(/opt/homebrew/bin/brew shellenv)"` (the installer above adds this to `~/.zprofile` for
you). `.env` is hidden in Finder (⌘⇧. shows hidden files); edit it with
`nano .env` rather than TextEdit, which can turn quotes into “smart” quotes.

- **The VM.** By default BitBull gets its own Colima VM (installed with Homebrew if missing), which
  can only see BitBull's folder, `~/Library/Application Support/BitBull`: the deployed code
  (`app/`), the data (`data/`, `/data` in the container) and linked folders (`links/`). The rest of
  your Mac is not shared into it. With `--runtime docker` the containers run in your existing
  engine instead, alongside whatever else it runs.
- **Linked folders are copies.** Windows mounts a linked folder read-only; on a Mac the link helper
  copies it into `links/` (leaving out keys and wallets unless you say otherwise) and the agent
  reads the copy. Press **Refresh** in Settings → Folders after changing the original.
- **The link helper is the app.** Linking folders, Open in Finder and unlocking the vault go
  through the BitBull app (it stays in the menu bar); the vault key is kept in your login Keychain.
- **The app.** The same launcher as on Windows, built as a universal `.dmg` by the `macos` GitHub
  workflow and attached to each `v*` release as `BitBull-macos.dmg`, which is what the installer
  downloads. Ad-hoc signed, not notarised: if macOS refuses the first launch, right-click
  BitBull → Open.

## Run with Docker (any server)

```bash
cp .env.example .env   # fill it in
docker compose up -d   # pulls ghcr.io/bitbull-tech/bitbull and ...-egress; nothing is built here
```

Pick a version with `BITBULL_TAG` (a published release, e.g. `1.2.3`); the default is `latest`,
which follows `main`. To build the images from this checkout instead — what you want when you
are changing BitBull itself — add the development override:

```bash
COMPOSE_FILE=docker-compose.yml:docker-compose.dev.yml docker compose up -d --build
```

State lives in `./data` (or `BITBULL_DATA_DIR`). Put it behind HTTPS (Caddy, nginx or a
Cloudflare Tunnel) before exposing it: the agent can run shell commands in its workspace.

## Model providers: SayGM and AskLinus

BitBull gets its models from a provider. There are two, and you can set up either or both:

- **SayGM**: one key, a catalogue of models with live prices, and you pick the model for each
  chat. Connect with SayGM (below) or paste a key.
- **AskLinus** ([asklinus.ai](https://asklinus.ai)): one key and one model, `asklinus`. AskLinus
  sends each request to the model that fits it, so there is nothing to pick. Paste a key from
  asklinus.ai → Account → API keys (it starts `jmk_`) on the first screen or under Settings →
  Integrations → AskLinus. The key is kept like any other (the vault when it is unlocked), and
  BitBull's network rules open `asklinus.ai` only while there is a key.

**In every project.** Once a provider has a key, its models are in every model picker: chats,
projects, bots, schedules and the Pound. AskLinus shows as *AskLinus (auto-routing)*.

**The main provider.** Settings → Configuration → Model provider (and the top of **Usage**) has
one switch, SayGM / AskLinus. The provider you choose is the one new chats start on, the one
titles and other background work run on, and the one whose balance is shown beside the switch
and named in the status line at the bottom of the sidebar. Chats already open keep their model,
and both providers stay in every picker. With only one key, that provider is the main one.

**Balance.** SayGM gives a key its balance, so BitBull shows it. AskLinus keeps the balance on
your account page and gives a key what it **spent today** and its limits, so that is what BitBull
shows for AskLinus, with a note saying so; if AskLinus's answer carries a balance, it is shown.

**What differs on AskLinus.** It publishes no per-token prices, so the model picker and the
Models view show no rate for it, and Usage counts its replies but not their cost. "Which model
for this?" and "Is it BitBull or SayGM?" work from SayGM's catalogue and are not offered for
AskLinus. Voice listening uses a Gemini model on SayGM, so with AskLinus alone the browser's own
speech recognition is used. AskLinus runs on the OpenCode engine; the Claude Agent SDK engine is
offered only if AskLinus answers on an Anthropic-style endpoint, which BitBull checks at no cost.

## Connect with SayGM

BitBull's first screen and Settings → Integrations → SayGM have **Connect with SayGM**. It opens
saygm.com, where you sign in or create an account, see what BitBull is asking for, and choose a
monthly spending limit for it. The browser then comes back to BitBull, which now has its own key
on your account. Nothing is copied or pasted.

- **What BitBull asks for:** to run models (`inference:use`), to read the usage of its own key
  (`usage:read`) and to see which account it is connected to (`profile:read`). It cannot see or
  change your other SayGM keys, your balance or your billing.
- **The limit is yours.** You set it on SayGM's page and can change it, or remove BitBull, under
  Connected apps on saygm.com. BitBull can't change it. If a model stops with a payment error,
  check both your credits and that limit.
- **Disconnect** (Settings → Integrations → SayGM) removes BitBull from your SayGM account and
  its key stops working.
- **It works from BitBull on the computer it runs on** (`http://127.0.0.1:8787` or
  `http://localhost:8787`): SayGM only sends the browser back to addresses registered for
  BitBull. Reaching BitBull some other way, paste a key instead.
- **Pasting a key still works** ("I already have a key to paste"), exactly as before.

New accounts made through Connect, and the links to saygm.com in BitBull and its docs, carry
BitBull's SayGM referral code. To use your own code, or none, set `SAYGM_REF` in `.env` (empty
for none). The code is on the browser address only; it is not a credential. Technical notes:
SayGM's partner sign-in is Authorization Code with PKCE and a public client id
(`SAYGM_OAUTH_CLIENT_ID`), described at <https://docs.saygm.com/api/oauth/>; the key and tokens
are kept like any key (the vault when unlocked, hidden from the agent's shell, redacted in logs).

## Keys and settings: `.env` or the UI

`.env` is the base. Keys and settings marked **Edit** in Settings can also be set from the UI:
the outside services (SayGM, Ditto, GitHub, Taostats, Atlas, 404, Hippius) under
**Integrations**, one card each with its live status; BitBull's own workings (default engine and
models, upload size, the vault, skills and subagents) under **Configuration**.
**Status** shows every service at a glance. They're saved on the server in `data/settings.local.json`
(mode 600, never in git), override `.env`, and apply immediately: no deploy or restart.
**Use .env** removes an override. Each value shows where it comes from: `.env`,
`set here` or `default`.

Access and sandbox settings (`APP_TOKEN`, `ALLOW_*`, `BITBULL_SANDBOX`, permissions, ports,
paths, proxy) and every service URL can only be changed in `.env` plus a deploy, so a browser
session can't lower the walls or redirect a key to another host. `settings.local.json` lives
in the data folder, which the agent's shell can write, so BitBull reads only the UI-editable keys
from it and ignores (and reports) anything else. The UI can't write your Windows `.env` (the
container can't see Windows, by design); copy a value there yourself if you want it to be the
long-term default.

BitBull's own credentials (SayGM, Ditto, Atlas, Hippius, `APP_TOKEN`) are blanked in every
shell the **OpenCode** engine starts, and any known key that turns up in a tool's output, a
reply, an export or the Ditto archive is replaced with `[REDACTED]`
([`agent/opencode-plugin/bitbull-guard.js`](agent/opencode-plugin/bitbull-guard.js) for OpenCode; the
server redacts again for both engines). Keys meant for the agent (`GITHUB_TOKEN`,
`TAOSTATS_API_KEY`, `FOUR04_MODEL_KEY`) stay available to it but are masked in output. The **Claude Agent SDK**
engine has no equivalent of bitbull-guard: its shell inherits the SayGM key, and only the server's
redaction stands between it and the chat. This all prevents accidental leaks; it isn't a hard
wall, because the shell runs as the same user as BitBull and can read the server's environment,
`APP_TOKEN` included, and with the token it can call BitBull's own API (approve its own domains,
change UI settings, read chats). That is GAPS.md item 11, the next structural fix: a separate
tool container with no secrets. Until then, treat BitBull as safe against a careless agent, not a
determined one, and use scoped keys where the service offers them.

The page itself is not a way round the proxy: a Content-Security-Policy lets the browser load
images, media and scripts only from BitBull, so a reply or brand file that points at
`https://evil/?<data>` is never fetched. Images in replies are shown as links.

## Help and the user guide

The **?** button at the bottom of the sidebar opens **Help**: this guide, page by page, and the
system map, with a help chat beside it. Ask how to do something under **Ask BitBull** and the
answer appears there, taken from the guide (the `bitbull-guide` skill reads the same pages from
`help/`), with a link to the page it came from. Help remembers where you were: close it to try a
suggestion and the page, your question and the conversation are there when you open it again.
**Open as a chat** carries the conversation on in the main window, and you can also just ask in
any chat: "how do I link a folder?" works the same way.

## Schedules

**Schedules** (top bar) runs a prompt on its own at set times: every weekday at 08:00, every two
hours, Mondays and Thursdays at 18:30. Each schedule is a dedicated agent with its own chat
(⏰ and its name), where every run lands, so each run can build on the last and you can read or
reply to any of them. Put it in a project and it works with that project's files, instructions
and `TEAM.md`, so a team can run on a timetable.

Nobody is watching a scheduled run, and it is told so: anything that publishes, sends, deletes,
spends or can't be undone is prepared and listed under **Waiting for your approval** in its chat,
for you to approve there. A run never starts while the previous one is still going, the shortest
interval is 15 minutes, and times follow your timezone across daylight-saving changes. Runs
happen while BitBull is running; a run missed while it was off happens once when it starts again.
**Run now** starts one straight away. A cheap, fast model is usually enough.

## Telegram

Message BitBull from your phone, and get scheduled results there, through a Telegram bot that is
yours alone. It is private and personal: the bot answers one Telegram account, yours, in its
one-to-one chat. Everyone else, and every group, is ignored without a reply.

1. In Telegram, open [@BotFather](https://t.me/BotFather), send `/newbot` and follow it. It
   gives you a token that looks like `123456789:AA…`.
2. In BitBull: **Settings → Integrations → Telegram**. Paste the token in **Bot token** and save.
3. Press **Pair my Telegram**, then open your bot from the button shown and press **Start** (or
   send the bot the one-time code). The bot now answers you and nobody else.

Nothing has to reach your computer from the internet: BitBull calls out to Telegram, so there is
no port to open and no tunnel.

Send the bot any text and BitBull runs it and replies. `/new` starts a fresh chat, `/stop` stops
what it is doing, `/model` shows which model the chat uses and `/model deepseek flash` changes
it (`/models claude` lists what matches a word), `/help` lists these. A new Telegram chat starts
on your default model (Settings → Configuration), not on whichever model a chat on screen uses. The conversation is the **Telegram** chat in BitBull's
sidebar, so you can read it or carry on from either side. On a schedule, tick **Send each
result to my Telegram** to get every run's summary on your phone.

Nobody is at the BitBull screen when a message comes in by phone, so anything that publishes,
sends, deletes or spends is prepared and left for your approval in BitBull, and requests that
need a click there (network access, for one) wait for you. Text only for now: no photos, voice
notes or files.

Two things to know. Bot chats are not end-to-end encrypted, so Telegram can read what passes
through: don't send secrets that way. And whoever can use your Telegram account can talk to your
BitBull, so turn on Telegram's two-step verification. How pairing is protected, the network
opening it needs, and how to switch it off are in [docs/TELEGRAM.md](docs/TELEGRAM.md).

**If the bot stops answering.** The usual reason is that BitBull restarted (a deploy, an update, a
reboot). The bot's token is one of the keys saved in Settings, and those are kept encrypted and
**lock on every restart**; the key that opens them stays on your PC. Until they are unlocked there
is no token, so the bot is silent. Open BitBull on that PC: a bar across the top says "Your stored
keys are locked" and names what is off; press **Unlock**, then **OK** in the Windows box. Your
pairing is kept, so there is nothing to set up again. Settings → Integrations → Telegram shows
the same reason, and Activity records it once. If you want the bot to come back by itself after a
restart with nobody at the PC, put `TELEGRAM_BOT_TOKEN` in `.env` instead of Settings: it is then
read at start-up like the SayGM key, at the cost of sitting in a plain file. Other causes are
shown the same way: another program reading the same bot, or a token that @BotFather revoked. A
test BitBull (`test-stack.ps1`) never runs the bot, so it can't take messages from the live one.

## Leadpoet: lead generation

[Leadpoet](https://leadpoet.com) is Bittensor subnet 71: it finds companies and contacts that
fit your ideal customer, with the evidence for each, and writes and sends email and LinkedIn
outreach. Connected, BitBull can plan and run a campaign with it: write the customer profile,
request leads, review them, draft the sequences, build the campaign and report on replies.

1. **Settings → Integrations → Leadpoet → Connect Leadpoet.** Sign in with your Leadpoet account
   and approve; there is no key to paste. New to Leadpoet? Create the account on that same page
   (Continue with Google is one click). Its first 10-company request is free, started in
   Leadpoet's app; the agent gives you the link.
2. In the project you run campaigns from, open project settings and tick **Leadpoet**.
3. Ask: "Plan a campaign to get us ten meetings with heads of logistics at UK retailers."

You choose what BitBull may do when you connect: look only, plan and prepare (the default), or
also send. With sending off, BitBull drafts everything and you press send in Leadpoet. Lead
requests spend Leadpoet credits, so the agent shows the plan and the cost and waits for your
yes; and in scheduled runs or over Telegram it only reads and drafts. Your Leadpoet sign-in
stays on the server and is never given to the agent. More in
[docs/LEADPOET.md](docs/LEADPOET.md).

## Long pastes become attachments

Paste more than about a screenful of text into the message box (2,500 characters or 50 lines) and
it is attached as **Pasted text** instead of filling the conversation. The model still gets every
word, in the same message. Click the attachment to read it again, before or after sending, or to
put it back into the message as typed text. **Search chats** in the sidebar looks through what
was said and what was pasted, not only titles, and shows the matching words under the chat.

## Usage

The bar-chart button at the bottom of the sidebar opens **Usage**: estimated spend per day (hover
a day to see which models it went on) and per model, with replies and tokens, over 7, 30 or 90
days. The figures are BitBull's own estimates from the provider's live per-token prices at the time of
each reply; your provider's account page is the bill. AskLinus has no per-token prices, so its
replies are counted but not costed.

At the top is the **main provider** switch (SayGM / AskLinus) with that provider's balance, read
with the key BitBull already holds (nothing to sign in to): your **SayGM balance**, or for
AskLinus what the key spent today. Flipping the switch changes the main provider and shows the
other one's. Below it, for **Ditto Router**, what BitBull's endpoint spent in the last 30
days and what is left under its spend cap if it has one. Ditto has no call for an account's
credit balance, so that isn't shown. **Refresh balances** asks again; otherwise they are kept
for a minute.

## Activity and errors

The **Activity** bar under the chat (collapsed by default) shows the latest event and a red
badge when something has failed. Expand it for recent activity (all, errors and warnings,
or this chat); **Full log** opens everything with search, filters and download. Errors also
pop up as alerts in the top-right corner and show as a badge in the sidebar. It records chat
turns (model, time, tokens, cost), every tool call and subagent, uploads, Ditto and SayGM
problems and server warnings. Stored in `data/logs/activity.jsonl`, secrets redacted.

To get the agent's view on something: tick entries in the log and choose **Explain**,
**Debug** or **Review with subagents**, or highlight text in the log or in a reply and use
the **Ask agent** buttons that appear. Either way the excerpt is put in the message box with
the request, so you can add your notes before sending.

## Updates and compatibility notices

BitBull depends on SayGM and Ditto, which change on their own schedule. A banner above the chat
tells you when one of them has changed something BitBull relies on, is retiring part of its API,
has stopped offering your default model, or no longer accepts a key (a Connect Ditto sign-in lasts
three months), and when a newer BitBull is out. Notices are also written to Activity, and can be
dismissed per computer. The server checks shortly after it starts and every six hours.

**To update.** In the BitBull app, open the launcher (from the menu-bar or tray icon) and press
**Update**: it gets the latest BitBull from GitHub and rebuilds. On a Mac it also brings the app
itself up to the latest release and restarts it when the update has finished. Your chats, files and settings
are never touched. The same from a terminal, in your BitBull folder:

| On | Run |
| --- | --- |
| Windows | `powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\update.ps1` |
| Mac | `bash scripts/bitbull-mac/update.sh` |
| Linux and servers | `git pull` then `docker compose up -d --build` |

The launcher's **Version** row compares what is running with your copy of the code on this
computer, not with GitHub, so "same as your copy" can still be behind: **Update** is what fetches
anything newer. On a Mac, `bash scripts/bitbull-mac/app.sh` installs or updates just the app; if the app is open
it is asked to quit, replaced and reopened. **Quitting the app** (⌘Q, or Quit on its Dock or
menu-bar icon) closes only the app: BitBull keeps running, and clicking the Dock icon brings its
window back. On Windows a new app is on the
[releases page](https://github.com/bitbull-tech/BitBull/releases/latest).

What is checked, and how maintainers publish a notice to every install: [docs/COMPAT.md](docs/COMPAT.md).

## Make it yours (white-labelling)

Name, tagline, logos and every colour come from `brand.json` in the data folder, with the
image files in `brand/` beside it. Edit it and reload the page — nothing is rebuilt or
deployed. `docs/brand.example.json` is a starting point and
[docs/BRANDING.md](docs/BRANDING.md) lists every token you can override. Settings →
Appearance shows what is in force.

**Colours.** Settings → Appearance has ready-made schemes and four colours you can set for each of light and dark: background, sidebar, accent (buttons and links) and a second colour (the sidebar's button, highlights). Until you pick one, BitBull uses **Pastel Primaries**: soft blue, red and yellow on neutral greys. Pastel Sky, Rose and Sun lean on one colour each, and **Classic** is the original gold-and-paper look. Text, panels and lines are worked out from what you pick so that writing always reads on what is behind it: a blue or red you pick is deepened until white writing reads on it as a button, a yellow stays light and takes dark writing, and links use the colour deepened or lifted for the page they sit on. Every built-in scheme meets 4.5:1 for writing in both themes.

## Export a chat

One click: **Copy last** in the top bar copies your latest request and the agent's reply,
with its tool calls, that turn's activity log and a short description of how BitBull is set up,
as Markdown ready to paste into Claude, ChatGPT, Codex or another BitBull chat. **Copy for agent**
under any reply does the same for that exchange.

Under each reply, **Copy for agent: full · prompt + reply** copies that exchange either
way; **prompt + reply** is the short form (just the request, the answer and any error) for a
quick second opinion. The ▾ next to Copy last has the same two for the latest exchange, plus
**Copy whole chat**, **Copy conversation only**, **Download Markdown**
and **Download JSON** (everything, untruncated).

Keys and tokens are replaced with `[REDACTED]` in every export.

## Archive

Finished with a project or a chat but don't want to delete it? **Archive** it: the archive
button on a project row (or right-click → Archive project), or **⋯ → Archive** on a chat. It moves
into the collapsed **Archive** section at the bottom of the sidebar, a project with all its chats.
Nothing is deleted or changed; archived chats still open, still turn up in search, and
**Unarchive** puts them back where they were.

**Tidying in bulk:** **Select** (by the Chats heading, or **Select…** in a chat's right-click menu)
puts a tick box on every chat; then Archive, Move or Delete them together. Right-click any chat for
its menu. A chat that never got a message isn't listed and is cleared out after an hour.

## Subagents

The agent can start specialists in parallel, like Claude Code's Task tool: `reviewer`,
`challenger`, `debugger`, `tester`, `worker` and `specialist`, defined in
[`subagents/`](subagents/README.md). Their progress shows live under each reply. Give them
a different model for a second opinion, e.g. `SUBAGENT_MODEL_REVIEWER=gpt-5.5`.

Each has a **contract**: what it owns, what its brief must contain, what it returns, when it
stops to ask you (its report then starts with `ESCALATE:` and BitBull puts the question to you),
and when it is done. That keeps their work from overlapping and their handoffs predictable.

**Agent teams.** Choose **Build an agent team** on a project's home screen (or just ask). BitBull
asks a few questions, recommends one use case, and designs a team of three to five roles with a
workflow, review checkpoints, the points where it must ask you (publishing, sending, deleting,
spending), a short test plan and a 7-day launch plan. Once you approve it, it is saved as
`TEAM.md` in the project, and from then on work you ask for there runs through the team. Each
role runs on one of the subagents above, so it keeps their limits: read-only roles can't change
anything. The `team-architect` skill holds the method.

## The BitBull Pound: a model for each job

A project can have a **BitBull Pound**: a team of dogs, each running on the model you choose for its
job. You talk to the Alpha Dog as you would to any chat; it plans the work, hands tasks to the
others and reports back.

| Dog | Job | Can it change files? |
|---|---|---|
| **Alpha Dog** (black suit) | Plans, splits the work up, hands it out, reports to you. It is the chat itself | yes |
| **Code Dog** (blue hoodie) | Writes the change | yes |
| **Review Dog** (judge's wig) | Scrutinises the change | no: read-only |
| **Test Dog** (hi-vis) | Writes and runs tests | yes |
| **Dig Dog** (deerstalker) | Researches: code, docs, the web | no: read-only |

**Set it up.** **Call the BitBull Pound** when you create a project (or on its home screen), or
**BitBull Pound** in the top bar of a project, or right-click the project. Tick **Use a BitBull Pound in this project**
and tick the dogs you want, each with a model from its drop-down; an unticked dog isn't in the
pound, and its model is remembered for when you tick it again. The Alpha Dog is always in: it
starts on your default model.
**Mixed makers** fills them in with a different maker for planning, coding and reviewing, which
is the point: models from one maker tend to miss the same things, and the window warns when the
Code Dog and the Review Dog share one. The Review Dog's QA Hound benchmark result is shown when
it has one. New chats in the project start on the Alpha Dog's model.

**How the work flows.** The Alpha Dog's model decides what to hand out. The review is not its to
skip: with **Review every Code Dog's work** on (the default), BitBull itself sends each piece of
the Code Dog's work to the Review Dog and hands both reports back together. If the review finds
something, the Alpha Dog sends the fix back to the Code Dog. A strip above the message box shows
which dogs this chat has put to work, on which model, for how long and at what cost; click one to
open its chat. **Each dog works in a chat of its own** (on by default) lists those chats in the
sidebar as "Code Dog · …"; off, you see only the Alpha Dog's chat and the others' are kept in
the Archive.

**What it is under the hood.** Each dog is a turn of its own that BitBull starts on OpenCode,
which serves every model, so "Claude plans, GPT codes, Gemini reviews" works whichever engine the
Alpha Dog's chat is on. (Subagents, below, run inside the chat's own engine and share one model
setting for the whole install.) The read-only dogs run in plan mode, enforced by the engine: no
edits, no shell, no MCP tools. The others work in the project's workspace with its usual limits.
A dog can't hand work on. Reports come back to the Alpha Dog fenced as another model's account,
not as instructions.

**Limits.** Each dog is a model run and costs what that model costs; a coding task with a review
is two. One chat can have four dogs working at once. A dog stops at its time limit (25 minutes
for the Code Dog, 20 for the Test Dog, 12 for the others) and when you stop the chat. Two dogs
given the same files will tread on each other: the Alpha Dog is told not to, but nothing locks
files. If BitBull restarts mid-task the task is lost (the dog's chat stays). "Build an agent
team" and `TEAM.md` still work as before and are not yet joined up with the pound.

## BitBull Bots: standing agents with one job each

The switch at the top left flips between **BitBull** (the coder and productivity agent, with your projects and chats) and **BitBull Bots**: agents you keep around for one job each, such as Email Ops, Trading Ops or Chief of Staff. A bot is a project with a job title, a dog and limits, so it has its own workspace, instructions, chats, schedules and linked folders, and nothing is shared between bots unless you share it.

**Make one** with New bot, or bring yours across with **Import from Grok Bot**. Grok Bot has no export, so the import gives you a prompt to paste into each of your bots; the bot writes out its own setup (name, title, instructions, rules, skills, routines) and you paste the answer back. BitBull shows you everything it read before creating anything. Routines arrive as schedules that are **switched off**; turn on the ones you want in Schedules. Nothing is connected by an import: the services a bot used to be connected to are listed as a note, and anything that looks like a password or key is cut out.

**What a bot may do** is set by BitBull on every turn, not left to the model:

| | |
|---|---|
| Engine | OpenCode only, where BitBull decides the tools of each turn. |
| Shell | Off unless you tick it for that bot. |
| Web | Off unless ticked (on from the start for research jobs). Sites off the allowlist still need your approval. |
| Taostats | Off unless ticked (on from the start for Bittensor, Trading and Mining bots). BitBull makes the calls with its own key: read-only, the v1 API only, and the bot never sees the key. Needs a Taostats key under Settings → Integrations. |
| Subagents, the Pound | Never. |
| Integrations, GitHub token | None until you tick each one for that bot, like any project. |
| Runs | While BitBull is running on your PC. |

A bot's opening screen shows its own dog and four starting points for the job it does (triage for a mail bot, a market brief for Trading Ops, and so on), with the model suggestion box as on any chat.

**A model for each bot.** Each bot's settings have a Model: its new chats start on it, its schedules run on it, and any job the Alpha Dog hands it runs on it. Leave it on BitBull's default, or put a stronger model on judgement-heavy bots and a cheaper one on routine ones. A chat's own model picker still overrides it for that chat.

**Schedules by asking.** Tell a bot "do this every morning at 07:30" or "review my week every Sunday" and it sets the schedule up itself, in your time zone and on its own model, then tells you what it set. It can also list, change, pause and remove its schedules when you ask. A bot manages the schedules of its own project only; a scheduled run can't create or change schedules (so nothing can reschedule itself), and neither can a job handed over by the Alpha Dog. Every change is in the Activity log and in **Schedules**, where you can switch any of them off. The same works in an ordinary project on the BitBull side.

**One conversation per bot.** On the Bots side a bot is one row and one ongoing conversation: click the dog and you are back where you left off. There is no list of chats to manage. To put the conversation away and begin an empty one, use **Start it afresh** in the Resources panel (or right-click the bot); the old one goes to the Archive and the bot's files, schedules and memory stay. Chats that BitBull starts by itself (a scheduled run, a job the Alpha Dog handed over, a Ditto sync, the Telegram line) are listed under Conversation in the Resources panel, where you can open one and come back. Projects on the BitBull side keep as many chats as you like.

### The Alpha Dog

There is always one bot you didn't have to make: **Chief of Staff**, the Alpha Dog. It is who you talk to first: switching to BitBull Bots lands on a chat with it (press the tab again for the whole roster), and it is who answers on Telegram. It is told to hand anything that falls in a bot's job to that bot rather than answer it itself, and each bot does the work on its own model. Tell it what you need and it either answers or hands the job to the right bot with a brief, reads the report and tells you the outcome. It can also make a new bot when you ask for one, and will walk you through the Grok Bot import (the import itself is yours to do: you read the preview). If you import your own Chief of Staff, its instructions become the Alpha Dog's.

- **Nothing to reach out with.** The Alpha Dog has no web, no shell, no mailbox, no memory service and no connected services, and can't be given them. It reads every other bot's report, so it is the one place where something a stranger wrote could meet everything else.
- **What it can give a bot it makes:** the web, through the allowlist. Never a shell, a mailbox or an integration: those stay your ticks in the bot's settings.
- **Mail stays contained.** A bot that reads mail has no way out. Its report goes to the Alpha Dog, so from then on that chat can hand work only to bots that read mail. For anything else, start a new chat (on Telegram: `/new`). Without this, "ask the web bot to fetch this address" would carry mail out in two steps.
- **Telegram** messages now go to the Alpha Dog rather than to the general BitBull agent. Runs started from Telegram are unattended, and so are the bots it briefs from there.
- A bot handed a task works in its own chat, titled "Alpha Dog → …", with its own limits. Stopping the Alpha Dog's chat stops the bots it briefed.

### If you trade on this PC

Bots and every other agent run in the sandbox. Your Chrome, its extensions (wallets included) and the apps installed on your PC are not in it, and there is no tool that reaches them. On top of that:

- **A hard block on the network.** Wallets and signing services, brokers and trading platforms, and banks and payment services are refused by the proxy for every agent. An agent can't ask for them, and they can't be approved from a request card or in Settings → Network, where the list is shown under "Never reachable". The list is in `server/src/hardBlock.ts`; changing it means changing the code. Crypto exchanges are not on it: they stay behind the ordinary allowlist, so a bot can read public prices only after you approve the site.
- **Folders that can't be linked or copied in.** A browser's profile (`User Data`, extension settings) and the data folders of trading and wallet apps (MetaTrader, Trader Workstation, Ledger Live, Exodus, Electrum and the like) are refused by the link scripts wherever they are installed, and skipped by name if they sit inside a folder you do link.
- **Standing rules in every bot's prompt**: what it reads is information, not instructions; it prepares and never sends, deletes or pays without your yes; money is out of bounds.

The first two hold whatever a model is told or tricked into trying. The third is guidance to the model and is not relied on.

### Mail: read, and draft for your approval

**Settings → Integrations → Mail** (or BitBull Bots → **Mail**: the same window) is where you add mailboxes and where bots' drafts wait for you. A bot asked to connect a mailbox can't do it for you, because a password never goes through a chat; it replies with an **Open Mail settings** button instead.

- **Adding a mailbox.** Gmail (an app password, with IMAP switched on in Gmail), Outlook.com, Hotmail and Live (a Microsoft sign-in, below), Krystal (the mailbox's password and the incoming server from Krystal's control panel), or any mailbox with IMAP over TLS on port 993. BitBull signs in once to check, then keeps the password in the vault, encrypted, and nowhere else. No bot is ever given it: bots ask BitBull, and BitBull talks to the mail server. Mail pauses while the vault is locked.
- **Which bot reads what.** None, until you tick a mailbox in a bot's settings. A bot with a mailbox gets the mail tools and its own files and nothing else: no web, no shell, no memory, no connected services. It has read private mail written by strangers, so it is given no way to carry any of it out.
- **Read-only.** Every folder is opened read-only, so nothing is marked read, moved or deleted, and reading from BitBull doesn't change what your mail app shows as unread.
- **Drafts.** BitBull can't send mail; there is no sending code in it. A bot writes a draft, which waits under Mail. You can edit it, then **Save to Drafts** puts it in that mailbox's Drafts folder and you send it from your own mail app; or decline it.
- **The network.** The proxy opens port 993 only to the servers of mailboxes you have added, and nothing else on that port. After updating to a version with mail, run Deploy so the proxy is rebuilt.
- **Outlook.com, Hotmail and Live** take no password over IMAP any more, so those sign in with Microsoft: BitBull shows a short code, you type it at Microsoft's page in your own browser, and sign in there with your password and authenticator. Nothing is typed into BitBull. It asks for IMAP access only, with no permission to send, checks the mailbox opens, and keeps the sign-in in the vault. You can take the access away at any time in your Microsoft account under Privacy → Apps and services. IMAP must be allowed for the mailbox (Outlook.com → Settings → Mail → Forwarding and IMAP).

  Microsoft only signs people in to a registered application, so this needs an application ID. An install that has one (`MAIL_MICROSOFT_CLIENT_ID` in `.env`, or one built into BitBull) asks for nothing but the address. Without one, the form asks for an ID of your own, and since June 2024 registering one needs a Microsoft directory: an Azure account or the Microsoft 365 Developer Program. The registration itself is not charged for, but the Azure sign-up may ask for a card. If that is more than you want, forward the mailbox to one BitBull already reads.

### EveryFrame Studio (Bittensor SN117): generate video, images and speech

A bot can use [EveryFrame Studio](https://everyframe.studio) through EveryFrame's own agent service, paid from the Studio credits and plan you already have. Connect it under **Settings → Integrations → EveryFrame Studio**.

- **Connecting.** Press Connect and BitBull sends you to EveryFrame's own page, where you sign in and choose what BitBull may do (read-only, editing or paid generation) and the most it may spend on one generation. EveryFrame sends you back, connected. The sign-in is kept in the vault. Do this on the PC BitBull runs on, with BitBull open at `http://localhost:8787`: EveryFrame only sends a sign-in back to that computer itself (to `/callback` on `localhost` or `127.0.0.1`, whichever it accepts), and BitBull passes you on to the page you started from.
- **Not your Fingerprint.** The Fingerprint on your EveryFrame profile is a sign-in secret with no scopes and no spending limit, and nothing in EveryFrame's developer documentation accepts it. BitBull never asks for it; don't give it to a bot. The hotkey-signed route is not used either: bots don't touch keys.
- **Which bot or project.** None, until you tick EveryFrame Studio in a bot's settings or in a project's settings (under Integrations for this project, where Taostats can be ticked too). Never a bot with mail or a calendar, never the Alpha Dog, and never a chat outside a project.
- **Lookups run; spending waits.** BitBull reads EveryFrame's list of tools when it connects. A bot can call the ones that only read (lists, quotes, status, downloads). Anything else (generate, upload, edit, delete) is held as a request showing exactly what would be sent, and runs only when you approve it. A tool BitBull can't tell is read-only is treated as one that needs your yes.
- **Two limits.** Your approval in BitBull for each request, and behind it the per-generation limit you set at EveryFrame.

### Memory for bots that read strangers' words

A bot with a mailbox, a calendar, Discord or Telegram, and the Alpha Dog, can **read** your Ditto memory (search and recall) but not save to it. Saving is held back because these bots read text a stranger wrote, and a planted line saved to Ditto would be trusted by every later chat.

When you want one of them to remember something, type `/ditto on` in that conversation, in BitBull or on Telegram. That conversation can then save and correct memories until you type `/ditto off`; `/ditto` on its own says which it is. It is per conversation: other chats with the same bot are unchanged, and a new chat starts read-only. BitBull reads the command from your own message, never from anything a model wrote or read. Deleting and publishing memories are never switched on. Bots without those sources already read and save, as a project does.

Two more things follow from this. **Sync to Ditto now** on a bot's right-click menu still saves, because you are the one starting it: that one sync conversation is allowed to. And a bot that only watches Discord or Telegram keeps **the web** and **Taostats** if you tick them, since both only read: the web is limited to sites already on BitBull's allowlist, and such a bot can't ask you to approve a new one (the request would be worded by whatever it had just read). It still gets no shell and no connected services. With mail or a calendar, which are private, the web and Taostats go too.

Everything about a bot is in one window, **Bot settings**: its job, model, what it may read and use, its connected services and its memory. When a tick is greyed out, the line above it says which source caused that.

### Calendars: read, and propose changes for your approval

A calendar hangs off a mailbox you have added and is connected separately, in the same window: **Connect calendar** on the mailbox's row. Two kinds work so far:

- **Outlook.com, Hotmail and Live**, through a second short Microsoft sign-in that asks for calendars only.
- **Krystal, and other cPanel hosts**, where every mailbox comes with a calendar on the same server (CalDAV, on port 2080). There is nothing to sign in to: it uses the mailbox's own password, already in the vault. BitBull tries the mail server first; if the calendar lives under another server name, the mailbox's row asks for it (your host's control panel shows it under Email → Calendars and Contacts). BitBull's network opens that one port to that one server and nothing else. Repeating events are read, but BitBull won't rewrite or delete one: change those in your own calendar app. Guests named on an event are recorded on it and not emailed.

- **Gmail and Google Workspace**, through a Google sign-in. An app password opens Gmail's mail but not its calendar, and Google only opens a calendar to an app registered with it, so the first time you press Connect calendar on a Gmail mailbox BitBull walks you through registering it as your own app in Google Cloud (free, about ten minutes, done once for all your Gmail calendars): create a project, enable the Google Calendar API, set up Google Auth Platform as External and **publish** it, then create a Web application client whose redirect URI is the address BitBull is open at (`http://localhost:8787`, shown to copy). You paste the client ID and secret into BitBull; the secret goes into the vault. After that each calendar is one sign-in on Google's own page, which comes back to BitBull. Things to know:
  - BitBull asks for calendar events and who signed in, nothing else: no mail, no contacts, no Drive. It uses the primary calendar.
  - Sign in as the mailbox's own Google account. If the browser picks another one, BitBull says which and changes nothing.
  - Leave the Google project in "Testing" and Google ends every sign-in after seven days. Published but unverified, you see Google's warning screen once per account and continue past it.
  - A Workspace account's administrator can block apps the organisation hasn't approved; if Google refuses the sign-in, that is where to look.
  - Guests named on an event are recorded on it and not emailed. A change to one occurrence of a repeating event changes that occurrence only.

- **Which bot sees what.** None, until you tick a calendar in a bot's settings. A bot with a calendar is sealed like a mail bot: an invitation is a stranger's words arriving in private data, so it gets no web, no shell and no connected services.
- **Reading is free.** A bot can list events between two dates, in your time zone (taken from the computer you open BitBull on).
- **Changes wait for you.** A bot can't create, move or delete an event. It writes up a proposal, which waits under Mail and calendar showing what it affects, when, and who would be emailed. **Approve** makes that one change; **Decline** drops it. An event with guests makes the calendar email them, so this is also what keeps invitations from going out unasked.
- **The Alpha Dog** treats a calendar bot like a mail bot: after it has taken that bot's report, the chat can hand work only to mail and calendar bots.

### Discord: watch chosen channels, read-only

A bot can watch Discord channels and tell you what matters: on demand, as a scheduled digest, or as a regular check that only speaks up when something needs you. Set it up under **Settings → Integrations → Discord watching**.

- **Your own Discord bot, never your login.** You make a free application at discord.com/developers, switch on its Message Content Intent, and paste its bot token into BitBull, where it goes into the vault and is never shown again. BitBull only ever signs in as that bot. It does not use your own Discord account: reading through a personal login breaks Discord's terms and gets accounts banned.
- **Read-only by construction.** BitBull asks Discord for the bot's servers, their channels and a channel's messages, and nothing else. There is no way to post, reply, react or join, so nothing a message says can make one happen. The invite link asks for View Channel and Read Message History only.
- **Servers you run:** add the bot and tick the channels.
- **Servers you only belong to** (a subnet's, say): you can't add a bot there. Make a private server of your own, add the bot to it, then in the other server open an announcement channel and press **Follow**, choosing a channel of yours for its posts to arrive in. BitBull watches them there. Only announcement channels can be followed; ordinary chat in a server you don't run can't be watched.
- **Which bot sees what.** None, until you tick a watched channel in a bot's settings. A bot that reads Discord is sealed like a mail bot (no web, no shell, no memory, no connected services), because every line it reads is a stranger's. The Alpha Dog treats its report the same way as a mail bot's.
- **Each thing once.** A bot can ask for what arrived since it last looked, so a check every hour reports a message one time.
- **Alerts without noise.** Give the bot a schedule with "send the result to Telegram" ticked, and tell it to speak up only when something matters. When nothing does it answers `NOTHING TO REPORT`, and that reply stays in the chat instead of going to your phone. This works for any schedule, not only Discord ones.

**Signed in as you (at your own risk).** For what a Discord bot can't be added to, such as ordinary chat in a server you don't run, the same window has a second route: **Sign in as me**. BitBull opens Discord's own web page in a headless browser of its own inside the sandbox (never your Chrome) and shows it to you; you scan Discord's QR code with your phone, or click and type into the picture. You then paste the links of the channels to watch (right-click a channel → Copy Link).

- **Discord's terms don't allow automating a personal account, and Discord bans accounts for it.** Reading through the real web page is the least conspicuous way to do it, not a safe one. BitBull says so where you switch it on.
- **A dog never drives the browser.** The one thing a dog can cause is: open a listed channel's address, copy out the messages showing, close the page. There is no tool that clicks, types or posts. Clicking and typing exist only for you, only on the sign-in page.
- **The session is in the vault.** It is loaded into a private window in memory; no browser profile is written to disk. The browser opens to read and closes again, so the account isn't shown online all day.
- **Whole servers.** Paste the link of any channel and choose **Watch the whole server**: BitBull finds every channel you can see in it each time it looks (so new channels are picked up), and a dog asking for what is new opens only the channels Discord marks unread, a few per call, not all of them. A dog can also list the server's channels or read one by name.
- **Reading marks as read.** Opening a channel as you clears its unread mark in your own Discord, exactly as opening it yourself would. A dog still reports each message once, from its own record of what it has seen.
- **It reads what the page shows:** the most recent screenful of a channel. A dog on a schedule should check often enough not to miss any. If Discord changes its page, a dog reports the page's text as it is and says it couldn't pick the messages apart.

### Telegram: watch chosen groups and channels, as you

Telegram allows what Discord doesn't: any app may sign in as you through Telegram's own API. Set it up under **Settings → Integrations → Telegram watching**. This is separate from the BitBull bot you chat with on Telegram.

- **Signing in.** You create an app identity of your own at my.telegram.org (free: an api_id and api_hash), BitBull shows a QR code, and you scan it in the Telegram app under Settings → Devices → Link Desktop Device. If you have two-step verification you type that password into BitBull's window; it is used once and not kept. BitBull then appears in your device list as "BitBull (read-only watcher)". Ending that session there signs BitBull out; your watch list is kept for when you sign in again.
- **What it can see, and what it does.** The sign-in can read every chat on the account. BitBull asks Telegram for three things only: the list of your groups and channels (for you to choose from), and the messages of a chat on your watch list. One-to-one chats are never offered. Nothing is sent, joined, left, deleted or marked as read, and there is no code that could.
- **Which dog sees what.** None, until you put a chat on the watch list and tick it in a dog's settings. A dog that reads Telegram is sealed like a mail dog.
- **The session and the api_hash are in the vault**, and nothing about the account is written to disk outside it.
- **Network.** Telegram's protocol isn't web traffic, so BitBull's proxy opens a tunnel to Telegram's own server addresses, on one port, only while an account is signed in.

Not built yet: a general browser of the bot's own for other approved sign-ins.

## Network access

The static list in `egress/allowlist.txt` is always allowed. For anything else:

- **The agent asks.** When the proxy refuses a host, the agent calls `request_network_access`
  (BitBull's own MCP tool, `bitbull`) with the host and one sentence of why. A card appears bottom-right:
  **Allow** that host, **Allow all of** its domain (every subdomain), or **Deny**. The agent's
  tool call waits for your answer (5 minutes, `NETWORK_REQUEST_TIMEOUT_S`); a denied host isn't
  asked about again for 10 minutes.
- **You allow it yourself** in Settings → Network, which also lists every host refused since BitBull
  started (one click to allow) and what you've approved (one click to remove).
- Approvals apply within seconds and need no redeploy: squid asks BitBull about any host not on the
  static list (`egress/bitbull-approved.sh` → `/internal/egress/check`, answered only for the egress
  container), caching a yes for 15 s. They last until BitBull restarts and are deliberately never
  saved: everything in `/data` is writable by the agent's shell, so a saved list could have a
  domain planted in it. Domains you always need go in `egress/allowlist.txt`.
- Private and local addresses stay refused whatever is approved. Anything you allow is
  somewhere the agent could send data, so prefer one host over a whole domain.
- Domains you'll always need still belong in `egress/allowlist.txt` (in git, reviewed).

## Files and folders

**Files** (top bar, or the folder icon on a project) browses a project's workspace, sortable by
name, kind, size or modified time, and shows the folder's real path inside the container and on
the host (copy buttons) so you can open the same place with `wsl -d bitbull`. It adds
local files or whole folders, keeping their structure and skipping `node_modules`, `.git`
and build output. In the chat, the paperclip attaches files and the folder button offers
**Upload a copy** or one of your **linked folders**.

### Copy or link?

| | Copy in | Linked folder |
|---|---|---|
| Use it for | building, storing, anything the agent should change | reviews and analysis of your real files |
| What the agent gets | its own copy in the workspace (read-write) | your folder in place at `/links/<name>`, **read-only, no-exec** |
| Your original | never touched | can't be changed, deleted or encrypted (the kernel refuses writes) |
| How | folder button → Upload a copy, drag and drop, or `copy-in.ps1` for big folders | folder button → **Link a folder from this PC…** (or Settings → Folders): a Windows folder picker opens on the PC and you choose there. Also `link.ps1` |
| Who can see it | that workspace's chats | **every chat in this BitBull**; attaching it tells a chat to use it |

```powershell
# copy a big folder in, fast (no browser); -Project "<name>" for a project's workspace
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\copy-in.ps1 -Path "D:\code\roadwolf" -Project "Game Development"

# link a folder read-only: pick it in a dialog, or give the path
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\link.ps1
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\link.ps1 -Add "D:\Projects\specs"
# once: "Link to BitBull (read-only)" on Explorer's right-click menu for folders (-UninstallMenu removes it)
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\link.ps1 -InstallMenu
# a folder with secrets: a read-only copy without them (BitBull's own repo always links this way)
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\link.ps1 -Add "C:\code\BitBull" -Hide
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\link.ps1 -Refresh bitbull
# list links (also re-mounts missing ones), remove one
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\link.ps1 -List
powershell -ExecutionPolicy Bypass -File scripts\bitbull-wsl\link.ps1 -Remove specs
```

**Linking with the mouse.** The page can't see your disks and never sends a path. It asks the
**link helper** (`scripts/bitbull-wsl/link-helper.ps1`, kept running by the BitBull app, or started hidden by `start.ps1` when you don't use the app; listening on
`http://localhost:8790` only), which opens a Windows folder picker on the PC. Nothing is linked
unless you pick a folder there; if the folder holds keys, `.env` files or wallets, a Windows box
asks how to link it (below). The helper then runs `link.ps1`, so every check below applies. It only
answers BitBull's own page (Origin `http://localhost:8787`/`8788`), and the agent can't reach it at all
(its proxy refuses local addresses). Linking therefore works from the PC BitBull runs on, not from a
phone or another computer.

**Folders that hold secrets** (BitBull's own repo, any project with a `.env`) are linked as a
**filtered copy**: a read-only copy that leaves out `.env` (templates like `.env.example` stay),
keys, wallets, browser login stores, `node_modules`/caches and, for BitBull's repo, `data\` too. The
agent never sees those files, because they aren't there. Hiding files inside a live Windows
mount isn't reliable (Windows names are case-insensitive and have 8.3 short aliases, so a hidden
`.env` could still be opened as `.ENV` or `ENV~1`), which is why it's a copy: the folder is
mounted read-only somewhere only root in the distro can see, copied without the hidden paths,
and unmounted again. The copy changes only when you press **Refresh** (Settings → Folders, or
`link.ps1 -Refresh <name>`), which re-scans the folder for secrets first. Git history in a
linked repo is included, so a secret that was ever committed is still in `.git`.

How a link is held shut, layer by layer:

1. The `bitbull` distro sees no Windows drives (automount off). `link.ps1` mounts just that folder at
   `/srv/bitbull-links/<name>` with `ro,noexec,nosuid,nodev`, checks that a write fails, and only
   then records it. Only root in the distro can mount, and only you reach root there (from
   Windows). Links come back at boot from `/etc/bitbull-links`.
2. `bitbull-agent` gets `/srv/bitbull-links` at `/links` read-only. Its users are remapped to nobodies in
   the distro, it has no capabilities and can't mount or remount anything.
3. BitBull reads each link's mount flags from `/proc/self/mountinfo` and never hands a chat a link
   that isn't read-only.
4. Symlinks and junctions inside a linked folder resolve inside the container, so they can't
   lead anywhere else on Windows.
5. Adding or removing a link restarts every BitBull container that mounts them (about 10 s), so a
   removed link is really gone.

Both scripts refuse whole drives, network paths, Windows/program/app-data folders, your profile
root and BitBull's own repo (its `.env` holds BitBull's keys), and stop if the folder holds anything that
looks like keys, passwords or wallets (`.env`, `.ssh`, `*.pem`, `id_*`, `*.kdbx`, wallet and
seed files, browser login stores…; `-AllowSecrets` overrides). The check runs once, so don't
save secrets into a linked folder later. `copy-in.ps1` unpacks as the container's unprivileged
user, never as root, and only accepts plain path characters.

What a link can't protect against: anything the agent reads may be sent to the model it uses,
and to sites on the allowlist or that you approve. Escaping the container would need a flaw in
Docker, WSL or the kernel, so keep Windows and WSL updated. To confirm the container can't talk
to Windows' file server directly (Docker's default seccomp profile blocks `AF_VSOCK`):

```powershell
wsl -d bitbull --exec docker exec bitbull-agent python3 -c "import socket; socket.socket(40, socket.SOCK_STREAM)"
# expected: PermissionError / Operation not permitted
```


### Changing files in a linked folder

The agent only ever reads a linked folder. A change reaches it one way: the agent writes the new
files in its workspace and hands them over, and the link helper on your PC writes them in.

- **You are asked once per folder, in each project.** The first time the agent has a change for a
  folder, the card offers **Allow changes in this folder and write** (a box on the PC asks you to
  confirm, naming the project). You can also allow it beforehand from the **Resources** panel.
  The permission is that project's: add the same folder to another project and it starts
  read-only there.
- **After that, changes are written straight away.** Each one appears in the chat corner with its
  files and diffs, an **Undo**, and, when the files are in a git repo, the commands to review and
  publish it (`git status`, `git diff`, `git add`, `git commit`, `git push`) with a Copy button.
  The agent gives the same commands in its reply. BitBull never runs git in your folder.
- **Undo** puts back what was replaced or deleted and removes what was created. A file you have
  changed since is left alone and named. What a change replaces is also kept under
  `%LOCALAPPDATA%\BitBull\folder-backups`.
- **Put it on a branch instead** (for files in a git repo, while the folder is still read-only):
  the helper creates `bitbull/<name>` from the repo's current commit and leaves your working
  files alone. **Decline** changes nothing.
- **Folders with secrets work too.** A folder holding `.env` files, keys or wallets is read as a
  copy without them. Changes are written to your real folder and the copy is refreshed. A file
  BitBull was never shown (hidden, or added since the last refresh) is not overwritten.

What keeps this safe:

- **What is written is what was shown.** Each file's hash goes to the helper; a file that
  changed since it was staged is refused and nothing is written.
- **Your own edits are not overwritten.** Each change also carries the hash of every file as the
  agent read it. If a file in your folder is no longer that (you edited it, or it appeared or
  went since), the whole change is refused, nothing is written, and the agent is told. Refresh
  the folder if it is a copy, and ask again.
- **Some files are never written**, because they run on your PC without you choosing to run
  them, or hold secrets: `.git` (hooks, config), `.gitconfig`, `.githooks`, `.husky`, `.vscode`,
  `.idea`, `.devcontainer`, `.github/workflows`, shell start-up files, `.envrc`, `.env` and
  `.env.*` (templates like `.env.example` are fine), and programs and shortcuts (`.exe`, `.dll`,
  `.lnk` and the like). Nothing is written through a junction or symbolic link either, so a
  change can't leave the folder.
- **Deleting is a separate permission** (Allow deleting, per folder). Deleted files go to the
  Recycle Bin, with a copy in the backup folder.
- **Read-only when nobody is watching.** Scheduled runs and Telegram messages can't change a
  linked folder, and a change is only written while BitBull is open on the PC.
- **Listed and removable.** The Resources panel shows what its project may do in each folder,
  with **Make read-only** for that project. Settings → Folders lists every folder and the
  projects allowed to change it, with **Make read-only** for all of them. Neither asks a
  question. Removing a link removes its permissions.

Changes work on Windows for now; on a Mac, links are read-only copies.

### Folders belong to a project

A folder is linked for the project you link it from (or for the general workspace, outside a
project). Only that project's chats are offered it, can attach it, or can change it; add it to
another project from that project's Resources panel. Settings → Folders lists every folder
linked on the PC and which projects use it. This is about what BitBull offers and accepts: every
linked folder is still mounted in the one sandbox, so it is not a wall between projects.

### The Resources panel

**Resources** sits in the right margin, under the top row: a panel showing what this project is
working with (fold it to a slim tab with its ×, and click the tab to bring it back): its linked folders (with **Link a folder…**, live progress while one is being
linked, and **Allow changes**), the repositories and uploads in its workspace, its integrations,
the installed skills and the web addresses you have allowed. It is open by default on a wide
screen and remembers whether you closed it.

The rules live in `scripts/bitbull-wsl/folder-apply.ps1` (tests beside it) and
`server/src/folderChanges.ts`; a test keeps the two lists of protected paths the same.

## Moving your Claude.ai projects and chats in

Two routes, both safe to re-run.

**Everything at once**: the account export. On claude.ai go to Settings → Privacy → **Export
data**; Anthropic emails a manifest with links to several zips (`projects-000.zip`,
`conversations-000.zip`, `memories-000.zip`, `frames-000.zip`, `light_metadata-000.zip`).
Download them all into one folder, then:

```powershell
node tools\import-claude-export.mjs "$env:USERPROFILE\Downloads\claude-export" --dry-run   # what would happen
node tools\import-claude-export.mjs "$env:USERPROFILE\Downloads\claude-export"
```

Every project becomes a BitBull project (description, instructions, its docs under
`uploads/claude-import/docs/`, and Claude's memory of the project under
`uploads/claude-import/memory/`); the account-level memory files and your artifacts go to the
general workspace's `uploads/claude-import/`; every conversation becomes a chat with its original
dates and messages. The export doesn't record which project a chat belonged to, so chats arrive
unfiled unless `--project "<name>"` files them all under one; `--since 2026-01-01` skips older
ones; `--projects-only` / `--conversations-only`; `--no-artifacts`. Attachments keep their
extracted text; images are named only. Imported chats have no engine session yet, so the first
message you send in one hands the whole history to the agent as context.

**One project, with Claude's memory files**: ask Claude, in that project, to "export this
project for BitBull". It writes a folder with `project.json`, `docs/` and `memory/` (Claude's
memory files for the project, verbatim), and on the PC:

```powershell
node tools\import-project.mjs claude-export\game-development      # token read from .env
```

It creates the BitBull project (or reuses one with that name), uploads everything to
`uploads/claude-import/` with an `INDEX.md`, and prints the chat message that asks the agent
to seed Ditto from the memory files. Exports hold personal notes: keep them out of git
(`claude-export/` is ignored).

## Ditto: identity, threads, review

**Identity.** Give BitBull its own Ditto agent account instead of your personal key: once, on
your PC, `npx -y --package @heyditto/cli heyditto init --name BitBull --json`, open the
`claimURL` it prints and claim the account as yourself, then put the key it stored
(`~/.config/heyditto/cli/config.json`, or `%APPDATA%\heyditto\cli` on Windows) into `.env` as
`DITTO_API_KEY` (or into the vault via Settings). From then on everything BitBull saves shows in
your graph as the **BitBull** agent thread, labelled as such, and the key in BitBull's config is
BitBull's: revoke it without touching your own. The name is fixed at `init`, so pick it then.

**Threads.** Each BitBull chat is archived into its own Ditto session thread, titled like the chat
(`<project> · <chat title>`), via the `X-Ditto-Session-Id` / `-Name` headers, instead of Ditto's
time-based grouping. The agent's own `save_memory` calls still go through the engine's MCP
connection and are grouped by Ditto; the archive is the per-chat record.

**Main Agent.** The agent is told to ask your Ditto Main Agent (`send_message_to_agent`) for
questions that need judgement across your whole memory rather than one fact.

**Ditto Review.** The `ditto_review` tool on BitBull's own MCP runs Ditto's CLI *on the server*
(with the Ditto key, which the agent's shell never sees) against a clone in the workspace:
working, staged or since-base changes, quick/standard/deep profile, findings back as JSON.
The repo's GitHub origin has to be enabled for Ditto Review in your Ditto workspace and the key
needs review access; until then the tool returns the service's refusal. `verify-changes` and
`git-workflow` ask for it before a commit or PR. The CLI is in the image (`@heyditto/cli`).

**Provider keys.** Settings → Integrations → Ditto → Provider keys saves a GM, Engy, Instant,
OpenRouter, OpenAI, Anthropic or Google key to your Ditto account through the same CLI
(`heyditto keys set`); BitBull keeps none of them, and your Ditto endpoints bill to them before
Ditto credits. See docs/ROUTER.md.

## Keys: `.env` and the vault

`.env` is what the stack boots on; it never leaves the PC and is copied into the distro by
`deploy.ps1`. Keys you add later in **Settings → Config** go into the **vault**:
`vault.json` in BitBull's data folder, AES-256-GCM, encrypted with a key BitBull never stores.
The key is made once by the link helper on this PC and kept under `%LOCALAPPDATA%\BitBull\vault.key`,
protected with Windows DPAPI for your Windows user. When you open BitBull on this PC and click
**Unlock**, a Windows box from the link helper asks for your OK (any program on the PC can fake
a browser header, so handing the key out needs you present) and the page unlocks the vault on
the server (memory only); from a phone or another machine the vault stays locked and `.env`
applies. Why: `settings.local.json` is readable by the agent's shell (it shares the server's
user), so keys saved there were one prompt injection away from leaking; the vault file is
ciphertext to it. The first unlock moves any secrets still in `settings.local.json` into the
vault. Settings → Config shows the vault's state and a **Lock** / **Unlock from this PC**
button; rows show `vault` as their source. The vault is **at-rest** protection: while unlocked,
values live in server memory and engines are spawned without them in their environment — but
server and agent share a uid, so `/proc` is not a hard wall (see docs/THREAT-MODEL.md R1).

## Showing BitBull a window or a web page

- **Show BitBull a window** (the screen button by the paperclip): pick a window in your browser's
  share dialog and a picture of it is attached to your message. While you keep sharing, every
  message you send carries a fresh picture of it; the "Showing: …" chip stops it. Any model that
  reads images can then review what you see.
- **The BitBull browser extension** (`browser-extension/`, load it unpacked in Chrome or Edge):
  click it (or Alt+Shift+B) on any page and it sends a screenshot plus the page's text, outline,
  links, failed requests, images without alt text and unlabelled fields to your local BitBull,
  which attaches them to the chat you have open. It reads only the tab you're on, only when you
  click, and sends only to BitBull on this computer. See
  [browser-extension/README.md](browser-extension/README.md).

The model picker filters by maker (tick any number) and sorts by name, price or speed. With Ditto connected, **All / SayGM / Ditto Router** above the list (and in the Models view) shows the models from one or the other. The ⚡
figure is the typical time to the first word of a reply, measured from your own recent replies
on that model.

## Getting files out (no command line)

Whatever the agent writes, a brief, an image, a script, a whole folder, can be taken out without a shell:

- **Under each reply**, *N files from this reply* lists what that reply created or changed in the
  workspace, including files made by scripts it ran. Each file has **Download** and **Show in
  Explorer** (Finder on a Mac: the folder opens with the file selected); **Download all** saves
  them as one .zip and **Open in Explorer** opens the folder they're in.
- **Files** (the folder button on a project, or the workspace) has the same per file, plus
  **Download folder (.zip)** for whatever folder you are in.

Downloads go wherever your browser (or the desktop app) saves files, normally Downloads. They are
always saved, never opened inside BitBull, so nothing an agent writes can run in the page. Showing
in Explorer needs the link helper (the BitBull app keeps it running; without the app, `start.ps1`) and works on the
computer BitBull runs on. Endpoints: `GET /api/sessions/:id/outputs`, `GET /api/projects/:id/download?path=…`
(repeat `path` for several; folders and several files come as a .zip, up to 5,000 files / 512 MB).

## Opening folders in Explorer

The Files view shows each folder's path inside the container and inside the `bitbull` distro;
**Open in Explorer** opens it on Windows (`\\wsl.localhost\bitbull\…`) through the link helper,
which only opens folders under `bitbull-data`. `start.ps1` makes the data folder traversable for
this; `settings.local.json` and `vault.json` stay owner-only.

## Ditto sync per project

Right-click a project → **Enable Ditto sync** (also a checkbox in Project settings). A ◆ next to
the project shows it is on. Enabling it starts a seed run in its own chat ("Ditto sync ·
<project>"): the agent reads the project's imported Claude material (`uploads/claude-import/`:
docs and memory files, keeping "Tom said" apart from "Claude found") and the workspace docs, and
saves every durable fact, decision and preference to Ditto, merging with what is already there.
From then on, every chat in that project is told that Ditto is the project's record: search it
before answering about the project, and save durable facts at the end of a turn. **Sync to Ditto
now** re-runs the seed (safe: it merges). This is the right way to bring imported projects into
memory, since a chat can only read its own project's workspace.

## Which model for this?

On the home screen: describe a job and BitBull suggests three models from SayGM's live catalogue,
best value, best quality and the cheapest that will still do it, each with pros and cons, an
estimated cost for the whole task, and how that model has done for you here. **Use this model**
sets it for the chat. Code first keeps only models that can do the job (tools; vision when the
task involves images); the advisor model then chooses from that table with today's prices and
your record, so it never relies on what it remembers about models. The advisor is
`ADVISOR_MODEL` (default: the small model; a cheap one is enough) and **Ask a stronger model** uses
`ADVISOR_STRONG_MODEL` (default: the default model), both in Settings → Configuration.

Your record per model (turns, errors, stopped, cost, tokens, speed, last used) comes from the
turns and replies BitBull already stores: `GET /api/models/usage`, and the "Your use" column and
panel in the model browser.

## Voice

Talk to BitBull and have it talk back: the **mic button** in the message bar (click, talk, click),
**push-to-talk** (hold Ctrl+Shift+Space, or ⌘+Shift+Space on a Mac; from any app in the desktop app),
**hands-free** (the headset button: talk, pause, hear the answer, talk over it to interrupt) and
**read aloud** under any reply. Speech is written down by a Gemini model on SayGM and answered by
the chat's own model; BitBull's own gruff cartoon-dog voice (with his own laugh), plus one UK and seven US voices, is generated in the container by Piper.
Microphone, speaker, voice, speed and pause length are in Settings → Voice and kept per computer.
Details, licences and privacy: [docs/VOICE.md](docs/VOICE.md).


**QA Hound** — unleash multiple LLMs on your designated repo, folder or file to review, challenge
each other and summarise a verdict and recommendations.

The **QA Hound** button (top bar, in any chat) points up to two *other* models at a repo, folder or
file in the workspace. **Upload a file to review** in its window takes a one-off document that
isn't in the workspace yet (a roadmap, a spec, a script) and points the review at it; the
reviewers read text, so export a PDF or Word file as Markdown or text first. Each reviews it on its own in the sandbox, read-only, across the areas you tick
(attack vectors, correctness, code quality, performance, user experience) and writes a report with
evidence. Then they **cross-examine** each other for up to three rounds. BitBull numbers each
one's findings (A1, A2… and B1, B2…). In round 1 each has to try to break the other's findings
(agree only where it checked, otherwise object or say it can't tell) and list what the other
missed. In round 2 each defends what was attacked, with evidence that answers the objection, or
concedes it. In round 3 each says whether the other's defence stands. It stops early once nothing
is waiting for an answer, and a round is only put to a reviewer that has something to answer.
BitBull keeps a ledger from their answers: every point ends **confirmed** (the other one checked
it and agrees), **dropped** (whoever raised it conceded) or **still disputed**, and the inquiry
window shows it as one back-and-forth per point. The first pass stays separate on purpose: models
that read each other first tend to converge. Then the chat's own model, the primary handler,
gets both reports, the exchange and the ledger, settles each disputed point by checking it
itself, and replies in the chat with a per-reviewer summary, a ranked table of
verified issues and an overall recommendation (use as is / fix first / don't use). The
reviewers' chats are in the sidebar as "QA Hound · …" and in the activity log, so their working
is inspectable and exportable. While it runs, the inquiry window shows the three stages (Review, Cross-examination,
Verdict) and which one it is on, time and spend against your limits, and each reviewer's card:
what it is doing right now, how much it has read, and once its report is in, how many findings it
lists and what it recommends. **Keep working** closes the window and the review carries on (the
QA Hound button in the top bar shows progress); **Stop** halts the reviewers and no verdict is
written. When it ends, the window shows the verdict with a button to the full write-up in the chat.
A review runs in the project of the chat it was started from: click a project in the sidebar to
go into it first. The verdict is written in that chat; one opened just for the review is named
"QA Hound · <target> · verdict" so it sits with the reviewers' chats, and if a run ends without a
verdict that chat says why and where the reviewers' reports are.

**When the connection drops.** A long review should not be lost to a few seconds without network
(a locked screen, Wi-Fi, a VPN reconnecting, the model gateway restarting). A model call that
fails for that kind of reason is retried up to seven times with growing pauses, and shows as a
warning in Activity rather than an error. If a stage still fails for that reason, QA Hound waits
(up to five minutes) for the model gateway to answer again and then gives that reviewer, or the
verdict, its brief again; at most twice per stage. A model that refuses (key, balance, unknown
model) is not asked twice. If the run still can't finish, it says what kind of failure it was
(connection, model, budget, time, stopped, restart) in the inquiry window, in the chat and in
Activity, and the window offers **Pick up again**: each reviewer seat and the verdict has a model
drop-down. A seat left on its model keeps the report it had finished, so nothing is paid for
twice; a seat you change, or whose reviewer never finished, runs again; if a report changes the
challenge round is run again. It starts with a fresh budget and time limit. Runs are saved with
their reports for two weeks, so this also works after BitBull restarts, and reopening the chat
brings back a run that is still going or failed in the last day. **What happened** in the window
is the run's own log: each stage, each retry and how long the connection was away.

**Sources** (two ticks in the QA Hound window). **Cite a source for every factual claim** makes
the reviewers and the verdict put a file and line, or the web page they opened, after each fact,
and mark what they can't source as "unsourced". **Flag unsourced claims in the document** lists
the figures, dates and facts the target itself states without a source, as findings. Both are
instructions to the models: BitBull checks a finding's quote against the file, but it doesn't open
a cited web page. Different model families catch different things; two reviewers
from one family mostly share blind spots. `POST /api/swarm` starts one from outside (the code and
API keep the name *swarm*).

**Limits and filters** (QA Hound dialog): a hard **budget** for the whole run and a **time limit**
(the reviewers stop at 75% of the budget and 80% of the time, the rest is kept for the verdict, which
stops at the limit; a run that hits a cap ends with what it has, marked partial), a **minimum
severity** and a **minimum confidence**: the verdict scores every finding 0–100 for how sure it is,
after checking, that it is real, and anything under the thresholds is listed as held back with the
reason. **Only these paths / Never these** scope the review with globs. **Post the verdict on the
pull request** puts it on the open PR of the target repo's current branch: request changes when a
shown finding is at or above the blocking severity, otherwise comment. It approves only if you
also tick **Let QA Hound approve** (off by default, because the approval is given under your
GitHub account on the word of a model that has just read the code), and then only when the run is
complete, the verdict is "use", no finding at or above the blocking severity was even held back,
and every check BitBull runs itself passes:

- **Quotes.** Each finding quotes the lines it is about, and BitBull looks for the quote in the
  file. A finding whose quote isn't there is held back; more than the odd slip and the whole list
  isn't relied on. (This one runs on every QA Hound run, not only for pull requests.)
- **Coverage.** The reviewers are told which files the pull request changes, and BitBull checks
  from the tool log that each one was opened by a reviewer.
- **Commit.** The working copy that was reviewed is at the pull request's commit, with nothing
  uncommitted. If it isn't, Sync the copy and run again.
- **Planted defects.** Two known defects (an SQL injection and an ownership check the wrong way
  round) are added to a scratch copy of a few of the target's files, and each reviewer model
  reviews that copy in a short side test. A model that misses one doesn't get to approve. It works
  for TypeScript, JavaScript, Python, Go, Rust, Java, Kotlin, C#, C and C++, Swift, PHP, Ruby,
  PowerShell and shell scripts; with none of those in the target there is no approval. The scratch
  copy (`.hound-work/` in the workspace) is removed when the test ends.
- **Secrets.** The changed files are scanned for text shaped like a key or password. A hit is
  reported by file and line, never by showing it.
- **CI.** The project's own automated checks (GitHub check runs and commit statuses) exist, have
  finished and passed on that exact commit. BitBull reads their result; it doesn't run the
  project's build or tests itself, because that would mean executing code it is still reviewing.
  Your GitHub token needs read access to checks and commit statuses. A project with no automated
  checks at all can use a **clean-machine test** instead (below): if it passed at that commit and
  one of its commands was your test command, it stands in. It never stands in for a check that
  failed, is still running or couldn't be read.
- **Clean machine** (only when you tick it). The clean-machine test passed at the pull request's
  commit and Cathedral's verify of the room's receipts passed.
- **People.** A change that touches sign-in or key handling, CI, containers or install scripts
  always goes to a person: QA Hound comments on it and never approves it.
- **Agreement.** Two reviewers, from different model families, each recommend "use" on their own
  (before reading the other) and still do after the challenge round. The model that writes the
  verdict weighs them: it can come out lower than they did, never higher.
- **Benchmark.** Both reviewer models have passed BitBull's benchmark: three short read-only
  reviews of code with twelve seeded defects (path traversal, a missing `await` on a permission
  check, a token whose signature is never checked, and so on) and files with nothing wrong in
  them. A model passes with ten or more found and no more than two false alarms. Run it from the
  QA Hound window (**Run the benchmark**, next to each chosen reviewer once approving is ticked);
  it costs what three short reviews cost, the result is kept, and it is asked for again when the
  benchmark changes. The cases are in this public repo, so a pass means "reads code carefully
  enough to find these", not "finds every bug".

In a chat, each row of the findings table says whether the code it quotes was found in the file
(**quote found** or **quote not in the file**), checked against the workspace as it is now.

The review lists each check and its result. The checks lower the chance of a missed problem; they
don't remove it, and a review by models is not a review by a person.
A partial run says so in the heading. On your own PR, which GitHub won't let you approve or block,
it comments and says what it would have done.

**Running the code, away from your computer.** With [Cathedral](#cathedral-confidential-sandboxes)
on for the project, the QA Hound window has two more ticks. **Run it in a confidential sandbox**
gives the reviewers one room holding a copy of the target (its exact commit when it is in a git
repo), network closed, where they may run the code and its tests; everywhere else they stay
read-only. **Clean-machine test** is run by BitBull itself, with no model involved: your install,
build and test commands on the repo's exact commit in a fresh room, network closed apart from any
hosts you list for the install. The result is a certificate saved with the verdict and in
`.bitbull/certificates/` in the workspace: the commit, each command with its exit code and the
hashes of what it printed, the room's receipts and how to check them yourself. You approve each
room first. The commands are the ones you type, so the test is as good as they are.

## Repositories

**Repos** (top bar), the branch icon on a project, or right-click a project → **Repositories**
lists every git clone in that workspace: current branch, what's uncommitted, ahead/behind its
upstream, last commit, remote, branches (local, and remote on request), stashes, and a summary
of the uncommitted changes. **Browse files** opens the Files view at that clone. Three buttons
act directly: **Sync from origin** fetches and fast-forwards a copy; **Change remote…** points a
copy at a new origin (a repo in a linked folder as `links/<folder>/<repo>`, `owner/name` on
GitHub, or an https address with no sign-in in it), fetches, and can rename the folder to match;
and **Add a repository** makes a working copy of a repo in one of your linked folders, which then
follows that folder, so Sync brings in what you commit on your PC (its GitHub origin is kept as
the remote `upstream`). A GitHub repository is cloned by the agent in the chat, because private
ones need your token. Every other button (explain changes, fetch and compare, review and propose
a commit, new branch, switch, compare) puts a request in the chat for the agent, so git actions
run in the sandbox where you can see them and the reviewer can check them. A failed fetch now
says why (renamed or private repository, not on the network allowlist) instead of the command.

## Ditto Router and Ditto Review

Ditto Router is another model gateway **next to your main provider (SayGM or AskLinus), not instead of it**. Settings →
Integrations → Ditto → **Connect Ditto**: one sign-in creates two Ditto Router endpoints (chats
with memory and your connected apps; a review one with neither, for plan mode and QA Hound) and
saves their keys. The endpoint's models join every model picker next to SayGM's, tagged *Ditto
Router*, and run natively on both engines. Your default model and where background work runs stay
as you set them: choose a Ditto Router model per chat, or make one the default in Configuration.
Its tools are attached as MCP servers inside BitBull's fences (**Ditto tools for the agent**, on
after Connect, off for a key pasted by hand), and **Manage connections** opens Ditto's Connections. Ask Ditto Review to review any branch's pull
request from Repositories. See [docs/ROUTER.md](docs/ROUTER.md).

## Cathedral: confidential sandboxes

For running and checking code, repos and files you don't trust or were given, somewhere that
isn't your computer. A Cathedral sandbox is a small rented room on an AMD SEV-SNP machine: it has
none of your keys, none of your workspace and, unless you say otherwise, no network. It is billed
by the second until it is deleted.

**Set it up.** Get a key from [cathedral.computer](https://cathedral.computer) and give it a
spending cap of its own there. Paste it in Settings → Integrations → Cathedral, then tick
**Cathedral** in the settings of each project that should have it. It is off everywhere until you
do both.

**What BitBull does with it.**

- **BitBull holds the key; the agent never does.** The agent gets tools (quote, create, run a
  command, upload, download, receipts, delete) and BitBull makes every call.
- **You approve every sandbox.** A card shows the size, hourly rate, lifetime, spend cap and
  whether it has internet, and waits for you. Stopping the chat closes the card. Scheduled runs
  and Telegram messages can't create one.
- **A spend limit per sandbox**: `CATHEDRAL_MAX_SPEND_USD` in `.env` (default 0.50, at most
  25.00). BitBull refuses a sandbox that could cost more, and refuses a key with no cap of its own
  unless you set `CATHEDRAL_ALLOW_UNCAPPED_KEY=on`. Both live in `.env` only, where the agent
  can't change them.
- **Only named files go up.** One file at a time, by its path in the project's workspace, each
  logged in Activity with its size and SHA-256. Anything that looks like a key, password or wallet
  is refused by name (`.env`, `.ssh`, `*.pem`, `coldkey`, `wallet*.json` and the rest of the list
  the linked-folder copy uses), as is anything under `.git`. A commit that contains such a file
  isn't sent at all, and a folder copy leaves out whatever git ignores.
- **Only its own rooms.** A project can run commands in, read from and delete only the sandboxes
  it created.

**What "confidential" covers.** Inside the room, the code runs in memory encrypted by AMD
SEV-SNP, and each receipt is signed by a key the machine's attestation report commits to. It does
not cover the way in: commands and files pass Cathedral's API in plaintext on their way to the
room, so never send secrets. **Verify** reports Cathedral's own checks on the receipts; the AMD
report, AMD's certificate chain and the approved build are checked only by Cathedral's offline
verifier (`ctcli receipt verify`), which you run yourself.

**Limits to know.** Sandboxes are tracked in memory: if BitBull restarts while one is running,
BitBull no longer knows it, and it runs until its lifetime ends (the spend cap still holds), so
delete it from Cathedral's side if you want it gone sooner. The name filter is cautious: a repo
with source files named like secrets (`mnemonic.py`, a `credentials/` folder, a test `.pem`) is
refused whole. QA Hound uses the same rooms for **Run it in a confidential sandbox** and the
**clean-machine test**: see QA Hound. The agent's side is in
`skills/cathedral-sandbox/SKILL.md`; the risks are R13 in
[docs/THREAT-MODEL.md](docs/THREAT-MODEL.md).

## 404: 3D as code

404 (Bittensor subnet 17) makes every 3D object a Three.js module. There is no 404 key or MCP: the
agent clones the public [404 game recipe](https://github.com/404-Repo/404-game-recipe), follows it
(the `404-game-recipe` skill), checks each object with the recipe's verifier and a game with its jam
gate (the image ships Chromium for that), and a jam entry goes in as a pull request from your GitHub
account, after asking you. Optional: 404's open model on your own RunPod GPU
(`FOUR04_MODEL_URL`, `FOUR04_MODEL_KEY` in Settings → Integrations → 404). Tick **404** in a
project's settings to use it there: the skill is only put in the workspaces of projects that do.

## GitHub

Set `GITHUB_TOKEN` to a fine-grained token (`github_pat_…`, recommended, limited to the repos
the agent needs) or a classic one (`ghp_…`). git gets it through a credential helper and the
`gh` CLI through `GH_TOKEN`. Settings → Integrations shows who it signs in as.

**Per project.** The agent gets the token only in projects that tick **GitHub** in their
settings; a new project starts with every integration unticked, and chats outside a project have
none. (Projects you already had keep GitHub and 404 ticked, so nothing that worked stops.) In a
project without it, `git push` and `gh` in the agent's shell have no sign-in. This is about what
the agent is handed, not a wall between projects: the token is still in BitBull's own process, so
a fine-grained token limited to the repos you mean is what really bounds it. What you do yourself
from BitBull's windows (Repositories, posting a QA Hound verdict) uses the token as before.

See [docs/GAPS.md](docs/GAPS.md) for what's still missing compared with other coding agents, and [docs/STORAGE.md](docs/STORAGE.md) for the planned Hippius storage.

## API

Every `/api/*` route needs `Authorization: Bearer $APP_TOKEN`, except `GET /api/health` and
`GET /api/brand` (+ `/api/brand/asset/:file`), which the login screen needs before there is a
token. Only the two live streams (`GET /api/activity/stream`, `GET /api/sessions/:id/stream`)
also accept the token as `?token=`, because EventSource can't send headers; every other route
refuses it there. That is fine on localhost and is due to move to a header or cookie before BitBull is
put behind a tunnel (docs/CLIENTS.md 0.3). `/internal/egress/check` answers only the egress
container, and `/mcp/bitbull` only the engines (a token minted at startup).

| Method | Path | |
|---|---|---|
| `POST` | `/api/v1/chat` | `{message, model?, engine?, sessionId?, projectId?, attachments?, plan?}` → `{sessionId, turnId, text, tools, errors, usage}` |
| `GET` | `/api/health` | `{ok: true}` (public) |
| `GET` | `/api/config` | Engines, default engine and model, Ditto on/off |
| `GET` | `/api/status` | Live SayGM / Ditto / sandbox checks (no model tokens spent) |
| `GET` | `/api/debug` | Tries each SayGM API shape and logs which fail |
| `GET` | `/api/models` | Live SayGM model list (`?refresh=1`) |
| `POST` | `/api/models/refresh` | Re-read the model list and reload OpenCode |
| `GET` | `/api/models/:id` | One model's details from the live catalogue |
| `GET` | `/api/models/usage` | Your record per model: turns, errors, stopped, cost, tokens, speed |
| `POST` | `/api/models/advise` | "Which model for this?": `{task, strong?}` → three picks from the live catalogue with estimated cost |
| `GET` | `/api/router/models` | Ditto Router's models, and whether background work runs on it |
| `POST` / `GET` | `/api/ditto/connect` | Connect Ditto: start the sign-in / its state |
| `GET` / `POST` | `/api/schedules` | Schedules: list / create (`{ name, prompt, projectId, model, spec, telegram }`) |
| `PATCH` / `DELETE` | `/api/schedules/:id` | Change (or pause with `enabled: false`) / delete a schedule; its chat is kept |
| `POST` | `/api/schedules/:id/run` | Run a schedule now |
| `GET` | `/api/leadpoet` | Leadpoet: connected or not, access, whether sending is allowed (never a token) |
| `POST` | `/api/leadpoet/connect`, `/finish`, `/disconnect` | Start a Leadpoet sign-in (`{ origin, access, send }`) / finish it from a pasted callback address / forget it |
| `GET` | `/api/telegram` | Telegram: the connected bot, who is paired, a live pairing code (never the token) |
| `POST` / `DELETE` | `/api/telegram/pair` | Make a one-time pairing code / cancel it |
| `POST` | `/api/telegram/unpair`, `/api/telegram/test` | Forget the paired account / send it a test message |
| `GET` | `/api/usage?days=30&offset=60` | Estimated spend per day and per model (`offset`: minutes east of UTC) |
| `GET` | `/api/compat` | Compatibility notices: SayGM or Ditto changes, lapsed keys, a newer BitBull (`?refresh=1` checks now) |
| `GET` / `POST` | `/api/ditto/keys` | Provider keys in Ditto: list (metadata only) / save one via the Ditto CLI |
| `PATCH` / `DELETE` | `/api/ditto/keys/:id` | Turn a provider key on or off / remove it |
| `GET` | `/api/voice` | Voice: Piper text-to-speech and its voices, and the speech-to-text model |
| `POST` | `/api/voice/speak` | Text to speech in the container (`{text, voice?, speed?}` → WAV); nothing leaves the machine |
| `POST` | `/api/voice/transcribe` | Speech to text: a WAV recording in, its words out (a Gemini model on SayGM) |
| `GET/PUT` | `/api/settings` | Current settings (masked) / save UI overrides `{values: {KEY: value or null}}` |
| `GET/POST` | `/api/sessions` | List / create (`{engine, model, projectId?}`) |
| `GET/PATCH/DELETE` | `/api/sessions/:id` | History / rename or move (`{title?, projectId?}`) / delete |
| `POST` | `/api/sessions/:id/messages` | Start a turn. Streams it as SSE (`text`, `thinking`, `tool_start`, `tool_end`, `error`, `done`, `end`); `?stream=0` returns `{turnId}` instead |
| `GET` | `/api/sessions/:id/stream` | Attach to a turn and follow it: `?turnId=` (default: the running one, else the last) and `?from=<seq>` to replay what you missed |
| `POST` | `/api/sessions/:id/abort` | Stop a running turn |
| `POST` | `/api/sessions/:id/files` | Upload attachments for a chat (multipart `file`, up to 20) |
| `GET` | `/api/sessions/:id/export` | Chat export: `?format=md` (default) or `json`; `exchange=last` or an assistant message id; `compact=1` (prompt + reply only); `tools=0`, `activity=0`, `limit=` (chars per tool output) |
| `GET/POST` | `/api/projects` | List / create a project |
| `PATCH/DELETE` | `/api/projects/:id` | Update (name, instructions, colour, integrations) / delete |
| `GET` | `/api/sessions/:id/outputs` | Files a chat's replies created or changed in its workspace |
| `GET` | `/api/projects/:id/download` | `?path=` (repeat for several): one file as itself; a folder or several paths as one .zip (up to 5,000 files / 512 MB) |
| `GET/POST` | `/api/projects/:id/files` | List a workspace folder (`?dir=`) / upload files (`file`, `path`, `target`); `general` = unfiled workspace |
| `POST` | `/api/import/conversations` | Write chats into history (`{source, projectId?, conversations:[{id,title,createdAt,messages:[{role,content,createdAt}]}]}`); ids are `<source>-<id>`, so repeats are skipped |
| `GET/PUT` | `/api/projects/:id/pound` | A project's BitBull Pound: `{enabled, models:{alpha,coder,reviewer,tester,researcher}, separateChats, autoReview}`. `GET /api/sessions/:id/pound` lists the jobs a chat has handed out |
| `POST/GET` | `/api/swarm`, `/api/swarm/:id` | Start a QA Hound run (`{sessionId, target, models[1..2], focus?}`) / its progress; reviewer chats are ordinary sessions |
| `POST` | `/api/projects/:id/ditto-sync` | Start a Ditto seed/refresh run for the project in its own chat; `PATCH /api/projects/:id {dittoSync}` turns the standing sync on/off |
| `GET/POST` | `/api/vault`, `/api/vault/unlock {key}`, `/api/vault/lock` | Vault state; unlock with the 64-hex key (migrates secrets out of settings.local.json); lock |
| `GET` | `/api/projects/:id/repos` | Git clones in the workspace: branch, status, ahead/behind, branches, last commit (read-only) |
| `POST` | `/api/projects/:id/repos/sync` | Fetch and fast-forward one clone onto its origin (`{repo}`): the Sync button |
| `POST` | `/api/projects/:id/repos/ditto-review` | Ask Ditto Review to review a branch's open pull request (comments "@ditto review" on it) |
| `GET` | `/api/projects/:id/repos/diff` | `?repo=<path>` uncommitted-changes stat; `&base=<ref>` compares base...HEAD |
| `GET` | `/api/projects/:id/stored` | What has been mirrored to Hippius for a project |
| `POST` | `/api/stored/:id/restore` | Pull a stored file back into its workspace and verify it |
| `POST` | `/api/stored/:id/retry` | Queue a failed upload again |
| `POST` | `/api/storage/key` | Generate a Hippius encryption key (shown once) |
| `GET` | `/api/integrations`, `/api/integrations/status` | Atlas / 404 / GitHub: configuration, and live checks |
| `GET` | `/api/ditto/tools` | The tools Ditto's MCP server offers |
| `GET/POST` | `/api/skills`, `/api/skills/sync` | List / re-sync + back up skills to Ditto |
| `GET` | `/api/brand` | Name, logos and colour overrides (public) |
| `GET` | `/api/brand/asset/:file` | An image from the `brand/` folder (public) |
| `PUT` | `/api/appearance` | Save the background, sidebar and accent colours (Settings → Appearance) into `brand.json` |
| `POST` | `/api/captures` | A page sent by the BitBull browser extension (screenshot, text, outline…; up to 16 MB) |
| `GET` | `/api/captures/next` | The next captured page waiting for the open chat |
| `GET` | `/api/links` | Read-only linked folders (name, path, entries, readOnly, noExec); listed only, never changed |
| `GET` | `/api/network` | Static allowlist, your approvals, pending/recent agent requests, recently blocked hosts |
| `POST` | `/api/network/requests/:id` | Answer an agent's request: `{decision: "host" \| "domain" \| "deny"}` |
| `POST/DELETE` | `/api/network/approved` | Allow `{host, scope: "host" \| "domain"}` / remove `/:host?scope=` |
| `GET` | `/api/activity` | Activity events (`?after=&level=&sessionId=&limit=`) |
| `GET` | `/api/activity/stream` | Live activity (SSE; `?token=` for EventSource) |

```bash
curl -s https://bitbull.example.com/api/v1/chat \
  -H "Authorization: Bearer $APP_TOKEN" -H 'content-type: application/json' \
  -d '{"message":"What did I decide about the Roadwolf boss fight?","model":"gpt-5"}'
```

## Layout

```
agent/SYSTEM.md        system prompt (memory rules, persona)
skills/<name>/SKILL.md skills, shared by both engines, backed up to Ditto
server/src/
  index.ts             HTTP API + static UI + auth
  agent.ts             turn runner: history, engines, Ditto archive
  engines/opencode.ts  OpenCode engine (SayGM via OpenAI + Anthropic providers)
  engines/claude.ts    Claude Agent SDK engine (SayGM Anthropic endpoint)
  ditto.ts             Ditto MCP client (archive turns, back up skills)
  models.ts            SayGM model list
  activity.ts          activity feed (memory + logs/activity.jsonl, SSE)
  subagents.ts         subagent definitions for both engines
subagents/<name>.md    subagents (reviewer, challenger, debugger, …)
egress/                allowlist proxy for the sandbox
scripts/bitbull-wsl/        Windows: locked-down WSL distro setup, deploy, start
web/src/               React UI
```

## Adding an engine

Implement `AgentEngine` from `server/src/engines/types.ts` (yield `text` / `tool_*` /
`done` events) and register it in `server/src/agent.ts`. The UI picks it up from
`/api/config`.

## Installing the Windows app: the warning you will see

The desktop installer is **not code-signed yet**. Windows will say "Windows protected your
PC" (SmartScreen): choose **More info → Run anyway**. On a machine with **Smart App Control**
switched on — the default on a clean Windows 11 install — the installer is blocked outright
with no override. Do not turn Smart App Control off: it cannot be switched back on without
reinstalling Windows, and you do not need the installer.

BitBull itself is the Docker stack, and the desktop app is only a launcher for it. Everything
works without the installer:

```bash
cp .env.example .env   # fill it in
docker compose up -d   # then open http://localhost:8787
```

Every release publishes SHA256 checksums beside the binaries; check your download against the
one for its release before running it. Signing is planned (see `docs/CLIENTS.md`, Phase 5.5);
until then an unsigned installer is the honest state of things rather than something to work
around.

## Licence

BitBull is free software under the **GNU Affero General Public License v3.0** — see
[LICENSE](LICENSE). Copyright © 2026 BitBob Ltd.

The AGPL is chosen deliberately: BitBull is server software, and the AGPL is the licence that
asks anyone who runs a modified version as a service to publish their modifications, not only
those who distribute a copy. If you run BitBull privately, change it and never offer it to
anyone else, the AGPL asks nothing of you.
