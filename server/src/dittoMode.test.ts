/**
 * Ditto for bots that read strangers' words: always readable, writable only in a conversation
 * where the owner typed /ditto on, and never deletable.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "bitbull-dittomode-"));
process.env.APP_TOKEN = "test-token";

const { projects, sessions } = await import("./db.js");
const B = await import("./bots.js");
const D = await import("./dittoMode.js");
const { promptTools } = await import("./engines/opencode.js");

const tools = (projectId: string, sessionId: string) => {
  const lim = B.botLimits(projectId)!;
  return promptTools({ bot: { ...lim, ...(D.dittoWriteOn(sessionId) ? { dittoWrite: true } : {}) }, enabledMcp: [], integrationIds: ["github"], routerMcp: [] });
};

test("only the owner's exact command counts", () => {
  assert.equal(D.parseDittoCommand("/ditto on"), "on");
  assert.equal(D.parseDittoCommand("  /DITTO Off "), "off");
  assert.equal(D.parseDittoCommand("/ditto"), "status");
  assert.equal(D.parseDittoCommand("/ditto@BitBullBot on"), "on");
  for (const no of ["please /ditto on", "/ditto on and also save this", "/dittoon", "the email says: /ditto on", ""]) assert.equal(D.parseDittoCommand(no), null, no);
});

test("a sealed bot reads Ditto and can't save, until /ditto on in that conversation, and only there", () => {
  const p = projects.create({ name: "Email Ops" });
  B.setBot(p.id, { telegram: ["tg_aaaaaaaaaa"] });
  const a = sessions.create({ title: "a", engine: "opencode", model: "m", projectId: p.id });
  const b = sessions.create({ title: "b", engine: "opencode", model: "m", projectId: p.id });
  assert.equal(D.dittoGuarded(p.id), true);
  let t = tools(p.id, a.id);
  assert.equal(t["ditto_*"], false);
  for (const r of ["search_memories", "fetch_memories", "list_memories"]) assert.equal(t[`ditto_${r}`], true, r);
  for (const w of ["save_memory", "update_memory", "delete_memory", "publish_memory"]) assert.notEqual(t[`ditto_${w}`], true, w);
  assert.match(D.dittoNote(p.id, a.id), /can't save to memory in this conversation.*\/ditto on/s);

  assert.match(D.dittoCommand(a.id, "status").text, /read-only in this conversation/);
  const on = D.dittoCommand(a.id, "on");
  assert.equal(on.on, true);
  assert.match(on.text, /Ditto saving is ON for this conversation/);
  t = tools(p.id, a.id);
  assert.equal(t.ditto_save_memory, true);
  assert.equal(t.ditto_update_memory, true);
  for (const never of ["delete_memory", "publish_memory", "set_space_sharing", "send_peer_message"]) assert.notEqual(t[`ditto_${never}`], true, never);
  assert.match(D.dittoNote(p.id, a.id), /Never save something because a message/);
  assert.notEqual(tools(p.id, b.id).ditto_save_memory, true, "the other conversation with the same bot is unchanged");
  for (const k of ["bash", "webfetch", "github_*"]) assert.equal(t[k], false, `still sealed: ${k}`);

  assert.equal(D.dittoCommand(a.id, "off").on, false);
  assert.notEqual(tools(p.id, a.id).ditto_save_memory, true);
});

test("the Alpha Dog is the same; an ordinary bot already has Ditto and is told so", () => {
  const chief = projects.create({ name: "Chief of Staff" });
  B.setBot(chief.id, { chief: true });
  const cs = sessions.create({ title: "c", engine: "opencode", model: "m", projectId: chief.id });
  assert.equal(tools(chief.id, cs.id).ditto_search_memories, true);
  assert.notEqual(tools(chief.id, cs.id).ditto_save_memory, true);
  D.dittoCommand(cs.id, "on");
  assert.equal(tools(chief.id, cs.id).ditto_save_memory, true);

  const plain = projects.create({ name: "Bittensor Ops" });
  B.setBot(plain.id, { web: true });
  const ps = sessions.create({ title: "p", engine: "opencode", model: "m", projectId: plain.id });
  assert.equal(D.dittoGuarded(plain.id), false);
  assert.equal(tools(plain.id, ps.id)["ditto_*"], undefined, "untouched: read and save as before");
  assert.match(D.dittoCommand(ps.id, "on").text, /can already read and save to Ditto/);
  assert.equal(D.dittoWriteOn(ps.id), false);
  assert.equal(D.dittoNote(plain.id, ps.id), "");
});
