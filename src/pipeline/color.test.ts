import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyGains, averageColor, whiteBalance } from './color.ts'

test('averageColor skips transparent pixels', () => {
  const data = new Uint8ClampedArray([100, 0, 0, 255, 200, 0, 0, 255, 9, 9, 9, 0])
  assert.deepEqual(averageColor(data), [150, 0, 0])
})

test('white balance removes a warm color cast', () => {
  const gains = whiteBalance([240, 220, 180]) // white paper under warm light
  assert.deepEqual(applyGains([240, 220, 180], gains), [213, 213, 213])
  const fixed = applyGains([200, 60, 40], gains) // a red swatch under the same light
  assert.ok(fixed[2] > 40 && fixed[0] < 200)
})
