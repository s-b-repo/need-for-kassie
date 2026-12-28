// Kasi Boot Sound System & 113-BPM Amapiano Street Groove — world glue (features.js).
// Runs beat.js grooveRhythm (Soweto Sunday 113 BPM / Jozi '98 104 BPM) with low-shelf sub-bass boost,
// draws expanding night ground bass rings, turns nearby walkers into 113-BPM dancers, and exposes
// a Pause-menu Services switch + pose()/airhorn() for Phase 2B world.js & toywheel.js!
import * as THREE from './three.module.min.js'
import { grooveRhythm } from './beat.js'
import { GROOVE_MAX_SPEED, GROOVE_META, bassGainDb, createBoombox } from './boombox.js'

const { abs, atan2, floor, hypot, max, min, PI } = Math
const ACT_DANCE = 5

function playAirhorn(audio, soundOn) {
  if (!audio || !soundOn) return
  try {
    const t = audio.currentTime
    const out = audio.createGain()
    out.connect(audio.destination)
    // Iconic 3-burst DJ airhorn: PWAA-PWAA-PWAAAA!
    for (const [at, dur] of [[0, 0.14], [0.18, 0.14], [0.36, 0.34]]) {
      out.gain.setValueAtTime(0.001, t + at)
      out.gain.linearRampToValueAtTime(0.065, t + at + 0.015)
      out.gain.exponentialRampToValueAtTime(0.0008, t + at + dur)
      for (const f of [466, 622, 932]) {
        const o = audio.createOscillator()
        o.type = 'sawtooth'
        o.frequency.setValueAtTime(f, t + at)
        o.frequency.linearRampToValueAtTime(f * 0.97, t + at + dur)
        o.connect(out)
        o.start(t + at)
        o.stop(t + at + dur + 0.02)
      }
    }
  } catch {}
}

