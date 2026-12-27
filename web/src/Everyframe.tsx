/**
 * EveryFrame Studio (server/src/everyframe.ts): connect it by approving BitBull at EveryFrame,
 * and approve or decline each thing a bot asks to run that would spend credits or change something.
 */
import { useEffect, useState } from 'react'
import { api, type EfRequest, type EveryframeState } from './api'
import { IconCheck, IconX } from './icons'

const readable = (e: unknown) => (e instanceof Error ? e.message : String(e))

export function EveryframeDialog({ state, onState, onClose, notice }: { state: EveryframeState | null; onState: (s: EveryframeState) => void; onClose: () => void; notice?: { ok: boolean; text: string } | null }) {
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    void api.everyframe().then(onState).catch(() => {})
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose])

  const run = async (key: string, fn: () => Promise<EveryframeState>) => {
    setBusy(key)
    setError(null)
    try {
      onState(await fn())
    } catch (e) {
      setError(readable(e))
    } finally {
      setBusy(null)
    }
  }
  const connect = async () => {
    setBusy('connect')
    setError(null)
    try {
      const r = await api.everyframeConnect()
      // off to EveryFrame's own page; it sends the browser back here and App.tsx finishes the sign-in
      if (r.url) window.location.assign(r.url)
      else onState(r.state)
    } catch (e) {
      setError(readable(e))
    } finally {
      setBusy(null)
    }
  }
  const locked = state?.vault === 'locked'
  const waiting = state?.requests.filter((r) => r.status === 'pending') ?? []
  const done = state?.requests.filter((r) => r.status !== 'pending').slice(0, 8) ?? []
  const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(window.location.origin)

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal bot-modal" role="dialog" aria-label="EveryFrame Studio">
        <header className="modal-head">
          <h2>EveryFrame Studio</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <div className="modal-body form">
          {notice && <p className={notice.ok ? 'pound-ok' : 'error'}>{notice.text}</p>}
          <p className="pound-lede">
            AI video, image and speech generation on Bittensor subnet 117. BitBull connects to EveryFrame’s own agent service with your Studio account, so work is paid from your Studio credits and plan. A bot can look things up and get prices freely; anything that generates, uploads or changes waits here for your yes.
          </p>
          {locked && <p className="pound-warn">The vault is locked, so the sign-in can’t be read or saved. Unlock it and this carries on.</p>}

          {!state?.connected ? (
            <div className="mail-form">
              <b>Connect your Studio account</b>
              <ol className="mail-steps">
                <li>Press Connect. BitBull sends you to EveryFrame’s own page.</li>
                <li>Sign in there if asked, and choose what BitBull may do: read-only, editing, or paid generation, and the most it may spend on one generation. That limit is EveryFrame’s, and it holds whatever BitBull does.</li>
                <li>EveryFrame sends you back here, connected. If the browser stops on a page at 127.0.0.1 that won’t load, change 127.0.0.1 to localhost in the address bar and press Enter.</li>
              </ol>
              {!local && <small className="pound-warn">Open BitBull at http://localhost on the PC it runs on (not {window.location.origin}) first: EveryFrame only sends a sign-in back to that computer itself.</small>}
              <small className="muted">Your account’s Fingerprint is not used and should not be given to any bot: it is a sign-in secret with no limits.</small>
              {state?.lastError && <p className="error">{state.lastError}</p>}
              <div className="form-actions">
                <button className="btn primary" disabled={!!busy || locked} onClick={() => void connect()}>
                  {busy === 'connect' ? 'Opening EveryFrame…' : 'Connect'}
                </button>
              </div>
            </div>
          ) : (
            <div className="mail-acct">
              <div className="mail-acct-who">
                <b>Connected</b>
                <small className="pound-ok">
                  {state.tools} tools from EveryFrame. {state.bots.length ? `Used by ${state.bots.join(', ')}.` : 'No bot uses it yet: tick it in a bot’s settings.'}
                </small>
              </div>
              <span />
              <button className="btn sm" disabled={!!busy} onClick={() => confirm('Disconnect EveryFrame Studio from BitBull?') && void run('off', () => api.everyframeDisconnect())}>
                Disconnect
              </button>
            </div>
          )}

          <div className="field">
            <span>Waiting for your yes{waiting.length ? ` (${waiting.length})` : ''}</span>
            {waiting.length ? (
              waiting.map((r) => <RequestCard key={r.id} r={r} busy={busy === r.id} disabled={locked || !state?.connected} onDecide={(a) => void run(r.id, () => api.everyframeDecide(r.id, a))} />)
            ) : (
              <small className="muted">Nothing waiting. When a bot wants to generate, upload or change something at EveryFrame, it shows here with exactly what would be sent.</small>
            )}
          </div>
          {done.length > 0 && (
            <div className="field">
              <span>Recent</span>
              {done.map((r) => (
                <div key={r.id} className="mail-draft done">
                  <div className="mail-draft-meta">
                    <b>{r.tool}</b>
                    <small className={r.status === 'done' ? 'pound-ok' : r.status === 'failed' ? 'pound-warn' : 'muted'}>{r.status === 'done' ? 'Approved and run' : r.status === 'failed' ? 'Approved, but it failed' : 'Declined'}</small>
                    {r.bot && <small>{r.bot}</small>}
                  </div>
                  {r.result && <pre className="ef-args">{r.result}</pre>}
                </div>
              ))}
            </div>
          )}
          {error && <p className="error">{error}</p>}
        </div>
      </div>
    </div>
  )
}

function RequestCard({ r, busy, disabled, onDecide }: { r: EfRequest; busy: boolean; disabled?: boolean; onDecide: (a: 'approve' | 'decline') => void }) {
  return (
    <div className="mail-draft">
      <div className="mail-draft-meta">
        <b>{r.tool}</b>
        <small>
          {r.bot || 'A chat'} · {new Date(r.createdAt).toLocaleString()}
        </small>
        {r.why && <small>Why: {r.why}</small>}
      </div>
      <small className="muted">Exactly what would be sent to EveryFrame:</small>
      <pre className="ef-args">{JSON.stringify(r.args, null, 2)}</pre>
      <small className="pound-warn">If this generates, approving spends Studio credits, up to the per-generation limit you set at EveryFrame. The price a bot quotes is its own reading: check it against the request.</small>
      <div className="form-actions">
        <button className="btn" disabled={busy} onClick={() => onDecide('decline')}>
          Decline
        </button>
        <button className="btn primary" disabled={busy || disabled} onClick={() => onDecide('approve')}>
          <IconCheck size={14} /> {busy ? 'Running…' : 'Approve and run'}
        </button>
      </div>
    </div>
  )
}
