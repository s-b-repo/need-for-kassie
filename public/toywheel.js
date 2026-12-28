// Pure state & catalog for the In-World 8-Slice Quick-Action Toy Wheel and solo car showoffs.
// Zero DOM or Three.js dependencies so Node tests verify every slice, radial angle pick,
// solo car dance auto-cancel, hazard/brights state, and nearest-fun GPS picker directly.
//
// Phase 2B world.js wires:
//   - Backquote (`) hold/tap toggles #rw-toys radial wheel
//   - trigger(id, { triggerBrights, triggerFlamePurge, triggerSoloDance, toggleHazards,
//                   cycleNeon, toggleLights, openPhoto, gpsNearestFun })

import { emotePose, EMOTES } from './dance.js'

const { abs, atan2, hypot, max, min, round, PI } = Math
const finite = (x, fb = 0) => (Number.isFinite(x) ? x : fb)

export const SOLO_DANCES = EMOTES // ['none', 'hop', 'sway', 'lights', 'rev']
export const SOLO_DANCE_LABELS = {
  none: 'Off',
  hop: 'Hop',
  sway: 'Sway',
  lights: 'Light Show',
  rev: 'Rev Bounce',
}
export const SOLO_DANCE_MAX_SPEED = 4.5 // m/s (~16 km/h): driving off cancels solo bounce cleanly

export const TOY_SLICES = [
  { id: 'brights', key: '1', label: 'Flash Brights', short: 'Brights', hint: ']', tone: 'gold', desc: 'Double high-beam flash · clears fast lane & dares racers' },
  { id: 'revpop', key: '2', label: 'Rev & Flame Pop', short: 'Flame Pop', hint: ',', tone: 'fire', desc: 'Exhaust flame pop & turbo flutter showoff' },
  { id: 'dance', key: '3', label: 'Car Dance', short: 'Dance', hint: '5–8', tone: 'purple', desc: 'Hop · Sway · Light Show · Rev Bounce (works solo!)' },
  { id: 'hazards', key: '4', label: 'Hazards', short: 'Hazards', hint: ';', tone: 'gold', desc: 'Toggle 4-way hazard flashers' },
  { id: 'neon', key: '5', label: 'Cycle Neon', short: 'Neon', hint: 'F3', tone: 'mint', desc: 'Solid · Pulse · Breathe · Rainbow · Split' },
  { id: 'lights', key: '6', label: 'Lights On/Off', short: 'Stealth', hint: 'F3', tone: 'blue', desc: 'Toggle headlamps & underglow stealth' },
  { id: 'photo', key: '7', label: 'Photo Mode', short: 'Photo', hint: 'V', tone: 'mint', desc: 'Freeze the street & pose your car' },
  { id: 'nearest', key: '8', label: 'GPS: Nearest Fun', short: 'Near Fun', hint: 'GPS', tone: 'blue', desc: 'Route to closest Blitz, Stash, Strip, Racer, or Workshop' },
]

// Convert pointer offset (dx right, dy down) from wheel center into slice index 0..7 (top = 0, clockwise).
export function sliceFromVector(dx, dy, deadzone = 24) {
  const r = hypot(finite(dx, 0), finite(dy, 0))
  if (r < deadzone) return -1
  // Angle 0 at 12 o'clock (dx = 0, dy = -1), growing clockwise.
  const ang = (atan2(dx, -dy) + 2 * PI) % (2 * PI)
  const step = (2 * PI) / TOY_SLICES.length
  return Math.floor(((ang + step / 2) % (2 * PI)) / step) % TOY_SLICES.length
}

const fmtDist = (m) => (m >= 1000 ? (m / 1000).toFixed(1) + ' km' : round(m) + ' m')

