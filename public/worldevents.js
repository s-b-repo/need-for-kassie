// The world interactivity side of the online mesh (net/bridge.mjs): this page hears the
// world-level messages for its map and routes them.
//
//   import { createWorldEvents } from './worldevents.js'
//   const worldEvents = createWorldEvents({ online, events, onStart })
//     online  game.js's online hook { send, on, off, ... }: the listener receives every mesh-*
//            message (the same funnel as netplay.js)
//     events  map of event type -> handler; unknown event types are ignored. At least one handler.
//     onStart called once with the world's shared start pose { x, z }
//   worldEvents.dispose()  remove the listener (world.js, when free roam is left)
//
// mesh-world carries the map stamp (this machine's, the third ':'-part of the bridge's compat)
// and the world's shared start. mesh-world-event is broadcast to every member of the sender's
// world; it is handled only when its map matches ours (map hashes gate the event). mesh-start is
// the create-time notice, to the creator, and also carries the start.
// The event payload is the sender's own object; the handler gets (event, ctx) with
// ctx = { map, from, event }.
export const DEFAULT_EVENTS = {
  // At least one handler ships with the module: a world event the local copy only records.
  note: () => {}
}

export function createWorldEvents({ online, events, onStart }) {
  const handlers = events ?? DEFAULT_EVENTS
  let ownMap = null
  let startDone = false
  const handleStart = (start) => {
    if (startDone || !start || typeof start !== 'object') return
    startDone = true
    if (typeof onStart === 'function') onStart(start)
  }
  const onMessage = (m) => {
    if (!m || typeof m !== 'object') return
    if (m.type === 'mesh-world') {
      if (typeof m.map === 'string') ownMap = m.map
      if (m.start) handleStart(m.start)
      return
    }
    if (m.type === 'mesh-start') {
      if (m.start) handleStart(m.start)
      return
    }
    if (m.type !== 'mesh-world-event') return
    if (ownMap === null || m.map !== ownMap) return
    const ev = m.event
    if (!ev || typeof ev !== 'object' || typeof ev.type !== 'string' || !ev.type) return
    const handler = handlers[ev.type]
    if (typeof handler !== 'function') return
    handler(ev, { map: m.map, from: m.from, event: ev })
  }
  if (online && typeof online.on === 'function') online.on(onMessage)
  return { dispose: () => { if (online && typeof online.off === 'function') online.off(onMessage) } }
}

// ---- Living Gauteng Event Director (pure rules, zero DOM / Three.js) --------------------------
// Fires one regional world event every 8 to 12 minutes of free roam, never interrupting active
// spotlight jobs, and exposes radar/map/Radio Gogga bulletin hooks for worldeventslife.js.

export const EVENT_INTERVAL = [480, 720] // 8 to 12 minutes between regional events

export const REGIONAL_EVENTS = {
  'pile-up': {
    id: 'pile-up',
    name: 'Highway Pile-Up',
    colour: '#ff6b35',
    duration: 150,
    radius: 65,
    rewardCash: 450,
    rewardHustle: 350,
    bulletin: (where) => `Radio Gogga Traffic: Multi-car rubberneck pile-up on ${where}. Left lanes blocked — slow down or take the bypass.`,
  },
  'vip-corridor': {
    id: 'vip-corridor',
    name: 'VIP Blue-Light Green Wave',
    colour: '#3898ff',
    duration: 120,
    radius: 90,
    rewardCash: 900,
    rewardHustle: 600,
    bulletin: (where) => `Radio Gogga Alert: Blue-light escort holding green robots along ${where}. Surf the green wave if you dare!`,
  },
  'stage-surge': {
    id: 'stage-surge',
    name: 'Stage Escalation Surge',
    colour: '#ffb02e',
    duration: 135,
    radius: 180,
    rewardCash: 500,
    rewardHustle: 300,
    bulletin: (where) => `Radio Gogga Power Desk: Emergency stage jump hitting ${where} — traffic scrambling home before the next cut!`,
  },
  'sunday-convoy': {
    id: 'sunday-convoy',
    name: 'Vintage & Spinning Convoy',
    colour: '#c45bff',
    duration: 165,
    radius: 110,
    rewardCash: 750,
    rewardHustle: 550,
    bulletin: (where) => `Radio Gogga Street: Classics and spinning crew rolling through ${where}. Pull alongside and throw a slide!`,
  },
  'storm-front': {
    id: 'storm-front',
    name: 'Heavy Storm Front Sweep',
    colour: '#4dd2ff',
    duration: 140,
    radius: 260,
    rewardCash: 400,
    rewardHustle: 300,
    bulletin: (where) => `Radio Gogga Weather: Fast Highveld squall line sweeping over ${where} — gusts and downpour moving across the radar.`,
  },
}

export const REGIONAL_EVENT_IDS = Object.keys(REGIONAL_EVENTS)

export function eventBulletin(ev) {
  const def = REGIONAL_EVENTS[ev?.kind]
  if (!def) return ''
  return def.bulletin(ev.where || 'the Gauteng ring')
}

