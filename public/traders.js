// Shops and traders the way they stand in Gauteng, built in code and put on the buildings the map has.
//
// The Indian shopping streets: Fordsburg round Mint Road, Marabastad's Asiatic Bazaar, Laudium, Lenasia and Actonville.
// Spices heaped in sacks at the door, saris on stands, bolts of cloth, burfee and jalebi under glass, bunny chow and
// breyani, halaal butchers, gold, attar, and prayer goods with brass lamps and marigolds, under lights strung over
// the street. And everywhere people live: container salons, chicken dust, magwinya and mielies on the coals,
// airtime from a hatch, a car wash. What Fordsburg and Marabastad are known for comes from guides and news about them;
// the shops, their names and where along a street each one stands are invented. No real business is shown.
//
//   const traders = createTraders({ scene, world, ground })
//   traders.add(tile, city)     the shops: after city.add, before the tile is drawn: marks b.bazaar on the buildings it dresses,
//                               so city.js and neon.js leave their own signs off them
//   traders.settle(tile, city)  the kerbside traders: after city.enclose
//   traders.remove(tile);  traders.blocks(x, z, reach) for barriers.lend;  traders.update({ night })
//   traders.people(car, { night, wet })   spots for walkers.hold
import * as THREE from './three.module.min.js'
import { along, flags as F, TILE } from './roam.js'
import { Kit, picture, srgb } from './kit.js'
import { rng, seedOf, textSeed } from './roadwear.js'
const { abs, cos, floor, hypot, max, min, sin, PI } = Math

// at: [lat, lon] of the middle; r: metres; streets: the shopping streets, as the map names them; lights: strung over the road.
export const BAZAARS = [
  { id: 'fordsburg', at: [-26.2065, 28.0208], r: 750, streets: /^(Mint Road|M7 Mint Street|Central Road|Crown Road|Commercial Road|Lillian Road|Main Road)$/, lights: /Mint/ },
  { id: 'marabastad', at: [-25.7402, 28.1755], r: 800, streets: /^(R101 )?(Boom Street|Bazaar Street|Grand Street|7th Street|11th Street)$/ },
  { id: 'laudium', at: [-25.787, 28.1015], r: 1100, streets: /^(Bengal Street|Himalaya Street|Jewel Street|6th Avenue|Tangerine Street)$/ },
  { id: 'lenasia', at: [-26.3175, 27.835], r: 1300, streets: /^(Rose Avenue|R554 Nirvana Drive East|Gemsbok Street|Flamingo Street)$/ },
  { id: 'actonville', at: [-26.213, 28.299], r: 900, streets: /^(Patel Street|Singh Street|Surtee Street|Ally Street)$/, lights: /Patel/ },
]
export const WIDE = 4.5 // metres of wall to a shop
const MOST = 26 // shopfronts in one tile
// [what it says, the line under it, board, lettering]
export const SHOPS = {
  spice: [['MASALA CORNER', 'SPICES · ATCHAR · RICE', '#b5301c', '#ffe08a'], ['ELAICHI & SONS', 'SPICE MERCHANTS', '#1f6b43', '#ffe9b0']],
  sari: [['RESHAM SARIS', 'SILK · BRIDAL · PUNJABIS', '#8c1552', '#ffd97a'], ['NARGIS BOUTIQUE', 'SARIS · ABAYAS · SCARVES', '#4a2380', '#ffe3f2']],
  cloth: [['CHAAR YARDS', 'MATERIAL · CURTAINING', '#1c4f8f', '#ffffff'], ['BUTTONS & BOWS', 'HABERDASHERY · WOOL', '#f2c230', '#5b1430']],
  sweets: [['MITHAI HOUSE', 'BURFEE · JALEBI · LADDU', '#e85d8a', '#fff6dc'], ['GULAB SWEETMEATS', 'FRESH EVERY DAY', '#f08a24', '#fffbe8']],
  food: [['BUNNY & ROTI', 'HALAAL · BREYANI · CURRY', '#c8261d', '#ffd21f'], ['SAMOOSA STOP', 'HALAAL TAKE-AWAYS', '#157a5a', '#fff2b8']],
  meat: [['BABA BUTCHERY', 'HALAAL MEAT · WORS · KEBABS', '#ffffff', '#b01717'], ['CRESCENT MEATS', 'HALAAL BUTCHERY', '#0f5132', '#ffffff']],
  gold: [['SONA JEWELLERS', '22 CARAT · BANGLES', '#1a1a1f', '#f1c75b'], ['CHOORI PALACE', 'BANGLES · WATCHES · GIFTS', '#5a1030', '#ffd97a']],
  attar: [['OUDH & ATTAR', 'PERFUME · INCENSE · KUFIYAS', '#0f3d4a', '#f2dba0']],
  prayer: [['DIYA PRAYER GOODS', 'LAMPS · GARLANDS · BRASS', '#d9771a', '#fff4d0']],
  veg: [['DHANIA & CO', 'FRESH VEG · CHILLIES · DHOL', '#2f7a2b', '#fff6c8']],
  pots: [['DEG & DHOL', 'POTS · HARDWARE · CROCKERY', '#444a52', '#ffd84a']],
}
export const STANDS = {
  salon: [['MA BEAUTY SALON', 'BRAIDS · FADE · RELAX', '#7b2d8b', '#ffe3a8'], ['CLEAN CUT', 'BARBER · R50', '#1b1f2a', '#ff5a3c']],
  phones: [['FIX YOUR PHONE', 'SCREENS · AIRTIME · DATA', '#1c6fb8', '#ffffff']],
  spaza: [['KASI TUCK SHOP', 'BREAD · MILK · PARAFFIN', '#e0262b', '#ffffff']],
  chicken: [['CHICKEN DUST', 'FULL R70 · HALF R40 · PAP', '#ffcc1f', '#b01717']],
  magwinya: [['HOT MAGWINYA', 'R2 EACH · ATCHAR · TEA', '#f4efe0', '#8a3a14']],
  mielies: [['MIELIES', 'BRAAIED · R10', '#ffd21f', '#1f5a24']],
  wash: [['KASI CAR WASH', 'TAXI R80 · CAR R60', '#1a8fb3', '#ffffff']],
}
export const BAZAAR_SHOP_KINDS = Object.freeze(Object.keys(SHOPS))
export const KERB_STAND_KINDS = Object.freeze(Object.keys(STANDS))
export function bazaarAt(x, z, list = BAZAARS) {
  for (const b of list) {
    if (Number.isFinite(b.x) && Number.isFinite(b.z) && hypot(b.x - x, b.z - z) <= b.r) return b
  }
  return null
}

