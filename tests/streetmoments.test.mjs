// Random street scenes (public/streetmoments.js): the cast, the props, the filming and the pay.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import * as THREE from '../public/three.module.min.js'
import { City } from '../public/roam.js'
import { createMoments, SCENES } from '../public/streetmoments.js'
import { FIGURES, createWalkers } from '../public/walkers.js'

function town() {
  const city = new City()
  city.add(0, 0, { n: ['Long Street'], r: [[6, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]], b: [[45, 0, 0, 1, -1, [2200, 780, 2800, 780, 2800, 890, 2200, 890]]] })
  let seed = 11
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const scene = new THREE.Scene(), said = [], paid = []
  const walkers = createWalkers({ scene, city, ground: () => 0, random, capacity: 30, shadows: false })
  const moments = createMoments({ scene, city, ground: () => 0, random, walkers, layer: null, say: (...a) => said.push(a), pay: (n) => paid.push(n), cue() {} })
  return { city, scene, moments, walkers, said, paid }
}
const near = (m) => ({ x: m.x + 3, z: -98, vx: 0, vz: 0, h: 0 })

test('every scene is cast from grown figures the packs have, and says something', () => {
  const ids = Object.keys(SCENES)
  assert.ok(ids.length >= 10, ids.join())
  for (const id of ['wrong-address', 'madam-and-the-trainer', 'amapiano-challenge', 'fit-check', 'prank-reel']) assert.ok(ids.includes(id), id)
  for (const [id, def] of Object.entries(SCENES)) {
    const roles = def.cast.map((c) => c[0])
    assert.ok(def.title && def.lines.length >= 4, id)
    for (const [who, text] of def.lines) assert.ok(roles.includes(who) && text, `${id}: ${who}`)
    for (const c of def.cast) for (const f of [c[5]].flat()) assert.ok(FIGURES.includes(f) && f !== 'child', `${id}: ${f} is a grown figure`)
  }
})

test('a scene is staged beside the road, handed to walkers.hold, and struck again with its props', () => {
  const { scene, moments, city } = town()
  const before = scene.children.length
  for (const k in SCENES) {
    const id = k, m = moments.spawn(id, 250, -100)
    assert.ok(m, id)
    const road = city.nearestRoad(m.x, m.z, 30)
    assert.ok(road.d > road.e.width / 2, `${id} stands off the tar`)
    const spots = moments.frame(0.016, { car: near(m), night: 0, hour: 12, wet: 0, busy: false, quiet: false })
    const spot = spots.find((s) => s.kind === 'cast')
    assert.ok(spot && spot.cast.length >= 1, id)
    for (const c of spot.cast) {
      assert.ok([c.x, c.z, c.h, c.act].every(Number.isFinite), `${id} ${c.role}`)
      const r = city.nearestRoad(c.x, c.z, 30)
      assert.ok(r.d > r.e.width / 2 - 0.2, `${id}: ${c.role} is not in the road`)
      assert.ok(FIGURES.includes(c.figure), `${id}: ${c.figure}`)
    }
    moments.clear()
    assert.equal(moments.live.length, 0)
  }
  moments.dispose()
  assert.equal(scene.children.length, before)
})

