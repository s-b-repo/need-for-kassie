// Buses and bus rapid transit stations, from tools/bus_assets.py's pack (public/assets/bus-props.*).
// All invented: no operator's livery, name or logo. The route boards carry made-up routes.
//
//   loadBuses({ base, query })  fetches the pack once (in a browser this starts on import).
//   busesReady()                true once it is in.
//   BUS_MODELS                  ['citybus', 'brtbus'].
//   busModel(name, addBatch, material)
//       The traffic template for commuters.js, in its model() contract: addBatch('body', trim,
//       material) and addBatch('paint', skin, material) take the fixed-colour and the painted
//       parts (position, normal, color, coat; nose -z, standing on y = 0), and addBatch('labels',
//       boards, labelMaterial()) the lit route boards. Returns null until the pack is in, else
//       { axles: [front, rear], track, radius, width, length, height, floor, head: [x, y, z, w, h],
//       tail: [x, y, z, w, h], trim, skin, labels } (the last three what addBatch returned).
//       citybus: 12 m low-floor, doors on the LEFT (kerb). brtbus: 12.5 m high-floor (0.9 m),
//       doors on the RIGHT, for median stations. TINTS suggests body colours for the instance tint.
//   buildStation({ length = 30, ramps = 'front' })
//       A median station: a 0.9 m platform 4.4 m wide in 5 m glass bays, with an entrance (gateway,
//       turnstiles, kiosk) and a 9 m ramp down to the road at each ramped end ('front', 'back',
//       'both' or 'none'), and a closed end elsewhere. A Group whose length runs along z, centred
//       on the origin, the front end at -z (so rotation.y = -heading points it along a heading the
//       way a car is pointed). Three draws: concrete and steel, glass, the roof's light strip.
//       userData: { length (the platform's, rounded to whole bays), width, roof, platform, ramps:
//       [[z0, z1], ...], blocks: [{ x, z, hw, hl, h }] (the platform and each ramp, for collision),
//       setLit(0..1) (the light strip, a uniform: no recompile), dispose() }.
//   routeAtlas()  the 1024 x 128 canvas texture the boards read (null without a document).
import * as THREE from './three.module.min.js'
import { readUnits } from './units3d.js'

export const BUS_MODELS = ['citybus', 'brtbus']
// Suggested body colours for the instance tint (linear sRGB hex); the stripes are part of the model.
export const TINTS = {
  citybus: [0x1f5f9e, 0x2e7a4c, 0xa92b2b, 0xe6e8ea],
  brtbus: [0xe6e8ea],
}
// What the boards say. Invented routes.
export const ROUTES = {
  'city-front': '42  CBD', 'city-side': '42', 'city-rear': '42',
  'brt-front': 'B3  SOWETO', 'brt-side': 'B3', 'brt-rear': 'B3',
}
const PIECES = { bay: 'brt-bay', entry: 'brt-entry', cap: 'brt-cap', ramp: 'brt-ramp' }

let pack = null, pending = null

export function readBuses(meta, buffer) {
  const units = readUnits(meta, buffer)
  return { meta, props: units.props, buses: meta.buses, station: meta.station, routes: meta.routes }
}
export function useBuses(meta, buffer) {
  pack = readBuses(meta, buffer)
  pending = Promise.resolve(true)
  return pack
}
export function busesReady() {
  return !!pack
}
export function loadBuses({ base = new URL('./assets/', import.meta.url), query = '' } = {}) {
  if (pending) return pending
  if (typeof fetch === 'undefined' || typeof document === 'undefined') return (pending = Promise.resolve(false))
  pending = (async () => {
    try {
      const [meta, data] = await Promise.all(['json', 'bin'].map(async (ext) => {
        const r = await fetch(new URL('bus-props.' + ext + query, base))
        if (!r.ok) throw Error('bus-props.' + ext + ' ' + r.status)
        return ext === 'json' ? r.json() : r.arrayBuffer()
      }))
      pack = readBuses(meta, data)
      return true
    } catch (e) {
      console.warn('buses3d: no bus models', e)
      return false
    }
  })()
  return pending
}
if (typeof document !== 'undefined') loadBuses()

