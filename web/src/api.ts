import type { Brand, Scheme } from './brand'

export type EngineId = 'opencode' | 'claude'

export interface Session {
  id: string
  title: string
  engine: EngineId
  model: string
  engine_session_id: string | null
  project_id: string | null
  /** set = in the sidebar's Archive */
  archived_at?: number | null
  created_at: number
  updated_at: number
}

export type IntegrationId = 'atlas' | 'four04' | 'github' | 'leadpoet' | 'cathedral' | 'taostats' | 'everyframe'
/** BitBull's own tools, ticked per project like the integrations */
export interface BuiltInIntegration {
  id: IntegrationId
  name: string
  configured: boolean
  blurb: string
}

export interface Project {
  id: string
  name: string
  description: string
  instructions: string
  color: string
  integrations: IntegrationId[]
  workspace: string
  /** Ditto is kept current for this project: seeded from its uploads, agent saves durable facts */
  dittoSync: boolean
  dittoSyncedAt: number | null
  /** set = in the sidebar's Archive (with its chats) */
  archived_at?: number | null
  created_at: number
  updated_at: number
  /** set = this project is a bot (server/src/bots.ts) */
  bot?: BotMeta | null
}

export type BotDog = 'hannibal' | 'face' | 'murdoch' | 't' | 'gladiator' | 'labcoat' | 'presenter' | 'pointer' | 'phone' | 'folded' | 'suit' | 'hoodie' | 'judge' | 'hivis' | 'sherlock'
export interface BotMeta {
  title: string
  dog: BotDog
  /** may run commands in the sandbox */
  shell: boolean
  /** may read pages and search, through the allowlist */
  web: boolean
  /** mailboxes it may read and draft for; with any, web and shell are off */
  mail: string[]
  /** calendars it may read and propose changes to; sealed the same way */
  calendar?: string[]
  /** Discord channels it may read (watched-channel ids); sealed the same way */
  discord?: string[]
  /** Telegram groups and channels it may read through the owner's account; sealed the same way */
  telegram?: string[]
  /** may use EveryFrame Studio through BitBull: lookups run, anything that spends waits for the owner */
  everyframe?: boolean
  /** may read Bittensor data from Taostats through BitBull */
  taostats?: boolean
  /** the model this bot runs on ('' = BitBull's default) */
  model?: string
  /** the Alpha Dog: your first contact, which hands work to the others */
  chief?: boolean
  source?: 'grok'
}
/** Discord watching (server/src/discord.ts): the owner's own Discord bot and the channels it watches. Never the token. */
export interface DiscordState {
  vault: 'locked' | 'unlocked'
  connected: boolean
  bot: { id: string; name: string } | null
  invite: string | null
  /** signed in as the owner, in BitBull's own browser (server/src/discordme.ts) */
  me?: { connected: boolean; signingIn: boolean }
  channels: { id: string; channelId: string; name: string; guildId: string; guild: string; via?: 'you'; /** the whole server, every channel you can see in it */ whole?: boolean; lastOkAt?: number; lastError?: string; bots: string[] }[]
}
/** The sign-in page of BitBull's own browser, as a picture */
export interface DiscordView {
  status: 'none' | 'open' | 'done' | 'failed'
  image?: string
  error?: string
  width: number
  height: number
  state: DiscordState
}
/** EveryFrame Studio through its MCP server (server/src/everyframe.ts). Never a token. */
export interface EfRequest {
  id: string
  bot: string
  tool: string
  args: Record<string, unknown>
  why: string
  status: 'pending' | 'done' | 'failed' | 'declined'
  result?: string
  createdAt: number
}
export interface EveryframeState {
  vault: 'locked' | 'unlocked'
  connected: boolean
  connectedAt: number | null
  tools: number
  lastError: string | null
  requests: EfRequest[]
  bots: string[]
}
/** Telegram signed in as the owner (server/src/tgwatch.ts). Never the hash, the session or a password. */
export interface TgAccountState {
  vault: 'locked' | 'unlocked'
  connected: boolean
  name: string
  /** Telegram ended the sign-in: why and when */
  ended?: { why: string; at: number } | null
  apiId: number | null
  signIn: { status: 'starting' | 'qr' | 'scanned' | 'password' | 'done' | 'failed'; url?: string; expiresAt?: number; error?: string; wrongPassword?: boolean } | null
  chats: { id: string; chatId: number; title: string; kind: string; lastOkAt?: number; lastError?: string; bots: string[] }[]
}
export interface DiscordGuild {
  id: string
  name: string
  channels: { id: string; name: string; kind: 'text' | 'announcements' }[]
  error?: string
}
/** Mail for bots (server/src/mail.ts) */
export interface MailDraft {
  id: string
  account: string
  bot: string
  to: string[]
  cc: string[]
  subject: string
  body: string
  why: string
  reply?: { from: string; subject: string }
  status: 'pending' | 'saved' | 'declined'
  createdAt: number
}
/** A calendar change a bot proposed, waiting for the owner */
export interface CalChange {
  id: string
  accountId: string
  account: string
  bot: string
  action: 'create' | 'update' | 'delete'
  was?: { subject: string; start: string; end: string }
  subject: string
  allDay: boolean
  location: string
  attendees: string[]
  notes: string
  why: string
  status: 'pending' | 'done' | 'declined'
  when: string
  wasWhen: string
}
/** A Microsoft sign-in under way: the code to type at Microsoft's page */
export interface MsSignIn {
  id: string
  address: string
  status: 'waiting' | 'done' | 'failed'
  userCode: string
  verificationUri: string
  expiresAt: number
  error?: string
}
export interface MailState {
  vault: 'locked' | 'unlocked'
  providers: { id: string; label: string; host: string; help: string; oauth?: boolean }[]
  /** the owner's Microsoft app registration, remembered from the last sign-in */
  microsoftClientId?: string
  /** BitBull has its own application ID with Microsoft: no ID to supply, just sign in */
  microsoftBuiltIn?: boolean
  accounts: { id: string; label: string; address: string; provider: string; host: string; hasPassword: boolean; lastOkAt?: number; lastError?: string; bots: string[]; calendar?: 'graph' | 'caldav' | 'google' }[]
  /** calendars hang off mailboxes (server/src/calendar.ts) */
  calendar?: { tz: string; changes: CalChange[]; bots: Record<string, string[]>; /** the owner's Google OAuth client: its ID and whether sign-in is ready. Never the secret */ google?: { clientId: string; ready: boolean } }
  drafts: MailDraft[]
}
/** One bot read out of a pasted Grok Bot export (server/src/botImport.ts), before anything is created */
export interface ImportedBot {
  name: string
  title: string
  description: string
  instructions: string
  rules: string[]
  skills: { name: string; text: string }[]
  routines: { name: string; prompt: string; note?: string; when: { kind: 'interval'; everyMinutes: number } | { kind: 'daily'; time: string; days: number[]; tz: string } | { kind: 'trigger'; text: string } }[]
  connectors: string[]
  notes: string[]
  dog: BotDog
  web: boolean
  exists: boolean
}

export interface ProjectInput {
  name: string
  description?: string
  instructions?: string
  color?: string
  integrations?: IntegrationId[]
  dittoSync?: boolean
}

export interface IntegrationInfo {
  id: IntegrationId
  name: string
  blurb: string
  docs: string
  notes?: string
  configured: boolean
  hasMcp: boolean
  global?: boolean
  env: { key: string; label: string; set: boolean; value: string }[]
}
export interface IntegrationStatus {
  id: IntegrationId | 'cathedral'
  ok: boolean
  configured: boolean
  detail: string
  tools?: string[]
  /** Cathedral's probe: red, amber (uncapped key allowed) or green */
  level?: 'red' | 'amber' | 'green'
}

