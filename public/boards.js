// Ad boards to smash and collect (public/map/boards.json, built by tools/boards.mjs): 150 invented ads beside
// main roads, a dozen of them where OpenStreetMap maps a billboard. Drive through one fast enough and it is
// found for good: cash for each, more for every tenth, everything kept in localStorage. Pure logic: the host
// draws the boards and the splinters.
//
//   const boards = createBoards(await (await fetch('/map/boards.json')).json(), localStorage)
//   boards.frame(car)  ->  news[]     car: { x, z, speed (m/s), above (m over the bare ground under the car; on a
//                                    bridge deck or in the air it is the height up there) }. A board within REACH
//                                    at SMASH m/s or more breaks, unless the car is more than RAISED above the
//                                    ground the boards stand on (a deck passing over them).
//   boards.near(x, z, radius)        the boards to draw there: [{ i, x, z, facing (rad), ad, found }]
//   boards.found(i)                  whether board i has been found
//   boards.state     { found, total, next (boards to the next milestone) }
//   boards.reset()   forget every find (a new career)
//
// News: { type: 'board', i, ad (banter.js BOARD_ADS entry), found, total, reward, milestone }
//       milestone is true on every tenth find, which pays MILESTONE on top. A board is news only once.
// Feed each 'board' to hustle.event('board').
import { BOARD_ADS } from './banter.js'

export const REACH = 3.2 // m from the board's middle
export const SMASH = 8 // m/s (about 30 km/h) to break it
export const FAST_SMASH = 120 / 3.6 // m/s (120 km/h): high-speed smash bonus +50%
export const FAST_BONUS = 0.5
export const RAISED = 2.5 // m above the ground: higher than that, the car passes over the boards
export const REWARD = 250, MILESTONE = 2500
export const STREAK_WINDOW = 90 // seconds to chain smash streaks
export const STREAK_MULTS = Object.freeze([1, 1.5, 2, 2.5, 3])
export const PING_THRESHOLD = 0.5 // 50% found unlocks radar board ping
export const REGIONS = Object.freeze([
  Object.freeze({ id: 'soweto', name: 'Soweto', x: -10992, z: 24686, bonus: 6000 }),
  Object.freeze({ id: 'cbd', name: 'Joburg CBD', x: 4500, z: 22600, bonus: 6000 }),
  Object.freeze({ id: 'sandton', name: 'Sandton', x: 5453, z: 11584, bonus: 7500 }),
  Object.freeze({ id: 'midrand', name: 'Midrand', x: 12606, z: -76, bonus: 6000 }),
  Object.freeze({ id: 'pretoria', name: 'Pretoria', x: 18853, z: -28134, bonus: 7500 }),
  Object.freeze({ id: 'eastrand', name: 'East Rand', x: 25000, z: 22000, bonus: 6000 }),
])
const REGION_MAP = new Map(REGIONS.map((r) => [r.id, r]))
const KEY = 'need-for-kassie:boards:1'
const CELL = 250

export function regionOf(x, z) {
  let best = REGIONS[0], bd = Infinity
  for (const r of REGIONS) {
    const d = Math.hypot(x - r.x, z - r.z)
    if (d < bd) { bd = d; best = r }
  }
  return best
}

export function streakMultFor(count) {
  if (!(count >= 1)) return 1
  return STREAK_MULTS[Math.min(STREAK_MULTS.length - 1, Math.floor(count) - 1)]
}

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

