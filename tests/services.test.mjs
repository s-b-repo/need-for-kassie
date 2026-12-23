// The garage's show-only vehicles (services.js) and the ministerial cars' four antennas (cars3d.js official).
import test from 'node:test'
import assert from 'node:assert/strict'
import { SERVICES, serviceOf } from '../public/services.js'
import { BUILDS, SALOON, TIERS } from '../public/bluelights.js'
import { UNIT_MODELS, FIRM_MODELS } from '../public/units3d.js'
import { buildCar, bodies } from '../public/cars3d.js'

test('the garage shows every KSS unit, firm and ministerial car, each once', () => {
  assert.deepEqual(SERVICES.map((s) => s.id), ['kss', 'security', 'ministerial'])
  const all = SERVICES.flatMap((s) => s.units)
  assert.equal(new Set(all.map((u) => u.id)).size, all.length)
  for (const u of all) {
    assert.ok(u.name && u.body && u.about && bodies[u.build.vehicle], u.id)
    assert.ok(serviceOf(u).units.includes(u))
  }
  assert.deepEqual(all.filter((u) => u.model).map((u) => u.model).sort(), [...Object.keys(UNIT_MODELS), ...Object.keys(FIRM_MODELS)].sort())
})

test('every ministerial car carries exactly four antennas above its roof, near and far', () => {
  for (const build of [BUILDS.principal, BUILDS.backup, SALOON])
    for (const detail of [0, 1, 2]) {
      const found = []
      const car = buildCar(build, { detail }), roof = bodies[build.vehicle].height
      car.traverse((o) => {
        const p = o.isMesh && o.name !== 'fx' && o.geometry.attributes.position
        if (!p) return
        for (let i = 0; i < p.count; i++) {
          if (p.getY(i) < roof + 0.5) continue
          const x = p.getX(i), z = p.getZ(i)
          if (!found.some((f) => Math.hypot(f[0] - x, f[1] - z) < 0.1)) found.push([x, z])
        }
      })
      assert.equal(found.length, 4, build.vehicle + ' at detail ' + detail)
      car.userData.dispose?.()
    }
  assert.ok([BUILDS.principal, BUILDS.backup].every((b) => [16, 18].includes(b.vehicle)), 'some are 4x4s')
})

test('the deputy rides in the saloon', () => {
  assert.equal(TIERS.deputy.builds.principal, SALOON)
})