const BOARDS = [...Object.values(SHOPS), ...Object.values(STANDS)].flat()
const COLS = 4, ROWS = Math.ceil(BOARDS.length / COLS)

const C = (h) => srgb(h)
const WOOD = C('#8a6440'), STEEL = C('#8d959b'), GLASS = C('#2b3a42'), WARM = C('#ffdca0'), CREAM = C('#eee6d2'), SACK = C('#c9b083'), DARK = C('#1d1d20'), BRASS = C('#d9a63a'), WHITE = C('#eceae2')
const SPICE = ['#d99a14', '#b3261a', '#8a4a1f', '#c7641c', '#6b7a2a', '#e3c25a', '#7a2a1a', '#a88a4a'].map(C)
const SILK = ['#c2185b', '#e53935', '#8e24aa', '#00897b', '#f9a825', '#1e63c4', '#43a047', '#ff7043', '#5e35b1', '#00acc1'].map(C)
const SWEET = ['#f6c1d0', '#fff0c9', '#f39a1f', '#a8d08a', '#8a4a24', '#ffe07a'].map(C)

const ringArea = (p) => { let a = 0; for (let i = 0, n = p.length / 2; i < n; i++) { const j = (i + 1) % n; a += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1] } return a / 2 }

// ---- where they go ---------------------------------------------------------------------------
// The shopfronts of one tile: [{ b, x, z, nx, nz, gap, h, kind, board, seed }], (nx, nz) out of the wall to the street, gap
// metres of pavement in front. bazaars: BAZAARS with x, z filled in.
export function planShops(tile, city, bazaars) {
  const cx = (tile.tx + 0.5) * TILE, cz = -(tile.ty + 0.5) * TILE, out = []
  const z = bazaars.find((b) => hypot(b.x - cx, b.z - cz) < b.r + 360)
  if (!z) return out
  const kinds = Object.keys(SHOPS), front = (e) => z.streets.test(e.name) && !e.lift && !(e.flags & (F.tunnel | F.bridge | F.link))
  for (const b of tile.buildings) {
    if (out.length >= MOST) break
    if (b.made || b.down || b.replica || b.over || b.base || b.h < 2.7) continue
    const p = b.pts, n = p.length / 2, ccw = ringArea(p) > 0 ? 1 : -1
    for (let i = 0; i < n && out.length < MOST; i++) {
      const j = (i + 1) % n, ax = p[2 * i], az = p[2 * i + 1], dx = p[2 * j] - ax, dz = p[2 * j + 1] - az, len = hypot(dx, dz)
      if (len < WIDE + 0.6) continue
      const nx = (ccw * dz) / len, nz = (-ccw * dx) / len, mx = ax + dx / 2, mz = az + dz / 2
      if (hypot(mx - z.x, mz - z.z) > z.r) continue
      const units = min(5, floor((len - 0.6) / WIDE))
      for (let k = 0; k < units && out.length < MOST; k++) {
        const t = 0.5 + ((k - (units - 1) / 2) * WIDE) / len, x = ax + dx * t, zz = az + dz * t
        const r = city.nearestRoad(x + nx * 4, zz + nz * 4, 14, front)
        if (!r || !front(r.e)) continue
        const toX = r.x - x, toZ = r.z - zz, d = hypot(toX, toZ) || 1, gap = d - r.e.width / 2
        if ((toX * nx + toZ * nz) / d < 0.9 || gap < 0.7 || gap > 10) continue
        // Nothing built against it, and what stands at the door clear of every road: a corner shop has two.
        const deep = max(0.3, min(1.3, gap - 1.1))
        if (city.inBuilding(x + nx * 0.7, zz + nz * 0.7) || [-0.45, 0, 0.45].some((u) => city.offRoad(x + nx * deep - nz * WIDE * u, zz + nz * deep + nx * WIDE * u) <= 0)) continue
        const dice = rng(seedOf(x * 10, zz * 10, 77))
        if (dice() < 0.14) continue
        const last = out.length && out[out.length - 1].b === b ? out[out.length - 1].kind : ''
        let kind = kinds[floor(dice() * kinds.length)]
        if (kind === last) kind = kinds[(kinds.indexOf(kind) + 3) % kinds.length]
        b.bazaar = true
        out.push({ b, x, z: zz, nx, nz, gap, h: b.h, kind, board: floor(dice() * SHOPS[kind].length), seed: floor(dice() * 1e6) })
      }
    }
  }
  return out
}
// The traders of an ordinary tile: beside a street with houses on it, clear of every road, wall and other thing.
// SIZE: [along, deep] metres of ground each needs.
export const SIZE = { salon: [6.2, 2.6], phones: [3.2, 2.5], spaza: [3.2, 2.5], chicken: [2.6, 1.9], magwinya: [2.4, 1.8], mielies: [2, 1.7], wash: [5.4, 3.4] }
// Once the garden walls are up (city.enclose): city.inBuilding knows them too.
export function planStands(tile, city, height = () => 0) {
  const out = [], dice = rng(textSeed(tile.id) ^ 0x51a3), kinds = Object.keys(SIZE)
  const most = tile.buildings.length < 40 ? 0 : 1 + floor(dice() * 3)
  for (let tries = 0; tries < 40 && out.length < most; tries++) {
    const e = tile.edges[floor(dice() * tile.edges.length)], s = dice(), side = dice() < 0.5 ? 1 : -1, kind = kinds[floor(dice() * kinds.length)], seed = floor(dice() * 1e6)
    if (!e || e.kind < 3 || e.kind > 6 || e.lift || e.len < 50 || e.flags & (F.link | F.tunnel | F.bridge | F.roundabout)) continue
    const [w, d] = SIZE[kind], a = along(e, 15 + s * (e.len - 30), {}), off = e.width / 2 + 2.1 + d / 2
    const nx = cos(a.h) * side, nz = sin(a.h) * side // out from the road
    const x = a.x + nx * off, z = a.z + nz * off, tx = -nz, tz = nx, y = height(x, z)
    let ok = !!city.cell(floor((x + nx * 12) / 25), floor((z + nz * 12) / 25))?.walls.length
    for (let u = -0.5, su = 1 / Math.ceil(w / 0.55); u < 0.51; u += su) for (const v of [-0.5, -0.25, 0, 0.25, 0.5]) {
      if (!ok) break
      const px = x + tx * w * u + nx * d * v, pz = z + tz * w * u + nz * d * v
      if (city.inBuilding(px, pz) || city.offRoad(px, pz) < 0.6 || city.inWater?.(px, pz) || abs(height(px, pz) - y) > 0.3) ok = false
    }
    // A garden wall is thinner than the samples are apart: nothing may cross the plot.
    const at = (u, v) => [x + tx * w * u + nx * d * v, z + tz * w * u + nz * d * v]
    if (ok) for (const [a, b] of [[at(-0.5, -0.5), at(0.5, 0.5)], [at(-0.5, 0.5), at(0.5, -0.5)], [at(-0.5, 0), at(0.5, 0)], [at(-0.5, 0.5), at(0.5, 0.5)]]) if (city.blocked(a[0], a[1], b[0], b[1], 0.5, false)) ok = false
    if (!ok || out.some((o) => hypot(o.x - x, o.z - z) < 40)) continue
    out.push({ kind, x, z, nx: -nx, nz: -nz, w, d, board: floor(dice() * STANDS[kind].length), seed }) // faces the road
  }
  return out
}

