/**
 * Discord as the owner: a browser inside BitBull's sandbox, signed in by the owner, read-only.
 *
 * discord.ts watches channels through the owner's own Discord bot, which is what Discord permits.
 * This is the other route, for what a bot can't be added to: BitBull opens Discord's own web page
 * in a headless browser of its own (never the owner's Chrome), the owner signs in there by
 * scanning Discord's QR code with their phone, and a bot can then read the channels the owner
 * listed.
 *
 * THE RISK, which the owner accepted and the page repeats: Discord's terms forbid automating a
 * personal account, and Discord bans accounts for it. This reads through the real web page and
 * does nothing else, which is the least conspicuous form, not a safe one.
 *
 * What keeps it to reading:
 *   - A bot never drives the browser. The only thing a bot can cause is: open the address of a
 *     channel on the owner's list, copy out the text of the messages shown, close the page.
 *     There is no tool that clicks, types or posts.
 *   - Clicking and typing exist only for the owner, only on the sign-in page, only while a
 *     sign-in the owner started is open.
 *   - The signed-in session (cookies and Discord's local storage) is kept in the vault and
 *     loaded into a private window in memory; no browser profile is written to disk.
 *   - The browser is open only while reading, so the account isn't shown online all day.
 */
import { config } from "./config.js";
import { vaultSet, vaultUnlocked, vaultValues } from "./vault.js";
import { addSecretSource, record } from "./activity.js";
import { addBuiltIn } from "./egress.js";

const VAULT_KEY = "DISCORD_SESSION";
const ORIGIN = "https://discord.com";
/** A channel's address in Discord's web app: server id, then channel id. */
export const CHANNEL_LINK = /^https:\/\/(?:(?:ptb|canary)\.)?discord\.com\/channels\/(\d{15,22})\/(\d{15,22})\/?$/;
const VIEW = { width: 900, height: 720 };

export class DiscordMeError extends Error {}
/** Tests only: a stand-in for discord.com. */
let originForTests = "";

type Page = import("playwright-core").Page;
type Browser = import("playwright-core").Browser;
type Context = import("playwright-core").BrowserContext;

const stored = () => vaultValues()[VAULT_KEY] ?? "";
export const discordMeConnected = () => !!stored();
// the session holds Discord's token: never in a log, a chat or the page
addSecretSource(() => {
  try {
    const j = JSON.parse(stored() || "{}") as { origins?: Array<{ localStorage?: Array<{ name: string; value: string }> }> };
    return (j.origins ?? []).flatMap((o) => o.localStorage ?? []).filter((x) => x.name === "token").map((x) => x.value.replace(/^"|"$/g, ""));
  } catch {
    return [];
  }
});

/** Discord's web app, its gateway, its files, and the puzzle its sign-in can show. Open only while this route is in use. */
const HOSTS = ["discord.com", "discord.gg", "discordapp.com", "discordapp.net", "hcaptcha.com"];
addBuiltIn(() => (discordMeConnected() || !!signIn ? HOSTS.map((host) => ({ host, why: "Discord, signed in as you", suffix: true })) : []));

const exe = () => process.env.BITBULL_CHROMIUM || process.env.PUPPETEER_EXECUTABLE_PATH || "/usr/bin/chromium";
let launching: Promise<Browser> | null = null;
let idle: NodeJS.Timeout | null = null;
async function browser(): Promise<Browser> {
  if (idle) clearTimeout(idle);
  launching ??= (async () => {
    const { chromium } = await import("playwright-core");
    const b = await chromium.launch({
      executablePath: exe(),
      headless: true,
      // inside the container there is no user namespace for Chromium's own sandbox; the container is the sandbox
      args: ["--no-sandbox", "--disable-dev-shm-usage", "--disable-gpu"],
      ...(config.sandbox.egressProxy ? { proxy: { server: config.sandbox.egressProxy } } : {}),
    });
    b.on("disconnected", () => {
      launching = null;
    });
    return b;
  })().catch((e) => {
    launching = null;
    throw new DiscordMeError(`BitBull's own browser didn't start (${e instanceof Error ? e.message.split("\n")[0].slice(0, 160) : "error"}).`);
  });
  return launching;
}
/** Close the browser shortly after the last use: nothing stays signed in and online in the background. */
function later() {
  if (idle) clearTimeout(idle);
  idle = setTimeout(() => {
    if (signIn) return later();
    void launching?.then((b) => b.close()).catch(() => {});
    launching = null;
  }, 45_000);
  idle.unref?.();
}
const context = async (withSession: boolean): Promise<Context> =>
  (await browser()).newContext({ viewport: VIEW, locale: "en-GB", ...(withSession && stored() ? { storageState: JSON.parse(stored()) } : {}) });

