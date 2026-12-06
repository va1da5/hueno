import mixbox from 'mixbox'
import { hexToRgb, isWhiteOrBlack, type RGB } from './color.ts'
import type { Paint } from './palettes.ts'

/** [palette index, parts] per paint in the mix. */
export type Recipe = [number, number][]

export interface Candidate {
  rgb: RGB
  recipe: Recipe
}

const RATIOS_2 = [[1, 1], [2, 1], [1, 2], [3, 1], [1, 3]]
const RATIOS_3 = [[1, 1, 1], [2, 1, 1], [1, 2, 1], [1, 1, 2]]

/**
 * Every pure paint plus every 2-paint (and, if maxPaints is 3, 3-paint) mix
 * at practical ratios, mixed with the Mixbox pigment model. Every mix contains
 * white or black: tints and shades are what painters mix reliably.
 */
export function mixCandidates(palette: Paint[], maxPaints: 2 | 3): Candidate[] {
  const latent = palette.map((p) => mixbox.rgbToLatent(...hexToRgb(p.hex)))
  const mix = (paints: number[], parts: number[]): Candidate => {
    const total = parts.reduce((a, b) => a + b)
    const z = new Array<number>(mixbox.LATENT_SIZE).fill(0)
    paints.forEach((p, k) => latent[p].forEach((v, j) => (z[j] += (v * parts[k]) / total)))
    return { rgb: mixbox.latentToRgb(z), recipe: paints.map((p, k) => [p, parts[k]]) }
  }
  const n = palette.length
  const out: Candidate[] = palette.map((p, i) => ({ rgb: hexToRgb(p.hex), recipe: [[i, 1]] }))
  const wb = palette.map((p) => isWhiteOrBlack(p.hex))
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (wb[i] || wb[j]) for (const r of RATIOS_2) out.push(mix([i, j], r))
      if (maxPaints === 3) {
        for (let k = j + 1; k < n; k++) if (wb[i] || wb[j] || wb[k]) for (const r of RATIOS_3) out.push(mix([i, j, k], r))
      }
    }
  }
  return out
}
