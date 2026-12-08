import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyPatchChange, repaint, split } from './patches.ts'
import type { PipelineResult } from './pipeline/index.ts'

const W = 20, H = 10
/** Left half region 0 (paint 0), right half region 1 (paint 1). */
function guide(): PipelineResult {
  const region = Int32Array.from({ length: W * H }, (_, p) => (p % W < 10 ? 0 : 1))
  return {
    width: W, height: H, region, regionColor: Uint8Array.from([0, 1]), labels: new Float32Array(6), layers: [],
    colors: [{ label: '1', name: 'Red', hex: '#ff0000', area: 100 }, { label: '2', name: 'Blue', hex: '#0000ff', area: 100 }],
  }
}

test('split cuts a patch along the line; repaint one side; undo restores', () => {
  const r0 = guide()
  const line = new Uint8Array(W * H)
  for (let x = 0; x < 10; x++) line[5 * W + x] = 1 // across the left patch
  const s = split(r0, line, 4)!
  assert.ok(s, 'split happened')
  const r1 = s.result
  assert.equal(r1.regionColor.length, 3)
  assert.notEqual(r1.region[2 * W + 3], r1.region[8 * W + 3], 'top and bottom are different patches')
  assert.equal(r1.regionColor[r1.region[8 * W + 3]], 0, 'both keep the paint')
  assert.ok([r1.region[2 * W + 3], r1.region[8 * W + 3]].includes(r1.region[5 * W + 3]), 'line pixels join a side')
  assert.ok(r1.edited)
  assert.ok(r1.labels[2 * 3 + 2] > 0, 'new patch gets a label spot')

  // repaint the bottom piece blue: it touches the blue patch and joins it
  const p = repaint(r1, 3, 8, { label: '2', name: 'Blue', hex: '#0000ff', area: 0 })!
  const r2 = p.result
  assert.equal(r2.region[8 * W + 3], r2.region[8 * W + 15], 'joined the blue patch')
  assert.equal(r2.colors[1].area + r2.colors[0].area, W * H)
  assert.ok(r2.colors[1].area > 100)

  const back = applyPatchChange(applyPatchChange(r2, p.change, true), s.change, true)
  assert.deepEqual([...back.region], [...guide().region], 'undo twice restores the map')
  assert.equal(back.regionColor.length, 2)
})

test('split does nothing for a line that does not cross a patch', () => {
  const line = new Uint8Array(W * H)
  for (let x = 2; x < 6; x++) line[5 * W + x] = 1
  assert.equal(split(guide(), line, 4), null)
})

test('repaint with a new paint adds it; repainting the same paint is a no-op', () => {
  const r = guide()
  assert.equal(repaint(r, 2, 2, r.colors[0]), null)
  const p = repaint(r, 2, 2, { label: 'M1', name: '', hex: '#ff8080', area: 0, recipe: [[0, 1], [1, 1]] })!
  assert.equal(p.result.colors.length, 3)
  assert.equal(p.result.colors[2].area, 100)
  assert.equal(p.result.colors[0].area, 0)
})
