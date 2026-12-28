// Spontaneous Playable Jozi Street-Culture Micro-Encounters — pure rules (zero DOM / Three.js).
//
// Four short (20-55 s), non-racing 3D street-culture encounters for calm free roam (strictly gated by
// spotlight.take() in encounterslife.js so they never clash with jobs, races, chases, or protests):
//   1. wedding   Weekend Lobola / Wedding Convoy: tuck in & match their rhythmic hoot (2) -> R1 800
//   2. stranded  Stranded Taxi / Gogo Emergency Relay: smooth 600 m lift -> R2 200 & precinct goodwill
//   3. diski     Township Street Diski: slow & polite hoot (2) so players clear the road -> R350 Ubuntu
//   4. tourist   Lost Rental SUV: 30 s follow-me escort (R2 000), directions (R400), or scenic chaos
//
//   ENCOUNTER_KINDS, ENCOUNTERS, FIRST, GAP
//   createEncounters({ random }) -> { frame, spawn, hoot, choose, jolt, cancel, active, stats }

const { abs, floor, hypot, max, min, round } = Math

export const FIRST = 65 // seconds of calm free roam before first encounter
export const GAP = [110, 190] // seconds between encounters
export const SPAWN_LIFE = 75 // seconds before an unengaged roadside encounter despawns
export const FAR_DROP = 320 // metres before an unengaged encounter is left behind

export const ENCOUNTERS = {
  wedding: {
    id: 'wedding',
    title: 'Lobola wedding convoy',
    colour: '#ff7ab6',
    days: [0, 6], // Saturday & Sunday
    hours: [9, 18],
    hootsNeeded: 3,
    holdSeconds: 12,
    pay: 1800,
    cheers: ['HALALA! HOOT WITH US, UNCLE!', 'THE LOBOLA COWS ARE PAID!', 'WENA WE-CAR! LEAD THE CONVOY!'],
  },
  stranded: {
    id: 'stranded',
    title: 'Stranded taxi · Gogo relay',
    colour: '#ffcf3a',
    hours: [6, 21],
    timeLimit: 70,
    paySmooth: 2200,
    payRough: 1600,
    goodwill: 6,
    scolds: ['Eish, my child! My knees are not shock absorbers!', 'Slow on the corners! I have church shoes on!'],
  },
  diski: {
    id: 'diski',
    title: 'Street diski on the tar',
    colour: '#31eac4',
    hours: [8, 19],
    pay: 350,
    slowMax: 9.5, // m/s (~34 km/h)
    cheers: ['SHARP, UNCLE! PASS BACK!', 'RESPECT! CRATES OUT THE WAY!', 'CLEAN DRIVER — COME PLAY NEXT HALF!'],
  },
  tourist: {
    id: 'tourist',
    title: 'Lost rental SUV',
    colour: '#7ad7ff',
    hours: [7, 22],
    timeLimit: 55,
    payEscort: 2000,
    payDirections: 400,
    payScenic: 250,
  },
}
export const ENCOUNTER_KINDS = Object.keys(ENCOUNTERS)

const pick = (list, random) => list[min(list.length - 1, floor(random() * list.length))]

export function eligibleKinds({ hour = 12, day = 3, lastKind = null } = {}) {
  const h = ((Number(hour) % 24) + 24) % 24
  const d = ((floor(Number(day) || 0) % 7) + 7) % 7
  const ok = ENCOUNTER_KINDS.filter((k) => {
    const def = ENCOUNTERS[k]
    if (def.days && !def.days.includes(d)) return false
    const [from, to] = def.hours
    return from <= to ? h >= from && h < to : h >= from || h < to
  })
  const fresh = ok.filter((k) => k !== lastKind)
  return fresh.length ? fresh : ok
}

