/**
 * White-labelling.
 *
 * The UI never hard-codes a colour, a name or a logo: it reads them from here. The server
 * serves `<DATA_DIR>/brand.json` at /api/brand, so an operator can rename and re-skin the
 * product by dropping in a file and reloading the page — no rebuild, no deploy.
 *
 * Overrides are applied as CSS custom properties, which is why values are validated again
 * on this side: whatever arrives, it cannot escape its declaration.
 *
 * See docs/BRANDING.md.
 */

/** The tokens a brand may override, as declared in index.css. Keep the two in step. */
export const BRAND_TOKENS = [
  'bg', 'bg-tint-1', 'bg-tint-2', 'panel', 'panel-2', 'code-bg',
  'text', 'text-2', 'muted', 'line', 'line-2', 'hover',
  'accent', 'accent-2', 'accent-soft', 'accent-text', 'accent-ink', 'user', 'user-text',
  'side', 'side-2', 'side-text', 'side-text-2', 'side-muted', 'side-line', 'side-hover', 'side-accent', 'side-accent-text', 'side-accent-ink',
  'ok', 'bad', 'warn',
  'radius', 'radius-sm', 'radius-lg', 'shadow', 'shadow-lg',
  'font', 'display', 'serif', 'mono',
] as const
export type BrandToken = (typeof BRAND_TOKENS)[number]

export interface Brand {
  name: string
  tagline: string
  /** Filename inside <DATA_DIR>/brand/; resolved to /api/brand/asset/<file> */
  logo: string | null
  logoDark: string | null
  icon: string | null
  mark: string
  tokens: { light: Partial<Record<BrandToken, string>>; dark: Partial<Record<BrandToken, string>> }
  /** Background, sidebar and accents picked in Settings → Appearance (#rrggbb); the rest is derived below */
  scheme: Scheme
}

/** accent: the colour of buttons, links and highlights; accent2: the second colour (the sidebar's button, gradients) */
export type SchemePart = { bg?: string; side?: string; accent?: string; accent2?: string }
export type Scheme = { light: SchemePart; dark: SchemePart }

export const defaultBrand: Brand = {
  name: 'BitBull',
  tagline: 'The Bittensor Builder',
  logo: null,
  logoDark: null,
  icon: null,
  mark: '',
  tokens: { light: {}, dark: {} },
  scheme: { light: {}, dark: {} },
}

let current: Brand = defaultBrand
export const getBrand = () => current
export const assetUrl = (file: string | null) => (file ? `/api/brand/asset/${encodeURIComponent(file)}` : null)

