// Road rage: every driver near the player has a temper. Hit them, squeeze past, sit on their bumper, hoot at them
// or block the road and it rises; left alone it cools. First they hoot, then they shout (and brake-test a
// tailgater), and one who has had enough comes after the player in their own car. Pure logic, no three.js.
//
//   const rage = createRoadRage({ random })
//   rage.provoke(traffic, i, why, k)   something done to traffic car i: a WHY key, times k
//   rage.frame(dt, car, traffic, { chase, red })  every frame. chase: may anyone give chase now; red(): is the
//                                      player waiting at a red robot (nobody is blamed for that). Returns news:
//     { type: 'hoot', i, x, z } { type: 'shout', i, line, why } { type: 'brake-check', i } { type: 'chase', i, line, why }
//     On 'chase' the host turns car i into a driven car and keeps calling
//   rage.hunt(dt, unit, car, { police, wrecked })  while it is after the player. Null, or how it ended:
//     'cooled' | 'lost' | 'vented' (caught the player standing, said it to their face) | 'police' | 'wrecked'
//   rage.anger(traffic, i)  0..1;  rage.hunting;  rage.stop()
//
// Nobody gets hurt and nobody is armed: it is hooting, shouting and shoving with cars.
const { min, max, abs, sin, cos, hypot } = Math

export const WHY = { hit: 0.8, scrape: 0.3, pass: 0.2, hoot: 0.22, block: 0.13, tail: 0.11 } // block and tail are per second
export const TEMPER = { careful: 0.5, dawdler: 0.4, ordinary: 0.8, impaired: 1.2, chancer: 1.3, speedster: 1.4 }
export const HOOT = 0.35, SHOUT = 0.65, SNAP = 1
export const COOL = 0.03 // a second
export const PATIENCE = 4 // s standing in the road before anyone minds
export const BURN = [25, 45] // s a driver keeps up the chase
export const REST = [60, 110] // s before the next one
export const LOSE = 180, VENT = 3 // metres; seconds beside a standing player
const LINES = {
  hit: ['My CAR! Look at my car!', 'Where did you get your licence, the spaza?', 'You are paying for that bumper!'],
  scrape: ['That is my door, not a wall!', 'Paint costs money, my friend!'],
  pass: ['Are you mad? There are lanes!', 'Hayibo! You nearly took my mirror!'],
  hoot: ['Hoot again! Hoot again and see!', 'Must I fly over them?'],
  block: ['Is this a road or your lounge?', 'Move! Some of us have jobs!'],
  tail: ['Come sit on the back seat, it is closer!', 'Back off my boot!'],
}
const GRUDGE = { hit: 'you hit them', scrape: 'you scraped them', pass: 'you squeezed past them', hoot: 'you hooted at them', block: 'you blocked the road', tail: 'you sat on their bumper' }
export const grudge = (why) => GRUDGE[why] ?? 'you upset them'

