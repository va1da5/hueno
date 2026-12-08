import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { PipelineResult } from './pipeline/index.ts'
import { guideSvg } from './svg.ts'

test('guideSvg traces region borders as merged runs and labels each region', () => {
  // 3x2: left column is region 0, the rest region 1
  const r: PipelineResult = {
    width: 3, height: 2, layers: [],
    region: Int32Array.from([0, 1, 1, 0, 1, 1]),
    regionColor: Uint8Array.from([0, 1]),
    labels: Float32Array.from([0.5, 1, 1, 2, 1, 1]),
    colors: [{ label: '1', name: '', hex: '#ffffff', area: 2 }, { label: 'M1', name: '', hex: '#000000', area: 4 }],
  }
  const svg = guideSvg(r, 30, 20, 1)
  assert.match(svg, /width="30cm" height="20cm" viewBox="0 0 3 2"/)
  assert.match(svg, /<path d="M1 0v2"/) // one vertical run, no horizontal edges
  assert.equal(svg.match(/<text /g)?.length, 2)
  assert.match(svg, />M1<\/text>/)
  assert.equal(svg.match(/font-size="0.03"/g)?.length, 2) // capped at 2.5 mm: 3 px over 300 mm
})
