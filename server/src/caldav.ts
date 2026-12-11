/**
 * CalDAV calendars (Krystal and other cPanel hosts, and any server that speaks CalDAV): the wire
 * side of calendar.ts for a mailbox whose calendar is not Microsoft's.
 *
 * A cPanel mailbox has a calendar on the same server, on port 2080, signed in to with the
 * mailbox's own address and password:
 *     https://<server>:2080/calendars/<address>/calendar
 * So nothing new is asked of the owner: the password is the one already in the vault for mail.
 *
 * What this does: find the mailbox's calendars, list events between two dates (repeating ones
 * are worked out here, not left to the server), and create, change or delete ONE event when
 * calendar.ts says the owner approved it. It never runs on a bot's say-so.
 *
 * Guests: an event written here marks each guest SCHEDULE-AGENT=CLIENT, which tells the server
 * not to send invitations. A guest list is recorded, nobody is emailed.
 *
 * Everything read back is a stranger's words as far as a bot is concerned (calendar.ts fences it).
 */
import { randomUUID } from "node:crypto";
import ICAL from "ical.js";
import { MailError } from "./mail.js";
import type { CalEvent } from "./calendar.js";

/** cPanel's calendar and contacts port. The proxy opens it only to a server the owner connected (egress/squid.conf). */
export const DAV_PORT = 2080;
const HOST = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,24}$/;
/** An event object's file name inside the collection, as the server wrote it (still percent-encoded). No slashes: it can't leave the calendar. */
const OBJECT = /^[A-Za-z0-9._~%@+-]{1,300}$/;

export interface DavTarget {
  /** the calendar collection, ending in a slash */
  url: string;
  user: string;
  password: string;
}

type DavRes = { status: number; text: string; etag: string };
type DavHttp = (method: string, url: string, auth: string, headers: Record<string, string>, body?: string) => Promise<DavRes>;
const realHttp: DavHttp = async (method, url, auth, headers, body) => {
  const res = await fetch(url, { method, headers: { authorization: auth, "user-agent": "BitBull/1.0", ...headers }, ...(body !== undefined ? { body } : {}), redirect: "manual", signal: AbortSignal.timeout(25_000) });
  return { status: res.status, text: await res.text().catch(() => ""), etag: res.headers.get("etag") ?? "" };
};
let http: DavHttp = realHttp;
/** Where a mailbox's calendars live. Tests point this at a local server. */
let homeOf = (host: string, address: string) => `https://${host}:${DAV_PORT}/calendars/${address}/`;
let testHome = false;
/** Tests only. */
export function setDavForTests(o: { http?: DavHttp | null; home?: ((host: string, address: string) => string) | null }) {
  if (o.http !== undefined) http = o.http ?? realHttp;
  if (o.home !== undefined) testHome = !!o.home;
  if (o.home !== undefined) homeOf = o.home ?? ((host, address) => `https://${host}:${DAV_PORT}/calendars/${address}/`);
}

const basic = (t: { user: string; password: string }) => `Basic ${Buffer.from(`${t.user}:${t.password}`, "utf8").toString("base64")}`;

async function call(t: DavTarget, method: string, url: string, headers: Record<string, string> = {}, body?: string): Promise<DavRes> {
  let r: DavRes;
  try {
    r = await http(method, url, basic(t), headers, body);
  } catch {
    throw new MailError(`Couldn't reach the calendar server (${new URL(url).host}). If you have just updated BitBull, run Deploy so its network rules allow the calendar port, then try again.`);
  }
  if (r.status === 401) throw new MailError("The calendar server refused the mailbox's password. If the mailbox password changed, remove the mailbox and add it again.");
  if (r.status === 403) throw new MailError("The calendar server says that isn't allowed for this mailbox.");
  if (r.status === 404) throw new MailError("The calendar server has no such calendar or event (it may have been deleted or moved).");
  if (r.status === 412) throw new MailError("That event was changed by someone else since it was read. Read it again and propose the change afresh.");
  if (r.status >= 300 && r.status < 400) throw new MailError("The calendar server sent BitBull somewhere else, which it won't follow. Check the server name.");
  if (r.status < 200 || r.status >= 300) throw new MailError(`The calendar server answered ${r.status}.`);
  return r;
}

