// The driving test at the testing yard, judged from where the car is and nothing else. Pure logic: yardlife.js puts the cones
// on a piece of open ground and shows what this says.
//
//   const test = createTest({ hw, hl })      half the width and half the length of his car, metres
//   test.cones      [{ x, z, down }]         the yard's own frame: he starts at 0,0 and z runs down the course, x to the right
//   test.boxes      { dock, park, plate }    [x0, x1, z0, z1]
//   test.step(dt, { x, z, h, speed })        h: his heading in that frame, 0 along z. Returns news:
//       { type: 'cone', n } { type: 'done', task } { type: 'roll', by } { type: 'out' } { type: 'over', passed, why }
//   test.task       'dock' | 'park' | 'hill' | 'end' | null     test.held  0 to 1: how long he has stood where he must
//   test.faults, test.left, test.pull        the plate pulls the car back so hard, m/s2, while he stands or drives on it
//   test.grade      { dock, park, hill, clean }   true, false or null (still to come)
//
// In reverse into the dock, forwards or backwards into the parking place, then the steel plate: it is tilted by an old
// motor and pulls like a hill. Rolling back more than ROLL there is what the examiner has been waiting for.
const { sin, cos, max, min, abs, hypot, atan2 } = Math
export const TIME = 210, STAND = 1, ROLL = 0.45, HILL = 2 // seconds in all, and to stand still in a box; metres; seconds on the plate
export const FAULT = { cone: 3, roll: 6, out: 4 }, FAIL = 9 // faults; so many and it is over
export const LANE = 4.6, LONG = 62 // half the width of the lane, and how far it goes
export const PULL = 1.35 // m/s2: a slope of one in seven
// The open grounds the course is laid out on: where it begins and which way it runs. No tree and no tuft grows there.
export const GROUNDS = [
  { id: 'south', name: 'Booysens Testing Yard', x: 3166, z: 25343, h: 2.356 },
  { id: 'mid', name: 'Halfway House Testing Yard', x: 13428, z: -841, h: 2.356 },
  { id: 'north', name: 'Pretoria West Testing Yard', x: 15243, z: -27164, h: 0 },
  { id: 'east', name: 'Comet Testing Yard', x: 23986, z: 23034, h: 1.571 },
]
export function onGround(x, z) {
  for (const g of GROUNDS) {
    const dx = x - g.x, dz = z - g.z
    if (dx * dx + dz * dz > 7000) continue
    const u = dx * Math.cos(g.h) + dz * Math.sin(g.h), v = dx * Math.sin(g.h) - dz * Math.cos(g.h)
    if (u > -17 && u < 14 && v > -14 && v < 74) return true
  }
  return false
}
export const TASKS = [['dock', 'Alley dock', 'Reverse into the bay on the left, nose to the lane'], ['park', 'Parallel parking', 'Into the box on the right, straight, between the cones'], ['hill', 'Hill start', 'Stop on the steel plate, hold it, and pull away without rolling back'], ['clean', 'No cones, no roll-back', 'Everything else he is writing down']]

const wrap = (a) => atan2(sin(a), cos(a))
export function corners({ x, z, h }, hw, hl) {
  const s = sin(h), c = cos(h)
  return [[-hw, hl], [hw, hl], [hw, -hl], [-hw, -hl]].map(([a, b]) => ({ x: x + a * c + b * s, z: z - a * s + b * c }))
}
const inside = (list, [x0, x1, z0, z1]) => list.every((p) => p.x >= x0 && p.x <= x1 && p.z >= z0 && p.z <= z1)

