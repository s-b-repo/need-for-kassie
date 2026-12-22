// Grass that sways in the wind, and the bushes a car can hide in, for free roam.
//
// Grass: tufts of Highveld bunch grass, three crossed cards each, drawn only round the car (one
// instanced draw). A tuft grows where the ground shader (surfaces.js earth) draws grass, in that
// grass's colour, worked out here with the same sums (groundCover); never on a street or its
// footpath, in a building, in water, on a car park or on sand, and hardly ever on grey paving.
// Lawns round houses are short and sparse; open veld is long. A seed per 25 m cell puts the same
// tuft in the same place on every visit (plantCell).
//
// Bushes: roam.js City.shrubs lays them out in tile.bushes, because they are cover from the police
// sight line. They are drawn here as a lumpy leafy core with leaf cards through it, in two instanced
// draws: the near ones cast shadows. Some garden shrubs flower (bougainvillea magenta, plumbago blue,
// white).
//
// The wind bends both, in gusts that roll across the ground, and the player's car parts the grass
// and pushes the bushes aside as it drives through. The paintings are made here, blade by blade and
// leaf by leaf: nothing is loaded and nothing is a photograph.
//
//   const grass = createGrass({ scene, city, ground, imagery, low })
//   grass.add(tile)                after city.shrubs(tile)
//   grass.remove(tile)             before city.remove(tile.tx, tile.ty)
//   grass.update({ x, z, speed, snow, wet })   every frame
//   grass.setWind(strength, heading)            as flora.setWind (0 still, 0.4 breeze, 2 storm)
//   grass.dispose()
//   plantCell(cx, cz, { city, height, sample, gain, spacing })   the tufts of one cell (pure)
//   groundCover(x, z, made)   grass or soil, and the turf colour, as earth() draws it there
import * as THREE from './three.module.min.js'
import { rng, TILE } from './roam.js'
import { turfTexture, detailTexture } from './surfaces.js'

const { floor, ceil, min, max, hypot, sin, cos, atan2, sqrt, PI, abs } = Math
const CELL = 25
// Mapped area kinds (index.json area_types): 0 green, 1 water, 2 parking, 3 dump, 4 wood, 5 pitch, 6 sand.
const BARE = new Set([1, 2, 3, 6])
export const STRIDE = 11 // x, y, z, yaw, width, height, seed, dry, r, g, b

const inside = (p, x, z) => {
  let s = false
  for (let i = 0, n = p.length / 2, j = n - 1; i < n; j = i++) {
    const xi = p[2 * i], zi = p[2 * i + 1], xj = p[2 * j], zj = p[2 * j + 1]
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi) + xi) s = !s
  }
  return s
}
const box = (a) => {
  if (a.box) return a.box
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity
  for (let i = 0; i < a.pts.length; i += 2) { x0 = min(x0, a.pts[i]); x1 = max(x1, a.pts[i]); z0 = min(z0, a.pts[i + 1]); z1 = max(z1, a.pts[i + 1]) }
  return (a.box = [x0, z0, x1, z1])
}
const lin = (v) => (v / 255) ** 2.2
const NOPICTURE = [0.1, 0.1, 0.06]

// ---- the ground's own grass ------------------------------------------------------------------------
// surfaces.js earth() decides, pixel by pixel, where the ground is grass and where bare soil, from
// the satellite colour and its noise textures (uTurf, uPatina). The same sums, done here at a tuft's
// root, put tufts where the ground is drawn as grass and paint them its colour.
let fields = null
function groundFields() {
  if (fields) return fields
  const t = turfTexture(512), p = detailTexture(512)
  fields = { turf: t.image.data, patina: p.image.data, size: 512 }
  t.dispose(); p.dispose()
  return fields
}
// Bilinear, repeating, as texture2D samples the top mipmap level. ch: 0 r, 1 g, 2 b, 3 a.
function tap(bytes, size, u, v, ch) {
  const x = u * size - 0.5, y = v * size - 0.5, i = floor(x), j = floor(y), fx = x - i, fy = y - j
  const at = (a, b) => bytes[4 * ((((b % size) + size) % size) * size + (((a % size) + size) % size)) + ch]
  return ((at(i, j) * (1 - fx) + at(i + 1, j) * fx) * (1 - fy) + (at(i, j + 1) * (1 - fx) + at(i + 1, j + 1) * fx) * fy) / 255
}
const smooth = (a, b, x) => { const t = min(1, max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t) }
const luma = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]

