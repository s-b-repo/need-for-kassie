// The six fronts as they stand on the street: a lock-up with a roller door behind the pavement, its name over it (or
// FOR SALE and a price), and by the door what the place deals in. Each is one mesh and a board, made once when he first
// comes near and kept.
//
//   const yards = createFrontYards({ scene, ground, low })
//   yards.frame(car)            shows the ones near him      yards.open(id, on)   his own board, or the one with the price
//   yards.night(v)              the boards glow after dark   yards.blocks(x, z, reach)   for barriers.lend
//   yards.people(id, front)     who stands there (walkers.js hold)        yards.dispose()
import * as THREE from './three.module.min.js'
import { Kit, picture, srgb } from './kit.js'
import { PLACES } from './empireStreet.js'

const { sin, cos, hypot, abs, atan2 } = Math
export const BACK = 3.75, SHOW = 420, WIDE = 5
const C = srgb, STEEL = C('#8d959b'), DARK = C('#1d1d20'), WOOD = C('#8a6440'), WHITE = C('#eceae2'), RUBBER = C('#26272b')

// [the name, the line under it, board, lettering, the walls]
export const BOARDS = {
  plates: ['GHOST PLATES', 'NUMBER PLATES · WHILE YOU WAIT', '#123a52', '#6fd3ff', '#3d5866'],
  spaza: ['SPAZA SUPPLY DEPOT', 'BREAD · AIRTIME · GAS · ICE', '#c8261d', '#ffe08a', '#a8764a'],
  chopshop: ['WYNBERG PANEL YARD', 'PANELS · DOORS · LOCKS · KEYS', '#20242b', '#ffb020', '#5b6068'],
  tavern: ['TOWNSHIP LOUNGE', 'QUARTS · POOL · GOOD PEOPLE', '#4a1f6b', '#ffd84a', '#6a4a80'],
  towfleet: ['PRIVATE TOW FLEET', '24 HOURS · WE FIND YOU', '#d98c14', '#14100a', '#7a6a3a'],
  vault: ['LEDGER VAULT OFFICE', 'ACCOUNTS · BY APPOINTMENT', '#141416', '#f1c75b', '#33363c'],
}
const PRICES = { plates: 'R25 000', spaza: 'R60 000', chopshop: 'R180 000', tavern: 'R420 000', towfleet: 'R950 000', vault: 'R2 500 000' }
const IDS = Object.keys(BOARDS), ROWS = IDS.length

