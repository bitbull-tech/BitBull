/**
 * Google calendars (Gmail and Google Workspace): the wire side of calendar.ts for a Gmail mailbox.
 *
 * An app password opens Gmail's mail but not its calendar: Google's calendar takes a Google
 * sign-in (OAuth) and nothing else. So the owner registers an OAuth client of their own in
 * Google Cloud, once, and each Gmail mailbox's calendar is connected by signing in at Google:
 *
 *   BitBull's page  ->  accounts.google.com (the owner signs in and approves, there)
 *                   ->  back to BitBull's own address with a one-time code
 *                   ->  BitBull swaps the code for tokens, server to server.
 *
 * Nothing is typed into BitBull except the client ID and secret, once. The password and the
 * second factor go to Google's page only.
 *
 * What is asked for: the events of the person's calendars (calendar.events), plus who signed
 * in, so a sign-in as the wrong Google account is caught and named. No mail, no contacts, no
 * Drive. BitBull then touches the primary calendar only.
 *
 * Every write passes sendUpdates=none: guests are recorded on the event and Google emails nobody.
 * Like the rest of calendar.ts, a write happens only when the owner approved that one change.
 */
import { createHash, randomBytes } from "node:crypto";
import { db } from "./db.js";
import { record } from "./activity.js";
import { MailError, mailSecret, setMailSecret, type MailAccount } from "./mail.js";
import { vaultUnlocked } from "./vault.js";
import type { CalEvent } from "./calendar.js";

const AUTH = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN = "https://oauth2.googleapis.com/token";
const API = "https://www.googleapis.com/calendar/v3/calendars/primary";
/** Reached by BitBull itself, and only while a Google calendar is connected or being connected (calendar.ts addBuiltIn). */
export const GOOGLE_HOSTS = ["oauth2.googleapis.com", "www.googleapis.com"];
const SCOPE = "https://www.googleapis.com/auth/calendar.events openid email";
const CLIENT_KEY = "google_client";
const SECRET_KEY = "google_client_secret";
const CLIENT_ID = /^\d{6,20}-[a-z0-9]{8,60}\.apps\.googleusercontent\.com$/;
const CLIENT_SECRET = /^[A-Za-z0-9_-]{16,120}$/;
const ADDRESS = /^[A-Za-z0-9._%+-]{1,64}@[A-Za-z0-9.-]{1,190}\.[A-Za-z]{2,24}$/;
const EVENT_ID = /^[A-Za-z0-9_-]{5,400}$/;

const oneLine = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\r\n\0]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");

function meta<T>(key: string, fallback: T): T {
  try {
    const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(key) as { value?: string } | undefined;
    return row?.value ? (JSON.parse(row.value) as T) : fallback;
  } catch {
    return fallback;
  }
}
const setMeta = (key: string, v: unknown) => db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key, JSON.stringify(v));

type J = Record<string, unknown>;
type GHttp = (method: string, url: string, headers: Record<string, string>, body?: string) => Promise<{ status: number; json: J }>;
const realHttp: GHttp = async (method, url, headers, body) => {
  const res = await fetch(url, { method, headers, ...(body !== undefined ? { body } : {}), redirect: "error", signal: AbortSignal.timeout(25_000) });
  return { status: res.status, json: (await res.json().catch(() => ({}))) as J };
};
let http: GHttp = realHttp;
/** Tests only: stand in for Google. */
export function setGoogleHttp(f: GHttp | null) {
  http = f ?? realHttp;
}

// ---------- the owner's OAuth client: registered once, in their own Google Cloud project ----------

const clientId = () => {
  const v = meta<{ clientId?: string } | null>(CLIENT_KEY, null)?.clientId ?? "";
  return CLIENT_ID.test(v) ? v : "";
};
const clientSecret = () => {
  const v = mailSecret(SECRET_KEY) ?? "";
  return CLIENT_SECRET.test(v) ? v : "";
};
/** What the page may know: the ID (it is not a secret) and whether a secret is saved. Never the secret. */
export const googleClientState = () => ({ clientId: clientId(), ready: !!clientId() && (vaultUnlocked() ? !!clientSecret() : true) });

export function setGoogleClient(id: string, secret: string) {
  const cid = String(id ?? "").trim();
  const sec = String(secret ?? "").trim();
  if (!CLIENT_ID.test(cid)) throw new MailError("That doesn't look like a Google client ID. It ends in .apps.googleusercontent.com and is shown on the client's page in Google Cloud.");
  if (!CLIENT_SECRET.test(sec)) throw new MailError("That doesn't look like a Google client secret. Copy it from the client's page in Google Cloud (it usually starts GOCSPX-).");
  if (!vaultUnlocked()) throw new MailError("Unlock the vault first: the client secret is kept there.");
  setMeta(CLIENT_KEY, { clientId: cid });
  setMailSecret(SECRET_KEY, sec);
  record({ level: "info", source: "config", message: "Google sign-in for calendars is set up (your own OAuth client)" });
}