// The ground at (x, z) as earth() draws it: { grass (0 soil .. 1 grass), fresh (0 straw .. 1 green),
// colour (linear rgb of the turf) }. made: the ground's colour before the grass, linear.
export function groundCover(x, z, made) {
  const { turf, patina, size } = groundFields()
  const gqx = 0.8 * x + 0.6 * z + 17.3, gqz = -0.6 * x + 0.8 * z + 4.1
  const macroB = tap(turf, size, x * 0.0137, z * 0.0137, 2), macroG = tap(turf, size, x * 0.0137, z * 0.0137, 1)
  const macro2B = tap(turf, size, gqx * 0.0051, gqz * 0.0051, 2), macro2G = tap(turf, size, gqx * 0.0051, gqz * 0.0051, 1)
  const shade = tap(patina, size, x * 0.012, z * 0.012, 1)
  const midB = tap(turf, size, x * 0.045, z * 0.045, 2), midG = tap(turf, size, x * 0.045, z * 0.045, 1)
  const wideG = tap(turf, size, gqx * 0.017 + 0.2, gqz * 0.017 + 0.2, 1), wideB = tap(turf, size, gqx * 0.017 + 0.2, gqz * 0.017 + 0.2, 2)
  const tuftsB = tap(turf, size, gqx * 0.13 + 0.5, gqz * 0.13 + 0.5, 2)
  const patchy = (macroB - 0.5) * 0.9 + (macro2B - 0.5) * 0.7 + (shade - 0.5) * 0.5
  const lum = luma(made)
  const hi = max(made[0], made[1], made[2]), lo = min(made[0], made[1], made[2])
  const veg = smooth(-0.015, 0.05, made[1] - made[0] * 0.92)
  const sat = (hi - lo) / max(lum, 0.004), red = smooth(0.06, 0.2, (made[0] - made[1]) / max(lum, 0.004))
  const cover = 0.6 + 0.3 * veg - 0.45 * red - 0.35 * (1 - smooth(0.08, 0.22, sat)) + patchy + (midB - 0.5) * 1.1 + (wideG - 0.5) * 0.7 + (tuftsB - 0.5) * 0.35
  const fresh = min(1, max(0, veg * 0.85 + (macroG - 0.5) * 1.1 + (midG - 0.5) * 0.9))
  const burnt = smooth(0.56, 0.8, wideB) * 0.55, tone = 1 + 0.24 * (macroG - 0.5) + 0.16 * (macro2G - 0.5)
  const colour = [
    (lum * 1.28 + ((lum + (made[0] - lum) * 0.85) * 0.94 - lum * 1.28) * fresh) * (1 - 0.2 * burnt) * tone,
    (lum * 1.1 + ((lum + (made[1] - lum) * 0.85) - lum * 1.1) * fresh) * (1 - 0.3 * burnt) * tone,
    (lum * 0.68 + ((lum + (made[2] - lum) * 0.85) * 0.88 - lum * 0.68) * fresh) * (1 - 0.42 * burnt) * tone,
  ]
  return { grass: smooth(0.3, 0.7, cover), fresh, colour, sat }
}

// The tufts of grass in one 25 m cell, as a Float32Array of STRIDE numbers each. city: a roam.js City
// with the cell's tile (and its neighbours) loaded. height(x, z): the ground. sample(x, z, out): the
// satellite picture's sRGB colour there, false where there is none; gain: imagery.gain (uGroundGain).
export function plantCell(cx, cz, { city, height, sample = () => false, gain = 1, spacing = 1.15 }) {
  const random = rng((Math.imul(cx, 0x2c1b3c6d) ^ Math.imul(cz, 0x297a2d39) ^ 0x5eed) >>> 0)
  const x0 = cx * CELL, z0 = cz * CELL
  const tile = city.tiles.get(floor((x0 + CELL / 2) / TILE) + '_' + floor(-(z0 + CELL / 2) / TILE))
  if (!tile) return new Float32Array(0)
  const areas = tile.areas.filter((a) => { const [ax0, az0, ax1, az1] = box(a); return ax1 > x0 && ax0 < x0 + CELL && az1 > z0 && az0 < z0 + CELL })
  // Lawns round the houses are mown short; the veld is not.
  const town = !!city.cell(cx, cz)?.walls.length
  const n = floor(CELL / spacing), out = [], tone = [0, 0, 0], madeBuf = [0, 0, 0]
  for (let i = 0; i < n; i++)
    for (let j = 0; j < n; j++) {
      const x = x0 + (i + 0.5 + (random() - 0.5) * 0.95) * spacing, z = z0 + (j + 0.5 + (random() - 0.5) * 0.95) * spacing
      const roll = random(), seed = random()
      // The ground's colour as earth() sees it: the satellite picture, brightened and saturated
      // the same way (uGroundGain, then 1.35), or a dry Highveld tone where there is no picture.
      let made = NOPICTURE
      if (sample(x, z, tone)) {
        const c0 = lin(tone[0]) * gain, c1 = lin(tone[1]) * gain, c2 = lin(tone[2]) * gain
        const l = 0.2126 * c0 + 0.7152 * c1 + 0.0722 * c2
        madeBuf[0] = max(0, l + (c0 - l) * 1.35)
        madeBuf[1] = max(0, l + (c1 - l) * 1.35)
        madeBuf[2] = max(0, l + (c2 - l) * 1.35)
        made = madeBuf
      }
      const ground = groundCover(x, z, made)
      // Tufts where the ground is drawn as grass, the odd weed on bare soil, hardly any on paving.
      let chance = 0.03 + 0.97 * ground.grass ** 0.85, dry = 1 - ground.fresh
      const paved = ground.sat < 0.06
      if (paved) chance *= 0.2
      let short = town, kind = -1
      for (let ai = 0; ai < areas.length; ai++) {
        const a = areas[ai]
        if (!inside(a.pts, x, z)) continue
        let inHole = false
        for (let hi = 0; hi < a.holes.length; hi++) if (inside(a.holes[hi], x, z)) { inHole = true; break }
        if (inHole) continue
        kind = a.kind
        break
      }
      if (BARE.has(kind)) continue
      // A mapped park or wood is grassed, except where it is plainly paved (a square, a path).
      if (kind === 0 || kind === 4) chance = paved ? 0.15 : max(chance, 0.6)
      if (kind === 5) { chance = 0.95; short = true; dry = min(dry, 0.25) }
      if (roll > chance) continue
      if (city.offRoad(x, z) < 1.3 || city.inBuilding(x, z) || city.inWater(x, z) || city.airfield?.(x, z)) continue
      if (short && kind !== 5 && random() > 0.55) continue
      const tall = short ? 0.12 + 0.12 * random() : 0.28 + 0.47 * random() * (0.6 + 0.4 * chance)
      const wide = short ? 0.22 + 0.16 * random() : max(0.26, tall * (0.55 + 0.3 * random()))
      const v = 0.85 + 0.3 * random(), gc = ground.colour
      out.push(x, height(x, z), z, random() * PI * 2, wide, tall, seed, short ? dry * 0.3 : dry, gc[0] * v, gc[1] * v, gc[2] * v)
    }
  return Float32Array.from(out)
}

