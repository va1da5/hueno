import assert from 'node:assert/strict'
import { test } from 'node:test'
import { batch, CM2_PER_ML, formatMl, mlFor, tubeUsage } from './amounts.ts'
import type { PipelineResult } from './pipeline/index.ts'

test('mlFor and formatMl', () => {
  assert.equal(mlFor(100, CM2_PER_ML / 100), 1, '100 px of 0.4 cm² each = 40 cm² = 1 ml')
  assert.deepEqual([0.3, 1.2, 2.8, 14.4].map(formatMl), ['< 1 ml', '~1 ml', '~3 ml', '~14 ml'])
})

test('batch: at least the minimum, split by the ratio', () => {
  const mix = { label: 'M1', name: '', hex: '#888888', area: 0, recipe: [[0, 3], [1, 1]] as [number, number][] }
  assert.deepEqual(batch(mix, 0.2), { total: 2, parts: [1.5, 0.5] })
  assert.deepEqual(batch(mix, 7.3), { total: 7.5, parts: [5.5, 2] }, 'half ml steps')
})

test('tubeUsage adds plain patches, mix batches and layers per tube; one batch per mix', () => {
  const palette = [{ name: 'White', hex: '#ffffff' }, { name: 'Red', hex: '#ff0000' }]
  const mix = { label: 'M1', name: '', hex: '#ff8080', area: 400, recipe: [[0, 1], [1, 1]] as [number, number][] }
  const r = {
    colors: [{ label: '2', name: 'Red', hex: '#ff0000', area: 800 }, mix],
    layers: [{ kind: 'highlights', pixels: new Uint8Array(0), colors: [{ label: '1', name: 'White', hex: '#ffffff', area: 40 }, { ...mix, area: 40 }] }],
  } as unknown as PipelineResult
  const use = tubeUsage(r, palette, 0.1) // 0.1 cm² per px: 400 px = 1 ml
  // red: 2 ml plain + half of the mix batch (440 px = 1.1 ml, below the 2 ml minimum → 2 ml) = 3; white: 0.1 ml + 1
  assert.deepEqual(use.map((v) => Math.round(v * 10) / 10), [1.1, 3])
})
