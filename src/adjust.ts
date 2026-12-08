// Photo adjustments before the paint guide: light, color and detail sliders, themes, area brushes, and fitting colors
// to what the paints can reach. Non-destructive: an edit is numbers and vector strokes, re-applied to the original photo.
import { hexToRgb, isHex, rgbToLab, type RGB } from './pipeline/color.ts'
import { mixCandidates } from './pipeline/mix.ts'
import type { Paint } from './pipeline/palettes.ts'

export type AdjKey = 'exposure' | 'brilliance' | 'highlights' | 'shadows' | 'contrast' | 'brightness' | 'blackPoint'
  | 'saturation' | 'vibrance' | 'warmth' | 'tint' | 'hue' | 'definition'
/** Each -100..100; 0 leaves the photo as it is. */
export type Adjustments = Record<AdjKey, number>

export const SLIDERS: { key: AdjKey; label: string; group: 'Light' | 'Color' | 'Detail'; hint: string }[] = [
  { key: 'exposure', label: 'Exposure', group: 'Light', hint: 'Lighter or darker overall, like more or less light when the photo was taken' },
  { key: 'brilliance', label: 'Brilliance', group: 'Light', hint: 'Opens up shadows and holds back highlights' },
  { key: 'highlights', label: 'Highlights', group: 'Light', hint: 'The light areas only' },
  { key: 'shadows', label: 'Shadows', group: 'Light', hint: 'The dark areas only' },
  { key: 'contrast', label: 'Contrast', group: 'Light', hint: 'More or less difference between light and dark' },
  { key: 'brightness', label: 'Brightness', group: 'Light', hint: 'The middle tones, leaving black and white' },
  { key: 'blackPoint', label: 'Black point', group: 'Light', hint: 'Right: deeper blacks. Left: faded, matte blacks' },
  { key: 'saturation', label: 'Saturation', group: 'Color', hint: 'Stronger or weaker color everywhere' },
  { key: 'vibrance', label: 'Vibrance', group: 'Color', hint: 'Boosts muted colors, leaves strong ones' },
  { key: 'warmth', label: 'Warmth', group: 'Color', hint: 'Bluer or more yellow' },
  { key: 'tint', label: 'Tint', group: 'Color', hint: 'Greener or more magenta' },
  { key: 'hue', label: 'Hue', group: 'Color', hint: 'Turns every color around the color wheel: at the ends, colors become their opposites' },
  { key: 'definition', label: 'Definition', group: 'Detail', hint: 'Contrast between neighboring areas: crisper shapes without harsher light' },
]

export const ZERO = Object.fromEntries(SLIDERS.map((s) => [s.key, 0])) as Adjustments

export interface Theme {
  id: string
  name: string
  adj: Partial<Adjustments> // starting slider values
  duo?: [string, string] // two-color tone: dark and light color
  tones?: number // fewer tones: light levels kept
  split?: { shadow: RGB; highlight: RGB } // color added to shadows and highlights, 0..1 units
}