// ---- paintings ------------------------------------------------------------------------------------
// R: brightness, G: seed heads (grass) or flowers (bushes), A: cover. Row 0 is the bottom (v = 0).
function canvas(W, H) {
  const L = new Float32Array(W * H), S = new Float32Array(W * H), A = new Float32Array(W * H)
  const dab = (x, y, rx, ry, angle, lum, seed) => {
    const c = cos(angle), s = sin(angle), r = max(rx, ry) + 1
    for (let py = floor(y - r); py <= ceil(y + r); py++)
      for (let px = floor(x - r); px <= ceil(x + r); px++) {
        if (px < 0 || py < 0 || px >= W || py >= H) continue
        const dx = px + 0.5 - x, dy = py + 0.5 - y, u = (dx * c + dy * s) / rx, v = (-dx * s + dy * c) / ry
        const d = sqrt(u * u + v * v), cov = min(1, max(0, (1 - d) * min(rx, ry) + 0.5))
        if (cov <= 0) continue
        const k = py * W + px
        L[k] = L[k] * (1 - cov) + lum * cov
        S[k] = S[k] * (1 - cov) + seed * cov
        A[k] = A[k] + cov * (1 - A[k])
      }
  }
  const texture = (fill = 0.55) => {
    const bytes = new Uint8Array(W * H * 4)
    for (let k = 0; k < W * H; k++) {
      // Where nothing is painted the colour is the mean, so mipmaps do not darken the edges.
      bytes[4 * k] = (A[k] > 0.02 ? L[k] : fill) * 255
      bytes[4 * k + 1] = S[k] * 255
      bytes[4 * k + 3] = min(1, A[k]) * 255
    }
    const t = new THREE.DataTexture(bytes, W, H)
    t.generateMipmaps = true
    t.minFilter = THREE.LinearMipmapLinearFilter
    t.magFilter = THREE.LinearFilter
    t.anisotropy = 4
    t.needsUpdate = true
    return t
  }
  return { L, S, A, dab, texture }
}

// A bunch of grass: blades fanning from the root, dark below and lit at the tips, a few carrying the
// rust-red seed heads of rooigras (Themeda triandra).
function grassPainting() {
  const W = 128, H = 128, random = rng(4417), p = canvas(W, H)
  const blade = (seedHead) => {
    const bx = W * (0.2 + 0.6 * random()), side = (bx / W - 0.5) * 2
    let a = side * 0.32 + (random() - 0.5) * 0.4
    const curl = side * 0.6 + (random() - 0.5) * 0.7, len = H * (seedHead ? 0.82 + 0.16 * random() : 0.42 + 0.5 * random())
    const dark = 0.32 + 0.2 * random(), tip = 0.82 + 0.18 * random(), steps = ceil(len / 0.7)
    let x = bx, y = 0
    for (let s = 0; s <= steps; s++) {
      const t = s / steps
      p.dab(x, y, max(0.45, 1.5 * (1 - t) + 0.3), 0.8, 0, dark + (tip - dark) * t, 0)
      a += (curl / steps) * (0.5 + t)
      x += sin(a) * 0.7; y += cos(a) * 0.7
    }
    if (seedHead) for (let k = 0; k < 9; k++) p.dab(x + (random() - 0.5) * 6, y - random() * 12, 1.6, 0.9, random() * 3, 0.5 + 0.3 * random(), 1)
  }
  for (let i = 0; i < 52; i++) blade(false)
  for (let i = 0; i < 6; i++) blade(true)
  return p.texture(0.55)
}

