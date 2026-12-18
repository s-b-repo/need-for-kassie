// Crime networks (public/networks.js): the invented networks, their turf on the real map, standing,
// lookouts and the people they send, fronts, the tip line and the work they give.
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { projection } from '../public/geo.js'
import { City, TILE, flags as F } from '../public/roam.js'
import { NETWORKS, LINKS, TITLES, titleOf, rivalsOf, suppliedBy, createNetworks, HOSTILE, routable, TILE as NET_TILE } from '../public/networks.js'
import { planLeg } from '../public/navigation.js'
import { tile } from './tiles.mjs'
import { manifest, load } from './tiles.mjs'

const proj = projection(manifest.projection)
const world = (lat, lon) => proj.world(lat, lon)
const places = manifest.places.map((p) => ({ name: p[0], x: p[2], z: -p[3] }))
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const make = (storage = memory()) => createNetworks({ places, world, storage })
// A seeded random, so lookouts are repeatable.
const seeded = (s = 7) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
// Real gangs, police units and firms the game must never name (CLAUDE.md content rules).
const BANNED = /\b(26s|27s|28s|Numbers gang|Americans|Hard Livings|Mongrels|Terrible Josters|Junky Funky|SAPS|JMPD|Hawks|Flying Squad|LoJack|Tracker|Netstar|ADT|Fidelity|G4S|Eskom|City Power|Transnet)\b/i

test('five invented networks, each linked to the others by trade or war, with no real names', () => {
  assert.equal(NETWORKS.length, 5)
  assert.equal(new Set(NETWORKS.map((n) => n.id)).size, 5)
  assert.equal(new Set(NETWORKS.map((n) => n.colour)).size, 5)
  for (const n of NETWORKS) {
    for (const text of [n.name, n.trade, n.about, n.boss, n.run, ...n.fronts]) assert.ok(!BANNED.test(text), text)
    assert.ok(n.anchors.length >= 3, n.id)
    assert.ok(LINKS.some((l) => l.includes(n.id)), n.id + ' is linked')
  }
  const ids = new Set(NETWORKS.map((n) => n.id))
  for (const [a, b, kind] of LINKS) assert.ok(ids.has(a) && ids.has(b) && ['supplies', 'protects', 'rivals'].includes(kind))
  assert.deepEqual(rivalsOf('ghost'), ['copper'])
  assert.deepEqual(suppliedBy('ghost').sort(), ['line', 'silk'])
  assert.equal(titleOf(0), 'Unknown')
  assert.equal(titleOf(-100), 'Marked')
  assert.equal(titleOf(100), 'Trusted')
  assert.equal(TITLES.length, 5)
})

test('every network holds suburbs on the real map, and its fronts are named by suburb', () => {
  const nets = make()
  for (const n of nets.list) {
    assert.ok(n.turf.length >= 3, `${n.name} holds ${n.turf.length}`)
    assert.ok(n.fronts.length >= 3)
    for (const f of n.fronts) {
      assert.ok(places.some((p) => p.name === f.suburb), f.label)
      assert.ok(!f.known && !f.raided)
    }
  }
  assert.equal(nets.holdings.length, nets.list.reduce((s, n) => s + n.turf.length, 0))
  // Each network's first anchor is somebody's ground; far outside the map nobody's.
  for (const n of NETWORKS) {
    const [x, z] = world(...n.anchors[0])
    assert.ok(nets.turfAt(x, z), n.id)
  }
  assert.equal(nets.turfAt(1e6, 1e6), null)
})

test('every front stands on the kerb of a local street, outside any building', () => {
  const nets = make(), city = new City(), loaded = new Set()
  assert.equal(nets.fronts.length, NETWORKS.reduce((n, x) => n + x.spots.length, 0))
  for (const n of NETWORKS) assert.equal(n.spots.length, n.anchors.length, n.id)
  for (const f of nets.fronts) {
    const tx = Math.floor(f.x / TILE), ty = Math.floor(-f.z / TILE)
    if (!loaded.has(tx + ',' + ty)) { load(city, tx, ty, 1); loaded.add(tx + ',' + ty) }
    const r = city.nearestRoad(f.x, f.z, 30, (e) => e.kind >= 3 && e.kind <= 6 && !(e.flags & (F.bridge | F.tunnel)))
    assert.ok(r, f.label + ' is beside a street')
    assert.ok(!city.inBuilding(f.x, f.z), f.label + ' is not in a building')
  }
})

