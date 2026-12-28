// Dancing, by people who choose to.
//
// - Street crews at taxi ranks dance pantsula and the rest in the day, for tips. Tip enough and the crew
//   challenges Sbu to a dance-off.
// - A dance-off is a rhythm game: hit the key on the beat. Against a street crew or at the club
//   (venues.js 'club'), against a dancer whose skill the host picks.
// - Online, players' cars dance: hop, sway, a light show, revs on the beat. A dance-off between two players
//   starts only when both have asked for it (`createInvites`). Nobody can be made to dance.
//
// Pure logic, no DOM. The host draws the dancers (walkers) and the chart, and animates cars by emotePose().
//
//   MOVES                                   the dances, by name (for captions)
//   const crew = createStreetCrew({ random })
//     crew.dancing(hour, day)               out at the rank now?
//     crew.tip(rand, wallet, worth)         -> { ok, cost, line, challenge }   challenge: the crew wants a dance-off
//   const off = createDanceOff({ seed, bpm, bars, skill })   skill 0..1: the other dancer
//     off.chart                             [{ t, key }] beats, seconds from the start; key 'left' | 'right' | 'up' | 'down'
//     off.press(key, t)                     -> 'perfect' | 'good' | 'miss' | null (no beat near)
//     off.frame(t)                          beats that went by unplayed become misses   -> news[]
//     off.result(t)                         when the chart is over: { won, score, rival, best, prize }
//   EMOTES, emotePose(emote, t)             a car's dance: { lift, roll, pitch, lights, rev }
//   const inv = createInvites({ now })      online dance-offs by mutual consent
//     inv.invite(peer) / inv.cancel()       ask one player; asking another replaces it
//     inv.fields()                          { invite } to put in this player's state (meshcars stateOf)
//     inv.see(peer, theirState, me)         -> { start: true, seed } when both have invited each other
//   readDance(u)                            the dance fields of another player's state, checked
// Voice: dance-* lines (crews, MC) in soundstage.json.

// Voice ids (soundstage.json). The crew's own lines are picked by createStreetCrew().tip().
export const DANCE_LINES = {
  start: ['dance-mc-start-1', 'dance-mc-start-2'], win: ['dance-mc-win-1', 'dance-mc-win-2'], lose: ['dance-mc-lose-1', 'dance-mc-lose-2'],
  sbuWin: ['sbu-dance-win-1', 'sbu-dance-win-2'], sbuLose: ['sbu-dance-lose-1', 'sbu-dance-lose-2'],
}
export const MOVES = ['pantsula', 'gwara gwara', 'vosho', 'amapiano shuffle', 'isbhujwa', 'tsotsi taxi step']
export const KEYS = ['left', 'right', 'up', 'down']
export const EMOTES = ['none', 'hop', 'sway', 'lights', 'rev']
export const PERFECT = 0.06, GOOD = 0.14
const { sin, abs, PI, floor, min, max } = Math

// A small seeded generator, so two players' charts match.
export function rng(seed) {
  let s = (seed >>> 0) || 1
  return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 1e6) / 1e6 }
}

export function createStreetCrew({ random = Math.random } = {}) {
  let tipped = 0, challenged = false
  return {
    dancing(hour, day = 3) {
      const h = ((+hour % 24) + 24) % 24
      return (day === 0 || day === 6) ? h >= 9 && h < 19 : h >= 11 && h < 18
    },
    tip(rand, wallet, worth = 1) {
      const n = Math.round(+rand || 0)
      if (n < 10) return { ok: false, cost: 0, text: 'Coins? Keep them for the taxi.' }
      if (!wallet || wallet.cash < n || !wallet.spend(n, 'Tip for the dancers')) return { ok: false, cost: n, text: 'Not enough cash.' }
      tipped += n * worth
      const challenge = !challenged && tipped >= 300
      if (challenge) challenged = true
      return { ok: true, cost: n, challenge, line: challenge ? `dance-crew-challenge-0${1 + floor(random() * 2)}` : `dance-crew-thanks-0${1 + floor(random() * 3)}` }
    },
    get tipped() { return tipped },
  }
}

