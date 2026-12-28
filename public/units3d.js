// The KSS's heavy units and both air units, drawn from the models tools/unit_assets.py makes in
// Blender (public/assets/unit-props.bin/json). All are invented designs.
//
//   loadUnits()            starts loading the models (once) and resolves true when they are ready.
//                          Called on import in a browser; buildUnit and buildChopper return null
//                          until then, and the host keeps its old look.
//   unitsReady()           whether they are loaded.
//   buildUnit(kind, opts)  a pursuit unit by roam.js u.kind: 'tactical' (a heavy navy four-by-four),
//                          'rhino' (the mine-protected truck) or 'military' (Task Force Ndlovu's
//                          six-wheeled carrier). Null for any other kind: patrol and kestrel cars and
//                          the firms' bakkies stay with cars3d.js buildCar.
//                          Also 'cashvan' (FIRM_MODELS): the invented Kluis Cash Carriers' armoured van
//                          for holdups.js, bottle green and brass, 6.2 x 2.2 m; no blues, an amber roof
//                          beacon that flashes with update({ siren }) (its alarm) or { hazard }.
//                          A THREE.Group like buildCar's: nose towards −z, the ground at y = 0, the
//                          middle of the footprint at the origin. userData as buildCar's:
//                            update({ speed, steer, lights, siren, brake, hazard, signal, time, dt })
//                            dents(d)       impacts.js dents, null to repair; no argument: now
//                            wear(fx, parts) carDamage.js effects: smashed side windows, bent wheels
//                            dirt(k)        0 washed to 1 filthy
//                            dispose()
//                            broken, anchors { head, tail, beacon, exhaust }, front,
//                            body / size { hw, hl, height } (roam.js UNIT_BODY), kind, model,
//                            lamps (each lamp's brightness now, by lampNames)
//                          opts: { dirt } (default 0.35).
//   buildChopper(kind, opts)  'kss' (the air unit) or 'army' (Task Force Ndlovu's). A Group, nose
//                          towards −z, the origin at the middle of the cabin. userData:
//                            update({ dt, time, night, sees, spin })  turns the rotors (spin 0..1,
//                                           default 1), blinks the beacons and strobes, and lights
//                                           the searchlight when the crew sees the car
//                            rotor, tail    the two rotors (children of the group)
//                            anchors { light, camera, hub }  the searchlight's lens, the camera
//                                           ball, the main rotor's hub, in the group's frame
//                            bottom         how far below the origin the skids or wheels reach
//                            radius         the main rotor's radius
//                            dispose()
//   readUnits(meta, buffer) / useUnits(meta, buffer)  read a pack already in memory (tests, tools).
//
// Each model is one shell (paint, trim and glass under carPaint.js's lacquer, so it dents like a
// car), its lamps (one draw; each lamp's brightness is a uniform, so blinking costs nothing) and its
// lettering (one draw over a shared 1024 × 512 canvas atlas). Wheels are one instanced draw.
import * as THREE from './three.module.min.js'
import { lacquer, dentable, dentUniforms, setDents } from './carPaint.js'

export const UNIT_MODELS = { tactical: 'tactical', rhino: 'rhino', military: 'ndlovu' }
export const CHOPPER_MODELS = { kss: 'heli-kss', army: 'heli-army' }
// Vehicles that are not KSS units (roam.js UNIT_BODY may not know them).
export const FIRM_MODELS = { cashvan: 'cashvan' }
const KIND = { trim: 0, paint: 1, glass: 2, decal: 3, lamp: 4 }

let pack = null, pending = null, tries = 0
const MAX_TRIES = 3

