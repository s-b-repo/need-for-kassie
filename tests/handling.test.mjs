// The car model on open, flat ground (no city): what a road car should and should not be able to do.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { makeCar, street, drive } from '../public/handling.js'
import * as roam from '../public/roam.js'
import { spec, factory } from '../public/model.js'

const { sin, cos, atan2, hypot, abs, max, min, PI } = Math
const G = 9.81, KMH = 1 / 3.6, DT = 1 / 120
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI))
const clamp = (x, a, b) => max(a, min(b, x))
const taxi = street(spec(factory[0])), hatch = street(spec(factory[1])), coupe = street(spec(factory[2]))
const dry = { grip: 1, dt: DT }
const forward = (c) => c.vx * sin(c.h) - c.vz * cos(c.h)
const sideways = (c) => c.vx * cos(c.h) + c.vz * sin(c.h)
// Angle between where the car points and where it goes, degrees.
const skew = (c) => (atan2(sideways(c), abs(forward(c))) * 180) / PI
// A car already rolling north at v m/s.
const rolling = (v, x = 0, z = 0) => Object.assign(makeCar(x, z, 0), { vz: -v, speed: v })
// Drive with fixed input for some seconds. `each` sees the car after every step.
function run(c, k, seconds, { s = taxi, env = dry, each } = {}) {
  for (let i = 0, n = Math.round(seconds / env.dt); i < n; i++) {
    drive(c, k, s, env, null)
    each?.(c, i)
  }
  return c
}
// Total heading change over a run, unwrapped.
function turning(c) {
  let last = c.h, sum = 0
  return { each: (c) => { sum += wrap(c.h - last); last = c.h }, get degrees() { return (sum * 180) / PI } }
}
// Steer round a circle about the origin, anticlockwise on the map, aiming a few metres ahead on it.
const aim = (c, R) => {
  const a = atan2(c.z, c.x) - 9 / R
  return clamp(wrap(atan2(R * cos(a) - c.x, -(R * sin(a) - c.z)) - c.h) * 1.5, -1, 1)
}
const finite = (c) => ['x', 'z', 'h', 'vx', 'vz', 'w', 'steer', 'speed', 'slide', 'tank', 'odo', 'gear', 'rpm', 'pitch', 'roll', 'slip', 'ax', 'ay'].every((key) => Number.isFinite(c[key]))

test('roam.js hands out this model', () => {
  assert.equal(roam.drive, drive)
  assert.equal(roam.makeCar, makeCar)
  assert.equal(roam.street, street)
})

test('stops from 100 km/h in 36 to 48 m on dry tarmac and needs much longer in the wet', () => {
  // The model before this one stopped in 14 m (2.7 g).
  const stop = (grip) => {
    const c = rolling(100 * KMH)
    let hardest = 0
    while (forward(c) > 0.1) {
      drive(c, { brake: 1 }, taxi, { grip, dt: DT }, null)
      hardest = max(hardest, -c.ax)
    }
    return { metres: -c.z, hardest: hardest / G }
  }
  const d = stop(1), wet = stop(0.6)
  assert.ok(d.metres >= 36 && d.metres <= 48, 'dry ' + d.metres.toFixed(1) + ' m')
  assert.ok(d.hardest > 0.95 && d.hardest < 1.2, 'peak ' + d.hardest.toFixed(2) + ' g')
  assert.ok(wet.metres >= 1.3 * d.metres, 'wet ' + wet.metres.toFixed(1) + ' m against ' + d.metres.toFixed(1))
})

test('corners at 0.85 to 1.05 g on a 40 m circle, and at less in the rain', () => {
  // The model before this one held 1.07 g, and 1.66 g with the handbrake on.
  const most = (grip) => {
    const R = 40, env = { grip, dt: DT }, c = rolling(10, R, 0)
    let best = 0
    for (let target = 10; target < 32; target += 0.5) {
      let sum = 0, n = 0
      for (let i = 0; i < 180; i++) {
        drive(c, { gas: clamp((target - forward(c)) * 0.6 + 0.12, 0, 1), dir: aim(c, R) }, taxi, env, null)
        if (i >= 60) { sum += c.speed * c.speed / hypot(c.x, c.z); n++ }
      }
      const r = hypot(c.x, c.z)
      if (r > R + 10) break // past the limit: it runs wide
      if (abs(r - R) < 2.5) best = max(best, sum / n / G)
    }
    return best
  }
  const g = most(1), wet = most(0.6)
  assert.ok(g >= 0.85 && g <= 1.05, 'dry ' + g.toFixed(3) + ' g')
  assert.ok(wet > 0.45 && wet < 0.75 * g, 'wet ' + wet.toFixed(3) + ' g')
})

