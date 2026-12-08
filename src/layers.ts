// Editable detail layers (fine lines, highlights): drawing primitives, paint choices, and keeping edits valid across guide runs.
import { hexToRgb, paletteToLab, rgbToHex, type RGB } from './pipeline/color.ts'
import type { Layer, PaintColor, PipelineResult } from './pipeline/index.ts'
import { mixCandidates } from './pipeline/mix.ts'
import type { Paint } from './pipeline/palettes.ts'

export type Kind = Layer['kind']
export const KINDS: Kind[] = ['lines', 'highlights'] // painting order

/** Pseudo color index of layer i (fine lines, highlights) in selections and `show`: -1, -2… */
export const layerKey = (i: number) => -1 - i

/** User-edited layers. They outlive new guide runs (each layer has its own lifespan) until reset, a new photo or a new crop. */
export interface Edits {
  width: number
  height: number
  palette: Paint[] // the paints the recipes refer to
  layers: Partial<Record<Kind, Layer>>
}

/** One undoable stroke: changed pixels with their values before and after. */
export interface Change { kind: Kind; idx: Int32Array; before: Uint8Array; after: Uint8Array }

/** Layers to show, always both kinds in painting order: the edited one, else the detected one, else empty. */
export function mergeLayers(r: PipelineResult, edits: Edits | null): Layer[] {
  const ok = edits && edits.width === r.width && edits.height === r.height
  return KINDS.map((kind) => (ok && edits.layers[kind]) || r.layers.find((l) => l.kind === kind) || { kind, pixels: new Uint8Array(r.width * r.height), colors: [] })
}

/** An edited layer from a saved record, or null if it does not fit an image of w x h. */
export function parseEdits(v: unknown, w: number, h: number): Edits | null {
  const e = v as Edits | null
  if (!e || e.width !== w || e.height !== h || !Array.isArray(e.palette) || typeof e.layers !== 'object') return null
  const ok = Object.entries(e.layers).every(([k, l]) => KINDS.includes(k as Kind) && l?.pixels instanceof Uint8Array && l.pixels.length === w * h && Array.isArray(l.colors))
  return ok ? e : null
}

/** Set pixels to v in a disc of radius rad (px) around (x, y). `before` records the old value of each pixel changed first. */
export function stamp(px: Uint8Array, w: number, h: number, x: number, y: number, rad: number, v: number, before: Map<number, number>): void {
  const r2 = Math.max(rad * rad, 0.5) // a tiny brush still covers the pixel under it
  for (let yy = Math.max(0, Math.floor(y - rad)); yy <= Math.min(h - 1, Math.floor(y + rad)); yy++) {
    for (let xx = Math.max(0, Math.floor(x - rad)); xx <= Math.min(w - 1, Math.floor(x + rad)); xx++) {
      if ((xx + 0.5 - x) ** 2 + (yy + 0.5 - y) ** 2 > r2) continue
      const p = yy * w + xx
      if (px[p] === v) continue
      if (!before.has(p)) before.set(p, px[p])
      px[p] = v
    }
  }
}

/** A round-tipped stroke from (x0, y0) to (x1, y1). */
export function segment(px: Uint8Array, w: number, h: number, x0: number, y0: number, x1: number, y1: number, rad: number, v: number, before: Map<number, number>): void {
  const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) / Math.max(0.5, rad / 2))
  for (let i = 0; i <= n; i++) stamp(px, w, h, x0 + ((x1 - x0) * i) / (n || 1), y0 + ((y1 - y0) * i) / (n || 1), rad, v, before)
}

/** The painted pixels 8-connected to (x, y): one whole stroke or spot. Empty if (x, y) is not painted. */
export function strokeAt(px: Uint8Array, w: number, h: number, x: number, y: number): number[] {
  const start = Math.floor(y) * w + Math.floor(x)
  if (x < 0 || y < 0 || x >= w || y >= h || !px[start]) return []
  const seen = new Uint8Array(px.length)
  const out = [start]
  seen[start] = 1
  for (let i = 0; i < out.length; i++) {
    const p = out[i], px0 = p % w, py0 = (p / w) | 0
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const xx = px0 + dx, yy = py0 + dy, q = yy * w + xx
        if (xx >= 0 && yy >= 0 && xx < w && yy < h && px[q] && !seen[q]) { seen[q] = 1; out.push(q) }
      }
    }
  }
  return out
}

/** Pixel count of each layer color; unused colors stay with area 0. */
export function recount(l: Layer): void {
  const area = new Array<number>(l.colors.length).fill(0)
  for (let p = 0; p < l.pixels.length; p++) if (l.pixels[p]) area[l.pixels[p] - 1]++
  l.colors.forEach((c, i) => (c.area = area[i]))
}

