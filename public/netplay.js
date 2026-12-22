// Online play in the open world: the other players' cars (meshcars.js), this car's state out at 20 a second,
// car dances (dance.js emotes), shooting between players who both switched it on (gunplay.js fairGame and
// struck), and dance-offs both players asked for (dance.js createInvites, danceUI.js).
// The player opted in to going online before game.js made the `online` hook (NETWORK.md: joining publishes
// the IP address on the DHT); with no hook every method here does nothing.
//
//   const net = createNetplay({ scene, root, online, build, say, cue, hurt, glass, armour, detail, now })
//     online      game.js's hook { send(u), on(fn), off(fn) } or null
//     build()     the player's build (model.js), drawn on the others' screens
//     hurt(blow)  a hit from another player's shot: carDamage.js wear.hit (world.js worn)
//     glass() / armour()   the player's glass part and armour
//     make(build, opts)  optional: the car builder for the others' cars (meshcars.js; cars3d.js buildCar by default)
//   net.frame(dt, { car, night, clock, ground })   car { x, y, z, h, vx, vz, air, length, width }
//   net.key(e)       true when it used the key: KeyU online on or off (game.js asks for consent the first
//                    time), Digit5-8 a car dance (again to stop), Digit9 shooting between players on or off,
//                    Digit0 a dance-off (with whoever asked, else the nearest player; both must ask)
//   online.active / online.toggle()   game.js: whether this player is in an online world now, and go online
//                    or offline without leaving free roam. Without them the hook counts as online.
//   net.targets()    other players' cars as gunplay targets ({ player: true }), only those it is fair to shoot
//   net.shot(aimed)  gunwork fired: the angle goes out with the next state, for the others to trace
//   net.pose(clock)  this car's own dance (dance.js emotePose) for the host to add to its mesh
//   net.marks        [{ x, z, colour }] the other players, for the minimap
//   net.online, net.count, net.dispose()
import { createMeshCars, stateOf } from './meshcars.js'
import { EMOTES, emotePose, createInvites, createDanceOff, readDance } from './dance.js'
import { openDanceOff } from './danceUI.js'
import { fairGame, struck, SHOTS } from './gunplay.js'

export const SEND_EVERY = 0.05 // seconds: the bridge passes at most 20 states a second
export const INVITE_REACH = 40 // metres: a dance-off with a player this close
export const KEYS = { Digit5: 'hop', Digit6: 'sway', Digit7: 'lights', Digit8: 'rev' }
export const JUMP = 60 // metres in one frame: the car was reset or moved (a tow, a drive's start), say so
export const FIRE = [5, 8] // another player's traced shots: at most 5 a second, 8 at once (a pistol's pace)
export const SCORE_FOR = 20 // seconds the final dance-off score keeps going out after the chart ends
const { hypot, min } = Math

const NONE = { online: false, count: 0, marks: [], frame() {}, key: () => false, targets: () => [], shot() {}, pose: () => null, dispose() {} }

