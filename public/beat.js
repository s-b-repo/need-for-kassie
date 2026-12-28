// Need for Kassie soundtrack. Four original pieces, synthesized locally.
//   0  "Last taxi"           126 BPM, F minor               sprints
//   1  "Robots on amber"     122 BPM, A minor               free-roam cruise
//   2  "Blue lights behind"  128 BPM, G minor, flat second  pursuit
//   3  "Garage lights"       112 BPM, F minor               the menus and the loading screen
// Render short hits once and share them between tracks. Playback needs only a source and gain per hit.
const pitch = (semitones) => 2 ** (semitones / 12)
const tau = 2 * Math.PI
const { sin, exp, tanh, min, max, floor } = Math

// Harmonic levels for an open shouted vowel on F3. Lower notes darken it toward "ho".
const vowel = Array.from({ length: 22 }, (_, k) => {
  const f = 174.61 * (k + 1)
  const peak = (centre, width, gain) => gain / (1 + ((f - centre) / width) ** 2)
  return (peak(730, 120, 1) + peak(1150, 140, 0.6) + peak(2500, 220, 0.22) + 0.04) / (k + 1) ** 0.5
})
const saw = (p) => sin(p) + sin(2 * p) / 2 + sin(3 * p) / 3 + sin(4 * p) / 4 + sin(5 * p) / 5 + sin(6 * p) / 6

// name: [seconds, sample(t, air, skin, state, dt)]. Air and skin are bright and mid noise bands.
// State starts as { p: 0 } for voices that integrate a moving pitch.
const recipes = {
  // Falling pitch and short impact. The distorted second harmonic survives on small speakers.
  kick: [0.43, (t, air, skin) => {
    const p = tau * (46 * t + 2.46 * (1 - exp(-t * 54)) + 0.3 * (1 - exp(-t * 290)))
    return exp(-9 * t) * tanh(1.98 * sin(p) + 0.32 * sin(2*p)) + skin * exp(-165*t)
  }],
  tom: [0.32, (t, air, skin) => {
    const p = tau * (86 * t + 1.34 * (1 - exp(-t * 41)))
    return (sin(p) + 0.2 * sin(1.55 * p)) * exp(-14 * t) + 0.62 * skin * exp(-97*t)
  }],
  iron: [0.21, (t, air, skin) =>
    (0.6 * sin(tau*732*t) + 0.35 * sin(tau*1761*t) + 0.26 * sin(tau*2884*t)) * exp(-30*t)
     + skin * exp(-168*t)],
  clap: [0.25, (t, air, skin) => {
    const slap = t < 0.034 ? exp(-195 * (t % 0.011)) : 0.55 * exp(-23 * (t - 0.034))
    return (skin * 1.62 + air * 0.41) * slap
  }],
  tick: [0.10, (t, air) => 2.8 * air * exp(-66 * t)],
  hiss: [0.29, (t, air, skin) => (air * 2 + skin * 0.19) * exp(-16 * t)],
  rush: [0.95, (t, air, skin) => (skin + air) * (t / 0.95) ** 3],
  sub: [0.59, (t) => {
    const p = tau * (43.65 * t + 0.48 * (1 - exp(-t * 76)))
    const bite = 0.7 * exp(-8*t)
    return min(1, t * 95) * exp(-4.3*t) *
      tanh(1.6 * sin(p) + bite * sin(2*p + 0.72) + 0.24 * sin(3*p))
  }],
  // A hollow reed call with a pitch scoop, answered by a metallic pluck.
  horn: [0.69, (t) => {
    const p = tau * (174.61 * t - 0.67 * (1 - exp(-t * 39))) + 0.11 * sin(tau * 5.4*t)
    const rasp = sin(2 * p) * (0.23 + 0.75 * exp(-29*t))
    return min(1, t * 45) * exp(-5.7*t) *
      (0.63 * sin(p + rasp) + 0.37 * sin(p * 1.013) + 0.14 * sin(3 * p))
  }],
  pluck: [0.66, (t) => {
    const p = tau * 349.23 * t
    return sin(p + 2.3 * exp(-18*t) * sin(2.45*p)) * exp(-8.5*t)
  }],
  mist: [2.6, (t) => {
    const p = tau * 174.61 * t
    return min(1, t * 4) * exp(-1.26*t) *
      (0.54*sin(p) + 0.35*sin(p*1.007 + sin(t*6)) + 0.27*sin(2.991*p))
  }],
  // Dry hand percussion for the three-against-four clock.
  wood: [0.09, (t, air, skin) =>
    (0.8 * sin(tau*1180*t) + 0.42 * sin(tau*1733*t + 1.1)) * exp(-58*t) + 1.3 * skin * exp(-240*t)],
  // Breathy street whistle on F5. Scoops up to the note, then wavers.
  whistle: [0.42, (t, air, skin, s, dt) => {
    const waver = 1 + 0.012 * min(1, t * 7) * sin(tau * 6.3 * t)
    s.p += tau * 698.46 * (1 - 0.11 * exp(-t * 38)) * waver * dt
    return min(1, t * 70) * exp(-4.6*t) *
      (0.8 * sin(s.p) + 0.09 * sin(2 * s.p) + air * (0.2 + 0.5 * exp(-30*t)))
  }],
  // One shouted syllable. A breath burst, then the vowel falls in pitch.
  chant: [0.34, (t, air, skin, s, dt) => {
    s.p += tau * 174.61 * (1 + 0.17 * exp(-t * 15)) * dt
    let voice = 0
    for (let k = 0; k < vowel.length; k++) voice += vowel[k] * sin((k + 1) * s.p)
    return min(1, t * 90) * exp(-7.6*t) * tanh(0.95 * voice) + 1.5 * air * exp(-48*t)
  }],
  // Detuned minor chord on F4 with a hard, quickly closing edge.
  stab: [0.5, (t) => {
    const index = 0.3 + 2.5 * exp(-24*t)
    let chord = 0
    for (const ratio of [0.5, 1, 1.18921, 1.49831]) {
      const p = tau * 349.23 * ratio * t
      chord += sin(p + index * sin(1.002 * p)) + 0.55 * sin(1.007 * p + 0.5 * index * sin(2 * p))
    }
    return min(1, t * 420) * exp(-8.8*t) * tanh(0.4 * chord)
  }],
  // A log drum: a wooden bass note that drops into its pitch.
  log: [0.62, (t) => {
    const p = tau * (87.31 * t + 0.85 * (1 - exp(-t * 34)))
    return min(1, t * 320) * exp(-5.4*t) * tanh(1.7 * sin(p) + 0.45 * exp(-12*t) * sin(2*p))
  }],
  // Electric piano on F4, with a small bell at the front of the note.
  keys: [1.8, (t) => {
    const p = tau * 349.23 * t
    return min(1, t * 260) * exp(-2.5*t) *
      (0.62 * sin(p + 0.95 * exp(-5*t) * sin(p)) + 0.2 * sin(1.004 * p) + 0.12 * exp(-15*t) * sin(7 * p))
  }],
  // Two detuned reeds sweep a minor third above F4 and back. Lasts half a bar at 128 BPM.
  wail: [0.9375, (t, air, skin, s, dt) => {
    s.p += tau * 349.23 * pitch(3 * sin(Math.PI * t / 0.9375) ** 2) * dt
    const body = saw(s.p) + saw(1.0087 * s.p + 1.9) + 0.5 * sin(0.5 * s.p)
    return min(1, t * 32, (0.9375 - t) * 14) * 0.62 * tanh(0.8 * body)
  }],
}

