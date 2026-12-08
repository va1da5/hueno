import assert from 'node:assert/strict'
import { test } from 'node:test'
import { underpainting } from './underpainting.ts'
import type { PipelineResult } from './pipeline/index.ts'

test('underpainting: patches grouped by lightness, small tone areas merged, greys from the palette', () => {
  // 30x10: three vertical stripes of 10 px (black, mid grey, white paints) and one 2x2 near-black speck in the white stripe
  const W = 30, H = 10
  const region = Int32Array.from({ length: W * H }, (_, p) => Math.floor((p % W) / 10))
  region[5 * W + 25] = region[5 * W + 26] = region[6 * W + 25] = region[6 * W + 26] = 3
  const r = {
    width: W, height: H, region, regionColor: Uint8Array.from([0, 1, 2, 3]), labels: new Float32Array(12), layers: [],
    colors: [
      { label: '1', name: 'Black', hex: '#111111', area: 100 },
      { label: '2', name: 'Grey', hex: '#777777', area: 100 },
      { label: '3', name: 'White', hex: '#fafafa', area: 96 },
      { label: '4', name: 'Dark', hex: '#151515', area: 4 },
    ],
  } as PipelineResult
  const palette = [{ name: 'Titanium White', hex: '#fafafa' }, { name: 'Ivory Black', hex: '#111111' }]
  const t = underpainting(r, 3, 20, palette)
  assert.deepEqual(t.colors.map((c) => c.label), ['T1', 'T2', 'T3'])
  assert.deepEqual(t.colors.map((c) => c.area), [100, 100, 100], 'the speck joined the light tone')
  assert.equal(t.regionColor[t.region[5 * W + 25]], 2)
  assert.equal(t.colors[0].name, 'Ivory Black')
  assert.equal(t.colors[2].name, 'Titanium White')
  assert.deepEqual(t.colors[1].recipe?.map(([i]) => i), [0, 1], 'mid tone is a white + black mix from the palette')
  assert.ok(underpainting(r, 3, 20, []).colors[1].name.startsWith('White + black'), 'no palette: named mix')
})
