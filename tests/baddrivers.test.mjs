// Drivers who have been drinking and drivers with no sense (public/baddrivers.js, roam.js Traffic, rhythm.js).
import test from 'node:test'
import assert from 'node:assert/strict'
import { projection } from '../public/geo.js'
import { City, Traffic, makeCar, along, rng, TILE } from '../public/roam.js'
import { driver } from '../public/drivers.js'
import { traffic as roads } from '../public/rhythm.js'
import { DOING, OUT, ignores, offLine, lateBy, unsteady } from '../public/baddrivers.js'
import { signal } from '../public/signals.js'
import { manifest, load } from './tiles.mjs'

const centre = projection(manifest.projection).forward(-26.2044, 28.0456) // Johannesburg CBD
const city = new City()
load(city, Math.floor(centre[0] / TILE), Math.floor(centre[1] / TILE), 2)
const place = () => { const r = city.nearestRoad(centre[0], -centre[1], 200, (e) => e.kind < 8); return makeCar(r.x, r.z, r.h) }
const on = (d) => new Date(2026, 9, d) // October 2026: the 6th is a Tuesday, the 10th a Saturday

test('drinkers are out from six in the evening to midnight, most from eight to eleven, and at weekends', () => {
  const at = (d, h) => roads(on(d), h).impaired
  assert.equal(on(6).getDay(), 2)
  // Cars on the road times the share who drank: over four in five between 18:00 and midnight, as JMPD arrests were.
  let all = 0, evening = 0
  for (let h = 0; h < 24; h++) { const r = roads(on(6), h), n = r.density * r.impaired; all += n; if (h >= 18) evening += n }
  assert.ok(evening / all > 0.6, 'evening share ' + (evening / all).toFixed(2))
  const top = Array.from({ length: 24 }, (_, h) => h).sort((a, b) => at(6, b) - at(6, a)).slice(0, 3).sort()
  assert.deepEqual(top, [20, 21, 22])
  assert.ok(at(10, 21) > 2 * at(6, 21), 'Saturday night')
  assert.ok(at(11, 2) > 2 * at(7, 2), 'and what is left of it on Sunday morning')
  assert.ok(at(6, 8) < 0.004)
})

test('a drinker weaves, comes and goes in speed, stops off the line and sleeps at the green; a few have no lights', () => {
  const r = rng(5), all = Array.from({ length: 4000 }, () => driver(r, { impaired: 1 }))
  assert.ok(all.every((d) => d.wild === 1 && d.weave >= 0.45 && d.weave <= 1.1))
  const dark = all.filter((d) => d.dark).length / all.length
  assert.ok(dark > 0.08 && dark < 0.18, String(dark))
  assert.ok(all.some((d) => offLine(d) < -1) && all.some((d) => offLine(d) > 2))
  assert.ok(all.every((d) => lateBy(d) >= 1.2 && lateBy(d) <= 4.2))
  const v = Array.from({ length: 60 }, (_, t) => unsteady(all[0], t))
  assert.ok(Math.max(...v) - Math.min(...v) > 0.2)
  assert.ok(!driver(rng(1)).wild && !driver(rng(1)).dark, 'nobody else')
})

test('the senseless overtake over the yellow line and into the oncoming, take bays and park, and come back to their lane', () => {
  const t = new Traffic(city, 1400), player = place()
  t.senseless = 0.3
  const seen = new Set(), bays = []
  let ran = 0, stopped = 0
  for (let k = 0; k < 20 * 240; k++) {
    t.update(1 / 20, player, { grip: 1 })
    for (let i = 0; i < t.n; i++) {
      const e = t.edge[i]
      if (!e || t.state[i]) continue
      assert.ok(Number.isFinite(t.x[i] + t.z[i] + t.v[i] + t.off[i]))
      const b = t.bad[i]
      if (b) seen.add(b)
      if (b === DOING.parked) { assert.equal(t.v[i], 0); bays.push(t.off[i] - e.width / 2) }
      if (b === DOING.shoulder) assert.ok(e.kind <= 4 && !e.lift && t.off[i] <= e.width / 2 + OUT + 0.01)
      if (!b) assert.ok(t.lane[i] < 20, 'left in no lane')
      assert.ok(Math.abs(t.off[i]) <= e.width / 2 + OUT + 0.01, 'off the road')
    }
  }
  for (const k of ['shoulder', 'oncoming', 'stealing', 'parked', 'robbed']) assert.ok(seen.has(DOING[k]), k + ' never happened: ' + t.antics)
  assert.ok(bays.every((o) => o > OUT - 0.6), 'at the kerb, not in the lane')
})

test('when the hour turns, cars out of sight change hands; those beside the player do not', () => {
  const t = new Traffic(city, 1400), player = place()
  t.drink = 0.003
  for (let k = 0; k < 40; k++) t.update(1 / 20, player, { grip: 1 })
  const near = new Map(), drunk = () => { let n = 0, all = 0; for (let i = 0; i < t.n; i++) if (t.drv[i]) { all++; if (t.drv[i].wild === 1) n++ } return n / all }
  for (let i = 0; i < t.n; i++) if (Math.hypot(t.x[i] - player.x, t.z[i] - player.z) < 230) near.set(i, t.drv[i])
  t.drink = 0.06
  t.update(1 / 20, player, { grip: 1 })
  assert.ok(drunk() > 0.035 && drunk() < 0.085, 'night: ' + drunk())
  assert.ok(near.size > 5)
  for (const [i, d] of near) assert.equal(t.drv[i], d)
  t.drink = 0.002
  t.update(1 / 20, player, { grip: 1 })
  assert.ok(drunk() < 0.02, 'morning: ' + drunk())
})

test('red robots: most of the senseless drive on, ordinary drivers do not', () => {
  const run = (share) => {
    const t = new Traffic(city, 900, 11), player = place(), was = new Map()
    t.senseless = share; t.drink = 0; t.dawdle = 0
    let red = 0, all = 0
    for (let k = 0; k < 20 * 150; k++) {
      t.update(1 / 20, player, { grip: 1 })
      for (let i = 0; i < t.n; i++) {
        const e = t.edge[i], w = was.get(i)
        if (w && e !== w.e && t.born[i] === w.born && t.drv[i] && w.node?.signal && w.node.edges.length > 2) {
          all++
          if (signal(w.node, w.h, t.time, t.signalMode) === 'red') red++
        }
        if (e) was.set(i, { e, h: t.h[i], born: t.born[i], node: city.nodes.get(t.dir[i] > 0 ? e.b : e.a) }); else was.delete(i)
      }
    }
    return red / all
  }
  const mad = run(1), sane = run(0)
  assert.ok(mad > 0.12 && mad > sane * 3, 'crossings on red: ' + mad.toFixed(3) + ' against ' + sane.toFixed(3))
  const d = { type: 'senseless', phase: 0.3 }, node = { x: 10, z: 20 }
  assert.equal(ignores(d, node), ignores(d, node), 'made up their mind')
})
