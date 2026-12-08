// Run: node --test src/pipeline/
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { runPipeline } from './index.ts'
import { isWhiteOrBlack } from './color.ts'
import { mixCandidates } from './mix.ts'
import { DEFAULT_PALETTE } from './palettes.ts'

/** 60x40: left half red, right half blue, a 2x2 green speck in the red half. */
function image() {
  const w = 60, h = 40
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const speck = x >= 10 && x < 12 && y >= 10 && y < 12
      data.set(speck ? [0, 200, 0, 255] : x < 30 ? [220, 20, 30, 255] : [30, 40, 200, 255], i)
    }
  }
  return { data, width: w, height: h }
}

test('auto palette: speck is merged, two regions with labels inside them', () => {
  const r = runPipeline({ ...image(), palette: null, mixing: 0, numColors: 3, minArea: 10, background: null, smoothing: 0 })
  assert.equal(r.regionColor.length, 2)
  assert.equal(r.colors.length, 2)
  assert.equal(r.colors.reduce((s, c) => s + c.area, 0), 60 * 40)
  for (let reg = 0; reg < 2; reg++) {
    const [x, y, rad] = r.labels.subarray(reg * 3, reg * 3 + 3)
    assert.equal(r.region[y * 60 + x], reg)
    assert.ok(rad > 10, `radius ${rad}`)
  }
})

test('fixed palette: limits colors and keeps paint numbers', () => {
  const palette = [
    { name: 'White', hex: '#ffffff' },
    { name: 'Red', hex: '#ff0000' },
    { name: 'Green', hex: '#00ff00' },
    { name: 'Blue', hex: '#0000ff' },
  ]
  const r = runPipeline({ ...image(), palette, mixing: 0, numColors: 2, minArea: 1, background: null, smoothing: 0 })
  assert.deepEqual(r.colors.map((c) => [c.label, c.name]), [['2', 'Red'], ['4', 'Blue']])
})

test('mixing: light blue from white + blue becomes a mix with a recipe', () => {
  const w = 20, h = 20
  const data = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) data.set([150, 175, 230, 255], i * 4)
  const palette = [
    { name: 'White', hex: '#f4f4f0' },
    { name: 'Ultramarine', hex: '#283c9c' },
  ]
  const r = runPipeline({ data, width: w, height: h, palette, mixing: 2, numColors: 1, minArea: 1, background: null, smoothing: 0 })
  assert.equal(r.colors.length, 1)
  assert.equal(r.colors[0].label, 'M1')
  assert.deepEqual(r.colors[0].recipe?.map(([p]) => p).sort(), [0, 1])
})

test('mixing: every mix contains white or black', () => {
  assert.deepEqual(DEFAULT_PALETTE.filter((p) => isWhiteOrBlack(p.hex)).map((p) => p.name), ['Titanium White', 'Ivory Black'])
  const mixes = mixCandidates(DEFAULT_PALETTE, 3).filter((c) => c.recipe.length > 1)
  assert.ok(mixes.length > 0)
  for (const m of mixes) assert.ok(m.recipe.some(([p]) => isWhiteOrBlack(DEFAULT_PALETTE[p].hex)), JSON.stringify(m.recipe))
})

test('mixing: palette without white or black falls back to pure paints', () => {
  const palette = [{ name: 'Red', hex: '#c8202a' }, { name: 'Blue', hex: '#283c9c' }]
  assert.equal(mixCandidates(palette, 3).length, 2)
})

test('background simplification: merges background patches, keeps subject detail', () => {
  // 96x96 checkerboard of 8x8 blocks: red/blue outside, green/yellow in the middle
  const w = 96, h = 96
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const odd = ((x >> 3) + (y >> 3)) % 2
      const inside = x >= 32 && x < 64 && y >= 32 && y < 64
      data.set(inside ? (odd ? [40, 160, 40, 255] : [240, 220, 40, 255]) : odd ? [220, 20, 30, 255] : [30, 40, 200, 255], (y * w + x) * 4)
    }
  }
  const base = { data, width: w, height: h, palette: null, mixing: 0 as const, numColors: 4, minArea: 40 }
  const plain = runPipeline({ ...base, data: data.slice(), background: null, smoothing: 0 })
  // subject ellipse just around the middle square
  const simple = runPipeline({ ...base, data: data.slice(), background: { cx: 0.5, cy: 0.5, rx: 0.24, ry: 0.24, strength: 2 }, smoothing: 0 })
  const subjectRegions = (r: typeof plain) => new Set([...Array(32 * 32).keys()].map((i) => r.region[(32 + (i >> 5)) * w + 32 + (i & 31)])).size
  assert.equal(plain.regionColor.length, 144)
  assert.ok(simple.regionColor.length < plain.regionColor.length / 2, `${simple.regionColor.length} regions`)
  assert.equal(subjectRegions(simple), 16)
})

