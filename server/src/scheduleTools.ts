/**
 * Schedules, from inside a chat: an agent or a bot can set up, change, pause and remove the
 * schedules of ITS OWN project when the owner asks it to, instead of handing the owner a prompt
 * to paste into the Schedules window.
 *
 * What holds it:
 *   - Its own project only (a chat outside any project: schedules outside any project). It can't
 *     see or touch another project's or another bot's.
 *   - Not from a run nobody started: a schedule's own chat can't make or change schedules (a run
 *     that rewrites its own timetable never stops), nor can a job the Alpha Dog handed over.
 *   - A scheduled run has the bot's limits and nothing more, so a schedule can't do anything the
 *     bot couldn't do when asked.
 *   - Every change is in the Activity log, and in Schedules, where the owner can switch it off.
 */
import { db, projects, sessions } from "./db.js";
import { record } from "./activity.js";
import { schedules, validTimezone, type Schedule, type Spec } from "./schedules.js";
import { ownerTz } from "./calendar.js";

export class ScheduleToolError extends Error {}

const DAYS: Record<string, number> = { sun: 0, mon: 1, tue: 2, wed: 3, thu: 4, fri: 5, sat: 6 };
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/** The project a chat may manage schedules for, or why it may not. */
function scope(sessionId: string | undefined): { projectId: string | null; where: string } {
  const s = sessionId ? sessions.get(sessionId) : undefined;
  if (!s) throw new ScheduleToolError("BitBull can't tell which chat is asking, so it won't change any schedule. Try again in a moment.");
  if ((db.prepare("SELECT COUNT(*) AS n FROM schedules WHERE session_id = ?").get(s.id) as { n: number }).n > 0)
    throw new ScheduleToolError("Not from here: this chat is a schedule's own run, and a run can't make or change schedules. The owner does that in a chat with you, or in Schedules.");
  if (s.title.startsWith("Alpha Dog → ")) throw new ScheduleToolError("Not from here: this is a job the Alpha Dog handed over. Report back that a schedule is wanted; the owner sets it up in a chat with this bot.");
  const p = s.project_id ? projects.get(s.project_id) : undefined;
  return { projectId: p?.id ?? null, where: p ? p.name : "chats outside any project" };
}
const mine = (projectId: string | null) => schedules.list().filter((x) => (x.projectId ?? null) === projectId);
const line = (x: Schedule) => `- ${x.id}: "${x.name}", ${x.when}, ${x.enabled ? "ON" : "paused"}${x.telegram ? ", results also to Telegram" : ""}${x.nextRunAt ? `, next ${new Date(x.nextRunAt).toISOString().slice(0, 16).replace("T", " ")} UTC` : ""}${x.lastStatus ? `, last run: ${x.lastStatus}${x.lastNote ? ` (${x.lastNote})` : ""}` : ", not run yet"}`;

export function toolList(sessionId: string | undefined): string {
  const sc = scope(sessionId);
  const list = mine(sc.projectId);
  if (!list.length) return `No schedules for ${sc.where} yet. Create one with schedules_set when the owner asks for something to happen on a timetable.`;
  return [`Schedules for ${sc.where}:`, ...list.map(line), "", "Change or pause one with schedules_set (give its id), remove one with schedules_delete."].join("\n");
}

export interface SetInput {
  id?: string;
  name?: string;
  prompt?: string;
  /** "HH:MM", 24-hour, for a schedule that runs at a time of day */
  time?: string;
  /** which days, for a time-of-day schedule: sun mon tue wed thu fri sat (default: every day) */
  days?: string[];
  timezone?: string;
  /** instead of a time: run every N minutes (15 or more) */
  every_minutes?: number;
  enabled?: boolean;
  send_to_telegram?: boolean;
}

function specOf(q: SetInput, cur?: Spec): Spec | undefined {
  if (q.every_minutes !== undefined) {
    const n = Math.floor(Number(q.every_minutes));
    if (!(n >= 15 && n <= 7 * 24 * 60)) throw new ScheduleToolError("every_minutes is 15 or more (and at most a week).");
    return { kind: "interval", everyMinutes: n };
  }
  if (q.time === undefined && q.days === undefined && q.timezone === undefined) return undefined;
  const was = cur?.kind === "daily" ? cur : undefined;
  const time = String(q.time ?? was?.time ?? "").trim();
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw new ScheduleToolError('time is 24-hour "HH:MM", for example "07:30".');
  let days = was?.days ?? [0, 1, 2, 3, 4, 5, 6];
  if (q.days !== undefined) {
    days = [...new Set((Array.isArray(q.days) ? q.days : []).map((d) => DAYS[String(d).trim().toLowerCase().slice(0, 3)]))].filter((d) => d !== undefined).sort();
    if (!days.length) throw new ScheduleToolError("days is a list from: sun, mon, tue, wed, thu, fri, sat.");
  }
  const tz = String(q.timezone ?? was?.tz ?? ownerTz()).trim();
  if (!validTimezone(tz)) throw new ScheduleToolError(`"${tz.slice(0, 60)}" isn't a time zone BitBull knows. Use a name like Europe/London.`);
  return { kind: "daily", time, days, tz };
}

