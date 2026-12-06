import { components } from './regions.ts'

/** Square min or max filter of radius r (separable). */
function rank(src: Float32Array, w: number, h: number, r: number, max: boolean): Float32Array {
  const tmp = new Float32Array(src.length), out = new Float32Array(src.length)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = src[y * w + x]
      for (let k = Math.max(0, x - r), e = Math.min(w - 1, x + r); k <= e; k++) {
        const a = src[y * w + k]
        if (max ? a > v : a < v) v = a
      }
      tmp[y * w + x] = v
    }
  }
  for (let x = 0; x < w; x++) {
    for (let y = 0; y < h; y++) {
      let v = tmp[y * w + x]
      for (let k = Math.max(0, y - r), e = Math.min(h - 1, y + r); k <= e; k++) {
        const a = tmp[k * w + x]
        if (max ? a > v : a < v) v = a
      }
      out[y * w + x] = v
    }
  }
  return out
}

/**
 * Thin dark strokes (ink lines, whiskers) that the patches lost: 1 per stroke pixel.
 * A stroke is up to 2r+1 px wide and `contrast` (Lab L) darker than its surroundings (black-hat), with
 * fainter parts (half the contrast) kept where connected;
 * it is kept only where its patch is that much lighter, so lines already painted by a dark patch drop out.
 * Strokes smaller than minPixels are noise.
 */
export function lostLines(L: Float32Array, patchL: Float32Array, w: number, h: number, r: number, contrast: number, minPixels: number): Uint8Array {
  const closed = rank(rank(L, w, h, r, true), w, h, r, false)
  // hysteresis: faint stroke pixels count when connected to clearly dark ones, so lines don't break up
  const mask = new Uint8Array(L.length)
  const strong = new Uint8Array(L.length)
  for (let p = 0; p < L.length; p++) {
    const c = Math.min(closed[p] - L[p], patchL[p] - L[p])
    mask[p] = c > contrast / 2 ? 1 : 0
    strong[p] = c > contrast ? 1 : 0
  }
  const comp = components(mask, w, h)
  const keep = new Uint8Array(comp.count)
  for (let p = 0; p < mask.length; p++) if (strong[p]) keep[comp.region[p]] = 1
  for (let p = 0; p < mask.length; p++) {
    const reg = comp.region[p]
    if (mask[p] && (!keep[reg] || comp.size[reg] < minPixels)) mask[p] = 0
  }
  return mask
}
