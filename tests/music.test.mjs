import assert from 'node:assert/strict'
import { test } from 'node:test'
import { rhythm } from '../public/beat.js'

// Emulate the scheduling clock, recording source times and synthesized samples.
// Chromium OfflineAudioContext is used separately for end-to-end mix checks.
function render(t) {
  const hits = [], buffers = [], timers = new Set()
  t.mock.method(globalThis, 'setInterval', (tick) => {
    timers.add(tick)
    return tick
  })
  t.mock.method(globalThis, 'clearInterval', (tick) => timers.delete(tick))
  const param = () => ({ value: 0, setTargetAtTime(value) { this.value = value } })
  const node = () => ({ connect: (target) => target })
  const ctx = {
    currentTime: 0,
    sampleRate: 44100,
    createGain: () => ({ ...node(), gain: param() }),
    createStereoPanner: () => ({ ...node(), pan: param() }),
    createBiquadFilter: () => ({ ...node(), frequency: param(), Q: param() }),
    createBuffer(_, size) {
      const data = new Float32Array(size)
      buffers.push(data)
      return { getChannelData: () => data, length: size }
    },
    createBufferSource() {
      return {
        ...node(),
        playbackRate: param(),
        start(time) { hits.push({ time, rate: this.playbackRate.value, size: this.buffer.length }) },
      }
    },
  }
  const play = rhythm(ctx)
  function advance(seconds, jump = 0.045) {
    const end = ctx.currentTime + seconds
    while (ctx.currentTime < end) {
      ctx.currentTime += jump
      for (const tick of timers) tick()
    }
  }
  return { play, advance, ctx, hits, buffers, timers }
}
const bpm = [126, 122, 128, 112]
const bar = (track) => 240 / bpm[track]
// Voice lengths at 44.1 kHz identify which piece scheduled a hit.
const size = (seconds) => Math.ceil(44100 * seconds)
const kick = size(0.43), horn = size(0.69), pluck = size(0.66), wood = size(0.09), wail = size(0.9375), log = size(0.62)

test('synthesizes finite voices once and adds race layers without stacking timers', (t) => {
  const { play, advance, hits, buffers, timers } = render(t)
  play(false)
  assert.equal(buffers.length, 0)
  play(true)
  const voices = buffers.length
  assert.ok(voices > 0)
  for (const data of buffers) {
    assert.ok(data.every(Number.isFinite))
    assert.ok(data.some((x) => Math.abs(x) > 0.1))
    assert.equal(Math.abs(data[0]), 0)
    assert.ok(Math.abs(data.at(-1)) < 0.01)
  }
  advance(15)
  const calm = hits.length
  play(true, 1)
  play(true, 1)
  assert.equal(timers.size, 1)
  advance(15)
  assert.ok(hits.length - calm > calm)
  assert.ok(hits.every(({ time, rate }) => Number.isFinite(time) && rate > 0))
  play(false)
  assert.equal(timers.size, 0)
  play(true)
  assert.equal(buffers.length, voices)
  play(false)
})

test('a delayed scheduler skips missed beats and muting stops scheduling', (t) => {
  const { play, advance, ctx, hits } = render(t)
  play(true, 1)
  advance(130)
  const before = hits.length
  advance(20, 20)
  const after = hits.slice(before)
  assert.ok(after.length < 30)
  assert.ok(after.every(({ time }) => time >= ctx.currentTime))
  play(false)
  const muted = hits.length
  advance(8)
  assert.equal(hits.length, muted)
})

test('offers four named tracks and clamps the selection', (t) => {
  const { play, hits, buffers, timers } = render(t)
  assert.deepEqual(play.names, ['Last taxi', 'Robots on amber', 'Blue lights behind', 'Garage lights'])
  assert.equal(play.names.length, 4)
  assert.equal(play.current, 0)
  assert.equal(play.track(1), 1)
  assert.equal(play.current, 1)
  for (const [value, expected] of [[99, 3], [-3, 0], [Infinity, 3], [NaN, 0], ['x', 0], [1.4, 1], [undefined, 0]]) {
    play.track(value)
    assert.equal(play.current, expected)
  }
  // Selecting while stopped renders and schedules nothing.
  assert.equal(buffers.length, 0)
  assert.equal(hits.length, 0)
  assert.equal(timers.size, 0)
})