/** Create a schedule, or change one of this project's by id. */
export function toolSet(sessionId: string | undefined, q: SetInput): string {
  const sc = scope(sessionId);
  const s = sessions.get(sessionId!)!;
  let out: Schedule | undefined;
  let verb: string;
  try {
    if (q.id) {
      const cur = mine(sc.projectId).find((x) => x.id === String(q.id).trim());
      if (!cur) throw new ScheduleToolError(`No schedule ${String(q.id).slice(0, 60)} for ${sc.where}. schedules_list shows the ones you can change.`);
      const spec = specOf(q, cur.spec);
      out = schedules.update(cur.id, { ...(q.name !== undefined ? { name: q.name } : {}), ...(q.prompt !== undefined ? { prompt: q.prompt } : {}), ...(spec ? { spec } : {}), ...(q.enabled !== undefined ? { enabled: q.enabled === true } : {}), ...(q.send_to_telegram !== undefined ? { telegram: q.send_to_telegram === true } : {}) });
      verb = "changed";
    } else {
      if (!String(q.name ?? "").trim() || !String(q.prompt ?? "").trim()) throw new ScheduleToolError("A new schedule needs a name and a prompt (what the run should do, written so it makes sense with nobody there to ask).");
      const spec = specOf(q);
      if (!spec) throw new ScheduleToolError('Say when: time ("07:30") with optional days, or every_minutes.');
      if (mine(sc.projectId).some((x) => x.name.toLowerCase() === String(q.name).trim().toLowerCase())) throw new ScheduleToolError(`There is already a schedule called "${String(q.name).trim()}" here. Change it by its id (schedules_list) rather than making a second one.`);
      out = schedules.create({ name: String(q.name), prompt: String(q.prompt), projectId: sc.projectId, spec, enabled: q.enabled !== false, telegram: q.send_to_telegram === true });
      verb = "created";
    }
  } catch (e) {
    if (e instanceof ScheduleToolError) throw e;
    // the store's own checks (a name too long, too many schedules): said as they are
    throw new ScheduleToolError(e instanceof Error ? e.message.slice(0, 300) : "That schedule couldn't be saved.");
  }
  if (!out) throw new ScheduleToolError("That schedule couldn't be saved.");
  record({ level: "info", source: "schedule", message: `Schedule ${verb} from a chat (${sc.where}): "${out.name}", ${out.when}, ${out.enabled ? "on" : "paused"}${out.telegram ? ", results to Telegram" : ""}`, sessionId: s.id, sessionTitle: s.title });
  return [
    `Schedule ${verb}: "${out.name}" (${out.id}).`,
    `When: ${out.when}. It is ${out.enabled ? "ON" : "paused"}.${out.nextRunAt ? ` Next run: ${new Date(out.nextRunAt).toISOString().slice(0, 16).replace("T", " ")} UTC.` : ""}`,
    `Results: in its own chat (⏰ ${out.name})${out.telegram ? ", and sent to the owner's Telegram" : ""}. Runs happen while BitBull is running; one missed while it was off runs once when it starts again.`,
    "Tell the owner exactly this (the name, when, on or paused, where results go), and that it is listed under Schedules where they can change or stop it.",
  ].join("\n");
}

export function toolDelete(sessionId: string | undefined, id: unknown): string {
  const sc = scope(sessionId);
  const s = sessions.get(sessionId!)!;
  const cur = mine(sc.projectId).find((x) => x.id === String(id ?? "").trim());
  if (!cur) throw new ScheduleToolError(`No schedule ${String(id ?? "").slice(0, 60)} for ${sc.where}. schedules_list shows the ones you can remove.`);
  schedules.delete(cur.id);
  record({ level: "info", source: "schedule", message: `Schedule removed from a chat (${sc.where}): "${cur.name}"`, sessionId: s.id, sessionTitle: s.title });
  return `Schedule removed: "${cur.name}". The chat with its past runs is kept. Tell the owner it is gone.`;
}

export const dayNames = (days: number[]) => days.map((d) => DAY_NAMES[d]).join(", ");
