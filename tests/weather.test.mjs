import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { createWeather, kinds, sunVector } from '../public/weather.js'

function world() {
  const scene = new THREE.Scene()
  const renderer = { toneMapping: 0, toneMappingExposure: 1, shadowMap: {} }
  const camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.3, 4000)
  camera.position.set(0, 2, 0)
  scene.add(camera)
  const weather = createWeather({ scene, renderer, camera })
  const focus = new THREE.Vector3()
  const run = (seconds, each, dt = 0.1) => {
    for (let t = 0; t < seconds; t += dt) {
      weather.update(dt, focus)
      each?.()
    }
  }
  return { scene, renderer, camera, weather, focus, run }
}

test('lists the five kinds and starts clear in daylight', () => {
  assert.deepEqual(kinds, ['clear', 'cloudy', 'rain', 'storm', 'snow'])
  const { weather, renderer, scene } = world()
  assert.equal(weather.kind, 'clear')
  assert.equal(weather.grip, 1)
  assert.equal(weather.wetness, 0)
  assert.equal(weather.snow, 0)
  assert.equal(renderer.toneMapping, THREE.ACESFilmicToneMapping)
  assert.equal(renderer.shadowMap.enabled, true)
  assert.ok(scene.fog?.isFogExp2)
  assert.ok(weather.sun.isDirectionalLight && weather.sun.castShadow)
  assert.equal(weather.sun.shadow.mapSize.x, 2048)
  assert.equal(weather.sun.shadow.camera.right - weather.sun.shadow.camera.left, 180)
  assert.equal(weather.set('hail'), 'clear')
})

test('the sun rises in the east, passes north at noon and sets in the west', () => {
  const noon = sunVector(12)
  assert.ok(noon.y > 0.9, 'high at noon')
  assert.ok(noon.z < -0.1, 'north of the zenith (north is -Z)')
  assert.ok(Math.abs(noon.x) < 1e-9)
  assert.ok(Math.abs(noon.length() - 1) < 1e-9)
  assert.ok(sunVector(7).x > 0.5 && sunVector(17).x < -0.5)
  assert.ok(sunVector(0).y < -0.7)
  const { weather, focus } = world()
  weather.setTime(12)
  weather.update(0.016, focus)
  const light = weather.sun.position.clone().sub(weather.sun.target.position).normalize()
  assert.ok(light.y > 0.9 && light.z < -0.1)
  assert.ok(weather.sun.intensity > 2)
})

test('night eases from 0 at noon to 1 at midnight and the moon takes over', () => {
  const { weather, focus } = world()
  const at = (h) => {
    weather.setTime(h)
    weather.update(0.016, focus)
    return weather.night
  }
  assert.ok(at(12) < 0.001)
  assert.ok(at(0) > 0.999)
  let last = at(16),
    exposure = 0
  for (let h = 16; h <= 21; h += 0.05) {
    const n = at(h)
    assert.ok(n >= last - 1e-12, 'monotonic through dusk at ' + h)
    assert.ok(Number.isFinite(weather.sun.intensity) && weather.sun.intensity >= 0)
    last = n
  }
  assert.ok(last > 0.999)
  at(23)
  exposure = weather.sun.intensity
  assert.ok(exposure > 0.02 && exposure < 0.5, 'moonlight is dim but present')
  const moon = weather.sun.position.clone().sub(weather.sun.target.position).normalize()
  assert.ok(moon.y > 0.3)
  assert.equal(weather.setTime(25), 1)
  assert.equal(weather.time, 1)
})

test('rain soaks the road, lowers grip and it recovers when the sky clears', () => {
  const { weather, run } = world()
  weather.setTime(13)
  weather.set('rain')
  let last = 0
  run(4, () => {
    assert.ok(weather.wetness >= last)
    last = weather.wetness
  })
  assert.ok(weather.wetness > 0 && weather.wetness < 0.5, 'eases in rather than jumping')
  run(90)
  assert.ok(weather.wetness > 0.99)
  assert.ok(Math.abs(weather.grip - 0.72) < 0.01)
  weather.set('clear')
  run(8)
  assert.ok(weather.wetness < 1 && weather.wetness > 0.7, 'dries slowly')
  run(180)
  assert.equal(weather.wetness, 0)
  assert.equal(weather.grip, 1)
})

