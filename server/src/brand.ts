/**
 * White-labelling: name, logos and colours, read from `<DATA_DIR>/brand.json` and served
 * to every client. Nothing here needs a rebuild or a deploy — drop in a file and reload.
 *
 * The values end up as CSS custom properties in the browser, so they are validated hard:
 * a token name must be one we know, and a value may not contain the characters that would
 * let it escape its declaration. Assets may only be image files inside `<DATA_DIR>/brand/`.
 */
import { existsSync, lstatSync, readFileSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import path from "node:path";
import { config } from "./config.js";
import { record } from "./activity.js";

/** Tokens a brand may override, matching the ones declared in web/src/index.css. */
export const BRAND_TOKENS = [
  "bg", "bg-tint-1", "bg-tint-2", "panel", "panel-2", "code-bg",
  "text", "text-2", "muted", "line", "line-2", "hover",
  "accent", "accent-2", "accent-soft", "accent-text", "accent-ink", "user", "user-text",
  "side", "side-2", "side-text", "side-text-2", "side-muted", "side-line", "side-hover", "side-accent", "side-accent-text", "side-accent-ink",
  "ok", "bad", "warn",
  "radius", "radius-sm", "radius-lg", "shadow", "shadow-lg",
  "font", "display", "serif", "mono",
] as const;
export type BrandToken = (typeof BRAND_TOKENS)[number];

export interface Brand {
  name: string;
  tagline: string;
  /** Filenames inside <DATA_DIR>/brand/, served from /api/brand/asset/<file> */
  logo: string | null;
  logoDark: string | null;
  icon: string | null;
  /** 1–3 characters drawn when there is no logo image */
  mark: string;
  tokens: { light: Partial<Record<BrandToken, string>>; dark: Partial<Record<BrandToken, string>> };
  /** Colours picked in Settings → Appearance; the browser derives the full palette from them. */
  scheme: Scheme;
}

/** Background and sidebar colour per theme, as #rrggbb. Anything else is dropped. */
export type SchemePart = { bg?: string; side?: string; accent?: string; accent2?: string };
export type Scheme = { light: SchemePart; dark: SchemePart };

export const defaultBrand: Brand = {
  name: "BitBull",
  tagline: "The Bittensor Builder",
  logo: null,
  logoDark: null,
  icon: null,
  mark: "",
  tokens: { light: {}, dark: {} },
  scheme: { light: {}, dark: {} },
};

const ASSET_EXT = new Set([".svg", ".png", ".jpg", ".jpeg", ".webp", ".ico"]);
const brandDir = () => path.join(config.dataDir, "brand");
const brandFile = () => path.join(config.dataDir, "brand.json");

const clean = (v: unknown, max: number) =>
  typeof v === "string" ? v.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, max) : "";

/**
 * A CSS value that cannot break out of `--token: <value>;`. Semicolons and braces would
 * end the declaration or the rule; url() and @import would let a brand file fetch things.
 */