// ---- the pack --------------------------------------------------------------------------------
// Every prop's faces split three ways over one set of vertex attributes: shell (trim, paint and
// glass, with the 'coat' attribute lacquer reads), decals (uv into the atlas) and lamps (aLamp).
export function readUnits(meta, buffer) {
  const props = {}
  for (const p of meta.props) {
    const view = (Type, [offset, size]) => new Type(buffer, offset, size)
    const position = view(Float32Array, p.position), normal = view(Int8Array, p.normal), colour = view(Uint8Array, p.colour)
    const uv = view(Float32Array, p.uv), index = view(p.vertices < 65536 ? Uint16Array : Uint32Array, p.index)
    const n = p.vertices, rgb = new Float32Array(n * 3), coat = new Float32Array(n), lamp = new Float32Array(n), kind = new Uint8Array(n)
    for (let i = 0; i < n; i++) {
      // Colours are stored as their square roots (for precision in the dark); the alpha is the kind.
      for (let k = 0; k < 3; k++) rgb[i * 3 + k] = (colour[i * 4 + k] / 255) ** 2
      kind[i] = Math.round((colour[i * 4 + 3] / 255) * 7)
      coat[i] = kind[i] === KIND.paint ? 1 : kind[i] === KIND.glass ? 2 : 0
      lamp[i] = kind[i] === KIND.lamp ? Math.floor(uv[i * 2]) : 0
    }
    const attrs = {
      position: new THREE.BufferAttribute(position, 3),
      normal: new THREE.BufferAttribute(normal, 3, true),
      color: new THREE.BufferAttribute(rgb, 3),
      coat: new THREE.BufferAttribute(coat, 1),
      uv: new THREE.BufferAttribute(uv, 2),
      aLamp: new THREE.BufferAttribute(lamp, 1),
    }
    const parts = { shell: [], decal: [], lamp: [] }
    for (let t = 0; t < index.length; t += 3) {
      const k = kind[index[t]]
      const to = k === KIND.decal ? parts.decal : k === KIND.lamp ? parts.lamp : parts.shell
      to.push(index[t], index[t + 1], index[t + 2])
    }
    const geometry = (list, names) => {
      if (!list.length) return null
      const g = new THREE.BufferGeometry()
      for (const name of names) g.setAttribute(name, attrs[name])
      g.setIndex(list)
      g.computeBoundingSphere()
      g.name = p.name
      return g
    }
    props[p.name] = {
      name: p.name, triangles: p.triangles, min: p.min, max: p.max,
      shell: geometry(parts.shell, ['position', 'normal', 'color', 'coat']),
      decal: geometry(parts.decal, ['position', 'normal', 'color', 'uv']),
      lamp: geometry(parts.lamp, ['position', 'normal', 'color', 'aLamp']),
    }
  }
  return { meta, props, lamps: meta.lamps, vehicles: meta.vehicles, helis: meta.helis, cells: meta.cells, atlas: meta.atlas }
}
export function useUnits(meta, buffer) {
  pack = readUnits(meta, buffer)
  pending = Promise.resolve(true)
  tries = 0
  return pack
}
export function unitsReady() {
  return !!pack
}
export function loadUnits({ base = new URL('./assets/', import.meta.url), query = '' } = {}) {
  if (pending) return pending
  if (typeof fetch === 'undefined' || typeof document === 'undefined') return (pending = Promise.resolve(false))
  if (tries >= MAX_TRIES) return Promise.resolve(false)
  tries++
  pending = (async () => {
    try {
      const [meta, data] = await Promise.all(['json', 'bin'].map(async (ext) => {
        const r = await fetch(new URL('unit-props.' + ext + query, base))
        if (!r.ok) throw Error('unit-props.' + ext + ' ' + r.status)
        return ext === 'json' ? r.json() : r.arrayBuffer()
      }))
      pack = readUnits(meta, data)
      return true
    } catch (e) {
      pending = null
      console.warn('units3d: no unit models', e)
      return false
    }
  })()
  return pending
}
if (typeof document !== 'undefined') loadUnits()