// Bushes: the left half is the leafy core (opaque), the right half a leaf card with a ragged edge.
// Painted at twice the size it was first drawn at (K), so a bush beside the car keeps its leaves.
const BUSH = [512, 256]
function bushPainting() {
  const K = BUSH[0] / 256, W = BUSH[0], H = BUSH[1], random = rng(9127), p = canvas(W, H)
  for (let y = 0; y < H; y++) for (let x = 0; x < W / 2; x++) { p.L[y * W + x] = 0.2; p.A[y * W + x] = 1 }
  const leaf = (x, y, light, flower) => p.dab(x * K, y * K, (3.4 + random() * 2.2) * K, (1.6 + random() * 1.1) * K, random() * PI, (0.36 + 0.6 * random()) * light, flower)
  const clusters = Array.from({ length: 14 }, () => [random() * 256, random() * 128])
  const bloom = (x, y) => clusters.some(([cx, cy]) => (x - cx) ** 2 + (y - cy) ** 2 < 90)
  for (let i = 0; i < 2600; i++) {
    const x = random() * 124 + 2, y = random() * 124 + 2
    leaf(x, y, 0.75 + 0.35 * (y / 128), bloom(x, y) && random() < 0.7 ? 1 : 0)
  }
  for (let i = 0; i < 2600; i++) {
    // A rounded crown over a few stems, thinning to a ragged edge.
    const a = random() * PI * 2, r = sqrt(random()) * (random() < 0.85 ? 1 : 1.15)
    const x = 192 + cos(a) * r * 58, y = 66 + sin(a) * r * 54
    if (y < 4 || x < 132 || x > 252 || y > 124) continue
    // Lit from above and the left, darker in the heart of the crown, so each clump reads as round.
    const lit = 0.62 + 0.3 * (y / 128) + 0.12 * (192 - x) / 58 - 0.12 * (1 - r)
    leaf(x, y, lit, bloom(x, y) && random() < 0.7 ? 1 : 0)
  }
  for (let i = 0; i < 5; i++) {
    let x = 180 + random() * 24, y = 0
    while (y < 40) { p.dab(x * K, y * K, 1.1 * K, 1.1 * K, 0, 0.22, 0); y += 0.8; x += (random() - 0.5) * 0.9 }
  }
  return p.texture(0.5)
}

// ---- shapes ---------------------------------------------------------------------------------------
// One tuft: three cards crossed at 60 degrees, unit width and height, fanning out a little at the top.
function tuftShape(rows) {
  const pos = [], uv = [], nor = [], idx = []
  for (let q = 0; q < 3; q++) {
    const c = cos((q * PI) / 3), s = sin((q * PI) / 3), base = pos.length / 3
    for (let r = 0; r <= rows; r++) {
      const v = r / rows, spread = 1 + 0.3 * v
      for (const u of [0, 1]) { const lx = (u - 0.5) * spread; pos.push(lx * c, v, lx * s); uv.push(u, v); nor.push(0, 1, 0) }
    }
    for (let r = 0; r < rows; r++) { const a = base + r * 2; idx.push(a, a + 1, a + 3, a, a + 3, a + 2) }
  }
  return { pos, uv, nor, idx }
}