test('each vehicle keeps its 0 to 100 km/h time and its top speed', () => {
  // Measured on the model before this one, full throttle on the flat at 120 steps a second:
  //            0-100 km/h   top speed   400 m
  //   taxi       2.92 s     61.86 m/s   10.46 s
  //   hatch      3.13 s     62.35 m/s   10.70 s
  //   coupé      3.37 s     62.99 m/s   10.96 s
  for (const [name, s, sprint, top] of [['taxi', taxi, 2.92, 61.86], ['hatch', hatch, 3.13, 62.35], ['coupé', coupe, 3.37, 62.99]]) {
    const c = makeCar()
    let t100 = NaN
    run(c, { gas: 1 }, 90, { s, each: (c, i) => { if (Number.isNaN(t100) && c.speed >= 100 * KMH) t100 = (i + 1) * DT } })
    assert.ok(abs(t100 / sprint - 1) < 0.1, `${name} 0-100 in ${t100.toFixed(2)} s, was ${sprint}`)
    assert.ok(abs(c.speed / top - 1) < 0.1, `${name} tops out at ${c.speed.toFixed(2)} m/s, was ${top}`)
    assert.ok(abs(c.speed / s.top - 1) < 0.01, `${name} reaches its spec top speed`)
    assert.equal(c.gear, 6)
  }
})

test('full throttle from rest runs dead straight', () => {
  const c = run(makeCar(), { gas: 1 }, 8)
  assert.ok(abs(c.x) < 1e-6 && abs(c.h) < 1e-9 && abs(c.w) < 1e-9 && c.slide < 1e-6)
  assert.ok(-c.z > 150)
})

test('lifting off in a corner tightens the line a little and does not spin the car', () => {
  const R = 40, c = rolling(17, R, 0)
  let dir = 0
  for (let i = 0; i < 120 * 8; i++) drive(c, { gas: clamp((17 - forward(c)) * 0.6 + 0.12, 0, 1), dir: (dir = aim(c, R)) }, taxi, dry, null)
  const before = c.speed / abs(c.w)
  assert.ok(abs(before - R) < 2, 'settled on the circle, radius ' + before.toFixed(1))
  // The same steering held, with the throttle kept on and with it lifted.
  const kept = run({ ...c }, { gas: 0.14, dir }, 1), lifted = { ...c }
  let most = 0
  run(lifted, { dir }, 1, { each: (c) => { most = max(most, abs(skew(c))) } })
  const radius = lifted.speed / abs(lifted.w)
  assert.ok(radius < 0.95 * before && radius > 0.6 * before, `radius ${before.toFixed(1)} m became ${radius.toFixed(1)} m`)
  assert.ok(radius < kept.speed / abs(kept.w))
  assert.ok(most < 8, 'slid to ' + most.toFixed(1) + ' degrees')
  run(lifted, { dir }, 2, { each: (c) => { most = max(most, abs(skew(c))) } })
  assert.ok(most < 8 && lifted.w < 0 && abs(lifted.w) < 1)
})

test('a dab of brake turns the car in harder than coasting, and coasting harder than power', () => {
  const gain = (k) => {
    const c = run(rolling(30), { gas: 0.25 }, 0.5), t = turning(c)
    run(c, { ...k, dir: 0.3 }, 1, t)
    return t.degrees
  }
  const power = gain({ gas: 0.25 }), coast = gain({}), trail = gain({ brake: 0.3 }), stamp = gain({ brake: 1 })
  assert.ok(power > 5 && coast > power + 1 && trail > coast + 1, `${power.toFixed(1)}, ${coast.toFixed(1)}, ${trail.toFixed(1)} degrees`)
  // Standing on the brakes leaves little for the turn.
  assert.ok(stamp < trail - 3, stamp.toFixed(1))
})

