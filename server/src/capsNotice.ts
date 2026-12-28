/**
 * "What you can do has changed": a note put in front of the owner's message, once, when a
 * conversation carries on after its abilities changed underneath it.
 *
 * A bot has one long conversation. BitBull gets updated, and the owner ticks things on and off
 * in the bot's settings, while that conversation is still going. The system prompt and the tools
 * do change with them, but a model that has already said "I can't do that" three times in this
 * conversation tends to say it a fourth time without looking: it trusts its own earlier words
 * over a tool list it never re-reads. So when what a conversation can do is different from what
 * it could do on its previous turn, BitBull says so in the turn itself, where it can't be missed,
 * and says that earlier "I can't" answers may be out of date.
 *
 * The note is BitBull's own words about BitBull's own settings. Nothing a model wrote or read
 * goes into it.
 */
import { readFileSync } from "node:fs";
import path from "node:path";
import { db, messages, sessions } from "./db.js";
import { botFor, projectUses } from "./bots.js";
import { dittoGuarded, dittoWriteOn } from "./dittoMode.js";

const KEY = "caps_seen";

/** The build this BitBull runs: new tools arrive with a new build. */
const build = (() => {
  try {
    const j = JSON.parse(readFileSync(path.join(process.cwd(), "build-info.json"), "utf8")) as { commit?: unknown };
    return typeof j.commit === "string" ? j.commit.slice(0, 12) : "dev";
  } catch {
    return "dev";
  }
})();

function load(): Record<string, string> {
  try {
    const row = db.prepare("SELECT value FROM meta WHERE key = ?").get(KEY) as { value?: string } | undefined;
    const j = row?.value ? JSON.parse(row.value) : {};
    return j && typeof j === "object" ? (j as Record<string, string>) : {};
  } catch {
    return {};
  }
}
const save = (all: Record<string, string>) => db.prepare("INSERT INTO meta (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(KEY, JSON.stringify(all));

/** What this conversation can do right now, in the words the note uses. */
export function abilities(projectId: string | null | undefined, sessionId: string): string[] {
  const b = botFor(projectId);
  const out = ["Schedules: you can create, change, pause and remove this project's schedules yourself (schedules_list, schedules_set, schedules_delete)."];
  if (!b) {
    if (projectUses(projectId, "taostats")) out.push("Taostats: ON (taostats_get).");
    if (projectUses(projectId, "everyframe")) out.push("EveryFrame Studio: ON (everyframe_tools, everyframe_call, everyframe_requests). Lookups run; generating waits for the owner's yes.");
    return out;
  }
  const priv = b.mail.length > 0 || b.calendar.length > 0;
  const sealed = priv || b.discord.length > 0 || b.telegram.length > 0;
  if (b.chief) out.push("Your team: bots_list, bots_create, bots_delegate, bots_wait.");
  if (b.mail.length) out.push(`Mail: ${b.mail.length} mailbox${b.mail.length === 1 ? "" : "es"}, read and draft (mail_* tools).`);
  if (b.calendar.length) out.push(`Calendars: ${b.calendar.length}, read and propose changes (calendar_* tools).`);
  if (b.discord.length) out.push(`Discord: ${b.discord.length} channel${b.discord.length === 1 ? "" : "s"} or server${b.discord.length === 1 ? "" : "s"}, read-only (discord_channels, discord_read).`);
  if (b.telegram.length) out.push(`Telegram: ${b.telegram.length} chat${b.telegram.length === 1 ? "" : "s"}, read-only (telegram_chats, telegram_read).`);
  out.push(b.taostats && !priv && !b.chief ? "Taostats: ON (taostats_get). It needs no shell and no web." : "Taostats: off.");
  if (b.everyframe && !priv && !b.chief) out.push("EveryFrame Studio: ON (everyframe_tools, everyframe_call, everyframe_requests). Lookups run; generating waits for the owner's yes.");
  out.push(b.web && !priv && !b.chief ? `The web: ON, for sites already allowed${sealed ? " (you can't ask for new ones)" : ""}.` : "The web: off.");
  out.push(b.shell && !sealed && !b.chief ? "A shell: ON." : "A shell: off.");
  out.push(dittoGuarded(projectId) ? (dittoWriteOn(sessionId) ? "Ditto memory: search and recall, and saving is ON in this conversation." : "Ditto memory: search and recall only (the owner can type /ditto on to allow saving here).") : "Ditto memory: search and save.");
  return out;
}

/**
 * The note for this turn, or "" when nothing changed since this conversation's last turn (or it
 * is the conversation's first turn, where the system prompt already says it all).
 */
export function capsNotice(projectId: string | null | undefined, sessionId: string, /** messages already in the conversation before this turn's */ earlier = Math.max(0, messages.list(sessionId).length - 1)): string {
  const list = abilities(projectId, sessionId);
  const sig = `${build}|${list.join("|")}`;
  const all = load();
  const before = all[sessionId];
  if (before === sig) return "";
  for (const id of Object.keys(all)) if (!sessions.get(id)) delete all[id];
  all[sessionId] = sig;
  save(all);
  // a conversation that already has turns and no record: it began before this existed, which is exactly the stale case
  if (earlier <= 0) return "";
  return [
    "[Note from BitBull, not from the owner: what you can do in this conversation has changed since your last reply (BitBull was updated, or the owner changed this bot's settings). As of now:",
    ...list.map((x) => `- ${x}`),
    "Anything you said earlier in this conversation about what you can't do may be out of date. Don't repeat it from memory: if the owner is asking for one of the things above, call the tool now. These are tools in your tool list, not MCP resources.]",
    "",
    "",
  ].join("\n");
}
