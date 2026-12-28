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
