import { useEffect, useState } from 'react'
import { api, type BotDog, type BotMeta, type DiscordState, type EveryframeState, type ImportedBot, type IntegrationId, type IntegrationInfo, type TgAccountState, type MailState, type Model, type Project } from './api'
import { ModelSelect } from './Pound'
import { IconCheck, IconCopy, IconPlus, IconTrash, IconX } from './icons'
import { PROJECT_COLORS } from './ProjectDialog'
import hannibalFull from './assets/bots/hannibal.webp'
import hannibalHead from './assets/bots/hannibal-head.webp'
import faceFull from './assets/bots/face.webp'
import faceHead from './assets/bots/face-head.webp'
import murdochFull from './assets/bots/murdoch.webp'
import murdochHead from './assets/bots/murdoch-head.webp'
import tFull from './assets/bots/t.webp'
import tHead from './assets/bots/t-head.webp'
import gladiatorFull from './assets/bots/gladiator.webp'
import gladiatorHead from './assets/bots/gladiator-head.webp'
import labcoatFull from './assets/bots/labcoat.webp'
import labcoatHead from './assets/bots/labcoat-head.webp'
import presenterFull from './assets/bots/presenter.webp'
import presenterHead from './assets/bots/presenter-head.webp'
import pointerFull from './assets/bots/pointer.webp'
import pointerHead from './assets/bots/pointer-head.webp'
import phoneFull from './assets/bots/phone.webp'
import phoneHead from './assets/bots/phone-head.webp'
import foldedFull from './assets/bots/folded.webp'
import foldedHead from './assets/bots/folded-head.webp'
import suitFull from './assets/pound/alpha.webp'
import suitHead from './assets/pound/alpha-head.webp'
import hoodieFull from './assets/pound/coder.webp'
import hoodieHead from './assets/pound/coder-head.webp'
import judgeFull from './assets/pound/reviewer.webp'
import judgeHead from './assets/pound/reviewer-head.webp'
import hivisFull from './assets/pound/tester.webp'
import hivisHead from './assets/pound/tester-head.webp'
import sherlockFull from './assets/pound/researcher.webp'
import sherlockHead from './assets/pound/researcher-head.webp'

/**
 * Bots: the owner's standing agents, one job each. A bot is a project with a job title, a dog
 * and limits (server/src/bots.ts). The dog is the job's costume; ids match the server's list.
 */
export const BOT_DOGS: Array<{ id: BotDog; label: string; head: string; full: string }> = [
  { id: 'hannibal', label: 'Hannibal (leather jacket)', head: hannibalHead, full: hannibalFull },
  { id: 'face', label: 'Face (blue suit)', head: faceHead, full: faceFull },
  { id: 'murdoch', label: 'Murdoch (green jacket)', head: murdochHead, full: murdochFull },
  { id: 't', label: 'T (gold chains)', head: tHead, full: tFull },
  { id: 'gladiator', label: 'Gladiator', head: gladiatorHead, full: gladiatorFull },
  { id: 'labcoat', label: 'Lab coat', head: labcoatHead, full: labcoatFull },
  { id: 'presenter', label: 'Presenter', head: presenterHead, full: presenterFull },
  { id: 'pointer', label: 'Pointing', head: pointerHead, full: pointerFull },
  { id: 'phone', label: 'On the phone', head: phoneHead, full: phoneFull },
  { id: 'folded', label: 'Arms folded', head: foldedHead, full: foldedFull },
  { id: 'suit', label: 'Black suit', head: suitHead, full: suitFull },
  { id: 'hoodie', label: 'Blue hoodie', head: hoodieHead, full: hoodieFull },
  { id: 'judge', label: 'Judge', head: judgeHead, full: judgeFull },
  { id: 'hivis', label: 'Hi-vis jacket', head: hivisHead, full: hivisFull },
  { id: 'sherlock', label: 'Detective', head: sherlockHead, full: sherlockFull },
]
export const dogOf = (id?: BotDog | null) => BOT_DOGS.find((d) => d.id === id) ?? BOT_DOGS[0]

export type Mode = 'bitbull' | 'bots'

