// Train cars, from tools/train_assets.py's pack (public/assets/train-props.*), for trains.js.
// All invented: no operator's livery, name or logo. The destination boards show a place only.
//
//   loadTrains({ base, query })  fetches the pack once (in a browser this starts on import).
//   trainsReady()                true once it is in.
//   TRAIN_CARS                   commuter-cab, commuter-mid, rapid-cab, rapid-mid (the mids carry a
//                                pantograph). A cab car's cab is at its front; the far end of a train
//                                is the same car turned round.
//   trainGeometry(name)  For trains.js's instanced cars: one indexed BufferGeometry per car, FRONT AT
//       +Z, the rails' top at y = 0 and the middle of the length at the origin. Attributes: position,
//       normal, color (lamps baked white at the head and red at the tail, the boards amber or cyan),
//       coat (0 trim, 1 paint, 2 glass, for carPaint.js's lacquer({ mixed: true }) if wanted) and
//       aGlow (0, or 1 head lamp, 2 tail lamp, 3 board: to light them at night, or to swap head and
//       tail on a turned-round cab). Cached: the same geometry for every call. Null before the pack.
//   carInfo(name)  { length, width, height, floor, gauge, wheel, gap, bogies: [-b, b] (the bogie
//       centres along the length, 0.35 of it), coupler (centre to a coupler's face: half the length
//       plus half the gap, so coupled cars are 2 * coupler apart), nose (centre to the front of a cab
//       car), cab, pantograph }, or null before the pack.
//   buildTrainCar(name, { lead = true })  a Group FRONT AT -Z, like the game's other vehicles
//       (rotation.y = -heading points it along a heading), for a single car drawn on its own: three
//       draws (body under the lacquer, boards with their lettering, lamps). userData: { name, info,
//       update({ lead, night = 0 }) (head lamps white when leading, tail lamps red when not),
//       dispose() }.
//   trainParts(name)  the pack's { shell, decal, lamp } geometries (front at -z).
//   BOARD_TEXT  what buildTrainCar's boards say; set it before the first car is built.
import * as THREE from './three.module.min.js'
import { readUnits } from './units3d.js'
import { lacquer } from './carPaint.js'

export const TRAIN_CARS = ['commuter-cab', 'commuter-mid', 'rapid-cab', 'rapid-mid']
export const BOARD_TEXT = { commuter: 'JOHANNESBURG', rapid: 'AIRPORT' }

let pack = null, pending = null

export function readTrains(meta, buffer) {
  const units = readUnits(meta, buffer)
  return { meta, props: units.props, cars: meta.cars, boards: meta.boards, lamps: meta.lamps }
}
export function useTrains(meta, buffer) {
  pack = readTrains(meta, buffer)
  pending = Promise.resolve(true)
  return pack
}
export function trainsReady() {
  return !!pack
}
export function loadTrains({ base = new URL('./assets/', import.meta.url), query = '' } = {}) {
  if (pending) return pending
  if (typeof fetch === 'undefined' || typeof document === 'undefined') return (pending = Promise.resolve(false))
  pending = (async () => {
    try {
      const [meta, data] = await Promise.all(['json', 'bin'].map(async (ext) => {
        const r = await fetch(new URL('train-props.' + ext + query, base))
        if (!r.ok) throw Error('train-props.' + ext + ' ' + r.status)
        return ext === 'json' ? r.json() : r.arrayBuffer()
      }))
      pack = readTrains(meta, data)
      return true
    } catch (e) {
      console.warn('trains3d: no train models', e)
      return false
    }
  })()
  return pending
}
if (typeof document !== 'undefined') loadTrains()

export function carInfo(name) {
  const c = pack?.cars[name]
  return c ? { ...c, bogies: [...c.bogies] } : null
}
export function trainParts(name) {
  const p = pack?.props[name]
  return p ? { shell: p.shell, decal: p.decal, lamp: p.lamp } : null
}

// ---- one geometry a car, front at +z, for instancing ---------------------------------------------
const BOARD_COLOUR = { commuter: [1.0, 0.62, 0.1], rapid: [0.45, 0.9, 1.0] }
const merged = new Map()
export function trainGeometry(name) {
  if (merged.has(name)) return merged.get(name)
  const prop = pack?.props[name]
  if (!prop) return null
  const shell = prop.shell, src = shell.attributes
  const n = src.position.count
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), color = new Float32Array(n * 3)
  const coat = new Float32Array(n), glow = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    // Turned round about y: x and z change sign, y stays.
    position[i * 3] = -src.position.getX(i)
    position[i * 3 + 1] = src.position.getY(i)
    position[i * 3 + 2] = -src.position.getZ(i)
    normal[i * 3] = -src.normal.getX(i)
    normal[i * 3 + 1] = src.normal.getY(i)
    normal[i * 3 + 2] = -src.normal.getZ(i)
    color[i * 3] = src.color.getX(i)
    color[i * 3 + 1] = src.color.getY(i)
    color[i * 3 + 2] = src.color.getZ(i)
    coat[i] = src.coat.getX(i)
  }
  const index = []
  for (const g of [prop.shell, prop.decal, prop.lamp]) if (g) for (let t = 0; t < g.index.count; t++) index.push(g.index.getX(t))
  // Lamps and boards: their own colours, and aGlow to light them.
  const board = BOARD_COLOUR[name.split('-')[0]]
  const mark = (g, fn) => {
    if (!g) return
    for (let t = 0; t < g.index.count; t++) {
      const i = g.index.getX(t)
      const [k, c] = fn(i)
      glow[i] = k
      coat[i] = 0
      color.set(c, i * 3)
    }
  }
  mark(prop.decal, () => [3, board])
  mark(prop.lamp, (i) => (prop.lamp.attributes.aLamp.getX(i) === 0 ? [1, [1, 0.97, 0.9]] : [2, [0.8, 0.05, 0.03]]))
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('color', new THREE.BufferAttribute(color, 3))
  g.setAttribute('coat', new THREE.BufferAttribute(coat, 1))
  g.setAttribute('aGlow', new THREE.BufferAttribute(glow, 1))
  g.setIndex(index)
  g.computeBoundingBox()
  g.computeBoundingSphere()
  g.name = name
  merged.set(name, g)
  return g
}

