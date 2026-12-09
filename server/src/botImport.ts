/**
 * Import from Grok Bot.
 *
 * xAI gives no export, so the bot writes itself out: the owner pastes EXPORT_PROMPT into each of
 * their bots and pastes the answer here. What comes back is text written by another AI, so it is
 * treated as untrusted input all the way through:
 *   - only the fields named below are read, every one clamped and type-checked; nothing is run;
 *   - nothing is connected: its connectors are listed for the owner as notes, never switched on;
 *   - routines arrive as schedules that are OFF, for the owner to read and switch on one by one;
 *   - anything that looks like a credential is cut out and the owner is told;
 *   - the owner sees the whole thing (parseExport → preview) before anything is created.
 * The imported bot gets BitBull's limits like any other (bots.ts): no shell, and no web unless
 * the casting gives it; whatever its old instructions said it could do.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { projects, workspaceFor } from "./db.js";
import { botFor, castFor, dogsTaken, setBot, type BotMeta, type DogId } from "./bots.js";
import { CHIEF_DEFAULT_INSTRUCTIONS, ensureChief } from "./botTeam.js";
import { schedules, validTimezone, type Spec } from "./schedules.js";

export const EXPORT_FENCE = "bitbull-bot";

export const EXPORT_PROMPT = [
  "I'm moving you to another assistant app and need your setup written out exactly. Reply with ONE fenced code block labelled `bitbull-bot` containing a single JSON object and nothing else, in this shape:",
  "",
  "```bitbull-bot",
  "{",
  '  "name": "your name",',
  '  "title": "your job title",',
  '  "description": "one or two sentences on what you are for",',
  '  "instructions": "your full instructions, word for word",',
  '  "rules": ["each standing rule I have given you, word for word"],',
  '  "skills": [{ "name": "skill name", "text": "the skill\'s full text" }],',
  '  "routines": [{ "name": "routine name", "prompt": "exactly what you do in it", "when": { "kind": "daily", "time": "08:00", "days": [1,2,3,4,5] } }],',
  '  "connectors": ["names of the services you are connected to"]',
  "}",
  "```",
  "",
  'For "when" use one of: {"kind":"daily","time":"HH:MM" (24 hour, my local time),"days":[0-6, 0 is Sunday]}, {"kind":"interval","everyMinutes":N}, or {"kind":"trigger","text":"what sets it off"} for a routine that isn\'t on a clock.',
  "Copy wording exactly; don't summarise and don't leave anything out. Never include passwords, API keys, tokens, app passwords, recovery codes or account numbers: write [removed] in their place.",
].join("\n");

const MAX = { name: 80, title: 80, description: 2000, instructions: 16000, rule: 1000, rules: 60, skills: 30, skillText: 12000, routines: 25, prompt: 7000, connectors: 30 };

export type When = Spec | { kind: "trigger"; text: string };
export interface ImportedBot {
  name: string;
  title: string;
  description: string;
  instructions: string;
  rules: string[];
  skills: Array<{ name: string; text: string }>;
  routines: Array<{ name: string; prompt: string; when: When; note?: string }>;
  connectors: string[];
  /** what was changed or left out on the way in, for the owner to read */
  notes: string[];
}

/** Things that look like a credential. Imported text has no business carrying one. */
const SECRETISH = [
  /\b(?:sk|pk|rk|xai|ghp|gho|ghs|github_pat|xox[abprs]|AKIA|AIza|ya29)[-_][A-Za-z0-9_\-]{16,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
  /\b(?:[a-z]{4} ){3}[a-z]{4}\b/g, // a Google app password as it is shown
  /\b0x[a-fA-F0-9]{64}\b/g,
  /((?:pass(?:word|phrase)?|secret|token|api[_ -]?key|seed(?: phrase)?|mnemonic|private[_ -]?key)\s*(?:is|=|:)\s*)(?!\[removed\])\S{6,}/gi,
];

function scrub(s: string, notes: string[], where: string): string {
  let out = s;
  let hit = false;
  for (const re of SECRETISH) out = out.replace(re, (_m, lead) => ((hit = true), `${typeof lead === "string" ? lead : ""}[removed]`));
  if (hit && !notes.some((n) => n.startsWith("Something that looked like a password"))) notes.push(`Something that looked like a password or key was cut out (first seen in ${where}). Change it at its source: it has been written into a chat.`);
  return out;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\0/g, "").trim().slice(0, max) : "");