const safe = (v: unknown) => {
  const s = typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120) : ''
  if (!s || /[;{}<>\\]/.test(s) || /url\s*\(|@import|expression\s*\(|javascript:/i.test(s)) return null
  return s
}

const declarations = (tokens: Partial<Record<BrandToken, string>>) =>
  BRAND_TOKENS.map((t) => {
    const v = safe(tokens[t])
    return v ? `  --${t}: ${v};` : ''
  })
    .filter(Boolean)
    .join('\n')

/* ---------------- colour schemes ---------------- */

const HEX = /^#[0-9a-f]{6}$/i
const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const toHex = (c: number[]) => '#' + c.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('')
/** a mixed t of the way towards b */
const mix = (a: string, b: string, t: number) => toHex(rgb(a).map((v, i) => v + (rgb(b)[i] - v) * t))
const luminance = (hex: string) => {
  const [r, g, b] = rgb(hex).map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** Whether light text reads better than dark text on this colour (WCAG contrast). */
export const wantsLightText = (hex: string) => 1.05 / (luminance(hex) + 0.05) >= (luminance(hex) + 0.05) / 0.05

/**
 * One picked background becomes the whole main-area palette: panels, lines and ink are worked out
 * from it, light ink on a dark colour and dark ink on a light one, whichever theme it is set for.
 */
/** A grey (or any ink) nudged towards black or white until it reads on every surface given. */
function inkFor(ink: string, surfaces: string[], min = 4.5): string {
  const towards = wantsLightText(surfaces[0]) ? '#ffffff' : '#000000'
  let out = ink
  for (let t = 0.05; t <= 0.9 && surfaces.some((sf) => contrastOf(out, sf) < min); t += 0.05) out = mix(ink, towards, t)
  return out
}
const contrastOf = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}

function bgTokens(bg: string, cool = false): Partial<Record<BrandToken, string>> {
  // With an accent picked the ink is a neutral grey; without one it stays the classic warm ink.
  const ink = cool
    ? wantsLightText(bg)
      ? { text: '#f1f3f7', 'text-2': '#cdd2dc', muted: '#8b92a0', 'user-text': '#f1f3f7' }
      : { text: '#171a21', 'text-2': '#3f4551', muted: '#6c7380', 'user-text': '#171a21' }
    : {}
  const t = { ...bgBase(bg), ...ink }
  // the quiet text still has to be read: on the page and on the panels that sit on it
  const on = [bg, t.panel!, t['panel-2']!]
  return { ...t, muted: inkFor(t.muted!, on), 'text-2': inkFor(t['text-2']!, on, 7) }
}
function bgBase(bg: string): Partial<Record<BrandToken, string>> {
  if (wantsLightText(bg))
    return {
      bg,
      panel: mix(bg, '#ffffff', 0.05),
      'panel-2': mix(bg, '#ffffff', 0.08),
      'code-bg': mix(bg, '#000000', 0.18),
      line: mix(bg, '#ffffff', 0.11),
      'line-2': mix(bg, '#ffffff', 0.17),
      hover: 'rgb(255 255 255 / 0.055)',
      text: '#f2efe6',
      'text-2': '#d2cec2',
      muted: '#918d81',
      user: mix(bg, '#ffffff', 0.1),
      'user-text': '#f2efe6',
    }
  return {
    bg,
    panel: mix(bg, '#ffffff', 0.75),
    'panel-2': mix(bg, '#ffffff', 0.45),
    'code-bg': mix(bg, '#000000', 0.04),
    line: mix(bg, '#000000', 0.08),
    'line-2': mix(bg, '#000000', 0.13),
    hover: 'rgb(0 0 0 / 0.05)',
    text: '#1b1a16',
    'text-2': '#45423a',
    muted: '#706c62',
    user: mix(bg, '#1c7ed6', 0.08),
    'user-text': '#16243a',
  }
}

/** The sidebar from one colour: its raised surface, text and accent chosen to read on it. */
function sideTokens(side: string, cool = false): Partial<Record<BrandToken, string>> {
  const light = wantsLightText(side)
  const ink = cool
    ? light
      ? { 'side-text': '#f1f3f7', 'side-text-2': '#c9cfda', 'side-muted': '#8b92a0' }
      : { 'side-text': '#171a21', 'side-text-2': '#3f4551', 'side-muted': '#667080' }
    : {}
  const t = { ...sideBase(side), ...ink }
  const on = [side, t['side-2']!]
  return { ...t, 'side-muted': inkFor(t['side-muted']!, on), 'side-text-2': inkFor(t['side-text-2']!, on, 7), 'side-accent-ink': readableOn(t['side-accent']!, side) }
}
function sideBase(side: string): Partial<Record<BrandToken, string>> {
  const light = wantsLightText(side)
  return {
    side,
    'side-2': mix(side, light ? '#ffffff' : '#000000', 0.07),
    'side-text': light ? '#f3efe2' : '#1b1a16',
    'side-text-2': light ? '#cdc8b8' : '#45423a',
    'side-muted': light ? '#928d7c' : '#78746a',
    'side-line': light ? 'rgb(255 255 255 / 0.08)' : 'rgb(0 0 0 / 0.09)',
    'side-hover': light ? 'rgb(255 255 255 / 0.06)' : 'rgb(0 0 0 / 0.05)',
    'side-accent': light ? '#f3c249' : '#1971c2',
    'side-accent-text': light ? '#15150f' : '#ffffff',
  }
}

const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x)
  return (hi + 0.05) / (lo + 0.05)
}
/**
 * A picked colour made readable on a surface: used as it is when it already stands out (a pastel on
 * a dark surface), otherwise deepened (on a light surface) or lifted (on a dark one) until it does.
 * The accent is both a button's fill and a link's ink, so it has to read as text.
 */
export function readableOn(colour: string, surface: string, min = 4.5): string {
  if (contrast(colour, surface) >= min) return colour
  // Same hue, a step darker (or lighter) at a time. Mixing with black instead turns a pastel muddy:
  // a rose goes brown. Saturation is held a little under full so the result stays soft.
  const [h, s, l] = toHsl(colour)
  const up = wantsLightText(surface)
  let out = colour
  for (let step = 1; step <= 40 && contrast(out, surface) < min; step++) out = fromHsl(h, Math.min(s, 0.72), up ? Math.min(0.97, l + step * 0.02) : Math.max(0.05, l - step * 0.02))
  return out
}
function toHsl(hex: string): [number, number, number] {
  const [r, g, b] = rgb(hex).map((v) => v / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const l = (max + min) / 2
  const d = max - min
  if (!d) return [0, 0, l]
  const s = d / (1 - Math.abs(2 * l - 1))
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4
  return [h * 60, s, l]
}
function fromHsl(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1))
  const m = l - c / 2
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x]
  return toHex([r, g, b].map((v) => (v + m) * 255))
}
const alpha = (hex: string, a: number) => `rgb(${rgb(hex).join(' ')} / ${a})`
const WHITE = '#ffffff'
const DARK_INK = '#141821'

