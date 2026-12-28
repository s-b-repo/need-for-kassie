// Kasi Boot Sound System & 113-BPM Amapiano Street Groove — pure rules (zero DOM / Three.js).
//
// Powers the car's trunk sub-bass & live 113-BPM Amapiano ("Soweto Sunday") / 104-BPM Kwaito ("Jozi '98")
// street grooves. Walkers dance at 113 BPM (walkers.js uTime * 5.9), so parking or cruising slow with the
// boot pumping syncs nearby pedestrians into a live pavement groove, boosts Spin Showoff hype (+20%),
// lifts taxi mood, drops groove tips, and draws late-night residential neighbour complaints!
//
//   GROOVE_MODES, GROOVE_META, QUIET_SUBURBS
//   beatPulse(clock, bpm), bassGainDb(soundTier, opts)
//   createBoombox({ random, rating }) -> { toggle, cycle, airhorn, pose, frame, state, active, mode, reset }

const { floor, max, min, pow, round, sin, PI } = Math

export const GROOVE_MODES = ['off', 'amapiano', 'kwaito']
export const GROOVE_META = {
  off: { label: 'Boot Bass Off', bpm: 0, track: null },
  amapiano: { label: 'Soweto Sunday · Amapiano (113 BPM)', bpm: 113, track: 4 },
  kwaito: { label: "Jozi '98 · Kwaito (104 BPM)", bpm: 104, track: 5 },
}

export const QUIET_SUBURBS = new Set([
  'sandton', 'sandown', 'bryanston', 'morningside', 'hyde park', 'rosebank',
  'kensington', 'doringkloof', 'beaulieu', 'waterkloof', 'houghton', 'parkhurst',
])

export const GROOVE_MAX_SPEED = 7.5 // m/s (~27 km/h): slow cruise or parked for street groove
export const GROOVE_TIP_COOLDOWN = 45
export const AIRHORN_COOLDOWN = 3.5
export const NOISE_COMPLAIN_AT = 12
export const NOISE_KSS_AT = 24

export const GROOVE_LINES = {
  hype: [
    'AYE!! LOG DRUM IS WORKING OVERTIME!',
    'TURN THAT UP, MY BRA!',
    'SOWETO SUNDAY VIBES RIGHT HERE!',
    'WHO BROUGHT THE SUBWOOFER?!',
    'MY FEET ARE NOT LISTENING TO ME!',
    'DROP THE BASS AGAIN, DJ!',
    'THE WINDOWS ARE SHAKING! LEKKER!',
  ],
  neighbour: [
    'SOME OF US HAVE WORK AT SEVEN!',
    'SWITCH THAT BOOT OFF! MY PLATES ARE RATTLING!',
    'HELLO, BODY CORPORATE? YES, IT IS A CAR!',
    'IT IS TWO IN THE MORNING, MY FRIEND!',
  ],
}

// 0..1 sharp beat envelope synced to bpm (1.0 on beat hit, decays smoothly).
export function beatPulse(clock = 0, bpm = 113) {
  if (!(bpm > 0)) return 0
  const phase = ((Number(clock) || 0) * bpm / 60) % 1
  const p = phase < 0 ? phase + 1 : phase
  return pow(max(0, 1 - p * 2.4), 2)
}

// Sub-bass low-shelf dB boost (0..9 dB) scaled by sound system tier (0..4) and speed.
export function bassGainDb(soundTier = 0, { slow = true, exterior = true } = {}) {
  const tier = max(0, min(4, floor(Number(soundTier) || 0)))
  const base = 3.2 + tier * 1.35
  return round(min(9.5, base * (slow ? 1 : 0.72) * (exterior ? 1 : 0.8)) * 10) / 10
}

export function isQuietSuburb(suburb = '') {
  return QUIET_SUBURBS.has(String(suburb || '').trim().toLowerCase())
}

