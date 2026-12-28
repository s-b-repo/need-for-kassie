// What a race puts on the road: arrows along the way that turn amber and red where to brake, a frame over the next
// gate that points the way out of it and a chequered one over the finish, and the ghost car. Everything is built once
// and moved about; nothing new is made while driving.
//
//   const marks = createRaceMarks({ scene, city, ground, low })
//   marks.arrows(line, speeds, s, v)    the arrows of the next stretch (raceline.js allowed); no line: away with them
//   marks.gate(line, s, finish)         a frame over the road at s metres along; no line: away with it
//   marks.ghost(car, colour)            makes car (a group of cars3d.js buildCar) see-through and keeps it; returns
//                                       { put(x, y, z, h), near(metres), show(on), dispose() }
//   marks.warm(renderer, camera)        has the graphics card read all of it before the start instead of during it
//   marks.dispose()
import * as THREE from './three.module.min.js'
import { at as lineAt } from './freeway.js'
import { allowedAt, tone } from './raceline.js'

const { min, max, ceil, sin, cos, abs, atan2 } = Math
export const ARROWS = 24, EVERY = 10 // how many arrows, and metres between them
const TONES = { go: new THREE.Color(0x35e6b8), lift: new THREE.Color(0xffc21f), brake: new THREE.Color(0xff3b2e) }
const wrap = (a) => atan2(sin(a), cos(a))

// Boxes as one geometry: [width, height, depth, x, y, z].
function boxes(list) {
  const pos = [], normal = [], index = []
  for (const [w, h, d, x, y, z] of list) {
    const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z), n = pos.length / 3
    pos.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array); index.push(...[...g.index.array].map((i) => i + n))
    g.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3)); g.setIndex(index)
  return g
}
// A small picture for the band over a gate, from a function of its cells.
function picture(w, h, fn) {
  const data = new Uint8Array(w * h * 4)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(fn(x, y), (y * w + x) * 4)
  const t = new THREE.DataTexture(data, w, h)
  t.colorSpace = THREE.SRGBColorSpace
  t.wrapS = THREE.RepeatWrapping
  t.needsUpdate = true
  return t
}