/**
 * A picked colour as something to write on (a button, a tag). Blues, reds, greens and purples are
 * deepened until white writing reads on them; dark writing on a mid red or blue is hard to read
 * even where the numbers pass. Yellows and ambers can't carry white without turning brown, so they
 * stay light and take dark writing.
 */
export function fillFor(colour: string): { fill: string; ink: string } {
  const [h, s, l] = toHsl(colour)
  if (s > 0.15 && h >= 35 && h <= 75) {
    let fill = colour
    for (let step = 1; step <= 30 && contrast(fill, DARK_INK) < 7; step++) fill = fromHsl(h, s, Math.min(0.95, l + step * 0.02))
    return { fill, ink: DARK_INK }
  }
  let fill = colour
  for (let step = 1; step <= 45 && contrast(fill, WHITE) < 4.6; step++) fill = fromHsl(h, Math.min(s, 0.74), Math.max(0.05, l - step * 0.015))
  return { fill, ink: WHITE }
}

/** Built-in surfaces, for when an accent is picked without a background or sidebar of its own. */
const BASE = { light: { bg: '#faf7ef', side: '#16150f' }, dark: { bg: '#0d0d0b', side: '#0a0a09' } } as const

/**
 * The accent colours' share of the palette. An accent does two jobs that want different colours:
 * something to write on (accent + accent-text, from fillFor) and something to write with, on the
 * page itself (accent-ink: the picked colour, deepened or lifted until it reads there).
 */
function accentTokens(part: SchemePart, mode: 'light' | 'dark'): Partial<Record<BrandToken, string>> {
  const ok = (v?: string): v is string => !!v && HEX.test(v)
  if (!ok(part.accent) && !ok(part.accent2)) return {}
  const bg = ok(part.bg) ? part.bg : BASE[mode].bg
  const side = ok(part.side) ? part.side : BASE[mode].side
  const out: Partial<Record<BrandToken, string>> = {}
  if (ok(part.accent)) {
    const f = fillFor(part.accent)
    out.accent = f.fill
    out['accent-text'] = f.ink
    out['accent-ink'] = readableOn(part.accent, bg)
    out['accent-soft'] = alpha(part.accent, wantsLightText(bg) ? 0.16 : 0.22)
    out['bg-tint-1'] = alpha(part.accent, wantsLightText(bg) ? 0.08 : 0.16)
    // your own messages: a tint of the accent, with the writing that reads on that tint
    const user = mix(bg, part.accent, wantsLightText(bg) ? 0.16 : 0.3)
    out.user = user
    out['user-text'] = wantsLightText(user) ? '#f1f3f7' : '#171a21'
  }
  const second = ok(part.accent2) ? part.accent2 : part.accent
  if (ok(second)) {
    out['accent-2'] = readableOn(second, bg, 3)
    out['bg-tint-2'] = alpha(second, wantsLightText(bg) ? 0.06 : 0.14)
    // the sidebar's own accent: its button and tags to write on, its links to write with
    const f = fillFor(second)
    out['side-accent'] = f.fill
    out['side-accent-text'] = f.ink
    out['side-accent-ink'] = readableOn(second, side)
  }
  return out
}

export function schemeTokens(part: SchemePart, mode: 'light' | 'dark' = 'light'): Partial<Record<BrandToken, string>> {
  // neutral ink with a picked accent, unless the background itself is a warm paper (Classic keeps its warm ink)
  const warm = (hex?: string) => !!hex && HEX.test(hex) && rgb(hex)[0] - rgb(hex)[2] >= 2 && Math.abs(rgb(hex)[0] - rgb(hex)[1]) <= 4
  const cool = !!(part.accent && HEX.test(part.accent)) && !warm(part.bg)
  return {
    ...(part.bg && HEX.test(part.bg) ? bgTokens(part.bg, cool) : {}),
    ...(part.side && HEX.test(part.side) ? sideTokens(part.side, cool) : {}),
    ...accentTokens(part, mode),
  }
}