function whenOf(raw: unknown, tz: string, notes: string[], name: string): { when: When; note?: string } {
  const j = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  if (j.kind === "interval" && Number.isFinite(j.everyMinutes)) {
    const n = Math.round(Number(j.everyMinutes));
    const everyMinutes = Math.min(7 * 24 * 60, Math.max(15, n));
    return { when: { kind: "interval", everyMinutes }, ...(everyMinutes !== n ? { note: `It ran every ${n} minutes; BitBull's shortest is every 15.` } : {}) };
  }
  if (j.kind === "daily" && typeof j.time === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(j.time)) {
    const days = Array.isArray(j.days) ? [...new Set(j.days.filter((d): d is number => Number.isInteger(d) && d >= 0 && d <= 6))].sort() : [];
    return { when: { kind: "daily", time: j.time, days: days.length ? days : [0, 1, 2, 3, 4, 5, 6], tz } };
  }
  if (j.kind === "trigger") return { when: { kind: "trigger", text: str(j.text, 300) || "an event" }, note: "It was set off by an event, which BitBull can't watch for yet. Imported to run daily at 08:00 instead: change that before switching it on." };
  notes.push(`"${name}": couldn't read when it runs, so it is set to daily at 08:00. Check it before switching it on.`);
  return { when: { kind: "daily", time: "08:00", days: [0, 1, 2, 3, 4, 5, 6], tz } };
}

/** Every `bitbull-bot` block in the pasted text, as bots; plus what couldn't be read. */
export function parseExport(text: string, tz = "UTC"): { bots: ImportedBot[]; problems: string[] } {
  const zone = validTimezone(tz) ? tz : "UTC";
  const problems: string[] = [];
  const bots: ImportedBot[] = [];
  const src = String(text ?? "").slice(0, 600_000);
  const blocks = [...src.matchAll(/```+[ \t]*bitbull-bot[^\n]*\n([\s\S]*?)```/gi)].map((m) => m[1]);
  // a bare JSON object pasted on its own is fine too
  if (!blocks.length && /^\s*\{[\s\S]*\}\s*$/.test(src)) blocks.push(src);
  if (!blocks.length) return { bots, problems: ["No bitbull-bot block found. Paste the bot's whole answer, including the ```bitbull-bot line."] };
  for (const [i, b] of blocks.entries()) {
    let j: Record<string, unknown>;
    try {
      const parsed = JSON.parse(b);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("not an object");
      j = parsed as Record<string, unknown>;
    } catch {
      problems.push(`Block ${i + 1} isn't valid JSON (the bot may have cut its answer short). Ask it again and paste the whole answer.`);
      continue;
    }
    const notes: string[] = [];
    const name = str(j.name, MAX.name).replace(/\s+/g, " ");
    if (!name) {
      problems.push(`Block ${i + 1} has no name.`);
      continue;
    }
    const list = (v: unknown, max: number) => (Array.isArray(v) ? v.slice(0, max) : []);
    if (Array.isArray(j.routines) && j.routines.length > MAX.routines) notes.push(`Only the first ${MAX.routines} routines were read.`);
    bots.push({
      name,
      title: str(j.title, MAX.title).replace(/\s+/g, " "),
      description: scrub(str(j.description, MAX.description), notes, "the description"),
      instructions: scrub(str(j.instructions, MAX.instructions), notes, "the instructions"),
      rules: list(j.rules, MAX.rules).map((r) => scrub(str(r, MAX.rule), notes, "a rule")).filter(Boolean),
      skills: list(j.skills, MAX.skills)
        .map((s) => (s && typeof s === "object" ? { name: str((s as Record<string, unknown>).name, 80), text: scrub(str((s as Record<string, unknown>).text, MAX.skillText), notes, "a skill") } : { name: "", text: "" }))
        .filter((s) => s.name && s.text),
      routines: list(j.routines, MAX.routines)
        .map((r) => {
          const o = r && typeof r === "object" ? (r as Record<string, unknown>) : {};
          const rn = str(o.name, 80) || "Routine";
          return { name: rn, prompt: scrub(str(o.prompt, MAX.prompt), notes, "a routine"), ...whenOf(o.when, zone, notes, rn) };
        })
        .filter((r) => r.prompt),
      connectors: list(j.connectors, MAX.connectors).map((c) => str(c, 60)).filter(Boolean),
      notes,
    });
  }
  return { bots, problems };
}