function kit(ctx) {
  const rate = min(48000, ctx.sampleRate)
  const made = {}
  function render(name) {
    const [duration, generate] = recipes[name]
    const buffer = ctx.createBuffer(1, Math.ceil(rate * duration), rate)
    const data = buffer.getChannelData(0)
    const state = { p: 0 }, dt = 1 / rate
    // Repeatable noise for the metal, air and hand percussion layers.
    let seed = 321
    for (let i = 0; i < name.length; i++)
      seed = Math.imul(seed ^ name.charCodeAt(i), 2654435761) >>> 0
    let low = 0, high = 0
    for (let i = 0; i < data.length; i++) {
      const t = i / rate
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
      const n = seed / 2147483648 - 1
      low += (n - low) * 0.132
      high += (n - high) * 0.63
      const fade = min(1, t * 1600, (duration - t) * 65)
      data[i] = fade * generate(t, n - high, high - low, state, dt)
    }
    return buffer
  }
  return (name) => (made[name] ??= render(name))
}

// Step numbers are sixteenths. Leave deliberate holes in the kick for the sub and hand drums.
const kicks = [
  [0, 3, 7, 10, 14], [0, 6, 8, 11, 14], [0, 3, 6, 10, 13], [0, 5, 7, 11, 15],
]
const subs = [
  [[1, 0], [5, 0], [11, -2]], [[2, 0], [7, 7], [12, 0]],
  [[1, 3], [7, 3], [11, 0]], [[1, -2], [8, -2], [12, 1]],
]
const calls = [
  [[2, 0], [6, 7], [9, 8]], [[2, 7], [5, 3]],
  [[2, 0], [6, 7], [9, 8], [14, 12]], [[5, 7], [8, 1], [12, 0]],
]