// ---------- reading the server's XML (namespace prefixes vary by server, so they are ignored) ----------

const unxml = (s: string) => s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#13;/g, "").replace(/&#10;/g, "\n").replace(/&amp;/g, "&");
const tag = (xml: string, name: string): string | undefined => {
  const m = new RegExp(`<(?:[\\w-]+:)?${name}(?:\\s[^>]*)?>([\\s\\S]*?)</(?:[\\w-]+:)?${name}>`, "i").exec(xml);
  return m ? m[1] : undefined;
};
/** A path as written, whatever the server chose to percent-encode in it (cPanel and others write @ as %40). */
const plain = (path: string) => {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
};
const responses = (xml: string) => xml.split(/<(?:[\w-]+:)?response[\s>]/i).slice(1);

export interface DavCalendar {
  url: string;
  name: string;
}
/** The calendars of a mailbox, found on its server. Throws with a readable reason when there are none. */
export async function davDiscover(host: string, address: string, password: string, user = address): Promise<DavCalendar[]> {
  const h = host.toLowerCase().replace(/\.$/, "");
  if (!HOST.test(h)) throw new MailError("That doesn't look like a server name.");
  const home = homeOf(h, address);
  const origin = new URL(home).origin;
  const t = { url: home, user, password };
  const r = await call(t, "PROPFIND", home, { depth: "1", "content-type": "application/xml; charset=utf-8" }, '<?xml version="1.0" encoding="utf-8"?><d:propfind xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:resourcetype/><d:displayname/><c:supported-calendar-component-set/></d:prop></d:propfind>');
  const out: DavCalendar[] = [];
  for (const part of responses(r.text)) {
    const href = unxml(tag(part, "href") ?? "").trim();
    const type = tag(part, "resourcetype") ?? "";
    if (!href || !/<(?:[\w-]+:)?calendar[\s/>]/i.test(type)) continue;
    // a calendar that only holds tasks is not one to put events in
    const comps = tag(part, "supported-calendar-component-set");
    if (comps && !/name=["']VEVENT["']/i.test(comps)) continue;
    let url: URL;
    try {
      url = new URL(href, home);
    } catch {
      continue;
    }
    // the server names its own calendars, but only ones on itself, under this mailbox
    if (url.origin !== origin || !plain(url.pathname).startsWith(plain(new URL(home).pathname)) || plain(url.pathname).length <= plain(new URL(home).pathname).length) continue;
    const path = url.pathname.endsWith("/") ? url.pathname : `${url.pathname}/`;
    out.push({ url: `${origin}${path}`, name: unxml(tag(part, "displayname") ?? "").replace(/\s+/g, " ").trim().slice(0, 80) || decodeURIComponent(path.split("/").filter(Boolean).pop() ?? "calendar") });
  }
  if (!out.length) throw new MailError("The server answered, but this mailbox has no calendar on it. Open the calendar once in webmail (that creates it), then try again.");
  // cPanel's own default first
  return out.sort((a, b) => Number(/\/calendar\/$/.test(b.url)) - Number(/\/calendar\/$/.test(a.url)));
}

/** Is this stored calendar address one BitBull would have written? (https, a real host name, the calendar port or 443.) */
export function validDavUrl(u: unknown): u is string {
  if (typeof u !== "string") return false;
  try {
    const x = new URL(u);
    const local = testHome && x.protocol === "http:" && x.hostname === "127.0.0.1";
    return (local || (x.protocol === "https:" && HOST.test(x.hostname) && ["", String(DAV_PORT)].includes(x.port))) && x.pathname.endsWith("/") && !x.username && !x.search;
  } catch {
    return false;
  }
}

// ---------- events ----------

const validZone = (tz: string) => {
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};
/** A wall-clock time in a named zone, as a moment. */
export function zonedToUtc(y: number, mo: number, d: number, h: number, mi: number, s: number, tz: string): Date {
  const wall = Date.UTC(y, mo - 1, d, h, mi, s);
  const offset = (at: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(new Date(at)).map((x) => [x.type, Number(x.value)]));
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - at;
  };
  let at = wall - offset(wall);
  at = wall - offset(at); // once more, for a time near a clock change
  return new Date(at);
}

type Time = InstanceType<typeof ICAL.Time>;
/** An event time as a moment. A time with no zone ("floating") is the owner's wall clock. */
function toUtc(t: Time, tzid: string | undefined, ownerTz: string): Date {
  if (t.isDate) return new Date(Date.UTC(t.year, t.month - 1, t.day));
  const zone = t.zone?.tzid;
  if (zone === "UTC") return new Date(Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute, t.second));
  const named = tzid && validZone(tzid) ? tzid : undefined;
  if (named) return zonedToUtc(t.year, t.month, t.day, t.hour, t.minute, t.second, named);
  // a zone the calendar defined itself (VTIMEZONE), which ical.js can work out
  if (zone && zone !== "floating") return new Date(t.toUnixTime() * 1000);
  return zonedToUtc(t.year, t.month, t.day, t.hour, t.minute, t.second, ownerTz);
}