export function createNetplay({ scene, root = globalThis.document?.body, online = null, build = () => ({}), say = () => {}, cue = () => {}, hurt = () => {},
  glass = () => 0, armour = () => 0, detail = 2, now, make } = {}) {
  if (!online) return NONE
  const others = createMeshCars({ scene, detail, ...(now ? { now } : {}), ...(make ? { build: make } : {}) })
  const invites = createInvites()
  const states = new Map() // peer id -> their last state
  let me = null, emote = 'none', pvp = false, sendIn = 0, shots = [], car = null, dance = null, askedBy = new Map(), panel = null, was = null, jumped = false
  const fire = new Map() // peer -> { tokens, at }: how many of their shots may still be traced
  const active = () => online.active !== false
  const allowShot = (peer) => {
    const t = Date.now(), f = fire.get(peer) ?? { tokens: FIRE[1], at: t }
    f.tokens = min(FIRE[1], f.tokens + ((t - f.at) / 1000) * FIRE[0]); f.at = t
    fire.set(peer, f)
    if (f.tokens < 1) return false
    f.tokens--
    return true
  }
  const forget = () => {
    for (const o of others.list()) others.message({ type: 'mesh-leave', id: o.id })
    states.clear()
    fire.clear()
    askedBy.clear()
    const oldPanel = panel
    panel = null
    dance = null
    oldPanel?.close?.()
    invites.cancel?.()
    pvp = false
    emote = 'none'
    shots = []
    was = null
    jumped = false
    sendIn = 0
  }
  const onMessage = (m) => {
    if (m?.type === 'mesh-left') return forget()
    if (!active()) return
    others.message(m)
    if (m?.type === 'mesh-world' && typeof m.me === 'string') me = m.me
    if (m?.type === 'mesh-leave' || m?.type === 'mesh-kicked') {
      states.delete(m.id)
      fire.delete(m.id)
      askedBy.delete(m.id)
      if (dance?.peer === m.id) {
        const oldPanel = panel
        panel = null
        dance = null
        oldPanel?.close?.()
      }
      if (invites.to === m.id) invites.cancel?.()
    }
    if (m?.type !== 'mesh-car' || typeof m.id !== 'string' || !m.u) return
    states.set(m.id, m.u)
    // Their shots at this car: this game traces them, so only a real hit counts.
    // A peer cannot trace more shots than a pistol fires (FIRE), however many states it sends.
    if (pvp && car && Array.isArray(m.u.shots) && m.u.shots.length)
      for (const b of struck({ ...m.u, shots: m.u.shots.filter(() => allowShot(m.id)) }, { x: car.x, z: car.z, h: car.h, length: car.length ?? 4.4, width: car.width ?? 1.8 }, { glass: glass(), armour: armour(), me: { pvp } })) {
        if (b.held) cue('gun-held')
        else { hurt(b); cue('gun-far', { distance: hypot(m.u.x - car.x, m.u.z - car.z) }) }
      }
    // Asked to a dance-off: say so once a minute; started when both have asked.
    const d = readDance(m.u)
    if (me && d.invite === me && !dance && (Date.now() - (askedBy.get(m.id) ?? 0)) > 60000) {
      askedBy.set(m.id, Date.now())
      say('A driver wants a dance-off. Press 0 near them to accept', 5)
    }
    if (me && !dance) { const s = invites.see(m.id, m.u, me); if (s?.start) start(m.id, s.seed) }
  }
  online.on(onMessage)
  function nearest() {
    let best = null
    for (const o of others.list()) {
      const d = car ? hypot(o.x - car.x, o.z - car.z) : Infinity
      if (d < INVITE_REACH && (!best || d < best.d)) best = { ...o, d }
    }
    return best
  }
  // A dance-off with another player: the same chart from the shared seed; each game sends its score as it
  // goes (dscore), and the higher one at the end wins. The car is not held: the world goes on online.
  // Both games end the chart at about the same moment (they started within a round trip); the panel waits
  // a few seconds for the other's last steps and scores against them (danceUI versus). The final score
  // keeps going out for SCORE_FOR seconds, so the other game reads it however long its panel stays open.
  function start(peer, seed) {
    const off = createDanceOff({ seed, skill: 0 })
    const ends = Date.now() + (off.end + SCORE_FOR) * 1000
    dance = { peer, off, ends }
    askedBy.delete(peer)
    cue('dance-start')
    panel = openDanceOff({
      root, off, title: 'Dance-off', rival: 'the other driver', event: cue,
      versus: () => readDance(states.get(peer)).dscore ?? 0,
      onDone: (r) => {
        panel = null
        say(r ? `Dance-off: ${r.score} to ${r.rival}. ${r.won ? 'You win' : r.draw ? 'A draw' : 'They win'}` : 'You walked off the floor', 5)
        if (!r) dance = null
      },
    })
  }
  return {
    get online() { return active() },
    get count() { return others.count },
    get marks() { return others.list().filter((o) => o.age < 3000).map((o) => ({ x: o.x, z: o.z, colour: o.pvp ? '#ff5d5d' : '#9fe8ff' })) },
    frame(dt, { car: c, night = 0, clock = 0, ground = null } = {}) {
      car = c
      others.frame({ dt, night, clock, ground, from: c })
      // A jump since the last frame (the reset key, a tow, a drive's start): the referees are told.
      if (active()) {
        if (c && was && hypot(c.x - was.x, c.z - was.z) > JUMP) jumped = true
        if (c) was = { x: c.x, z: c.z }
      } else {
        was = null
        jumped = false
      }
      if (dance && !panel && Date.now() > dance.ends) dance = null
      if (!c || !active() || (sendIn -= dt) > 0) return
      sendIn = SEND_EVERY
      const score = dance ? dance.off.score : null
      // While dancing, keep naming the partner: the other game may not have seen the invite yet.
      const st = stateOf(c, build(), { emote, invite: dance ? dance.peer : invites.to, ...(score !== null ? { dscore: score } : {}) }, { pvp, shots })
      if (jumped) { st.recover = true; jumped = false }
      online.send(st)
      shots = []
    },
    key(e) {
      if (e.code === 'KeyU' && typeof online.toggle === 'function') {
        const on = active()
        online.toggle()
        if (on) { forget(); say('Offline: just you on the streets', 3) }
        return true
      }
      if (!active()) return false
      if (KEYS[e.code]) {
        emote = emote === KEYS[e.code] ? 'none' : KEYS[e.code]
        say(emote === 'none' ? 'Car dance off' : 'Car dance: ' + emote, 2)
        return true
      }
      if (e.code === 'Digit9') {
        pvp = !pvp
        say(pvp ? 'Fair game on: players who also switched it on can shoot your car, and you theirs' : 'Fair game off', 4)
        return true
      }
      if (e.code === 'Digit0') {
        if (dance) { say('Already in a dance-off', 2); return true }
        // Whoever asked us most recently and is still around, else the nearest driver.
        const list = others.list().filter((x) => x.age < 3000)
        const asker = [...askedBy].filter(([, at]) => Date.now() - at < 60000).sort((a, b) => b[1] - a[1]).map(([id]) => list.find((x) => x.id === id)).find(Boolean)
        const o = asker ?? nearest()
        if (!o) { say('No driver close enough for a dance-off', 3); return true }
        invites.invite(o.id)
        say('Dance-off asked. They press 0 near you to accept', 4)
        return true
      }
      return false
    },
    targets() {
      const out = []
      for (const o of others.list()) {
        const u = states.get(o.id)
        if (!u || o.age > 1500 || !fairGame({ pvp }, u)) continue
        out.push({ id: 'peer:' + o.id, x: o.x, z: o.z, h: u.h ?? 0, length: 4.4, width: 1.85, kind: 'player', player: true })
      }
      return out
    },
    shot(aimed) { if (active() && pvp && Number.isFinite(aimed) && shots.length < SHOTS) shots.push(aimed) },
    pose: (clock) => (!active() || emote === 'none' ? null : emotePose(emote, clock)),
    dispose() { panel?.close(); panel = null; online.off(onMessage); others.dispose() },
  }
}

export { EMOTES }
