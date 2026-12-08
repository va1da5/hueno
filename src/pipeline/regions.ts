/**
 * Mode filter over a (2*radius+1)² window on a color-index map: removes speckle
 * and jagged edges; bigger windows round outlines. Only pixels in `mask` change, if given.
 */
export function majorityFilter(src: Uint8Array, w: number, h: number, mask?: Uint8Array, radius = 1): Uint8Array {
  const out = new Uint8Array(src.length)
  const cnt = new Uint8Array(256)
  const nb: number[] = []
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (mask && !mask[y * w + x]) { out[y * w + x] = src[y * w + x]; continue }
      nb.length = 0
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.min(h - 1, Math.max(0, y + dy))
        for (let dx = -radius; dx <= radius; dx++) {
          const c = src[yy * w + Math.min(w - 1, Math.max(0, x + dx))]
          cnt[c]++
          nb.push(c)
        }
      }
      let best = src[y * w + x]
      for (const c of nb) if (cnt[c] > cnt[best]) best = c // ties keep the current color
      out[y * w + x] = best
      for (const c of nb) cnt[c] = 0
    }
  }
  return out
}

export interface Components {
  region: Int32Array // region id per pixel
  count: number
  size: Int32Array
  color: Uint8Array // color index per region
  order: Int32Array // pixel indices grouped by region
  start: Int32Array // region r owns order[start[r] .. start[r+1])
}

/** 4-connected regions of equal color. */
export function components(labels: Uint8Array, w: number, h: number): Components {
  const n = w * h
  const region = new Int32Array(n).fill(-1)
  const order = new Int32Array(n)
  const starts: number[] = []
  const colors: number[] = []
  let pos = 0
  for (let s = 0; s < n; s++) {
    if (region[s] !== -1) continue
    const r = starts.length
    starts.push(pos)
    colors.push(labels[s])
    region[s] = r
    order[pos++] = s
    // order doubles as the BFS queue
    for (let q = pos - 1; q < pos; q++) {
      const p = order[q], x = p % w, c = labels[p]
      if (x > 0 && region[p - 1] === -1 && labels[p - 1] === c) { region[p - 1] = r; order[pos++] = p - 1 }
      if (x < w - 1 && region[p + 1] === -1 && labels[p + 1] === c) { region[p + 1] = r; order[pos++] = p + 1 }
      if (p >= w && region[p - w] === -1 && labels[p - w] === c) { region[p - w] = r; order[pos++] = p - w }
      if (p < n - w && region[p + w] === -1 && labels[p + w] === c) { region[p + w] = r; order[pos++] = p + w }
    }
  }
  starts.push(n)
  const start = Int32Array.from(starts)
  const size = new Int32Array(colors.length)
  for (let r = 0; r < colors.length; r++) size[r] = start[r + 1] - start[r]
  return { region, count: colors.length, size, color: Uint8Array.from(colors), order, start }
}

/**
 * Recolor regions smaller than minArea to the neighbor color they share the
 * longest border with, smallest first. Regions mostly inside `bgMask` use
 * minArea * bgFactor, mostly inside `fineMask` minArea * fineFactor. Mutates labels.
 */
export function mergeSmall(labels: Uint8Array, w: number, h: number, minArea: number, bgMask?: Uint8Array, bgFactor = 1, fineMask?: Uint8Array, fineFactor = 1): void {
  const n = w * h
  const votes = new Uint32Array(256)
  for (let pass = 0; pass < 20; pass++) {
    const c = components(labels, w, h)
    const small: number[] = []
    for (let r = 0; r < c.count; r++) {
      let limit = minArea
      if (bgMask && c.size[r] < minArea * bgFactor) {
        let bg = 0
        for (let k = c.start[r]; k < c.start[r + 1]; k++) bg += bgMask[c.order[k]]
        if (bg * 2 > c.size[r]) limit = minArea * bgFactor
      }
      // regions mostly in `fineMask` (painted "more detail") may be smaller
      if (fineMask && limit === minArea && c.size[r] < minArea) {
        let fine = 0
        for (let k = c.start[r]; k < c.start[r + 1]; k++) fine += fineMask[c.order[k]]
        if (fine * 2 > c.size[r]) limit = minArea * fineFactor
      }
      if (c.size[r] < limit) small.push(r)
    }
    if (!small.length || c.count === 1) return
    small.sort((a, b) => c.size[a] - c.size[b])
    for (const r of small) {
      const touched: number[] = []
      const vote = (q: number) => {
        if (c.region[q] === r) return
        if (votes[labels[q]]++ === 0) touched.push(labels[q])
      }
      for (let k = c.start[r]; k < c.start[r + 1]; k++) {
        const p = c.order[k], x = p % w
        if (x > 0) vote(p - 1)
        if (x < w - 1) vote(p + 1)
        if (p >= w) vote(p - w)
        if (p < n - w) vote(p + w)
      }
      if (!touched.length) continue
      let best = touched[0]
      for (const t of touched) if (votes[t] > votes[best]) best = t
      for (const t of touched) votes[t] = 0
      for (let k = c.start[r]; k < c.start[r + 1]; k++) labels[c.order[k]] = best
    }
  }
}

/**
 * Best label spot per region: the pixel farthest from any region border
 * (chamfer distance transform). Returns [x, y, radius] triples per region.
 */
export function labelPositions(region: Int32Array, count: number, w: number, h: number): Float32Array {
  const n = w * h
  const d = new Float32Array(n)
  for (let p = 0; p < n; p++) {
    const x = p % w, y = (p / w) | 0, r = region[p]
    const edge = x === 0 || y === 0 || x === w - 1 || y === h - 1 ||
      region[p - 1] !== r || region[p + 1] !== r || region[p - w] !== r || region[p + w] !== r
    d[p] = edge ? 0 : Infinity
  }
  const S = Math.SQRT2
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const p = y * w + x
      d[p] = Math.min(d[p], d[p - 1] + 1, d[p - w] + 1, d[p - w - 1] + S, d[p - w + 1] + S)
    }
  }
  for (let y = h - 2; y >= 1; y--) {
    for (let x = w - 2; x >= 1; x--) {
      const p = y * w + x
      d[p] = Math.min(d[p], d[p + 1] + 1, d[p + w] + 1, d[p + w + 1] + S, d[p + w - 1] + S)
    }
  }
  const out = new Float32Array(count * 3).fill(-1)
  for (let p = 0; p < n; p++) {
    const r = region[p]
    if (d[p] > out[r * 3 + 2]) {
      out[r * 3] = p % w
      out[r * 3 + 1] = (p / w) | 0
      out[r * 3 + 2] = d[p]
    }
  }
  for (let r = 0; r < count; r++) out[r * 3 + 2] += 0.5
  return out
}
