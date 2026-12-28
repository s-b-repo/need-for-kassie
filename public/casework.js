// Where the investigation (investigation.js) meets the open world: the phone on the HUD (phone.js), the
// undercover car that follows Sbu (cars3d.js buildCar(…, { covert })), and the rules for when he has
// made it, lost it or led it home. world.js creates one and calls three things; nothing else of the
// host is touched except through the functions it hands over.
//
//   const cases = createCasework({ scene, root, storage, say, cue, raise, burn, owns, bent, wallet, audio, sound,
//                                  enabled, taken, low, blocked, random })
//     say(text, seconds) / cue(name, detail)   the host's subtitle and soundstage event
//     raise(level, cap)  chase.raise (a warrant)        burn(id)  hideouts.js burn
//     owns(id)           reputation.js owns (the dispatcher's number)   bent  corruption.js   wallet  career.js
//     audio, sound()     the AudioContext and whether sound is on (the phone's buzz)
//     enabled()          false while a panel, a story scene or photo mode has the keys
//     taken()            true while a question on the HUD has the keys 1 to 3 (phone.js)
//     blocked(x0, z0, x1, z1)   city.blocked: a building between two points (optional)
//   cases.frame(dt, ctx)  once a frame, in free roam and jobs:
//     ctx { car: { x, y, z, h, vx, vz }, level: docket.level, marked: docket.marked, heat: chase.heat,
//           racing, story, bust, hideout: hide.frame's result, night 0..1, time, people: walkers.people }
//   cases.note(name, detail)   the docket's events (world.js filed()) and gunplay's charges
//   cases.dispatcher(key)      the dispatcher's tip-off about a tail, out of a chase (two presses: price, pay)
//   cases.text(from, text, replies, onAnswer)   a text from someone else (a job offer): shown with the
//                              investigation's, answered through onAnswer(choice id); returns its id
//   cases.close(id)            that text can no longer be answered (the offer ran out)
//   cases.tail                 the tail car now: { mesh, s, gap } or null (tests, the minimap)
//   cases.listen = (news) => bool   caselife.js sees the investigation's news first; true: it is dealt with
//   cases.phone, cases.inv, cases.dispose()
//
// The tail drives the player's own trail (the line his car has drawn), so it takes his turns: it needs no
// route and never leaves the road he used. It keeps GAP metres back along it, joins from JOIN back, and
// never closes inside CLOSEST. He has made it (inv.spotted) when it takes three of his turns within SEEN m
// of him, follows him round a U-turn, or stops close behind when he pulls over; he has lost it when it is
// LOST m back along the trail for LOST_FOR s; he has led it home when he lays low with it within HOME m.
import { createInvestigation } from './investigation.js'
import { createPhone } from './phone.js'
import { buildCar } from './cars3d.js'
import { factory } from './model.js'

const { hypot, sin, cos, atan2, abs, min, max, PI } = Math
export const JOIN = 220, CLOSEST = 22, SEEN = 150, LOST = 350, LOST_FOR = 20, HOME = 200
export const STOP_NEAR = 45, STOP_FOR = 4, TOP_SPEED = 34
const STEP = 2.5 // metres between trail points
const KEEP = 800 // metres of trail kept
const TURN = 55 * PI / 180, UTURN = 150 * PI / 180

const wrapAngle = (a) => atan2(sin(a), cos(a))
const clamp = (x, a, b) => max(a, min(b, x))

// The trail: points every STEP metres with the distance along it. at(s) interpolates position and heading.
export function createTrail() {
  const pts = []
  return {
    pts,
    get start() { return pts.length ? pts[0].s : 0 },
    get end() { return pts.length ? pts[pts.length - 1].s : 0 },
    // Adds the car's position; returns false when it jumped (a recovery or a teleport): the trail starts again.
    add(x, y, z) {
      const last = pts[pts.length - 1]
      if (!last) { pts.push({ x, y, z, s: 0 }); return true }
      const d = hypot(x - last.x, z - last.z)
      if (d > 40) { pts.length = 0; pts.push({ x, y, z, s: 0 }); return false }
      if (d >= STEP) {
        pts.push({ x, y, z, s: last.s + d })
        while (pts.length > 2 && pts[pts.length - 1].s - pts[1].s > KEEP) pts.shift()
      }
      return true
    },
    // Where the car is along the trail now: the last point's distance plus the way past it.
    here(x, z) {
      const last = pts[pts.length - 1]
      return last ? last.s + hypot(x - last.x, z - last.z) : 0
    },
    at(s) {
      if (!pts.length) return null
      if (s <= pts[0].s) return pointOn(pts[0], pts[1] ?? pts[0], 0)
      let lo = 0, hi = pts.length - 1
      if (s >= pts[hi].s) return pointOn(pts[max(0, hi - 1)], pts[hi], 1)
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (pts[m].s <= s) lo = m; else hi = m }
      const a = pts[lo], b = pts[hi]
      return pointOn(a, b, (s - a.s) / max(1e-6, b.s - a.s))
    },
    // The heading of the trail over the `span` metres ending at s.
    heading(s, span = 20) {
      const a = this.at(s - span), b = this.at(s)
      return a && b ? atan2(b.x - a.x, -(b.z - a.z)) : 0
    },
    clear() { pts.length = 0 },
  }
}
function pointOn(a, b, t) {
  const h = a === b ? 0 : atan2(b.x - a.x, -(b.z - a.z))
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t, h }
}

