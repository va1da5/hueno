import { choosePaletteSubset, hexToRgb, imageToLab, kmeans, mapToPalette, paletteToLab, rgbToHex, type RGB } from './color.ts'
import { mixCandidates, type Recipe } from './mix.ts'
import type { Paint } from './palettes.ts'
import { components, labelPositions, majorityFilter, mergeSmall } from './regions.ts'
import { lostLines } from './lines.ts'

export interface PipelineInput {
  data: Uint8ClampedArray // RGBA, already cropped and downscaled
  width: number
  height: number
  palette: Paint[] | null // null = pick colors from the photo
  mixing: 0 | 2 | 3 // max paints per mix, 0 = no mixing (needs a palette)
  numColors: number
  minArea: number // smallest paintable patch, in pixels
  background: Background | null // simplify everything outside the subject ellipse
  smoothing: 0 | 1 | 2 // rounder patch outlines: off, light, strong
  lines?: 0 | 1 | 2 // bring back thin dark lines the patches lost: off, light (clear lines only), strong
}

/** Subject ellipse in 0..1 image coordinates, and how hard to simplify outside it. */
export interface Background {
  cx: number
  cy: number
  rx: number
  ry: number
  strength: 1 | 2
}

export interface PaintColor {
  label: string // painted on the canvas: paint number, or M1, M2… for mixes
  name: string
  hex: string
  area: number // pixels
  recipe?: Recipe // mixes only; palette indices
}

export interface PipelineResult {
  width: number
  height: number
  region: Int32Array // region id per pixel
  regionColor: Uint8Array // index into colors, per region
  labels: Float32Array // [x, y, radius] per region
  colors: PaintColor[]
  lines?: Uint8Array // 1 per pixel of a fine line, painted last over the patches
  lineColor?: number // index into colors
  lineArea?: number // pixels
}

// Extra ΔE a mix must win by over a pure paint: mixing is work and can drift.
const MIX_PENALTY = [0, 0, 3, 6]
// per background strength: extra smoothing passes, and patch size multiplier
const BG_PASSES = [0, 3, 6]
const BG_FACTOR = [1, 4, 12]
// per lines level: how much darker (Lab L) a stroke must be than around it
const LINE_CONTRAST = [0, 25, 15]

/** 1 for pixels outside the subject ellipse. */
function backgroundMask({ cx, cy, rx, ry }: Background, w: number, h: number): Uint8Array {
  const mask = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) {
    const dy = ((y + 0.5) / h - cy) / ry
    for (let x = 0; x < w; x++) {
      const dx = ((x + 0.5) / w - cx) / rx
      mask[y * w + x] = dx * dx + dy * dy > 1 ? 1 : 0
    }
  }
  return mask
}

/** For each target color, the closest pure paint or mix. Returns unique candidates. */
function chooseMixes(targets: RGB[], palette: Paint[], maxPaints: 2 | 3) {
  const cands = mixCandidates(palette, maxPaints)
  const lab = paletteToLab(cands.map((c) => c.rgb))
  const tLab = paletteToLab(targets)
  const chosen = new Set<number>()
  for (let t = 0; t < targets.length; t++) {
    let best = 0, bestScore = Infinity
    for (let c = 0; c < cands.length; c++) {
      const dl = tLab[t * 3] - lab[c * 3], da = tLab[t * 3 + 1] - lab[c * 3 + 1], db = tLab[t * 3 + 2] - lab[c * 3 + 2]
      const score = Math.sqrt(dl * dl + da * da + db * db) + MIX_PENALTY[cands[c].recipe.length]
      if (score < bestScore) { bestScore = score; best = c }
    }
    chosen.add(best)
  }
  return [...chosen].map((c) => cands[c])
}

