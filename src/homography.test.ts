import assert from 'node:assert/strict'
import { test } from 'node:test'
import { project, quadMatrix, type Quad } from './homography.ts'

test('quadMatrix maps the element corners onto the quad', () => {
  const w = 300, h = 200
  for (const q of [
    [[10, 20], [310, 20], [310, 220], [10, 220]], // plain move
    [[50, 30], [400, 10], [380, 300], [20, 260]], // keystone
  ] as Quad[]) {
    const m = quadMatrix(q, w, h)
    ;[[0, 0], [w, 0], [w, h], [0, h]].forEach(([x, y], i) => {
      const [px, py] = project(m, x, y)
      assert.ok(Math.abs(px - q[i][0]) < 1e-6 && Math.abs(py - q[i][1]) < 1e-6, `corner ${i}: ${px},${py}`)
    })
  }
})
