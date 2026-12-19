// The province's edge: drive out of Gauteng and the game warns, gives a grace period, then (still out)
// says goodbye with farewell.js. Pure logic; the host shows the warning and the farewell.
//
//   const border = createBorder(overview.boundary, { grace: GRACE })
//     overview.boundary: rings of flat [x, y, x, y, …] in map space, y north (= −z in game space)
//   border.frame(dt, x, z, { hold })  ->  news[]: { type: 'border-out', left } when the car crosses out,
//                         { type: 'border-left', left } each whole second it stays out,
//                         { type: 'border-back' } when it comes back in time,
//                         { type: 'border-gone' } once, when the grace runs out.
//                         hold: true in races, story drives, busts and scenes: no warning, and the clock
//                         stops (it starts again from the full grace).
//   border.inside(x, z)   whether (x, z) in game space is in the province
//   border.gone           true once border-gone was sent
//   border.reset()        a new run
// With no rings (a pack without a boundary) everything is inside.
export const GRACE = 20 // seconds outside before the farewell
export const CHECK = 0.25 // seconds between checks

export function inRing(ring, x, y) {
  let inside = false
  for (let i = 0, j = ring.length - 2; i < ring.length; j = i, i += 2) {
    const xi = ring[i], yi = ring[i + 1], xj = ring[j], yj = ring[j + 1]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function createBorder(rings = [], { grace = GRACE } = {}) {
  const list = (rings ?? []).filter((r) => r?.length >= 6).map((r) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let i = 0; i < r.length; i += 2) { x0 = Math.min(x0, r[i]); x1 = Math.max(x1, r[i]); y0 = Math.min(y0, r[i + 1]); y1 = Math.max(y1, r[i + 1]) }
    return { r, x0, y0, x1, y1 }
  })
  let out = false, left = grace, wait = 0, gone = false, shown = Math.ceil(grace)
  // Even-odd over all rings, so a hole (or an enclave) works.
  const inside = (x, z) => {
    if (!list.length) return true
    const y = -z
    let n = 0
    for (const b of list) if (x >= b.x0 && x <= b.x1 && y >= b.y0 && y <= b.y1 && inRing(b.r, x, y)) n++
    return n % 2 === 1
  }
  return {
    inside,
    get gone() { return gone },
    get out() { return out },
    reset() { out = false; left = grace; wait = 0; gone = false },
    frame(dt, x, z, { hold = false } = {}) {
      const news = []
      if (gone || !Number.isFinite(x) || !Number.isFinite(z)) return news
      const step = Math.max(0, +dt || 0)
      if (hold) { if (out) { out = false; left = grace } return news }
      if ((wait -= step) <= 0) {
        wait = CHECK
        const now = !inside(x, z)
        if (now && !out) { out = true; left = grace; shown = Math.ceil(grace); news.push({ type: 'border-out', left: shown }) }
        else if (!now && out) { out = false; left = grace; news.push({ type: 'border-back' }) }
      }
      if (out) {
        left -= step
        if (left <= 0) { gone = true; out = false; news.push({ type: 'border-gone' }) }
        else if (Math.ceil(left) < shown) { shown = Math.ceil(left); news.push({ type: 'border-left', left: shown }) }
      }
      return news
    },
  }
}