test('braking and cornering share one friction circle', () => {
  let total = 0, side = 0
  run(run(rolling(35), {}, 0.2), { brake: 1, dir: 1 }, 1.5, { each: (c) => { total = max(total, hypot(c.ax, c.ay)); side = max(side, abs(c.ay)) } })
  let alone = 0
  run(run(rolling(35), {}, 0.2), { dir: 1 }, 1.5, { each: (c) => { alone = max(alone, abs(c.ay)) } })
  assert.ok(total < 1.25 * G, 'combined ' + (total / G).toFixed(2) + ' g')
  assert.ok(side < 0.85 * alone && side > 0.3 * alone, `side force ${side.toFixed(1)} braking, ${alone.toFixed(1)} alone`)
})

test('a handbrake turn at 50 km/h swings the car round, and it recovers on release', () => {
  const c = rolling(50 * KMH), t = turning(c)
  let slip = 0
  run(c, { hand: true, dir: 1 }, 3, { each: (c) => { t.each(c); slip = max(slip, c.slip) } })
  assert.ok(t.degrees >= 90, 'turned ' + t.degrees.toFixed(0) + ' degrees')
  assert.ok(slip > 0.8, 'tyres let go: ' + slip.toFixed(2))
  assert.ok(c.handbrake)
  run(c, { gas: 1 }, 4)
  assert.ok(abs(skew(c)) < 2 && abs(c.w) < 0.02 && forward(c) > 15 && c.slip < 0.05, `skew ${skew(c).toFixed(1)}, yaw ${c.w.toFixed(3)}, speed ${forward(c).toFixed(1)}`)
  // Without the handbrake the same steering only makes a turn.
  const plain = rolling(50 * KMH)
  let most = 0
  run(plain, { dir: 1 }, 3, { each: (c) => { if (c.speed > 8) most = max(most, abs(skew(c))) } })
  assert.ok(most < 12, most.toFixed(1))
})

test('steering is proportional for an analog stick', () => {
  const yaw = (dir) => run(rolling(10), { gas: 0.15, dir }, 3).w
  const small = yaw(0.1), twice = yaw(0.2)
  assert.ok(small > 0.05, 'steering right turns clockwise: ' + small)
  assert.ok(twice / small > 1.8 && twice / small < 2.2, String(twice / small))
  assert.ok(abs(yaw(-0.2) + twice) < 1e-9)
})

test('the aids keep a keyboard driver out of a spin, and assist 0 leaves the car raw', () => {
  // Full lock at 126 km/h, then off the throttle with the lock still on.
  const worst = (assist) => {
    let most = 0
    const c = run(rolling(35), { gas: 0.3 }, 0.5, { env: { ...dry, assist } })
    run(c, { dir: 1 }, 4, { env: { ...dry, assist }, each: (c) => { if (c.speed > 4) most = max(most, abs(skew(c))) } })
    return most
  }
  const aided = worst(1), raw = worst(0)
  assert.ok(aided < 15, 'with aids ' + aided.toFixed(1) + ' degrees')
  assert.ok(raw > 45, 'raw ' + raw.toFixed(1) + ' degrees')
  // Left-right-left at full lock and full throttle at 180 km/h, then hands off: it settles straight.
  const c = rolling(50)
  let most = 0
  for (let i = 0; i < 120 * 12; i++) {
    const t = i * DT
    drive(c, { gas: 1, dir: t < 8 ? (Math.floor(t / 0.6) % 2 ? -1 : 1) : 0 }, taxi, dry, null)
    most = max(most, abs(skew(c)))
  }
  assert.ok(most < 12, most.toFixed(1))
  assert.ok(abs(skew(c)) < 0.5 && abs(c.w) < 0.01)
})