test('smoothing: straightens a jagged border', () => {
  // red | blue split at x=32, with 3-row teeth sticking 3px into the blue side
  const w = 64, h = 64
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const edge = 32 + (Math.floor(y / 3) % 2 ? 3 : 0)
      data.set(x < edge ? [220, 20, 30, 255] : [30, 40, 200, 255], (y * w + x) * 4)
    }
  }
  const base = { width: w, height: h, palette: null, mixing: 0 as const, numColors: 2, minArea: 1, background: null }
  const borderLength = (r: ReturnType<typeof runPipeline>) => {
    let n = 0
    for (let p = 0; p < w * h; p++) if (p % w < w - 1 && r.region[p] !== r.region[p + 1]) n++
    for (let p = 0; p < w * (h - 1); p++) if (r.region[p] !== r.region[p + w]) n++
    return n
  }
  const plain = borderLength(runPipeline({ ...base, data: data.slice(), smoothing: 0 }))
  const smooth = borderLength(runPipeline({ ...base, data: data.slice(), smoothing: 2 }))
  // a straight line would be 64; the teeth roughly double that
  assert.ok(plain > 110, `plain ${plain}`)
  assert.ok(smooth < plain * 0.75, `plain ${plain}, smooth ${smooth}`)
})

test('lines: a thin dark line inside a light area comes back as a line layer in the darkest color', () => {
  // 60x40 light yellow, a 2 px dark line across the middle, a dark block on the right
  const w = 60, h = 40
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const dark = (y === 20 || y === 21) && x >= 5 && x < 40 || x >= 45
      data.set(dark ? [20, 20, 20, 255] : [240, 210, 80, 255], (y * w + x) * 4)
    }
  }
  const input = { data, width: w, height: h, palette: null, mixing: 0 as const, numColors: 2, minArea: 100, background: null, smoothing: 0 as const }
  const r = runPipeline({ ...input, lines: 1 })
  const lines = r.layers.find((l) => l.kind === 'lines')
  assert.ok(lines, 'line layer exists')
  assert.equal(lines.pixels[20 * w + 20], 1, 'swallowed line is kept')
  assert.equal(lines.pixels[10 * w + 50], 0, 'dark block is a patch, not a line')
  assert.ok(lines.colors[0].hex < '#40', 'line paint is the dark color')
  assert.deepEqual(runPipeline(input).layers, [], 'off by default')
})

test('highlights: a small light spot on a dark area comes back in the light paint, a light block stays a patch', () => {
  // 60x40 dark blue, a 3x3 near-white spot at (15, 15), a white block on the right
  const w = 60, h = 40
  const data = new Uint8ClampedArray(w * h * 4)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const spot = x >= 14 && x < 17 && y >= 14 && y < 17
      data.set(spot ? [225, 225, 230, 255] : x >= 45 ? [250, 250, 250, 255] : [20, 30, 70, 255], (y * w + x) * 4)
    }
  }
  const input = { data, width: w, height: h, palette: null, mixing: 0 as const, numColors: 2, minArea: 100, background: null, smoothing: 0 as const }
  const r = runPipeline({ ...input, highlights: 1 })
  const hl = r.layers.find((l) => l.kind === 'highlights')
  assert.ok(hl, 'highlight layer exists')
  assert.ok(hl.pixels[15 * w + 15] > 0, 'spot is kept')
  assert.equal(hl.pixels[20 * w + 50], 0, 'light block is a patch, not a highlight')
  assert.ok(hl.colors[hl.pixels[15 * w + 15] - 1].hex > '#e0', 'highlight paint is the light color')
})

test('detail mask: "more detail" keeps a speck the size filter would merge, "less detail" merges it', () => {
  // a 3x3 green speck in the red half: smoothing trims it to 5 px, below minArea 10 but above a quarter of it
  const data = image().data
  for (let y = 20; y < 23; y++) for (let x = 15; x < 18; x++) data.set([0, 200, 0, 255], (y * 60 + x) * 4)
  const base = { width: 60, height: 40, palette: null, mixing: 0 as const, numColors: 3, minArea: 10, background: null, smoothing: 0 as const }
  const detail = new Uint8Array(60 * 40)
  for (let y = 18; y < 25; y++) for (let x = 13; x < 20; x++) detail[y * 60 + x] = 1
  const kept = runPipeline({ ...base, data: data.slice(), detail })
  const merged = runPipeline({ ...base, data: data.slice() })
  assert.notEqual(kept.region[21 * 60 + 16], kept.region[21 * 60 + 25], 'more detail: speck is its own patch')
  assert.equal(merged.region[21 * 60 + 16], merged.region[21 * 60 + 25], 'normal: speck merged')
  const less = runPipeline({ ...base, data: data.slice(), detail: detail.map((v) => (v ? 2 : 0)) })
  assert.equal(less.region[21 * 60 + 16], less.region[21 * 60 + 25], 'less detail: merged')
})
