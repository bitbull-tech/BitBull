import { viaSuffix } from './ModelPicker'
import { isValidElement, useEffect, useRef, useState, type ReactNode } from 'react'
import { POUND_ROLES, PoundStrip } from './Pound'
import { HoundFindings, houndProject, parseHoundBlock } from './HoundFindings'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { ReplyFiles } from './ReplyFiles'
import { captureFiles, WindowShare } from './screen'
import { api, type OutputFile, type AgentEvent, type AppConfig, type EngineId, type Message, type Model, type ModelProbe, type Project, type Session, type ToolCall, type Uploaded } from './api'
import { IconBrain, IconCheck, IconClip, IconCopy, IconFile, IconFolder, IconHeadset, IconLock, IconMic, IconMonitor, IconPlan, IconSend, IconShare, IconSpeaker, IconSpeakerOff, IconStop, IconTool, IconX } from './icons'
import { useSpeaking, useVoice } from './voice/useVoice'
import { speaker } from './voice/speaker'
import { chunk, speakable } from './voice/text'
import { ModelDog } from './dogs'
import { ModelAdvisor } from './ModelAdvisor'
import { filterItems, fromDrop, fromInput, hasFolder, uploadItems, type UploadItem } from './uploads'
import { reportLocal } from './activity'
import { FolderMenu } from './FolderMenu'
import { BrandMark } from './BrandMark'
import { getBrand } from './brand'
import mascot from './assets/bitbull-arms-folded.webp'
import { dogOf } from './Bots'
import { startersFor } from './botStarters'

/** Long text pasted into the composer is sent as this attachment (server/src/pasted.ts). */
const PASTED_NAME = 'pasted-text.txt'
const isPastedFile = (f: File) => f.name === PASTED_NAME && f.type === 'text/plain'
/** how many characters each pasted attachment holds (a File only knows its bytes) */
const pastedChars = new WeakMap<File, number>()
const isPastedPath = (p: string) => /^uploads\/[^/]+\/pasted-text(-\d+)?\.txt$/.test(p)
/** Long enough to bury the conversation: about a screenful of text. */
const isLongPaste = (text: string) => text.length > 2500 || text.split('\n').length > 50

const SHORTCUT = /Mac|iPhone|iPad/.test(navigator.platform) ? '⌘⇧Space' : 'Ctrl+Shift+Space'
const VOICE_HINT: Record<string, string> = {
  listening: 'Listening… just talk',
  hearing: 'Hearing you…',
  transcribing: 'Writing it down…',
  recording: 'Listening…',
  off: 'Hands-free',
}

const greeting = () => {
  const h = new Date().getHours()
  // the small hours are still someone's evening: a greeting, never a goodbye
  return h >= 5 && h < 12 ? 'good morning' : h >= 12 && h < 18 ? 'good afternoon' : 'good evening'
}

interface ViewMessage {
  id: string
  role: 'user' | 'assistant'
  content: string
  thinking?: string
  model?: string | null
  tools: ToolCall[]
  attachments?: string[]
  usage?: { inputTokens?: number; outputTokens?: number; costUsd?: number }
  error?: string
  streaming?: boolean
  plan?: boolean
  /** when the reply was saved (server time); none while it is still streaming */
  at?: number
}

function toView(m: Message): ViewMessage {
  let tools: ToolCall[] = []
  let attachments: string[] | undefined
  if (m.tools_json) {
    try {
      const parsed = JSON.parse(m.tools_json)
      if (Array.isArray(parsed)) tools = parsed.map((t: ToolCall) => ({ ...t, done: true }))
      else if (parsed && Array.isArray(parsed.attachments)) attachments = parsed.attachments
    } catch {
      /* ignore bad rows */
    }
  }
  let usage
  try {
    usage = m.usage_json ? JSON.parse(m.usage_json) : undefined
  } catch {
    usage = undefined
  }
  return { id: m.id, role: m.role, content: m.content, model: m.model, tools, attachments, usage, at: m.created_at }
}

/**
 * A link in a reply. One address is BitBull's own: #bitbull-mail opens the Mail window (a bot that
 * is asked to connect a mailbox can hand over that button; it can't take a password in the chat).
 */
function MdLink({ href, children }: { href?: string; children?: React.ReactNode }) {
  if (href === '#bitbull-mail')
    return (
      <button type="button" className="btn sm md-action" onClick={() => window.dispatchEvent(new CustomEvent('bitbull:open-mail'))}>
        {children}
      </button>
    )
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
    </a>
  )
}

const PROJECT_SUGGESTIONS = [
  { title: 'Map a subnet', text: 'Pick a Bittensor subnet with me, then pull its current state from Taostats (registration, emissions, validators, miners) and summarise what it would take to build on it.' },
  { title: 'Build an agent team', text: 'Help me build a small team of AI agents for real work in this project: ask me a few questions first, recommend one use case, then design the roles, workflow and checks.' },
  { title: 'Set up a codebase', text: 'Clone a repository into this project and onboard it: map the code, run the build and tests, and write AGENTS.md. Ask me for the URL.' },
  { title: 'Catch me up', text: 'Catch me up on this project from memory and from the files in the workspace: where it stands and what is still open.' },
]

const SUGGESTIONS = [
  { title: 'Catch me up', text: 'Catch me up on my most recent projects from memory: where each one stands and what is still open.' },
  { title: 'Plan my day', text: 'Help me plan today. Ask me what is on my plate, then turn it into a prioritised schedule.' },
  { title: 'Build an agent team', text: 'Help me build a small team of AI agents for real work: ask me a few questions first, recommend one use case, then design the roles, workflow and checks.' },
  { title: 'Remember something', text: 'Remember this for future chats: ' },
]