export const THEMES: Theme[] = [
  { id: 'polaroid', name: 'Polaroid', adj: { exposure: 5, contrast: -20, blackPoint: -30, saturation: -15, warmth: 15 }, split: { shadow: [0, 0.05, 0.07], highlight: [0.06, 0.04, 0] } },
  { id: 'warm', name: 'Warm film', adj: { warmth: 30, contrast: 10, saturation: 10, blackPoint: -12 }, split: { shadow: [0.03, 0.01, 0], highlight: [0.05, 0.03, -0.02] } },
  { id: 'cool', name: 'Cool morning', adj: { warmth: -30, tint: -5, exposure: 10, contrast: -10, saturation: -10 } },
  { id: 'vivid', name: 'Vivid', adj: { saturation: 25, vibrance: 35, contrast: 20, definition: 20 } },
  { id: 'pastel', name: 'Pastel', adj: { exposure: 15, contrast: -35, saturation: -25, blackPoint: -30, shadows: 30 } },
  { id: 'matte', name: 'Matte', adj: { contrast: -15, blackPoint: -35, highlights: -20, saturation: -10 } },
  { id: 'punch', name: 'High contrast', adj: { contrast: 50, blackPoint: 15, definition: 30, saturation: 10 } },
  { id: 'pop', name: 'Pop art', adj: { saturation: 70, vibrance: 30, contrast: 45, blackPoint: 20, definition: 35 }, tones: 5 },
  { id: 'tealorange', name: 'Teal & orange', adj: { contrast: 15, saturation: 10 }, split: { shadow: [-0.04, 0.03, 0.07], highlight: [0.07, 0.03, -0.04] } },
  { id: 'golden', name: 'Golden hour', adj: { warmth: 40, tint: 8, exposure: 8, highlights: -15, saturation: 10 }, split: { shadow: [0.02, 0, -0.02], highlight: [0.06, 0.03, 0] } },
  { id: 'faded', name: 'Faded summer', adj: { exposure: 12, contrast: -25, blackPoint: -25, saturation: -20, warmth: 10, tint: 5 } },
  { id: 'bw', name: 'Black & white', adj: { contrast: 15, definition: 15 }, duo: ['#000000', '#ffffff'] },
  { id: 'noir', name: 'Noir', adj: { contrast: 60, blackPoint: 20, definition: 30 }, duo: ['#000000', '#ffffff'] },
  { id: 'sepia', name: 'Sepia', adj: { contrast: 10 }, duo: ['#2b1a0e', '#f3e2c4'] },
  { id: 'cyanotype', name: 'Cyanotype', adj: { contrast: 15 }, duo: ['#0b2a5b', '#e8f0f7'] },
  { id: 'navy', name: 'Navy & cream', adj: {}, duo: ['#1d2a44', '#f2e8d5'] },
  { id: 'terracotta', name: 'Terracotta', adj: {}, duo: ['#5a2a1c', '#f1d9c4'] },
  { id: 'sage', name: 'Sage', adj: {}, duo: ['#2f3b2f', '#e3e8d8'] },
  { id: 'blush', name: 'Blush', adj: {}, duo: ['#4a2433', '#f6e1e1'] },
]

/** Two-color tone: the photo's light and dark redrawn between two colors, mixed in by `amount` (0..100). */
export interface Duo { dark: string; light: string; amount: number }
/** Keep one color: hues within `range` degrees of `hue` (Lab hue) keep their color, the rest turn grey. */
export interface Keep { hue: number; range: number }
export type Scheme = 'complementary' | 'analogous' | 'triadic'
export const SCHEMES: { id: Scheme; name: string; hint: string; anchors: number[] }[] = [
  { id: 'complementary', name: 'Opposites', hint: 'Your color and its opposite', anchors: [0, 180] },
  { id: 'analogous', name: 'Neighbors', hint: 'Your color and its neighbors on the wheel: calm', anchors: [-30, 0, 30] },
  { id: 'triadic', name: 'Triad', hint: 'Three colors evenly around the wheel: lively', anchors: [0, 120, 240] },
]
/** Color harmony: every hue pulled toward the nearest hue of the scheme around `hue`, by `amount` (0..100). */
export interface Harmony { hue: number; scheme: Scheme; amount: number }

/** The edit a theme starts: its slider values and two-color tone, everything else kept. */
export function withTheme(e: PhotoEdit, id: string | null): PhotoEdit {
  const t = THEMES.find((x) => x.id === id)
  return { ...e, theme: t ? t.id : null, adj: { ...ZERO, ...t?.adj }, duo: t?.duo ? { dark: t.duo[0], light: t.duo[1], amount: 100 } : null, tones: t?.tones ?? null }
}

export type BrushKind = 'lighter' | 'darker' | 'blur' | 'detail' | 'simplify' | 'erase'

/** A brush stroke in full-photo coordinates (0..1 of width and height), so it survives a new crop. */
export interface Stroke {
  kind: BrushKind
  size: number // brush diameter, fraction of the photo width
  strength: number // 0..1
  points: number[] // x, y, x, y…
}

export interface PhotoEdit {
  adj: Adjustments
  theme: string | null
  fit: number[] | null // "Fit my paints": reachable chroma per hue bin, from the palette when it was turned on
  strokes: Stroke[]
  duo?: Duo | null
  keep?: Keep | null
  harmony?: Harmony | null
  tones?: number | null // fewer tones: 3..8 light levels
}

export const NEUTRAL: PhotoEdit = { adj: ZERO, theme: null, fit: null, strokes: [] }

export const isNeutral = (e: PhotoEdit) => !e.theme && !e.fit && !e.duo && !e.keep && !e.harmony && !e.tones && !e.strokes.length && SLIDERS.every((s) => !e.adj[s.key])

