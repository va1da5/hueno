export type Quad = [number, number][] // corners clockwise from top-left

/**
 * CSS matrix3d that maps a w×h element (transform-origin 0 0) onto quad.
 * Square-to-quad projective mapping (Heckbert 1989).
 */
export function quadMatrix(q: Quad, w: number, h: number): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q
  const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3
  const dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3
  const den = dx1 * dy2 - dx2 * dy1
  const g = (dx3 * dy2 - dx2 * dy3) / den
  const k = (dx1 * dy3 - dx3 * dy1) / den
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3
  const d = y1 - y0 + g * y1, e = y3 - y0 + k * y3
  // column-major; u = x / w, v = y / h
  return [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1]
}

/** Apply a matrix3d (as above) to an element point, for tests. */
export function project(m: number[], x: number, y: number): [number, number] {
  const wq = m[3] * x + m[7] * y + m[15]
  return [(m[0] * x + m[4] * y + m[12]) / wq, (m[1] * x + m[5] * y + m[13]) / wq]
}
