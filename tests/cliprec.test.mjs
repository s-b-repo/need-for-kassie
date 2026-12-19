// Clip recording (public/cliprec.js). Encoding needs the browser's WebCodecs; here the naming, the
// frame pacing and the behaviour without an encoder are checked. The game's run is checked headless.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { clipName, slotOf, createClipRecorder, LIMIT } from '../public/cliprec.js'

test('clips are named by the time they were saved', () => {
  assert.equal(clipName(new Date(2026, 11, 19, 7, 5, 9)), 'need-for-kassie-2026-12-19-070509.mp4')
  assert.match(clipName(), /^need-for-kassie-\d{4}-\d\d-\d\d-\d{6}\.mp4$/)
})

test('frames are taken at most fps times a second', () => {
  const seen = new Set()
  for (let ms = 0; ms < 1000; ms += 1000 / 144) seen.add(slotOf(ms / 1000, 30))
  assert.equal(seen.size, 30, 'a 144 Hz game gives 30 frames a second')
  assert.equal(slotOf(1 / 30, 30), 1, 'a frame boundary is not lost to rounding')
  assert.equal(slotOf(0, 30), 0)
})

test('without a video encoder it declines to start and does nothing', async () => {
  const clip = createClipRecorder({ canvas: { width: 1600, height: 900 } })
  assert.equal(await clip.start(), false)
  assert.equal(clip.recording, false)
  clip.frame()
  assert.equal(await clip.stop(), null)
  assert.equal(LIMIT, 180)
})
