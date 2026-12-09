import { useEffect, useState } from 'react'
import { api, type MailDraft, type MailState, type MsSignIn } from './api'
import { IconCheck, IconTrash, IconX } from './icons'

/** The server's reason, without the status code and JSON wrapper it travels in. */
function readable(e: unknown): string {
  const m = e instanceof Error ? e.message.replace(/^\d{3}\s+/, '') : ''
  try {
    const j = JSON.parse(m) as { error?: string }
    if (typeof j.error === 'string') return j.error
  } catch {
    /* plain text */
  }
  return m || 'That didn’t work'
}

/**
 * Mail for bots (server/src/mail.ts): the mailboxes BitBull may read, and the drafts bots have
 * written that wait for the owner. BitBull never sends: approving a draft saves it to that
 * mailbox's Drafts folder.
 */
export function MailDialog({ state, onState, onClose }: { state: MailState | null; onState: (s: MailState) => void; onClose: () => void }) {
  const [adding, setAdding] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [tested, setTested] = useState<Record<string, { ok: boolean; text: string }>>({})

  useEffect(() => {
    void api.mail().then(onState).catch(() => {})
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onClose])

  const run = async (key: string, fn: () => Promise<MailState>) => {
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
  const waiting = state?.drafts.filter((d) => d.status === 'pending') ?? []
  const done = state?.drafts.filter((d) => d.status !== 'pending').slice(0, 8) ?? []
  const locked = state?.vault === 'locked'

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal bot-modal" role="dialog" aria-label="Mail">
        <header className="modal-head">
          <h2>Mail</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <div className="modal-body form">
          <p className="pound-lede">
            BitBull reads these mailboxes for the bots you tick them for, and never changes them: nothing is marked read, moved or deleted. It can’t send mail. A bot’s reply waits here; when you approve it, it goes to that mailbox’s Drafts folder for you to send.
          </p>
          {locked && <p className="pound-warn">The vault is locked, so mail is paused: mailbox passwords are kept only there. Unlock it from the bar at the top of BitBull.</p>}
          {error && <p className="error">{error}</p>}

          <div className="field">
            <span>Drafts waiting for you{waiting.length ? ` (${waiting.length})` : ''}</span>
            {waiting.length ? (
              <div className="bot-preview">
                {waiting.map((d) => (
                  <DraftCard key={d.id} d={d} busy={busy === d.id} disabled={locked} onDecide={(action, edit) => run(d.id, () => api.mailDraft(d.id, action, edit))} />
                ))}
              </div>
            ) : (
              <small className="muted">Nothing waiting.</small>
            )}
            {done.length > 0 && (
              <details className="mail-done">
                <summary>Recently decided</summary>
                <ul className="bot-card-list">
                  {done.map((d) => (
                    <li key={d.id}>
                      <span className={`pill ${d.status === 'saved' ? 'ok' : ''}`}>{d.status === 'saved' ? 'in Drafts' : 'declined'}</span> <b>{d.subject}</b> <span className="muted">to {d.to.join(', ')}</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </div>

          <div className="field">
            <span>Mailboxes</span>
            {state?.accounts.map((a) => (
              <div key={a.id} className="mail-acct">
                <div className="mail-acct-who">
                  <b>{a.label}</b>
                  <small>
                    {a.address} · {a.host} · {a.bots.length ? `read by ${a.bots.join(', ')}` : 'no bot uses it yet: tick it in a bot’s settings'}
                  </small>
                  {(tested[a.id] ?? (a.lastError ? { ok: false, text: a.lastError } : null)) && (
                    <small className={(tested[a.id]?.ok ?? false) ? 'pound-ok' : 'pound-warn'}>{(tested[a.id] ?? { text: a.lastError }).text}</small>
                  )}
                </div>
                <button
                  className="btn sm"
                  disabled={busy === a.id || locked}
                  onClick={async () => {
                    setBusy(a.id)
                    try {
                      const r = await api.mailTest(a.id)
                      setTested((t) => ({ ...t, [a.id]: { ok: r.ok, text: r.text } }))
                      onState(r.state)
                    } finally {
                      setBusy(null)
                    }
                  }}
                >
                  {busy === a.id ? 'Checking…' : 'Check'}
                </button>
                <button
                  className="icon-btn sm"
                  title={`Remove ${a.label}: its password is deleted and no bot can read it`}
                  onClick={() => confirm(`Remove ${a.label}? BitBull deletes its password and every bot loses it. The mailbox itself is untouched.`) && void run(a.id, () => api.mailRemove(a.id))}
                >
                  <IconTrash size={14} />
                </button>
              </div>
            ))}
            {state && !state.accounts.length && !adding && <small className="muted">No mailboxes yet.</small>}
            {adding && state ? (
              <AddMailbox
                providers={state.providers}
                clientId={state.microsoftClientId ?? ''}
                busy={busy === 'add'}
                onCancel={() => setAdding(false)}
                onAdd={async (v) => (await run('add', () => api.mailAdd(v))) && setAdding(false)}
                onSignedIn={(s) => (onState(s), setAdding(false))}
                onError={setError}
              />
            ) : (
              <button type="button" className="btn mail-add" disabled={locked || !state} onClick={() => (setError(null), setAdding(true))}>
                Add a mailbox
              </button>
            )}
          </div>

        </div>
      </div>
    </div>
  )
}

function AddMailbox({
  providers,
  clientId: savedClient,
  busy,
  onAdd,
  onCancel,
  onSignedIn,
  onError,
}: {
  providers: MailState['providers']
  clientId: string
  busy: boolean
  onAdd: (v: { provider: string; address: string; password: string; host?: string; label?: string }) => void
  onCancel: () => void
  onSignedIn: (s: MailState) => void
  onError: (e: string | null) => void
}) {
  const [provider, setProvider] = useState(providers[0]?.id ?? 'gmail')
  const [clientId, setClientId] = useState(savedClient)
  const [signIn, setSignIn] = useState<MsSignIn | null>(null)
  const [starting, setStarting] = useState(false)
  const [copied, setCopied] = useState(false)

  // while a Microsoft sign-in waits for the code to be typed, ask BitBull how it is going
  useEffect(() => {
    if (!signIn || signIn.status !== 'waiting') return
    const t = setInterval(() => {
      void api
        .mailMicrosoftStatus(signIn.id)
        .then((r) => {
          setSignIn(r.signIn)
          if (r.signIn.status === 'done' && r.state) onSignedIn(r.state)
        })
        .catch(() => setSignIn((s) => (s ? { ...s, status: 'failed', error: 'BitBull lost track of the sign-in. Start again.' } : s)))
    }, 3000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signIn?.id, signIn?.status])
  const [address, setAddress] = useState('')
  const [password, setPassword] = useState('')
  const [host, setHost] = useState('')
  const [label, setLabel] = useState('')
  const p = providers.find((x) => x.id === provider)
  const startMicrosoft = async () => {
    setStarting(true)
    onError(null)
    try {
      setSignIn((await api.mailMicrosoftStart({ address: address.trim(), clientId: clientId.trim(), ...(label.trim() ? { label: label.trim() } : {}) })).signIn)
    } catch (e) {
      onError(readable(e))
    } finally {
      setStarting(false)
    }
  }
  if (signIn)
    return (
      <div className="mail-form">
        {signIn.status === 'failed' ? (
          <p className="error">{signIn.error ?? 'The sign-in didn’t finish.'}</p>
        ) : (
          <>
            <b>Finish at Microsoft</b>
            <ol className="mail-steps">
              <li>
                Open{' '}
                <a href={signIn.verificationUri} target="_blank" rel="noopener noreferrer">
                  {signIn.verificationUri.replace(/^https:\/\//, '')}
                </a>{' '}
                in your own browser.
              </li>
              <li>
                Type this code: <code className="mail-code">{signIn.userCode}</code>{' '}
                <button type="button" className="btn sm" onClick={() => void navigator.clipboard.writeText(signIn.userCode).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1800)))}>
                  {copied ? 'Copied' : 'Copy'}
                </button>
              </li>
              <li>
                Sign in as <b>{signIn.address}</b> and approve. Microsoft will name your own app and say it wants to read and write mail over IMAP: BitBull only reads, and saves drafts you approve.
              </li>
            </ol>
            <small className="muted">Waiting for Microsoft… this box closes by itself when the mailbox opens. The code lasts about 15 minutes. Your password is typed at Microsoft, never here.</small>
          </>
        )}
        <div className="form-actions">
          <span className="grow" />
          <button type="button" className="btn" onClick={signIn.status === 'failed' ? () => setSignIn(null) : onCancel}>
            {signIn.status === 'failed' ? 'Back' : 'Close'}
          </button>
        </div>
      </div>
    )
  return (
    <form
      className="mail-form"
      onSubmit={(e) => {
        e.preventDefault()
        if (p?.oauth) return void startMicrosoft()
        onAdd({ provider, address: address.trim(), password, ...(p?.host ? {} : { host: host.trim() }), ...(label.trim() ? { label: label.trim() } : {}) })
      }}
    >
      <label>
        <span>Kind</span>
        <select className="pound-select" value={provider} onChange={(e) => setProvider(e.target.value)}>
          {providers.map((x) => (
            <option key={x.id} value={x.id}>{x.label}</option>
          ))}
        </select>
      </label>
      <label>
        <span>Email address</span>
        <input value={address} onChange={(e) => setAddress(e.target.value)} placeholder="you@example.com" autoComplete="off" spellCheck={false} />
      </label>
      {!p?.host && (
        <label>
          <span>Incoming (IMAP) server</span>
          <input value={host} onChange={(e) => setHost(e.target.value)} placeholder="mail.example.com" autoComplete="off" spellCheck={false} />
        </label>
      )}
      {p?.oauth ? (
        <>
          <label>
            <span>Application (client) ID</span>
            <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="1a2b3c4d-0000-0000-0000-123456789abc" autoComplete="off" spellCheck={false} />
            <small className="muted">{p.help}</small>
          </label>
          <details className="mail-done">
            <summary>How to get the application ID (once, about five minutes)</summary>
            <ol className="mail-steps">
              <li>Go to entra.microsoft.com (or portal.azure.com) and sign in with any Microsoft account. Open App registrations → New registration.</li>
              <li>Name it anything, such as “BitBull mail”. Under Supported account types choose one that includes personal Microsoft accounts. Leave Redirect URI empty. Register.</li>
              <li>Open Authentication and switch on “Allow public client flows”. Save.</li>
              <li>Copy the Application (client) ID from Overview and paste it above. There is no secret to create or copy.</li>
            </ol>
            <small className="muted">The registration is yours: Microsoft shows its name when you approve, and you can remove BitBull’s access at any time at account.microsoft.com under Privacy → Apps and services.</small>
          </details>
        </>
      ) : (
        <label>
          <span>{provider === 'gmail' ? 'App password' : 'Password'}</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          {p && <small className="muted">{p.help}</small>}
        </label>
      )}
      <label>
        <span>Name it (optional)</span>
        <input value={label} maxLength={60} onChange={(e) => setLabel(e.target.value)} placeholder="What to call it" />
      </label>
      <small className="muted">
        {p?.oauth
          ? 'BitBull asks Microsoft for IMAP access only (no permission to send), checks the mailbox opens, and keeps the sign-in in its vault, encrypted. No bot is shown it, and no bot can read this mailbox until you tick it in that bot’s settings.'
          : 'BitBull signs in once to check, then keeps the password in its vault, encrypted. No bot is shown it, and no bot can read this mailbox until you tick it in that bot’s settings.'}
      </small>
      <div className="form-actions">
        <span className="grow" />
        <button type="button" className="btn" onClick={onCancel}>Cancel</button>
        {p?.oauth ? (
          <button type="submit" className="btn primary" disabled={starting || !address.trim() || !clientId.trim()}>{starting ? 'Asking Microsoft…' : 'Sign in with Microsoft'}</button>
        ) : (
          <button type="submit" className="btn primary" disabled={busy || !address.trim() || !password}>{busy ? 'Signing in…' : 'Sign in and add'}</button>
        )}
      </div>
    </form>
  )
}

function DraftCard({ d, busy, disabled, onDecide }: { d: MailDraft; busy: boolean; disabled?: boolean; onDecide: (action: 'save' | 'decline', edit?: { to: string[]; subject: string; body: string }) => void }) {
  const [to, setTo] = useState(d.to.join(', '))
  const [subject, setSubject] = useState(d.subject)
  const [body, setBody] = useState(d.body)
  return (
    <div className="bot-card mail-draft">
      <div className="mail-draft-meta">
        <b>{d.bot || 'A bot'}</b> <span className="muted">from {d.account}</span>
        {d.why && <small className="muted">Why: {d.why}</small>}
        {d.reply && <small className="muted">Answers “{d.reply.subject}” from {d.reply.from}</small>}
      </div>
      <label>
        <span>To</span>
        <input value={to} onChange={(e) => setTo(e.target.value)} spellCheck={false} />
      </label>
      {d.cc.length > 0 && <small className="muted">Cc: {d.cc.join(', ')}</small>}
      <label>
        <span>Subject</span>
        <input value={subject} maxLength={300} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label>
        <span>Message</span>
        <textarea rows={7} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <div className="form-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => onDecide('decline')}>Decline</button>
        <span className="grow" />
        <button
          type="button"
          className="btn primary"
          disabled={busy || disabled || !to.trim() || !body.trim()}
          title="Saves it to this mailbox’s Drafts folder. It isn’t sent: you send it from your mail app."
          onClick={() => onDecide('save', { to: to.split(/[,;]/).map((x) => x.trim()).filter(Boolean), subject, body })}
        >
          <IconCheck size={14} /> {busy ? 'Saving…' : 'Save to Drafts'}
        </button>
      </div>
    </div>
  )
}