export function runPipeline({ data, width: w, height: h, palette, mixing, numColors, minArea, background, smoothing, lines: linesLevel = 0 }: PipelineInput): PipelineResult {
  const lab = imageToLab(data)

  // candidate colors; `paintNo` keeps fixed-palette numbers, `recipe` marks mixes
  let cols: { hex: string; name: string; paintNo?: number; recipe?: Recipe }[]
  let labels: Uint8Array
  if (palette && mixing) {
    cols = chooseMixes(kmeans(lab, data, numColors), palette, mixing).map(({ rgb, recipe }) =>
      recipe.length === 1
        ? { hex: palette[recipe[0][0]].hex, name: palette[recipe[0][0]].name, paintNo: recipe[0][0] + 1 }
        : { hex: rgbToHex(rgb), name: '', recipe })
    labels = mapToPalette(lab, paletteToLab(cols.map((c) => hexToRgb(c.hex))), [...cols.keys()])
  } else if (palette) {
    cols = palette.map((p, i) => ({ ...p, paintNo: i + 1 }))
    const centers = paletteToLab(palette.map((p) => hexToRgb(p.hex)))
    labels = mapToPalette(lab, centers, choosePaletteSubset(lab, centers, Math.min(numColors, palette.length)))
  } else {
    const rgb = kmeans(lab, data, numColors)
    cols = rgb.map((c) => ({ name: '', hex: rgbToHex(c) }))
    labels = mapToPalette(lab, paletteToLab(rgb), [...rgb.keys()])
  }

  labels = majorityFilter(labels, w, h)
  // smoothing: 2 passes of a 5x5 (light) or 7x7 (strong) window
  for (let i = 0; i < (smoothing ? 2 : 0); i++) labels = majorityFilter(labels, w, h, undefined, smoothing + 1)
  const bgMask = background ? backgroundMask(background, w, h) : undefined
  for (let i = 0; i < BG_PASSES[background?.strength ?? 0]; i++) labels = majorityFilter(labels, w, h, bgMask)
  mergeSmall(labels, w, h, minArea, bgMask, BG_FACTOR[background?.strength ?? 0])
  const comp = components(labels, w, h)

  // keep only colors that survived: pure paints by number, then mixes by area
  const area = new Array<number>(cols.length).fill(0)
  for (let r = 0; r < comp.count; r++) area[comp.color[r]] += comp.size[r]
  const used = [...cols.keys()].filter((i) => area[i] > 0)
  const isMix = (i: number) => !!cols[i].recipe
  used.sort((a, b) => Number(isMix(a)) - Number(isMix(b)) || (isMix(a) ? area[b] - area[a] : (cols[a].paintNo ?? 0) - (cols[b].paintNo ?? 0)))
  const remap = new Uint8Array(cols.length)
  used.forEach((old, i) => (remap[old] = i))
  let mixNo = 0, autoNo = 0
  const colors: PaintColor[] = used.map((old) => {
    const c = cols[old]
    const label = c.recipe ? `M${++mixNo}` : String(c.paintNo ?? ++autoNo)
    return { label, name: c.name, hex: c.hex, area: area[old], ...(c.recipe && { recipe: c.recipe }) }
  })
  const regionColor = comp.color.map((c) => remap[c])
  const result: PipelineResult = { width: w, height: h, region: comp.region, regionColor, labels: labelPositions(comp.region, comp.count, w, h), colors }

  if (linesLevel) {
    const colLab = paletteToLab(cols.map((c) => hexToRgb(c.hex)))
    const L = new Float32Array(w * h), patchL = new Float32Array(w * h)
    for (let p = 0; p < L.length; p++) { L[p] = lab[p * 3]; patchL[p] = colLab[comp.color[comp.region[p]] * 3] }
    // lines narrower than about half the smallest patch are the ones the patches swallow
    const side = Math.sqrt(minArea)
    const lines = lostLines(L, patchL, w, h, Math.min(8, Math.max(2, Math.round(side / 2))), LINE_CONTRAST[linesLevel], side * 4)
    // line color: mean of the darkest fifth of line pixels (the stroke centers; edges blend into the patch)
    const hist = new Int32Array(101)
    let n = 0
    for (let p = 0; p < lines.length; p++) if (lines[p]) { n++; hist[Math.min(100, Math.max(0, Math.round(L[p])))]++ }
    let cut = 0, seen = hist[0]
    while (cut < 100 && seen < n / 5) seen += hist[++cut]
    const mean = [0, 0, 0]
    let core = 0
    for (let p = 0; p < lines.length; p++) if (lines[p] && L[p] <= cut + 0.5) { core++; for (let k = 0; k < 3; k++) mean[k] += lab[p * 3 + k] }
    if (n) {
      // shortcut: one paint for all lines; per-line colors if colored line art needs them
      let best = 0, bestD = Infinity
      used.forEach((old, i) => {
        let d = 0
        for (let k = 0; k < 3; k++) d += (mean[k] / core - colLab[old * 3 + k]) ** 2
        if (d < bestD) { bestD = d; best = i }
      })
      result.lines = lines
      result.lineColor = best
      result.lineArea = n
    }
  }
  return result
}