/** Your usage of one model here, from stored turns and replies (server/src/advisor.ts). */
export interface ModelUsage {
  id: string
  turns: number
  done: number
  errors: number
  stopped: number
  replies: number
  totalCostUsd: number
  avgCostUsd?: number
  avgInputTokens?: number
  avgOutputTokens?: number
  avgSeconds?: number
  /** typical time to the first word of a reply (median of recent turns), seconds */
  firstTokenSeconds?: number
  speedSamples?: number
  lastUsed?: number
}
export interface AdvicePick {
  id: string
  name: string
  role: 'best-value' | 'best-quality' | 'cheapest'
  why: string
  pros: string[]
  cons: string[]
  estCostUsd?: number
  usage?: ModelUsage
  /** the same model on Ditto Router, when a Router key is set */
  router?: { id: string; price?: { input: number; output: number } }
}
export interface Advice {
  task: string
  advisor: string
  picks: AdvicePick[]
  estimate: { inputTokens: number; outputTokens: number; turns: number }
  needs: { vision: boolean }
  costUsd?: number
  considered: number
  /** where "Use for background work" puts a pick */
  background: { via: 'saygm' | 'ditto-router'; model: string }
}

export interface ToolCall {
  id: string
  name: string
  input?: unknown
  output?: string
  isError?: boolean
  done?: boolean
  /** Set on tool calls a subagent made: the id of its task call */
  parent?: string
}

export interface Message {
  id: string
  role: 'user' | 'assistant'
  content: string
  model: string | null
  tools_json: string | null
  usage_json: string | null
  created_at: number
}

export interface Model {
  id: string
  name: string
  family: 'anthropic' | 'openai' | 'google' | 'open' | 'other'
  api: 'anthropic' | 'responses' | 'google' | 'chat'
  /** Served by Ditto Router (id `ditto-router/…`) or AskLinus (id `asklinus/…`) instead of SayGM */
  gateway?: 'ditto-router' | 'asklinus'
  provider?: string
  tier?: string
  confidential?: boolean
  vision?: boolean
  tools?: boolean
  contextLength?: number
  price?: { input: number; output: number; cacheRead?: number }
  retail?: { input: number; output: number }
  savingsPct?: number
}

/** A model plus the gateway's own record, from GET /api/models/:id (the Models view). */
export interface ModelDetail extends Model {
  raw?: Record<string, unknown>
}

export interface SettingRow {
  env: string
  label: string
  value: string
  secret?: boolean
  isDefault: boolean
  hint?: string
  editable?: boolean
  source?: 'ui' | 'vault' | 'env' | 'default'
  options?: string[]
}
export interface SettingGroup {
  id: string
  title: string
  rows: SettingRow[]
}
/** A file a chat's reply created or changed (server/src/outputs.ts). */
export interface OutputFile {
  path: string
  size: number
  mtime: number
  turn: { start: number; end: number }
}

/** Save a response as a download, named as the server says. */
async function saveResponse(res: Response, fallback: string) {
  const blob = await res.blob()
  const cd = res.headers.get('content-disposition') ?? ''
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd)?.[1]
  const plain = /filename="([^"]+)"/i.exec(cd)?.[1]
  const name = star ? decodeURIComponent(star) : plain ?? fallback
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
  return name
}

export interface FileEntry {
  name: string
  dir: boolean
  size: number
  mtime: number
}
export interface StoredFile {
  id: string
  project_id: string | null
  project_name: string | null
  rel_path: string
  key: string
  size: number
  sha256: string | null
  status: 'pending' | 'stored' | 'failed'
  error: string | null
  created_at: number
  stored_at: number | null
}

export interface Status {
  saygm: { ok: boolean; models?: number; ms?: number; error?: string }
  asklinus?: { ok: boolean; configured: boolean; models?: number; error?: string }
  main?: ProviderId
  ditto: { ok: boolean; tools?: number; error?: string }
  storage?: { ok: boolean; configured: boolean; detail: string; stored?: number; pending?: number; failed?: number; bytes?: number }
  skills: { name: string; description: string }[]
  subagents?: { name: string; description: string; access: 'read' | 'write'; model: string }[]
  workspace: string
  sandbox?: { kind: string; shell: boolean; egress?: 'allowlist' | 'open' }
  systemPromptFound: boolean
  node: string
}
export interface Uploaded {
  name: string
  path: string
  size: number
}

/** A schedule (server/src/schedules.ts): a prompt BitBull runs on its own, in its own chat */
export type ScheduleSpec =
  | { kind: 'interval'; everyMinutes: number }
  | { kind: 'daily'; time: string; days: number[]; tz: string }
export interface Schedule {
  id: string
  name: string
  prompt: string
  projectId: string | null
  projectName?: string
  engine: EngineId
  model: string
  spec: ScheduleSpec
  when: string
  enabled: boolean
  /** each run's result also goes to your paired Telegram */
  telegram: boolean
  sessionId: string | null
  nextRunAt: number | null
  lastRunAt: number | null
  lastStatus: string | null
  lastNote: string | null
}
export type ScheduleInput = { name: string; prompt: string; projectId: string | null; model: string; spec: ScheduleSpec; enabled?: boolean; telegram?: boolean }

/** Leadpoet (server/src/leadpoet.ts): the sign-in's state; never a token */
export interface LeadpoetState {
  connected: boolean
  access: 'read' | 'edit' | null
  send: boolean
  connectedAt: number | null
  pending: { url: string; redirect: string; expiresAt: number } | null
  error: string
  manageUrl: string
}

/** Connect with SayGM (server/src/saygmConnect.ts): the sign-in's state; never a key or token */
export interface SaygmConnectState {
  /** this BitBull has a client id, so Connect can be offered */
  available: boolean
  connected: boolean
  email: string
  scopes: string[]
  connectedAt: number | null
  pending: { url: string; redirect: string; expiresAt: number } | null
  error: string
  manageUrl: string
  /** where someone without a SayGM account signs up */
  signupUrl: string
  note?: string
}

/** Telegram (server/src/telegram.ts): your bot, the one account it answers, and a pairing code while one is live */
export interface TelegramState {
  configured: boolean
  status: 'off' | 'connecting' | 'on' | 'error'
  error: string
  bot: { username: string; name: string; link: string } | null
  paired: { name: string; pairedAt: number } | null
  pairing: { code: string; expiresAt: number; link: string; command: string } | null
  ignored: number
  /** paired but silent: the stored keys are locked ('vault'), or this is a test BitBull ('test') */
  waiting?: 'vault' | 'test' | null
}

/** What is left to spend (server/src/balances.ts), read with the keys BitBull holds */
export interface Balance {
  configured: boolean
  ok: boolean
  amount?: number
  note?: string
}
export type ProviderId = 'saygm' | 'asklinus'
export interface Balances {
  saygm: Balance
  /** a balance when AskLinus states one, and what the key spent today (UTC) */
  asklinus: Balance & { spentToday?: number }
  /** the main provider (server/src/provider.ts) */
  main: ProviderId
  ditto: Balance & { spent30d?: number; capRemaining?: number }
  checkedAt: number
}

/** Estimated spending (server/src/usage.ts) */
export interface UsageReport {
  days: number
  from: string
  to: string
  total: { cost: number; replies: number; inputTokens: number; outputTokens: number }
  byDay: Array<{ date: string; cost: number; replies: number; byModel: Record<string, number> }>
  byModel: Array<{ model: string; cost: number; replies: number; inputTokens: number; outputTokens: number }>
  unpriced: number
}

/** A compatibility notice (server/src/compat.ts) */
export interface CompatNotice {
  id: string
  level: 'info' | 'warn' | 'breaking'
  source: 'saygm' | 'ditto' | 'bitbull'
  title: string
  detail: string
  action?: 'update' | 'reconnect-ditto' | 'settings'
}

