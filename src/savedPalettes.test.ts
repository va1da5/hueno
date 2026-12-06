import assert from 'node:assert/strict'
import { test } from 'node:test'
import { parseSaved } from './savedPalettes.ts'

const ok = { name: 'Basics', paints: [{ name: 'White', hex: '#ffffff' }, { name: '', hex: '#000000' }] }

test('parseSaved keeps valid palettes and drops malformed ones', () => {
  const json = JSON.stringify([
    ok,
    { name: '', paints: ok.paints }, // no name
    { name: 'One', paints: [ok.paints[0]] }, // too few colors
    { name: 'Bad hex', paints: [{ name: 'x', hex: 'red' }, ok.paints[0]] },
    null,
    'junk',
  ])
  assert.deepEqual(parseSaved(json), [ok])
})

test('parseSaved survives missing or broken storage', () => {
  assert.deepEqual(parseSaved(null), [])
  assert.deepEqual(parseSaved('{not json'), [])
  assert.deepEqual(parseSaved('{"name":"x"}'), [])
})
