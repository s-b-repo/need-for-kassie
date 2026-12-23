// Drawing only the repeated things that can be seen. The street's props, distant cars, breakable stands and
// people are instanced: one draw for all of a kind, wherever they are, so three cannot leave out those
// behind the camera, and each shadow map drew every one within a kilometre. Here each such mesh is
// drawn through a stand-in whose instances are put in order every frame:
//
//   [ in the near shadow map | in the picture | in the middle map | in the far map | none of them ]
//
// each under the first that holds it, so a pass draws a shorter or longer run from the front. The tests are the renderer's own view volumes
// against each instance's bounding sphere, so the picture does not change; any camera this module does not
// know (the street mirror) still draws them all.
//
//   const cull = createInstanceCull({ scene, camera, sunLights: () => cascade lights, near first })
//   sight (optional, sight.js): leaves out of the picture what stands behind a building
//   cull.add(mesh, { slack })   mesh stays its owner's: count, matrices, colours and attributes are read from it
//   cull.enabled = false        draws everything again, for comparison
//   cull.dispose()
import * as THREE from './three.module.min.js'

const GONE = 255 // a free slot

// Which run each of `n` instances goes in: the first of `volumes` that holds it, or one past the last.
// A volume is six planes [a, b, c, d] with the inside positive, or null to leave it out.
// hidden(x, y, z, r): whether something covers the instance in the volume numbered `picture`.
// needless(x, y, z, r, k): whether its shadow would not be seen either, so that map k can do without it.
export function classify(out, n, matrices, centre, radius, volumes, hidden = null, picture = 1, needless = null) {
  const kinds = volumes.length
  for (let i = 0, o = 0; i < n; i++, o += 16) {
    const m = matrices
    const sx = m[o] * m[o] + m[o + 1] * m[o + 1] + m[o + 2] * m[o + 2]
    const sy = m[o + 4] * m[o + 4] + m[o + 5] * m[o + 5] + m[o + 6] * m[o + 6]
    const sz = m[o + 8] * m[o + 8] + m[o + 9] * m[o + 9] + m[o + 10] * m[o + 10]
    const s = Math.max(sx, sy, sz)
    if (s === 0) { out[i] = GONE; continue } // a free slot: scaled to nothing
    const x = m[o] * centre.x + m[o + 4] * centre.y + m[o + 8] * centre.z + m[o + 12]
    const y = m[o + 1] * centre.x + m[o + 5] * centre.y + m[o + 9] * centre.z + m[o + 13]
    const z = m[o + 2] * centre.x + m[o + 6] * centre.y + m[o + 10] * centre.z + m[o + 14]
    const r = radius * Math.sqrt(s)
    let k = 0
    for (; k < kinds; k++) {
      const planes = volumes[k]
      if (!planes) continue
      let j = 0
      for (; j < planes.length; j++) {
        const p = planes[j]
        if (p[0] * x + p[1] * y + p[2] * z + p[3] < -r) break
      }
      if (j === planes.length && !(k === picture && hidden?.(x, y, z, r))) break // inside every plane, and in sight
    }
    out[i] = k < kinds && k !== picture && needless?.(x, y, z, r, k) ? kinds : k
  }
  return out
}

const planesOf = (frustum, into) => {
  frustum.planes.forEach((p, i) => { const q = into[i]; q[0] = p.normal.x; q[1] = p.normal.y; q[2] = p.normal.z; q[3] = p.constant })
  return into
}