// ---------- signing in ----------

interface Pending {
  accountId: string;
  address: string;
  verifier: string;
  redirect: string;
  until: number;
}
const pending = new Map<string, Pending>();
export const googleBusy = () => {
  for (const [k, p] of pending) if (p.until < Date.now()) pending.delete(k);
  return pending.size > 0;
};

/**
 * Where Google sends the browser back to: the address BitBull is open at, and nothing else.
 * It has to be this machine (http only for localhost, as Google itself requires) or an https address.
 */
export function redirectFor(origin: unknown): string {
  let u: URL;
  try {
    u = new URL(String(origin ?? ""));
  } catch {
    throw new MailError("BitBull couldn't tell which address it is open at.");
  }
  const local = u.hostname === "localhost" || u.hostname === "127.0.0.1";
  if (!(u.protocol === "https:" || (u.protocol === "http:" && local)) || u.username || u.pathname !== "/" || u.search || u.hash) throw new MailError("Google only sends a sign-in back to an https address, or to http://localhost on this computer. Open BitBull at http://localhost and try again.");
  return u.origin;
}

/** Start a sign-in for one Gmail mailbox's calendar: hands back Google's page to open. */
export function startGoogle(a: MailAccount, origin: unknown): { url: string } {
  if (!clientId()) throw new MailError("Google sign-in isn't set up yet: add your Google client ID and secret first.");
  if (!vaultUnlocked()) throw new MailError("Unlock the vault first: the sign-in is kept there.");
  if (!clientSecret()) throw new MailError("The Google client secret is missing from the vault. Enter the client ID and secret again.");
  const redirect = redirectFor(origin);
  googleBusy();
  if (pending.size >= 5) throw new MailError("Several Google sign-ins are already under way. Finish or wait for them first.");
  const state = `gcal_${randomBytes(18).toString("base64url")}`;
  const verifier = randomBytes(40).toString("base64url");
  pending.set(state, { accountId: a.id, address: a.address.toLowerCase(), verifier, redirect, until: Date.now() + 10 * 60_000 });
  const q = new URLSearchParams({
    client_id: clientId(),
    redirect_uri: redirect,
    response_type: "code",
    scope: SCOPE,
    // offline + consent: a refresh token, so the owner signs in once
    access_type: "offline",
    prompt: "consent",
    login_hint: a.address,
    state,
    code_challenge: createHash("sha256").update(verifier).digest("base64url"),
    code_challenge_method: "S256",
  });
  return { url: `${AUTH}?${q}` };
}

const emailOf = (idToken: unknown): string => {
  if (typeof idToken !== "string") return "";
  try {
    // straight from Google's token endpoint over TLS, and used only to compare addresses
    const c = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as J;
    return typeof c.email === "string" && ADDRESS.test(c.email) ? c.email.toLowerCase() : "";
  } catch {
    return "";
  }
};

const form = (o: Record<string, string>) => new URLSearchParams(o).toString();
const FORM = { "content-type": "application/x-www-form-urlencoded", accept: "application/json" };

/**
 * The browser came back from Google. Swap the code for tokens and prove the calendar opens;
 * `save` is told the refresh token only when everything checks out. Returns the mailbox's id.
 */