// ---- lettering -------------------------------------------------------------------------------
let atlas = null
function lettering() {
  if (atlas !== null || typeof document === 'undefined') return atlas
  const [W, H] = pack.atlas, canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  if (!g) return (atlas = false)
  const font = (weight, size, family = 'Barlow, "Arial Narrow", Arial, sans-serif') => (g.font = weight + ' ' + size + 'px ' + family)
  // Text fitted to a cell, centred, never wider than the cell allows.
  const say = (name, text, colour, weight, size, { dy = 0, spacing = 0 } = {}) => {
    const [x, y, w, h] = pack.cells[name]
    g.save()
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    font(weight, size)
    if ('letterSpacing' in g) g.letterSpacing = spacing + 'px'
    const width = g.measureText(text).width, k = Math.min(1, (w * 0.92) / Math.max(1, width))
    g.translate(x + w / 2, y + h / 2 + dy)
    g.scale(k, 1)
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = colour
    g.fillText(text, 0, 0)
    g.restore()
  }
  // Worn paint: a scatter of small chips knocked out of a cell's lettering.
  const chips = (name, n, seed) => {
    const [x, y, w, h] = pack.cells[name]
    let s = seed
    const r = () => ((s = (s * 16807) % 2147483647) / 2147483647)
    g.save()
    g.globalCompositeOperation = 'destination-out'
    for (let i = 0; i < n; i++) {
      g.beginPath()
      g.arc(x + r() * w, y + r() * h, 0.6 + r() * 2.2, 0, Math.PI * 2)
      g.fill()
    }
    g.restore()
  }
  say('kss', 'KSS', '#ffffff', 'italic 800', 104)
  say('rhino', 'RHINO', '#ffd239', 'italic 800', 54, { spacing: 4 })
  say('tactical', 'TACTICAL', '#ffd239', 'italic 800', 50, { spacing: 3 })
  say('unit', 'R 21', '#132e5f', '700', 52, { spacing: 6 })
  // The air unit's boom: navy lettering with a yellow rule under it, on the white paint.
  {
    const [x, y, w, h] = pack.cells.air
    g.fillStyle = '#ffd239'
    g.fillRect(x + 18, y + h - 22, w - 36, 9)
    say('air', 'KSS  AIR UNIT', '#132e5f', 'italic 800', 84, { dy: -10, spacing: 2 })
  }
  say('reg', 'KSS-07', '#ffffff', '700', 46, { spacing: 3 })
  // Number plates: a KSS fleet plate and an army plate, both invented.
  {
    const [x, y, w, h] = pack.cells.plate
    g.fillStyle = '#111526'
    g.fillRect(x, y, w, h)
    g.fillStyle = '#eef5ff'
    g.fillRect(x + 4, y + 4, w - 8, h - 8)
    say('plate', 'KSS 116 GP', '#13366b', '600', 42)
    const [ax, ay, aw, ah] = pack.cells.armyplate
    g.fillStyle = '#0d0f0c'
    g.fillRect(ax, ay, aw, ah)
    g.strokeStyle = '#c9c7b8'
    g.lineWidth = 3
    g.strokeRect(ax + 5, ay + 5, aw - 10, ah - 10)
    say('armyplate', 'N 4471', '#e4e1d2', '700', 40, { spacing: 4 })
  }
  // Task Force Ndlovu: flat black stencil numbers, and its badge, an elephant in a ring.
  say('army', 'N-31', '#151712', '800', 96, { spacing: 6 })
  chips('army', 90, 7)
  say('ndlovu', 'TF NDLOVU', '#151712', '800', 50, { spacing: 5 })
  chips('ndlovu', 60, 11)
  elephant(g, pack.cells.emblem)
  chips('emblem', 40, 23)
  if (pack.cells.kluis) kluis(g, pack.cells, say)
  const map = new THREE.CanvasTexture(canvas)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 4
  return (atlas = map)
}
// Kluis Cash Carriers (invented; kluis is Afrikaans for a vault): brass lettering on the bottle green,
// a vault door for a badge, a fleet number, a warning on the back doors and an ordinary Gauteng plate.
function kluis(g, cells, say) {
  {
    const [x, y, w, h] = cells.kluis
    say('kluis', 'KLUIS', '#d1a64b', 'italic 800', 92, { dy: -16, spacing: 10 })
    g.save()
    g.fillStyle = '#d1a64b'
    g.fillRect(x + 40, y + h - 40, w - 80, 4)
    g.restore()
    g.save()
    g.beginPath()
    g.rect(x, y + h - 34, w, 34)
    g.clip()
    g.font = '600 24px Barlow, "Barlow Condensed", "DejaVu Sans", sans-serif'
    if ('letterSpacing' in g) g.letterSpacing = '8px'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillStyle = '#e8e1cc'
    g.fillText('CASH  CARRIERS', x + w / 2, y + h - 17)
    g.restore()
  }
  {
    // The badge: a round vault door, its bolt ring, and the handle wheel's spokes.
    const [x, y, w, h] = cells.vault
    const cx = x + w / 2, cy = y + h / 2, R = Math.min(w, h) / 2 - 6
    g.save()
    g.strokeStyle = g.fillStyle = '#d1a64b'
    g.lineWidth = 7
    g.beginPath()
    g.arc(cx, cy, R, 0, Math.PI * 2)
    g.stroke()
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2
      g.beginPath()
      g.arc(cx + Math.cos(a) * (R - 11), cy + Math.sin(a) * (R - 11), 3.2, 0, Math.PI * 2)
      g.fill()
    }
    g.lineWidth = 5
    g.beginPath()
    g.arc(cx, cy, R * 0.42, 0, Math.PI * 2)
    g.stroke()
    g.lineWidth = 6
    for (let k = 0; k < 3; k++) {
      const a = (k / 3) * Math.PI + 0.3
      g.beginPath()
      g.moveTo(cx + Math.cos(a) * R * 0.62, cy + Math.sin(a) * R * 0.62)
      g.lineTo(cx - Math.cos(a) * R * 0.62, cy - Math.sin(a) * R * 0.62)
      g.stroke()
    }
    g.beginPath()
    g.arc(cx, cy, 8, 0, Math.PI * 2)
    g.fill()
    g.restore()
  }
  say('kcc', 'KCC 214', '#e8e1cc', '700', 44, { spacing: 5 })
  say('keepback', 'ARMOURED  ·  KEEP BACK 50 m', '#e8e1cc', '700', 40, { spacing: 4 })
  {
    const [x, y, w, h] = cells.gpplate
    g.fillStyle = '#121418'
    g.fillRect(x, y, w, h)
    g.fillStyle = '#f1f1ec'
    g.fillRect(x + 4, y + 4, w - 8, h - 8)
    say('gpplate', 'KL 82 VT GP', '#14161a', '600', 42)
  }
}

