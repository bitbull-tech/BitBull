/**
 * Discord watching (server/src/discord.ts): the owner's own Discord bot, the channels they tick
 * for BitBull to watch, and how to bring in announcements from servers they only belong to.
 * Read-only: nothing here, and nothing a bot is given, can post.
 */
import { useEffect, useRef, useState } from 'react'
import { api, type DiscordGuild, type DiscordState, type DiscordView } from './api'
import { IconRefresh, IconX } from './icons'

const readable = (e: unknown) => (e instanceof Error ? e.message : String(e))

/**
 * The other route: sign in to Discord as yourself, in BitBull's own browser, and list channels by
 * their links. Covers what a bot can't be added to; against Discord's terms, and said so here.
 */
function DiscordAsYou({ state, onState, locked }: { state: DiscordState | null; onState: (s: DiscordState) => void; locked: boolean }) {
  const [view, setView] = useState<DiscordView | null>(null)
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const img = useRef<HTMLImageElement>(null)
  const me = state?.me
  const mine = (state?.channels ?? []).filter((c) => c.via === 'you')

  // while the sign-in is open, show BitBull's browser about once a second
  useEffect(() => {
    if (!open) return
    let stop = false
    const tick = async () => {
      try {
        const v = await api.discordMeView()
        if (stop) return
        setView(v)
        if (v.status !== 'open') {
          onState(v.state)
          setOpen(false)
          if (v.status === 'failed') setError(v.error ?? 'The sign-in did not finish.')
          return
        }
      } catch (e) {
        if (!stop) setError(readable(e))
      }
      if (!stop) setTimeout(tick, 1100)
    }
    void tick()
    return () => {
      stop = true
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const act = async (key: string, fn: () => Promise<unknown>) => {
    setBusy(key)
    setError(null)
    try {
      await fn()
      return true
    } catch (e) {
      setError(readable(e))
      return false
    } finally {
      setBusy(null)
    }
  }
  const send = (v: { click?: { x: number; y: number }; text?: string; key?: string }) => void api.discordMeInput(v).catch((e) => setError(readable(e)))

  return (
    <div className="mail-form">
      <b>Or: sign in as yourself</b>
      <small className="muted">
        For channels a bot can’t be added to, such as ordinary chat in a server you don’t run. BitBull opens Discord’s own web page in a browser of its own (not your Chrome), you sign in there, and a dog can then read the channels you list. It can’t click, type or post: the only thing a dog can cause is the reading of a listed channel.
      </small>
      <small className="pound-warn">Discord’s terms don’t allow automating a personal account, and Discord does ban accounts for it. Reading through the real web page is the least conspicuous way, not a safe one. This is at your own risk.</small>
      {!me?.connected && !open && (
        <div className="form-actions">
          <button className="btn primary" disabled={locked || !!busy} onClick={() => void act('start', () => api.discordMeStart()).then((ok) => ok && (setView(null), setOpen(true)))}>
            {busy === 'start' ? 'Opening Discord…' : 'Sign in as me'}
          </button>
        </div>
      )}
      {open && (
        <div className="dc-view">
          <small>
            This is BitBull’s own browser. Easiest: open Discord on your phone → You → Scan QR Code, and scan the code below. Or click a box in the picture and type into it here.
          </small>
          {view?.image ? (
            <img
              ref={img}
              className="dc-shot"
              src={`data:image/jpeg;base64,${view.image}`}
              alt="Discord’s sign-in page in BitBull’s browser"
              draggable={false}
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect()
                send({ click: { x: Math.round(((e.clientX - r.left) / r.width) * view.width), y: Math.round(((e.clientY - r.top) / r.height) * view.height) } })
              }}
            />
          ) : (
            <p className="muted small">Opening Discord’s sign-in page…</p>
          )}
          <div className="dav-help-row">
            <input type="password" value={text} onChange={(e) => setText(e.target.value)} placeholder="Type here, then Send to the clicked box" autoComplete="off" spellCheck={false} onKeyDown={(e) => e.key === 'Enter' && text && (send({ text }), setText(''))} />
            <button type="button" className="btn sm" disabled={!text} onClick={() => (send({ text }), setText(''))}>
              Send
            </button>
            <button type="button" className="btn sm" onClick={() => send({ key: 'Enter' })}>
              Enter
            </button>
            <button type="button" className="btn sm" onClick={() => send({ key: 'Tab' })}>
              Tab
            </button>
            <button type="button" className="link small" onClick={() => void api.discordMeCancel().then(onState).finally(() => setOpen(false))}>
              Cancel
            </button>
          </div>
          <small className="muted">What you type here goes to that page and nowhere else. It is hidden as you type.</small>
        </div>
      )}
      {me?.connected && (
        <>
          <div className="mail-acct">
            <div className="mail-acct-who">
              <b>Signed in as you</b>
              <small className="pound-ok">The browser opens only to read, then closes. To end it at Discord too: User Settings → Devices.</small>
            </div>
            <span />
            <button className="btn sm" disabled={!!busy} onClick={() => confirm('Remove BitBull’s Discord sign-in and the channels read with it?') && void act('remove', async () => onState(await api.discordMeRemove()))}>
              Remove
            </button>
          </div>
          {mine.map((c) => (
            <div className="mail-acct" key={c.id}>
              <div className="mail-acct-who">
                <b>{c.whole ? c.guild : `#${c.name}`}</b>
                <small>
                  {c.whole ? `The whole server, ${c.name}` : c.guild} · {c.bots.length ? `read by ${c.bots.join(', ')}` : 'tick it for a bot in that bot’s settings'}
                </small>
                {c.lastError && <small className="pound-warn">{c.lastError}</small>}
              </div>
              <span />
              <button className="btn sm" disabled={!!busy} onClick={() => void act(c.id, async () => onState(await api.discordMeDrop(c.id)))}>
                Stop watching
              </button>
            </div>
          ))}
          <label>
            <span>Add a server or a channel</span>
            <div className="dav-help-row">
              <input value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://discord.com/channels/…/…" spellCheck={false} />
              <button type="button" className="btn sm primary" disabled={!link.trim() || !!busy || locked} onClick={() => void act('addall', async () => onState(await api.discordMeAdd(link.trim(), true))).then((ok) => ok && setLink(''))}>
                {busy === 'addall' ? 'Listing its channels…' : 'Watch the whole server'}
              </button>
              <button type="button" className="btn sm" disabled={!link.trim() || !!busy || locked} onClick={() => void act('add', async () => onState(await api.discordMeAdd(link.trim()))).then((ok) => ok && setLink(''))}>
                {busy === 'add' ? 'Opening it…' : 'Just this channel'}
              </button>
            </div>
            <small className="muted">
              In Discord, right-click any channel → Copy Link. For a whole server, BitBull finds every channel you can see in it each time it looks, so new channels are picked up, and a dog reads only the ones with something new. Reading a channel as you marks it as read in your own Discord, as opening it yourself would.
            </small>
          </label>
        </>
      )}
      {error && <p className="error">{error}</p>}
    </div>
  )
}

export function DiscordDialog({ state, onState, onClose }: { state: DiscordState | null; onState: (s: DiscordState) => void; onClose: () => void }) {
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [guilds, setGuilds] = useState<DiscordGuild[] | null>(null)
  const [picked, setPicked] = useState<string[] | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)

  useEffect(() => {
    void api.discord().then(onState).catch(() => {})
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose])

  const connected = !!state?.connected
  const locked = state?.vault === 'locked'
  // the Discord bot's channels; the ones read as you are listed in their own section below
  const watched = (state?.channels ?? []).filter((c) => c.via !== 'you')
  const ticked = picked ?? watched.map((c) => c.channelId)
  const changed = picked !== null && (picked.length !== watched.length || picked.some((id) => !watched.some((c) => c.channelId === id)))

  const look = async () => {
    setBusy('look')
    setError(null)
    try {
      setGuilds((await api.discordAvailable()).guilds)
    } catch (e) {
      setError(readable(e))
    } finally {
      setBusy(null)
    }
  }
  useEffect(() => {
    if (connected && !locked && guilds === null) void look()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, locked])

  const run = async (key: string, fn: () => Promise<DiscordState>) => {
    setBusy(key)
    setError(null)
    try {
      onState(await fn())
      return true
    } catch (e) {
      setError(readable(e))
      return false
    } finally {
      setBusy(null)
    }
  }
  const toggle = (id: string) => setPicked(ticked.includes(id) ? ticked.filter((x) => x !== id) : [...ticked, id])

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal bot-modal" role="dialog" aria-label="Discord watching">
        <header className="modal-head">
          <h2>Discord watching</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <div className="modal-body form">
          <p className="pound-lede">
            BitBull Bots can watch Discord channels for you and report what matters. It works through a Discord bot of your own that only reads: BitBull never posts, reacts or joins anything, and it never uses your own Discord login (Discord bans accounts for that).
          </p>
          {locked && <p className="pound-warn">The vault is locked, so the bot token can’t be read or saved. Unlock it and this carries on.</p>}

          {!connected ? (
            <div className="mail-form">
              <b>Set it up once</b>
              <ol className="mail-steps">
                <li>
                  In Discord, make a private server just for you (the + at the bottom of the server list). This is where the things you want watched will arrive.
                </li>
                <li>
                  Open{' '}
                  <a href="https://discord.com/developers/applications" target="_blank" rel="noreferrer">
                    discord.com/developers/applications
                  </a>
                  , press <b>New Application</b> and name it (for example “BitBull watch”). It is free.
                </li>
                <li>
                  On its <b>Bot</b> page, switch on <b>Message Content Intent</b> and save. Without it every message arrives empty.
                </li>
                <li>
                  Still on the Bot page, press <b>Reset Token</b>, copy the token and paste it below. It goes into BitBull’s vault and is never shown again, here or to any bot.
                </li>
              </ol>
              <label>
                <span>Bot token</span>
                <input type="password" autoComplete="off" spellCheck={false} value={token} onChange={(e) => setToken(e.target.value)} placeholder="Paste the token from the Bot page" />
              </label>
              <div className="form-actions">
                <button
                  className="btn primary"
                  disabled={!token.trim() || !!busy || locked}
                  onClick={() =>
                    void run('token', () => api.discordToken(token.trim())).then((ok) => {
                      if (ok) setToken('')
                    })
                  }
                >
                  {busy === 'token' ? 'Checking with Discord…' : 'Connect'}
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="mail-acct">
                <div className="mail-acct-who">
                  <b>{state?.bot?.name ?? 'Your Discord bot'}</b>
                  <small className="pound-ok">Connected. Read-only: View Channel and Read Message History.</small>
                </div>
                {state?.invite && (
                  <a className="btn sm" href={state.invite} target="_blank" rel="noreferrer" title="Opens Discord: pick your own server and approve. The bot is given View Channel and Read Message History, nothing else.">
                    Add it to a server
                  </a>
                )}
                {confirmRemove ? (
                  <button className="btn sm danger" disabled={!!busy} onClick={() => void run('remove', () => api.discordRemove()).then(() => (setConfirmRemove(false), setGuilds(null), setPicked(null)))}>
                    Remove for good
                  </button>
                ) : (
                  <button className="btn sm" onClick={() => setConfirmRemove(true)}>
                    Remove
                  </button>
                )}
              </div>

              <div className="mail-form">
                <b>Watching servers you only belong to</b>
                <ol className="mail-steps">
                  <li>
                    Press <b>Add it to a server</b> above and choose your own private server.
                  </li>
                  <li>
                    In the server you want watched (a subnet’s, say), open an <b>announcement channel</b> (the megaphone icon) and press <b>Follow</b>. Choose a channel in your private server for its posts to arrive in. One channel of yours per source keeps them apart.
                  </li>
                  <li>Come back here, press Look again and tick those channels of yours.</li>
                </ol>
                <small className="muted">Only announcement channels can be followed. Ordinary chat in a server you don’t run can’t be watched: Discord gives no permitted way to do it.</small>
              </div>

              <div className="field">
                <div className="dc-head">
                  <span>Channels to watch</span>
                  <button className="btn sm" disabled={!!busy || locked} onClick={() => void look()} title="Ask Discord again for the servers and channels your bot can see">
                    <IconRefresh size={13} /> {busy === 'look' ? 'Looking…' : 'Look again'}
                  </button>
                </div>
                {guilds === null && !error && <p className="muted small">Asking Discord…</p>}
                {guilds?.length === 0 && <p className="muted small">Your Discord bot isn’t in any server yet. Press “Add it to a server” above, then Look again.</p>}
                {guilds?.map((g) => (
                  <div className="dc-guild" key={g.id}>
                    <b>{g.name}</b>
                    {g.error && <small className="pound-warn">{g.error}</small>}
                    {!g.error && !g.channels.length && <small className="muted">No text or announcement channels the bot can see.</small>}
                    {g.channels.map((c) => {
                      const w = watched.find((x) => x.channelId === c.id)
                      return (
                        <label className="int-row" key={c.id}>
                          <input type="checkbox" checked={ticked.includes(c.id)} onChange={() => toggle(c.id)} />
                          <div>
                            <b>#{c.name}</b>
                            <small>
                              {c.kind === 'announcements' ? 'Announcement channel. ' : ''}
                              {w ? (w.bots.length ? `Read by ${w.bots.join(', ')}.` : 'Watched. Tick it for a bot in that bot’s settings.') : 'Not watched.'}
                              {w?.lastError ? ` Last read failed: ${w.lastError}` : ''}
                            </small>
                          </div>
                        </label>
                      )
                    })}
                  </div>
                ))}
                {/* watched channels the bot can no longer see still show, so they can be unticked */}
                {guilds &&
                  watched
                    .filter((w) => !guilds.some((g) => g.channels.some((c) => c.id === w.channelId)))
                    .map((w) => (
                      <label className="int-row" key={w.id}>
                        <input type="checkbox" checked={ticked.includes(w.channelId)} onChange={() => toggle(w.channelId)} />
                        <div>
                          <b>
                            {w.guild} / #{w.name}
                          </b>
                          <small className="pound-warn">Your Discord bot can’t see this channel any more.</small>
                        </div>
                      </label>
                    ))}
                {changed && (
                  <div className="form-actions">
                    <button className="btn" disabled={!!busy} onClick={() => setPicked(null)}>
                      Undo
                    </button>
                    <button className="btn primary" disabled={!!busy || locked} onClick={() => void run('save', () => api.discordChannels(ticked)).then((ok) => ok && setPicked(null))}>
                      {busy === 'save' ? 'Saving…' : `Watch ${ticked.length} channel${ticked.length === 1 ? '' : 's'}`}
                    </button>
                  </div>
                )}
              </div>
              <p className="muted small">
                Next: tick the watched channels for a bot (Discord Ops, say) in that bot’s settings. Ask it what happened, or give it a schedule for a digest or a regular check. A bot that reads Discord gets nothing else: no web, no shell, no connected services, and read-only memory.
              </p>
            </>
          )}
          {error && <p className="error">{error}</p>}
          <DiscordAsYou state={state} onState={onState} locked={!!locked} />
        </div>
      </div>
    </div>
  )
}