/** Ready-made schemes for Settings → Appearance. Classic is the built-in palette. */
export const PRESETS: { id: string; name: string; scheme: Scheme }[] = [
  // Pastel primaries: blue, red and yellow, soft. Neutral ink, no brown.
  {
    id: 'primaries',
    name: 'Pastel Primaries',
    scheme: { light: { bg: '#f8fafd', side: '#dfeaff', accent: '#8db8ff', accent2: '#ff9a9a' }, dark: { bg: '#10131a', side: '#161b26', accent: '#9cc2ff', accent2: '#ffe08a' } },
  },
  { id: 'sky', name: 'Pastel Sky', scheme: { light: { bg: '#f6f9ff', side: '#dbe8ff', accent: '#8db8ff', accent2: '#8db8ff' }, dark: { bg: '#0f131b', side: '#151b27', accent: '#9cc2ff', accent2: '#9cc2ff' } } },
  { id: 'rose', name: 'Pastel Rose', scheme: { light: { bg: '#fff8f8', side: '#ffe1e1', accent: '#ff9a9a', accent2: '#ff9a9a' }, dark: { bg: '#161214', side: '#1f181b', accent: '#ffa8a8', accent2: '#ffa8a8' } } },
  { id: 'sun', name: 'Pastel Sun', scheme: { light: { bg: '#fbfcff', side: '#fff3b3', accent: '#8db8ff', accent2: '#ff9a9a' }, dark: { bg: '#121318', side: '#191a20', accent: '#ffe38a', accent2: '#ffe38a' } } },
  // the original gold-and-paper look, spelled out so it can be chosen now that it isn't what an unset scheme means
  { id: 'classic', name: 'Classic', scheme: { light: { bg: '#faf7ef', side: '#16150f', accent: '#1c7ed6', accent2: '#e8a92c' }, dark: { bg: '#0d0d0b', side: '#0a0a09', accent: '#f3c249', accent2: '#f3c249' } } },
  { id: 'bulldog', name: 'Bulldog', scheme: { light: { bg: '#f4f4f2', side: '#3a3a3c' }, dark: { bg: '#111113', side: '#1c1c1f' } } },
  { id: 'slate', name: 'Slate', scheme: { light: { bg: '#f3f5f8', side: '#1e293b' }, dark: { bg: '#0b1120', side: '#111827' } } },
  { id: 'ocean', name: 'Ocean', scheme: { light: { bg: '#f1f7fb', side: '#0f3554' }, dark: { bg: '#07121c', side: '#0a1b2b' } } },
  { id: 'forest', name: 'Forest', scheme: { light: { bg: '#f3f6f1', side: '#1f3a2b' }, dark: { bg: '#0c120e', side: '#0f1d15' } } },
  { id: 'bordeaux', name: 'Bordeaux', scheme: { light: { bg: '#faf5f3', side: '#3b1420' }, dark: { bg: '#120a0c', side: '#1c0c12' } } },
  { id: 'paper', name: 'Paper', scheme: { light: { bg: '#ffffff', side: '#f1ede3' }, dark: { bg: '#121212', side: '#1d1d1b' } } },
]

/** What BitBull looks like until a scheme is picked: the first preset. */
export const DEFAULT_SCHEME: Scheme = PRESETS[0].scheme
const unset = (s?: Scheme) => !s || (!Object.keys(s.light ?? {}).length && !Object.keys(s.dark ?? {}).length)

/**
 * Write the overrides into a single <style> element. The dark set is applied in both the
 * places index.css declares it: under the media query and under the explicit toggle.
 */
export function applyBrand(brand: Brand) {
  current = brand
  const scheme = unset(brand.scheme) ? DEFAULT_SCHEME : brand.scheme
  // picked colours win over brand.json's own tokens: they are the more recent, deliberate choice
  const light = declarations({ ...brand.tokens.light, ...schemeTokens(scheme.light ?? {}, 'light') })
  const dark = declarations({ ...brand.tokens.dark, ...schemeTokens(scheme.dark ?? {}, 'dark') })
  const css = [
    light && `:root {\n${light}\n}`,
    dark && `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme='light']) {\n${dark}\n  }\n}`,
    dark && `:root[data-theme='dark'] {\n${dark}\n}`,
  ]
    .filter(Boolean)
    .join('\n')

  let el = document.getElementById('brand-tokens')
  if (!el) {
    el = document.createElement('style')
    el.id = 'brand-tokens'
    document.head.appendChild(el)
  }
  el.textContent = css

  document.title = brand.name
  const icon = assetUrl(brand.icon ?? brand.logo)
  if (icon) {
    let link = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!link) {
      link = document.createElement('link')
      link.rel = 'icon'
      document.head.appendChild(link)
    }
    link.href = icon
  }
}

/** Fetch the operator's brand once at start-up. Any failure leaves the defaults in place. */
export async function loadBrand(): Promise<Brand> {
  try {
    const res = await fetch('/api/brand')
    if (!res.ok) return current
    const raw = (await res.json()) as Partial<Brand>
    applyBrand({
      ...defaultBrand,
      ...raw,
      tokens: { light: raw.tokens?.light ?? {}, dark: raw.tokens?.dark ?? {} },
      scheme: { light: raw.scheme?.light ?? {}, dark: raw.scheme?.dark ?? {} },
    })
  } catch {
    /* offline or an older server: the built-in brand is already applied */
  }
  return current
}

// the default look from the first paint, before /api/brand has answered
if (typeof document !== 'undefined') applyBrand(defaultBrand)