test('the brake pedal reverses a standing car, and the throttle stops it before driving off', () => {
  // Braking while moving forward only slows the car.
  const c = rolling(20)
  run(c, { brake: 1 }, 1, { each: (c) => assert.ok(forward(c) > 0) })
  assert.ok(forward(c) < 12)
  let north = 0
  run(c, { brake: 1 }, 4.5, { each: (c) => { north = min(north, c.z) } })
  assert.ok(forward(c) < -8 && forward(c) > -12.5, 'reversing at ' + forward(c).toFixed(1))
  assert.equal(c.gear, -1)
  assert.ok(c.brake)
  assert.ok(c.z > north + 10, 'backed up ' + (c.z - north).toFixed(1) + ' m')
  // Steering works backwards, and a hard turn in reverse does not swap ends.
  const t = turning(c)
  run(c, { brake: 1, dir: 1 }, 2, t)
  assert.ok(abs(t.degrees) > 40 && abs(skew(c)) < 15 && forward(c) < -5, `${t.degrees.toFixed(0)} degrees, skew ${skew(c).toFixed(1)}`)
  // Throttle: first the car stops, then it pulls away forwards.
  let back = forward(c)
  run(c, { gas: 1 }, 0.4, { each: (c) => { assert.ok(forward(c) >= back - 1e-9); back = forward(c) } })
  run(c, { gas: 1 }, 2.5)
  assert.ok(forward(c) > 10 && c.gear >= 1)
})

test('gears climb with speed, revs stay in range and fall at each upshift', () => {
  const c = makeCar()
  assert.equal(c.gear, 1)
  let gear = 1, revs = 0, shifts = 0
  run(c, { gas: 1 }, 40, {
    each: (c) => {
      assert.ok(c.rpm >= 0 && c.rpm <= 1)
      assert.ok(c.gear === gear || c.gear === gear + 1, 'upshifts come one at a time')
      if (c.gear > gear) { shifts++; assert.ok(revs > 0.8, 'shifts near the top of the range: ' + revs) }
      gear = c.gear
      revs = c.rpm
    },
  })
  assert.equal(shifts, 5)
  assert.equal(c.gear, 6)
  assert.ok(c.rpm > 0.8 && c.rpm < 0.95)
  // Revs drop after a shift.
  const d = makeCar()
  let before = 0, after = 1
  run(d, { gas: 1 }, 2.4, { each: (c, i) => { if (c.gear === 1) before = c.rpm; else if (c.gear === 2) after = min(after, c.rpm) } })
  assert.ok(before > 0.85 && after < before - 0.1, `${before.toFixed(2)} to ${after.toFixed(2)}`)
  // Part throttle shifts earlier, braking comes back down the box, and the car idles in first.
  const e = run(makeCar(), { gas: 0.3 }, 6)
  assert.ok(e.gear >= 3 && e.rpm < 0.75, `gear ${e.gear} at ${e.rpm.toFixed(2)}`)
  run(c, { brake: 0.5 }, 6, { each: (c) => { assert.ok(c.gear <= gear); gear = c.gear } })
  assert.ok(c.gear >= 1 && c.gear <= 4 && c.speed > 5, `gear ${c.gear} at ${c.speed.toFixed(1)} m/s`)
  run(c, {}, 60)
  assert.equal(c.speed, 0)
  assert.equal(c.gear, 1)
  assert.ok(c.rpm > 0.05 && c.rpm < 0.2)
  // A wrecked car has no engine.
  const dead = Object.assign(makeCar(), { damage: 1 })
  run(dead, { gas: 1 }, 2)
  assert.ok(dead.gear === 0 && dead.speed === 0 && dead.rpm < 0.01)
})

test('the body dives, squats and leans by a few degrees, and the tyres report slip', () => {
  const degrees = (r) => (r * 180) / PI
  const c = run(makeCar(), { gas: 1 }, 1)
  assert.ok(c.ax > 8 && c.pitch > 0 && degrees(c.pitch) < 5, 'squat ' + degrees(c.pitch).toFixed(1))
  run(c, { gas: 1 }, 2)
  run(c, { brake: 1 }, 0.8)
  assert.ok(c.ax < -8 && c.pitch < 0 && degrees(c.pitch) > -5, 'dive ' + degrees(c.pitch).toFixed(1))
  const r = run(rolling(20), { gas: 0.3, dir: 1 }, 1.5)
  assert.ok(r.ay > 6 && r.roll > 0 && degrees(r.roll) < 6, 'right turn lifts the right side: ' + degrees(r.roll).toFixed(1))
  const l = run(rolling(20), { gas: 0.3, dir: -1 }, 1.5)
  assert.ok(abs(l.ay + r.ay) < 1e-9 && abs(l.roll + r.roll) < 1e-9)
  // A gentle bend makes no smoke.
  assert.equal(run(rolling(20), { gas: 0.2, dir: 0.1 }, 2).slip, 0)
  assert.ok(r.slide > 0 && abs(r.slide - abs(sideways(r))) < 1e-9)
})