export function Chat({
  session,
  project,
  cfg,
  model,
  modelInfo,
  guard,
  onCreate,
  onTurnDone,
  onPickModel,
  models,
  onOpenChat,
  onOpenPound,
}: {
  session: Session | null
  project: Project | null
  cfg: AppConfig
  model: string
  modelInfo?: Model
  guard: <T>(p: Promise<T>) => Promise<T | undefined>
  onCreate: (engine: EngineId) => Promise<Session | undefined>
  onTurnDone: () => void
  /** "Use this model" from the home screen's advisor */
  onPickModel?: (id: string) => void
  /** every model on offer, for "try again on another model" */
  models?: Model[]
  /** open another chat by id (a BitBull Pound dog's) */
  onOpenChat?: (sessionId: string) => void
  /** open this project's BitBull Pound */
  onOpenPound?: () => void
}) {
  houndProject.id = project?.id ?? 'general'
  const [msgs, setMsgs] = useState<ViewMessage[]>([])
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [engine, setEngine] = useState<EngineId>(session?.engine ?? cfg.defaultEngine)
  const [pending, setPending] = useState<File[]>([])
  const [dragging, setDragging] = useState(false)
  const [notice, setNotice] = useState<string | null>(null)
  const [plan, setPlan] = useState(false)
  // "Show BitBull a window": while shared, each message carries a fresh picture of it (screen.ts)
  const [share, setShare] = useState<WindowShare | null>(null)
  const shareRef = useRef<WindowShare | null>(null)
  shareRef.current = share
  const stopShare = () => {
    shareRef.current?.stop()
    setShare(null)
  }
  const showWindow = async () => {
    try {
      let s = shareRef.current
      if (!s?.active) {
        s = await WindowShare.start()
        s.onEnd = () => setShare(null)
        setShare(s)
      }
      addFiles([await s.frame()])
      taRef.current?.focus()
    } catch (e) {
      // closing the picker is not an error worth showing
      if (!(e instanceof DOMException && e.name === 'NotAllowedError')) setNotice(e instanceof Error ? e.message : String(e))
    }
  }
  useEffect(() => () => shareRef.current?.stop(), [])
  // files the agent made or changed in this chat, shown under the reply that made them
  const [outputs, setOutputs] = useState<{ projectId: string; files: OutputFile[]; host: string | null } | null>(null)
  const loadOutputs = (id: string | undefined) => {
    if (!id) return setOutputs(null)
    void api.outputs(id).then(
      (r) => sessionRef.current?.id === id && setOutputs(r),
      () => {},
    )
  }
  // Folders dropped on the chat are uploaded right away; their paths go with the next message
  const [folders, setFolders] = useState<string[]>([])
  const scrollRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)
  const fileRef = useRef<HTMLInputElement>(null)
  const folderRef = useRef<HTMLInputElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  // When the first message of a draft creates a session, keep the local stream going
  const createdHere = useRef<string | null>(null)
  const sessionRef = useRef(session)
  sessionRef.current = session
  // The turn we are currently reading, so re-rendering doesn't attach to it twice
  const followingRef = useRef<string | null>(null)

  useEffect(() => {
    if (!session) {
      setMsgs([])
      setBusy(false)
      setOutputs(null)
      return
    }
    loadOutputs(session.id)
    setEngine(session.engine)
    if (createdHere.current === session.id) return
    void guard(api.session(session.id)).then((r) => {
      if (!r) return
      setMsgs(r.messages.map(toView))
      setBusy(r.running)
      // A turn left running (tab closed, phone asleep, laptop lid shut) is still going on
      // the server: join it and replay everything it produced while we were away.
      if (r.running && r.turnId && followingRef.current !== r.turnId) void resume(session.id, r.turnId)
    })
  }, [session, guard])

  // Follow the stream only while the user is at the bottom
  useEffect(() => {
    const el = scrollRef.current
    if (el && stickRef.current) el.scrollTop = el.scrollHeight
  }, [msgs])

  useEffect(() => {
    taRef.current?.focus()
  }, [session?.id])

  // Text sent from the activity log or a highlighted passage lands here for the user to finish
  useEffect(() => {
    const onCompose = (e: Event) => {
      const text = (e as CustomEvent<string>).detail
      setInput((cur) => (cur.trim() ? `${cur.trimEnd()}\n\n${text}` : text))
      setTimeout(() => {
        const ta = taRef.current
        if (!ta) return
        ta.focus()
        ta.selectionStart = ta.selectionEnd = ta.value.length
        ta.scrollTop = ta.scrollHeight
      }, 0)
    }
    window.addEventListener('bitbull:compose', onCompose)
    // A turn the server started in this chat on its own (a QA Hound verdict): join it
    const onTurn = (e: Event) => {
      const d = (e as CustomEvent<{ sessionId: string; turnId: string }>).detail
      const cur = sessionRef.current
      if (d && cur && d.sessionId === cur.id && followingRef.current !== d.turnId) {
        void guard(api.session(cur.id)).then((r) => {
          if (!r) return
          setMsgs(r.messages.map(toView))
          void resume(cur.id, d.turnId)
        })
      }
    }
    window.addEventListener('bitbull:turn-started', onTurn)
    return () => {
      window.removeEventListener('bitbull:compose', onCompose)
      window.removeEventListener('bitbull:turn-started', onTurn)
    }
  }, [])

  // Pages sent from the BitBull browser extension land in the chat that is open (captures.ts)
  useEffect(() => {
    let stopped = false
    const poll = async () => {
      if (document.visibilityState !== 'visible') return
      const r = await api.nextCapture().catch(() => null)
      const c = r?.capture
      if (!c || stopped) return
      addFiles(captureFiles(c))
      setInput((cur) => (cur.trim() ? cur : `Review this page: ${c.title || c.url} (${c.url})`))
      setNotice(`Page from the browser attached: ${c.title || c.url}`)
      taRef.current?.focus()
    }
    const t = setInterval(() => void poll(), 3000)
    return () => {
      stopped = true
      clearInterval(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const patchLast = (fn: (m: ViewMessage) => ViewMessage) =>
    setMsgs((all) => (all.length ? [...all.slice(0, -1), fn(all[all.length - 1])] : all))

  const onEvent = (ev: AgentEvent) => {
    switch (ev.type) {
      case 'text':
        voice.onText(ev.delta)
        return patchLast((m) => ({ ...m, content: m.content + ev.delta }))
      case 'thinking':
        return patchLast((m) => ({ ...m, thinking: (m.thinking ?? '') + ev.delta }))
      case 'tool_start':
        return patchLast((m) => ({ ...m, tools: [...m.tools, { id: ev.id, name: ev.name, input: ev.input, parent: ev.parent }] }))
      case 'tool_end':
        return patchLast((m) => ({
          ...m,
          tools: m.tools.map((t) => (t.id === ev.id ? { ...t, output: ev.output, isError: ev.isError, done: true } : t)),
        }))
      case 'error':
        // a retry notice: it is in the Activity log as a warning; the reply itself has not failed
        if (ev.transient) return
        return patchLast((m) => ({ ...m, error: (m.error ? m.error + '\n' : '') + ev.message }))
      case 'done':
        return patchLast((m) => ({ ...m, usage: ev.usage, streaming: false, id: ev.messageId ?? m.id }))
    }
  }

  /** Join a turn that is already running and replay it from the start. */
  const resume = async (sessionId: string, turnId: string) => {
    followingRef.current = turnId
    setBusy(true)
    // The user's message is already in history; the reply is only saved when the turn ends.
    setMsgs((all) => [...all, { id: `a-${turnId}`, role: 'assistant', content: '', tools: [], model, streaming: true }])
    try {
      await guard(api.followUntilDone(sessionId, turnId, 0, onEvent))
    } finally {
      if (followingRef.current === turnId) followingRef.current = null
      patchLast((m) => ({ ...m, streaming: false }))
      setBusy(false)
      loadOutputs(sessionRef.current?.id)
      onTurnDone()
    }
  }

  // a pasted attachment being read: one waiting to be sent (its File) or one already sent (its path)
  const [pastedView, setPastedView] = useState<{ name: string; text: string | null; pendingIndex?: number } | null>(null)
  const openPending = (f: File, i: number) => {
    setPastedView({ name: f.name, text: null, pendingIndex: i })
    void f.text().then((text) => setPastedView((v) => (v && v.pendingIndex === i ? { ...v, text } : v)))
  }
  const openSent = (path: string) => {
    if (!session) return
    const name = path.split('/').pop() ?? path
    setPastedView({ name, text: null })
    void api.pastedText(session.id, path).then(
      (r) => setPastedView((v) => (v && v.name === name ? { ...v, text: r.text } : v)),
      () => setPastedView((v) => (v && v.name === name ? { ...v, text: 'This pasted text is no longer available.' } : v)),
    )
  }

  const addFiles = (list: FileList | File[] | null) => {
    if (!list) return
    const arr = Array.from(list)
    const tooBig = arr.find((f) => f.size > 25 * 1024 * 1024)
    if (tooBig) setNotice(`${tooBig.name} is over 25 MB`)
    setPending((p) => [...p, ...arr.filter((f) => f.size <= 25 * 1024 * 1024)].slice(0, 20))
  }

  // Folders (dropped or picked): upload now into uploads/, keeping structure, then attach the folder paths
  const addFolder = async (items: UploadItem[], tops: string[]) => {
    const keep = filterItems(items, true)
    if (!keep.length) return setNotice('That folder has nothing to upload (only dependency/build folders or system files).')
    const names = tops.join(', ')
    setNotice(`Uploading ${keep.length} files from ${names}…`)
    try {
      await uploadItems(project?.id ?? 'general', keep, {
        target: 'uploads',
        onProgress: (d, t) => setNotice(`Uploading ${d}/${t} files from ${names}…`),
      })
      setFolders((f) => [...f, ...tops.map((t) => `uploads/${t}`).filter((t) => !f.includes(t))])
      setNotice(`Added ${keep.length} files from ${names} (dependency/build folders skipped). Use the Files button for more options.`)
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Upload failed')
    }
  }

  const send = async (override?: string, opts?: { voice?: boolean; model?: string; attachments?: string[] }) => {
    const text = (override ?? input).trim()
    if (!text || busy) return
    // a retry runs the same request again, on this model or another one
    const useModel = opts?.model ?? model
    const retry = opts?.attachments !== undefined
    setNotice(null)
    let s = session
    if (!s) {
      s = (await onCreate(engine)) ?? null
      if (!s) return
      createdHere.current = s.id
    }
    // "/ditto", "/ditto on", "/ditto off": your own switch for whether this conversation may save to Ditto.
    // It goes to BitBull, not to the model, and the answer is shown here.
    const ditto = /^\/ditto(?:\s+(on|off|status))?\s*$/i.exec(text)
    if (ditto && override === undefined) {
      setInput('')
      try {
        setNotice((await api.sessionDitto(s.id, (ditto[1]?.toLowerCase() as 'on' | 'off' | 'status' | undefined) ?? 'status')).text)
      } catch (e) {
        setNotice(e instanceof Error ? e.message : String(e))
      }
      return
    }
    setBusy(true)
    let uploaded: Uploaded[] = []
    // a window is being shown: this message carries a picture of it as it is now
    const toSend = retry ? [] : [...pending]
    if (!retry && shareRef.current?.active && !pending.some((f) => f.type === 'image/png' && Date.now() - f.lastModified < 5000)) {
      const frame = await shareRef.current.frame().catch(() => null)
      if (frame) toSend.push(frame)
    }
    if (toSend.length) {
      try {
        uploaded = (await api.upload(s.id, toSend)) ?? []
      } catch (e) {
        setNotice(e instanceof Error ? e.message : 'Upload failed')
        setBusy(false)
        return
      }
    }
    if (!retry) {
      setInput('')
      setPending([])
    }
    stickRef.current = true
    const paths = retry ? opts!.attachments! : [...uploaded.map((u) => u.path), ...folders]
    if (!retry) setFolders([])
    setMsgs((all) => [
      ...all,
      { id: `u-${Date.now()}`, role: 'user', content: text, tools: [], attachments: paths },
      { id: `a-${Date.now()}`, role: 'assistant', content: '', tools: [], model: useModel, streaming: true, plan },
    ])
    voice.beginTurn(!!opts?.voice)
    try {
      await guard(api.run(s.id, { message: text, model: useModel, attachments: paths, plan }, onEvent, {
        onTurn: (turnId) => (followingRef.current = turnId),
      }))
    } finally {
      followingRef.current = null
      voice.endTurn()
      patchLast((m) => ({ ...m, streaming: false }))
      setBusy(false)
      loadOutputs(sessionRef.current?.id)
      onTurnDone()
    }
  }

  const voice = useVoice({ busy, send: (text, o) => send(text, o), setInput })
  // a voice problem (no microphone, nothing heard, transcription failed) shows where other notices do
  useEffect(() => {
    if (voice.error) setNotice(voice.error), voice.clearError()
  }, [voice.error])

  // which reply made which files: the first saved reply at or after the turn started; anything
  // newer than every saved reply belongs to the latest one (just finished, not reloaded yet)
  const filesByMsg = (() => {
    const m = new Map<string, OutputFile[]>()
    if (!outputs?.files.length) return m
    const replies = msgs.filter((x) => x.role === 'assistant' && !x.streaming)
    for (const f of outputs.files) {
      if (isPastedPath(f.path)) continue // what you pasted is your attachment, not a file the reply made
      const r = replies.find((x) => x.at !== undefined && x.at >= f.turn.start) ?? replies[replies.length - 1]
      if (r) m.set(r.id, [...(m.get(r.id) ?? []), f])
    }
    return m
  })()

  const empty = msgs.length === 0

  return (
    <div
      className={`chat ${dragging ? 'dragging' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault()
          setDragging(true)
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setDragging(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDragging(false)
        if (!hasFolder(e.dataTransfer)) return addFiles(e.dataTransfer.files)
        void fromDrop(e.dataTransfer).then(({ items, folders: tops }) => addFolder(items, tops))
      }}
    >
      <div
        className="scroll"
        ref={scrollRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
        }}
      >
        {empty ? (
          <div className="hero">
            {project?.bot ? (
              // a bot's own dog stands beside its name
              <div className="hero-intro">
                <img className="hero-mascot" src={dogOf(project.bot.dog).full} alt="" draggable={false} />
                <div className="hero-copy">
                  <p className="hero-greet">{project.bot.chief ? 'Alpha Dog' : project.bot.title && project.bot.title !== project.name ? project.bot.title : 'BitBull Bot'}</p>
                  <h1>{project.name}</h1>
                  <p>{project.description || 'Tell it what you need. It works within what you have ticked for it.'}</p>
                </div>
              </div>
            ) : project ? (
              <>
                <div className={`hero-mark pc-${project.color}`}>{project.name.slice(0, 2).toUpperCase()}</div>
                <h1>{project.name}</h1>
                <p>{project.description || 'Chats, files and instructions for this project live together. Attach photos, film and documents to get started.'}</p>
              </>
            ) : (
              // BitBull himself stands beside the welcome; a white-labelled install with its own logo keeps its mark instead
              <div className={`hero-intro ${getBrand().logo ? 'branded' : ''}`}>
                {getBrand().logo ? <BrandMark className="hero-mark" /> : <img className="hero-mascot" src={mascot} alt="" draggable={false} />}
                <div className="hero-copy">
                  <p className="hero-greet">{greeting()}.</p>
                  <h1>What are we working on?</h1>
                  <p>
                    {cfg.providers?.main === 'asklinus'
                      ? 'AskLinus picks the right model for each request, in one conversation.'
                      : cfg.providers?.asklinus
                        ? 'Any SayGM model, or AskLinus to pick for you, in one conversation.'
                        : 'Any SayGM model, one conversation.'}{' '}
                    Memory lives in Ditto, so context follows you from model to model.
                  </p>
                </div>
              </div>
            )}
            {/* the advisor chooses from SayGM's catalogue and prices: nothing to advise on when AskLinus alone picks the model */}
            {onPickModel && cfg.providers?.saygm !== false && <ModelAdvisor current={model} onUse={onPickModel} />}
            <div className="suggest-label">Try a starting point</div>
            <div className="suggest">
              {project && onOpenPound && (
                <button className="suggest-card pound-card" onClick={onOpenPound}>
                  <b>
                    <img src={POUND_ROLES[0].head} width={22} height={22} alt="" draggable={false} /> Call the BitBull Pound
                  </b>
                  <span>Give each job in this project its own model: one dog plans and hands out the work, others code, review, test and research.</span>
                </button>
              )}
              {(project?.bot ? startersFor(project) : project ? PROJECT_SUGGESTIONS : SUGGESTIONS).map((s) => (
                <button
                  key={s.title}
                  className="suggest-card"
                  onClick={() => {
                    if (s.text.endsWith(': ')) {
                      setInput(s.text)
                      taRef.current?.focus()
                    } else void send(s.text)
                  }}
                >
                  <b>{s.title}</b>
                  <span>{s.text}</span>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="thread">
            {msgs.map((m, i) => (
              <MessageView
                key={m.id}
                m={m}
                sessionId={session?.id}
                prompt={m.role === 'assistant' ? prevUserMsg(msgs, i) : undefined}
                files={filesByMsg.get(m.id)}
                filesAt={outputs}
                onOpenPasted={openSent}
                models={models}
                onRetry={
                  // the last reply only, and not while something is running
                  m.role === 'assistant' && i === msgs.length - 1 && !busy && prevUserMsg(msgs, i)
                    ? (id) => {
                        const q = prevUserMsg(msgs, i)!
                        if (id && id !== model) onPickModel?.(id)
                        void send(q.content, { model: id ?? m.model ?? model, attachments: q.attachments ?? [] })
                      }
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </div>

      <div className="composer-wrap">
        {session && project && <PoundStrip sessionId={session.id} busy={busy} onOpen={onOpenChat} />}
        {notice && (
          <div className="notice">
            {notice}
            <button className="icon-btn sm" onClick={() => setNotice(null)} aria-label="Dismiss">
              <IconX size={14} />
            </button>
          </div>
        )}
        <form
          className="composer"
          onSubmit={(e) => {
            e.preventDefault()
            void send()
          }}
        >
          {(pending.length > 0 || folders.length > 0 || share) && (
            <div className="chips">
              {share && (
                <span className="chip sharing" title="Each message you send includes a fresh picture of this window. Stop sharing to end it.">
                  <IconMonitor size={13} /> Showing: {share.label}
                  <button type="button" onClick={stopShare} aria-label="Stop showing the window">
                    <IconX size={12} />
                  </button>
                </span>
              )}
              {folders.map((f) => (
                <span className={`chip ${f.startsWith('links/') ? 'linked' : ''}`} key={f} title={f.startsWith('links/') ? 'Your linked folder. The agent reads it; changes are written by this PC only where you have allowed them' : 'A copy, uploaded to the workspace'}>
                  {f.startsWith('links/') ? <IconLock size={13} /> : <IconFolder size={13} />} {f.startsWith('links/') ? `${f.slice(6)} (linked)` : f}
                  <button type="button" onClick={() => setFolders((x) => x.filter((y) => y !== f))} aria-label={`Remove ${f}`}>
                    <IconX size={12} />
                  </button>
                </span>
              ))}
              {pending.map((f, i) => (
                <span className={`chip ${isPastedFile(f) ? 'pasted' : ''}`} key={`${f.name}-${i}`}>
                  {isPastedFile(f) ? (
                    <button type="button" className="chip-open" title="Read what you pasted, or put it back into the message" onClick={() => openPending(f, i)}>
                      <IconFile size={13} /> Pasted text · {(pastedChars.get(f) ?? f.size).toLocaleString()} characters
                    </button>
                  ) : (
                    <>
                      <IconFile size={13} /> {f.name}
                    </>
                  )}
                  <button type="button" onClick={() => setPending((p) => p.filter((_, j) => j !== i))} aria-label={`Remove ${f.name}`}>
                    <IconX size={12} />
                  </button>
                </span>
              ))}
            </div>
          )}
          <textarea
            ref={taRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onPaste={(e) => {
              if (e.clipboardData.files.length) {
                e.preventDefault()
                addFiles(e.clipboardData.files)
                return
              }
              // a long paste becomes an attachment, so the conversation stays readable; the model still gets every word
              const text = e.clipboardData.getData('text/plain')
              if (isLongPaste(text)) {
                e.preventDefault()
                const file = new File([text], PASTED_NAME, { type: 'text/plain', lastModified: Date.now() })
                pastedChars.set(file, text.length)
                addFiles([file])
                setNotice('That was long, so it is attached as pasted text. Click it to read it or to put it in the message instead.')
              }
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault()
                void send()
              }
            }}
            placeholder={plan ? 'Describe what you want planned (read-only: nothing will be changed)…' : `Message ${modelInfo?.name ?? model}…`}
            rows={1}
          />
          <div className="composer-bar">
            <button type="button" className="icon-btn" title="Attach files" onClick={() => fileRef.current?.click()}>
              <IconClip />
            </button>
            {WindowShare.supported() && (
              <button
                type="button"
                className={`icon-btn ${share ? 'on' : ''}`}
                title={share ? `Attach a fresh picture of ${share.label}` : 'Show BitBull a window: pick one, and a picture of it is attached (and refreshed with each message while you share it)'}
                onClick={() => void showWindow()}
              >
                <IconMonitor />
              </button>
            )}
            <input ref={fileRef} type="file" multiple hidden onChange={(e) => (addFiles(e.target.files), (e.target.value = ''))} />
            <FolderMenu
              onUpload={() => folderRef.current?.click()}
              onLink={(name) => setFolders((f) => (f.includes(`links/${name}`) ? f : [...f, `links/${name}`]))}
              projectId={project?.id ?? null}
            />
            <input
              ref={folderRef}
              type="file"
              hidden
              {...({ webkitdirectory: '', directory: '' } as Record<string, string>)}
              onChange={(e) => {
                const items = fromInput(e.target.files)
                e.target.value = ''
                const tops = [...new Set(items.map((it) => it.path.split('/')[0]))]
                if (items.length) void addFolder(items, tops)
              }}
            />
            <button
              type="button"
              className={`toggle ${plan ? 'on' : ''}`}
              onClick={() => setPlan((p) => !p)}
              title="Plan mode: the agent investigates and proposes a plan without changing anything"
            >
              <IconPlan size={14} /> Plan
            </button>
            {!session ? (
              <div className="seg mini" title="Engine for this chat">
                {cfg.engines.map((en) => (
                  <button type="button" key={en.id} className={engine === en.id ? 'on' : ''} onClick={() => setEngine(en.id)}>
                    {en.label}
                  </button>
                ))}
              </div>
            ) : (
              <span className="engine-pill" title="Engine for this chat">
                {cfg.engines.find((e) => e.id === session.engine)?.label ?? session.engine}
              </span>
            )}
            <span className="grow" />
            <span className="hint">{voice.handsFree ? VOICE_HINT[voice.state] : 'Enter to send · Shift+Enter for a new line'}</span>
            {voice.speaking && (
              <button type="button" className="icon-btn voice-btn" onClick={voice.stopSpeaking} title="Stop speaking">
                <IconSpeakerOff size={16} />
              </button>
            )}
            <button
              type="button"
              className={`icon-btn voice-btn ${voice.handsFree ? 'on' : ''}`}
              onClick={voice.toggleHandsFree}
              title={voice.handsFree ? 'Hands-free is on: click to stop listening' : 'Hands-free: talk, and BitBull answers out loud. Talk over it to interrupt.'}
              aria-pressed={voice.handsFree}
            >
              <IconHeadset size={16} />
            </button>
            {!voice.handsFree && (
              <button
                type="button"
                className={`icon-btn voice-btn mic ${voice.state}`}
                onClick={voice.toggleRecording}
                disabled={voice.state === 'transcribing'}
                title={
                  voice.state === 'recording'
                    ? 'Listening: click to stop'
                    : voice.state === 'transcribing'
                      ? 'Writing down what you said…'
                      : `Speak your message (or hold ${SHORTCUT} to talk and send)`
                }
                style={{ ['--lvl' as string]: voice.level.toFixed(2) }}
              >
                <IconMic size={16} />
              </button>
            )}
            {busy ? (
              <button type="button" className="send stop" onClick={() => (voice.abort(), session && void guard(api.abort(session.id)))} aria-label="Stop">
                <IconStop />
              </button>
            ) : (
              <button type="submit" className="send" disabled={!input.trim()} aria-label="Send">
                <IconSend />
              </button>
            )}
          </div>
        </form>
        {dragging && <div className="dropzone">Drop files or folders to attach</div>}
      </div>
      {pastedView && (
        <div className="modal-scrim" onMouseDown={(e) => e.target === e.currentTarget && setPastedView(null)}>
          <div className="modal pasted-modal" role="dialog" aria-label="Pasted text">
            <header className="modal-head">
              <h2>
                Pasted text{pastedView.text !== null ? ` · ${pastedView.text.length.toLocaleString()} characters` : ''}
              </h2>
              <button className="icon-btn" onClick={() => setPastedView(null)} aria-label="Close">
                <IconX />
              </button>
            </header>
            <div className="modal-body">
              <pre>{pastedView.text ?? 'Loading…'}</pre>
              <div className="row-actions">
                {pastedView.text !== null && (
                  <button className="btn" onClick={() => void navigator.clipboard.writeText(pastedView.text ?? '').catch(() => {})}>
                    Copy
                  </button>
                )}
                {pastedView.pendingIndex !== undefined && pastedView.text !== null && (
                  <button
                    className="btn"
                    title="Type it into the message box instead of attaching it"
                    onClick={() => {
                      const i = pastedView.pendingIndex!
                      setInput((cur) => (cur ? `${cur}\n${pastedView.text}` : (pastedView.text ?? '')))
                      setPending((p) => p.filter((_, j) => j !== i))
                      setPastedView(null)
                      setNotice(null)
                    }}
                  >
                    Put it in the message instead
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

function useCopy() {
  const [copied, setCopied] = useState(false)
  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(true)
      setTimeout(() => setCopied(false), 1400)
    })
  }
  return [copied, copy] as const
}

/**
 * Images in replies are never fetched by the browser: a reply the agent wrote could point at
 * https://evil/?<data> and the browser sits outside the egress proxy. Shown as a link instead
 * (the page's CSP blocks remote images anyway; this keeps the UI tidy and says why).
 */
function MdImage({ src, alt }: { src?: string; alt?: string }) {
  const s = src ?? ''
  return (
    <span className="md-img" title="Images in replies aren't loaded (they could carry data out of the sandbox). Open the link to see it.">
      <IconFile size={13} /> {alt || 'image'}
      {s && !s.startsWith('data:') && (
        <>
          {' '}
          <a href={s} target="_blank" rel="noreferrer">
            {s.length > 60 ? s.slice(0, 57) + '…' : s}
          </a>
        </>
      )}
    </span>
  )
}

function CodeBlock({ children }: { children?: ReactNode }) {
  const ref = useRef<HTMLPreElement>(null)
  const [copied, copy] = useCopy()
  // QA Hound's findings block renders as its table once it is complete JSON
  const code = isValidElement<{ className?: string; children?: ReactNode }>(children) ? children.props : null
  if (code?.className?.includes('language-qa-hound') && typeof code.children === 'string' && parseHoundBlock(code.children))
    return <HoundFindings text={code.children} />
  return (
    <div className="code">
      <button className="code-copy" onClick={() => copy(ref.current?.innerText ?? '')} aria-label="Copy code">
        {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
        {copied ? 'Copied' : 'Copy'}
      </button>
      <pre ref={ref}>{children}</pre>
    </div>
  )
}

/** Nearest user message before index i — the prompt this reply answers. */
/** A reply that is only an error: nothing useful came back, so offer to run the request again. */
const failed = (m: ViewMessage) => m.role === 'assistant' && (!!m.error || /^\s*(API Error|Error)\b/.test(m.content) || (!m.content.trim() && !m.tools.length))

function prevUserMsg(msgs: ViewMessage[], i: number): ViewMessage | undefined {
  for (let j = i - 1; j >= 0; j--) if (msgs[j].role === 'user') return msgs[j]
  return undefined
}

/** Paste-ready markdown of one request/response pair, for handing to an external agent. */
function exchangeMarkdown(prompt: ViewMessage, m: ViewMessage): string {
  return [
    `**Prompt:**\n${prompt.content}`,
    ...(prompt.attachments?.length ? [`_Attachments: ${prompt.attachments.map((a) => a.split('/').pop()).join(', ')}_`] : []),
    `**Response${m.model ? ` (${m.model})` : ''}:**\n${m.content || ''}${m.error ? `${m.content ? '\n\n' : ''}_Error: ${m.error}_` : ''}`,
  ].join('\n\n')
}

function MessageView({
  m,
  sessionId,
  prompt,
  files,
  filesAt,
  onOpenPasted,
  models,
  onRetry,
}: {
  m: ViewMessage
  /** run the request behind this reply again: on the same model (no id) or on the one given */
  onRetry?: (model?: string) => void
  models?: Model[]
  /** open a pasted-text attachment of a sent message */
  onOpenPasted?: (path: string) => void
  sessionId?: string
  prompt?: ViewMessage
  files?: OutputFile[]
  filesAt?: { projectId: string; host: string | null } | null
}) {
  const [copied, copy] = useCopy()
  const [probe, setProbe] = useState<ModelProbe | { error: string } | null>(null)
  const [probing, setProbing] = useState(false)
  const [exported, setExported] = useState<'' | 'full' | 'short'>('')
  const [copiedX, copyExchange] = useCopy()
  const [reading, setReading] = useState(false)
  const speaking = useSpeaking()
  useEffect(() => {
    if (!speaking) setReading(false)
  }, [speaking])
  const readAloud = () => {
    speaker.stop()
    if (reading) return setReading(false)
    const parts = chunk(speakable(m.content))
    if (!parts.length) return
    parts.forEach((c) => speaker.say(c))
    setReading(true)
  }
  if (m.role === 'user')
    return (
      <div className="msg user">
        <div className="bubble">
          {m.content}
          {m.attachments && m.attachments.length > 0 && (
            <div className="chips in-bubble">
              {m.attachments.map((a) =>
                isPastedPath(a) && onOpenPasted ? (
                  <button type="button" className="chip pasted" key={a} title="Read what was pasted" onClick={() => onOpenPasted(a)}>
                    <IconFile size={13} /> Pasted text
                  </button>
                ) : (
                  <span className={`chip ${a.startsWith('links/') ? 'linked' : ''}`} key={a}>
                    {a.startsWith('links/') ? <IconLock size={13} /> : <IconFile size={13} />} {a.split('/').pop()}
                    {a.startsWith('links/') ? ' (linked)' : ''}
                  </span>
                ),
              )}
            </div>
          )}
        </div>
      </div>
    )

  const running = plainTools(m.tools).filter((t) => !t.done).length
  return (
    <div className="msg assistant">
      <div className="avatar">BitBull</div>
      <div className="msg-body">
        <div className="msg-meta">
          {m.model && (
            <span className="model-chip">
              <ModelDog id={m.model} size={16} /> {m.model}
            </span>
          )}
          {m.plan && <span className="tag plan-tag"><IconPlan size={11} /> Plan</span>}
          {m.streaming && <span className="typing"><i /><i /><i /></span>}
        </div>
        {m.thinking && (
          <details className="fold">
            <summary>
              <IconBrain size={14} /> Thinking
            </summary>
            <pre>{m.thinking}</pre>
          </details>
        )}
        {todosOf(m.tools) && <TodoList todos={todosOf(m.tools)!} />}
        {agentsOf(m.tools).length > 0 && (
          <div className="agents">
            {agentsOf(m.tools).map((a) => (
              <AgentCard key={a.id} call={a} steps={m.tools.filter((t) => t.parent === a.id)} live={!!m.streaming} />
            ))}
          </div>
        )}
        {plainTools(m.tools).length > 0 && (
          <details className="fold tools" open={m.streaming}>
            <summary>
              <IconTool size={14} /> {plainTools(m.tools).length} tool call{plainTools(m.tools).length > 1 ? 's' : ''}
              {running > 0 && <span className="muted"> · {running} running</span>}
            </summary>
            <div className="tool-list">
              {plainTools(m.tools).map((t) => (
                <ToolRow key={t.id} t={t} />
              ))}
            </div>
          </details>
        )}
        <div className="md" data-askable="reply">
          {m.content ? (
            <ReactMarkdown remarkPlugins={[remarkGfm]} components={{ pre: CodeBlock, a: MdLink, img: MdImage }}>
              {m.content}
            </ReactMarkdown>
          ) : m.streaming && !m.tools.length ? (
            <span className="muted">Thinking…</span>
          ) : null}
        </div>
        {m.error && <div className="error">{m.error}</div>}
        {!m.streaming && onRetry && failed(m) && (
          <div className="retry">
            <span className="muted small">That didn't get an answer{/\b429\b|cooling|rate.?limit|overloaded|temporarily/i.test(`${m.content} ${m.error ?? ''}`) ? ': the model is busy or rate-limited right now' : ''}.</span>
            <button className="btn sm primary" onClick={() => onRetry()}>
              Try again{m.model ? ` on ${m.model}` : ''}
            </button>
            {models && models.length > 1 && (
              <select
                className="retry-pick"
                value=""
                aria-label="Try again on another model"
                onChange={(e) => {
                  if (e.target.value) onRetry(e.target.value)
                }}
              >
                <option value="">or on another model…</option>
                {models
                  .filter((x) => x.id !== m.model)
                  .map((x) => (
                    <option key={x.id} value={x.id}>
                      {x.name || x.id}
                      {viaSuffix(x)}
                    </option>
                  ))}
              </select>
            )}
            {m.model && !m.model.startsWith('ditto-router/') && !m.model.startsWith('asklinus/') && (
              <button
                className="link small"
                disabled={probing}
                title="Asks SayGM about this model directly, with BitBull's key and no engine involved, to show whether the fault is BitBull's or SayGM's. Costs a few tokens."
                onClick={async () => {
                  setProbing(true)
                  setProbe(null)
                  try {
                    setProbe(await api.probeModel(m.model!))
                  } catch (e) {
                    setProbe({ error: e instanceof Error ? e.message.replace(/^\d+ /, '').replace(/^\{"error":"(.*)"\}$/, '$1') : String(e) })
                  } finally {
                    setProbing(false)
                  }
                }}
              >
                {probing ? 'Checking…' : 'Is it BitBull or SayGM?'}
              </button>
            )}
          </div>
        )}
        {probe && (
          <div className={`probe small ${'side' in probe ? probe.side : 'unclear'}`}>
            {'error' in probe ? (
              <span>{probe.error}</span>
            ) : (
              <>
                <b>{probe.side === 'gateway' ? 'Not BitBull.' : probe.side === 'bitbull' ? 'BitBull’s side.' : probe.side === 'key' ? 'The key.' : probe.side === 'network' ? 'The network.' : 'Not clear-cut.'}</b> {probe.verdict}
                <ul>
                  {probe.legs.map((l) => (
                    <li key={l.door}>
                      <span className="mono">{l.door === 'anthropic' ? 'Anthropic-style' : 'OpenAI-style'}</span> ({l.door === 'anthropic' ? 'Claude Agent SDK engine' : 'OpenCode engine'}):{' '}
                      <b>{l.ok ? `answered (${l.status})` : l.status === null ? 'no answer' : /is served on/i.test(l.message ?? '') ? `not served here (${l.status})` : `refused (${l.status})`}</b> in {(l.ms / 1000).toFixed(1)}s
                      {l.message ? ` · ${l.message}` : ''}
                      {l.retryAfter ? ` · retry after ${l.retryAfter}s` : ''}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        )}
        {!m.streaming && files && filesAt && <ReplyFiles files={files} projectId={filesAt.projectId} host={filesAt.host} />}
        {!m.streaming && (
          <div className="msg-foot">
            {m.content && (
              <button className="icon-btn sm" onClick={() => copy(m.content)} title="Copy reply">
                {copied ? <IconCheck size={13} /> : <IconCopy size={13} />}
              </button>
            )}
            {m.content && (
              <button className={`icon-btn sm ${reading ? 'on' : ''}`} onClick={readAloud} title={reading ? 'Stop reading' : 'Read aloud'}>
                {reading ? <IconSpeakerOff size={13} /> : <IconSpeaker size={13} />}
              </button>
            )}
            {sessionId && !/^a-\d+$/.test(m.id) && (
              <span className="copy-agent">
                Copy for agent:
                {(['full', 'short'] as const).map((kind) => (
                  <button
                    key={kind}
                    className="link small"
                    title={
                      kind === 'full'
                        ? 'This request and reply with setup, tool calls and the activity log, for debugging in another agent'
                        : 'Just this request and reply, for a quick second opinion'
                    }
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(await api.exportChat(sessionId, 'md', { exchange: m.id, compact: kind === 'short' }))
                        setExported(kind)
                        setTimeout(() => setExported(''), 2000)
                      } catch (e) {
                        reportLocal(`Copy failed: ${e instanceof Error ? e.message : String(e)}`)
                      }
                    }}
                  >
                    {exported === kind ? 'Copied' : kind === 'full' ? 'full' : 'prompt + reply'}
                  </button>
                ))}
              </span>
            )}
            {prompt && (m.content || m.error) && (
              <button className="icon-btn sm" onClick={() => copyExchange(exchangeMarkdown(prompt, m))} title="Copy prompt + reply to paste into another agent">
                {copiedX ? <IconCheck size={13} /> : <IconShare size={13} />}
              </button>
            )}
            {m.usage && (m.usage.outputTokens || m.usage.costUsd) ? (
              <span>
                {fmtTokens(m.usage.inputTokens)} in · {fmtTokens(m.usage.outputTokens)} out
                {m.usage.costUsd ? ` · $${m.usage.costUsd < 0.01 ? m.usage.costUsd.toFixed(4) : m.usage.costUsd.toFixed(3)}` : ''}
              </span>
            ) : null}
          </div>
        )}
      </div>
    </div>
  )
}

const isAgentTool = (name: string) => /^(task|agent)$/i.test(name)
const agentsOf = (tools: ToolCall[]) => tools.filter((t) => !t.parent && isAgentTool(t.name))
const plainTools = (tools: ToolCall[]) => tools.filter((t) => !t.parent && !isAgentTool(t.name))

function ToolRow({ t }: { t: ToolCall }) {
  return (
    <details className={`tool ${t.isError ? 'err' : ''}`}>
      <summary>
        <span className={`dot ${t.done ? (t.isError ? 'bad' : 'ok') : 'run'}`} />
        <span className="tool-name">{prettyTool(t.name)}</span>
        <span className="tool-arg">{toolArg(t.input)}</span>
      </summary>
      {t.input !== undefined && <pre>{JSON.stringify(t.input, null, 2)}</pre>}
      {t.output && <pre className="out">{t.output}</pre>}
    </details>
  )
}

/** A subagent run: its type, brief, live steps and final report. */
function AgentCard({ call, steps, live }: { call: ToolCall; steps: ToolCall[]; live: boolean }) {
  const inp = (call.input ?? {}) as { subagent_type?: string; description?: string; prompt?: string }
  const runningSteps = steps.filter((s) => !s.done).length
  return (
    <details className="agent-card" open={live && !call.done}>
      <summary>
        <span className={`dot ${call.done ? (call.isError ? 'bad' : 'ok') : 'run'}`} />
        <span className="agent-type">{inp.subagent_type ?? 'agent'}</span>
        <span className="agent-desc">{inp.description ?? ''}</span>
        <span className="agent-steps">
          {steps.length} step{steps.length === 1 ? '' : 's'}
          {!call.done && runningSteps > 0 ? ' · working' : ''}
        </span>
      </summary>
      {inp.prompt && (
        <details className="tool">
          <summary>
            <span className="tool-name">Brief</span>
            <span className="tool-arg">{inp.prompt.slice(0, 80)}</span>
          </summary>
          <pre>{inp.prompt}</pre>
        </details>
      )}
      {steps.length > 0 && (
        <div className="tool-list">
          {steps.map((t) => (
            <ToolRow key={t.id} t={t} />
          ))}
        </div>
      )}
      {call.output && <pre className="out">{call.output}</pre>}
    </details>
  )
}

const fmtTokens = (n?: number) => (!n ? '0' : n >= 1000 ? `${(n / 1000).toFixed(1)}k` : String(n))

function prettyTool(name: string) {
  const mcp = name.match(/^mcp__([^_]+)__(.+)$/)
  if (mcp) return `${mcp[1]} · ${mcp[2].replace(/_/g, ' ')}`
  if (name.startsWith('ditto_')) return `ditto · ${name.slice(6).replace(/_/g, ' ')}`
  return name.replace(/_/g, ' ')
}

function toolArg(input: unknown) {
  if (!input || typeof input !== 'object') return ''
  const o = input as Record<string, unknown>
  const v = o.queries ?? o.query ?? o.filePath ?? o.file_path ?? o.path ?? o.command ?? o.pattern ?? o.url ?? o.content
  const s = Array.isArray(v) ? v.join(', ') : typeof v === 'string' ? v : ''
  return s.length > 70 ? s.slice(0, 67) + '…' : s
}

type Todo = { content: string; status: string; activeForm?: string }

/** Latest todo list the agent wrote this turn (OpenCode todowrite / Claude TodoWrite). */
function todosOf(tools: ToolCall[]): Todo[] | null {
  for (let i = tools.length - 1; i >= 0; i--) {
    const t = tools[i]
    if (!/^todo_?write$/i.test(t.name)) continue
    const todos = (t.input as { todos?: Todo[] } | undefined)?.todos
    if (Array.isArray(todos) && todos.length) return todos
  }
  return null
}

function TodoList({ todos }: { todos: Todo[] }) {
  const done = todos.filter((t) => t.status === 'completed').length
  return (
    <div className="todos">
      <div className="todos-head">
        To-do · {done}/{todos.length}
        <span className="todos-bar"><i style={{ width: `${(done / todos.length) * 100}%` }} /></span>
      </div>
      {todos.map((t, i) => (
        <div key={i} className={`todo ${t.status}`}>
          <span className="box">{t.status === 'completed' ? <IconCheck size={11} /> : null}</span>
          <span>{t.status === 'in_progress' && t.activeForm ? t.activeForm : t.content}</span>
        </div>
      ))}
    </div>
  )
}