// A phone on vibrate: two short low buzzes.
function buzz(audio) {
  if (!audio || audio.state === 'closed') return
  try {
    const t = audio.currentTime, g = audio.createGain(), o = audio.createOscillator()
    o.type = 'square'
    o.frequency.value = 165
    g.gain.value = 0
    for (const at of [0, 0.22]) {
      g.gain.setValueAtTime(0, t + at)
      g.gain.linearRampToValueAtTime(0.035, t + at + 0.02)
      g.gain.setValueAtTime(0.035, t + at + 0.13)
      g.gain.linearRampToValueAtTime(0, t + at + 0.16)
    }
    o.connect(g).connect(audio.destination)
    o.start(t)
    o.stop(t + 0.45)
  } catch {}
}

export function createCasework({
  scene = null, root = null, storage, say = () => {}, cue = () => {}, raise = () => {}, burn = () => {},
  owns = () => false, bent = null, wallet = null, audio = null, sound = () => true, enabled = () => true, taken = () => false, spare = () => false,
  low = false, blocked = null, random = Math.random, build = buildCar,
} = {}) {
  const inv = createInvestigation(storage, { random })
  let phone = null
  const handle = (news) => { for (const n of news ?? []) act(n) }
  // Texts that are not the investigation's (job offers), kept for this run only.
  const extra = [], answers = new Map()
  let extraSeq = 0
  const inbox = () => (extra.length ? [...inv.inbox, ...extra].sort((a, b) => a.at - b.at) : inv.inbox)
  function reply(id, choice) {
    const m = extra.find((x) => x.id === id)
    if (!m) return handle(inv.reply(id, choice))
    if (m.answered || !m.replies?.some((r) => r.id === choice)) return
    m.answered = choice
    m.read = true
    answers.get(id)?.(choice)
  }
  function read(id) {
    const m = extra.find((x) => x.id === id)
    if (m) m.read = true
    else inv.read(id)
  }
  if (root && typeof document !== 'undefined')
    phone = createPhone({ root, inbox, onReply: reply, onRead: read, enabled, taken, spare })
  const trail = createTrail()
  // The tail on the road, and one leaving it (dropping back after the tail ends, or handing over).
  let tail = null, leaving = [], waiting = null, swapPending = false, ctxNow = {}
  let stopped = 0, lostFor = 0, sP = 0, lastH = null, turns = [], seen = 0, followedNow = false
  let overheardIn = 30, slowFor = 0, time = 0, call = null, level = 0

  function carFor(spec) {
    const vehicle = spec.vehicle
    const mesh = build({ ...(factory[vehicle] ?? {}), vehicle, wing: 0, glow: 0, graphics: 0 }, { detail: low ? 0 : 1, covert: spec.paint })
    mesh.name = 'undercover'
    mesh.traverse?.((m) => { if (m.isMesh) m.castShadow = !low })
    return mesh
  }
  function spawn(spec) {
    // Wait for enough trail to join from behind, out of sight.
    if (trail.end - trail.start < 120) { waiting = spec; return }
    waiting = null
    const mesh = carFor(spec)
    scene?.add(mesh)
    tail = { spec, mesh, s: max(trail.start, sP - JOIN), v: 12, gap: 60 + random() * 90, regap: 40 + random() * 30 }
    turns = []
    seen = 0
    stopped = 0
    lostFor = 0
    followedNow = false
  }
  function retire(t, now = false) {
    if (!t) return
    if (now) { scene?.remove(t.mesh); t.mesh.userData.dispose?.(); return }
    t.leaving = true
    t.age = 0
    leaving.push(t)
  }
  function act(n) {
    // Somebody else may take it from here (caselife.js: the raid, the ambush, the decoy).
    if (cases.listen?.(n)) return
    if (n.type === 'message') {
      phone?.notify(n.message)
      if (sound()) buzz(audio)
    } else if (n.type === 'tail-start') {
      swapPending = false
      retire(tail, true)
      tail = null
      spawn(n.car)
    } else if (n.type === 'tail-swap') {
      // Keep the old tail until the replacement can actually spawn on a long enough trail.
      if (trail.end - trail.start < 120) {
        waiting = n.car
        swapPending = true
        return
      }
      const old = tail
      swapPending = false
      tail = null
      spawn(n.car)
      if (old) { old.handover = true; leaving.push(old) }
    } else if (n.type === 'tail-end') {
      waiting = null
      swapPending = false
      retire(tail, n.why === 'race' || n.why === 'story' || n.why === 'bust' || !!ctxNow.story || !!ctxNow.bust)
      tail = null
    } else if (n.type === 'tail-made') {
      say('Sbu: “' + n.line + '”', 4)
    } else if (n.type === 'hideout-burnt') {
      burn(n.hideout)
      say('The car behind you saw where you went in. This hideout is burnt', 5)
    } else if (n.type === 'warrant') {
      inv.raidOver()
      raise(4, 5)
      cue('wanted-up')
      say('A warrant is out for you. The KSS Tactical team is on its way', 6)
    }
  }
  // Where a car on the trail is, placed and posed.
  function place(t, dt, night) {
    const p = trail.at(t.s)
    if (!p) return null
    const h = trail.heading(t.s, 6)
    t.x = p.x; t.z = p.z; t.h = h
    t.mesh.position.set(p.x, p.y + 0.07, p.z)
    t.mesh.rotation.set(0, -h, 0, 'YXZ')
    t.mesh.userData.update?.({ speed: t.v, steer: 0, lights: night > 0.3, time, dt })
    return p
  }
  function drive(t, dt, speed, want) {
    const go = clamp((want - t.s) * 0.45 + speed, 0, TOP_SPEED)
    t.v += clamp(go - t.v, -9 * dt, 5 * dt)
    t.v = max(0, t.v)
    t.s = min(t.s + t.v * dt, sP - CLOSEST)
    if (t.s < trail.start) t.s = trail.start
  }

  const cases = {
    inv,
    listen: null, // (news) => true when it is dealt with
    get phone() { return phone },
    get tail() { return tail && { mesh: tail.mesh, s: tail.s, gap: tail.gap, x: tail.x, z: tail.z } },
    note(name, detail) { handle(inv.note(name, detail)) },
    get inbox() { return inbox() },
    reply,
    // A text() whose answer is no longer wanted (an offer that ran out): its replies go.
    close(id, note = 'late') {
      const m = extra.find((x) => x.id === id)
      if (!m || m.answered) return
      m.answered = note
      answers.delete(id)
      phone?.refresh?.()
    },
    text(from, body, replies = null, onAnswer = null) {
      const message = { id: 'x' + ++extraSeq, from, text: body, at: Date.now(), weird: false, read: false, ...(replies ? { replies } : {}) }
      extra.push(message)
      if (extra.length > 20) { const dropped = extra.shift(); if (dropped) answers.delete(dropped.id) }
      if (onAnswer) answers.set(message.id, onAnswer)
      phone?.notify(message)
      if (sound()) buzz(audio)
      return message.id
    },
    frame(dt, ctx = {}) {
      const step = clamp(+dt || 0, 0, 0.1)
      if (!step) return
      ctxNow = ctx
      time += step
      level = ctx.level ?? 0
      const car = ctx.car
      if (!car) return
      const night = ctx.night ?? 0
      const speed = hypot(car.vx ?? 0, car.vz ?? 0)
      // The trail. A jump (a recovery, a new drive) loses any tail.
      // The cars go at once (inv.lost() would otherwise send the tail off along a trail that is gone,
      // and it would be drawn where the new trail starts: on top of his car).
      if (!trail.add(car.x, car.y ?? 0, car.z)) {
        const old = tail
        tail = null
        if (old || waiting) handle(inv.lost())
        waiting = null
        swapPending = false
        retire(old, true)
        for (const t of leaving) retire(t, true)
        leaving = []
      }
      sP = trail.here(car.x, car.z)
      const cruising = speed > 3 && !ctx.heat && !ctx.racing && !ctx.story && !ctx.bust
      handle(inv.frame(step, { docket: ctx.level ?? 0, marked: ctx.marked ?? 0, cruising, chase: (ctx.heat ?? 0) > 0, race: !!ctx.racing, story: !!ctx.story || !!ctx.bust }))
      if (waiting && (swapPending || !tail) && trail.end - trail.start >= 120) {
        const old = swapPending ? tail : null
        swapPending = false
        tail = null
        spawn(waiting)
        if (old && tail) { old.handover = true; leaving.push(old) }
      }
      // The tail: keep its gap, take his turns, and see whether he has made it.
      if (tail) {
        if ((tail.regap -= step) <= 0) { tail.gap = 60 + random() * 90; tail.regap = 40 + random() * 30 }
        drive(tail, step, speed, sP - tail.gap)
        place(tail, step, night)
        const d = hypot(tail.x - car.x, tail.z - car.z)
        const inView = d < SEEN && !(blocked && blocked(tail.x, tail.z, car.x, car.z))
        // His turns: where the trail bends sharply, noted as he makes them.
        const h = trail.heading(sP, 18)
        if (lastH !== null && sP > trail.start + 40) {
          const bend = abs(wrapAngle(h - trail.heading(sP - 30, 18)))
          const lastTurn = turns[turns.length - 1]
          if (bend > TURN && (!lastTurn || sP - lastTurn.s > 45)) turns.push({ s: sP - 15, u: bend > UTURN })
          // The bend grows as he comes round: a turn already noted becomes the U-turn it turned out to be.
          else if (lastTurn && bend > UTURN) lastTurn.u = true
        }
        lastH = h
        // Each turn counts once the tail takes it, in his sight.
        while (turns.length && turns[0].s <= tail.s) {
          const t = turns.shift()
          if (inView) seen += t.u ? 3 : 1
        }
        // Pulled over with it stopping close behind.
        stopped = speed < 1 ? stopped + step : 0
        let made = seen >= 3
        if (stopped >= STOP_FOR && inView && d < STOP_NEAR && tail.v < 2) made = true
        // Led it home.
        const lay = ctx.hideout && (ctx.hideout.laying || ctx.hideout.state === 'settling' || ctx.hideout.state === 'laying')
        if (lay && !followedNow && d < HOME) {
          followedNow = true
          handle(inv.followed({ hideout: ctx.hideout.spot?.id ?? null }))
        } else if (made) handle(inv.spotted())
        else {
          lostFor = sP - (tail?.s ?? sP) > LOST ? lostFor + step : 0
          if (lostFor >= LOST_FOR) handle(inv.lost())
        }
        // The tail is solid to the player: his car is kept out of it.
        if (tail) {
          const dx = car.x - tail.x, dz = car.z - tail.z, dd = hypot(dx, dz)
          if (dd < 2.6 && dd > 1e-3 && abs((car.y ?? 0) - (tail.mesh.position.y - 0.07)) < 2.5) { car.x = tail.x + (dx / dd) * 2.6; car.z = tail.z + (dz / dd) * 2.6 }
        }
      } else lastH = null
      // Cars leaving: dropping back out of sight, or turning off once the new one is close behind.
      for (const t of leaving) {
        t.age += step
        if (t.handover) drive(t, step, speed, sP - t.gap)
        else drive(t, step, min(speed, 8), sP - 400)
        place(t, step, night)
        const back = sP - t.s
        const handed = t.handover && (!tail || tail.s > t.s - 30)
        if (handed || back > 200 || t.age > 30) t.gone = true
      }
      leaving = leaving.filter((t) => (t.gone ? (retire(t, true), false) : true))
      // A passer-by says something when he stops near people.
      slowFor = speed < 1.5 ? slowFor + step : 0
      overheardIn -= step
      if (slowFor > 3 && overheardIn <= 0 && ctx.people && !ctx.heat) {
        let near = false
        for (const p of ctx.people) if (p.state === 'up' || p.state === undefined) if (abs(p.x - car.x) < 14 && abs(p.z - car.z) < 14) { near = true; break }
        if (near) {
          overheardIn = 90 + random() * 60
          const line = inv.overheard()
          if (line) say('Someone on the pavement: “' + line + '”', 4)
        }
      }
    },
    // The dispatcher, out of a chase: is anyone on me? First press the price, a second within 4 s pays.
    dispatcher(key = 'Q') {
      if (!owns('dispatcher')) return say('You do not have the dispatcher’s number. The black market sells it.', 3)
      if (!bent?.quote) return
      const q = bent.quote('dispatcher-tail', { level })
      if (!q?.ok) return say(q?.why ?? 'The dispatcher is not answering', 3)
      if (!call || time > call.until) {
        call = { until: time + 4 }
        return say('Dispatcher: is anyone on you? ' + money(q.price) + '. Press ' + key + ' again to pay.', 4)
      }
      call = null
      const r = bent.use('dispatcher-tail', { level, pay: (n, l) => wallet?.spend?.(n, l), tipoff: inv.tipoff() })
      if (!r?.ok) return say(r?.why === 'cash' ? 'Not enough cash: ' + money(r.price) : r?.why ?? 'No answer', 3)
      inv.glance(3)
      cue('dispatcher')
      say('Dispatcher: “' + r.line + '”', 6)
    },
    dispose() {
      waiting = null
      swapPending = false
      retire(tail, true)
      tail = null
      for (const t of leaving) retire(t, true)
      leaving = []
      phone?.dispose()
      phone = null
    },
  }
  return cases
}
const money = (n) => 'R' + Math.round(n).toLocaleString('en-ZA')
