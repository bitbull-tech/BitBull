/**
 * What this project (or the general workspace) is working with, down the right of the chat:
 * the folders linked for it, the repos and uploads in its workspace, its integrations and skills,
 * and the web addresses it may reach. One place to see how a chat is resourced, to link a folder
 * and watch it arrive, and to allow changes in one.
 *
 * It only shows and points: every permission is still given where it was before (a box on this
 * PC for folders, Settings for the rest).
 *
 * A bot (BitBull Bots) is resourced differently from a project, so its panel is its own: the dog
 * and its model, the mailboxes and calendars it was given, what is waiting for the owner's yes,
 * and each thing it can and can't reach. The project-only sections it has no use for (clones
 * without a shell, integrations and web addresses when it is sealed) are left out.
 */
import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react'
import { api, type Session, type FileEntry, type DiscordState, type EveryframeState, type TgAccountState, type LinkedFolder, type MailState, type Model, type NetworkState, type Project, type RepoInfo } from './api'
import { dogOf } from './Bots'
import { IconBranch, IconCheck, IconChevronRight, IconFile, IconFolder, IconLock, IconPlus, IconRefresh, IconX } from './icons'
import { grantFolder, grantFor, helperStatus, isMac, linkFolderFor, linkProgress, onThisPc, refreshFolder, revokeFolder, type HelperLink } from './linkHelper'

const KEY = 'bitbull.resources.open'
export const resourcesDefaultOpen = () => {
  try {
    const v = localStorage.getItem(KEY)
    return v === null ? window.innerWidth >= 1200 : v === '1'
  } catch {
    return false
  }
}
export const rememberResources = (open: boolean) => {
  try {
    localStorage.setItem(KEY, open ? '1' : '0')
  } catch {
    /* private mode: it just won't be remembered */
  }
}

function Section({ title, count, children, action }: { title: string; count?: number; children: ReactNode; action?: ReactNode }) {
  const [open, setOpen] = useState(true)
  return (
    <section className="res-sec">
      <div className="res-head">
        <button type="button" className="res-toggle" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
          <IconChevronRight size={12} className={`chev ${open ? 'open' : ''}`} />
          <span>{title}</span>
          {count !== undefined && <span className="res-count">{count}</span>}
        </button>
        {action}
      </div>
      {open && <div className="res-body">{children}</div>}
    </section>
  )
}

/** One thing a bot can or can't do, said in a line. */
function Can({ on, label, children }: { on: boolean; label: string; children: ReactNode }) {
  return (
    <div className={`res-can ${on ? 'on' : 'off'}`}>
      <span className="res-can-mark" aria-hidden="true">{on ? <IconCheck size={12} /> : <IconX size={12} />}</span>
      <div>
        <b>{label}</b> <span className="res-can-state">{on ? 'on' : 'off'}</span>
        <div className="res-sub">{children}</div>
      </div>
    </div>
  )
}