// One bush, radius 1 and height 1: a small dark core hidden under a dome of overlapping leaf clumps.
// Every clump is a card cut from the painting's ragged crown, and every vertex takes the normal of
// the dome at that point, so the bush is lit as one rounded mass and its outline is soft, never
// the facets of a polyhedron. detail 1: near bushes (14 clumps), 0: far ones (8).
function bushShape(detail) {
  const ico = new THREE.IcosahedronGeometry(1, detail), p = ico.attributes.position
  const pos = [], uv = [], nor = [], idx = []
  const hash = (x, y, z) => { const h = sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453; return h - floor(h) }
  const CY = 0.46 // the dome's centre height
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i), bump = 0.9 + 0.12 * hash(round3(x), round3(y), round3(z))
    pos.push(x * 0.62 * bump, max(-0.05, CY + y * 0.36 * bump), z * 0.62 * bump)
    uv.push(0.26 + 0.11 * (x + z) * 0.7 + 0.05 * y, 0.5 + 0.46 * y)
    const l = hypot(x, y * 1.3, z) || 1
    nor.push(x / l, (y * 1.3) / l, z / l)
    idx.push(i)
  }
  ico.dispose()
  const n = detail ? 14 : 8
  for (let k = 0; k < n; k++) {
    // Clump centres spread over the dome (a Fibonacci spiral, none under the ground).
    const h = 1 - (k + 0.5) / n * 1.15, ring = sqrt(max(0, 1 - h * h)), a = k * 2.39996
    const dx = cos(a) * ring, dy = h, dz = sin(a) * ring
    const cx = dx * 0.62, cy = max(0.3, CY + dy * 0.42), cz = dz * 0.62
    // The card faces out of the dome, turned a little each way, and stands roughly upright.
    const turn = (hash(k, 1.7, 3.1) - 0.5) * 1.2, yaw = atan2(dz, dx) + PI / 2 + turn
    const tx = cos(yaw), tz = sin(yaw), tilt = 0.25 + 0.5 * max(0, dy)
    const nx = -tz * sin(tilt), ny = cos(tilt), nz = tx * sin(tilt)
    const size = 0.78 + 0.22 * hash(k, 9.2, 4.4), base = pos.length / 3
    for (const [u, v] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
      const lx = (u - 0.5) * size * 1.15, ly = (v - 0.5) * size
      const x = cx + tx * lx + nx * ly, y = cy + ny * ly, z = cz + tz * lx + nz * ly
      pos.push(x, max(0, y), z)
      uv.push(0.52 + u * 0.46, 0.1 + v * 0.84)
      const ox = x, oy = (y - CY) * 1.2 + 0.25, oz = z, l = hypot(ox, oy, oz) || 1
      nor.push(ox / l, oy / l, oz / l)
    }
    idx.push(base, base + 1, base + 3, base, base + 3, base + 2)
  }
  return { pos, uv, nor, idx }
}
const round3 = (v) => Math.round(v * 1000) / 1000

function instanced(shape, cap) {
  const g = new THREE.InstancedBufferGeometry()
  g.setIndex(shape.idx)
  g.setAttribute('position', new THREE.Float32BufferAttribute(shape.pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(shape.uv, 2))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(shape.nor, 3))
  for (const name of ['root', 'shape', 'tint']) g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage))
  g.instanceCount = 0
  return g
}

// ---- shading --------------------------------------------------------------------------------------
const HEAD = /* glsl */ `
attribute vec4 root;  // x, y, z, yaw
attribute vec4 shape; // width, height, seed, flower kind
attribute vec4 tint;  // linear colour, seed heads or flowers
uniform float uTime, uWind, uReach, uThin;
uniform vec2 uWindDir;
uniform vec3 uPush, uCentre;
varying vec4 vTint;
varying float vRise, vFlower;
`
const MOVE = /* glsl */ `
  vec3 transformed = vec3(position);
  float rise = clamp(position.y, 0., 1.2);
  vec2 rel = root.xz - uCentre.xz;
  float far2 = dot(rel, rel);
  float fade = 0.;
  float far = 0.;
  if (far2 < uReach * uReach) {
    far = sqrt(far2);
    fade = 1. - smoothstep(uReach * .72, uReach, far);
    fade *= step(shape.z, mix(1., uThin, smoothstep(uReach * .35, uReach * .8, far)));
  }
  vTint = tint;
  vRise = rise;
  vFlower = shape.w;
  if (fade <= 0.001) {
    transformed = vec3(root.x, root.y - 10., root.z);
  } else {
    float yc = cos(root.w), ys = sin(root.w);
    transformed.xz *= shape.x * mix(.4, 1., fade) * (1. + WIDEN * smoothstep(uReach * .35, uReach, far));
    transformed.y *= shape.y * fade;
    transformed.xz = vec2(yc * transformed.x - ys * transformed.z, ys * transformed.x + yc * transformed.z);
    // Wind: gusts rolling across the ground, and each tuft's own flutter.
    vec2 across = vec2(-uWindDir.y, uWindDir.x);
    float gust = .5 + .5 * sin(dot(root.xz, uWindDir) * .09 - uTime * 1.7 + 1.7 * sin(dot(root.xz, across) * .031 + uTime * .21));
    float flutter = sin(uTime * (5.5 + shape.z * 3.) + shape.z * 40. + position.x * 3.);
    float bend = uWind * (.5 * gust + .22 * flutter * (.35 + gust)) * rise * rise;
    transformed.xz += (uWindDir * bend * .32 + across * flutter * uWind * .04 * rise) * shape.y * BEND;
    // The car parting it.
    vec2 away = root.xz - uPush.xy;
    float dd2 = dot(away, away);
    if (dd2 < PUSHR * PUSHR) {
      float dd = sqrt(dd2);
      float push = uPush.z * (1. - smoothstep(PUSHR * .5, PUSHR, dd)) * rise;
      transformed.xz += away / max(dd, .01) * push * PUSHK * shape.y;
      transformed.y -= push * PUSHK * .55 * shape.y;
    }
    transformed += root.xyz;
  }
`
const PAINT = /* glsl */ `
#ifdef USE_MAP
  vec4 texel = texture2D(map, vMapUv);
  float lum = texel.r;
#ifdef BUSH
  vec3 leaf = vTint.rgb * lum * 1.9 * (.45 + .55 * min(vRise, 1.));
  vec3 flower = vFlower < 1.5 ? vec3(.6, .04, .3) : vFlower < 2.5 ? vec3(.28, .34, .82) : vec3(.82, .8, .76);
  leaf = mix(leaf, flower * (.5 + .6 * lum), texel.g * vTint.a * step(.5, vFlower));
  diffuseColor.rgb = leaf;
#else
  vec3 blade = vTint.rgb * lum * 1.6;
  diffuseColor.rgb = mix(blade, vec3(.3, .12, .06) * (.55 + .8 * lum), texel.g * vTint.a);
#endif
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .85, .9), uSnow * .7 * min(vRise, 1.));
  diffuseColor.rgb *= 1. - .22 * uWet;
  // Thin blades vanish in the mipmaps: keep their cover as they get small.
  vec2 tx = vMapUv * TEXSIZE;
  float lod = max(0., .5 * log2(max(1e-6, max(dot(dFdx(tx), dFdx(tx)), dot(dFdy(tx), dFdy(tx))))));
  diffuseColor.a = texel.a * (1. + lod * .32);
#endif
`