test('work raises standing and hurts rivals; hurting a network marks the player', () => {
  const nets = make()
  nets.note('cargo', { network: 'ghost' })
  assert.equal(nets.standing('ghost'), 8)
  assert.equal(nets.standing('copper'), -4)
  let news = nets.note('runner-hit', { network: 'copper' })
  assert.equal(nets.standing('copper'), -19)
  assert.equal(nets.standing('ghost'), 13, 'its rival likes that')
  news = nets.note('runner-hit', { network: 'copper' })
  assert.ok(news.some((n) => n.type === 'title' && n.network === 'copper' && n.title === 'Unwelcome' && !n.up))
  assert.ok(nets.standing('copper') <= HOSTILE)
  assert.deepEqual(nets.note('nonsense', { network: 'copper' }), [])
  assert.deepEqual(nets.note('job', { network: 'nobody' }), [])
  // Saved: a new game reads the same standing.
  const storage = memory(), a = make(storage)
  a.note('crossed', { network: 'ledger' })
  assert.equal(make(storage).standing('ledger'), -10)
})

test('a network hurt enough loses ground, and gets it back as it recovers', () => {
  const nets = make(), before = nets.list.find((n) => n.id === 'copper').turf.length
  const news = []
  for (let i = 0; i < 6; i++) news.push(...nets.note('runner-hit', { network: 'copper' }))
  const after = nets.list.find((n) => n.id === 'copper')
  assert.ok(after.influence < 0.4)
  assert.ok(after.turf.length < before, `${after.turf.length} < ${before}`)
  assert.ok(news.some((n) => n.type === 'turf-lost' && n.network === 'copper'))
  // It supplies Silk Purse, which is weakened too.
  assert.ok(nets.list.find((n) => n.id === 'silk').influence < 1)
  for (let t = 0; t < 3600; t += 1) nets.frame(1, { x: 1e6, z: 1e6, speed: 0 })
  const back = nets.list.find((n) => n.id === 'copper')
  assert.ok(back.influence > 0.95)
  assert.equal(back.turf.length, before)
})

// Somewhere a network holds: its first anchor.
const groundOf = (nets, id) => {
  const [x, z] = world(...NETWORKS.find((n) => n.id === id).anchors[0])
  assert.equal(nets.turfAt(x, z)?.network, id)
  return { x, z }
}

test('on the ground of a network that has marked the car, lookouts call its people', () => {
  const nets = make(), at = groundOf(nets, 'copper'), random = seeded(3)
  // Unknown to the network: nobody calls anyone.
  for (let t = 0; t < 600; t++) assert.ok(!nets.frame(1, { ...at, speed: 0 }, random).some((n) => n.type === 'lookout' || n.type === 'squad'))
  for (let i = 0; i < 5; i++) nets.note('runner-hit', { network: 'copper' })
  assert.equal(nets.title('copper'), 'Marked')
  assert.ok(nets.standing('copper') < -60)
  const seen = []
  for (let t = 0; t < 600 && !seen.some((n) => n.type === 'squad'); t++) seen.push(...nets.frame(1, { ...at, speed: 0 }, random))
  const look = seen.findIndex((n) => n.type === 'lookout'), squad = seen.find((n) => n.type === 'squad')
  assert.ok(look >= 0, 'a lookout clocks the car')
  assert.equal(squad?.network, 'copper')
  assert.equal(squad.level, 3, 'a marked car gets three cars')
  // Gone before they arrive: nobody comes.
  const quick = make(), q = groundOf(quick, 'copper'), r2 = seeded(5)
  for (let i = 0; i < 5; i++) quick.note('runner-hit', { network: 'copper' })
  let called = false, came = false
  for (let t = 0; t < 900 && !called; t++) called = quick.frame(1, { ...q, speed: 0 }, r2).some((n) => n.type === 'lookout')
  assert.ok(called)
  for (let t = 0; t < 60; t++) came ||= quick.frame(1, { x: 1e6, z: 1e6, speed: 20 }, r2).some((n) => n.type === 'squad')
  assert.ok(!came)
})