/** What a bot is working with: the same facts its turns are held to (server/src/bots.ts botLimits). */
function BotResources({
  project,
  mail,
  discord,
  telegram,
  onOpenTelegram,
  everyframe,
  onOpenEveryframe,
  bots,
  models,
  onOpenMail,
  onOpenDiscord,
  onOpenBot,
  onOpenChat,
}: {
  project: Project
  mail: MailState | null
  discord: DiscordState | null
  onOpenDiscord: () => void
  telegram: TgAccountState | null
  onOpenTelegram: () => void
  everyframe: EveryframeState | null
  onOpenEveryframe: () => void
  bots: Project[]
  models: Model[]
  onOpenMail: () => void
  onOpenBot: (p: Project) => void
  onOpenChat: (p: Project) => void
}) {
  const b = project.bot!
  const boxIds = b.mail ?? []
  const calIds = b.calendar ?? []
  // a bot with a mailbox or a calendar is sealed, and so is the Alpha Dog: nothing to reach out with
  const chanIds = b.discord ?? []
  const tgIds = b.telegram ?? []
  const sealed = boxIds.length > 0 || calIds.length > 0 || chanIds.length > 0 || tgIds.length > 0
  const closed = sealed || !!b.chief
  const hasPrivate = boxIds.length > 0 || calIds.length > 0
  const why = b.chief ? 'the Alpha Dog hands work on and reaches nothing itself' : 'a bot that reads mail, calendars, Discord or Telegram has no way to carry any of it out'
  const account = (id: string) => mail?.accounts.find((a) => a.id === id)
  const modelName = b.model ? (models.find((m) => m.id === b.model)?.name ?? b.model) : null
  const drafts = (mail?.drafts ?? []).filter((d) => d.status === 'pending' && d.bot === project.name)
  const changes = (mail?.calendar?.changes ?? []).filter((c) => c.status === 'pending' && c.bot === project.name)
  const waiting = drafts.length + changes.length
  const team = bots.filter((p) => p.id !== project.id)
  const locked = mail?.vault === 'locked'
  const edit = (
    <button className="link small" onClick={() => onOpenBot(project)}>
      change
    </button>
  )
  const box = (id: string, cal: boolean) => {
    const a = account(id)
    const working = a && (cal ? !!a.calendar : a.hasPassword) && !a.lastError
    return (
      <div className="res-item" key={id}>
        <div className="res-line">
          <b>{a ? a.label : 'Removed'}</b>
          {a ? locked ? <span className="pill warn">vault locked</span> : working ? <span className="pill ok">connected</span> : <span className="pill bad">{cal && !a.calendar ? 'not connected' : 'needs attention'}</span> : <span className="pill bad">gone</span>}
        </div>
        <div className="res-sub mono">{a ? a.address : `This ${cal ? 'calendar' : 'mailbox'} was removed from BitBull.`}</div>
        {a?.lastError && !locked && <div className="res-sub error">{a.lastError}</div>}
      </div>
    )
  }
  return (
    <>
      <section className="res-bot">
        <img className="res-bot-dog" src={dogOf(b.dog).head} width={46} height={46} alt="" draggable={false} />
        <div className="res-bot-who">
          <div className="res-line">
            <b>{project.name}</b>
            {b.chief && <span className="bots-alpha-tag">Alpha</span>}
          </div>
          {b.title && <div className="res-sub">{b.title}</div>}
          <div className="res-sub" title="New chats, schedules and jobs the Alpha Dog hands this bot start on this model">
            Model: <b className="res-model">{modelName ?? "BitBull's default"}</b>
          </div>
        </div>
        <button className="btn sm" onClick={() => onOpenBot(project)}>
          Bot settings
        </button>
      </section>

      {(waiting > 0 || boxIds.length > 0 || calIds.length > 0) && (
        <Section
          title="Waiting for you"
          count={waiting}
          action={
            <button className="link small" onClick={onOpenMail}>
              review
            </button>
          }
        >
          {waiting ? (
            <>
              {drafts.map((d) => (
                <div className="res-line res-file" key={d.id}>
                  <span className="pill warn">draft</span>
                  <span>{d.subject || '(no subject)'}</span>
                </div>
              ))}
              {changes.map((c) => (
                <div className="res-line res-file" key={c.id}>
                  <span className="pill warn">{c.action === 'create' ? 'new event' : c.action === 'delete' ? 'delete event' : 'change event'}</span>
                  <span>{c.subject || '(no title)'}</span>
                </div>
              ))}
            </>
          ) : (
            <p className="muted small">Nothing. Drafts and calendar changes this bot writes up appear here until you approve or decline them.</p>
          )}
        </Section>
      )}

      {b.chief && (
        <Section title="Its team" count={team.length}>
          {team.length ? (
            team.map((p) => (
              <button type="button" className="res-mate" key={p.id} onClick={() => onOpenChat(p)} title={`Open a chat with ${p.name}`}>
                <img className="bot-row-dog" src={dogOf(p.bot?.dog).head} width={22} height={22} alt="" draggable={false} />
                <span className="res-mate-name">{p.name}</span>
                <span className="res-sub">{p.bot?.model ? (models.find((m) => m.id === p.bot?.model)?.name ?? p.bot.model) : 'default model'}</span>
              </button>
            ))
          ) : (
            <p className="muted small">No other bots yet. Ask the Alpha Dog to set one up, or add one from BitBull Bots.</p>
          )}
          <p className="muted small">The Alpha Dog hands a job to the bot it belongs to, and each one works within its own limits and on its own model.</p>
        </Section>
      )}

      {/* the Alpha Dog reads no mail itself: its team does */}
      {(!b.chief || boxIds.length > 0) && <Section title="Mailboxes" count={boxIds.length} action={edit}>
        {boxIds.length ? (
          <>
            {boxIds.map((id) => box(id, false))}
            <p className="muted small">Reads, and writes drafts for your approval. It can't send, delete or mark as read.</p>
          </>
        ) : (
          <p className="muted small">None. Tick the mailboxes this bot may read in its settings.</p>
        )}
      </Section>}

      {(!b.chief || calIds.length > 0) && <Section title="Calendars" count={calIds.length} action={edit}>
        {calIds.length ? (
          <>
            {calIds.map((id) => box(id, true))}
            <p className="muted small">Reads, and proposes changes for your approval. Nothing is created, moved or deleted until you say yes.</p>
          </>
        ) : (
          <p className="muted small">None. Tick the calendars this bot may read in its settings.</p>
        )}
        {mail === null ? null : (
          <button className="link small res-add" onClick={onOpenMail}>
            Mail and calendar sign-ins
          </button>
        )}
      </Section>}

      {(chanIds.length > 0 || (discord?.channels.length ?? 0) > 0) && !b.chief && (
        <Section title="Discord" count={chanIds.length} action={edit}>
          {chanIds.length ? (
            <>
              {chanIds.map((id) => {
                const c = discord?.channels.find((x) => x.id === id)
                return (
                  <div className="res-item" key={id}>
                    <div className="res-line">
                      <b>{c ? (c.whole ? c.guild : `#${c.name}`) : 'Removed'}</b>
                      {c ? discord?.vault === 'locked' ? <span className="pill warn">vault locked</span> : !discord?.connected ? <span className="pill bad">not connected</span> : c.lastError ? <span className="pill bad">needs attention</span> : <span className="pill ok">watching</span> : <span className="pill bad">gone</span>}
                    </div>
                    <div className="res-sub">{c ? `${c.whole ? `Whole server, ${c.name}` : c.guild}${c.via === 'you' ? ' · read as you' : ''}` : 'This channel is no longer watched.'}</div>
                    {c?.lastError && <div className="res-sub error">{c.lastError}</div>}
                  </div>
                )
              })}
              <p className="muted small">Reads only. It can't post, reply, react or join anything.</p>
            </>
          ) : (
            <p className="muted small">None. Tick the Discord channels this bot may read in its settings.</p>
          )}
          <button className="link small res-add" onClick={onOpenDiscord}>
            Discord watching
          </button>
        </Section>
      )}

      {(tgIds.length > 0 || (telegram?.chats.length ?? 0) > 0) && !b.chief && (
        <Section title="Telegram" count={tgIds.length} action={edit}>
          {tgIds.length ? (
            <>
              {tgIds.map((id) => {
                const c = telegram?.chats.find((x) => x.id === id)
                return (
                  <div className="res-item" key={id}>
                    <div className="res-line">
                      <b>{c ? c.title : 'Removed'}</b>
                      {c ? telegram?.vault === 'locked' ? <span className="pill warn">vault locked</span> : !telegram?.connected ? <span className="pill bad" title={telegram?.ended ? `Telegram ended BitBull’s sign-in to your account: ${telegram.ended.why}` : 'Telegram watching is not signed in to your account'}>{telegram?.ended ? 'sign in again' : 'not signed in'}</span> : c.lastError ? <span className="pill bad">needs attention</span> : <span className="pill ok">watching</span> : <span className="pill bad">gone</span>}
                    </div>
                    <div className="res-sub">{c ? (c.kind === 'channel' ? 'Channel' : 'Group') : 'This chat is no longer watched.'}</div>
                    {c?.lastError && <div className="res-sub error">{c.lastError}</div>}
                  </div>
                )
              })}
              {telegram && !telegram.connected && (
                <p className="small error">
                  {telegram.ended ? 'Telegram ended BitBull’s sign-in to your account, so these can’t be read until you sign in again.' : 'BitBull isn’t signed in to your Telegram account, so these can’t be read.'} This is “Telegram watching”, which is separate from the BitBull bot you chat with (the Telegram card under Settings).
                </p>
              )}
              <p className="muted small">Reads only, through your account. It can't send, join or mark anything as read.</p>
            </>
          ) : (
            <p className="muted small">None. Tick the Telegram chats this bot may read in its settings.</p>
          )}
          <button className="link small res-add" onClick={onOpenTelegram}>
            Telegram watching
          </button>
        </Section>
      )}

      {b.chief ? (
        <Section title="What it can reach">
          <p className="muted small">Its team, and nothing else. The Alpha Dog hands work on: it has no web, no commands and no integrations of its own, so nothing it is told from a mailbox or a web page can be carried out by it.</p>
          <p className="muted small">Ditto memory: it reads and recalls your memories. Saving is off unless you type /ditto on in a chat, which lets that one conversation save; /ditto off stops it.</p>
          <p className="muted small">Never, for any bot: your Chrome and the apps on this PC, wallets, brokers and banks.</p>
        </Section>
      ) : (
      <Section title="What it can reach" action={edit}>
        <Can on={b.web && !hasPrivate && !b.chief} label="Web">
          {b.web && !hasPrivate && !b.chief
            ? sealed
              ? 'Reads pages and searches on the allowed addresses below. It can’t ask you to approve new sites, because it reads strangers’ messages.'
              : 'Reads pages and searches, through the allowed addresses below.'
            : hasPrivate
              ? 'Off: mail and calendars are private, so a bot that reads them reaches nothing else.'
              : b.chief
                ? `Off: ${why}.`
                : 'Not ticked for this bot.'}
        </Can>
        <Can on={!!b.taostats && !hasPrivate} label="Taostats">
          {b.taostats && !hasPrivate ? 'Reads Bittensor data. BitBull makes the calls; the bot never sees the key.' : hasPrivate ? 'Off: mail and calendars are private, so a bot that reads them reaches nothing else.' : 'Not ticked for this bot.'}
        </Can>
        {(b.everyframe || everyframe?.connected) && (
          <Can on={!!b.everyframe && !hasPrivate && !!everyframe?.connected} label="EveryFrame Studio">
            {b.everyframe && !hasPrivate ? (
              everyframe?.connected ? (
                <>
                  Looks things up and gets prices; generating waits for your yes.{' '}
                  {(() => {
                    const n = everyframe.requests.filter((r) => r.status === 'pending' && r.bot === project.name).length
                    return (
                      <button type="button" className="link small" onClick={onOpenEveryframe}>
                        {n ? `${n} waiting for you` : 'Requests'}
                      </button>
                    )
                  })()}
                </>
              ) : (
                <>
                  Ticked, but EveryFrame isn’t connected.{' '}
                  <button type="button" className="link small" onClick={onOpenEveryframe}>
                    Connect
                  </button>
                </>
              )
            ) : hasPrivate ? (
              'Off: mail and calendars are private, so a bot that reads them reaches nothing else.'
            ) : (
              'Not ticked for this bot.'
            )}
          </Can>
        )}
        <Can on={b.shell && !closed} label="Commands">
          {b.shell && !closed ? 'Runs commands in the sandbox.' : closed ? `Off: ${why}.` : 'No shell: it reads and writes its own files only.'}
        </Can>
        <Can on label="Ditto memory">
          {closed ? 'Reads and recalls your memories. Saving is off, so nothing a stranger wrote can be planted as a memory. Type /ditto on in a chat to let that one conversation save; /ditto off stops it.' : 'Reads and saves, as in a project.'}
        </Can>
        <Can on={!closed && project.integrations.length > 0} label="Integrations">
          {closed ? `Off: ${why}.` : project.integrations.length ? project.integrations.join(', ') : 'None switched on for this bot.'}
        </Can>
        <p className="muted small">Never, for any bot: your Chrome and the apps on this PC, wallets, brokers and banks.</p>
      </Section>
      )}
    </>
  )
}