export async function finishGoogle(state: unknown, code: unknown, save: (accountId: string, refresh: string, access: string, expiresIn: number) => void): Promise<string> {
  googleBusy();
  const p = typeof state === "string" ? pending.get(state) : undefined;
  if (!p) throw new MailError("That Google sign-in isn't one BitBull started, or it ran out of time. Start it again from Mail and calendar.");
  pending.delete(String(state));
  if (typeof code !== "string" || !/^[A-Za-z0-9._~\/-]{10,2000}$/.test(code)) throw new MailError("Google didn't send back a usable code. Start the sign-in again.");
  let r: Awaited<ReturnType<GHttp>>;
  try {
    r = await http("POST", TOKEN, FORM, form({ grant_type: "authorization_code", code, client_id: clientId(), client_secret: clientSecret(), redirect_uri: p.redirect, code_verifier: p.verifier }));
  } catch {
    throw new MailError("Signed in, but BitBull couldn't reach Google to finish (oauth2.googleapis.com). If you have just updated, run Deploy and try again.");
  }
  const access = typeof r.json.access_token === "string" ? r.json.access_token : "";
  const refresh = typeof r.json.refresh_token === "string" ? r.json.refresh_token : "";
  if (!access) throw new MailError(`Google didn't complete the sign-in: ${oneLine(r.json.error_description, 200) || oneLine(r.json.error, 80) || `HTTP ${r.status}`}`);
  const who = emailOf(r.json.id_token);
  if (who && who !== p.address) throw new MailError(`You signed in to Google as ${who}, not ${p.address}, so nothing was changed. Start again and pick ${p.address} on Google's page (a private window helps if the browser keeps choosing the other account).`);
  if (!refresh) throw new MailError("Google signed you in but gave no lasting sign-in. Remove BitBull's access at myaccount.google.com/permissions, then connect again.");
  let c: Awaited<ReturnType<GHttp>>;
  try {
    c = await http("GET", `${API}/events?maxResults=1&singleEvents=true`, { authorization: `Bearer ${access}`, accept: "application/json" });
  } catch {
    throw new MailError("Signed in, but BitBull couldn't reach Google's calendar service (www.googleapis.com). If you have just updated, run Deploy and try again.");
  }
  if (c.status === 403) throw new MailError(`Signed in, but Google wouldn't open the calendar: ${apiError(c.json) || "access refused"}. In Google Cloud, check that the Google Calendar API is enabled for your project.`);
  if (c.status < 200 || c.status >= 300) throw new MailError(`Signed in, but Google wouldn't open the calendar (HTTP ${c.status}).`);
  if (!vaultUnlocked()) throw new MailError("The vault was locked before the sign-in could be saved. Unlock it and start again.");
  save(p.accountId, refresh, access, Math.max(60, Number(r.json.expires_in) || 3600));
  return p.accountId;
}

const apiError = (j: J) => oneLine(((j.error ?? {}) as { message?: unknown }).message, 200);

// ---------- tokens ----------

const tokens = new Map<string, { token: string; until: number }>();
export const dropGoogleTokens = () => tokens.clear();
export const keepGoogleToken = (id: string, token: string, expiresIn: number) => tokens.set(id, { token, until: Date.now() + expiresIn * 1000 - 120_000 });
const secretKey = (id: string) => `cal_${id}`;

async function tokenFor(a: MailAccount): Promise<string> {
  if (!vaultUnlocked()) throw new MailError("Calendars are locked: the sign-ins are in BitBull's vault, which locks when BitBull restarts. The owner unlocks it from BitBull's page.");
  const have = tokens.get(a.id);
  if (have && have.until > Date.now()) return have.token;
  const stored = (mailSecret(secretKey(a.id)) ?? "").replace(/^oauth:/, "");
  if (!stored || !clientId() || !clientSecret()) throw new MailError(`The calendar for ${a.label} isn't connected. The owner connects it under BitBull Bots → Mail.`);
  let r: Awaited<ReturnType<GHttp>>;
  try {
    r = await http("POST", TOKEN, FORM, form({ grant_type: "refresh_token", refresh_token: stored, client_id: clientId(), client_secret: clientSecret() }));
  } catch {
    throw new MailError("Couldn't reach Google to renew the calendar sign-in. Try again shortly.");
  }
  const access = typeof r.json.access_token === "string" ? r.json.access_token : "";
  if (!access) {
    const why = oneLine(r.json.error, 60);
    // invalid_grant after a week is the mark of a Google project still in "Testing"
    throw new MailError(`Google no longer accepts the saved calendar sign-in for ${a.label} (${why || `HTTP ${r.status}`}). The owner connects the calendar again under BitBull Bots → Mail.${why === "invalid_grant" ? " If this happens every week, the Google project is still in Testing: publish it (Google Auth Platform → Audience → Publish app)." : ""}`);
  }
  keepGoogleToken(a.id, access, Math.max(60, Number(r.json.expires_in) || 3600));
  return access;
}

