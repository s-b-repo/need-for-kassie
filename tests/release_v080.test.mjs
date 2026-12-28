import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { EventEmitter } from 'node:events'
import * as THREE from '../public/three.module.min.js'
import { buildCar, bodies, HEADLIGHT_STYLES } from '../public/cars3d.js'
import { factory, parts, later } from '../public/model.js'
import { createI2pDiscovery } from '../net/i2p.mjs'
import { createEmpire } from '../public/empire.js'

test('expanded customization catalogs keep backwards compatibility and new ranges', () => {
  assert.equal(parts.tint.length, 10)
  assert.equal(parts.coat.length, 10) // eight sold, two that the crews' last jobs give (contracts.js)
  assert.equal(parts.finish.length, 8)
  assert.equal(parts.calipers.length, 8)
  assert.equal(parts.glowZone.length, 6)
  assert.equal(parts.headlight.length, HEADLIGHT_STYLES.length)
  assert.ok(later.includes('glowZone') && later.includes('headlight'))
  assert.equal(parts.tint[0], 'Clear')
  assert.equal(parts.tint[2], 'Limo')
  assert.equal(parts.coat[0], 'Gloss')
  assert.equal(parts.coat[4], 'Chrome')
})

test('sideways, front, rear, and split-side underglow zones project cleanly and tint headlights', () => {
  const base = { ...factory[2], glow: 5 }
  const full = buildCar({ ...base, glowZone: 0 })
  const sides = buildCar({ ...base, glowZone: 1 })
  const front = buildCar({ ...base, glowZone: 2 })
  const rear = buildCar({ ...base, glowZone: 4 })
  const split = buildCar({ ...base, glowZone: 5 })
  const b = bodies[2]

  const zBounds = (car) => {
    const pos = car.getObjectByName('fx').geometry.attributes.position
    let minZ = Infinity, maxZ = -Infinity
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getY(i) - 0.05) < 0.01) {
        minZ = Math.min(minZ, pos.getZ(i))
        maxZ = Math.max(maxZ, pos.getZ(i))
      }
    }
    return { minZ, maxZ }
  }

  // Front nose faces -Z; rear bumper faces +Z.
  assert.ok(zBounds(front).maxZ < 0, 'front zone stays in front of car centre')
  assert.ok(zBounds(front).minZ < -b.length / 2 - 0.4, 'front glow extends past front lip')
  assert.ok(zBounds(rear).minZ > 0, 'rear zone stays behind car centre')
  assert.ok(zBounds(rear).maxZ > b.length / 2 + 0.4, 'rear glow extends past rear bumper')
  assert.ok(zBounds(sides).minZ > -b.length / 2 && zBounds(sides).maxZ < b.length / 2, 'sideways glow runs along sills')
  assert.ok(zBounds(full).maxZ > b.length / 2 + 0.4 && zBounds(full).minZ < -b.length / 2 - 0.4)

  // Split-side assigns distinct colours on left (-X) vs right (+X).
  const sp = split.getObjectByName('fx').geometry.attributes
  let leftR = 0, rightR = 0, lc = 0, rc = 0
  for (let i = 0; i < sp.position.count; i++) {
    if (Math.abs(sp.position.getY(i) - 0.05) > 0.01) continue
    if (sp.position.getX(i) < -0.5) { leftR += sp.color.getX(i); lc++ }
    if (sp.position.getX(i) > 0.5) { rightR += sp.color.getX(i); rc++ }
  }
  assert.ok(lc > 0 && rc > 0 && Math.abs(leftR / lc - rightR / rc) > 0.05, 'split side renders distinct left/right colours')

  // Headlight colour options set distinct beam hexes.
  const hal = buildCar({ ...base, headlight: 0 })
  const amb = buildCar({ ...base, headlight: 3 })
  assert.notEqual(hal.userData.headlightBeam, amb.userData.headlightBeam)

  // Wheel PBR attribute separates matte rubber (0) from metallic alloy rims (1).
  const rimAttr = hal.getObjectByName('wheels').geometry.attributes.rimMask
  assert.ok(rimAttr, 'wheel geometry includes rimMask attribute')
  const vals = Array.from(rimAttr.array)
  assert.ok(vals.includes(0) && vals.includes(1), 'wheel separates tyre rubber (0) and alloy rim (1)')

  for (const c of [full, sides, front, rear, split, hal, amb]) c.userData.dispose()
})

