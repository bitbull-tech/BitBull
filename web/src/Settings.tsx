import { useEffect, useRef, useState } from 'react'
import { api, type AppConfig, type IntegrationInfo, type IntegrationStatus, type SettingGroup, type SettingRow, type LeadpoetState, type Status, type TelegramState , type DiscordState, type EveryframeState, type TgAccountState, type MailState } from './api'
import { IconCheck, IconLogout, IconMonitor, IconMoon, IconRefresh, IconSun, IconX } from './icons'
import type { ThemePref } from './theme'
import { applyBrand, DEFAULT_SCHEME, getBrand, PRESETS, type Scheme, type SchemePart } from './brand'
import { BrandMark } from './BrandMark'
import { NetworkPanel } from './network'
import { FoldersPanel } from './Folders'
import { HELPER_HINT, vaultKeyFromThisPc } from './linkHelper'
import settingsArt from './assets/settings-dog.webp'
import { VoicePanel } from './voice/VoicePanel'
import { RouterPanel } from './RouterPanel'
import { ProviderSwitch } from './ProviderSwitch'
import { DittoConnect } from './DittoConnect'
import { TelegramConnect } from './TelegramConnect'
import { LeadpoetConnect } from './LeadpoetConnect'
import { SaygmConnect } from './SaygmConnect'

type Tab = 'status' | 'integrations' | 'folders' | 'network' | 'config' | 'voice' | 'appearance'

