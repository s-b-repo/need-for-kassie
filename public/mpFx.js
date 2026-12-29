// Vivid remote-car FX bitmask helpers, remote world FX (drift smoke, backfire pops, brights glare),
// spatial distance-attenuated audio (horn/whistle/backfire), and net-safe player-to-player car
// collision & shunt physics. Browser + Node unit-testable (zero DOM dependencies).
import { collide, VEHICLE_BUILT, BUILT } from './impacts.js'

const { abs, cos, hypot, max, min, random, sin } = Math
const clamp = (v, a, b) => min(b, max(a, v))

// 12-bit FX flags packed into state packet `fx` (omitted when 0 for full backward compatibility).
export const FX = Object.freeze({
  BOOST: 1,
  SURGE: 2,
  BRAKE: 4,
  DRIFT: 8,
  LIGHTS: 16,
  BRIGHTS: 32,
  HAZARD: 64,
  SIG_L: 128,
  SIG_R: 256,
  SIREN: 512,
  DARK: 1024,
  SHUNT: 2048,
})

export const GLOW_MODE_LIST = Object.freeze(['solid', 'pulse', 'breathe', 'rainbow', 'split'])

export const MAX_REMOTE_DV = 14 // m/s cap on local collision delta-V (stays strictly inside anticheat.js bounds)
export const MAX_SHUNT_DV = 12 // m/s cap on transmitted/received shunt delta-V
export const SPAWN_GRACE_MS = 3000 // ms post-join/warp ghosting so friends never spawn fused
export const CONTACT_COOLDOWN_MS = 320
export const SHUNT_EVENT_COOLDOWN_MS = 450
export const MAX_DRIFT_PEERS = 4
export const DRIFT_FX_RANGE = 140
export const BACKFIRE_FX_RANGE = 110
export const HORN_AUDIO_RANGE = 160
export const BRIGHTS_GLARE_RANGE = 85

export function packFx(s = null) {
  if (!s || typeof s !== 'object') return 0
  let bits = 0
  if (s.boost || s.fire) bits |= FX.BOOST
  if (s.surge) bits |= FX.SURGE
  if (s.brake) bits |= FX.BRAKE
  if (s.drift) bits |= FX.DRIFT
  if (s.lights) bits |= FX.LIGHTS
  if (s.brights) bits |= FX.BRIGHTS
  if (s.hazard) bits |= FX.HAZARD
  if (s.signal < 0) bits |= FX.SIG_L
  else if (s.signal > 0) bits |= FX.SIG_R
  if (s.siren || s.blue) bits |= FX.SIREN
  if (s.dark) bits |= FX.DARK
  if (s.shunt) bits |= FX.SHUNT
  return bits
}

export function unpackFx(bits = 0) {
  const b = Number.isInteger(bits) ? bits : 0
  return {
    boost: !!(b & FX.BOOST),
    surge: !!(b & FX.SURGE),
    brake: !!(b & FX.BRAKE),
    drift: !!(b & FX.DRIFT),
    lights: !!(b & FX.LIGHTS),
    brights: !!(b & FX.BRIGHTS),
    hazard: !!(b & FX.HAZARD),
    signal: (b & FX.SIG_L) ? -1 : (b & FX.SIG_R) ? 1 : 0,
    siren: !!(b & FX.SIREN),
    dark: !!(b & FX.DARK),
    shunt: !!(b & FX.SHUNT),
  }
}

export function glowModeIndex(mode) {
  const i = GLOW_MODE_LIST.indexOf(mode)
  return i > 0 ? i : 0
}

export function glowModeName(idx) {
  return GLOW_MODE_LIST[idx] ?? 'solid'
}

export function spatialGain(dist, refDist = 28, maxDist = HORN_AUDIO_RANGE) {
  if (!Number.isFinite(dist) || dist < 0 || dist >= maxDist) return 0
  const base = 1 / (1 + dist / max(1, refDist))
  const edge = 1 - max(0, (dist - maxDist * 0.7) / (maxDist * 0.3))
  return clamp(base * edge, 0, 1)
}

