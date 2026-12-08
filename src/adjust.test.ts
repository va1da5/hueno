import assert from 'node:assert/strict'
import { test } from 'node:test'
import { applyEdit, autoAdjust, cropMap, isNeutral, NEUTRAL, hueOf, paletteGamut, parseEdit, rasterize, withTheme, ZERO, type PhotoEdit } from './adjust.ts'
import { applyLook, lookOf, parseLooks } from './looks.ts'

/** 20x10 horizontal grey ramp with a saturated red block on the right. */
function img() {
  const w = 20, h = 10, px = new Uint8ClampedArray(w * h * 4)
  for (let p = 0; p < w * h; p++) {
    const x = p % w
    px.set(x >= 16 ? [220, 30, 30, 255] : [x * 15, x * 15, x * 15, 255], p * 4)
  }
  return { w, h, px }
}
const edit = (adj: Partial<PhotoEdit['adj']>, more: Partial<PhotoEdit> = {}): PhotoEdit => ({ ...NEUTRAL, adj: { ...ZERO, ...adj }, ...more })

test('a neutral edit changes nothing', () => {
  const { w, h, px } = img()
  const out = px.slice()
  applyEdit(out, w, h, NEUTRAL, null)
  assert.ok(out.every((v, i) => Math.abs(v - px[i]) <= 1))
  assert.ok(isNeutral(NEUTRAL))
})

test('exposure brightens, saturation -100 makes grey, black & white theme is grey, warmth adds yellow', () => {
  const { w, h, px } = img()
  const bright = px.slice(); applyEdit(bright, w, h, edit({ exposure: 50 }), null)
  assert.ok(bright[8 * 4] > px[8 * 4] + 10)
  const grey = px.slice(); applyEdit(grey, w, h, edit({ saturation: -100 }), null)
  const r = 18 * 4
  assert.ok(Math.abs(grey[r] - grey[r + 1]) <= 1 && Math.abs(grey[r] - grey[r + 2]) <= 1)
  const bw = px.slice(); applyEdit(bw, w, h, withTheme(NEUTRAL, 'bw'), null)
  assert.ok(Math.abs(bw[r] - bw[r + 2]) <= 1)
  const warm = px.slice(); applyEdit(warm, w, h, edit({ warmth: 60 }), null)
  assert.ok(warm[8 * 4] > warm[8 * 4 + 2] + 10, 'red above blue on a grey')
})

test('brush strokes: lighter area only where painted, survive a crop map, eraser removes', () => {
  const { w, h, px } = img()
  const map = cropMap(w, h, { sx: 0, sy: 0, sw: w, sh: h }, w, h)
  const stroke = { kind: 'lighter' as const, size: 0.2, strength: 1, points: [0.25, 0.5] }
  const m = rasterize([stroke], w, h, map)
  assert.equal(m.lighter[5 * w + 5], 1)
  assert.equal(m.lighter[5 * w + 15], 0)
  const out = px.slice(); applyEdit(out, w, h, NEUTRAL, m)
  assert.ok(out[(5 * w + 5) * 4] > px[(5 * w + 5) * 4] + 10)
  assert.equal(out[(5 * w + 12) * 4], px[(5 * w + 12) * 4])
  const erased = rasterize([stroke, { ...stroke, kind: 'erase' }], w, h, map)
  assert.equal(erased.lighter[5 * w + 5], 0)
  // the right half of the photo drawn at 10x10: the stroke at x 0.25 is outside it
  const half = rasterize([stroke], 10, 10, cropMap(w, h, { sx: 10, sy: 0, sw: 10, sh: 10 }, 10, 10))
  assert.ok(half.lighter.every((v) => v === 0))
})

test('fit my paints pulls a red the palette cannot reach toward the palette; parseEdit and auto', () => {
  const { w, h, px } = img()
  const fit = paletteGamut([{ name: 'White', hex: '#ffffff' }, { name: 'Black', hex: '#111111' }, { name: 'Ochre', hex: '#c8a050' }], 0)
  const out = px.slice(); applyEdit(out, w, h, edit({}, { fit }), null)
  const r = 18 * 4
  assert.ok(out[r] - out[r + 1] < px[r] - px[r + 1] - 30, 'red is much less saturated')
  assert.ok(Math.abs(out[8 * 4] - px[8 * 4]) <= 1, 'greys untouched')
  assert.deepEqual(parseEdit(null), NEUTRAL)
  assert.equal(parseEdit({ adj: { exposure: 10 }, strokes: [], theme: 'nope' }).theme, null)
  const dark = new Uint8ClampedArray(400).map((_, i) => (i % 4 === 3 ? 255 : 40))
  assert.ok(autoAdjust(dark).exposure! > 0, 'a dark photo gets brighter')
})

