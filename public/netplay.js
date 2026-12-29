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
//   net.frame(dt, { car, night, clock, ground, stuck })   stuck: against a wall with the wheels turning (visions.js)
//                       car { x, y, z, h, vx, vz, air, length, width }
//   net.key(e)       true when it used the key: KeyU online on or off (game.js asks for consent the first
//                    time), Digit5-8 a car dance (again to stop), Digit9 shooting between players on or off,
//                    Digit0 a dance-off (with whoever asked, else the nearest player; both must ask)
//   online.active / online.toggle()   game.js: whether this player is in an online world now, and go online
//                    or offline without leaving free roam. Without them the hook counts as online.
//   net.targets()    other players' cars as gunplay targets ({ player: true }), only those it is fair to shoot
//   net.shot(aimed)  gunwork fired: the angle goes out with the next state, for the others to trace
//   net.moved()      the car was reset or towed: the next state says so
//   net.pose(clock)  this car's own dance (dance.js emotePose) for the host to add to its mesh
//   net.marks        [{ x, z, colour }] the other players, for the minimap
//   net.online, net.count, net.dispose()
import { createMeshCars, stateOf } from './meshcars.js'
import { EMOTES, emotePose, createInvites, createDanceOff, readDance } from './dance.js'
import { openDanceOff } from './danceUI.js'
import { fairGame, struck, SHOTS } from './gunplay.js'
import { streetName } from './taal.js'
import { createMpTransport } from './mpTransport.js'
import { createMpFx } from './mpFx.js'

export const SEND_EVERY = 0.05 // seconds: the bridge passes at most 20 states a second
export const INVITE_REACH = 40 // metres: a dance-off with a player this close
export const KEYS = { Digit5: 'hop', Digit6: 'sway', Digit7: 'lights', Digit8: 'rev' }
export const JUMP = 60 // metres in one frame: the car was reset or moved (a tow, a drive's start), say so
export const FIRE = [5, 8] // another player's traced shots: at most 5 a second, 8 at once (a pistol's pace)
export const SCORE_FOR = 20 // seconds the final dance-off score keeps going out after the chart ends
const { hypot, min } = Math

const NONE = {
  online: false, count: 0, marks: [], me: null, mapStamp: null, transport: null, fx: null,
  peers: () => [], peer: () => null, pingOf: () => null, onPeerContact: () => () => {}, onBoardClick() {},
  grace() {}, frame() {}, key: () => false, targets: () => [], shot() {}, moved() {}, pose: () => null, dispose() {},
}

// The nearest drivers, in the corner: street name (taal.js), how far, and how good the line to them is.
export const quality = (rtt, relayed = false) => (rtt == null ? 'wait' : rtt + (relayed ? 60 : 0) < 90 ? 'good' : rtt + (relayed ? 60 : 0) < 200 ? 'fair' : 'poor')
function createBoard(root, onClick = null) {
  const none = { show() {}, setClick() {}, dispose() {} }
  if (!root?.append || !globalThis.document?.createElement) return none
  const host = document.createElement('div')
  const shadow = host.attachShadow?.({ mode: 'open' })
  if (!shadow) return none
  shadow.innerHTML = `<style>
.b { position: fixed; right: 16px; top: 168px; z-index: 12; pointer-events: none; min-width: 196px; padding: 9px 12px; border-radius: 12px; background: rgba(10,14,20,.66);
  border: 1px solid rgba(255,255,255,.12); color: #e9eef5; font: 600 13px/1.6 system-ui, sans-serif; font-variant-numeric: tabular-nums }
.b.clickable { pointer-events: auto; cursor: pointer }
.b.clickable:hover { border-color: rgba(255,207,58,.55) }
.b[hidden] { display: none }
h4 { margin: 0 0 3px; font: 800 11px/1.4 system-ui, sans-serif; letter-spacing: .1em; text-transform: uppercase; color: #ffcf3a }
p { margin: 0; display: grid; grid-template-columns: 9px 1fr auto; gap: 8px; align-items: center }
i { width: 9px; height: 9px; border-radius: 50%; background: #7b8798 } .good { background: #31eac4 } .fair { background: #ffcf3a } .poor { background: #ff5d5d }
small { color: #aeb9c8; font-weight: 500 }
@media (max-width: 800px), (max-height: 520px) { .b { display: none } }
</style><div class="b" hidden></div>`
  root.append(host)
  const box = shadow.querySelector('.b')
  let clickCb = typeof onClick === 'function' ? onClick : null
  const syncClick = () => {
    box.classList?.toggle?.('clickable', !!clickCb)
    box.onclick = clickCb ? () => clickCb() : null
  }
  syncClick()
  let was = ''
  return {
    setClick(fn) { clickCb = typeof fn === 'function' ? fn : null; syncClick() },
    show(list) {
      const near = [...list].sort((a, b) => a.d - b.d).slice(0, 5)
      const rows = near.map((o) => [quality(o.rtt, o.relayed), o.name, (o.d < 1000 ? Math.round(o.d / 10) * 10 + ' m' : (o.d / 1000).toFixed(1) + ' km') + (o.rtt == null ? '' : ' · ' + o.rtt + ' ms')])
      const text = list.length + JSON.stringify(rows)
      if (text === was) return
      was = text
      box.hidden = !rows.length
      const head = document.createElement('h4')
      head.textContent = 'In the kasi · ' + (list.length + 1)
      box.replaceChildren(head, ...rows.map(([q, name, far]) => {
        const p = document.createElement('p'), i = document.createElement('i'), n = document.createElement('span'), s = document.createElement('small')
        i.className = q; n.textContent = name; s.textContent = far
        p.append(i, n, s)
        return p
      }))
    },
    dispose() { host.remove() },
  }
}