export function spatialPan(car, rx, rz) {
  if (!car || !Number.isFinite(rx) || !Number.isFinite(rz)) return 0
  const dx = rx - (car.x ?? 0), dz = rz - (car.z ?? 0)
  const d = hypot(dx, dz)
  if (d < 1) return 0
  const h = car.h ?? 0
  const rightDot = (dx * cos(h) + dz * sin(h)) / d
  return clamp(rightDot, -1, 1)
}

export function playRemoteSound(audio, kind, { dist = 0, pan = 0, loud = 1 } = {}) {
  if (!audio || typeof audio.createOscillator !== 'function') return false
  const g = spatialGain(dist) * clamp(loud, 0, 1)
  if (g <= 0.015) return false
  try {
    const t = audio.currentTime
    const out = audio.createGain()
    let dest = audio.destination
    if (typeof audio.createStereoPanner === 'function') {
      const p = audio.createStereoPanner()
      p.pan.value = clamp(pan, -1, 1)
      p.connect(dest)
      dest = p
    }
    out.connect(dest)
    if (kind === 'hoot') {
      out.gain.setValueAtTime(0.001, t)
      out.gain.linearRampToValueAtTime(0.075 * g, t + 0.02)
      out.gain.setValueAtTime(0.075 * g, t + 0.2)
      out.gain.exponentialRampToValueAtTime(0.0005, t + 0.32)
      for (const freq of [392, 494]) {
        const o = audio.createOscillator()
        o.type = 'sawtooth'
        o.frequency.setValueAtTime(freq, t)
        o.connect(out)
        o.start(t)
        o.stop(t + 0.34)
      }
      return true
    }
    if (kind === 'whistle') {
      const o = audio.createOscillator()
      o.type = 'sine'
      o.frequency.setValueAtTime(1600, t)
      o.frequency.exponentialRampToValueAtTime(2800, t + 0.16)
      o.frequency.exponentialRampToValueAtTime(1750, t + 0.28)
      out.gain.setValueAtTime(0.001, t)
      out.gain.linearRampToValueAtTime(0.055 * g, t + 0.03)
      out.gain.exponentialRampToValueAtTime(0.0005, t + 0.29)
      o.connect(out)
      o.start(t)
      o.stop(t + 0.3)
      return true
    }
    if (kind === 'pop') {
      const o = audio.createOscillator()
      o.type = 'triangle'
      o.frequency.setValueAtTime(145, t)
      o.frequency.exponentialRampToValueAtTime(42, t + 0.09)
      out.gain.setValueAtTime(0.001, t)
      out.gain.linearRampToValueAtTime(0.1 * g, t + 0.006)
      out.gain.exponentialRampToValueAtTime(0.0005, t + 0.11)
      o.connect(out)
      o.start(t)
      o.stop(t + 0.12)
      return true
    }
    return false
  } catch {
    return false
  }
}

function clampVec(vx, vz, cap) {
  const m = hypot(vx, vz)
  if (m <= cap || m < 1e-6) return [vx, vz]
  const s = cap / m
  return [vx * s, vz * s]
}