const line = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\r\n\0]+/g, " ").replace(/\s+/g, " ").trim().slice(0, max) : "");
const who = (p: InstanceType<typeof ICAL.Property> | null | undefined) => (p ? line(p.getParameter("cn") as unknown, 80) || line(String(p.getFirstValue() ?? "").replace(/^mailto:/i, ""), 120) : "");

export const davId = (object: string) => `dv_${Buffer.from(object, "utf8").toString("base64url")}`;
export function davObject(id: string): string {
  const o = /^dv_[A-Za-z0-9_-]{2,400}$/.test(id) ? Buffer.from(id.slice(3), "base64url").toString("utf8") : "";
  if (!OBJECT.test(o) || o === "." || o === "..") throw new MailError("Give the event's id exactly as calendar_events showed it.");
  return o;
}

interface Parsed {
  events: CalEvent[];
  /** true when the object repeats or has exceptions: BitBull reads those but won't rewrite them */
  repeats: boolean;
}
/** One calendar object (one .ics) as the events it stands for between two moments. */
export function parseObject(ics: string, object: string, from: Date, to: Date, ownerTz: string): Parsed {
  let root: InstanceType<typeof ICAL.Component>;
  try {
    root = new ICAL.Component(ICAL.parse(ics));
  } catch {
    return { events: [], repeats: false };
  }
  for (const z of root.getAllSubcomponents("vtimezone")) {
    try {
      ICAL.TimezoneService.register(z);
    } catch {
      /* an odd zone definition: named zones still work through Intl */
    }
  }
  const all = root.getAllSubcomponents("vevent");
  const masters = all.filter((v) => !v.hasProperty("recurrence-id"));
  const exceptions = all.filter((v) => v.hasProperty("recurrence-id"));
  const out: CalEvent[] = [];
  let repeats = exceptions.length > 0;
  const push = (v: InstanceType<typeof ICAL.Component>, start: Time, end: Time, tzStart?: string, tzEnd?: string) => {
    const s = toUtc(start, tzStart, ownerTz);
    let e = toUtc(end, tzEnd ?? tzStart, ownerTz);
    if (start.isDate && e <= s) e = new Date(s.getTime() + 24 * 3600_000);
    if (!(s < to && e > from) && !(s.getTime() === e.getTime() && s >= from && s < to)) return;
    out.push({
      id: davId(object),
      subject: line(v.getFirstPropertyValue("summary") as unknown, 300),
      start: s.toISOString(),
      end: e.toISOString(),
      allDay: start.isDate,
      location: line(v.getFirstPropertyValue("location") as unknown, 200),
      organizer: who(v.getFirstProperty("organizer")),
      attendees: v.getAllProperties("attendee").slice(0, 30).map(who).filter(Boolean),
      notes: line(v.getFirstPropertyValue("description") as unknown, 400),
      cancelled: String(v.getFirstPropertyValue("status") ?? "").toUpperCase() === "CANCELLED",
    });
  };
  const tz = (v: InstanceType<typeof ICAL.Component>, name: string) => (v.getFirstProperty(name)?.getParameter("tzid") as string | undefined) ?? undefined;
  for (const m of masters) {
    let ev: InstanceType<typeof ICAL.Event>;
    try {
      ev = new ICAL.Event(m);
      if (!ev.startDate) continue;
    } catch {
      continue;
    }
    if (!ev.isRecurring()) {
      push(m, ev.startDate, ev.endDate ?? ev.startDate, tz(m, "dtstart"), tz(m, "dtend"));
      continue;
    }
    repeats = true;
    for (const x of exceptions) {
      try {
        if (x.getFirstPropertyValue("uid") === m.getFirstPropertyValue("uid")) ev.relateException(x);
      } catch {
        /* an exception that doesn't fit is left out */
      }
    }
    try {
      const it = ev.iterator();
      // far enough to reach the window, never without end
      for (let i = 0; i < 3000; i++) {
        const next = it.next();
        if (!next) break;
        const d = ev.getOccurrenceDetails(next);
        const s = toUtc(d.startDate, tz(d.item.component, "dtstart") ?? tz(m, "dtstart"), ownerTz);
        if (s >= to) break;
        push(d.item.component, d.startDate, d.endDate, tz(d.item.component, "dtstart") ?? tz(m, "dtstart"), tz(d.item.component, "dtend") ?? tz(m, "dtend") ?? tz(m, "dtstart"));
      }
    } catch {
      /* a rule ical.js can't follow: the event is left out rather than guessed */
    }
  }
  return { events: out, repeats };
}