// "Robots on amber". A minor over A, A, F and G. Few kicks, long gaps and a wooden clock.
const amberKicks = [[0, 6, 10], [0, 3, 10], [0, 6, 10, 13], [0, 3, 8, 11]]
const amberSubs = [
  [[3, 0], [12, 0]], [[6, 0], [13, 0]], [[3, 0], [11, 0]], [[5, 0], [12, 0], [14, 7]],
]
const amberCalls = [null, [[4, 0], [7, 3], [10, 0]], null, [[4, 0], [7, -2], [12, -5]]]

// "Blue lights behind". G minor over G, G, A flat and F. The lead sweeps like a distant siren.
const chaseKicks = [
  [0, 3, 6, 10, 12], [0, 3, 6, 9, 14], [0, 3, 6, 10, 12, 15], [0, 2, 6, 9, 12, 14],
]
const chaseSubs = [
  [[1, 0], [7, 0], [13, 0]], [[1, 0], [7, 0], [11, 0]],
  [[1, 0], [7, 0], [13, 0]], [[3, 0], [7, 0], [10, 12]],
]
const chaseLead = [
  [[0, 0], [8, 0]], [[0, 1], [8, 0]], [[0, 0], [8, -2]], [[0, 3], [8, 1]],
]

// "Garage lights". F minor ninth, D flat, A flat and E flat, four keys to a chord.
const menuChords = [[0, 3, 7, 14], [-4, 0, 3, 7], [-2, 2, 3, 7], [-2, 2, 5, 8]]
const menuLogs = [
  [[0, 0], [3, 0], [6, 0], [11, 3]], [[0, -4], [3, -4], [7, -4], [14, -2]],
  [[0, 3], [3, 3], [6, 0], [11, 3]], [[0, -2], [5, -2], [10, 5], [13, -2]],
]
const menuTune = [
  [[2, 12], [6, 10], [9, 7]], [[4, 7], [10, 3]],
  [[2, 10], [6, 7], [9, 14]], [[4, 12], [8, 10], [12, 8]],
]

// Extended Kasi groove tracks (opt-in via rhythm(ctx, { extended: true }) or grooveRhythm(ctx)):
//   4  "Soweto Sunday"       113 BPM, D minor   Amapiano log-drum groove (locked to walkers.js 113 BPM!)
//   5  "Jozi '98"            104 BPM, F minor   Kwaito bounce
export const GROOVE_TRACKS = [
  { index: 4, id: 'amapiano', name: 'Soweto Sunday', bpm: 113 },
  { index: 5, id: 'kwaito', name: "Jozi '98", bpm: 104 },
]
const pianoChords = [[-3, 0, 4, 9], [-5, -1, 2, 7], [-7, -3, 0, 5], [-5, -2, 2, 7]]
const pianoLogs = [
  [[0, -3], [3, -3], [6, 0], [10, -3], [14, 2]],
  [[0, -5], [3, -5], [7, -1], [11, -5], [14, 0]],
  [[0, -7], [4, -7], [6, -3], [10, -7], [13, -5]],
  [[0, -5], [3, -2], [6, -5], [9, 2], [12, 0], [14, -3]],
]
const kwaitoSubs = [
  [[0, 0], [6, 0], [10, 3], [14, -2]],
  [[0, 0], [4, 3], [8, 0], [13, -2]],
  [[0, 3], [6, 3], [10, 5], [14, 3]],
  [[0, -2], [6, -2], [10, 0], [14, -2]],
]