// In a frame of its own: x along the wall, z out to the street, y up from the pavement.
function build(k, id) {
  const wall = C(BOARDS[id][4]), trim = C(BOARDS[id][2])
  k.box(WIDE, 2.75, 0.8, 0, 0, 0, wall)
  k.box(WIDE + 0.2, 0.12, 1.15, 0, 2.75, 0.1, trim)
  for (const x of [-1, 1]) k.box(0.16, 2.75, 0.9, x * (WIDE / 2 - 0.08), 0, 0.02, trim)
  // The roller door, ribbed, and its box; a steel door beside it with a lamp over it.
  k.box(2.7, 2.2, 0.05, -0.75, 0, 0.42, STEEL)
  for (let i = 0; i < 13; i++) k.box(2.7, 0.035, 0.04, -0.75, 0.12 + i * 0.165, 0.45, C(i % 2 ? '#7b848b' : '#a2abb1'))
  k.box(2.9, 0.3, 0.24, -0.75, 2.2, 0.48, STEEL)
  k.box(0.95, 2.05, 0.06, 1.55, 0, 0.42, DARK)
  k.box(0.72, 0.45, 0.02, 1.55, 1.35, 0.46, C('#ffdca0'), 1.1)
  for (let i = -2; i <= 2; i++) k.box(0.025, 0.45, 0.03, 1.55 + i * 0.15, 1.35, 0.475, STEEL)
  k.box(0.05, 0.26, 0.07, 1.2, 0.95, 0.48, C('#d9a63a'))
  k.box(0.34, 0.12, 0.2, 1.55, 2.2, 0.52, C('#fff2cf'), 3)
  for (const x of [-1, 1]) k.box(0.07, 0.95, 0.07, x * 1.9, 2.87, -0.1, STEEL)
  const tyre = (x, z, n) => { for (let i = 0; i < n; i++) k.lathe([[0.17, i * 0.2, RUBBER], [0.33, i * 0.2 + 0.02, RUBBER], [0.33, i * 0.2 + 0.18, RUBBER], [0.17, i * 0.2 + 0.2, RUBBER], [0.17, i * 0.2, RUBBER]], 14, { x, z }) }
  const crates = (x, z, n, col) => { for (let i = 0; i < n; i++) { k.box(0.44, 0.27, 0.34, x, i * 0.28, z, C(col)); for (let j = 0; j < 6; j++) k.lathe([[0.035, i * 0.28 + 0.26, C('#5a3a1a')], [0.02, i * 0.28 + 0.36, C('#c9a13a')]], 5, { x: x - 0.14 + (j % 3) * 0.14, z: z - 0.07 + (j > 2 ? 0.14 : 0) }) } }
  const l = -WIDE / 2 - 0.5, r = WIDE / 2 + 0.5
  if (id === 'plates') for (let i = 0; i < 6; i++) { k.box(0.52, 0.13, 0.02, 0.3 - 0.6 * (i % 3) - 0.45, 1.25 + (i > 2 ? 0.24 : 0), 0.5, i % 2 ? WHITE : C('#ffd21f')); k.box(0.3, 0.05, 0.01, 0.3 - 0.6 * (i % 3) - 0.45, 1.29 + (i > 2 ? 0.24 : 0), 0.515, DARK) }
  if (id === 'spaza') { crates(l, 0.1, 4, '#c8261d'); crates(r, 0.1, 3, '#1c6fb8'); k.lathe([[0.17, 0, C('#d8d8d2')], [0.17, 0.75, C('#d8d8d2')], [0.08, 0.9, STEEL], [0.05, 1, STEEL]], 12, { x: r + 0.45, z: 0.1 }) }
  if (id === 'chopshop') { tyre(l, 0.05, 4); tyre(r, 0.1, 2); k.box(0.9, 1.05, 0.07, r + 0.55, 0.05, -0.1, C('#b3261a')); k.box(0.55, 0.3, 0.08, r + 0.6, 0.68, -0.1, C('#2b3a42')) }
  if (id === 'tavern') { crates(l, 0.05, 5, '#d99a14'); crates(l - 0.5, 0.05, 3, '#d99a14'); crates(r, 0.05, 2, '#2f7a2b') }
  if (id === 'towfleet') {
    k.lathe([[0.3, 0, C('#1c1c1c')], [0.3, 0.55, C('#d98c14')], [0.12, 0.58, STEEL], [0.12, 0.8, STEEL]], 14, { x: l, z: 0.05 })
    k.tube([r, 0, 0], [r, 1.9, 0], 0.05, STEEL, 6); k.tube([r, 1.9, 0], [r, 1.9, 0.5], 0.04, STEEL, 6); k.tube([r, 1.9, 0.48], [r, 1.3, 0.48], 0.015, DARK, 4); k.box(0.12, 0.2, 0.08, r, 1.12, 0.48, C('#d9a63a'))
    for (const x of [-1.6, 1.6]) k.lathe([[0.1, 2.87, C('#ff8a1f'), 3], [0.08, 3.02, C('#ff8a1f'), 3], [0.01, 3.05, C('#ff8a1f'), 3]], 10, { x, z: 0.45 })
  }
  if (id === 'vault') {
    for (const x of [l, r]) { k.lathe([[0.24, 0, DARK], [0.28, 0.45, DARK], [0.22, 0.47, C('#3b2a1a')]], 12, { x, z: 0.05 }); k.lathe([[0.02, 0.45, C('#2f7a2b')], [0.26, 0.8, C('#3f8f3a')], [0.2, 1.2, C('#357f31')], [0.01, 1.45, C('#3f8f3a')]], 9, { x, z: 0.05 }) }
    for (const x of [-2.2, 2.2]) { k.box(0.1, 0.1, 0.3, x, 2.5, 0.6, WHITE); k.box(0.06, 0.06, 0.02, x, 2.52, 0.76, C('#ff3b2f'), 3) }
  }
  k.box(4.5, 1.06, 0.08, 0, 2.95, 0.02, DARK)
}