// Pick the best nearby free-roam fun destination for the "GPS: Nearest Fun" wheel slice.
export function pickNearestFun(car, sources = {}) {
  if (!car || !Number.isFinite(car.x) || !Number.isFinite(car.z)) return null
  const distOf = (p) => (p && Number.isFinite(p.x) && Number.isFinite(p.z) ? hypot(p.x - car.x, p.z - car.z) : Infinity)

  const candidates = []
  const add = (kind, priority, item, name, note, maxDist = Infinity) => {
    if (!item) return
    const dist = distOf(item)
    if (!Number.isFinite(dist) || dist > maxDist) return
    candidates.push({ kind, priority, name: name || item.name || kind, note: note || '', x: item.x, z: item.z, dist: round(dist), distText: fmtDist(dist) })
  }

  // Active timed free-roam beacons take top priority when in reasonable reach.
  if (sources.blitz) add('blitz', 1, sources.blitz, `Speed Blitz (${round(sources.blitz.targetKmh || 120)} km/h)`, 'Blast through above target speed', 1600)
  if (sources.drop) add('drop', 2, sources.drop, 'Stash Drop', 'Cash + boost refill beacon', 1600)

  // Roaming Street Ladder racer nearby.
  if (sources.racer) add('racer', 3, sources.racer, sources.racer.name || 'Street Racer', 'Pull alongside & hoot (2) or flash (])', 1200)

  // Closest un-3-starred drift/speed strip.
  if (Array.isArray(sources.strips) && sources.strips.length) {
    let best = null, bd = Infinity
    for (const st of sources.strips) {
      if ((st.stars ?? 0) >= 3) continue
      const d = distOf(st)
      if (d < bd) { bd = d; best = st }
    }
    if (best) add('strip', 4, best, best.name || 'Drift / Speed Strip', best.kind === 'drift' ? 'Drift strip' : 'Speed strip', 4500)
  }

  // Closest Kasi Spin Pitch.
  if (Array.isArray(sources.spinPitches) && sources.spinPitches.length) {
    let best = null, bd = Infinity
    for (const sp of sources.spinPitches) {
      const d = distOf(sp)
      if (d < bd) { bd = d; best = sp }
    }
    if (best) add('spin', 5, best, best.name || 'Spin Pitch', 'Gusheshe donuts & crowd hype', 4000)
  }

  // Fallback: nearest workshop.
  if (sources.workshop) add('workshop', 6, sources.workshop, sources.workshop.name || 'Workshop', 'Repairs & tuning bench', Infinity)

  if (!candidates.length) return null
  candidates.sort((a, b) => a.priority - b.priority || a.dist - b.dist)
  return candidates[0]
}