function safeValue(v: unknown): string | null {
  const s = clean(v, 120);
  if (!s) return null;
  if (/[;{}<>\\]/.test(s)) return null;
  if (/url\s*\(|@import|expression\s*\(|javascript:/i.test(s)) return null;
  return s;
}

/**
 * A bare image filename inside the brand folder: no paths, no traversal, no surprises.
 *
 * The name having no separators is not enough. /api/brand/* is UNAUTHENTICATED (the login screen
 * needs it) and the agent shares the server's uid (GAPS #11), so it can drop a symlink into the
 * brand folder — `leak.png -> /data/agent.db` — and any caller on 127.0.0.1 could then fetch it
 * with no token at all. The file itself must therefore be a real file, inside the real brand
 * folder, reached without following a link out. (2026-11 swarm, gemini-3.8-flash.)
 */
function safeAsset(v: unknown): string | null {
  const s = clean(v, 80);
  if (!s || s.includes("/") || s.includes("\\") || s.startsWith(".")) return null;
  if (!ASSET_EXT.has(path.extname(s).toLowerCase())) return null;
  const dir = brandDir();
  const full = path.join(dir, s);
  try {
    if (!lstatSync(full).isFile()) return null; // a symlink is not a file: refused before it is followed
    const realRoot = realpathSync(dir);
    const real = realpathSync(full);
    if (path.dirname(real) !== realRoot) return null;
  } catch {
    return null; // missing, unreadable, or a broken link
  }
  return s;
}

function tokensOf(raw: unknown): Partial<Record<BrandToken, string>> {
  const out: Partial<Record<BrandToken, string>> = {};
  if (!raw || typeof raw !== "object") return out;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.replace(/^--/, "") as BrandToken;
    if (!(BRAND_TOKENS as readonly string[]).includes(key)) continue;
    const value = safeValue(v);
    if (value) out[key] = value;
  }
  return out;
}

const HEX = /^#[0-9a-f]{6}$/i;
function schemePart(raw: unknown): SchemePart {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const out: SchemePart = {};
  for (const k of ["bg", "side", "accent", "accent2"] as const) if (typeof r[k] === "string" && HEX.test(r[k] as string)) out[k] = (r[k] as string).toLowerCase();
  return out;
}
export function parseScheme(raw: unknown): Scheme {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  return { light: schemePart(r.light), dark: schemePart(r.dark) };
}

export function parseBrand(raw: unknown): Brand {
  const r = (raw ?? {}) as Record<string, unknown>;
  const t = (r.tokens ?? {}) as Record<string, unknown>;
  return {
    name: clean(r.name, 60) || defaultBrand.name,
    tagline: clean(r.tagline, 120) || (r.tagline === "" ? "" : defaultBrand.tagline),
    logo: safeAsset(r.logo),
    logoDark: safeAsset(r.logoDark),
    icon: safeAsset(r.icon),
    mark: clean(r.mark, 3) || defaultBrand.mark,
    tokens: { light: tokensOf(t.light), dark: tokensOf(t.dark) },
    scheme: parseScheme(r.scheme),
  };
}

let cached: { brand: Brand; mtime: number } | null = null;

/** The active brand. Re-read whenever brand.json changes; falls back to the default. */
export function brand(): Brand {
  const file = brandFile();
  try {
    if (!existsSync(file)) {
      cached = null;
      return defaultBrand;
    }
    const mtime = statSync(file).mtimeMs;
    if (cached && cached.mtime === mtime) return cached.brand;
    const parsed = parseBrand(JSON.parse(readFileSync(file, "utf8")));
    cached = { brand: parsed, mtime };
    return parsed;
  } catch (e) {
    record({ level: "warn", source: "config", message: `brand.json could not be read: ${e instanceof Error ? e.message : String(e)}` });
    return cached?.brand ?? defaultBrand;
  }
}

/**
 * Save the colour scheme from Settings → Appearance into brand.json, keeping everything else in
 * the file as it is. An empty scheme removes the key. The file sits in the agent-writable data
 * folder, so it is never followed if it is a link (the new file replaces the link itself), and a
 * file that isn't valid JSON is left alone rather than overwritten.
 */
export function saveScheme(raw: unknown): Brand {
  const scheme = parseScheme(raw);
  const file = brandFile();
  let current: Record<string, unknown> = {};
  if (existsSync(file)) {
    if (!lstatSync(file).isFile()) throw new Error("brand.json is not a plain file; not touching it");
    try {
      const parsed = JSON.parse(readFileSync(file, "utf8"));
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) current = parsed as Record<string, unknown>;
      else throw new Error("not an object");
    } catch {
      throw new Error("brand.json isn't valid JSON; fix or remove it before changing colours here");
    }
  }
  const empty = !Object.keys(scheme.light).length && !Object.keys(scheme.dark).length;
  if (empty) delete current.scheme;
  else current.scheme = scheme;
  const tmp = `${file}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify(current, null, 2) + "\n");
  renameSync(tmp, file);
  cached = null;
  record({ level: "info", source: "config", message: empty ? "Colour scheme reset to the default" : "Colour scheme changed in Settings → Appearance" });
  return brand();
}

/** Absolute path of a brand asset, or null if it isn't one we are willing to serve. */
export function brandAsset(name: string): string | null {
  const safe = safeAsset(name);
  return safe ? path.join(brandDir(), safe) : null;
}