// ---- the route boards ------------------------------------------------------------------------
let atlas = null
export function routeAtlas() {
  if (atlas !== null) return atlas
  if (typeof document === 'undefined') return null
  const W = 1024, H = 128
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  g.fillStyle = '#050505'
  g.fillRect(0, 0, W, H)
  const cells = pack?.routes || {}
  for (const [cell, text] of Object.entries(ROUTES)) {
    const c = cells[cell]
    if (!c) continue
    // uv has v up; the canvas has y down.
    const x = c[0] * W, y = (1 - c[3]) * H, w = (c[2] - c[0]) * W, h = (c[3] - c[1]) * H
    g.save()
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    g.fillStyle = '#ffae1a'
    g.shadowColor = '#ff8a00'
    g.shadowBlur = 6
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    let size = h * 0.72
    g.font = `bold ${size}px monospace`
    while (size > 8 && g.measureText(text).width > w * 0.92) {
      size -= 2
      g.font = `bold ${size}px monospace`
    }
    g.fillText(text, x + w / 2, y + h / 2 + 1)
    g.restore()
    // The dot matrix: a dark grid over the letters.
    g.fillStyle = 'rgba(0, 0, 0, 0.55)'
    for (let gx = x; gx < x + w; gx += 4) g.fillRect(gx, y, 1, h)
    for (let gy = y; gy < y + h; gy += 4) g.fillRect(x, gy, w, 1)
  }
  atlas = new THREE.CanvasTexture(canvas)
  atlas.colorSpace = THREE.SRGBColorSpace
  atlas.anisotropy = 4
  return atlas
}
export function labelMaterial() {
  const map = routeAtlas()
  return new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.8, roughness: 0.4, metalness: 0 })
}

// ---- traffic templates -------------------------------------------------------------------------
// The shell split by coat: paint (white, tinted per instance) apart from the rest.
function split(shell) {
  const coat = shell.attributes.coat, index = shell.index
  const paint = [], rest = []
  for (let t = 0; t < index.count; t += 3) {
    const to = coat.getX(index.getX(t)) === 1 ? paint : rest
    to.push(index.getX(t), index.getX(t + 1), index.getX(t + 2))
  }
  const part = (list) => {
    const g = new THREE.BufferGeometry()
    for (const name of ['position', 'normal', 'color', 'coat']) g.setAttribute(name, shell.attributes[name])
    g.setIndex(list)
    g.computeBoundingSphere()
    return g
  }
  return { skin: part(paint), trim: part(rest) }
}

export function busModel(name, addBatch, material) {
  const prop = pack?.props[name], spec = pack?.buses[name]
  if (!prop || !spec) return null
  const { skin, trim } = split(prop.shell)
  const info = { ...spec, axles: [...spec.axles], head: [...spec.head], tail: [...spec.tail] }
  info.trim = addBatch('body', trim, material)
  info.skin = addBatch('paint', skin, material)
  info.labels = prop.decal ? addBatch('labels', prop.decal.clone(), labelMaterial()) : null
  return info
}

// ---- the median station ------------------------------------------------------------------------
// Bakes pieces into three plain geometries (non-indexed, Float32): opaque, glass and lamp.
function bake(placed) {
  const out = { solid: [[], [], []], glass: [[], [], []], lamp: [[], [], []] }
  const p = new THREE.Vector3(), n = new THREE.Vector3(), nm = new THREE.Matrix3()
  for (const { prop, matrix } of placed) {
    nm.getNormalMatrix(matrix)
    for (const [part, geometry] of [['shell', prop.shell], ['lamp', prop.lamp]]) {
      if (!geometry) continue
      const pos = geometry.attributes.position, nor = geometry.attributes.normal, col = geometry.attributes.color
      const coat = geometry.attributes.coat, index = geometry.index
      for (let t = 0; t < index.count; t++) {
        const i = index.getX(t)
        const to = part === 'lamp' ? out.lamp : coat.getX(i) === 2 ? out.glass : out.solid
        p.fromBufferAttribute(pos, i).applyMatrix4(matrix)
        n.fromBufferAttribute(nor, i).applyMatrix3(nm).normalize()
        to[0].push(p.x, p.y, p.z)
        to[1].push(n.x, n.y, n.z)
        to[2].push(col.getX(i), col.getY(i), col.getZ(i))
      }
    }
  }
  const geometry = ([position, normal, color]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(color, 3))
    g.computeBoundingSphere()
    return g
  }
  return { solid: geometry(out.solid), glass: geometry(out.glass), lamp: geometry(out.lamp) }
}