/** A saved edit, or NEUTRAL if it does not look like one. */
export function parseEdit(v: unknown): PhotoEdit {
  const e = v as PhotoEdit | null
  if (!e || typeof e.adj !== 'object' || !Array.isArray(e.strokes)) return NEUTRAL
  const d = e.duo
  const duo = d && isHex(d.dark) && isHex(d.light) && typeof d.amount === 'number' ? d : null
  const num = (v: unknown) => typeof v === 'number' && Number.isFinite(v)
  const keep = e.keep && num(e.keep.hue) && num(e.keep.range) ? e.keep : null
  const harmony = e.harmony && num(e.harmony.hue) && num(e.harmony.amount) && SCHEMES.some((x) => x.id === e.harmony!.scheme) ? e.harmony : null
  const tones = num(e.tones) && e.tones! >= 2 ? Math.round(e.tones!) : null
  return { adj: { ...ZERO, ...e.adj }, theme: THEMES.some((t) => t.id === e.theme) ? e.theme : null, fit: Array.isArray(e.fit) ? e.fit : null, strokes: e.strokes, duo, keep, harmony, tones }
}

/** Soft masks (0..1 per pixel) from the strokes; pipeline masks (detail, simplify) too. */
export interface Masks { lighter: Float32Array; darker: Float32Array; blur: Float32Array; detail: Float32Array; simplify: Float32Array }

/** Where full-photo coordinates land in a crop drawn at w x h: the crop rectangle in photo pixels, photo size W x H. */
export function cropMap(W: number, H: number, r: { sx: number; sy: number; sw: number; sh: number }, w: number, h: number) {
  return {
    toLocal: (nx: number, ny: number): [number, number] => [((nx * W - r.sx) * w) / r.sw, ((ny * H - r.sy) * h) / r.sh],
    fromLocal: (x: number, y: number): [number, number] => [(r.sx + (x * r.sw) / w) / W, (r.sy + (y * r.sh) / h) / H],
    scale: (W * w) / r.sw, // local pixels per photo width
  }
}

/** Rasterize strokes in order into soft masks: round brushes with a soft edge; the eraser lowers every mask. */
export function rasterize(strokes: Stroke[], w: number, h: number, map: ReturnType<typeof cropMap>): Masks {
  const n = w * h
  const m: Masks = { lighter: new Float32Array(n), darker: new Float32Array(n), blur: new Float32Array(n), detail: new Float32Array(n), simplify: new Float32Array(n) }
  const all = Object.values(m)
  for (const s of strokes) {
    const rad = Math.max(0.5, (s.size * map.scale) / 2)
    const target = s.kind === 'erase' ? null : m[s.kind]
    const dab = (cx: number, cy: number) => {
      for (let y = Math.max(0, Math.floor(cy - rad)); y <= Math.min(h - 1, Math.ceil(cy + rad)); y++) {
        for (let x = Math.max(0, Math.floor(cx - rad)); x <= Math.min(w - 1, Math.ceil(cx + rad)); x++) {
          const d = Math.hypot(x + 0.5 - cx, y + 0.5 - cy) / rad
          if (d >= 1) continue
          const t = d < 0.5 ? 1 : 1 - (d - 0.5) * 2 // full inside half the radius, fading to the edge
          const p = y * w + x
          if (target) target[p] = Math.max(target[p], t * s.strength)
          else for (const a of all) a[p] = Math.min(a[p], 1 - t * s.strength)
        }
      }
    }
    for (let i = 0; i < s.points.length; i += 2) {
      const [x1, y1] = map.toLocal(s.points[i], s.points[i + 1])
      if (i === 0) { dab(x1, y1); continue }
      const [x0, y0] = map.toLocal(s.points[i - 2], s.points[i - 1])
      const steps = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(0.5, rad / 3))
      for (let k = 1; k <= steps; k++) dab(x0 + ((x1 - x0) * k) / steps, y0 + ((y1 - y0) * k) / steps)
    }
  }
  return m
}

