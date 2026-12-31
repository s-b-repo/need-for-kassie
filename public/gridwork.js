// Work that only exists because the lights are out: the numbers and the rules, without the street (gridlife.js has that).
//
//   diesel   drums of diesel to a club that sits in the dark. It is worth something as long as the outage lasts
//   guard    three minutes at a substation while people with bolt cutters come for the cable. Hold it and the block
//            has its power back early
//   strip    the other side of the same fence: strip it for the Copper Kings, and the block stays dark a slot longer
//
//   substations(powerJson)        [{ x, z, r, kv, pts }] every yard on the map, in metres (power.js decodePower)
//   nearest(list, x, z, o)        the nearest that ok(s) says yes to, no nearer than o.from and no further than o.to
//   dieselPay(km)                 what a load of drums is worth at that distance
//   secondsLeft(outage, hour)     seconds of play until the power is back
//   createDrums()                 .bump(damage) → true when that knock cost a drum; .left, .share of the pay
//   createWatch({ random })       the three minutes: .frame(dt, { near, cutting }) → { left, cable, send, done, lost }
//   createStripping()             the work at the fence: .frame(dt, { still }) → { share, cut, done }
import { decodePower } from './power.js'

const { hypot, max, min, round, floor, ceil } = Math

export const HOUR = 150 // seconds of play in an hour on the clock (world.js)
export const WORK = {
  diesel: { id: 'grid-diesel', name: 'Diesel for the dancefloor', pay: 2800, per: 350, drums: 5, near: 900, far: 7000, spare: 45, rest: 24 },
  guard: { id: 'grid-guard', name: 'Night watch', pay: 6000, hold: 180, reach: 110, near: 250, far: 7000, rest: 12, waves: [[10, 1], [58, 1], [104, 2]], health: 2, cut: 40 },
  strip: { id: 'grid-strip', name: 'Copper harvest', pay: 9000, stars: 3, work: 30, pieces: 5, near: 250, far: 7000, rest: 24, away: 2600, reach: 26 },
  inverter: { id: 'grid-inverter', name: 'Inverter rush', pay: 4600, per: 420, cells: 4, near: 600, far: 7500, spare: 55, timer: 165, rest: 18, fragile: 0.035 },
}

export function substations(json) {
  const out = [], seen = new Set()
  for (const [key, rows] of Object.entries(json?.tiles ?? json ?? {})) {
    const [tx, ty] = key.split('_').map(Number)
    if (!Number.isFinite(tx) || !Number.isFinite(ty) || !Array.isArray(rows)) continue
    for (const s of decodePower(rows.filter((r) => r[0] === 2), { tx, ty }).subs) {
      const n = s.pts.length / 2
      let x = 0, z = 0, r = 0
      for (let i = 0; i < n; i++) { x += s.pts[2 * i] / n; z += s.pts[2 * i + 1] / n }
      for (let i = 0; i < n; i++) r = max(r, hypot(s.pts[2 * i] - x, s.pts[2 * i + 1] - z))
      // A yard on the edge of two tiles is on the map twice.
      const id = round(x / 20) + ',' + round(z / 20)
      if (n < 3 || seen.has(id)) continue
      seen.add(id)
      out.push({ id, x, z, r, kv: s.kv ?? 0, pts: s.pts })
    }
  }
  return out
}
export function nearest(list, x, z, { from = 0, to = Infinity, ok = () => true } = {}) {
  let best = null, near = to
  for (const s of list) {
    const d = hypot(s.x - x, s.z - z)
    if (d >= from && d < near && ok(s)) { near = d; best = s }
  }
  return best && { ...best, d: near }
}

export const dieselPay = (km) => round((WORK.diesel.pay + WORK.diesel.per * max(0, km)) / 10) * 10
export const inverterPay = (km) => round((WORK.inverter.pay + WORK.inverter.per * max(0, km)) / 10) * 10
export const secondsLeft = (outage, now) => max(0, (outage?.to ?? now) - now) * HOUR

// Extract mapped hospital & clinic POIs from manifest.pois ([name, kind, x, y] with z = -y).
export function clinicsFrom(pois = []) {
  const out = []
  for (const p of pois ?? []) {
    if (!Array.isArray(p) || p[1] !== 'hospital') continue
    const x = Number(p[2]), z = -Number(p[3])
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue
    out.push({ id: round(x / 10) + ',' + round(z / 10), name: p[0] || 'Community clinic', kind: 'hospital', x, z })
  }
  return out
}

// Fragile lithium inverter battery pack for emergency clinic/hospital rush runs.
export function createBatteryPack(cells = WORK.inverter.cells, fragile = WORK.inverter.fragile) {
  let left = cells
  return {
    get left() { return left },
    get share() { return left / cells },
    bump(damage) {
      if (!(damage > fragile) || left < 1) return false
      left--
      return true
    },
  }
}

export function createDrums(n = WORK.diesel.drums) {
  let left = n
  return {
    get left() { return left },
    get share() { return left / n },
    // A kerb costs nothing. A crash throws one off the back.
    bump(damage) {
      if (!(damage > 0.02) || left < 1) return false
      left--
      return true
    },
  }
}

export function createWatch({ random = Math.random } = {}) {
  const W = WORK.guard, waves = W.waves.map(([at, n]) => ({ at: at + random() * 8, n }))
  let t = 0, cable = 1
  return {
    get cable() { return cable },
    // near: he is at the yard. cutting: how many are at the cable now. The clock stands still while he is away; the
    // bolt cutters do not.
    frame(dt, { near = true, cutting = 0 } = {}) {
      if (near) t += dt
      cable = max(0, cable - (dt * cutting) / W.cut)
      let send = 0
      while (waves.length && t >= waves[0].at) send += waves.shift().n
      return { left: max(0, W.hold - t), cable, send, lost: cable <= 0, done: cable > 0 && t >= W.hold }
    },
  }
}

export function createStripping() {
  const W = WORK.strip
  let t = 0, cut = 0
  return {
    frame(dt, { still = false } = {}) {
      if (still) t = min(W.work, t + dt)
      const n = floor((t / W.work) * W.pieces + 1e-6), fresh = n > cut
      cut = n
      return { share: t / W.work, cut: fresh, pieces: n, left: ceil(W.work - t), done: t >= W.work }
    },
  }
}