export function createBoomboxLife(h) {
  if (h.mission) return null
  const { car, money, say } = h
  const box = createBoombox({ random: h.random })
  let synth = null
  let playing = false

  // Two expanding subtle ground bass rings beneath the car at night (zero per-frame allocations).
  const rings = []
  let ringGeo = null
  if (h.scene) {
    ringGeo = new THREE.RingGeometry(1.7, 2.0, 28)
    ringGeo.rotateX(-PI / 2)
    for (let i = 0; i < 2; i++) {
      const mat = new THREE.MeshBasicMaterial({ color: 0x31eac4, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide })
      const m = new THREE.Mesh(ringGeo, mat)
      m.visible = false
      h.scene.add(m)
      rings.push({ mesh: m, mat, phase: i * 0.5 })
    }
  }

  function soundTier() {
    // Taxi sound system tier (0..4) if driving Vaya 16, or 2 for custom underglow builds, else 1.
    const taxiSound = h.features?.get?.('taxi')?.dress?.sound ?? 0
    if (h.build?.vehicle === 0 && taxiSound > 0) return taxiSound
    return (h.build?.glow ?? 0) > 0 ? 2 : 1
  }

  function syncAudio() {
    const want = box.active && !h.paused && !h.travelling && !!h.sound?.()
    if (!want) {
      if (playing && synth) { synth(false); playing = false }
      return
    }
    if (!synth && h.audio) synth = grooveRhythm(h.audio)
    if (!synth) return
    const tr = box.track
    if (tr !== null && synth.current !== tr) synth.track(tr)
    const slow = abs(car.speed ?? 0) <= GROOVE_MAX_SPEED
    synth.bass?.(bassGainDb(soundTier(), { slow, exterior: h.cam !== 1 }))
    const intensity = slow ? 0.8 : 0.45
    synth(true, intensity)
    playing = true
    if ((h.stage?.busy ?? 0) > 0.2) synth.duck?.(0.6)
  }

  function danceNearbyWalkers(count) {
    if (count <= 0 || !h.walkers?.people?.length) return 0
    let n = 0
    for (const p of h.walkers.people) {
      if (p.state !== 'up' || p.gone || p.pin || p.crime || p.fear > 0 || p.dodge > 0) continue
      const d = hypot(p.x - car.x, p.z - car.z)
      if (d > 22 || d < 3.2) continue
      n++
      if (n <= count) {
        p.wait = max(p.wait ?? 0, 2.2)
        p.act = ACT_DANCE
        p.face = atan2(car.x - p.x, car.z - p.z)
      }
    }
    return n
  }

  function shoutNearby(text, mood = '') {
    if (!text || !h.streetTalk || !h.walkers?.people?.length) return
    let best = null, bd = 26
    for (const p of h.walkers.people) {
      if (p.state !== 'up' || p.gone || p.pin || p.fear > 0) continue
      const d = hypot(p.x - car.x, p.z - car.z)
      if (d < bd) { bd = d; best = p }
    }
    if (best) h.streetTalk.say(best, text, '', mood, 2.8, false)
  }

  let danceTick = 0

  const api = {
    box,
    get active() { return box.active },
    get mode() { return box.mode },
    get state() { return box.state },

    toggle(mode = null) {
      const m = box.toggle(mode)
      syncAudio()
      say(GROOVE_META[m].label, 3, { key: 'boombox' })
      return m
    },
    cycle() {
      const m = box.cycle()
      syncAudio()
      say(GROOVE_META[m].label, 3, { key: 'boombox' })
      return m
    },
    airhorn() {
      const r = box.airhorn()
      if (!r.ok) return false
      playAirhorn(h.audio, h.sound?.())
      shoutNearby(r.line)
      h.features?.run?.('heard', 'car-dance', { source: 'boombox' })
      return true
    },
    pose: (clock = h.now) => box.pose(clock, { soundTier: soundTier(), speed: abs(car.speed ?? 0) }),

    frame(dt) {
      syncAudio()
      const nearCount = danceNearbyWalkers(box.state.crowdTarget)
      const suburb = h.suburbAt?.(car.x, car.z)?.[0] ?? ''
      const news = box.frame(dt, {
        x: car.x, z: car.z,
        speed: car.speed ?? 0,
        hour: h.hour ?? 12,
        suburb,
        radioOn: !!h.radio,
        soundTier: soundTier(),
        nearWalkers: nearCount,
        heat: h.chase?.heat ?? 0,
        busy: !!(h.job || h.mission || h.bust || h.wreck || h.travelling || h.racing?.()),
      })
      for (const n of news) {
        if (n.type === 'groove-shout') shoutNearby(n.line)
        else if (n.type === 'groove-tip') {
          h.pay?.(n.cash, 'Street groove tip jar', 'street')
          h.deeds?.add('groove-crowd')
          h.showCallout?.('KASI GROOVE!', `${n.dancers} vibing · +${money(n.cash)}`, 'purple', 2.4)
        } else if (n.type === 'noise-complaint') {
          shoutNearby(n.line, 'angry')
          say(`Neighbour in ${suburb || 'the suburb'}: “${n.line}”`, 4, { key: 'boombox-noise' })
        } else if (n.type === 'noise-kss') {
          if ((h.chase?.heat ?? 0) < 1) h.raiseChase?.(1, 1)
          say('Body corporate phoned KSS for late-night bass! Roll out', 4, { level: 'alarm', key: 'boombox-noise' })
        }
      }
      // Subtle night ground sound-wave rings when parked/slow with bass pumping.
      const showRing = box.active && abs(car.speed ?? 0) <= GROOVE_MAX_SPEED && (h.night ?? 0) > 0.25 && !car.dark
      for (const r of rings) {
        if (!showRing) { r.mesh.visible = false; continue }
        r.phase = (r.phase + dt * (box.bpm / 60) * 0.5) % 1
        r.mesh.visible = true
        r.mesh.position.set(car.x, (car.y ?? 0) + 0.08, car.z)
        r.mesh.scale.setScalar(1 + r.phase * 2.6)
        r.mat.opacity = (1 - r.phase) * 0.26 * (h.night ?? 0.5)
      }
      if (box.active && (danceTick += dt) > 1.2) {
        danceTick = 0
        danceNearbyWalkers(box.state.crowdTarget)
      }
    },

    menu({ setting }) {
      return [{
        group: 'Services',
        rows: [
          setting('Boot sound system', box.mode === 'off' ? 'off' : box.mode === 'amapiano' ? 'Amapiano 113' : "Kwaito 104", () => { api.cycle() }),
        ],
      }]
    },

    landed() { if (playing && synth) { synth(false); playing = false } },
    dispose() {
      if (synth) { synth(false); playing = false }
      box.reset()
      for (const r of rings) { r.mesh.removeFromParent(); r.mat.dispose() }
      ringGeo?.dispose()
    },
  }
  return api
}