/** Box blur (separable, running sums), `passes` times: close to a Gaussian. `ch` interleaved channels. */
function blur(src: Float32Array, w: number, h: number, ch: number, r: number, passes = 2): Float32Array {
  let a = src.slice(), b = new Float32Array(src.length)
  const k = 1 / (2 * r + 1)
  for (let pass = 0; pass < passes; pass++) {
    for (const [len, lines, step, stride] of [[w, h, ch, w * ch], [h, w, w * ch, ch]]) {
      for (let line = 0; line < lines; line++) {
        for (let c = 0; c < ch; c++) {
          const base = line * stride + c
          let sum = 0
          for (let i = -r; i <= r; i++) sum += a[base + Math.min(len - 1, Math.max(0, i)) * step]
          for (let i = 0; i < len; i++) {
            b[base + i * step] = sum * k
            sum += a[base + Math.min(len - 1, i + r + 1) * step] - a[base + Math.max(0, i - r) * step]
          }
        }
      }
      ;[a, b] = [b, a]
    }
  }
  return a
}

const toLin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const toSrgb = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.max(0, c) ** (1 / 2.4) - 0.055)
const lum = (r: number, g: number, b: number) => 0.2126 * r + 0.7152 * g + 0.0722 * b
const HUE_BINS = 36

/** Signed shortest turn from a to b, degrees in -180..180. */
const angDiff = (a: number, b: number) => ((((a - b) % 360) + 540) % 360) - 180

/** Lab hue (degrees) of an sRGB 0..255 color. */
export function hueOf(rgb: RGB): number {
  const lab = new Float32Array(3)
  rgbToLab(...rgb, lab, 0)
  return (((Math.atan2(lab[2], lab[1]) * 180) / Math.PI) + 360) % 360
}

/** A clear color of Lab hue `deg`, as hex: for swatches. */
export function hueColor(deg: number): string {
  const out = [0, 0, 0]
  labToRgb(65, 55 * Math.cos((deg * Math.PI) / 180), 55 * Math.sin((deg * Math.PI) / 180), out)
  return '#' + out.map((v) => Math.round(Math.min(1, Math.max(0, v)) * 255).toString(16).padStart(2, '0')).join('')
}

/** Lab to sRGB 0..1 (unclamped). */
function labToRgb(L: number, A: number, B: number, out: number[]) {
  const fy = (L + 16) / 116, fx = fy + A / 500, fz = fy - B / 200
  const inv = (t: number) => (t ** 3 > 216 / 24389 ? t ** 3 : (116 * t - 16) / (24389 / 27))
  const X = inv(fx) * 0.95047, Y = inv(fy), Z = inv(fz) * 1.08883
  out[0] = toSrgb(3.2406 * X - 1.5372 * Y - 0.4986 * Z)
  out[1] = toSrgb(-0.9689 * X + 1.8758 * Y + 0.0415 * Z)
  out[2] = toSrgb(0.0557 * X - 0.204 * Y + 1.057 * Z)
}

/** The strongest chroma the paints (and their mixes) reach per hue, softened across neighboring hues. */
export function paletteGamut(palette: Paint[], mixing: 0 | 2 | 3): number[] {
  const cands = mixing ? mixCandidates(palette, mixing).map((c) => c.rgb) : palette.map((p) => hexToRgb(p.hex))
  const g = new Array<number>(HUE_BINS).fill(0), lab = new Float32Array(3)
  for (const c of cands) {
    rgbToLab(...c, lab, 0)
    const bin = Math.floor(((Math.atan2(lab[2], lab[1]) / (2 * Math.PI) + 1) % 1) * HUE_BINS)
    g[bin] = Math.max(g[bin], Math.hypot(lab[1], lab[2]))
  }
  // hues between two reachable ones are roughly reachable by mixing them
  return g.map((v, i) => Math.max(v, 0.8 * Math.max(g[(i + 1) % HUE_BINS], g[(i + HUE_BINS - 1) % HUE_BINS])))
}