export function createNetplay({
  scene, root = globalThis.document?.body, online = null, build = () => ({}), say = () => {}, cue = () => {}, hurt = () => {},
  glass = () => 0, armour = () => 0, detail = 2, now, make, names = true, badge = null,
  smokeFx = null, audio = null, sound = () => true, onBoardClick = null, onPeerContact = null,
} = {}) {
  if (!online) return NONE
  const clockNow = now ?? (() => Date.now())
  const others = createMeshCars({ scene, detail, ...(names ? { tag: streetName } : {}), ...(badge ? { badge } : {}), ...(now ? { now } : {}), ...(make ? { build: make } : {}) })
  const invites = createInvites()
  const states = new Map() // peer id -> their last state
  const pings = new Map() // peer id -> { rtt, relayed, lan }, from the bridge's status every 3 s
  const board = createBoard(root, onBoardClick)
  const contactListeners = new Set()
  if (typeof onPeerContact === 'function') contactListeners.add(onPeerContact)
  let boardIn = 0, joinedAt = Date.now()
  let me = null, mapStamp = null, emote = 'none', pvp = false, sendIn = 0, shots = [], car = null, dance = null, askedBy = new Map(), walked = new Set(), panel = null, was = null, jumped = false
  let lastGlare = 0
  const fire = new Map() // peer -> { tokens, at }: how many of their shots may still be traced
  const active = () => online.active !== false
  const transport = createMpTransport({
    sendEvent: (ev) => active() && online.event?.(ev),
    me: () => me,
    mapStamp: () => mapStamp ?? online.mapStamp ?? null,
    now: clockNow,
  })
  const mpFx = createMpFx({
    smokeFx,
    audio,
    sound,
    now: clockNow,
    onContact: (info) => { for (const fn of contactListeners) try { fn(info) } catch {} },
    onShuntOut: (peerId, outbound) => {
      if (active() && (mapStamp ?? online.mapStamp)) {
        transport.send({ type: 'mp-shunt', ...outbound }, { to: peerId })
      }
    },
  })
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
    walked.clear()
    transport.reset()
    mpFx.reset()
    const oldPanel = panel
    panel = null
    dance = null
    oldPanel?.close?.()
    invites.cancel?.()
    me = null
    mapStamp = null
    pvp = false
    emote = 'none'
    shots = []
    was = null
    jumped = false
    sendIn = 0
    lastGlare = 0
  }
  const pingOf = (id) => pings.get(id)?.rtt ?? transport.rttOf(id) ?? null
  const enrichPeer = (o) => {
    const p = pings.get(o.id)
    const d = car && Number.isFinite(o.x) && Number.isFinite(o.z) ? hypot(o.x - car.x, o.z - car.z) : Infinity
    return {
      ...o,
      name: streetName(o.id),
      d,
      rtt: p?.rtt ?? transport.rttOf(o.id) ?? null,
      relayed: !!p?.relayed,
      lan: !!p?.lan,
      vehicle: o.build?.vehicle ?? states.get(o.id)?.build?.vehicle ?? null,
    }
  }
  const onMessage = (m) => {
    if (m?.type === 'mesh-left') { board.show([]); pings.clear(); return forget() }
    if (!active()) return
    if (m?.type === 'mesh-status') {
      if (typeof m.me === 'string') me = m.me
      if (typeof m.map === 'string') mapStamp = m.map
      pings.clear()
      for (const p of m.peers ?? []) if (p?.id) pings.set(p.id, p)
    }
    if (m?.type === 'mesh-world') {
      joinedAt = Date.now()
      if (typeof m.map === 'string') mapStamp = m.map
      mpFx.grace()
    }
    // Somebody new (not the crowd that was there when we joined), or somebody gone.
    if (m?.type === 'mesh-join' && typeof m.id === 'string' && Date.now() - joinedAt > 5000) say(streetName(m.id) + ' is in the kasi', 3)
    if (m?.type === 'mesh-leave' && states.has(m.id)) say(streetName(m.id) + ' has gone home', 3)
    if (m?.type === 'mesh-kicked' && typeof m.id === 'string') say(streetName(m.id) + ' was removed for cheating', 4)
    others.message(m)
    if (m?.type === 'mesh-world' && typeof m.me === 'string') me = m.me
    if (m?.type === 'mesh-leave' || m?.type === 'mesh-kicked') {
      states.delete(m.id)
      fire.delete(m.id)
      askedBy.delete(m.id)
      transport.forget(m.id)
      mpFx.forget(m.id)
      if (dance?.peer === m.id) {
        const oldPanel = panel
        panel = null
        dance = null
        oldPanel?.close?.()
      }
      if (invites.to === m.id) invites.cancel?.()
    }
    if (m?.type === 'mesh-world-event') {
      const res = transport.receive(m)
      if (!res.duplicate && m.event && m.from && m.from !== me) {
        if (m.event.type === 'mp-horn') mpFx.onHorn(m.from, m.event, car)
        else if (m.event.type === 'mp-shunt') {
          const rem = others.list().find((o) => o.id === m.from)
          mpFx.onShunt(m.from, m.event, car, rem, { armour: armour() })
        }
      }
      return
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
    if (d.invite !== me) walked.delete(m.id)
    if (me && d.invite === me && !dance && !walked.has(m.id) && (Date.now() - (askedBy.get(m.id) ?? 0)) > 60000) {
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
    walked.delete(peer)
    cue('dance-start')
    panel = openDanceOff({
      root, off, title: 'Dance-off', rival: 'the other driver', event: cue,
      versus: () => readDance(states.get(peer)).dscore ?? 0,
      onDone: (r) => {
        panel = null
        invites.cancel()
        say(r ? `Dance-off: ${r.score} to ${r.rival}. ${r.won ? 'You win' : r.draw ? 'A draw' : 'They win'}` : 'You walked off the floor', 5)
        // Walked off: their game still names us for a while, and that is not a new invite.
        if (!r) { dance = null; walked.add(peer) }
      },
    })
  }
  return {
    get online() { return active() },
    get count() { return others.count },
    get me() { return me },
    get mapStamp() { return mapStamp },
    get glare() { return lastGlare },
    get transport() { return transport },
    get fx() { return mpFx },
    pingOf,
    peers() {
      return others.list().filter((o) => o.age < 3000).map(enrichPeer)
    },
    peer(id) {
      const o = others.list().find((x) => x.id === id)
      return o ? enrichPeer(o) : null
    },
    onPeerContact(fn) {
      if (typeof fn !== 'function') return () => {}
      contactListeners.add(fn)
      return () => contactListeners.delete(fn)
    },
    onBoardClick(fn) { board.setClick(fn) },
    grace(ms) { mpFx.grace(ms) },
    get marks() { return others.list().filter((o) => o.age < 3000).map((o) => ({ x: o.x, z: o.z, colour: o.pvp ? '#ff5d5d' : '#9fe8ff' })) },
    frame(dt, { car: c, night = 0, clock = 0, ground = null, stuck = false, fx: fxState = null, shuntCombat = null, contact = true } = {}) {
      car = c
      if (active()) transport.step()
      if ((boardIn -= dt) <= 0) {
        boardIn = 0.5
        board.show(active() && c ? others.list().filter((o) => o.age < 3000).map((o) => ({ name: streetName(o.id), d: hypot(o.x - c.x, o.z - c.z), rtt: pingOf(o.id), relayed: !!pings.get(o.id)?.relayed, pvp: o.pvp })) : [])
      }
      others.frame({ dt, night, clock, ground, from: c })
      if (active() && c) {
        const fxOut = mpFx.step(dt, { car: c, carBuild: build(), peers: others.list(), shuntCombat, armour: armour(), contact, night })
        lastGlare = fxOut.glare
      } else {
        lastGlare = 0
      }
      // A jump since the last frame (the reset key, a tow, a drive's start): the referees are told.
      if (active()) {
        if (c && was && hypot(c.x - was.x, c.z - was.z) > JUMP) { jumped = true; mpFx.grace() }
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
      const st = stateOf(c, build(), { emote: stuck ? 'rev' : emote, invite: panel && dance ? dance.peer : invites.to, ...(score !== null ? { dscore: score } : {}) }, { pvp, shots }, fxState)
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
    // The host put the car somewhere else (the reset key, a tow), however near: the referees are told.
    moved() { if (active()) { jumped = true; mpFx.grace() } },
    pose: (clock) => (!active() || emote === 'none' ? null : emotePose(emote, clock)),
    dispose() { contactListeners.clear(); transport.reset(); mpFx.reset(); board.dispose(); panel?.close(); panel = null; online.off(onMessage); others.dispose() },
  }
}

export { EMOTES }