export function createRoadRage({ random = Math.random } = {}) {
  const moods = new Map() // slot -> { born, anger, temper, stage, why, next }
  let still = 0, rest = 0, hunting = null
  const between = ([a, b]) => a + (b - a) * random()
  const line = (why) => { const l = LINES[why] ?? LINES.hit; return l[min(l.length - 1, Math.floor(random() * l.length))] }
  // The mood of whoever drives slot i now: a recycled slot is somebody new.
  function mood(t, i, make) {
    let m = moods.get(i)
    if (m && m.born !== t.born[i]) { moods.delete(i); m = null }
    if (!m && make) moods.set(i, (m = { born: t.born[i], anger: 0, temper: (TEMPER[t.drv[i]?.type] ?? 1) * (0.7 + 0.6 * random()), stage: 0, why: null, next: 0 }))
    return m
  }
  function provoke(t, i, why, k = 1) {
    if (!(i >= 0 && i < t.n) || !(k > 0) || t.wrecked[i]) return 0
    const m = mood(t, i, true)
    m.anger = min(SNAP, m.anger + (WHY[why] ?? 0.2) * k * m.temper)
    m.why = why
    return m.anger
  }
  function frame(dt, car, t, { chase = false, red = () => false } = {}) {
    const news = []
    if (!(dt > 0)) return news
    rest = max(0, rest - dt)
    still = car.speed < 2 ? still + dt : 0
    const fx = sin(car.h), fz = -cos(car.h)
    let behind = [], queue = false
    for (let i = 0; i < t.n; i++) {
      const dx = t.x[i] - car.x, dz = t.z[i] - car.z
      if (abs(dx) > 14 || abs(dz) > 14 || t.state[i] || abs(t.y[i] - (car.y ?? t.y[i])) > 3) continue
      const lon = dx * fx + dz * fz, lat = dz * fx - dx * fz
      if (abs(lat) > 1.7 || cos(t.h[i] - car.h) < 0.7) continue
      if (lon > 3 && lon < 12) {
        queue = true
        if (car.speed > 10 && lon < 9.5) {
          provoke(t, i, 'tail', dt)
          const m = moods.get(i)
          // A brake test for whoever will not back off.
          if (m?.anger > 0.5 && t.slip && t.slip[i] <= 0 && !(m.tested > 0)) { m.tested = 8; t.slip[i] = 0.7; t.slipKind[i] = 4; news.push({ type: 'brake-check', i }) }
        }
      } else if (lon < -3 && lon > -13 && t.v[i] < 2) behind.push(i)
    }
    // Standing in the road with nothing ahead and no red robot: whoever is stuck behind minds.
    if (behind.length && still > PATIENCE && !queue && !red()) for (const i of behind) provoke(t, i, 'block', dt)
    for (const [i, m] of moods) {
      if (i >= t.n || m.born !== t.born[i] || t.wrecked[i]) { moods.delete(i); continue }
      m.anger = max(0, m.anger - COOL * dt)
      m.next -= dt
      if (m.tested > 0) m.tested -= dt
      if (m.anger <= 0) { moods.delete(i); continue }
      const d = hypot(t.x[i] - car.x, t.z[i] - car.z)
      if (d > 90) continue
      // Snapped: once the car is under control again, and only one at a time. No lorries.
      if (m.anger >= SNAP - 0.12 && m.stage === 2 && chase && !hunting && rest <= 0 && t.kind[i] !== 4 && d > 5 && (!t.state[i] || hypot(t.vx[i], t.vz[i]) < 2)) {
        moods.delete(i)
        hunting = { t: 0, burn: between(BURN), beside: 0, away: 0 }
        news.push({ type: 'chase', i, why: m.why, line: line(m.why) })
        continue
      }
      if (m.anger < HOOT) { m.stage = 0; continue }
      if (m.anger >= SHOUT && m.stage < 2) { m.stage = 2; news.push({ type: 'shout', i, why: m.why, line: line(m.why) }) }
      else if (m.stage < 1) m.stage = 1
      if (m.next <= 0) { m.next = 2.5 + 2 * random(); news.push({ type: 'hoot', i, x: t.x[i], z: t.z[i] }) }
    }
    return news
  }
  function hunt(dt, unit, car, { police = false, wrecked = false } = {}) {
    const h = hunting
    if (!h) return null
    h.t += dt
    const d = hypot(unit.car.x - car.x, unit.car.z - car.z)
    h.beside = d < 6.5 && car.speed < 1.5 ? h.beside + dt : 0
    h.away = d > LOSE ? h.away + dt : 0
    const how = wrecked ? 'wrecked' : police ? 'police' : h.beside > VENT ? 'vented' : h.away > 2 || d > 3 * LOSE ? 'lost' : h.t > h.burn ? 'cooled' : null
    if (how) stop()
    return how
  }
  function stop() { if (hunting) { hunting = null; rest = between(REST) } }
  return { provoke, frame, hunt, stop, anger: (t, i) => mood(t, i)?.anger ?? 0, get hunting() { return !!hunting } }
}
