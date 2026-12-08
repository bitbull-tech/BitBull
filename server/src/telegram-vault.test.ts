/**
 * The bot's token is one of the stored keys, and those lock whenever BitBull restarts. A paired
 * bot must then say why it is silent (not just look "off"), and come back by itself on unlock.
 */
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

const TOKEN = ["123456789", "v".repeat(36)].join(":"); // made up, put together at run time
const OWNER = 7001;
let queue: unknown[] = [];
const api = createServer((req, res) => {
  let raw = "";
  req.on("data", (d) => (raw += d));
  req.on("end", () => {
    const method = /\/(\w+)$/.exec(req.url ?? "")?.[1];
    const ok = (result: unknown) => (res.writeHead(200, { "content-type": "application/json" }), res.end(JSON.stringify({ ok: true, result })));
    if (method === "getMe") return ok({ id: 42, username: "bitbull_test_bot", first_name: "BitBull" });
    if (method === "getUpdates") return setTimeout(() => ok(queue.splice(0)), 30);
    return ok({});
  });
});
await new Promise<void>((r) => api.listen(0, "127.0.0.1", r));
after(() => api.close());

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "bitbull-tgvault-"));
process.env.APP_TOKEN = "test-token";
process.env.TELEGRAM_BOT_TOKEN = ""; // not in .env: only in the vault, as when it is pasted in Settings
process.env.TELEGRAM_API_URL = `http://127.0.0.1:${(api.address() as AddressInfo).port}`;

const { reloadConfig } = await import("./config.js");
const { recent } = await import("./activity.js");
const { lockVault, unlockVault, vaultSet } = await import("./vault.js");
const tg = await import("./telegram.js");

async function until(cond: () => boolean, what: string, ms = 4000) {
  const t0 = Date.now();
  while (!cond()) {
    if (Date.now() - t0 > ms) assert.fail(`timed out waiting for: ${what}`);
    await new Promise((r) => setTimeout(r, 15));
  }
}

test("paired, then the stored keys lock: the bot says why it is silent, once, and answers again on unlock", async () => {
  const KEY = "ab".repeat(32);
  unlockVault(KEY);
  vaultSet("TELEGRAM_BOT_TOKEN", TOKEN);
  reloadConfig();
  tg.syncTelegram();
  await until(() => tg.telegramState().status === "on", "connected with the token from the vault");
  const code = tg.startPairing().pairing!.code;
  queue.push({ update_id: 1, message: { message_id: 1, date: Math.floor(Date.now() / 1000), text: code, chat: { id: OWNER, type: "private" }, from: { id: OWNER, is_bot: false, first_name: "Tom" } } });
  await until(() => !!tg.owner(), "paired");

  // BitBull restarts: the vault is locked, so there is no token; the pairing record is still in the database
  lockVault();
  reloadConfig();
  tg.syncTelegram();
  const s = tg.telegramState();
  assert.equal(s.configured, false);
  assert.equal(s.status, "off");
  assert.equal(s.waiting, "vault");
  assert.match(s.error, /stored keys are locked[\s\S]*pairing is kept/);
  tg.syncTelegram();
  tg.syncTelegram();
  assert.equal(recent({ limit: 200 }).filter((e) => e.source === "telegram" && /paired but silent/.test(e.message)).length, 1);

  // unlocked: nothing to set up again, and it is the same account that is answered
  unlockVault(KEY);
  reloadConfig();
  tg.syncTelegram();
  await until(() => tg.telegramState().status === "on", "back after the unlock");
  assert.equal(tg.telegramState().waiting, null);
  assert.equal(tg.owner()?.id, OWNER);

  // never paired and locked is just "off": nothing to warn about
  tg.unpair();
  lockVault();
  reloadConfig();
  tg.syncTelegram();
  assert.equal(tg.telegramState().waiting, null);
  tg._stopTelegram();
});
