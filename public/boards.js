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
export const RAISED = 2.5 // m above the ground: higher than that, the car passes over the boards
export const REWARD = 250, MILESTONE = 2500
const KEY = 'need-for-kassie:boards:1'
const CELL = 250

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

export function createBoards(data, storage = memory()) {
  const list = (data?.boards ?? []).filter((b) => Array.isArray(b) && b.length >= 3).map(([x, z, facing, ad = 0], i) => ({ i, x, z, facing: (facing * Math.PI) / 180, ad: BOARD_ADS[ad % BOARD_ADS.length] }))
  // The stamp of the pack the boards were placed for: finds are kept by index, so another set starts afresh.
  const stamp = data?.stamp ?? ''
  let saved = {}
  try { saved = JSON.parse(storage.getItem(KEY) ?? '{}') ?? {} } catch {}
  const found = new Set(saved.stamp === stamp && Array.isArray(saved.found) ? saved.found.filter((i) => i >= 0 && i < list.length) : [])
  const save = () => { try { storage.setItem(KEY, JSON.stringify({ stamp, found: [...found] })) } catch {} }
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

  return {
    frame(car = {}) {
      const out = []
      if (!((car.speed ?? 0) >= SMASH) || (car.above ?? 0) > RAISED) return out
      for (const b of around(car.x ?? 0, car.z ?? 0, REACH)) {
        if (found.has(b.i)) continue
        found.add(b.i)
        const milestone = found.size % 10 === 0
        out.push({ type: 'board', i: b.i, ad: b.ad, found: found.size, total: list.length, reward: REWARD + (milestone ? MILESTONE : 0), milestone })
      }
      if (out.length) save()
      return out
    },
    near(x, z, radius = 400) { return around(x, z, radius).map((b) => ({ i: b.i, x: b.x, z: b.z, facing: b.facing, ad: b.ad, found: found.has(b.i) })) },
    found: (i) => found.has(i),
    reset() { found.clear(); save() },
    get state() { return { found: found.size, total: list.length, next: 10 - (found.size % 10) } },
  }
}