// ---- how they are built -----------------------------------------------------------------------
// All in a frame of their own: x along the wall, z out to the street, y up from the pavement.
function frontOf(k, s, board) {
  const r = rng(s.seed), W = WIDE - 0.12, H = min(2.95, s.h - 0.75), deep = min(1.15, s.gap - 1.25), out = deep > 0.35, rows = SHOPS[s.kind][s.board]
  const trim = C(rows[2])
  // The front: painted piers, a stall riser, glass lit from inside, the door, and a roller-shutter box over it.
  for (const x of [-1, 1]) k.box(0.22, H, 0.2, x * (W / 2 - 0.11), 0, 0.1, trim)
  const door = r() < 0.5 ? 1 : -1, wx = -door * 0.55, ww = W - 1.55
  const dx = door * (W / 2 - 0.75)
  k.box(1.0, H - 0.35, 0.06, dx, 0, 0.05, DARK); k.box(0.84, H - 0.95, 0.02, dx, 0.45, 0.085, C('#6f5c3d'), 0.55); k.box(0.86, 0.36, 0.03, dx, 0.04, 0.09, trim)
  // Security bars over the glass of the door, its handle, and the shelves behind.
  for (let i = -2; i <= 2; i++) k.box(0.018, H - 0.95, 0.02, dx + i * 0.17, 0.45, 0.115, STEEL)
  for (const y of [0.9, 1.5]) k.box(0.84, 0.025, 0.025, dx, y, 0.12, STEEL)
  k.box(0.04, 0.3, 0.06, dx - door * 0.36, 0.95, 0.14, BRASS)
  for (let j = 0; j < 3; j++) for (let i = 0; i < 5; i++) k.box(0.13, 0.16 + ((i * 3 + j) % 3) * 0.05, 0.015, dx - 0.33 + i * 0.165, 0.7 + j * 0.45, 0.095, SILK[(i * 3 + j * 4 + s.seed) % 10], 0.2)
  k.box(ww, 0.5, 0.14, wx, 0, 0.07, s.kind === 'meat' ? WHITE : trim)
  k.box(ww, H - 0.85, 0.04, wx, 0.5, 0.03, GLASS); k.box(ww - 0.1, H - 1.0, 0.01, wx, 0.55, 0.055, C('#8a7650'), 0.7)
  if (!['sweets', 'gold', 'attar'].includes(s.kind)) for (let j = 0; j < 2; j++) {
    const y = 1.45 + j * 0.5
    if (y + 0.4 > H) continue
    k.box(ww - 0.2, 0.025, 0.02, wx, y, 0.06, WOOD, 0.3)
    for (let i = 0; i < 13; i++) k.box(0.14, 0.14 + ((i * 5 + j * 2 + s.seed) % 4) * 0.045, 0.012, wx - ww / 2 + 0.24 + (i * (ww - 0.48)) / 12, y + 0.025, 0.063, [SPICE, SILK][(i + j) % 2][(i * 3 + j + s.seed) % 8], 0.25)
  }
  for (let i = 0; i <= 2; i++) k.box(0.06, H - 0.85, 0.08, wx - ww / 2 + (ww * i) / 2, 0.5, 0.08, CREAM)
  k.box(W, 0.34, 0.26, 0, H - 0.34, 0.13, STEEL)
  board(rows, 0, H + 0.36, 0.2, W - 0.06, 0.7)
  // A striped awning where the pavement is wide enough.
  if (s.gap > 2.3) {
    const n = 12, reach = min(1.5, s.gap - 1), y1 = H - 0.05, y2 = H - 0.55
    for (let i = 0; i < n; i++) {
      const a = -W / 2 + (W * i) / n, b = a + W / n, col = i % 2 ? CREAM : trim
      k.face([a, y1, 0.2], [b, y1, 0.2], [b, y2, reach], [a, y2, reach], [0, 1, 0.3], col)
      k.face([a, y2, reach], [b, y2, reach], [b, y2 - 0.2, reach], [a, y2 - 0.2, reach], [0, 0, 1], col)
    }
    for (const x of [-1, 1]) k.tube([x * (W / 2 - 0.05), y2, reach], [x * (W / 2 - 0.05), y1 - 0.5, 0.15], 0.02, STEEL, 4)
  }
  const inWindow = (fn) => { for (let i = 0; i < 7; i++) fn(wx - ww / 2 + 0.25 + ((ww - 0.5) * i) / 6, i) }
  const heap = (x, z, y, R, col) => k.lathe([[R * 0.8, y, SACK], [R, y + R * 1.1, SACK], [R * 1.06, y + R * 1.25, SACK], [R * 0.95, y + R * 1.3, col], [R * 0.5, y + R * 1.75, col], [0.01, y + R * 2.1, col]], 10, { x, z })
  const mannequin = (x, z, col, edge) => {
    const skin = C('#7b5236'), hair = C('#1b1310')
    k.tube([x, 0, z], [x, 0.3, z], 0.03, STEEL, 5); k.lathe([[0.2, 0.02, STEEL], [0.01, 0.05, STEEL]], 10, { x, z })
    k.lathe([[0.3, 0.12, edge], [0.29, 0.2, col], [0.2, 0.85, col], [0.15, 1.02, col], [0.2, 1.25, edge], [0.17, 1.42, col], [0.05, 1.5, skin], [0.05, 1.56, skin], [0.1, 1.64, skin], [0.09, 1.76, hair], [0.01, 1.82, hair]], 12, { x, z })
    // The pallu, over the shoulder and down.
    k.face([x - 0.16, 1.42, z + 0.13], [x - 0.02, 1.46, z + 0.13], [x + 0.2, 0.5, z + 0.3], [x + 0.02, 0.42, z + 0.3], [0, 0, 1], edge)
  }
  const crate = (x, y, z, col) => { k.box(0.5, 0.2, 0.36, x, y, z, WOOD); for (let a = 0; a < 3; a++) for (let b = 0; b < 2; b++) k.lathe([[0.075, y + 0.17, col], [0.075, y + 0.24, col], [0.01, y + 0.31, col]], 6, { x: x - 0.16 + a * 0.16, z: z - 0.09 + b * 0.18 }) }
  switch (s.kind) {
    case 'spice':
      inWindow((x, i) => heap(x, 0.2, 0.5, 0.14, SPICE[(i * 3) % 8]))
      if (out) for (let i = 0; i < 6; i++) for (let j = 0; j < (deep > 0.8 ? 2 : 1); j++) heap(wx - ww / 2 + 0.25 + i * 0.48, 0.42 + j * 0.46, 0, 0.21 - j * 0.02, SPICE[(i * 5 + j * 3 + s.seed) % 8])
      break
    case 'sari':
      inWindow((x, i) => k.box(0.24, 1.5, 0.03, x, 0.6, 0.1, SILK[(i * 3 + s.seed) % 10], 0.25))
      if (out) for (let i = 0; i < 3; i++) mannequin(wx - ww / 2 + 0.4 + i * (ww - 0.8) / 2, 0.55, SILK[(i * 3 + s.seed) % 10], [BRASS, SILK[(i + s.seed + 5) % 10]][i % 2])
      break
    case 'cloth':
      inWindow((x, i) => k.tube([x, 0.6, 0.12], [x, 1.9, 0.12], 0.09, SILK[(i * 7 + s.seed) % 10], 8))
      if (out) for (let i = 0; i < 8; i++) { const x = wx - ww / 2 + 0.25 + i * (ww - 0.5) / 7; k.tube([x, 0.05, 0.75], [x, 1.45, 0.24], 0.08, SILK[(i * 3 + s.seed) % 10], 8) }
      break
    case 'sweets':
      for (let j = 0; j < 3; j++) inWindow((x, i) => { k.box(0.3, 0.03, 0.2, x, 0.72 + j * 0.42, 0.14, STEEL); k.box(0.26, 0.09, 0.17, x, 0.75 + j * 0.42, 0.14, SWEET[(i * 5 + j) % 6], 0.35) })
      break
    case 'food':
      k.box(ww, 0.95, 0.1, wx, 0, 0.16, STEEL)
      if (out) {
        k.box(ww - 0.3, 0.5, 0.5, wx, 0, 0.52, C('#6b7075')); k.box(0.5, 0.03, 0.4, wx + 1.0, 0.98, 0.52, DARK)
        for (let i = 0; i < 3; i++) k.lathe([[0.16, 0.5, DARK], [0.27, 0.62, STEEL], [0.28, 0.98, STEEL], [0.3, 1.0, STEEL], [0.24, 1.02, SPICE[i]], [0.01, 1.06, SPICE[i]]], 14, { x: wx - 0.8 + i * 0.75, z: 0.52 })
      }
      break
    case 'meat':
      inWindow((x, i) => { k.tube([x, 2.0, 0.12], [x, 1.75, 0.12], 0.012, STEEL, 4); const y = 1.72 - (i % 3) * 0.05, a = i % 2 ? C('#8f2f28') : C('#a8443a'), fat = C('#e6cfb8'); k.lathe([[0.01, 0.95, a], [0.06, 1.0, a, 0.1], [0.1, 1.2, a, 0.1], [0.075, 1.42, fat, 0.1], [0.045, 1.6, fat], [0.03, y, fat], [0.01, y + 0.02, fat]], 8, { x, z: 0.17 }) })
      break
    case 'gold':
      for (let j = 0; j < 4; j++) inWindow((x) => { k.box(0.24, 0.26, 0.02, x, 0.7 + j * 0.34, 0.08, C('#3a0d1c')); for (let a = 0; a < 3; a++) k.box(0.05, 0.05, 0.03, x - 0.07 + a * 0.07, 0.8 + j * 0.34, 0.1, BRASS, 1.4) })
      break
    case 'attar':
      for (let j = 0; j < 4; j++) inWindow((x, i) => k.lathe([[0.05, 0.62 + j * 0.36, SILK[(i + j * 3) % 10], 0.3], [0.05, 0.78 + j * 0.36, SILK[(i + j * 3) % 10], 0.3], [0.02, 0.8 + j * 0.36, BRASS], [0.02, 0.86 + j * 0.36, BRASS]], 6, { x, z: 0.12 }))
      break
    case 'prayer':
      // Garlands of marigolds over the front, brass lamps on a step.
      for (let i = 0; i < 9; i++) { const x = -W / 2 + 0.35 + i * (W - 0.7) / 8; for (let j = 0; j < 7; j++) k.box(0.09, 0.09, 0.09, x, H - 0.5 - j * 0.1, 0.28, j % 3 === 2 ? C('#fff3d0') : C('#ff9416')) }
      if (out) for (let i = 0; i < 5; i++) { const x = wx - 1 + i * 0.5, y = 0.62 + (i % 2) * 0.2; k.box(0.44, 0.35, 0.36, x, 0, 0.45, C('#a11a2c')); k.lathe([[0.12, 0.35, BRASS], [0.03, 0.42, BRASS], [0.03, y, BRASS], [0.13, y + 0.08, BRASS], [0.02, y + 0.1, WARM, 2], [0.01, y + 0.2, WARM, 2]], 10, { x, z: 0.45 }) }
      break
    case 'veg':
      if (out) for (let i = 0; i < 6; i++) for (let j = 0; j < (deep > 0.8 ? 2 : 1); j++) crate(wx - ww / 2 + 0.28 + i * 0.48, 0.55 - j * 0.25, 0.4 + j * 0.4, ['#4a1f5a', '#c4231c', '#2f7a2b', '#e8a21a', '#d9d3b0', '#5a8a2a'].map(C)[(i + j * 2) % 6])
      if (out) k.box(ww, 0.5, 0.3, wx, 0, 0.36, WOOD)
      break
    default:
      // Pots, from a breyani deg down to a tawa, stacked and hung.
      inWindow((x) => k.lathe([[0.1, 1.6, STEEL], [0.13, 1.75, STEEL], [0.01, 1.76, STEEL]], 10, { x, z: 0.14 }))
      if (out) for (let i = 0; i < 4; i++) for (let j = 0; j < 3 - (i % 2); j++) { const R = 0.34 - j * 0.08, y = [0, 0.42, 0.74][j]; k.lathe([[R * 0.85, y, STEEL], [R, y + 0.1, STEEL], [R, y + 0.36 - j * 0.06, STEEL], [R * 1.1, y + 0.4 - j * 0.06, STEEL], [0.01, y + 0.42 - j * 0.06, C('#b9bfc3')]], 14, { x: wx - ww / 2 + 0.4 + i * 0.7, z: 0.55 }) }
  }
}
function umbrella(k, x, z, a, b, r = 1.25, y = 2.25) {
  k.tube([x, 0, z], [x, y + 0.25, z], 0.025, STEEL, 5)
  const wedge = (i) => (floor(i / 2) % 2 ? a : b), rows = [[r, y - 0.08, wedge], [r * 0.8, y + 0.07, wedge], [r * 0.45, y + 0.22, wedge], [0.01, y + 0.3, wedge]]
  k.lathe(rows, 16, { x, z }); k.lathe(rows.map(([q, h, c]) => [q, h - 0.015, c]), 16, { x, z, inside: true })
  k.lathe([[r, y - 0.2, wedge], [r, y - 0.08, wedge]], 16, { x, z })
}
function coals(k, x, z, w) {
  // Half a drum on legs, coals and a grid.
  k.at(new THREE.Matrix4().makeRotationZ(-PI / 2).setPosition(x, 0.78, z), () => k.lathe([[0.01, -w / 2, DARK], [0.3, -w / 2, DARK], [0.3, w / 2, DARK], [0.01, w / 2, DARK]], 10, { from: -PI / 2, to: PI / 2 }))
  k.box(w - 0.06, 0.03, 0.54, x, 0.72, z, C('#ff4a14'), 1.6); k.box(w, 0.015, 0.58, x, 0.82, z, STEEL)
  for (const s of [-1, 1]) for (const q of [-0.2, 0.2]) k.tube([x + s * (w / 2 - 0.1), 0, z + q], [x + s * (w / 2 - 0.1), 0.6, z + q], 0.02, DARK, 4)
}
function standOf(k, s, board) {
  const r = rng(s.seed), rows = STANDS[s.kind][s.board], col = C(rows[2]), fg = C(rows[3]), f = s.d / 2
  if (s.kind === 'salon' || s.kind === 'phones' || s.kind === 'spaza') {
    // A shipping container: ribbed steel, a hatch cut in the side with its flap propped open.
    const W = s.w - 0.1, H = 2.55, back = -f + 0.1, face = f - 0.35, D = face - back, mid = (face + back) / 2, shell = s.kind === 'salon' ? C(['#9b3fae', '#d9447a', '#2aa198'][s.seed % 3]) : C(['#b5432c', '#2c6e8f', '#d8a02a', '#3f7d4e'][s.seed % 4])
    k.box(W, H, D, 0, 0.12, mid, shell)
    for (let i = 0; i < W / 0.3 - 1; i++) { const x = -W / 2 + 0.3 + i * 0.3; k.box(0.12, H - 0.3, 0.05, x, 0.27, back - 0.02, shell); if (abs(x) > W * 0.35) k.box(0.12, H - 0.3, 0.05, x, 0.27, face + 0.02, shell); else k.box(0.12, 0.62, 0.05, x, 0.27, face + 0.02, shell) }
    for (const x of [-1, 1]) for (const z of [back, face]) k.box(0.12, H + 0.02, 0.12, x * (W / 2 - 0.05), 0.11, z, shell)
    for (const y of [0.1, H]) k.box(W + 0.04, 0.14, 0.1, 0, y, face, shell)
    const w = W * 0.62
    k.box(w, 1.1, 0.03, 0, 1.0, face + 0.01, DARK); k.box(w - 0.1, 1.0, 0.02, 0, 1.05, face + 0.025, WARM, 0.75)
    k.box(w, 0.06, 0.34, 0, 0.96, face + 0.16, WOOD)
    k.face([-w / 2, 2.14, face], [w / 2, 2.14, face], [w / 2, 2.36, face + 0.85], [-w / 2, 2.36, face + 0.85], [0, 1, 0], shell)
    for (const q of [-1, 1]) k.tube([q * w * 0.47, 2.33, face + 0.8], [q * w * 0.47, 1.5, face + 0.02], 0.015, STEEL, 4)
    board(rows, 0, 3.0, face - 0.02, min(4.4, W - 0.2), min(0.75, W * 0.2)); for (const q of [-1, 1]) k.box(0.06, 0.8, 0.06, q * W * 0.33, H + 0.1, face - 0.08, STEEL)
    if (s.kind === 'salon') {
      // The painted heads every salon has: fade, afro, braids, bun.
      const disc = (x, y, z, rx, ry, c) => { for (let q = 0; q < 14; q++) { const a = (q / 14) * 2 * PI, b = ((q + 1) / 14) * 2 * PI; k.fan([x, y, z], [x + cos(a) * rx, y + sin(a) * ry, z], [x + cos(b) * rx, y + sin(b) * ry, z], [0, 0, 1], c, 0.35) } }
      const hair = C('#17100d')
      for (let i = 0; i < 5; i++) {
        const x = -w / 2 + 0.38 + (i * (w - 0.76)) / 4, z = face + 0.05, style = (i + s.seed) % 4, skin = [C('#6b4430'), C('#8a5a3c'), C('#4e3022')][i % 3]
        k.box(0.52, 0.8, 0.02, x, 1.16, face + 0.035, SILK[(i * 3 + s.seed) % 10], 0.35)
        if (style === 1) disc(x, 1.68, z, 0.2, 0.19, hair)
        if (style === 2) for (const q of [-1, 0, 1]) { k.box(0.035, 0.42, 0.006, x - 0.13 + q * 0.03, 1.28, z, hair); k.box(0.035, 0.42, 0.006, x + 0.13 + q * 0.03, 1.28, z, hair) }
        if (style === 3) disc(x, 1.83, z, 0.075, 0.07, hair)
        disc(x, 1.64, z + 0.003, 0.125, 0.15, hair); k.box(0.09, 0.2, 0.006, x, 1.32, z, skin); disc(x, 1.56, z + 0.006, 0.105, 0.145, skin); k.box(0.3, 0.12, 0.006, x, 1.2, z, WHITE, 0.3)
      }
      k.box(0.5, 0.45, 0.5, W * 0.4, 0, face + 0.45, C('#c7432f')); k.box(0.5, 0.5, 0.08, W * 0.4, 0.45, face + 0.22, C('#c7432f'))
    } else for (let i = 0; i < 9; i++) k.box(0.16, 0.2 + r() * 0.12, 0.12, -w / 2 + 0.15 + i * (w - 0.3) / 8, 1.02, face + 0.12, SILK[(i * 3 + s.seed) % 10], 0.2)
    return
  }
  if (s.kind === 'wash') {
    // Shade net on four poles, seen from under it too, a drum, buckets and a pressure washer.
    k.face([-2.6, 2.74, -1.6], [2.6, 2.74, -1.6], [2.6, 2.59, 1.6], [-2.6, 2.59, 1.6], [0, -1, 0], C('#1f5039'))
    for (const z of [-1.6, 1.6]) k.face([-2.6, z < 0 ? 2.75 : 2.6, z], [2.6, z < 0 ? 2.75 : 2.6, z], [2.6, z < 0 ? 2.55 : 2.4, z], [-2.6, z < 0 ? 2.55 : 2.4, z], [0, 0, z], C('#2b6b4a'))
    for (const x of [-1, 1]) for (const z of [-1, 1]) k.tube([x * 2.5, 0, z * 1.5], [x * 2.5, 2.7, z * 1.5], 0.04, STEEL, 6)
    k.face([-2.6, 2.75, -1.6], [2.6, 2.75, -1.6], [2.6, 2.6, 1.6], [-2.6, 2.6, 1.6], [0, 1, 0], C('#2b6b4a'))
    k.lathe([[0.29, 0, C('#1f5fa8')], [0.29, 0.88, C('#1f5fa8')], [0.27, 0.86, C('#5aa0c8')], [0.01, 0.86, C('#5aa0c8')]], 14, { x: -2.1, z: -1.1 })
    for (let i = 0; i < 3; i++) k.lathe([[0.12, 0, SILK[i * 2]], [0.16, 0.3, SILK[i * 2]], [0.01, 0.27, C('#9fc7d9')]], 10, { x: -1.4 + i * 0.45, z: -1.2 })
    k.box(0.4, 0.45, 0.5, 1.9, 0, -1.1, C('#e8b21a'))
    board(rows, 0, 2.25, 1.62, 3, 0.6)
    return
  }
  // A table, a fire, an umbrella and a hand-painted board.
  const tx = -s.w / 2 + 0.75, fx = s.w / 2 - 0.6
  umbrella(k, tx, -0.25, col, fg)
  k.box(1.1, 0.05, 0.6, tx, 0.74, 0, WOOD); for (const q of [-0.48, 0.48]) for (const z of [-0.24, 0.24]) k.tube([tx + q, 0, z], [tx + q, 0.74, z], 0.02, STEEL, 4)
  coals(k, fx, 0, 1)
  if (s.kind === 'mielies') {
    for (let i = 0; i < 6; i++) k.tube([fx - 0.4 + i * 0.16, 0.86, -0.12], [fx - 0.4 + i * 0.16, 0.86, 0.14], 0.03, i % 3 ? C('#f0c020') : C('#7a5a1a'), 7, 0, 0.02)
    for (let i = 0; i < 14; i++) k.tube([tx - 0.4 + (i % 7) * 0.13, 0.82 + floor(i / 7) * 0.06, -0.15], [tx - 0.4 + (i % 7) * 0.13, 0.82 + floor(i / 7) * 0.06, 0.16], 0.035, C('#7fae3e'), 6, 0, 0.015)
  } else if (s.kind === 'chicken') {
    for (let i = 0; i < 6; i++) k.lathe([[0.02, 0.83, C('#c4702a')], [0.09, 0.86, C('#c4702a')], [0.07, 0.93, C('#e09038')], [0.01, 0.95, C('#e09038')]], 8, { x: fx - 0.36 + (i % 3) * 0.34, z: -0.13 + floor(i / 3) * 0.26 })
    for (let i = 0; i < 3; i++) k.lathe([[0.12, 0.79, WHITE], [0.13, 0.95, WHITE], [0.01, 0.96, WHITE]], 10, { x: tx - 0.3 + i * 0.3, z: 0 })
  } else {
    k.lathe([[0.2, 0.82, DARK], [0.3, 0.98, DARK], [0.01, 0.95, C('#d99a2a')]], 14, { x: fx, z: 0 })
    for (let i = 0; i < 12; i++) k.lathe([[0.02, 0.79, C('#b5732a')], [0.07, 0.83, C('#c98636')], [0.01, 0.9, C('#d99a48')]], 7, { x: tx - 0.39 + (i % 6) * 0.15, z: -0.1 + floor(i / 6) * 0.17 })
  }
  board(rows, tx, 0.42, 0.34, 1.05, 0.5)
}

