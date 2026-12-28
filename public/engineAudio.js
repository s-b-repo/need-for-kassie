// RPM-true per-vehicle engine audio parameters, turbo spool/BOV & exhaust backfire triggers,
// and an optional Web Audio synthesizer for free roam. Pure parameter math has zero DOM/Three.js
// dependencies so Node tests can verify every vehicle voice, gear shift, handbrake rev, turbo
// spool, electric inverter whine, and slow-motion pitch curve directly.
//
//   engineParams(state)             -> { baseFreq, harmonics, subFreq, subGain, filterFreq, gain,
//                                        turboFreq, turboGain, electricFreq, electricGain }
//   const trig = createAudioTriggers()
//   trig.step(dt, state)            -> { pop, bov, boostIgnite }
//   const voice = createEngineVoice(audio, { electric })
//   voice.update(state, { on, rainGain })
//   voice.pop(strength)             // crisp exhaust crackle/backfire on shift, lift-off, boost
//   voice.bov(strength)             // turbocharger blow-off flutter on high-spool throttle lift
//   voice.setElectric(on)
//   voice.dispose()

const { abs, max, min, exp, random } = Math
const clamp = (x, a, b) => max(a, min(b, x))
const finite = (x, fallback = 0) => (Number.isFinite(x) ? x : fallback)

// Igoli Hyper (vehicle index 20) is an electric hyper-GT.
export const ELECTRIC_VEHICLES = new Set([20])
export const isElectricVehicle = (vehicle) => ELECTRIC_VEHICLES.has(vehicle)

export function engineParams({
  rpm = 0.12,
  gear = 1,
  gas = 0,
  speed = 0,
  spool = 0,
  fire = false,
  surge = false,
  voicePitch = 1,
  electric = false,
  slowmo = 1,
  shiftCut = 0,
  damage = 0,
  dead = false,
} = {}) {
  const r = clamp(finite(rpm, 0.12), 0, 1.15)
  const g = clamp(finite(gas, 0), 0, 1)
  const sp = max(0, finite(speed, 0))
  const tur = clamp(finite(spool, 0), 0, 1)
  const vp = clamp(finite(voicePitch, 1), 0.45, 2.4)
  const sm = clamp(finite(slowmo, 1), 0.3, 1)
  const cut = clamp(finite(shiftCut, 0), 0, 1)
  const hurt = clamp(finite(damage, 0), 0, 1)
  const isDead = !!dead || gear === 0 || hurt >= 1

  if (isDead) {
    return {
      baseFreq: 30,
      harmonics: [30, 30.3, 60],
      subFreq: 15,
      subGain: 0,
      filterFreq: 220,
      gain: 0,
      turboFreq: 800,
      turboGain: 0,
      electricFreq: 120,
      electricGain: 0,
    }
  }

  // Slow motion smoothly lowers both pitch and tonal brightness.
  const pitchScale = 0.38 + 0.62 * sm
  const gearFactor = gear > 0 ? 1 + clamp(gear - 1, 0, 5) * 0.032 : 0.96
  const boostPitch = surge ? 1.14 : fire ? 1.07 : 1

  if (electric) {
    // Electric hyper-GT: smooth high-tech inverter whine + subtle road-load harmonic.
    const electricFreq = (135 + r * 490 + min(sp, 95) * 4.6) * (0.75 + 0.25 * vp) * boostPitch * pitchScale
    const baseFreq = (48 + r * 92 + min(sp, 90) * 0.7) * boostPitch * pitchScale
    const load = 0.25 + 0.75 * max(g, min(1, sp / 35))
    const electricGain = clamp((0.008 + 0.014 * load + (fire ? 0.006 : 0) + (surge ? 0.008 : 0)) * (1 - 0.2 * cut), 0, 0.036)
    const gain = clamp(0.004 + 0.006 * load, 0, 0.014)
    const filterFreq = clamp((620 + r * 1400 + g * 500 + (fire || surge ? 700 : 0)) * (0.45 + 0.55 * sm), 240, 3800)
    return {
      baseFreq,
      harmonics: [baseFreq, baseFreq * 1.5, baseFreq * 2],
      subFreq: baseFreq * 0.5,
      subGain: 0.003 * load,
      filterFreq,
      gain,
      turboFreq: 900,
      turboGain: 0,
      electricFreq,
      electricGain,
    }
  }

  // Combustion engine: real RPM curve + per-vehicle voice timbre + gear harmonic lift.
  const rawBase = (33 + r * r * 74 + r * 46) * vp * gearFactor * boostPitch * pitchScale
  const baseFreq = clamp(rawBase, 20, 420)
  // Deep V8/bakkie builds (low voicePitch) get stronger sub-octave growl.
  const deep = clamp((1.02 - vp) / 0.42, 0, 1)
  const load = 0.35 + 0.65 * g
  const cutDip = 1 - 0.42 * cut
  const baseGain = (0.013 + 0.011 * g + 0.005 * r + (surge ? 0.013 : fire ? 0.009 : 0)) * cutDip
  const gain = clamp(baseGain, 0, 0.044)
  const subGain = clamp(gain * (0.28 + 0.48 * deep) * load, 0, 0.028)

  // Dynamic lowpass opens cleanly under load, high RPM, and boost; closes on shift cut & slow-mo.
  const rawFilter = (270 + r * 980 + g * 680 + (surge ? 950 : fire ? 650 : 0) + tur * 380) * (1 - 0.42 * cut) * (0.42 + 0.58 * sm)
  const filterFreq = clamp(rawFilter, 180, 3400)

  // Turbocharger spool whistle when turbo pressure builds.
  const turboFreq = clamp((920 + tur * 2150 + r * 350) * pitchScale, 500, 4200)
  const turboGain = tur > 0.06 ? clamp(0.0095 * tur * tur * (0.55 + 0.45 * g) * cutDip, 0, 0.012) : 0

  return {
    baseFreq,
    harmonics: [baseFreq, baseFreq * 1.012, baseFreq * 2.005],
    subFreq: baseFreq * 0.5,
    subGain,
    filterFreq,
    gain,
    turboFreq,
    turboGain,
    electricFreq: 180,
    electricGain: 0,
  }
}