test('v0.8.0 logic bug regressions: world.js bindings, empire return value, i2p rejected session', async () => {
  const worldSrc = readFileSync('public/world.js', 'utf8')
  assert.ok(!worldSrc.includes('r.clean'), 'empire.launder uses r.net, never r.clean')
  assert.ok(!worldSrc.includes('entry.id.slice'), 'mod.list uses entry.peerId, never entry.id')
  assert.ok(!worldSrc.includes('EMPIRE_BIZ'), 'unused EMPIRE_BIZ import removed')
  assert.ok(worldSrc.includes('const cool = (1 + empire.perks().heatDecayBonus) *') && worldSrc.includes('coolChase(chase, dt, cool)'), 'heatDecayBonus uses factor >= 1')
  assert.ok(readFileSync('public/empireLife.js', 'utf8').includes("n.outcome === 'held'"), 'raid-expired checks the outcome')
  assert.ok(worldSrc.includes('Guild deposit refund'), 'guild deposit refunds wallet on failure or partial cap')

  const floraSrc = readFileSync('public/flora.js', 'utf8')
  assert.ok(floraSrc.includes('#ifdef FLORA_SHADED'), 'flora shader keeps vFloraRise inside VERTEX scope')

  // empire.js launder returns .net > 0 cleanly.
  const emp = createEmpire()
  const bought = emp.buy('plates', () => true)
  assert.ok(bought.ok)
  emp.tick(600, { heat: 0 })
  const l = emp.launder(1)
  assert.ok(l.ok && l.net > 0 && l.clean === undefined)

  // i2p SESSION STATUS error transitions status to unreachable.
  class FailSessionSocket extends EventEmitter {
    constructor() {
      super()
      this.connecting = false
      this.readyState = 'open'
    }
    write(chunk) {
      const s = String(chunk)
      if (s.startsWith('HELLO VERSION')) queueMicrotask(() => this.emit('data', Buffer.from('HELLO REPLY RESULT=OK VERSION=3.3\n')))
      if (s.startsWith('SESSION CREATE')) queueMicrotask(() => this.emit('data', Buffer.from('SESSION STATUS RESULT=CANT_REACH_PEER\n')))
    }
    destroy() { this.emit('close') }
  }
  const disc = createI2pDiscovery({ port: 7656, connectFn: () => new FailSessionSocket() })
  await disc.start()
  await new Promise((r) => setTimeout(r, 20))
  assert.equal(disc.stats().sessionReady, false)
  assert.equal(disc.stats().status, 'unreachable')
  disc.stop()
})

test('multi-platform release launchers and CI workflow exist', () => {
  for (const f of ['Launch-Windows.bat', 'Launch-macOS.command', 'Launch-Linux.sh', 'Play.sh', 'tools/build-release.mjs', '.github/workflows/release.yml']) {
    assert.ok(existsSync(f), `${f} must exist`)
  }
  const read = (f) => readFileSync(f, 'utf8')
  const ciYml = readFileSync('.github/workflows/release.yml', 'utf8')
  // Every launcher ends in launch.mjs, which knows the desktop runtime of each system (tests/launch.test.mjs).
  assert.ok(read('Launch-Windows.bat').includes('run.bat') && read('run.bat').includes('node launch.mjs %*'))
  for (const f of ['Launch-macOS.command', 'Launch-Linux.sh', 'Play.sh']) assert.ok(read(f).includes('run.sh'), f)
  assert.ok(read('run.sh').includes('/opt/homebrew/bin') && read('run.sh').includes('launch.mjs'))
  assert.ok(ciYml.includes('ubuntu-latest') && ciYml.includes('windows-latest') && /macos-(latest|15|14)/.test(ciYml))
})