export function createEncounters({ random = Math.random } = {}) {
  let wait = FIRST
  let active = null
  let lastKind = null
  let completed = 0
  let clock = 0

  function finish(news, outcome) {
    const cur = active
    active = null
    wait = GAP[0] + random() * (GAP[1] - GAP[0])
    if (outcome.won) completed++
    news.push({ type: 'end', id: cur.id, title: cur.title, ...outcome })
    return news
  }

  return {
    get active() { return active ? { ...active } : null },
    get stats() { return { completed } },
    get wait() { return wait },

    spawn(kind, spot, dest = null) {
      const def = ENCOUNTERS[kind]
      if (!def || active || !spot) return null
      lastKind = kind
      active = {
        id: kind,
        title: def.title,
        colour: def.colour,
        phase: 'waiting', // 'waiting' | 'running'
        x: Number(spot.x) || 0,
        z: Number(spot.z) || 0,
        h: Number(spot.h) || 0,
        dest: dest ? { name: dest.name || 'Drop-off', x: Number(dest.x) || 0, z: Number(dest.z) || 0 } : null,
        age: 0,
        time: 0,
        limit: def.timeLimit ?? 60,
        hoots: 0,
        lastHoot: -99,
        followTime: 0,
        jolts: 0,
        prompted: false,
      }
      return { ...active }
    },

    choose(choiceId) {
      const news = []
      if (!active || active.phase !== 'waiting') return news
      if (active.id === 'stranded' && choiceId === 'relay') {
        active.phase = 'running'
        active.time = 0
        news.push({ type: 'started', id: 'stranded', dest: active.dest, limit: active.limit })
        return news
      }
      if (active.id === 'tourist') {
        if (choiceId === 'escort') {
          active.phase = 'running'
          active.time = 0
          news.push({ type: 'started', id: 'tourist', dest: active.dest, limit: active.limit })
          return news
        }
        if (choiceId === 'directions') {
          return finish(news, { won: true, cash: ENCOUNTERS.tourist.payDirections, style: 'heart', line: '“Oh, left at the second robot! Thank you so much!”' })
        }
        if (choiceId === 'scenic') {
          return finish(news, { won: true, cash: ENCOUNTERS.tourist.payScenic, style: 'chaos', line: '“Take the third dirt alley past the chickens? Adventure! Thank you!”' })
        }
      }
      if (choiceId === 'decline') {
        return finish(news, { won: false, cash: 0, reason: 'declined' })
      }
      return news
    },

    hoot(car = null) {
      const news = []
      if (!active) return news
      const d = car ? hypot((car.x ?? 0) - active.x, (car.z ?? 0) - active.z) : 0
      const speed = abs(Number(car?.speed) || 0)

      if (active.id === 'wedding' && d <= 55 && clock - active.lastHoot >= 0.6) {
        active.lastHoot = clock
        active.hoots++
        active.phase = 'running'
        news.push({ type: 'cheer', id: 'wedding', hoots: active.hoots, line: pick(ENCOUNTERS.wedding.cheers, random) })
        if (active.hoots >= ENCOUNTERS.wedding.hootsNeeded && active.followTime >= ENCOUNTERS.wedding.holdSeconds * 0.5) {
          return finish(news, { won: true, cash: ENCOUNTERS.wedding.pay, style: 'heart', line: 'Uncle hands a wedding petrol envelope through the window!' })
        }
      } else if (active.id === 'diski' && d <= 28) {
        if (speed <= ENCOUNTERS.diski.slowMax) {
          return finish(news, { won: true, cash: ENCOUNTERS.diski.pay, style: 'heart', line: pick(ENCOUNTERS.diski.cheers, random) })
        }
        news.push({ type: 'warn', id: 'diski', line: 'Slow down first — they are moving the crates!' })
      }
      return news
    },

    jolt() {
      if (!active || active.phase !== 'running' || active.id !== 'stranded') return null
      active.jolts++
      return { type: 'scold', line: pick(ENCOUNTERS.stranded.scolds, random), jolts: active.jolts }
    },

    updateAnchor(x, z) {
      if (!active) return
      if (Number.isFinite(x)) active.x = x
      if (Number.isFinite(z)) active.z = z
    },

    cancel() {
      if (!active) return []
      const cur = active
      active = null
      wait = GAP[0]
      return [{ type: 'end', id: cur.id, title: cur.title, won: false, cash: 0, reason: 'cancelled' }]
    },

    frame(dt, ctx = {}) {
      const news = []
      dt = max(0, min(0.25, Number(dt) || 0))
      if (!dt) return news
      clock += dt

      if (!active) {
        if (!ctx.quiet) return news
        if ((wait -= dt) <= 0) {
          wait = 18 // retry window if host cannot place a spot right now
          const choices = eligibleKinds({ hour: ctx.hour, day: ctx.day, lastKind })
          if (choices.length) news.push({ type: 'want-spawn', kind: pick(choices, random) })
        }
        return news
      }

      if (ctx.abort) return this.cancel()

      active.age += dt
      const car = ctx.car ?? { x: active.x, z: active.z, speed: 0 }
      const d = hypot(car.x - active.x, car.z - active.z)
      const speed = abs(Number(car.speed) || 0)

      if (active.id === 'wedding') {
        if (d <= 55) {
          active.followTime += dt
          if (active.hoots >= ENCOUNTERS.wedding.hootsNeeded && active.followTime >= ENCOUNTERS.wedding.holdSeconds) {
            return finish(news, { won: true, cash: ENCOUNTERS.wedding.pay, style: 'heart', line: 'Halala! Uncle slips a petrol envelope through your window!' })
          }
        }
        if (active.age > 55 || d > FAR_DROP) return finish(news, { won: false, cash: 0, reason: 'gone' })
        return news
      }

      if (active.id === 'diski') {
        if (d < 8 && speed > ENCOUNTERS.diski.slowMax + 5) {
          return finish(news, { won: false, cash: 0, reason: 'rushed', line: '“Hey! Watch the ball, uncle!”' })
        }
        if (active.age > SPAWN_LIFE || d > FAR_DROP) return finish(news, { won: false, cash: 0, reason: 'gone' })
        return news
      }

      if (active.phase === 'waiting') {
        if (!active.prompted && d < 24 && speed < 4) {
          active.prompted = true
          news.push({ type: 'prompt', id: active.id, title: active.title })
        }
        if (active.age > SPAWN_LIFE || d > FAR_DROP) return finish(news, { won: false, cash: 0, reason: 'gone' })
        return news
      }

      // Running timed relay or escort to dest.
      active.time += dt
      if (active.time >= active.limit) {
        return finish(news, { won: false, cash: 0, reason: 'timeout', line: 'Out of time — they caught another ride.' })
      }
      if (active.dest) {
        const distDest = hypot(car.x - active.dest.x, car.z - active.dest.z)
        if (distDest < 22 && speed < 6.5) {
          if (active.id === 'stranded') {
            const smooth = active.jolts <= 1
            return finish(news, {
              won: true,
              cash: smooth ? ENCOUNTERS.stranded.paySmooth : ENCOUNTERS.stranded.payRough,
              goodwill: ENCOUNTERS.stranded.goodwill,
              smooth,
              style: 'heart',
              line: smooth ? '“God bless you, my child! Not a single hat moved!”' : '“We made it! Next time easy on the potholes, hey.”',
            })
          }
          if (active.id === 'tourist') {
            return finish(news, {
              won: true,
              cash: ENCOUNTERS.tourist.payEscort,
              style: 'heart',
              line: '“Back on the main road! Joburg drivers are the best!”',
            })
          }
        }
      }
      return news
    },
  }
}