// Pure edge detector for exhaust backfire pops, turbo BOV flutter, and boost ignition.
export function createAudioTriggers() {
  let prevGear = 0
  let prevGas = 0
  let prevSpool = 0
  let prevFire = false
  let popCd = 0
  let bovCd = 0

  return {
    reset() {
      prevGear = 0
      prevGas = 0
      prevSpool = 0
      prevFire = false
      popCd = 0
      bovCd = 0
    },
    step(dt, { gear = 1, gas = 0, rpm = 0, spool = 0, fire = false, speed = 0, electric = false, dead = false } = {}) {
      const t = max(0, finite(dt, 0))
      popCd = max(0, popCd - t)
      bovCd = max(0, bovCd - t)
      const g = clamp(finite(gas, 0), 0, 1)
      const r = clamp(finite(rpm, 0), 0, 1.2)
      const sp = max(0, finite(speed, 0))
      const tur = clamp(finite(spool, 0), 0, 1)
      const onFire = !!fire && !dead

      const boostIgnite = onFire && !prevFire
      let pop = 0
      let bov = 0

      if (!dead && !electric) {
        const upshift = gear > prevGear && prevGear > 0 && sp > 10
        const liftOff = prevGas > 0.4 && g < 0.12 && r > 0.68 && sp > 12
        if (popCd <= 0 && (boostIgnite || upshift || liftOff)) {
          pop = boostIgnite ? 1 : upshift ? 0.85 : 0.72
          popCd = 0.14
        }
        const spoolDump = prevSpool > 0.52 && (g < 0.15 || upshift) && sp > 8
        if (bovCd <= 0 && spoolDump) {
          bov = clamp(prevSpool, 0.5, 1)
          bovCd = 0.45
        }
      }

      prevGear = gear
      prevGas = g
      prevSpool = tur
      prevFire = onFire
      return { pop, bov, boostIgnite }
    },
  }
}