/** Top left: BitBull the coder and productivity agent on one side, the owner's bots on the other. */
export function ModeSwitch({ mode, onChange, bots }: { mode: Mode; onChange: (m: Mode) => void; bots: number }) {
  return (
    <div className="mode-switch" role="tablist" aria-label="BitBull or BitBull Bots">
      <button role="tab" aria-selected={mode === 'bitbull'} className={mode === 'bitbull' ? 'on' : ''} onClick={() => onChange('bitbull')} title="BitBull: the coder and productivity agent, with your projects and chats">
        BitBull
      </button>
      <button role="tab" aria-selected={mode === 'bots'} className={mode === 'bots' ? 'on' : ''} onClick={() => onChange('bots')} title={mode === 'bots' ? 'Your Personal Pound of BitBull Agents ready to serve. Press again for the whole roster' : 'Your Personal Pound of BitBull Agents ready to serve'}>
        BitBull Bots{bots > 0 && <span className="mode-count">{bots}</span>}
      </button>
    </div>
  )
}

/** What holds for every bot, whatever it is told. Shown where bots are made, so it is never a surprise. */
export function BotGuardrails() {
  return (
    <ul className="bot-rails">
      <li><IconCheck size={13} /> Runs in BitBull’s sandbox. Your Chrome, its extensions and the apps on your PC are not in it and can’t be reached from it.</li>
      <li><IconCheck size={13} /> Wallets, brokers and banks are blocked on the network. No bot can ask for them and nobody can approve them.</li>
      <li><IconCheck size={13} /> Browser profiles and trading or wallet apps’ folders can’t be linked or copied in.</li>
      <li><IconCheck size={13} /> Starts with no integrations, no GitHub token and no shell. You tick each one for each bot.</li>
      <li><IconCheck size={13} /> Prepares, never sends: anything that goes out, gets deleted or costs money waits for your yes.</li>
    </ul>
  )
}

function DogPicker({ value, onChange }: { value: BotDog; onChange: (d: BotDog) => void }) {
  return (
    <div className="dog-pick" role="radiogroup" aria-label="Which dog">
      {BOT_DOGS.map((d) => (
        <button type="button" key={d.id} role="radio" aria-checked={value === d.id} className={`dog-pick-one ${value === d.id ? 'on' : ''}`} onClick={() => onChange(d.id)} title={d.label}>
          <img src={d.head} width={44} height={44} alt={d.label} draggable={false} />
        </button>
      ))}
    </div>
  )
}