test('a coasting car rolls to a complete rest', () => {
  const c = rolling(30)
  run(c, {}, 60)
  for (const key of ['speed', 'vx', 'vz', 'w', 'slide', 'slip', 'pitch', 'roll']) assert.equal(c[key], 0, key)
  const at = [c.x, c.z, c.h]
  run(c, {}, 5)
  assert.deepEqual([c.x, c.z, c.h], at)
  // Sideways at speed with the wheels turned, it still ends up parked.
  const s = Object.assign(makeCar(), { vx: 18, w: 2 })
  run(s, { dir: -1 }, 30)
  assert.equal(s.speed, 0)
  assert.equal(s.w, 0)
})

test('boost, damage and flat tyres keep their meaning', () => {
  // Boost burns the tank over its duration and lifts the top speed by about spec.power.
  const c = run(rolling(55), { gas: 1 }, 1)
  let top = 0, fired = 0
  run(c, { gas: 1, boost: true }, 6, { each: (c) => { top = max(top, c.speed); if (c.fire) fired += DT } })
  assert.ok(abs(fired - taxi.duration) < 0.05, 'burned for ' + fired.toFixed(2) + ' s')
  assert.equal(c.tank, 0)
  assert.ok(top > taxi.top + 0.7 * taxi.power && top < taxi.top + taxi.power + 0.5, 'boosted to ' + top.toFixed(1))
  run(c, { gas: 1 }, 10)
  assert.ok(abs(c.speed - taxi.top) < 1 && c.tank > 0.4)
  // Damage costs top speed.
  const hurt = run(Object.assign(makeCar(), { damage: 0.5 }), { gas: 1 }, 60)
  assert.ok(abs(hurt.speed / (taxi.top * (1 - 0.45 * 0.5)) - 1) < 0.03, String(hurt.speed))
  // Shredded tyres: half the grip, half the top speed and no boost, for as long as `flat` counts down.
  const flat = Object.assign(rolling(20), { flat: 30 })
  run(flat, { gas: 1, boost: true }, 20, { each: (c) => assert.equal(c.fire, false) })
  assert.ok(abs(flat.flat - 10) < 1e-6)
  assert.ok(abs(flat.speed / (taxi.top / 2) - 1) < 0.05, String(flat.speed))
  const stop = (c) => { const from = c.z; while (forward(c) > 0.1) drive(c, { brake: 1 }, taxi, dry, null); return from - c.z }
  const good = stop(rolling(25)), shredded = stop(Object.assign(rolling(25), { flat: 30 }))
  assert.ok(shredded > 1.6 * good, `${shredded.toFixed(1)} m against ${good.toFixed(1)} m`)
  run(flat, { gas: 1 }, 30)
  assert.equal(flat.flat, 0)
  assert.ok(flat.speed > 0.95 * taxi.top)
})

// Ten seconds of everything: launch, a bend, braking into the other lock, power, a handbrake flick.
const script = (t) => t < 3 ? { gas: 1, dir: 0 } : t < 5 ? { gas: 1, dir: 0.4 } : t < 6 ? { brake: 0.7, dir: -0.6 }
  : t < 8 ? { gas: 0.8, dir: -1 } : t < 8.6 ? { dir: 1, hand: true } : { gas: 1, dir: 0.2, boost: true }
const scripted = (dt) => {
  const c = makeCar()
  for (let i = 0, n = Math.round(10 / dt); i < n; i++) drive(c, script(i * dt), taxi, { grip: 1, dt }, null)
  return c
}

test('the same inputs give the same drive', () => {
  assert.deepEqual(scripted(DT), scripted(DT))
})

test('60, 120 and 30 steps a second agree after ten seconds', () => {
  const a = scripted(1 / 120)
  assert.ok(a.speed > 15 && hypot(a.x, a.z) > 100)
  for (const dt of [1 / 60, 1 / 30]) {
    const b = scripted(dt)
    assert.ok(hypot(a.x - b.x, a.z - b.z) < 0.05, `1/${1 / dt}: ${hypot(a.x - b.x, a.z - b.z)} m apart`)
    assert.ok(abs(wrap(a.h - b.h)) < 0.002 && abs(a.speed - b.speed) < 0.02 && a.gear === b.gear)
  }
})