// The badge: a ring with an elephant walking left inside it, trunk down. Drawn here; no real badge.
function elephant(g, [x, y, w, h]) {
  const cx = x + w / 2, cy = y + h / 2, R = Math.min(w, h) / 2 - 4
  g.save()
  g.strokeStyle = g.fillStyle = '#151712'
  g.lineWidth = 7
  g.beginPath()
  g.arc(cx, cy, R, 0, Math.PI * 2)
  g.stroke()
  g.translate(cx, cy)
  g.scale(R / 56, R / 56)
  g.beginPath()
  // Body and back.
  g.moveTo(30, 18)
  g.bezierCurveTo(34, -2, 22, -20, 0, -21)
  g.bezierCurveTo(-10, -22, -16, -20, -20, -15)
  // Head, brow and the trunk curling down and forward.
  g.bezierCurveTo(-30, -20, -40, -12, -40, 0)
  g.bezierCurveTo(-41, 12, -44, 22, -38, 30)
  g.lineTo(-33, 28)
  g.bezierCurveTo(-36, 20, -33, 10, -29, 6)
  // Under the jaw to the front legs.
  g.lineTo(-24, 10)
  g.lineTo(-22, 34)
  g.lineTo(-12, 34)
  g.lineTo(-11, 22)
  // Belly to the back legs and the tail.
  g.bezierCurveTo(-2, 24, 8, 24, 16, 22)
  g.lineTo(17, 34)
  g.lineTo(27, 34)
  g.lineTo(29, 22)
  g.lineTo(34, 6)
  g.lineTo(36, 16)
  g.lineTo(33, 18)
  g.closePath()
  g.fill()
  // The ear, lighter, and a tusk.
  g.globalCompositeOperation = 'destination-out'
  g.lineWidth = 3
  g.beginPath()
  g.moveTo(-16, -12)
  g.bezierCurveTo(-4, -16, 2, -4, -2, 6)
  g.bezierCurveTo(-6, 12, -14, 10, -18, 4)
  g.stroke()
  g.beginPath()
  g.moveTo(-30, 8)
  g.quadraticCurveTo(-34, 16, -44, 14)
  g.stroke()
  g.restore()
}