const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");

export async function davEvents(t: DavTarget, from: Date, to: Date, ownerTz: string): Promise<CalEvent[]> {
  const body = `<?xml version="1.0" encoding="utf-8"?><c:calendar-query xmlns:d="DAV:" xmlns:c="urn:ietf:params:xml:ns:caldav"><d:prop><d:getetag/><c:calendar-data/></d:prop><c:filter><c:comp-filter name="VCALENDAR"><c:comp-filter name="VEVENT"><c:time-range start="${stamp(from)}" end="${stamp(to)}"/></c:comp-filter></c:comp-filter></c:filter></c:calendar-query>`;
  const r = await call(t, "REPORT", t.url, { depth: "1", "content-type": "application/xml; charset=utf-8" }, body);
  const out: CalEvent[] = [];
  const base = new URL(t.url);
  for (const part of responses(r.text).slice(0, 500)) {
    const href = unxml(tag(part, "href") ?? "").trim();
    const data = tag(part, "calendar-data");
    if (!href || !data) continue;
    let object: string;
    try {
      const u = new URL(href, base);
      // the object's own name is the last part of its address; it has to sit directly in this calendar
      const cut = u.pathname.lastIndexOf("/") + 1;
      if (u.origin !== base.origin || plain(u.pathname.slice(0, cut)) !== plain(base.pathname)) continue;
      object = u.pathname.slice(cut);
    } catch {
      continue;
    }
    if (!OBJECT.test(object)) continue;
    out.push(...parseObject(unxml(data), object, from, to, ownerTz).events);
  }
  return out.sort((a, b) => a.start.localeCompare(b.start)).slice(0, 200);
}

/** One event as it stands now, with what is needed to change it safely. */
export async function davGet(t: DavTarget, id: string, ownerTz: string): Promise<{ event: CalEvent; etag: string; ics: string; repeats: boolean; object: string }> {
  const object = davObject(id);
  const r = await call(t, "GET", `${t.url}${object}`);
  const p = parseObject(r.text, object, new Date(0), new Date(8.64e15 / 2), ownerTz);
  // a repeating event: the next occurrence stands for it
  const now = Date.now();
  const event = p.events.find((e) => new Date(e.end).getTime() >= now) ?? p.events[0];
  if (!event) throw new MailError("That calendar entry isn't an event BitBull can read.");
  return { event, etag: r.etag, ics: r.text, repeats: p.repeats, object };
}