// ---------- signing in (the owner): Discord's own page, shown in BitBull ----------

let signIn: { ctx: Context; page: Page; until: number; status: "open" | "done" | "failed"; error?: string } | null = null;
const base = () => originForTests || ORIGIN;
const signedIn = (url: string) => url.startsWith(`${base()}/channels`) || url.startsWith(`${base()}/app`);

async function endSignIn() {
  const s = signIn;
  signIn = null;
  await s?.ctx.close().catch(() => {});
  later();
}

export async function startDiscordSignIn(): Promise<void> {
  if (!vaultUnlocked()) throw new DiscordMeError("Unlock the vault first: the sign-in is kept there.");
  await endSignIn();
  const ctx = await context(false);
  const page = await ctx.newPage();
  signIn = { ctx, page, until: Date.now() + 10 * 60_000, status: "open" };
  try {
    await page.goto(`${base()}/login`, { waitUntil: "domcontentloaded", timeout: 30_000 });
  } catch (e) {
    await endSignIn();
    throw new DiscordMeError(`Discord's sign-in page didn't open (${e instanceof Error ? e.message.split("\n")[0].slice(0, 160) : "error"}). If you have just updated BitBull, run Deploy so its network rules allow Discord's web app.`);
  }
}

/** The sign-in page as a picture, and whether it has finished. When it has, the session goes to the vault and the page closes. */
export async function discordSignInView(): Promise<{ status: "none" | "open" | "done" | "failed"; image?: string; error?: string; width: number; height: number }> {
  const s = signIn;
  const size = { width: VIEW.width, height: VIEW.height };
  if (!s) return { status: "none", ...size };
  if (s.status !== "open") return { status: s.status, error: s.error, ...size };
  if (Date.now() > s.until) {
    await endSignIn();
    return { status: "failed", error: "The sign-in ran out of time. Start it again.", ...size };
  }
  try {
    if (signedIn(s.page.url())) {
      // let Discord finish writing its session before it is copied
      await s.page.waitForTimeout(2500);
      const state = await s.ctx.storageState();
      if (!vaultUnlocked()) throw new Error("The vault was locked before the sign-in could be saved.");
      vaultSet(VAULT_KEY, JSON.stringify(state));
      s.status = "done";
      record({ level: "warn", source: "discord", message: "Discord: signed in as you, in BitBull's own browser. Bots can read only the channels you list, and can't click, type or post. Discord's terms don't allow automating a personal account: this is at your own risk." });
      await endSignIn();
      return { status: "done", ...size };
    }
    const png = await s.page.screenshot({ type: "jpeg", quality: 70 });
    return { status: "open", image: png.toString("base64"), ...size };
  } catch (e) {
    await endSignIn();
    return { status: "failed", error: e instanceof Error ? e.message.split("\n")[0].slice(0, 200) : "The sign-in page closed.", ...size };
  }
}

/** The owner's own clicks and typing, on the sign-in page only (for a password, a code or a puzzle when the QR code isn't used). */
export async function discordSignInInput(input: { click?: { x: number; y: number }; text?: string; key?: string }): Promise<void> {
  const s = signIn;
  if (!s || s.status !== "open") throw new DiscordMeError("No Discord sign-in is open.");
  // only while it is still the sign-in: once signed in, nobody drives this browser
  let host = "";
  try {
    host = new URL(s.page.url()).hostname;
  } catch {
    /* about:blank */
  }
  if (signedIn(s.page.url()) || !(host === new URL(base()).hostname || host.endsWith(".hcaptcha.com") || host === "hcaptcha.com")) throw new DiscordMeError("The sign-in page is no longer showing.");
  if (input.click) {
    const x = Math.max(0, Math.min(VIEW.width, Number(input.click.x) || 0));
    const y = Math.max(0, Math.min(VIEW.height, Number(input.click.y) || 0));
    await s.page.mouse.click(x, y);
  } else if (typeof input.text === "string" && input.text.length <= 300) await s.page.keyboard.type(input.text, { delay: 15 });
  else if (input.key && ["Enter", "Tab", "Backspace", "Escape"].includes(input.key)) await s.page.keyboard.press(input.key);
}
export const cancelDiscordSignIn = () => endSignIn();