export function createInstanceCull({ scene, camera, sunLights = () => [], sight = null }) {
  const entries = new Map()
  const frustum = new THREE.Frustum(), clip = new THREE.Matrix4()
  const sixPlanes = () => Array.from({ length: 6 }, () => [0, 0, 0, 0])
  // The passes in the order of their runs: the near map, the picture, the middle map, the far map.
  const PICTURE = 1, passes = Array.from({ length: 4 }, () => ({ camera: null, planes: sixPlanes(), known: false }))
  const volumes = [], picture = [], down = new THREE.Vector3(), aim = new THREE.Vector3()
  // A thing smaller than a dot of a wide map leaves no shadow there worth the drawing. The near map takes them all.
  const dots = passes.map(() => 0)
  const needless = sight && ((x, y, z, r, k) => (k > PICTURE && r < dots[k] * 1.25) || sight.hidesShade(x, y, z, r, k ? 6 : 0))
  const next = new Int32Array(passes.length + 1)
  let place = new Int32Array(1024) // where each instance goes in the sorted copy
  let enabled = true
  const runOf = (cam) => passes.findIndex((p) => p.known && p.camera === cam)

  // Copies of what differs from instance to instance; everything else is shared with the owner's mesh.
  function twin(attribute) {
    const a = new THREE.InstancedBufferAttribute(new attribute.array.constructor(attribute.array.length), attribute.itemSize, attribute.normalized)
    a.setUsage(THREE.DynamicDrawUsage)
    return a
  }
  function add(mesh, { slack = 1 } = {}) {
    if (entries.has(mesh)) return
    const own = Object.entries(mesh.geometry.attributes).filter(([, a]) => a.isInstancedBufferAttribute)
    let geometry = mesh.geometry
    if (own.length) {
      geometry = new THREE.BufferGeometry()
      geometry.index = mesh.geometry.index
      for (const [k, a] of Object.entries(mesh.geometry.attributes)) geometry.setAttribute(k, a.isInstancedBufferAttribute ? twin(a) : a)
      geometry.groups = mesh.geometry.groups
    }
    if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere()
    const shown = new THREE.InstancedMesh(geometry, mesh.material, 1)
    shown.instanceMatrix = twin(mesh.instanceMatrix)
    shown.name = mesh.name
    shown.frustumCulled = false
    shown.matrixAutoUpdate = false
    const cap = mesh.instanceMatrix.count
    const e = { mesh, shown, own: own.map(([k]) => k), slack, kind: new Uint8Array(cap), was: new Uint8Array(cap), stamp: -1, n: -1, ends: [0, 0, 0, 0, 0], layers: mesh.layers.mask }
    shown.onBeforeRender = (r, s, cam) => { shown.count = e.ends[enabled && cam === camera ? PICTURE : passes.length] }
    shown.onBeforeShadow = (r, o, cam, shadowCamera) => { const run = enabled ? runOf(shadowCamera) : -1; shown.count = e.ends[run < 0 ? passes.length : run] }
    // The owner's mesh is kept out of every pass; what it is part of, and its visibility, still count.
    mesh.layers.mask = 0
    mesh.add(shown)
    e.forget = () => drop(mesh)
    mesh.addEventListener('dispose', e.forget)
    entries.set(mesh, e)
  }
  function drop(mesh) {
    const e = entries.get(mesh)
    if (!e) return
    entries.delete(mesh)
    mesh.removeEventListener('dispose', e.forget)
    mesh.remove(e.shown)
    mesh.layers.mask = e.layers
    e.shown.dispose()
    if (e.own.length) e.shown.geometry.dispose()
  }

  function sort(e) {
    const { mesh, shown, kind, was } = e, n = mesh.count
    shown.material = mesh.material
    shown.castShadow = mesh.castShadow
    shown.receiveShadow = mesh.receiveShadow
    shown.renderOrder = mesh.renderOrder
    shown.customDepthMaterial = mesh.customDepthMaterial
    const from = [mesh.instanceMatrix], to = [shown.instanceMatrix]
    if (mesh.instanceColor) {
      shown.instanceColor ??= twin(mesh.instanceColor)
      from.push(mesh.instanceColor); to.push(shown.instanceColor)
    }
    for (const k of e.own) { from.push(mesh.geometry.attributes[k]); to.push(shown.geometry.attributes[k]) }
    const ball = mesh.geometry.boundingSphere
    classify(kind, n, mesh.instanceMatrix.array, ball.center, ball.radius * e.slack, mesh.castShadow ? volumes : picture, sight?.enabled ? sight.hidesBall : null, PICTURE, sight?.enabled ? needless : null)
    let stamp = 0
    for (const a of from) stamp += a.version
    let same = stamp === e.stamp && n === e.n
    for (let i = 0; same && i < n; i++) same = kind[i] === was[i]
    if (same) return
    e.stamp = stamp; e.n = n
    if (place.length < n) place = new Int32Array(n * 2)
    was.set(kind.subarray(0, n))
    // Counted first, then each put straight in its place: one walk over the instances, not one per run.
    const runs = e.ends.length
    next.fill(0)
    for (let i = 0; i < n; i++) if (kind[i] < runs) next[kind[i]]++
    let k = 0
    for (let want = 0; want < runs; want++) {
      const many = next[want]
      next[want] = k
      e.ends[want] = k += many
    }
    for (let i = 0; i < n; i++) place[i] = kind[i] < runs ? next[kind[i]]++ : -1
    for (let j = 0; j < from.length; j++) {
      const size = from[j].itemSize, a = from[j].array, b = to[j].array
      for (let i = 0; i < n; i++) {
        if (place[i] < 0) continue
        for (let c = 0, p = i * size, q = place[i] * size; c < size; c++) b[q + c] = a[p + c]
      }
    }
    for (const a of to) { a.clearUpdateRanges(); a.addUpdateRange(0, k * a.itemSize); a.needsUpdate = true }
  }

  // Once the camera and the lights are where this picture has them, and before anything is sent to the GPU.
  const before = scene.onBeforeRender
  scene.onBeforeRender = function (renderer, s, cam, target) {
    before.call(this, renderer, s, cam, target)
    if (cam !== camera) return
    clip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    planesOf(frustum.setFromProjectionMatrix(clip), passes[PICTURE].planes)
    passes[PICTURE].known = true
    const lights = sunLights()
    if (lights[0]) down.setFromMatrixPosition(lights[0].target.matrixWorld).sub(aim.setFromMatrixPosition(lights[0].matrixWorld)).normalize()
    sight?.look(down)
    // Only of maps about to be drawn: a map that waits its turn must keep the matrix it was drawn with.
    lights.forEach((light, i) => {
      const p = passes[i ? i + 1 : 0], shadow = light.shadow
      if (!p || !shadow || !(shadow.autoUpdate || shadow.needsUpdate)) return
      shadow.updateMatrices(light)
      p.camera = shadow.camera
      p.known = true
      dots[passes.indexOf(p)] = (shadow.camera.right - shadow.camera.left) / shadow.mapSize.x
      planesOf(shadow.getFrustum(), p.planes)
    })
    passes.forEach((p, i) => { volumes[i] = p.known ? p.planes : null; picture[i] = i === PICTURE ? p.planes : null })
    for (const e of entries.values()) if (e.mesh.visible) sort(e)
  }

  return {
    add,
    has: (mesh) => entries.has(mesh),
    get enabled() { return enabled },
    set enabled(on) { enabled = !!on },
    // For tests: instances drawn in the near shadow map, the picture, the middle and far maps, and held.
    get counts() { return [...entries.values()].map((e) => ({ name: e.mesh.name, shade: e.ends[0], seen: e.ends[1], middle: e.ends[2], far: e.ends[3], all: e.ends[4] })) },
    dispose() {
      scene.onBeforeRender = before
      for (const mesh of [...entries.keys()]) drop(mesh)
    },
  }
}