export function pickRegionalKind(ctx = {}, random = Math.random) {
  const { weekday = 3, hour = 14, month = 6, stage = 2, loadShedAuto = true, lastKind = null } = ctx
  const isSummer = month === 11 || month <= 2
  const isWeekend = weekday === 0 || weekday === 6
  const weights = {
    'pile-up': 1.25 + (hour >= 7 && hour <= 19 ? 0.5 : 0),
    'vip-corridor': 1.1 + (!isWeekend && hour >= 8 && hour <= 18 ? 0.6 : 0),
    'stage-surge': loadShedAuto && stage < 6 ? 1.15 + (hour >= 16 && hour <= 21 ? 0.55 : 0) : 0.15,
    'sunday-convoy': (weekday === 0 ? 2.6 : weekday === 6 ? 1.5 : 0.55) * (hour >= 10 && hour <= 20 ? 1.3 : 0.4),
    'storm-front': isSummer ? (hour >= 13 && hour <= 20 ? 1.9 : 1.0) : 0.35,
  }
  if (lastKind && weights[lastKind]) weights[lastKind] *= 0.2
  let total = 0
  for (const k of REGIONAL_EVENT_IDS) total += weights[k]
  let r = random() * total
  for (const k of REGIONAL_EVENT_IDS) if ((r -= weights[k]) <= 0) return k
  return REGIONAL_EVENT_IDS[0]
}

export function createEventDirector({ random = Math.random, interval = EVENT_INTERVAL } = {}) {
  const between = ([a, b]) => a + (b - a) * random()
  let active = null, cooldown = between(interval) * 0.5, lastKind = null, serial = 0
  const history = []

  function startEvent(kind, ctx = {}) {
    const def = REGIONAL_EVENTS[kind]
    if (!def) return null
    const ev = {
      id: 'we-' + ++serial,
      kind,
      name: def.name,
      colour: def.colour,
      where: ctx.where || 'Johannesburg arterial',
      x: ctx.x ?? 0,
      z: ctx.z ?? 0,
      heading: ctx.heading ?? 0,
      radius: ctx.radius ?? def.radius,
      elapsed: 0,
      duration: ctx.duration ?? def.duration,
      progress: 0,
      rewarded: false,
      rewardCash: def.rewardCash,
      rewardHustle: def.rewardHustle,
      nodes: ctx.nodes ?? [],
      vx: ctx.vx ?? 0,
      vz: ctx.vz ?? 0,
    }
    ev.bulletin = eventBulletin(ev)
    active = ev
    lastKind = kind
    return ev
  }

  function trigger(kind, ctx = {}) {
    const k = REGIONAL_EVENTS[kind] ? kind : pickRegionalKind({ ...ctx, lastKind }, random)
    const ev = startEvent(k, ctx)
    if (!ev) return null
    return { type: 'start', event: ev, bulletin: ev.bulletin }
  }

  function cancel(reason = 'cancelled') {
    if (!active) return null
    const ended = active
    active = null
    cooldown = between(interval)
    history.push({ id: ended.id, kind: ended.kind, where: ended.where, rewarded: ended.rewarded, reason })
    if (history.length > 20) history.shift()
    return { type: 'end', event: ended, reason }
  }

  function complete(extra = {}) {
    if (!active || active.rewarded) return null
    active.rewarded = true
    const ev = active
    return {
      type: 'reward',
      event: ev,
      cash: extra.cash ?? ev.rewardCash,
      hustle: extra.hustle ?? ev.rewardHustle,
      label: extra.label ?? ev.name,
    }
  }

  function frame(dt, ctx = {}) {
    const news = []
    if (!(dt > 0)) return news
    if (active) {
      active.elapsed += dt
      active.progress = Math.min(1, active.elapsed / Math.max(1, active.duration))
      // Moving events (storm-front, sunday-convoy) advance smoothly across the map.
      if (active.vx || active.vz) {
        active.x += active.vx * dt
        active.z += active.vz * dt
      }
      if (active.elapsed >= active.duration) {
        const end = cancel('expired')
        if (end) news.push(end)
      }
      return news
    }
    if (ctx.hold || ctx.racing || ctx.mission || ctx.bust) return news
    cooldown -= dt
    if (cooldown <= 0 && (ctx.canStart ?? true)) {
      const kind = pickRegionalKind({ ...ctx, lastKind }, random)
      const site = typeof ctx.locate === 'function' ? ctx.locate(kind) : null
      if (!site) {
        cooldown = 25
        return news
      }
      const ev = startEvent(kind, site)
      if (ev) news.push({ type: 'start', event: ev, bulletin: ev.bulletin })
    }
    return news
  }

  return {
    frame,
    trigger,
    cancel,
    complete,
    get active() { return active },
    get cooldown() { return cooldown },
    set cooldown(v) { cooldown = Math.max(0, Number(v) || 0) },
    get history() { return history },
  }
}
