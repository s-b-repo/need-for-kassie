// The slipstream and the slingshot out of it (public/slipstream.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { strengthBehind, createSlipstream, topBy, fillBy, NEAR, FAR, WIDE, FAST, WINDOW, REST } from '../public/slipstream.js'
import { createHustle, styleOf, STYLE_MOST, POINTS } from '../public/hustle.js'
import { join, Racer } from '../public/freeway.js'

const { sin, cos, abs, PI } = Math
// A car that goes north at v: gap metres between the bumpers in front of me, side metres to the right, turned by turn.
const me = (v = 40) => ({ x: 0, z: 0, vx: 0, vz: -v, speed: v })
const other = (gap, side = 0, v = 40, turn = 0, more = {}) => ({ key: 'a', x: side, z: -(gap + 4.5), vx: v * sin(turn), vz: -v * cos(turn), speed: v, ...more })

test('the draft is behind a car that goes the same way at speed, and nowhere else', () => {
  assert.equal(strengthBehind(me(), other(NEAR)), 1, 'full at four metres')
  assert.equal(strengthBehind(me(), other(1)), 1)
  assert.ok(abs(strengthBehind(me(), other((NEAR + FAR) / 2)) - 0.5) < 0.01, 'half way out half of it')
  assert.equal(strengthBehind(me(), other(FAR)), 0)
  assert.equal(strengthBehind(me(), other(-15)), 0, 'none in front of it')
  assert.equal(strengthBehind(me(), other(-4.5, 2)), 0, 'none beside it')
  assert.equal(strengthBehind(me(), other(6, WIDE)), 0)
  assert.ok(strengthBehind(me(), other(6, 0.8)) < strengthBehind(me(), other(6)), 'less to the side')
  assert.equal(strengthBehind(me(FAST - 1), other(6)), 0, 'none under 25 m/s')
  assert.equal(strengthBehind(me(), other(6, 0, FAST - 1)), 0)
  assert.equal(strengthBehind(me(), other(6, 0, 40, PI)), 0, 'none from one that comes the other way')
  assert.equal(strengthBehind(me(), other(6, 0, 40, (20 * PI) / 180)), 0, 'nor from one that crosses')
  assert.ok(strengthBehind(me(), other(6, 0, 40, (10 * PI) / 180)) > 0.5)
  // A lorry is wider than a car, and so is its draft.
  assert.ok(strengthBehind(me(), other(6, 1.8, 40, 0, { hw: 1.25, hl: 5.5 })) > 0)
  // Traffic brings a heading and no velocity.
  assert.equal(strengthBehind(me(), { x: 0, z: -8.5, h: 0, speed: 40 }), 1)
})

test('what it is worth: six in a hundred of top speed, a twentieth of a tank a second', () => {
  assert.equal(topBy(1), 1.06)
  assert.equal(topBy(0), 1)
  assert.equal(topBy(undefined), 1)
  assert.equal(topBy(5), 1.06)
  assert.equal(fillBy(1), 0.05)
})

// Behind it for a while, out to one side, and by at so many m/s more.
function pass(air, { behind = 1.5, faster = 9, side = 3.4, gap = 5, key = 'a' } = {}) {
  const dt = 1 / 30, o = { ...other(gap), key }
  let slings = 0
  for (let t = 0; t < behind; t += dt) if (air.step(dt, me(), [o])) slings++
  o.x = side
  for (let t = 0; t < 4; t += dt) { o.z += faster * dt; if (air.step(dt, me(), [o])) slings++ }
  return slings
}
test('a slingshot: out of the draft and past within a second and a half, once for each pass', () => {
  assert.equal(pass(createSlipstream()), 1)
  assert.equal(pass(createSlipstream(), { faster: 3 }), 0, 'too slow by')
  assert.equal(pass(createSlipstream(), { behind: 0.3 }), 0, 'hardly behind it at all')
  const air = createSlipstream()
  assert.equal(pass(air), 1)
  assert.equal(pass(air), 0, 'the same car again at once is no new trick')
  assert.equal(pass(air, { key: 'b' }), 1, 'another one is')
  for (let t = 0; t < REST; t += 0.5) air.step(0.5, me(), [])
  assert.equal(pass(air), 1, 'and the first one later on')
  assert.ok(WINDOW === 1.5)
})

test('back in behind it, or it is gone: no slingshot', () => {
  const air = createSlipstream(), dt = 1 / 30
  let n = 0
  for (let i = 0; i < 60; i++) if (air.step(dt, me(), [other(5)])) n++
  for (let i = 0; i < 20; i++) if (air.step(dt, me(), [other(5, 3)])) n++
  for (let i = 0; i < 60; i++) if (air.step(dt, me(), [other(5)])) n++
  for (let i = 0; i < 90; i++) if (air.step(dt, me(), [])) n++
  assert.equal(n, 0)
  assert.equal(air.strength, 0)
  assert.equal(air.by, null)
  assert.ok(air.metres > 100, 'metres in the draft are counted')
  air.reset()
  assert.equal(air.metres, 0)
})

test('a rival is pulled along by the same rule', () => {
  const line = join([{ points: [[0, 0], [0, 3000]].map(([x, y]) => [x, y]), names: [] }])
  const r = new Racer({ name: 'A' }, line, 500, 0, { top: 60, acc: 8, brake: 9, grip: 1 }, { pace: 0.9 })
  const alone = r.want(1)
  r.draft = 1
  assert.ok(abs(r.want(1) / alone - topBy(1)) < 0.001, alone + ' ' + r.want(1))
})

test('in a race a banked combo is style, a share of the purse, and no cash', () => {
  assert.equal(styleOf(999), 0)
  assert.equal(styleOf(1000), 1)
  assert.equal(styleOf(14900), 14)
  assert.equal(styleOf(9e6), STYLE_MOST)
  assert.equal(styleOf(NaN), 0)
  const h = createHustle({ getItem: () => null, setItem() {} }, { rng: () => 0 })
  h.pays = false
  assert.ok(h.event('slingshot').some((n) => n.type === 'add' && n.points === POINTS.slingshot))
  assert.ok(h.event('overtake').some((n) => n.type === 'add' && n.points === POINTS.overtake))
  const bank = []
  for (let t = 0; t < 6; t += 0.1) bank.push(...h.frame(0.1, { speed: 20 }).filter((n) => n.type === 'bank'))
  assert.equal(bank.length, 1)
  assert.ok(bank[0].total >= POINTS.slingshot + POINTS.overtake)
  assert.equal(bank[0].cash, 0)
})
