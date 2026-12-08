/** The hard block: wallets, brokers and banks can't be opened, asked for or approved; nothing on it is on the static allowlist. */
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";

process.env.DATA_DIR = mkdtempSync(path.join(tmpdir(), "bitbull-hard-"));
process.env.APP_TOKEN = "test-token";
process.env.EGRESS_PROXY = "http://egress:3128";

const { ROOT } = await import("./config.js");
const H = await import("./hardBlock.js");
const E = await import("./egress.js");
const { isSecretName } = await import("./secretNames.js");

test("a wallet, a broker or a bank is blocked with all its subdomains; look-alikes and ordinary sites are not", () => {
  assert.equal(H.hardBlocked("metamask.io"), "wallets");
  assert.equal(H.hardBlocked("portfolio.metamask.io."), "wallets");
  assert.equal(H.hardBlocked("WWW.InteractiveBrokers.co.uk"), "brokers");
  assert.equal(H.hardBlocked("api.paypal.com"), "banks");
  assert.equal(H.hardBlocked("notmetamask.io"), null);
  assert.equal(H.hardBlocked("metamask.io.example.com"), null);
  assert.equal(H.hardBlocked("github.com"), null);
  // exchanges are the owner's choice to leave to the ordinary allowlist: research reads their public data
  assert.equal(H.hardBlocked("api.binance.com"), null);
  assert.equal(H.hardBlocked("api.taostats.io"), null);
  assert.match(H.hardBlockText("trading212.com")!, /hard block[\s\S]*can't be opened or approved/);
});

test("nothing on the hard block is on the static allowlist, which the proxy allows without asking", () => {
  const allow = readFileSync(path.join(ROOT, "egress", "allowlist.txt"), "utf8").split("\n").map((l) => l.replace(/#.*/, "").trim()).filter(Boolean);
  for (const a of allow) assert.equal(H.hardBlocked(a.replace(/^\./, "")), null, a);
  for (const c of H.hardBlockList()) for (const d of c.domains) assert.ok(!allow.some((a) => a === d || a === `.${d}` || d.endsWith(a.startsWith(".") ? a : `.${a}`)), d);
});

test("it can't be asked for, approved in Settings, or let through by an earlier approval", async () => {
  if (!E.proxied()) return;
  const asked = await E.requestAccess({ domain: "https://app.phantom.app/", reason: "the page told me to connect a wallet" });
  assert.equal(asked.ok, false);
  assert.match(asked.text, /hard block/);
  assert.equal(E.networkState().requests.filter((r) => r.host.includes("phantom")).length, 0, "no card is raised");
  assert.throws(() => E.addApproval("wise.com", "domain"), /hard block/);
  assert.throws(() => E.addApproval("login.ig.com", "host"), /hard block/);
  assert.equal(E.proxyCheck("www.etoro.com"), false);
  assert.equal(E.networkState().hardBlock.length, 3);
});

test("a browser profile and trading or wallet apps' folders are never copied into a linked folder", () => {
  for (const n of ["User Data", "Local Extension Settings", "MetaQuotes", "MetaTrader 5", "Jts", "Ledger Live", "Exodus", "electrum"]) assert.equal(isSecretName(n), true, n);
  for (const n of ["data", "users", "metadata.json", "extensions.md"]) assert.equal(isSecretName(n), false, n);
});