export type DittoConnectState =
  | { status: 'idle' }
  | { status: 'waiting'; userCode: string; url: string; expiresAt: number }
  | { status: 'connected'; endpoint: string }
  | { status: 'error'; message: string }

/** Provider keys kept in Ditto (server/src/providerKeys.ts): metadata only, never a key. */
export interface DittoKeys {
  providers: { id: string; displayName: string; docsUrl: string; keyPrefixHints?: string[] }[]
  keys: { id: string; provider: string; label?: string; configured: boolean; enabled: boolean }[]
  /** BitBull has its own SayGM key that could be copied to Ditto */
  saygmKey: boolean
}
export type DittoKeySaved = {
  key: DittoKeys['keys'][number]
  validation?: { ok: boolean; status?: number; error?: string }
}

/** A refused provider-key call, with the server's code (e.g. provider_keys_not_granted). */
export class DittoKeyError extends Error {
  code: string
  constructor(message: string, code: string) {
    super(message)
    this.code = code
  }
}

export interface AppConfig {
  engines: { id: EngineId; label: string }[]
  defaultEngine: EngineId
  defaultModel: string
  ditto: { enabled: boolean; archive: string; router: boolean; signupUrl: string; connectionsUrl: string }
  /** what a fresh install still needs (absent on older servers) */
  setup?: { saygm: boolean; ditto: boolean }
  /** which model providers have a key, and which is the main one (absent on older servers) */
  providers?: { main: ProviderId; saygm: boolean; asklinus: boolean; asklinusModel: string; /** saved, but locked in the vault until it is unlocked */ locked?: ProviderId[]; /** an AskLinus key is saved and locked: its model is missing until Unlock */ asklinusLocked?: boolean }
  /** what this BitBull was built from (absent when it wasn't deployed by the scripts) */
  build?: { branch?: string; commit?: string; dirty?: boolean; stack?: string; startedAt?: number }
}

export type TurnStatus = 'running' | 'done' | 'error' | 'aborted' | 'interrupted'

export type AgentEvent =
  | { type: 'text'; delta: string }
  | { type: 'thinking'; delta: string }
  | { type: 'tool_start'; id: string; name: string; input?: unknown; parent?: string }
  | { type: 'tool_end'; id: string; output?: string; isError?: boolean }
  | { type: 'done'; engineSessionId: string; usage?: { inputTokens?: number; outputTokens?: number; costUsd?: number }; messageId?: string }
  | { type: 'error'; message: string; /** the engine is retrying; the turn has not failed */ transient?: boolean }
  /** running cost while a turn goes on (QA Hound budgets) */
  | { type: 'usage'; usage: { inputTokens?: number; outputTokens?: number; costUsd?: number } }
  /** The stream ended because the turn did — not because the connection dropped. */
  | { type: 'end'; status: TurnStatus; seq: number }

const TOKEN_KEY = 'bitbull-token'
export interface NetworkRequest {
  id: string
  host: string
  domain: string
  reason: string
  sessionId?: string
  sessionTitle?: string
  status: 'pending' | 'approved' | 'denied' | 'expired'
  createdAt: string
  decidedAt?: string
  scope?: 'host' | 'domain'
}
/** A confidential sandbox the agent asked for, waiting on the owner (server/src/cathedral.ts) */
export interface CathedralRequest {
  id: string
  purpose: 'chat' | 'qa-hound' | 'clean-machine'
  sessionId?: string
  sessionTitle?: string
  projectId: string
  projectName: string
  size: string
  resources?: { cpu?: number; memory_gib?: number; disk_gib?: number } | null
  hourlyRateUsd: string
  lifetimeSeconds: number
  spendCapUsd: string
  limitUsd: string
  internet: boolean
  /** with internet off: the only hosts the sandbox may reach (package registries, say) */
  allowHosts: string[]
  reason: string
  status: 'pending' | 'approved' | 'denied' | 'expired'
  createdAt: string
  decidedAt?: string
}
export interface LinkedFolder {
  name: string
  path: string
  entries: number | null
  readOnly: boolean
  noExec: boolean
  /** the projects it is linked for ("general": chats outside a project) */
  projects?: string[]
}
/** A change the agent proposed to a linked folder (server/src/folderChanges.ts) */
export interface FolderChangeFile {
  path: string
  status: 'new' | 'modified'
  size: number
  sha256: string
  added: number
  removed: number
  /** the file's hash in the folder when this was staged ("" = none) */
  before?: string
}
export interface FolderChange {
  id: string
  link: string
  summary: string
  sessionId?: string
  sessionTitle?: string
  files: FolderChangeFile[]
  deletes: string[]
  deleteBefore?: Record<string, string>
  /** the git repo the files sit in ("" = the folder itself), or null */
  repo: string | null
  branch: string
  hostStaging: string | null
  status: 'pending' | 'applied' | 'branch' | 'declined' | 'failed' | 'expired' | 'undone'
  message?: string
  createdAt: string
  decidedAt?: string
  project?: string
  /** written without a click: changes are allowed in that folder */
  auto?: boolean
  /** the helper's backup of what it replaced, for Undo */
  backup?: string
}
export type FolderChangeDetail = Omit<FolderChange, 'files'> & { files: Array<FolderChangeFile & { diff?: string }> }
export interface RepoBranch {
  name: string
  current: boolean
  remote: boolean
  upstream?: string
  ahead?: number
  behind?: number
  last?: string
}
export interface DebatePoint {
  /** A1, A2… for the first reviewer's findings, B1… for the second's */
  id: string
  owner: number
  severity?: Severity
  location?: string
  what: string
  /** 0 = from its owner's report; otherwise the round it was raised in as something the other missed */
  raised: number
  turns: Array<{ round: number; by: number; stance: 'agree' | 'refute' | 'cant-tell' | 'hold' | 'concede'; why: string }>
  status: 'open' | 'confirmed' | 'dropped' | 'disputed'
}

export interface Swarm {
  id: string
  sessionId: string
  projectId: string | null
  target: string
  focus: ('attack-vectors' | 'correctness' | 'code-quality' | 'performance' | 'user-experience')[]
  primaryModel: string
  reviewers: {
    model: string
    sessionId: string
    status: 'pending' | 'reviewing' | 'challenging' | 'done' | 'error'
    error?: string
    hasReport: boolean
    hasRebuttal: boolean
    /** what it is doing right now: the tool it reached for, or the tail of what it is writing */
    note?: string
    /** how much it actually opened — a report with almost no evidence behind it reads the same */
    effort?: { tools: number; files: number }
    /** what its own report lists, once it has one */
    found?: { total: number; serious: number }
    /** its own recommendation: before reading the other reviewer, and after the challenge round */
    initial?: 'use' | 'fix-first' | 'do-not-use'
    final?: 'use' | 'fix-first' | 'do-not-use'
    /** its report was carried over from the run this one picks up from */
    kept?: boolean
  }[]
  phase: 'review' | 'challenge' | 'final' | 'done' | 'error'
  finalTurnId?: string
  startedAt: number
  finishedAt?: number
  error?: string
  options: HoundOptions
  /** live: what the run has cost so far */
  spentUsd: number
  /** why it stopped early (budget or time) */
  stopped?: string
  /** you pressed Stop */
  stopAsked?: boolean
  /** the cross-examination, point by point (server/src/houndDebate.ts) */
  debate?: DebatePoint[]
  /** which round of it is running, 1 to 3 */
  round?: number
  /** what happened, in order */
  log?: Array<{ at: number; level: 'info' | 'warn' | 'error'; text: string }>
  resumedFrom?: string
  resumedBy?: string
  cause?: 'network' | 'model' | 'budget' | 'time' | 'stopped' | 'restart' | 'other'
  /** it failed and can be picked up again */
  resumable?: boolean
  /** what to do about the failure */
  advice?: string
  verdict?: 'use' | 'fix-first' | 'do-not-use'
  findings?: HoundFinding[]
  pr?: { url: string; event: string; number: number; note?: string }
  prError?: string
  /** what BitBull checked itself, whatever the models said */
  checks?: Array<{ id: string; ok: boolean; text: string }>
}