/** Apply an edit to RGBA pixels in place. Masks from rasterize (same size), or null without strokes. */
export function applyEdit(px: Uint8ClampedArray, w: number, h: number, e: PhotoEdit, m: Masks | null): void {
  const n = w * h, a = e.adj
  const theme = THEMES.find((t) => t.id === e.theme)
  const f = new Float32Array(n * 3)
  for (let p = 0; p < n; p++) for (let k = 0; k < 3; k++) f[p * 3 + k] = px[p * 4 + k] / 255
  if (m?.blur.some((v) => v > 0)) {
    const b = blur(f, w, h, 3, Math.max(1, Math.round(w * 0.006)))
    for (let p = 0; p < n; p++) { const t = m.blur[p]; if (t) for (let k = 0; k < 3; k++) f[p * 3 + k] += (b[p * 3 + k] - f[p * 3 + k]) * t }
  }
  if (a.definition) {
    const y = new Float32Array(n)
    for (let p = 0; p < n; p++) y[p] = lum(f[p * 3], f[p * 3 + 1], f[p * 3 + 2])
    const yb = blur(y, w, h, 1, Math.max(2, Math.round(w * 0.015)), 3)
    const k = (a.definition / 100) * 1.2
    for (let p = 0; p < n; p++) { const d = (y[p] - yb[p]) * k; f[p * 3] += d; f[p * 3 + 1] += d; f[p * 3 + 2] += d }
  }
  const expo = (a.exposure / 100) * 2 // stops
  const bp = (a.blackPoint / 100) * 0.2
  const gamma = 2 ** (-a.brightness / 100)
  const c = a.contrast / 100
  const warm = (a.warmth / 100) * 0.12, tint = a.tint / 100
  const lab = new Float32Array(3), rgb = [0, 0, 0]
  // hue turn keeping lightness (the matrix CSS hue-rotate uses), up to half the wheel either way
  const ang = (a.hue / 100) * Math.PI, cos = Math.cos(ang), sin = Math.sin(ang)
  const hm = [
    0.213 + cos * 0.787 - sin * 0.213, 0.715 - cos * 0.715 - sin * 0.715, 0.072 - cos * 0.072 + sin * 0.928,
    0.213 - cos * 0.213 + sin * 0.143, 0.715 + cos * 0.285 + sin * 0.14, 0.072 - cos * 0.072 - sin * 0.283,
    0.213 - cos * 0.213 - sin * 0.787, 0.715 - cos * 0.715 + sin * 0.715, 0.072 + cos * 0.928 + sin * 0.072,
  ]
  const keep = e.keep, harmony = e.harmony && { ...e.harmony, anchors: SCHEMES.find((x) => x.id === e.harmony!.scheme)!.anchors.map((d) => e.harmony!.hue + d) }
  const duo = e.duo && { dark: hexToRgb(e.duo.dark).map((v) => v / 255), light: hexToRgb(e.duo.light).map((v) => v / 255), k: e.duo.amount / 100 }
  for (let p = 0; p < n; p++) {
    let r = f[p * 3], g = f[p * 3 + 1], b = f[p * 3 + 2]
    const stops = expo + (m ? (m.lighter[p] - m.darker[p]) * 1.5 : 0)
    if (stops) { const k = 2 ** stops; r = toSrgb(toLin(r) * k); g = toSrgb(toLin(g) * k); b = toSrgb(toLin(b) * k) }
    if (bp > 0) { r = (r - bp) / (1 - bp); g = (g - bp) / (1 - bp); b = (b - bp) / (1 - bp) }
    else if (bp < 0) { r = -bp + r * (1 + bp); g = -bp + g * (1 + bp); b = -bp + b * (1 + bp) }
    // tone works on lightness; the change is added to all channels, so hues stay
    const y0 = Math.min(1, Math.max(0, lum(r, g, b)))
    const sh = (1 - y0) ** 2, hi = y0 * y0
    let y = y0 + (a.shadows / 100) * 0.3 * sh + (a.highlights / 100) * 0.3 * hi + (a.brilliance / 100) * 0.2 * (sh - hi)
    y = Math.min(1, Math.max(0, y))
    if (gamma !== 1) y = y ** gamma
    if (c > 0) y += c * (y * y * (3 - 2 * y) - y) * 1.5
    else if (c < 0) y = 0.5 + (y - 0.5) * (1 + c * 0.7)
    const dy = y - y0
    r += dy; g += dy; b += dy
    r *= 1 + warm + tint * 0.05; b *= 1 - warm + tint * 0.05; g *= 1 - tint * 0.08
    const yl = lum(r, g, b)
    let s = 1 + a.saturation / 100
    if (a.vibrance) s *= 1 + (a.vibrance / 100) * (1 - Math.min(1, Math.max(r, g, b) - Math.min(r, g, b)))
    r = yl + (r - yl) * s; g = yl + (g - yl) * s; b = yl + (b - yl) * s
    if (a.hue) [r, g, b] = [hm[0] * r + hm[1] * g + hm[2] * b, hm[3] * r + hm[4] * g + hm[5] * b, hm[6] * r + hm[7] * g + hm[8] * b]
    if (theme?.split) {
      const ws = (1 - yl) ** 2, wh = yl * yl, { shadow: S, highlight: Hl } = theme.split
      r += S[0] * ws + Hl[0] * wh; g += S[1] * ws + Hl[1] * wh; b += S[2] * ws + Hl[2] * wh
    }
    if (keep || harmony) {
      rgbToLab(Math.min(255, Math.max(0, r * 255)), Math.min(255, Math.max(0, g * 255)), Math.min(255, Math.max(0, b * 255)), lab, 0)
      const C = Math.hypot(lab[1], lab[2])
      let h = (Math.atan2(lab[2], lab[1]) * 180) / Math.PI, C2 = C
      if (harmony && C > 1) {
        let best = 0
        for (const an of harmony.anchors) { const d = angDiff(an, h); if (best === 0 || Math.abs(d) < Math.abs(best)) best = d }
        h += best * (harmony.amount / 100)
      }
      if (keep) {
        const d = Math.abs(angDiff(keep.hue, h)) - keep.range
        C2 *= d <= 0 ? 1 : Math.max(0, 1 - d / 20) // a soft 20 degree edge
      }
      labToRgb(lab[0], C2 * Math.cos((h * Math.PI) / 180), C2 * Math.sin((h * Math.PI) / 180), rgb)
      ;[r, g, b] = rgb
    }
    if (e.tones) {
      const y = Math.min(1, Math.max(0, lum(r, g, b))), d = Math.round(y * (e.tones - 1)) / (e.tones - 1) - y
      r += d; g += d; b += d
    }
    if (duo) {
      const t = Math.min(1, Math.max(0, lum(r, g, b))), { dark: D, light: L, k } = duo
      r += (D[0] + (L[0] - D[0]) * t - r) * k; g += (D[1] + (L[1] - D[1]) * t - g) * k; b += (D[2] + (L[2] - D[2]) * t - b) * k
    }
    if (e.fit) {
      // colors the paints cannot reach move to the strongest they can, keeping a little of the difference
      rgbToLab(Math.min(255, Math.max(0, r * 255)), Math.min(255, Math.max(0, g * 255)), Math.min(255, Math.max(0, b * 255)), lab, 0)
      const C = Math.hypot(lab[1], lab[2])
      const max = e.fit[Math.floor(((Math.atan2(lab[2], lab[1]) / (2 * Math.PI) + 1) % 1) * HUE_BINS)]
      if (C > max) {
        const k = (max + (C - max) * 0.3) / C
        labToRgb(lab[0], lab[1] * k, lab[2] * k, rgb)
        ;[r, g, b] = rgb
      }
    }
    px[p * 4] = r * 255; px[p * 4 + 1] = g * 255; px[p * 4 + 2] = b * 255 // Uint8Clamped clamps and rounds
  }
}

