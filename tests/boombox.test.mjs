// Tests for public/boombox.js, public/boomboxlife.js, and extended beat.js groove tracks.
import test from 'node:test'
import assert from 'node:assert/strict'
import { GROOVE_TRACKS, grooveRhythm } from '../public/beat.js'
import { GROOVE_MODES, bassGainDb, beatPulse, createBoombox, isQuietSuburb } from '../public/boombox.js'
import { createBoomboxLife } from '../public/boomboxlife.js'

test('beat.js grooveRhythm exposes Soweto Sunday (113 BPM) & Jozi 98 (104 BPM) without altering default rhythm()', (t) => {
  assert.equal(GROOVE_TRACKS.length, 2)
  assert.equal(GROOVE_TRACKS[0].bpm, 113)
  assert.equal(GROOVE_TRACKS[1].bpm, 104)

  const hits = [], timers = new Set()
  t.mock.method(globalThis, 'setInterval', (fn) => { timers.add(fn); return fn })
  t.mock.method(globalThis, 'clearInterval', (fn) => timers.delete(fn))
  const param = () => ({ value: 0, setTargetAtTime(v) { this.value = v } })
  const node = () => ({ connect: (x) => x })
  const ctx = {
    currentTime: 0, sampleRate: 44100,
    createGain: () => ({ ...node(), gain: param() }),
    createStereoPanner: () => ({ ...node(), pan: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param(), gain: param() }),
    createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n), length: n }),
    createBufferSource: () => ({ ...node(), playbackRate: param(), start(time) { hits.push(time) } }),
  }
  const g = grooveRhythm(ctx)
  assert.equal(g.names.length, 6)
  assert.equal(g.names[4], 'Soweto Sunday')
  assert.equal(g.names[5], "Jozi '98")
  assert.equal(g.track(4), 4)
  assert.equal(g.bass(7), 7)
  g(true, 0.8)
  assert.equal(g.bpm, 113)
  for (let i = 0; i < 40; i++) { ctx.currentTime += 0.05; for (const fn of timers) fn() }
  assert.ok(hits.length > 10)
  g.track(5)
  for (let i = 0; i < 60; i++) { ctx.currentTime += 0.05; for (const fn of timers) fn() }
  assert.equal(g.bpm, 104)
  g(false)
})

test('boombox: cycles modes, syncs 113-BPM beat pulse, drops groove tips, and triggers late-night quiet-suburb complaints', () => {
  const b = createBoombox({ random: () => 0.3 })
  assert.equal(b.mode, 'off')
  assert.equal(b.cycle(), 'amapiano')
  assert.equal(b.bpm, 113)
  assert.ok(beatPulse(0, 113) > 0.9)
  assert.ok(bassGainDb(4, { slow: true }) > bassGainDb(0, { slow: true }))
  assert.ok(b.pose(0, { soundTier: 2, speed: 0 }).lift > 0)

  // Parked in Soweto daytime near walkers -> groove shouts + tip jar.
  const evs = []
  for (let i = 0; i < 60; i++) evs.push(...b.frame(0.2, { speed: 0, hour: 15, suburb: 'Orlando West', nearWalkers: 6, soundTier: 2 }))
  assert.ok(evs.some((e) => e.type === 'groove-shout'))
  assert.ok(evs.some((e) => e.type === 'groove-tip' && e.cash >= 150))
  assert.equal(b.airhorn().ok, true)
  assert.equal(b.airhorn().ok, false, 'cooldown enforced')

  // Late night in Sandton -> neighbour complaint then KSS warning.
  assert.equal(isQuietSuburb('Sandton'), true)
  const nightEvs = []
  for (let i = 0; i < 140; i++) nightEvs.push(...b.frame(0.2, { speed: 0, hour: 23, suburb: 'Sandton', nearWalkers: 2, soundTier: 3 }))
  assert.ok(nightEvs.some((e) => e.type === 'noise-complaint'))
  assert.ok(nightEvs.some((e) => e.type === 'noise-kss'))
  assert.equal(b.cycle(), 'kwaito')
  assert.equal(b.cycle(), 'off')
  assert.deepEqual(GROOVE_MODES, ['off', 'amapiano', 'kwaito'])
})

test('boomboxlife: plugin puts nearby walkers into ACT.dance and pays groove tips cleanly', () => {
  const paid = [], walkers = [
    { x: 6, z: 0, state: 'up', gone: false, act: 0, wait: 0, face: 0 },
    { x: 9, z: 2, state: 'up', gone: false, act: 0, wait: 0, face: 0 },
    { x: 7, z: -4, state: 'up', gone: false, act: 0, wait: 0, face: 0 },
  ]
  const h = {
    car: { x: 0, z: 0, y: 0, h: 0, speed: 0 },
    build: { vehicle: 0, glow: 2 },
    walkers: { people: walkers },
    streetTalk: { say() {} },
    suburbAt: () => ['Orlando East'],
    hour: 16, night: 0, now: 10,
    money: (n) => 'R' + n,
    random: () => 0.4,
    say() {}, showCallout() {},
    pay: (n) => paid.push(n),
    deeds: { add() {} },
    features: { get: () => null, run() {} },
    chase: { heat: 0 },
  }
  const life = createBoomboxLife(h)
  life.toggle('amapiano')
  assert.equal(life.active, true)
  for (let i = 0; i < 60; i++) life.frame(0.2)
  assert.ok(walkers.every((w) => w.act === 5))
  assert.ok(paid.length >= 1 && paid[0] >= 150)
  assert.ok(life.pose(10).lift >= 0)
  life.dispose()
})