// Web Audio engine synthesizer with per-vehicle harmonics, dynamic filter, sub-growl,
// turbo spool whistle, electric inverter whine, exhaust pops, BOV flutter, and rain bed.
export function createEngineVoice(audio, { electric = false } = {}) {
  if (!audio) return null
  let isElectric = !!electric
  const nodes = []
  const sources = []
  const track = (n) => { nodes.push(n); return n }

  const out = track(audio.createGain())
  out.gain.value = 0
  out.connect(audio.destination)

  const filter = track(audio.createBiquadFilter())
  filter.type = 'lowpass'
  filter.frequency.value = 520
  filter.Q && (filter.Q.value = 1.4)
  filter.connect(out)

  const mults = [1, 1.012, 2.005]
  const osc = mults.map((m, idx) => {
    const o = audio.createOscillator()
    o.type = isElectric && idx === 0 ? 'triangle' : 'sawtooth'
    o.connect(filter)
    o.start()
    sources.push(o)
    return [o, m]
  })

  // Sub-octave warmth for low-pitched engines (V8, muscle, bakkie, taxi).
  const subGain = track(audio.createGain())
  subGain.gain.value = 0
  subGain.connect(filter)
  const subOsc = audio.createOscillator()
  subOsc.type = 'triangle'
  subOsc.connect(subGain)
  subOsc.start()
  sources.push(subOsc)

  // Turbo spool whistle & electric inverter channel.
  const whineGain = track(audio.createGain())
  whineGain.gain.value = 0
  whineGain.connect(audio.destination)
  const whineOsc = audio.createOscillator()
  whineOsc.type = 'sine'
  whineOsc.connect(whineGain)
  whineOsc.start()
  sources.push(whineOsc)

  // Shared white noise buffer for ambient rain + exhaust crackle bursts.
  const sr = audio.sampleRate || 44100
  const noiseBuf = audio.createBuffer(1, sr, sr)
  const data = noiseBuf.getChannelData(0)
  for (let i = 0; i < data.length; i++) data[i] = random() * 2 - 1

  const rainSrc = audio.createBufferSource()
  rainSrc.buffer = noiseBuf
  rainSrc.loop = true
  const rain = track(audio.createGain())
  rain.gain.value = 0
  const rainTone = track(audio.createBiquadFilter())
  rainTone.type = 'highpass'
  rainTone.frequency.value = 2400
  rainSrc.connect(rainTone).connect(rain).connect(audio.destination)
  rainSrc.start()
  sources.push(rainSrc)

  function setElectric(flag) {
    isElectric = !!flag
    if (osc[0]?.[0]) osc[0][0].type = isElectric ? 'triangle' : 'sawtooth'
  }

  function update(state = {}, { on = true, rainGain = 0 } = {}) {
    const t = audio.currentTime
    const p = engineParams({ ...state, electric: state.electric ?? isElectric })
    out.gain.setTargetAtTime(on ? p.gain : 0, t, 0.045)
    filter.frequency.setTargetAtTime(p.filterFreq, t, 0.045)
    for (let i = 0; i < osc.length; i++) {
      osc[i][0].frequency.setTargetAtTime(p.harmonics[i] ?? p.baseFreq, t, 0.035)
    }
    subOsc.frequency.setTargetAtTime(p.subFreq, t, 0.035)
    subGain.gain.setTargetAtTime(on ? p.subGain : 0, t, 0.05)

    const useElec = (state.electric ?? isElectric) && p.electricGain > 0
    const wFreq = useElec ? p.electricFreq : p.turboFreq
    const wGain = on ? (useElec ? p.electricGain : p.turboGain) : 0
    whineOsc.frequency.setTargetAtTime(wFreq, t, 0.04)
    whineGain.gain.setTargetAtTime(wGain, t, 0.05)

    rain.gain.setTargetAtTime(on ? max(0, finite(rainGain, 0)) : 0, t, 0.4)
    return p
  }

  // Short exhaust pop / backfire crackle paired with visual exhaust flames.
  function pop(strength = 0.85) {
    const s = clamp(finite(strength, 0.85), 0.1, 1.3)
    try {
      const t = audio.currentTime
      const burst = audio.createBufferSource()
      burst.buffer = noiseBuf
      const bp = audio.createBiquadFilter()
      bp.type = 'bandpass'
      bp.frequency.setValueAtTime(620 + random() * 340, t)
      if (bp.Q) bp.Q.value = 1.6
      const g = audio.createGain()
      g.gain.setValueAtTime(0.0001, t)
      g.gain.linearRampToValueAtTime(0.075 * s, t + 0.008)
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085)
      burst.connect(bp).connect(g).connect(audio.destination)
      burst.onended = () => { burst.disconnect?.(); bp.disconnect?.(); g.disconnect?.() }
      burst.start(t, random() * 0.5, 0.095)

      // Low exhaust thump underneath the crackle.
      const th = audio.createOscillator()
      const tg = audio.createGain()
      th.type = 'triangle'
      th.frequency.setValueAtTime(108, t)
      th.frequency.exponentialRampToValueAtTime(42, t + 0.075)
      tg.gain.setValueAtTime(0.06 * s, t)
      tg.gain.exponentialRampToValueAtTime(0.0001, t + 0.08)
      th.connect(tg).connect(audio.destination)
      th.onended = () => { th.disconnect?.(); tg.disconnect?.() }
      th.start(t)
      th.stop(t + 0.085)
    } catch {}
  }

  // Turbocharger blow-off valve flutter ("stu-tu-tu") when lifting off boost/spool.
  function bov(strength = 0.8) {
    const s = clamp(finite(strength, 0.8), 0.2, 1)
    try {
      const t = audio.currentTime
      for (let i = 0; i < 3; i++) {
        const at = t + i * 0.055
        const amp = 0.022 * s * exp(-i * 0.45)
        const src = audio.createBufferSource()
        src.buffer = noiseBuf
        const bp = audio.createBiquadFilter()
        bp.type = 'bandpass'
        bp.frequency.setValueAtTime(2200 - i * 320, at)
        if (bp.Q) bp.Q.value = 5
        const g = audio.createGain()
        g.gain.setValueAtTime(0.0001, at)
        g.gain.linearRampToValueAtTime(amp, at + 0.01)
        g.gain.exponentialRampToValueAtTime(0.0001, at + 0.05)
        src.connect(bp).connect(g).connect(audio.destination)
        src.onended = () => { src.disconnect?.(); bp.disconnect?.(); g.disconnect?.() }
        src.start(at, random() * 0.5, 0.055)
      }
    } catch {}
  }

  function dispose() {
    for (const s of sources) try { s.stop?.() } catch {}
    for (const s of sources) try { s.disconnect?.() } catch {}
    for (const n of nodes) try { n.disconnect?.() } catch {}
  }

  return { out, osc, rain, nodes, sources, update, pop, bov, setElectric, dispose }
}