// ---- lamps -----------------------------------------------------------------------------------
// One uniform per lamp: its brightness. Off lenses show their colour dimly; lit ones go past 1
// for the bloom.
function lampMaterial(dent, gains) {
  const material = new THREE.MeshBasicMaterial({ vertexColors: true })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLamp = gains
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLamp;\nuniform float uLamp[' + gains.value.length + '];\nvarying float vLampGain;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampGain = uLamp[int(aLamp + 0.5)];')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLampGain;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vLampGain;')
  }
  material.customProgramCacheKey = () => 'kassie-unit-lamps'
  return dent ? dentable(material, dent) : material
}

// The glow round a flashing blue: one additive sprite, drawn over a soft round texture.
let glow = null
function glowTexture() {
  if (glow !== null || typeof document === 'undefined') return glow
  const c = document.createElement('canvas')
  c.width = c.height = 64
  const g = c.getContext('2d')
  if (!g) return (glow = false)
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
  r.addColorStop(0, 'rgba(255,255,255,1)')
  r.addColorStop(0.25, 'rgba(255,255,255,0.45)')
  r.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = r
  g.fillRect(0, 0, 64, 64)
  glow = new THREE.CanvasTexture(c)
  glow.colorSpace = THREE.SRGBColorSpace
  return glow
}
// The middle of the highest lamp with this number (a light bar's, not the grille's).
function lampTop(geometry, id) {
  const p = geometry.attributes.position, lamp = geometry.attributes.aLamp, index = geometry.index
  let top = -Infinity
  for (let t = 0; t < index.count; t++) { const i = index.getX(t); if (lamp.getX(i) === id) top = Math.max(top, p.getY(i)) }
  const sum = new THREE.Vector3(), seen = new Set()
  for (let t = 0; t < index.count; t++) {
    const i = index.getX(t)
    if (lamp.getX(i) !== id || p.getY(i) < top - 0.15 || seen.has(i)) continue
    seen.add(i)
    sum.x += p.getX(i); sum.y += p.getY(i); sum.z += p.getZ(i)
  }
  return seen.size ? sum.divideScalar(seen.size) : null
}

