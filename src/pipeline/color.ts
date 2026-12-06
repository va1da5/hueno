export type RGB = [number, number, number]

export function hexToRgb(hex: string): RGB {
  const n = parseInt(hex.replace('#', ''), 16)
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

export function rgbToHex([r, g, b]: RGB): string {
  return '#' + [r, g, b].map((c) => Math.round(c).toString(16).padStart(2, '0')).join('')
}

export function isHex(s: string): boolean {
  return /^#?[0-9a-f]{6}$/i.test(s.trim())
}

const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)
const f = (t: number) => (t > 216 / 24389 ? Math.cbrt(t) : ((24389 / 27) * t + 16) / 116)

/** sRGB (D65) to CIELAB, written into out[o..o+2]. */
export function rgbToLab(r: number, g: number, b: number, out: Float32Array, o: number): void {
  const R = lin(r), G = lin(g), B = lin(b)
  const x = f((0.4124 * R + 0.3576 * G + 0.1805 * B) / 0.95047)
  const y = f(0.2126 * R + 0.7152 * G + 0.0722 * B)
  const z = f((0.0193 * R + 0.1192 * G + 0.9505 * B) / 1.08883)
  out[o] = 116 * y - 16
  out[o + 1] = 500 * (x - y)
  out[o + 2] = 200 * (y - z)
}

/** RGBA pixels to a packed Lab array (3 floats per pixel). */
export function imageToLab(data: Uint8ClampedArray): Float32Array {
  const n = data.length / 4
  const lab = new Float32Array(n * 3)
  const cache = new Map<number, number>() // photos repeat colors a lot
  for (let i = 0; i < n; i++) {
    const key = (data[i * 4] << 16) | (data[i * 4 + 1] << 8) | data[i * 4 + 2]
    const hit = cache.get(key)
    if (hit !== undefined) {
      lab.copyWithin(i * 3, hit * 3, hit * 3 + 3)
    } else {
      rgbToLab(data[i * 4], data[i * 4 + 1], data[i * 4 + 2], lab, i * 3)
      cache.set(key, i)
    }
  }
  return lab
}

export function paletteToLab(palette: RGB[]): Float32Array {
  const lab = new Float32Array(palette.length * 3)
  palette.forEach(([r, g, b], i) => rgbToLab(r, g, b, lab, i * 3))
  return lab
}

function nearest(lab: Float32Array, i: number, centers: Float32Array, allowed: number[]): number {
  let best = allowed[0], bestD = Infinity
  for (const c of allowed) {
    const dl = lab[i * 3] - centers[c * 3], da = lab[i * 3 + 1] - centers[c * 3 + 1], db = lab[i * 3 + 2] - centers[c * 3 + 2]
    const d = dl * dl + da * da + db * db
    if (d < bestD) { bestD = d; best = c }
  }
  return best
}

/** Assign every pixel to its nearest allowed palette color (CIE76). */
export function mapToPalette(lab: Float32Array, centers: Float32Array, allowed: number[]): Uint8Array {
  const n = lab.length / 3
  const out = new Uint8Array(n)
  for (let i = 0; i < n; i++) out[i] = nearest(lab, i, centers, allowed)
  return out
}

/** Deterministic pixel sample so the same input always gives the same result. */
function sample(n: number, max: number): number[] {
  const step = Math.max(1, Math.floor(n / max))
  const idx: number[] = []
  for (let i = Math.floor(step / 2); i < n; i += step) idx.push(i)
  return idx
}