test('random inputs for a minute never produce a bad number, at any step up to 1/20 s', () => {
  let seed = 20261217
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32
  for (const dt of [1 / 240, 1 / 120, 1 / 60, 1 / 30, 1 / 20])
    for (const assist of [1, 0])
      for (const s of [taxi, street(spec(factory[4]))]) {
        const c = makeCar()
        let k = {}
        for (let i = 0, n = Math.round(60 / dt); i < n; i++) {
          if (i % Math.round(0.4 / dt) === 0)
            k = { gas: random() < 0.7 ? random() : 0, brake: random() < 0.25 ? random() : 0, dir: random() * 2 - 1, hand: random() < 0.15, boost: random() < 0.3 }
          drive(c, k, s, { grip: random() < 0.5 ? 1 : 0.5, dt, assist, corner: i % 1200 < 600 ? 1 : 0 }, null)
          const where = `dt 1/${Math.round(1 / dt)}, assist ${assist}, step ${i}`
          assert.ok(finite(c), where)
          assert.ok(c.rpm >= 0 && c.rpm <= 1 && c.slip >= 0 && c.slip <= 1 && Number.isInteger(c.gear) && c.gear >= -1 && c.gear <= 6, where)
          assert.ok(abs(c.pitch) < 0.12 && abs(c.roll) < 0.12 && abs(c.steer) <= 1 && c.speed < s.top + s.power + 5 && abs(c.w) < 6, where)
        }
      }
})

// The steering rule Pursuit uses in roam.js, taken round a square of street corners 150 m apart.
// `early` adds the one thing a car with real brakes needs: slowing before the corner, not in it.
function patrol(early, grip = 1) {
  const side = 150, corners = [[0, 0], [0, -side], [side, -side], [side, 0]]
  const env = { grip, dt: DT }, level = 2, pace = 0.94 + 0.035 * level
  const s = { ...taxi, top: taxi.top * pace, acc: taxi.acc * (pace + 0.08) }
  const c = makeCar(0, 0, 0), k = { gas: 0, brake: 0, dir: 0 }
  const out = { reached: 0, outside: 0, slowest: Infinity, skew: 0, mean: 0, ok: true }
  let step = 1, stuck = 0
  for (let i = 0; i < 120 * 60; i++) {
    if (hypot(corners[step][0] - c.x, corners[step][1] - c.z) < 11) { step = (step + 1) % 4; out.reached++ }
    const [tx, tz] = corners[step], [nx, nz] = corners[(step + 1) % 4]
    const want = atan2(tx - c.x, -(tz - c.z)), err = wrap(want - c.h)
    k.dir = clamp(err * 2.4, -1, 1)
    const turn = abs(err)
    let late = false
    if (early) {
      const bend = abs(wrap(atan2(nx - tx, -(nz - tz)) - want))
      const slow = bend < 0.3 ? Infinity : max(9, 21 - 8 * bend) * Math.sqrt(grip), room = hypot(tx - c.x, tz - c.z) - 11
      late = c.speed * c.speed > slow * slow + 2 * 6.5 * grip * max(0, room)
    }
    k.brake = late || (turn > 0.7 && c.speed > 14) ? 0.8 : 0
    k.gas = k.brake ? 0 : turn > 1.2 ? 0.45 : 1
    k.hand = turn > 1.3 && c.speed > 9
    // Reverse out when wedged against something.
    if (c.speed < 0.8 && k.gas) stuck += DT
    else stuck = max(0, stuck - DT * 0.5)
    if (stuck > 1.6) {
      k.gas = 0; k.brake = 1; k.dir = -k.dir
      if (stuck > 3) stuck = 0
    }
    drive(c, k, s, env, null)
    out.ok &&= finite(c)
    out.mean += c.speed / (120 * 60)
    if (i > 360) out.slowest = min(out.slowest, c.speed)
    if (c.speed > 5) out.skew = max(out.skew, abs(atan2(sideways(c), forward(c))) * 180 / PI)
    out.outside = max(out.outside, hypot(max(0, -c.x, c.x - side), max(0, c.z, -side - c.z)))
  }
  return out
}

