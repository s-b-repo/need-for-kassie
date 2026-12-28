// Pure free-roam fun mechanics: glowing Cash Drop Beacons with escalating Hot Streaks,
// Dynamic Speed Blitz checkpoint gates, Air/Drift/Close-Call Jackpots, Heat-Escape Bonus
// scaling, Escalating Street Multiplier (x1..x3), and South African twin-tone Taxi Hoot.
// What it pays is pocket money beside a race (racepay.js): the largest gate, with the multiplier at its top, is about
// what a win on the N1 is worth, and it takes a row of them to get there.
// Zero DOM or Three.js dependencies so Node tests can import directly.

const { hypot, abs, sin, cos, max, min, floor, round, PI } = Math

export const DROP_BASE_CASH = 900
export const DROP_STREAK_STEP = 500
export const DROP_MAX_CASH = 4000
export const DROP_STREAK_BONUS = 3500
export const DROP_STREAK_EVERY = 3
export const DROP_LIFE = 180
export const DROP_PICK_RADIUS = 8
export const DROP_MAX_DIST = 1200

export const BLITZ_BASE_CASH = 1200
export const BLITZ_STREAK_STEP = 600
export const BLITZ_MAX_CASH = 6000
export const BLITZ_OVER = 40 // for every km/h over what the gate asks
export const BLITZ_OVER_MAX = 3000
export const BLITZ_STREAK_BONUS = 3000
export const BLITZ_STREAK_EVERY = 3
export const BLITZ_LIFE = 45
export const BLITZ_GATE_RADIUS = 10.5
export const BLITZ_MAX_DIST = 1100
export const BLITZ_MIN_KMH = 110
export const BLITZ_MAX_KMH = 210

// Half a step for every link: five in a row to the top.
export const MULT_MAX = 3
export const MULT_STEP = 0.5
export const MULT_DECAY_SECONDS = 18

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

// Escalating Street Multiplier (x1..x3) linking drops, speed blitzes, duels, roadblocks & takedowns.
export function createStreetMultiplier({ decay = MULT_DECAY_SECONDS, maxMult = MULT_MAX } = {}) {
  let chain = 0
  let mult = 1
  let peak = 1
  let timer = 0
  let lastKind = ''

  return {
    get chain() { return chain },
    get mult() { return mult },
    get peak() { return peak },
    get left() { return decay > 0 ? max(0, min(1, timer / decay)) : 0 },
    get secondsLeft() { return timer },
    get lastKind() { return lastKind },
    reset() {
      chain = 0
      mult = 1
      timer = 0
      lastKind = ''
    },
    hit(kind = 'action', baseCash = 0) {
      const prevMult = mult
      chain++
      mult = min(maxMult, 1 + (chain - 1) * MULT_STEP)
      if (mult > peak) peak = mult
      timer = decay
      lastKind = String(kind)
      const base = max(0, Number(baseCash) || 0)
      const scaledCash = round(base * mult)
      return {
        kind: lastKind,
        chain,
        mult,
        escalated: mult > prevMult,
        baseCash: base,
        scaledCash,
        bonus: scaledCash - base,
      }
    },
    tick(dt) {
      if (!(dt > 0) || timer <= 0) return null
      timer = max(0, timer - dt)
      if (timer === 0 && chain > 0) {
        const prev = { chain, mult }
        chain = 0
        mult = 1
        lastKind = ''
        return { type: 'mult-lost', ...prev }
      }
      return null
    },
    status() {
      return {
        mult,
        chain,
        peak,
        left: decay > 0 ? max(0, min(1, timer / decay)) : 0,
        secondsLeft: timer,
        active: chain > 0,
        lastKind,
      }
    },
  }
}