test('drunk friends turn up outside a bar ahead, shout, laugh, and keep their manners when asked to', () => {
  const bars = [{ i: 4, kind: 'tavern', at: { wx: 250, wz: -106, road: Math.PI / 2 } }]
  const run = (polite, hour, sites = bars) => {
    const t = town(), heard = []
    t.moments.dispose()
    const layer = { append() {} }, made = []
    globalThis.document = { createElement: () => { const e = { style: {}, append() {}, remove() {}, set textContent(v) { made.push(v) } }; return e } }
    const moments = createMoments({ ...t, ground: () => 0, random: Math.random, layer, voice: (id, o) => { heard.push([id, o]); return 2 }, clean: () => polite })
    const far = { x: 150, z: -98, vx: 0, vz: 0, h: 0 }, close = { x: 240, z: -98, vx: 0, vz: 0, h: 0 }
    let m = null
    for (let i = 0; i < 700; i++) { const car = m ? close : far; t.walkers.hold(moments.frame(0.1, { car, hour, wet: 0, bars: sites })); t.walkers.update(0.1, car, [], 0); m ??= moments.live.find((q) => q.def.bar) ?? null }
    const people = t.walkers.people.filter((p) => p.drunk && p.role)
    moments.dispose(); delete globalThis.document
    return { m, heard, made, people }
  }
  const rude = run(false, 21)
  assert.ok(rude.m && Math.hypot(rude.m.x - 250, rude.m.z + 106) < 20, 'beside the tavern')
  assert.ok(rude.people.length >= 2)
  assert.ok(rude.made.some((s) => /kom ons bliksem mekaar/i.test(s)), rude.made.join('|'))
  assert.ok(rude.heard.some(([id]) => id.startsWith('bar-bliksem')) && rude.heard.some(([id, o]) => id.startsWith('bar-laugh') && o.over && o.distance < 60))
  const polite = run(true, 21)
  assert.ok(polite.made.some((s) => /dans met mekaar/i.test(s)) && !polite.made.some((s) => /bliksem/i.test(s)))
  assert.ok(!polite.heard.some(([id]) => id.startsWith('bar-bliksem')))
  assert.equal(run(false, 7).m, null, 'not at breakfast')
  assert.equal(run(false, 21, []).m, null, 'not without a bar')
})

test('a line with a voice waits until nobody else is talking', () => {
  const t = town()
  let busy = true
  const heard = [], car = { x: 240, z: -98, vx: 0, vz: 0, h: 0 }
  t.moments.dispose()
  const moments = createMoments({ ...t, ground: () => 0, random: () => 0.4, voice: (id) => (busy ? 0 : (heard.push(id), 2)) })
  let m = null
  const run = (n) => { for (let i = 0; i < n; i++) { t.walkers.hold(moments.frame(0.1, { car, hour: 21, wet: 0 })); t.walkers.update(0.1, car, [], 0) } }
  run(1)
  m = moments.spawn('kom-ons-bliksem-mekaar', 250, -106)
  assert.ok(m && moments.bar)
  run(15)
  const at = m.line
  run(10)
  assert.equal(m.line, at, 'still waiting')
  busy = false
  run(12)
  assert.equal(heard[0], 'bar-bliksem-1')
  moments.dispose()
})

test('every line that is heard is in the sound file, and rude ones have a polite way to say them', () => {
  const lines = JSON.parse(readFileSync(new URL('../public/assets/soundstage.json', import.meta.url))).lines
  for (const [id, def] of Object.entries(SCENES)) for (const [, text, , , more = {}] of def.lines) for (const clip of [more.clip, more.laugh].filter(Boolean)) {
    const l = lines.find((q) => q.id === clip)
    assert.ok(l?.audio && l.seconds > 1, id + ' ' + clip)
    if (l.rating !== 'clean') assert.ok(more.clean?.length === 2, id + ': ' + text)
  }
})

test('stopping beside a scene and pressing 3 films it, and it pays once', () => {
  const { moments, walkers, paid } = town()
  const m = moments.spawn('wrong-address', 250, -100)
  const step = (car, n = 1) => { for (let i = 0; i < n; i++) { walkers.hold(moments.frame(0.1, { car, night: 0, hour: 12, wet: 0, busy: false, quiet: false })); walkers.update(0.1, car, [], 1) } }
  step(near(m), 5)
  moments.key({ code: 'Digit3', preventDefault() {}, stopPropagation() {} })
  step(near(m), 80)
  assert.equal(paid.length, 1)
  assert.ok(paid[0] > 0 && paid[0] <= 1500, String(paid[0]))
  moments.key({ code: 'Digit3', preventDefault() {}, stopPropagation() {} })
  step(near(m), 80)
  assert.equal(paid.length, 1, 'the same scene does not pay twice')
  moments.dispose()
})