export function createDanceOff({ seed = 1, bpm = 112, bars = 8, skill = 0.5, beatsPerBar = 4 } = {}) {
  const r = rng(seed), beat = 60 / bpm
  const chart = []
  for (let b = 0; b < bars * beatsPerBar; b++) {
    const t = 2 + b * beat // two seconds to get ready
    // Every beat in the first bars; later bars add off-beats, then skip some for syncopation.
    chart.push({ t: Math.round(t * 1000) / 1000, key: KEYS[floor(r() * 4)], played: null })
    if (b >= beatsPerBar * 2 && r() < 0.35) chart.push({ t: Math.round((t + beat / 2) * 1000) / 1000, key: KEYS[floor(r() * 4)], played: null })
  }
  // The other dancer's score, decided by skill and the seed: the same for both players online.
  let rival = 0
  for (let i = 0; i < chart.length; i++) { const x = r(); rival += x < skill * 0.7 ? 100 : x < skill * 0.7 + 0.25 ? 50 : 0 }
  let score = 0, combo = 0, best = 0
  const grade = (g) => {
    if (g === 'miss') { combo = 0; return g }
    combo++; best = max(best, combo)
    score += (g === 'perfect' ? 100 : 50) + min(50, combo * 2)
    return g
  }
  const end = chart.length ? chart[chart.length - 1].t + 1 : 0
  return {
    chart, end,
    get score() { return score },
    get combo() { return combo },
    press(key, t) {
      let near = null
      for (const c of chart) if (!c.played && abs(c.t - t) <= GOOD && (!near || abs(c.t - t) < abs(near.t - t))) near = c
      if (!near) return null
      near.played = near.key !== key ? 'miss' : abs(near.t - t) <= PERFECT ? 'perfect' : 'good'
      return grade(near.played)
    },
    frame(t) {
      const out = []
      for (const c of chart) if (!c.played && t - c.t > GOOD) { c.played = 'miss'; grade('miss'); out.push({ type: 'miss', key: c.key }) }
      return out
    },
    result(t = Infinity) {
      if (t < end) return null
      const won = score > rival
      return { won, score, rival, best, prize: won ? 500 + floor(score / 100) * 50 : 0 }
    },
  }
}

// A car dancing. lift metres, roll and pitch radians, lights 0/1, rev 0..1. bpm sets the beat.
export function emotePose(emote, t, bpm = 112) {
  const b = (t * bpm) / 60, ph = b % 1
  switch (emote) {
    case 'hop': return { lift: ph < 0.25 ? 0.35 * sin((ph / 0.25) * PI) : 0, roll: 0, pitch: ph < 0.25 ? -0.05 * sin((ph / 0.25) * PI) : 0, lights: 0, rev: 0 }
    case 'sway': return { lift: 0.03 * abs(sin(b * PI)), roll: 0.07 * sin(b * PI), pitch: 0, lights: 0, rev: 0 }
    case 'lights': return { lift: 0, roll: 0, pitch: 0, lights: ph < 0.5 ? 1 : 0, rev: 0 }
    case 'rev': return { lift: 0.02 * (ph < 0.3 ? 1 : 0), roll: 0, pitch: ph < 0.3 ? -0.015 : 0, lights: 0, rev: ph < 0.3 ? 1 : 0.2 }
    default: return { lift: 0, roll: 0, pitch: 0, lights: 0, rev: 0 }
  }
}

const PEER = /^[0-9a-f]{8,64}$/
export const INVITE_TTL = 20000
export const GRACE = 5000 // ms after our invite ran out in which the other's answer still starts the dance-off

// Online dance-offs: each player names the one player they want to dance with. When both name each
// other, both start the same chart (the seed comes from the two ids). An invite lapses after 20 s.
export function createInvites({ now = () => Date.now() } = {}) {
  // started: the peer a dance-off already started with. The invite stays in this player's state until it
  // runs out, so the other game still sees it if its own state crossed this one on the wire; see() does
  // not start the same dance twice.
  let to = null, at = 0, started = null
  const live = (grace = 0) => to && now() - at < INVITE_TTL + grace
  return {
    invite(peer) { if (typeof peer === 'string' && PEER.test(peer)) { to = peer; at = now(); started = null } return !!live() },
    cancel() { to = null; started = null },
    get to() { return live() ? to : null },
    fields() { return live() ? { invite: to } : {} },
    see(peer, theirs, me) {
      // GRACE: their answer may arrive a round trip after our own invite ran out, once they have started.
      if (!live(GRACE) || to !== peer || started === peer || !theirs || theirs.invite !== me) return null
      started = peer
      const a = [peer, me].sort().join('|')
      let h = 2166136261
      for (let i = 0; i < a.length; i++) h = Math.imul(h ^ a.charCodeAt(i), 16777619)
      return { start: true, seed: h >>> 0 }
    },
  }
}

// The dance fields from another player's state, or none if they are malformed.
export function readDance(u) {
  const out = {}
  if (Number.isInteger(u?.emote) && u.emote > 0 && u.emote < EMOTES.length) out.emote = EMOTES[u.emote]
  if (typeof u?.invite === 'string' && PEER.test(u.invite)) out.invite = u.invite
  if (Number.isInteger(u?.dscore) && u.dscore >= 0 && u.dscore < 1e6) out.dscore = u.dscore
  return out
}
