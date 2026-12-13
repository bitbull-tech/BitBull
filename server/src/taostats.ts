/**
 * Taostats for bots.
 *
 * The coder side reaches Taostats from its shell (the taostats-api skill and TAOSTATS_API_KEY).
 * A bot has no shell, and the web tool can't send the key, so a bot ticked for Taostats asks
 * BitBull instead: BitBull holds the key and makes the call. Read-only by construction: GET, to
 * api.taostats.io, on the /v1 API, and nothing else. The key is never in what comes back.
 *
 * The rules are the v1 API's (skills/taostats-api): raw key in Authorization with no "Bearer",
 * paths under /v1/, limit at most 200, unknown parameters answered with a 400 that lists the
 * valid ones (passed back to the bot so it can fix the call).
 */
import { config } from "./config.js";

const HOST = "https://api.taostats.io";
const PATH = /^\/v1\/[A-Za-z0-9][A-Za-z0-9/_-]{0,180}$/;
const KEY = /^[a-z][a-z0-9_]{0,40}$/;
const MAX_CHARS = 60_000;

export const taostatsReady = () => !!config.integrations.taostats.apiKey;

type Fetch = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<{ status: number; text(): Promise<string> }>;
let doFetch: Fetch = (url, init) => fetch(url, init);
/** Tests only: stand in for Taostats. */
export function setTaostatsFetch(f: Fetch | null) {
  doFetch = f ?? ((url, init) => fetch(url, init));
}

/** The URL for a call, or why it can't be made. Nothing a bot passes can change the host, the method or the API version. */
export function taostatsUrl(path: string, params: Record<string, unknown> = {}): { url: string } | { error: string } {
  const p = String(path ?? "").trim();
  if (p.startsWith("/api/") || p.startsWith("api/")) return { error: "The old /api/ routes are switched off. Use the /v1/ route (the taostats-api skill's reference.md maps old to new)." };
  if (!PATH.test(p) || p.includes("//") || p.includes("..")) return { error: "path must be a Taostats v1 route such as /v1/subnets/pools or /v1/accounts/<address>: letters, digits, / _ and - only." };
  const q = new URLSearchParams();
  const entries = Object.entries(params && typeof params === "object" ? params : {});
  if (entries.length > 30) return { error: "Too many parameters." };
  for (const [k, v] of entries) {
    if (!KEY.test(k)) return { error: `"${String(k).slice(0, 40)}" isn't a parameter name.` };
    if (v === undefined || v === null || v === "") continue;
    if (!["string", "number", "boolean"].includes(typeof v)) return { error: `${k} must be text or a number.` };
    const s = String(v);
    if (s.length > 200 || /[\r\n\0]/.test(s)) return { error: `${k} is too long.` };
    if (k === "limit" && !(Number(s) >= 1 && Number(s) <= 200)) return { error: "limit is 1 to 200. Page with page=2, 3… until pagination.next_page is null." };
    q.set(k, s);
  }
  const qs = q.toString();
  return { url: `${HOST}${p}${qs ? `?${qs}` : ""}` };
}

export async function taostatsGet(path: string, params: Record<string, unknown> = {}): Promise<string> {
  const key = config.integrations.taostats.apiKey;
  if (!key) return "Taostats isn't set up in this BitBull: the owner adds a Taostats API key under Settings → Integrations → Taostats.";
  const u = taostatsUrl(path, params);
  if ("error" in u) return u.error;
  let status: number;
  let body: string;
  try {
    // the raw key, no "Bearer" (v1's rule); a named user agent, as the default one of some clients is refused
    const res = await doFetch(u.url, { headers: { Authorization: key, "User-Agent": "bitbull-agent/1.0", Accept: "application/json" }, signal: AbortSignal.timeout(25_000) });
    status = res.status;
    body = await res.text();
  } catch (e) {
    return `Couldn't reach Taostats (${e instanceof Error && e.name === "TimeoutError" ? "it took too long" : "network error"}). Try again shortly.`;
  }
  // belt and braces: nothing Taostats echoes can carry the key out
  body = body.split(key).join("[REDACTED]");
  if (status === 400) return `Taostats refused the call (400). Its message says what is valid; fix the call rather than retrying it:\n${body.slice(0, 2000)}`;
  if (status === 401 || status === 403) return "Taostats refused BitBull's key. Tell the owner: the key under Settings → Integrations → Taostats needs checking.";
  if (status === 404) return `Taostats has no route ${path} (404). Check it against the taostats-api skill's route list.`;
  if (status === 429) return "Taostats says too many requests. Wait a minute before the next call, and ask for less per call.";
  if (status < 200 || status >= 300) return `Taostats answered HTTP ${status}. ${body.slice(0, 300)}`;
  return body.length > MAX_CHARS ? `${body.slice(0, MAX_CHARS)}\n[cut at ${MAX_CHARS} characters: ask for fewer rows (limit) or a narrower window (block_start/block_end, timestamp_start/timestamp_end)]` : body;
}

/** What a bot with Taostats is told. */
export const TAOSTATS_GUIDE =
  "TAOSTATS IS CONNECTED FOR YOU. For any question about Bittensor data (prices, wallets and balances, the richest accounts, subnets, validators, stake), call taostats_get first (BitBull's own tool: bitbull_taostats_get or mcp__bitbull__taostats_get): give a /v1 route and its parameters, and BitBull makes the call with its key. It needs no shell, no web access and no key from you, so never tell the owner Taostats is unavailable because you lack those; if the tool itself refuses, quote what it said. Read-only. Account rankings are at /v1/accounts/leaderboard and one account's past balances at /v1/accounts/<address>/history. Routes you will use most: /v1/price, /v1/network/stats, /v1/subnets/pools, /v1/subnets/metrics, /v1/subnets/hyperparameters, /v1/subnets/metagraph (netuid), /v1/validators, /v1/accounts/<address>, /v1/subnets/stake-events, /v1/alpha/portfolio. Rules: limit is at most 200 and results come as {pagination, data}, so page with page=2, 3… until pagination.next_page is null; sort with order_by and order_dir; an unknown parameter gets a 400 whose message lists the valid ones; amounts are strings in RAO (1 TAO = 1,000,000,000 RAO), so convert before quoting TAO. The full route list is in your workspace at .claude/skills/taostats-api/reference.md when you need a route not named here.";
