/**
 * Discord watching (server/src/discord.ts): the owner's own Discord bot, the channels they tick
 * for BitBull to watch, and how to bring in announcements from servers they only belong to.
 * Read-only: nothing here, and nothing a bot is given, can post.
 */
import { useEffect, useState } from 'react'
import { api, type DiscordGuild, type DiscordState } from './api'
import { IconRefresh, IconX } from './icons'

const readable = (e: unknown) => (e instanceof Error ? e.message : String(e))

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
  const watched = state?.channels ?? []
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
                Next: tick the watched channels for a bot (Discord Ops, say) in that bot’s settings. Ask it what happened, or give it a schedule for a digest or a regular check. A bot that reads Discord gets nothing else: no web, no shell, no memory, no connected services.
              </p>
            </>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    </div>
  )
}
