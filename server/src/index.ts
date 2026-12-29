import { randomUUID, timingSafeEqual } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { serve } from "@hono/node-server";
import { serveStatic } from "@hono/node-server/serve-static";
import { Hono, type Context } from "hono";
import { streamSSE } from "hono/streaming";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { assertConfig, config, paths, ROOT, readFileOverrides, reloadConfig, writeOverrides, type EngineId } from "./config.js";
import "./log.js";
import { engines, isRunning } from "./agent.js";
import {
  abortTurn,
  activeTurnId,
  collectTurn,
  latestTurnId,
  resetStaleTurns,
  snapshot as snapshotTurn,
  startTurn,
  watch as watchTurn,
  type TurnRecord,
  type TurnStatus,
} from "./turns.js";
import { messages, projects, sessions, storedFiles, turns, workspaceFor } from "./db.js";
import { collect, contentType, disposition, insideReal, outputsDuring, zip } from "./outputs.js";
import { insideWorkspace, mirrorFile, newEncryptionKey, resetStorage, restoreFile, resumeMirror, storageEnabled } from "./storage.js";
import { brand, brandAsset, saveScheme } from "./brand.js";
import { advise, usageByModel } from "./advisor.js";
import { routerBackground, routerMcpServers, routerModels, routerReview } from "./router.js";
import { connectState, CONNECTIONS_URL, startConnect } from "./dittoConnect.js";
import { balances } from "./balances.js";
import { isPastedName, pastedContent, rememberPasted, searchChats } from "./pasted.js";
import { claim as claimChange, decide as decideChange, getChange, listChanges } from "./folderChanges.js";
import { allScopes, pruneScopes, setScope } from "./linkScopes.js";
import { compatState, runCompat, scheduleCompat } from "./compat.js";
import { MAX_SCHEDULES, runSchedule, ScheduleInput, schedules, startScheduler } from "./schedules.js";
import { cancelPairing, notifyOwner, startPairing, startTelegram, syncTelegram, telegramState, unpair } from "./telegram.js";
import { usageReport } from "./usage.js";
import { copySaygmKey, listKeyProviders, listProviderKeys, ProviderKeyError, removeProviderKey, saveProviderKey, setProviderKeyEnabled } from "./providerKeys.js";
import { addCapture, CaptureSchema, takeCapture } from "./captures.js";
import { logTranscription, speak, transcribe, voiceStatus } from "./voice.js";
import { atlasWorkflows, integrations, probeIntegrations } from "./integrations.js";
import { dittoEnabled, listDittoTools, probeDitto, resetDitto } from "./ditto.js";
import { reloadOpencode, stopOpencode } from "./engines/opencode.js";
import { listModels, modelDetail, publicModels, routerState } from "./models.js";
import { describeSettings, status, updateSettings } from "./settings.js";
import { recent, record, subscribe, type Level } from "./activity.js";
import { exportJson, exportMarkdown } from "./export.js";
import { addApproval, decide, fromEgress, networkState, proxyCheck, revoke, ScopeRefused, normalizeHost, staticAllowlist } from "./egress.js";
import { handleMcp, MCP_PATH, BITBULL_MCP_HEADER, CATHEDRAL_MCP_PATH, LEADPOET_MCP_PATH, mcpTokenOk } from "./mcp.js";
import { decideCreate, handleCathedralMcp, listCreateRequests } from "./cathedral.js";
import { disconnect as leadpoetDisconnect, finishConnect as leadpoetFinish, finishFromUrl as leadpoetFinishFromUrl, leadpoetState, proxyMcp as leadpoetMcp, startConnect as leadpoetConnect } from "./leadpoet.js";
import { linksAvailable, listLinks } from "./links.js";
import { inspectRepo, listRepos, repoDiffStat, syncRepo, addRepo, linkedRepos, setRemote, findRepos } from "./repos.js";
import { compareUrl, openPrFor, parseGithubRemote, requestDittoReview } from "./github.js";
import { FOCUS, getSwarm, listSwarms, loadRuns, publicSwarm, resumeSwarm, startSwarm, stopSwarm } from "./swarm.js";
import { alphaModel, jobsFor, poundFor, ROLE_INFO, ROLES, setPound } from "./pound.js";
import { botFor, botModel, castFor, dogsTaken, DOGS, isBot, setBot, unsetBot } from "./bots.js";
import { createImported, EXPORT_PROMPT, parseExport } from "./botImport.js";
import { ensureChief } from "./botTeam.js";
import { dittoCommand, dittoGuarded, setDittoWrite } from "./dittoMode.js";
import { taostatsReady } from "./taostats.js";
import { asklinusLocked } from "./asklinus.js";
import { anyProvider, ASKLINUS_PREFIX, defaultModel, mainProvider } from "./provider.js";
import { EveryframeError, everyframeCallback, decideEveryframe, disconnectEveryframe, everyframeState, finishEveryframe, startEveryframe } from "./everyframe.js";
import { DiscordError, addOwnerChannel, addOwnerServer, discordAvailable, discordState, dropOwnerChannels, removeDiscord, removeOwnerChannel, setDiscordToken, setWatched } from "./discord.js";
import { DiscordMeError, cancelDiscordSignIn, discordSignInInput, discordSignInView, removeDiscordMe, startDiscordSignIn } from "./discordme.js";
import { TgError, cancelTelegramSignIn, removeTelegramAccount, setWatchedChats, startTelegramSignIn, telegramPassword, tgAvailable, tgHostOpen, tgState } from "./tgwatch.js";
import { calendarState, connectCaldavCalendar, connectGoogleCalendar, connectMicrosoftCalendar, finishGoogleCalendar, setGoogleClient, davHostOpen, decideChange as decideCalendarChange, disconnectCalendar, dropCalendarTokens, setOwnerTz } from "./calendar.js";
import { addAccount, decideDraft, getAccount as getMailAccount, MailError, mailHostOpen, mailState, dropMailTokens, microsoftSignIn, removeAccount, startMicrosoft, testAccount } from "./mail.js";
import { benchState, startBench } from "./houndBench.js";
import { disconnect as saygmDisconnect, finishConnect as saygmFinish, SAYGM_CALLBACK, saygmConnectState, startConnect as saygmConnect } from "./saygmConnect.js";
import { probeModel } from "./modelProbe.js";
import { checkQuote } from "./houndChecks.js";
import { lockVault, unlockVault, VAULT_KEYS, vaultExists, vaultFile, vaultKeys, vaultSet, vaultUnlocked } from "./vault.js";
import { listSkills, mirrorSkillsInto, syncSkills } from "./skills.js";
import { migrateGates, withheldSkills, writeGates } from "./projectGates.js";

assertConfig();

const app = new Hono();
app.onError((err, c) => {
  if (err instanceof z.ZodError) return c.json({ error: "bad request", issues: err.issues.map((i) => `${i.path.join(".")}: ${i.message}`) }, 400);
  console.error("[server]", err);
  return c.json({ error: err instanceof Error ? err.message : String(err) }, 500);
});

// ---------- auth: single owner bearer token (header; ?token= only for the SSE streams) ----------
function tokenOk(given: string | undefined) {
  if (config.allowNoAuth && !config.appToken) return true;
  if (!given) return false;
  const a = Buffer.from(given);
  const b = Buffer.from(config.appToken);
  return a.length === b.length && timingSafeEqual(a, b);
}

app.use("/api/*", async (c, next) => {
  // Health and branding are public: the login screen has to render before there is a token.
  if (c.req.path === "/api/health" || c.req.path === "/api/brand" || c.req.path.startsWith("/api/brand/")) return next();
  const header = c.req.header("authorization")?.replace(/^Bearer\s+/i, "");
  // ?token= only for the live streams (EventSource can't send headers); everything else
  // needs the header, so the token isn't left in logs and history by ordinary requests
  const streamOnly = c.req.method === "GET" && /^\/api\/(activity|sessions\/[^/]+)\/stream$/.test(c.req.path);
  if (!tokenOk(header ?? (streamOnly ? c.req.query("token") : undefined))) return c.json({ error: "unauthorized" }, 401);
  return next();
});

// ---------- meta ----------
/**
 * Health, plus what this image was built from. `build-info.json` is written into the tree by
 * deploy.ps1, because the image deliberately carries no .git. Unauthenticated like the rest of
 * /api/health: it is a commit id on 127.0.0.1, and the threat model already treats localhost on
 * the owner's machine as trusted (R6). The launcher reads it to show deployed-vs-checkout.
 */
const buildInfo = (() => {
  try {
    const raw = readFileSync(path.join(process.cwd(), "build-info.json"), "utf8");
    const j = JSON.parse(raw) as Record<string, unknown>;
    const str = (k: string) => (typeof j[k] === "string" ? (j[k] as string).slice(0, 80) : undefined);
    // `stack`: "test" on a test stack (test-stack.ps1), so the page can say it isn't the live BitBull
    return { commit: str("commit"), branch: str("branch"), committed: str("committed"), dirty: j.dirty === true, deployedAt: str("deployedAt"), stack: str("stack") };
  } catch {
    return { commit: undefined, branch: undefined, committed: undefined, dirty: false, deployedAt: undefined, stack: undefined };
  }
})();

/** When this server started: a page loaded from an earlier one knows to load itself again (its scripts and pictures may be gone). */
const startedAt = Date.now();
app.get("/api/health", (c) => c.json({ ok: true, build: buildInfo, startedAt }));

/** Name, logos and colour overrides (see docs/BRANDING.md). Public: the login screen needs it. */
app.get("/api/brand", (c) => c.json(brand()));

const MIME: Record<string, string> = {
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".ico": "image/x-icon",
};
app.get("/api/brand/asset/:file", (c) => {
  const file = brandAsset(c.req.param("file"));
  if (!file) return c.json({ error: "not found" }, 404);
  // An SVG is served as a download-safe, script-free document: it is operator-supplied,
  // but it must not become a way to run script on the app's origin.
  return c.body(readFileSync(file), 200, {
    "content-type": MIME[path.extname(file).toLowerCase()] ?? "application/octet-stream",
    "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
    "cache-control": "public, max-age=300",
  });
});

app.get("/api/config", async (c) =>
  c.json({
    engines: Object.values(engines).map((e) => ({ id: e.id, label: e.label })),
    defaultEngine: config.agent.defaultEngine,
    defaultModel: defaultModel(),
    // which branch and commit this BitBull was built from: the page says so when it isn't the live one on main
    build: { branch: buildInfo.branch, commit: buildInfo.commit, dirty: buildInfo.dirty, stack: buildInfo.stack, startedAt },
    // what a fresh install still needs: shown as "Finish setting up" on the home screen
    // "saygm" stays the name the page reads for "has a model provider": either key will do
    setup: { saygm: anyProvider(), ditto: dittoEnabled() },
    // provider.ts: which providers have a key, and which one new chats, background work and the header's balance follow
    providers: { main: mainProvider(), saygm: !!config.saygm.apiKey, asklinus: !!config.asklinus.apiKey, asklinusModel: `${ASKLINUS_PREFIX}${config.asklinus.model}`,
      // Stored keys are locked (they lock on every restart), so a provider with no key may only be waiting
      // for Unlock: a locked vault doesn't say what it holds. The switch says so instead of just refusing.
      locked: vaultExists() && !vaultUnlocked() ? [...(config.saygm.apiKey ? [] : ["saygm"]), ...(config.asklinus.apiKey ? [] : ["asklinus"])] : [],
      // known for certain: an AskLinus key is saved and locked (asklinus.ts), so its model is missing from every list until Unlock
      asklinusLocked: asklinusLocked(),
    },
    ditto: {
      enabled: dittoEnabled(),
      archive: config.ditto.archive,
      router: !!config.router.key,
      // the app owner's referral code, so signups from this link count for them (Ditto's own /r/<code> link);
      // without one, BitBull's own sign-up address, which goes on to Ditto with BitBull's code
      signupUrl: /^[a-z2-7]{4}-[a-z2-7]{4}$/.test(config.ditto.referralCode.toLowerCase()) ? `https://heyditto.ai/r/${config.ditto.referralCode.toLowerCase()}` : "https://www.bitbull.tech/ditto",
      connectionsUrl: CONNECTIONS_URL,
    },
  }),
);

app.get("/api/models", async (c) => {
  const models = await publicModels(c.req.query("refresh") === "1");
  return c.json({ models, router: routerState() });
});

/** One model in full, including the gateway's raw record (the Models view). */
// ---------- voice (docs/VOICE.md) ----------
/**
 * Pages from the BitBull browser extension: posted here, picked up by the BitBull page that is
 * open and attached to the chat there (captures.ts). Signed in like any API call: the extension
 * holds the access token you gave it.
 */
app.post("/api/captures", bodyLimit({ maxSize: 16 * 1024 * 1024, onError: (c) => c.json({ error: "That page is too big to send (16 MB)" }, 413) }), async (c) => {
  const parsed = CaptureSchema.safeParse(await c.req.json().catch(() => null));
  if (!parsed.success) return c.json({ error: `Not a page capture: ${parsed.error.issues[0]?.path.join(".") ?? ""} ${parsed.error.issues[0]?.message ?? ""}`.trim() }, 400);
  const cap = addCapture(parsed.data);
  record({ level: "info", source: "server", message: `Page captured from the browser: ${cap.title || cap.url}` });
  return c.json({ ok: true, id: cap.id });
});
/** The next capture waiting for a chat (the open BitBull page asks every few seconds). */
app.get("/api/captures/next", (c) => c.json({ capture: takeCapture() }));