// Pure car-to-car rigid-box collision & kinetic shunt evaluation against a remote player.
export function computePeerCollision(car, remote, {
  carBuild = null,
  remoteBuild = null,
  carShunt = false,
  remoteShunt = false,
  armour = 0,
  braceFactor = 1,
  impulseScale = 1,
} = {}) {
  if (!car || !remote) return null
  const dx = (remote.x ?? 0) - (car.x ?? 0), dz = (remote.z ?? 0) - (car.z ?? 0)
  if (abs(dx) > 7 || abs(dz) > 7) return null
  if (abs((remote.y ?? 0) - (car.y ?? 0)) > 2.4) return null

  const cSpec = VEHICLE_BUILT[carBuild?.vehicle] ?? BUILT.player
  const rSpec = VEHICLE_BUILT[remoteBuild?.vehicle] ?? BUILT.player
  const a = {
    x: car.x, z: car.z, h: car.h ?? 0,
    vx: car.vx ?? 0, vz: car.vz ?? 0, w: car.w ?? 0,
    hl: car.hl ?? (car.length ? car.length / 2 : 2.2),
    hw: car.hw ?? (car.width ? car.width / 2 : 0.92),
    mass: cSpec.mass ?? 1, tough: cSpec.tough ?? 1,
  }
  const b = {
    x: remote.x, z: remote.z, h: remote.h ?? 0,
    vx: remote.vx ?? 0, vz: remote.vz ?? 0, w: 0,
    hl: remote.hl ?? 2.2, hw: remote.hw ?? 0.92,
    mass: rSpec.mass ?? 1, tough: rSpec.tough ?? 1,
  }
  const r = collide(a, b)
  if (!r) return null

  const remMult = remoteShunt ? 1.45 : 1
  const outMult = carShunt ? clamp(impulseScale, 1, 1.8) : 1
  const [ldvx, ldvz] = clampVec(r.a.dvx * remMult, r.a.dvz * remMult, MAX_REMOTE_DV)
  const [rdvx, rdvz] = clampVec(r.b.dvx * outMult, r.b.dvz * outMult, MAX_SHUNT_DV)
  const sepScale = 0.85
  const arm = clamp(armour, 0, 0.75)
  const brace = clamp(braceFactor, 0.25, 1)
  const localDmg = clamp(r.a.damage * (1 - arm) * brace * 0.65, 0, 0.28)
  const outDmg = clamp(r.b.damage * outMult * 0.65, 0, 0.35)

  return {
    kind: r.kind,
    striker: r.striker,
    rel: r.rel,
    dist: hypot(dx, dz),
    point: r.point,
    zone: r.a.zone,
    wasShunt: !!carShunt,
    remoteShunt: !!remoteShunt,
    local: {
      px: r.a.px * sepScale,
      pz: r.a.pz * sepScale,
      dvx: ldvx,
      dvz: ldvz,
      dw: clamp(r.a.dw * remMult, -3, 3),
      dmg: localDmg,
    },
    outbound: (r.rel > 2.2 || carShunt)
      ? {
          dvx: Math.round(rdvx * 100) / 100,
          dvz: Math.round(rdvz * 100) / 100,
          dw: Math.round(clamp(r.b.dw * outMult, -3, 3) * 100) / 100,
          dmg: Math.round(outDmg * 1000) / 1000,
          shunt: !!carShunt,
          rel: Math.round(clamp(r.rel, 0, 60) * 100) / 100,
        }
      : null,
  }
}

export function applyIncomingShunt(car, ev, remotePos, { armour = 0, braceFactor = 1, maxDist = 16 } = {}) {
  if (!car || !ev || !remotePos) return { applied: false, reason: 'missing' }
  const dist = hypot((remotePos.x ?? 0) - (car.x ?? 0), (remotePos.z ?? 0) - (car.z ?? 0))
  if (!Number.isFinite(dist) || dist > maxDist) return { applied: false, reason: 'too-far' }
  const [dvx, dvz] = clampVec(Number(ev.dvx) || 0, Number(ev.dvz) || 0, MAX_SHUNT_DV)
  const dw = clamp(Number(ev.dw) || 0, -3, 3)
  const dmg = clamp((Number(ev.dmg) || 0) * (1 - clamp(armour, 0, 0.75)) * clamp(braceFactor, 0.25, 1), 0, 0.25)
  car.vx = (car.vx ?? 0) + dvx
  car.vz = (car.vz ?? 0) + dvz
  car.w = (car.w ?? 0) + dw
  if (typeof car.damage === 'number' && dmg > 0) car.damage = min(1, car.damage + dmg)
  return { applied: true, dvx, dvz, dw, dmg, rel: Number(ev.rel) || 0, shunt: !!ev.shunt, dist }
}