test('fronts are found by driving past, kept, and can be given to the tip line', () => {
  const storage = memory(), nets = make(storage), f = nets.fronts.find((x) => x.network === 'ghost')
  assert.equal(nets.tip(f.id), null, 'an unknown front cannot be given')
  const news = nets.frame(0.25, { x: f.x + 40, z: f.z, speed: 10 })
  assert.ok(news.some((n) => n.type === 'front-found' && n.front.id === f.id))
  assert.ok(make(storage).known(f.id), 'remembered')
  const strength = nets.list.find((n) => n.id === 'ghost').influence
  const r = nets.tip(f.id, () => 0.99)
  assert.ok(r.cash > 0 && !r.traced)
  assert.ok(nets.list.find((n) => n.id === 'ghost').influence < strength)
  assert.ok(nets.standing('copper') > 0, 'its rival is pleased')
  assert.equal(nets.tip(f.id), null, 'raided: not twice')
  assert.ok(nets.list.find((n) => n.id === 'ghost').fronts.find((x) => x.id === f.id).raided)
  // Worked out who talked.
  const g = nets.fronts.find((x) => x.network === 'silk')
  nets.frame(0.25, { x: g.x, z: g.z, speed: 5 })
  const t = nets.tip(g.id, () => 0)
  assert.ok(t.traced && t.news.some((n) => n.type === 'traced' && n.network === 'silk'))
  assert.ok(nets.standing('silk') <= -35)
})

test('work: runs from a front for networks that will have the player, hits on rivals for those who trust them', () => {
  const nets = make(), at = groundOf(nets, 'ghost')
  let offers = nets.offers(at.x, at.z)
  const run = offers.find((o) => o.kind === 'run' && o.network === 'ghost')
  assert.ok(run)
  assert.ok(Math.hypot(run.from.x - at.x, run.from.z - at.z) <= 15000)
  assert.ok(run.d > 1500 && routable(run.from, run.to))
  assert.ok(run.to.network === 'ghost' || suppliedBy('ghost').includes(run.to.network) || run.to.kind === 'buyer')
  assert.ok(run.pay > 0 && run.text.includes(run.from.label) && run.text.includes(run.to.label))
  assert.ok(!offers.some((o) => o.kind === 'hit'), 'nobody trusts the player yet')
  for (let i = 0; i < 2; i++) nets.note('cargo', { network: 'ghost' })
  offers = nets.offers(at.x, at.z)
  const hit = offers.find((o) => o.kind === 'hit' && o.network === 'ghost')
  assert.equal(hit?.against, 'copper')
  // Too far from any pick-up: no run.
  assert.ok(!nets.offers(1e6, 1e6).some((o) => o.kind === 'run'))
  // A network that has marked the player gives nothing.
  for (let i = 0; i < 3; i++) nets.note('runner-hit', { network: 'ghost' })
  assert.ok(!nets.offers(at.x, at.z).some((o) => o.network === 'ghost'))
})

test('runs can be driven: drops to other fronts always route, and every front has a buyer that does', async () => {
  assert.equal(NET_TILE, TILE)
  const nets = make(), read = async (tx, ty) => tile(tx, ty)
  const route = (a, b) => planLeg({ x: a.x, z: a.z }, [b.label, b.x, b.z], read)
  let n = 0
  for (const f of nets.fronts) {
    const drops = nets.drops(f.id, true)
    const buyers = drops.filter((o) => o.f.kind === 'buyer')
    assert.ok(buyers.length >= 2, f.label + ' has buyers to fall back on')
    for (const { f: to } of drops) assert.ok(routable(f, to), `${f.label} -> ${to.label}`)
    for (const { f: to } of drops.filter((o) => o.f.kind !== 'buyer')) {
      const leg = await route(f, to)
      assert.ok(leg && leg.metres > 1000, `${f.label} -> ${to.label}: ${leg ? leg.metres + ' m' : 'no route'}`)
      n++
    }
    let reached = false
    for (const { f: to } of buyers) if (!reached) reached = !!(await route(f, to))
    assert.ok(reached, f.label + ' reaches one of its buyers')
  }
  assert.ok(n >= 6, n + ' front-to-front drops')
  // An offer carries the drops after its own, for the host to fall back on.
  const at = nets.fronts[0], run = nets.offers(at.x, at.z).find((o) => o.kind === 'run' && o.from === at)
  assert.ok(run && run.drops.length >= 2 && !run.drops.includes(run.to))
})
