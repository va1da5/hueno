// Tone underpainting: the guide reduced to a few grey values, to block in light and dark before color.
// Tone areas are unions of patches, so their borders are outlines already on the canvas.
import mixbox from 'mixbox'
import { hexToRgb, paletteToLab, rgbToHex, rgbToLab } from './pipeline/color.ts'
import type { PaintColor, PipelineResult } from './pipeline/index.ts'
import type { Paint } from './pipeline/palettes.ts'
import { components, labelPositions, mergeSmall } from './pipeline/regions.ts'

export type ToneLevels = 3 | 4 | 5

// white : black parts painters mix greys from; black is strong, so most steps are mostly white
const RATIOS: [number, number][] = [[1, 0], [16, 1], [8, 1], [4, 1], [2, 1], [1, 1], [1, 2], [0, 1]]
const WHITE = '#f4f4f0', BLACK = '#1e1e1e' // stand-ins without a palette

const lightness = (hex: string) => { const o = new Float32Array(3); rgbToLab(...hexToRgb(hex), o, 0); return o[0] }

/** The white + black mix closest to lightness l, with the palette's white and black when it has them. */
function grey(l: number, palette: Paint[]): Omit<PaintColor, 'label' | 'area'> {
  const wi = palette.reduce((b, p, i) => (lightness(p.hex) > 85 && (b < 0 || lightness(p.hex) > lightness(palette[b].hex)) ? i : b), -1)
  const bi = palette.reduce((b, p, i) => (lightness(p.hex) < 20 && (b < 0 || lightness(p.hex) < lightness(palette[b].hex)) ? i : b), -1)
  const [wh, bh] = [wi >= 0 ? palette[wi].hex : WHITE, bi >= 0 ? palette[bi].hex : BLACK]
  const [zw, zb] = [mixbox.rgbToLatent(...hexToRgb(wh)), mixbox.rgbToLatent(...hexToRgb(bh))]
  let best = RATIOS[0], bestHex = wh, bestD = Infinity
  for (const [a, b] of RATIOS) {
    const hex = rgbToHex(mixbox.latentToRgb(zw.map((v, j) => (v * a + zb[j] * b) / (a + b))))
    const d = Math.abs(lightness(hex) - l)
    if (d < bestD) { bestD = d; best = [a, b]; bestHex = hex }
  }
  const [a, b] = best
  if (!b || !a) {
    const i = a ? wi : bi
    return { hex: a ? wh : bh, name: i >= 0 ? palette[i].name : a ? 'White' : 'Black' }
  }
  return wi >= 0 && bi >= 0
    ? { hex: bestHex, name: '', recipe: [[wi, a], [bi, b]] }
    : { hex: bestHex, name: `White + black, mix ${a} : ${b}` }
}

/**
 * The guide as `levels` tones, T1 darkest: each patch takes the band of its paint's lightness (bands split the
 * used range evenly), tone areas under minArea join a neighbor. Same shape as a guide, so it draws, projects and lists like one.
 */
export function underpainting(r: PipelineResult, levels: ToneLevels, minArea: number, palette: Paint[]): PipelineResult {
  const { width: w, height: h } = r
  const lab = paletteToLab(r.colors.map((c) => hexToRgb(c.hex)))
  const used = [...r.colors.keys()].filter((i) => r.colors[i].area > 0).map((i) => lab[i * 3])
  const lo = Math.min(...used), hi = Math.max(...used)
  const step = Math.max(1e-6, (hi - lo) / levels)
  const band = r.colors.map((_, i) => Math.min(levels - 1, Math.floor((lab[i * 3] - lo) / step)))
  const tone = new Uint8Array(w * h)
  for (let p = 0; p < tone.length; p++) tone[p] = band[r.regionColor[r.region[p]]]
  mergeSmall(tone, w, h, minArea)
  const comp = components(tone, w, h)
  const area = new Array<number>(levels).fill(0)
  for (let p = 0; p < tone.length; p++) area[tone[p]]++
  // tone greys spread from the darkest to the lightest paint, so the ends match them
  const colors = area.map((a, k) => ({ ...grey(lo + (k * (hi - lo)) / (levels - 1), palette), label: `T${k + 1}`, area: a }))
  return { width: w, height: h, region: comp.region, regionColor: comp.color, labels: labelPositions(comp.region, comp.count, w, h), colors, layers: [] }
}