// ---- pursuit units ---------------------------------------------------------------------------
export function buildUnit(kind, opts = {}) {
  const name = UNIT_MODELS[kind] ?? FIRM_MODELS[kind]
  if (!pack || !name || !pack.vehicles[name] || !pack.props[name]) return null
  const spec = pack.vehicles[name], model = pack.props[name], wheel = pack.props[spec.wheel]
  const L = Object.fromEntries(pack.lamps.map((n, i) => [n, i]))
  const group = new THREE.Group()
  group.name = 'unit-' + kind
  const owned = []
  const keep = (x) => (owned.push(x), x)
  const dent = dentUniforms()
  dent.uDentBox.value.set(spec.hw, spec.hl, spec.height, 0)
  const army = kind === 'military'
  const dirt = Number.isFinite(opts.dirt) ? opts.dirt : army ? 0.6 : 0.35
  // Army paint is matt; the KSS's is fleet gloss.
  const shellMaterial = keep(lacquer(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: army ? 0.82 : 0.42, metalness: army ? 0.02 : 0.1 }), {
    mixed: true, dirt, dent, finish: army ? { strength: 0.18, trim: [0.7, 0.08] } : null,
  }))
  const shell = new THREE.Mesh(model.shell, shellMaterial)
  shell.name = 'body'
  shell.castShadow = true
  shell.receiveShadow = true
  group.add(shell)
  const gains = { value: new Array(pack.lamps.length).fill(0.4) }
  const halos = []
  if (model.lamp) {
    const lamps = new THREE.Mesh(model.lamp, keep(lampMaterial(dent, gains)))
    lamps.name = 'lamps'
    group.add(lamps)
    const map = glowTexture()
    if (map)
      for (const id of [L.blueL, L.blueR]) {
        const at = (model.haloAt ??= {})[id] ??= lampTop(model.lamp, id)
        if (!at) continue
        const halo = new THREE.Sprite(keep(new THREE.SpriteMaterial({ map, color: 0x3a86ff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0 })))
        halo.position.copy(at)
        halo.scale.setScalar(2.2)
        halo.visible = false
        halo.name = 'halo'
        halos.push(halo)
        group.add(halo)
      }
  }
  const map = model.decal && lettering()
  if (map) {
    const decals = new THREE.Mesh(model.decal, keep(dentable(new THREE.MeshStandardMaterial({
      map, vertexColors: true, transparent: true, alphaTest: 0.05, roughness: army ? 0.85 : 0.5,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
    }), dent)))
    decals.name = 'decals'
    decals.renderOrder = 1
    group.add(decals)
  }
  // Wheels: one instanced draw, spun and steered in update().
  const axles = spec.axles, r = spec.r, track = spec.track
  let wheels = null
  if (wheel?.shell) {
    wheels = new THREE.InstancedMesh(wheel.shell, keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.12 })), axles.length * 2)
    wheels.name = 'wheels'
    wheels.castShadow = true
    wheels.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    wheels.frustumCulled = false
    group.add(wheels)
    owned.push(wheels)
  }
  const state = {
    spin: 0, steer: 0, dents: null, siren: false, phase: 0,
    broken: { head: [false, false, false], tail: [false, false, false] },
    wear: { smoke: 0, wobble: 0, sag: 0, windows: [0, 0], wheels: axles.flatMap(() => [0, 0]) },
    splay: axles.flatMap(() => [0, 0]),
  }
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), one = new THREE.Vector3(1, 1, 1), at = new THREE.Vector3()
  function place() {
    if (!wheels) return
    let i = 0
    for (const [z, steers] of axles)
      for (const s of [1, -1]) {
        const turn = steers ? -state.steer * 0.42 : 0, toe = state.splay[i] + state.wear.wheels[i] * 0.05 * state.wear.wobble * Math.sin(state.spin)
        e.set(s * -state.spin, turn + s * toe + (s < 0 ? Math.PI : 0), 0, 'YXZ')
        at.set((s * track) / 2, r, z)
        wheels.setMatrixAt(i++, m.compose(at, q.setFromEuler(e), one))
      }
    wheels.instanceMatrix.needsUpdate = true
  }
  const V = (a) => new THREE.Vector3(a[0], a[1], a[2])
  function update(s = {}) {
    const speed = Number(s.speed) || 0, time = Number(s.time) || 0
    state.steer = Math.max(-1, Math.min(1, Number(s.steer) || 0))
    state.spin = Number.isFinite(s.dt) ? (state.spin + (speed * s.dt) / r) % (Math.PI * 2) : ((speed * time) / r) % (Math.PI * 2)
    place()
    const g = gains.value
    // Headlamps, tail and brake lamps; a broken one stays dark.
    const head = s.lights ? 4.5 : 0.55, tail = s.brake ? 4.2 : s.lights ? 2.2 : 0.45
    g[L.headL] = state.broken.head[0] ? 0.08 : head
    g[L.headR] = state.broken.head[2] ? 0.08 : head
    g[L.tailL] = state.broken.tail[0] ? 0.08 : tail
    g[L.tailR] = state.broken.tail[2] ? 0.08 : tail
    // Blues: two quick flashes a side, like cars3d.js's light bars.
    const beat = Math.floor(time * 12) % 8
    const left = !!s.siren && (beat === 0 || beat === 2), right = !!s.siren && (beat === 4 || beat === 6)
    state.siren = !!s.siren
    state.phase = left ? -1 : right ? 1 : 0
    g[L.blueL] = left ? 7 : 0.35
    g[L.blueR] = right ? 7 : 0.35
    for (const [k, on] of [[0, left], [1, right]])
      if (halos[k]) {
        halos[k].visible = on
        halos[k].material.opacity = on ? (s.lights ? 1 : 0.7) : 0
      }
    const blink = Math.floor(time * 2.6) % 2 === 0, signal = Number(s.signal) || 0
    g[L.indL] = (s.hazard || signal < 0) && blink ? 4 : 0.4
    g[L.indR] = (s.hazard || signal > 0) && blink ? 4 : 0.4
    g[L.spot] = s.siren && s.lights ? 3.5 : 0.45
    // An amber beacon (the cash van's): a quick double flash, for its alarm or its hazards.
    if (spec.amber) g[L.beacon] = (s.siren || s.hazard) && Math.floor(time * 6) % 4 < 2 && Math.floor(time * 12) % 2 === 0 ? 6 : 0.4
  }
  group.userData = {
    kind, model: name, detail: opts.detail ?? 1,
    body: { hw: spec.hw, hl: spec.hl, height: spec.height }, size: { hw: spec.hw, hl: spec.hl, height: spec.height },
    front: new THREE.Vector3(0, 0, -1),
    anchors: { head: spec.head.map(V), tail: spec.tail.map(V), beacon: V(spec.beacon), exhaust: [] },
    state, update, broken: state.broken,
    // Each lamp's brightness now, by the pack's lamp numbers (read only).
    lamps: gains.value, lampNames: pack.lamps,
    // As buildCar's: the panels crumple, the glass crazes, lamps on the side struck go dark and the
    // nearest wheels are knocked out of line. Armour gives less: the dents are drawn at 0.6.
    dents(d) {
      if (d === undefined) return state.dents
      const soft = d ? { front: (d.front ?? 0) * 0.6, rear: (d.rear ?? 0) * 0.6, left: (d.left ?? 0) * 0.6, right: (d.right ?? 0) * 0.6, at: d.at } : null
      setDents(dent, soft)
      const v = dent.uDent.value, a = dent.uDentAt.value
      state.dents = d ? { front: d.front ?? 0, rear: d.rear ?? 0, left: d.left ?? 0, right: d.right ?? 0, at: { front: a.x, rear: a.y, left: a.z, right: a.w } } : null
      const lampsBroken = (k, at) => [-1, 0, 1].map((side) => k > 0.75 || (k > 0.3 && Math.abs(at - side * 0.7) < 0.55 + k * 0.4))
      state.broken.head = lampsBroken(v.x / 0.6, a.x)
      state.broken.tail = lampsBroken(v.y / 0.6, a.y)
      const near = (k, at, z) => k * Math.exp(-(((at - z / spec.hl) / 0.35) ** 2))
      // From the blows as struck (the drawn dents are softened): a wheel takes less than on a car.
      const raw = [v.x, v.y, v.z, v.w].map((x) => x / 0.6)
      state.splay = axles.flatMap(([z]) => {
        const front = z < 0
        const end = front ? raw[0] : raw[1], endAt = front ? a.x : a.y
        return [0.12 * Math.max(end * Math.max(0, 0.4 + endAt), near(raw[3], a.w, -z)), 0.12 * Math.max(end * Math.max(0, 0.4 - endAt), near(raw[2], a.z, -z))].map((x) => (x > 0.03 ? x : 0))
      })
      group.userData.broken = state.broken
      place()
      return state.dents
    },
    wear(fx, parts) {
      if (fx === undefined) return state.wear
      const c = (x) => Math.max(0, Math.min(1, x === true ? 1 : Number(x) || 0)), w = state.wear
      w.smoke = c(fx?.smoke); w.wobble = c(fx?.wobble); w.sag = c(fx?.sag)
      w.windows = [c(fx?.windows?.left), c(fx?.windows?.right)]
      // carDamage.js wheels are [front left, front right, rear left, rear right]; ours go axle by
      // axle, right then left, so a six-wheeler's middle axle shares the rear pair's.
      w.wheels = w.wheels.map((_, i) => c(parts?.wheels?.[(i < 2 ? 0 : 2) + (i % 2 === 0 ? 1 : 0)]))
      dent.uDentGlass.value.set(w.windows[0], w.windows[1], 0, 0)
      place()
      return w
    },
    dirt(k) {
      if (Number.isFinite(k)) shellMaterial.userData.grime.value = Math.max(0, Math.min(1, k))
      return shellMaterial.userData.grime.value
    },
    dispose() {
      for (const x of owned) x.dispose()
      owned.length = 0
    },
  }
  update()
  return group
}