export function createBoombox({ random = Math.random } = {}) {
  const pick = (list) => list[min(list.length - 1, floor(random() * list.length))]
  let mode = 'off'
  let clock = 0
  let grooveTime = 0
  let crowdTarget = 0
  let shoutIn = 3.2
  let lastTipAt = -99
  let lastHornAt = -99
  let noiseTime = 0
  let complained = false
  let noiseWarned = false
  let totalTips = 0

  function setMode(next) {
    const clean = GROOVE_MODES.includes(next) ? next : 'off'
    if (clean === mode) return mode
    mode = clean
    grooveTime = 0
    noiseTime = 0
    complained = false
    noiseWarned = false
    crowdTarget = 0
    return mode
  }

  return {
    get mode() { return mode },
    get active() { return mode !== 'off' },
    get bpm() { return GROOVE_META[mode].bpm },
    get track() { return GROOVE_META[mode].track },
    get state() {
      return {
        mode,
        active: mode !== 'off',
        label: GROOVE_META[mode].label,
        bpm: GROOVE_META[mode].bpm,
        crowdTarget,
        grooveTime: round(grooveTime * 10) / 10,
        noiseTime: round(noiseTime * 10) / 10,
        totalTips,
      }
    },

    toggle(target = null) {
      if (target !== null) return setMode(target)
      return setMode(mode === 'off' ? 'amapiano' : 'off')
    },

    cycle() {
      const idx = GROOVE_MODES.indexOf(mode)
      return setMode(GROOVE_MODES[(idx + 1) % GROOVE_MODES.length])
    },

    airhorn() {
      if (mode === 'off' || clock - lastHornAt < AIRHORN_COOLDOWN) return { ok: false }
      lastHornAt = clock
      grooveTime += 2.5
      return { ok: true, line: pick(GROOVE_LINES.hype) }
    },

    // Micro chassis bass thump + underglow beat multiplier.
    pose(t = clock, { soundTier = 0, speed = 0 } = {}) {
      if (mode === 'off') return null
      const pulse = beatPulse(t, GROOVE_META[mode].bpm)
      const slowScale = speed < GROOVE_MAX_SPEED ? 1 : 0.35
      const amp = (0.012 + min(4, max(0, soundTier)) * 0.004) * slowScale
      return {
        lift: pulse * amp,
        pitch: -pulse * amp * 0.45,
        roll: sin(t * 3.1) * pulse * amp * 0.3,
        pulse,
        glowMul: 0.85 + pulse * 0.5,
      }
    },

    frame(dt, ctx = {}) {
      const news = []
      dt = max(0, min(0.25, Number(dt) || 0))
      if (!dt) return news
      clock += dt
      if (mode === 'off' || ctx.busy) {
        grooveTime = max(0, grooveTime - dt * 2)
        crowdTarget = 0
        noiseTime = max(0, noiseTime - dt)
        return news
      }

      const speed = Math.abs(Number(ctx.speed) || 0)
      const slow = speed <= GROOVE_MAX_SPEED
      const hour = ((Number(ctx.hour ?? 12) % 24) + 24) % 24
      const lateNight = hour >= 22 || hour < 5
      const quietArea = isQuietSuburb(ctx.suburb)
      const tier = max(0, min(4, floor(Number(ctx.soundTier) || 0)))

      if (slow && (ctx.nearWalkers ?? 0) > 0 && !(lateNight && quietArea)) {
        grooveTime += dt
        crowdTarget = min(10, 3 + floor(grooveTime / 3) + tier)
        if ((shoutIn -= dt) <= 0) {
          shoutIn = 4.2 + random() * 2.5
          news.push({ type: 'groove-shout', line: pick(GROOVE_LINES.hype) })
        }
        if (grooveTime >= 9 && clock - lastTipAt >= GROOVE_TIP_COOLDOWN) {
          lastTipAt = clock
          const cash = min(800, 150 + tier * 100 + min(3, floor((ctx.nearWalkers ?? 0) / 3)) * 80)
          totalTips += cash
          news.push({ type: 'groove-tip', cash, dancers: crowdTarget })
        }
      } else {
        grooveTime = max(0, grooveTime - dt * 1.5)
        crowdTarget = slow ? 3 : 0
      }

      // Late-night max bass in leafy residential suburbs draws angry neighbour complaints.
      if (slow && lateNight && quietArea && !(ctx.heat >= 1)) {
        noiseTime += dt
        if (!complained && noiseTime >= NOISE_COMPLAIN_AT) {
          complained = true
          news.push({ type: 'noise-complaint', line: pick(GROOVE_LINES.neighbour) })
        } else if (!noiseWarned && noiseTime >= NOISE_KSS_AT) {
          noiseWarned = true
          news.push({ type: 'noise-kss' })
        }
      } else {
        noiseTime = max(0, noiseTime - dt * 0.8)
      }

      return news
    },

    reset() { setMode('off'); lastTipAt = lastHornAt = -99 },
  }
}