async function api(a: MailAccount, method: string, pathAndQuery: string, body?: J): Promise<J> {
  const token = await tokenFor(a);
  let r: Awaited<ReturnType<GHttp>>;
  try {
    r = await http(method, `${API}${pathAndQuery}`, { authorization: `Bearer ${token}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) }, body ? JSON.stringify(body) : undefined);
  } catch {
    throw new MailError("Couldn't reach Google's calendar service. Try again shortly.");
  }
  if (r.status === 401) {
    tokens.delete(a.id);
    throw new MailError(`Google refused the calendar sign-in for ${a.label}. The owner connects the calendar again under BitBull Bots → Mail.`);
  }
  if (r.status === 404 || r.status === 410) throw new MailError("Google has no such event (it may have been deleted or moved).");
  if (r.status === 429) throw new MailError("Google says too many requests. Wait a minute.");
  if (r.status < 200 || r.status >= 300) throw new MailError(`Google's calendar service answered ${r.status}: ${apiError(r.json) || "no detail"}`);
  return r.json;
}

// ---------- events ----------

const moment = (v: unknown): { iso: string; allDay: boolean } => {
  const t = (v ?? {}) as { dateTime?: unknown; date?: unknown };
  if (typeof t.dateTime === "string") {
    const d = new Date(t.dateTime);
    return { iso: Number.isNaN(d.getTime()) ? "" : d.toISOString(), allDay: false };
  }
  if (typeof t.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(t.date)) return { iso: `${t.date}T00:00:00.000Z`, allDay: true };
  return { iso: "", allDay: false };
};
const person = (v: unknown) => {
  const p = (v ?? {}) as { displayName?: unknown; email?: unknown };
  return oneLine(p.displayName, 80) || oneLine(p.email, 120);
};
const toEvent = (g: J): CalEvent => {
  const s = moment(g.start);
  return {
    id: typeof g.id === "string" ? g.id : "",
    subject: oneLine(g.summary, 300),
    start: s.iso,
    end: moment(g.end).iso || s.iso,
    allDay: s.allDay,
    location: oneLine(g.location, 200),
    organizer: person(g.organizer),
    attendees: (Array.isArray(g.attendees) ? g.attendees : []).slice(0, 30).map(person).filter(Boolean),
    notes: oneLine(g.description, 400),
    cancelled: g.status === "cancelled",
  };
};
const FIELDS = "id,status,summary,location,description,start,end,organizer(email,displayName),attendees(email,displayName)";

/** Events between two moments, repeating ones as their separate occurrences (Google works those out). */
export async function gEvents(a: MailAccount, from: Date, to: Date): Promise<CalEvent[]> {
  const out: CalEvent[] = [];
  let page = "";
  for (let i = 0; i < 4; i++) {
    const q = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250", fields: `nextPageToken,items(${FIELDS})`, ...(page ? { pageToken: page } : {}) });
    const r = await api(a, "GET", `/events?${q}`);
    out.push(...(Array.isArray(r.items) ? (r.items as J[]) : []).map(toEvent).filter((e) => e.id && e.start));
    page = typeof r.nextPageToken === "string" ? r.nextPageToken : "";
    if (!page) break;
  }
  return out;
}

const idPath = (id: string) => {
  if (!EVENT_ID.test(id)) throw new MailError("Give the event's id exactly as calendar_events showed it.");
  return encodeURIComponent(id);
};
export const gGet = async (a: MailAccount, id: string): Promise<CalEvent> => toEvent(await api(a, "GET", `/events/${idPath(id)}?fields=${encodeURIComponent(FIELDS)}`));

export interface GFields {
  subject?: string;
  start?: string; // ISO UTC
  end?: string;
  allDay?: boolean;
  location?: string;
  notes?: string;
  attendees?: string[];
}
const when = (iso: string, allDay?: boolean) => (allDay ? { date: iso.slice(0, 10) } : { dateTime: iso, timeZone: "UTC" });
const body = (f: GFields): J => ({
  ...(f.subject ? { summary: f.subject } : {}),
  ...(f.start && f.end ? { start: when(f.start, f.allDay), end: when(f.end, f.allDay) } : {}),
  ...(f.location ? { location: f.location } : {}),
  ...(f.notes ? { description: f.notes } : {}),
  // guests only when the change names them: a change that names none leaves the guest list alone
  ...(f.attendees?.length ? { attendees: f.attendees.filter((x) => ADDRESS.test(x)).map((email) => ({ email })) } : {}),
});
// sendUpdates=none on every write: Google emails nobody on BitBull's account
export const gCreate = async (a: MailAccount, f: GFields) => void (await api(a, "POST", "/events?sendUpdates=none", body(f)));
export const gUpdate = async (a: MailAccount, id: string, f: GFields) => void (await api(a, "PATCH", `/events/${idPath(id)}?sendUpdates=none`, body(f)));
export const gDelete = async (a: MailAccount, id: string) => void (await api(a, "DELETE", `/events/${idPath(id)}?sendUpdates=none`));

/** For redaction (activity.ts): tokens in memory never reach a log or a chat. */
export const googleSecrets = (): string[] => [...tokens.values()].map((t) => t.token);