test('a pursuit unit with its crude controls keeps lapping a block without spinning or sticking', () => {
  // The model before this one reached 10 corners in the minute and ran 38 m wide of the square.
  const r = patrol(false)
  assert.ok(r.ok)
  assert.ok(r.reached >= 6, 'corners reached: ' + r.reached)
  assert.ok(r.mean > 20, 'mean speed ' + r.mean.toFixed(1))
  assert.ok(r.slowest > 5, 'never stuck: slowest ' + r.slowest.toFixed(1))
  assert.ok(r.skew < 75, 'never backwards: ' + r.skew.toFixed(0) + ' degrees')
  const wet = patrol(false, 0.6)
  assert.ok(wet.ok && wet.reached >= 3 && wet.slowest > 5 && wet.skew < 90, JSON.stringify(wet))
})

test('a unit that brakes for the corner takes 90 degree turns on the road', () => {
  const r = patrol(true)
  assert.ok(r.reached >= 6, 'corners reached: ' + r.reached)
  assert.ok(r.outside < 8, 'ran ' + r.outside.toFixed(1) + ' m wide')
  assert.ok(r.skew < 10 && r.slowest > 5, JSON.stringify(r))
  const wet = patrol(true, 0.6)
  assert.ok(wet.reached >= 5 && wet.outside < 12 && wet.skew < 10, JSON.stringify(wet))
})

test('a speed hump lifts a car gently at 30 km/h, hops it at 100 and is ignored on a deck', async () => {
  const { calmingRise } = await import('../public/barriers.js')
  // Flat ground with one 100 mm round-top hump across the road at z = -30; rise() averages the two
  // axles as barriers.js does.
  const at = (x, z) => calmingRise('hump', z + 30)
  const flat = (deck) => ({
    offRoad: () => 0, inWater: () => false, inBuilding: () => false, down: new Set(), collide: () => 0,
    surface: (x, z, y, out = {}) => Object.assign(out, { y: deck ? 6 : 0, ground: 0, e: deck ? { width: 20 } : null, lift: deck ? 6 : 0,
      margin: Infinity, roof: null, cover: null, px: x, pz: z }),
    mapped: { rise: (x, z, h) => (at(x + sin(h) * 1.3, z - cos(h) * 1.3) + at(x - sin(h) * 1.3, z + cos(h) * 1.3)) / 2 },
  })
  function cross(kmh, deck = false) {
    const c = Object.assign(makeCar(0, 0, 0), { vz: -kmh * KMH, speed: kmh * KMH, y: deck ? 6 : 0 })
    const city = flat(deck)
    let top = 0, air = 0
    for (let i = 0; i < 10 / DT && c.z > -60; i++) {
      drive(c, { gas: kmh > 60 ? 0.3 : 0.08 }, taxi, dry, city)
      top = max(top, c.y - (deck ? 6 : 0))
      // Off its wheels: above the hump under it.
      if (!deck && c.y - city.mapped.rise(c.x, c.z, c.h) > 0.005) air += DT
    }
    assert.ok(finite(c), 'a bad number after the hump')
    return { top, air, speed: c.speed / KMH, h: abs(wrap(c.h)) }
  }
  const slow = cross(30), fast = cross(100), deck = cross(100, true)
  assert.ok(slow.top > 0.03 && slow.top < 0.12, `30 km/h lift ${slow.top.toFixed(3)} m`)
  assert.ok(slow.air < 0.1, `30 km/h airborne ${slow.air.toFixed(2)} s`)
  assert.ok(fast.top > slow.top && fast.air > 0, `100 km/h: lift ${fast.top.toFixed(3)} m, air ${fast.air.toFixed(2)} s`)
  assert.ok(fast.top < 0.6 && fast.speed > 90 && fast.h < 0.02, `100 km/h: stays straight and keeps its speed ${JSON.stringify(fast)}`)
  assert.ok(deck.top < 0.005, `a hump under a deck lifted the car ${deck.top.toFixed(3)} m`)
  if (process.env.SHOW) console.log({ slow, fast, deck })
})