export function rhythm(ctx, { extended = false } = {}) {
  const master = ctx.createGain()
  master.gain.value = 0
  // Turned down on its own while somebody speaks (duck), whatever the master is doing.
  const bed = ctx.createGain()
  bed.gain.value = 1
  master.connect(bed)
  bed.connect(ctx.destination)
  const tone = ctx.createBiquadFilter()
  tone.type = 'lowpass'
  tone.Q.value = -3
  tone.frequency.value = 6000
  let bassShelf = null
  if (extended && typeof ctx.createBiquadFilter === 'function') {
    const shelf = ctx.createBiquadFilter()
    if (shelf && shelf.gain) {
      shelf.type = 'lowshelf'
      shelf.frequency.value = 85
      shelf.gain.value = 0
      tone.connect(shelf)
      shelf.connect(master)
      bassShelf = shelf
    } else tone.connect(master)
  } else tone.connect(master)
  // Only the upper voices spread out. Keep the kick and bass centred.
  const stereo = [-0.46, 0, 0.46].map((pan) => {
    const side = ctx.createStereoPanner()
    side.pan.value = pan
    side.connect(tone)
    return side
  })
  let voices, timer, next = 0, index = 0, drive = 0
  // The selected track becomes active on the next bar line.
  let active = 0, selected = 0, step = 0, trim = 1, tails = []
  function hit(name, time, gain, note = 0, side = 0) {
    const src = ctx.createBufferSource()
    const level = ctx.createGain()
    src.buffer = voices(name)
    src.playbackRate.value = pitch(note)
    level.gain.value = gain * trim
    src.connect(level).connect(stereo[side + 1])
    src.start(time)
    // Remember long notes so a track change can release them.
    if (recipes[name][0] > 1) {
      const now = ctx.currentTime
      tails = tails.filter((tail) => tail.end > now)
      tails.push({ level, end: time + recipes[name][0] / pitch(note) })
    }
  }

  function taxi(at, i) {
    const n = i % 16, bar = floor(i / 16) % 64
    const b = bar % 8, pattern = bar % 4, section = floor(bar / 8)
    const breakdown = (section === 2 || section === 6) && b < 4
    const fill = b === 7 || (breakdown && b === 3)
    const last = fill && n >= 12
    const hot = drive > 0.5
    const swung = at + (n % 2 ? 0.011 : 0)
    const root = [0, 0, 3, -2][pattern]
    const drop = b === 0 || (b === 4 && breakdown === false)

    if (n === 0) {
      hit('mist', at, 0.2, root, -1)
      hit('mist', at + 0.02, 0.15, root + (pattern === 3 ? 8 : 7), 1)
      if (drop) hit('hiss', at, 0.22, -5, 1)
    }
    if (fill && n === 8) hit('rush', at, 0.21, 0, -1)
    if (!last && (breakdown ? n === 0 || n === 10 : kicks[pattern].includes(n)))
      hit('kick', at, n === 0 ? 1 : 0.82 + 0.1 * drive)
    if (!last && (!breakdown || n < 5)) {
      for (const [pos, note] of subs[pattern])
        if (n === pos) hit('sub', swung, 0.66, note)
    }
    if (last) {
      if (n !== 15) hit('tom', swung, 0.58, 10 - (n - 12) * 5, n - 13)
      if (n === 14) hit('clap', at, 0.5)
    } else if (n === 4 || n === 12 || (bar % 2 && n === 9)) {
      hit('tom', swung, n === 9 ? 0.29 : 0.44, n === 12 ? root : 7, n === 4 ? -1 : 1)
    }
    if ((n === 8 && !breakdown) || (n === 13 && b % 2 && !last))
      hit('clap', swung + 0.008, 0.47)
    if (n % 4 === 2 && !last) hit(n === 6 ? 'hiss' : 'tick', at, 0.24, n === 10 ? 2 : 0, 1)
    if (hot && !breakdown && (n % 2 === 1 || n === 12))
      hit('tick', swung, n % 4 === 1 ? 0.13 : 0.07, (bar + n) % 4, -1)

    // Three against four, alternating the bell and low drum on a separate pulse.
    if (n === 0 && (hot || b >= 4)) {
      for (let j = 0; j < 3; j++) {
        const t = at + (j * 16 / 3 + 1) * step
        hit('iron', t, j === 0 ? 0.15 : 0.11, j === 1 ? -5 : 0, j - 1)
        if (hot) hit('tom', t + 0.025, 0.21, 12 - j * 3, 1 - j)
      }
    }
    for (const [pos, note] of calls[pattern]) {
      if (pos !== n || last) continue
      const answer = pattern % 2 || breakdown
      const voice = answer ? 'pluck' : 'horn'
      const key = note + (section % 2 && !answer && n === 9 ? 4 : 0)
      hit(voice, swung, answer ? 0.19 : 0.31, key)
      hit(voice, swung + 3 * step, 0.11, key, -1)
      hit(voice, swung + 6 * step, 0.054, key, 1)
      if (hot && !answer && b >= 4) hit('horn', swung + 0.01, 0.11, key + 12, 1)
    }
  }

  function amber(at, i) {
    const key = 4
    const n = i % 16, bar = floor(i / 16) % 64
    const b = bar % 8, pattern = bar % 4, section = floor(bar / 8)
    const hot = drive > 0.5
    const intro = section === 0
    const bare = intro && b < 4
    const breakdown = (section === 3 || section === 6) && b < 4
    const full = section >= 4 && !breakdown
    const groove = !breakdown && !bare
    const fill = b === 7
    const last = fill && n >= 12
    const swung = at + (n % 2 ? 0.014 : 0)
    const root = key + [0, 0, -4, -2][pattern]

    // Two bars of low air carry the harmony. Leave the middle of the mix empty.
    if (n === 0 && bar % 2 === 0) {
      hit('mist', at, 0.27, root - 12, -1)
      hit('mist', at + 0.03, 0.12, root - 5, 1)
    }
    if (n === 0 && b === 0 && !intro) hit('hiss', at, 0.19, -7, 1)
    if (fill && n === 8) hit('rush', at, 0.16, -0.6, 1)
    if (!last && (groove ? amberKicks[pattern].includes(n) : n === 0))
      hit('kick', at, n === 0 ? 0.96 : 0.76 + 0.1 * drive)
    if (hot && groove && !intro && bar % 2 && n === 15 && !fill) hit('kick', at, 0.4)
    if (!last && groove) {
      for (const [pos, note] of amberSubs[pattern])
        if (n === pos) hit('sub', swung, 0.62 + 0.06 * drive, root + note)
    }
    // The wooden clock runs three against four throughout. Speed adds a low drum between its hits.
    if (n === 0) {
      for (let j = 0; j < 3; j++) {
        const t = at + (j * 16 / 3 + 2) * step
        hit('wood', t, j === 0 ? 0.2 : 0.14, [0, 5, -4][j], j - 1)
        if (hot && groove && !(fill && j === 2))
          hit('tom', t + step * 8 / 3, 0.2, key + [7, 3, 0][j], 1 - j)
      }
    }
    if (last) {
      if (n !== 15) hit('tom', swung, 0.5, key + 9 - (n - 12) * 4, n - 13)
      if (n === 14) hit('clap', at, 0.42)
    }
    if (groove && !last && n === 12) hit('clap', swung + 0.006, 0.4)
    if (full && bar % 2 && n === 7) hit('clap', swung, 0.17, 5)
    if (n % 4 === 2 && !last) hit(n === 14 ? 'hiss' : 'tick', at, 0.2, n === 6 ? 3 : 0, 1)
    if (hot && groove && (n % 4 === 3 || n % 8 === 1))
      hit('tick', swung, 0.09, (bar + n) % 3, -1)

    // A whistle calls every other bar and echoes across the street.
    const call = intro ? null : amberCalls[b % 4]
    if (call && !last) {
      for (const [pos, note] of call) {
        if (pos !== n) continue
        hit('whistle', swung, 0.2, key + note)
        hit('whistle', swung + 3 * step, 0.085, key + note, -1)
        if (!hot) hit('whistle', swung + 6 * step, 0.04, key + note, 1)
      }
    }
    // Low shouts answer in the gaps. They stand alone in the breakdowns.
    const shout = breakdown
      ? n === 6 || n === 14
      : !intro && !last && ((bar % 2 === 0 && n === 14) || (hot && full && bar % 4 === 2 && n === 5))
    if (shout) {
      hit('chant', swung, breakdown ? 0.3 : 0.23, key - 12 + (n === 14 ? 0 : 3))
      hit('chant', swung + 3 * step, 0.09, key - 12 + (n === 14 ? 0 : 3), 1)
    }
    const stab = (full || (section === 2 && pattern === 0)) && !last &&
      ((pattern === 0 && n === 9) || (pattern === 2 && (n === 3 || n === 9)) ||
        (hot && pattern === 3 && n === 14))
    if (stab) {
      hit('stab', swung, 0.2 + 0.05 * drive, key - 12)
      hit('stab', swung + 3 * step, 0.075, key - 12, -1)
    }
  }

  function chase(at, i) {
    const key = 2
    const n = i % 16, bar = floor(i / 16) % 64
    const b = bar % 8, pattern = bar % 4, section = floor(bar / 8)
    const hot = drive > 0.5
    const intro = section === 0 && b < 4
    const breakdown = (section === 3 || section === 6) && b < 4
    const groove = !intro && !breakdown
    const fill = b === 7 || (breakdown && b === 3)
    const last = fill && n >= 12
    const swung = at + (n % 2 ? 0.008 : 0)
    const root = key + [0, 0, 1, -2][pattern]

    if (n === 0 && bar % 2 === 0) {
      hit('mist', at, 0.2, root - 12, 1)
      hit('mist', at + 0.02, 0.09, root - 5, -1)
    }
    if (n === 0 && b === 0 && groove) hit('hiss', at, 0.22, -5, 1)
    if (fill && n === 8) hit('rush', at, 0.2, 0.23, -1)
    if (!last && (breakdown ? n === 0 || n === 6 : chaseKicks[pattern].includes(n)))
      hit('kick', at, n === 0 ? 1 : 0.84 + 0.1 * drive)
    if (!last && !intro && (!breakdown || n < 3)) {
      for (const [pos, note] of chaseSubs[pattern])
        if (n === pos) hit('sub', swung, 0.64 + 0.06 * drive, root + note)
    }
    // Dry toms hold three against four, even when everything else drops out.
    if (n === 0) {
      for (let j = 0; j < 3; j++)
        hit('tom', at + (j * 16 / 3 + 1) * step, 0.31 + 0.08 * drive, root + [12, 7, 10][j], j - 1)
    }
    if (hot && groove && !last && i % 3 === 2) hit('iron', swung, 0.1, i % 9 === 2 ? -5 : 0, -1)
    if (last) {
      if (n !== 15) hit('tom', swung, 0.56, key + 10 - (n - 12) * 5, n - 13)
      hit('clap', at, 0.2 + (n - 12) * 0.1)
    } else if (groove && (n === 4 || n === 12)) {
      hit('clap', swung + 0.006, n === 12 ? 0.46 : 0.36)
    }
    if (hot && groove && bar % 2 && n === 15 && !fill) hit('clap', swung, 0.2, 4)
    if (!last && (hot && groove ? n % 2 === 1 : n % 4 === 2))
      hit('tick', swung, hot && groove ? (n % 4 === 3 ? 0.15 : 0.09) : 0.22, n === 10 ? 2 : 0, 1)

    // The lead rises and falls twice a bar. Speed adds a second, sharper reed.
    const lead = section >= 1 ? 1 : b >= 4 ? 0.5 : 0
    if (lead) {
      for (const [pos, note] of chaseLead[pattern]) {
        if (pos !== n) continue
        hit('wail', at, lead * (0.17 + 0.03 * drive), key + note, -1)
        hit('wail', at + 0.012, lead * (hot ? 0.14 : 0.09), key + note + 0.13, 1)
        if (hot && b >= 4 && n === 0) hit('wail', at, 0.055, key + note + 12)
      }
    }
    const shout = section >= 2 && groove && !last &&
      (n === 6 || (bar % 2 && n === 14) || (hot && bar % 2 === 0 && n === 10))
    if (shout) {
      hit('chant', swung, 0.26, key - (n === 6 ? 5 : 7))
      if (!hot) hit('chant', swung + 2 * step, 0.09, key - (n === 6 ? 5 : 7), 1)
    }
    if (groove && !last && (n === 3 || (pattern % 2 && n === 11)))
      hit('stab', swung, 0.17 + 0.05 * drive, root - 12)
  }

  function lights(at, i) {
    const n = i % 16, bar = floor(i / 16) % 64
    const b = bar % 8, pattern = bar % 4, section = floor(bar / 8)
    const hot = drive > 0.5
    const breakdown = (section === 3 || section === 6) && b < 4
    const beat = section > 0 || b >= 4
    const last = b === 7 && n >= 12
    const swung = at + (n % 2 ? 0.016 : 0)

    if (n === 0) hit('mist', at, 0.12, menuChords[pattern][0] - 12, bar % 2 ? 1 : -1)
    if (n === 0 || n === 10)
      menuChords[pattern].forEach((note, k) => {
        if (n === 0 || k) hit('keys', swung + k * 0.007, n === 0 ? 0.17 : 0.1, note, (k % 3) - 1)
      })
    if (b === 7 && n === 8) hit('rush', at, 0.12, 0, 1)
    if (beat && !breakdown && !last && n % 4 === 0) hit('kick', at, n === 0 ? 0.72 : 0.6)
    if (beat && !last) {
      for (const [pos, note] of menuLogs[pattern])
        if (n === pos && (!breakdown || n < 4)) hit('log', swung, 0.5, note)
    }
    // The log drum runs up the last beat of every eighth bar.
    if (last) hit('log', swung, 0.42, [0, 3, 7, 12][n - 12], (n % 3) - 1)
    if (beat && !breakdown && !last && (n === 4 || n === 12)) hit('clap', swung + 0.006, 0.27)
    if (!last && (n === 3 || n === 6 || n === 11)) hit('wood', swung, 0.11, n === 6 ? 5 : 0, n === 6 ? 1 : -1)
    if (n % 4 === 2) hit(n === 14 ? 'hiss' : 'tick', at, 0.13, 0, 1)
    if (hot && n % 2) hit('tick', swung, 0.07, n % 3, -1)
    if (section % 2 && !last) {
      for (const [pos, note] of menuTune[pattern]) {
        if (pos !== n) continue
        hit('pluck', swung, 0.13, note)
        hit('pluck', swung + 3 * step, 0.05, note, 1)
      }
    }
    if (section >= 4 && !breakdown && bar % 4 === 3 && n === 7) hit('whistle', swung, 0.06, 0, -1)
  }

  function amapiano(at, i) {
    const n = i % 16, bar = floor(i / 16) % 64
    const b = bar % 8, pattern = bar % 4, section = floor(bar / 8)
    const hot = drive > 0.45
    const breakdown = (section === 3 || section === 6) && b < 4
    const drop = section >= 1 && !breakdown
    const last = b === 7 && n >= 12
    const swung = at + (n % 2 ? 0.017 : 0)

    if (n === 0 && bar % 2 === 0) hit('mist', at, 0.14, pianoChords[pattern][0] - 12, bar % 2 ? 1 : -1)
    if (n === 0 || (b % 2 === 1 && n === 10))
      pianoChords[pattern].forEach((note, k) => {
        hit('keys', swung + k * 0.008, n === 0 ? 0.16 : 0.09, note, (k % 3) - 1)
      })
    if (b === 7 && n === 8) hit('rush', at, 0.13, 0, 1)
    if (!breakdown && !last && n % 4 === 0) hit('kick', at, n === 0 ? 0.78 : 0.64)
    // Signature tumbling Amapiano log drums synced to walkers.js 113 BPM dance groove.
    if (drop && !last) {
      for (const [pos, note] of pianoLogs[pattern]) {
        if (pos !== n) continue
        hit('log', swung, 0.58 + 0.1 * drive, note)
        if (hot && n >= 10) hit('log', swung + step * 0.5, 0.34, note + 12, (n % 3) - 1)
      }
    }
    if (last) hit('log', swung, 0.48, [-3, 0, 4, 9][n - 12], (n % 3) - 1)
    // Crisp high-swing Amapiano shakers & woody rim-clicks.
    if (!last) {
      if (n % 2 === 0) hit('tick', at, n % 4 === 2 ? 0.18 : 0.11, 2, 1)
      else hit('tick', swung, 0.08, 0, -1)
      if (n === 6 || n === 14) hit('hiss', swung, 0.13, 1, 1)
      if (n === 3 || n === 11) hit('wood', swung, 0.12, n === 3 ? 3 : 0, n === 3 ? -1 : 1)
      if (!breakdown && (n === 4 || n === 12)) hit('clap', swung + 0.005, 0.24)
    }
    if (drop && bar % 4 === 3 && n === 6) hit('whistle', swung, 0.11, -3, -1)
  }

  function kwaito(at, i) {
    const n = i % 16, bar = floor(i / 16) % 64
    const b = bar % 8, pattern = bar % 4, section = floor(bar / 8)
    const hot = drive > 0.45
    const breakdown = (section === 3 || section === 6) && b < 4
    const last = b === 7 && n >= 12
    const swung = at + (n % 2 ? 0.015 : 0)
    const root = [0, 0, 3, -2][pattern]

    if (n === 0 && bar % 2 === 0) hit('mist', at, 0.16, root - 12, -1)
    if (!last && (!breakdown ? n % 4 === 0 : n === 0 || n === 8)) hit('kick', at, n === 0 ? 0.94 : 0.78)
    if (!last && !breakdown) {
      for (const [pos, note] of kwaitoSubs[pattern]) {
        if (pos !== n) continue
        hit('sub', swung, 0.68, note)
        if (hot && pos === 10) hit('log', swung, 0.42, note)
      }
    }
    if (!breakdown && !last && (n === 4 || n === 12)) hit('clap', swung + 0.006, 0.42)
    if (!last && n % 4 === 2) hit(n === 14 ? 'hiss' : 'tick', at, 0.2, 0, 1)
    if (!last && (n === 3 || n === 9)) hit('wood', swung, 0.14, n === 3 ? 2 : -2, -1)
    if (!breakdown && !last && ((pattern % 2 === 0 && n === 2) || (pattern % 2 === 1 && n === 10))) {
      hit('horn', swung, 0.22, root, 1)
      hit('stab', swung + 2 * step, 0.14, root - 12, -1)
    }
    if (!last && bar % 2 === 1 && n === 14) hit('chant', swung, 0.22, root - 12, 0)
    if (last && n !== 15) hit('tom', swung, 0.46, 8 - (n - 12) * 3, n - 13)
  }

  // Trim keeps the two new pieces at or below the level of the first.
  const baseTracks = [
    { name: 'Last taxi', bpm: 126, trim: 1, score: taxi,
      voices: ['kick', 'tom', 'iron', 'clap', 'tick', 'hiss', 'rush', 'sub', 'horn', 'pluck', 'mist'] },
    { name: 'Robots on amber', bpm: 122, trim: 1, score: amber,
      voices: ['kick', 'tom', 'wood', 'clap', 'tick', 'hiss', 'rush', 'sub', 'whistle', 'chant', 'stab', 'mist'] },
    { name: 'Blue lights behind', bpm: 128, trim: 0.86, score: chase,
      voices: ['kick', 'tom', 'iron', 'clap', 'tick', 'hiss', 'rush', 'sub', 'wail', 'chant', 'stab', 'mist'] },
    { name: 'Garage lights', bpm: 112, trim: 0.9, score: lights,
      voices: ['kick', 'log', 'keys', 'wood', 'clap', 'tick', 'hiss', 'rush', 'pluck', 'whistle', 'mist'] },
  ]
  const extraTracks = [
    { name: 'Soweto Sunday', bpm: 113, trim: 0.88, score: amapiano,
      voices: ['kick', 'log', 'keys', 'wood', 'clap', 'tick', 'hiss', 'rush', 'whistle', 'mist'] },
    { name: "Jozi '98", bpm: 104, trim: 0.86, score: kwaito,
      voices: ['kick', 'sub', 'log', 'tom', 'wood', 'clap', 'tick', 'hiss', 'horn', 'stab', 'chant', 'mist'] },
  ]
  const tracks = extended ? baseTracks.concat(extraTracks) : baseTracks
  function prepare(i) {
    voices ??= kit(ctx)
    tracks[i].voices.forEach(voices)
  }
  function enter(i, at) {
    active = i
    step = 60 / tracks[i].bpm / 4
    trim = tracks[i].trim
    index = 0
    // Release the previous drone so two keys never overlap for long.
    for (const tail of tails) if (tail.end > at) tail.level.gain.setTargetAtTime(0, at, 0.09)
    tails = []
  }
  enter(0, 0)
  function schedule() {
    const now = ctx.currentTime
    // A throttled browser can miss many beats. Skip them without a catch-up burst.
    if (next < now) {
      const missed = Math.ceil((now - next) / step)
      next += missed * step
      index += missed
    }
    while (next < now + 0.21) {
      if (index % 16 === 0 && selected !== active) enter(selected, next)
      tracks[active].score(next, index++)
      next += step
    }
  }
  function play(on, intensity = 0) {
    const value = max(0, min(1, Number(intensity) || 0))
    if (on && timer !== undefined && drive === value) return
    drive = value
    if (on) prepare(selected)
    const now = ctx.currentTime
    tone.frequency.setTargetAtTime(5200 + drive * 9500, now, 0.15)
    master.gain.setTargetAtTime(on ? 0.195 + drive * 0.028 : 0, now, on ? 0.065 : 0.018)
    if (on && timer === undefined) {
      // A selection made just before stopping never reached its bar line.
      if (selected !== active) enter(selected, now)
      next = max(now + 0.025, next)
      schedule()
      timer = setInterval(schedule, 45)
    } else if (!on && timer !== undefined) {
      clearInterval(timer)
      timer = undefined
    }
  }
  // While stopped, a new selection starts from its first bar on the next play.
  play.track = (i) => {
    selected = max(0, min(tracks.length - 1, Math.round(Number(i) || 0)))
    if (timer === undefined) {
      if (selected !== active) enter(selected, ctx.currentTime)
    } else prepare(selected)
    return selected
  }
  // Make room for a spoken line of this many seconds, then come back up.
  play.duck = (seconds) => {
    const now = ctx.currentTime
    bed.gain.cancelScheduledValues(now)
    bed.gain.setTargetAtTime(0.3, now, 0.08)
    bed.gain.setTargetAtTime(1, now + seconds, 0.35)
  }
  play.names = tracks.map((t) => t.name)
  if (extended) {
    play.bass = (db = 0) => {
      if (!bassShelf?.gain) return 0
      const clamped = max(-6, min(10, Number(db) || 0))
      bassShelf.gain.setTargetAtTime ? bassShelf.gain.setTargetAtTime(clamped, ctx.currentTime, 0.08) : (bassShelf.gain.value = clamped)
      return clamped
    }
    Object.defineProperty(play, 'bpm', { get: () => tracks[active]?.bpm ?? 113, enumerable: true })
  }
  Object.defineProperty(play, 'current', { get: () => selected, enumerable: true })
  return play
}

export const grooveRhythm = (ctx) => rhythm(ctx, { extended: true })