export type Severity = 'low' | 'medium' | 'high' | 'critical'
/** QA Hound's run settings (server/src/hound.ts) */
export interface HoundOptions {
  budgetUsd: number
  maxMinutes: number
  minSeverity: Severity
  minConfidence: number
  include: string[]
  exclude: string[]
  pr: boolean
  prBlocking: Severity
  prApprove: boolean
  /** every factual claim the reviewers and the verdict make carries its source, or is marked unsourced */
  citeSources?: boolean
  /** factual claims in the target that give no source are listed as findings */
  flagUnsourced?: boolean
}
export interface HoundFinding {
  severity: Severity
  confidence: number
  path: string
  line?: number
  title: string
  detail?: string
  fix?: string
  foundBy: string[]
  status: 'confirmed' | 'disputed' | 'single'
  quote?: string
  evidence?: 'verified' | 'mismatch' | 'none'
  shown: boolean
  heldBecause?: string
}

/** Two plain requests to SayGM about one model, no engine involved (server/src/modelProbe.ts) */
export interface ModelProbe {
  model: string
  legs: Array<{ door: 'anthropic' | 'openai'; url: string; status: number | null; ok: boolean; ms: number; message?: string; retryAfter?: string }>
  verdict: string
  side: 'gateway' | 'bitbull' | 'key' | 'network' | 'unclear'
}

/** The BitBull Pound (server/src/pound.ts): a project's dogs and the model each one runs on */
export type PoundRole = 'alpha' | 'coder' | 'reviewer' | 'tester' | 'researcher'
export interface PoundConfig {
  enabled: boolean
  /** '' = not in this pound (for alpha: whatever model the chat is on) */
  models: Record<PoundRole, string>
  /** dogs left out for now (their model is remembered); never the Alpha Dog */
  off?: Exclude<PoundRole, 'alpha'>[]
  separateChats: boolean
  autoReview: boolean
}
export interface PoundRoleInfo {
  id: PoundRole
  label: string
  does: string
  access: 'read' | 'write'
}
export interface PoundJob {
  id: string
  role: PoundRole
  task: string
  startedAt: number
  finishedAt: number | null
  runs: Array<{ role: PoundRole; label: string; model: string; sessionId: string; status: 'running' | 'done' | 'error' | 'stopped'; costUsd: number; ms: number; error?: string }>
}

/** QA Hound's model benchmark (server/src/houndBench.ts): which models may be behind an approval */
export interface HoundBench {
  version: number
  total: number
  pass: { caught: number; falseAlarms: number }
  results: Array<{ model: string; ranAt: number; caught: number; total: number; falseAlarms: number; missed: string[]; costUsd: number; grade: boolean; error?: string }>
  running: Array<{ model: string; startedAt: number; step: string }>
}

/** A model on Ditto Router (server/src/router.ts) */
export interface RouterModel {
  id: string
  name: string
  price?: { input: number; output: number }
  contextLength?: number
  owner?: string
}

export interface RepoInfo {
  path: string
  name: string
  branch: string | null
  detached: boolean
  ahead: number
  behind: number
  upstream: string | null
  changed: number
  untracked: number
  staged: number
  conflicts: number
  remote: string | null
  head: { sha: string; subject: string; author: string; when: string } | null
  branches: RepoBranch[]
  stashes: number
  error?: string
}
export interface NetworkState {
  proxied: boolean
  allowlist: string[]
  /** open because a feature that needs them is on (Telegram's API while a bot token is set) */
  builtIn?: { host: string; why: string }[]
  approved: { host: string; scope: 'host' | 'domain'; approvedAt: string; reason?: string }[]
  requests: NetworkRequest[]
  blocked: { host: string; count: number; firstAt: string; lastAt: string }[]
  /** never reachable and never approvable: wallets, brokers, banks (server/src/hardBlock.ts) */
  hardBlock?: { id: string; label: string; domains: string[] }[]
}

export const getToken = () => {
  try { return localStorage.getItem(TOKEN_KEY) ?? '' } catch { return '' }
}
export const clearToken = () => {
  try { localStorage.removeItem(TOKEN_KEY) } catch { /* ignore */ }
}
export const setToken = (t: string) => {
  try { localStorage.setItem(TOKEN_KEY, t) } catch { /* ignore */ }
}

export class Unauthorized extends Error {}

