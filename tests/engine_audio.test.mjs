import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  engineParams,
  createAudioTriggers,
  createEngineVoice,
  isElectricVehicle,
} from '../public/engineAudio.js'
import { vehicles } from '../public/model.js'

function mockAudio() {
  const nodes = [], started = [], stopped = []
  const param = (v = 0) => ({
    value: v,
    setTargetAtTime(val) { this.value = val },
    setValueAtTime(val) { this.value = val },
    linearRampToValueAtTime(val) { this.value = val },
    exponentialRampToValueAtTime(val) { this.value = val },
  })
  const node = (kind, extra = {}) => {
    const n = { kind, to: [], disconnected: false, connect(t) { this.to.push(t); return t }, disconnect() { this.disconnected = true }, ...extra }
    nodes.push(n)
    return n
  }
  const ctx = {
    currentTime: 0,
    sampleRate: 8000,
    destination: { kind: 'destination' },
    createGain: () => node('gain', { gain: param(1) }),
    createBiquadFilter: () => node('filter', { frequency: param(400), Q: param(1), type: 'lowpass' }),
    createOscillator: () => node('osc', {
      type: 'sawtooth',
      frequency: param(100),
      start() { started.push(this) },
      stop() { stopped.push(this) },
    }),
    createBuffer: (ch, len) => ({ getChannelData: () => new Float32Array(len) }),
    createBufferSource: () => node('src', {
      buffer: null,
      loop: false,
      start() { started.push(this) },
      stop() { stopped.push(this) },
    }),
  }
  return { ctx, nodes, started, stopped }
}

test('engineParams: follows RPM, distinct vehicle voicePitch, stationary handbrake revving, and slow-mo pitch drop', () => {
  // Stationary handbrake rev at red robot (speed === 0): RPM clearly drives pitch and filter!
  const idle = engineParams({ rpm: 0.12, gear: 1, gas: 0, speed: 0, voicePitch: 1 })
  const revving = engineParams({ rpm: 0.82, gear: 1, gas: 1, speed: 0, voicePitch: 1 })
  assert.ok(revving.baseFreq > idle.baseFreq * 2.5, `revving ${revving.baseFreq} >> idle ${idle.baseFreq}`)
  assert.ok(revving.filterFreq > idle.filterFreq * 3, `filter opens under load: ${revving.filterFreq} vs ${idle.filterFreq}`)
  assert.ok(revving.gain > idle.gain)

  // Deep V8 muscle (Bhubesi SS voice 0.68) vs high-rev supercar (Ingwe X1 voice 1.35).
  const v8 = engineParams({ rpm: 0.7, gear: 3, gas: 1, speed: 35, voicePitch: vehicles[11].voice })
  const supercar = engineParams({ rpm: 0.7, gear: 3, gas: 1, speed: 35, voicePitch: vehicles[12].voice })
  assert.ok(supercar.baseFreq > v8.baseFreq * 1.8)
  assert.ok(v8.subGain > supercar.subGain, 'V8 gets heavier sub-octave growl')

  // Boost and surge lift pitch, gain, and filter brightness.
  const normal = engineParams({ rpm: 0.8, gear: 4, gas: 1, speed: 45 })
  const boost = engineParams({ rpm: 0.8, gear: 4, gas: 1, speed: 45, fire: true })
  const surge = engineParams({ rpm: 0.8, gear: 4, gas: 1, speed: 45, surge: true })
  assert.ok(boost.baseFreq > normal.baseFreq && surge.baseFreq > boost.baseFreq)
  assert.ok(boost.filterFreq > normal.filterFreq && surge.filterFreq > boost.filterFreq)

  // Slow motion pitches engine & filter down smoothly.
  const slow = engineParams({ rpm: 0.8, gear: 4, gas: 1, speed: 45, slowmo: 0.35 })
  assert.ok(slow.baseFreq < normal.baseFreq * 0.7)
  assert.ok(slow.filterFreq < normal.filterFreq * 0.75)

  // Shift cut dips level and brightness briefly.
  const cut = engineParams({ rpm: 0.85, gear: 3, gas: 1, speed: 40, shiftCut: 1 })
  assert.ok(cut.gain < normal.gain && cut.filterFreq < normal.filterFreq)

  // Dead / wrecked engine goes silent with finite values.
  const dead = engineParams({ rpm: 0.5, gear: 0, damage: 1 })
  assert.equal(dead.gain, 0)
  assert.equal(dead.subGain, 0)
  assert.equal(dead.turboGain, 0)
  assert.ok(Number.isFinite(dead.baseFreq))
})

