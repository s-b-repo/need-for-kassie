// Pure free-roam fun mechanics: glowing Cash Drop Beacons with escalating Hot Streaks,
// plus South African twin-tone Taxi Hoot effects that scatter traffic and challenge street racers.
// Zero DOM or Three.js dependencies so Node tests can import directly.

const { hypot, abs, sin, cos, max, min, round, PI } = Math

export const DROP_BASE_CASH = 2500
export const DROP_STREAK_STEP = 1500
export const DROP_MAX_CASH = 12500
export const DROP_STREAK_BONUS = 15000
export const DROP_STREAK_EVERY = 3
export const DROP_LIFE = 180
export const DROP_PICK_RADIUS = 8
export const DROP_MAX_DIST = 1200

export function createCashDrops({ rng = Math.random } = {}) {
  let active = null
  let streak = 0
  let totalCollected = 0
  let respawnIn = 8

  const pickReward = (nextStreak) => min(DROP_MAX_CASH, DROP_BASE_CASH + (nextStreak - 1) * DROP_STREAK_STEP)

  function spawnNear(car, findRoad) {
    if (!car || typeof findRoad !== 'function') return null
    for (let attempt = 0; attempt < 6; attempt++) {
      const ang = (car.h ?? 0) + (rng() - 0.5) * PI * 1.4
      const dist = 220 + rng() * 420
      const tx = car.x + sin(ang) * dist
      const tz = car.z - cos(ang) * dist
      const road = findRoad(tx, tz, 140)
      if (!road) continue
      const y = Number.isFinite(road.y) ? road.y : (car.y ?? 0)
      active = {
        x: road.x,
        z: road.z,
        y,
        cash: pickReward(streak + 1),
        left: DROP_LIFE,
        age: 0,
      }
      respawnIn = 0
      return active
    }
    respawnIn = 6
    return null
  }

  return {
    get active() { return active },
    get streak() { return streak },
    get totalCollected() { return totalCollected },
    clear() {
      active = null
      respawnIn = 8
    },
    spawnNow(car, findRoad) {
      return spawnNear(car, findRoad)
    },
    frame(dt, car, { hold = false, findRoad = null } = {}) {
      if (!(dt > 0) || !car) return []
      const out = []
      if (hold) return out

      if (!active) {
        respawnIn -= dt
        if (respawnIn <= 0 && findRoad) {
          const d = spawnNear(car, findRoad)
          if (d) out.push({ type: 'drop-spawn', drop: d })
        }
        return out
      }

      active.age += dt
      active.left -= dt
      const dist = hypot(car.x - active.x, car.z - active.z)
      const dy = Number.isFinite(car.y) && Number.isFinite(active.y) ? abs(car.y - active.y) : 0

      if (dist <= DROP_PICK_RADIUS && dy <= 4) {
        streak++
        totalCollected++
        const cash = active.cash
        const isStreak = streak % DROP_STREAK_EVERY === 0
        const bonus = isStreak ? DROP_STREAK_BONUS : 0
        active = null
        respawnIn = 6
        out.push({
          type: 'drop-hit',
          cash,
          bonus,
          total: cash + bonus,
          streak,
          isStreak,
        })
        return out
      }

      if (active.left <= 0 || dist > DROP_MAX_DIST) {
        const missed = active.left <= 0
        active = null
        if (missed) streak = 0
        respawnIn = 4
        out.push({ type: missed ? 'drop-expired' : 'drop-far' })
      }
      return out
    },
  }
}

// Twin-tone South African taxi hoot: traffic directly ahead pulls aside to the verge,
// and nearby roaming street racers get woken up for an immediate duel bonus.
export function hootEffect(car, traffic = null, roamers = null, { range = 38, racerRange = 60 } = {}) {
  if (!car) return { cleared: 0, challenged: 0 }
  const fx = sin(car.h ?? 0)
  const fz = -cos(car.h ?? 0)
  const rx = cos(car.h ?? 0)
  const rz = sin(car.h ?? 0)
  let cleared = 0
  let challenged = 0

  if (traffic && Number.isInteger(traffic.n)) {
    for (let i = 0; i < traffic.n; i++) {
      if (traffic.state?.[i]) continue
      const dx = traffic.x[i] - car.x
      const dz = traffic.z[i] - car.z
      const lon = dx * fx + dz * fz
      const lat = dx * rx + dz * rz
      if (lon < 2 || lon > range || abs(lat) > 4.6) continue
      if (Number.isFinite(car.y) && Number.isFinite(traffic.y?.[i]) && abs(car.y - traffic.y[i]) > 3) continue
      if (traffic.verge) traffic.verge[i] = max(traffic.verge[i] ?? 0, 2.5)
      if (traffic.vergeSide) traffic.vergeSide[i] = lat >= 0 ? 1 : -1
      cleared++
    }
  }

  if (Array.isArray(roamers)) {
    for (const rv of roamers) {
      if (rv?.kind !== 'racer') continue
      if (hypot(rv.x - car.x, rv.z - car.z) <= racerRange) {
        rv.challenged = true
        rv.speed = max(rv.speed ?? 18, 28)
        challenged++
      }
    }
  }

  return { cleared, challenged }
}