// Dynamic Speed Blitz / Gate Challenges: glowing checkpoint gates spawn ahead on real roads.
// Blast through above targetKmh to bank cash, extend the streak, and feed the street multiplier.
export function createSpeedBlitz({ rng = Math.random } = {}) {
  let active = null
  let streak = 0
  let cleared = 0
  let respawnIn = 14

  const pickTargetKmh = (car, nextStreak) => {
    const curKmh = max(0, (Number(car?.speed) || 0) * 3.6)
    const base = BLITZ_MIN_KMH + min(45, (nextStreak - 1) * 12) + round(rng() * 25)
    return min(BLITZ_MAX_KMH, max(BLITZ_MIN_KMH, round(max(base, curKmh * 0.92 + 12) / 5) * 5))
  }
  const pickBaseCash = (nextStreak) => min(BLITZ_MAX_CASH, BLITZ_BASE_CASH + (nextStreak - 1) * BLITZ_STREAK_STEP)

  function spawnNear(car, findRoad) {
    if (!car || typeof findRoad !== 'function') return null
    for (let attempt = 0; attempt < 6; attempt++) {
      const spread = attempt < 3 ? 0.42 : 1.15
      const ang = (car.h ?? 0) + (rng() - 0.5) * spread
      const dist = 190 + rng() * 230
      const tx = car.x + sin(ang) * dist
      const tz = car.z - cos(ang) * dist
      const road = findRoad(tx, tz, 160)
      if (!road) continue
      const y = Number.isFinite(road.y) ? road.y : (car.y ?? 0)
      const h = Number.isFinite(road.h) ? road.h : (car.h ?? 0)
      const targetKmh = pickTargetKmh(car, streak + 1)
      active = {
        x: road.x,
        z: road.z,
        y,
        h,
        targetKmh,
        cash: pickBaseCash(streak + 1),
        left: BLITZ_LIFE,
        totalLife: BLITZ_LIFE,
        age: 0,
      }
      respawnIn = 0
      return active
    }
    respawnIn = 8
    return null
  }

  return {
    get active() { return active },
    get streak() { return streak },
    get cleared() { return cleared },
    clear() {
      active = null
      respawnIn = 14
    },
    spawnNow(car, findRoad) {
      return spawnNear(car, findRoad)
    },
    frame(dt, car, { hold = false, findRoad = null, mult = 1 } = {}) {
      if (!(dt > 0) || !car) return []
      const out = []
      if (hold) return out

      if (!active) {
        respawnIn -= dt
        if (respawnIn <= 0 && findRoad) {
          const g = spawnNear(car, findRoad)
          if (g) out.push({ type: 'blitz-spawn', gate: g })
        }
        return out
      }

      active.age += dt
      active.left -= dt
      const dist = hypot(car.x - active.x, car.z - active.z)
      const dy = Number.isFinite(car.y) && Number.isFinite(active.y) ? abs(car.y - active.y) : 0

      if (dist <= BLITZ_GATE_RADIUS && dy <= 4.5) {
        const speedKmh = round(max(0, (Number(car.speed) || 0) * 3.6))
        const targetKmh = active.targetKmh
        const baseCash = active.cash
        active = null
        respawnIn = 18
        if (speedKmh >= targetKmh) {
          streak++
          cleared++
          const overKmh = speedKmh - targetKmh
          const speedBonus = min(BLITZ_OVER_MAX, overKmh * BLITZ_OVER)
          const streakBonus = streak % BLITZ_STREAK_EVERY === 0 ? BLITZ_STREAK_BONUS : 0
          const safeMult = max(1, min(MULT_MAX, Number(mult) || 1))
          const subtotal = baseCash + speedBonus + streakBonus
          const total = round(subtotal * safeMult)
          out.push({
            type: 'blitz-clear',
            speedKmh,
            targetKmh,
            overKmh,
            cash: baseCash,
            bonus: total - baseCash,
            total,
            streak,
            mult: safeMult,
            label: overKmh >= 40 ? 'OVERDRIVE BLITZ!' : 'SPEED BLITZ CLEARED',
          })
        } else {
          streak = 0
          out.push({
            type: 'blitz-slow',
            speedKmh,
            targetKmh,
            label: 'TOO SLOW',
          })
        }
        return out
      }

      if (active.left <= 0 || dist > BLITZ_MAX_DIST) {
        const missed = active.left <= 0
        active = null
        if (missed) streak = 0
        respawnIn = 10
        out.push({ type: missed ? 'blitz-expired' : 'blitz-far' })
      }
      return out
    },
  }
}

// Air, drift & close-call jackpot callouts with anti-spam cooldowns.
// A real slide, not a car leaning on its tyres through a bend: car.slide is sideways speed in m/s
// (handling.js), so it is measured against the car's own speed. 0.2 is about 12 degrees sideways.
export const DRIFT = 0.2
export const drifting = (car, least = 10) => !car.air && abs(Number(car.speed) || 0) > least && abs(Number(car.slide) || 0) > DRIFT * abs(Number(car.speed) || 0)