export function createRaceMarks({ scene, city, ground, low = false }) {
  const made = [], keep = (x) => { made.push(x); return x }

  // ---- the arrows ------------------------------------------------------------------------------------
  // A chevron flat on the road, pointing north. Long for its width: from behind the wheel the road is seen at a slant.
  const shape = new THREE.BufferGeometry(), W = 1.45, L = 1.5, T = 1.7
  shape.setAttribute('position', new THREE.Float32BufferAttribute([-W, 0, L, 0, 0, -L, 0, 0, -L + T, -W, 0, L + T, W, 0, L, W, 0, L + T], 3))
  shape.setIndex([0, 3, 1, 3, 2, 1, 4, 1, 5, 5, 1, 2])
  keep(shape)
  const paint = keep(new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.85, depthWrite: false, toneMapped: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -6 }))
  const arrows = new THREE.InstancedMesh(shape, paint, ARROWS)
  arrows.frustumCulled = false
  arrows.visible = false
  arrows.renderOrder = 2
  arrows.setColorAt(0, TONES.go)
  scene.add(arrows)
  const at = new Int32Array(ARROWS).fill(-1), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), pos = new THREE.Vector3(), size = new THREE.Vector3(1, 1, 1), none = new THREE.Vector3(0, 0, 0)
  let along = null
  function lay(slot, k, line) {
    const s = k * EVERY, p = lineAt(line, s), road = city.roadAlong(p.x, p.z, p.h, 12), two = road && !(road.e.flags & 1)
    // On a street with traffic both ways the arrows keep to the left half, where the player should be.
    const off = two ? -road.e.width / 4 : 0
    pos.set(p.x + cos(p.h) * off, (road?.y ?? ground(p.x, p.z)) + 0.07, p.z + sin(p.h) * off)
    m.compose(pos, q.setFromAxisAngle(up, -p.h), s < line.len - 4 ? size : none)
    arrows.setMatrixAt(slot, m)
    at[slot] = k
  }
  function drawArrows(line, speeds, s, v) {
    if (!line) { arrows.visible = false; along = null; return }
    if (along !== line) { along = line; at.fill(-1) }
    const first = ceil((s + 7) / EVERY)
    let moved = false
    for (let k = first; k < first + ARROWS; k++) {
      const slot = k % ARROWS
      if (at[slot] !== k) { lay(slot, k, line); moved = true }
      arrows.setColorAt(slot, TONES[tone(v, allowedAt(speeds, k * EVERY), k * EVERY - s)])
    }
    if (moved) arrows.instanceMatrix.needsUpdate = true
    arrows.instanceColor.needsUpdate = true
    arrows.visible = true
  }

  // ---- the frame over a gate -------------------------------------------------------------------------
  const post = keep(new THREE.MeshStandardMaterial({ color: 0x1b2532, roughness: 0.6, metalness: 0.3 })), lit = keep(new THREE.MeshBasicMaterial({ color: 0x45ffd0, toneMapped: false }))
  const HIGH = 5.4, BAND = 0.95
  const posts = keep(boxes([[0.22, HIGH + 0.5, 0.22, 0, HIGH / 2, 0], [0.8, 0.35, 0.8, 0, 0.1, 0]])), strip = keep(boxes([[0.06, HIGH - 0.8, 0.26, 0, HIGH / 2 + 0.1, 0]]))
  const chequer = keep(picture(2, 2, (x, y) => ((x + y) % 2 ? [255, 255, 255, 255] : [14, 18, 24, 255])))
  chequer.magFilter = chequer.minFilter = THREE.NearestFilter
  chequer.repeat.set(14, 1)
  // Three arrowheads on dark, pointing right; the other way round it is turned over.
  const pointer = keep(picture(32, 16, (x, y) => { const d = (x - abs(y - 7.5) * -1 + 64) % 16; return d > 3 && d < 9 ? [255, 206, 56, 255] : [14, 18, 24, 255] }))
  pointer.magFilter = THREE.LinearFilter
  pointer.repeat.set(5, 1)
  const ahead = keep(picture(32, 16, (x, y) => (abs((x % 32) - 15.5) + (y < 8 ? 0 : (y - 8) * 1.6) < 9 && !(y < 6 && abs(x - 15.5) > 3) ? [255, 206, 56, 255] : [14, 18, 24, 255])))
  ahead.repeat.set(7, 1)
  const plate = keep(new THREE.BoxGeometry(1, BAND, 0.12)), faces = { finish: chequer, turn: pointer, on: ahead }
  const bands = Object.fromEntries(Object.entries(faces).map(([k, map]) => [k, keep(new THREE.MeshBasicMaterial({ map, toneMapped: false }))]))
  const frame = new THREE.Group(), left = new THREE.Group(), right = new THREE.Group(), band = new THREE.Mesh(plate, bands.on)
  for (const side of [left, right]) side.add(new THREE.Mesh(posts, post), new THREE.Mesh(strip, lit))
  band.position.y = HIGH
  frame.add(left, right, band)
  frame.visible = false
  scene.add(frame)
  function drawGate(line, s, finish = false) {
    if (!line) { frame.visible = false; return }
    const p = lineAt(line, s), road = city.roadAlong(p.x, p.z, p.h, 14)
    const wide = min(26, max(7, (road?.e.width ?? 8) + 2.4)), x = road?.x ?? p.x, z = road?.z ?? p.z
    frame.position.set(x, road?.y ?? ground(x, z), z)
    frame.rotation.y = -p.h
    left.position.x = -wide / 2
    right.position.x = wide / 2
    // Which way it goes on from here: over the next stretch, against the way in.
    const out = finish ? 0 : wrap(lineAt(line, s + 55).h - lineAt(line, s - 12).h)
    band.material = finish ? bands.finish : abs(out) > 0.45 ? bands.turn : bands.on
    band.scale.set(out < -0.45 ? -wide : wide, 1, 1)
    frame.visible = true
  }

  // ---- the ghost -------------------------------------------------------------------------------------
  // Light at the edges and hardly there in the middle, whichever side one looks from.
  const glow = keep(picture(64, 64, (x, y) => {
    const r = min(1, Math.hypot(x - 31.5, y - 31.5) / 31.5), k = r * r * r
    return [40 + 190 * k, 150 + 105 * k, 190 + 65 * k, 255]
  }))
  const FULL = low ? 0.45 : 0.55
  const shell = keep(new THREE.MeshMatcapMaterial({ matcap: glow, transparent: true, opacity: FULL, depthWrite: false })), solid = keep(new THREE.MeshBasicMaterial({ colorWrite: false, transparent: true }))
  const EDGE = 0.8, edge = keep(new THREE.LineBasicMaterial({ transparent: true, opacity: EDGE, depthWrite: false, toneMapped: false }))
  function ghost(car, colour = 0xffffff) {
    const parts = [], drawn = []
    shell.color.set(colour)
    edge.color.set(0x7fe9ff).multiply(shell.color)
    // Once, for the wheels to find their places.
    car.userData.update?.({ speed: 0, steer: 0, lights: false, time: 0, dt: 0.016 })
    car.traverse((o) => { if (o.isMesh) parts.push(o) })
    for (const o of parts) {
      // Flames, lamps and shadows are lights and smoke: a ghost has none.
      if (o.material.blending === THREE.AdditiveBlending || o.material.transparent && o.material.opacity < 0.2) { o.visible = false; continue }
      o.material = shell
      o.castShadow = o.receiveShadow = false
      o.renderOrder = 7
      // First only its depth, so that one does not see its own far side through it.
      if (low) continue
      const d = o.clone(false)
      d.material = solid
      d.renderOrder = 6
      o.parent.add(d)
      // The edges of the body as thin lines: without them a minibus is a box of mist.
      if (o.isInstancedMesh) continue
      const lines = new THREE.LineSegments(new THREE.EdgesGeometry(o.geometry, 38), edge)
      lines.renderOrder = 8
      drawn.push(lines.geometry)
      o.add(lines)
    }
    car.visible = false
    scene.add(car)
    return {
      car,
      put(x, y, z, h) { car.position.set(x, y + 0.07, z); car.rotation.set(0, -h, 0) },
      // Right on top of the player's car it would only be in the way: it fades out over the last few metres.
      near(metres) { const k = min(1, max(0, (metres - 2) / 9)); shell.opacity = FULL * k; edge.opacity = EDGE * k },
      show(on) { car.visible = on },
      dispose() { scene.remove(car); for (const g of drawn) g.dispose(); car.userData.dispose?.() },
    }
  }
  // A material is read by the graphics card the first time it is drawn, and that takes a moment one can feel.
  function warm(renderer, camera, extra = null) {
    const all = [arrows, frame, extra].filter(Boolean), was = all.map((o) => o.visible)
    for (const o of all) o.visible = true
    for (const m of Object.values(bands)) { band.material = m; renderer.compile(frame, camera, scene) }
    for (const o of all) if (o !== frame) renderer.compile(o, camera, scene)
    all.forEach((o, i) => { o.visible = was[i] })
  }
  return {
    arrows: drawArrows, gate: drawGate, ghost, warm,
    dispose() {
      scene.remove(arrows, frame)
      arrows.dispose()
      for (const x of made) x.dispose()
    },
  }
}
