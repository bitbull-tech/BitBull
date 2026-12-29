/**
 * AskLinus (asklinus.ai) as a model provider, next to SayGM (provider.ts decides which is the main one).
 *
 * What AskLinus documents (asklinus.ai/docs), and so what BitBull relies on:
 *   - OpenAI-compatible, at https://asklinus.ai/v1, key sent as a Bearer token.
 *   - GET /models lists its model ids. There is one, "asklinus": AskLinus routes each request
 *     to the model that fits it, so there is nothing to pick and no per-model price list.
 *   - POST /chat/completions with streaming and tool calls: what OpenCode uses.
 *   - GET /key/usage: the calling key's requests and spend today, and its limits.
 *   - 402 insufficient_credits when the balance can't cover a request.
 *
 * Not documented, so found out rather than assumed:
 *   - An Anthropic-style /v1/messages for the Claude Agent SDK engine. messagesServed() asks
 *     once with an empty body (which can't spend anything): 404 or 405 means it isn't there.
 *   - A balance. The docs put the balance on the account page; if /key/usage carries one it is
 *     shown, otherwise BitBull shows what the key spent today and says where the balance is.
 */
import { config } from "./config.js";
import { addBuiltIn } from "./egress.js";
import { db } from "./db.js";
import { vaultExists, vaultUnlocked, vaultValues } from "./vault.js";
import { ASKLINUS_PREFIX } from "./provider.js";

const host = () => {
  try {
    return new URL(config.asklinus.baseUrl).hostname;
  } catch {
    return "";
  }
};
// the proxy lets BitBull and the engines reach AskLinus only while there is a key for it
addBuiltIn(() => (config.asklinus.apiKey && host() ? [{ host: host(), why: "AskLinus (model provider)" }] : []));

export const asklinusReady = () => !!config.asklinus.apiKey;

/**
 * Is an AskLinus key saved but out of reach? Keys saved in Settings live in the vault, which locks
 * on every restart and doesn't say what it holds while locked. So BitBull notes (a flag, never the
 * key) that the AskLinus key is kept there, and can then say "AskLinus is off until you unlock"
 * instead of AskLinus silently vanishing from every model list after a deploy.
 */
const VAULTED = "asklinus_key_vaulted";
export function noteVaulted() {
  try {
    if (!vaultUnlocked()) return;
    const kept = !!vaultValues().ASKLINUS_API_KEY;
    const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(VAULTED) as { value?: string } | undefined;
    if ((row?.value === "1") !== kept) db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(VAULTED, kept ? "1" : "0");
  } catch {
    /* a note only */
  }
}
export function asklinusLocked(): boolean {
  noteVaulted();
  if (config.asklinus.apiKey || !vaultExists() || vaultUnlocked()) return false;
  try {
    return (db.prepare("SELECT value FROM meta WHERE key = ?").get(VAULTED) as { value?: string } | undefined)?.value === "1";
  } catch {
    return false;
  }
}
/** Where the Claude Agent SDK is pointed: the Anthropic-style base, without /v1. */
export const asklinusAnthropicBase = () => config.asklinus.anthropicBaseUrl || new URL(config.asklinus.baseUrl).origin;
const auth = () => ({ authorization: `Bearer ${config.asklinus.apiKey}`, accept: "application/json" });

let http: typeof fetch = (...a) => fetch(...a);
/** Tests only. */
export function setAsklinusFetch(f: typeof fetch | null) {
  http = f ?? ((...a) => fetch(...a));
  models = null;
  messages = null;
}

export interface AsklinusModel {
  id: string;
  name: string;
  contextLength?: number;
}
let models: { at: number; key: string; list: AsklinusModel[] } | null = null;
let lastError: string | null = null;
export const asklinusState = () => ({ configured: asklinusReady(), locked: asklinusLocked(), count: asklinusReady() ? (models?.list.length ?? 0) : 0, error: asklinusReady() ? lastError : null });

const pretty = (id: string) => (id === "asklinus" ? "AskLinus (auto-routing)" : `AskLinus · ${id}`);

/** AskLinus's model ids. With a key but no answer, its documented one, so a chat can still start. */
export async function asklinusModels(force = false): Promise<AsklinusModel[]> {
  const key = config.asklinus.apiKey;
  if (!key) return [];
  const sig = `${key.length}:${key.slice(-4)}:${config.asklinus.baseUrl}`;
  if (!force && models && models.key === sig && Date.now() - models.at < 10 * 60_000) return models.list;
  const fallback = [{ id: config.asklinus.model, name: pretty(config.asklinus.model) }];
  try {
    const res = await http(`${config.asklinus.baseUrl}/models`, { headers: auth(), signal: AbortSignal.timeout(12_000) });
    if (res.status === 401 || res.status === 403) throw new Error("AskLinus didn't accept the key");
    if (!res.ok) throw new Error(`AskLinus said ${res.status}`);
    const body = (await res.json()) as { data?: Array<Record<string, unknown>> };
    const list = (Array.isArray(body?.data) ? body.data : [])
      .filter((m) => typeof m.id === "string" && /^[A-Za-z0-9._:-]{1,80}$/.test(m.id as string))
      .slice(0, 50)
      .map((m) => ({ id: m.id as string, name: pretty(m.id as string), contextLength: Number(m.context_length ?? m.context_window ?? 0) || undefined }));
    lastError = null;
    models = { at: Date.now(), key: sig, list: list.length ? list : fallback };
  } catch (e) {
    const msg = e instanceof Error ? e.message : "";
    lastError = /^AskLinus /.test(msg) ? msg.slice(0, 200) : `Couldn't reach AskLinus${msg ? ` (${msg.slice(0, 120)})` : ""}`;
    console.error("[asklinus] Couldn't load AskLinus's model list:", lastError);
    // keep what was known; a wrong key still shows the model so the error surfaces where it is used
    models = { at: Date.now() - 9 * 60_000, key: sig, list: models?.key === sig ? models.list : fallback };
  }
  return models.list;
}
export const asklinusModelRef = (id: string) => `${ASKLINUS_PREFIX}${id}`;

/**
 * Does AskLinus serve Anthropic-style Messages, which the Claude Agent SDK engine needs?
 * Asked with an empty body, which no gateway can bill: a 404 or 405 means there is no such
 * endpoint; anything else (400, 401, 422…) means there is one. null = couldn't tell just now.
 */
let messages: { at: number; key: string; served: boolean | null } | null = null;
export async function messagesServed(): Promise<boolean | null> {
  const key = config.asklinus.apiKey;
  if (!key) return false;
  const sig = `${key.slice(-4)}:${asklinusAnthropicBase()}`;
  if (messages && messages.key === sig && Date.now() - messages.at < (messages.served === null ? 60_000 : 30 * 60_000)) return messages.served;
  let served: boolean | null = null;
  try {
    const res = await http(`${asklinusAnthropicBase()}/v1/messages`, {
      method: "POST",
      headers: { ...auth(), "content-type": "application/json", "anthropic-version": "2023-06-01" },
      body: "{}",
      signal: AbortSignal.timeout(10_000),
    });
    await res.text().catch(() => "");
    served = !(res.status === 404 || res.status === 405 || res.status === 501);
  } catch {
    served = null;
  }
  messages = { at: Date.now(), key: sig, served };
  return served;
}
