// Photo mode's camera and frames (public/photomode.js). The overlay itself is checked in a browser.
import test from 'node:test'
import assert from 'node:assert/strict'
import { FRAMES, LIMITS, LOOKS, fileName, frameRect, orbit, orbitFrom } from '../public/photomode.js'

const { hypot, abs, PI } = Math

test('the orbit puts the camera where it was, and turns about the focus', () => {
  const focus = { x: 100, y: 1.6, z: -40 }
  for (const cam of [{ x: 100, y: 4, z: -32 }, { x: 94, y: 2.2, z: -45 }, { x: 103, y: 9, z: -38 }]) {
    const o = orbitFrom(cam, focus), p = orbit(o, focus)
    assert.ok(hypot(p.x - cam.x, p.y - cam.y, p.z - cam.z) < 1e-6, JSON.stringify({ cam, p }))
  }
  // Behind a car heading north is +z; yaw half a turn puts the camera in front, as far away.
  const a = orbit({ yaw: 0, pitch: 0.2, dist: 8 }, focus), b = orbit({ yaw: PI, pitch: 0.2, dist: 8 }, focus)
  assert.ok(a.z > focus.z && b.z < focus.z)
  assert.ok(abs(hypot(a.x - focus.x, a.y - focus.y, a.z - focus.z) - 8) < 1e-9)
  // Too near, too far and below the ground are held to the limits.
  assert.equal(orbitFrom({ x: 100, y: 1.6, z: -39.9 }, focus).dist, LIMITS.dist[0])
  assert.equal(orbitFrom({ x: 100, y: 1.6, z: 500 }, focus).dist, LIMITS.dist[1])
  assert.equal(orbitFrom({ x: 100, y: -30, z: -39 }, focus).pitch, LIMITS.pitch[0])
})

test('frames keep the middle of the picture at their own shape', () => {
  for (const f of FRAMES) {
    for (const [w, h] of [[1920, 1080], [1280, 720], [800, 1200]]) {
      const r = frameRect(w, h, f)
      assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= w + 1e-9 && r.y + r.h <= h + 1e-9)
      if (f.aspect) assert.ok(abs(r.w / r.h - f.aspect) < 1e-9, `${f.id} at ${w}x${h}`)
      else assert.deepEqual(r, { x: 0, y: 0, w, h })
      assert.ok(abs(r.x + r.w / 2 - w / 2) < 1e-9 && abs(r.y + r.h / 2 - h / 2) < 1e-9, 'centred')
    }
  }
})

test('looks are plain CSS filters with names of our own; files are named by the time', () => {
  assert.equal(LOOKS[0].filter, 'none')
  const ids = new Set()
  for (const l of LOOKS) {
    assert.ok(!ids.has(l.id))
    ids.add(l.id)
    if (l.filter !== 'none') assert.match(l.filter, /^(\s*(sepia|saturate|contrast|brightness|grayscale|hue-rotate)\(-?[0-9.]+(deg)?\))+$/)
    // No film or camera makers' names.
    assert.doesNotMatch(l.name, /kodak|fuji|ilford|agfa|polaroid|leica|instagram/i)
  }
  assert.equal(fileName(new Date('2026-12-18T21:04:05Z')), 'kassie-20261218-210405.png')
})