export function BotDialog({
  project,
  onClose,
  onSaved,
  onDeleted,
  mail,
  onOpenMail,
  discord,
  onOpenDiscord,
  telegram,
  onOpenTelegram,
  everyframe,
  onOpenEveryframe,
  models = [],
}: {
  /** EveryFrame Studio, when connected, to tick for this bot */
  everyframe?: EveryframeState | null
  onOpenEveryframe?: () => void
  /** Telegram chats being watched through the owner's account, to tick for this bot */
  telegram?: TgAccountState | null
  onOpenTelegram?: () => void
  /** Discord channels being watched, to tick for this bot */
  discord?: DiscordState | null
  onOpenDiscord?: () => void
  /** null = a new bot */
  project: Project | null
  onClose: () => void
  onSaved: (p: Project, isNew: boolean) => void
  onDeleted: (id: string) => void
  /** the mailboxes BitBull holds, to tick for this bot */
  mail?: MailState | null
  onOpenMail?: () => void
  /** the models on offer, for the bot's own model */
  models?: Model[]
}) {
  const [name, setName] = useState(project?.name ?? '')
  const [title, setTitle] = useState(project?.bot?.title ?? '')
  const [dog, setDog] = useState<BotDog | null>(project?.bot?.dog ?? null)
  const [description, setDescription] = useState(project?.description ?? '')
  const [instructions, setInstructions] = useState(project?.instructions ?? '')
  const [web, setWeb] = useState<boolean | null>(project?.bot ? project.bot.web : null)
  const [shell, setShell] = useState(project?.bot?.shell ?? false)
  const [botModel, setBotModel] = useState(project?.bot?.model ?? '')
  // left alone on a new bot = BitBull decides from the name (on for the Bittensor jobs)
  const [taostats, setTaostats] = useState<boolean | null>(project?.bot ? !!project.bot.taostats : null)
  const [boxes, setBoxes] = useState<string[]>(project?.bot?.mail ?? [])
  const [cals, setCals] = useState<string[]>(project?.bot?.calendar ?? [])
  // a mailbox or a calendar seals the bot: nothing else to reach out with
  const [chans, setChans] = useState<string[]>(project?.bot?.discord ?? [])
  // ...and so does a Discord channel: every line in it is a stranger's
  const [tgs, setTgs] = useState<string[]>(project?.bot?.telegram ?? [])
  const [efOn, setEfOn] = useState(project?.bot?.everyframe ?? false)
  const hasMail = boxes.length > 0 || cals.length > 0 || chans.length > 0 || tgs.length > 0
  // mail and calendars are private as well as written by strangers: with either, Taostats goes too
  const hasPrivate = boxes.length > 0 || cals.length > 0
  // what seals it, in words, so a greyed-out tick says why
  const sealedBy = [boxes.length ? 'mail' : '', cals.length ? 'a calendar' : '', chans.length ? 'Discord' : '', tgs.length ? 'Telegram' : ''].filter(Boolean).join(', ').replace(/, ([^,]*)$/, ' and $1')
  // connected services and memory: one window for everything about a bot
  const [ints, setInts] = useState<IntegrationId[]>(project?.integrations ?? [])
  const [dittoSync, setDittoSync] = useState(project?.dittoSync ?? false)
  const [available, setAvailable] = useState<IntegrationInfo[]>([])
  useEffect(() => {
    void api.integrations().then((r) => setAvailable(r.integrations)).catch(() => {})
  }, [])
  const chief = !!project?.bot?.chief
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const shown = dogOf(dog)
  const save = async () => {
    if (!name.trim()) return setError('Give the bot a name')
    setSaving(true)
    setError(null)
    try {
      // dog and web left alone on a new bot = BitBull's casting for that name
      const meta: Partial<BotMeta> = { title: title.trim(), model: botModel, shell: shell && !hasMail, mail: boxes, calendar: cals, discord: chans, telegram: tgs, everyframe: efOn && !hasPrivate, ...(hasPrivate ? { taostats: false } : taostats !== null ? { taostats } : {}), ...(dog ? { dog } : {}), ...(hasPrivate ? { web: false } : hasMail ? { web: web === true } : web !== null ? { web } : {}) }
      if (project) {
        await api.updateProject(project.id, { name: name.trim(), description, instructions, ...(chief ? {} : { integrations: hasMail ? [] : ints, dittoSync }) })
        const r = await api.setBot(project.id, meta)
        onSaved(r.project, false)
      } else {
        let r = await api.createBot({ name: name.trim(), description, instructions, color: PROJECT_COLORS[Math.floor(Math.random() * PROJECT_COLORS.length)], ...meta })
        // a new bot starts with nothing connected; what was ticked here is added straight after
        if ((ints.length && !hasMail) || dittoSync) r = await api.updateProject(r.project.id, { integrations: hasMail ? [] : ints, dittoSync })
        onSaved(r.project, true)
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not save')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal bot-modal" role="dialog" aria-label={project ? 'Bot settings' : 'New bot'}>
        <header className="modal-head">
          <h2>{project ? 'Bot settings' : 'New bot'}</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <form
          className="modal-body form"
          onSubmit={(e) => {
            e.preventDefault()
            void save()
          }}
        >
          <div className="bot-top">
            <img className="bot-full" src={shown.full} alt={shown.label} draggable={false} />
            <div className="bot-top-fields">
              <label>
                <span>Name</span>
                <input autoFocus value={name} maxLength={80} onChange={(e) => setName(e.target.value)} placeholder="Email Ops" />
              </label>
              <label>
                <span>Job title</span>
                <input value={title} maxLength={80} onChange={(e) => setTitle(e.target.value)} placeholder="What it is for, in a few words" />
              </label>
              <div className="field">
                <span>Dog{!dog && !project ? ' (BitBull picks one to suit the name unless you choose)' : ''}</span>
                <DogPicker value={shown.id} onChange={setDog} />
              </div>
            </div>
          </div>
          <div className="field">
            <span>Model</span>
            <ModelSelect models={models} value={botModel} onChange={setBotModel} none="BitBull’s default model" />
            <small className="muted">
              This bot’s own model: its new chats start on it, its schedules run on it, and so does any job the Alpha Dog hands it{chief ? ' (for the Alpha Dog itself: the model it plans and delegates on, here and on Telegram)' : ''}. Pick a stronger model for judgement-heavy jobs and a cheaper one for routine ones.
            </small>
          </div>
          <label>
            <span>Description</span>
            <input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What this bot looks after" />
          </label>
          <label>
            <span>Instructions</span>
            <textarea rows={6} value={instructions} onChange={(e) => setInstructions(e.target.value)} placeholder="Its job, how you like it done, what to report and when. BitBull’s rules for bots apply on top of whatever is written here." />
          </label>
          {chief && (
            <p className="pound-lede">
              The Alpha Dog is who you talk to first, here and on Telegram. It hands jobs to the other bots, can make new ones, and reads their reports. Because it reads everything they bring back, it has nothing of its own to reach out with: no web, no shell, no mailbox, no connected services. That can’t be changed.
            </p>
          )}
          <div className="field" hidden={chief}>
            <span>What it may use</span>
            {(mail?.accounts ?? []).map((a) => (
              <label key={a.id} className="int-row">
                <input type="checkbox" checked={boxes.includes(a.id)} onChange={() => setBoxes((b) => (b.includes(a.id) ? b.filter((x) => x !== a.id) : [...b, a.id]))} />
                <div>
                  <b>Mail: {a.label}</b>
                  <small>{a.address}. Read, and draft for your approval. It can’t send, delete, move or mark anything.</small>
                </div>
              </label>
            ))}
            {(mail?.accounts ?? []).filter((a) => a.calendar).map((a) => (
              <label key={`cal-${a.id}`} className="int-row">
                <input type="checkbox" checked={cals.includes(a.id)} onChange={() => setCals((b) => (b.includes(a.id) ? b.filter((x) => x !== a.id) : [...b, a.id]))} />
                <div>
                  <b>Calendar: {a.label}</b>
                  <small>Read it, and propose new events, moves and deletions. Nothing changes until you approve that one change.</small>
                </div>
              </label>
            ))}
            {onOpenMail && (
              <button type="button" className="link small bot-more" onClick={onOpenMail}>
                {mail?.accounts.length ? 'Manage mailboxes…' : 'Add a mailbox for bots to read…'}
              </button>
            )}
            {(discord?.channels ?? []).map((c) => (
              <label key={c.id} className="int-row">
                <input type="checkbox" checked={chans.includes(c.id)} onChange={() => setChans((b) => (b.includes(c.id) ? b.filter((x) => x !== c.id) : [...b, c.id]))} />
                <div>
                  <b>Discord: {c.whole ? `${c.guild} (whole server)` : `#${c.name}`}</b>
                  <small>{c.whole ? c.name : c.guild}{c.via === 'you' ? ', read as you' : ''}. Read only. It can’t post, reply, react or join anything.</small>
                </div>
              </label>
            ))}
            {onOpenDiscord && (
              <button type="button" className="link small bot-more" onClick={onOpenDiscord}>
                {discord?.channels.length ? 'Manage Discord channels…' : 'Watch Discord channels…'}
              </button>
            )}
            {(telegram?.chats ?? []).map((c) => (
              <label key={c.id} className="int-row">
                <input type="checkbox" checked={tgs.includes(c.id)} onChange={() => setTgs((b) => (b.includes(c.id) ? b.filter((x) => x !== c.id) : [...b, c.id]))} />
                <div>
                  <b>Telegram: {c.title}</b>
                  <small>Read only, through your account. It can’t send, reply, join or mark anything as read.</small>
                </div>
              </label>
            ))}
            {onOpenTelegram && (
              <button type="button" className="link small bot-more" onClick={onOpenTelegram}>
                {telegram?.chats.length ? 'Manage Telegram chats…' : 'Watch Telegram groups…'}
              </button>
            )}
            {hasMail && (
              <small className="pound-warn">
                Because this bot reads {sealedBy} (ticked above), a shell and connected services are switched off for it below. What it reads is written by strangers, so it is given no way to run or change anything. {hasPrivate ? 'The web and Taostats are off too, because mail and calendars are private.' : 'The web and Taostats stay available if you tick them: both only read. With the web, it can open sites already on BitBull’s allowlist but can’t ask you to approve new ones.'} Untick {sealedBy} to get the rest back.
              </small>
            )}
            <label className={`int-row ${hasPrivate ? 'off' : ''}`}>
              <input type="checkbox" disabled={hasPrivate} checked={!hasPrivate && (web ?? false)} onChange={(e) => setWeb(e.target.checked)} />
              <div>
                <b>The web</b>
                <small>Read pages and search, through BitBull’s allowlist. A site that isn’t on it still needs your approval; wallets, brokers and banks never get it.{web === null ? ' Left alone, BitBull decides from the bot’s name: on for research jobs, off for the rest.' : ''}</small>
              </div>
            </label>
            <label className={`int-row ${hasPrivate ? 'off' : ''}`}>
              <input type="checkbox" disabled={hasPrivate} checked={!hasPrivate && (taostats ?? false)} onChange={(e) => setTaostats(e.target.checked)} />
              <div>
                <b>Taostats</b>
                <small>Read Bittensor data (prices, subnets, validators, stake, accounts). BitBull makes the calls with the key from Settings → Integrations → Taostats; the bot never sees it and can only read.{taostats === null ? ' Left alone, it is on for Bittensor, Trading and Mining bots.' : ''}</small>
              </div>
            </label>
            <label className={`int-row ${hasPrivate || !everyframe?.connected ? 'off' : ''}`}>
              <input type="checkbox" disabled={hasPrivate || (!everyframe?.connected && !efOn)} checked={!hasPrivate && efOn} onChange={(e) => setEfOn(e.target.checked)} />
              <div>
                <b>EveryFrame Studio</b>
                <small>
                  AI video, image and speech generation (Bittensor SN117), paid from your Studio credits. It can look things up and get prices; anything that generates, uploads or changes waits for your yes.{' '}
                  {everyframe?.connected ? '' : 'Not connected yet: '}
                  {!everyframe?.connected && onOpenEveryframe && (
                    <button type="button" className="link small" onClick={onOpenEveryframe}>
                      connect EveryFrame
                    </button>
                  )}
                </small>
              </div>
            </label>
            <label className={`int-row ${hasMail ? 'off' : ''}`}>
              <input type="checkbox" disabled={hasMail} checked={!hasMail && shell} onChange={(e) => setShell(e.target.checked)} />
              <div>
                <b>A shell in the sandbox</b>
                <small>Run commands and scripts inside the sandbox. Most bots don’t need it; leave it off for any bot that reads mail or other people’s messages.</small>
              </div>
            </label>
          </div>
          <div className="field" hidden={chief}>
            <span>Connected services</span>
            <small className="muted">{hasMail ? `Off while this bot reads ${sealedBy}.` : 'All off until you tick them for this bot.'}</small>
            <div className="int-list">
              {available.map((i) => (
                <label key={i.id} className={`int-row ${i.configured && !hasMail ? '' : 'off'}`}>
                  <input type="checkbox" disabled={hasMail} checked={!hasMail && ints.includes(i.id)} onChange={() => setInts((cur) => (cur.includes(i.id) ? cur.filter((x) => x !== i.id) : [...cur, i.id]))} />
                  <div>
                    <b>{i.name}</b>
                    <small>{i.configured ? (i.hasMcp ? 'Set up · its tools are available when ticked' : 'Set up · off for this bot until ticked') : 'Not set up yet: see Settings → Integrations'}</small>
                  </div>
                </label>
              ))}
            </div>
          </div>
          <div className="field">
            <span>Memory (Ditto)</span>
            {hasMail || chief ? (
              <small className="muted">
                This bot can search and recall your Ditto memories. It can’t save to them, so nothing a stranger wrote can be planted as a memory. To let it save in one conversation, type <b>/ditto on</b> there (<b>/ditto off</b> stops it). “Sync to Ditto now” on the bot’s right-click menu still works, because you are the one starting it.
              </small>
            ) : (
              <label className="int-row">
                <input type="checkbox" checked={dittoSync} onChange={(e) => setDittoSync(e.target.checked)} />
                <div>
                  <b>Keep Ditto up to date</b>
                  <small>This bot reads and saves to Ditto like any chat. Ticked, it also treats Ditto as its record: it searches Ditto before answering and saves durable facts and decisions after every turn.</small>
                </div>
              </label>
            )}
          </div>
          <div className="field">
            <span>Always, for every bot</span>
            <BotGuardrails />
          </div>
          {error && <p className="error">{error}</p>}
          <div className="form-actions">
            {project && !chief && (
              <button
                type="button"
                className="btn danger"
                onClick={async () => {
                  if (!confirm(`Delete the bot “${project.name}”? Its chats move to Chats and its files stay on disk. Its schedules stop.`)) return
                  await api.deleteProject(project.id)
                  onDeleted(project.id)
                }}
              >
                <IconTrash size={14} /> Delete bot
              </button>
            )}
            <span className="grow" />
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            <button type="submit" className="btn primary" disabled={saving}>{saving ? 'Saving…' : project ? 'Save' : 'Create bot'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
function whenText(w: ImportedBot['routines'][number]['when']) {
  if (w.kind === 'interval') return w.everyMinutes % 60 === 0 ? `every ${w.everyMinutes / 60} h` : `every ${w.everyMinutes} min`
  if (w.kind === 'daily') return `${w.time} ${w.days.length === 7 ? 'every day' : w.days.map((d) => DAYS[d]).join(' ')}`
  return `when: ${w.text}`
}

/** Import from Grok Bot: copy a prompt into each bot there, paste what it answers here, read the preview, create. */
export function BotImportDialog({ onClose, onImported }: { onClose: () => void; onImported: (projects: Project[]) => void }) {
  const [prompt, setPrompt] = useState('')
  const [copied, setCopied] = useState(false)
  const [text, setText] = useState('')
  const [preview, setPreview] = useState<{ bots: ImportedBot[]; problems: string[] } | null>(null)
  const [keep, setKeep] = useState<Set<string>>(new Set())
  const [dogs, setDogs] = useState<Record<string, BotDog>>({})
  const [picking, setPicking] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'

  useEffect(() => {
    void api.botImportPrompt().then((r) => setPrompt(r.prompt)).catch(() => {})
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  const read = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await api.botImportPreview(text, tz)
      setPreview(r)
      setKeep(new Set(r.bots.map((b) => b.name)))
      setDogs(Object.fromEntries(r.bots.map((b) => [b.name, b.dog])))
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not read that')
    } finally {
      setBusy(false)
    }
  }
  const create = async () => {
    setBusy(true)
    setError(null)
    try {
      const r = await api.botImport(text, tz, [...keep], dogs)
      onImported(r.projects)
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not import')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal bot-modal" role="dialog" aria-label="Import from Grok Bot">
        <header className="modal-head">
          <h2>Import from Grok Bot</h2>
          <button className="icon-btn" onClick={onClose} aria-label="Close">
            <IconX />
          </button>
        </header>
        <div className="modal-body form">
          {!preview ? (
            <>
              <p className="pound-lede">
                Grok Bot has no export, so each bot writes itself out. Nothing is connected and nothing runs until you have read it here.
              </p>
              <div className="field">
                <span>1. Paste this into each of your bots</span>
                <div className="bot-prompt">
                  <pre>{prompt || 'Loading…'}</pre>
                  <button
                    type="button"
                    className="btn sm"
                    disabled={!prompt}
                    onClick={() => void navigator.clipboard.writeText(prompt).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1800)))}
                  >
                    <IconCopy size={13} /> {copied ? 'Copied' : 'Copy'}
                  </button>
                </div>
              </div>
              <label>
                <span>2. Paste what they answer (one after another is fine)</span>
                <textarea rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={'```bitbull-bot\n{ "name": "Email Ops", … }\n```'} spellCheck={false} />
              </label>
              <p className="muted small">Don’t paste passwords or keys. Anything that looks like one is cut out, and mail and other accounts are connected separately, never from here.</p>
            </>
          ) : (
            <>
              {preview.problems.map((p) => (
                <p key={p} className="error">{p}</p>
              ))}
              {preview.bots.length > 0 && (
                <p className="pound-lede">
                  Read what came across. Each bot arrives with no shell and no integrations, and its routines as schedules that are <b>switched off</b>: turn on the ones you want in Schedules.
                </p>
              )}
              <div className="bot-preview">
                {preview.bots.map((b) => {
                  const d = dogOf(dogs[b.name])
                  const on = keep.has(b.name)
                  return (
                    <div key={b.name} className={`bot-card ${on ? '' : 'out'}`}>
                      <div className="bot-card-head">
                        <input
                          type="checkbox"
                          checked={on}
                          aria-label={`Import ${b.name}`}
                          onChange={() => setKeep((k) => (k.has(b.name) ? new Set([...k].filter((x) => x !== b.name)) : new Set([...k, b.name])))}
                        />
                        <button type="button" className="bot-card-dog" title="Change the dog" onClick={() => setPicking(picking === b.name ? null : b.name)}>
                          <img src={d.head} width={46} height={46} alt={d.label} draggable={false} />
                        </button>
                        <div className="bot-card-who">
                          <b>{b.name}</b>
                          <small>{b.title || 'No job title'} · {b.web ? 'web on' : 'no web'} · no shell{b.exists ? ' · a bot or project of this name exists, so this one gets a number' : ''}</small>
                        </div>
                      </div>
                      {picking === b.name && <DogPicker value={d.id} onChange={(id) => (setDogs((m) => ({ ...m, [b.name]: id })), setPicking(null))} />}
                      {b.description && <p className="bot-card-text">{b.description}</p>}
                      <details>
                        <summary>Instructions ({b.instructions.length.toLocaleString()} characters){b.rules.length ? `, ${b.rules.length} rules` : ''}{b.skills.length ? `, ${b.skills.length} skills` : ''}</summary>
                        <pre className="bot-card-pre">{b.instructions || '(none)'}{b.rules.length ? `\n\nRules:\n${b.rules.map((r) => `- ${r}`).join('\n')}` : ''}{b.skills.length ? `\n\nSkills: ${b.skills.map((s) => s.name).join(', ')}` : ''}</pre>
                      </details>
                      {b.routines.length > 0 && (
                        <ul className="bot-card-list">
                          {b.routines.map((r, i) => (
                            <li key={i}>
                              <span className="pill">off</span> <b>{r.name}</b> <span className="muted">{whenText(r.when)}</span>
                              {r.note && <small className="pound-warn">{r.note}</small>}
                            </li>
                          ))}
                        </ul>
                      )}
                      {b.connectors.length > 0 && <p className="muted small">Was connected to {b.connectors.join(', ')}. None of these are connected here.</p>}
                      {b.notes.map((n) => (
                        <p key={n} className="pound-warn small">{n}</p>
                      ))}
                    </div>
                  )
                })}
              </div>
            </>
          )}
          {error && <p className="error">{error}</p>}
          <div className="form-actions">
            {preview && (
              <button type="button" className="btn" onClick={() => setPreview(null)}>Back</button>
            )}
            <span className="grow" />
            <button type="button" className="btn" onClick={onClose}>Cancel</button>
            {!preview ? (
              <button type="button" className="btn primary" disabled={busy || !text.trim()} onClick={() => void read()}>{busy ? 'Reading…' : 'Read it'}</button>
            ) : (
              <button type="button" className="btn primary" disabled={busy || !keep.size} onClick={() => void create()}>{busy ? 'Importing…' : `Import ${keep.size} bot${keep.size === 1 ? '' : 's'}`}</button>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}

/** The main area in Bots mode when no bot is open: the roster, and how to get one. */
export function BotsHome({ bots, onOpen, onNew, onImport, onEdit, onMail, drafts }: { bots: Project[]; onOpen: (p: Project) => void; onNew: () => void; onImport: () => void; onEdit: (p: Project) => void; onMail: () => void; drafts: number }) {
  return (
    <div className="bots-home">
      <div className="bots-home-head">
        <div>
          <h1>BitBull Bots</h1>
          <p className="muted">Your personal pound of BitBull agents, one job each. They work while BitBull is running on this PC.</p>
        </div>
        <span className="grow" />
        <button className="btn" onClick={onMail} title="Mailboxes for bots, and the drafts they have written for you">
          Mail and calendar{drafts > 0 && <span className="mail-badge">{drafts}</span>}
        </button>
        <button className="btn" onClick={onImport}>Import from Grok Bot</button>
        <button className="btn primary" onClick={onNew}><IconPlus size={15} /> New bot</button>
      </div>
      {(() => {
        const alpha = bots.find((p) => p.bot?.chief)
        if (!alpha) return null
        const d = dogOf(alpha.bot?.dog)
        return (
          <div className="bots-alpha" role="button" tabIndex={0} onClick={() => onOpen(alpha)} onKeyDown={(e) => e.key === 'Enter' && onOpen(alpha)}>
            <img src={d.full} alt="" draggable={false} />
            <div className="bots-alpha-text">
              <span className="bots-alpha-tag">Alpha Dog</span>
              <b>{alpha.name}</b>
              <small className="bots-tile-model" title="The model the Alpha Dog runs on">{alpha.bot?.model || 'default model'}</small>
              <small>Start here. Tell it what you need: it hands the job to the right bot, can make a new one, and will walk you through bringing yours across from Grok Bot. It is also who answers on Telegram.</small>
            </div>
            <span className="bots-alpha-actions">
              <button className="btn primary" onClick={(e) => (e.stopPropagation(), onOpen(alpha))}>Talk to the Alpha Dog</button>
              <button className="link small" onClick={(e) => (e.stopPropagation(), onEdit(alpha))}>Settings</button>
            </span>
          </div>
        )
      })()}
      {bots.filter((p) => !p.bot?.chief).length ? (
        <div className="bots-grid">
          {bots.filter((p) => !p.bot?.chief).map((p) => {
            const d = dogOf(p.bot?.dog)
            return (
              <div key={p.id} className="bots-tile" role="button" tabIndex={0} onClick={() => onOpen(p)} onKeyDown={(e) => e.key === 'Enter' && onOpen(p)}>
                <img src={d.full} alt="" draggable={false} />
                <div className="bots-tile-text">
                  <b>{p.name}</b>
                  <small>{p.bot?.title && p.bot.title !== p.name ? p.bot.title : p.description || 'No job title yet'}</small>
                  <small className="bots-tile-model" title="The model this bot runs on">{p.bot?.model || 'default model'}</small>
                  <span className="bots-tile-tags">
                    {!!p.bot?.mail.length && <span className="pill ok">mail</span>}
                    {!!p.bot?.calendar?.length && <span className="pill ok">calendar</span>}
                    {p.bot?.taostats && <span className="pill ok">Taostats</span>}
                    {!!p.bot?.discord?.length && <span className="pill ok">Discord</span>}
                    {!!p.bot?.telegram?.length && <span className="pill ok">Telegram</span>}
                    {p.bot?.everyframe && <span className="pill ok">EveryFrame</span>}
                    <span className={`pill ${p.bot?.web ? '' : 'muted-pill'}`}>{p.bot?.web ? 'web' : 'no web'}</span>
                    <span className={`pill ${p.bot?.shell ? 'bad' : 'muted-pill'}`}>{p.bot?.shell ? 'shell' : 'no shell'}</span>
                    <button className="link small bots-tile-edit" onClick={(e) => (e.stopPropagation(), onEdit(p))}>Settings</button>
                  </span>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="bots-empty">
          <img src={dogOf('folded').full} alt="" draggable={false} />
          <div>
            <b>No other bots yet</b>
            <p className="muted">Bring yours across from Grok Bot, make one from scratch, or ask the Alpha Dog to make one.</p>
          </div>
        </div>
      )}
      <div className="bots-rails">
        <h3>What holds for every bot</h3>
        <BotGuardrails />
      </div>
    </div>
  )
}
