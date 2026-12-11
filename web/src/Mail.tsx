import { useEffect, useState } from 'react'
import { api, type CalChange, type MailDraft, type MailState, type MsSignIn } from './api'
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
export function MailDialog({ state, onState, onClose, notice }: { state: MailState | null; onState: (s: MailState) => void; onClose: () => void; /** said at the top: how a Google sign-in that just came back went */ notice?: { ok: boolean; text: string } | null }) {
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
  const changes = state?.calendar?.changes.filter((c) => c.status === 'pending') ?? []
  const [calSignIn, setCalSignIn] = useState<MsSignIn | null>(null)
  // the first Gmail calendar: Google needs an OAuth client of the owner's own, registered once
  const [googleSetup, setGoogleSetup] = useState<string | null>(null)
  // a Krystal calendar that didn't connect on the mail server: why, and a place to name the right server
  const [davHelp, setDavHelp] = useState<{ id: string; error: string; server: string } | null>(null)
  const locked = state?.vault === 'locked'

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal bot-modal" role="dialog" aria-label="Mail and calendar">
        <header className="modal-head">
          <h2>Mail and calendar</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <div className="modal-body form">
          {notice && <p className={notice.ok ? 'pound-ok' : 'error'}>{notice.text}</p>}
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
            <span>Calendar changes waiting for you{changes.length ? ` (${changes.length})` : ''}</span>
            {changes.length ? (
              <div className="bot-preview">
                {changes.map((c) => (
                  <ChangeCard key={c.id} c={c} quiet={['caldav', 'google'].includes(state?.accounts.find((a) => a.id === c.accountId)?.calendar ?? '')} tz={state?.calendar?.tz ?? ''} busy={busy === c.id} disabled={locked} onDecide={(action) => run(c.id, () => api.calendarChange(c.id, action))} />
                ))}
              </div>
            ) : (
              <small className="muted">Nothing waiting. A bot with a calendar reads it freely; a new event, a move or a deletion waits here for your yes.</small>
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
                  <small>
                    Calendar:{' '}
                    {a.calendar ? (
                      <>
                        connected{state?.calendar?.bots[a.id]?.length ? `, used by ${state.calendar.bots[a.id].join(', ')}` : ', no bot uses it yet'}.{' '}
                        <button type="button" className="link small" onClick={() => confirm(`Disconnect the calendar of ${a.label}? The mailbox stays.`) && void run(a.id, () => api.calendarDisconnect(a.id))}>
                          Disconnect
                        </button>
                      </>
                    ) : a.provider === 'microsoft' ? (
                      <button
                        type="button"
                        className="link small"
                        disabled={locked}
                        onClick={async () => {
                          setError(null)
                          try {
                            setCalSignIn((await api.calendarConnect(a.id)).signIn)
                          } catch (e) {
                            setError(readable(e))
                          }
                        }}
                      >
                        Connect calendar
                      </button>
                    ) : a.provider === 'gmail' ? (
                      <button
                        type="button"
                        className="link small"
                        disabled={locked || busy === `cal-${a.id}`}
                        title="Signs in at Google’s own page and comes back here. An app password opens Gmail’s mail but not its calendar."
                        onClick={async () => {
                          setError(null)
                          if (!state?.calendar?.google?.ready) return setGoogleSetup(a.id)
                          setBusy(`cal-${a.id}`)
                          try {
                            // off to Google; it sends the browser back to this address, and App.tsx finishes the sign-in
                            window.location.assign((await api.calendarConnectGoogle(a.id)).google.url)
                          } catch (e) {
                            setError(readable(e))
                            setBusy(null)
                          }
                        }}
                      >
                        {busy === `cal-${a.id}` ? 'Opening Google…' : 'Connect calendar'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="link small"
                        disabled={locked || busy === `cal-${a.id}`}
                        title="The calendar that comes with this mailbox on its own server. It uses the mailbox’s password, already in the vault."
                        onClick={async () => {
                          setError(null)
                          setBusy(`cal-${a.id}`)
                          try {
                            onState((await api.calendarConnectDav(a.id)).state)
                            setDavHelp(null)
                          } catch (e) {
                            setDavHelp({ id: a.id, error: readable(e), server: '' })
                          } finally {
                            setBusy(null)
                          }
                        }}
                      >
                        {busy === `cal-${a.id}` ? 'Connecting…' : 'Connect calendar'}
                      </button>
                    )}
                  </small>
                  {googleSetup === a.id && (
                    <GoogleSetup
                      clientId={state?.calendar?.google?.clientId ?? ''}
                      onCancel={() => setGoogleSetup(null)}
                      onSave={async (id, secret) => {
                        onState(await api.calendarGoogleClient(id, secret))
                        window.location.assign((await api.calendarConnectGoogle(a.id)).google.url)
                      }}
                    />
                  )}
                  {davHelp?.id === a.id && (
                    <div className="dav-help">
                      <small className="pound-warn">{davHelp.error}</small>
                      <small>
                        BitBull tried the mail server ({a.host}). If the calendar lives on another server name, your host’s control panel shows it under Email → Calendars and Contacts (the part before :2080). Enter it and try again.
                      </small>
                      <div className="dav-help-row">
                        <input value={davHelp.server} onChange={(e) => setDavHelp({ ...davHelp, server: e.target.value })} placeholder="e.g. server.yourhost.net" spellCheck={false} />
                        <button
                          type="button"
                          className="btn sm"
                          disabled={!davHelp.server.trim() || busy === `cal-${a.id}`}
                          onClick={async () => {
                            setBusy(`cal-${a.id}`)
                            try {
                              onState((await api.calendarConnectDav(a.id, davHelp.server.trim())).state)
                              setDavHelp(null)
                            } catch (e) {
                              setDavHelp({ ...davHelp, error: readable(e) })
                            } finally {
                              setBusy(null)
                            }
                          }}
                        >
                          Try this server
                        </button>
                        <button type="button" className="link small" onClick={() => setDavHelp(null)}>
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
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
            {calSignIn && <CodePanel signIn={calSignIn} what={`the calendar of ${calSignIn.address}`} onUpdate={setCalSignIn} onDone={(st) => (onState(st), setCalSignIn(null))} onClose={() => setCalSignIn(null)} />}
            {state && !state.accounts.length && !adding && <small className="muted">No mailboxes yet.</small>}
            {adding && state ? (
              <AddMailbox
                providers={state.providers}
                clientId={state.microsoftClientId ?? ''}
                builtIn={!!state.microsoftBuiltIn}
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
  builtIn,
  busy,
  onAdd,
  onCancel,
  onSignedIn,
  onError,
}: {
  providers: MailState['providers']
  clientId: string
  /** BitBull has its own application ID with Microsoft, so none is asked for */
  builtIn: boolean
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
      setSignIn((await api.mailMicrosoftStart({ address: address.trim(), ...(builtIn ? {} : { clientId: clientId.trim() }), ...(label.trim() ? { label: label.trim() } : {}) })).signIn)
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
                Sign in as <b>{signIn.address}</b> and approve. If the page offers an account you are already signed in to and it isn’t this one, choose “Use another account”, or open the page in a private window. Microsoft will name your own app and say it wants to read and write mail over IMAP: BitBull only reads, and saves drafts you approve.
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
        builtIn ? (
          <small className="muted">{p.help}</small>
        ) : (
          <>
            <p className="pound-warn small">
              This BitBull has no Microsoft application ID of its own yet, so the simple sign-in isn’t available. Microsoft only signs people in to a registered application, and registering one now needs an Azure account. If you don’t have an ID, the quick route is to forward this mailbox to one BitBull already reads (Outlook.com → Settings → Mail → Forwarding).
            </p>
            <label>
              <span>Application (client) ID, if you have one</span>
              <input value={clientId} onChange={(e) => setClientId(e.target.value)} placeholder="1a2b3c4d-0000-0000-0000-123456789abc" autoComplete="off" spellCheck={false} />
              <small className="muted">{p.help}</small>
            </label>
            <details className="mail-done">
              <summary>Where an application ID comes from</summary>
              <ol className="mail-steps">
                <li>It needs a Microsoft directory, which a personal account doesn’t have on its own: Microsoft’s routes are an Azure account (the sign-up may ask for a card to verify you) or the Microsoft 365 Developer Program. Registering the application itself is not charged for.</li>
                <li>In the Entra admin centre: App registrations → New registration. Any name; a supported account type that includes personal Microsoft accounts; no redirect URI.</li>
                <li>Under Authentication, switch on “Allow public client flows”.</li>
                <li>Copy the Application (client) ID from Overview. There is no secret.</li>
              </ol>
              <small className="muted">One ID serves every mailbox and every install it is given to: put it in <code>.env</code> as <code>MAIL_MICROSOFT_CLIENT_ID</code> and this box goes away.</small>
            </details>
          </>
        )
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
          <button type="submit" className="btn primary" disabled={starting || !address.trim() || (!builtIn && !clientId.trim())}>{starting ? 'Asking Microsoft…' : 'Sign in with Microsoft'}</button>
        ) : (
          <button type="submit" className="btn primary" disabled={busy || !address.trim() || !password}>{busy ? 'Signing in…' : 'Sign in and add'}</button>
        )}
      </div>
    </form>
  )
}

/** The one-off part of Google calendars: the owner's own OAuth client, made in Google Cloud. */
function GoogleSetup({ clientId, onSave, onCancel }: { clientId: string; onSave: (clientId: string, secret: string) => Promise<void>; onCancel: () => void }) {
  const [id, setId] = useState(clientId)
  const [secret, setSecret] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)
  const back = window.location.origin
  const local = /^http:\/\/localhost(:\d+)?$/.test(back) || back.startsWith('https://')
  return (
    <div className="mail-form">
      <b>Set up Google sign-in (once, for all your Gmail calendars)</b>
      <small className="muted">Google only opens a calendar to an app registered with it. You register BitBull as your own app, which takes about ten minutes and costs nothing. Nothing is shared with anyone: the app is yours alone.</small>
      {!local && <small className="pound-warn">Open BitBull at http://localhost (not {back}) before you start: Google only sends a sign-in back to localhost or an https address.</small>}
      <ol className="mail-steps">
        <li>
          Open{' '}
          <a href="https://console.cloud.google.com/projectcreate" target="_blank" rel="noreferrer">
            console.cloud.google.com
          </a>{' '}
          signed in to your personal Google account, and create a project (any name, for example “BitBull”).
        </li>
        <li>
          In that project, enable the{' '}
          <a href="https://console.cloud.google.com/apis/library/calendar-json.googleapis.com" target="_blank" rel="noreferrer">
            Google Calendar API
          </a>
          .
        </li>
        <li>
          Open{' '}
          <a href="https://console.cloud.google.com/auth/overview" target="_blank" rel="noreferrer">
            Google Auth Platform
          </a>{' '}
          and press Get started: app name “BitBull”, your email, audience <b>External</b>.
        </li>
        <li>
          Under <b>Audience</b>, press <b>Publish app</b>. Left in “Testing”, Google ends every sign-in after seven days. You don’t need Google’s verification: with it unverified you see a warning screen once per account and continue past it.
        </li>
        <li>
          Under <b>Clients</b>, create a client of type <b>Web application</b>. Under “Authorised redirect URIs” add exactly:
          <span className="mail-code-row">
            <code>{back}</code>
            <button
              type="button"
              className="btn sm"
              onClick={() => {
                void navigator.clipboard?.writeText(back).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)))
              }}
            >
              {copied ? 'Copied' : 'Copy'}
            </button>
          </span>
        </li>
        <li>Copy the client ID and client secret it shows you into the boxes below.</li>
      </ol>
      <label>
        <span>Client ID</span>
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="1234567890-abc….apps.googleusercontent.com" spellCheck={false} autoComplete="off" />
      </label>
      <label>
        <span>Client secret</span>
        <input type="password" value={secret} onChange={(e) => setSecret(e.target.value)} placeholder="GOCSPX-…" spellCheck={false} autoComplete="off" />
        <small className="muted">Kept in BitBull’s vault and never shown again. Your Google password is never typed here: you sign in on Google’s own page.</small>
      </label>
      {error && <p className="error">{error}</p>}
      <div className="form-actions">
        <button type="button" className="btn" onClick={onCancel} disabled={busy}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          disabled={busy || !id.trim() || !secret.trim()}
          onClick={async () => {
            setBusy(true)
            setError(null)
            try {
              await onSave(id.trim(), secret.trim())
            } catch (e) {
              setError(readable(e))
              setBusy(false)
            }
          }}
        >
          {busy ? 'Opening Google…' : 'Save and sign in at Google'}
        </button>
      </div>
    </div>
  )
}

/** Finishing a Microsoft sign-in by code: the same steps whether it is for a mailbox or its calendar. */
function CodePanel({ signIn, what, onUpdate, onDone, onClose }: { signIn: MsSignIn; what: string; onUpdate: (s: MsSignIn) => void; onDone: (s: MailState) => void; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  useEffect(() => {
    if (signIn.status !== 'waiting') return
    const t = setInterval(() => {
      void api
        .mailMicrosoftStatus(signIn.id)
        .then((r) => (r.signIn.status === 'done' && r.state ? onDone(r.state) : onUpdate(r.signIn)))
        .catch(() => onUpdate({ ...signIn, status: 'failed', error: 'BitBull lost track of the sign-in. Start again.' }))
    }, 3000)
    return () => clearInterval(t)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signIn.id, signIn.status])
  return (
    <div className="mail-form">
      {signIn.status === 'failed' ? (
        <p className="error">{signIn.error ?? 'The sign-in didn’t finish.'}</p>
      ) : (
        <>
          <b>Finish at Microsoft, for {what}</b>
          <ol className="mail-steps">
            <li>
              Open{' '}
              <a href={signIn.verificationUri} target="_blank" rel="noopener noreferrer">
                {signIn.verificationUri.replace(/^https:\/\//, '')}
              </a>{' '}
              in your own browser (a private window if you are signed in to another Microsoft account).
            </li>
            <li>
              Type this code: <code className="mail-code">{signIn.userCode}</code>{' '}
              <button type="button" className="btn sm" onClick={() => void navigator.clipboard.writeText(signIn.userCode).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1800)))}>
                {copied ? 'Copied' : 'Copy'}
              </button>
            </li>
            <li>
              Sign in as <b>{signIn.address}</b> and approve. Microsoft will say the app wants full access to your calendars: BitBull reads them, and changes one only when you approve that change here.
            </li>
          </ol>
          <small className="muted">Waiting for Microsoft… this closes by itself when {what} opens.</small>
        </>
      )}
      <div className="form-actions">
        <span className="grow" />
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    </div>
  )
}

const VERB = { create: 'New event', update: 'Change to', delete: 'Delete' } as const
function ChangeCard({ c, tz, busy, disabled, onDecide, quiet }: { c: CalChange; /** a calendar that emails nobody (Krystal): guests are only recorded */ quiet?: boolean; tz: string; busy: boolean; disabled?: boolean; onDecide: (action: 'approve' | 'decline') => void }) {
  return (
    <div className="bot-card mail-draft">
      <div className="mail-draft-meta">
        <b>
          {VERB[c.action]}
          {c.action === 'create' ? '' : ` “${c.was?.subject || 'an event'}”`}
        </b>
        <span className="muted">
          {c.bot || 'A bot'}, in {c.account}
        </span>
        {c.why && <small className="muted">Why: {c.why}</small>}
        {c.action !== 'create' && c.wasWhen && <small className="muted">Currently: {c.wasWhen}{tz ? ` (${tz})` : ''}</small>}
      </div>
      {c.action !== 'delete' && (
        <ul className="bot-card-list">
          {c.subject && <li><b>Title:</b> {c.subject}</li>}
          {c.when && <li><b>When:</b> {c.when}{tz ? ` (${tz})` : ''}</li>}
          {c.location && <li><b>Where:</b> {c.location}</li>}
          {c.attendees.length > 0 && <li><b>Guests:</b> {c.attendees.join(', ')}</li>}
          {c.notes && <li><b>Notes:</b> {c.notes}</li>}
        </ul>
      )}
      {c.attendees.length > 0 && (quiet ? <small className="muted">Guests are recorded on the event. This calendar doesn’t email them: invite them yourself if they need to know.</small> : <small className="pound-warn">Approving makes the calendar email an invitation to {c.attendees.length === 1 ? 'this guest' : `these ${c.attendees.length} guests`}.</small>)}
      {c.action === 'delete' && <small className="pound-warn">Approving deletes the event.{quiet ? '' : ' If it has guests, the calendar may email them a cancellation.'}</small>}
      <div className="form-actions">
        <button type="button" className="btn" disabled={busy} onClick={() => onDecide('decline')}>Decline</button>
        <span className="grow" />
        <button type="button" className="btn primary" disabled={busy || disabled} onClick={() => onDecide('approve')}>
          <IconCheck size={14} /> {busy ? 'Working…' : c.action === 'delete' ? 'Approve and delete' : c.action === 'create' ? 'Approve and add' : 'Approve the change'}
        </button>
      </div>
    </div>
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