async function req<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${getToken()}`, ...(init.headers ?? {}) },
  })
  if (res.status === 401) throw new Unauthorized('unauthorized')
  if (!res.ok) throw new Error(`${res.status} ${await res.text()}`)
  return res.json() as Promise<T>
}

async function keyReq<T>(path: string, init: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    ...init,
    headers: { 'content-type': 'application/json', authorization: `Bearer ${getToken()}`, ...(init.headers ?? {}) },
  })
  if (res.status === 401) throw new Unauthorized('unauthorized')
  const body = (await res.json().catch(() => ({}))) as T & { error?: string; code?: string }
  if (!res.ok) throw new DittoKeyError(body.error ?? res.statusText, body.code ?? 'error')
  return body
}

/** Errors from the server come back as {"error": "..."}: show the message, not the JSON. */
async function failText(res: Response) {
  const t = await res.text()
  try {
    return (JSON.parse(t) as { error?: string }).error ?? t
  } catch {
    return t
  }
}

export interface VoiceInfo {
  tts: { engine: 'piper'; available: boolean; voices: { id: string; name: string; accent: 'UK' | 'US'; gender: 'female' | 'male'; licence: string; available: boolean }[] }
  stt: { model: string | null; price: { input: number; output: number } | null }
  limits: { maxSeconds: number; maxChars: number }
}

export const api = {
  config: () => req<AppConfig>('/api/config'),
  models: (refresh = false) => req<{ models: Model[]; router?: { configured: boolean; count: number; error: string | null } }>(`/api/models${refresh ? '?refresh=1' : ''}`),
  model: (id: string) => req<{ model: ModelDetail }>(`/api/models/${encodeURIComponent(id)}`),
  probeModel: (model: string) => req<ModelProbe>('/api/models/probe', { method: 'POST', body: JSON.stringify({ model }) }),
  sessions: () => req<{ sessions: Session[] }>('/api/sessions'),
  session: (id: string) =>
    req<{ session: Session; messages: Message[]; running: boolean; turnId: string | null }>(`/api/sessions/${id}`),
  createSession: (engine: EngineId, model: string, projectId?: string | null) =>
    req<{ session: Session }>('/api/sessions', { method: 'POST', body: JSON.stringify({ engine, model, projectId }) }),
  moveSession: (id: string, projectId: string | null) =>
    req<{ session: Session }>(`/api/sessions/${id}`, { method: 'PATCH', body: JSON.stringify({ projectId }) }),
  projects: () => req<{ projects: Project[] }>('/api/projects'),
  archiveProject: (id: string, archived: boolean) =>
    req<{ project: Project }>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify({ archived }) }),
  archiveSession: (id: string, archived: boolean) =>
    req<{ session: Session }>(`/api/sessions/${id}`, { method: 'PATCH', body: JSON.stringify({ archived }) }),
  createProject: (p: ProjectInput) => req<{ project: Project }>('/api/projects', { method: 'POST', body: JSON.stringify(p) }),
  dittoSyncNow: (id: string) => req<{ sessionId: string; turnId: string }>(`/api/projects/${id}/ditto-sync`, { method: 'POST' }),
  updateProject: (id: string, p: Partial<ProjectInput>) =>
    req<{ project: Project }>(`/api/projects/${id}`, { method: 'PATCH', body: JSON.stringify(p) }),
  deleteProject: (id: string) => req(`/api/projects/${id}`, { method: 'DELETE' }),
  createBot: (b: { name: string; description?: string; instructions?: string; color?: string } & Partial<BotMeta>) =>
    req<{ project: Project }>('/api/bots', { method: 'POST', body: JSON.stringify(b) }),
  setBot: (id: string, b: Partial<BotMeta>) => req<{ project: Project }>(`/api/projects/${id}/bot`, { method: 'PUT', body: JSON.stringify(b) }),
  // the page says which time zone its computer is in: calendar times are shown and proposed in it
  mail: () => req<MailState>(`/api/mail?tz=${encodeURIComponent(Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC')}`),
  calendarConnect: (id: string) => req<{ signIn: MsSignIn }>(`/api/calendar/${id}/connect`, { method: 'POST' }),
  /** a Gmail mailbox's calendar: hands back Google's sign-in page, which returns to this address with a code */
  calendarConnectGoogle: (id: string) => req<{ google: { url: string } }>(`/api/calendar/${id}/connect`, { method: 'POST', body: JSON.stringify({ origin: window.location.origin }) }),
  calendarGoogleClient: (clientId: string, clientSecret: string) => req<MailState>('/api/calendar/google/client', { method: 'POST', body: JSON.stringify({ clientId, clientSecret }) }),
  calendarGoogleFinish: (state: string, code: string) => req<{ connected: string; state: MailState }>('/api/calendar/google/finish', { method: 'POST', body: JSON.stringify({ state, code }) }),
  /** a Krystal (cPanel) mailbox's own calendar: no sign-in, it uses the mailbox's password; server = where cPanel says the calendar lives, when it isn't the mail server */
  calendarConnectDav: (id: string, server?: string) => req<{ connected: string; state: MailState }>(`/api/calendar/${id}/connect`, { method: 'POST', body: JSON.stringify(server ? { server } : {}) }),
  calendarDisconnect: (id: string) => req<MailState>(`/api/calendar/${id}`, { method: 'DELETE' }),
  calendarChange: (id: string, action: 'approve' | 'decline') => req<MailState>(`/api/calendar/changes/${id}`, { method: 'POST', body: JSON.stringify({ action }) }),
  discord: () => req<DiscordState>('/api/discord'),
  discordToken: (token: string) => req<DiscordState>('/api/discord/token', { method: 'POST', body: JSON.stringify({ token }) }),
  discordRemove: () => req<DiscordState>('/api/discord/token', { method: 'DELETE' }),
  discordAvailable: () => req<{ guilds: DiscordGuild[] }>('/api/discord/available'),
  discordChannels: (channels: string[]) => req<DiscordState>('/api/discord/channels', { method: 'PUT', body: JSON.stringify({ channels }) }),
  /** /ditto in a conversation: whether a guarded bot's chat may save to Ditto (server/src/dittoMode.ts) */
  sessionDitto: (id: string, cmd: 'on' | 'off' | 'status') => req<{ on: boolean; guarded: boolean; text: string }>(`/api/sessions/${id}/ditto`, { method: 'POST', body: JSON.stringify({ cmd }) }),
  everyframe: () => req<EveryframeState>('/api/everyframe'),
  everyframeConnect: () => req<{ url: string; state: EveryframeState }>('/api/everyframe/connect', { method: 'POST', body: JSON.stringify({ origin: window.location.origin }) }),
  everyframeFinish: (state: string, code: string) => req<EveryframeState>('/api/everyframe/finish', { method: 'POST', body: JSON.stringify({ state, code }) }),
  everyframeDisconnect: () => req<EveryframeState>('/api/everyframe', { method: 'DELETE' }),
  everyframeDecide: (id: string, action: 'approve' | 'decline') => req<EveryframeState>(`/api/everyframe/requests/${id}`, { method: 'POST', body: JSON.stringify({ action }) }),
  discordMeStart: () => req<{ ok: boolean }>('/api/discord/me/start', { method: 'POST' }),
  discordMeView: () => req<DiscordView>('/api/discord/me/view'),
  discordMeInput: (v: { click?: { x: number; y: number }; text?: string; key?: string }) => req<{ ok: boolean }>('/api/discord/me/input', { method: 'POST', body: JSON.stringify(v) }),
  discordMeCancel: () => req<DiscordState>('/api/discord/me/cancel', { method: 'POST' }),
  discordMeRemove: () => req<DiscordState>('/api/discord/me', { method: 'DELETE' }),
  discordMeAdd: (link: string, whole = false) => req<DiscordState>('/api/discord/me/channels', { method: 'POST', body: JSON.stringify({ link, whole }) }),
  discordMeDrop: (id: string) => req<DiscordState>(`/api/discord/me/channels/${id}`, { method: 'DELETE' }),
  tgAccount: () => req<TgAccountState>('/api/telegram-account'),
  tgAccountStart: (v: { apiId?: string; apiHash?: string }) => req<TgAccountState>('/api/telegram-account/start', { method: 'POST', body: JSON.stringify(v) }),
  tgAccountPassword: (password: string) => req<TgAccountState>('/api/telegram-account/password', { method: 'POST', body: JSON.stringify({ password }) }),
  tgAccountCancel: () => req<TgAccountState>('/api/telegram-account/cancel', { method: 'POST' }),
  tgAccountRemove: () => req<TgAccountState>('/api/telegram-account', { method: 'DELETE' }),
  tgAccountAvailable: () => req<{ chats: { chatId: number; title: string; kind: string }[] }>('/api/telegram-account/available'),
  tgAccountChats: (chats: number[]) => req<TgAccountState>('/api/telegram-account/chats', { method: 'PUT', body: JSON.stringify({ chats }) }),
  mailAdd: (v: { provider: string; address: string; password: string; host?: string; label?: string }) => req<MailState>('/api/mail/accounts', { method: 'POST', body: JSON.stringify(v) }),
  mailMicrosoftStart: (v: { address: string; clientId?: string; label?: string }) => req<{ signIn: MsSignIn }>('/api/mail/microsoft/start', { method: 'POST', body: JSON.stringify(v) }),
  mailMicrosoftStatus: (id: string) => req<{ signIn: MsSignIn; state?: MailState }>(`/api/mail/microsoft/${id}`),
  mailRemove: (id: string) => req<MailState>(`/api/mail/accounts/${id}`, { method: 'DELETE' }),
  mailTest: (id: string) => req<{ ok: boolean; text: string; state: MailState }>(`/api/mail/accounts/${id}/test`, { method: 'POST' }),
  mailDraft: (id: string, action: 'save' | 'decline', edit?: { to?: string[]; subject?: string; body?: string }) =>
    req<MailState>(`/api/mail/drafts/${id}`, { method: 'POST', body: JSON.stringify({ action, ...(edit ?? {}) }) }),
  botImportPrompt: () => req<{ prompt: string }>('/api/bots/import'),
  botImportPreview: (text: string, tz: string) =>
    req<{ bots: ImportedBot[]; problems: string[] }>('/api/bots/import/preview', { method: 'POST', body: JSON.stringify({ text, tz }) }),
  botImport: (text: string, tz: string, names: string[], dogs: Record<string, BotDog>) =>
    req<{ projects: Project[] }>('/api/bots/import', { method: 'POST', body: JSON.stringify({ text, tz, names, dogs }) }),
  integrations: () =>
    req<{ integrations: IntegrationInfo[]; builtIn?: BuiltInIntegration[]; atlasWorkflows: { file: string; title: string; inputs: string[] }[] }>('/api/integrations'),
  integrationStatus: () => req<{ integrations: IntegrationStatus[] }>('/api/integrations/status'),
  deleteSession: (id: string) => req(`/api/sessions/${id}`, { method: 'DELETE' }),
  renameSession: (id: string, title: string) =>
    req(`/api/sessions/${id}`, { method: 'PATCH', body: JSON.stringify({ title }) }),
  abort: (id: string) => req(`/api/sessions/${id}/abort`, { method: 'POST' }),
  skills: () => req<{ skills: { name: string; description: string }[] }>('/api/skills'),
  syncSkills: () => req<{ skills: { name: string }[] }>('/api/skills/sync', { method: 'POST' }),

  settings: () => req<{ groups: SettingGroup[] }>('/api/settings'),
  /** null or '' clears the UI value so .env applies again */
  updateSettings: (values: Record<string, string | null>) =>
    req<{ changed: string[]; groups: SettingGroup[] }>('/api/settings', { method: 'PUT', body: JSON.stringify({ values }) }),
  /** Background and sidebar colours (Settings → Appearance); saved in brand.json for every browser */
  saveAppearance: (scheme: Scheme) => req<Brand>('/api/appearance', { method: 'PUT', body: JSON.stringify({ scheme }) }),
  status: () => req<Status>('/api/status'),
  network: () => req<NetworkState>('/api/network'),
  links: () => req<{ available: boolean; links: LinkedFolder[] }>('/api/links'),
  folderChanges: () => req<{ changes: FolderChange[] }>('/api/folder-changes'),
  folderChange: (id: string) => req<FolderChangeDetail>(`/api/folder-changes/${id}`),
  decideFolderChange: (id: string, status: 'applied' | 'branch' | 'declined' | 'failed' | 'undone', message?: string, extra: { backup?: string; auto?: boolean } = {}) =>
    req<{ change: FolderChange; changes: FolderChange[] }>(`/api/folder-changes/${id}`, { method: 'POST', body: JSON.stringify({ status, message, ...extra }) }),
  claimFolderChange: (id: string) => req<{ ok: boolean }>(`/api/folder-changes/${id}/claim`, { method: 'POST' }),
  setLinkProject: (name: string, project: string | null, on: boolean) =>
    req<{ projects: string[] }>(`/api/links/${encodeURIComponent(name)}/projects`, { method: 'POST', body: JSON.stringify({ project, on }) }),
  vault: () => req<{ unlocked: boolean; exists: boolean; keys: string[]; file: string; waiting?: string[] }>('/api/vault'),
  vaultUnlock: (key: string) => req<{ unlocked: boolean; keys: string[]; moved: string[] }>('/api/vault/unlock', { method: 'POST', body: JSON.stringify({ key }) }),
  vaultLock: () => req<{ unlocked: boolean }>('/api/vault/lock', { method: 'POST' }),
  repos: (projectId: string) => req<{ repos: RepoInfo[] }>(`/api/projects/${projectId}/repos`),
  repoSources: (projectId: string) => req<{ linked: Array<{ ref: string; name: string }> }>(`/api/projects/${projectId}/repos/sources`),
  setRepoRemote: (projectId: string, repo: string, source: string, rename: boolean) =>
    req<{ ok: boolean; message: string; path?: string; repos: RepoInfo[] }>(`/api/projects/${projectId}/repos/remote`, {
      method: 'POST',
      body: JSON.stringify({ repo, source, rename }),
    }),
  addRepo: (projectId: string, source: string) =>
    req<{ ok: boolean; message: string; path?: string; repos: RepoInfo[] }>(`/api/projects/${projectId}/repos/add`, {
      method: 'POST',
      body: JSON.stringify({ source }),
    }),
  syncRepo: (projectId: string, repo: string, fetchOnly = false) =>
    req<{ ok: boolean; message: string; repos: RepoInfo[] }>(`/api/projects/${projectId}/repos/sync`, {
      method: 'POST',
      body: JSON.stringify({ repo, fetchOnly }),
    }),
  /** A page the browser extension sent, waiting to be attached (server/src/captures.ts) */
  nextCapture: () => req<{ capture: { id: string; at: number; url: string; title: string; screenshot?: string; summary: string } | null }>('/api/captures/next'),
  /** Connect Ditto: start the sign-in, then poll its state (server/src/dittoConnect.ts) */
  dittoConnect: () => req<DittoConnectState>('/api/ditto/connect', { method: 'POST' }),
  dittoConnectState: () => req<DittoConnectState>('/api/ditto/connect'),
  saygmConnectState: () => req<SaygmConnectState>('/api/saygm/connect'),
  saygmConnect: (origin: string) => req<SaygmConnectState>('/api/saygm/connect', { method: 'POST', body: JSON.stringify({ origin }) }),
  saygmDisconnect: () => req<SaygmConnectState>('/api/saygm/disconnect', { method: 'POST' }),
  leadpoet: () => req<LeadpoetState>('/api/leadpoet'),
  leadpoetConnect: (o: { origin: string; access: 'read' | 'edit'; send: boolean }) => req<LeadpoetState>('/api/leadpoet/connect', { method: 'POST', body: JSON.stringify(o) }),
  leadpoetFinish: (url: string) => req<LeadpoetState>('/api/leadpoet/finish', { method: 'POST', body: JSON.stringify({ url }) }),
  leadpoetDisconnect: () => req<LeadpoetState>('/api/leadpoet/disconnect', { method: 'POST' }),
  telegram: () => req<TelegramState>('/api/telegram'),
  telegramPair: () => req<TelegramState>('/api/telegram/pair', { method: 'POST' }),
  telegramCancelPair: () => req<TelegramState>('/api/telegram/pair', { method: 'DELETE' }),
  telegramUnpair: () => req<TelegramState>('/api/telegram/unpair', { method: 'POST' }),
  telegramTest: () => req<{ ok: boolean }>('/api/telegram/test', { method: 'POST' }),
  schedules: () => req<{ schedules: Schedule[]; max: number }>('/api/schedules'),
  createSchedule: (s: ScheduleInput) => req<Schedule>('/api/schedules', { method: 'POST', body: JSON.stringify(s) }),
  updateSchedule: (id: string, s: Partial<ScheduleInput>) => req<Schedule>(`/api/schedules/${id}`, { method: 'PATCH', body: JSON.stringify(s) }),
  deleteSchedule: (id: string) => req<{ ok: boolean }>(`/api/schedules/${id}`, { method: 'DELETE' }),
  runSchedule: (id: string) => req<{ turnId: string; schedule: Schedule }>(`/api/schedules/${id}/run`, { method: 'POST' }),
  /** offset: minutes east of UTC, so days end at the owner's midnight */
  balances: (refresh = false) => req<Balances>(`/api/balances${refresh ? '?refresh=1' : ''}`),
  /** chats whose messages or pasted text contain q */
  searchChats: (q: string) => req<{ hits: { sessionId: string; where: 'message' | 'pasted'; snippet: string }[] }>(`/api/search?q=${encodeURIComponent(q)}`),
  pastedText: (sessionId: string, path: string) => req<{ text: string }>(`/api/sessions/${sessionId}/pasted?path=${encodeURIComponent(path)}`),
  usage: (days: number) => req<UsageReport>(`/api/usage?days=${days}&offset=${-new Date().getTimezoneOffset()}`),
  /** Help's own chat: one question, the whole answer back (the scripts API, POST /api/v1/chat) */
  helpChat: (message: string, sessionId?: string) =>
    req<{ sessionId: string; text: string; errors: string[] }>('/api/v1/chat', { method: 'POST', body: JSON.stringify({ message, ...(sessionId ? { sessionId } : {}) }) }),
  /** Notices that SayGM or Ditto changed something, a key lapsed, or a newer BitBull is out */
  compat: (refresh = false) => req<{ checkedAt: string | null; notices: CompatNotice[] }>(`/api/compat${refresh ? '?refresh=1' : ''}`),
  /** Provider keys in Ditto: list, save (or copy BitBull's SayGM key), turn on/off, remove */
  dittoKeys: () => keyReq<DittoKeys>('/api/ditto/keys'),
  saveDittoKey: (body: { provider: string; key?: string; label?: string; fromSaygm?: boolean }) =>
    keyReq<DittoKeySaved>('/api/ditto/keys', { method: 'POST', body: JSON.stringify(body) }),
  setDittoKeyEnabled: (id: string, enabled: boolean) =>
    keyReq<{ key: DittoKeys['keys'][number] }>(`/api/ditto/keys/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ enabled }) }),
  removeDittoKey: (id: string) => keyReq<{ ok: true }>(`/api/ditto/keys/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  routerModels: (refresh = false) =>
    req<{ configured: boolean; background: 'saygm' | 'ditto-router'; model: string; active: boolean; models: RouterModel[]; error?: string }>(
      `/api/router/models${refresh ? '?refresh=1' : ''}`,
    ),
  /** Ask Ditto Review to review a branch's open PR ("@ditto review" on GitHub) */
  dittoReview: (projectId: string, repo: string, branch: string) =>
    req<{ ok: boolean; message: string; prUrl?: string; needsPr?: boolean; compareUrl?: string }>(`/api/projects/${projectId}/repos/ditto-review`, {
      method: 'POST',
      body: JSON.stringify({ repo, branch }),
    }),
  startSwarm: (body: { sessionId: string; target: string; models: string[]; focus: Swarm['focus']; options?: Partial<HoundOptions> }) =>
    req<{ swarm: Swarm }>('/api/swarm', { method: 'POST', body: JSON.stringify(body) }),
  swarm: (id: string) => req<{ swarm: Swarm }>(`/api/swarm/${id}`),
  resumeSwarm: (id: string, pick: { models?: string[]; primaryModel?: string }) => req<{ swarm: Swarm }>(`/api/swarm/${id}/resume`, { method: 'POST', body: JSON.stringify(pick) }),
  stopSwarm: (id: string) => req<{ swarm: Swarm }>(`/api/swarm/${id}/stop`, { method: 'POST' }),
  houndBench: () => req<HoundBench>('/api/hound/bench'),
  pound: (projectId: string) => req<{ pound: PoundConfig; roles: PoundRoleInfo[] }>(`/api/projects/${projectId}/pound`),
  savePound: (projectId: string, pound: PoundConfig) => req<{ pound: PoundConfig }>(`/api/projects/${projectId}/pound`, { method: 'PUT', body: JSON.stringify(pound) }),
  poundJobs: (sessionId: string) => req<{ jobs: PoundJob[] }>(`/api/sessions/${sessionId}/pound`),
  startHoundBench: (model: string) => req<HoundBench & { ok: boolean; message: string }>('/api/hound/bench', { method: 'POST', body: JSON.stringify({ model }) }),
  houndQuotes: (projectId: string, items: Array<{ path: string; line?: number; quote?: string }>) =>
    req<{ results: Array<{ evidence: 'verified' | 'mismatch' | 'none'; line?: number }> }>(`/api/projects/${projectId}/hound/quotes`, { method: 'POST', body: JSON.stringify({ items }) }),
  swarms: (sessionId: string) => req<{ swarms: Swarm[] }>(`/api/swarm?sessionId=${encodeURIComponent(sessionId)}`),
  repoDiff: (projectId: string, repo: string, base?: string) =>
    req<{ stat: string }>(`/api/projects/${projectId}/repos/diff?repo=${encodeURIComponent(repo)}${base ? `&base=${encodeURIComponent(base)}` : ''}`),
  decideNetwork: (id: string, decision: 'host' | 'domain' | 'deny') =>
    req<NetworkState>(`/api/network/requests/${id}`, { method: 'POST', body: JSON.stringify({ decision }) }),
  cathedralRequests: () => req<{ requests: CathedralRequest[] }>('/api/cathedral/requests'),
  decideCathedral: (id: string, decision: 'approve' | 'deny') =>
    req<{ request: CathedralRequest; requests: CathedralRequest[] }>(`/api/cathedral/requests/${id}`, { method: 'POST', body: JSON.stringify({ decision }) }),
  allowNetwork: (host: string, scope: 'host' | 'domain') =>
    req<NetworkState>('/api/network/approved', { method: 'POST', body: JSON.stringify({ host, scope }) }),
  revokeNetwork: (host: string, scope: 'host' | 'domain') =>
    req<NetworkState>(`/api/network/approved/${encodeURIComponent(host)}?scope=${scope}`, { method: 'DELETE' }),
  voice: () => req<VoiceInfo>('/api/voice'),
  /** WAV of the text in a Piper voice (server/src/voice.ts) */
  speak: async (text: string, voice: string, speed = 1): Promise<Blob> => {
    const res = await fetch('/api/voice/speak', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${getToken()}` },
      body: JSON.stringify({ text, voice, speed }),
    })
    if (res.status === 401) throw new Unauthorized('unauthorized')
    if (!res.ok) throw new Error(await failText(res))
    return res.blob()
  },
  /** A WAV recording → its words, by a Gemini model on SayGM */
  transcribe: async (wav: Blob): Promise<{ text: string; model: string; seconds: number; costUsd?: number }> => {
    const res = await fetch('/api/voice/transcribe', { method: 'POST', headers: { 'content-type': 'audio/wav', authorization: `Bearer ${getToken()}` }, body: wav })
    if (res.status === 401) throw new Unauthorized('unauthorized')
    if (!res.ok) throw new Error(await failText(res))
    return res.json()
  },
  modelUsage: () => req<{ usage: ModelUsage[] }>('/api/models/usage'),
  advise: (task: string, strong = false) => req<Advice>('/api/models/advise', { method: 'POST', body: JSON.stringify({ task, strong }) }),
  refreshModels: () => req<{ models: Model[] }>('/api/models/refresh', { method: 'POST' }),
  async upload(id: string, files: File[]): Promise<Uploaded[]> {
    const fd = new FormData()
    for (const f of files) fd.append('file', f)
    const res = await fetch(`/api/sessions/${id}/files`, { method: 'POST', headers: { authorization: `Bearer ${getToken()}` }, body: fd })
    if (res.status === 401) throw new Unauthorized('unauthorized')
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Upload failed (${res.status})`)
    return (await res.json()).files
  },

  /** Add files/folders to a project's workspace ("general" = the workspace for unfiled chats). */
  async uploadProjectFiles(projectId: string, items: { file: File; path: string }[], target: string, overwrite = false) {
    const fd = new FormData()
    for (const it of items) {
      fd.append('file', it.file)
      fd.append('path', it.path)
    }
    fd.append('target', target)
    if (overwrite) fd.append('overwrite', '1')
    const res = await fetch(`/api/projects/${projectId}/files`, { method: 'POST', headers: { authorization: `Bearer ${getToken()}` }, body: fd })
    if (res.status === 401) throw new Unauthorized('unauthorized')
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? `Upload failed (${res.status})`)
    return (await res.json()) as { saved: string[]; skipped: string[] }
  },
  /** Files mirrored to Hippius for a project ("general" = the unfiled workspace) */
  storedFiles: (projectId: string) => req<{ files: StoredFile[]; enabled: boolean }>(`/api/projects/${projectId}/stored`),
  restoreStored: (id: string) => req<{ path: string; verified: boolean }>(`/api/stored/${id}/restore`, { method: 'POST' }),
  retryStored: (id: string) => req<{ ok: boolean }>(`/api/stored/${id}/retry`, { method: 'POST' }),
  newStorageKey: () => req<{ key: string }>('/api/storage/key', { method: 'POST' }),

  /** Files this chat's replies made or changed, newest first */
  outputs: (sessionId: string) => req<{ projectId: string; files: OutputFile[]; host: string | null }>(`/api/sessions/${sessionId}/outputs`),
  /** Download workspace paths: one file as itself, a folder or several paths as a .zip. Resolves to the saved name. */
  download: async (projectId: string, paths: string[]): Promise<string> => {
    const q = (paths.length ? paths : ['']).map((p) => `path=${encodeURIComponent(p)}`).join('&')
    const res = await fetch(`/api/projects/${projectId}/download?${q}`, { headers: { authorization: `Bearer ${getToken()}` } })
    if (res.status === 401) throw new Unauthorized('unauthorized')
    if (!res.ok) throw new Error(await failText(res))
    return saveResponse(res, paths.length === 1 ? paths[0].split('/').pop() || 'download' : 'bitbull-files.zip')
  },
  projectFiles: (projectId: string, dir = '') =>
    req<{ dir: string; entries: FileEntry[]; container: string; host: string | null }>(`/api/projects/${projectId}/files?dir=${encodeURIComponent(dir)}`),

  /** Chat export for pasting into another agent: format md (default) or json */
  async exportChat(id: string, format: 'md' | 'json' = 'md', opts: { tools?: boolean; activity?: boolean; exchange?: string; compact?: boolean } = {}) {
    const q = new URLSearchParams({ format, tools: opts.tools === false ? '0' : '1', activity: opts.activity === false ? '0' : '1', ...(opts.exchange ? { exchange: opts.exchange } : {}), ...(opts.compact ? { compact: '1' } : {}) })
    const res = await fetch(`/api/sessions/${id}/export?${q}`, { headers: { authorization: `Bearer ${getToken()}` } })
    if (res.status === 401) throw new Unauthorized('unauthorized')
    if (!res.ok) throw new Error(`Export failed (${res.status})`)
    return res.text()
  },

  /** Start a turn without streaming it; follow it with `follow()`. */
  startTurn: (id: string, message: string, model: string, attachments: string[] = [], plan = false) =>
    req<{ turnId: string; sessionId: string }>(`/api/sessions/${id}/messages?stream=0`, {
      method: 'POST',
      body: JSON.stringify({ message, model, attachments, plan }),
    }),

  /**
   * Attach to a turn's event stream from `from` (the last sequence number we have) and
   * read it until it ends. Resolves `{ended:true}` when the *turn* finished and
   * `{ended:false}` when the connection did — the caller re-attaches in that case.
   */
  async follow(
    id: string,
    turnId: string,
    from: number,
    onEvent: (e: AgentEvent, seq: number) => void,
    signal?: AbortSignal,
  ): Promise<{ ended: boolean; seq: number }> {
    const q = new URLSearchParams({ turnId, from: String(from) })
    const res = await fetch(`/api/sessions/${id}/stream?${q}`, { headers: { authorization: `Bearer ${getToken()}` }, signal })
    if (res.status === 401) throw new Unauthorized('unauthorized')
    if (!res.ok || !res.body) throw new Error(`${res.status} ${await res.text()}`)
    return readEvents(res.body, from, onEvent)
  },

  /**
   * Follow a turn to its end, re-attaching where we left off if the connection drops
   * (sleep, tunnel blip, flaky mobile data). The turn keeps running on the server either way.
   */
  async followUntilDone(
    id: string,
    turnId: string,
    from: number,
    onEvent: (e: AgentEvent, seq: number) => void,
    signal?: AbortSignal,
  ): Promise<number> {
    let seq = from
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await api.follow(id, turnId, seq, (e, s) => { seq = Math.max(seq, s); onEvent(e, s) }, signal)
        if (r.ended) return seq
      } catch (e) {
        if (signal?.aborted) return seq
        if (e instanceof Unauthorized || attempt >= 5) throw e
      }
      if (signal?.aborted) return seq
      if (attempt >= 5) throw new Error('Lost the connection to this turn. It may still be running: reopen the chat to catch up.')
      await new Promise((r) => setTimeout(r, Math.min(8000, 500 * 2 ** attempt)))
    }
  },

  /** Start a turn and follow it to the end. */
  async run(
    id: string,
    input: { message: string; model: string; attachments?: string[]; plan?: boolean },
    onEvent: (e: AgentEvent, seq: number) => void,
    opts: { signal?: AbortSignal; onTurn?: (turnId: string) => void } = {},
  ) {
    const { turnId } = await api.startTurn(id, input.message, input.model, input.attachments ?? [], input.plan ?? false)
    opts.onTurn?.(turnId)
    await api.followUntilDone(id, turnId, 0, onEvent, opts.signal)
  },
}