const COLORS = ["indigo", "emerald", "amber", "rose", "sky", "violet", "teal", "orange"];
const fileName = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60) || "skill";

/** The bot's instructions as the project's: its own words, then its rules. BitBull's rules for bots sit above all of it (bots.ts botGuide). */
function instructionsOf(b: ImportedBot): string {
  return [
    b.instructions,
    b.rules.length ? `Standing rules:\n${b.rules.map((r) => `- ${r}`).join("\n")}` : "",
    b.skills.length ? `Your skills are written up in your workspace under skills/ (${b.skills.map((s) => `${fileName(s.name)}.md`).join(", ")}). Read the one a job needs before starting it.` : "",
    b.connectors.length ? `You used to be connected to: ${b.connectors.join(", ")}. None of these are connected here unless the owner has switched them on for you; if a job needs one, say so.` : "",
  ]
    .filter(Boolean)
    .join("\n\n")
    .slice(0, 20000);
}

/** A bot's skills into its workspace and its routines into schedules, every one switched off. */
function routinesOf(b: ImportedBot, projectId: string, name: string, tz: string, dir: string): { schedules: number; dropped: number } {
  if (b.skills.length) mkdirSync(path.join(dir, "skills"), { recursive: true });
  // fileName() leaves only a-z, 0-9 and dashes, so the name can't climb out of skills/
  for (const s of b.skills) writeFileSync(path.join(dir, "skills", `${fileName(s.name)}.md`), `# ${s.name}\n\n${s.text}\n`);
  let made = 0;
  for (const r of b.routines) {
    const spec: Spec = r.when.kind === "trigger" ? { kind: "daily", time: "08:00", days: [0, 1, 2, 3, 4, 5, 6], tz } : r.when;
    try {
      schedules.create({ name: `${name}: ${r.name}`.slice(0, 80), prompt: r.prompt, projectId: projectId, engine: "opencode", spec, enabled: false });
      made++;
    } catch (e) {
      console.warn("[bots] routine not imported:", e instanceof Error ? e.message : e);
    }
  }
  return { schedules: made, dropped: b.routines.length - made };
}

export interface CreatedBot {
  projectId: string;
  name: string;
  bot: BotMeta;
  schedules: number;
  /** routines that couldn't be made into schedules (the cap on schedules, usually) */
  dropped: number;
}

/** Create the bots the owner kept from the preview. Schedules arrive switched off. */
export function createImported(bots: ImportedBot[], opts: { tz?: string; dogs?: Record<string, DogId> } = {}): CreatedBot[] {
  const tz = opts.tz && validTimezone(opts.tz) ? opts.tz : "UTC";
  const out: CreatedBot[] = [];
  const taken = dogsTaken();
  const names = new Set(projects.list().map((p) => p.name.toLowerCase()));
  for (const [i, b] of bots.entries()) {
    // The owner's own Chief of Staff becomes the Alpha Dog's instructions, while those are still
    // BitBull's stock ones; it is not made a second time. It stays the Alpha Dog, with its limits.
    const chief = projects.get(ensureChief())!;
    if (b.name.toLowerCase().replace(/[^a-z0-9]/g, "") === chief.name.toLowerCase().replace(/[^a-z0-9]/g, "") && chief.instructions === CHIEF_DEFAULT_INSTRUCTIONS) {
      projects.update(chief.id, { description: b.description || chief.description, instructions: instructionsOf(b) });
      const bot = setBot(chief.id, { ...botFor(chief.id), source: "grok" });
      out.push({ projectId: chief.id, name: chief.name, bot, ...routinesOf(b, chief.id, chief.name, tz, workspaceFor(chief)) });
      continue;
    }
    let name = b.name;
    for (let n = 2; names.has(name.toLowerCase()); n++) name = `${b.name} ${n}`.slice(0, 80);
    names.add(name.toLowerCase());
    const cast = castFor(b.name, taken);
    const dog = opts.dogs?.[b.name] ?? cast.dog;
    taken.push(dog);
    const p = projects.create({ name, description: b.description, instructions: instructionsOf(b), color: COLORS[i % COLORS.length], integrations: [] });
    const bot = setBot(p.id, { title: b.title || b.name, dog, shell: false, web: cast.web, source: "grok" });
    out.push({ projectId: p.id, name, bot, ...routinesOf(b, p.id, name, tz, workspaceFor(p)) });
  }
  return out;
}
