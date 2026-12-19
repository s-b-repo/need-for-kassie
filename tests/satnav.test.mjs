// satnav.js: Mavis's turn-by-turn directions along a planned route, and her opinions of your driving.
import test from 'node:test'
import assert from 'node:assert/strict'
import { LINES, SIGNS, createSatnav, manoeuvres } from '../public/satnav.js'
import { planLeg } from '../public/navigation.js'
import { tile } from './tiles.mjs'

const read = async (x, y) => tile(x, y)

test('every line has a unique gps- id, is rated clean or mild, and every sign has a panel arrow', () => {
  const ids = new Set()
  for (const l of LINES) {
    assert.match(l.id, /^gps-[a-z0-9-]+$/)
    assert.ok(!ids.has(l.id), l.id)
    ids.add(l.id)
    assert.ok(['clean', 'mild'].includes(l.rating), l.id)
    assert.ok(l.text.length > 3 && l.text.length < 120, l.id)
    // Invented voice, no real brands, people or places beyond the province's own.
    assert.doesNotMatch(l.text, /google|waze|tomtom|garmin|apple|uber|bolt|saps|metro police/i, l.id)
  }
  for (const sign of Object.keys(SIGNS)) if (sign !== 'arrive') for (const at of ['far', 'near', 'now']) assert.ok(ids.has(`gps-${sign}-${at}`), sign + at)
  assert.ok(ids.has('gps-arrive-near') && ids.has('gps-arrive-now'))
})

test('a straight road with one right turn: far, near and now as it comes up, then the arrival', () => {
  // 1 km north, then 500 m east; the corner is a junction of three streets.
  const points = [0, 0, 0, -500, 0, -1000, 250, -1000, 500, -1000]
  const leg = { points, metres: 1500, stop: ['Home', 500, -1000], streets: [{ at: 0, name: 'A', ways: 0, out: 0 }, { at: 4, name: 'Bree Street', ways: 3, out: 2 }] }
  const ms = manoeuvres(leg)
  assert.deepEqual(ms.map((m) => m.sign), ['right', 'arrive'])
  assert.equal(ms[0].name, 'Bree Street')
  assert.equal(Math.round(ms[0].at), 1000)
  const nav = createSatnav({ random: () => 0.9 })
  nav.route(leg)
  const said = []
  for (let along = 0; along <= 1500; along += 0.5) {
    const l = nav.update({ along, off: 1, speed: 20, dt: 0.025 })
    if (l) said.push(l.id)
  }
  assert.deepEqual(said, ['gps-right-far', 'gps-right-near', 'gps-right-now', 'gps-arrive-near', 'gps-arrive-now'])
  // Slow, she skips the 400 m call.
  nav.route(leg)
  const slow = []
  for (let along = 0; along <= 1100; along += 0.2) { const l = nav.update({ along, off: 1, speed: 8, dt: 0.025 }); if (l) slow.push(l.id) }
  assert.deepEqual(slow, ['gps-right-near', 'gps-right-now'])
})

test('off the route she says so once, and after a few seconds asks for a new one', () => {
  const nav = createSatnav({ random: () => 0 })
  nav.route({ points: [0, 0, 0, -800], metres: 800, stop: ['X', 0, -800] })
  let quip = null
  for (let t = 0; t < 5; t += 0.05) quip = nav.update({ along: 100, off: 60, speed: 10, dt: 0.05 }) ?? quip
  assert.equal(quip?.id, 'gps-off-1')
  assert.equal(nav.lost, true)
  nav.route({ points: [0, 0, 0, -800], metres: 800 })
  assert.equal(nav.lost, false)
  // A crash, once she has drawn breath: a quip, then not again straight away.
  nav.update({ along: 100, off: 1, speed: 10, dt: 5 })
  assert.ok(nav.event('crash'))
  assert.equal(nav.event('crash'), null)
  assert.equal(nav.event('nonsense'), null)
  // Flying off an island.
  nav.update({ along: 110, off: 1, speed: 10, dt: 5 })
  let flown = null
  for (let t = 0; t < 1; t += 0.05) flown = nav.update({ along: 120, off: 2, speed: 25, dt: 0.05, air: 0.4, island: true }) ?? flown
  assert.match(flown?.id ?? '', /^gps-(island|air)-/)
  // A clean rating never hears a mild line.
  const clean = createSatnav({ rating: 'clean', random: () => 0.99 })
  clean.route({ points: [0, 0, 0, -800], metres: 800 })
  for (let i = 0; i < 20; i++) { const q = clean.event('start'); if (q) assert.equal(LINES.find((l) => l.id === q.id).rating, 'clean') }
})

test('the real map: routes through roundabouts count their exits; a stretch of a long trip has no arrival', async () => {
  const leg = await planLeg({ x: 2050, z: -3756 }, ['Stop', 2400, -3756], read)
  assert.ok(leg?.streets?.length > 3)
  const ms = manoeuvres(leg)
  const rounds = ms.filter((m) => m.sign.startsWith('round-'))
  assert.ok(rounds.length >= 1, ms.map((m) => m.sign).join(' '))
  for (const m of rounds) assert.ok(m.exit >= 1 && m.exit <= 6 && m.name)
  assert.equal(ms.at(-1).sign, 'arrive')
  for (let i = 1; i < ms.length; i++) assert.ok(ms[i].at >= ms[i - 1].at)
  assert.notEqual(manoeuvres({ ...leg, partial: true }).at(-1)?.sign, 'arrive')
  // Along the real route at a steady 15 m/s, every manoeuvre's "now" is said once, in order.
  const nav = createSatnav({ random: () => 0.9 })
  nav.route(leg)
  const said = []
  for (let along = 0; along <= leg.metres; along += 15 / 60) {
    const l = nav.update({ along, off: 2, speed: 15, dt: 1 / 60 })
    if (l?.kind === 'direction' && l.id.endsWith('-now')) said.push(l.sign)
  }
  assert.deepEqual(said, ms.map((m) => m.sign))
})