export function Settings({
  cfg,
  theme,
  setTheme,
  onClose,
  onLogout,
  onModelsRefreshed,
  onProviderChanged,
  onOpenMail,
  onOpenDiscord,
  onOpenTelegramAccount,
  onOpenEveryframe,
}: {
  /** EveryFrame Studio (SN117) has its own window: connect, and approve what bots ask to run */
  onOpenEveryframe?: () => void
  /** Telegram watching (signed in as the owner) has its own window */
  onOpenTelegramAccount?: () => void
  /** Discord watching has its own window too */
  onOpenDiscord?: () => void
  cfg: AppConfig
  theme: ThemePref
  setTheme: (t: ThemePref) => void
  onClose: () => void
  onLogout: () => void
  onModelsRefreshed: () => void
  /** the main model provider was switched (ProviderSwitch.tsx) */
  onProviderChanged?: () => void
  /** Mail has its own window (mailboxes and drafts): Integrations links to it */
  onOpenMail?: () => void
}) {
  const [tab, setTab] = useState<Tab>('status')
  const [mailboxes, setMailboxes] = useState<MailState | null>(null)
  const [dc, setDc] = useState<DiscordState | null>(null)
  const [tga, setTga] = useState<TgAccountState | null>(null)
  const [efs, setEfs] = useState<EveryframeState | null>(null)
  useEffect(() => {
    if (tab === 'integrations') void api.everyframe().then(setEfs).catch(() => {})
    if (tab === 'integrations') void api.tgAccount().then(setTga).catch(() => {})
    if (tab === 'integrations') void api.discord().then(setDc).catch(() => {})
    if (tab === 'integrations') void api.mail().then(setMailboxes).catch(() => {})
  }, [tab])
  const [ditto, setDitto] = useState(cfg.ditto)
  const [status, setStatus] = useState<Status | null>(null)
  const [groups, setGroups] = useState<SettingGroup[] | null>(null)
  const [checking, setChecking] = useState(false)
  const [refreshing, setRefreshing] = useState(false)
  const [saveMsg, setSaveMsg] = useState<{ ok: boolean; text: string } | null>(null)
  const [info, setInfo] = useState<{ integrations: IntegrationInfo[]; atlasWorkflows: { file: string; title: string; inputs: string[] }[] } | null>(null)
  const [live, setLive] = useState<IntegrationStatus[] | null>(null)
  const [focus, setFocus] = useState<string | null>(null)
  const [tg, setTg] = useState<TelegramState | null>(null)
  const [lp, setLp] = useState<LeadpoetState | null>(null)

  const onRowSaved = (next: SettingGroup[], text: string) => {
    setGroups(next)
    setSaveMsg({ ok: true, text })
    void check()
    void api.config().then((updated) => setDitto(updated.ditto)).catch(() => {})
  }
  /** From a Status card to that service's card under Integrations */
  const openIntegration = (id: string) => {
    setTab('integrations')
    setFocus(id)
    window.setTimeout(() => document.getElementById(`int-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60)
  }

  const check = async () => {
    void api.telegram().then(setTg).catch(() => {})
    void api.leadpoet().then(setLp).catch(() => {})
    setChecking(true)
    try {
      const [st, li] = await Promise.all([api.status(), api.integrationStatus().catch(() => ({ integrations: [] as IntegrationStatus[] }))])
      setStatus(st)
      setLive(li.integrations)
    } finally {
      setChecking(false)
    }
  }

  useEffect(() => {
    void check()
    void api.settings().then((r) => setGroups(r.groups))
    void api.integrations().then(setInfo).catch(() => {})
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal settings-modal" role="dialog" aria-label="Settings">
        <div className="settings-top">
          <img className="settings-art" src={settingsArt} alt="" draggable={false} />
          <div className="settings-top-main">
        <header className="modal-head">
          <h2>Settings</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <nav className="seg tabs">
          {(
            [
              ['status', 'Status'],
              ['integrations', 'Integrations'],
              ['config', 'Configuration'],
              ['folders', 'Folders'],
              ['network', 'Network'],
              ['voice', 'Voice'],
              ['appearance', 'Appearance'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} className={tab === id ? 'on' : ''} onClick={() => setTab(id)}>
              {label}
            </button>
          ))}
        </nav>
          </div>
        </div>

        <div className="modal-body">
          {tab === 'status' && (
            <>
              <p className="muted small">At a glance. Click a service to set it up under Integrations.</p>
              <div className="status-grid">
                {SERVICES.map((svc) => {
                  const st = serviceState(svc.id, status, live, groups, tg, lp)
                  return (
                    <button key={svc.id} className={`status-card as-link ${statusClass(st)}`} onClick={() => openIntegration(svc.id)}>
                      <div className="status-title">
                        <span className="pulse" />
                        {svc.name}
                      </div>
                      <div className="status-detail">{st.loading ? 'Checking…' : st.detail}</div>
                    </button>
                  )
                })}
                <StatusCard
                  title="Agent sandbox"
                  ok={status ? status.sandbox?.kind !== 'none' : undefined}
                  loading={!status}
                  detail={
                    status?.sandbox?.kind && status.sandbox.kind !== 'none'
                      ? `${status.sandbox.kind} container · shell confined · internet: ${status.sandbox.egress === 'allowlist' ? 'allowlist only' : 'open'}`
                      : 'Running on your computer · agent shell switched off. Start with docker compose to sandbox it.'
                  }
                />
              </div>
              <div className="row-actions">
                <button className="btn" onClick={() => void check()} disabled={checking}>
                  <IconRefresh size={14} /> {checking ? 'Checking…' : 'Re-check connections'}
                </button>
              </div>
            </>
          )}

          {tab === 'integrations' && (
            <>
              <p className="muted small">
                The services BitBull connects to. Keys marked <b>Edit</b> can be changed here and apply straight away, overriding <code>.env</code>;
                while the vault is unlocked they are saved there, encrypted (Configuration → Vault). <b>Use .env</b> removes the override. Secrets are
                never shown in full.
              </p>
              {saveMsg && <p className={`small ${saveMsg.ok ? '' : 'lv-error-text'}`}>{saveMsg.text}</p>}
              {!groups && <p className="muted">Loading…</p>}
              {onOpenMail && (
                <section className="int-card" id="int-mail">
                  <div className="int-head">
                    <div className={`status-card mini ${mailboxes?.accounts.length ? (mailboxes.accounts.some((a) => a.lastError) || mailboxes.vault === 'locked' ? 'warn' : 'ok') : ''}`}>
                      <span className="pulse" />
                    </div>
                    <div className="grow">
                      <b>Mail and calendar</b>
                      <div className="muted small">
                        Gmail, Outlook.com, Krystal or any IMAP mailbox, for BitBull Bots to read and draft replies; Outlook.com, Gmail and Krystal calendars to read and propose changes to. Nothing is sent, moved, deleted or booked without your approval.{' '}
                        {mailboxes
                          ? mailboxes.accounts.length
                            ? `${mailboxes.accounts.length} mailbox${mailboxes.accounts.length === 1 ? '' : 'es'} connected: ${mailboxes.accounts.map((a) => a.label).join(', ')}.${mailboxes.vault === 'locked' ? ' Paused: the vault is locked.' : ''}`
                            : 'No mailbox connected yet.'
                          : ''}
                      </div>
                    </div>
                    <button className="btn primary" onClick={onOpenMail}>
                      {mailboxes?.accounts.length ? 'Manage mailboxes' : 'Connect a mailbox'}
                    </button>
                  </div>
                </section>
              )}
              {onOpenDiscord && (
                <section className="int-card" id="int-discord">
                  <div className="int-head">
                    <div className={`status-card mini ${dc?.connected || dc?.me?.connected ? (dc.vault === 'locked' || dc.channels.some((c) => c.lastError) ? 'warn' : 'ok') : ''}`}>
                      <span className="pulse" />
                    </div>
                    <div className="grow">
                      <b>Discord watching</b>
                      <div className="muted small">
                        BitBull Bots read the Discord channels you choose and report what matters: through a Discord bot of your own, or signed in as you in BitBull’s own browser (at your own risk under Discord’s terms). Read-only either way: nothing is posted.{' '}
                        {dc ? (dc.connected || dc.me?.connected ? `${dc.channels.length} channel${dc.channels.length === 1 ? '' : 's'} watched${dc.vault === 'locked' ? '. Paused: the vault is locked.' : '.'}` : 'Not set up yet.') : ''}
                      </div>
                    </div>
                    <button className="btn primary" onClick={onOpenDiscord}>
                      {dc?.connected || dc?.me?.connected ? 'Manage channels' : 'Set up Discord'}
                    </button>
                  </div>
                </section>
              )}
              {onOpenEveryframe && (
                <section className="int-card" id="int-everyframe">
                  <div className="int-head">
                    <div className={`status-card mini ${efs?.connected ? (efs.vault === 'locked' || efs.requests.some((r) => r.status === 'pending') ? 'warn' : 'ok') : ''}`}>
                      <span className="pulse" />
                    </div>
                    <div className="grow">
                      <b>EveryFrame Studio (SN117)</b>
                      <div className="muted small">
                        AI video, image and speech generation on Bittensor subnet 117, paid from your Studio credits. Bots look things up and get prices; anything that generates, uploads or changes waits for your yes.{' '}
                        {efs ? (efs.connected ? `Connected, ${efs.tools} tools${efs.requests.filter((r) => r.status === 'pending').length ? `; ${efs.requests.filter((r) => r.status === 'pending').length} waiting for you` : ''}.` : 'Not connected yet.') : ''}
                      </div>
                    </div>
                    <button className="btn primary" onClick={onOpenEveryframe}>
                      {efs?.connected ? (efs.requests.some((r) => r.status === 'pending') ? 'Review requests' : 'Manage') : 'Connect EveryFrame'}
                    </button>
                  </div>
                </section>
              )}
              {onOpenTelegramAccount && (
                <section className="int-card" id="int-telegram-account">
                  <div className="int-head">
                    <div className={`status-card mini ${tga?.ended ? 'warn' : tga?.connected ? (tga.vault === 'locked' || tga.chats.some((c) => c.lastError) ? 'warn' : 'ok') : ''}`}>
                      <span className="pulse" />
                    </div>
                    <div className="grow">
                      <b>Telegram watching</b>
                      <div className="muted small">
                        BitBull Bots read the Telegram groups and channels you choose, signed in as you with Telegram’s QR code. Read-only: nothing is sent, joined or marked as read. Separate from the BitBull bot you chat with.{' '}
                        {tga ? (tga.connected ? `Signed in as ${tga.name}; ${tga.chats.length} chat${tga.chats.length === 1 ? '' : 's'} watched${tga.vault === 'locked' ? '. Paused: the vault is locked.' : '.'}` : tga.ended ? 'Telegram ended the sign-in. Sign in again; your watch list is kept.' : 'Not signed in yet.') : ''}
                      </div>
                    </div>
                    <button className="btn primary" onClick={onOpenTelegramAccount}>
                      {tga?.connected ? 'Manage chats' : 'Sign in to Telegram'}
                    </button>
                  </div>
                </section>
              )}
              {groups &&
                SERVICES.map((svc) => {
                  const g = groups.find((x) => x.id === svc.id)
                  const st = serviceState(svc.id, status, live, groups, tg, lp)
                  const meta = info?.integrations.find((i) => i.id === svc.id)
                  return (
                    <section key={svc.id} id={`int-${svc.id}`} className={`int-card ${focus === svc.id ? 'focus' : ''}`}>
                      <div className="int-head">
                        <div className={`status-card mini ${statusClass(st)}`}>
                          <span className="pulse" />
                        </div>
                        <div className="grow">
                          <b>{svc.name}</b>
                          <div className="muted small">{meta?.blurb ?? svc.blurb}</div>
                        </div>
                        <a className="btn" href={meta?.docs ?? svc.docs} target="_blank" rel="noreferrer">
                          Docs
                        </a>
                      </div>
                      {svc.id === 'ditto' && (
                        <DittoConnect
                          ditto={ditto}
                          onConnected={() => {
                            void api.settings().then((r) => onRowSaved(r.groups, 'Connected to Ditto'))
                            onModelsRefreshed()
                          }}
                        />
                      )}
                      {svc.id === 'telegram' && <TelegramConnect onState={setTg} />}
                      {svc.id === 'leadpoet' && <LeadpoetConnect onState={setLp} onChanged={() => void api.integrations().then(setInfo).catch(() => {})} />}
                      <div className="int-status small">{st.loading ? 'Checking…' : st.detail}</div>
                      {g && (
                        <div className="cfg-table">
                          {g.rows.map((r) => (
                            <ConfigRow key={r.env} r={r} onSaved={onRowSaved} onError={(text) => setSaveMsg({ ok: false, text })} />
                          ))}
                        </div>
                      )}
                      {meta?.notes && <p className="muted small">{meta.notes}</p>}
                      {svc.id === 'cathedral' && (
                        <p className="muted small">
                          Off until you tick Cathedral in a project’s settings; the key stays in BitBull. The spend limit and the uncapped-key switch are set in <code>.env</code> only.
                        </p>
                      )}
                      {meta?.hasMcp && svc.id !== 'cathedral' && (
                        <p className="muted small">Its MCP tools reach a chat only in projects that switch it on (project settings).</p>
                      )}
                      {svc.id === 'saygm' && (
                        <SaygmConnect
                          onConnected={() => {
                            void check()
                            onModelsRefreshed()
                          }}
                        />
                      )}
                      {svc.id === 'saygm' && (
                        <div className="row-actions">
                          <button
                            className="btn"
                            disabled={refreshing}
                            onClick={async () => {
                              setRefreshing(true)
                              try {
                                await api.refreshModels()
                                onModelsRefreshed()
                              } finally {
                                setRefreshing(false)
                              }
                            }}
                          >
                            <IconRefresh size={14} /> {refreshing ? 'Refreshing…' : 'Reload model list'}
                          </button>
                        </div>
                      )}
                      {svc.id === 'atlas' && info && (
                        <>
                          <h3>Exported Atlas workflows</h3>
                          {info.atlasWorkflows.length ? (
                            <ul className="skill-list">
                              {info.atlasWorkflows.map((w) => (
                                <li key={w.file}>
                                  <code>{w.file}</code>
                                  <span>
                                    {w.title}
                                    {w.inputs.length ? ` · inputs: ${w.inputs.join(', ')}` : ''}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="muted small">None yet. In Atlas, export a workflow as an API and save its JSON into the workflows folder above.</p>
                          )}
                        </>
                      )}
                    </section>
                  )
                })}
            </>
          )}
          {tab === 'folders' && <FoldersPanel />}
          {tab === 'network' && <NetworkPanel />}

          {tab === 'config' && (
            <>
              <p className="muted small">
                How BitBull itself runs: engine and models, the sandbox, the vault, skills and subagents. Settings marked <b>Edit</b> apply straight
                away, overriding <code>.env</code>; access and sandbox settings can only be changed in <code>.env</code> followed by a deploy. Keys for
                outside services are under Integrations.
              </p>
              <VaultPanel />
              {saveMsg && <p className={`small ${saveMsg.ok ? '' : 'lv-error-text'}`}>{saveMsg.text}</p>}
              <section className="cfg-group">
                <h3>Model provider</h3>
                <ProviderSwitch onChanged={() => (onProviderChanged?.(), void api.settings().then((r) => onRowSaved(r.groups, 'Main model provider changed')))} />
              </section>
              <RouterPanel
                mainProvider={cfg.providers?.main ?? 'saygm'}
                smallModel={String(groups?.flatMap((g) => g.rows).find((r) => r.env === 'SMALL_MODEL')?.value ?? '')}
                onSaved={onRowSaved}
              />
              {!groups && <p className="muted">Loading…</p>}
              {groups
                ?.filter((g) => !SERVICES.some((svc) => svc.id === g.id))
                .map((g) => (
                  <section key={g.id} className="cfg-group">
                    <h3>{g.id === 'bitbull' ? 'Agent and runtime' : g.title}</h3>
                    <div className="cfg-table">
                      {g.rows.map((r) => (
                        <ConfigRow key={r.env} r={r} onSaved={onRowSaved} onError={(text) => setSaveMsg({ ok: false, text })} />
                      ))}
                    </div>
                  </section>
                ))}

              <h3>Skills</h3>
              {status?.skills.length ? (
                <ul className="skill-list">
                  {status.skills.map((s) => (
                    <li key={s.name}>
                      <code>{s.name}</code>
                      <span>{s.description}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">{status ? <>No skills yet. Add folders under <code>skills/</code>.</> : 'Loading…'}</p>
              )}

              <h3>Subagents</h3>
              {status?.subagents?.length ? (
                <ul className="skill-list">
                  {status.subagents.map((a) => (
                    <li key={a.name}>
                      <code>{a.name}</code>
                      <span>
                        <span className="tag">{a.access === 'write' ? 'can edit' : 'read-only'}</span>{' '}
                        <span className="tag">{a.model === 'inherit' ? 'chat model' : a.model}</span> {a.description}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="muted">{status ? <>No subagents. Add definitions under <code>subagents/</code>.</> : 'Loading…'}</p>
              )}

              <h3>Runtime</h3>
              <dl className="kv">
                <dt>Engines</dt>
                <dd>{cfg.engines.map((e) => e.label).join(' · ')}</dd>
                <dt>Workspace</dt>
                <dd>
                  <code>{status?.workspace ?? '…'}</code>
                </dd>
                <dt>System prompt</dt>
                <dd>{status ? (status.systemPromptFound ? 'agent/SYSTEM.md loaded' : 'not found') : '…'}</dd>
                <dt>Node</dt>
                <dd>{status?.node ?? '…'}</dd>
              </dl>
            </>
          )}

          {tab === 'voice' && <VoicePanel />}

          {tab === 'appearance' && (
            <>
              <h3>Theme</h3>
              <div className="theme-pick">
                {(
                  [
                    ['system', 'System', <IconMonitor key="m" />],
                    ['light', 'Light', <IconSun key="s" />],
                    ['dark', 'Dark', <IconMoon key="d" />],
                  ] as const
                ).map(([id, label, icon]) => (
                  <button key={id} className={`theme-card ${theme === id ? 'on' : ''}`} onClick={() => setTheme(id)}>
                    <span className={`theme-swatch sw-${id}`} />
                    <span className="theme-label">
                      {icon} {label}
                      {theme === id && <IconCheck size={14} />}
                    </span>
                  </button>
                ))}
              </div>
              <ColourPanel />
              <h3>Branding</h3>
              <div className="brand-panel">
                <BrandMark className="brand-mark" />
                <div className="grow">
                  <div className="brand-name">{getBrand().name}</div>
                  <div className="muted small">
                    {getBrand().logo ? 'Using your logo' : 'Using the built-in mark'}
                    {' · '}
                    {Object.keys(getBrand().tokens.light).length + Object.keys(getBrand().tokens.dark).length} colour override
                    {Object.keys(getBrand().tokens.light).length + Object.keys(getBrand().tokens.dark).length === 1 ? '' : 's'}
                  </div>
                </div>
              </div>
              <p className="muted small">
                Name, logo and colours come from <code>brand.json</code> in the data folder, with images in{' '}
                <code>brand/</code> beside it. Edit the file and reload this page: there is nothing to rebuild or deploy.
                See <code>docs/BRANDING.md</code>.
              </p>
              <h3>Session</h3>
              <button className="btn danger" onClick={onLogout}>
                <IconLogout size={14} /> Sign out of this browser
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

/**
 * The vault: keys saved here are encrypted on the server with a key that lives on this PC
 * (kept by the link helper under Windows DPAPI). Unlock happens on its own when the page runs
 * on that PC; elsewhere the vault stays locked and .env applies.
 */
function VaultPanel() {
  const [v, setV] = useState<{ unlocked: boolean; exists: boolean; keys: string[] } | null>(null)
  const [msg, setMsg] = useState<string | null>(null)
  const load = () => void api.vault().then(setV).catch(() => setV(null))
  useEffect(load, [])
  const unlock = async () => {
    setMsg(null)
    const key = await vaultKeyFromThisPc()
    if (!key) return setMsg(`No vault key from this PC: ${HELPER_HINT}`)
    try {
      const r = await api.vaultUnlock(key)
      setMsg(r.moved.length ? `Unlocked; moved ${r.moved.join(', ')} out of settings.local.json into the vault.` : 'Unlocked.')
      load()
      window.dispatchEvent(new CustomEvent('bitbull:settings-changed'))
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e))
    }
  }
  const lock = async () => {
    await api.vaultLock().catch(() => {})
    setMsg('Locked: .env values apply until the next unlock.')
    load()
  }
  if (!v) return null
  return (
    <section className="cfg-group vault">
      <h3>Vault</h3>
      <p className="muted small">
        API keys saved here go into an encrypted vault on the server (AES-256-GCM). The key to it is kept on this PC by the link helper, not by
        BitBull, so the agent's own shell can't read your keys. {v.unlocked ? <b>Unlocked</b> : <b>Locked</b>}
        {v.keys.length ? ` · holds ${v.keys.join(', ')}` : v.exists ? '' : ' · not created yet (created at the first unlock)'}.
      </p>
      <div className="row-actions">
        {v.unlocked ? (
          <button className="btn sm" onClick={lock}>
            Lock
          </button>
        ) : (
          <button className="btn sm primary" onClick={unlock}>
            Unlock from this PC
          </button>
        )}
      </div>
      {msg && <p className="small">{msg}</p>}
    </section>
  )
}

const SOURCE_LABEL = { ui: 'set here', vault: 'vault', env: '.env', default: 'default' } as const
const SOURCE_HINT = {
  ui: 'Saved from this page in settings.local.json on the server; overrides .env',
  vault: 'Saved from this page in the encrypted vault; overrides .env',
  env: 'Comes from the .env file in the repo (copied in at deploy)',
  default: 'Not set anywhere; the built-in default applies',
} as const

function ConfigRow({
  r,
  onSaved,
  onError,
}: {
  r: SettingRow
  onSaved: (groups: SettingGroup[], msg: string) => void
  onError: (msg: string) => void
}) {
  const [editing, setEditing] = useState(false)
  const [value, setValue] = useState('')
  const [reveal, setReveal] = useState(false)
  const [busy, setBusy] = useState(false)
  const save = async (v: string | null) => {
    setBusy(true)
    try {
      const res = await api.updateSettings({ [r.env]: v })
      onSaved(res.groups, v === null ? `${r.env} now comes from .env (or its default).` : `${r.env} saved and applied.`)
      setEditing(false)
      setValue('')
    } catch (e) {
      onError(e instanceof Error ? e.message.replace(/^\d+ /, '').replace(/^\{"error":"(.*)"\}$/, '$1') : String(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="cfg-row">
      <div className="cfg-label">
        {r.label}
        {r.hint && <div className="cfg-hint">{r.hint}</div>}
      </div>
      <div className="cfg-val">
        {!editing ? (
          <div className="cfg-current">
            <code className={r.secret ? 'secret' : ''}>{r.value}</code>
            {r.editable && (
              <button className="btn sm" onClick={() => (setEditing(true), setValue(r.secret ? '' : r.value === '(not set)' ? '' : r.value))}>
                Edit
              </button>
            )}
            {r.editable && (r.source === 'ui' || r.source === 'vault') && (
              <button className="link" disabled={busy} onClick={() => void save(null)} title="Drop the value saved in the UI so the one in .env (or the default) applies again">
                Use .env
              </button>
            )}
          </div>
        ) : (
          <form
            className="cfg-edit"
            onSubmit={(e) => {
              e.preventDefault()
              void save(value)
            }}
          >
            {r.options ? (
              <select value={value} onChange={(e) => setValue(e.target.value)} autoFocus>
                {r.options.map((o) => (
                  <option key={o} value={o}>{o}</option>
                ))}
              </select>
            ) : (
              <input
                type={r.secret && !reveal ? 'password' : 'text'}
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder={r.secret ? 'Paste the new key' : ''}
                autoComplete="off"
                spellCheck={false}
                autoFocus
              />
            )}
            {r.secret && (
              <button type="button" className="link" onClick={() => setReveal((x) => !x)}>
                {reveal ? 'Hide' : 'Show'}
              </button>
            )}
            {r.env === 'HIPPIUS_ENCRYPTION_KEY' && (
              <button
                type="button"
                className="btn sm"
                disabled={busy}
                title="32 random bytes, generated on the server"
                onClick={() => {
                  if (r.value !== '(not set)' && !confirm('Replace the existing key?\n\nEverything already stored on Hippius was encrypted with the old key and will no longer be readable. Only do this if nothing is stored yet, or you still have the old key safe.'))
                    return
                  setBusy(true)
                  void api
                    .newStorageKey()
                    .then((res) => {
                      setValue(res.key)
                      setReveal(true) // it is shown once here: they have to be able to copy it
                    })
                    .catch((e) => onError(e instanceof Error ? e.message : String(e)))
                    .finally(() => setBusy(false))
                }}
              >
                Generate
              </button>
            )}
            <button type="submit" className="btn sm primary" disabled={busy || !value.trim()}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            {r.env === 'HIPPIUS_ENCRYPTION_KEY' && value && (
              <span className="cfg-warn small">Copy this somewhere safe before saving — it is not shown again, and without it nothing stored can be read back.</span>
            )}
            <button type="button" className="btn sm" onClick={() => setEditing(false)} disabled={busy}>
              Cancel
            </button>
          </form>
        )}
        <div className="cfg-env">
          {r.env}
          <span className={`tag src-${r.source ?? 'env'}`} title={SOURCE_HINT[r.source ?? (r.isDefault ? 'default' : 'env')]}>
            {SOURCE_LABEL[r.source ?? (r.isDefault ? 'default' : 'env')]}
          </span>
        </div>
      </div>
    </div>
  )
}

function StatusCard({ title, ok, loading, detail }: { title: string; ok?: boolean; loading: boolean; detail: string }) {
  return (
    <div className={`status-card ${loading ? '' : ok ? 'ok' : 'bad'}`}>
      <div className="status-title">
        <span className="pulse" />
        {title}
      </div>
      <div className="status-detail">{loading ? 'Checking…' : detail}</div>
    </div>
  )
}

/* ---------------- services ---------------- */

/** The outside services, in the order Status and Integrations show them. Ids match the server's setting groups. */
const SERVICES: { id: string; name: string; blurb: string; docs: string }[] = [
  { id: 'saygm', name: 'SayGM', blurb: 'A model provider: one key, a catalogue of models, and you pick the model for each chat.', docs: 'https://saygm.com/r/17swtkpu' },
  { id: 'asklinus', name: 'AskLinus', blurb: 'A model provider: one key and one model, and AskLinus sends each request to the model that fits it. Use it next to SayGM or instead of it.', docs: 'https://asklinus.ai/docs' },
  { id: 'ditto', name: 'Ditto', blurb: 'Memory shared by every chat and model, your connected apps as tools, and Ditto Router models.', docs: 'https://heyditto.ai' },
  { id: 'github', name: 'GitHub', blurb: 'Clone, pull, push and open PRs from the agent’s shell.', docs: 'https://github.com/settings/personal-access-tokens' },
  { id: 'telegram', name: 'Telegram', blurb: 'Message BitBull from your phone through your own private bot, and get scheduled results there. One account only: yours.', docs: 'https://core.telegram.org/bots/features#botfather' },
  { id: 'leadpoet', name: 'Leadpoet', blurb: 'Subnet 71: find B2B leads that fit your ideal customer, then plan and run email and LinkedIn campaigns.', docs: 'https://leadpoet.com/ai-assistants' },
  { id: 'taostats', name: 'Taostats', blurb: 'Bittensor network data (subnets, validators, prices) for the taostats-api skill.', docs: 'https://docs.taostats.io' },
  { id: 'cathedral', name: 'Cathedral sandboxes', blurb: 'Run and check code you don’t trust in a confidential sandbox away from your computer, with receipts. You approve every sandbox.', docs: 'https://cathedral.computer' },
  { id: 'atlas', name: 'Atlas AI Studio', blurb: 'Images, video, 3D and animation workflows.', docs: 'https://docs.atlas.design' },
  { id: 'four04', name: '404 (3D as code)', blurb: 'Subnet 17: 3D objects as Three.js code with the public 404 game recipe. No key needed.', docs: 'https://github.com/404-Repo/404-game-recipe' },
  { id: 'hippius', name: 'Hippius storage', blurb: 'Encrypted copies of your uploads on decentralised S3 storage.', docs: 'https://hippius.com' },
]

/** Card colour class: amber (works, but a spending risk the user chose) gets its own, not green. */
function statusClass(st: { loading: boolean; ok: boolean; configured: boolean; level?: string }) {
  if (st.loading) return ''
  if (st.ok) return st.level === 'amber' ? 'warn' : 'ok'
  return st.configured ? 'bad' : 'off'
}

/** One line of state for a service, from whichever check covers it. */
function serviceState(
  id: string,
  status: Status | null,
  live: IntegrationStatus[] | null,
  groups: SettingGroup[] | null,
  tg: TelegramState | null,
  lp: LeadpoetState | null,
): { loading: boolean; ok: boolean; configured: boolean; detail: string; level?: 'red' | 'amber' | 'green' } {
  switch (id) {
    case 'leadpoet':
      if (!lp) return { loading: true, ok: false, configured: false, detail: '' }
      if (lp.pending) return { loading: false, ok: false, configured: false, detail: 'Waiting for you to approve in Leadpoet' }
      if (!lp.connected) return { loading: false, ok: false, configured: !!lp.error, detail: lp.error ? 'Not connected' : 'Not connected' }
      return { loading: false, ok: true, configured: true, detail: `Connected · ${lp.access === 'edit' ? 'plan and prepare' : 'look only'} · ${lp.send ? 'sending allowed' : 'no sending'}` }
    case 'telegram':
      if (!tg) return { loading: true, ok: false, configured: false, detail: '' }
      if (!tg.configured) return { loading: false, ok: false, configured: false, detail: 'Not set up: add a bot token below' }
      if (tg.status === 'error') return { loading: false, ok: false, configured: true, detail: 'Not connected' }
      if (!tg.bot) return { loading: true, ok: false, configured: true, detail: '' }
      return { loading: false, ok: !!tg.paired, configured: !!tg.paired, detail: tg.paired ? `Private to ${tg.paired.name || 'your account'} · text chat and schedule results` : 'Connected, not paired yet' }
    case 'saygm': {
      if (!status) return { loading: true, ok: false, configured: true, detail: '' }
      const unset = status.saygm.error === 'No SayGM key set'
      return {
        loading: false,
        ok: status.saygm.ok,
        configured: !unset,
        detail: status.saygm.ok ? `${status.saygm.models} chat models · ${status.saygm.ms} ms${status.main === 'saygm' ? ' · main provider' : ''}` : unset ? (status.asklinus?.ok ? 'Not set up. AskLinus is your model provider.' : 'Not set up: connect below or paste a key') : status.saygm.error ?? 'Not reachable',
      }
    }
    case 'asklinus': {
      if (!status) return { loading: true, ok: false, configured: false, detail: '' }
      const a = status.asklinus
      if (!a) return { loading: false, ok: false, configured: false, detail: 'This BitBull’s server is older than its page: deploy to add AskLinus' }
      return {
        loading: false,
        ok: a.ok,
        configured: a.configured,
        detail: a.ok ? `Key accepted · in every model picker${status.main === 'asklinus' ? ' · main provider' : ''}` : a.configured ? a.error ?? 'Not reachable' : 'Not set up: add an API key below (asklinus.ai → Account → API keys)',
      }
    }
    case 'ditto':
      if (!status) return { loading: true, ok: false, configured: true, detail: '' }
      return { loading: false, ok: status.ditto.ok, configured: status.ditto.error !== 'DITTO_API_KEY not set', detail: status.ditto.ok ? `${status.ditto.tools} memory tools` : status.ditto.error ?? 'Not connected' }
    case 'hippius':
      if (!status) return { loading: true, ok: false, configured: true, detail: '' }
      return { loading: false, ok: !!status.storage?.ok, configured: !!status.storage?.configured, detail: status.storage?.detail ?? 'Not configured' }
    case 'taostats': {
      // no live probe: the agent calls it, BitBull only holds the key
      const row = groups?.find((g) => g.id === 'taostats')?.rows.find((r) => r.env === 'TAOSTATS_API_KEY')
      if (!row) return { loading: !groups, ok: false, configured: false, detail: '' }
      const set = row.value !== '(not set)'
      return { loading: false, ok: set, configured: set, detail: set ? 'Key set · the agent uses it through the taostats-api skill' : 'Not configured: add an API key below' }
    }
    case 'cathedral': {
      // the live probe reads the key's account and the sealed catalog; no tokens or credits are spent
      const st = live?.find((l) => l.id === 'cathedral')
      if (!st) return { loading: !live, ok: false, configured: false, detail: live ? 'Not configured: add an API key below' : '' }
      return { loading: false, ok: st.ok, configured: st.configured, detail: st.detail, level: st.level }
    }
    default: {
      const st = live?.find((l) => l.id === id)
      if (!st) return { loading: !live, ok: false, configured: false, detail: live ? 'Not configured' : '' }
      return { loading: false, ok: st.ok, configured: st.configured, detail: st.detail }
    }
  }
}

/* ---------------- colours ---------------- */

const DEFAULTS: Record<'light' | 'dark', Required<SchemePart>> = {
  light: { bg: '#faf7ef', side: '#16150f', accent: '#1c7ed6', accent2: '#e8a92c' },
  dark: { bg: '#0d0d0b', side: '#0a0a09', accent: '#f3c249', accent2: '#7cc4f0' },
}
const COLOUR_ROWS = [
  ['bg', 'Background'],
  ['side', 'Sidebar'],
  ['accent', 'Accent: buttons and links'],
  ['accent2', 'Second colour: the sidebar’s button, highlights'],
] as const
const same = (a: Scheme, b: Scheme) => JSON.stringify(a) === JSON.stringify(b)
const clone = (s: Scheme): Scheme => ({ light: { ...s.light }, dark: { ...s.dark } })

/**
 * Background and sidebar colour for each theme. Changes show at once and are saved to brand.json
 * a moment later, so they apply in every browser and in the desktop app. Everything else in the
 * palette (panels, lines, text, the sidebar's text and accent) is worked out from these two.
 */
function ColourPanel() {
  // nothing picked yet = the default scheme, shown as the one that is on
  const [scheme, setScheme] = useState<Scheme>(() => {
    const s = getBrand().scheme
    return clone(s && (Object.keys(s.light).length || Object.keys(s.dark).length) ? s : DEFAULT_SCHEME)
  })
  const [saved, setSaved] = useState<Scheme>(scheme)
  const [state, setState] = useState<{ ok: boolean; text: string } | null>(null)

  // preview immediately
  useEffect(() => {
    applyBrand({ ...getBrand(), scheme })
  }, [scheme])

  // save shortly after the last change
  useEffect(() => {
    if (same(scheme, saved)) return
    const t = window.setTimeout(() => {
      api
        .saveAppearance(scheme)
        .then((b) => {
          setSaved(clone(b.scheme))
          setState({ ok: true, text: 'Saved' })
        })
        .catch((e) => setState({ ok: false, text: e instanceof Error ? e.message : String(e) }))
    }, 500)
    return () => window.clearTimeout(t)
  }, [scheme, saved])

  const set = (mode: 'light' | 'dark', key: keyof SchemePart, value: string | undefined) =>
    setScheme((cur) => {
      const next = clone(cur)
      if (value) next[mode][key] = value.toLowerCase()
      else delete next[mode][key]
      return next
    })

  // closing Settings inside the half-second still saves the last change
  const latest = useRef({ scheme, saved })
  latest.current = { scheme, saved }
  useEffect(
    () => () => {
      const { scheme: s, saved: v } = latest.current
      if (!same(s, v)) void api.saveAppearance(s).catch(() => {})
    },
    [],
  )

  const active = PRESETS.find((p) => same(p.scheme, scheme))?.id

  return (
    <>
      <h3>Colours</h3>
      <div className="scheme-presets">
        {PRESETS.map((p) => {
          const l = { ...DEFAULTS.light, ...p.scheme.light }
          const d = { ...DEFAULTS.dark, ...p.scheme.dark }
          return (
            <button key={p.id} className={`scheme-card ${active === p.id ? 'on' : ''}`} onClick={() => setScheme(clone(p.scheme))} title={`${p.name}: light and dark`}>
              <span className="scheme-swatch" aria-hidden="true">
                <i style={{ background: l.side }} />
                <i style={{ background: l.bg }} />
                <i style={{ background: d.side }} />
                <i style={{ background: d.bg }} />
                <b style={{ background: `linear-gradient(90deg, ${l.accent} 0 25%, ${l.accent2} 25% 50%, ${d.accent} 50% 75%, ${d.accent2} 75%)` }} />
              </span>
              <span className="scheme-name">
                {p.name}
                {active === p.id && <IconCheck size={13} />}
              </span>
            </button>
          )
        })}
      </div>
      <div className="scheme-grid">
        {(['light', 'dark'] as const).map((mode) => (
          <div key={mode} className="scheme-col">
            <div className="scheme-mode">{mode === 'light' ? <IconSun size={14} /> : <IconMoon size={14} />} {mode === 'light' ? 'Light' : 'Dark'} theme</div>
            {COLOUR_ROWS.map(([key, label]) => (
              <label key={key} className="scheme-row">
                <input type="color" value={scheme[mode][key] ?? DEFAULTS[mode][key]} onChange={(e) => set(mode, key, e.target.value)} />
                <span className="grow">{label}</span>
                {scheme[mode][key] ? (
                  <button className="link small" onClick={() => set(mode, key, undefined)}>
                    Default
                  </button>
                ) : (
                  <span className="muted small">Default</span>
                )}
              </label>
            ))}
          </div>
        ))}
      </div>
      <p className="muted small">
        Applies everywhere BitBull is opened: it is saved in <code>brand.json</code> in the data folder. Text, panels and lines follow the
        colours you pick, and an accent is deepened or lifted where it has to be read as text, so any colour stays readable.
        {state && <span className={state.ok ? 'ok-text' : 'error'}> {state.text}.</span>}
      </p>
    </>
  )
}
