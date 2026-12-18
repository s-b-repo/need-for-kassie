import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { COAT, coats, lacquer, setCoat, finish } from '../public/carPaint.js'
import { buildCar } from '../public/cars3d.js'
import { factory } from '../public/model.js'

const host = () => ({
  uniforms: {},
  vertexShader: '#include <common>\nvoid main() {\n#include <begin_vertex>\n}',
  fragmentShader: '#include <common>\nvoid main() {\n#include <lights_fragment_end>\n}',
})

test('faces are sorted into trim, paint and glass by colour', () => {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(27), 3))
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array([1, 0, 0, 1, 0, 0, 1, 0, 0, 0.1, 0.1, 0.2, 0.1, 0.1, 0.2, 0.1, 0.1, 0.2, 0, 0, 0, 0, 0, 0, 0, 0, 0]), 3))
  coats(g, [1, 0, 0], [[0.1, 0.1, 0.2]])
  assert.deepEqual(Array.from(g.attributes.coat.array), [1, 1, 1, 2, 2, 2, 0, 0, 0])
  assert.deepEqual([COAT.trim, COAT.paint, COAT.glass], [0, 1, 2])
})

test('the lacquer adds one lobe to a standard material and keeps an earlier patch', () => {
  let earlier = 0
  const m = new THREE.MeshStandardMaterial()
  m.onBeforeCompile = () => earlier++
  lacquer(m, { mixed: true })
  const s = host()
  m.onBeforeCompile(s)
  assert.equal(earlier, 1)
  assert.ok('COAT_MIXED' in m.defines)
  assert.ok(s.vertexShader.includes('attribute float coat') && s.fragmentShader.includes('coatStreet(coatDir'))
  assert.ok(s.fragmentShader.indexOf('#include <lights_fragment_end>') < s.fragmentShader.indexOf('coatAmount'))
  setCoat(1.6, 0.5)
  assert.equal(s.uniforms.uCoatGain.value, 1.6)
  assert.equal(s.uniforms.uCoatNight.value, 0.5)
  assert.equal(finish.gain, 1.6)
  setCoat()
  const glass = lacquer(new THREE.MeshStandardMaterial(), { glass: true }), paint = lacquer(new THREE.MeshStandardMaterial())
  assert.equal(glass.defines.COAT_ALL, '2.0')
  assert.equal(paint.defines.COAT_ALL, '1.0')
  assert.notEqual(glass.customProgramCacheKey(), paint.customProgramCacheKey())
})

test('a hook set before the car is built is run on its paint', () => {
  let calls = 0
  finish.hook = (shader) => (calls++, shader)
  try {
    const m = lacquer(new THREE.MeshStandardMaterial())
    m.onBeforeCompile(host())
    assert.equal(calls, 1)
    assert.ok(m.customProgramCacheKey().endsWith('-lit'))
  } finally {
    finish.hook = null
  }
})

test('every car has paintwork and glass marked, at both levels of detail', () => {
  for (let vehicle = 0; vehicle < 9; vehicle++)
    for (const detail of [1, 0]) {
      const car = buildCar({ ...factory[vehicle], vehicle, paint: 3 }, { detail })
      const body = car.getObjectByName('body')
      const coat = Array.from(body.geometry.attributes.coat.array)
      assert.equal(coat.length, body.geometry.attributes.position.count)
      assert.ok(coat.filter((c) => c === COAT.paint).length > coat.length * 0.15, `vehicle ${vehicle} has paint`)
      assert.ok(coat.some((c) => c === COAT.trim), `vehicle ${vehicle} has matt trim`)
      // Each triangle is one thing.
      for (let i = 0; i < coat.length; i += 3) assert.ok(coat[i] === coat[i + 1] && coat[i] === coat[i + 2])
      if (!detail) assert.ok(coat.some((c) => c === COAT.glass), `vehicle ${vehicle} has glass in the low model`)
      car.userData.dispose()
    }
})