test('engineParams: turbo spool whistle and electric hyper-GT inverter profile', () => {
  assert.equal(isElectricVehicle(20), true)
  assert.equal(isElectricVehicle(11), false)

  const noTurbo = engineParams({ rpm: 0.7, gas: 1, spool: 0 })
  const fullTurbo = engineParams({ rpm: 0.7, gas: 1, spool: 0.95 })
  assert.equal(noTurbo.turboGain, 0)
  assert.ok(fullTurbo.turboGain > 0 && fullTurbo.turboFreq > 2500)

  const elecLow = engineParams({ rpm: 0.2, gas: 0.4, speed: 5, voicePitch: vehicles[20].voice, electric: true })
  const elecFast = engineParams({ rpm: 0.9, gas: 1, speed: 60, voicePitch: vehicles[20].voice, electric: true })
  assert.ok(elecFast.electricGain > elecLow.electricGain)
  assert.ok(elecFast.electricFreq > elecLow.electricFreq * 2)
  assert.equal(elecFast.turboGain, 0)

  // NaN / undefined inputs never produce NaN outputs.
  const safe = engineParams({ rpm: NaN, gas: undefined, speed: Infinity, spool: -2, voicePitch: NaN, slowmo: 0 })
  for (const val of [safe.baseFreq, safe.filterFreq, safe.gain, safe.turboFreq, safe.turboGain, ...safe.harmonics]) {
    assert.ok(Number.isFinite(val))
  }
})

test('createAudioTriggers: detects upshift pop, lift-off pop, boost ignition, and turbo BOV with cooldowns', () => {
  const trig = createAudioTriggers()
  trig.step(0.016, { gear: 1, gas: 1, rpm: 0.9, spool: 0.8, speed: 20, fire: false })

  // Upshift fires exhaust pop + BOV flutter when spool was high.
  const up = trig.step(0.016, { gear: 2, gas: 1, rpm: 0.65, spool: 0.7, speed: 22, fire: false })
  assert.ok(up.pop > 0.7)
  assert.ok(up.bov > 0.5)
  assert.equal(up.boostIgnite, false)

  // Cooldown prevents instant re-triggering on next frame.
  const immediate = trig.step(0.016, { gear: 3, gas: 0, rpm: 0.8, spool: 0.7, speed: 25, fire: false })
  assert.equal(immediate.pop, 0)
  assert.equal(immediate.bov, 0)

  // After cooldown, boost ignition triggers both boostIgnite and pop.
  trig.step(0.5, { gear: 3, gas: 1, rpm: 0.8, spool: 0.75, speed: 30, fire: false })
  const ignite = trig.step(0.016, { gear: 3, gas: 1, rpm: 0.82, spool: 0.8, speed: 32, fire: true })
  assert.equal(ignite.boostIgnite, true)
  assert.equal(ignite.pop, 1)

  // Holding boost does not re-fire boostIgnite.
  const held = trig.step(0.5, { gear: 3, gas: 1, rpm: 0.85, spool: 0.8, speed: 38, fire: true })
  assert.equal(held.boostIgnite, false)

  // High-RPM throttle lift-off triggers exhaust crackle + turbo BOV.
  const lift = trig.step(0.016, { gear: 3, gas: 0, rpm: 0.82, spool: 0.6, speed: 38, fire: false })
  assert.ok(lift.pop > 0.5)
  assert.ok(lift.bov > 0.5)

  // Electric cars don't fire combustion pops or turbo BOV, but still report boostIgnite.
  trig.reset()
  trig.step(0.016, { gear: 1, gas: 1, rpm: 0.9, spool: 0.8, speed: 30, fire: false, electric: true })
  const elec = trig.step(0.016, { gear: 2, gas: 1, rpm: 0.9, spool: 0.8, speed: 32, fire: true, electric: true })
  assert.equal(elec.boostIgnite, true)
  assert.equal(elec.pop, 0)
  assert.equal(elec.bov, 0)
})

test('createEngineVoice: updates synth nodes, fires pop/bov safely, and disposes cleanly', () => {
  assert.equal(createEngineVoice(null), null)
  const { ctx, nodes, started, stopped } = mockAudio()
  const voice = createEngineVoice(ctx, { electric: false })
  assert.ok(voice && voice.nodes.length > 0 && voice.sources.length > 0)

  voice.update({ rpm: 0.75, gear: 3, gas: 1, speed: 35, spool: 0.8, voicePitch: 0.8 }, { on: true, rainGain: 0.03 })
  assert.ok(voice.out.gain.value > 0)
  assert.equal(voice.rain.gain.value, 0.03)

  voice.update({ rpm: 0.75, gear: 3, gas: 1, speed: 35 }, { on: false, rainGain: 0.05 })
  assert.equal(voice.out.gain.value, 0)
  assert.equal(voice.rain.gain.value, 0)

  const beforePop = started.length
  voice.pop(0.9)
  assert.ok(started.length >= beforePop + 2, 'pop creates noise crackle + low thump')
  const beforeBov = started.length
  voice.bov(0.8)
  assert.ok(started.length >= beforeBov + 3, 'bov creates 3-pulse flutter')

  voice.setElectric(true)
  assert.equal(voice.osc[0][0].type, 'triangle')
  voice.setElectric(false)
  assert.equal(voice.osc[0][0].type, 'sawtooth')

  voice.dispose()
  assert.ok(stopped.length >= voice.sources.length)
  assert.ok(nodes.filter((n) => voice.nodes.includes(n)).every((n) => n.disconnected))
})