export function removeDiscordMe() {
  void endSignIn();
  if (vaultUnlocked()) vaultSet(VAULT_KEY, null);
  record({ level: "info", source: "discord", message: "Discord: BitBull's sign-in as you was removed. To end it at Discord too: Discord → User Settings → Devices." });
}

// ---------- reading one channel: open its address, copy out the messages shown, close ----------

export interface ReadMessage {
  id: string;
  when: string;
  who: string;
  text: string;
}

/**
 * Run in the page. Discord's message list: each message is a list item whose id ends in the
 * message's own id; the author, the time and the text each carry an id or a datetime.
 * A message that follows another by the same person shows no name, so the last one is carried down.
 */
const EXTRACT = `(() => {
  const out = [];
  let who = "";
  for (const li of document.querySelectorAll('li[id^="chat-messages-"]')) {
    const id = (li.id.match(/(\\d{15,22})$/) || [])[1] || "";
    const name = li.querySelector('[id^="message-username-"]');
    if (name && name.textContent) who = name.textContent.trim();
    const t = li.querySelector("time[datetime]");
    const body = li.querySelector('[id^="message-content-"]');
    const extra = [...li.querySelectorAll('[class*="embedDescription"], [class*="embedTitle"], [class*="embedFieldValue"]')].map((e) => e.innerText || "").join("\\n");
    const files = [...li.querySelectorAll('a[class*="fileNameLink"], a[class*="originalLink"]')].length;
    const text = [(body && body.innerText) || "", extra, files ? "[" + files + " attachment(s), not opened]" : ""].filter(Boolean).join("\\n").trim();
    if (id) out.push({ id, when: t ? t.getAttribute("datetime") : "", who, text });
  }
  const list = document.querySelector('[data-list-id="chat-messages"]');
  return { messages: out, raw: out.length ? "" : ((list && list.innerText) || "").slice(-6000), title: document.title };
})()`;

export function setDiscordMeOrigin(o: string | null) {
  originForTests = o ?? "";
}

export async function readChannelAsOwner(guildId: string, channelId: string): Promise<{ messages: ReadMessage[]; raw: string; title: string }> {
  if (!/^\d{15,22}$/.test(guildId) || !/^\d{15,22}$/.test(channelId)) throw new DiscordMeError("That isn't a channel address.");
  if (!vaultUnlocked()) throw new DiscordMeError("Discord is locked: the sign-in is in BitBull's vault, which locks when BitBull restarts. The owner unlocks it from BitBull's page.");
  if (!discordMeConnected() && !originForTests) throw new DiscordMeError("Discord isn't signed in as the owner. The owner signs in under Settings → Integrations → Discord watching.");
  const ctx = await context(true);
  try {
    const page = await ctx.newPage();
    // a bot can make BitBull open this one address and nothing else: both ids are digits, the host is fixed
    await page.goto(`${base()}/channels/${guildId}/${channelId}`, { waitUntil: "domcontentloaded", timeout: 30_000 });
    if (/\/login(\?|$)/.test(page.url())) {
      throw new DiscordMeError("Discord has signed BitBull out. The owner signs in again under Settings → Integrations → Discord watching.");
    }
    await page.waitForSelector('li[id^="chat-messages-"], [data-list-id="chat-messages"]', { timeout: 25_000 }).catch(() => {});
    await page.waitForTimeout(1200);
    if (/\/login(\?|$)/.test(page.url())) throw new DiscordMeError("Discord has signed BitBull out. The owner signs in again under Settings → Integrations → Discord watching.");
    const r = (await page.evaluate(EXTRACT)) as { messages: ReadMessage[]; raw: string; title: string };
    const clean = (s: unknown, max: number) => (typeof s === "string" ? s.replace(/\0/g, "").slice(0, max) : "");
    return {
      messages: (Array.isArray(r.messages) ? r.messages : []).slice(-80).map((m) => ({ id: /^\d{15,22}$/.test(String(m.id)) ? String(m.id) : "", when: clean(m.when, 40), who: clean(m.who, 80).replace(/\s+/g, " "), text: clean(m.text, 4000) })).filter((m) => m.id),
      raw: clean(r.raw, 6000),
      title: clean(r.title, 200).replace(/\s+/g, " "),
    };
  } catch (e) {
    if (e instanceof DiscordMeError) throw e;
    throw new DiscordMeError(`BitBull's browser couldn't read that channel (${e instanceof Error ? e.message.split("\n")[0].slice(0, 160) : "error"}).`);
  } finally {
    await ctx.close().catch(() => {});
    later();
  }
}

export const discordMeState = () => ({ connected: discordMeConnected(), signingIn: !!signIn && signIn.status === "open" });