/** Starting values from the photo itself: black point from the darkest pixels, exposure toward a mid-grey average, neutral color cast. */
export function autoAdjust(px: Uint8ClampedArray): Partial<Adjustments> {
  const hist = new Uint32Array(256)
  let n = 0, sr = 0, sg = 0, sb = 0, sl = 0
  for (let p = 0; p < px.length; p += 16) { // every 4th pixel is plenty
    const r = px[p], g = px[p + 1], b = px[p + 2]
    hist[Math.round(lum(r, g, b))]++
    sr += r; sg += g; sb += b; sl += toLin(lum(r, g, b) / 255); n++
  }
  let low = 0, seen = 0
  while (low < 255 && (seen += hist[low]) < n * 0.005) low++
  const clamp = (v: number, m: number) => Math.round(Math.min(m, Math.max(-m, v)))
  const avg = (sr + sg + sb) / 3 || 1
  return {
    blackPoint: clamp((low / 255 / 0.2) * 100, 60),
    exposure: clamp((Math.log2(0.18 / Math.max(1e-4, sl / n)) / 2) * 100 * 0.5, 60),
    warmth: clamp(((sb - sr) / avg / 0.12) * 100 * 0.5, 40),
    tint: clamp(((sg - (sr + sb) / 2) / avg / 0.08) * 100 * 0.5, 40),
  }
}
