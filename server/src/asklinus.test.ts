/**
 * AskLinus as a second model provider (asklinus.ts, provider.ts): its model in every picker,
 * the main-provider switch, OpenCode's config for it, and its usage read as a balance.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "bitbull-linus-"));
process.env.APP_TOKEN = "test-token";
process.env.SAYGM_API_KEY = "";
process.env.ASKLINUS_API_KEY = "";
delete process.env.MODEL_PROVIDER;
delete process.env.DITTO_ROUTER_KEY;

const { config, reloadConfig } = await import("./config.js");
const P = await import("./provider.js");
const A = await import("./asklinus.js");
const M = await import("./models.js");
const B = await import("./balances.js");
const { buildConfig, gatewayHint } = await import("./engines/opencode.js");
const { redact } = await import("./activity.js");

const KEY = "jmk_" + "testkey0123456789abcdef";
const set = (env: Record<string, string>) => {
  Object.assign(process.env, env);
  reloadConfig();
};
const seen: string[] = [];
let messagesStatus = 404;
A.setAsklinusFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
  const u = new URL(String(input));
  seen.push(`${init?.method ?? "GET"} ${u.pathname}`);
  const bearer = new Headers(init?.headers).get("authorization");
  if (bearer !== `Bearer ${KEY}`) return new Response("{}", { status: 401 });
  if (u.pathname === "/v1/models") return Response.json({ object: "list", data: [{ id: "asklinus", object: "model" }] });
  if (u.pathname === "/v1/messages") return new Response("{}", { status: messagesStatus });
  return new Response("{}", { status: 404 });
}) as typeof fetch);

test("which provider is the main one", () => {
  assert.equal(P.anyProvider(), false);
  assert.equal(P.mainProvider(), "saygm");
  set({ ASKLINUS_API_KEY: KEY });
  assert.equal(P.mainProvider(), "asklinus", "the only provider with a key is the main one");
  assert.equal(P.defaultModel(), "asklinus/asklinus");
  assert.equal(P.smallModel(), "asklinus/asklinus");
  set({ SAYGM_API_KEY: "gm_live_abcdefabcdef", DEFAULT_MODEL: "claude-sonnet-5", SMALL_MODEL: "claude-haiku-5" });
  assert.equal(P.mainProvider(), "saygm", "both keys: SayGM until the owner chooses");
  assert.equal(P.defaultModel(), "claude-sonnet-5");
  set({ MODEL_PROVIDER: "asklinus" });
  assert.equal(P.mainProvider(), "asklinus");
  assert.equal(P.defaultModel(), "asklinus/asklinus");
  set({ ASKLINUS_API_KEY: "" });
  assert.equal(P.mainProvider(), "saygm", "chosen, but its key is gone: back to the one that works");
  set({ ASKLINUS_API_KEY: KEY, SAYGM_API_KEY: "" });
  assert.equal(redact(`leak ${KEY}`), "leak [REDACTED]");
});

test("its model is offered as a chat model, and only with a key", async () => {
  const list = await A.asklinusModels(true);
  assert.deepEqual(list, [{ id: "asklinus", name: "AskLinus (auto-routing)", contextLength: undefined }]);
  const m = M.fromAsklinus(list[0]);
  assert.deepEqual([m.id, m.gateway, m.api, m.price], ["asklinus/asklinus", "asklinus", "chat", undefined]);
  assert.equal(P.asklinusModelId(m.id), "asklinus");
  assert.equal(P.asklinusModelId("claude-sonnet-5"), null);
  const all = await M.chatModels(true);
  assert.deepEqual(all.map((x) => x.id), ["asklinus/asklinus"], "no SayGM key: SayGM isn't asked, and AskLinus alone is the catalogue");
  assert.equal(M.routerRefusal("asklinus/asklinus", all[0]), null);
  assert.match(M.routerRefusal("asklinus/other", undefined) ?? "", /AskLinus doesn't list it/);
  // a key AskLinus turns away still shows its model, with the reason kept for Settings
  set({ ASKLINUS_API_KEY: "jmk_wrongwrongwrongwrong" });
  assert.equal((await A.asklinusModels(true)).length, 1);
  assert.match(A.asklinusState().error ?? "", /didn't accept the key/);
  set({ ASKLINUS_API_KEY: "" });
  assert.deepEqual(await A.asklinusModels(true), []);
  set({ ASKLINUS_API_KEY: KEY });
});

test("OpenCode is given AskLinus as a provider, with its own model id, and uses it by default when it is the main one", async () => {
  const models = await M.chatModels(true);
  const cfg = buildConfig([...models, { id: "claude-sonnet-5", name: "Claude Sonnet 5", family: "anthropic", api: "anthropic" }]) as { model?: string; small_model?: string; provider: Record<string, { npm: string; options: { baseURL: string; apiKey: string }; models: Record<string, unknown> }> };
  assert.deepEqual(Object.keys(cfg.provider.asklinus.models), ["asklinus"]);
  assert.equal(cfg.provider.asklinus.npm, "@ai-sdk/openai-compatible");
  assert.equal(cfg.provider.asklinus.options.baseURL, "https://asklinus.ai/v1");
  assert.equal(cfg.model, "asklinus/asklinus");
  assert.equal(cfg.small_model, "asklinus/asklinus", "titles and summaries follow the main provider");
  assert.match(gatewayHint('{"error":{"code":"insufficient_credits"}} 402', "asklinus/asklinus", "asklinus") ?? "", /AskLinus refused the request: not enough credits/);
  assert.match(gatewayHint("401 unauthorized", "asklinus/asklinus", "asklinus") ?? "", /Settings → Integrations → AskLinus/);
});

test("the Claude engine is offered only if AskLinus answers on the Anthropic-style endpoint", async () => {
  messagesStatus = 404;
  assert.equal(await A.messagesServed(), false);
  A.setAsklinusFetch(null);
  A.setAsklinusFetch((async () => new Response('{"error":"bad request"}', { status: 400 })) as typeof fetch);
  assert.equal(await A.messagesServed(), true, "a 400 to an empty body means the endpoint is there");
  A.setAsklinusFetch((async () => { throw new Error("offline"); }) as typeof fetch);
  assert.equal(await A.messagesServed(), null, "couldn't tell: not a no");
});

test("its key usage is read as today's spend, and as a balance only when it states one", () => {
  assert.deepEqual(B.readAsklinusUsage({ requests_today: 41, spend_today_usd: 1.25, in_flight: 0, limits: { requests_per_minute: 300, daily_spend_usd: 50 } }), { spentToday: 1.25 });
  assert.deepEqual(B.readAsklinusUsage({ balance_usd: "12.50", today: { spend_usd: 0.4, requests: 3 } }), { balance: 12.5, spentToday: 0.4 });
  assert.deepEqual(B.readAsklinusUsage({ requests: 3, limits: { rpm: 30 } }), {});
  assert.equal(config.asklinus.apiKey, KEY);
});

test("a key saved in the vault is reported as locked after a restart, not as missing", async () => {
  const V = await import("./vault.js");
  V.configureVault(path.join(process.env.DATA_DIR!, "vault.json"));
  V.unlockVault("cd".repeat(32));
  set({ ASKLINUS_API_KEY: "" });
  assert.equal(A.asklinusLocked(), false, "nothing saved: nothing is locked");
  V.vaultSet("ASKLINUS_API_KEY", KEY);
  reloadConfig();
  assert.equal(config.asklinus.apiKey, KEY);
  assert.equal(A.asklinusLocked(), false, "saved and readable");
  V.lockVault(); // what every restart does
  reloadConfig();
  assert.equal(config.asklinus.apiKey, "");
  assert.equal(A.asklinusLocked(), true, "saved, but out of reach until Unlock");
  assert.equal(A.asklinusState().locked, true);
  V.unlockVault("cd".repeat(32));
  reloadConfig();
  assert.equal(A.asklinusLocked(), false);
  V.vaultSet("ASKLINUS_API_KEY", null);
  reloadConfig();
  A.noteVaulted(); // as saving the setting does (settings.ts)
  V.lockVault();
  assert.equal(A.asklinusLocked(), false, "removed: no longer reported");
});
