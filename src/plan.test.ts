import assert from 'node:assert/strict'
import { test } from 'node:test'
import { doneNext, paintingOrder } from './plan.ts'
import type { PipelineResult } from './pipeline/index.ts'

test('paintingOrder: big patches first, unused paints out, layers last', () => {
  const r = {
    width: 10, height: 10, region: new Int32Array(100),
    regionColor: Uint8Array.from([0, 1, 1, 1, 0]),
    labels: Float32Array.from([0, 0, 2, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -0.5]), // region 4 merged away
    colors: [
      { label: '1', name: '', hex: '#000000', area: 40 }, // one live patch of 40
      { label: '2', name: '', hex: '#111111', area: 60 }, // three patches of 20
      { label: '3', name: '', hex: '#222222', area: 0 },
    ],
    layers: [
      { kind: 'lines', pixels: new Uint8Array(100), colors: [] },
      { kind: 'highlights', pixels: new Uint8Array(100), colors: [{ label: '1', name: '', hex: '#000000', area: 3 }] },
    ],
  } as PipelineResult
  assert.deepEqual(paintingOrder(r), [0, 1, -2])
})

test('doneNext ticks the selection and moves on; nothing left at the end', () => {
  const step = doneNext([0, 1, -2], new Set([1]), new Set([0]))
  assert.deepEqual([...step.done].sort(), [0, 1])
  assert.equal(step.next, -2)
  assert.equal(doneNext([0, 1], new Set(), new Set()).next, 0, 'nothing selected: start at the first')
  assert.equal(doneNext([0], new Set(), new Set([0])).next, undefined)
})
