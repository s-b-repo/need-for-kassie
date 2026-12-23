// The instance culling must not change what is drawn: checked against the plain test of every instance.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { createInstanceCull } from '../public/instanceCull.js'

const rng = (s) => () => ((s = (s * 16807) % 2147483647) / 2147483647)

function world(n = 400) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 16 / 9, 0.1, 500), r = rng(7)
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 2, 1).translate(0, 1, 0), new THREE.MeshBasicMaterial(), n)
  mesh.geometry.setAttribute('aTag', new THREE.InstancedBufferAttribute(new Float32Array(n), 1))
  mesh.castShadow = true
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3()
  for (let i = 0; i < n; i++) {
    m.compose(new THREE.Vector3((r() - 0.5) * 300, r() * 4, (r() - 0.5) * 300), q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, r() * 6), s.setScalar(i % 11 === 0 ? 0 : 0.5 + r()))
    mesh.setMatrixAt(i, m)
    mesh.setColorAt(i, new THREE.Color(i / n, 0, 0))
    mesh.geometry.attributes.aTag.array[i] = i
  }
  scene.add(mesh)
  const lights = [25, 60, 110].map((half) => {
    const light = new THREE.DirectionalLight()
    light.position.set(20, 40, 10)
    light.shadow.camera.left = light.shadow.camera.bottom = -half
    light.shadow.camera.right = light.shadow.camera.top = half
    light.shadow.camera.updateProjectionMatrix()
    light.shadow.autoUpdate = false
    light.shadow.needsUpdate = true
    scene.add(light, light.target)
    return light
  })
  const cull = createInstanceCull({ scene, camera, sunLights: () => lights })
  cull.add(mesh)
  const frame = () => { scene.updateMatrixWorld(); camera.updateMatrixWorld(); scene.onBeforeRender(null, scene, camera, null) }
  return { scene, camera, mesh, lights, cull, frame, shown: mesh.children[0] }
}
const tagsOf = (shown, n) => new Set(Array.from(shown.geometry.attributes.aTag.array.slice(0, n)))

test('every instance any corner of which is in view, or in a shadow map, is drawn there', () => {
  const { camera, mesh, lights, cull, frame, shown } = world()
  const p = new THREE.Vector3(), m = new THREE.Matrix4(), corners = mesh.geometry.attributes.position
  for (let turn = 0; turn < 12; turn++) {
    camera.position.set(turn * 3 - 15, 2, 5)
    camera.rotation.y = turn * 0.55
    frame()
    const c = cull.counts[0], seen = tagsOf(shown, c.seen), shade = [c.shade, c.middle, c.far].map((n) => tagsOf(shown, n)), all = tagsOf(shown, c.all)
    const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse))
    const suns = lights.map((l) => l.shadow.getFrustum())
    let must = 0
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m)
      const real = m.elements[5] !== 0
      assert.equal(all.has(i), real, 'every real instance is held for the other passes')
      if (!real) continue
      for (let k = 0; k < corners.count; k++) {
        p.fromBufferAttribute(corners, k).applyMatrix4(m)
        if (view.containsPoint(p)) { must++; assert.ok(seen.has(i), 'in view: ' + i) }
        suns.forEach((s, j) => { if (s.containsPoint(p)) assert.ok(shade[j].has(i), 'in shadow map ' + j + ': ' + i) })
      }
    }
    assert.ok(must > 0)
    assert.ok(c.seen < c.all * 0.7, 'and a good part of the rest is left out')
  }
})

test('each drawn instance keeps its own matrix, colour and attributes', () => {
  const { mesh, frame, shown, cull } = world()
  frame()
  const check = () => {
    for (let k = 0; k < cull.counts[0].all; k++) {
      const i = shown.geometry.attributes.aTag.array[k]
      assert.deepEqual(shown.instanceMatrix.array.slice(16 * k, 16 * k + 16), mesh.instanceMatrix.array.slice(16 * i, 16 * i + 16))
      assert.equal(shown.instanceColor.array[3 * k], mesh.instanceColor.array[3 * i])
    }
  }
  check()
  // A change by the owner, flagged the usual way, is taken over.
  mesh.setMatrixAt(5, new THREE.Matrix4().makeTranslation(1, 2, 3))
  mesh.instanceMatrix.needsUpdate = true
  mesh.count = 300
  frame()
  check()
  assert.ok(cull.counts[0].all <= 300)
})

test('a camera that is not the player\'s draws every instance, and so does switching it off', () => {
  const { scene, camera, frame, shown, cull } = world()
  frame()
  const { seen, all } = cull.counts[0]
  shown.onBeforeRender(null, scene, new THREE.PerspectiveCamera())
  assert.equal(shown.count, all)
  shown.onBeforeRender(null, scene, camera)
  assert.equal(shown.count, seen)
  cull.enabled = false
  shown.onBeforeRender(null, scene, camera)
  assert.equal(shown.count, all)
  shown.onBeforeShadow(null, null, camera, new THREE.OrthographicCamera())
  assert.equal(shown.count, all)
})

test('disposing hands the meshes back as they were', () => {
  const { scene, mesh, cull, shown } = world()
  assert.equal(mesh.layers.mask, 0)
  cull.dispose()
  assert.equal(mesh.layers.mask, 1)
  assert.equal(shown.parent, null)
  assert.equal(scene.onBeforeRender, THREE.Scene.prototype.onBeforeRender)
})

test('a shadow map waiting its turn keeps the matrix it was drawn with', () => {
  const { lights, frame, camera, shown, cull } = world()
  frame()
  const was = lights[2].shadow.matrix.clone()
  lights[2].shadow.needsUpdate = false
  lights[2].position.x += 30
  frame()
  assert.ok(lights[2].shadow.matrix.equals(was))
  shown.onBeforeShadow(null, null, camera, lights[0].shadow.camera)
  assert.equal(shown.count, cull.counts[0].shade)
  shown.onBeforeShadow(null, null, camera, lights[1].shadow.camera)
  assert.equal(shown.count, cull.counts[0].middle)
})