for (const track of [0, 1, 2, 3])
  test(`track ${track} plays its whole form with finite, bounded scheduling`, (t) => {
    const { play, advance, ctx, hits, buffers, timers } = render(t)
    play.track(track)
    play(true)
    const voices = buffers.length
    assert.ok(voices >= 11)
    for (const data of buffers) {
      assert.ok(data.every(Number.isFinite))
      assert.ok(data.some((x) => Math.abs(x) > 0.1))
      assert.equal(Math.abs(data[0]), 0)
      assert.ok(Math.abs(data.at(-1)) < 0.01)
    }
    const counts = []
    for (const intensity of [0, 1]) {
      play(true, intensity)
      const from = hits.length, origin = ctx.currentTime
      advance(64 * bar(track))
      const heard = hits.slice(from)
      assert.ok(heard.every(({ time, rate }) => Number.isFinite(time) && time >= 0 && rate > 0.2 && rate < 4.01))
      const bars = new Map()
      for (const { time } of heard) {
        const k = Math.floor((time - origin) / bar(track))
        bars.set(k, (bars.get(k) ?? 0) + 1)
      }
      // Every bar sounds, and none floods the audio graph.
      assert.ok(bars.size >= 64)
      assert.ok(Math.max(...bars.values()) <= 48)
      counts.push(heard.length / 64)
    }
    assert.ok(counts[1] > counts[0] * 1.2)
    assert.ok(counts[1] <= 42)
    // Each new piece stays within about forty sources a bar at full intensity.
    if (track) assert.ok(counts[1] <= 40)
    // Every voice was rendered up front. Nothing is synthesized while the music runs.
    assert.equal(buffers.length, voices)
    assert.equal(timers.size, 1)
    assert.ok(hits.some((h) => h.size === [horn, wood, wail, log][track]))
    play(false)
  })

test('a new selection takes over on the next bar line with a single timer', (t) => {
  const { play, advance, ctx, hits, buffers, timers } = render(t)
  play(true, 1)
  advance(5.3)
  const origin = hits[0].time
  const asked = ctx.currentTime
  const before = buffers.length
  play.track(1)
  // The new voices are ready before their first bar arrives.
  assert.ok(buffers.length > before)
  const ready = buffers.length
  assert.equal(play.current, 1)
  assert.equal(timers.size, 1)
  advance(6)
  assert.equal(timers.size, 1)
  assert.equal(buffers.length, ready)
  const first = hits.find((h) => h.size === wood)
  const step = 15 / bpm[1]
  // The wooden clock enters two sixteenths after its bar line, at the new tempo.
  const line = first.time - 2 * step
  const bars = (line - origin) / bar(0)
  assert.ok(Math.abs(bars - Math.round(bars)) < 1e-6)
  assert.ok(line >= asked && line - asked <= bar(0) + 0.3)
  assert.ok(hits.some((h) => h.size === kick && Math.abs(h.time - line) < 1e-9))
  // Only echoes of the old call may ring past the line. No gap opens before it.
  const old = hits.filter((h) => (h.size === horn || h.size === pluck) && h.time > line + 7 * 15 / bpm[0])
  assert.equal(old.length, 0)
  const gap = hits.filter((h) => h.time > line - bar(0) && h.time < line)
  assert.ok(gap.length > 15)
  const after = hits.filter((h) => h.size === kick && h.time > line + 1e-9).slice(0, 4)
  for (const h of after) {
    const steps = (h.time - line) / step
    assert.ok(Math.abs(steps - Math.round(steps)) < 1e-6)
  }

  // Selecting twice within one bar keeps only the last choice.
  play.track(0)
  play.track(2)
  advance(4)
  assert.equal(timers.size, 1)
  assert.equal(play.current, 2)
  const mark = hits.length
  advance(12)
  assert.ok(hits.slice(mark).some((h) => h.size === wail))
  assert.ok(!hits.slice(mark).some((h) => h.size === wood || h.size === horn))
  play(false)
  assert.equal(timers.size, 0)
})

test('a track chosen while stopped starts from its first bar', (t) => {
  const { play, advance, ctx, hits, buffers, timers } = render(t)
  play(true)
  advance(3)
  // Stop before the pending bar line arrives. The old piece must not resume.
  play.track(2)
  play(false)
  advance(1)
  const mark = hits.length
  const rendered = buffers.length
  play.track(1)
  assert.equal(buffers.length, rendered)
  assert.equal(hits.length, mark)
  play(true)
  assert.equal(timers.size, 1)
  const start = hits[mark].time
  assert.ok(start >= ctx.currentTime)
  advance(8)
  const heard = hits.slice(mark)
  assert.ok(heard.some((h) => h.size === kick && h.time === start))
  assert.ok(heard.some((h) => h.size === wood && Math.abs(h.time - start - 2 * 15 / bpm[1]) < 1e-9))
  assert.ok(!heard.some((h) => h.size === horn || h.size === pluck || h.size === wail))
  play(false)
})
