import assert from 'node:assert/strict'
import { test } from 'node:test'
import { mergeLayers, nearestPaint, parseEdits, recount, relabel, segment, stamp, strokeAt, type Edits } from './layers.ts'
import type { PipelineResult } from './pipeline/index.ts'

const W = 20, H = 10

function guide(colors: PipelineResult['colors']): PipelineResult {
  return { width: W, height: H, region: new Int32Array(W * H), regionColor: Uint8Array.from([0]), labels: new Float32Array(3), colors, layers: [] }
}

test('stamp, segment and undo record: only changed pixels, first old value kept', () => {
  const px = new Uint8Array(W * H)
  const before = new Map<number, number>()
  stamp(px, W, H, 5.5, 5.5, 0.4, 2, before)
  assert.deepEqual([...before.keys()], [5 * W + 5], 'a tiny brush paints the pixel under it')
  segment(px, W, H, 2.5, 2.5, 12.5, 2.5, 1, 1, before)
  for (let x = 2; x <= 12; x++) assert.equal(px[2 * W + x], 1, `x ${x}`)
  assert.equal(px[5 * W + 5], 2, 'other pixels untouched')
  stamp(px, W, H, 5.5, 2.5, 1, 3, before) // paints over the line
  assert.equal(before.get(2 * W + 5), 0, 'undo goes back to before the whole stroke')
})

test('strokeAt finds one 8-connected stroke, nothing on empty pixels', () => {
  const px = new Uint8Array(W * H)
  px[0] = px[W + 1] = px[2 * W + 2] = 1 // diagonal
  px[9] = 1 // separate
  assert.deepEqual(strokeAt(px, W, H, 1.5, 1.5).sort((a, b) => a - b), [0, W + 1, 2 * W + 2])
  assert.deepEqual(strokeAt(px, W, H, 5, 5), [])
})

test('mergeLayers: edited layer wins, missing kinds are empty', () => {
  const r = guide([{ label: '1', name: '', hex: '#000000', area: 200 }])
  r.layers = [{ kind: 'lines', pixels: new Uint8Array(W * H).fill(1), colors: [{ ...r.colors[0] }] }]
  const edited = { kind: 'highlights' as const, pixels: new Uint8Array(W * H), colors: [] }
  const [lines, hl] = mergeLayers(r, { width: W, height: H, palette: [], layers: { highlights: edited } })
  assert.equal(lines, r.layers[0])
  assert.equal(hl, edited)
  assert.equal(mergeLayers(r, { width: W + 1, height: H, palette: [], layers: { highlights: edited } })[1].colors.length, 0, 'edits of another size are ignored')
})

test('nearestPaint picks a pure paint when close, a labelled mix otherwise', () => {
  const palette = [{ name: 'White', hex: '#ffffff' }, { name: 'Red', hex: '#d02020' }]
  const r = guide([{ label: '2', name: 'Red', hex: '#d02020', area: 200 }, { label: 'M1', name: '', hex: '#e08080', area: 0, recipe: [[0, 1], [1, 1]] }])
  assert.equal(nearestPaint([250, 250, 250], r, palette, 2, r.colors).label, '1', 'unused palette paint keeps its number')
  const pink = nearestPaint([240, 190, 190], r, palette, 2, r.colors)
  assert.ok(pink.recipe && pink.label === 'M2', `got ${pink.label}`)
  assert.equal(nearestPaint([200, 30, 30], r, [], 0, r.colors).label, '2', 'no palette: guide colors only')
})

test('relabel follows the new guide labels, keeps a dropped mix, merges colors that meet', () => {
  const palette = [{ name: 'White', hex: '#ffffff' }, { name: 'Red', hex: '#d02020' }]
  const pixels = new Uint8Array(W * H)
  pixels[0] = 1; pixels[1] = 2; pixels[2] = 3; pixels[3] = 4
  const e: Edits = {
    width: W, height: H, palette, layers: {
      lines: {
        kind: 'lines', pixels, colors: [
          { label: 'M1', name: '', hex: '#e08080', area: 1, recipe: [[0, 1], [1, 1]] }, // still in the new guide, as M2
          { label: 'M2', name: '', hex: '#f0c0c0', area: 1, recipe: [[0, 3], [1, 1]] }, // dropped by the guide
          { label: '7', name: 'Gone', hex: '#a01010', area: 1 }, // paint no longer there: nearest guide color
          { label: '2', name: 'Red', hex: '#d02020', area: 1 },
        ],
      },
    },
  }
  const r = guide([{ label: '2', name: 'Red', hex: '#d02020', area: 100 }, { label: 'M2', name: '', hex: '#e08080', area: 100, recipe: [[0, 1], [1, 1]] }])
  const out = relabel(e, r, palette)!
  const l = out.layers.lines!
  assert.deepEqual(l.colors.map((c) => c.label), ['M2', 'M3', '2', '2'])
  assert.equal(l.pixels[3], 3, 'the second red merged into the first')
  assert.deepEqual(l.colors.map((c) => c.area), [1, 1, 2, 0])
  assert.equal(relabel(e, { ...r, width: W + 1 }, palette), null, 'another picture size drops the edits')
})

test('parseEdits rejects records that do not fit', () => {
  const ok = { width: W, height: H, palette: [], layers: { lines: { kind: 'lines', pixels: new Uint8Array(W * H), colors: [] } } }
  assert.ok(parseEdits(ok, W, H))
  assert.equal(parseEdits(ok, W, H + 1), null)
  assert.equal(parseEdits({ ...ok, layers: { lines: { pixels: new Uint8Array(3), colors: [] } } }, W, H), null)
  assert.equal(parseEdits(null, W, H), null)
})

test('recount counts pixels per color', () => {
  const l = { kind: 'lines' as const, pixels: Uint8Array.from([0, 1, 1, 2]), colors: [{ label: 'a', name: '', hex: '#000000', area: 9 }, { label: 'b', name: '', hex: '#111111', area: 9 }, { label: 'c', name: '', hex: '#222222', area: 9 }] }
  recount(l)
  assert.deepEqual(l.colors.map((c) => c.area), [2, 1, 0])
})