test('hue turns red toward cyan at the end of the slider; two-color tone maps dark and light to the chosen colors', () => {
  const { w, h, px } = img()
  const r = 18 * 4
  const turned = px.slice(); applyEdit(turned, w, h, edit({ hue: 100 }), null)
  assert.ok(turned[r + 2] > turned[r] && turned[r + 1] > turned[r], 'red became cyan-ish')
  const duo = px.slice(); applyEdit(duo, w, h, edit({}, { duo: { dark: '#1d2a44', light: '#f2e8d5', amount: 100 } }), null)
  assert.deepEqual([...duo.slice(0, 3)], [0x1d, 0x2a, 0x44], 'black pixel becomes the dark color')
  const half = px.slice(); applyEdit(half, w, h, edit({}, { duo: { dark: '#ff0000', light: '#ff0000', amount: 50 } }), null)
  assert.ok(Math.abs(half[0] - 128) <= 1 && half[2] === 0, 'amount mixes halfway')
  assert.equal(parseEdit({ adj: {}, strokes: [], duo: { dark: 'nope', light: '#fff', amount: 1 } }).duo, null)
  assert.equal(withTheme(NEUTRAL, 'navy').duo?.dark, '#1d2a44')
  assert.equal(withTheme(withTheme(NEUTRAL, 'navy'), 'vivid').duo, null)
})

test('keep one color greys other hues; harmony pulls hues to the scheme; fewer tones leaves only n light levels', () => {
  const { w, h, px } = img()
  const r = 18 * 4
  const red = hueOf([220, 30, 30])
  const kept = px.slice(); applyEdit(kept, w, h, edit({}, { keep: { hue: red, range: 20 } }), null)
  assert.ok(kept[r] - kept[r + 1] > 150, 'the red stays red')
  const gone = px.slice(); applyEdit(gone, w, h, edit({}, { keep: { hue: (red + 180) % 360, range: 20 } }), null)
  assert.ok(Math.abs(gone[r] - gone[r + 1]) < 8, 'red turns grey when another hue is kept')
  const pulled = px.slice(); applyEdit(pulled, w, h, edit({}, { harmony: { hue: (red + 40) % 360, scheme: 'complementary', amount: 100 } }), null)
  assert.ok(hueOf([pulled[r], pulled[r + 1], pulled[r + 2]]) - red > 25, 'red moved most of the way to the scheme hue (screen gamut clips the rest)')
  const steps = px.slice(); applyEdit(steps, w, h, edit({}, { tones: 3 }), null)
  const greys = new Set<number>()
  for (let x = 0; x < 16; x++) greys.add(Math.round(steps[x * 4] / 8))
  assert.ok(greys.size <= 3, `${greys.size} grey levels`)
  assert.equal(withTheme(NEUTRAL, 'pop').tones, 5)
  assert.ok(!isNeutral(edit({}, { tones: 4 })))
})

test('saved looks: strokes and paint fit stay with the photo; bad storage is ignored', () => {
  const look = { name: 'Mine', edit: lookOf(edit({ hue: 20 }, { strokes: [{ kind: 'blur', size: 0.1, strength: 1, points: [0.5, 0.5] }], fit: [1] })) }
  assert.equal(look.edit.strokes.length, 0)
  const applied = applyLook(edit({}, { strokes: [{ kind: 'detail', size: 0.1, strength: 1, points: [0.1, 0.1] }] }), look)
  assert.equal(applied.adj.hue, 20)
  assert.equal(applied.strokes[0].kind, 'detail')
  assert.deepEqual(parseLooks('nope'), [])
  assert.equal(parseLooks(JSON.stringify([look, { name: '', edit: {} }, null])).length, 1)
})