/** Reads an SSE body: `id:` carries the sequence number, `data:` the event JSON. */
async function readEvents(
  body: ReadableStream<Uint8Array>,
  from: number,
  onEvent: (e: AgentEvent, seq: number) => void,
): Promise<{ ended: boolean; seq: number }> {
  const reader = body.getReader()
  const decoder = new TextDecoder()
  let buf = ''
  let seq = from
  let ended = false
  for (;;) {
    const { value, done } = await reader.read()
    if (done) break
    buf += decoder.decode(value, { stream: true })
    let i: number
    while ((i = buf.indexOf('\n\n')) >= 0) {
      const chunk = buf.slice(0, i)
      buf = buf.slice(i + 2)
      let data = ''
      for (const line of chunk.split('\n')) {
        if (line.startsWith('data:')) data += (data ? '\n' : '') + line.slice(5).trimStart()
        else if (line.startsWith('id:')) seq = Number(line.slice(3).trim()) || seq
      }
      if (!data) continue // heartbeat
      const ev = JSON.parse(data) as AgentEvent
      if (ev.type === 'end') {
        ended = true
        continue
      }
      onEvent(ev, seq)
    }
  }
  return { ended, seq }
}

/** QA Hound's sandbox options (server/src/hound.ts, cleanMachine.ts), next to HoundOptions */
export interface HoundRoomOptions {
  sandbox: boolean
  sandboxSize?: string
  cleanMachine: { enabled: boolean; install: string; build: string; test: string; allowHosts: string[]; size?: string }
}
/** The clean-machine certificate saved with a QA Hound verdict (server/src/cleanMachine.ts) */
export interface CleanMachineCertificate {
  id: string
  result: 'pass' | 'fail' | 'incomplete'
  repo: { path: string; remote?: string; commit: string; uncommittedChanges: number }
  commands: Array<{ step: 'install' | 'build' | 'test'; command: string; state: string; exitCode: number | null; ok: boolean; durationMs?: number | null; note?: string; stdoutSha256?: string; stderrSha256?: string }>
  room: { sandboxId: string; size: string; image: string | null; imageDigest: string | null; network: 'closed' | 'allowlist'; allowHosts: string[]; createReceiptUrl: string | null; maxSpendUsd: string | null }
  startedAt: string
  finishedAt: string
  receiptHead: { count: number | null; n: number | null; sha256: string | null; from: string }
  verify: { ok: boolean | null; notChecked: string[]; error?: string }
  evidence: { path?: string; error?: string }
  deleted: boolean
  failure?: string
  files?: { json: string; md: string }
}
/** What a QA Hound run did in Cathedral rooms */
export interface SwarmRooms {
  sandbox?: { sandboxId?: string; image?: string; imageDigest?: string; receiptHead?: { n: number | null; sha256: string | null }; deleted?: boolean; error?: string }
  sandboxError?: string
  cleanMachine?: 'running' | 'done'
  certificate?: CleanMachineCertificate
  cleanMachineError?: string
}