export function createMpFx({
  smokeFx = null,
  audio = null,
  sound = () => true,
  now = () => Date.now(),
  onContact = null,
  onShuntOut = null,
} = {}) {
  let graceUntil = 0
  const peerState = new Map() // id -> { driftIn, prevBf, lastContact, lastShuntOut, lastHorn }
  const contactsBuf = []

  const slotFor = (id) => {
    let s = peerState.get(id)
    if (!s) {
      if (peerState.size >= 96) peerState.delete(peerState.keys().next().value)
      peerState.set(id, (s = { driftIn: 0, prevBf: 0, lastContact: -Infinity, lastShuntOut: -Infinity, lastHorn: -Infinity }))
    }
    return s
  }

  function grace(ms = SPAWN_GRACE_MS) {
    graceUntil = max(graceUntil, now() + ms)
  }

  function step(dt, {
    car = null,
    carBuild = null,
    peers = [],
    shuntCombat = null,
    armour = 0,
    contact = true,
    night = 0,
  } = {}) {
    contactsBuf.length = 0
    if (!car || !Array.isArray(peers) || !peers.length) return { glare: 0, contacts: contactsBuf }
    const t = now()
    const canCollide = contact && t >= graceUntil
    const carShunt = !!shuntCombat?.state?.active
    const braceFactor = shuntCombat?.braceFactor?.() ?? 1
    const impulseScale = shuntCombat?.impulseScale?.() ?? 1
    const carFx = sin(car.h ?? 0), carFz = -cos(car.h ?? 0)
    let driftEmitted = 0
    let glare = 0

    for (let i = 0; i < peers.length; i++) {
      const p = peers[i]
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z) || p.age > 1500) continue
      const dx = p.x - car.x, dz = p.z - car.z
      const dist = hypot(dx, dz)
      const st = slotFor(p.id)
      const fx = p.fx ?? 0

      // 1. Remote drifting tyre smoke (capped to MAX_DRIFT_PEERS nearest within DRIFT_FX_RANGE).
      if (smokeFx && (fx & FX.DRIFT) && (p.speed ?? 0) > 4.5 && dist < DRIFT_FX_RANGE && driftEmitted < MAX_DRIFT_PEERS) {
        st.driftIn -= dt
        if (st.driftIn <= 0) {
          st.driftIn = 0.085
          driftEmitted++
          const sh = sin(p.h ?? 0), ch = cos(p.h ?? 0)
          const py = (p.y ?? car.y ?? 0) + 0.22
          for (const side of [-1, 1]) {
            const wx = p.x - sh * 1.35 + ch * 0.78 * side
            const wz = p.z + ch * 1.35 + sh * 0.78 * side
            smokeFx.emitDrift?.(wx, py, wz, -(p.vx ?? 0) * 0.08 + (random() - 0.5), 0.75, -(p.vz ?? 0) * 0.08 + (random() - 0.5), { size: 0.36, life: 0.8 })
          }
        }
      }

      // 2. Remote exhaust backfire pop flashes + spatial pop audio on rising edge.
      const bf = Number(p.bf) || 0
      if (bf >= 0.25 && st.prevBf < 0.25 && dist < BACKFIRE_FX_RANGE) {
        const sh = sin(p.h ?? 0), ch = cos(p.h ?? 0)
        const py = (p.y ?? car.y ?? 0) + 0.34
        smokeFx?.emitBackfire?.(p.x - sh * 2.1, py, p.z + ch * 2.1, (p.vx ?? 0) * 0.45 - sh * 4, 0, (p.vz ?? 0) * 0.45 + ch * 4, { scale: 0.55 * bf, surge: !!(fx & FX.SURGE) })
        if (sound()) playRemoteSound(audio, 'pop', { dist, pan: spatialPan(car, p.x, p.z), loud: 0.7 * bf })
      }
      st.prevBf = bf

      // 3. Night oncoming brights glare.
      if (night > 0.25 && (fx & FX.BRIGHTS) && dist > 1.5 && dist < BRIGHTS_GLARE_RANGE) {
        const pFx = sin(p.h ?? 0), pFz = -cos(p.h ?? 0)
        const towardUs = ((-dx) * pFx + (-dz) * pFz) / dist
        const inFront = (dx * carFx + dz * carFz) / dist
        if (towardUs > 0.65 && inFront > 0.45) {
          glare = max(glare, clamp((1 - dist / BRIGHTS_GLARE_RANGE) * 0.35, 0, 0.35))
        }
      }

      // 4. Net-safe player-to-player collision & shunt physics.
      if (canCollide && dist < 12 && p.age < 600) {
        const hit = computePeerCollision(car, p, {
          carBuild,
          remoteBuild: p.build,
          carShunt,
          remoteShunt: !!(fx & FX.SHUNT),
          armour,
          braceFactor,
          impulseScale,
        })
        if (hit) {
          // Always apply gentle separation so cars never overlap like ghosts.
          car.x += hit.local.px
          car.z += hit.local.pz
          if (t - st.lastContact >= CONTACT_COOLDOWN_MS) {
            st.lastContact = t
            car.vx = (car.vx ?? 0) + hit.local.dvx
            car.vz = (car.vz ?? 0) + hit.local.dvz
            car.w = (car.w ?? 0) + hit.local.dw
            if (typeof car.damage === 'number' && hit.local.dmg > 0) car.damage = min(1, car.damage + hit.local.dmg)
            const info = {
              peerId: p.id,
              dist: hit.dist,
              relSpeed: hit.rel,
              wasShunt: hit.wasShunt,
              remoteShunt: hit.remoteShunt,
              zone: hit.zone,
              kind: hit.kind,
              point: hit.point,
              dmg: hit.local.dmg,
            }
            contactsBuf.push(info)
            try { onContact?.(info) } catch {}
          }
          if (hit.outbound && t - st.lastShuntOut >= SHUNT_EVENT_COOLDOWN_MS) {
            st.lastShuntOut = t
            try { onShuntOut?.(p.id, hit.outbound) } catch {}
          }
        }
      }
    }

    return { glare, contacts: contactsBuf }
  }

  function onHorn(from, ev, car) {
    if (!from || !ev || !car) return false
    const t = now()
    const st = slotFor(from)
    if (t - st.lastHorn < 600) return false
    st.lastHorn = t
    const rx = Number.isFinite(ev.x) ? ev.x : car.x, rz = Number.isFinite(ev.z) ? ev.z : car.z
    const dist = hypot(rx - car.x, rz - car.z)
    if (dist >= HORN_AUDIO_RANGE) return false
    if (!sound()) return false
    if (ev.kind === 'hoot' || ev.kind === 'whistle') {
      return playRemoteSound(audio, ev.kind, { dist, pan: spatialPan(car, rx, rz), loud: 0.9 })
    }
    return false
  }

  function onShunt(from, ev, car, remotePeer, opts = {}) {
    if (!from || !ev || !car || !remotePeer || now() < graceUntil) return { applied: false, reason: 'grace' }
    const res = applyIncomingShunt(car, ev, remotePeer, opts)
    if (res.applied) {
      const info = {
        peerId: from,
        dist: res.dist,
        relSpeed: res.rel,
        wasShunt: false,
        remoteShunt: res.shunt,
        zone: 'side',
        kind: 'shunt',
        dmg: res.dmg,
      }
      try { onContact?.(info) } catch {}
    }
    return res
  }

  function forget(id) { peerState.delete(id) }
  function reset() { peerState.clear(); graceUntil = 0 }

  return { grace, step, onHorn, onShunt, forget, reset }
}
