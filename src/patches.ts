// Editing the patches of a finished guide: repaint a patch, split one along a drawn line, undo.
// The region map is edited directly (not recomputed from colors), so a split holds even before its sides get different paints.
import type { PaintColor, PipelineResult } from './pipeline/index.ts'
import { labelPositions } from './pipeline/regions.ts'

interface Tables { regionColor: Uint8Array; colors: PaintColor[] }

/** One undoable patch edit: region ids of the changed pixels, and the per-region and color tables, before and after. */
export interface PatchChange { idx: Int32Array; before: Int32Array; after: Int32Array; tables: [Tables, Tables] }

/** The guide after its region map changed: label spots and paint areas recomputed. Merged-away regions keep a negative label radius. */
function rebuild(r: PipelineResult, t: Tables): PipelineResult {
  const area = new Array<number>(t.colors.length).fill(0)
  for (let p = 0; p < r.region.length; p++) area[t.regionColor[r.region[p]]]++
  return {
    ...r, regionColor: t.regionColor, colors: t.colors.map((c, i) => ({ ...c, area: area[i] })),
    labels: labelPositions(r.region, t.regionColor.length, r.width, r.height), edited: true,
  }
}

/** Write new region ids into r.region (in place) and record them. */
function diff(r: PipelineResult, next: (p: number) => number) {
  const idx: number[] = [], before: number[] = [], after: number[] = []
  for (let p = 0; p < r.region.length; p++) {
    const v = next(p)
    if (v === r.region[p]) continue
    idx.push(p); before.push(r.region[p]); after.push(v)
    r.region[p] = v
  }
  return { idx: Int32Array.from(idx), before: Int32Array.from(before), after: Int32Array.from(after) }
}

const NEIGHBORS = (p: number, w: number, n: number) => [p % w > 0 ? p - 1 : -1, p % w < w - 1 ? p + 1 : -1, p >= w ? p - w : -1, p < n - w ? p + w : -1]

/**
 * Give the patch at (x, y) the paint. Touching patches of that paint join it: an outline between two
 * patches of one paint is useless. Null if nothing changes.
 */
export function repaint(r: PipelineResult, x: number, y: number, paint: PaintColor): { result: PipelineResult; change: PatchChange } | null {
  const { width: w, region } = r, n = region.length
  const reg = region[Math.floor(y) * w + Math.floor(x)]
  let c = r.colors.findIndex((k) => k.hex === paint.hex)
  const colors = c < 0 ? [...r.colors, { ...paint, area: 0 }] : r.colors
  if (c < 0) c = colors.length - 1
  const regionColor = r.regionColor.slice()
  regionColor[reg] = c
  const join = new Uint8Array(regionColor.length)
  let joins = false
  for (let p = 0; p < n; p++) {
    if (region[p] !== reg) continue
    for (const q of NEIGHBORS(p, w, n)) if (q >= 0 && region[q] !== reg && regionColor[region[q]] === c) { join[region[q]] = 1; joins = true }
  }
  if (!joins && r.regionColor[reg] === c) return null
  const d = diff(r, (p) => (join[region[p]] ? reg : region[p]))
  const tables: [Tables, Tables] = [{ regionColor: r.regionColor, colors: r.colors }, { regionColor, colors }]
  return { result: rebuild(r, tables[1]), change: { ...d, tables } }
}

/**
 * Cut every patch the line (1 per pixel) crosses into its pieces; each piece keeps the patch's paint.
 * Pieces smaller than minPx stay with the biggest one (slivers where the line ends near a border).
 * Line pixels go to a piece next to them. Null if the line cuts nothing in two.
 */
export function split(r: PipelineResult, line: Uint8Array, minPx: number): { result: PipelineResult; change: PatchChange } | null {
  const { width: w, region } = r, n = region.length
  const touched = new Uint8Array(r.regionColor.length)
  for (let p = 0; p < n; p++) if (line[p]) touched[region[p]] = 1
  // pieces: 4-connected pixels of one touched patch, not on the line
  const piece = new Int32Array(n).fill(-1)
  const pieceRegion: number[] = [], pieceSize: number[] = []
  const queue = new Int32Array(n)
  for (let s = 0; s < n; s++) {
    if (line[s] || piece[s] >= 0 || !touched[region[s]]) continue
    const id = pieceRegion.length, R = region[s]
    let head = 0, tail = 0
    queue[tail++] = s
    piece[s] = id
    while (head < tail) {
      for (const q of NEIGHBORS(queue[head++], w, n)) if (q >= 0 && !line[q] && piece[q] < 0 && region[q] === R) { piece[q] = id; queue[tail++] = q }
    }
    pieceRegion.push(R)
    pieceSize.push(tail)
  }
  const biggest = new Map<number, number>()
  pieceRegion.forEach((R, i) => { const b = biggest.get(R); if (b === undefined || pieceSize[i] > pieceSize[b]) biggest.set(R, i) })
  const regionColor = Array.from(r.regionColor)
  const newId = pieceRegion.map((R, i) => (i === biggest.get(R) || pieceSize[i] < minPx ? R : regionColor.push(r.regionColor[R]) - 1))
  if (regionColor.length === r.regionColor.length) return null
  // line pixels join a neighboring piece of their own patch, growing in from both sides
  const lineId = new Int32Array(n).fill(-1)
  let pending: number[] = []
  for (let p = 0; p < n; p++) if (line[p]) pending.push(p)
  for (let grew = true; pending.length && grew;) {
    grew = false
    const still: number[] = []
    for (const p of pending) {
      let v = -1
      for (const q of NEIGHBORS(p, w, n)) {
        if (q < 0 || region[q] !== region[p]) continue
        v = piece[q] >= 0 ? newId[piece[q]] : lineId[q]
        if (v >= 0) break
      }
      if (v >= 0) { lineId[p] = v; grew = true } else still.push(p)
    }
    pending = still
  }
  const d = diff(r, (p) => (piece[p] >= 0 ? newId[piece[p]] : lineId[p] >= 0 ? lineId[p] : region[p]))
  const tables: [Tables, Tables] = [{ regionColor: r.regionColor, colors: r.colors }, { regionColor: Uint8Array.from(regionColor), colors: r.colors }]
  return { result: rebuild(r, tables[1]), change: { ...d, tables } }
}

/** Undo (or redo) a patch edit. */
export function applyPatchChange(r: PipelineResult, c: PatchChange, undo: boolean): PipelineResult {
  const vals = undo ? c.before : c.after
  c.idx.forEach((p, i) => (r.region[p] = vals[i]))
  return rebuild(r, c.tables[undo ? 0 : 1])
}
