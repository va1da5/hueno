import assert from 'node:assert/strict'
import { test } from 'node:test'
import { CENTER_CROP, cropRect } from './crop.ts'

test('cropRect centers the largest fitting crop by default', () => {
  assert.deepEqual(cropRect(2000, 1000, 1, CENTER_CROP), { sx: 500, sy: 0, sw: 1000, sh: 1000 })
})

test('cropRect zooms and stays inside the photo', () => {
  assert.deepEqual(cropRect(2000, 1000, 1, { x: 0.5, y: 0.5, zoom: 2 }), { sx: 750, sy: 250, sw: 500, sh: 500 })
  assert.deepEqual(cropRect(2000, 1000, 1, { x: 0, y: 1, zoom: 2 }), { sx: 0, sy: 500, sw: 500, sh: 500 })
  assert.deepEqual(cropRect(2000, 1000, 1, { x: 1, y: 0, zoom: 1 }), { sx: 1000, sy: 0, sw: 1000, sh: 1000 })
})
