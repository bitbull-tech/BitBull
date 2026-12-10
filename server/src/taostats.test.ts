/** Taostats for bots: BitBull makes the call, read-only, v1 only, and the key never comes back. */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "bitbull-tao-"));
process.env.APP_TOKEN = "test-token";
process.env.TAOSTATS_API_KEY = "tao-test-key-0123456789abcdef";

const { projects } = await import("./db.js");
const B = await import("./bots.js");
const T = await import("./taostats.js");
const { promptTools } = await import("./engines/opencode.js");

test("a call can only be a GET to the v1 API on Taostats' own host", () => {
  assert.deepEqual(T.taostatsUrl("/v1/subnets/pools", { netuid: 59, limit: 50 }), { url: "https://api.taostats.io/v1/subnets/pools?netuid=59&limit=50" });
  assert.deepEqual(T.taostatsUrl("/v1/accounts/5F3sa2TJAWMqDhXG6jhV4N8ko9SxwGy8TpaNS1repo5EYjQX"), { url: "https://api.taostats.io/v1/accounts/5F3sa2TJAWMqDhXG6jhV4N8ko9SxwGy8TpaNS1repo5EYjQX" });
  for (const bad of ["https://evil.example/v1/x", "//evil.example/v1/x", "/v1/../admin", "/v1/x?y=1", "/v1/x#frag", "/v2/price", "/v1/a b", "/v1//x", "", "/v1/x@evil.example"]) assert.ok("error" in T.taostatsUrl(bad), bad);
  assert.match((T.taostatsUrl("/api/price/latest/v1") as { error: string }).error, /switched off/);
  assert.match((T.taostatsUrl("/v1/price", { limit: 500 }) as { error: string }).error, /1 to 200/);
  assert.ok("error" in T.taostatsUrl("/v1/price", { "bad key": 1 }));
  assert.ok("error" in T.taostatsUrl("/v1/price", { x: "a\r\nHost: evil" }));
  assert.equal((T.taostatsUrl("/v1/price", { asset: "tao&x=1" }) as { url: string }).url, "https://api.taostats.io/v1/price?asset=tao%26x%3D1", "a value can't add parameters");
});

test("BitBull sends the raw key itself; what comes back never has it, and errors say what to do", async () => {
  const seen: Array<{ url: string; headers: Record<string, string> }> = [];
  let answer = { status: 200, body: JSON.stringify({ pagination: { next_page: null }, data: [{ price: "412.5", echo: "tao-test-key-0123456789abcdef" }] }) };
  T.setTaostatsFetch(async (url, init) => (seen.push({ url, headers: init.headers }), { status: answer.status, text: async () => answer.body }));
  const out = await T.taostatsGet("/v1/price", { asset: "tao" });
  assert.equal(seen[0].headers.Authorization, "tao-test-key-0123456789abcdef", "the raw key, no Bearer");
  assert.equal(seen[0].headers["User-Agent"], "bitbull-agent/1.0");
  assert.match(out, /"price":"412.5"/);
  assert.ok(!out.includes("tao-test-key"), "even if Taostats echoed it");
  answer = { status: 400, body: '{"message":"unknown parameter foo; valid: netuid, limit"}' };
  assert.match(await T.taostatsGet("/v1/subnets/pools", { foo: 1 }), /400[\s\S]*valid: netuid, limit/);
  answer = { status: 401, body: "no" };
  assert.match(await T.taostatsGet("/v1/price"), /refused BitBull's key[\s\S]*Settings → Integrations → Taostats/);
  answer = { status: 200, body: "x".repeat(70_000) };
  assert.match(await T.taostatsGet("/v1/price"), /\[cut at 60000 characters/);
  const before = seen.length;
  assert.match(await T.taostatsGet("https://evil.example/steal"), /v1 route/);
  assert.equal(seen.length, before, "a bad route is never sent anywhere");
  T.setTaostatsFetch(null);
});

test("the Bittensor bots have it from the start; a mail bot and the Alpha Dog never do", () => {
  const tao = projects.create({ name: "Bittensor Ops" });
  const old = B.setBot(tao.id, { title: "Subnets", dog: "gladiator", shell: false, web: true, mail: [] });
  assert.equal(old.taostats, true, "including one made before the tick existed");
  assert.match(B.botGuide(tao.id), /taostats_get[\s\S]*RAO/);
  const base = { enabledMcp: [], integrationIds: [], routerMcp: [] };
  assert.equal(promptTools({ ...base, bot: B.botLimits(tao.id) })["bitbull_taostats_*"], undefined, "on for it");
  assert.equal(promptTools(base)["bitbull_taostats_*"], false);
  const plain = projects.create({ name: "Garden Ops" });
  assert.equal(B.setBot(plain.id, {}).taostats, false);
  assert.equal(B.setBot(plain.id, { taostats: true }).taostats, true, "the owner can tick it for any bot");
  assert.equal(B.setBot(tao.id, { ...old, taostats: false }).taostats, false, "and untick it");
  const mail = projects.create({ name: "Email Ops" });
  assert.equal(B.setBot(mail.id, { mail: ["mb_0123456789"], taostats: true }).taostats, false);
  assert.equal(promptTools({ ...base, bot: B.botLimits(mail.id) })["bitbull_taostats_*"], false);
  const chief = projects.create({ name: "Chief" });
  assert.equal(B.setBot(chief.id, { chief: true, taostats: true }).taostats, false);
});