export function createFrontYards({ scene, ground = () => 0 }) {
  const map = picture(1024, 128 * ROWS, (g) => IDS.forEach((id, i) => {
    const [name, sub, bg, fg] = BOARDS[id]
    const plank = (x, back, ink, big, small) => {
      g.fillStyle = back; g.fillRect(x, i * 128, 512, 128)
      g.strokeStyle = ink; g.lineWidth = 4; g.strokeRect(x + 7, i * 128 + 7, 498, 114)
      g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.font = '900 54px "Arial Black", Impact, sans-serif'; g.fillText(big, x + 256, i * 128 + 52, 470)
      g.font = '700 27px Arial, sans-serif'; g.fillText(small, x + 256, i * 128 + 98, 470)
    }
    plank(0, bg, fg, name, sub)
    plank(512, '#f4efe0', '#b01717', 'FOR SALE', 'WITH THE GOODWILL · ' + PRICES[id])
  }))
  const material = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: map ? 0xffffff : 0, emissiveIntensity: 0.1, roughness: 0.65 })
  material.name = 'front-signs'
  const made = new Map(), mine = new Set()
  function board(id, mineNow) {
    const i = IDS.indexOf(id), u = mineNow ? 0 : 0.5, v = 1 - (i + 1) / ROWS, g = new THREE.PlaneGeometry(4.4, 0.98), a = g.attributes.uv
    for (let k = 0; k < a.count; k++) a.setXY(k, u + a.getX(k) * 0.5, v + a.getY(k) / ROWS)
    const m = new THREE.Mesh(g, material)
    m.position.set(0, 3.48, 0.07)
    m.name = 'front-sign'
    m.receiveShadow = true
    return m
  }
  function make(id) {
    const p = PLACES[id], k = new Kit(), group = new THREE.Group()
    build(k, id)
    const x = p.x - cos(p.h) * BACK, z = p.z - sin(p.h) * BACK, his = board(id, true), sale = board(id, false)
    group.name = 'front-' + id
    group.add(k.mesh('front-yard'), his, sale)
    group.position.set(x, ground(x, z) - 0.03, z)
    group.rotation.y = atan2(cos(p.h), sin(p.h)) // its face, local z, looks at the street
    const y = { group, his, sale, x, z }
    made.set(id, y)
    show(id)
    return y
  }
  function show(id) { const y = made.get(id); if (y) { y.his.visible = mine.has(id); y.sale.visible = !mine.has(id) } }
  // From the front: metres along the street (positive: ahead of a car that stands there) and back from its kerb.
  const spot = (id, along, back) => { const p = PLACES[id]; return { x: p.x - cos(p.h) * back + sin(p.h) * along, z: p.z - sin(p.h) * back - cos(p.h) * along } }
  return {
    spot,
    open(id, on) { if (on === mine.has(id)) return; if (on) mine.add(id); else mine.delete(id); show(id) },
    frame(car) {
      for (const id of IDS) {
        const p = PLACES[id], near = hypot(p.x - car.x, p.z - car.z) < SHOW, y = made.get(id) ?? (near ? make(id) : null)
        if (!y || near === !!y.group.parent) continue
        if (near) scene.add(y.group)
        else scene.remove(y.group)
      }
    },
    night(v) { material.emissiveIntensity = 0.08 + 0.75 * v },
    blocks(x, z, reach) {
      const out = []
      for (const [, y] of made) if (y.group.parent && abs(y.x - x) < reach + 3 && abs(y.z - z) < reach + 3) for (const u of [-2, -1, 0, 1, 2]) {
        const a = y.group.rotation.y, bx = y.x + cos(a) * u, bz = y.z - sin(a) * u
        out.push({ x: bx, z: bz, y: y.group.position.y, r: 0.55, kind: 'trader' })
      }
      return out
    },
    // The one who runs the place and his guards; for one that is for sale, a man with a clipboard.
    people(id, front) {
      const p = PLACES[id], face = p.h + Math.PI / 2, at = (along, back, o) => ({ ...spot(id, along, back), h: face, ...o })
      if (!front?.owned) return { key: 'front:' + id + ':sale', kind: 'cast', n: 1, ...spot(id, 1.4, 2.7), cast: [at(1.4, 2.75, { role: 'front-agent', act: 1, figure: 'elder', top: 0xe8e0cc, legs: 0x3a3d44 })] }
      const col = parseInt(BOARDS[id][2].slice(1), 16), guards = front.staff.guard, others = front.staff.driver + front.staff.accountant
      const cast = [at(-1.5, 2.75, { role: 'front-boss', act: 8, figure: id === 'vault' ? 'lady' : id === 'spaza' ? 'thick' : 'worker', top: col, legs: 0x23262e })]
      for (let i = 0; i < guards; i++) cast.push(at([2.6, -3.2, 3.6][i], 2.65, { role: 'front-guard', act: 3, figure: i === 1 ? 'strong' : 'guard', top: 0x14161a, legs: 0x14161a }))
      if (others) cast.push(at(0.3, 2.7, { role: 'front-hand', act: 1, figure: 'youth', top: 0x3f7f8f, legs: 0x2a3140 }))
      return { key: 'front:' + id + ':' + guards + (others ? 'h' : ''), kind: 'cast', n: cast.length, ...spot(id, 0, 2.7), cast }
    },
    dispose() {
      for (const y of made.values()) { scene.remove(y.group); for (const m of y.group.children) m.geometry.dispose() }
      made.clear(); material.dispose(); map?.dispose()
    },
  }
}