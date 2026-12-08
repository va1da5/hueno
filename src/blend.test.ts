import assert from 'node:assert/strict'
import { test } from 'node:test'
import { blendEdges } from './blend.ts'
import type { PipelineResult } from './pipeline/index.ts'

const W = 60, H = 20
/** Left half paint 0, right half paint 1 (two close greys); photo lightness per column from `photoL`. */
function setup(photoL: (x: number) => number, hexB = '#8a8a8a') {
  const region = Int32Array.from({ length: W * H }, (_, p) => (p % W < 30 ? 0 : 1))
  const r = {
    width: W, height: H, region, regionColor: Uint8Array.from([0, 1]), labels: new Float32Array(6), layers: [],
    colors: [{ label: '1', name: '', hex: '#6e6e6e', area: 600 }, { label: '2', name: '', hex: hexB, area: 600 }],
  } as PipelineResult
  const lab = new Float32Array(W * H * 3)
  for (let p = 0; p < W * H; p++) lab[p * 3] = photoL(p % W)
  return { r, lab }
}

test('a smooth gradient cut into two paints becomes a blend edge between them', () => {
  const { r, lab } = setup((x) => 40 + x * 0.5) // ~1.5 L per 3 px
  const b = blendEdges(r, lab, 1, 5)
  assert.equal(b.mask[10 * W + 29], 1)
  assert.deepEqual(b.pairs, [[0, 1]])
})

test('a hard edge in the photo stays a hard border', () => {
  const { r, lab } = setup((x) => (x < 30 ? 45 : 57))
  assert.equal(blendEdges(r, lab, 1, 5).mask[10 * W + 29], 0)
})

test('paints too different are not blended, short runs are dropped', () => {
  const far = setup((x) => 40 + x * 0.5, '#f0f0f0')
  assert.equal(blendEdges(far.r, far.lab, 2, 5).pairs.length, 0)
  const near = setup((x) => 40 + x * 0.5)
  assert.equal(blendEdges(near.r, near.lab, 1, H + 1).pairs.length, 0, 'a 20 px run is shorter than 21')
})
