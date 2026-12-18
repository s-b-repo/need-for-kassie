// Blood on the ground where a car hits someone: a spray of drops along the line they were thrown,
// a smear where the body slid, and a pool that spreads under someone who stays down. Flat decals
// in one instanced draw, with a shared atlas of four shapes made here in code. The oldest stain
// makes way for a new one once all are in use.
//
// World axes: X east, Z south (north is -Z), Y up, 1 unit = 1 m.
import * as THREE from './three.module.min.js'

const SPLAT = 0, POOL = 1, DROP = 2, SMEAR = 3
const CELL = 64

function rng(seed) {
  let a = seed >>> 0 || 1
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// A 2 x 2 atlas: splat, pool, drop, smear. White with the shape in alpha; the colour is per stain.
function atlas() {
  const size = CELL * 2, data = new Uint8Array(size * size * 4), r = rng(7)
  const wave = (n) => Array.from({ length: n }, () => [r() * 6.283, 0.3 + r() * 0.7])
  const shapes = [
    { lobes: wave(9), base: 0.3, spike: 0.22, dots: 9 },
    { lobes: wave(5), base: 0.42, spike: 0.05, dots: 2 },
    { lobes: wave(4), base: 0.26, spike: 0.06, dots: 4 },
    { lobes: wave(3), base: 0.3, spike: 0.04, dots: 0, long: true },
  ]
  const dots = shapes.map((s) => Array.from({ length: s.dots }, () => {
    const a = r() * 6.283, d = 0.32 + r() * 0.14
    return [Math.cos(a) * d, Math.sin(a) * d, 0.015 + r() * 0.04]
  }))
  for (let k = 0; k < 4; k++) {
    const s = shapes[k], ox = (k % 2) * CELL, oy = Math.floor(k / 2) * CELL
    for (let y = 0; y < CELL; y++)
      for (let x = 0; x < CELL; x++) {
        // u, v in -0.5..0.5 across the cell; a smear is a streak along v.
        let u = (x + 0.5) / CELL - 0.5, v = (y + 0.5) / CELL - 0.5
        if (s.long) u *= 2.6
        const a = Math.atan2(v, u), d = Math.hypot(u, v)
        let edge = s.base
        for (const [p, w] of s.lobes) edge += s.spike * w * Math.sin(a * 3 + p) ** 8 + 0.02 * w * Math.sin(a * 7 + p)
        let alpha = Math.min(1, Math.max(0, (edge - d) / 0.025))
        if (s.long) alpha *= 0.55 + 0.45 * Math.abs(Math.sin(u * 40 + Math.sin(v * 9) * 2)) // drag streaks
        for (const [cx, cy, cr] of dots[k]) alpha = Math.max(alpha, Math.min(1, Math.max(0, (cr - Math.hypot(u - cx, v - cy)) / 0.01)))
        // Thicker, darker in the middle, thinner at the rim.
        const shade = 150 + 105 * Math.min(1, d / Math.max(0.05, edge))
        const i = ((oy + y) * size + ox + x) * 4
        data[i] = data[i + 1] = data[i + 2] = Math.round(shade)
        data[i + 3] = Math.round(alpha * 255)
      }
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat)
  t.colorSpace = THREE.SRGBColorSpace
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}

export function createBlood(scene, { cap = 240, random = Math.random } = {}) {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const cells = new Float32Array(cap * 2)
  geometry.setAttribute('aCell', new THREE.InstancedBufferAttribute(cells, 2))
  const map = atlas()
  // Wet blood catches the light; it dries matt and dark (see update()).
  const material = new THREE.MeshStandardMaterial({
    map, transparent: true, depthWrite: false, roughness: 0.28, metalness: 0,
    polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3,
  })
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 aCell;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\n#ifdef USE_MAP\n  vMapUv = vMapUv * 0.5 + aCell;\n#endif')
  }
  const mesh = new THREE.InstancedMesh(geometry, material, cap)
  mesh.name = 'blood'
  mesh.count = 0
  mesh.frustumCulled = false
  mesh.renderOrder = 1
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  scene.add(mesh)

  const stains = [] // { x, y, z, h, w, l, grow, to, age }, index = instance slot
  let next = 0
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0)
  const at = new THREE.Vector3(), size = new THREE.Vector3(), colour = new THREE.Color()

  function place(i) {
    const s = stains[i], k = s.grow < 1 ? s.from + (1 - s.from) * (1 - (1 - s.grow) ** 2) : 1
    m4.compose(at.set(s.x, s.y + 0.018 + (i % 7) * 0.0012, s.z), q.setFromAxisAngle(up, s.h), size.set(s.w * k, 1, s.l * k))
    mesh.setMatrixAt(i, m4)
    mesh.instanceMatrix.needsUpdate = true
  }
  // kind: one of the four shapes. w, l: size across and along h. spread: seconds to grow to full
  // size from `from` of it (0 for at once).
  function add(kind, x, y, z, h, w, l, spread = 0, from = 1) {
    const i = next
    next = (next + 1) % cap
    // Fresh: a deep wet red (linear values), a little different every time.
    const tone = [0.16 + random() * 0.07, 0.003 + random() * 0.004, 0.005 + random() * 0.004]
    stains[i] = { x, y, z, h, w, l, grow: spread > 0 ? 0 : 1, rate: spread > 0 ? 1 / spread : 0, from, age: 0, tone }
    cells[i * 2] = (kind % 2) * 0.5
    cells[i * 2 + 1] = Math.floor(kind / 2) * 0.5
    geometry.attributes.aCell.needsUpdate = true
    mesh.setColorAt(i, colour.setRGB(...tone))
    mesh.instanceColor.needsUpdate = true
    mesh.count = Math.max(mesh.count, i + 1)
    place(i)
    return i
  }

  // Someone struck at `speed` m/s by a car moving (vx, vz): drops flung along the way, the
  // faster the further, and a splat where they were hit.
  function spatter(x, y, z, vx, vz, speed) {
    const v = Math.hypot(vx, vz) || 1, dx = vx / v, dz = vz / v, h = Math.atan2(dx, dz)
    add(SPLAT, x, y, z, random() * 6.28, 0.7 + speed * 0.04, 0.7 + speed * 0.04)
    const n = Math.min(14, 3 + Math.floor(speed / 2.5)), reach = 1 + speed * 0.45
    for (let k = 0; k < n; k++) {
      const d = reach * (0.15 + 0.85 * random()), side = (random() - 0.5) * (0.6 + d * 0.35)
      const s = 0.12 + random() * 0.32 * (1 - d / (reach * 1.3))
      add(random() < 0.25 ? SPLAT : DROP, x + dx * d - dz * side, y, z + dz * d + dx * side, random() * 6.28, s, s)
    }
    if (speed > 9) add(SMEAR, x + dx * reach * 0.5, y, z + dz * reach * 0.5, h, 0.45, reach * 0.8)
  }
  // Where a body came to rest, lying along heading h (radians, the way the head points). A pool
  // spreads underneath over the next half minute; someone who will get up leaves a smaller one.
  function pool(x, y, z, h, { stays = true, speed = 10 } = {}) {
    const big = stays ? 1.1 + random() * 0.5 : 0.35 + random() * 0.2
    add(POOL, x, y, z, h + (random() - 0.5) * 0.6, big * 1.1, big * 1.45, stays ? 30 : 6, 0.15)
    // The slide that brought them here.
    if (speed > 6) add(SMEAR, x - Math.sin(h) * 1.6, y, z - Math.cos(h) * 1.6, h, 0.55, 2.2 + speed * 0.06)
  }

  // Pools spread; every stain darkens and turns matt-brown as it dries over a few minutes.
  let tick = 0
  function update(dt) {
    if (!(dt > 0)) return
    let tinted = false
    tick++
    for (let i = 0; i < stains.length; i++) {
      const s = stains[i]
      s.age += dt
      if (s.grow < 1) {
        s.grow = Math.min(1, s.grow + s.rate * dt)
        place(i)
      }
      if ((tick + i) % 30 === 0 && s.age < 330) {
        const k = Math.max(0.42, 1 - s.age / 300)
        mesh.setColorAt(i, colour.setRGB(s.tone[0] * k, s.tone[1] * k, s.tone[2] * (0.6 + 0.4 * k)))
        tinted = true
      }
    }
    if (tinted) mesh.instanceColor.needsUpdate = true
  }

  function clear() {
    stains.length = 0
    next = 0
    mesh.count = 0
  }
  function dispose() {
    clear()
    scene.remove(mesh)
    mesh.dispose()
    geometry.dispose()
    material.dispose()
    map.dispose()
  }
  return {
    spatter, pool, update, clear, dispose, mesh,
    get count() { return Math.min(stains.length, cap) },
  }
}