export function createBoards(data, storage = memory()) {
  const list = (data?.boards ?? []).filter((b) => Array.isArray(b) && b.length >= 3).map(([x, z, facing, ad = 0], i) => ({
    i, x, z, facing: (facing * Math.PI) / 180, ad: BOARD_ADS[ad % BOARD_ADS.length], region: regionOf(x, z).id,
  }))
  const byRegion = new Map(REGIONS.map((r) => [r.id, []]))
  for (const b of list) byRegion.get(b.region).push(b.i)
  // The stamp of the pack the boards were placed for: finds are kept by index, so another set starts afresh.
  const stamp = data?.stamp ?? ''
  let saved = {}
  try { saved = JSON.parse(storage.getItem(KEY) ?? '{}') ?? {} } catch {}
  const sameStamp = saved.stamp === stamp
  const found = new Set(sameStamp && Array.isArray(saved.found) ? saved.found.filter((i) => Number.isInteger(i) && i >= 0 && i < list.length) : [])
  const completedRegions = new Set(sameStamp && Array.isArray(saved.regions) ? saved.regions.filter((id) => REGION_MAP.has(id)) : [])
  for (const [rid, ids] of byRegion) if (ids.length > 0 && ids.every((i) => found.has(i))) completedRegions.add(rid)
  const save = () => { try { storage.setItem(KEY, JSON.stringify({ stamp, found: [...found], regions: [...completedRegions] })) } catch {} }
  const grid = new Map()
  for (const b of list) {
    const k = Math.floor(b.x / CELL) + ',' + Math.floor(b.z / CELL)
    if (!grid.has(k)) grid.set(k, [])
    grid.get(k).push(b)
  }
  function around(x, z, r) {
    const out = []
    for (let gx = Math.floor((x - r) / CELL); gx <= Math.floor((x + r) / CELL); gx++)
      for (let gz = Math.floor((z - r) / CELL); gz <= Math.floor((z + r) / CELL); gz++)
        for (const b of grid.get(gx + ',' + gz) ?? []) if (Math.hypot(b.x - x, b.z - z) <= r) out.push(b)
    return out
  }
  let clock = 0, streak = 0, streakUntil = -Infinity
  const pingUnlocked = () => list.length > 0 && found.size / list.length >= PING_THRESHOLD
  const regions = () => REGIONS.map((r) => {
    const ids = byRegion.get(r.id)
    let got = 0
    for (const i of ids) if (found.has(i)) got++
    return { id: r.id, name: r.name, found: got, total: ids.length, complete: ids.length > 0 && got === ids.length, bonus: r.bonus }
  })

  return {
    frame(car = {}) {
      const out = []
      const hasNow = typeof car.now === 'number' && Number.isFinite(car.now)
      const hasDt = typeof car.dt === 'number' && Number.isFinite(car.dt) && car.dt > 0
      const timed = hasNow || hasDt
      if (hasNow) clock = car.now
      else if (hasDt) clock += car.dt
      if (timed && streak > 0 && clock > streakUntil) streak = 0
      if (!((car.speed ?? 0) >= SMASH) || (car.above ?? 0) > RAISED) return out
      for (const b of around(car.x ?? 0, car.z ?? 0, REACH)) {
        if (found.has(b.i)) continue
        found.add(b.i)
        if (timed) {
          streak = clock <= streakUntil ? streak + 1 : 1
          streakUntil = clock + STREAK_WINDOW
        }
        const streakCount = timed ? streak : 1
        const streakMult = timed ? streakMultFor(streakCount) : 1
        const fast = (car.speed ?? 0) >= FAST_SMASH
        const baseReward = Math.round(REWARD * streakMult * (fast ? 1 + FAST_BONUS : 1))
        const milestone = found.size % 10 === 0
        const regIds = byRegion.get(b.region)
        let regionComplete = null
        if (regIds && regIds.length > 0 && !completedRegions.has(b.region) && regIds.every((id) => found.has(id))) {
          completedRegions.add(b.region)
          const reg = REGION_MAP.get(b.region)
          regionComplete = { id: reg.id, name: reg.name, bonus: reg.bonus }
        }
        const reward = baseReward + (milestone ? MILESTONE : 0) + (regionComplete ? regionComplete.bonus : 0)
        out.push({
          type: 'board', i: b.i, ad: b.ad, region: b.region,
          found: found.size, total: list.length,
          reward, baseReward, milestone,
          fast, slowmoPulse: fast ? 0.25 : 0,
          streak: streakCount, streakMult,
          regionComplete,
        })
      }
      if (out.length) save()
      return out
    },
    near(x, z, radius = 400) { return around(x, z, radius).map((b) => ({ i: b.i, x: b.x, z: b.z, facing: b.facing, ad: b.ad, region: b.region, found: found.has(b.i) })) },
    ping(x, z, radius = 1500, { limit = 8, force = false } = {}) {
      if (!force && !pingUnlocked()) return []
      return around(x, z, radius)
        .filter((b) => !found.has(b.i))
        .map((b) => ({ i: b.i, x: b.x, z: b.z, region: b.region, d: Math.hypot(b.x - x, b.z - z) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, Math.max(1, limit))
    },
    regions,
    get pingUnlocked() { return pingUnlocked() },
    found: (i) => found.has(i),
    reset() { found.clear(); completedRegions.clear(); streak = 0; streakUntil = -Infinity; save() },
    get state() {
      const streakActive = streak > 0 && clock <= streakUntil
      return {
        found: found.size,
        total: list.length,
        next: 10 - (found.size % 10),
        streak: streakActive ? streak : 0,
        streakMult: streakActive ? streakMultFor(streak) : 1,
        streakLeft: streakActive ? Math.max(0, streakUntil - clock) : 0,
        pingUnlocked: pingUnlocked(),
        regionsDone: completedRegions.size,
        regionsTotal: REGIONS.filter((r) => (byRegion.get(r.id)?.length ?? 0) > 0).length,
      }
    },
  }
}
