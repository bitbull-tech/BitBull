import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { api, clearToken, getToken, setToken, Unauthorized, type AppConfig, type EngineId, type Model, type Project, type Session, type Status, type Swarm, type MailState, type DiscordState, type TgAccountState, type EveryframeState } from './api'
import { getBrand } from './brand'
import { BrandMark } from './BrandMark'
import { Chat } from './Chat'
import { SwarmDialog, SwarmPill } from './SwarmDialog'
import { SwarmTheatre } from './SwarmTheatre'
import { onThisPc, vaultKeyFromThisPc } from './linkHelper'
import { IconChevronRight, IconBranch, IconFolder, IconFolderMove, IconMenu, IconMoon, IconMore, IconPencil, IconPlus, IconSearch, IconSettings, IconSun, IconTrash, IconX, IconChip, IconArchive, IconUnarchive, IconCheck, IconHelp, IconClock, IconBars } from './icons'
import { ProjectDialog } from './ProjectDialog'
import { BotDialog, BotImportDialog, BotsHome, dogOf, ModeSwitch, type Mode } from './Bots'
import { MailDialog } from './Mail'
import { DiscordDialog } from './Discord'
import { TelegramAccountDialog } from './TelegramAccount'
import { EveryframeDialog } from './Everyframe'
import { PoundDialog, POUND_ROLES } from './Pound'
import { FilesDialog } from './FilesDialog'
import { HelpDialog, showHelpPage } from './HelpDialog'
import { SchedulesDialog } from './SchedulesDialog'
import { UsageDialog } from './UsageDialog'
import { CompatBanner } from './CompatBanner'
import { FirstRun } from './FirstRun'
import { ReposDialog } from './ReposDialog'
import { ResourcesPanel, rememberResources, resourcesDefaultOpen } from './ResourcesPanel'
import { ExportMenu } from './ExportMenu'
import { ActivityDock, ActivityView, clearToasts, composeInChat, ErrorToasts, latestError, markErrorsSeen, reportLocal, SelectionAsk, useActivity } from './activity'
import { ModelPicker } from './ModelPicker'
import { FolderChangePrompt } from './FolderChanges'
import { ModelsDialog } from './ModelsDialog'
import { Settings } from './Settings'
import { useTheme } from './theme'
import { NetworkPrompt } from './network'
import { CathedralPrompt } from './cathedral'

const MODEL_KEY = 'bitbull-model'
const EXPANDED_KEY = 'bitbull-expanded'
const DEFAULT_SEEN_KEY = 'bitbull-default-model-seen'
const lsGet = (k: string) => {
  try {
    return localStorage.getItem(k)
  } catch {
    return null
  }
}
const lsSet = (k: string, v: string) => {
  try {
    localStorage.setItem(k, v)
  } catch {
    /* ignore */
  }
}

/**
 * BitBull was restarted (a deploy, an update) after this page was loaded. The page's own scripts
 * and pictures belong to the old build and may be gone, which shows as missing images and stale
 * text; the desktop window makes it likely, because closing it only hides it. So: while nobody is
 * looking the page loads itself again, and otherwise it says so and offers to.
 */
function StaleBar({ loadedFrom }: { loadedFrom?: number }) {
  const [stale, setStale] = useState(false)
  useEffect(() => {
    if (!loadedFrom) return // an older server doesn't say when it started
    let dead = false
    const check = async () => {
      try {
        const r = await fetch('/api/health', { cache: 'no-store' })
        const j = (await r.json()) as { startedAt?: number }
        if (dead || !j.startedAt || j.startedAt === loadedFrom) return
        if (document.hidden) location.reload()
        else setStale(true)
      } catch {
        /* restarting right now: the next check will see it */
      }
    }
    const t = setInterval(check, 60_000)
    const onShow = () => void check()
    document.addEventListener('visibilitychange', onShow)
    window.addEventListener('focus', onShow)
    return () => {
      dead = true
      clearInterval(t)
      document.removeEventListener('visibilitychange', onShow)
      window.removeEventListener('focus', onShow)
    }
  }, [loadedFrom])
  if (!stale) return null
  return (
    <div className="build-bar stale" role="status">
      <b>BitBull was updated</b>
      <span className="build-bar-text">This window is still showing the version from before. Reload to get the new one; a reply in progress carries on.</span>
      <button className="btn" onClick={() => location.reload()}>
        Reload
      </button>
    </div>
  )
}

export default function App() {
  const [authed, setAuthed] = useState<boolean | null>(null)
  const [cfg, setCfg] = useState<AppConfig | null>(null)
  const [error, setError] = useState<string | null>(null)

  const boot = useCallback(async () => {
    // An installer opens BitBull at /#token=<APP_TOKEN> so a new install is signed in without
    // typing it. The fragment never reaches a server; it is removed from the address at once,
    // and only kept if this BitBull accepts it (a stray link can't sign anyone out).
    const fromLink = /^#token=([A-Za-z0-9._~+/=-]{16,200})$/.exec(window.location.hash)?.[1]
    if (fromLink) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
      const ok = await fetch('/api/config', { headers: { authorization: `Bearer ${fromLink}` } }).then((r) => r.ok, () => false)
      if (ok) setToken(fromLink)
    }
    try {
      setCfg(await api.config())
      setAuthed(true)
      setError(null)
    } catch (e) {
      if (e instanceof Unauthorized) setAuthed(false)
      else {
        setAuthed(false)
        setError('Cannot reach the BitBull server. Is `npm run dev` running?')
      }
    }
  }, [])
  useEffect(() => {
    void boot()
  }, [boot])

  if (authed === null) return <div className="center"><BrandMark className="hero-mark pulse-soft" /></div>
  if (!authed || !cfg) return <Login onDone={boot} error={error} />
  return (
    <Shell
      cfg={cfg}
      onConfig={setCfg}
      onUnauthorized={() => setAuthed(false)}
      onLogout={() => {
        clearToken()
        setAuthed(false)
      }}
    />
  )
}

function Login({ onDone, error }: { onDone: () => void; error: string | null }) {
  const [value, setValue] = useState(getToken())
  const [tried, setTried] = useState(false)
  return (
    <div className="center login-bg">
      <form
        className="login"
        onSubmit={(e) => {
          e.preventDefault()
          setToken(value.trim())
          setTried(true)
          onDone()
        }}
      >
        <BrandMark className="hero-mark" />
        <h1>{getBrand().name}</h1>
        <p className="muted">{getBrand().tagline}</p>
        <input type="password" autoFocus value={value} onChange={(e) => setValue(e.target.value)} placeholder="Access token (APP_TOKEN)" />
        {(error || (tried && value)) && <p className="error small">{error ?? 'That token was not accepted.'}</p>}
        <button type="submit" className="btn primary block">Unlock</button>
      </form>
    </div>
  )
}

function groupLabel(ts: number) {
  const d = new Date(ts)
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const day = 86400000
  if (d.getTime() >= today.getTime()) return 'Today'
  if (d.getTime() >= today.getTime() - 7 * day) return 'Previous 7 days'
  return 'Older'
}
// Date groups in the Chats list: open unless the user collapsed them; "Older" starts collapsed
const GROUP_DEFAULT_OPEN: Record<string, boolean> = { Today: true, 'Previous 7 days': true, Older: false }

/** Inside a project: Today, Previous 7 days, then one group per month ("Sep 2026"). */
function monthLabel(ts: number) {
  const g = groupLabel(ts)
  if (g !== 'Older') return g
  return new Date(ts).toLocaleDateString([], { month: 'short', year: 'numeric' })
}
function groupBy(list: Session[], label: (ts: number) => string): Array<[string, Session[]]> {
  const out: Array<[string, Session[]]> = []
  for (const s of list) {
    const g = label(s.updated_at)
    const last = out[out.length - 1]
    if (last && last[0] === g) last[1].push(s)
    else out.push([g, [s]])
  }
  return out
}

const SIDE_W_KEY = 'bitbull-side-width'
/** Drag handle on the sidebar's right edge; the width is a CSS variable on .shell, remembered per browser. */
function useSidebarWidth() {
  const [w, setW] = useState(() => {
    try {
      return Math.min(520, Math.max(220, Number(localStorage.getItem(SIDE_W_KEY)) || 276))
    } catch {
      return 276
    }
  })
  const start = (e: React.MouseEvent) => {
    e.preventDefault()
    const x0 = e.clientX
    const w0 = w
    const move = (ev: MouseEvent) => setW(Math.min(520, Math.max(220, w0 + ev.clientX - x0)))
    const up = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', up)
      setW((cur) => {
        try {
          localStorage.setItem(SIDE_W_KEY, String(cur))
        } catch {
          /* ignore */
        }
        return cur
      })
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', up)
  }
  return { width: w, start }
}