function shade(material, uniforms, { bush, size, depth = false }) {
  material.defines = { ...(material.defines ?? {}), TEXSIZE: `vec2(${size[0]}., ${size[1]}.)`, BEND: bush ? '.35' : '1.', WIDEN: bush ? '0.' : '.35', PUSHK: bush ? '.3' : '.7', PUSHR: bush ? '3.4' : '2.6' }
  if (bush) material.defines.BUSH = ''
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms)
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + HEAD)
      .replace('#include <begin_vertex>', MOVE)
    if (!depth) {
      s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `vec3 objectNormal = vec3(normal);
        { float nc = cos(root.w), ns = sin(root.w); objectNormal.xz = vec2(nc * objectNormal.x - ns * objectNormal.z, ns * objectNormal.x + nc * objectNormal.z); }
        ${bush ? '' : 'objectNormal = vec3(0., 1., 0.);'}`)
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vTint;\nvarying float vRise, vFlower;\nuniform float uSnow, uWet;')
        .replace('#include <map_fragment>', PAINT)
        // Both faces of a card take the light the same way: three.js would turn the normal of the
        // back face down, leaving half of every tuft in the dark.
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n  normal = normalize(vNormal);')
    }
  }
  material.customProgramCacheKey = () => 'kassie-grass-' + (bush ? 'bush' : 'tuft') + (depth ? '-depth' : '')
  return material
}