// ---- street cornering: env.corner = 1, what world.js drives with ----
test('a car follows a steep street down without hopping, and still drops off a ledge', () => {
  const ground = (height) => ({
    offRoad: () => 0, inWater: () => false, inBuilding: () => false, down: new Set(), collide: () => 0,
    surface: (x, z, y, out = {}) => Object.assign(out, { y: height(z), ground: height(z), e: null, lift: 0, margin: Infinity, roof: null, cover: null, px: x, pz: z }),
  })
  const ride = (height) => {
    const c = Object.assign(makeCar(0, 0, 0), { vz: -14, speed: 14, y: 0 }), city = ground(height)
    let gap = 0, landed = 0
    for (let i = 0; i < 4 / DT; i++) { drive(c, { gas: 0.2 }, taxi, dry, city); gap = max(gap, c.y - height(c.z)); landed = max(landed, c.landed) }
    return { gap, landed, damage: c.damage }
  }
  for (const grade of [0.1, 0.22, 0.27, 0.35]) {
    const r = ride((z) => grade * min(0, z + 5))
    assert.ok(r.gap < 0.2 && r.landed === 0 && r.damage === 0, grade + ': ' + JSON.stringify(r))
  }
  assert.ok(ride((z) => (z < -10 ? -1.5 : 0)).gap > 1)
})

const town = { ...dry, corner: 1 }
// How far the car's path (not its nose) has bent after some seconds, degrees.
const bent = (v, k, seconds, env) => {
  const c = run(rolling(v), { dir: 1, ...k }, seconds, { env })
  return (atan2(c.vx, -c.vz) * 180) / PI
}

test('street cornering: braking or pulling the handbrake while turning bends the path, not only the nose', () => {
  for (const s of [80, 110]) {
    for (const [name, k, gain] of [['brake', { brake: 1 }, 1.8], ['handbrake', { hand: true }, 2], ['coasting', {}, 1.3], ['throttle', { gas: 1 }, 1.2]]) {
      const plain = bent(s * KMH, k, 1, dry), street = bent(s * KMH, k, 1, town)
      assert.ok(street > gain * plain, `${name} at ${s} km/h: ${street.toFixed(0)} degrees, ${plain.toFixed(0)} without`)
    }
  }
  assert.ok(bent(80 * KMH, { hand: true }, 1.5, town) > 60)
  // Left mirrors right, and assist 0 stays raw.
  const l = run(rolling(25), { dir: -1, hand: true }, 1, { env: town }), r = run(rolling(25), { dir: 1, hand: true }, 1, { env: town })
  assert.ok(abs(l.x + r.x) < 1e-6 && abs(l.z - r.z) < 1e-6)
  assert.deepEqual(run(rolling(25), { dir: 1, hand: true }, 1, { env: { ...town, assist: 0 } }), run(rolling(25), { dir: 1, hand: true }, 1, { env: { ...dry, assist: 0 } }))
})

test('street cornering stays controllable: no spins, clean recovery, same braking distance, less in the wet', () => {
  for (const s of [taxi, hatch, coupe, street(spec(factory[4]))]) {
    for (const k of [{}, { brake: 1 }, { gas: 1 }]) {
      let most = 0
      run(rolling(40), { ...k, dir: 1 }, 4, { s, env: town, each: (c) => { if (c.speed > 6 && forward(c) > 0) most = max(most, abs(skew(c))) } })
      assert.ok(most < 20, JSON.stringify(k) + ' slid to ' + most.toFixed(1))
    }
    // A handbrake corner, then off it and on the power.
    const c = run(rolling(30), { hand: true, dir: 1 }, 0.9, { s, env: town })
    assert.ok(abs(skew(c)) < 70, 'held at ' + skew(c).toFixed(0))
    run(c, { gas: 1 }, 2.5, { s, env: town })
    assert.ok(abs(skew(c)) < 3 && abs(c.w) < 0.05 && forward(c) > 15, `skew ${skew(c).toFixed(1)}, speed ${forward(c).toFixed(1)}`)
  }
  const stop = (env) => -run(rolling(25), { brake: 1 }, 2, { env }).z
  assert.ok(abs(stop(town) - stop(dry)) < 0.01)
  assert.ok(bent(22, { brake: 1 }, 1, { ...town, grip: 0.6 }) < 0.8 * bent(22, { brake: 1 }, 1, town))
})