/** 1 + index of the paint in the layer's colors, added if new. */
export function colorValue(l: Layer, paint: PaintColor): number {
  let i = l.colors.findIndex((c) => c.hex === paint.hex)
  if (i < 0) i = l.colors.push({ ...paint, area: 0 }) - 1
  return i + 1
}

/** Paints to draw with: the guide's colors, then the palette paints it does not use, numbered like the palette. */
export function paintChoices(r: PipelineResult, palette: Paint[]): PaintColor[] {
  const out = r.colors.map((c) => ({ ...c, area: 0 }))
  palette.forEach((p, i) => { if (!out.some((c) => c.hex === p.hex)) out.push({ label: String(i + 1), name: p.name, hex: p.hex, area: 0 }) })
  return out
}

const mixNo = (c: PaintColor) => (c.recipe ? +c.label.slice(1) || 0 : 0)

/** A mix label free in `taken`: the same mix keeps its label, a new one gets the next M number. */
function mixLabel(hex: string, taken: PaintColor[]): string {
  return taken.find((t) => t.recipe && t.hex === hex)?.label ?? `M${Math.max(0, ...taken.map(mixNo)) + 1}`
}

const dist2 = (a: Float32Array, i: number, b: Float32Array, j: number) => (a[i] - b[j]) ** 2 + (a[i + 1] - b[j + 1]) ** 2 + (a[i + 2] - b[j + 2]) ** 2
// as in the pipeline: a mix must be clearly closer than a pure paint, mixing is work
const MIX_PENALTY = [0, 0, 3, 6]

/**
 * The paint or mix (up to maxPaints paints) closest to rgb. A mix the guide does not use gets
 * the next free M number after the labels in `taken` (the guide's and the edited layers' colors).
 */
export function nearestPaint(rgb: RGB, r: PipelineResult, palette: Paint[], maxPaints: 0 | 2 | 3, taken: PaintColor[]): PaintColor {
  const cands: PaintColor[] = paintChoices(r, palette)
  if (maxPaints && palette.length) {
    for (const m of mixCandidates(palette, maxPaints)) if (m.recipe.length > 1) cands.push({ label: '', name: '', hex: rgbToHex(m.rgb), area: 0, recipe: m.recipe })
  }
  const lab = paletteToLab(cands.map((c) => hexToRgb(c.hex))), t = paletteToLab([rgb])
  let best = 0, bestScore = Infinity
  cands.forEach((c, i) => {
    const score = Math.sqrt(dist2(lab, i * 3, t, 0)) + MIX_PENALTY[c.recipe?.length ?? 0]
    if (score < bestScore) { bestScore = score; best = i }
  })
  const c = cands[best]
  return c.label ? c : { ...c, label: mixLabel(c.hex, taken) }
}

/**
 * Edits made on an older guide, fitted to a new one: colors take the new guide's labels;
 * a mix the guide no longer uses keeps its recipe (if its paints are still there) with a free M number;
 * anything else becomes the nearest guide color. Null if the picture size changed.
 */
export function relabel(e: Edits, r: PipelineResult, palette: Paint[]): Edits | null {
  if (e.width !== r.width || e.height !== r.height) return null
  const choices = paintChoices(r, palette)
  const choiceLab = paletteToLab(choices.map((c) => hexToRgb(c.hex)))
  const taken: PaintColor[] = [...r.colors]
  const layers: Edits['layers'] = {}
  for (const kind of KINDS) {
    const l = e.layers[kind]
    if (!l) continue
    const colors = l.colors.map((c): PaintColor => {
      const same = choices.find((x) => x.hex === c.hex)
      if (same) return { ...same, area: c.area }
      const recipe = c.recipe?.map(([i, n]): [number, number] => [palette.findIndex((p) => p.hex === e.palette[i]?.hex), n])
      if (recipe?.every(([i]) => i >= 0)) {
        const m = { ...c, recipe, label: mixLabel(c.hex, taken) }
        taken.push(m)
        return m
      }
      const lab = paletteToLab([hexToRgb(c.hex)])
      let best = 0
      choices.forEach((_, i) => { if (dist2(choiceLab, i * 3, lab, 0) < dist2(choiceLab, best * 3, lab, 0)) best = i })
      return { ...choices[best], area: c.area }
    })
    // colors that became the same paint share one entry
    const first = colors.map((c) => colors.findIndex((d) => d.hex === c.hex))
    if (first.some((f, i) => f !== i)) for (let p = 0; p < l.pixels.length; p++) if (l.pixels[p]) l.pixels[p] = first[l.pixels[p] - 1] + 1
    const next = { ...l, colors }
    recount(next)
    layers[kind] = next
  }
  return { width: r.width, height: r.height, palette, layers }
}
