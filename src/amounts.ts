// Rough paint amounts: how much of each paint and mix the canvas needs, and how much comes out of each tube.
import type { PaintColor, PipelineResult } from './pipeline/index.ts'
import type { Paint } from './pipeline/palettes.ts'

// shortcut: one coverage figure for every paint (about 2 coats of student acrylic, plus what stays on brush and palette);
// upgrade to per-paint figures (opacity, brand) if users report being far off.
export const CM2_PER_ML = 40
// smaller batches cannot be mixed at a steady ratio
export const MIN_BATCH_ML = 2

/** ml of paint for `px` pixels of canvas. */
export const mlFor = (px: number, cm2PerPx: number) => (px * cm2PerPx) / CM2_PER_ML

/** "< 1 ml", "~2.5 ml", "~12 ml": half ml steps for small amounts, whole ml from 10. */
export function formatMl(v: number): string {
  if (v < 0.75) return '< 1 ml'
  return `~${v < 10 ? Math.round(v * 2) / 2 : Math.round(v)} ml`
}

/** A mix to make in one go: ml of each paint in recipe order, in half ml steps (measured by eye), and their total (at least MIN_BATCH_ML). */
export function batch(c: PaintColor, ml: number): { total: number; parts: number[] } {
  const want = Math.max(MIN_BATCH_ML, ml)
  const sum = c.recipe!.reduce((s, [, n]) => s + n, 0)
  const parts = c.recipe!.map(([, n]) => Math.ceil(((want * n) / sum) * 2) / 2) // up: running short mid-painting is the one thing a batch must avoid
  return { total: parts.reduce((a, b) => a + b, 0), parts }
}

/**
 * ml taken from each palette paint's tube: plain patches, mix batches (as made, so including their minimum size)
 * and fine lines and highlights. Colors not from the palette (photo colors) are skipped.
 */
export function tubeUsage(r: PipelineResult, palette: Paint[], cm2PerPx: number): number[] {
  const use = new Array<number>(palette.length).fill(0)
  const add = (c: PaintColor, px: number) => {
    if (!px) return
    const ml = mlFor(px, cm2PerPx)
    if (c.recipe) batch(c, ml).parts.forEach((v, k) => (use[c.recipe![k][0]] += v))
    else {
      const i = palette.findIndex((p) => p.hex === c.hex)
      if (i >= 0) use[i] += ml
    }
  }
  // one batch per mix, even if patches and a layer share it
  const byHex = new Map<string, { c: PaintColor; px: number }>()
  for (const c of [...r.colors, ...r.layers.flatMap((l) => l.colors)]) {
    const e = byHex.get(c.hex)
    if (e) e.px += c.area
    else byHex.set(c.hex, { c, px: c.area })
  }
  for (const { c, px } of byHex.values()) add(c, px)
  return use
}
