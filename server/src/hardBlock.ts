/**
 * The hard block: places no agent may reach from this machine, whatever anyone approves.
 *
 * The owner trades on the PC BitBull runs on. Agents already can't see the Windows desktop,
 * Chrome, its extensions or any app (they run in the sandbox and have no tool that looks out of
 * it). This closes the other road: the network. A wallet, a broker, a bank or a payment service
 * is never opened by an agent, and the usual way round a refusal (the agent asks, the owner
 * clicks Allow) does not exist for them: the request is refused before a card is raised, an
 * approval for one is refused, and the proxy's question is answered "no".
 *
 * Exchanges are deliberately NOT on this list (the owner's choice, 2026-12-08): research bots
 * read public market data from them. They stay behind the ordinary allowlist and approval card,
 * and no agent is ever given a login, an API key or a wallet for one.
 *
 * In git, reviewed, outside the agent's reach: the data folder can't add to or take from it.
 * A test checks that nothing here is on egress/allowlist.txt, which squid would allow without
 * asking.
 */
export type HardCategory = "wallets" | "brokers" | "banks";

export const HARD_BLOCK: Record<HardCategory, { label: string; why: string; domains: string[] }> = {
  wallets: {
    label: "Wallets and signing services",
    why: "nothing an agent does may ask a wallet to sign",
    domains: [
      "metamask.io", "metamask.app.link", "phantom.app", "phantom.com", "talisman.xyz", "subwallet.app", "novawallet.io", "polkadot.js.org",
      "ledger.com", "trezor.io", "walletconnect.com", "walletconnect.org", "reown.com", "web3modal.org", "rabby.io", "trustwallet.com", "exodus.com",
      "electrum.org", "safe.global", "gnosis-safe.io", "keplr.app", "backpack.app", "solflare.com", "coinbase-wallet.com", "wallet.coinbase.com",
      "argent.xyz", "zerion.io", "rainbow.me", "tonkeeper.com",
    ],
  },
  brokers: {
    label: "Brokers and trading platforms",
    why: "no agent places, changes or sees a trade",
    domains: [
      "interactivebrokers.com", "interactivebrokers.co.uk", "ibkr.com", "trading212.com", "ig.com", "etoro.com", "plus500.com", "cmcmarkets.com",
      "saxotrader.com", "home.saxo", "degiro.co.uk", "degiro.com", "hl.co.uk", "ajbell.co.uk", "freetrade.io", "robinhood.com", "webull.com",
      "schwab.com", "thinkorswim.com", "tdameritrade.com", "fidelity.com", "etrade.com", "tastytrade.com", "tradestation.com", "ninjatrader.com",
      "metatrader4.com", "metatrader5.com", "mql5.com", "metaquotes.net", "ctrader.com", "oanda.com", "pepperstone.com", "icmarkets.com",
      "spreadex.com", "capital.com", "xtb.com", "city-index.co.uk", "forex.com", "alpaca.markets", "tradier.com", "moomoo.com", "vanguardinvestor.co.uk",
    ],
  },
  banks: {
    label: "Banks and payment services",
    why: "no agent moves or sees money",
    domains: [
      "paypal.com", "wise.com", "transferwise.com", "revolut.com", "monzo.com", "starlingbank.com", "barclays.co.uk", "barclaycard.co.uk", "hsbc.co.uk",
      "hsbc.com", "lloydsbank.com", "lloydsbank.co.uk", "halifax.co.uk", "halifax-online.co.uk", "bankofscotland.co.uk", "natwest.com", "rbs.co.uk",
      "santander.co.uk", "nationwide.co.uk", "tsb.co.uk", "firstdirect.com", "metrobankonline.co.uk", "co-operativebank.co.uk", "virginmoney.com",
      "chase.co.uk", "chase.com", "americanexpress.com", "tide.co", "dashboard.stripe.com", "squareup.com", "gocardless.com", "klarna.com",
      "skrill.com", "neteller.com", "payoneer.com", "moonpay.com", "ramp.network", "transak.com", "banxa.com", "mercuryo.io", "simplex.com",
    ],
  },
};

const norm = (h: string) => h.trim().toLowerCase().replace(/\.+$/, "");
/** Entries are domains: each one and every subdomain of it. */
const ENTRIES: Array<{ domain: string; category: HardCategory }> = (Object.keys(HARD_BLOCK) as HardCategory[]).flatMap((category) =>
  HARD_BLOCK[category].domains.map((d) => ({ domain: norm(d), category })),
);

/** The category that blocks this host, or null. A host matches a domain and all of its subdomains. */
export function hardBlocked(host: string): HardCategory | null {
  const h = norm(host);
  if (!h) return null;
  return ENTRIES.find((e) => h === e.domain || h.endsWith(`.${e.domain}`))?.category ?? null;
}

/** Why, in a sentence the agent can pass on and the owner can read. */
export function hardBlockText(host: string): string | null {
  const c = hardBlocked(host);
  if (!c) return null;
  return `${norm(host)} is on BitBull's hard block (${HARD_BLOCK[c].label.toLowerCase()}): ${HARD_BLOCK[c].why}. It can't be opened or approved from here, by anyone. Don't look for another route to it; tell the user what you can't do.`;
}

/** For Settings → Network: what is blocked for good, by category. */
export const hardBlockList = () => (Object.keys(HARD_BLOCK) as HardCategory[]).map((id) => ({ id, label: HARD_BLOCK[id].label, why: HARD_BLOCK[id].why, count: HARD_BLOCK[id].domains.length, domains: HARD_BLOCK[id].domains }));
