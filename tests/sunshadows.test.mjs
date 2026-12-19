// Cascaded sun shadows (public/sunshadows.js): materials are set up as they are drawn, keep their own
// shader patches and program keys, and are put back as they were.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { createSunShadows, lit } from '../public/sunshadows.js'

function rig() {
  const scene = new THREE.Scene(), other = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(62, 16 / 9, 0.3, 6000)
  camera.position.set(0, 2, 0)
  camera.updateMatrixWorld()
  const sun = new THREE.DirectionalLight(0xffeedd, 3)
  sun.castShadow = true
  scene.add(sun)
  const drawn = []
  const renderer = { renderBufferDirect(cam, where, geometry, material) { drawn.push(material) } }
  const draw = (where, material) => renderer.renderBufferDirect(camera, where, null, material, null, null)
  return { scene, other, camera, sun, renderer, draw, drawn }
}
const compile = (m) => {
  const shader = { uniforms: {}, vertexShader: 'v', fragmentShader: 'f' }
  m.onBeforeCompile(shader, null)
  return shader
}

test('lit materials are set up when first drawn in the world, keeping their own patch', () => {
  const r = rig()
  const shadows = createSunShadows({ renderer: r.renderer, scene: r.scene, camera: r.camera, sun: r.sun })
  const a = new THREE.MeshStandardMaterial(), b = new THREE.MeshStandardMaterial(), flat = new THREE.MeshBasicMaterial()
  a.onBeforeCompile = (s) => { s.fragmentShader += ' patched-a' }
  b.onBeforeCompile = (s) => { s.fragmentShader += ' patched-b' }
  const keyB = b.customProgramCacheKey()
  for (const m of [a, b, flat]) r.draw(r.scene, m)
  assert.equal(r.drawn.length, 3, 'every draw still reaches the renderer')
  assert.equal(shadows.adopted, 2)
  assert.equal(a.defines.USE_CSM, 1)
  assert.equal(a.defines.CSM_CASCADES, 3)
  assert.equal(flat.defines?.USE_CSM, undefined, 'unlit materials are left alone')
  const s = compile(a)
  assert.match(s.fragmentShader, /patched-a$/)
  assert.ok(s.uniforms.CSM_cascades && s.uniforms.shadowFar, 'CSM uniforms added after the own patch')
  // Two differently patched materials must not share a compiled program.
  assert.notEqual(a.customProgramCacheKey(), b.customProgramCacheKey())
  assert.equal(b.customProgramCacheKey(), 'csm:' + keyB)
  shadows.dispose()
})

test('only the world scene is touched, and the sun hands over to the cascades', () => {
  const r = rig()
  const shadows = createSunShadows({ renderer: r.renderer, scene: r.scene, camera: r.camera, sun: r.sun })
  const m = new THREE.MeshLambertMaterial()
  r.draw(r.other, m)
  assert.equal(shadows.adopted, 0, 'a cut scene or garage scene is not set up')
  assert.equal(r.sun.visible, false)
  assert.equal(r.sun.castShadow, false)
  r.sun.color.set(0xff8040)
  r.sun.intensity = 1.7
  shadows.update(new THREE.Vector3(1, 1, 0))
  for (const light of shadows.csm.lights) {
    assert.equal(light.intensity, 1.7)
    assert.equal(light.color.getHex(), 0xff8040)
    assert.ok(light.castShadow)
  }
  assert.ok(shadows.csm.lightDirection.y < 0 && shadows.csm.lightDirection.x < 0, 'light shines away from the sun')
  shadows.dispose()
  assert.equal(r.sun.visible, true)
  assert.equal(r.sun.castShadow, true)
  assert.equal(r.scene.children.filter((o) => o.name === 'sun-cascade').length, 0)
})

test('dispose puts every material and the renderer back as they were', () => {
  const r = rig()
  const before = r.renderer.renderBufferDirect
  const shadows = createSunShadows({ renderer: r.renderer, scene: r.scene, camera: r.camera, sun: r.sun })
  const patched = new THREE.MeshStandardMaterial(), plain = new THREE.MeshPhongMaterial()
  const own = (s) => { s.fragmentShader += ' own' }
  patched.onBeforeCompile = own
  patched.customProgramCacheKey = () => 'mine'
  r.draw(r.scene, patched)
  r.draw(r.scene, plain)
  shadows.dispose()
  assert.equal(r.renderer.renderBufferDirect, before)
  assert.equal(patched.onBeforeCompile, own)
  assert.equal(patched.customProgramCacheKey(), 'mine')
  assert.equal(Object.hasOwn(plain, 'onBeforeCompile'), false)
  assert.equal(Object.hasOwn(plain, 'customProgramCacheKey'), false)
  for (const m of [patched, plain]) assert.equal('USE_CSM' in m.defines, false)
})

test('a disposed material is restored, and set up again if drawn again', () => {
  const r = rig()
  const shadows = createSunShadows({ renderer: r.renderer, scene: r.scene, camera: r.camera, sun: r.sun })
  const m = new THREE.MeshStandardMaterial()
  r.draw(r.scene, m)
  assert.equal(shadows.adopted, 1)
  m.dispose()
  assert.equal(shadows.adopted, 0)
  assert.equal('USE_CSM' in m.defines, false)
  r.draw(r.scene, m)
  assert.equal(shadows.adopted, 1)
  assert.equal(m.defines.USE_CSM, 1)
  shadows.dispose()
})

test('lit() knows which materials three lights', () => {
  assert.ok(lit(new THREE.MeshStandardMaterial()))
  assert.ok(lit(new THREE.MeshPhysicalMaterial()))
  assert.ok(lit(new THREE.MeshLambertMaterial()))
  assert.ok(lit(new THREE.ShaderMaterial({ lights: true, uniforms: THREE.UniformsLib.lights })))
  assert.ok(!lit(new THREE.ShaderMaterial()))
  assert.ok(!lit(new THREE.MeshBasicMaterial()))
  assert.ok(!lit(new THREE.PointsMaterial()))
  assert.ok(!lit(null))
})