export function course(hw, hl) {
  const w = 2 * hw, l = 2 * hl, dockW = w + 1.7, dockZ = 18, parkW = w + 1, parkL = l * 1.7 + 0.8, parkZ = 27
  const boxes = { dock: [-LANE - l - 1.4, -LANE + 0.5, dockZ - dockW / 2, dockZ + dockW / 2], park: [LANE - 0.4, LANE + parkW, parkZ, parkZ + parkL], plate: [-3.4, 3.4, 45, 53] }
  const cones = []
  const row = (x0, z0, x1, z1, gap = 3.4) => { const n = max(1, Math.round(hypot(x1 - x0, z1 - z0) / gap)); for (let i = 0; i <= n; i++) cones.push({ x: x0 + ((x1 - x0) * i) / n, z: z0 + ((z1 - z0) * i) / n, down: false }) }
  const [dx, , d0, d1] = boxes.dock, [, px, p0, p1] = boxes.park, L = -LANE - 0.3, R = LANE + 0.3
  // The left edge with the mouth of the dock in it, the right one with the parking place.
  row(L, 0, L, d0 - 0.4); row(L, d1 + 0.4, L, LONG)
  row(L - 2.6, d0 - 0.3, dx - 0.3, d0 - 0.3, 2.6); row(L - 2.6, d1 + 0.3, dx - 0.3, d1 + 0.3, 2.6); row(dx - 0.6, d0 + 0.6, dx - 0.6, d1 - 0.6, 2.4)
  row(R, 0, R, p0 - 0.4); row(R, p1 + 0.4, R, LONG)
  row(px + 0.4, p0 + 0.4, px + 0.4, p1 - 0.4, 2.8); row(R + 1.5, p0 - 0.5, px, p0 - 0.5, 1.6); row(R + 1.5, p1 + 0.5, px, p1 + 0.5, 1.6)
  return { boxes, cones, bounds: [dx - 3, px + 3, -9, LONG + 8] }
}

export function createTest({ hw = 0.9, hl = 2.2 } = {}) {
  const { boxes, cones, bounds } = course(hw, hl)
  const order = ['dock', 'park', 'hill', 'end']
  let at = 0, faults = 0, time = 0, held = 0, best = -Infinity, rolled = 0, stood = false, over = false, outside = false
  const grade = { dock: null, park: null, hill: null, clean: null }
  const news = []
  const finish = (passed, why) => { over = true; for (const k in grade) if (grade[k] === null) grade[k] = k === 'clean' ? passed && faults === 0 : false; news.push({ type: 'over', passed, why }) }
  const fault = (n) => { faults += n; grade.clean = false; if (faults >= FAIL && !over) finish(false, 'Too many faults') }
  const done = (task) => { grade[task] = true; at++; held = 0; news.push({ type: 'done', task }) }
  return {
    cones, boxes, bounds, grade,
    get task() { return over ? null : order[at] },
    get held() { return min(1, held) },
    get faults() { return faults },
    get left() { return max(0, TIME - time) },
    get over() { return over },
    // It only works while it is needed: nobody is pulled about on the way to the dock.
    pull(c) { return order[at] === 'hill' && !over && c.x > boxes.plate[0] && c.x < boxes.plate[1] && c.z > boxes.plate[2] - 1 && c.z < boxes.plate[3] ? PULL : 0 },
    step(dt, c) {
      news.length = 0
      if (over) return news
      time += dt
      const box = corners(c, hw, hl), s = sin(c.h), k = cos(c.h)
      for (let i = 0; i < cones.length; i++) {
        const q = cones[i]
        if (q.down) continue
        const x = q.x - c.x, z = q.z - c.z, a = x * k - z * s, b = x * s + z * k
        if (abs(a) < hw + 0.12 && abs(b) < hl + 0.12) { q.down = true; news.push({ type: 'cone', n: i }); fault(FAULT.cone); if (over) return news }
      }
      const away = c.x < bounds[0] || c.x > bounds[1] || c.z < bounds[2] || c.z > bounds[3]
      if (away && !outside) { news.push({ type: 'out' }); fault(FAULT.out); if (over) return news }
      outside = away
      const task = order[at], still = c.speed < 0.35
      if (task === 'dock' || task === 'park') {
        const turn = abs(wrap(c.h - (task === 'dock' ? Math.PI / 2 : 0)))
        held = still && turn < 0.3 && inside(box, boxes[task]) ? held + dt / STAND : 0
        if (held >= 1) done(task)
      } else if (task === 'hill') {
        const on = c.z > boxes.plate[2] && c.z < boxes.plate[3] && abs(c.x) < boxes.plate[1]
        if (!stood) {
          held = on && still ? held + dt / HILL : max(0, held - dt)
          if (held >= 1) { stood = true; best = c.z; held = 1 }
        } else {
          best = max(best, c.z)
          if (best - c.z > ROLL) { rolled = best - c.z; best = c.z; stood = false; held = 0; news.push({ type: 'roll', by: rolled }); fault(FAULT.roll); if (over) return news }
          else if (c.z - hl > boxes.plate[3] - 2) done('hill')
        }
      } else if (c.z > LONG - 2) finish(true, faults ? faults + (faults === 1 ? ' fault' : ' faults') : 'Not one fault')
      if (!over && time >= TIME) finish(false, 'Out of time')
      return news
    },
  }
}