export function createJackpotTracker() {
  let driftPaid = 0
  let airTime = 0
  let driftTime = 0
  let airCd = 0
  let driftCd = 0
  let closeCd = 0
  let totalJackpots = 0

  return {
    get airTime() { return airTime },
    get driftTime() { return driftTime },
    get totalJackpots() { return totalJackpots },
    reset() {
      airTime = 0
      driftTime = driftPaid = 0
      airCd = 0
      driftCd = 0
      closeCd = 0
    },
    frame(dt, car, { hold = false } = {}) {
      if (!(dt > 0) || !car) return []
      airCd = max(0, airCd - dt)
      driftCd = max(0, driftCd - dt)
      closeCd = max(0, closeCd - dt)
      if (hold) { airTime = driftTime = driftPaid = 0; return [] }

      const out = []
      const speed = abs(Number(car.speed) || 0)

      if (car.air && speed > 10) {
        airTime += dt
      } else {
        if (airTime >= 0.65 && airCd <= 0) {
          const big = airTime >= 1.25
          const cash = big ? 4500 : 2000
          totalJackpots++
          airCd = 4
          out.push({
            type: 'jackpot',
            kind: 'air',
            label: big ? 'SKYLINE SEND' : 'BIG AIR',
            cash,
            airTime: Number(airTime.toFixed(2)),
          })
        }
        airTime = 0
      }

      if (drifting(car)) {
        driftTime += dt
        // One slide pays twice at most: once as a drift, once more if it is held.
        if (driftTime >= 2.2 && driftCd <= 0 && driftPaid < 2) {
          const god = driftTime >= 3.6
          driftPaid = god ? 2 : 1
          const cash = god ? 5500 : 2400
          totalJackpots++
          driftCd = 5.5
          out.push({
            type: 'jackpot',
            kind: 'drift',
            label: god ? 'SIDEWAYS GOD' : 'DRIFT KING',
            cash,
            driftTime: Number(driftTime.toFixed(2)),
          })
        }
      } else {
        driftTime = max(0, driftTime - dt * 2.5)
        if (!driftTime) driftPaid = 0
      }

      return out
    },
    noteCloseCall(streak = 0) {
      if (streak < 3 || streak % 3 !== 0 || closeCd > 0) return null
      closeCd = 4
      totalJackpots++
      const high = streak >= 6
      return {
        type: 'jackpot',
        kind: 'close',
        label: high ? `RAZOR THREAD ×${streak}` : 'CLOSE-CALL JACKPOT',
        cash: min(14000, 1800 + streak * 900),
        streak,
      }
    },
  }
}

// Heat-Escape Bonus scaling (1..8 stars) with street multiplier and tactical cooldown reduction.
export function escapeBonus(peakStars = 0, { mult = 1, clean = true } = {}) {
  const stars = max(0, min(8, floor(peakStars + 0.001)))
  if (stars < 1) return { stars: 0, cash: 0, clean: !!clean, label: '', cooldownCut: 0 }
  const table = [0, 2000, 4500, 8500, 15000, 25000, 40000, 60000, 85000]
  const safeMult = max(1, min(MULT_MAX, Number(mult) || 1))
  const cleanFactor = clean ? 1.25 : 1
  const cash = round(table[stars] * cleanFactor * safeMult)
  const label = stars >= 6 ? `GHOST ESCAPE · ${stars}★` : stars >= 4 ? `HIGH-HEAT ESCAPE · ${stars}★` : `ESCAPED ${stars}★`
  return {
    stars,
    cash,
    clean: !!clean,
    mult: safeMult,
    label,
    cooldownCut: min(24, max(4, round(stars * 3.5))),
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
      // 1 is the traffic car's own left, its near kerb. Only a car a full lane to the right and going
      // the same way moves right instead: pulling left would bring it across the player's nose.
      const same = cos((traffic.h?.[i] ?? car.h ?? 0) - (car.h ?? 0)) > 0
      if (traffic.vergeSide) traffic.vergeSide[i] = same && lat > 2 ? -1 : 1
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
