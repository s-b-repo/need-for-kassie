// The weather on the real streets (climatelife.js): roofs, hail and its limits, water in the dips, oil, ice, and who wins
// when a weather is chosen by hand.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { page } from './fakedom.mjs'
import { openStreet } from './streetworld.mjs'
import { manifest } from './tiles.mjs'
import { createClimateLife, sheltered, dipsOf, HAIL, WATER, OILY, ICY } from '../public/climatelife.js'

async function town(now = {}) {
  const leave = page(), p = manifest.places.find((q) => q[0] === 'Newtown'), w = await openStreet({ x: p[2], z: -p[3] }), { h } = w
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
  w.total = 40; w.kinds = []; w.cuts = []
  const weather = { kind: 'clear', wetness: 0, rain: 0, sight: 2000, white: 0, grip: 1, set(k) { this.kind = k; w.kinds.push(k) } }
  h.city.terrain ??= { height: () => 0 }
  Object.assign(h, {
    el, weather, skyHeld: 0, calendar: { get total() { return w.total }, get date() { return new Date(2026, 11, 3) } }, scene: new THREE.Scene(), chase: { heat: 0 }, cue: (n) => (w.cues ??= []).push(n), racing: () => false, controls: { loadShed: 'auto' },
    mains: { off: () => false, cut: (b, n) => w.cuts.push([b, n]), outage: () => ({ to: 41 }) }, blockAt: () => 3, syncGrid() {}, barriers: { blocks: () => w.roof ? [{ kind: 'fuel', x: h.car.x, z: h.car.z }] : [] },
  })
  const life = (w.life = createClimateLife(h))
  const plan = { kind: 'clear', spell: null, brew: 0, hail: 0, mist: 0, haze: 0, ice: 0, oil: 0, flood: 0, degrees: 20, ...now }
  life.sky.at = () => plan
  w.now = plan
  w.go = (s, dt = 0.1) => { for (let t = 0; t < s - 1e-9; t += dt) { w.clock += dt; life.frame(dt) } }
  w.leave = () => { life.dispose(); leave.leave() }
  return w
}

test('hail: four thousandths a second, never more than half in one storm, nothing under a roof', async () => {
  const w = await town({ kind: 'storm', hail: 1, spell: { from: 39, to: 42 } }), { car } = w.h
  try {
    w.go(10)
    assert.ok(Math.abs(car.damage - 10 * HAIL.harm) < 0.002, String(car.damage))
    w.go(400)
    assert.ok(car.damage <= HAIL.most + 1e-9 && car.damage > HAIL.most - 0.01)
    w.now.spell = { from: 60, to: 62 }
    car.damage = 0.8
    w.go(200)
    assert.ok(car.damage <= HAIL.stop + 1e-9, 'hail wrecks no car')
    w.roof = true
    car.damage = 0.1
    w.now.spell = { from: 80, to: 82 }
    w.go(30)
    assert.ok(car.damage < 0.102 && w.life.covered)
    assert.ok(w.cues.includes('hail') && w.said.some((s) => /Under a roof/.test(s)))
    assert.deepEqual(w.h.env.sky.grip, 1)
  } finally { w.leave() }
})

test('a roof: the deck of a bridge is one from below and not from above, a canopy is one', () => {
  const city = { surface: (x, z, y, out) => Object.assign(out, { y: x < 5 ? 7 : 0, cover: null }) }
  assert.equal(sheltered(city, null, 0, 0, 0), true)
  assert.equal(sheltered(city, null, 0, 0, 7), false)
  assert.equal(sheltered(city, null, 9, 0, 0), false)
  assert.equal(sheltered(city, () => [{ kind: 'fuel' }], 9, 0, 0), true)
  assert.equal(sheltered(city, () => [{ kind: 'sign' }], 9, 0, 0), false)
})

test('the dips: one where a street goes down and up again, none on a slope or on the flat', () => {
  const e = { pts: [0, 0, 100, 0, 200, 0], width: 8 }
  const [d, ...more] = dipsOf(e, (x) => Math.abs(x - 120) * 0.05)
  assert.ok(d && !more.length && Math.abs(d.x - 120) < 15)
  assert.deepEqual([dipsOf(e, (x) => x * 0.08), dipsOf(e, () => 3)], [[], []])
})

test('water over the road: slow is dry, fast drowns the engine for four seconds, and once', async () => {
  const w = await town({ kind: 'rain', flood: 1 }), { h } = w, { car } = h
  try {
    const e = [...h.city.edges].find((x) => x.kind < 8 && x.kind > 2 && !x.lift && !x.flags && x.len > 80), at = [(e.pts[0] + e.pts[2]) / 2, (e.pts[1] + e.pts[3]) / 2]
    h.city.terrain = { height: (x, z) => Math.hypot(x - at[0], z - at[1]) * 0.05 }
    w.move(at[0], at[1], 0, 0)
    w.go(6)
    assert.equal(h.env.sky.gas, 1)
    const inPool = h.scene.children.find((m) => m.name === 'climate-water')
    assert.ok(inPool.count >= 1)
    const d = [...h.city.edges].flatMap((x) => dipsOf(x, h.city.terrain.height)).sort((a, b) => Math.hypot(a.x - car.x, a.z - car.z) - Math.hypot(b.x - car.x, b.z - car.z))[0]
    w.move(d.x, d.z, 0, WATER.fast + 3)
    w.go(0.1)
    assert.equal(h.env.sky.gas, 0)
    w.move(d.x + 200, d.z + 200, 0, 5)
    w.go(WATER.stall + 0.2)
    assert.equal(h.env.sky.gas, 1)
  } finally { w.leave() }
})

test('grip: oil after a dry spell brings a wet road down to 0.62; a bridge before seven is ice', async () => {
  const w = await town({ kind: 'rain', oil: 1 }), { h } = w
  try {
    h.weather.wetness = 1; h.weather.grip = 0.72
    w.go(1)
    assert.ok(Math.abs(h.env.sky.grip * 0.72 - OILY) < 1e-9)
    Object.assign(w.now, { kind: 'clear', oil: 0, ice: 1 })
    h.weather.wetness = 0; h.weather.grip = 1
    h.city.nearestRoad = () => ({ d: 1, e: { width: 9, flags: h.F.bridge } })
    w.go(1)
    assert.ok(Math.abs(h.env.sky.grip - ICY) < 1e-9)
  } finally { w.leave() }
})

test('a weather chosen by hand stays, and brings its own hail; then the day goes on', async () => {
  const w = await town(), { h } = w
  try {
    w.go(1)
    h.skyHeld = 240
    h.weather.set('storm')
    w.go(35)
    assert.ok(h.weather.kind === 'storm' && w.life.state.hail > 0.9 && h.chase.grounded)
    w.go(70)
    assert.equal(w.life.state.hail, 0)
    assert.equal(w.life.state.flood, 1)
    h.skyHeld = 0
    w.go(1)
    assert.ok(h.weather.kind === 'clear' && !h.chase.grounded)
    assert.equal(w.life.page().length, 3)
  } finally { w.leave() }
})

test('a story drive keeps the weather it was written with', () => assert.equal(createClimateLife({ mission: 'x', weather: {} }), null))