function Shell({ cfg, onConfig, onUnauthorized, onLogout }: { cfg: AppConfig; onConfig: (c: AppConfig) => void; onUnauthorized: () => void; onLogout: () => void }) {
  const [theme, setTheme] = useTheme()
  const side = useSidebarWidth()
  // The vault (keys saved in Settings) is locked whenever BitBull restarts. On the PC that holds
  // its key the page asks for it once when it loads (Windows asks you to say OK); if that is
  // declined, missed, or this is another device, the keys stay locked and whatever needs them
  // (the Telegram bot, for one) is off. That used to be silent: now a bar says so and offers Unlock.
  const [vault, setVault] = useState<{ locked: boolean; waiting: string[]; busy: boolean; note: string }>({ locked: false, waiting: [], busy: false, note: '' })
  const checkVault = useCallback(async () => {
    try {
      const v = await api.vault()
      setVault((cur) => ({ ...cur, locked: v.exists && !v.unlocked, waiting: v.waiting ?? [] }))
      return v
    } catch {
      return null
    }
  }, [])
  const unlockVault = useCallback(
    async (asked: boolean) => {
      setVault((cur) => ({ ...cur, busy: true, note: '' }))
      try {
        const key = await vaultKeyFromThisPc()
        if (!key) {
          setVault((cur) => ({ ...cur, busy: false, note: asked ? 'No key came back from this PC. Press OK in the Windows box that asks to unlock the vault; if no box appeared, the BitBull app (or start.ps1) isn’t running here.' : '' }))
          return
        }
        await api.vaultUnlock(key)
        window.dispatchEvent(new CustomEvent('bitbull:settings-changed'))
      } catch (e) {
        setVault((cur) => ({ ...cur, note: e instanceof Error ? e.message : String(e) }))
      }
      setVault((cur) => ({ ...cur, busy: false }))
      await checkVault()
    },
    [checkVault],
  )
  useEffect(() => {
    let stop = false
    void (async () => {
      const v = await checkVault()
      if (stop || !v || v.unlocked || !v.exists || !onThisPc()) return
      await unlockVault(false)
    })()
    // unlocked from Settings or another window, or locked again by a restart: keep the bar honest
    const t = setInterval(() => void checkVault(), 30_000)
    return () => {
      stop = true
      clearInterval(t)
    }
  }, [checkVault, unlockVault])
  const [sessions, setSessions] = useState<Session[]>([])
  const [projects, setProjects] = useState<Project[]>([])
  const [models, setModels] = useState<Model[]>([])
  // The model picker asks for this by event rather than a prop, so every picker gets it
  // without threading a callback through each one (same pattern as bitbull:compose).
  const [browsingModels, setBrowsingModels] = useState(false)
  const [theatre, setTheatre] = useState(false)
  const [activeId, setActiveId] = useState<string | null>(null)
  const activeIdRef = useRef(activeId)
  activeIdRef.current = activeId
  // Project a new (draft) chat will be created in
  const [draftProjectId, setDraftProjectId] = useState<string | null>(null)
  const [expanded, setExpanded] = useState<Record<string, boolean>>(() => {
    try {
      return JSON.parse(lsGet(EXPANDED_KEY) ?? '{}')
    } catch {
      return {}
    }
  })
  const [viewKey, setViewKey] = useState('draft-0')
  // When the server's DEFAULT_MODEL changes, adopt it once; otherwise keep the last model picked here
  const [model, setModelState] = useState(() => {
    const changed = lsGet(DEFAULT_SEEN_KEY) !== cfg.defaultModel
    lsSet(DEFAULT_SEEN_KEY, cfg.defaultModel)
    if (changed) lsSet(MODEL_KEY, cfg.defaultModel)
    return changed ? cfg.defaultModel : (lsGet(MODEL_KEY) ?? cfg.defaultModel)
  })
  const [navOpen, setNavOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  // the Resources panel beside the chat: what this project is linked to and working with
  const [resOpen, setResOpen] = useState(resourcesDefaultOpen)
  const [resVersion, setResVersion] = useState(0)
  const toggleRes = (open: boolean) => {
    setResOpen(open)
    rememberResources(open)
  }
  const [helpOpen, setHelpOpen] = useState(false)
  const [schedulesOpen, setSchedulesOpen] = useState(false)
  const [usageOpen, setUsageOpen] = useState(false)
  const [projectDialog, setProjectDialog] = useState<Project | 'new' | 'new-pound' | null>(null)
  // BitBull (projects and chats) or Bots (the standing agents): the switch at the top left
  const [mode, setModeState] = useState<Mode>(() => {
    try {
      return localStorage.getItem('bitbull.mode') === 'bots' ? 'bots' : 'bitbull'
    } catch {
      return 'bitbull'
    }
  })
  const [botDialog, setBotDialog] = useState<Project | 'new' | null>(null)
  const [botImport, setBotImport] = useState(false)
  const [mailOpen, setMailOpen] = useState(false)
  const [mail, setMail] = useState<MailState | null>(null)
  // Back from Google's sign-in page (Mail.tsx sent the browser there): the address carries a one-time
  // code and the state BitBull issued. Finish the sign-in, clean the address, and say how it went.
  const [mailNotice, setMailNotice] = useState<{ ok: boolean; text: string } | null>(null)
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const st = q.get('state') ?? ''
    if (!st.startsWith('gcal_')) return
    const code = q.get('code') ?? ''
    const refused = q.get('error')
    // the code works once: take it out of the address bar and the history before anything else
    window.history.replaceState(null, '', window.location.pathname)
    setMailOpen(true)
    if (!code) {
      setMailNotice({ ok: false, text: refused === 'access_denied' ? 'The Google sign-in was cancelled, so the calendar was not connected.' : `Google did not complete the sign-in${refused ? ` (${refused.slice(0, 80)})` : ''}.` })
      return
    }
    setMailNotice({ ok: true, text: 'Finishing the Google sign-in…' })
    void api
      .calendarGoogleFinish(st, code)
      .then((r) => {
        setMail(r.state)
        setMailNotice({ ok: true, text: `Calendar connected${r.connected ? `: ${r.connected}` : ''}. Tick it for a bot in that bot’s settings.` })
      })
      .catch((e) => setMailNotice({ ok: false, text: e instanceof Error ? e.message : String(e) }))
  }, [])
  const [discordOpen, setDiscordOpen] = useState(false)
  const [discord, setDiscord] = useState<DiscordState | null>(null)
  const [efOpen, setEfOpen] = useState(false)
  const [ef, setEf] = useState<EveryframeState | null>(null)
  const [efNotice, setEfNotice] = useState<{ ok: boolean; text: string } | null>(null)
  // Back from EveryFrame's sign-in page (Everyframe.tsx sent the browser there), the same way as Google's above
  useEffect(() => {
    const q = new URLSearchParams(window.location.search)
    const st = q.get('state') ?? ''
    if (!st.startsWith('ef_')) return
    const code = q.get('code') ?? ''
    const refused = q.get('error')
    window.history.replaceState(null, '', window.location.pathname)
    setEfOpen(true)
    if (!code) {
      setEfNotice({ ok: false, text: refused === 'access_denied' ? 'The EveryFrame sign-in was cancelled, so nothing was connected.' : `EveryFrame did not complete the sign-in${refused ? ` (${refused.slice(0, 80)})` : ''}.` })
      return
    }
    setEfNotice({ ok: true, text: 'Finishing the EveryFrame sign-in…' })
    void api
      .everyframeFinish(st, code)
      .then((s) => {
        setEf(s)
        setEfNotice({ ok: true, text: 'EveryFrame Studio is connected. Tick it for a bot in that bot’s settings.' })
      })
      .catch((e) => setEfNotice({ ok: false, text: e instanceof Error ? e.message : String(e) }))
  }, [])
  const [tgOpen, setTgOpen] = useState(false)
  const [tg, setTg] = useState<TgAccountState | null>(null)
  // drafts bots have written arrive while you are elsewhere: look now and then while on the Bots side
  useEffect(() => {
    if (mode !== 'bots') return
    const load = () => {
      void api.mail().then(setMail).catch(() => {})
      void api.discord().then(setDiscord).catch(() => {})
      void api.tgAccount().then(setTg).catch(() => {})
      void api.everyframe().then(setEf).catch(() => {})
    }
    load()
    const t = setInterval(load, 30_000)
    return () => clearInterval(t)
    // resVersion: a bot's turn just ended, and it may have written a draft or proposed a change
  }, [mode, resVersion])
  // "Open Mail settings" in a bot's reply (Chat.tsx MdLink)
  useEffect(() => {
    const open = () => setMailOpen(true)
    window.addEventListener('bitbull:open-mail', open)
    return () => window.removeEventListener('bitbull:open-mail', open)
  }, [])
  // mail drafts and calendar changes: everything a bot has written up that waits for a yes
  const draftsWaiting = (mail?.drafts.filter((d) => d.status === 'pending').length ?? 0) + (mail?.calendar?.changes.filter((c) => c.status === 'pending').length ?? 0)
  // the BitBull Pound of a project (Pound.tsx); 'mixed' = just created as a BitBull Pound project
  const [poundFor, setPoundFor] = useState<{ project: Project; startWith?: 'mixed' } | null>(null)
  // Files dialog: a project, or 'general' for the workspace of unfiled chats
  const [filesFor, setFilesFor] = useState<Project | 'general' | null>(null)
  const [filesDir, setFilesDir] = useState('')
  const [reposFor, setReposFor] = useState<Project | 'general' | null>(null)
  const [swarmOpen, setSwarmOpen] = useState(false)
  const [swarm, setSwarm] = useState<Swarm | null>(null)
  // right-click menu on a project row
  const [ctx, setCtx] = useState<{ p: Project; x: number; y: number } | null>(null)
  const [errCtx, setErrCtx] = useState<{ x: number; y: number } | null>(null)
  useEffect(() => {
    if (!ctx) return
    const close = () => (setCtx(null), setErrCtx(null))
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', close)
    window.addEventListener('scroll', close, true)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', close)
      window.removeEventListener('scroll', close, true)
    }
  }, [ctx])
  const [filter, setFilter] = useState('')
  const [editingId, setEditingId] = useState<string | null>(null)
  // Bulk actions: tick chats, then archive, move or delete them together
  const [selecting, setSelecting] = useState(false)
  const [picked, setPicked] = useState<Set<string>>(new Set())
  const [bulkMove, setBulkMove] = useState(false)
  const togglePick = (id: string) =>
    setPicked((cur) => {
      const next = new Set(cur)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const endSelecting = () => {
    setSelecting(false)
    setPicked(new Set())
    setBulkMove(false)
  }
  const [status, setStatus] = useState<Status | null>(null)
  const [activityOpen, setActivityOpen] = useState(false)
  const { unseen } = useActivity()
  useEffect(() => {
    const close = () => setActivityOpen(false)
    window.addEventListener('bitbull:compose', close)
    return () => window.removeEventListener('bitbull:compose', close)
  }, [])

  const setModel = (id: string) => {
    setModelState(id)
    lsSet(MODEL_KEY, id)
  }
  const setExpand = (id: string, open: boolean) =>
    setExpanded((e) => {
      const next = { ...e, [id]: open }
      lsSet(EXPANDED_KEY, JSON.stringify(next))
      return next
    })

  const guard = useCallback(
    async <T,>(p: Promise<T>): Promise<T | undefined> => {
      try {
        return await p
      } catch (e) {
        if (e instanceof Unauthorized) onUnauthorized()
        else {
          console.error(e)
          reportLocal(e instanceof Error ? e.message : String(e), e instanceof Error ? e.stack : undefined)
        }
      }
    },
    [onUnauthorized],
  )

  const refreshSessions = useCallback(async () => {
    const r = await guard(api.sessions())
    if (r) setSessions(r.sessions)
  }, [guard])
  const refreshProjects = useCallback(async () => {
    const r = await guard(api.projects())
    if (r) setProjects(r.projects)
  }, [guard])
  const loadModels = useCallback(async () => {
    const r = await guard(api.models())
    if (r) setModels(r.models)
  }, [guard])

  // The main provider changed (ProviderSwitch.tsx): the default model, the model list's order and the status line follow it
  const providerChanged = useCallback(async () => {
    const [c] = await Promise.all([guard(api.config()), loadModels(), guard(api.status()).then((s) => s && setStatus(s))])
    if (c) {
      onConfig(c)
      // a draft chat that hasn't started moves to the new provider's default; an open chat keeps its model
      if (!activeIdRef.current && c.providers?.main !== cfg.providers?.main) setModel(c.defaultModel)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [guard, loadModels, cfg.providers?.main])

  // Stored keys were just unlocked, or a setting was saved: what the page loaded before that is stale.
  // The page loads while the keys are still locked (they lock on every restart) and unlocks a moment later,
  // so without this a provider whose key is in the vault (AskLinus, Ditto Router) stays missing until a reload.
  useEffect(() => {
    const again = () => void providerChanged()
    window.addEventListener('bitbull:settings-changed', again)
    return () => window.removeEventListener('bitbull:settings-changed', again)
  }, [providerChanged])

  useEffect(() => {
    void refreshSessions()
    void refreshProjects()
    void loadModels()
    void guard(api.status()).then((s) => s && setStatus(s))
  }, [guard, refreshSessions, refreshProjects, loadModels])

  // If the remembered model is no longer offered, fall back to the server default
  useEffect(() => {
    if (models.length && !models.some((m) => m.id === model)) {
      setModel(models.some((m) => m.id === cfg.defaultModel) ? cfg.defaultModel : models[0].id)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [models])

  // The status line names the provider in use: AskLinus when this chat's model is an AskLinus one, SayGM when
  // it is a SayGM one, and the main provider otherwise (a Ditto Router model, or no model yet).
  const shownProvider: 'saygm' | 'asklinus' = model.startsWith('asklinus/')
    ? 'asklinus'
    : model && !model.startsWith('ditto-router/') && cfg.providers?.saygm !== false && models.some((m) => m.id === model)
      ? 'saygm'
      : (cfg.providers?.main ?? 'saygm')
  const active = sessions.find((s) => s.id === activeId) ?? null
  const currentProjectId = active ? active.project_id : draftProjectId
  const currentProject = projects.find((p) => p.id === currentProjectId) ?? null
  // keep the switch in step with what is open: a bot's chat reached from a link or a schedule shows on the Bots side
  const currentIsBot = currentProject ? !!currentProject.bot : null
  useEffect(() => {
    if (active && currentIsBot !== null) setModeState(currentIsBot ? 'bots' : 'bitbull')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId, currentIsBot])

  // A QA Hound run belongs to its chat, not to this page: opening the chat (after a reload, a
  // restart, or from another window) brings back a run that is still going, or one that failed in
  // the last day and can be picked up again. Once per chat per page load, so dismissing it sticks.
  const swarmChecked = useRef(new Set<string>())
  useEffect(() => {
    const id = active?.id
    if (!id || swarmChecked.current.has(id)) return
    swarmChecked.current.add(id)
    void api
      .swarms(id)
      .then((r) => {
        const latest = r.swarms[0]
        if (!latest) return
        const running = latest.phase !== 'done' && latest.phase !== 'error'
        const recentFailure = !!latest.resumable && Date.now() - (latest.finishedAt ?? latest.startedAt) < 24 * 60 * 60_000
        if (running || recentFailure) setSwarm((cur) => (cur && cur.sessionId === id ? cur : latest))
      })
      .catch(() => {})
  }, [active?.id])
  const modelInfo = models.find((m) => m.id === model)
  useEffect(() => {
    const open = () => setBrowsingModels(true)
    window.addEventListener('bitbull:browse-models', open)
    return () => window.removeEventListener('bitbull:browse-models', open)
  }, [])

  // a bot's own model is used for its chats without becoming your saved choice for everything else
  const botModelOn = useRef(false)
  const newChat = (projectId: string | null = null) => {
    const own = projects.find((p) => p.id === projectId)?.bot?.model
    if (own) {
      setModelState(own)
      botModelOn.current = true
    } else if (botModelOn.current) {
      setModelState(lsGet(MODEL_KEY) ?? cfg.defaultModel)
      botModelOn.current = false
    }
    // a project with a BitBull Pound starts its chats on the Alpha Dog's model
    if (projectId)
      void api
        .pound(projectId)
        .then((r) => r.pound.enabled && r.pound.models.alpha && setModel(r.pound.models.alpha))
        .catch(() => {})
    setActiveId(null)
    setDraftProjectId(projectId)
    if (projectId) setExpand(projectId, true)
    setViewKey(`draft-${Date.now()}`)
    setNavOpen(false)
  }

  const createSession = async (engine: EngineId) => {
    const r = await guard(api.createSession(engine, model, draftProjectId))
    if (!r) return
    setSessions((s) => [r.session, ...s])
    setActiveId(r.session.id) // viewKey unchanged: the draft view keeps streaming
    return r.session
  }

  /** Ditto sync: flag the project (the agent then keeps Ditto current) and run a seed in its own chat. */
  const setDittoSync = async (p: Project, on: boolean) => {
    const r = await guard(api.updateProject(p.id, { dittoSync: on }))
    if (!r) return
    await refreshProjects()
    if (on) await dittoSyncNow(r.project)
  }
  const dittoSyncNow = async (p: Project) => {
    if (!status?.ditto.ok) {
      reportLocal('Ditto is not connected: add DITTO_API_KEY in Settings first.')
      return
    }
    const r = await guard(api.dittoSyncNow(p.id))
    if (!r) return
    await refreshSessions()
    await refreshProjects()
    const s = (await guard(api.session(r.sessionId)))?.session
    if (s) openSession(s)
  }

  /** A chat by id, which may not be in the list yet (a BitBull Pound dog's chat, made by the server). */
  const openById = async (id: string) => {
    const s = (await guard(api.session(id)))?.session
    if (!s) return
    await refreshSessions()
    openSession(s)
  }
  const openSession = (s: Session) => {
    setActiveId(s.id)
    setViewKey(s.id)
    setModel(s.model)
    setNavOpen(false)
  }

  const remove = async (id: string) => {
    await guard(api.deleteSession(id))
    if (activeId === id) newChat()
    void refreshSessions()
  }

  const bulk = async (what: 'archive' | 'unarchive' | 'delete' | { move: string | null }) => {
    const ids = [...picked]
    if (!ids.length) return
    if (what === 'delete' && !confirm(`Delete ${ids.length} chat${ids.length === 1 ? '' : 's'}? This can't be undone. (Archive keeps them.)`)) return
    if (what === 'delete') {
      await Promise.all(ids.map((id) => guard(api.deleteSession(id))))
      if (activeId && ids.includes(activeId)) newChat()
    } else if (what === 'archive' || what === 'unarchive') {
      await Promise.all(ids.map((id) => archiveChat(id, what === 'archive')))
    } else {
      await Promise.all(ids.map((id) => guard(api.moveSession(id, what.move))))
      if (what.move) setExpand(what.move, true)
    }
    endSelecting()
    void refreshSessions()
  }

  const rename = async (id: string, title: string) => {
    const t = title.trim()
    setEditingId(null)
    if (!t) return
    setSessions((all) => all.map((s) => (s.id === id ? { ...s, title: t } : s)))
    await guard(api.renameSession(id, t))
  }

  // Archive: out of Projects / Chats into the collapsed Archive section at the bottom; nothing is deleted
  const archiveChat = async (id: string, archived: boolean) => {
    setSessions((all) => all.map((s) => (s.id === id ? { ...s, archived_at: archived ? Date.now() : null } : s)))
    const r = await guard(api.archiveSession(id, archived))
    if (r) setSessions((all) => all.map((s) => (s.id === id ? r.session : s)))
    else void refreshSessions()
  }
  const archiveProject = async (p: Project, archived: boolean) => {
    setProjects((all) => all.map((x) => (x.id === p.id ? { ...x, archived_at: archived ? Date.now() : null } : x)))
    const r = await guard(api.archiveProject(p.id, archived))
    if (!r) return void refreshProjects()
    setProjects((all) => all.map((x) => (x.id === p.id ? r.project : x)))
    if (archived) setExpand('archive', true)
  }

  const move = async (id: string, projectId: string | null) => {
    const r = await guard(api.moveSession(id, projectId))
    if (!r) return
    setSessions((all) => all.map((s) => (s.id === id ? r.session : s)))
    if (projectId) setExpand(projectId, true)
  }

  const f = filter.toLowerCase()
  // beyond titles: chats whose messages or pasted text contain the words (asked of the server, a moment after typing stops)
  const [hits, setHits] = useState<Map<string, string>>(new Map())
  useEffect(() => {
    const q = filter.trim()
    if (q.length < 3) return setHits(new Map())
    let gone = false
    const t = window.setTimeout(() => {
      void api
        .searchChats(q)
        .then((r) => !gone && setHits(new Map(r.hits.map((h) => [h.sessionId, `${h.where === 'pasted' ? 'In pasted text: ' : ''}${h.snippet}`]))))
        .catch(() => {})
    }, 250)
    return () => {
      gone = true
      window.clearTimeout(t)
    }
  }, [filter])
  const matches = (s: Session) => !f || s.title.toLowerCase().includes(f) || hits.has(s.id)
  const byProject = useMemo(() => {
    const m = new Map<string, Session[]>()
    for (const s of sessions) if (s.project_id) m.set(s.project_id, [...(m.get(s.project_id) ?? []), s])
    return m
  }, [sessions])
  const unfiled = useMemo(() => {
    return groupBy(
      sessions.filter((s) => !s.archived_at && !(s.project_id && projects.some((p) => p.id === s.project_id)) && matches(s)),
      groupLabel,
    )
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sessions, projects, filter, hits])

  const liveProjects = projects.filter((p) => !p.archived_at)
  // A bot has ONE conversation with you. The other chats in its project are ones BitBull started by itself: a scheduled
  // run, a job the Alpha Dog handed it, a Ditto sync, the Telegram line. They are records, listed in the Resources panel.
  const isRun = (s: Session) => /^(⏰ |Ditto sync · |Alpha Dog → )/.test(s.title) || s.title === 'Telegram'
  const botChat = (p: Project) => (byProject.get(p.id) ?? []).filter((s) => !s.archived_at && !isRun(s)).sort((a, b) => b.updated_at - a.updated_at)[0]
  const botRuns = (p: Project) => (byProject.get(p.id) ?? []).filter((s) => !s.archived_at && isRun(s)).sort((a, b) => b.updated_at - a.updated_at)
  /** Go to a bot: its conversation, wherever it had got to (or an empty one, the first time). */
  const openBot = (p: Project) => {
    const s = botChat(p)
    if (s) {
      if (activeId !== s.id) openSession(s)
      setNavOpen(false)
    } else newChat(p.id)
  }
  /** Put a bot's conversation away and start an empty one: its files, schedules and memory are untouched. */
  const freshBotChat = async (p: Project) => {
    // every chat of its own goes, so an older one doesn't come back in its place (a bot made before this had several)
    const mine = (byProject.get(p.id) ?? []).filter((s) => !s.archived_at && !isRun(s))
    if (mine.length && !confirm(`Start ${p.name}'s conversation afresh? The current one moves to the Archive; its files, schedules and memory stay.`)) return
    for (const s of mine) await archiveChat(s.id, true)
    newChat(p.id)
  }
  // the Alpha Dog first, then by name
  const botProjects = liveProjects.filter((p) => p.bot).sort((a, b) => Number(!!b.bot?.chief) - Number(!!a.bot?.chief))
  const plainProjects = liveProjects.filter((p) => !p.bot)
  const setMode = (m: Mode) => {
    setModeState(m)
    try {
      localStorage.setItem('bitbull.mode', m)
    } catch {
      /* private window: the choice just isn't remembered */
    }
    if (m === 'bots') {
      // Going to the bots lands on the Alpha Dog, your first contact. Pressing the tab again while
      // already there shows the whole roster.
      const alpha = liveProjects.find((p) => p.bot?.chief)
      if (m === mode) newChat(null)
      else if (!currentProject?.bot) alpha ? openBot(alpha) : newChat(null)
    } else if (m !== mode && currentProject?.bot) newChat(null) // leave a bot's chat when going back to BitBull
  }
  /** Settings for a project: a bot's are its own dialog. */
  const openSettings = (p: Project) => (p.bot ? setBotDialog(p) : setProjectDialog(p))
  const archivedProjects = projects.filter((p) => p.archived_at)
  // archived chats that aren't inside an archived project (those travel with their project)
  const archivedChats = sessions.filter((s) => s.archived_at && !archivedProjects.some((p) => p.id === s.project_id))

  const resolved = theme === 'system' ? (window.matchMedia?.('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : theme

  /** A project and its chats, in Projects or (archived) in the Archive section. */
  /** A bot in the sidebar: one row, one conversation. No list of chats to manage. */
  const botRow = (p: Project) => {
    if (f && !p.name.toLowerCase().includes(f)) return null
    const s = botChat(p)
    const here = currentProjectId === p.id
    return (
      <div key={p.id} className="project">
        <div
          className={`project-row bot-only ${here ? 'current' : ''}`}
          onClick={() => openBot(p)}
          onContextMenu={(e) => {
            e.preventDefault()
            setCtx({ p, x: Math.min(e.clientX, window.innerWidth - 220), y: Math.min(e.clientY, window.innerHeight - 200) })
          }}
          title={s ? `${p.name}: carry on the conversation` : `${p.name}: start the conversation`}
        >
          <img className="bot-row-dog" src={dogOf(p.bot?.dog).head} width={22} height={22} alt="" draggable={false} />
          <span className="title">{p.name}</span>
          {p.bot?.chief && <span className="alpha-tag" title="The Alpha Dog: your first contact, here and on Telegram. It hands jobs to the other bots.">Alpha</span>}
          <span className="session-actions">
            <button
              className="icon-btn sm"
              title="Bot settings"
              onClick={(e) => {
                e.stopPropagation()
                openSettings(p)
              }}
            >
              <IconSettings size={13} />
            </button>
          </span>
        </div>
      </div>
    )
  }

  const projectBlock = (p: Project) => {
    const archived = !!p.archived_at
    const list = (byProject.get(p.id) ?? []).filter((s) => matches(s) && (archived || !s.archived_at))
            const open = expanded[p.id] || (!!f && list.length > 0)
            if (f && !list.length && !p.name.toLowerCase().includes(f)) return null
            return (
              <div key={p.id} className="project">
                <div
                  className={`project-row ${currentProjectId === p.id ? 'current' : ''}`}
                  onClick={() => {
                    // Clicking a project goes into it: a new chat there, so the top bar, Files, Repos and
                    // QA Hound all mean this project. (It used to only unfold the list, and what you
                    // started next quietly landed in whichever chat was still open.) Already in it: fold or unfold.
                    if (currentProjectId !== p.id && !archived) newChat(p.id)
                    else setExpand(p.id, !expanded[p.id])
                  }}
                  onContextMenu={(e) => {
                    e.preventDefault()
                    setCtx({ p, x: Math.min(e.clientX, window.innerWidth - 220), y: Math.min(e.clientY, window.innerHeight - 200) })
                  }}
                >
                  <IconChevronRight size={13} className={`chev ${open ? 'open' : ''}`} />
                  {p.bot ? <img className="bot-row-dog" src={dogOf(p.bot.dog).head} width={22} height={22} alt="" draggable={false} /> : <span className={`pdot pc-${p.color}`} />}
                  <span className="title">{p.name}</span>
                  {p.bot?.chief && <span className="alpha-tag" title="The Alpha Dog: your first contact, here and on Telegram. It hands jobs to the other bots.">Alpha</span>}
                  {p.dittoSync && (
                    <span className="ditto-sync" title={`Ditto sync enabled${p.dittoSyncedAt ? ` · last sync ${new Date(p.dittoSyncedAt).toLocaleString()}` : ''}`}>
                      ◆
                    </span>
                  )}
                  <span className="count">{(byProject.get(p.id) ?? []).filter((s) => archived || !s.archived_at).length}</span>
                  <span className="session-actions">
                    <button
                      className="icon-btn sm"
                      title={`New chat in ${p.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        newChat(p.id)
                      }}
                    >
                      <IconPlus size={13} />
                    </button>
                    <button
                      className="icon-btn sm"
                      title={`Files in ${p.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setFilesDir('')
                        setFilesFor(p)
                      }}
                    >
                      <IconFolder size={13} />
                    </button>
                    <button
                      className="icon-btn sm"
                      title={`Repositories in ${p.name}`}
                      onClick={(e) => {
                        e.stopPropagation()
                        setReposFor(p)
                      }}
                    >
                      <IconBranch size={13} />
                    </button>
                    <button
                      className="icon-btn sm"
                      title={archived ? `Unarchive ${p.name}: back to Projects` : `Archive ${p.name}: move it and its chats to the Archive`}
                      onClick={(e) => {
                        e.stopPropagation()
                        void archiveProject(p, !archived)
                      }}
                    >
                      {archived ? <IconUnarchive size={13} /> : <IconArchive size={13} />}
                    </button>
                    <button
                      className="icon-btn sm"
                      title={p.bot ? 'Bot settings' : 'Project settings'}
                      onClick={(e) => {
                        e.stopPropagation()
                        openSettings(p)
                      }}
                    >
                      <IconSettings size={13} />
                    </button>
                  </span>
                </div>
                {open && (
                  <div className="project-chats">
                    {groupBy(list, monthLabel).map(([label, group], gi) => {
                      const key = `group:${p.id}:${label}`
                      const isOpen = !!f || (expanded[key] ?? (gi === 0 || label === 'Today' || label === 'Previous 7 days'))
                      return (
                        <div key={label} className="chat-group">
                          <button className="group-label" aria-expanded={isOpen} onClick={() => setExpand(key, !isOpen)} title={isOpen ? 'Collapse' : 'Expand'}>
                            <IconChevronRight size={12} className={`chev ${isOpen ? 'open' : ''}`} />
                            <span>{label}</span>
                            <span className="count">{group.length}</span>
                          </button>
                          {isOpen && <div className="group-chats">{group.map(row)}</div>}
                        </div>
                      )
                    })}
                    {!list.length && (
                      <button className="empty-project" onClick={() => newChat(p.id)}>
                        <IconPlus size={12} /> Start a chat in {p.name}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )
          
  }

  const row = (s: Session) => (
    <SessionRow
      key={s.id}
      s={s}
      hit={f && !s.title.toLowerCase().includes(f) ? hits.get(s.id) : undefined}
      active={s.id === activeId}
      editing={editingId === s.id}
      projects={liveProjects}
      selecting={selecting}
      checked={picked.has(s.id)}
      onCheck={() => togglePick(s.id)}
      onSelect={() => (setSelecting(true), setPicked(new Set([s.id])))}
      onArchive={(a) => void archiveChat(s.id, a)}
      onOpen={() => openSession(s)}
      onEdit={() => setEditingId(s.id)}
      onRename={(t) => void rename(s.id, t)}
      onCancel={() => setEditingId(null)}
      onMove={(pid) => void move(s.id, pid)}
      onDelete={() => {
        if (confirm(`Delete “${s.title}”?`)) void remove(s.id)
      }}
    />
  )

  return (
    <div className={`shell ${navOpen ? 'nav-open' : ''}`} style={{ ['--side-w' as string]: `${side.width}px` }}>
      <aside className="sidebar">
        {/* the logo and name take you home: the opening screen, outside any project */}
        <button type="button" className="brand brand-home" onClick={() => newChat(null)} title="Home" aria-label="Home: back to the start screen">
          <BrandMark onDark />
          <div>
            <div className="brand-name">{getBrand().name}</div>
            <div className="brand-sub">{getBrand().tagline}</div>
          </div>
        </button>
        <ModeSwitch mode={mode} onChange={setMode} bots={botProjects.length} />
        {mode === 'bots' ? (
          <button className="btn primary block new-chat" onClick={() => setBotDialog('new')}>
            <IconPlus size={16} /> New bot
          </button>
        ) : (
          <button className="btn primary block new-chat" onClick={() => newChat(null)}>
            <IconPlus size={16} /> New chat
          </button>
        )}
        <label className="side-search">
          <IconSearch size={14} />
          <input value={filter} onChange={(e) => setFilter(e.target.value)} placeholder="Search chats and what was said" />
        </label>
        {selecting && (
          <div className="bulk-bar" role="toolbar" aria-label="Selected chats">
            <span className="bulk-count">{picked.size} selected</span>
            <button
              className="link small"
              onClick={() => setPicked(new Set(sessions.filter((x) => matches(x) && !x.archived_at).map((x) => x.id)))}
              title="Every chat not in the Archive (that matches the search)"
            >
              All
            </button>
            <span className="grow" />
            <button className="icon-btn sm" title="Done" onClick={endSelecting}>
              <IconX size={14} />
            </button>
            <div className="bulk-actions">
              <button className="btn sm" disabled={!picked.size} onClick={() => void bulk('archive')}>
                <IconArchive size={13} /> Archive
              </button>
              {[...picked].some((id) => sessions.find((x) => x.id === id)?.archived_at) && (
                <button className="btn sm" disabled={!picked.size} onClick={() => void bulk('unarchive')}>
                  <IconUnarchive size={13} /> Unarchive
                </button>
              )}
              <span className="bulk-move">
                <button className="btn sm" disabled={!picked.size} onClick={() => setBulkMove((v) => !v)}>
                  <IconFolderMove size={13} /> Move
                </button>
                {bulkMove && (
                  <div className="row-menu bulk-move-menu">
                    {liveProjects.map((p) => (
                      <button key={p.id} onClick={() => void bulk({ move: p.id })}>
                        <span className={`pdot pc-${p.color}`} /> {p.name}
                      </button>
                    ))}
                    <button onClick={() => void bulk({ move: null })}>
                      <span className="pdot" /> No project
                    </button>
                  </div>
                )}
              </span>
              <button className="btn sm danger" disabled={!picked.size} onClick={() => void bulk('delete')}>
                <IconTrash size={13} /> Delete
              </button>
            </div>
          </div>
        )}
        <nav className="sessions">
          {mode === 'bots' && (
            <>
              <div className="section-head">
                <span>BitBull Bots</span>
                <button className="link small" title="Mailboxes for bots, and drafts waiting for you" onClick={() => setMailOpen(true)}>
                  Mail{draftsWaiting > 0 ? ` (${draftsWaiting})` : ''}
                </button>
                <button className="link small" title="Bring your bots across from Grok Bot" onClick={() => setBotImport(true)}>
                  Import
                </button>
                <button className="icon-btn sm" title="New bot" onClick={() => setBotDialog('new')}>
                  <IconPlus size={14} />
                </button>
              </div>
              {botProjects.map(botRow)}
              {!botProjects.length && (
                <button className="empty-project" onClick={() => setBotImport(true)}>
                  <IconPlus size={13} /> Import your bots from Grok Bot, or make a new one
                </button>
              )}
            </>
          )}
          {mode === 'bitbull' && (
          <>
          <div className="section-head">
            <span>Projects</span>
            <button className="icon-btn sm pound-new" title="New BitBull Pound project: a team of dogs, each on the model you choose for the job" onClick={() => setProjectDialog('new-pound')}>
              <img src={POUND_ROLES[0].head} width={18} height={18} alt="New BitBull Pound project" draggable={false} />
            </button>
            <button className="icon-btn sm" title="New project" onClick={() => setProjectDialog('new')}>
              <IconPlus size={14} />
            </button>
          </div>
          {plainProjects.map(projectBlock)}
          {!plainProjects.length && (
            <button className="empty-project" onClick={() => setProjectDialog('new')}>
              <IconFolder size={13} /> Group chats, files and instructions into a project
            </button>
          )}

          <div className="section-head chats-head">
            <span>Chats</span>
            <button className="link small select-toggle" onClick={() => (selecting ? endSelecting() : setSelecting(true))} title="Tick chats to archive, move or delete them together">
              {selecting ? 'Done' : 'Select'}
            </button>
          </div>
          {unfiled.map(([label, list]) => {
            const key = `group:${label}`
            const isOpen = !!f || (expanded[key] ?? GROUP_DEFAULT_OPEN[label] ?? true)
            return (
              <div key={label} className="chat-group">
                <button
                  className="group-label"
                  aria-expanded={isOpen}
                  onClick={() => setExpand(key, !isOpen)}
                  title={isOpen ? 'Collapse' : 'Expand'}
                >
                  <IconChevronRight size={12} className={`chev ${isOpen ? 'open' : ''}`} />
                  <span>{label}</span>
                  <span className="count">{list.length}</span>
                </button>
                {isOpen && <div className="group-chats">{list.map(row)}</div>}
              </div>
            )
          })}
          {!sessions.length && <p className="muted small pad">Your chats will appear here.</p>}
          </>
          )}

          {(archivedProjects.length > 0 || archivedChats.length > 0) &&
            (() => {
              const shownProjects = archivedProjects.filter((p) => !f || p.name.toLowerCase().includes(f) || (byProject.get(p.id) ?? []).some(matches))
              const shownChats = archivedChats.filter(matches)
              if (f && !shownProjects.length && !shownChats.length) return null
              const isOpen = !!f || !!expanded.archive
              return (
                <div className="archive">
                  <button className="section-head archive-head" aria-expanded={isOpen} onClick={() => setExpand('archive', !isOpen)} title={isOpen ? 'Collapse' : 'Show archived projects and chats'}>
                    <IconChevronRight size={12} className={`chev ${isOpen ? 'open' : ''}`} />
                    <IconArchive size={13} />
                    <span>Archive</span>
                    <span className="count">{archivedProjects.length + archivedChats.length}</span>
                  </button>
                  {isOpen && (
                    <div className="archive-body">
                      {shownProjects.map(projectBlock)}
                      {shownChats.length > 0 && <div className="group-chats">{shownChats.map(row)}</div>}
                    </div>
                  )}
                </div>
              )
            })()}
        </nav>
        <footer className="side-foot">
          <button className="status-line" onClick={() => setSettingsOpen(true)} title="Connection status">
            {/* the provider in use: the one serving this chat's model, else the main one (provider.ts) */}
            <span className={`dot ${status ? ((shownProvider === 'asklinus' ? status.asklinus?.ok : status.saygm.ok) ? 'ok' : 'bad') : 'run'}`} /> {shownProvider === 'asklinus' ? 'AskLinus' : 'SayGM'}
            <span className={`dot ${status ? (status.ditto.ok ? 'ok' : 'bad') : 'run'}`} /> Ditto
          </button>
          {unseen > 0 && (
            <button
              className="act-badge"
              onClick={() => (clearToasts(), setActivityOpen(true))}
              onContextMenu={(e) => {
                e.preventDefault()
                setErrCtx({ x: Math.min(e.clientX, window.innerWidth - 240), y: Math.min(e.clientY, window.innerHeight - 180) })
              }}
              title="Errors since you last looked · right-click for options"
            >
              {unseen} error{unseen > 1 ? 's' : ''}
            </button>
          )}
          {status?.sandbox && (
            <span
              className={`sandbox-pill ${status.sandbox.kind !== 'none' ? 'ok' : 'warn'}`}
              title={status.sandbox.kind !== 'none' ? `Agent runs in a ${status.sandbox.kind} sandbox` : 'Not sandboxed: the agent\'s shell is switched off'}
            >
              {status.sandbox.kind !== 'none' ? 'Sandboxed' : 'Shell off'}
            </span>
          )}
          <span className="grow" />
          <button
            className="icon-btn"
            title={`Switch to ${resolved === 'dark' ? 'light' : 'dark'} mode`}
            onClick={() => setTheme(resolved === 'dark' ? 'light' : 'dark')}
          >
            {resolved === 'dark' ? <IconSun /> : <IconMoon />}
          </button>
          <button className="icon-btn" title="Usage: estimated spend per day and per model" onClick={() => setUsageOpen(true)}>
            <IconBars />
          </button>
          <button className="icon-btn" title="Help: how BitBull works" onClick={() => setHelpOpen(true)}>
            <IconHelp />
          </button>
          <button className="icon-btn" title="Settings" onClick={() => setSettingsOpen(true)}>
            <IconSettings />
          </button>
        </footer>
        <div className="side-resizer" onMouseDown={side.start} title="Drag to resize" />
      </aside>
      <div className="scrim" onClick={() => setNavOpen(false)} />

      <main className="main">
        <StaleBar loadedFrom={cfg.build?.startedAt} />
        {vault.locked && (
          <div className="build-bar vault" role="status">
            <b>Your stored keys are locked</b>
            <span className="build-bar-text" title="Keys saved in Settings are kept encrypted and are locked every time BitBull restarts. The key that opens them stays on this PC.">
              {vault.waiting.length ? `${vault.waiting.join(', ')} ${vault.waiting.length === 1 ? 'is' : 'are'} off until you unlock them.` : 'Anything that uses a key saved in Settings is off until you unlock them.'}
              {vault.note ? ` ${vault.note}` : onThisPc() ? '' : ' They can only be unlocked from BitBull on the PC it runs on.'}
            </span>
            {onThisPc() && (
              <button className="btn" disabled={vault.busy} onClick={() => void unlockVault(true)}>
                {vault.busy ? 'Waiting for your OK in Windows…' : 'Unlock'}
              </button>
            )}
          </div>
        )}
        {(() => {
          // Which code this is: said out loud whenever it isn't the live BitBull on main, so a test
          // stack or a branch being tried is never mistaken for the real one.
          const b = cfg.build
          const branch = b?.branch && b.branch !== 'unknown' ? b.branch : ''
          if (!b || (b.stack !== 'test' && (!branch || branch === 'main'))) return null
          return (
            <div className={`build-bar ${b.stack === 'test' ? 'test' : ''}`} role="status">
              <b>{b.stack === 'test' ? 'Test BitBull' : 'BitBull'}</b>
              <span className="build-bar-text">
                running branch <code>{branch || 'unknown'}</code>
                {b.commit && b.commit !== 'unknown' ? <> at <code>{b.commit}</code></> : null}
                {b.dirty ? ', with uncommitted changes' : ''}
                {b.stack === 'test' ? '. Its chats, files and settings are its own; the live BitBull is separate.' : '. This is not main.'}
              </span>
            </div>
          )
        })()}
        <CompatBanner
          onOpenSettings={() => setSettingsOpen(true)}
          onHowToUpdate={() => {
            // the guide page with the update steps, inside BitBull (no browser tab needed)
            showHelpPage('everyday')
            setHelpOpen(true)
          }}
        />
        <FirstRun cfg={cfg} onSaygmReady={() => void providerChanged()} />
        <header className="topbar">
          <button className="icon-btn menu" onClick={() => setNavOpen(true)} aria-label="Open chats">
            <IconMenu />
          </button>
          <div className="topbar-title">
            {currentProject && (
              <button className="crumb" onClick={() => openSettings(currentProject)} title={currentProject.bot ? 'Bot settings' : 'Project settings'}>
                {currentProject.bot ? <img className="bot-row-dog" src={dogOf(currentProject.bot.dog).head} width={20} height={20} alt="" draggable={false} /> : <span className={`pdot pc-${currentProject.color}`} />}
                <span className="crumb-name">{currentProject.name}</span>
                <span className="crumb-sep">/</span>
              </button>
            )}
            {active ? (
              editingId === `top-${active.id}` ? (
                <RenameInput initial={active.title} onDone={(t) => void rename(active.id, t)} onCancel={() => setEditingId(null)} />
              ) : (
                <button className="title-btn" onClick={() => setEditingId(`top-${active.id}`)} title="Rename chat">
                  <span>{active.title}</span>
                  <IconPencil size={13} />
                </button>
              )
            ) : (
              <span className="muted new-label">New chat</span>
            )}
          </div>
          {active && <ExportMenu session={active} />}
          <button className="btn files-btn" title="Browse and add files and folders" onClick={() => (setFilesDir(''), setFilesFor(currentProject ?? 'general'))}>
            <IconFolder size={14} /> Files
          </button>
          <button className="btn files-btn" title="Git repositories in this workspace: branches, status, actions via the agent" onClick={() => setReposFor(currentProject ?? 'general')}>
            <IconBranch size={14} /> Repos
          </button>
          <button
            className="btn files-btn"
            title="Every model your providers serve: price, context, capabilities and the gateway's own record"
            onClick={() => setBrowsingModels(true)}
          >
            <IconChip size={14} /> Models
          </button>
          <button className="btn files-btn" title="Schedules: prompts BitBull runs on its own at set times, each in its own chat" onClick={() => setSchedulesOpen(true)}>
            <IconClock size={14} /> Schedules
          </button>
          {swarm && swarm.sessionId === active?.id ? (
            <SwarmPill
              swarm={swarm}
              onOpen={() => setTheatre(true)}
              onUpdate={setSwarm}
              onFinalTurn={(sessionId, turnId) => window.dispatchEvent(new CustomEvent('bitbull:turn-started', { detail: { sessionId, turnId } }))}
            />
          ) : (
            <button
              className="btn files-btn"
              title="QA Hound - unleash multiple LLMs on your designated repo, folder or file to review, challenge each other and summarise a verdict and recommendations."
              onClick={() => {
                // a swarm reports into a chat: start one if this is still a draft
                if (active) setSwarmOpen(true)
                else void createSession(cfg.defaultEngine).then((s) => s && setSwarmOpen(true))
              }}
            >
              <IconSearch size={14} /> QA Hound
            </button>
          )}
          {currentProject && !currentProject.bot && (
            <button className="btn files-btn pound-btn" aria-label="BitBull Pound" title="BitBull Pound: this project's team of dogs and the model each one runs on" onClick={() => setPoundFor({ project: currentProject })}>
              <img src={POUND_ROLES[0].head} width={16} height={16} alt="" draggable={false} /> <span className="pound-btn-label">BitBull Pound</span>
            </button>
          )}
          <ModelPicker models={models} value={model} onChange={setModel} />
        </header>
        <div className="chat-row">
          {mode === 'bots' && !active && !currentProject?.bot && (
            <BotsHome bots={botProjects} onOpen={openBot} onNew={() => setBotDialog('new')} onImport={() => setBotImport(true)} onEdit={(p) => setBotDialog(p)} onMail={() => setMailOpen(true)} drafts={draftsWaiting} />
          )}
          <Chat
            key={viewKey}
            session={active}
            project={currentProject}
            cfg={cfg}
            model={model}
            modelInfo={modelInfo}
            guard={guard}
            onCreate={createSession}
            onTurnDone={() => {
              refreshSessions()
              setResVersion((v) => v + 1)
            }}
            onPickModel={setModel}
            models={models}
            onOpenChat={(id) => void openById(id)}
            onOpenPound={currentProject && !currentProject.bot ? () => setPoundFor({ project: currentProject }) : undefined}
          />
          {resOpen ? (
            <ResourcesPanel
              project={currentProject}
              version={resVersion}
              onClose={() => toggleRes(false)}
              onOpenRepos={() => setReposFor(currentProject ?? 'general')}
              onOpenFiles={() => setFilesFor(currentProject ?? 'general')}
              onOpenSettings={() => setSettingsOpen(true)}
              mail={mail}
              discord={discord}
              onOpenDiscord={() => setDiscordOpen(true)}
              telegram={tg}
              onOpenTelegram={() => setTgOpen(true)}
              everyframe={ef}
              onOpenEveryframe={() => setEfOpen(true)}
              bots={botProjects}
              models={models}
              onOpenMail={() => setMailOpen(true)}
              onOpenBot={(p) => setBotDialog(p)}
              onOpenChat={openBot}
              runs={currentProject?.bot ? botRuns(currentProject) : []}
              activeSessionId={activeId}
              onOpenRun={(id) => void openById(id)}
              onBackToChat={currentProject?.bot ? () => openBot(currentProject) : undefined}
              onFresh={currentProject?.bot ? () => void freshBotChat(currentProject) : undefined}
            />
          ) : (
            // folded away: a slim tab in the right margin, under the top row
            <button className="res-rail" title={currentProject?.bot ? 'Resources: the mailboxes, calendars and tools this bot is working with' : 'Resources: the folders, repos, uploads, integrations and skills this project is working with'} aria-label="Show resources" onClick={() => toggleRes(true)}>
              <IconFolder size={14} />
              <span>Resources</span>
            </button>
          )}
        </div>
        <ActivityDock sessionId={active?.id} onOpenFull={() => (clearToasts(), setActivityOpen(true))} />
      </main>
      {!activityOpen && <ErrorToasts onOpen={() => (clearToasts(), setActivityOpen(true))} />}
      {/* things waiting for your answer, stacked in one corner */}
      <div className="prompt-stack">
        <FolderChangePrompt
          onOpenSession={(id) => {
            const s = sessions.find((x) => x.id === id)
            if (s) openSession(s)
          }}
        />
        <NetworkPrompt
          onOpenSession={(id) => {
            const s = sessions.find((x) => x.id === id)
            if (s) openSession(s)
          }}
        />
        <CathedralPrompt
          onOpenSession={(id) => {
            const s = sessions.find((x) => x.id === id)
            if (s) openSession(s)
          }}
        />
      </div>
      {activityOpen && <ActivityView onClose={() => setActivityOpen(false)} />}
      <SelectionAsk />

      {schedulesOpen && (
        <SchedulesDialog
          projects={projects}
          models={models}
          defaultModel={model}
          projectId={currentProject?.id ?? null}
          onClose={() => setSchedulesOpen(false)}
          onOpenChat={(id) => {
            setSchedulesOpen(false)
            void refreshSessions()
            setActiveId(id)
            setViewKey(id)
            setNavOpen(false)
          }}
        />
      )}
      {usageOpen && <UsageDialog models={models} onClose={() => setUsageOpen(false)} onProviderChanged={() => void providerChanged()} />}
      {helpOpen && (
        <HelpDialog
          onClose={() => setHelpOpen(false)}
          onOpenChat={(id) => {
            // carry the help conversation on in the main chat window
            setHelpOpen(false)
            void refreshSessions()
            setActiveId(id)
            setViewKey(id)
            setNavOpen(false)
          }}
        />
      )}
      {settingsOpen && (
        <Settings
          cfg={cfg}
          theme={theme}
          setTheme={setTheme}
          onClose={() => {
            setSettingsOpen(false)
            void guard(api.status()).then((s) => s && setStatus(s))
          }}
          onLogout={onLogout}
          onModelsRefreshed={() => void loadModels()}
          onProviderChanged={() => void providerChanged()}
          onOpenMail={() => (setSettingsOpen(false), setMailOpen(true))}
          onOpenDiscord={() => (setSettingsOpen(false), setDiscordOpen(true))}
          onOpenTelegramAccount={() => (setSettingsOpen(false), setTgOpen(true))}
          onOpenEveryframe={() => (setSettingsOpen(false), setEfOpen(true))}
        />
      )}
      {theatre && swarm && (
        <SwarmTheatre
          swarm={swarm}
          models={models}
          onUpdate={(x) => {
            setSwarm(x)
            if (!x) setTheatre(false)
          }}
          onOpenSession={(id) => {
            // by id: the reviewers' chats and a freshly named verdict chat may not be in the list yet
            void openById(id)
            setTheatre(false)
          }}
          onClose={() => setTheatre(false)}
        />
      )}
      {browsingModels && (
        <ModelsDialog
          models={models}
          current={model}
          onPick={(id) => {
            setModel(id)
            setBrowsingModels(false)
          }}
          onClose={() => setBrowsingModels(false)}
        />
      )}
      {filesFor && <FilesDialog project={filesFor === 'general' ? null : filesFor} startDir={filesDir} onClose={() => setFilesFor(null)} />}
      {swarmOpen && active && (
        <SwarmDialog
          session={active}
          project={currentProject}
          models={models}
          primaryModel={model}
          onClose={() => setSwarmOpen(false)}
          onStarted={(s) => {
            setSwarm(s)
            setSwarmOpen(false)
            setTheatre(true) // a QA Hound run costs real money and takes minutes: show it working
            void refreshSessions()
          }}
        />
      )}
      {reposFor && (
        <ReposDialog
          project={reposFor === 'general' ? null : reposFor}
          onClose={() => setReposFor(null)}
          onBrowse={(dir) => {
            setFilesDir(dir)
            setFilesFor(reposFor)
            setReposFor(null)
          }}
        />
      )}
      {ctx && (
        <div className="ctx-menu" style={{ left: ctx.x, top: ctx.y }} role="menu" onMouseDown={(e) => e.stopPropagation()}>
          {ctx.p.bot ? (
            <button onClick={() => (setCtx(null), void freshBotChat(ctx.p))}>
              <IconPlus size={14} /> Start its conversation afresh
            </button>
          ) : (
            <button onClick={() => (setCtx(null), newChat(ctx.p.id))}>
              <IconPlus size={14} /> New chat in {ctx.p.name}
            </button>
          )}
          <button onClick={() => (setCtx(null), setPoundFor({ project: ctx.p }))}>
            <img className="ctx-dog" src={POUND_ROLES[0].head} width={14} height={14} alt="" draggable={false} /> BitBull Pound
          </button>
          <button onClick={() => (setCtx(null), setReposFor(ctx.p))}>
            <IconBranch size={14} /> Repositories
          </button>
          <button onClick={() => (setCtx(null), setFilesDir(''), setFilesFor(ctx.p))}>
            <IconFolder size={14} /> Files
          </button>
          <div className="sep" />
          {ctx.p.dittoSync ? (
            <>
              <button onClick={() => (setCtx(null), void dittoSyncNow(ctx.p))}>
                <IconMore size={14} /> Sync to Ditto now
              </button>
              <button onClick={() => (setCtx(null), void setDittoSync(ctx.p, false))}>
                <IconX size={14} /> Disable Ditto sync
              </button>
            </>
          ) : (
            <button onClick={() => (setCtx(null), void setDittoSync(ctx.p, true))} title="Seed Ditto from this project's imported material and keep it current">
              <IconMore size={14} /> Enable Ditto sync
            </button>
          )}
          <div className="sep" />
          <button onClick={() => (setCtx(null), void archiveProject(ctx.p, !ctx.p.archived_at))}>
            {ctx.p.archived_at ? <IconUnarchive size={14} /> : <IconArchive size={14} />} {ctx.p.archived_at ? 'Unarchive project' : 'Archive project'}
          </button>
          <button onClick={() => (setCtx(null), setProjectDialog(ctx.p))}>
            <IconSettings size={14} /> Project settings
          </button>
        </div>
      )}
      {errCtx && (
        <div className="ctx-menu" style={{ left: errCtx.x, top: errCtx.y }} role="menu" onMouseDown={(e) => e.stopPropagation()}>
          <button onClick={() => (setErrCtx(null), clearToasts(), setActivityOpen(true))}>
            <IconSearch size={14} /> Inspect errors
          </button>
          <button
            onClick={() => {
              setErrCtx(null)
              const last = latestError()
              if (last) composeInChat(`This error just appeared in the activity log. Explain what it means and what to do about it:\n\n${last.source} · ${last.ts}\n${last.message}${last.detail ? `\n\n${last.detail}` : ''}`)
            }}
          >
            <IconPencil size={14} /> Ask the agent about the latest
          </button>
          <button
            onClick={() => {
              setErrCtx(null)
              const last = latestError()
              if (last) void navigator.clipboard?.writeText(`${last.ts} ${last.source}: ${last.message}${last.detail ? `\n${last.detail}` : ''}`)
            }}
          >
            <IconMore size={14} /> Copy the latest
          </button>
          <div className="sep" />
          <button onClick={() => (setErrCtx(null), markErrorsSeen())}>
            <IconTrash size={14} /> Clear (mark all seen)
          </button>
        </div>
      )}
      {poundFor && (
        <PoundDialog
          project={poundFor.project}
          models={models}
          defaultModel={model || cfg.defaultModel}
          startWith={poundFor.startWith}
          onClose={() => setPoundFor(null)}
          onSaved={(p) => {
            // chats not started yet in this project go on the Alpha Dog's model
            if (p.enabled && p.models.alpha && !active && draftProjectId === poundFor.project.id) setModel(p.models.alpha)
            setPoundFor(null)
          }}
        />
      )}
      {botDialog && (
        <BotDialog
          project={botDialog === 'new' ? null : botDialog}
          onClose={() => setBotDialog(null)}
          mail={mail}
          onOpenMail={() => setMailOpen(true)}
          discord={discord}
          onOpenDiscord={() => setDiscordOpen(true)}
          telegram={tg}
          onOpenTelegram={() => setTgOpen(true)}
          everyframe={ef}
          onOpenEveryframe={() => setEfOpen(true)}
          models={models}
          onSaved={(p, isNew) => {
            setBotDialog(null)
            void refreshProjects()
            if (isNew) newChat(p.id)
          }}
          onDeleted={(id) => {
            setBotDialog(null)
            if (draftProjectId === id) setDraftProjectId(null)
            void refreshProjects()
            void refreshSessions()
          }}
        />
      )}
      {mailOpen && <MailDialog state={mail} onState={setMail} onClose={() => (setMailOpen(false), setMailNotice(null))} notice={mailNotice} />}
      {efOpen && <EveryframeDialog state={ef} onState={setEf} onClose={() => (setEfOpen(false), setEfNotice(null))} notice={efNotice} />}
      {tgOpen && <TelegramAccountDialog state={tg} onState={setTg} onClose={() => setTgOpen(false)} />}
      {discordOpen && <DiscordDialog state={discord} onState={setDiscord} onClose={() => setDiscordOpen(false)} />}
      {botImport && (
        <BotImportDialog
          onClose={() => setBotImport(false)}
          onImported={() => {
            setBotImport(false)
            void refreshProjects()
          }}
        />
      )}
      {projectDialog && (
        <ProjectDialog
          project={projectDialog === 'new' || projectDialog === 'new-pound' ? null : projectDialog}
          pound={projectDialog === 'new-pound'}
          onOpenPound={(p) => (setProjectDialog(null), setPoundFor({ project: p }))}
          onClose={() => setProjectDialog(null)}
          onSaved={(p, withPound) => {
            const isNew = projectDialog === 'new' || projectDialog === 'new-pound'
            setProjectDialog(null)
            void refreshProjects()
            if (isNew) newChat(p.id)
            if (isNew && withPound) setPoundFor({ project: p, startWith: 'mixed' })
          }}
          onDeleted={(id) => {
            setProjectDialog(null)
            if (draftProjectId === id) setDraftProjectId(null)
            void refreshProjects()
            void refreshSessions()
          }}
        />
      )}
    </div>
  )
}

function SessionRow({
  s,
  hit,
  active,
  editing,
  projects,
  onOpen,
  onEdit,
  onRename,
  onCancel,
  onMove,
  onArchive,
  onDelete,
  selecting,
  checked,
  onCheck,
  onSelect,
}: {
  s: Session
  /** why a search found this chat when its title doesn't say (words from a message or pasted text) */
  hit?: string
  active: boolean
  editing: boolean
  projects: Project[]
  onOpen: () => void
  onEdit: () => void
  onRename: (t: string) => void
  onCancel: () => void
  onMove: (projectId: string | null) => void
  onArchive: (archived: boolean) => void
  onDelete: () => void
  selecting?: boolean
  checked?: boolean
  onCheck?: () => void
  onSelect?: () => void
}) {
  const [menu, setMenu] = useState(false)
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!menu) return
    const close = (e: MouseEvent) => !ref.current?.contains(e.target as Node) && setMenu(false)
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [menu])
  return (
    <div
      ref={ref}
      className={`session ${active ? 'active' : ''} ${menu ? 'menu-open' : ''}`}
      onClick={() => (selecting ? onCheck?.() : !editing && onOpen())}
      // right-click: the same menu as ⋯ (rename, move, archive, delete)
      onContextMenu={(e) => {
        if (editing) return
        e.preventDefault()
        e.stopPropagation()
        setMenu(true)
      }}
    >
      {editing ? (
        <RenameInput initial={s.title} onDone={onRename} onCancel={onCancel} />
      ) : (
        <>
          {selecting && (
            <input
              type="checkbox"
              className="session-check"
              checked={!!checked}
              onClick={(e) => e.stopPropagation()}
              onChange={() => onCheck?.()}
              aria-label={`Select ${s.title}`}
            />
          )}
          <span className="title" onDoubleClick={onEdit} title={hit}>
            {s.title}
            {hit && <span className="side-hit">{hit}</span>}
          </span>
          <span className="session-actions">
            <button
              className="icon-btn sm"
              title="More"
              onClick={(e) => {
                e.stopPropagation()
                setMenu((m) => !m)
              }}
            >
              <IconMore size={14} />
            </button>
          </span>
          {menu && (
            <div className="row-menu" onClick={(e) => e.stopPropagation()}>
              <button onClick={() => (setMenu(false), onEdit())}>
                <IconPencil size={13} /> Rename
              </button>
              <div className="menu-label">
                <IconFolderMove size={13} /> Move to
              </div>
              {projects.map((p) => (
                <button key={p.id} disabled={s.project_id === p.id} onClick={() => (setMenu(false), onMove(p.id))}>
                  <span className={`pdot pc-${p.color}`} /> {p.name}
                </button>
              ))}
              <button disabled={!s.project_id} onClick={() => (setMenu(false), onMove(null))}>
                <span className="pdot" /> No project
              </button>
              <div className="menu-sep" />
              {onSelect && (
                <button onClick={() => (setMenu(false), onSelect())}>
                  <IconCheck size={13} /> Select…
                </button>
              )}
              <button onClick={() => (setMenu(false), onArchive(!s.archived_at))}>
                {s.archived_at ? <IconUnarchive size={13} /> : <IconArchive size={13} />} {s.archived_at ? 'Unarchive' : 'Archive'}
              </button>
              <button className="danger" onClick={() => (setMenu(false), onDelete())}>
                <IconTrash size={13} /> Delete
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

function RenameInput({ initial, onDone, onCancel }: { initial: string; onDone: (t: string) => void; onCancel: () => void }) {
  const [v, setV] = useState(initial)
  const ref = useRef<HTMLInputElement>(null)
  const settled = useRef(false)
  const finish = (fn: () => void) => {
    if (settled.current) return
    settled.current = true
    fn()
  }
  useEffect(() => {
    ref.current?.select()
  }, [])
  return (
    <input
      ref={ref}
      className="rename"
      value={v}
      autoFocus
      onClick={(e) => e.stopPropagation()}
      onChange={(e) => setV(e.target.value)}
      onBlur={() => finish(() => onDone(v))}
      onKeyDown={(e) => {
        if (e.key === 'Enter') finish(() => onDone(v))
        if (e.key === 'Escape') finish(onCancel)
      }}
    />
  )
}
