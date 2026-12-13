/**
 * Telegram watching (server/src/tgwatch.ts): sign in to Telegram as yourself with its QR code,
 * tick the groups and channels a dog may read. Read-only: nothing here, and nothing a dog is
 * given, can send, join or mark anything as read.
 */
import { useEffect, useMemo, useState } from 'react'
import qrcode from 'qrcode-generator'
import { api, type TgAccountState } from './api'
import { IconRefresh, IconX } from './icons'

const readable = (e: unknown) => (e instanceof Error ? e.message : String(e))

function Qr({ text }: { text: string }) {
  const svg = useMemo(() => {
    const q = qrcode(0, 'M')
    q.addData(text)
    q.make()
    return q.createSvgTag({ cellSize: 4, margin: 0, scalable: true })
  }, [text])
  // the library draws the squares itself from the sign-in address: nothing from a stranger is put in the page
  return <div className="tg-qr" role="img" aria-label="Telegram sign-in QR code" dangerouslySetInnerHTML={{ __html: svg }} />
}

export function TelegramAccountDialog({ state, onState, onClose }: { state: TgAccountState | null; onState: (s: TgAccountState) => void; onClose: () => void }) {
  const [apiId, setApiId] = useState('')
  const [apiHash, setApiHash] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [avail, setAvail] = useState<{ chatId: number; title: string; kind: string }[] | null>(null)
  const [picked, setPicked] = useState<number[] | null>(null)
  const [filter, setFilter] = useState('')

  useEffect(() => {
    void api.tgAccount().then(onState).catch(() => {})
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose])

  const step = state?.signIn?.status
  const active = !!step && !['done', 'failed'].includes(step)
  // while a sign-in is under way, ask how it is going
  useEffect(() => {
    if (!active) return
    const t = setInterval(() => void api.tgAccount().then(onState).catch(() => {}), 1500)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active])

  const locked = state?.vault === 'locked'
  const connected = !!state?.connected
  const watched = state?.chats ?? []
  const ticked = picked ?? watched.map((c) => c.chatId)
  const changed = picked !== null && (picked.length !== watched.length || picked.some((id) => !watched.some((c) => c.chatId === id)))

  const run = async (key: string, fn: () => Promise<TgAccountState>) => {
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
  const look = async () => {
    setBusy('look')
    setError(null)
    try {
      setAvail((await api.tgAccountAvailable()).chats)
    } catch (e) {
      setError(readable(e))
    } finally {
      setBusy(null)
    }
  }
  useEffect(() => {
    if (connected && !locked && avail === null && !active) void look()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connected, locked, active])
  const toggle = (id: number) => setPicked(ticked.includes(id) ? ticked.filter((x) => x !== id) : [...ticked, id])
  const shown = (avail ?? []).filter((c) => !filter.trim() || c.title.toLowerCase().includes(filter.trim().toLowerCase()) || ticked.includes(c.chatId))

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal bot-modal" role="dialog" aria-label="Telegram watching">
        <header className="modal-head">
          <h2>Telegram watching</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <div className="modal-body form">
          <p className="pound-lede">
            BitBull Bots can watch Telegram groups and channels you are in and report what matters. BitBull signs in to Telegram as you, the way Telegram Desktop does, and only reads: it never sends, joins, or marks anything as read. This is separate from the BitBull bot you chat with on Telegram.
          </p>
          {locked && <p className="pound-warn">The vault is locked, so the sign-in can’t be read or saved. Unlock it and this carries on.</p>}

          {!connected && !active && state?.ended && (
            <p className="pound-warn">
              Telegram ended BitBull’s sign-in to your account on {new Date(state.ended.at).toLocaleString()} (it said: {state.ended.why}). That happens when the session is removed under Telegram → Settings → Devices, or when Telegram stops trusting a new sign-in. Sign in again below: your watch list of {state.chats.length} chat{state.chats.length === 1 ? '' : 's'} is kept, and so are the ticks in each bot.
            </p>
          )}
          {!connected && !active && (
            <div className="mail-form">
              <b>{state?.ended ? 'Sign in again' : 'Sign in once'}</b>
              <ol className="mail-steps">
                <li>
                  Open{' '}
                  <a href="https://my.telegram.org" target="_blank" rel="noreferrer">
                    my.telegram.org
                  </a>
                  , sign in with your phone number, and open <b>API development tools</b>. Create an application (any name, platform Desktop). It is free.
                </li>
                <li>
                  Copy its <b>api_id</b> and <b>api_hash</b> into the boxes below. They identify BitBull to Telegram as your own app.
                </li>
                <li>Press Show QR code, then scan it in the Telegram app: Settings → Devices → Link Desktop Device. Afterwards it is listed there as “BitBull (read-only watcher)”: leave that session in place, as ending it signs BitBull out.</li>
              </ol>
              <label>
                <span>api_id</span>
                <input value={apiId} onChange={(e) => setApiId(e.target.value)} placeholder={state?.apiId ? String(state.apiId) : 'e.g. 12345678'} inputMode="numeric" autoComplete="off" />
              </label>
              <label>
                <span>api_hash</span>
                <input type="password" value={apiHash} onChange={(e) => setApiHash(e.target.value)} placeholder={state?.apiId ? 'Saved. Leave empty to use it again' : '32 letters and digits'} autoComplete="off" spellCheck={false} />
                <small className="muted">Kept in BitBull’s vault and never shown again.</small>
              </label>
              {state?.signIn?.status === 'failed' && <p className="error">{state.signIn.error}</p>}
              <div className="form-actions">
                <button className="btn primary" disabled={!!busy || locked || (!apiId.trim() && !state?.apiId)} onClick={() => void run('start', () => api.tgAccountStart({ ...(apiId.trim() ? { apiId: apiId.trim() } : {}), ...(apiHash.trim() ? { apiHash: apiHash.trim() } : {}) }))}>
                  {busy === 'start' ? 'Reaching Telegram…' : 'Show QR code'}
                </button>
              </div>
            </div>
          )}

          {active && (
            <div className="mail-form">
              {step === 'starting' && <p className="muted">Reaching Telegram…</p>}
              {step === 'qr' && state?.signIn?.url && (
                <>
                  <b>Scan this in the Telegram app</b>
                  <small>Settings → Devices → Link Desktop Device. The code renews itself every half minute; scan whichever is showing.</small>
                  <Qr text={state.signIn.url} />
                </>
              )}
              {step === 'scanned' && <p className="muted">Scanned. Finishing the sign-in…</p>}
              {step === 'password' && (
                <>
                  <b>Your two-step verification password</b>
                  <small>Your account has an extra password (Telegram → Settings → Privacy and Security → Two-Step Verification). Telegram needs it to finish. It is used once and not kept.</small>
                  {state?.signIn?.wrongPassword && <small className="pound-warn">Telegram said that password was wrong. Try again.</small>}
                  <div className="dav-help-row">
                    <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="off" placeholder="Two-step password" onKeyDown={(e) => e.key === 'Enter' && password && void run('pw', () => api.tgAccountPassword(password)).then(() => setPassword(''))} />
                    <button className="btn primary" disabled={!password || !!busy} onClick={() => void run('pw', () => api.tgAccountPassword(password)).then(() => setPassword(''))}>
                      Continue
                    </button>
                  </div>
                </>
              )}
              <div className="form-actions">
                <button className="btn" onClick={() => void run('cancel', () => api.tgAccountCancel())}>
                  Cancel
                </button>
              </div>
            </div>
          )}

          {connected && !active && (
            <>
              <div className="mail-acct">
                <div className="mail-acct-who">
                  <b>{state?.name || 'Your account'}</b>
                  <small className="pound-ok">Signed in, read-only. In Telegram it shows under Settings → Devices as “BitBull (read-only watcher)”. Ending that session there signs BitBull out.</small>
                </div>
                <span />
                <button className="btn sm" disabled={!!busy} onClick={() => confirm('Remove BitBull’s Telegram sign-in and its watch list?') && void run('remove', () => api.tgAccountRemove()).then(() => (setAvail(null), setPicked(null)))}>
                  Remove
                </button>
              </div>
              <div className="field">
                <div className="dc-head">
                  <span>Chats to watch</span>
                  <button className="btn sm" disabled={!!busy || locked} onClick={() => void look()}>
                    <IconRefresh size={13} /> {busy === 'look' ? 'Looking…' : 'Look again'}
                  </button>
                </div>
                <small className="muted">Groups and channels only. One-to-one chats are never offered, and a dog can read only what you tick here and then tick for that dog.</small>
                {avail && avail.length > 12 && <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Filter by name" />}
                {avail === null && !error && <p className="muted small">Asking Telegram…</p>}
                {avail?.length === 0 && <p className="muted small">This account isn’t in any group or channel.</p>}
                <div className="dc-guild tg-list">
                  {shown.map((c) => {
                    const w = watched.find((x) => x.chatId === c.chatId)
                    return (
                      <label className="int-row" key={c.chatId}>
                        <input type="checkbox" checked={ticked.includes(c.chatId)} onChange={() => toggle(c.chatId)} />
                        <div>
                          <b>{c.title}</b>
                          <small>
                            {c.kind === 'channel' ? 'Channel. ' : 'Group. '}
                            {w ? (w.bots.length ? `Read by ${w.bots.join(', ')}.` : 'Watched. Tick it for a bot in that bot’s settings.') : ''}
                            {w?.lastError ? ` Last read failed: ${w.lastError}` : ''}
                          </small>
                        </div>
                      </label>
                    )
                  })}
                </div>
                {changed && (
                  <div className="form-actions">
                    <button className="btn" disabled={!!busy} onClick={() => setPicked(null)}>
                      Undo
                    </button>
                    <button className="btn primary" disabled={!!busy || locked} onClick={() => void run('save', () => api.tgAccountChats(ticked)).then((ok) => ok && setPicked(null))}>
                      {busy === 'save' ? 'Saving…' : `Watch ${ticked.length} chat${ticked.length === 1 ? '' : 's'}`}
                    </button>
                  </div>
                )}
              </div>
              <p className="muted small">Next: tick the watched chats for a bot in that bot’s settings. A bot that reads Telegram gets nothing else: no web, no shell, no connected services, and read-only memory.</p>
            </>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    </div>
  )
}
