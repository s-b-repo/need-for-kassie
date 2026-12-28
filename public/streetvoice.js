// Two-Way Street Language — pure rules (zero DOM / Three.js).
//
// Turns horn, rev-pops, brights, and tipping into playful back-and-forth world conversations:
//   1. Live pavement scenes (streetmoments.js) react when you hoot/rev/flash beside them
//   2. Orange-bib car guards (oddballs.js 'car-guard') accept R20 tips for a 5-min block shield + live intel pin
//   3. Double-tapping hoot (2, 2) near traffic minibus taxis gets a cheerful twin-tone hoot-back
//   4. Stationary rev-pops near walkers draw youth phone-filming cheers, gogo scolding, and KSS attention
//
//   DOUBLE_HOOT_WINDOW, GUARD_TIP, GUARD_SHIELD_SECONDS, GUARD_SHIELD_RADIUS
//   reactToScene(scene, how, ctx)
//   findNearTaxi(car, traffic, range)
//   revReaction(figure, { random })
//   createStreetVoice({ random })

const { abs, cos, floor, hypot, max, min, sin } = Math

export const DOUBLE_HOOT_WINDOW = 0.85
export const DOUBLE_HOOT_MIN = 0.12
export const GUARD_TIP = 20
export const GUARD_SHIELD_SECONDS = 300 // 5 minutes
export const GUARD_SHIELD_RADIUS = 180 // metres
export const INTEL_DURATION = 120 // 2 minutes
export const SCENE_COOLDOWN = 14
export const TAXI_HOOT_COOLDOWN = 5
export const REV_COOLDOWN = 6

const pick = (list, random = Math.random) => list[min(list.length - 1, floor(random() * list.length))]

export function reactToScene(scene, how = 'hoot', { carName = 'car', night = 0, underglow = false, random = Math.random } = {}) {
  if (!scene) return null
  const id = scene.id ?? ''
  const kind = scene.kind ?? id
  if (id === 'amapiano-challenge' || id === 'fit-check') {
    const lit = how === 'brights' || underglow || night > 0.35
    return {
      line: pick(lit
        ? ['YES! Put the brights on — we are trending!', 'That underglow is lighting my shoes! Keep it there!', 'Leave the car in the shot, ten thousand views!']
        : ['Hoot on the drop! Five, six, seven, go!', 'Yes! Use that car as the backdrop!', 'Wait — rev it once for the intro!'], random),
      pose: 'dance',
      boostFilm: lit ? 2.0 : 1.6,
      callout: 'VIRAL BACKDROP · ×' + (lit ? '2' : '1.6') + ' FILM PAY',
    }
  }
  if (id === 'pavement-braai') {
    return {
      line: pick(['Hey driver! Want a wors roll straight off the tongs?', 'Hungry? Ten minutes — okay, right now for R25!', 'Smell that boerewors, my bra! Pull closer!'], random),
      pose: 'talk',
      boostFilm: 1.4,
      offer: { kind: 'braai-wors', who: 'Pavement braai chef', cost: 25, boost: 0.32, text: 'Straight off the grid — hot boerewors roll through the window for R25?' },
    }
  }
  if (id === 'wrong-address' || id === 'madam-and-the-trainer' || id === 'bags-on-the-lawn') {
    return {
      line: pick(['Driver! Tell them I was at my cousin’s!', 'Wait — give me a lift to the corner, I will pay R150!', 'Even the car is judging you, Sipho!'], random),
      pose: 'point',
      boostFilm: 1.6,
      offer: { kind: 'drama-heckle', who: 'Pavement drama', reward: 150, text: 'Everybody on the pavement looks straight at your window.' },
    }
  }
  if (id === 'street-preacher') {
    return {
      line: pick([
        `YES, YOU in that ${carName}! Repent and use your indicator!`,
        `The yellow lane is NOT salvation, ${carName} driver!`,
        'Even loud exhausts must answer at the final robot!',
      ], random),
      pose: 'point',
      boostFilm: 1.5,
    }
  }
  if (id === 'proposal') {
    return {
      line: pick(['Hoot for the bride! HOOT FOR THE BRIDE!', 'Sound the hooter, uncle, she said YES!', 'Best wedding motorcade in Jozi already!'], random),
      pose: 'dance',
      boostFilm: 1.6,
      bonusCash: 150,
    }
  }
  if (kind === 'bar') {
    return {
      line: pick(['ABUTI! THIS IS OUR DRIVER!', 'HOOT AGAIN! WE ARE DANCING!', `Nice ${carName}! Come have one last last round!`], random),
      pose: 'dance',
      boostFilm: 1.5,
    }
  }
  return {
    line: pick(['Hey! You are in our video now!', 'Nice timing, driver — keep rolling!', 'Sharp sharp! Wait for part two!'], random),
    pose: 'film',
    boostFilm: 1.35,
  }
}