// Where the pieces go along the station, in the pack's axes (length along +x, the front end at +x):
// [piece, centre x, turned (the piece's +x end facing -x)].
export function stationPlan(length = 30, ramps = 'front', station = pack?.station || { bay: 5, entry: 3, cap: 1, ramp: [9, 2.2] }) {
  const front = ramps === 'front' || ramps === 'both', back = ramps === 'back' || ramps === 'both'
  const fl = front ? station.entry : station.cap, bl = back ? station.entry : station.cap
  const n = Math.max(1, Math.round((length - fl - bl) / station.bay))
  const total = n * station.bay + fl + bl
  const half = total / 2
  const plan = [[front ? 'entry' : 'cap', half - fl / 2, false], [back ? 'entry' : 'cap', -half + bl / 2, true]]
  for (let k = 0; k < n; k++) plan.push(['bay', -half + bl + station.bay * (k + 0.5), false])
  if (front) plan.push(['ramp', half, false])
  if (back) plan.push(['ramp', -half, true])
  return { total, bays: n, plan, ramp: station.ramp }
}

export function buildStation({ length = 30, ramps = 'front' } = {}) {
  if (!pack) return null
  const st = pack.station
  const { total, plan, ramp } = stationPlan(length, ramps, st)
  // The pack runs along +x; turn it so +x becomes -z (the front end ahead, like a car's nose).
  const turn = new THREE.Matrix4().makeRotationY(Math.PI / 2)
  const placed = plan.map(([piece, x, turned]) => {
    const m = new THREE.Matrix4().makeTranslation(x, 0, 0)
    if (turned) m.multiply(new THREE.Matrix4().makeRotationY(Math.PI))
    return { prop: pack.props[PIECES[piece]], matrix: turn.clone().multiply(m) }
  })
  const baked = bake(placed)
  const group = new THREE.Group()
  group.name = 'brt-station'
  const solid = new THREE.Mesh(baked.solid, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, metalness: 0.1 }))
  const glass = new THREE.Mesh(baked.glass, new THREE.MeshStandardMaterial({
    vertexColors: true, roughness: 0.08, metalness: 0.3, transparent: true, opacity: 0.35, depthWrite: false,
  }))
  const lampMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0xfff1d6, emissiveIntensity: 0, roughness: 0.5 })
  const lamp = new THREE.Mesh(baked.lamp, lampMaterial)
  solid.name = 'brt-station-solid'
  glass.name = 'brt-station-glass'
  lamp.name = 'brt-station-lamp'
  solid.castShadow = solid.receiveShadow = true
  glass.renderOrder = 1
  group.add(solid, glass, lamp)
  const half = total / 2
  const ramped = []
  if (ramps === 'front' || ramps === 'both') ramped.push([-half - ramp[0], -half])
  if (ramps === 'back' || ramps === 'both') ramped.push([half, half + ramp[0]])
  const blocks = [{ x: 0, z: 0, hw: st.width / 2, hl: half, h: st.platform }]
  for (const [z0, z1] of ramped) blocks.push({ x: 0, z: (z0 + z1) / 2, hw: ramp[1] / 2, hl: (z1 - z0) / 2, h: st.platform })
  group.userData = {
    length: total, width: st.width, roof: st.width + 0.9, platform: st.platform, ramps: ramped, blocks,
    setLit(v) { lampMaterial.emissiveIntensity = Math.max(0, Math.min(1, v)) * 2 },
    dispose() {
      for (const m of [solid, glass, lamp]) {
        m.geometry.dispose()
        m.material.dispose()
      }
    },
  }
  return group
}
