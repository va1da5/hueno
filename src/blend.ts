// Blend edges: borders between patches that the photo shows as a smooth transition (skies, skin, fur),
// to soften while wet instead of leaving a hard step.
import { hexToRgb, paletteToLab } from './pipeline/color.ts'
import type { PipelineResult } from './pipeline/index.ts'
import { components } from './pipeline/regions.ts'

// per level: largest paint difference (ΔE) still worth blending; very different paints go muddy when blended
const MAX_DE = [0, 12, 20]
// a border is soft when the photo changes across it by less than this share of the step between the two paints
const SOFT = 0.6
const SPAN = 3 // photo pixels averaged on each side of a border

export interface Blend {
  mask: Uint8Array // 1 on border pixels to blend
  pairs: [number, number][] // paints (color indices) that meet at a blend edge
}

/** Mean photo Lab of `SPAN` pixels from p, stepping by `step` (bounds checked by the caller). */
function mean(lab: Float32Array, p: number, step: number, out: number[]) {
  out[0] = out[1] = out[2] = 0
  for (let k = 0; k < SPAN; k++) for (let c = 0; c < 3; c++) out[c] += lab[(p + k * step) * 3 + c] / SPAN
}

/**
 * Border pixels (the pixel left of / above a border, as outlines are drawn) between patches whose paints differ by
 * less than MAX_DE[level] while the photo across the border changes by under SOFT of that: a gradient the paints cut into steps.
 * Runs shorter than minLen px are dropped as noise.
 */
export function blendEdges(r: PipelineResult, photoLab: Float32Array, level: 1 | 2, minLen: number): Blend {
  const { width: w, height: h, region, regionColor } = r
  const pal = paletteToLab(r.colors.map((c) => hexToRgb(c.hex)))
  const soft = new Uint8Array(w * h), hard = new Uint8Array(w * h)
  const a = [0, 0, 0], b = [0, 0, 0]
  const check = (p: number, q: number, step: number, inBounds: boolean) => {
    if (region[p] === region[q]) return
    const ca = regionColor[region[p]], cb = regionColor[region[q]]
    const de = Math.hypot(pal[ca * 3] - pal[cb * 3], pal[ca * 3 + 1] - pal[cb * 3 + 1], pal[ca * 3 + 2] - pal[cb * 3 + 2])
    if (ca === cb || de >= MAX_DE[level] || !inBounds) { hard[p] = 1; return }
    mean(photoLab, p, -step, a)
    mean(photoLab, q, step, b)
    if (Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]) < SOFT * de) soft[p] = 1
    else hard[p] = 1
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const p = y * w + x
      if (x < w - 1) check(p, p + 1, 1, x >= SPAN - 1 && x + SPAN < w)
      if (y < h - 1) check(p, p + w, w, y >= SPAN - 1 && y + SPAN < h)
    }
  }
  const mask = new Uint8Array(w * h)
  for (let p = 0; p < mask.length; p++) mask[p] = soft[p] && !hard[p] ? 1 : 0
  const comp = components(mask, w, h)
  const pairs = new Set<string>()
  for (let p = 0; p < mask.length; p++) {
    if (!mask[p]) continue
    if (comp.size[comp.region[p]] < minLen) { mask[p] = 0; continue }
    const q = p % w < w - 1 && region[p + 1] !== region[p] ? p + 1 : p + w
    const ca = regionColor[region[p]], cb = regionColor[region[q]]
    pairs.add(`${Math.min(ca, cb)},${Math.max(ca, cb)}`)
  }
  return { mask, pairs: [...pairs].map((k) => k.split(',').map(Number) as [number, number]) }
}