// ---- the boards ----------------------------------------------------------------------------------
let atlas = null
function boardAtlas() {
  if (atlas !== null) return atlas
  if (typeof document === 'undefined') return (atlas = false)
  const W = 512, H = 128
  const canvas = document.createElement('canvas')
  canvas.width = W
  canvas.height = H
  const g = canvas.getContext('2d')
  if (!g) return (atlas = false)
  g.fillStyle = '#050505'
  g.fillRect(0, 0, W, H)
  for (const [cell, text] of Object.entries(BOARD_TEXT)) {
    const c = pack.boards[cell]
    if (!c) continue
    const x = c[0] * W, y = (1 - c[3]) * H, w = (c[2] - c[0]) * W, h = (c[3] - c[1]) * H
    g.save()
    g.beginPath()
    g.rect(x, y, w, h)
    g.clip()
    g.fillStyle = cell === 'rapid' ? '#7fe8ff' : '#ffae1a'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    let size = h * 0.7
    g.font = `bold ${size}px monospace`
    while (size > 8 && g.measureText(text).width > w * 0.9) {
      size -= 2
      g.font = `bold ${size}px monospace`
    }
    g.fillText(text, x + w / 2, y + h / 2 + 1)
    g.restore()
    g.fillStyle = 'rgba(0, 0, 0, 0.5)'
    for (let gx = x; gx < x + w; gx += 4) g.fillRect(gx, y, 1, h)
    for (let gy = y; gy < y + h; gy += 4) g.fillRect(x, gy, w, 1)
  }
  atlas = new THREE.CanvasTexture(canvas)
  atlas.colorSpace = THREE.SRGBColorSpace
  return atlas
}

// ---- materials -----------------------------------------------------------------------------------
let shared = null
function materials() {
  if (shared) return shared
  const map = boardAtlas() || null
  shared = {
    shell: lacquer(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.4, metalness: 0.18 }), { mixed: true, dirt: 0.3 }),
    board: new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: map ? 0xffffff : 0x000000, emissiveIntensity: 0.9, roughness: 0.4, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  }
  return shared
}
function lampMaterial() {
  const colours = { value: [new THREE.Color(), new THREE.Color()] }
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uLampColour = colours
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLamp;\nuniform vec3 uLampColour[2];\nvarying vec3 vLampColour;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLampColour = uLampColour[int(aLamp + 0.5)];')
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLampColour;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vLampColour;')
  }
  material.customProgramCacheKey = () => 'kassie-train-lamps'
  return { material, colours: colours.value }
}

export function buildTrainCar(name, { lead = true } = {}) {
  const prop = pack?.props[name], info = carInfo(name)
  if (!prop || !info) return null
  const m = materials()
  const group = new THREE.Group()
  group.name = 'train-' + name
  const body = new THREE.Mesh(prop.shell, m.shell)
  body.name = 'body'
  body.castShadow = true
  body.receiveShadow = true
  group.add(body)
  if (prop.decal) {
    const boards = new THREE.Mesh(prop.decal, m.board)
    boards.name = 'boards'
    group.add(boards)
  }
  let lamps = null
  if (prop.lamp) {
    lamps = lampMaterial()
    const mesh = new THREE.Mesh(prop.lamp, lamps.material)
    mesh.name = 'lamps'
    group.add(mesh)
  }
  const update = ({ lead: front = lead, night = 0 } = {}) => {
    lead = front
    if (!lamps) return
    const k = 1 + 2.5 * Math.max(0, Math.min(1, night))
    const [head, tail] = lamps.colours
    if (lead) {
      head.setRGB(1.0 * k, 0.97 * k, 0.9 * k)
      tail.setRGB(0.08, 0.02, 0.02)
    } else {
      head.setRGB(0.1, 0.1, 0.1)
      tail.setRGB(0.9 * k, 0.05, 0.03)
    }
  }
  update()
  group.userData = {
    name, info, update,
    dispose() {
      // The geometries belong to the pack and the body and board materials are shared.
      lamps?.material.dispose()
    },
  }
  return group
}
