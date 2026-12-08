import assert from 'node:assert/strict'
import { test } from 'node:test'
import { brushHints, flatFor, roundFor } from './brushes.ts'
import type { PipelineResult } from './pipeline/index.ts'

test('roundFor and flatFor', () => {
  assert.equal(roundFor(1), 'liner or round #0')
  assert.equal(roundFor(3), 'round #4')
  assert.equal(roundFor(40), 'round #10')
  assert.equal(flatFor(30), 12)
  assert.equal(flatFor(8), null)
})

test('brushHints: narrow patches pick the round, the big area picks the flat', () => {
  // paint 0: one big patch (radius 20 px) and nine small ones (radius 2 px); paint 1 unused; 1 px = 1 mm
  const regionColor = Uint8Array.from(Array(10).fill(0))
  const labels = new Float32Array(30)
  labels[2] = 20
  for (let k = 1; k < 10; k++) labels[k * 3 + 2] = 2
  const region = new Int32Array(1000 + 9 * 10)
  for (let p = 1000; p < region.length; p++) region[p] = 1 + Math.floor((p - 1000) / 10) // big patch 1000 px, small ones 10 px
  const r = { region, regionColor, labels, colors: [{ area: 1090 }, { area: 0 }] } as unknown as PipelineResult
  const [h, none] = brushHints(r, 1)
  assert.equal(none, null)
  assert.deepEqual(h, { narrowMm: 4, small: 'round #6', flatMm: 18 })
})