/** k-means in Lab on a pixel sample. Returns the cluster colors as RGB means. */
export function kmeans(lab: Float32Array, data: Uint8ClampedArray, k: number, iterations = 20): RGB[] {
  const idx = sample(lab.length / 3, 20000)
  const centers = new Float32Array(k * 3)
  // k-means++ style init: farthest-point seeding (deterministic)
  centers.set(lab.subarray(idx[0] * 3, idx[0] * 3 + 3), 0)
  const dist = new Float32Array(idx.length).fill(Infinity)
  for (let c = 1; c < k; c++) {
    let far = 0
    idx.forEach((p, j) => {
      const dl = lab[p * 3] - centers[(c - 1) * 3], da = lab[p * 3 + 1] - centers[(c - 1) * 3 + 1], db = lab[p * 3 + 2] - centers[(c - 1) * 3 + 2]
      dist[j] = Math.min(dist[j], dl * dl + da * da + db * db)
      if (dist[j] > dist[far]) far = j
    })
    centers.set(lab.subarray(idx[far] * 3, idx[far] * 3 + 3), c * 3)
  }
  const all = [...Array(k).keys()]
  const assign = new Uint8Array(idx.length)
  for (let it = 0; it < iterations; it++) {
    const sum = new Float64Array(k * 3), cnt = new Uint32Array(k)
    idx.forEach((p, j) => {
      const c = (assign[j] = nearest(lab, p, centers, all))
      sum[c * 3] += lab[p * 3]; sum[c * 3 + 1] += lab[p * 3 + 1]; sum[c * 3 + 2] += lab[p * 3 + 2]; cnt[c]++
    })
    for (let c = 0; c < k; c++) if (cnt[c]) for (let j = 0; j < 3; j++) centers[c * 3 + j] = sum[c * 3 + j] / cnt[c]
  }
  const rgb = new Float64Array(k * 3), cnt = new Uint32Array(k)
  idx.forEach((p, j) => {
    const c = assign[j]
    for (let t = 0; t < 3; t++) rgb[c * 3 + t] += data[p * 4 + t]
    cnt[c]++
  })
  return all.filter((c) => cnt[c]).map((c) => [rgb[c * 3] / cnt[c], rgb[c * 3 + 1] / cnt[c], rgb[c * 3 + 2] / cnt[c]] as RGB)
}

/**
 * Pick the `k` palette colors that best represent the image: start with all,
 * repeatedly drop the least-used one and reassign (on a sample, for speed).
 */
export function choosePaletteSubset(lab: Float32Array, centers: Float32Array, k: number): number[] {
  const idx = sample(lab.length / 3, 20000)
  const allowed = [...Array(centers.length / 3).keys()]
  while (allowed.length > k) {
    const cnt = new Uint32Array(centers.length / 3)
    for (const p of idx) cnt[nearest(lab, p, centers, allowed)]++
    let worst = 0
    allowed.forEach((c, j) => { if (cnt[c] < cnt[allowed[worst]]) worst = j })
    allowed.splice(worst, 1)
  }
  return allowed
}

/** Mean color of RGBA pixels, skipping transparent ones (getImageData outside the canvas). */
export function averageColor(data: Uint8ClampedArray): RGB {
  const s = [0, 0, 0]
  let n = 0
  for (let i = 0; i < data.length; i += 4) {
    if (!data[i + 3]) continue
    s[0] += data[i]; s[1] += data[i + 1]; s[2] += data[i + 2]; n++
  }
  return n ? [s[0] / n, s[1] / n, s[2] / n] : [0, 0, 0]
}

/** Per-channel gains that turn a photographed white/grey reference neutral (keeps its brightness). */
export function whiteBalance(ref: RGB): RGB {
  const m = (ref[0] + ref[1] + ref[2]) / 3
  return ref.map((c) => m / Math.max(1, c)) as RGB
}

export const applyGains = (c: RGB, g: RGB): RGB => c.map((v, i) => Math.min(255, Math.round(v * g[i]))) as RGB

/** White or black by color, not name: very light or very dark with almost no tint. */
export function isWhiteOrBlack(hex: string): boolean {
  const lab = new Float32Array(3)
  rgbToLab(...hexToRgb(hex), lab, 0)
  return Math.hypot(lab[1], lab[2]) < 10 && (lab[0] > 85 || lab[0] < 20)
}
