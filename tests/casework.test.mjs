// casework.js: the investigation in the open world. A tail that drives the player's own trail, and the
// rules for making it, losing it and leading it home. The car meshes are stand-ins.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createCasework, createTrail, JOIN, CLOSEST, LOST, LOST_FOR } from '../public/casework.js'

const seeded = (s = 5) => () => ((s = (s * 16807) % 2147483647) / 2147483647)
const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
// A stand-in for buildCar: what casework touches.
const fakeBuild = (build, opts) => ({
  covert: opts.covert, vehicle: build.vehicle,
  position: { set(x, y, z) { Object.assign(this, { x, y, z }) } },
  rotation: { set() {} }, traverse() {}, userData: { update() {}, dispose() {} },
})
const scene = () => ({ kids: new Set(), add(m) { this.kids.add(m) }, remove(m) { this.kids.delete(m) } })
// A driver: heads along `h` at `v` m/s, turning by plan [{ at, h }] (seconds, new heading).
function driver(cases, ctxExtra = {}) {
  const car = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 }
  return {
    car,
    go(seconds, v, extra = {}, dt = 0.1) {
      for (let t = 0; t < seconds; t += dt) {
        car.vx = Math.sin(car.h) * v; car.vz = -Math.cos(car.h) * v
        car.x += car.vx * dt; car.z += car.vz * dt
        cases.frame(dt, { car, level: 3, night: 0, ...ctxExtra, ...extra })
      }
    },
  }
}

test('the trail: distance along it, and where a point on it is', () => {
  const t = createTrail()
  for (let i = 0; i <= 40; i++) t.add(0, 0, -i * 3)
  assert.ok(Math.abs(t.end - 120) < 1e-6)
  const p = t.at(60)
  assert.ok(Math.abs(p.z + 60) < 1e-6 && Math.abs(p.h) < 1e-6, 'heading north (−z) is 0')
  assert.equal(t.add(500, 0, 500), false, 'a jump starts it again')
  assert.equal(t.end, 0)
})

test('a tail joins from behind on his own trail, keeps its distance, and he makes it after three turns', () => {
  const sc = scene(), said = []
  const cases = createCasework({ scene: sc, storage: store(), random: seeded(3), build: fakeBuild, say: (t) => said.push(t) })
  const d = driver(cases)
  // Long straights at 14 m/s until a tail comes.
  for (let i = 0; i < 400 && !cases.tail; i++) d.go(5, 14)
  const t0 = cases.tail
  assert.ok(t0, 'a tail came')
  assert.ok(/^#/.test(t0.mesh.covert), 'built covert')
  // It stays behind him on the trail, never inside CLOSEST.
  for (let i = 0; i < 20; i++) {
    d.go(1, 14)
    const t = cases.tail
    if (!t) break
    const back = Math.hypot(t.x - d.car.x, t.z - d.car.z)
    assert.ok(back >= CLOSEST - 1 && back <= JOIN + 40, 'gap ' + back.toFixed(1))
  }
  // Round the block: three right turns, 120 m apart, slow enough for the tail to keep him in sight.
  for (let k = 0; k < 4 && cases.tail; k++) { d.car.h += Math.PI / 2; d.go(9, 12) }
  assert.equal(cases.tail, null, 'it gave up')
  assert.ok(said.some((s) => /Sbu: “/.test(s)), said.join(' | '))
})

test('speed loses it; a jump loses it; a warrant brings the Tactical team', () => {
  let raised = null
  const cases = createCasework({ storage: store(), random: seeded(9), build: fakeBuild, raise: (l, c) => (raised = [l, c]) })
  const d = driver(cases)
  for (let i = 0; i < 400 && !cases.tail; i++) d.go(5, 14)
  assert.ok(cases.tail)
  // 60 m/s on a straight: well past what the tail drives.
  d.go(LOST / 20 + LOST_FOR + 10, 60)
  assert.equal(cases.tail, null, 'outrun')
  for (let i = 0; i < 600 && !cases.tail; i++) d.go(5, 14)
  assert.ok(cases.tail, 'another, later')
  d.car.x += 3000
  d.go(0.2, 14)
  assert.equal(cases.tail, null, 'a recovery loses it')
  for (let i = 0; i < 6 && !raised; i++) cases.note('shot-officer')
  assert.deepEqual(raised, [4, 5])
})

test('laying low with the tail close behind burns the hideout', () => {
  const burnt = []
  const cases = createCasework({ storage: store(), random: seeded(11), build: fakeBuild, burn: (id) => burnt.push(id) })
  const d = driver(cases)
  for (let i = 0; i < 400 && !cases.tail; i++) d.go(5, 14)
  assert.ok(cases.tail)
  d.go(2, 0, { hideout: { laying: true, spot: { id: 'h3' } } })
  assert.deepEqual(burnt, ['h3'])
  assert.equal(cases.tail, null)
})

test('the dispatcher tip-off: needs the number, quotes first, pays on the second press', () => {
  const said = []
  let owned = false
  const bent = {
    quote: (id, { level }) => ({ ok: id === 'dispatcher-tail', price: 800 * Math.max(1, level) }),
    use: (id, { pay, tipoff }) => (pay(800, 'tip') ? { ok: true, price: 800, ...tipoff } : { ok: false, why: 'cash', price: 800 }),
  }
  const wallet = { cash: 5000, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } }
  const cases = createCasework({ storage: store(), random: seeded(2), build: fakeBuild, owns: () => owned, bent, wallet, say: (t) => said.push(t) })
  cases.dispatcher('Q')
  assert.match(said.at(-1), /number/)
  owned = true
  cases.frame(0.1, { car: { x: 0, z: 0, vx: 0, vz: 0 }, level: 2 })
  cases.dispatcher('Q')
  assert.match(said.at(-1), /R1[\s,]?600/)
  cases.dispatcher('Q')
  assert.equal(wallet.cash, 4200)
  assert.match(said.at(-1), /Dispatcher: “/)
})

test('a jump (a recovery, fast travel) takes the tail away at once, not onto his car', () => {
  const sc = scene(), meshes = []
  const build = (b, o) => { const m = fakeBuild(b, o); meshes.push(m); return m }
  const cases = createCasework({ scene: sc, storage: store(), random: seeded(9), build })
  const car = { x: 0, y: 0, z: 0, h: 0, vx: 0, vz: 0 }
  const go = (s, v) => { for (let t = 0; t < s; t += 0.1) { car.vx = Math.sin(car.h) * v; car.vz = -Math.cos(car.h) * v; car.x += car.vx * 0.1; car.z += car.vz * 0.1; cases.frame(0.1, { car, level: 3 }) } }
  for (let i = 0; i < 400 && !cases.tail; i++) go(5, 14)
  assert.ok(cases.tail, 'a tail')
  const m = cases.tail.mesh
  car.x += 3000
  go(0.1, 0)
  assert.equal(cases.tail, null)
  assert.ok(!sc.kids.has(m), 'its car is gone from the scene')
})