test('snow settles, lowers grip further than rain and melts', () => {
  const { weather, run } = world()
  weather.set('snow')
  run(140)
  assert.ok(weather.snow > 0.99)
  assert.ok(Math.abs(weather.grip - 0.45) < 0.01)
  weather.set('clear')
  run(400)
  assert.equal(weather.snow, 0)
  assert.ok(weather.grip > 0.99)
  weather.set('snow', true)
  assert.ok(weather.snow === 1 && Math.abs(weather.grip - 0.45) < 1e-9)
  weather.set('storm', true)
  assert.ok(weather.wetness === 1 && weather.snow === 0)
})

test('lightning flashes only in a storm and reports thunder', () => {
  const { weather, run } = world()
  const claps = []
  weather.onThunder = (delay, strength) => claps.push([delay, strength])
  for (const kind of ['clear', 'cloudy', 'rain', 'snow']) {
    weather.set(kind)
    run(40, () => assert.equal(weather.flash, 0))
  }
  assert.equal(claps.length, 0)
  weather.set('storm')
  let peak = 0,
    lit = 0
  const calm = weather.ambient.intensity
  run(90, () => {
    assert.ok(weather.flash >= 0 && weather.flash <= 1)
    peak = Math.max(peak, weather.flash)
    lit = Math.max(lit, weather.ambient.intensity)
  }, 1 / 60)
  assert.ok(claps.length >= 4, 'several strikes in 90 s')
  assert.ok(peak > 0.2 && lit > calm + 0.3)
  for (const [delay, strength] of claps) assert.ok(delay > 0 && delay < 20 && strength > 0 && strength <= 1)
  weather.set('clear', true)
  run(30, () => assert.equal(weather.flash, 0))
})

test('precipitation draws only while it falls and stays near the camera', () => {
  const { weather, run, scene, camera } = world()
  const rain = scene.getObjectByName('weather-rain'),
    snow = scene.getObjectByName('weather-snow')
  assert.ok(!rain.visible && !snow.visible)
  weather.set('rain', true)
  assert.ok(rain.visible && rain.geometry.instanceCount > 2000)
  const light = rain.geometry.instanceCount
  weather.set('storm', true)
  assert.ok(rain.geometry.instanceCount > light)
  assert.ok(!snow.visible)
  // Driving fast slants the streaks back towards the camera.
  const still = rain.material.uniforms.uStreak.value.clone()
  run(3, () => (camera.position.z -= 30 * 0.1))
  const moving = rain.material.uniforms.uStreak.value
  assert.ok(moving.z > still.z + 0.3 && moving.length() <= 2.21)
  weather.set('snow', true)
  assert.ok(snow.visible && !rain.visible)
  const offset = snow.material.uniforms.uOffsetA.value
  run(120)
  assert.ok(Math.abs(offset.x) <= 30 && Math.abs(offset.y) <= 20 && Math.abs(offset.z) <= 30)
})

test('updates add nothing to the scene, the shadow box follows the focus and dispose cleans up', () => {
  const scene = new THREE.Scene()
  const marker = new THREE.Object3D()
  scene.add(marker)
  const oldFog = (scene.fog = new THREE.Fog(0x123456, 1, 2))
  const renderer = { toneMapping: 0, toneMappingExposure: 1, shadowMap: {} }
  const weather = createWeather({ scene, renderer, camera: new THREE.PerspectiveCamera() })
  const count = scene.children.length
  assert.ok(count > 1 && count <= 7)
  const focus = new THREE.Vector3(48211.3, 0, -30990.7)
  for (const kind of kinds) {
    weather.set(kind)
    weather.setTime(kinds.indexOf(kind) * 5)
    for (let i = 0; i < 200; i++) weather.update(0.05, focus)
    assert.equal(scene.children.length, count)
    assert.ok(weather.sun.target.position.distanceTo(focus) < 0.2, 'texel snapping moves it under 20 cm')
    assert.ok(Math.abs(weather.sun.position.distanceTo(weather.sun.target.position) - 220) < 1e-6)
    for (const v of [weather.grip, weather.night, weather.wetness, weather.snow, scene.fog.density, renderer.toneMappingExposure])
      assert.ok(Number.isFinite(v))
  }
  assert.ok(renderer.toneMappingExposure > 0.8 && renderer.toneMappingExposure < 1.4)
  weather.dispose()
  assert.deepEqual(scene.children, [marker])
  assert.equal(scene.fog, oldFog)
  assert.equal(renderer.toneMapping, 0)
  assert.equal(renderer.toneMappingExposure, 1)
  weather.update(0.1, focus)
  weather.dispose()
})