// ---- the layer --------------------------------------------------------------------------------------
export function createGrass({ scene, city, ground, imagery = null, low = false } = {}) {
  const reach = low ? 30 : 58, spacing = low ? 1.5 : 1, cap = low ? 6000 : 24000
  const bushReach = low ? 140 : 260, nearReach = low ? 0 : 90, bushCap = low ? 2500 : 5000
  const uniforms = {
    uTime: { value: 0 },
    uWind: { value: 0.4 },
    uWindDir: { value: new THREE.Vector2(0.82, 0.57).normalize() },
    uPush: { value: new THREE.Vector3(0, 0, 0) },
    uCentre: { value: new THREE.Vector3() },
    uReach: { value: reach },
    uThin: { value: 0.45 },
    uSnow: { value: 0 },
    uWet: { value: 0 },
  }
  const bushUniforms = { ...uniforms, uReach: { value: bushReach }, uThin: { value: 1 } }
  const tuftTex = grassPainting(), bushTex = bushPainting()

  const tuftGeo = instanced(tuftShape(low ? 1 : 2), cap)
  const tuftMat = shade(new THREE.MeshStandardMaterial({ map: tuftTex, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 1, metalness: 0 }), uniforms, { bush: false, size: [128, 128] })
  const tufts = new THREE.Mesh(tuftGeo, tuftMat)
  tufts.frustumCulled = false
  tufts.receiveShadow = !low
  tufts.name = 'grass'
  scene.add(tufts)

  const bushMat = shade(new THREE.MeshStandardMaterial({ map: bushTex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, metalness: 0 }), bushUniforms, { bush: true, size: BUSH })
  const bushDepth = shade(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: bushTex, alphaTest: 0.5, side: THREE.DoubleSide }), bushUniforms, { bush: true, size: BUSH, depth: true })
  const layers = []
  for (const near of low ? [false] : [true, false]) {
    const geo = instanced(bushShape(near ? 1 : 0), near ? 1200 : bushCap)
    const mesh = new THREE.Mesh(geo, bushMat)
    mesh.frustumCulled = false
    mesh.castShadow = near
    mesh.receiveShadow = !low
    mesh.customDepthMaterial = bushDepth
    mesh.name = near ? 'bushes-near' : 'bushes'
    scene.add(mesh)
    layers.push({ mesh, geo, near, cap: near ? 1200 : bushCap })
  }

  const cells = new Map()
  const at = { x: NaN, z: NaN, bx: NaN, bz: NaN }
  let tuftsDirty = false, bushesDirty = false, allPlanted = false, lastCcx = NaN, lastCcz = NaN
  let lastSnow = NaN, lastWet = NaN, lastPushX = NaN, lastPushZ = NaN, lastPushS = NaN, lastTuftN = -1
  const bushPrevN = layers.map(() => -1)
  const stats = { tufts: 0, bushes: 0, cells: 0 }
  const tone = [0, 0, 0]
  const sample = imagery ? (x, z, out) => imagery.sample(x, z, out) : () => false
  const loaded = (cx, cz) => {
    for (const x of [cx * CELL - CELL, cx * CELL + 2 * CELL])
      for (const z of [cz * CELL - CELL, cz * CELL + 2 * CELL]) if (!city.has(floor(x / TILE), floor(-z / TILE))) return false
    return true
  }

  function fillTufts(x, z) {
    const g = tuftGeo, root = g.attributes.root.array, shape = g.attributes.shape.array, tint = g.attributes.tint.array
    let n = 0
    const r = reach + 9, r2 = r * r, rCell = r + CELL
    for (const c of cells.values()) {
      const cx = c.cx * CELL + CELL / 2, cz = c.cz * CELL + CELL / 2
      if (abs(cx - x) > rCell || abs(cz - z) > rCell) continue
      const d = c.data
      for (let i = 0, len = d.length; i < len && n < cap; i += STRIDE) {
        const dx = d[i] - x, dz = d[i + 2] - z
        if (dx * dx + dz * dz > r2) continue
        const o = 4 * n
        root[o] = d[i]; root[o + 1] = d[i + 1]; root[o + 2] = d[i + 2]; root[o + 3] = d[i + 3]
        shape[o] = d[i + 4]; shape[o + 1] = d[i + 5]; shape[o + 2] = d[i + 6]; shape[o + 3] = 0
        tint[o] = d[i + 8]; tint[o + 1] = d[i + 9]; tint[o + 2] = d[i + 10]; tint[o + 3] = d[i + 7]
        n++
      }
    }
    g.instanceCount = n
    stats.tufts = n
    if (n > 0 || lastTuftN > 0) {
      g.attributes.root.needsUpdate = g.attributes.shape.needsUpdate = g.attributes.tint.needsUpdate = true
      lastTuftN = n
    }
  }

  function dress(b) {
    if (b.look) return b.look
    const r = rng(floor(b.seed * 4294967296) >>> 0)
    const v = 0.8 + 0.4 * r()
    let c, flower = 0, amount = 0
    if (b.garden) {
      c = r() < 0.5 ? [0.05, 0.13, 0.035] : [0.07, 0.15, 0.05]
      const f = r()
      if (f < 0.16) { flower = 1; amount = 0.9 } else if (f < 0.24) { flower = 2; amount = 0.8 } else if (f < 0.3) { flower = 3; amount = 0.7 }
    } else c = r() < 0.5 ? [0.09, 0.12, 0.05] : [0.1, 0.115, 0.07]
    b.y ??= ground(b.x, b.z)
    return (b.look = { tint: [c[0] * v, c[1] * v, c[2] * v, amount], flower, yaw: r() * PI * 2 })
  }

  const fillCounts = layers.map(() => 0)
  function fillBushes(x, z) {
    const lCount = layers.length, br2 = (bushReach + 30) * (bushReach + 30), nr2 = nearReach * nearReach
    for (let li = 0; li < lCount; li++) fillCounts[li] = 0
    for (const tile of city.tiles.values()) {
      const list = tile.bushes
      if (!list?.length) continue
      const ox = tile.tx * TILE, oz = -(tile.ty + 1) * TILE
      if (x < ox - bushReach || x > ox + TILE + bushReach || z < oz - bushReach || z > oz + TILE + bushReach) continue
      for (let bi = 0, blen = list.length; bi < blen; bi++) {
        const b = list[bi], dx = b.x - x, dz = b.z - z, d2 = dx * dx + dz * dz
        if (d2 > br2) continue
        const li = lCount > 1 && d2 < nr2 ? 0 : lCount - 1
        const layer = layers[li]
        if (fillCounts[li] >= layer.cap) continue
        const look = dress(b), g = layer.geo, o = 4 * fillCounts[li]++
        const root = g.attributes.root.array, shape = g.attributes.shape.array, tint = g.attributes.tint.array
        root[o] = b.x; root[o + 1] = b.y; root[o + 2] = b.z; root[o + 3] = look.yaw
        shape[o] = b.r; shape[o + 1] = b.h; shape[o + 2] = b.seed; shape[o + 3] = look.flower
        tint[o] = look.tint[0]; tint[o + 1] = look.tint[1]; tint[o + 2] = look.tint[2]; tint[o + 3] = look.tint[3]
      }
    }
    stats.bushes = 0
    for (let li = 0; li < lCount; li++) {
      const l = layers[li], n = fillCounts[li]
      l.geo.instanceCount = n
      stats.bushes += n
      if (n > 0 || bushPrevN[li] > 0) {
        l.geo.attributes.root.needsUpdate = l.geo.attributes.shape.needsUpdate = l.geo.attributes.tint.needsUpdate = true
        bushPrevN[li] = n
      }
    }
  }

  return {
    tufts, layers, stats, uniforms,
    add(tile) {
      const ox = tile.tx * TILE, oz = -(tile.ty + 1) * TILE
      for (const [k, c] of cells) {
        const x = c.cx * CELL, z = c.cz * CELL
        if (x > ox - 2 * CELL && x < ox + TILE + CELL && z > oz - 2 * CELL && z < oz + TILE + CELL) cells.delete(k)
      }
      tuftsDirty = bushesDirty = true
      allPlanted = false
    },
    remove(tile) {
      const ox = tile.tx * TILE, oz = -(tile.ty + 1) * TILE
      for (const [k, c] of cells) {
        const x = c.cx * CELL, z = c.cz * CELL
        if (x >= ox && x < ox + TILE && z >= oz && z < oz + TILE) cells.delete(k)
      }
      tuftsDirty = bushesDirty = true
      allPlanted = false
    },
    update({ x, z, speed = 0, snow = 0, wet = 0, time = performance.now() / 1000 } = {}) {
      uniforms.uTime.value = time
      if (!(abs(snow - lastSnow) <= 1e-4)) { uniforms.uSnow.value = lastSnow = snow }
      if (!(abs(wet - lastWet) <= 1e-4)) { uniforms.uWet.value = lastWet = wet }
      const pushS = 0.55 + 0.45 * min(1, speed / 8)
      if (!(abs(x - lastPushX) <= 0.01 && abs(z - lastPushZ) <= 0.01)) {
        uniforms.uCentre.value.set(x, 0, z)
        lastPushX = x; lastPushZ = z
        uniforms.uPush.value.set(x, z, lastPushS = pushS)
      } else if (!(abs(pushS - lastPushS) <= 1e-3)) {
        uniforms.uPush.value.z = lastPushS = pushS
      }
      const ccx = floor(x / CELL), ccz = floor(z / CELL), rc = ceil((reach + 9) / CELL)
      const movedCell = ccx !== lastCcx || ccz !== lastCcz
      let planted = 0
      if (!allPlanted || movedCell || tuftsDirty) {
        const start = performance.now()
        let finished = true
        for (let ring = 0; ring <= rc; ring++) {
          if (performance.now() - start >= 3) { finished = false; break }
          for (let i = -ring; i <= ring; i++)
            for (let j = -ring; j <= ring; j++) {
              if (max(abs(i), abs(j)) !== ring) continue
              const cx = ccx + i, cz = ccz + j, k = cx + '_' + cz
              if (cells.has(k)) continue
              if (!loaded(cx, cz)) { finished = false; continue }
              if (performance.now() - start > 3) { finished = false; break }
              cells.set(k, { cx, cz, data: plantCell(cx, cz, { city, height: ground, sample, gain: imagery?.gain ?? 1, spacing }) })
              planted++
            }
        }
        allPlanted = finished
      }
      if (movedCell) {
        lastCcx = ccx; lastCcz = ccz
        for (const [k, c] of cells) if (abs(c.cx - ccx) > rc + 6 || abs(c.cz - ccz) > rc + 6) cells.delete(k)
      }
      stats.cells = cells.size
      const tdx = x - at.x, tdz = z - at.z
      if (planted || tuftsDirty || tdx * tdx + tdz * tdz > 64 || !(at.x === at.x)) {
        fillTufts(x, z)
        at.x = x; at.z = z
        tuftsDirty = false
      }
      const bdx = x - at.bx, bdz = z - at.bz
      if (bushesDirty || bdx * bdx + bdz * bdz > 625 || !(at.bx === at.bx)) {
        fillBushes(x, z)
        at.bx = x; at.bz = z
        bushesDirty = false
      }
    },
    setWind(strength = 0.4, heading = atan2(0.82, -0.57)) {
      uniforms.uWind.value = max(0, min(3, strength))
      uniforms.uWindDir.value.set(sin(heading), -cos(heading))
    },
    dispose() {
      scene.remove(tufts)
      tuftGeo.dispose(); tuftMat.dispose(); tuftTex.dispose()
      for (const l of layers) { scene.remove(l.mesh); l.geo.dispose() }
      bushMat.dispose(); bushDepth.dispose(); bushTex.dispose()
      cells.clear()
    },
  }
}