const few = <T,>(list: T[], n = 6) => ({ shown: list.slice(0, n), more: Math.max(0, list.length - n) })

export function ResourcesPanel({
  project,
  version,
  onClose,
  onOpenRepos,
  onOpenFiles,
  onOpenSettings,
  mail = null,
  discord = null,
  onOpenDiscord,
  telegram = null,
  onOpenTelegram,
  everyframe = null,
  onOpenEveryframe,
  bots = [],
  models = [],
  onOpenMail,
  onOpenBot,
  onOpenChat,
  runs = [],
  activeSessionId = null,
  onOpenRun,
  onBackToChat,
  onFresh,
}: {
  /** for a bot: the chats BitBull started by itself (scheduled runs, jobs from the Alpha Dog, Ditto syncs, Telegram) */
  runs?: Session[]
  activeSessionId?: string | null
  onOpenRun?: (id: string) => void
  /** back to the bot's one conversation, when a run is being looked at */
  onBackToChat?: () => void
  /** put the conversation away and start an empty one */
  onFresh?: () => void
  /** for a bot: its mailboxes and calendars, and what is waiting for the owner */
  mail?: MailState | null
  discord?: DiscordState | null
  onOpenDiscord?: () => void
  telegram?: TgAccountState | null
  onOpenTelegram?: () => void
  everyframe?: EveryframeState | null
  onOpenEveryframe?: () => void
  /** every bot, for the Alpha Dog's team */
  bots?: Project[]
  models?: Model[]
  onOpenMail?: () => void
  onOpenBot?: (p: Project) => void
  onOpenChat?: (p: Project) => void
  project: Project | null
  /** changes when a turn ends, so repos and uploads are read again */
  version: number
  onClose: () => void
  onOpenRepos: () => void
  onOpenFiles: () => void
  onOpenSettings: () => void
}) {
  const pid = project?.id ?? 'general'
  const scope = project?.id ?? null
  const bot = project?.bot ?? null
  // what a bot's turns are held to (bots.ts botLimits): sealed with a mailbox or calendar, and the Alpha Dog reaches nothing
  const botClosed = !!bot && ((bot.mail?.length ?? 0) > 0 || (bot.calendar?.length ?? 0) > 0 || (bot.discord?.length ?? 0) > 0 || (bot.telegram?.length ?? 0) > 0 || !!bot.chief)
  const botShell = !!bot && bot.shell && !botClosed
  const botWeb = !!bot && bot.web && !bot.chief && (bot.mail?.length ?? 0) === 0 && (bot.calendar?.length ?? 0) === 0
  const here = bot ? 'this bot' : project ? `this project` : 'the general workspace'
  const [links, setLinks] = useState<LinkedFolder[] | null>(null)
  const [helper, setHelper] = useState<{ links: HelperLink[]; caps: string[] } | null>(null)
  const [repos, setRepos] = useState<RepoInfo[]>([])
  const [uploads, setUploads] = useState<FileEntry[]>([])
  const [skills, setSkills] = useState<string[]>([])
  const [net, setNet] = useState<NetworkState | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null)
  const linking = useSyncExternalStore(linkProgress.subscribe, linkProgress.get)

  const loadLinks = () => {
    void api
      .links()
      .then((r) => setLinks(r.available ? r.links : []))
      .catch(() => setLinks([]))
    void helperStatus().then(setHelper)
  }
  useEffect(() => {
    loadLinks()
    void api
      .repos(pid)
      .then((r) => setRepos(r.repos))
      .catch(() => setRepos([]))
    void api
      .projectFiles(pid, 'uploads')
      .then((r) => setUploads(r.entries))
      .catch(() => setUploads([]))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pid, version])
  useEffect(() => {
    void api
      .skills()
      .then((r) => setSkills(r.skills.map((s) => s.name)))
      .catch(() => {})
    void api
      .network()
      .then(setNet)
      .catch(() => {})
  }, [])
  // a link in progress ends with BitBull seeing the folder: read the list again then
  useEffect(() => {
    if (linking === null) loadLinks()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linking])

  const key = scope ?? 'general'
  const mine = (links ?? []).filter((l) => l.projects?.includes(key))
  const elsewhere = (links ?? []).filter((l) => !l.projects?.includes(key))
  const info = (name: string) => helper?.links.find((h) => h.name === name)
  const canGrant = !!helper?.caps.includes('projects')
  const oldHelper = !!helper && helper.caps.includes('changes') && !canGrant

  const act = async (label: string, fn: () => Promise<{ ok: boolean; cancelled?: boolean; message?: string }>, done: string) => {
    setNote(null)
    setBusy(label)
    try {
      const r = await fn()
      if (r.ok) setNote({ ok: true, text: done })
      else if (!r.cancelled) setNote({ ok: false, text: r.message ?? 'That did not work.' })
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : String(e) })
    } finally {
      setBusy(null)
      loadLinks()
    }
  }
  const startLink = async () => {
    setNote(null)
    try {
      const r = await linkFolderFor(scope)
      if (r.ok) setNote({ ok: true, text: `Linked ${r.path ?? r.name}. Attach it to a message from the folder button, or just name it.` })
      else if (!r.cancelled) setNote({ ok: false, text: r.message ?? 'Linking failed.' })
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error ? e.message : String(e) })
    }
  }

  const up = few(uploads, 6)
  const sk = few(skills, 8)
  const approved = net?.approved ?? []
  const ap = few(approved, 6)

  return (
    <aside className="resources" aria-label="Resources">
      <div className="res-top">
        <b>Resources</b>
        <span className="muted small res-where">{project ? project.name : 'General workspace'}</span>
        <button className="icon-btn sm" onClick={onClose} title="Hide this panel" aria-label="Hide resources">
          <IconX size={14} />
        </button>
      </div>

      {bot && project && <BotResources project={project} mail={mail} discord={discord} onOpenDiscord={onOpenDiscord ?? (() => {})} telegram={telegram} onOpenTelegram={onOpenTelegram ?? (() => {})} everyframe={everyframe} onOpenEveryframe={onOpenEveryframe ?? (() => {})} bots={bots} models={models} onOpenMail={onOpenMail ?? (() => {})} onOpenBot={onOpenBot ?? (() => {})} onOpenChat={onOpenChat ?? (() => {})} />}

      {bot && (
        <Section title="Conversation">
          {runs.some((r) => r.id === activeSessionId) ? (
            <>
              <p className="muted small">You are looking at a run BitBull started by itself, not your conversation with {project?.name}.</p>
              <button className="btn sm res-add" onClick={onBackToChat}>
                Back to the conversation
              </button>
            </>
          ) : (
            <>
              <p className="muted small">One ongoing conversation with {project?.name}: it carries on where it left off, here and after a restart.</p>
              <button className="link small res-add" onClick={onFresh} title="The current conversation moves to the Archive. Files, schedules and memory stay.">
                Start it afresh
              </button>
            </>
          )}
          {runs.length > 0 && (
            <>
              <span className="muted small">Runs BitBull started (schedules, jobs from the Alpha Dog, Telegram):</span>
              {runs.slice(0, 8).map((r) => (
                <button type="button" key={r.id} className={`res-run ${r.id === activeSessionId ? 'on' : ''}`} onClick={() => onOpenRun?.(r.id)} title={`Open this run: ${r.title}`}>
                  <span className="res-run-title">{r.title}</span>
                  <span className="res-sub">{new Date(r.updated_at).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span>
                </button>
              ))}
              {runs.length > 8 && <p className="muted small">and {runs.length - 8} older</p>}
            </>
          )}
        </Section>
      )}

      <Section title="Linked folders" count={mine.length}>
        {links === null ? (
          <p className="muted small">Loading…</p>
        ) : (
          <>
            {mine.map((l) => {
              const h = info(l.name)
              // what this project may do here; another project using the same folder has its own
              const g = grantFor(h, scope)
              return (
                <div className="res-item" key={l.name}>
                  <div className="res-line">
                    <IconLock size={13} />
                    <b className="mono">{l.name}</b>
                    <button
                      className="link small res-x"
                      title={`Take ${l.name} out of ${here}. It stays linked on this PC (Settings → Folders removes it).`}
                      onClick={() => void api.setLinkProject(l.name, scope, false).then(loadLinks)}
                    >
                      ×
                    </button>
                  </div>
                  {h?.path && <div className="res-sub mono">{h.path}</div>}
                  <div className="res-pills">
                    {h?.mode === 'filtered' && (
                      <span className="pill" title="The agent reads a copy without .env files, keys and wallets. Changes are written to your real folder, then the copy is refreshed.">
                        secrets hidden
                      </span>
                    )}
                    {g?.write ? (
                      <span className="pill warn" title={`Changes the agent makes here from this ${project ? 'project' : 'workspace'} are written straight away, each shown with its diff and an Undo${g.since ? `. Allowed on ${g.since}` : ''}.`}>
                        changes allowed{g.delete ? ' · deleting too' : ''}
                      </span>
                    ) : (
                      <span className="pill ok">read-only</span>
                    )}
                  </div>
                  {onThisPc() && helper && (
                    <div className="res-actions">
                      {!g?.write && canGrant && !botClosed && (
                        <button
                          className="btn sm"
                          disabled={!!busy}
                          title={`A box on this PC asks you once. It is for ${here} only.`}
                          onClick={() => void act(`Answer the box that opened on this PC to allow changes in ${l.name}…`, () => grantFolder(l.name, 'write', scope, project?.name), `Changes allowed in ${l.name} for ${here}.`)}
                        >
                          Allow changes
                        </button>
                      )}
                      {g?.write && !g.delete && canGrant && (
                        <button
                          className="btn sm"
                          disabled={!!busy}
                          title="A second box on this PC: deleting files is its own permission"
                          onClick={() => void act(`Answer the box that opened on this PC to allow deleting in ${l.name}…`, () => grantFolder(l.name, 'delete', scope, project?.name), `Deleting allowed in ${l.name} for ${here}.`)}
                        >
                          Allow deleting
                        </button>
                      )}
                      {g?.write && (
                        <button
                          className="btn sm"
                          disabled={!!busy}
                          title="Back to read-only for this project. No question asked: it only makes BitBull able to do less."
                          onClick={() => void act(`Making ${l.name} read-only…`, () => revokeFolder(l.name, 'write', scope), `${l.name} is read-only again for ${here}.`)}
                        >
                          Make read-only
                        </button>
                      )}
                      {h?.mode === 'filtered' && (
                        <button className="icon-btn sm" disabled={!!busy} title={`Refresh ${l.name}: copy the folder again so the agent sees it as it is now`} aria-label={`Refresh ${l.name}`} onClick={() => void act(`Refreshing ${l.name}…`, () => refreshFolder(l.name), `Refreshed ${l.name}.`)}>
                          <IconRefresh size={13} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )
            })}
            {!mine.length && !linking && <p className="muted small">No folder from this {isMac ? 'Mac' : 'PC'} is linked for {here} yet.</p>}
            {linking && (
              <div className="res-item res-pending">
                <div className="res-line">
                  <span className="res-spin" aria-hidden="true" />
                  <b>Linking a folder…</b>
                </div>
                <div className="res-sub">{linking}</div>
              </div>
            )}
            {elsewhere.length > 0 && (
              <div className="res-else">
                <span className="muted small">Linked on this PC, not in {here}:</span>
                {elsewhere.map((l) => (
                  <button key={l.name} className="btn sm" title={`Let chats in ${here} use ${l.name}`} onClick={() => void api.setLinkProject(l.name, scope, true).then(loadLinks)}>
                    <IconPlus size={12} /> {l.name}
                  </button>
                ))}
              </div>
            )}
            {onThisPc() && helper ? (
              <button className="btn sm res-add" disabled={!!busy || !!linking} onClick={() => void startLink()}>
                <IconPlus size={13} /> Link a folder…
              </button>
            ) : (
              <p className="muted small">{onThisPc() ? 'The link helper on this PC is not answering, so folders can\'t be linked or changed right now. Open the BitBull app or run start.ps1.' : 'Open BitBull on the computer it runs on to link a folder.'}</p>
            )}
            {botClosed && mine.length > 0 && <p className="muted small">Read-only for this bot: {bot?.chief ? 'the Alpha Dog changes nothing itself' : 'a bot with mail, calendars, Discord or Telegram can\'t change a folder'}.</p>}
            {oldHelper && mine.length > 0 && <p className="small error">The link helper running on this PC is older than this BitBull, so changes can't be allowed yet. Press Start in the launcher (or run start.ps1) to replace it.</p>}
            {busy && <p className="small fm-busy">{busy}</p>}
            {note && <p className={`small ${note.ok ? 'muted' : 'error'}`}>{note.text}</p>}
          </>
        )}
      </Section>

      {(!bot || botShell) && <Section
        title="Repositories"
        count={repos.length}
        action={
          <button className="link small" onClick={onOpenRepos}>
            open
          </button>
        }
      >
        {repos.length ? (
          repos.map((r) => (
            <div className="res-item" key={r.path}>
              <div className="res-line">
                <IconBranch size={13} />
                <b>{r.name}</b>
                <span className="pill">{r.detached ? 'detached' : (r.branch ?? 'no commits')}</span>
                {r.behind > 0 && <span className="pill warn">↓{r.behind}</span>}
              </div>
              {r.remote && <div className="res-sub mono">{r.remote.replace(/^https:\/\/(www\.)?/, '')}</div>}
            </div>
          ))
        ) : (
          <p className="muted small">No clones in this workspace. Add one from Repositories.</p>
        )}
      </Section>}

      <Section
        title="Uploads"
        count={uploads.length}
        action={
          <button className="link small" onClick={onOpenFiles}>
            browse
          </button>
        }
      >
        {up.shown.length ? (
          <>
            {up.shown.map((e) => (
              <div className="res-line res-file" key={e.name}>
                {e.dir ? <IconFolder size={13} /> : <IconFile size={13} />}
                <span className="mono">{e.name}</span>
              </div>
            ))}
            {up.more > 0 && <p className="muted small">and {up.more} more</p>}
          </>
        ) : (
          <p className="muted small">Nothing uploaded here yet.</p>
        )}
      </Section>

      {!bot && <Section
        title="Integrations"
        count={project ? project.integrations.length : undefined}
        action={
          <button className="link small" onClick={onOpenSettings}>
            settings
          </button>
        }
      >
        {project ? (
          project.integrations.length ? (
            <div className="res-chips">
              {project.integrations.map((i) => (
                <span className="pill" key={i}>
                  {i}
                </span>
              ))}
            </div>
          ) : (
            <p className="muted small">None switched on for this project. Tick the ones it needs in the project's settings.</p>
          )
        ) : (
          <p className="muted small">None: integrations are switched on per project, and chats outside a project have none.</p>
        )}
        <p className="muted small">Your model providers (SayGM, AskLinus) and Ditto (memory, and Ditto Router's models when connected) are the only ones on everywhere.</p>
      </Section>}

      {(!bot || botShell) && <Section title="Skills" count={skills.length}>
        {sk.shown.length ? (
          <>
            <div className="res-chips">
              {sk.shown.map((s) => (
                <span className="pill" key={s}>
                  {s}
                </span>
              ))}
            </div>
            {sk.more > 0 && <p className="muted small">and {sk.more} more</p>}
          </>
        ) : (
          <p className="muted small">No skills installed.</p>
        )}
      </Section>}

      {(!bot || botWeb) && <Section
        title="Allowed web addresses"
        count={approved.length}
        action={
          <button className="link small" onClick={onOpenSettings}>
            settings
          </button>
        }
      >
        {ap.shown.length ? (
          <>
            {ap.shown.map((a) => (
              <div className="res-line res-file" key={`${a.scope}:${a.host}`}>
                <span className="mono">{a.scope === 'domain' ? `*.${a.host}` : a.host}</span>
              </div>
            ))}
            {ap.more > 0 && <p className="muted small">and {ap.more} more</p>}
          </>
        ) : (
          <p className="muted small">None beyond the built-in list{net ? ` (${net.allowlist.length} addresses)` : ''}.</p>
        )}
        <p className="muted small">These apply to every project{bot ? ' and bot' : ''}.</p>
      </Section>}
    </aside>
  )
}
