// The 18+ rating (public/rating.js) and the age question in game.js.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { adult, confirm, content, AGE, LANGUAGE, BLOOD, LABEL } from '../public/rating.js'
import { visible } from '../public/venues.js'
import { bloodOn } from '../public/bloodfx.js'

const store = (init = {}) => {
  const m = new Map(Object.entries(init))
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), map: m }
}

test('nobody is an adult until they say so', () => {
  const s = store()
  assert.equal(adult(s), false)
  assert.deepEqual(content(s), { adult: false, language: 'strong', blood: false, venues: false })
  assert.equal(adult(store({ [AGE]: 'under' })), false)
  assert.equal(adult(null), false, 'no storage at all')
})

test('confirming switches everything on, for every module that reads the keys', () => {
  const s = store({ [LANGUAGE]: 'mild' })
  confirm(s)
  assert.equal(adult(s), true)
  assert.deepEqual(content(s), { adult: true, language: 'strong', blood: true, venues: true })
  assert.equal(s.map.get(AGE), '18')
  assert.equal(s.map.get(BLOOD), 'on')
  // The adult venues (venues.js) and the blood marks (bloodfx.js) read the same keys.
  assert.ok(visible('strip', s.map.get(LANGUAGE)) && visible('parlour', s.map.get(LANGUAGE)))
  assert.equal(bloodOn(s), true)
})

test('turning the language down later closes the adult venues with it', () => {
  const s = store()
  confirm(s)
  s.setItem(LANGUAGE, 'mild')
  assert.equal(content(s).venues, false)
  assert.equal(visible('strip', 'mild'), false)
  assert.equal(content(s).adult, true)
})

test('a storage that throws counts as no answer', () => {
  const broken = { getItem() { throw Error('denied') }, setItem() { throw Error('denied') } }
  assert.equal(adult(broken), false)
  assert.doesNotThrow(() => confirm(broken))
})

test('the garage asks before anything else and shows the rating', async () => {
  const game = await readFile(new URL('../public/game.js', import.meta.url), 'utf8')
  const html = await readFile(new URL('../public/index.html', import.meta.url), 'utf8')
  assert.equal(LABEL, '18+')
  assert.match(game, /let gated = !adult\(\)/)
  assert.match(game, /if \(gated\) ageGate\(\)/)
  assert.match(game, /function back\(\) \{\n  if \(gated\) return/, 'Esc and × cannot skip the question')
  assert.match(game, /\$\('garage'\)\.inert = true/)
  assert.match(html, /id="rated"[^>]*>18\+</)
})