export function createToyWheel() {
  let open = false
  let hovered = -1
  let soloDance = 'none'
  let hazardsOn = false
  let brightsLeft = 0
  let revRockLeft = 0

  function setOpen(flag) {
    open = !!flag
    if (!open) hovered = -1
    return open
  }

  function setSoloDance(modeOrIdx) {
    let next = 'none'
    if (typeof modeOrIdx === 'number') {
      next = SOLO_DANCES[modeOrIdx] ?? 'none'
    } else if (SOLO_DANCES.includes(modeOrIdx)) {
      next = modeOrIdx
    }
    soloDance = soloDance === next ? 'none' : next
    return soloDance
  }

  function cycleSoloDance() {
    const idx = SOLO_DANCES.indexOf(soloDance)
    soloDance = SOLO_DANCES[(idx + 1) % SOLO_DANCES.length]
    return soloDance
  }

  function trigger(sliceIdOrIdx, handlers = {}) {
    const slice = typeof sliceIdOrIdx === 'number'
      ? TOY_SLICES[sliceIdOrIdx]
      : TOY_SLICES.find((s) => s.id === sliceIdOrIdx)
    if (!slice) return { ok: false, id: '', label: '' }

    let detail = null
    if (slice.id === 'brights') {
      brightsLeft = 0.56
      detail = handlers.triggerBrights?.() ?? { flashed: true }
    } else if (slice.id === 'revpop') {
      revRockLeft = 0.42
      detail = handlers.triggerFlamePurge?.() ?? { popped: true }
    } else if (slice.id === 'dance') {
      const next = cycleSoloDance()
      detail = handlers.triggerSoloDance?.(next) ?? { dance: next }
    } else if (slice.id === 'hazards') {
      hazardsOn = !hazardsOn
      detail = handlers.toggleHazards?.(hazardsOn) ?? { hazardsOn }
    } else if (slice.id === 'neon') {
      detail = handlers.cycleNeon?.() ?? null
    } else if (slice.id === 'lights') {
      detail = handlers.toggleLights?.() ?? null
    } else if (slice.id === 'photo') {
      detail = handlers.openPhoto?.() ?? null
    } else if (slice.id === 'nearest') {
      detail = handlers.gpsNearestFun?.() ?? null
    }

    open = false
    hovered = -1
    return { ok: true, id: slice.id, label: slice.label, detail }
  }

  function step(dt, { speed = 0, clock = 0, online = false } = {}) {
    const t = max(0, min(0.25, finite(dt, 0)))
    if (brightsLeft > 0) brightsLeft = max(0, brightsLeft - t)
    if (revRockLeft > 0) revRockLeft = max(0, revRockLeft - t)

    let cancelled = false
    if (!online && soloDance !== 'none' && abs(finite(speed, 0)) > SOLO_DANCE_MAX_SPEED) {
      soloDance = 'none'
      cancelled = true
    }

    const pose = !online && soloDance !== 'none' ? emotePose(soloDance, finite(clock, 0)) : null
    // Deterministic double high-beam flash: ON [0..0.16s], gap [0.16..0.30s], ON [0.30..0.48s].
    const bElapsed = 0.56 - brightsLeft
    const brightsOn = brightsLeft > 0 && ((bElapsed >= 0 && bElapsed < 0.16) || (bElapsed >= 0.30 && bElapsed < 0.48))
    const revRock = revRockLeft > 0 ? (revRockLeft / 0.42) * 0.032 : 0

    return { brightsOn, hazardsOn, soloDance, pose, revRock, cancelled }
  }

  function items({ carDark = false, glowMode = 'solid', nearest = null } = {}) {
    return TOY_SLICES.map((s, idx) => {
      let badge = s.hint
      let active = false
      if (s.id === 'dance') {
        active = soloDance !== 'none'
        badge = active ? SOLO_DANCE_LABELS[soloDance] : s.hint
      } else if (s.id === 'hazards') {
        active = hazardsOn
        badge = hazardsOn ? 'ON' : s.hint
      } else if (s.id === 'lights') {
        active = !carDark
        badge = carDark ? 'OFF' : 'ON'
      } else if (s.id === 'neon') {
        badge = String(glowMode || 'solid').toUpperCase()
      } else if (s.id === 'nearest' && nearest) {
        badge = nearest.distText || 'GPS'
      }
      return { ...s, index: idx, badge, active, hovered: idx === hovered }
    })
  }

  function reset() {
    open = false
    hovered = -1
    soloDance = 'none'
    hazardsOn = false
    brightsLeft = 0
    revRockLeft = 0
  }

  return {
    openWheel: () => setOpen(true),
    closeWheel: () => setOpen(false),
    toggleWheel: () => setOpen(!open),
    hoverIndex: (idx) => { hovered = Number.isInteger(idx) && idx >= 0 && idx < TOY_SLICES.length ? idx : -1; return hovered },
    hoverVector: (dx, dy, dz) => { hovered = sliceFromVector(dx, dy, dz); return hovered },
    setSoloDance,
    cycleSoloDance,
    setHazards: (v) => { hazardsOn = !!v; return hazardsOn },
    toggleHazards: () => { hazardsOn = !hazardsOn; return hazardsOn },
    flashBrights: () => { brightsLeft = 0.56 },
    pulseRevPop: () => { revRockLeft = 0.42 },
    trigger,
    step,
    items,
    reset,
    get open() { return open },
    get hovered() { return hovered },
    get soloDance() { return soloDance },
    get hazardsOn() { return hazardsOn },
  }
}