// ---- helicopters -----------------------------------------------------------------------------
export function buildChopper(kind = 'kss', opts = {}) {
  const name = CHOPPER_MODELS[kind]
  if (!pack || !name || !pack.helis[name] || !pack.props[name]) return null
  const spec = pack.helis[name], model = pack.props[name]
  const L = Object.fromEntries(pack.lamps.map((n, i) => [n, i]))
  const army = kind === 'army'
  const group = new THREE.Group()
  group.name = 'chopper-' + kind
  const owned = []
  const keep = (x) => (owned.push(x), x)
  const hullMaterial = keep(lacquer(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: army ? 0.8 : 0.38, metalness: army ? 0.02 : 0.12 }), {
    mixed: true, dirt: Number.isFinite(opts.dirt) ? opts.dirt : 0.1, finish: army ? { strength: 0.2, trim: [0.7, 0.08] } : null,
  }))
  const hull = new THREE.Mesh(model.shell, hullMaterial)
  hull.name = 'hull'
  hull.castShadow = true
  group.add(hull)
  const gains = { value: new Array(pack.lamps.length).fill(0.4) }
  if (model.lamp) group.add(Object.assign(new THREE.Mesh(model.lamp, keep(lampMaterial(null, gains))), { name: 'lamps' }))
  const map = model.decal && lettering()
  if (map) {
    const decals = new THREE.Mesh(model.decal, keep(new THREE.MeshStandardMaterial({ map, vertexColors: true, transparent: true, alphaTest: 0.05, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })))
    decals.name = 'decals'
    decals.renderOrder = 1
    group.add(decals)
  }
  const bladeMaterial = keep(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.2 }))
  const hub = new THREE.Vector3(...spec.hub), tailHub = new THREE.Vector3(...spec.tailHub)
  const rotor = new THREE.Mesh(pack.props[spec.rotor].shell, bladeMaterial)
  rotor.name = 'rotor'
  rotor.position.copy(hub)
  rotor.castShadow = true
  // A faint disc where the blades blur.
  const disc = new THREE.Mesh(keep(new THREE.RingGeometry(0.5, spec.radius, 48, 1).rotateX(-Math.PI / 2)), keep(new THREE.MeshBasicMaterial({
    color: 0x1c1e21, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide,
  })))
  disc.name = 'rotor-blur'
  disc.position.copy(hub)
  disc.position.y += 0.01
  const tail = new THREE.Mesh(pack.props[spec.tail].shell, bladeMaterial)
  tail.name = 'tail-rotor'
  tail.position.copy(tailHub)
  group.add(rotor, disc, tail)
  // Soft additive searchlight lens flare sprite anchored at the chopper's spotlight housing.
  let searchHalo = null
  const searchMap = glowTexture()
  if (searchMap && spec.light) {
    searchHalo = new THREE.Sprite(keep(new THREE.SpriteMaterial({
      map: searchMap, color: 0xdbeaff, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false,
    })))
    searchHalo.name = 'searchlight-halo'
    searchHalo.position.set(spec.light[0], spec.light[1], spec.light[2])
    searchHalo.scale.setScalar(2.6)
    searchHalo.visible = false
    group.add(searchHalo)
  }
  function update(s = {}) {
    const dt = Number.isFinite(s.dt) ? s.dt : 0.016, time = Number(s.time) || 0, night = Number(s.night) || 0
    const spin = Number.isFinite(s.spin) ? Math.max(0, Math.min(1, s.spin)) : 1
    rotor.rotation.y = (rotor.rotation.y + dt * (army ? 30 : 38) * spin) % (Math.PI * 2)
    tail.rotation.x = (tail.rotation.x + dt * (army ? 140 : 180) * spin) % (Math.PI * 2)
    disc.material.opacity = 0.1 * spin
    disc.visible = spin > 0.3
    const g = gains.value
    // A red beacon about once a second, two white flashes from the tail, steady navigation lamps.
    g[L.beacon] = (time * 1.1) % 1 < 0.12 ? 6 : 0.3
    const t = (time * 0.8) % 1
    g[L.strobe] = t < 0.04 || (t > 0.1 && t < 0.14) ? 9 : 0.3
    g[L.navRed] = g[L.navGreen] = 2.5
    g[L.search] = s.sees ? (night > 0.25 ? 9 : 2.5) : 0.4
    if (searchHalo) {
      const lit = !!s.sees && night > 0.2
      searchHalo.visible = lit
      searchHalo.material.opacity = lit ? 0.55 + 0.35 * Math.min(1, (night - 0.2) * 2) : 0
    }
  }
  group.userData = {
    kind, model: name, rotor, tail, disc, update, lamps: gains.value, lampNames: pack.lamps,
    anchors: { light: new THREE.Vector3(...spec.light), camera: new THREE.Vector3(...spec.camera), hub },
    bottom: spec.bottom, radius: spec.radius,
    dispose() {
      for (const x of owned) x.dispose()
      owned.length = 0
    },
  }
  update({ dt: 0 })
  return group
}
