/** Schedules set from a chat: the chat's own project only, never from a run nobody started. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "bitbull-schedtools-"));
process.env.APP_TOKEN = "test-token";

const { db, projects, sessions } = await import("./db.js");
const B = await import("./bots.js");
const S = await import("./schedules.js");
const T = await import("./scheduleTools.js");
const C = await import("./calendar.js");

C.setOwnerTz("Europe/London");
const ops = projects.create({ name: "Bittensor Ops" });
B.setBot(ops.id, { telegram: ["tg_aaaaaaaaaa"], model: "kimi-k3" });
const other = projects.create({ name: "Landlord Ops" });
B.setBot(other.id, {});
const chat = sessions.create({ title: "talk", engine: "opencode", model: "kimi-k3", projectId: ops.id });
const otherChat = sessions.create({ title: "talk", engine: "opencode", model: "m", projectId: other.id });

test("a bot sets up the schedule the owner asked for, in the owner's time zone, on its own model", () => {
  assert.match(T.toolList(chat.id), /No schedules for Bittensor Ops yet/);
  const out = T.toolSet(chat.id, { name: "Sunday trade review", prompt: "Review last week's trades and grade each one.", time: "09:30", days: ["Sunday"], send_to_telegram: true });
  assert.match(out, /Schedule created: "Sunday trade review"/);
  assert.match(out, /It is ON/);
  assert.match(out, /sent to the owner's Telegram/);
  const [s] = S.schedules.list();
  assert.deepEqual(s.spec, { kind: "daily", time: "09:30", days: [0], tz: "Europe/London" });
  assert.equal(s.projectId, ops.id);
  assert.deepEqual([s.engine, s.model, s.enabled, s.telegram], ["opencode", "kimi-k3", true, true]);
  T.toolSet(chat.id, { name: "Daily digest", prompt: "The daily digest.", time: "07:30" });
  assert.deepEqual(S.schedules.list().find((x) => x.name === "Daily digest")!.spec, { kind: "daily", time: "07:30", days: [0, 1, 2, 3, 4, 5, 6], tz: "Europe/London" });
  assert.match(T.toolList(chat.id), /"Sunday trade review".*ON, results also to Telegram/);
  assert.throws(() => T.toolSet(chat.id, { name: "sunday trade review", prompt: "again", time: "10:00" }), /already a schedule called/);
  for (const bad of [{ name: "x", prompt: "y" }, { name: "x", prompt: "y", time: "9.30" }, { name: "x", prompt: "y", every_minutes: 5 }, { name: "x", prompt: "y", time: "09:30", days: ["someday"] }, { name: "x", prompt: "y", time: "09:30", timezone: "Mars/Olympus" }, { prompt: "no name", time: "09:30" }])
    assert.throws(() => T.toolSet(chat.id, bad), T.ScheduleToolError, JSON.stringify(bad));
});

test("it changes, pauses and removes its own, and can't see or touch another bot's", () => {
  const s = S.schedules.list().find((x) => x.name === "Sunday trade review")!;
  assert.match(T.toolSet(chat.id, { id: s.id, time: "10:00", enabled: false }), /Schedule changed.*\n.*paused/);
  const now = S.schedules.get(s.id)!;
  assert.deepEqual([now.spec, now.enabled, now.telegram, now.prompt], [{ kind: "daily", time: "10:00", days: [0], tz: "Europe/London" }, false, true, "Review last week's trades and grade each one."], "only what was named changed");
  assert.match(T.toolList(otherChat.id), /No schedules for Landlord Ops yet/);
  assert.throws(() => T.toolSet(otherChat.id, { id: s.id, enabled: true }), /No schedule .* for Landlord Ops/);
  assert.throws(() => T.toolDelete(otherChat.id, s.id), /No schedule .* for Landlord Ops/);
  assert.equal(S.schedules.get(s.id)!.enabled, false);
  assert.match(T.toolDelete(chat.id, s.id), /Schedule removed: "Sunday trade review"/);
  assert.equal(S.schedules.get(s.id), undefined);
});

test("a run nobody started can't make or change schedules", () => {
  const daily = S.schedules.list().find((x) => x.name === "Daily digest")!;
  // the schedule's own chat, as a run would have it
  const run = sessions.create({ title: "⏰ Daily digest", engine: "opencode", model: "kimi-k3", projectId: ops.id });
  db.prepare("UPDATE schedules SET session_id = ? WHERE id = ?").run(run.id, daily.id);
  assert.throws(() => T.toolSet(run.id, { name: "Every 15 minutes forever", prompt: "x", every_minutes: 15 }), /a run can't make or change schedules/);
  assert.throws(() => T.toolDelete(run.id, daily.id), /a run can't make or change schedules/);
  const job = sessions.create({ title: "Alpha Dog → Bittensor Ops · check SN59", engine: "opencode", model: "kimi-k3", projectId: ops.id });
  assert.throws(() => T.toolSet(job.id, { name: "x", prompt: "y", time: "09:00" }), /a job the Alpha Dog handed over/);
  assert.throws(() => T.toolList(undefined), /can't tell which chat is asking/);
  assert.equal(S.schedules.list().length, 1, "nothing was added");
});