app.get("/api/voice", async (c) => c.json(await voiceStatus()));
/** Text to speech with Piper, in this container: WAV back, nothing leaves the machine. */
app.post("/api/voice/speak", bodyLimit({ maxSize: 64 * 1024, onError: (c) => c.json({ error: "Too much text to speak at once" }, 413) }), async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { text?: unknown; voice?: unknown; speed?: unknown };
  if (typeof body.text !== "string") return c.json({ error: "text required" }, 400);
  try {
    const wav = await speak(body.text, typeof body.voice === "string" ? body.voice : "", typeof body.speed === "number" ? body.speed : 1);
    return c.body(new Uint8Array(wav), 200, { "content-type": "audio/wav", "cache-control": "no-store" });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
/** Speech to text: a WAV recording in, its words out (a Gemini model on SayGM). */
app.post("/api/voice/transcribe", bodyLimit({ maxSize: 12 * 1024 * 1024, onError: (c) => c.json({ error: "Recording too long" }, 413) }), async (c) => {
  try {
    const r = await transcribe(Buffer.from(await c.req.arrayBuffer()));
    logTranscription(r);
    return c.json(r);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});

/** Your usage per model (turns, errors, cost), from what BitBull already stores. */
app.get("/api/models/usage", (c) => c.json({ usage: usageByModel() }));
/** "Which model for this?": three picks from the live catalogue, by the advisor model. */
app.post("/api/models/advise", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { task?: unknown; strong?: unknown };
  if (typeof body.task !== "string") return c.json({ error: "task required" }, 400);
  try {
    return c.json(await advise(body.task, body.strong === true));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
app.get("/api/models/:id", async (c) => {
  const m = await modelDetail(c.req.param("id"));
  if (!m) return c.json({ error: "not found" }, 404);
  return c.json({ model: m });
});

/** Ask SayGM about one model directly, with no engine involved: is a failure BitBull's or the gateway's? (modelProbe.ts) */
app.post("/api/models/probe", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { model?: unknown };
  if (typeof body.model !== "string") return c.json({ error: "model required" }, 400);
  const r = await probeModel(body.model);
  if ("error" in r) return c.json(r, 400);
  record({ level: r.side === "bitbull" ? "warn" : "info", source: "server", message: `Model check on ${r.model}: ${r.legs.map((l) => `${l.door} ${l.status ?? "no answer"}`).join(", ")} (${r.side})`, detail: r.verdict });
  return c.json(r);
});

app.post("/api/models/refresh", async (c) => {
  await listModels(true);
  await reloadOpencode();
  return c.json({ models: await publicModels() });
});

/** Effective configuration (secrets masked) for the Settings panel. */
app.get("/api/settings", (c) => c.json({ groups: describeSettings() }));
/** Background and sidebar colours from Settings → Appearance. Signed in (unlike GET /api/brand). */
app.put("/api/appearance", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { scheme?: unknown };
  try {
    return c.json(saveScheme(body.scheme ?? {}));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
/** Live connection checks that cost no model tokens. */
/** Change settings from the UI (saved to DATA_DIR/settings.local.json, applied live). */
app.put("/api/settings", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { values?: Record<string, string | null> };
  if (!body.values || typeof body.values !== "object") return c.json({ error: "values required" }, 400);
  try {
    const changed = await updateSettings(body.values);
    // the Router's models and tools go into OpenCode's config, so fetch them before it restarts
    if (config.router.key) await Promise.all([routerModels(true).catch(() => {}), routerMcpServers(true), routerReview(true)]);
    void reloadOpencode().catch(() => {}); // restarts now if idle, otherwise before the next turn
    return c.json({ changed, groups: describeSettings() });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
app.get("/api/status", async (c) => c.json(await status()));

/**
 * Compatibility notices (server/src/compat.ts): SayGM or Ditto changed something BitBull relies on,
 * a key lapsed, or a newer BitBull is out. ?refresh=1 checks again now.
 */
app.get("/api/compat", async (c) => {
  if (c.req.query("refresh")) await runCompat(buildInfo).catch(() => {});
  const { at, notices } = compatState();
  return c.json({ checkedAt: at ? new Date(at).toISOString() : null, build: { commit: buildInfo.commit, committed: buildInfo.committed }, notices });
});

/** Schedules (server/src/schedules.ts): prompts BitBull runs on its own, each in its own chat. */
app.get("/api/schedules", (c) => c.json({ schedules: schedules.list(), max: MAX_SCHEDULES }));
app.post("/api/schedules", async (c) => {
  const body = ScheduleInput.safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: body.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") }, 400);
  try {
    return c.json(schedules.create(body.data));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
app.patch("/api/schedules/:id", async (c) => {
  const body = ScheduleInput.partial().safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: body.error.issues.map((i) => `${i.path.join(".") || "input"}: ${i.message}`).join("; ") }, 400);
  try {
    const s = schedules.update(c.req.param("id"), body.data);
    return s ? c.json(s) : c.json({ error: "No such schedule" }, 404);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
app.delete("/api/schedules/:id", (c) => {
  schedules.delete(c.req.param("id"));
  return c.json({ ok: true });
});
app.post("/api/schedules/:id/run", (c) => {
  const r = runSchedule(c.req.param("id"));
  return r.turnId ? c.json({ ...r, schedule: schedules.get(c.req.param("id")) }) : c.json({ error: r.skipped }, 409);
});

/**
 * Telegram (server/src/telegram.ts): your own bot, paired with one account. The token is a
 * setting (PUT /api/settings); these routes pair, unpair and test. Nothing here returns the token.
 */
app.get("/api/telegram", (c) => c.json(telegramState()));
app.post("/api/telegram/pair", (c) => {
  try {
    syncTelegram();
    return c.json(startPairing());
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 409);
  }
});
app.delete("/api/telegram/pair", (c) => c.json(cancelPairing()));
app.post("/api/telegram/unpair", (c) => {
  unpair();
  return c.json(telegramState());
});
app.post("/api/telegram/test", async (c) => {
  if (!telegramState().paired) return c.json({ error: "Pair your Telegram account first." }, 409);
  const ok = await notifyOwner("Test from BitBull: this is where replies and scheduled results will arrive.");
  return ok ? c.json({ ok: true }) : c.json({ error: "Telegram didn't take the message. The Activity log has the reason." }, 502);
});

/**
 * Leadpoet (server/src/leadpoet.ts): sign in with the owner's Leadpoet account. `connect` returns
 * the Leadpoet address to open; the browser comes back to /oauth/leadpoet/callback. `finish`
 * takes that address pasted by hand, for when the browser couldn't reach BitBull. No token is
 * ever returned.
 */
app.get("/api/leadpoet", (c) => c.json(leadpoetState()));
app.post("/api/leadpoet/connect", async (c) => {
  const body = z.object({ origin: z.string().max(300), access: z.enum(["read", "edit"]).optional(), send: z.boolean().optional() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "origin required" }, 400);
  try {
    return c.json(await leadpoetConnect(body.data));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }
});
app.post("/api/leadpoet/finish", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { url?: unknown };
  if (typeof body.url !== "string") return c.json({ error: "url required" }, 400);
  try {
    const s = await leadpoetFinishFromUrl(body.url);
    void reloadOpencode().catch(() => {});
    return c.json(s);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
app.post("/api/leadpoet/disconnect", async (c) => {
  const s = await leadpoetDisconnect();
  void reloadOpencode().catch(() => {});
  return c.json(s);
});

/**
 * Connect with SayGM (server/src/saygmConnect.ts): the owner signs in or signs up on saygm.com
 * and BitBull gets its own key on their account. `connect` returns the saygm.com address to open;
 * the browser comes back to /oauth/saygm/callback. No key or token is ever returned here.
 */
app.get("/api/saygm/connect", (c) => c.json(saygmConnectState()));
app.post("/api/saygm/connect", async (c) => {
  const body = z.object({ origin: z.string().max(300) }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "origin required" }, 400);
  try {
    return c.json(saygmConnect(body.data));
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
app.post("/api/saygm/disconnect", async (c) => {
  const s = await saygmDisconnect();
  void reloadOpencode().catch(() => {});
  return c.json(s);
});

/** What is left to spend on SayGM, AskLinus and Ditto Router, read with the keys BitBull already holds (balances.ts). */
app.get("/api/balances", async (c) => c.json(await balances(!!c.req.query("refresh"))));

/** Estimated spending per day and per model (server/src/usage.ts). ?days=30&offset=<minutes east of UTC> */
app.get("/api/usage", (c) => c.json(usageReport(Number(c.req.query("days") ?? 30) || 30, Number(c.req.query("offset") ?? 0) || 0)));

/** Connect Ditto (server/src/dittoConnect.ts): start the sign-in, then poll until it's connected. */
app.post("/api/ditto/connect", async (c) => {
  try {
    return c.json(await startConnect());
  } catch (e) {
    return c.json({ status: "error", message: e instanceof Error ? e.message : String(e) }, 502);
  }
});
app.get("/api/ditto/connect", (c) => c.json(connectState()));

/**
 * Provider keys in Ditto (server/src/providerKeys.ts): BitBull passes them to the Ditto CLI and
 * keeps none. Responses carry metadata and the provider's check only, never a key.
 */
const keyFailure = (c: Context, e: unknown) =>
  e instanceof ProviderKeyError
    ? c.json({ error: e.message, code: e.code }, e.status as 400)
    : c.json({ error: e instanceof Error ? e.message : String(e), code: "error" }, 502);
app.get("/api/ditto/keys", async (c) => {
  try {
    const [{ providers }, { keys }] = await Promise.all([listKeyProviders(), listProviderKeys()]);
    return c.json({ providers, keys, saygmKey: !!config.saygm.apiKey });
  } catch (e) {
    return keyFailure(c, e);
  }
});
app.post("/api/ditto/keys", bodyLimit({ maxSize: 16 * 1024 }), async (c) => {
  const body = z
    .object({ provider: z.string(), key: z.string().max(4096).optional(), label: z.string().max(64).optional(), fromSaygm: z.boolean().optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "Expected a provider and a key", code: "bad_request" }, 400);
  try {
    const saved = body.data.fromSaygm ? await copySaygmKey() : await saveProviderKey(body.data.provider, body.data.key ?? "", body.data.label);
    const named = saved.key.label ? ` named “${saved.key.label}”` : "";
    record({ level: "info", source: "ditto", message: `Saved a ${saved.key.provider} key${named} to Ditto (value not logged)` });
    return c.json(saved);
  } catch (e) {
    return keyFailure(c, e);
  }
});
app.patch("/api/ditto/keys/:id", async (c) => {
  const body = z.object({ enabled: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "Expected enabled", code: "bad_request" }, 400);
  try {
    return c.json(await setProviderKeyEnabled(c.req.param("id"), body.data.enabled));
  } catch (e) {
    return keyFailure(c, e);
  }
});
app.delete("/api/ditto/keys/:id", async (c) => {
  try {
    await removeProviderKey(c.req.param("id"));
    return c.json({ ok: true });
  } catch (e) {
    return keyFailure(c, e);
  }
});

/** Ditto Router's models (for Configuration → Background work), and whether background work is on it. */
app.get("/api/router/models", async (c) => {
  const base = { configured: !!config.router.key, background: config.router.background, model: config.router.model, active: !!routerBackground() };
  if (!config.router.key) return c.json({ ...base, models: [] });
  try {
    return c.json({ ...base, models: await routerModels(c.req.query("refresh") === "1") });
  } catch (e) {
    return c.json({ ...base, models: [], error: e instanceof Error ? e.message : String(e) });
  }
});

// ---------- network access (egress approvals) ----------
// Asked by squid's external ACL helper for every host not on egress/allowlist.txt.
// Not under /api (no APP_TOKEN in the proxy); only the egress container's address is answered.
app.get("/internal/egress/check", async (c) => {
  const remote = (c.env as { incoming?: { socket?: { remoteAddress?: string } } } | undefined)?.incoming?.socket?.remoteAddress;
  if (!(await fromEgress(remote))) return c.text("ERR", 403);
  // port 993 (squid.conf asks with mail=1): open only to a mailbox the owner added, whatever else is approved
  if (c.req.query("mail")) return c.text(mailHostOpen(c.req.query("host") ?? "") ? "OK" : "ERR");
  // port 2080 (dav=1): open only to a server the owner connected a calendar on
  if (c.req.query("dav")) return c.text(davHostOpen(c.req.query("host") ?? "") ? "OK" : "ERR");
  // Telegram's own servers (tg=1; the proxy has already checked the address is one of theirs): only while an account is signed in or signing in
  if (c.req.query("tg")) return c.text(tgHostOpen() ? "OK" : "ERR");
  return c.text(proxyCheck(c.req.query("host") ?? "") ? "OK" : "ERR");
});

// BitBull's own MCP server for the engines (loopback + startup token; see mcp.ts)
app.all(MCP_PATH, async (c) => {
  if (!mcpTokenOk(c.req.header(BITBULL_MCP_HEADER))) return c.json({ error: "unauthorized" }, 401);
  return handleMcp(c.req.raw);
});

const escapeHtml = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]!);

// Leadpoet's MCP server, for the engines: BitBull adds the sign-in and forwards (leadpoet.ts)
app.all(LEADPOET_MCP_PATH, async (c) => {
  if (!mcpTokenOk(c.req.header(BITBULL_MCP_HEADER))) return c.json({ error: "unauthorized" }, 401);
  return leadpoetMcp(c.req.raw);
});

// Cathedral sealed sandboxes, for the engines: BitBull holds the key and makes every call (cathedral.ts)
app.all(CATHEDRAL_MCP_PATH, async (c) => {
  if (!mcpTokenOk(c.req.header(BITBULL_MCP_HEADER))) return c.json({ error: "unauthorized" }, 401);
  return handleCathedralMcp(c.req.raw);
});

/**
 * Where Leadpoet sends the owner's browser back after they approve. Not under /api: a browser
 * arriving from another site carries no app token. What makes it safe is the one-time `state`
 * BitBull made when the sign-in started; without it nothing happens. The page shows the
 * outcome and nothing else.
 */
app.get("/oauth/leadpoet/callback", async (c) => {
  const q = (k: string) => c.req.query(k) ?? null;
  const page = (title: string, text: string, ok: boolean) =>
    c.html(
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>BitBull · Leadpoet</title>` +
        `<body style="font:16px/1.5 system-ui,sans-serif;background:#0d0d0b;color:#f4f1e8;display:grid;place-items:center;min-height:100vh;margin:0">` +
        `<main style="max-width:440px;padding:24px;text-align:center"><h1 style="font-size:22px;margin:0 0 8px;color:${ok ? "#f3c249" : "#ff8a7a"}">${escapeHtml(title)}</h1><p style="margin:0;opacity:.85">${escapeHtml(text)}</p></main>`,
      ok ? 200 : 400,
      { "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'", "cache-control": "no-store", "referrer-policy": "no-referrer" },
    );
  try {
    await leadpoetFinish({ code: q("code"), state: q("state"), error: q("error"), errorDescription: q("error_description") });
    void reloadOpencode().catch(() => {});
    return page("Leadpoet is connected", "You can close this tab and go back to BitBull.", true);
  } catch (e) {
    return page("Leadpoet wasn't connected", e instanceof Error ? e.message : String(e), false);
  }
});

/** The same for SayGM: where saygm.com sends the owner's browser back after they approve BitBull. */
app.get(SAYGM_CALLBACK, async (c) => {
  const q = (k: string) => c.req.query(k) ?? null;
  const page = (title: string, text: string, ok: boolean) =>
    c.html(
      `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>BitBull · SayGM</title>` +
        `<body style="font:16px/1.5 system-ui,sans-serif;background:#0d0d0b;color:#f4f1e8;display:grid;place-items:center;min-height:100vh;margin:0">` +
        `<main style="max-width:440px;padding:24px;text-align:center"><h1 style="font-size:22px;margin:0 0 8px;color:${ok ? "#f3c249" : "#ff8a7a"}">${escapeHtml(title)}</h1><p style="margin:0;opacity:.85">${escapeHtml(text)}</p></main>`,
      ok ? 200 : 400,
      { "content-security-policy": "default-src 'none'; style-src 'unsafe-inline'", "cache-control": "no-store", "referrer-policy": "no-referrer" },
    );
  try {
    const s = await saygmFinish({ code: q("code"), state: q("state"), error: q("error") });
    // the models list is read with the new key, and OpenCode restarts with it
    await publicModels(true).catch(() => {});
    void reloadOpencode().catch(() => {});
    return page("SayGM is connected", `${s.email ? `Signed in as ${s.email}. ` : ""}You can close this tab and go back to BitBull.`, true);
  } catch (e) {
    return page("SayGM wasn't connected", e instanceof Error ? e.message : String(e), false);
  }
});

app.get("/api/network", (c) => c.json(networkState()));

// ---------- read-only folder links (added from Windows with link.ps1; listed only) ----------
/** Linked folders, each with the projects it is linked for ("general": chats outside a project). */
app.get("/api/links", (c) => {
  const links = listLinks();
  if (linksAvailable() && links.length) pruneScopes(links.map((l) => l.name));
  const scopes = allScopes();
  return c.json({ available: linksAvailable(), links: links.map((l) => ({ ...l, projects: scopes[l.name] ?? [] })) });
});
/** Add a linked folder to a project, or take it out. It stays linked; this is only who is offered it. */
app.post("/api/links/:name/projects", async (c) => {
  const name = c.req.param("name");
  const body = z.object({ project: z.string().max(80).nullable(), on: z.boolean() }).safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "project and on required" }, 400);
  if (body.data.on && !listLinks().some((l) => l.name === name)) return c.json({ error: "no such linked folder" }, 404);
  if (body.data.project && body.data.project !== "general" && !projects.get(body.data.project)) return c.json({ error: "project not found" }, 404);
  return c.json({ projects: setScope(name, body.data.project, body.data.on) });
});
app.post("/api/folder-changes/:id/claim", (c) => c.json({ ok: claimChange(c.req.param("id")) }));
/**
 * Changes the agent proposed to a linked folder (server/src/folderChanges.ts). The owner's
 * browser shows them, asks the link helper on the PC to apply one, and reports the outcome here.
 * Nothing in these routes writes to a linked folder: this server can't.
 */
app.get("/api/folder-changes", (c) => c.json({ changes: listChanges() }));
app.get("/api/folder-changes/:id", (c) => {
  const s = getChange(c.req.param("id"));
  return s ? c.json(s) : c.json({ error: "not found" }, 404);
});
app.post("/api/folder-changes/:id", async (c) => {
  const body = z
    .object({ status: z.enum(["applied", "branch", "declined", "failed", "undone"]), message: z.string().max(600).optional(), backup: z.string().max(80).optional(), auto: z.boolean().optional() })
    .safeParse(await c.req.json().catch(() => null));
  if (!body.success) return c.json({ error: "status must be applied, branch, declined, failed or undone" }, 400);
  const s = decideChange(c.req.param("id"), body.data.status, body.data.message, { backup: body.data.backup, auto: body.data.auto });
  return s ? c.json({ change: s, changes: listChanges() }) : c.json({ error: "not found" }, 404);
});
/** Sandboxes waiting for the owner's approval (cathedral.ts): the card shows them. */
app.get("/api/cathedral/requests", (c) => c.json({ requests: listCreateRequests() }));
app.post("/api/cathedral/requests/:id", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { decision?: string };
  if (body.decision !== "approve" && body.decision !== "deny") return c.json({ error: "decision must be approve or deny" }, 400);
  const r = decideCreate(c.req.param("id"), body.decision);
  if (!r) return c.json({ error: "not found" }, 404);
  return c.json({ request: r, requests: listCreateRequests() });
});
app.post("/api/network/requests/:id", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { decision?: string };
  if (body.decision !== "host" && body.decision !== "domain" && body.decision !== "deny") return c.json({ error: "decision must be host, domain or deny" }, 400);
  try {
    const r = decide(c.req.param("id"), body.decision);
    if (!r) return c.json({ error: "not found" }, 404);
    return c.json({ request: r, ...networkState() });
  } catch (e) {
    if (e instanceof ScopeRefused) return c.json({ error: e.message }, 400);
    throw e;
  }
});
app.post("/api/network/approved", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as { host?: string; scope?: string };
  try {
    // already on the built-in list: adding it again changes nothing, and it reads as if it had been blocked
    const asked = normalizeHost(String(body.host ?? ""));
    if (asked && staticAllowlist().some((e) => (e.startsWith(".") ? asked === e.slice(1) || asked.endsWith(e) : asked === e)))
      return c.json({ error: `${asked} is already always allowed (it is on the built-in list below), so there is nothing to add. If something still can't reach it, the cause is elsewhere.` }, 400);
    const a = addApproval(String(body.host ?? ""), body.scope === "domain" ? "domain" : "host", "added in Settings");
    if (!a) return c.json({ error: "Not a valid domain name (no IPs, ports or paths)" }, 400);
    return c.json({ approval: a, ...networkState() });
  } catch (e) {
    if (e instanceof ScopeRefused) return c.json({ error: e.message }, 400);
    throw e;
  }
});
app.delete("/api/network/approved/:host", (c) => {
  const scope = c.req.query("scope");
  revoke(c.req.param("host"), scope === "domain" || scope === "host" ? scope : undefined);
  return c.json(networkState());
});

// ---------- export a chat (for pasting into another agent) ----------
app.get("/api/sessions/:id/export", (c) => {
  const id = c.req.param("id");
  const format = c.req.query("format") ?? "md";
  if (format === "json") {
    const j = exportJson(id);
    return j ? c.json(j) : c.json({ error: "not found" }, 404);
  }
  const md = exportMarkdown(id, {
    tools: c.req.query("tools") !== "0",
    activity: c.req.query("activity") !== "0",
    outputLimit: Number(c.req.query("limit") ?? 2000) || 2000,
    exchange: c.req.query("exchange") || undefined,
    compact: c.req.query("compact") === "1",
  });
  if (!md) return c.json({ error: "not found" }, 404);
  return c.text(md, 200, { "content-type": "text/markdown; charset=utf-8" });
});

// ---------- activity feed ----------
app.get("/api/activity", (c) => {
  const q = c.req.query();
  return c.json({
    events: recent({
      after: q.after ? Number(q.after) : undefined,
      // an unknown level must not silently widen the filter
      level: q.level ? ((["debug", "info", "warn", "error"] as Level[]).includes(q.level as Level) ? (q.level as Level) : "error") : undefined,
      sessionId: q.sessionId || undefined,
      limit: q.limit ? Math.min(2000, Number(q.limit)) : 500,
    }),
  });
});

/** Live activity (SSE). The UI keeps one of these open for the panel and error alerts. */
app.get("/api/activity/stream", (c) =>
  streamSSE(c, async (stream) => {
    const after = Number(c.req.query("after") ?? 0);
    // Subscribe BEFORE reading the backlog, so nothing recorded while the backlog is being
    // written can fall in the gap; events already in the backlog are skipped by id.
    let closed = false;
    const queue: Array<{ id: number; data: string }> = [];
    let wake: (() => void) | null = null;
    const off = subscribe((e) => {
      queue.push({ id: e.id, data: JSON.stringify(e) });
      // a stalled client must not grow this without limit: keep the newest
      if (queue.length > 1000) queue.splice(0, queue.length - 1000);
      wake?.();
    });
    let sent = after;
    for (const e of recent({ after, limit: 200 })) {
      await stream.writeSSE({ data: JSON.stringify(e), id: String(e.id) });
      sent = Math.max(sent, e.id);
    }
    stream.onAbort(() => {
      closed = true;
      off();
      wake?.();
    });
    while (!closed) {
      if (!queue.length) {
        // heartbeat every 25s keeps proxies from closing the connection
        await Promise.race([new Promise<void>((r) => (wake = r)), new Promise((r) => setTimeout(r, 25000))]);
        wake = null;
        if (!queue.length && !closed) await stream.writeSSE({ event: "ping", data: "" });
        continue;
      }
      const next = queue.shift()!;
      if (next.id <= sent) continue; // already sent as backlog
      sent = next.id;
      await stream.writeSSE({ data: next.data, id: String(next.id) });
    }
  }),
);

app.get("/api/skills", (c) => c.json({ skills: listSkills() }));
app.post("/api/skills/sync", async (c) => c.json({ skills: await syncSkills() }));
/** Connectivity self-test: what works, what doesn't, and the exact error. */
app.get("/api/debug", async (c) => {
  const auth = { Authorization: `Bearer ${config.saygm.apiKey}`, "content-type": "application/json" };
  const probe = async (name: string, url: string, body?: unknown, headers: Record<string, string> = auth) => {
    try {
      const res = await fetch(url, { method: body ? "POST" : "GET", headers, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(30000) });
      const text = await res.text();
      return { name, status: res.status, body: text.slice(0, 400) };
    } catch (e) {
      return { name, error: e instanceof Error ? `${e.name}: ${e.message} ${(e as any).cause ?? ""}` : String(e) };
    }
  };
  const tool = { type: "function", function: { name: "noop", description: "noop", parameters: { type: "object", properties: {} } } };
  const results = await Promise.all([
    probe("saygm models", `${config.saygm.openaiBaseUrl}/models`),
    probe("saygm chat+tools gpt-5.5", `${config.saygm.openaiBaseUrl}/chat/completions`, { model: "gpt-5.5", messages: [{ role: "user", content: "say ok" }], tools: [tool], max_completion_tokens: 50 }),
    probe("saygm responses+tools gpt-5.5", `${config.saygm.openaiBaseUrl}/responses`, { model: "gpt-5.5", input: "say ok", reasoning: { effort: "low" }, tools: [{ type: "function", name: "noop", parameters: { type: "object", properties: {} } }], max_output_tokens: 50 }),
    probe("saygm anthropic messages", `${config.saygm.anthropicBaseUrl}/v1/messages`, { model: "claude-haiku-4-5", max_tokens: 20, messages: [{ role: "user", content: "say ok" }] }, { "x-api-key": config.saygm.apiKey, "anthropic-version": "2023-06-01", "content-type": "application/json" }),
  ]);
  const gem = { contents: [{ role: "user", parts: [{ text: "say ok" }] }] };
  const gk = { "x-goog-api-key": config.saygm.apiKey, "content-type": "application/json" };
  const root = config.saygm.anthropicBaseUrl;
  results.push(
    ...(await Promise.all([
      probe("gemini v1beta x-goog", `${root}/v1beta/models/gemini-3.5-flash:generateContent`, gem, gk),
      probe("gemini v1 x-goog", `${root}/v1/models/gemini-3.5-flash:generateContent`, gem, gk),
      probe("gemini v1beta bearer", `${root}/v1beta/models/gemini-3.5-flash:generateContent`, gem),
      probe("gemini chat.completions", `${config.saygm.openaiBaseUrl}/chat/completions`, { model: "gemini-3.5-flash", messages: [{ role: "user", content: "say ok" }] }),
    ])),
  );
  const ditto = await probeDitto();
  const dittoInit = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "probe", version: "1" } } };
  const dh = { "content-type": "application/json", accept: "application/json, text/event-stream" };
  (ditto as any).variants = await Promise.all([
    probe("ditto bearer", config.ditto.mcpUrl, dittoInit, { ...dh, Authorization: `Bearer ${config.ditto.apiKey}` }),
    probe("ditto x-api-key", config.ditto.mcpUrl, dittoInit, { ...dh, "x-api-key": config.ditto.apiKey }),
    probe("ditto router models", "https://router.heyditto.ai/v1/models", undefined, { Authorization: `Bearer ${config.ditto.apiKey}` }),
  ]);
  const out = { saygm: results, ditto };
  console.log("[debug]", JSON.stringify(out));
  return c.json(out);
});

app.get("/api/ditto/tools", async (c) => c.json({ tools: await listDittoTools() }));

// ---------- projects ----------
const ProjectSchema = z.object({
  name: z.string().trim().min(1).max(80),
  description: z.string().max(2000).optional(),
  instructions: z.string().max(20000).optional(),
  color: z.string().max(20).optional(),
  // every integration is a per-project tick now, GitHub and 404 included (projectGates.ts)
  integrations: z.array(z.enum(["atlas", "four04", "github", "leadpoet", "cathedral", "taostats", "everyframe"])).optional(),
  dittoSync: z.boolean().optional(),
});
const projectOut = (p: ReturnType<typeof projects.get>) =>
  p && { ...p, integrations: projects.integrations(p), workspace: workspaceFor(p), dittoSync: !!p.ditto_sync, dittoSyncedAt: p.ditto_synced_at ?? null, bot: botFor(p.id) };

app.get("/api/projects", (c) => {
  // there is always an Alpha Dog on the Bots side (botTeam.ts)
  try {
    ensureChief();
  } catch (e) {
    console.warn("[bots]", e instanceof Error ? e.message : e);
  }
  return c.json({ projects: projects.list().map(projectOut) });
});

app.post("/api/projects", async (c) => {
  const body = ProjectSchema.parse(await c.req.json());
  const p = projects.create(body);
  mirrorSkillsInto(workspaceFor(p), withheldSkills(p.id));
  writeGates();
  console.log(`[projects] created "${p.name}" -> ${p.dir}`);
  return c.json({ project: projectOut(p) }, 201);
});

app.patch("/api/projects/:id", async (c) => {
  const raw = await c.req.json();
  const body = ProjectSchema.partial().parse(raw);
  const { archived } = z.object({ archived: z.boolean().optional() }).parse(raw);
  if (archived !== undefined && !projects.setArchived(c.req.param("id"), archived)) return c.json({ error: "not found" }, 404);
  const p = Object.keys(body).length ? projects.update(c.req.param("id"), body) : projects.get(c.req.param("id"));
  if (p && body.integrations) {
    // what the agent is given in this project follows its ticks straight away (projectGates.ts)
    writeGates();
    try {
      mirrorSkillsInto(workspaceFor(p), withheldSkills(p.id));
    } catch (e) {
      console.warn("[skills]", e instanceof Error ? e.message : e);
    }
  }
  return p ? c.json({ project: projectOut(p) }) : c.json({ error: "not found" }, 404);
});

/**
 * Ditto sync for a project: a seed/refresh run in its own chat ("Ditto sync · <project>") that
 * reads the project's imported material and workspace and saves the durable facts to Ditto.
 * Turning sync on (PATCH dittoSync) also tells the agent to keep Ditto current on every turn.
 */
function dittoSyncPrompt(name: string) {
  return [
    `Ditto sync for project "${name}". Bring Ditto up to date with this project's record.`,
    `1. Search Ditto for what it already holds about "${name}" (search_memories, and search_subjects for the project) so you merge rather than duplicate.`,
    `2. Read, if present: uploads/claude-import/memory/ (Claude's memory files: lines tagged [stated] are things the owner said, untagged lines are what Claude found or did; keep that distinction as "Tom said" vs "Claude found"), uploads/claude-import/docs/, uploads/claude-import/INDEX.md, and any README or docs in the workspace.`,
    `3. For every durable fact, decision, preference, lesson, person, open question or current status, save one concise, self-contained memory with save_memory (source "bitbull", include "Project: ${name}"), using update_memory when a related memory already covers it. Skip chatter, secrets, keys and anything that looks like one.`,
    `4. Finish with a table of what you saved (memory, source file) and what you skipped as duplicates, and one line on what in this project Ditto still knows nothing about.`,
  ].join("\n");
}
app.post("/api/projects/:id/ditto-sync", async (c) => {
  const p = projects.get(c.req.param("id"));
  if (!p) return c.json({ error: "not found" }, 404);
  if (!dittoEnabled()) return c.json({ error: "Ditto is not configured (DITTO_API_KEY)" }, 400);
  // a bot runs on OpenCode, on its own model
  const asBot = !!botFor(p.id);
  const s = sessions.create({ title: `Ditto sync · ${p.name}`, engine: asBot ? "opencode" : (config.agent.defaultEngine as EngineId), model: (asBot && botModel(p.id)) || defaultModel(), projectId: p.id });
  // "Sync to Ditto now" is the owner asking for a save, so this one conversation may save even for a bot whose Ditto is otherwise read-only (dittoMode.ts)
  if (dittoGuarded(p.id)) setDittoWrite(s.id, true);
  const { turnId } = startTurn(s, { prompt: dittoSyncPrompt(p.name), model: s.model });
  projects.update(p.id, { dittoSyncedAt: Date.now() });
  record({ level: "info", source: "ditto", sessionId: s.id, sessionTitle: s.title, message: `Ditto sync started for project "${p.name}"` });
  return c.json({ sessionId: s.id, turnId }, 201);
});

/** Deletes the project record only: its chats become unfiled and its workspace folder stays on disk. */
// ---------- bots (bots.ts): a project with a job, a dog and limits ----------
// (chief is never set from here: the Alpha Dog is made by BitBull, and setBot keeps the flag it has)
const BotSchema = z.object({ title: z.string().max(80).optional(), dog: z.enum(DOGS).optional(), shell: z.boolean().optional(), web: z.boolean().optional(), mail: z.array(z.string().max(40)).max(12).optional(), calendar: z.array(z.string().max(40)).max(12).optional(), everyframe: z.boolean().optional(), discord: z.array(z.string().max(40)).max(40).optional(), telegram: z.array(z.string().max(40)).max(40).optional(), model: z.string().max(160).optional(), taostats: z.boolean().optional() });

app.post("/api/bots", async (c) => {
  const raw = await c.req.json();
  const body = ProjectSchema.pick({ name: true, description: true, instructions: true, color: true }).parse(raw);
  const meta = BotSchema.parse(raw);
  const cast = castFor(body.name, dogsTaken());
  // a bot starts with no integrations: each one is ticked for it afterwards, like any project
  const p = projects.create({ ...body, integrations: [] });
  const bot = setBot(p.id, { title: meta.title ?? "", dog: meta.dog ?? cast.dog, shell: meta.shell ?? false, web: meta.web ?? cast.web });
  mirrorSkillsInto(workspaceFor(p), withheldSkills(p.id));
  writeGates();
  record({ level: "info", source: "config", message: `Bot created: ${p.name} (${bot.shell ? "shell" : "no shell"}, ${bot.web ? "web" : "no web"})` });
  return c.json({ project: projectOut(p) }, 201);
});

app.put("/api/projects/:id/bot", async (c) => {
  const p = projects.get(c.req.param("id"));
  if (!p) return c.json({ error: "not found" }, 404);
  const raw = await c.req.json();
  if (raw && raw.bot === null) {
    if (botFor(p.id)?.chief) return c.json({ error: "The Alpha Dog stays a bot: it is who the others report to." }, 400);
    unsetBot(p.id);
    record({ level: "info", source: "config", message: `${p.name} is an ordinary project again (was a bot)` });
    return c.json({ project: projectOut(p) });
  }
  const before = botFor(p.id);
  const bot = setBot(p.id, { ...(before ?? {}), ...BotSchema.parse(raw) });
  if (!before || before.shell !== bot.shell || before.web !== bot.web || before.mail.join() !== bot.mail.join() || before.discord.join() !== bot.discord.join())
    record({ level: bot.shell ? "warn" : "info", source: "config", message: `Bot ${p.name}: ${bot.shell ? "shell allowed" : "no shell"}, ${bot.web ? "web allowed" : "no web"}, ${bot.mail.length ? `${bot.mail.length} mailbox${bot.mail.length === 1 ? "" : "es"} (read and draft)` : "no mail"}${bot.discord.length ? `, ${bot.discord.length} Discord channel${bot.discord.length === 1 ? "" : "s"} (read)` : ""}` });
  return c.json({ project: projectOut(p) });
});

// ---------- Discord for bots (discord.ts): the owner's own Discord bot, the channels they tick, read-only ----------
const discordFail = (c: Context, e: unknown) => {
  if (e instanceof DiscordError || e instanceof DiscordMeError || e instanceof TgError) return c.json({ error: e.message }, 400);
  throw e;
};
app.get("/api/discord", (c) => c.json(discordState()));
app.post("/api/discord/token", async (c) => {
  const body = z.object({ token: z.string().min(1).max(200) }).parse(await c.req.json());
  try {
    await setDiscordToken(body.token);
    return c.json(discordState());
  } catch (e) {
    return discordFail(c, e);
  }
});
app.delete("/api/discord/token", (c) => {
  removeDiscord();
  // a bot ticked for a channel that no longer exists reads nothing; its tick is dropped when it is next saved
  return c.json(discordState());
});
app.get("/api/discord/available", async (c) => {
  try {
    return c.json({ guilds: await discordAvailable() });
  } catch (e) {
    return discordFail(c, e);
  }
});
app.put("/api/discord/channels", async (c) => {
  const body = z.object({ channels: z.array(z.string().regex(/^\d{15,22}$/)).max(40) }).parse(await c.req.json());
  try {
    await setWatched(body.channels);
    return c.json(discordState());
  } catch (e) {
    return discordFail(c, e);
  }
});

// Discord signed in as the owner, in BitBull's own browser (discordme.ts). The sign-in page is shown as a picture;
// the owner's clicks and typing go to that page only, and only until it is signed in.
app.post("/api/discord/me/start", async (c) => {
  try {
    await startDiscordSignIn();
    return c.json({ ok: true }, 201);
  } catch (e) {
    return discordFail(c, e);
  }
});
app.get("/api/discord/me/view", async (c) => c.json({ ...(await discordSignInView()), state: discordState() }));
app.post("/api/discord/me/input", async (c) => {
  const body = z.object({ click: z.object({ x: z.number(), y: z.number() }).optional(), text: z.string().max(300).optional(), key: z.enum(["Enter", "Tab", "Backspace", "Escape"]).optional() }).parse(await c.req.json());
  try {
    await discordSignInInput(body);
    return c.json({ ok: true });
  } catch (e) {
    return discordFail(c, e);
  }
});
app.post("/api/discord/me/cancel", async (c) => {
  await cancelDiscordSignIn();
  return c.json(discordState());
});
app.delete("/api/discord/me", (c) => {
  removeDiscordMe();
  dropOwnerChannels();
  return c.json(discordState());
});
app.post("/api/discord/me/channels", async (c) => {
  const body = z.object({ link: z.string().max(200), whole: z.boolean().optional() }).parse(await c.req.json());
  try {
    if (body.whole) await addOwnerServer(body.link);
    else await addOwnerChannel(body.link);
    return c.json(discordState());
  } catch (e) {
    return discordFail(c, e);
  }
});
app.delete("/api/discord/me/channels/:id", (c) => {
  removeOwnerChannel(c.req.param("id"));
  return c.json(discordState());
});

// ---------- EveryFrame Studio (everyframe.ts): the owner approves BitBull at EveryFrame, and approves each request that spends ----------
const efFail = (c: Context, e: unknown) => {
  if (e instanceof EveryframeError) return c.json({ error: e.message }, 400);
  throw e;
};
app.get("/api/everyframe", (c) => c.json(everyframeState()));
// Where EveryFrame sends the browser back. Not under /api: the browser arrives with nothing but
// EveryFrame's state and code. It is only passed on to the address the sign-in was started from,
// and only for a sign-in BitBull itself started; finishing it there still needs the owner's page.
app.get("/callback", (c) => {
  const to = everyframeCallback({ state: c.req.query("state"), code: c.req.query("code"), error: c.req.query("error") });
  return to ? c.redirect(to, 302) : c.text("This sign-in isn't one BitBull started, or it ran out of time. Go back to BitBull and press Connect again.", 400);
});
app.post("/api/everyframe/connect", async (c) => {
  const body = z.object({ origin: z.string().max(300) }).parse(await c.req.json());
  try {
    return c.json({ ...(await startEveryframe(body.origin)), state: everyframeState() }, 201);
  } catch (e) {
    return efFail(c, e);
  }
});
app.post("/api/everyframe/finish", async (c) => {
  const body = z.object({ state: z.string().max(200), code: z.string().max(4000) }).parse(await c.req.json());
  try {
    await finishEveryframe(body.state, body.code);
    return c.json(everyframeState());
  } catch (e) {
    return efFail(c, e);
  }
});
app.delete("/api/everyframe", async (c) => {
  await disconnectEveryframe();
  return c.json(everyframeState());
});
app.post("/api/everyframe/requests/:id", async (c) => {
  const body = z.object({ action: z.enum(["approve", "decline"]) }).parse(await c.req.json());
  try {
    await decideEveryframe(c.req.param("id"), body.action);
    return c.json(everyframeState());
  } catch (e) {
    return efFail(c, e);
  }
});

// ---------- Telegram signed in as the owner (tgwatch.ts): QR sign-in, the chats they tick, read-only ----------
app.get("/api/telegram-account", (c) => c.json(tgState()));
app.post("/api/telegram-account/start", async (c) => {
  const body = z.object({ apiId: z.union([z.string().max(20), z.number()]).optional(), apiHash: z.string().max(64).optional() }).parse(await c.req.json());
  try {
    await startTelegramSignIn(body);
    return c.json(tgState(), 201);
  } catch (e) {
    return discordFail(c, e);
  }
});
app.post("/api/telegram-account/password", async (c) => {
  const body = z.object({ password: z.string().max(256) }).parse(await c.req.json());
  try {
    telegramPassword(body.password);
    return c.json(tgState());
  } catch (e) {
    return discordFail(c, e);
  }
});
app.post("/api/telegram-account/cancel", (c) => {
  cancelTelegramSignIn();
  return c.json(tgState());
});
app.delete("/api/telegram-account", async (c) => {
  await removeTelegramAccount();
  return c.json(tgState());
});
app.get("/api/telegram-account/available", async (c) => {
  try {
    return c.json({ chats: await tgAvailable() });
  } catch (e) {
    return discordFail(c, e);
  }
});
app.put("/api/telegram-account/chats", async (c) => {
  const body = z.object({ chats: z.array(z.number().int()).max(40) }).parse(await c.req.json());
  try {
    await setWatchedChats(body.chats);
    return c.json(tgState());
  } catch (e) {
    return discordFail(c, e);
  }
});

// ---------- mail for bots (mail.ts): mailboxes the owner adds, drafts the owner approves ----------
const mailFail = (c: Context, e: unknown) => {
  if (e instanceof MailError) return c.json({ error: e.message }, 400);
  throw e;
};
// mailboxes and their calendars travel together to the page (calendar.ts)
const mailAndCalendar = () => ({ ...mailState(), calendar: calendarState() });
app.get("/api/mail", (c) => {
  setOwnerTz(c.req.query("tz"));
  return c.json(mailAndCalendar());
});
app.post("/api/calendar/:id/connect", async (c) => {
  try {
    // a Microsoft calendar starts a sign-in; a Krystal (CalDAV) one connects there and then with the mailbox's password
    const a = getMailAccount(c.req.param("id"));
    // a Gmail one sends the owner to Google and back (gcal.ts)
    if (a && a.provider === "gmail") {
      const body = z.object({ origin: z.string().max(300) }).parse(await c.req.json().catch(() => ({})));
      return c.json({ google: connectGoogleCalendar(a.id, body.origin) }, 201);
    }
    if (a && a.provider !== "microsoft") {
      const body = z.object({ server: z.string().max(253).optional() }).parse(await c.req.json().catch(() => ({})));
      const r = await connectCaldavCalendar(a.id, body.server);
      return c.json({ connected: r.calendar, state: mailAndCalendar() }, 201);
    }
    return c.json({ signIn: await connectMicrosoftCalendar(c.req.param("id")) }, 201);
  } catch (e) {
    return mailFail(c, e);
  }
});
app.post("/api/calendar/google/client", async (c) => {
  const body = z.object({ clientId: z.string().max(200), clientSecret: z.string().max(200) }).parse(await c.req.json());
  try {
    setGoogleClient(body.clientId, body.clientSecret);
    return c.json(mailAndCalendar());
  } catch (e) {
    return mailFail(c, e);
  }
});
app.post("/api/calendar/google/finish", async (c) => {
  const body = z.object({ state: z.string().max(200), code: z.string().max(2000) }).parse(await c.req.json());
  try {
    return c.json({ connected: await finishGoogleCalendar(body.state, body.code), state: mailAndCalendar() });
  } catch (e) {
    return mailFail(c, e);
  }
});
app.delete("/api/calendar/:id", (c) => {
  disconnectCalendar(c.req.param("id"));
  return c.json(mailAndCalendar());
});
app.post("/api/calendar/changes/:id", async (c) => {
  const body = z.object({ action: z.enum(["approve", "decline"]) }).parse(await c.req.json());
  try {
    await decideCalendarChange(c.req.param("id"), body.action);
    return c.json(mailAndCalendar());
  } catch (e) {
    return mailFail(c, e);
  }
});
app.post("/api/mail/accounts", async (c) => {
  const body = z
    .object({ label: z.string().max(60).optional(), address: z.string().max(255), provider: z.enum(["gmail", "krystal", "other", "microsoft"]), host: z.string().max(253).optional(), user: z.string().max(255).optional(), password: z.string().max(256) })
    .parse(await c.req.json());
  try {
    await addAccount(body);
    return c.json(mailAndCalendar(), 201);
  } catch (e) {
    return mailFail(c, e);
  }
});
// Outlook.com, Hotmail, Live: sign in at Microsoft with a code; BitBull never sees a password (mail.ts)
app.post("/api/mail/microsoft/start", async (c) => {
  const body = z.object({ address: z.string().max(255), label: z.string().max(60).optional(), clientId: z.string().max(60).optional() }).parse(await c.req.json());
  try {
    const s = await startMicrosoft(body);
    return c.json({ signIn: s }, 201);
  } catch (e) {
    return mailFail(c, e);
  }
});
app.get("/api/mail/microsoft/:id", (c) => {
  const s = microsoftSignIn(c.req.param("id"));
  return s ? c.json({ signIn: s, ...(s.status === "done" ? { state: mailAndCalendar() } : {}) }) : c.json({ error: "That sign-in is no longer in progress. Start again." }, 404);
});

app.delete("/api/mail/accounts/:id", (c) => {
  removeAccount(c.req.param("id"));
  return c.json(mailAndCalendar());
});
app.post("/api/mail/accounts/:id/test", async (c) => c.json({ ...(await testAccount(c.req.param("id"))), state: mailAndCalendar() }));
app.post("/api/mail/drafts/:id", async (c) => {
  const body = z
    .object({ action: z.enum(["save", "decline"]), to: z.array(z.string().max(255)).max(20).optional(), cc: z.array(z.string().max(255)).max(20).optional(), subject: z.string().max(300).optional(), body: z.string().max(60_000).optional() })
    .parse(await c.req.json());
  try {
    await decideDraft(c.req.param("id"), body.action, body);
    return c.json(mailAndCalendar());
  } catch (e) {
    return mailFail(c, e);
  }
});

// Import from Grok Bot (botImport.ts): the prompt to paste into each bot, a preview of what came back, then create
app.get("/api/bots/import", (c) => c.json({ prompt: EXPORT_PROMPT }));
const BotImportSchema = z.object({ text: z.string().max(600_000), tz: z.string().max(64).optional() });
app.post("/api/bots/import/preview", async (c) => {
  const body = BotImportSchema.parse(await c.req.json());
  const { bots, problems } = parseExport(body.text, body.tz);
  const taken = dogsTaken();
  return c.json({
    problems,
    bots: bots.map((b) => {
      const cast = castFor(b.name, taken);
      taken.push(cast.dog);
      return { ...b, dog: cast.dog, web: cast.web, exists: projects.list().some((p) => p.name.toLowerCase() === b.name.toLowerCase()) };
    }),
  });
});
app.post("/api/bots/import", async (c) => {
  const raw = await c.req.json();
  const body = BotImportSchema.parse(raw);
  const pick = z.object({ names: z.array(z.string().max(80)).max(60).optional(), dogs: z.record(z.string().max(80), z.enum(DOGS)).optional() }).parse(raw);
  // parsed again here from the same text: what is created is what the server read, not what a page sent back
  const { bots } = parseExport(body.text, body.tz);
  const keep = pick.names ? bots.filter((b) => pick.names!.includes(b.name)) : bots;
  if (!keep.length) return c.json({ error: "Nothing to import" }, 400);
  const made = createImported(keep, { tz: body.tz, dogs: pick.dogs });
  writeGates();
  record({ level: "info", source: "config", message: `Imported ${made.length} bot${made.length === 1 ? "" : "s"} from Grok Bot: ${made.map((m) => m.name).join(", ")}. Their schedules are switched off until you turn them on.` });
  return c.json({ created: made, projects: made.map((m) => projectOut(projects.get(m.projectId))) }, 201);
});

app.delete("/api/projects/:id", (c) => {
  if (botFor(c.req.param("id"))?.chief) return c.json({ error: "The Alpha Dog can't be deleted: it is who the other bots report to. You can rewrite its instructions instead." }, 400);
  projects.delete(c.req.param("id"));
  writeGates();
  return c.json({ ok: true });
});

// ---------- integrations ----------
app.get("/api/integrations", async (c) =>
  c.json({
    integrations: integrations().map(({ mcp, env, ...rest }) => ({
      ...rest,
      hasMcp: !!mcp,
      env: env.map((e) => ({ key: e.key, label: e.label, set: !!e.value, value: e.secret ? (e.value ? `${e.value.slice(0, 4)}…${e.value.slice(-4)}` : "") : e.value })),
    })),
    atlasWorkflows: atlasWorkflows(),
    // BitBull's own tools, ticked per project like the rest (bots.ts projectUses)
    builtIn: [
      { id: "taostats", name: "Taostats", configured: taostatsReady(), blurb: "Bittensor network data, read-only, through BitBull's own tool (the key stays with BitBull)." },
      { id: "everyframe", name: "EveryFrame Studio (SN117)", configured: everyframeState().connected, blurb: "AI video, image and speech generation from your Studio credits. Lookups run; anything that generates waits for your yes." },
    ],
  }),
);
app.get("/api/integrations/status", async (c) => c.json({ integrations: await probeIntegrations() }));

// ---------- sessions ----------
const EngineSchema = z.string().refine((e) => e in engines, { message: "unknown engine" });

// Chats that were opened but never used (no message, no turn) aren't listed, and are cleared
// out after an hour, so going Home or opening QA Hound and backing out leaves nothing behind.
let lastPrune = 0;
app.get("/api/sessions", (c) => {
  if (Date.now() - lastPrune > 10 * 60_000) {
    lastPrune = Date.now();
    try {
      const n = sessions.pruneUnused();
      if (n) console.log(`[sessions] removed ${n} empty chat${n === 1 ? "" : "s"}`);
    } catch (e) {
      console.warn("[sessions] couldn't clear empty chats:", e instanceof Error ? e.message : e);
    }
  }
  return c.json({ sessions: sessions.listUsed() });
});

app.post("/api/sessions", async (c) => {
  const body = z
    .object({
      engine: EngineSchema.optional(),
      model: z.string().optional(),
      title: z.string().optional(),
      projectId: z.string().nullable().optional(),
    })
    .parse(await c.req.json().catch(() => ({})));
  const s = sessions.create({
    // a bot's chats are on OpenCode, where BitBull sets what each turn may do (bots.ts)
    engine: (isBot(body.projectId) ? "opencode" : (body.engine ?? config.agent.defaultEngine)) as EngineId,
    // a chat in a project with a BitBull Pound starts on the Alpha Dog's model unless one was asked for
    model: body.model ?? botModel(body.projectId) ?? alphaModel(body.projectId) ?? defaultModel(),
    title: body.title,
    projectId: body.projectId && projects.get(body.projectId) ? body.projectId : null,
  });
  return c.json({ session: s }, 201);
});

app.get("/api/sessions/:id", (c) => {
  const s = sessions.get(c.req.param("id"));
  if (!s) return c.json({ error: "not found" }, 404);
  // turnId lets a client that was away re-attach to the stream and replay what it missed
  return c.json({ session: s, messages: messages.list(s.id), running: isRunning(s.id), turnId: latestTurnId(s.id) ?? null });
});

app.patch("/api/sessions/:id", async (c) => {
  const body = z
    .object({ title: z.string().min(1).optional(), projectId: z.string().nullable().optional(), archived: z.boolean().optional() })
    .parse(await c.req.json());
  let cur = sessions.get(c.req.param("id"));
  if (!cur) return c.json({ error: "not found" }, 404);
  if (body.archived !== undefined) cur = sessions.setArchived(cur.id, body.archived) ?? cur;
  const patch: Parameters<typeof sessions.update>[1] = {};
  if (body.title) patch.title = body.title;
  if (body.projectId !== undefined && body.projectId !== cur.project_id) {
    if (body.projectId && !projects.get(body.projectId)) return c.json({ error: "unknown project" }, 400);
    patch.project_id = body.projectId;
    // New workspace = new engine session; the next turn replays history as context
    patch.engine_session_id = null;
  }
  return c.json({ session: Object.keys(patch).length ? sessions.update(cur.id, patch) : cur });
});

app.delete("/api/sessions/:id", (c) => {
  abortTurn(c.req.param("id"));
  sessions.delete(c.req.param("id"));
  return c.json({ ok: true });
});

app.post("/api/sessions/:id/abort", (c) => {
  abortTurn(c.req.param("id"));
  return c.json({ ok: true });
});

const MAX_UPLOAD = config.uploadMaxMb * 1024 * 1024;
// Refuse oversized requests before the body is read into memory (the per-file check below runs
// after parsing). Files dialog: one UI batch (<= 40 MB) or one big file; chat: up to 20 files
// of at most 25 MB each (the composer's own limit).
const tooBig = (c: Context) => c.json({ error: `Upload too large for one request (files up to ${config.uploadMaxMb} MB each)` }, 413);
const filesLimit = bodyLimit({ maxSize: Math.max(MAX_UPLOAD, 50 * 1024 * 1024) + 1024 * 1024, onError: tooBig });
const chatLimit = bodyLimit({ maxSize: 20 * Math.min(MAX_UPLOAD, 25 * 1024 * 1024) + 1024 * 1024, onError: tooBig });
const safeName = (n: string) => n.replace(/[^\w.\- ]+/g, "_").replace(/^\.+/, "").slice(0, 120) || "file";

/** Workspace of a project id, or the general workspace for "general". */
function workspaceOf(id: string) {
  if (id === "general") return paths.workspace;
  const p = projects.get(id);
  return p ? workspaceFor(p) : null;
}

/**
 * A safe path inside the workspace from user-supplied relative segments ("my-repo/src/a.ts").
 * Drops "..", ".", empty and drive-letter segments; refuses the engines' own .claude/.opencode dirs.
 */
function safeRel(...parts: string[]) {
  const segs = parts
    .join("/")
    .split(/[\\/]+/)
    .map((x) => x.replace(/[\u0000-\u001f<>:"|?*]/g, "_").trim())
    .filter((x) => x && x !== "." && x !== ".." && !/^[a-zA-Z]:$/.test(x));
  if (segs[0] === ".claude" || segs[0] === ".opencode") return null;
  return segs.join("/");
}

/**
 * Add local files or whole folders to a project's workspace, keeping their folder structure.
 * multipart: file (repeated), path (repeated, relative path for each file), target (folder, default "uploads").
 * The UI sends folders in batches, so each request stays small.
 */
app.post("/api/projects/:id/files", filesLimit, async (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  const body = await c.req.parseBody({ all: true });
  const files = ([] as unknown[]).concat(body["file"] ?? []).filter((f): f is File => f instanceof File);
  const rels = ([] as unknown[]).concat(body["path"] ?? []).map(String);
  const target = safeRel(String(body["target"] ?? "uploads")) ?? "uploads";
  const overwrite = String(body["overwrite"] ?? "") === "1";
  if (!files.length) return c.json({ error: "no files" }, 400);
  const saved: string[] = [];
  const skipped: string[] = [];
  for (const [i, f] of files.entries()) {
    if (f.size > MAX_UPLOAD) return c.json({ error: `${f.name} is over ${config.uploadMaxMb} MB` }, 413);
    const rel = safeRel(target, rels[i] || f.name);
    if (!rel) return c.json({ error: "invalid path" }, 400);
    // lexical check plus realpath: a symlinked folder or file planted in the workspace by the
    // agent must not turn an upload into a write somewhere else
    let abs: string;
    try {
      abs = insideWorkspace(ws, rel);
    } catch {
      return c.json({ error: "invalid path" }, 400);
    }
    if (existsSync(abs) && !overwrite) {
      skipped.push(rel);
      continue;
    }
    mkdirSync(path.dirname(abs), { recursive: true });
    writeFileSync(abs, Buffer.from(await f.arrayBuffer()));
    saved.push(rel);
  }
  console.log(`[upload] ${saved.length} file(s) -> ${target} (${skipped.length} existing skipped)`);
  const id = c.req.param("id");
  const project = id === "general" ? undefined : projects.get(id);
  for (const rel of saved) {
    mirrorFile({
      projectId: project?.id ?? null,
      projectDir: project?.dir ?? null,
      projectName: project?.name,
      workspace: ws,
      relPath: rel.split(path.sep).join("/"),
    });
  }
  return c.json({ saved, skipped });
});

// ---------- import (conversations from another assistant) ----------
/**
 * Bring chats in from somewhere else (tools/import-claude-export.mjs): sessions + messages are
 * written straight into history with their original timestamps. Each conversation gets a
 * stable id from its source id, so re-running an import skips what is already here. No engine
 * session is attached; the next turn replays the history as context, like a moved chat.
 */
const ImportSchema = z.object({
  projectId: z.string().nullable().optional(),
  source: z.string().min(1).max(40).regex(/^[a-z0-9.-]+$/),
  conversations: z
    .array(
      z.object({
        id: z.string().min(1).max(80).regex(/^[A-Za-z0-9_.-]+$/),
        title: z.string().max(200).optional(),
        createdAt: z.number().int().positive(),
        updatedAt: z.number().int().positive().optional(),
        messages: z
          .array(
            z.object({
              role: z.enum(["user", "assistant"]),
              content: z.string().max(400_000),
              createdAt: z.number().int().positive(),
            }),
          )
          .max(5000),
      }),
    )
    .min(1)
    .max(50),
});
app.post("/api/import/conversations", bodyLimit({ maxSize: 64 * 1024 * 1024, onError: tooBig }), async (c) => {
  const body = ImportSchema.parse(await c.req.json());
  if (body.projectId && !projects.get(body.projectId)) return c.json({ error: "unknown project" }, 400);
  let imported = 0;
  let skipped = 0;
  let msgs = 0;
  for (const conv of body.conversations) {
    const id = `${body.source}-${conv.id}`.slice(0, 120);
    const ok = sessions.importRow({
      id,
      title: (conv.title ?? "").trim().slice(0, 200) || "Imported chat",
      engine: config.agent.defaultEngine as EngineId,
      model: defaultModel(),
      engine_session_id: null,
      project_id: body.projectId ?? null,
      created_at: conv.createdAt,
      updated_at: conv.updatedAt ?? conv.createdAt,
    });
    if (!ok) {
      skipped++;
      continue;
    }
    imported++;
    let t = conv.createdAt;
    for (const m of conv.messages) {
      // keep order even when the source has equal timestamps
      t = Math.max(t + 1, m.createdAt);
      messages.importRow({
        id: randomUUID(),
        session_id: id,
        role: m.role,
        content: m.content,
        model: m.role === "assistant" ? body.source : null,
        tools_json: null,
        usage_json: null,
        created_at: t,
      });
      msgs++;
    }
  }
  console.log(`[import] ${body.source}: ${imported} conversation(s), ${msgs} message(s), ${skipped} already here`);
  return c.json({ imported, skipped, messages: msgs });
});

// ---------- vault ----------
/**
 * Keys entered in the UI live in DATA_DIR/vault.json, AES-256-GCM, with a key the server never
 * stores: the owner's PC holds it (link helper, DPAPI) and the page sends it at unlock. While
 * locked, .env applies. Unlocking also moves any secrets still in settings.local.json into the
 * vault, so the agent-readable file ends up holding none.
 */
/** Secrets the UI saved while the vault was locked move into it as soon as it is open. */
function migrateSecretsIntoVault(): string[] {
  if (!vaultUnlocked()) return [];
  const cur = readFileOverrides();
  const moved = Object.keys(cur).filter((k) => VAULT_KEYS.has(k));
  if (moved.length) {
    for (const k of moved) {
      vaultSet(k, cur[k]);
      delete cur[k];
    }
    writeOverrides(cur);
    reloadConfig();
    record({ level: "info", source: "config", message: `Moved ${moved.join(", ")} out of settings.local.json into the vault` });
  }
  return moved;
}
app.get("/api/vault", (c) => {
  migrateSecretsIntoVault();
  // `waiting`: what is switched off until the vault is unlocked, in words for the "stored keys are locked" bar
  return c.json({ unlocked: vaultUnlocked(), exists: vaultExists(), keys: vaultKeys(), file: vaultFile(), waiting: [...(telegramState().waiting === "vault" ? ["Telegram"] : []), ...(asklinusLocked() ? ["AskLinus"] : [])] });
});
app.post("/api/vault/unlock", async (c) => {
  const body = z.object({ key: z.string().min(64).max(64) }).parse(await c.req.json());
  let count: number;
  try {
    count = unlockVault(body.key);
  } catch (e) {
    record({ level: "warn", source: "config", message: `Vault unlock refused: ${e instanceof Error ? e.message : String(e)}` });
    return c.json({ error: "That key does not open the vault" }, 400);
  }
  const moved = migrateSecretsIntoVault();
  reloadConfig();
  resetDitto();
  resetStorage();
  await listModels(true).catch(() => []);
  record({ level: "info", source: "config", message: `Vault unlocked: ${count + moved.length} secret(s)${moved.length ? `, ${moved.length} moved out of settings.local.json` : ""}` });
  return c.json({ unlocked: true, keys: vaultKeys(), moved });
});
app.post("/api/vault/lock", async (c) => {
  dropMailTokens();
  dropCalendarTokens();
  lockVault();
  reloadConfig();
  resetDitto();
  resetStorage();
  record({ level: "info", source: "config", message: "Vault locked: .env values apply until the next unlock" });
  return c.json({ unlocked: false });
});

// ---------- QA Hound (the swarm) ----------
const SwarmSchema = z.object({
  sessionId: z.string().min(1),
  target: z.string().min(1).max(400),
  models: z.array(z.string().min(1).max(120)).min(1).max(2),
  focus: z.array(z.enum(FOCUS)).optional(),
  // budget, time, thresholds, scope, PR verdict: checked and clamped in hound.ts
  options: z
    .object({
      budgetUsd: z.number().optional(),
      maxMinutes: z.number().optional(),
      minSeverity: z.string().max(20).optional(),
      minConfidence: z.number().optional(),
      include: z.array(z.string().max(200)).max(30).optional(),
      exclude: z.array(z.string().max(200)).max(30).optional(),
      pr: z.boolean().optional(),
      prBlocking: z.string().max(20).optional(),
      prApprove: z.boolean().optional(),
      // Cathedral sealed rooms (cleanMachine.ts); commands and hosts are checked in hound.ts
      sandbox: z.boolean().optional(),
      sandboxSize: z.string().max(20).optional(),
      cleanMachine: z
        .object({
          enabled: z.boolean().optional(),
          install: z.string().max(2000).optional(),
          build: z.string().max(2000).optional(),
          test: z.string().max(2000).optional(),
          allowHosts: z.union([z.array(z.string().max(253)).max(32), z.string().max(9000)]).optional(),
          size: z.string().max(20).optional(),
        })
        .optional(),
    })
    .optional(),
});
app.post("/api/swarm", async (c) => {
  const body = SwarmSchema.parse(await c.req.json());
  if (activeTurnId(body.sessionId)) return c.json({ error: "This chat is already running a turn; wait for it to finish." }, 409);
  try {
    return c.json({ swarm: publicSwarm(startSwarm(body)) }, 201);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
// The BitBull Pound: a project's dogs and the model each runs on (pound.ts)
app.get("/api/projects/:id/pound", (c) => {
  const p = projects.get(c.req.param("id"));
  if (!p) return c.json({ error: "project not found" }, 404);
  return c.json({ pound: poundFor(p.id), roles: ROLES.map((id) => ({ id, ...ROLE_INFO[id] })) });
});
app.put("/api/projects/:id/pound", async (c) => {
  const p = projects.get(c.req.param("id"));
  if (!p) return c.json({ error: "project not found" }, 404);
  const body = await c.req.json().catch(() => ({}));
  const pound = setPound(p.id, body);
  record({ level: "info", source: "config", message: `BitBull Pound ${pound.enabled ? "on" : "off"} for ${p.name}${pound.enabled ? `: ${ROLES.filter((r) => pound.models[r] && (r === "alpha" || !pound.off.includes(r))).map((r) => `${ROLE_INFO[r].label} ${pound.models[r]}`).join(", ") || "no models chosen"}` : ""}` });
  return c.json({ pound });
});
/** What this chat's dogs are doing and what they have cost. */
app.get("/api/sessions/:id/pound", (c) => c.json({ jobs: jobsFor(c.req.param("id")) }));

// The model benchmark behind "approval-grade" (houndBench.ts)
app.get("/api/hound/bench", (c) => c.json(benchState()));
app.post("/api/hound/bench", async (c) => {
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof body.model !== "string") return c.json({ error: "model required" }, 400);
  const r = startBench(body.model);
  return c.json({ ...r, ...benchState() }, r.ok ? 202 : 409);
});
/** Is the code a finding quotes in the file it names, now? For the findings table in a chat. */
app.post("/api/projects/:id/hound/quotes", async (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as { items?: unknown };
  const items = (Array.isArray(body.items) ? body.items : []).slice(0, 100);
  const roots = [...findRepos(ws).map((r) => path.resolve(ws, r)), ws];
  return c.json({
    results: items.map((it) => {
      const r = (it ?? {}) as Record<string, unknown>;
      return checkQuote(ws, roots, { path: typeof r.path === "string" ? r.path.slice(0, 300) : "", line: typeof r.line === "number" ? r.line : undefined, quote: typeof r.quote === "string" ? r.quote.slice(0, 1500) : undefined });
    }),
  });
});
app.get("/api/swarm", (c) => c.json({ swarms: listSwarms(c.req.query("sessionId") || undefined).map(publicSwarm) }));
app.get("/api/swarm/:id", (c) => {
  const s = getSwarm(c.req.param("id"));
  return s ? c.json({ swarm: publicSwarm(s) }) : c.json({ error: "not found" }, 404);
});
/**
 * Pick a failed run up again: what it finished is kept, the rest is run, on the same models or
 * others ({models?: [seat 1, seat 2], primaryModel?}). A new run with a fresh budget and time limit.
 */
app.post("/api/swarm/:id/resume", async (c) => {
  const from = getSwarm(c.req.param("id"));
  if (!from) return c.json({ error: "That review isn't on record any more. Start a new one." }, 404);
  if (activeTurnId(from.sessionId)) return c.json({ error: "That chat is running a turn; wait for it to finish, then pick up again." }, 409);
  const body = z
    .object({ models: z.array(z.string().max(160)).max(2).optional(), primaryModel: z.string().max(160).optional() })
    .parse(await c.req.json().catch(() => ({})));
  try {
    return c.json({ swarm: publicSwarm(resumeSwarm(from.id, body)) }, 201);
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});
/** Stop a run that is going: the reviewers are halted and no verdict is written. */
app.post("/api/swarm/:id/stop", (c) => {
  const s = getSwarm(c.req.param("id"));
  if (!s) return c.json({ error: "not found" }, 404);
  stopSwarm(s.id);
  return c.json({ swarm: publicSwarm(s) });
});

// ---------- storage (Hippius) ----------

/** What has been mirrored for a project, newest first. "general" = the unfiled workspace. */
app.get("/api/projects/:id/stored", (c) => {
  const id = c.req.param("id");
  if (id !== "general" && !projects.get(id)) return c.json({ error: "project not found" }, 404);
  return c.json({ files: storedFiles.list(id === "general" ? null : id), enabled: storageEnabled() });
});

/** Pull a stored file back into its workspace and verify its checksum. */
app.post("/api/stored/:id/restore", async (c) => {
  const row = storedFiles.get(c.req.param("id"));
  if (!row) return c.json({ error: "not found" }, 404);
  if (row.status !== "stored") return c.json({ error: "this file is not stored yet" }, 409);
  const ws = row.project_id ? workspaceOf(row.project_id) : paths.workspace;
  if (!ws) return c.json({ error: "the project this belongs to is gone" }, 409);
  try {
    const out = await restoreFile(row, ws);
    return c.json({ path: row.rel_path, verified: out.verified });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 502);
  }
});

/** Try a failed upload again. */
app.post("/api/stored/:id/retry", (c) => {
  const row = storedFiles.get(c.req.param("id"));
  if (!row) return c.json({ error: "not found" }, 404);
  const ws = row.project_id ? workspaceOf(row.project_id) : paths.workspace;
  if (!ws) return c.json({ error: "the project this belongs to is gone" }, 409);
  const project = row.project_id ? projects.get(row.project_id) : undefined;
  const queued = mirrorFile({
    projectId: row.project_id,
    projectDir: project?.dir ?? null,
    projectName: project?.name ?? row.project_name ?? undefined,
    workspace: ws,
    relPath: row.rel_path,
  });
  return queued ? c.json({ ok: true }) : c.json({ error: "could not queue it: storage off, or the local file is gone" }, 409);
});

/**
 * A fresh encryption key, for first-time setup. Returned once and never stored by this
 * route: the user saves it through Settings like any other value, and backs it up.
 */
app.post("/api/storage/key", (c) => c.json({ key: newEncryptionKey() }));

/** Git clones in a project's workspace: branch, status, branches (read-only; actions go via the agent). */
app.get("/api/projects/:id/repos", async (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  return c.json({ repos: await listRepos(ws) });
});
/** Repos in the owner's linked folders, to make a working copy from or point one at. */
app.get("/api/projects/:id/repos/sources", (c) => c.json({ linked: linkedRepos() }));
/** Point a working copy at a new origin (a linked repo, owner/name or an https address) and fetch; optionally rename its folder. */
app.post("/api/projects/:id/repos/remote", async (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const rel = safeRel(typeof body.repo === "string" ? body.repo : "");
  if (rel === null || typeof body.source !== "string") return c.json({ error: "repo and source required" }, 400);
  const r = await setRemote(ws, rel || ".", body.source, body.rename === true);
  record({ level: r.ok ? "info" : "warn", source: "server", message: `repo remote ${rel || "."}: ${r.message}` });
  return c.json({ ...r, repos: await listRepos(ws) });
});
/** Make a working copy of a repo from a linked folder in this workspace. */
app.post("/api/projects/:id/repos/add", async (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  if (typeof body.source !== "string") return c.json({ error: "source required" }, 400);
  const r = await addRepo(ws, body.source);
  record({ level: r.ok ? "info" : "warn", source: "server", message: `repo add: ${r.message}` });
  return c.json({ ...r, repos: await listRepos(ws) });
});
/** Fetch + fast-forward one clone in this workspace onto origin (the Sync button). */
app.post("/api/projects/:id/repos/sync", async (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const rel = safeRel(typeof body.repo === "string" ? body.repo : "");
  if (rel === null) return c.json({ error: "invalid path" }, 400);
  const r = await syncRepo(ws, rel || ".", body.fetchOnly === true);
  record({ level: r.ok ? "info" : "warn", source: "server", message: `repo sync ${rel || "."}: ${r.message}` });
  return c.json({ ...r, repos: await listRepos(ws) });
});

/**
 * Ditto Review for a branch: find its open pull request on GitHub and comment "@ditto review"
 * there (Ditto's GitHub app picks it up). No PR yet: say so, with the link that opens one.
 */
app.post("/api/projects/:id/repos/ditto-review", async (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  const body = (await c.req.json().catch(() => ({}))) as Record<string, unknown>;
  const rel = safeRel(typeof body.repo === "string" ? body.repo : "");
  if (rel === null) return c.json({ error: "invalid path" }, 400);
  const info = await inspectRepo(ws, rel || ".");
  const gh = parseGithubRemote(info.remote);
  if (!gh) return c.json({ error: "This clone's origin isn't on GitHub, so Ditto Review can't see it" }, 400);
  // a remote branch shows as origin/name; the PR head is the bare name
  const branch = String(typeof body.branch === "string" && body.branch ? body.branch : info.branch ?? "").replace(/^origin\//, "");
  if (!branch) return c.json({ error: "No branch" }, 400);
  try {
    const pr = await openPrFor(gh, branch);
    if (!pr) return c.json({ ok: false, needsPr: true, message: `${branch} has no open pull request on ${gh.owner}/${gh.repo}. Open one, then ask again.`, compareUrl: compareUrl(gh, branch) });
    const comment = await requestDittoReview(gh, pr.number);
    record({ level: "info", source: "server", message: `Ditto Review requested on ${gh.owner}/${gh.repo}#${pr.number} (${branch})` });
    return c.json({ ok: true, message: `Asked Ditto Review to review #${pr.number} “${pr.title}”. It replies on the pull request.`, prUrl: pr.url, commentUrl: comment });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});

app.get("/api/projects/:id/repos/diff", async (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  const rel = safeRel(c.req.query("repo") ?? "");
  if (rel === null) return c.json({ error: "invalid path" }, 400);
  return c.json({ stat: await repoDiffStat(ws, rel || ".", c.req.query("base") || undefined) });
});

/** List one folder of a project's workspace (for the Files panel and picking an upload target). */
app.get("/api/projects/:id/files", (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  const rel = safeRel(c.req.query("dir") ?? "");
  if (rel === null) return c.json({ error: "invalid path" }, 400);
  const abs = path.join(ws, rel);
  if (abs !== ws && !abs.startsWith(ws + path.sep)) return c.json({ error: "invalid path" }, 400);
  // a symlinked folder inside the workspace must not list what lies outside it
  try {
    const real = realpathSync(abs);
    const realWs = realpathSync(ws);
    if (real !== realWs && !real.startsWith(realWs + path.sep)) return c.json({ error: "invalid path" }, 400);
  } catch {
    return c.json({ dir: rel, entries: [], container: abs, host: null });
  }
  // Where this folder really is, for anyone who wants to open it outside BitBull: inside the
  // container, and (when BitBull's data is a mounted host folder) the host's path to the same place.
  const container = abs;
  const host = hostPathOf(abs);
  if (!existsSync(abs)) return c.json({ dir: rel, entries: [], container, host });
  const entries = readdirSync(abs, { withFileTypes: true })
    .filter((d) => !(rel === "" && (d.name === ".claude" || d.name === ".opencode")))
    .map((d) => {
      const isDir = d.isDirectory();
      let size = 0;
      let mtime = 0;
      try {
        const st = statSync(path.join(abs, d.name));
        if (!isDir) size = st.size;
        mtime = st.mtimeMs;
      } catch {
        /* vanished */
      }
      return { name: d.name, dir: isDir, size, mtime };
    })
    .sort((a, b) => Number(b.dir) - Number(a.dir) || a.name.localeCompare(b.name));
  return c.json({ dir: rel, entries, container, host });
});

/** Where a path inside BitBull's data is on the host (the distro / the Mac folder), when that is known. */
function hostPathOf(abs: string): string | null {
  const hostData = process.env.BITBULL_HOST_DATA_DIR || "";
  return hostData && abs.startsWith(config.dataDir) ? hostData.replace(/[\\/]+$/, "") + abs.slice(config.dataDir.length) : null;
}

/**
 * Files a chat's replies created or changed: anything in its workspace last written while one of
 * its turns ran (so files made by scripts count too, not only the agent's write tool).
 */
app.get("/api/sessions/:id/outputs", (c) => {
  const s = sessions.get(c.req.param("id"));
  if (!s) return c.json({ error: "not found" }, 404);
  const projectId = s.project_id ?? "general";
  const ws = workspaceOf(projectId);
  if (!ws) return c.json({ projectId, files: [], host: null });
  const now = Date.now();
  const windows = turns.forSession(s.id).map((t) => ({ start: t.started_at, end: t.ended_at ?? now }));
  return c.json({ projectId, files: outputsDuring(ws, windows), host: hostPathOf(ws) });
});

/**
 * Download from a workspace: one file as itself; a folder, or several paths, as one .zip.
 * Always an attachment, never rendered: what the agent wrote must not run on BitBull's origin.
 */
app.get("/api/projects/:id/download", (c) => {
  const ws = workspaceOf(c.req.param("id"));
  if (!ws) return c.json({ error: "project not found" }, 404);
  const rels = c.req.queries("path") ?? [""];
  const clean = rels.map((r) => safeRel(r));
  if (clean.some((r) => r === null) || clean.length > 500) return c.json({ error: "invalid path" }, 400);
  const safe = { "x-content-type-options": "nosniff", "content-security-policy": "sandbox; default-src 'none'", "cache-control": "no-store" };
  try {
    if (clean.length === 1) {
      const abs = insideReal(ws, clean[0]!);
      if (!abs) return c.json({ error: "not found" }, 404);
      const st = statSync(abs);
      if (st.isFile()) {
        if (st.size > 1024 * 1024 * 1024) return c.json({ error: "Over 1 GB: open it in Explorer instead" }, 413);
        const name = path.basename(abs);
        return new Response(new Uint8Array(readFileSync(abs)), { headers: { ...safe, "content-type": contentType(name), "content-disposition": disposition(name) } });
      }
    }
    const files = collect(ws, clean as string[]);
    if (!files.length) return c.json({ error: "Nothing to download there" }, 404);
    // named after the folder (or the folder the files share), else the date
    const dirs = clean.map((r) => (clean.length === 1 ? r! : path.posix.dirname(r!)));
    const shared = dirs.every((d) => d === dirs[0]) && dirs[0] !== "." ? path.posix.basename(dirs[0]!) : "";
    const base = shared || (clean.length === 1 ? projects.get(c.req.param("id"))?.name ?? "workspace" : `bitbull-files-${new Date().toISOString().slice(0, 10)}`);
    return new Response(new Uint8Array(zip(files)), { headers: { ...safe, "content-type": "application/zip", "content-disposition": disposition(`${base}.zip`) } });
  } catch (e) {
    return c.json({ error: e instanceof Error ? e.message : String(e) }, 400);
  }
});

/** Upload files into the agent's workspace so any engine/model can read them with its tools. */
/** The text of a pasted attachment, to open it again from the message. */
app.get("/api/sessions/:id/pasted", (c) => {
  const text = pastedContent(c.req.param("id"), c.req.query("path") ?? "");
  return text === undefined ? c.json({ error: "not found" }, 404) : c.json({ text });
});
/** Chats whose messages or pasted text contain ?q= (the sidebar's search, beyond titles). */
app.get("/api/search", (c) => c.json({ hits: searchChats(c.req.query("q") ?? "") }));

app.post("/api/sessions/:id/files", chatLimit, async (c) => {
  const s = sessions.get(c.req.param("id"));
  if (!s) return c.json({ error: "not found" }, 404);
  const body = await c.req.parseBody({ all: true });
  const files = ([] as unknown[]).concat(body["file"] ?? []).filter((f): f is File => f instanceof File);
  if (!files.length) return c.json({ error: "no files" }, 400);
  const rel = path.join("uploads", s.id.slice(0, 8));
  const dir = path.join(workspaceFor(projects.get(s.project_id)), rel);
  mkdirSync(dir, { recursive: true });
  const saved: Array<{ name: string; path: string; size: number }> = [];
  for (const f of files) {
    if (f.size > MAX_UPLOAD) return c.json({ error: `${f.name} is over ${config.uploadMaxMb} MB` }, 413);
    let name = safeName(f.name);
    for (let i = 1; existsSync(path.join(dir, name)); i++) name = safeName(f.name).replace(/(\.[^.]*)?$/, `-${i}$1`);
    let dest: string;
    try {
      dest = insideWorkspace(workspaceFor(projects.get(s.project_id)), path.join(rel, name));
    } catch {
      return c.json({ error: "invalid upload folder" }, 400);
    }
    const bytes = Buffer.from(await f.arrayBuffer());
    writeFileSync(dest, bytes);
    const rp = path.posix.join("uploads", s.id.slice(0, 8), name);
    // long pasted text (the composer sends it as pasted-text.txt): kept for the prompt, preview and search
    if (isPastedName(name) && f.size <= 2 * 1024 * 1024) rememberPasted(s.id, rp, bytes.toString("utf8"));
    saved.push({ name: f.name, path: rp, size: f.size });
  }
  console.log(`[upload] ${saved.length} file(s) -> ${rel}`);
  const project = projects.get(s.project_id);
  for (const f of saved) {
    mirrorFile({
      projectId: s.project_id,
      projectDir: project?.dir ?? null,
      projectName: project?.name,
      workspace: workspaceFor(project),
      relPath: f.path,
    });
  }
  return c.json({ files: saved });
});

const SendSchema = z.object({
  message: z.string().min(1),
  model: z.string().optional(),
  /** Workspace-relative paths returned by the upload endpoint */
  attachments: z.array(z.string()).max(20).optional(),
  /** Read-only planning turn */
  plan: z.boolean().optional(),
});

/**
 * Stream a turn's events over SSE, from `from` (the last seq the client has) onwards.
 * The turn itself runs in turns.ts, so closing this connection doesn't stop it: the same
 * stream can be re-opened later, or opened twice from two devices.
 */
function streamTurn(c: Parameters<typeof streamSSE>[0], turnId: string, from: number) {
  return streamSSE(c, async (stream) => {
    // Subscribe first, snapshot second, then drop duplicates: an event emitted between
    // the two would otherwise fall through the gap.
    const queue: TurnRecord[] = [];
    let ended: TurnStatus | null = null;
    let closed = false;
    let wake: (() => void) | null = null;
    const off = watchTurn(turnId, {
      event: (rec) => {
        queue.push(rec);
        wake?.();
      },
      end: (status) => {
        ended = status;
        wake?.();
      },
    });
    stream.onAbort(() => {
      closed = true;
      off();
      wake?.();
    });

    let sent = from;
    const write = async (rec: TurnRecord) => {
      if (rec.seq <= sent) return;
      sent = rec.seq;
      await stream.writeSSE({ event: rec.event.type, data: JSON.stringify(rec.event), id: String(rec.seq) });
    };
    try {
      const snap = snapshotTurn(turnId, from);
      if (!snap) {
        await stream.writeSSE({ event: "error", data: JSON.stringify({ type: "error", message: "unknown turn" }) });
        return;
      }
      for (const rec of snap.events) await write(rec);
      if (snap.status !== "running") ended = ended ?? snap.status;

      while (!closed && (queue.length || ended === null)) {
        if (!queue.length) {
          // heartbeat every 25s keeps proxies and tunnels from closing the connection
          await Promise.race([new Promise<void>((r) => (wake = r)), new Promise((r) => setTimeout(r, 25000))]);
          wake = null;
          if (!queue.length && ended === null && !closed) await stream.writeSSE({ event: "ping", data: "" });
          continue;
        }
        await write(queue.shift()!);
      }
      if (!closed && ended !== null) {
        // A turn the server restarted through never yields `done`; say so rather than hang.
        if (ended === "interrupted") {
          await stream.writeSSE({
            event: "error",
            data: JSON.stringify({ type: "error", message: "Turn interrupted: the server restarted while it was running." }),
          });
        }
        // Tells the client this stream ended because the turn did, not because the
        // connection dropped: without it a client can't know whether to re-attach.
        await stream.writeSSE({ event: "end", data: JSON.stringify({ type: "end", status: ended, seq: sent }) });
      }
    } finally {
      off();
    }
  });
}

/**
 * Start a turn. Streams it by default (what the web UI does); `?stream=0` returns
 * `{turnId}` straight away for clients that attach with GET /stream instead.
 */
// Ditto for a bot that reads strangers' words is read-only; the owner's /ditto on lets one conversation save (dittoMode.ts)
app.get("/api/sessions/:id/ditto", (c) => {
  const s = sessions.get(c.req.param("id"));
  if (!s) return c.json({ error: "not found" }, 404);
  return c.json(dittoCommand(s.id, "status"));
});
app.post("/api/sessions/:id/ditto", async (c) => {
  const s = sessions.get(c.req.param("id"));
  if (!s) return c.json({ error: "not found" }, 404);
  const body = z.object({ cmd: z.enum(["on", "off", "status"]) }).parse(await c.req.json());
  return c.json(dittoCommand(s.id, body.cmd));
});

app.post("/api/sessions/:id/messages", async (c) => {
  const s = sessions.get(c.req.param("id"));
  if (!s) return c.json({ error: "not found" }, 404);
  const body = SendSchema.parse(await c.req.json());
  if (activeTurnId(s.id)) return c.json({ error: "This session is already running a turn." }, 409);
  const { turnId } = startTurn(s, { prompt: body.message, model: body.model ?? s.model, attachments: body.attachments, plan: body.plan });
  if (c.req.query("stream") === "0") return c.json({ turnId, sessionId: s.id });
  return streamTurn(c, turnId, 0);
});

/**
 * Attach (or re-attach) to a turn: `?from=<seq>` replays everything after that sequence
 * number and then follows live. Without `turnId` it picks the running turn, or the last one.
 */
app.get("/api/sessions/:id/stream", (c) => {
  const s = sessions.get(c.req.param("id"));
  if (!s) return c.json({ error: "not found" }, 404);
  const turnId = c.req.query("turnId") || latestTurnId(s.id);
  if (!turnId) return c.json({ error: "no turn to attach to" }, 404);
  const from = Math.max(0, Number(c.req.query("from") ?? 0) || 0);
  return streamTurn(c, turnId, from);
});

/**
 * Simple programmatic API: one call, one JSON answer. Creates a session if none given.
 * curl -H "Authorization: Bearer $APP_TOKEN" -d '{"message":"hi"}' https://host/api/v1/chat
 */
app.post("/api/v1/chat", async (c) => {
  const body = SendSchema.extend({
    sessionId: z.string().optional(),
    engine: EngineSchema.optional(),
    projectId: z.string().optional(),
  }).parse(await c.req.json());
  const s =
    (body.sessionId && sessions.get(body.sessionId)) ||
    sessions.create({
      engine: (body.engine ?? config.agent.defaultEngine) as EngineId,
      model: body.model ?? defaultModel(),
      projectId: body.projectId && projects.get(body.projectId) ? body.projectId : null,
    });
  if (activeTurnId(s.id)) return c.json({ error: "This session is already running a turn." }, 409);
  const { turnId } = startTurn(s, { prompt: body.message, model: body.model ?? s.model, attachments: body.attachments, plan: body.plan });
  let text = "";
  const tools: string[] = [];
  const errors: string[] = [];
  let usage: unknown;
  const { events } = await collectTurn(turnId);
  for (const { event: ev } of events) {
    if (ev.type === "text") text += ev.delta;
    if (ev.type === "tool_start") tools.push(ev.name);
    if (ev.type === "error") errors.push(ev.message);
    if (ev.type === "done") usage = ev.usage;
  }
  return c.json({ sessionId: s.id, turnId, text, tools, errors, usage });
});

// ---------- web UI ----------
if (existsSync(config.webDist)) {
  // The browser must not become a way round the egress proxy: a reply or brand.json the agent
  // controls could otherwise make the browser fetch https://evil/?<data>. Images and media may
  // only come from BitBull itself (or data: URIs); scripts only from BitBull; connections to BitBull and the
  // link helper on this PC; fonts from Google as index.html does.
  const CSP = [
    "default-src 'self'",
    "img-src 'self' data: blob:",
    "media-src 'self' data: blob:",
    "script-src 'self'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' data: https://fonts.gstatic.com",
    "connect-src 'self' http://localhost:8790 http://127.0.0.1:8790",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
  // Help pages (help/) are shown inside BitBull's Help dialog, so only they may be framed, and only by BitBull
  const HELP_CSP = CSP.replace("frame-ancestors 'none'", "frame-ancestors 'self'");
  app.use("/*", async (c, next) => {
    await next();
    if (!c.req.path.startsWith("/api/")) c.header("content-security-policy", c.req.path.startsWith("/help/") ? HELP_CSP : CSP);
  });
  // help/ in the repo: the system map and other help pages (help/README.md lists them)
  // ("." when the server runs from the repo root, as it does in the image: an empty root would
  // make serveStatic look for /help/... at the top of the filesystem)
  if (existsSync(path.join(ROOT, "help"))) app.use("/help/*", serveStatic({ root: path.relative(process.cwd(), ROOT) || "." }));
  // a help page that isn't there is a 404, never the app itself in Help's frame
  app.all("/help/*", (c) => c.text("Not found", 404));
  const index = readFileSync(path.join(config.webDist, "index.html"), "utf8");
  // index.html must never be cached: it names the hashed bundle, and a stale copy after a deploy
  // keeps showing the old UI (the bundles themselves are content-hashed, so they may cache).
  const page = (c: Context) => c.html(index, 200, { "cache-control": "no-cache, no-store, must-revalidate" });
  app.get("/", page);
  app.get("/index.html", page);
  app.use("/*", serveStatic({ root: path.relative(process.cwd(), config.webDist) }));
  app.get("*", page);
} else {
  app.get("/", (c) => c.text("BitBull API is running. Build the UI with `npm run build` to serve it here."));
}

// ---------- boot ----------
resetStaleTurns();
resumeMirror((projectId) => (projectId ? workspaceOf(projectId) : paths.workspace));
{
  const runs = loadRuns();
  if (runs) console.log(`[swarm] ${runs} QA Hound run(s) on record (kept two weeks; a failed one can be picked up again)`);
}
{
  const kept = migrateGates();
  if (kept) console.log(`[gates] GitHub and 404 are per project now; ${kept} existing project(s) keep both`);
  writeGates();
}
await syncSkills().catch((e) => console.warn("[skills]", e instanceof Error ? e.message : e));
// Ditto Router: have its models ready for the model list and OpenCode's config
if (config.router.key) await routerModels().catch((e) => console.warn("[router]", e instanceof Error ? e.message : e));
scheduleCompat(buildInfo);
startScheduler();
startTelegram({ test: buildInfo.stack === "test" });
const srv = serve({ fetch: app.fetch, port: config.port, hostname: config.host }, (info) => {
  console.log(`[server] BitBull listening on http://${info.address}:${info.port}`);
});

for (const sig of ["SIGINT", "SIGTERM"] as const) {
  process.on(sig, () => {
    stopOpencode();
    srv.close();
    process.exit(0);
  });
}