export interface DavFields {
  subject?: string;
  start?: string; // ISO UTC
  end?: string;
  allDay?: boolean;
  location?: string;
  notes?: string;
  attendees?: string[];
}

const NO_REPEATS = "That event repeats. BitBull reads repeating events but doesn't rewrite them, because a mistake would change every occurrence: change it in your own calendar app.";

function setFields(v: InstanceType<typeof ICAL.Component>, f: DavFields) {
  if (f.subject) v.updatePropertyWithValue("summary", f.subject);
  if (f.start && f.end) {
    const s = new Date(f.start);
    const e = new Date(f.end);
    const time = (d: Date) => (f.allDay ? ICAL.Time.fromData({ year: d.getUTCFullYear(), month: d.getUTCMonth() + 1, day: d.getUTCDate(), isDate: true }) : ICAL.Time.fromJSDate(d, true));
    v.removeAllProperties("dtstart");
    v.removeAllProperties("dtend");
    v.removeAllProperties("duration");
    v.addPropertyWithValue("dtstart", time(s));
    v.addPropertyWithValue("dtend", time(e));
  }
  if (f.location) v.updatePropertyWithValue("location", f.location);
  if (f.notes) v.updatePropertyWithValue("description", f.notes);
  // guests only when the change names them; each marked so the server sends no invitations
  if (f.attendees?.length) {
    v.removeAllProperties("attendee");
    for (const a of f.attendees) {
      const p = new ICAL.Property("attendee", v);
      p.setParameter("schedule-agent", "CLIENT");
      p.setParameter("role", "REQ-PARTICIPANT");
      p.setValue(`mailto:${a}`);
      v.addProperty(p);
    }
  }
  const now = ICAL.Time.fromJSDate(new Date(), true);
  v.updatePropertyWithValue("dtstamp", now);
  v.updatePropertyWithValue("last-modified", now);
}

export async function davCreate(t: DavTarget, f: DavFields): Promise<void> {
  const root = new ICAL.Component("vcalendar", undefined);
  root.addPropertyWithValue("version", "2.0");
  root.addPropertyWithValue("prodid", "-//BitBull//Calendar//EN");
  const v = new ICAL.Component("vevent", undefined);
  const uid = randomUUID();
  v.addPropertyWithValue("uid", uid);
  setFields(v, f);
  if (!v.hasProperty("dtstart")) throw new MailError("A new event needs start and end.");
  root.addSubcomponent(v);
  // If-None-Match: never over the top of something that is already there
  await call(t, "PUT", `${t.url}${uid}.ics`, { "content-type": "text/calendar; charset=utf-8", "if-none-match": "*" }, root.toString());
}

export async function davUpdate(t: DavTarget, id: string, f: DavFields, ownerTz: string): Promise<void> {
  const cur = await davGet(t, id, ownerTz);
  if (cur.repeats) throw new MailError(NO_REPEATS);
  const root = new ICAL.Component(ICAL.parse(cur.ics));
  const v = root.getFirstSubcomponent("vevent");
  if (!v) throw new MailError("That calendar entry isn't an event BitBull can change.");
  setFields(v, f);
  v.updatePropertyWithValue("sequence", (Number(v.getFirstPropertyValue("sequence")) || 0) + 1);
  // If-Match: only if nobody changed it since it was read a moment ago
  await call(t, "PUT", `${t.url}${cur.object}`, { "content-type": "text/calendar; charset=utf-8", ...(cur.etag ? { "if-match": cur.etag } : {}) }, root.toString());
}

export async function davDelete(t: DavTarget, id: string, ownerTz: string): Promise<void> {
  const cur = await davGet(t, id, ownerTz);
  if (cur.repeats) throw new MailError(NO_REPEATS);
  await call(t, "DELETE", `${t.url}${cur.object}`, cur.etag ? { "if-match": cur.etag } : {});
}
