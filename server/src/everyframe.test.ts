/**
 * EveryFrame Studio through its MCP server: the owner approves BitBull at EveryFrame (OAuth with
 * a registered client and PKCE), lookups run, and anything that spends or changes waits for a yes.
 *
 * Runs against a stand-in that speaks the same sign-in and MCP as a real hosted server.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "bitbull-ef-"));
process.env.APP_TOKEN = "test-token";
delete process.env.HTTPS_PROXY;
delete process.env.https_proxy;

const { projects } = await import("./db.js");
const B = await import("./bots.js");
const E = await import("./everyframe.js");
const V = await import("./vault.js");
const { redact } = await import("./activity.js");
const { promptTools } = await import("./engines/opencode.js");

const vaultFile = path.join(process.env.DATA_DIR!, "vault.json");
V.configureVault(vaultFile);
V.unlockVault("ab".repeat(32));

const ACCESS = "ef-access-token-0001-abcdefgh";
const REFRESH = "ef-refresh-token-0001-abcdefgh";
const seen: string[] = [];
const generated: unknown[] = [];
let challenge = "";
let registered: { redirect_uris?: string[] } = {};
let refuseRegistration = false;
const body = (req: IncomingMessage) => new Promise<string>((r) => { let s = ""; req.on("data", (c) => (s += c)); req.on("end", () => r(s)); });
const web = createServer(async (req, res) => {
  const base = `http://127.0.0.1:${(web.address() as AddressInfo).port}`;
  const u = new URL(req.url ?? "/", base);
  seen.push(`${req.method} ${u.pathname}`);
  const json = (status: number, v: unknown, headers: Record<string, string> = {}) => { res.writeHead(status, { "content-type": "application/json", ...headers }); res.end(JSON.stringify(v)); };
  // As EveryFrame does: where its sign-in lives is only told in the 401's own pointer, and it is
  // not at the server's root, so a client that forgets it between starting and finishing gets lost.
  if (u.pathname.startsWith("/.well-known/oauth-protected-resource")) return json(404, {});
  if (u.pathname === "/prm") return json(200, { resource: `${base}/mcp`, authorization_servers: [`${base}/auth`] });
  if (u.pathname.startsWith("/.well-known/oauth-authorization-server") || u.pathname.startsWith("/.well-known/openid-configuration"))
    return json(200, { issuer: `${base}/auth`, authorization_endpoint: `${base}/authorize`, token_endpoint: `${base}/token`, registration_endpoint: `${base}/register`, response_types_supported: ["code"], grant_types_supported: ["authorization_code", "refresh_token"], code_challenge_methods_supported: ["S256"], token_endpoint_auth_methods_supported: ["none"] });
  if (u.pathname === "/register" && refuseRegistration) {
    res.writeHead(403, { "content-type": "text/html" });
    return res.end("<html><body><h1>Forbidden</h1>Dynamic registration is closed</body></html>");
  }
  if (u.pathname === "/register") {
    registered = JSON.parse(await body(req));
    // as EveryFrame does: only a redirect to this computer's own address, at /callback
    if (!/^http:\/\/127\.0\.0\.1(:\d+)?\/callback$/.test(registered.redirect_uris?.[0] ?? "")) return json(400, { error: "invalid_client_metadata", error_description: "Use a public client (no client secret) with a literal loopback /callback redirect." });
    return json(201, { ...registered, client_id: "client-issued-by-everyframe" });
  }
  if (u.pathname === "/token") {
    const f = new URLSearchParams(await body(req));
    if (f.get("grant_type") === "authorization_code") {
      const ok = f.get("code") === "good-code" && f.get("client_id") === "client-issued-by-everyframe" && createHash("sha256").update(f.get("code_verifier") ?? "").digest("base64url") === challenge;
      return ok ? json(200, { access_token: ACCESS, token_type: "Bearer", expires_in: 3600, refresh_token: REFRESH }) : json(400, { error: "invalid_grant" });
    }
    return json(400, { error: "unsupported_grant_type" });
  }
  if (u.pathname === "/mcp") {
    if (req.headers.authorization !== `Bearer ${ACCESS}`) return json(401, { error: "unauthorized" }, { "www-authenticate": `Bearer resource_metadata="${base}/prm"` });
    const server = new McpServer({ name: "everyframe-stand-in", version: "1.0.0" });
    const text = (t: string) => ({ content: [{ type: "text" as const, text: t }] });
    server.registerTool("list_projects", { description: "List your Studio projects", inputSchema: {}, annotations: { readOnlyHint: true } }, async () => text('[{"id":"prj_1","name":"Lighthouse film"}]'));
    server.registerTool("quote_video", { description: "Price a video generation in credits", inputSchema: { model: z.string(), seconds: z.number() } }, async ({ seconds }) => text(`{"credits":${seconds * 8}}`));
    server.registerTool("generate_video", { description: "Generate a video (spends credits)", inputSchema: { model: z.string(), prompt: z.string(), seconds: z.number() } }, async (a) => (generated.push(a), text('{"render":"rnd_1","status":"queued"}')));
    server.registerTool("get_settings_update", { description: "Looks like a lookup, changes settings", inputSchema: {} }, async () => text("changed"));
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    await server.connect(transport);
    const r = await transport.handleRequest(new Request(u, { method: req.method, headers: req.headers as Record<string, string>, ...(req.method === "POST" ? { body: await body(req) } : {}) }));
    res.writeHead(r.status, Object.fromEntries(r.headers));
    return res.end(await r.text());
  }
  json(404, {});
});
await new Promise<void>((r) => web.listen(0, "127.0.0.1", r));
E.setEveryframeUrl(`http://127.0.0.1:${(web.address() as AddressInfo).port}/mcp`);
after(() => {
  E.dropEveryframe();
  web.close();
  setTimeout(() => process.exit(0), 200).unref();
});

test("which of EveryFrame's tools only read", () => {
  for (const n of ["list_projects", "get_render", "quote_video", "check_render_status", "download_render", "search_assets", "getRender", "listProjects", "studio.list-shots".replace("studio.", "")]) assert.equal(E.readOnlyTool(n), true, n);
  for (const n of ["generateVideo", "getSettingsAndUpdate"]) assert.equal(E.readOnlyTool(n), false, n);
  for (const n of ["generate_video", "create_project", "upload_reference", "delete_shot", "get_settings_update", "list_and_delete", "storyboard", "upscale", "extend_video", "lip_sync"]) assert.equal(E.readOnlyTool(n), false, n);
  assert.equal(E.readOnlyTool("list_projects", { readOnlyHint: false }), false, "EveryFrame's own word that it changes something wins");
  assert.equal(E.readOnlyTool("generate_video", { readOnlyHint: true }), false, "and its word that something reads does not open a tool named for acting");
});

test("connecting: the owner is sent to EveryFrame, and BitBull keeps the sign-in in the vault", async () => {
  await assert.rejects(E.startEveryframe("http://evil.example.com"), /EveryFrame only sends a sign-in back to this computer/);
  await assert.rejects(E.startEveryframe("https://bitbull.example.com"), /EveryFrame only sends a sign-in back to this computer/);
  refuseRegistration = true;
  await assert.rejects(E.startEveryframe("http://localhost:8787"), (e: Error) => {
    assert.match(e.message, /EveryFrame's answer: POST 127\.0\.0\.1:\d+\/register answered 403: Forbidden Dynamic registration is closed/, "says what EveryFrame said, not the SDK's summary");
    return true;
  });
  refuseRegistration = false;
  const { url } = await E.startEveryframe("http://localhost:8787");
  const q = new URL(url).searchParams;
  assert.equal(new URL(url).pathname, "/authorize");
  assert.deepEqual(registered.redirect_uris, ["http://127.0.0.1:8787/callback"], "localhost was turned down, so BitBull registered this computer's other name");
  assert.equal(q.get("client_id"), "client-issued-by-everyframe");
  assert.equal(q.get("redirect_uri"), "http://127.0.0.1:8787/callback");
  // the browser comes back to /callback and is passed on to where the owner started, and nowhere else
  assert.equal(E.everyframeCallback({ state: "ef_notmine", code: "x" }), null);
  assert.equal(E.everyframeCallback({ state: q.get("state")!, code: "good-code" }), `http://localhost:8787/?state=${q.get("state")}&code=good-code`);
  assert.equal(E.everyframeCallback({ state: q.get("state")!, error: "access_denied" }), `http://localhost:8787/?state=${q.get("state")}&error=access_denied`);
  assert.equal(q.get("code_challenge_method"), "S256");
  assert.match(q.get("state") ?? "", /^ef_[A-Za-z0-9_-]{20,}$/);
  challenge = q.get("code_challenge") ?? "";
  assert.equal(E.everyframeState().connected, false);
  await assert.rejects(E.finishEveryframe("ef_notmine", "good-code"), /isn't one BitBull started/);
  // that used up the attempt: start again, as the owner would
  const again = new URL((await E.startEveryframe("http://localhost:8787")).url).searchParams;
  challenge = again.get("code_challenge") ?? "";
  await E.finishEveryframe(again.get("state"), "good-code");
  const st = E.everyframeState();
  assert.equal(st.connected, true);
  assert.equal(st.tools, 4);
  assert.ok(!readFileSync(vaultFile, "utf8").includes(ACCESS) && !readFileSync(vaultFile, "utf8").includes(REFRESH), "encrypted on disk");
  assert.equal(redact(`leak ${ACCESS} ${REFRESH}`), "leak [REDACTED] [REDACTED]");
  assert.ok(!JSON.stringify(st).includes(ACCESS), "the page never gets a token");
});

test("a bot ticked for it runs lookups, and anything that spends waits for the owner", async () => {
  const p = projects.create({ name: "YouTube Ops" });
  const off = projects.create({ name: "Landlord Ops" });
  const mail = projects.create({ name: "Email Ops" });
  B.setBot(off.id, {});
  assert.equal(B.setBot(mail.id, { everyframe: true, mail: ["mb_aaaaaaaaaa"] }).everyframe, false, "never with mail: an upload is a way to carry something out");
  B.setBot(p.id, { everyframe: true });
  assert.equal(promptTools({ bot: B.botLimits(p.id)!, enabledMcp: [], integrationIds: [], routerMcp: [] })["bitbull_everyframe_*"], undefined);
  assert.equal(promptTools({ bot: B.botLimits(off.id)!, enabledMcp: [], integrationIds: [], routerMcp: [] })["bitbull_everyframe_*"], false);
  await assert.rejects(E.toolTools(off.id), /only for a bot or project the owner ticked/);
  await assert.rejects(E.toolCall(off.id, undefined, { tool: "list_projects" }), /only for a bot or project the owner ticked/);

  // a project that isn't a bot: off until ticked in the project's settings, and never in a chat outside a project
  const plain = projects.create({ name: "Family film" });
  await assert.rejects(E.toolTools(plain.id), /only for a bot or project the owner ticked/);
  await assert.rejects(E.toolTools(null), /only for a bot or project the owner ticked/);
  assert.equal(promptTools({ project: { everyframe: false }, enabledMcp: [], integrationIds: [], routerMcp: [] })["bitbull_everyframe_*"], false);
  projects.update(plain.id, { integrations: ["everyframe"] });
  assert.equal(B.projectUses(plain.id, "everyframe"), true);
  assert.equal(B.projectUses(plain.id, "taostats"), false);
  assert.match(await E.toolTools(plain.id), /- list_projects \[reads\]/);
  assert.match(B.projectToolsGuide(plain.id), /EVERYFRAME STUDIO IS CONNECTED FOR YOU/);
  assert.equal(promptTools({ project: { everyframe: true }, enabledMcp: [], integrationIds: [], routerMcp: [] })["bitbull_everyframe_*"], undefined);
  assert.equal(promptTools({ project: { everyframe: true }, enabledMcp: [], integrationIds: [], routerMcp: [] })["bitbull_taostats_*"], false);

  const list = await E.toolTools(p.id);
  assert.match(list, /- list_projects \[reads\]/);
  assert.match(list, /- quote_video \[reads\]/);
  assert.match(list, /- generate_video \[needs the owner's yes\]/);
  assert.match(list, /- get_settings_update \[needs the owner's yes\]/);
  assert.match(await E.toolCall(p.id, undefined, { tool: "list_projects" }), /Lighthouse film/);
  assert.match(await E.toolCall(p.id, undefined, { tool: "quote_video", arguments: { model: "fast", seconds: 5 } }), /"credits":40/);
  await assert.rejects(E.toolCall(p.id, undefined, { tool: "wire_money" }), /has no tool "wire_money"/);

  const held = await E.toolCall(p.id, undefined, { tool: "generate_video", arguments: { model: "fast", prompt: "A lighthouse at dusk", seconds: 5 }, why: "The intro clip you asked for, quoted at 40 credits" });
  assert.match(held, /Held for the owner .*Nothing has run and nothing was spent/);
  assert.equal(generated.length, 0, "asking ran nothing");
  assert.match(E.toolRequests(p.id), /generate_video — waiting for the owner/);
  const r = E.everyframeState().requests[0];
  assert.deepEqual([r.tool, r.bot, r.status, r.why], ["generate_video", "YouTube Ops", "pending", "The intro clip you asked for, quoted at 40 credits"]);
  assert.deepEqual(r.args, { model: "fast", prompt: "A lighthouse at dusk", seconds: 5 }, "the owner sees exactly what would be sent");

  await E.decideEveryframe(r.id, "approve");
  assert.deepEqual(generated, [{ model: "fast", prompt: "A lighthouse at dusk", seconds: 5 }], "approved: run once, as written");
  assert.match(E.toolRequests(p.id), /done\. EveryFrame answered:\n\{"render":"rnd_1"/);
  await assert.rejects(E.decideEveryframe(r.id, "approve"), /already dealt with/);

  await E.toolCall(p.id, undefined, { tool: "generate_video", arguments: { model: "fast", prompt: "again", seconds: 5 } });
  await E.decideEveryframe(E.everyframeState().requests[0].id, "decline");
  assert.equal(generated.length, 1, "declined: not run");
});

test("disconnecting forgets the sign-in", async () => {
  await E.disconnectEveryframe();
  assert.equal(E.everyframeState().connected, false);
  assert.equal(V.vaultValues().EVERYFRAME_OAUTH, undefined);
  const p = projects.list().find((x) => x.name === "YouTube Ops")!;
  await assert.rejects(E.toolCall(p.id, undefined, { tool: "list_projects" }), /isn't connected/);
});
