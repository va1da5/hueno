// Brush hints per paint, from how wide its patches are on the canvas.
import type { PipelineResult } from './pipeline/index.ts'

// shortcut: round brush numbers differ between brands; these are typical student-brush belly widths. Upgrade to a brand table if asked.
const ROUNDS: [number, string][] = [[1.5, 'liner or round #0'], [2.5, 'round #2'], [3.5, 'round #4'], [5, 'round #6'], [7, 'round #8'], [Infinity, 'round #10']]
const FLATS = [6, 10, 12, 18, 25] // common flat widths, mm

/** The round brush whose stroke fits a patch this wide (mm). */
export const roundFor = (mm: number) => ROUNDS.find(([max]) => mm < max)![1]

/** The widest flat brush (mm) no wider than half the patch, leaving room to steer; null when even the smallest is too wide. */
export const flatFor = (mm: number) => FLATS.filter((f) => f <= mm / 2).at(-1) ?? null

export interface BrushHint {
  narrowMm: number // width of its narrow patches (10th percentile)
  small: string // round brush for those
  flatMm: number | null // flat brush for its typical (area-weighted median) patch
}

/** Per paint (color index): brush hints from the patch widths, null for unused paints. Width = diameter of the biggest circle inside the patch. */
export function brushHints(r: PipelineResult, mmPerPx: number): (BrushHint | null)[] {
  const size = new Int32Array(r.regionColor.length)
  for (let p = 0; p < r.region.length; p++) size[r.region[p]]++
  const patches: { mm: number; px: number }[][] = r.colors.map(() => [])
  for (let reg = 0; reg < r.regionColor.length; reg++) {
    const rad = r.labels[reg * 3 + 2]
    if (rad > 0) patches[r.regionColor[reg]].push({ mm: 2 * rad * mmPerPx, px: size[reg] }) // merged-away regions have no radius
  }
  return patches.map((ps) => {
    if (!ps.length) return null
    ps.sort((a, b) => a.mm - b.mm)
    const narrowMm = ps[Math.floor((ps.length - 1) * 0.1)].mm
    const total = ps.reduce((s, p) => s + p.px, 0)
    let seen = 0
    const typical = ps.find((p) => (seen += p.px) >= total / 2)!.mm
    return { narrowMm, small: roundFor(narrowMm), flatMm: flatFor(typical) }
  })
}