export function findNearTaxi(car, traffic, range = 28) {
  if (!car || !traffic || !Number.isInteger(traffic.n)) return null
  const rx = cos(car.h ?? 0), rz = sin(car.h ?? 0)
  let best = null, bd = range
  for (let i = 0; i < traffic.n; i++) {
    if (traffic.kind?.[i] !== 2) continue // 2 = minibus taxi in roam.js
    if (traffic.state?.[i]) continue
    const dx = traffic.x[i] - car.x, dz = traffic.z[i] - car.z
    if (Number.isFinite(car.y) && Number.isFinite(traffic.y?.[i]) && abs(car.y - traffic.y[i]) > 3.5) continue
    const d = hypot(dx, dz)
    if (d > 2 && d < bd) {
      bd = d
      const pan = max(-1, min(1, (dx * rx + dz * rz) / max(1, d)))
      best = { idx: i, d, x: traffic.x[i], z: traffic.z[i], pan }
    }
  }
  return best
}

const REV_LINES = {
  youth: ['REV IT AGAIN!!', 'YOH! LISTEN TO THAT PIPE!', 'WAIT — DO THE POP AGAIN FOR TIKTOK!', 'CLEAN SOUND, MY GUY!'],
  elder: ['My ears, my child! Drive properly!', 'In my day cars whispered!', 'What is wrong with your silencer, sonny?'],
  guard: ['Easy on the exhaust, boss — alarms are sensitive!', 'Nice sound, boss. Keep it off the lawn.'],
  other: ['HAIBO! That woke up the whole street!', 'Spicy exhaust, my bra!', 'Yoh, sounded like thunder!'],
}

export function revReaction(figure = 'man', { random = Math.random } = {}) {
  if (figure === 'youth' || figure === 'baddie' || figure === 'locs' || figure === 'hoodie' || figure === 'hoodgirl') {
    return { line: pick(REV_LINES.youth, random), pose: 'film', mood: '' }
  }
  if (figure === 'gogo' || figure === 'elder') {
    return { line: pick(REV_LINES.elder, random), pose: 'fold', mood: 'angry' }
  }
  if (figure === 'guard') {
    return { line: pick(REV_LINES.guard, random), pose: 'point', mood: '' }
  }
  return { line: pick(REV_LINES.other, random), pose: 'shock', mood: '' }
}

export const GUARD_THANKS = [
  'Sharp, boss! Even an ant will not touch this car!',
  'Watched like it is my own, boss. Go well!',
  'Twenty rand! I am guarding two lanes for you!',
]

export function createStreetVoice({ random = Math.random } = {}) {
  let clock = 0
  let lastHoot = -99
  let lastTaxiHoot = -99
  let lastRev = -99
  const sceneTimes = new Map()
  let shield = null // { x, z, until, radius }
  let intel = null // { x, z, label, until }
  let taxiSalutes = 0
  let guardTips = 0

  return {
    get shield() { return shield && clock < shield.until ? { ...shield, left: shield.until - clock } : null },
    get intel() { return intel && clock < intel.until ? { ...intel, left: intel.until - clock } : null },
    get stats() { return { taxiSalutes, guardTips } },

    frame(dt) {
      dt = max(0, min(0.25, Number(dt) || 0))
      clock += dt
      if (shield && clock >= shield.until) shield = null
      if (intel && clock >= intel.until) intel = null
    },

    guarded(x, z) {
      if (!shield || clock >= shield.until) return false
      return hypot((x ?? 0) - shield.x, (z ?? 0) - shield.z) <= shield.radius
    },

    noteHoot() {
      const dt = clock - lastHoot
      lastHoot = clock
      const isDouble = dt >= DOUBLE_HOOT_MIN && dt <= DOUBLE_HOOT_WINDOW
      return { double: isDouble, canTaxiSalute: isDouble && clock - lastTaxiHoot >= TAXI_HOOT_COOLDOWN }
    },

    recordTaxiSalute() {
      lastTaxiHoot = clock
      taxiSalutes++
    },

    canPokeScene(sceneId) {
      if (!sceneId) return false
      const prev = sceneTimes.get(sceneId) ?? -99
      if (clock - prev < SCENE_COOLDOWN) return false
      sceneTimes.set(sceneId, clock)
      return true
    },

    canRevReact() {
      if (clock - lastRev < REV_COOLDOWN) return false
      lastRev = clock
      return true
    },

    tipGuard({ x, z, cash = 0, intelTarget = null } = {}) {
      if (cash < GUARD_TIP) return { ok: false, why: `Need R${GUARD_TIP}` }
      guardTips++
      shield = { x: Number(x) || 0, z: Number(z) || 0, until: clock + GUARD_SHIELD_SECONDS, radius: GUARD_SHIELD_RADIUS }
      if (intelTarget && Number.isFinite(intelTarget.x) && Number.isFinite(intelTarget.z)) {
        intel = { x: intelTarget.x, z: intelTarget.z, label: intelTarget.label || 'Street intel', until: clock + INTEL_DURATION }
      }
      return {
        ok: true,
        cost: GUARD_TIP,
        line: pick(GUARD_THANKS, random),
        intel: intel ? { ...intel } : null,
        shieldSeconds: GUARD_SHIELD_SECONDS,
      }
    },

    reset() {
      lastHoot = lastTaxiHoot = lastRev = -99
      sceneTimes.clear()
      shield = null
      intel = null
    },
  }
}
