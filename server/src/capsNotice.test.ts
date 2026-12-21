/** A conversation that carries on after its abilities changed is told so, once, in the turn itself. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "bitbull-caps-"));
process.env.APP_TOKEN = "test-token";

const { projects, sessions } = await import("./db.js");
const B = await import("./bots.js");
const D = await import("./dittoMode.js");
const C = await import("./capsNotice.js");

test("an old conversation is told what it can do now; a new one, and an unchanged one, are not", () => {
  const p = projects.create({ name: "Bittensor Ops" });
  B.setBot(p.id, { telegram: ["tg_aaaaaaaaaa"], taostats: true });
  const s = sessions.create({ title: "talk", engine: "opencode", model: "m", projectId: p.id });
  const fresh = sessions.create({ title: "new", engine: "opencode", model: "m", projectId: p.id });
  assert.equal(C.capsNotice(p.id, fresh.id, 0), "", "a first turn has the system prompt and needs no note");
  assert.equal(C.capsNotice(p.id, fresh.id, 2), "", "and nothing has changed since");

  // a conversation that was already going before this existed (the case that went wrong)
  const first = C.capsNotice(p.id, s.id, 12);
  assert.match(first, /^\[Note from BitBull, not from the owner/);
  assert.match(first, /schedules_list, schedules_set, schedules_delete/);
  assert.match(first, /Taostats: ON \(taostats_get\)\. It needs no shell and no web\./);
  assert.match(first, /The web: off\./);
  assert.match(first, /may be out of date\. Don't repeat it from memory/);
  assert.match(first, /not MCP resources/);
  assert.equal(C.capsNotice(p.id, s.id, 14), "", "said once");

  // the owner ticks the web for the bot: the next turn says so
  B.setBot(p.id, { ...B.botFor(p.id)!, web: true });
  assert.match(C.capsNotice(p.id, s.id, 16), /The web: ON, for sites already allowed \(you can't ask for new ones\)\./);
  assert.equal(C.capsNotice(p.id, s.id, 18), "");
  // /ditto on in this conversation
  D.setDittoWrite(s.id, true);
  assert.match(C.capsNotice(p.id, s.id, 20), /saving is ON in this conversation/);
  // a mailbox ticked: private, so the web and Taostats go, and it is told that too
  B.setBot(p.id, { ...B.botFor(p.id)!, mail: ["mb_aaaaaaaaaa"] });
  const sealed = C.capsNotice(p.id, s.id, 22);
  assert.match(sealed, /Mail: 1 mailbox, read and draft/);
  assert.match(sealed, /Taostats: off\./);
  assert.match(sealed, /The web: off\./);
});

test("a project chat on the BitBull side hears about schedules once", () => {
  const p = projects.create({ name: "Some repo" });
  const s = sessions.create({ title: "work", engine: "opencode", model: "m", projectId: p.id });
  const n = C.capsNotice(p.id, s.id, 4);
  assert.match(n, /Schedules: you can create, change, pause and remove/);
  assert.ok(!/Taostats|Ditto memory/.test(n), "nothing about bot limits for a chat that isn't a bot's");
  assert.equal(C.capsNotice(p.id, s.id, 6), "");
});
