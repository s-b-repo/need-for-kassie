// Living Gauteng World Event Director feature (worldevents.js rules -> open-world hooks).
// Ready for Wave-3 registration in featureList.js as ['worldevents', createWorldEventsLife].
// Never touches localStorage (zero new need-for-kassie:* keys), respects spotlight mutual
// exclusion, renders lightweight Tab Map + Radar overlays (zero shadowBlur), and hooks into
// signals.hold(), traffic.stops, weather, mains, and Radio Gogga bulletins.
import { createEventDirector, REGIONAL_EVENTS } from './worldevents.js'
import { hold as holdSignal, release as releaseSignals } from './signals.js'

const { sin, cos, hypot, abs, min, max, PI } = Math
const PILEUP_STOP_ID = 'we-pileup'

export function createWorldEventsLife(h) {
  if (h.mission) return null
  const { car, city, traffic, el } = h
  const director = createEventDirector({ random: h.random })
  let heldNodes = []
  let waveSurfSec = 0, convoySec = 0, pileClearSec = 0
  let mpUnsub = null
  const pileStop = { id: PILEUP_STOP_ID, x: 0, y: 0, z: 0, radius: 14, slow: 4.5, kind: 'pile-up' }
  let pileStopActive = false

  function clearPileStop() {
    if (!pileStopActive || !traffic?.stops) return
    for (let i = traffic.stops.length - 1; i >= 0; i--) {
      if (traffic.stops[i]?.id === PILEUP_STOP_ID) traffic.stops.splice(i, 1)
    }
    pileStopActive = false
  }

  function clearHeldSignals() {
    if (!heldNodes.length) return
    releaseSignals(Infinity)
    heldNodes = []
  }

  function broadcastBulletin(ev) {
    const text = ev.bulletin
    if (!text) return
    h.cue?.('radio-bulletin', { kind: ev.kind, text })
    h.features?.get?.('boombox')?.announce?.(text)
    h.say?.(text, 6)
    h.showCallout?.(ev.name.toUpperCase(), ev.where, ev.kind === 'vip-corridor' ? 'blue' : ev.kind === 'storm-front' ? 'mint' : 'gold', 2.4)
  }

  // Pick a live arterial corridor or road site ahead of the player for each regional event kind.
  function locate(kind) {
    const fwdX = sin(car.h), fwdZ = -cos(car.h)
    const dist = kind === 'storm-front' ? 520 : 280 + h.random() * 180
    const tx = car.x + fwdX * dist, tz = car.z + fwdZ * dist
    const road = city?.nearestRoad?.(tx, tz, 240, (e) => !e.dead && e.kind <= 4 && e.len > 40)
    const x = road?.x ?? tx, z = road?.z ?? tz, heading = road?.h ?? car.h
    const suburb = h.mains?.suburbAt?.(x, z) || h.suburbAt?.(x, z)?.[0] || ''
    const where = road?.e?.name ? (suburb ? `${road.e.name} (${suburb})` : road.e.name) : (suburb || 'Gauteng ring')

    if (kind === 'vip-corridor') {
      const nodes = []
      for (const n of city?.nodes?.values?.() ?? []) {
        if (!n.signal || n.edges.length < 3) continue
        const dx = n.x - car.x, dz = n.z - car.z, d = hypot(dx, dz)
        if (d < 60 || d > 580) continue
        const along = dx * fwdX + dz * fwdZ
        const side = abs(dx * -fwdZ + dz * fwdX)
        if (along > 30 && side < 140) nodes.push({ node: n, along })
      }
      nodes.sort((a, b) => a.along - b.along)
      const picked = nodes.slice(0, 6).map((o) => o.node)
      return { x, z, heading, where, nodes: picked }
    }
    if (kind === 'storm-front') {
      // Sweeps NW -> SE across the car at ~11 m/s.
      return { x: car.x - 420, z: car.z - 420, heading: 2.35, where, vx: 7.5, vz: 7.5 }
    }
    if (kind === 'sunday-convoy') {
      return { x, z, heading, where, vx: sin(heading) * 14, vz: -cos(heading) * 14 }
    }
    return { x, z, heading, where }
  }

  function applyStart(ev) {
    waveSurfSec = convoySec = pileClearSec = 0
    if (ev.kind === 'pile-up' && traffic?.stops) {
      clearPileStop()
      pileStop.x = ev.x; pileStop.y = h.ground?.(ev.x, ev.z) ?? 0; pileStop.z = ev.z
      traffic.stops.push(pileStop)
      pileStopActive = true
    } else if (ev.kind === 'vip-corridor' && ev.nodes?.length) {
      clearHeldSignals()
      const until = (traffic?.time ?? 0) + ev.duration
      for (const n of ev.nodes) {
        holdSignal(n, ev.heading, until)
        heldNodes.push(n)
      }
    } else if (ev.kind === 'stage-surge' && h.controls?.loadShed === 'auto' && h.mains) {
      const b = h.blockAt?.(ev.x, ev.z) ?? 0
      if (!h.mains.off(b)) {
        h.mains.cut(b, 1)
        h.syncGrid?.()
      }
    }
    broadcastBulletin(ev)
  }

  function applyEnd(ev) {
    if (ev?.kind === 'pile-up') clearPileStop()
    if (ev?.kind === 'vip-corridor') clearHeldSignals()
    h.spotlight?.give?.('worldevents')
  }

  function reward(r) {
    if (!r) return
    h.pay?.(r.cash, r.label)
    h.hustleOnly?.('world-event', { points: r.hustle })
    h.showCallout?.(r.label.toUpperCase(), `+${h.money ? h.money(r.cash) : 'R' + r.cash} · +${r.hustle} Hustle`, 'gold', 2.2)
  }

  // Subscribe to multiplayer mesh regional events when available.
  if (typeof h.onWorldEvent === 'function') {
    mpUnsub = h.onWorldEvent('regional-event', (payload) => {
      if (director.active || !payload?.kind || !REGIONAL_EVENTS[payload.kind]) return
      const res = director.trigger(payload.kind, { x: payload.x, z: payload.z, heading: payload.heading, where: payload.where })
      if (res?.event) applyStart(res.event)
    })
  }

  function trigger(kind) {
    if (director.active) {
      const ended = director.cancel('replaced')
      if (ended) applyEnd(ended.event)
    }
    const site = locate(kind)
    const res = director.trigger(kind, site)
    if (!res?.event) return null
    applyStart(res.event)
    h.emitWorldEvent?.({ type: 'regional-event', kind: res.event.kind, x: res.event.x, z: res.event.z, heading: res.event.heading, where: res.event.where })
    return res.event
  }

  return {
    director,
    trigger,
    get active() { return director.active },
    frame(dt) {
      if (!(dt > 0)) return
      const d = h.calendar?.date ?? new Date()
      const news = director.frame(dt, {
        weekday: d.getDay(),
        hour: h.hour ?? 14,
        month: d.getMonth(),
        stage: h.mains?.stage ?? 0,
        loadShedAuto: h.controls?.loadShed === 'auto',
        hold: !!h.job || !!h.travelling || !!h.bust,
        racing: !!h.racing?.(),
        mission: !!h.mission,
        bust: !!h.bust,
        canStart: h.spotlight ? h.spotlight.free : true,
        locate,
      })
      for (const n of news) {
        if (n.type === 'start') {
          h.spotlight?.take?.('worldevents', n.event.duration)
          applyStart(n.event)
          h.emitWorldEvent?.({ type: 'regional-event', kind: n.event.kind, x: n.event.x, z: n.event.z, heading: n.event.heading, where: n.event.where })
        } else if (n.type === 'end') {
          applyEnd(n.event)
        }
      }
      const ev = director.active
      if (!ev) return
      const dist = hypot(car.x - ev.x, car.z - ev.z)
      if (ev.kind === 'vip-corridor') {
        releaseSignals(traffic?.time ?? 0)
        // Surfing the green-wave corridor at speed awards bonus!
        const nearNode = ev.nodes?.some((n) => hypot(car.x - n.x, car.z - n.z) < 95) || dist < 120
        if (nearNode && (car.speed ?? 0) >= 18 && !ev.rewarded) {
          waveSurfSec += dt
          if (waveSurfSec >= 4.5) reward(director.complete({ label: 'GREEN WAVE SURF' }))
        }
      } else if (ev.kind === 'pile-up') {
        // Navigating cleanly past the pile-up at cautious speed earns traffic karma & hustle.
        if (dist < 42 && (car.speed ?? 0) > 1 && (car.speed ?? 0) <= 13 && !ev.rewarded) {
          pileClearSec += dt
          if (pileClearSec >= 2.5) reward(director.complete({ label: 'PILE-UP BYPASS' }))
        }
      } else if (ev.kind === 'sunday-convoy') {
        // Cruising or sliding alongside the vintage convoy awards convoy hoon bonus.
        if (dist < 75 && (car.speed ?? 0) >= 10 && !ev.rewarded) {
          convoySec += dt * (abs(car.slide ?? 0) > 2 ? 2.2 : 1)
          if (convoySec >= 5.5) reward(director.complete({ label: 'CONVOY HOON' }))
        }
      } else if (ev.kind === 'storm-front') {
        // Moving squall front pushes temporary outflow brew & gusts while overhead.
        if (dist < ev.radius && h.weather && !h.skyHeld) {
          const k = max(0, 1 - dist / ev.radius)
          h.weather.brew = max(h.weather.brew ?? 0, k * 0.85)
          h.weather.gustX = (h.weather.gustX ?? 0) + ev.vx * 0.4 * k
          h.weather.gustZ = (h.weather.gustZ ?? 0) + ev.vz * 0.4 * k
        }
        if (dist < ev.radius * 0.65 && (car.speed ?? 0) >= 15 && !ev.rewarded) {
          reward(director.complete({ label: 'STORM RIDER' }))
        }
      } else if (ev.kind === 'stage-surge') {
        if (dist < 140 && (car.speed ?? 0) >= 16 && !ev.rewarded) {
          reward(director.complete({ label: 'BEAT THE BLACKOUT' }))
        }
      }
    },
    marks() {
      const ev = director.active
      if (!ev) return []
      return [{ x: ev.x, z: ev.z, colour: ev.colour, r: 6.5, edge: true, label: ev.name }]
    },
    radar(g, { scale, reach } = {}) {
      const ev = director.active
      if (!ev || !g) return
      const dx = ev.x - car.x, dz = ev.z - car.z
      if (hypot(dx, dz) > (reach ?? 340) + ev.radius) return
      g.save()
      g.strokeStyle = ev.colour
      g.lineWidth = 1.8 / (scale || 0.4)
      if (ev.kind === 'storm-front') {
        // Squall line band sweeping across the radar.
        const px = -sin(ev.heading) * ev.radius * 0.7, pz = cos(ev.heading) * ev.radius * 0.7
        g.beginPath()
        g.moveTo(ev.x - px, ev.z - pz)
        g.lineTo(ev.x + px, ev.z + pz)
        g.stroke()
      } else if (ev.kind === 'vip-corridor' && ev.nodes?.length > 1) {
        g.beginPath()
        ev.nodes.forEach((n, idx) => (idx ? g.lineTo(n.x, n.z) : g.moveTo(n.x, n.z)))
        g.stroke()
      } else {
        g.beginPath()
        g.arc(ev.x, ev.z, min(ev.radius, 90), 0, PI * 2)
        g.stroke()
      }
      g.restore()
    },
    map(g, { X, Y } = {}) {
      const ev = director.active
      if (!ev || !g || typeof X !== 'function' || typeof Y !== 'function') return
      const px = X(ev.x), py = Y(-ev.z)
      g.save()
      g.strokeStyle = ev.colour
      g.lineWidth = 2.5
      g.beginPath()
      g.arc(px, py, 14, 0, PI * 2)
      g.stroke()
      if (ev.kind === 'vip-corridor' && ev.nodes?.length > 1) {
        g.beginPath()
        ev.nodes.forEach((n, idx) => (idx ? g.lineTo(X(n.x), Y(-n.z)) : g.moveTo(X(n.x), Y(-n.z))))
        g.stroke()
      }
      g.fillStyle = 'rgba(6,12,22,0.88)'
      g.fillRect(px + 16, py - 10, 152, 18)
      g.fillStyle = ev.colour
      g.font = '700 10px Space, sans-serif'
      g.fillText(ev.name, px + 21, py + 2)
      g.restore()
    },
    papers: () => [{
      tab: 'City Feed',
      at: 35,
      body() {
        const ev = director.active
        const out = [el('h3', 'rw-sec', 'Live Gauteng World Events')]
        if (ev) {
          out.push(el('p', '', `${ev.name} — ${ev.where} (${Math.ceil(max(0, ev.duration - ev.elapsed))}s remaining). ${ev.bulletin}`))
        } else {
          out.push(el('p', '', `Roads are calm across the ring. Next regional bulletin in ~${Math.ceil(director.cooldown / 60)} min.`))
        }
        if (director.history.length) {
          out.push(el('h3', 'rw-sec', 'Recent Bulletins'))
          for (const item of director.history.slice(-5).reverse()) {
            out.push(el('p', '', `${REGIONAL_EVENTS[item.kind]?.name ?? item.kind} · ${item.where}${item.rewarded ? ' · Completed' : ''}`))
          }
        }
        return out
      },
    }],
    dispose() {
      clearPileStop()
      clearHeldSignals()
      if (typeof mpUnsub === 'function') mpUnsub()
      h.spotlight?.give?.('worldevents')
    },
  }
}