export function createTraders({ scene, world, ground = () => 0 }) {
  const bazaars = BAZAARS.map((b) => { const [x, z] = world(...b.at); return { ...b, x, z } })
  const live = new Map()
  const map = picture(2048, 128 * ROWS, (g) => {
    BOARDS.forEach(([text, sub, bg, fg], i) => {
      const x = (i % COLS) * 512, y = floor(i / COLS) * 128
      g.fillStyle = bg; g.fillRect(x, y, 512, 128)
      g.strokeStyle = fg; g.lineWidth = 4; g.strokeRect(x + 7, y + 7, 498, 114)
      g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle'
      g.font = '900 58px "Arial Black", Impact, sans-serif'; g.fillText(text, x + 256, y + 52, 470)
      g.font = '700 27px Arial, sans-serif'; g.fillText(sub, x + 256, y + 98, 470)
    })
  })
  const signs = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: map ? 0xffffff : 0, emissiveIntensity: 0.1, roughness: 0.65 })
  signs.name = 'trader-signs'

  function build(shops, stands, lights, tile) {
    const k = new Kit(), pos = [], nor = [], uv = [], ox = (tile.tx + 0.5) * TILE, oz = -(tile.ty + 0.5) * TILE, v = new THREE.Vector3()
    let frame = null
    const board = (rows, x, y, z, w, h) => {
      const i = BOARDS.indexOf(rows), u0 = (i % COLS) / COLS, v1 = 1 - floor(i / COLS) / ROWS, u1 = u0 + 1 / COLS, v0 = v1 - 1 / ROWS
      k.box(w + 0.06, h + 0.06, 0.06, x, y - h / 2 - 0.03, z - 0.04, DARK)
      const c = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]]
      for (const q of [0, 1, 2, 0, 2, 3]) { const [a, b, s, t] = c[q]; v.set(x + (a * w) / 2, y + (b * h) / 2, z).applyMatrix4(frame); pos.push(v.x, v.y, v.z); v.set(0, 0, 1).transformDirection(frame); nor.push(v.x, v.y, v.z); uv.push(s, t) }
    }
    const put = (s, fn) => { frame = new THREE.Matrix4().set(s.nz, 0, s.nx, s.x - ox, 0, 1, 0, s.y, -s.nx, 0, s.nz, s.z - oz, 0, 0, 0, 1); k.at(frame, () => fn(k, s, board)) }
    for (const s of shops) { s.y = ground(s.x + s.nx * 0.4, s.z + s.nz * 0.4) - 0.02; put(s, frontOf) }
    for (const s of stands) { s.y = ground(s.x, s.z); put(s, standOf) }
    for (const l of lights) {
      // Bulbs on a wire from pole to pole, sagging over the street.
      const [a, b] = l.ends, n = 14, col = [C('#ffcf5a'), C('#ff5a4a'), C('#5ad07a'), C('#5aa8ff')]
      for (const p of l.ends) k.tube([p.x - ox, p.y, p.z - oz], [p.x - ox, p.y + 5.6, p.z - oz], 0.06, STEEL, 6)
      const at = (t) => [a.x + (b.x - a.x) * t - ox, a.y + (b.y - a.y) * t + 5.55 - 2.5 * t * (1 - t), a.z + (b.z - a.z) * t - oz]
      for (let i = 0; i < n; i++) { k.tube(at(i / n), at((i + 1) / n), 0.012, DARK, 3); const c = at((i + 0.5) / n); k.box(0.1, 0.13, 0.1, c[0], c[1] - 0.14, c[2], col[i % 4], 4) }
    }
    const group = new THREE.Group()
    group.name = 'traders-' + tile.id
    group.position.set(ox, 0, oz)
    group.add(k.mesh('traders'))
    if (pos.length) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
      g.computeBoundingSphere()
      const m = new THREE.Mesh(g, signs)
      m.name = 'trader-signs'; m.receiveShadow = true
      group.add(m)
    }
    group.updateMatrixWorld(true)
    group.traverse((o) => { o.matrixAutoUpdate = false })
    return { group, triangles: k.triangles }
  }
  // Lights across the streets that have them, every 26 m, where both pavements are clear.
  function strings(tile, city) {
    const out = []
    for (const z of bazaars) if (z.lights && hypot(z.x - (tile.tx + 0.5) * TILE, z.z + (tile.ty + 0.5) * TILE) < z.r + 360)
      for (const e of tile.edges) if (z.lights.test(e.name) && z.streets.test(e.name) && !e.lift && e.len > 24)
        for (let s = 13; s < e.len - 8 && out.length < 16; s += 26) {
          const a = along(e, s, {}), o = e.width / 2 + 0.9
          if (hypot(a.x - z.x, a.z - z.z) > z.r) continue
          const ends = [-1, 1].map((q) => { const x = a.x + cos(a.h) * o * q, zz = a.z + sin(a.h) * o * q; return { x, z: zz, y: ground(x, zz) } })
          if (ends.some((p) => city.inBuilding(p.x, p.z) || city.nearestRoad(p.x, p.z, 8, (q) => q !== e && q.kind < 9 && !q.lift)?.d < 4)) continue
          out.push({ ends })
        }
    return out
  }
  function remove(tile) {
    const t = live.get(tile)
    if (!t) return
    scene?.remove(t.group)
    for (const m of t.group.children) m.geometry.dispose()
    live.delete(tile)
  }
  function put(tile, shops, stands, lights) {
    if (!shops.length && !stands.length && !lights.length) return
    const made = build(shops, stands, lights, tile), blocks = []
    for (const s of stands) if (s.kind !== 'wash') for (const u of s.w > 4 ? [-0.33, 0, 0.33] : [-0.2, 0.2]) blocks.push({ x: s.x + s.nz * s.w * u, z: s.z - s.nx * s.w * u, y: s.y, r: s.d * 0.42, kind: 'trader' })
    for (const l of lights) for (const p of l.ends) blocks.push({ x: p.x, z: p.z, y: p.y, r: 0.12, kind: 'trader' })
    live.set(tile, { shops, stands, lights, blocks, ...made })
    scene?.add(made.group)
  }
  return {
    live, bazaars, remove,
    add(tile, city) {
      const shops = planShops(tile, city, bazaars), lights = strings(tile, city)
      if (shops.length) tile.fronts = shops.map((s) => ({ x: s.x + s.nx, z: s.z + s.nz, r: 4 })) // no garden wall across them
      put(tile, shops, [], lights)
    },
    settle(tile, city) { if (!live.has(tile)) put(tile, [], planStands(tile, city, ground), []) },
    blocks(x, z, reach) { const out = []; for (const t of live.values()) for (const b of t.blocks) if (abs(b.x - x) <= reach && abs(b.z - z) <= reach) out.push(b); return out },
    // The nearest kerbside stand of one of these kinds: { kind, x, z } or null (tradeLife.js).
    near(x, z, reach, kinds) {
      let best = null, bd = reach
      for (const t of live.values()) for (const s of t.stands) { const d = hypot(s.x - x, s.z - z); if (d < bd && kinds.includes(s.kind)) { bd = d; best = s } }
      return best
    },
    // The nearest Indian bazaar shopfront (Fordsburg/Marabastad/Laudium/Lenasia/Actonville):
    // { kind, x, z, nx, nz, d, name, sub, seed } or null (kerbservicelife.js).
    nearShop(x, z, reach = 20, kinds = null) {
      let best = null, bd = reach
      for (const t of live.values()) for (const s of t.shops) {
        if (kinds && !kinds.includes(s.kind)) continue
        const d = hypot(s.x - x, s.z - z)
        if (d < bd) { bd = d; best = s }
      }
      if (!best) return null
      const meta = SHOPS[best.kind]?.[best.board] ?? [best.kind.toUpperCase(), '']
      return { ...best, d: bd, name: meta[0], sub: meta[1] }
    },
    bazaarName(x, z) {
      const b = bazaarAt(x, z, bazaars)
      return b ? b.id.charAt(0).toUpperCase() + b.id.slice(1) : ''
    },
    people(car, { night = 0, wet = 0 } = {}) {
      const near = []
      for (const [tile, t] of live) for (const list of [t.shops, t.stands]) for (let i = 0; i < list.length; i++) {
        const s = list[i], d = hypot(s.x - car.x, s.z - car.z)
        if (d < 110) near.push({ s, d, key: 'tr' + tile.id + (list === t.shops ? 's' : 'k') + i, shop: list === t.shops })
      }
      near.sort((a, b) => a.d - b.d)
      const out = []
      for (const { s, key, shop } of near) {
        if (out.length >= 16) break
        const dice = s.seed % 100, busy = 100 * (shop ? 0.55 : 0.7) * (1 - 0.5 * night) * (1 - 0.7 * wet), h = Math.atan2(s.nx, -s.nz)
        if (shop) {
          const o = min(1.9, s.gap - 0.5) // clear of what stands at the door
          if (o < 0.5) continue
          if (dice < busy) out.push({ key, kind: 'group', n: dice % 3 ? 2 : 1, x: s.x + s.nx * o, z: s.z + s.nz * o })
          else if (dice < 85 && night < 0.6) out.push({ key, kind: 'vendor', n: 1, h, x: s.x + s.nx * 0.45 + s.nz * 2.1, z: s.z + s.nz * 0.45 - s.nx * 2.1 })
        } else if (night < 0.75) {
          if (s.d < 2.2) out.push({ key, kind: 'vendor', n: 1, h, x: s.x - s.nx * s.d * 0.42, z: s.z - s.nz * s.d * 0.42 })
          if (dice < busy) out.push({ key: key + 'c', kind: 'group', n: 2, x: s.x + s.nx * (s.d / 2 + 0.55), z: s.z + s.nz * (s.d / 2 + 0.55) })
        }
      }
      return out
    },
    update({ night = 0 } = {}) { signs.emissiveIntensity = 0.08 + 0.75 * night },
    dispose() { for (const t of [...live.keys()]) remove(t); map?.dispose(); signs.dispose() },
  }
}
