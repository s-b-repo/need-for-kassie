// Trees and plants for free roam: real Highveld species in five pools, drawn as crossed cut-out
// cards with a canopy card on top, so several thousand cost a few triangles each.
//
// world.js plants by pool (KINDS: street trees, jacarandas, jacarandas in flower, tall gums and
// poplars, veld trees and succulents) and scales each tree to its height in metres. Which species
// of its pool a tree is follows from where it stands, a hash of its position in the vertex shader,
// so the same tree is always the same species and world.js needs no list of them. The species
// then sets its share of that height (an aloe is a third of a gum), its shape and its stiffness.
// Young trees are drawn narrower than old ones.
//
// The wind bends every tree from the root, most at the crown, in gusts that roll across the map,
// with a flutter of the leaves on top; aloes and euphorbias barely move. It costs no draw calls:
// it is a term in the vertex shader, and the shadow pass uses the same shader.
//   flora.setWind(strength, heading)   0 still, 0.4 a Highveld breeze (default), 1 windy, 2 a storm;
//                                      heading: where it blows to, radians clockwise from north
//
// The paintings are generated here, leaf by leaf. Nothing is loaded and nothing is a photograph.
import * as THREE from './three.module.min.js'

// roam.js's generator, copied so the painting worker (floraWorker.js) loads nothing else.
function rng(seed) {
  let s = seed >>> 0 || 1
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}

const { floor, round, min, max, hypot, sin, cos, sqrt, PI } = Math
export const CELL = 512 // side painting, square
export const TOP = 256 // crown seen from above: CELL wide, TOP high, painted stretched so it lands round
// Sizes given in texels (leafSize) were chosen on a 256 painting; they keep their size on the tree.
const GRAIN = CELL / 256
const SLOTS = 6 // species per pool
const ROW = CELL + TOP

// A species. h: its share of the height world.js gives the tree. wide: card width over height.
// crown: height of the canopy card, as a share of the tree. top: radius of the crown seen from
// above, as a share of the card width. sway: how much the wind moves it. weight: how common it is
// in its pool. look: how it is painted. For 'crown' painting, mass: canopy masses as [centre x,
// centre y, half width, half height] in the painting's unit square, y up; clump: radius of one
// clump of leaves (tree heights); airy: share of the crown left open; droop: leaves that hang.
const species = (o) => ({ h: 1, wide: 1, top: 0.46, crown: 0.62, sway: 1, weight: 1, look: 'crown', stems: 1, spread: 0.05, fork: 0.34, trunk: 0.03, leafSize: [1.5, 3], clump: 0.075, airy: 0.1, droop: 0, bloom: null, ...o })

export const KINDS = [
  { name: 'plane', height: [5, 18], species: [
    species({ name: 'London plane', latin: 'Platanus x acerifolia', weight: 3, wide: 0.86, crown: 0.62, leaf: [56, 82, 40], leaf2: [76, 98, 46], bark: [128, 118, 96],
      mass: [[0.5, 0.62, 0.4, 0.3], [0.28, 0.52, 0.22, 0.2], [0.72, 0.5, 0.23, 0.2], [0.5, 0.82, 0.26, 0.15]] }),
    species({ name: 'pin oak', latin: 'Quercus palustris', weight: 2, wide: 0.78, crown: 0.66, leaf: [44, 70, 32], leaf2: [62, 82, 36], bark: [72, 66, 60], fork: 0.3, clump: 0.065,
      mass: [[0.5, 0.64, 0.36, 0.3], [0.3, 0.48, 0.2, 0.17], [0.7, 0.5, 0.2, 0.17], [0.5, 0.86, 0.2, 0.12]] }),
    species({ name: 'white stinkwood', latin: 'Celtis africana', weight: 2, h: 0.8, wide: 1.0, crown: 0.64, leaf: [84, 114, 50], leaf2: [106, 128, 58], bark: [150, 144, 132], fork: 0.32, airy: 0.2,
      mass: [[0.5, 0.67, 0.44, 0.23], [0.24, 0.56, 0.2, 0.15], [0.76, 0.57, 0.2, 0.15]] }),
    species({ name: 'wild olive', latin: 'Olea europaea subsp. cuspidata', weight: 1.5, h: 0.55, wide: 0.95, crown: 0.62, leaf: [78, 94, 70], leaf2: [98, 108, 80], bark: [98, 92, 84], stems: 2, spread: 0.07, fork: 0.26, clump: 0.06, leafSize: [1.3, 2.4],
      mass: [[0.5, 0.6, 0.43, 0.31], [0.5, 0.83, 0.28, 0.13]] }),
    species({ name: 'karee', latin: 'Searsia lancea', weight: 1.5, h: 0.5, wide: 1.1, crown: 0.6, leaf: [50, 74, 42], leaf2: [66, 86, 46], bark: [66, 52, 44], stems: 2, spread: 0.05, fork: 0.24, droop: 1, sway: 1.25,
      mass: [[0.5, 0.6, 0.45, 0.3], [0.5, 0.83, 0.3, 0.13]] }),
  ] },
  { name: 'jacaranda', height: [6, 14], species: [
    species({ name: 'jacaranda', latin: 'Jacaranda mimosifolia', weight: 3, wide: 1.0, crown: 0.68, leaf: [74, 96, 48], leaf2: [88, 106, 52], bark: [72, 60, 50], fork: 0.3, airy: 0.32, clump: 0.065, leafSize: [1.2, 2.2],
      mass: [[0.5, 0.7, 0.44, 0.2], [0.24, 0.6, 0.2, 0.16], [0.77, 0.62, 0.2, 0.17], [0.5, 0.5, 0.2, 0.12]] }),
    species({ name: 'tipu tree', latin: 'Tipuana tipu', weight: 2, h: 1.1, wide: 1.2, crown: 0.72, top: 0.48, leaf: [92, 112, 50], leaf2: [110, 124, 56], bark: [92, 80, 66], fork: 0.4, airy: 0.22, clump: 0.07, leafSize: [1.2, 2.2],
      mass: [[0.5, 0.76, 0.46, 0.17], [0.22, 0.68, 0.2, 0.13], [0.78, 0.68, 0.2, 0.13]] }),
  ] },
  { name: 'jacaranda in flower', height: [6, 14], species: [
    species({ name: 'jacaranda in flower', latin: 'Jacaranda mimosifolia', weight: 2, wide: 1.0, crown: 0.68, leaf: [136, 110, 176], leaf2: [118, 98, 168], bark: [72, 60, 50], fork: 0.3, airy: 0.28, clump: 0.065, leafSize: [1.3, 2.4],
      bloom: { c: [84, 104, 54], share: 0.12 }, mass: [[0.5, 0.7, 0.44, 0.2], [0.24, 0.6, 0.2, 0.16], [0.77, 0.62, 0.2, 0.17], [0.5, 0.5, 0.2, 0.12]] }),
    species({ name: 'old jacaranda in flower', latin: 'Jacaranda mimosifolia', weight: 1, h: 1.1, wide: 1.25, crown: 0.7, top: 0.48, leaf: [142, 116, 182], leaf2: [124, 102, 170], bark: [66, 56, 48], stems: 2, spread: 0.06, fork: 0.28, airy: 0.26, clump: 0.07, leafSize: [1.3, 2.4],
      bloom: { c: [84, 104, 54], share: 0.1 }, mass: [[0.5, 0.74, 0.46, 0.18], [0.2, 0.64, 0.19, 0.14], [0.8, 0.64, 0.19, 0.14]] }),
  ] },
  { name: 'bluegum', height: [12, 34], species: [
    species({ name: 'bluegum', latin: 'Eucalyptus grandis', weight: 3, wide: 0.46, crown: 0.74, top: 0.3, leaf: [74, 92, 70], leaf2: [92, 104, 80], bark: [178, 170, 152], fork: 0.42, trunk: 0.024, airy: 0.3, droop: 0.6, clump: 0.06,
      mass: [[0.5, 0.74, 0.34, 0.2], [0.4, 0.52, 0.26, 0.13], [0.62, 0.43, 0.24, 0.11], [0.5, 0.9, 0.22, 0.09]] }),
    species({ name: 'river red gum', latin: 'Eucalyptus camaldulensis', weight: 2, h: 0.85, wide: 0.62, crown: 0.7, top: 0.36, leaf: [70, 88, 62], leaf2: [88, 98, 70], bark: [160, 150, 134], stems: 2, spread: 0.05, fork: 0.36, trunk: 0.026, airy: 0.34, droop: 0.8, clump: 0.065,
      mass: [[0.5, 0.72, 0.4, 0.2], [0.3, 0.56, 0.2, 0.13], [0.7, 0.6, 0.2, 0.12]] }),
    species({ name: 'Lombardy poplar', latin: 'Populus nigra Italica', weight: 1.5, h: 0.6, wide: 0.3, crown: 0.62, top: 0.34, leaf: [72, 102, 46], leaf2: [96, 118, 52], bark: [118, 110, 96], fork: 0.12, trunk: 0.022, clump: 0.045, airy: 0.12, sway: 1.3,
      mass: [[0.5, 0.52, 0.4, 0.4], [0.5, 0.88, 0.26, 0.1]] }),
  ] },
  { name: 'thorn tree', height: [2.5, 8.5], species: [
    species({ name: 'sweet thorn', latin: 'Vachellia karroo', weight: 3, wide: 1.25, crown: 0.7, top: 0.48, leaf: [84, 98, 50], leaf2: [98, 108, 54], bark: [62, 50, 42], fork: 0.24, stems: 2, spread: 0.05, trunk: 0.036, airy: 0.26, clump: 0.06, leafSize: [1.1, 2],
      bloom: { c: [236, 196, 60], share: 0.05 }, mass: [[0.5, 0.7, 0.42, 0.18], [0.27, 0.6, 0.2, 0.12], [0.73, 0.61, 0.2, 0.12]] }),
    species({ name: 'umbrella thorn', latin: 'Vachellia tortilis', weight: 1.5, h: 1.05, wide: 1.6, crown: 0.8, top: 0.5, leaf: [76, 90, 46], leaf2: [90, 98, 50], bark: [70, 58, 48], fork: 0.3, stems: 3, spread: 0.05, trunk: 0.034, airy: 0.12, clump: 0.05, flat: 0.55, leafSize: [1, 1.8],
      mass: [[0.5, 0.83, 0.47, 0.09], [0.27, 0.76, 0.2, 0.06], [0.74, 0.77, 0.2, 0.06]] }),
    species({ name: 'mountain aloe', latin: 'Aloe marlothii', weight: 1.4, h: 0.55, wide: 0.72, crown: 0.68, top: 0.44, look: 'aloe', sway: 0.15, leaf: [108, 130, 98], leaf2: [128, 116, 88], bark: [94, 76, 58], bloom: { c: [226, 104, 36], share: 1 } }),
    species({ name: 'candelabra tree', latin: 'Euphorbia ingens', weight: 1, wide: 0.9, crown: 0.82, top: 0.44, look: 'euphorbia', sway: 0.2, leaf: [56, 84, 46], leaf2: [74, 102, 56], bark: [120, 112, 98] }),
    species({ name: 'Highveld cabbage tree', latin: 'Cussonia paniculata', weight: 1.2, h: 0.7, wide: 0.72, crown: 0.74, top: 0.42, look: 'cussonia', sway: 0.5, leaf: [92, 122, 114], leaf2: [108, 130, 118], bark: [132, 124, 110] }),
    species({ name: 'common sugarbush', latin: 'Protea caffra', weight: 1.2, h: 0.55, wide: 1.05, crown: 0.62, top: 0.46, leaf: [90, 110, 76], leaf2: [104, 118, 84], bark: [74, 60, 50], stems: 2, spread: 0.08, fork: 0.22, trunk: 0.04, clump: 0.07, leafSize: [1.2, 2.2], airy: 0.12, sway: 0.7,
      bloom: { c: [222, 176, 168], share: 0.07, size: 2 }, mass: [[0.5, 0.6, 0.42, 0.28], [0.32, 0.76, 0.18, 0.12], [0.68, 0.78, 0.18, 0.12]] }),
  ] },
]
export const SPECIES = KINDS.flatMap((k) => k.species)

// ---- painting ----------------------------------------------------------------------------------
// side: CELL x CELL, top: CELL x TOP, both RGBA with y down. Painting coordinates are a unit
// square with y up. The side card is stretched to `wide` times its height, so anything meant to
// look round is drawn `1 / wide` as wide.
function painter(sp, seed) {
  const random = rng(seed)
  const side = new Uint8ClampedArray(CELL * CELL * 4), top = new Uint8ClampedArray(CELL * TOP * 4)
  // Transparent texels carry a dark leaf colour, so filtered edges do not lighten or darken.
  for (const buf of [side, top]) for (let i = 0; i < buf.length; i += 4) { buf[i] = sp.leaf[0] * 0.6; buf[i + 1] = sp.leaf[1] * 0.6; buf[i + 2] = sp.leaf[2] * 0.6 }
  // An ellipse of colour c times k, radii in texels, with a soft rim a texel wide so filtered and
  // magnified edges stay smooth. light: how much the ellipse is shaded as a rounded body lit from
  // the upper left (a leaf, a limb); grain: bark streaks along y.
  const dab = (buf, w, h, x, y, rx, ry, c, k, light = 0, grain = 0) => {
    rx = max(0.6, rx); ry = max(0.6, ry)
    const y0 = max(0, floor(y - ry - 1)), y1 = min(h - 1, floor(y + ry + 1))
    const r = c[0] * k, g = c[1] * k, b = c[2] * k, soft = 1 / max(0.6, min(rx, ry)), inner = max(0, 1 - 0.5 * soft) ** 2
    const lx = (-0.55 * light) / rx, ly = -0.35 * light, ld = -0.25 * light
    for (let j = y0; j <= y1; j++) {
      const dy = (j + 0.5 - y) / ry, dy2 = dy * dy
      if (dy2 > (1 + 0.5 * soft) ** 2) continue
      // Only the span of the row the ellipse (and its rim) covers.
      const half = rx * sqrt(max(0, (1 + 0.5 * soft) ** 2 - dy2)) + 0.5
      const x0 = max(0, floor(x - half)), x1 = min(w - 1, floor(x + half))
      const row = 1 + ly * dy, streak = floor(j / (2 * GRAIN)) * 151
      for (let i = x0; i <= x1; i++) {
        const ex = i + 0.5 - x, dx = ex / rx, d2 = dx * dx + dy2
        let a = 1
        if (d2 > inner) { a = (1 - sqrt(d2)) / soft + 0.5; if (a <= 0) continue; if (a > 1) a = 1 }
        let l = row + lx * ex + ld * d2
        if (grain) l += grain * (((i * 73 + streak) % 97) / 97 - 0.5)
        const o = 4 * (j * w + i)
        if (a === 1) {
          buf[o] = r * l; buf[o + 1] = g * l; buf[o + 2] = b * l; buf[o + 3] = 255
        } else {
          const keep = 1 - a
          buf[o] = buf[o] * keep + min(255, r * l) * a
          buf[o + 1] = buf[o + 1] * keep + min(255, g * l) * a
          buf[o + 2] = buf[o + 2] * keep + min(255, b * l) * a
          if (buf[o + 3] < a * 255) buf[o + 3] = a * 255
        }
      }
    }
  }
  const ax = 1 / sp.wide
  const S = { dab: (x, y, rx, ry, c, k, light = 0.4, grain = 0) => dab(side, CELL, CELL, x * CELL, (1 - y) * CELL, rx * CELL * ax, ry * CELL, c, k, light, grain) }
  const T = { dab: (x, y, rx, ry, c, k, light = 0.4) => dab(top, CELL, TOP, x * CELL, (1 - y) * TOP, rx * CELL, ry * TOP, c, k, light) }
  // A tapered stroke on the side painting, widths in tree heights: a limb, round and lit from the
  // left, its brightness drifting slowly along it with mottled Highveld bark texture & furrows.
  const stroke = (x0, y0, x1, y1, w0, w1, c, k = 1, bend = 0, lit = true) => {
    const steps = floor(hypot((x1 - x0) * sp.wide, y1 - y0) * CELL * 1.3) + 1, phase = random() * 6.28, drift = 0.08 + 0.06 * random()
    const plate = sp.bark[0] > 118 ? 0.16 : 0.08
    for (let s = 0; s <= steps; s++) {
      const t = s / steps, w = w0 + (w1 - w0) * t, x = x0 + (x1 - x0) * t + bend * sin(PI * t), y = y0 + (y1 - y0) * t
      const mottle = sin(phase * 1.7 + t * 18) * cos(phase + t * 7.3)
      const kk = k * (0.8 + drift * sin(phase + t * 9) + plate * mottle + 0.04 * sin(phase * 3 + t * 31))
      const barkCol = mottle > 0.35 && plate > 0.1 ? [min(255, c[0] * 1.16), min(255, c[1] * 1.12), min(255, c[2] * 1.04)] : c
      S.dab(x, y, w, w, barkCol, kk, lit ? 1 : 0.5, w * CELL > 2 ? 0.28 : 0)
    }
  }
  const mix = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]
  return { random, side, top, S, T, stroke, mix }
}

// Broad-leaved and fine-leaved crowns: trunk and limbs, then clumps of leaves, each lit from the
// upper left with a shaded underside, so the crown reads as a mass of rounded clumps.
function paintCrown(sp, seed) {
  const P = painter(sp, seed), { random, S, T, stroke, mix } = P
  const ax = 1 / sp.wide
  const forks = []
  for (let s = 0; s < sp.stems; s++) {
    const off = (s - (sp.stems - 1) / 2) * sp.spread
    const x1 = 0.5 + off * 3.2 * ax + (random() - 0.5) * 0.03
    stroke(0.5 + off * ax, 0, x1, sp.fork, sp.trunk * (sp.stems > 1 ? 0.8 : 1), sp.trunk * 0.7, sp.bark, 1, (random() - 0.5) * 0.02)
    forks.push(x1)
  }
  for (const m of sp.mass) {
    const x = forks.reduce((a, b) => (Math.abs(b - m[0]) < Math.abs(a - m[0]) ? b : a))
    stroke(x, sp.fork, m[0] + (random() - 0.5) * 0.1, m[1] - m[3] * 0.3, sp.trunk * 0.5, sp.trunk * 0.18, sp.bark, 0.95, (random() - 0.5) * 0.05)
    for (let k = 0; k < 2; k++) stroke(m[0], m[1] - m[3] * 0.3, m[0] + (random() - 0.5) * m[2] * 1.4, m[1] + (random() - 0.2) * m[3], sp.trunk * 0.2, 0.002, sp.bark, 0.9, 0, false)
  }
  // Clumps, lowest first so the sunlit tops of the upper ones overlap the shade below them.
  const clumps = []
  for (const m of sp.mass) {
    const rc = sp.clump, n = max(3, round((1.9 * m[2] * sp.wide * m[3]) / (rc * rc * (sp.flat ?? 1)) * (1 - sp.airy * 0.7)))
    for (let i = 0; i < n; i++) {
      const a = random() * 2 * PI, d = sqrt(random()) * 0.92
      clumps.push({ x: m[0] + cos(a) * d * m[2], y: m[1] + sin(a) * d * m[3], r: rc * (0.7 + 0.6 * random()), hue: random(), flat: sp.flat ?? 1 })
    }
  }
  clumps.sort((a, b) => a.y - b.y)
  const [s0, s1] = sp.leafSize.map((v) => v * GRAIN)
  const leaves = (c, scale, ox, oy, gain, share, paint, base) => {
    const rpx = c.r * CELL, n = floor(share * 2.1 * rpx * rpx / (s0 * s1) * (1 - sp.airy * 0.5))
    for (let i = 0; i < n; i++) {
      const a = random() * 2 * PI, d = sqrt(random()) * scale
      const u = c.x + (ox + cos(a) * d) * c.r * ax, v = c.y + (oy + sin(a) * d) * c.r * (c.flat ?? 1)
      if (random() < sp.airy * 0.45) continue
      const flower = sp.bloom && random() < sp.bloom.share
      const r = (s0 + (s1 - s0) * random()) / CELL * (flower ? sp.bloom.size ?? 1.2 : 1)
      const k = gain * (0.84 + 0.3 * random())
      if (sp.droop && random() < sp.droop) paint(u, v - r * 1.4, r * 0.55, r * 2.1, flower ? sp.bloom.c : base, k)
      else paint(u, v, r, r, flower ? sp.bloom.c : base, k)
    }
  }
  for (const c of clumps) {
    const base = mix(sp.leaf, sp.leaf2, c.hue), lift = 0.78 + 0.36 * c.y
    const shade = [max(0, base[0] * 0.78), max(0, base[1] * 0.9), min(255, base[2] * 1.1)]
    const sunlit = [min(255, base[0] * 1.12), min(255, base[1] * 1.06), base[2] * 0.86]
    leaves(c, 1, 0, 0, 0.42 * lift, 1, S.dab, shade)
    leaves(c, 0.78, -0.18, 0.2, 0.84 * lift, 0.78, S.dab, base)
    leaves(c, 0.48, -0.34, 0.42, 1.22 * lift, 0.56, S.dab, sunlit)
  }
  // The crown from above: a ragged disc of clumps, brighter & warmer at the dome.
  const tops = []
  for (let i = 0, n = round(1.9 * 0.46 * 0.46 / (sp.clump * sp.clump * 1.4) * (1 - sp.airy * 0.6)); i < n; i++) {
    const a = random() * 2 * PI, edge = 0.8 + 0.2 * sin(a * 7 + seed) * sin(a * 3), d = sqrt(random()) * edge * 0.46
    tops.push({ x: 0.5 + cos(a) * d, y: 0.5 + sin(a) * d, r: sp.clump * 1.2 * (0.7 + 0.6 * random()), hue: random(), d })
  }
  tops.sort((a, b) => b.d - a.d)
  const topDab = (u, v, rx, ry, c, k) => T.dab(u, v, rx * sp.wide, ry * sp.wide, c, k)
  for (const c of tops) {
    const base = mix(sp.leaf, sp.leaf2, c.hue), dome = 1.1 - 0.52 * (c.d / 0.46) ** 2
    const shade = [max(0, base[0] * 0.82), base[1] * 0.92, min(255, base[2] * 1.08)]
    const sunlit = [min(255, base[0] * 1.1), min(255, base[1] * 1.05), base[2] * 0.88]
    // Clumps are in crown units here: the card is `top * wide` across, so leaves keep their size.
    const cc = { ...c, r: c.r }
    const save = ax
    leaves(cc, 1, 0, 0, 0.52 * dome, 0.9, (u, v, rx, ry, col, k) => T.dab(c.x + (u - c.x) * sp.wide, v, rx, ry, col, k), shade)
    leaves(cc, 0.6, -0.25, 0.25, 1.16 * dome, 0.55, (u, v, rx, ry, col, k) => T.dab(c.x + (u - c.x) * sp.wide, v, rx, ry, col, k), sunlit)
    void save; void topDab
  }
  return P
}

// Aloe marlothii: a single stem in a skirt of dry leaves, a rosette of thick grey-green leaves and,
// in winter, branched candles of orange flowers.
function paintAloe(sp, seed) {
  const P = painter(sp, seed), { random, S, T, stroke, mix } = P
  const ax = 1 / sp.wide, neck = 0.6, cy = 0.66
  stroke(0.5, 0, 0.5, neck, 0.05, 0.06, sp.bark, 0.8)
  for (let i = 0; i < 320; i++) {
    const v = 0.18 + random() * (neck - 0.14), spread = 0.04 + 0.06 * (v - 0.18) / (neck - 0.18)
    const x = 0.5 + (random() - 0.5) * 2 * spread * ax, len = 0.05 + random() * 0.07
    stroke(x, v, x + (random() - 0.5) * 0.03 * ax, v - len, 0.011, 0.003, mix([118, 94, 68], [86, 70, 54], random()), 0.75 + 0.35 * random(), 0, false)
  }
  const leaf = (u0, v0, ang, len, w, c, k, droop) => {
    const steps = 40
    let px = u0, py = v0
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, a = ang - droop * t * t * Math.sign(cos(ang) || 1)
      const x = u0 + cos(a) * len * t * ax, y = v0 + sin(a) * len * t - droop * len * 0.35 * t * t
      S.dab((px + x) / 2, (py + y) / 2, w * (1 - t * 0.85), w * (1 - t * 0.85), c, k * (0.88 + 0.2 * random()))
      px = x; py = y
    }
  }
  // Back leaves darker, front leaves lit, a few with red tips.
  for (const [n, k] of [[18, 0.58], [22, 1.0]])
    for (let i = 0; i < n; i++) {
      const ang = PI * (-0.16 + 1.32 * random()), len = 0.15 + 0.13 * random()
      const c = random() < 0.2 ? mix(sp.leaf, [150, 96, 70], 0.5) : mix(sp.leaf, sp.leaf2, random() * 0.4)
      leaf(0.5, cy, ang, len, 0.03, c, k * (0.85 + 0.3 * sin(ang)), 0.35 + 0.5 * random())
    }
  // The flower head: a stalk that branches into racemes held out sideways and upwards, dense with
  // tubular flowers, red-orange at the base and yellow at the tips.
  const fork = cy + 0.1
  stroke(0.5, cy + 0.02, 0.5, fork, 0.009, 0.007, [112, 100, 66], 0.9, 0, false)
  const heads = 5 + floor(random() * 4)
  for (let i = 0; i < heads; i++) {
    const a = PI * (0.18 + 0.64 * (i + 0.5) / heads + (random() - 0.5) * 0.08), len = 0.09 + 0.05 * random()
    const x1 = 0.5 + cos(a) * len * ax, y1 = fork + sin(a) * len
    stroke(0.5, fork, x1, y1, 0.006, 0.004, [112, 100, 66], 0.9, 0, false)
    const n = 26
    for (let j = 0; j < n; j++) {
      const t = 0.35 + 0.65 * j / n, x = 0.5 + (x1 - 0.5) * t, y = fork + (y1 - fork) * t
      const c = mix(sp.bloom.c, [244, 186, 62], t * t), k = 0.85 + 0.3 * random()
      S.dab(x + (random() - 0.5) * 0.012 * ax, y + 0.006 + random() * 0.014, 0.0055, 0.008, c, k)
    }
  }
  // From above: the rosette as a star of leaves, the candles as orange dots.
  for (let i = 0; i < 34; i++) {
    const a = random() * 2 * PI, len = 0.3 + 0.16 * random(), k = 0.65 + 0.45 * random()
    for (let s = 1; s <= 12; s++) {
      const t = s / 12, w = 0.05 * (1 - t * 0.85)
      T.dab(0.5 + cos(a) * len * t, 0.5 + sin(a) * len * t, w, w, mix(sp.leaf, sp.leaf2, random() * 0.4), k)
    }
  }
  for (let i = 0; i < heads; i++) {
    const a = random() * 2 * PI
    for (let j = 0; j < 8; j++) T.dab(0.5 + cos(a) * (0.04 + j * 0.022), 0.5 + sin(a) * (0.04 + j * 0.022), 0.02, 0.02, mix(sp.bloom.c, [244, 186, 62], j / 8), 0.9 + 0.2 * random())
  }
  return P
}

// Euphorbia ingens: a short trunk under a dome of upright, jointed green arms.
function paintEuphorbia(sp, seed) {
  const P = painter(sp, seed), { random, S, T, stroke, mix } = P
  const ax = 1 / sp.wide
  stroke(0.5, 0, 0.5, 0.3, 0.055, 0.05, sp.bark, 0.9)
  // First the main limbs out of the trunk, then arms out of those, each turning upwards; the
  // tips stand in a rough dome. Jointed: each segment swells and narrows.
  const arms = []
  const grow = (x0, y0, dir, w, depth) => {
    const reach = depth ? 0.03 + 0.08 * random() : 0.02 + 0.4 * random() ** 1.3
    const elbowX = min(0.94, max(0.06, x0 + dir * reach)), elbowY = y0 + 0.05 + 0.05 * random() + reach * 0.45
    const off = (elbowX - 0.5) / 0.46
    const top = min(0.985, 0.95 - 0.36 * off * off + (random() - 0.5) * 0.1)
    arms.push({ x0, y0, elbowX, elbowY, top, w, back: random() < 0.4, c: mix(sp.leaf, sp.leaf2, random() * 0.6) })
    if (depth < 2) for (let k = 0, n = floor(random() * 2.6); k < n; k++) grow(elbowX, elbowY + 0.05 + random() * (top - elbowY) * 0.35, random() < 0.5 ? -1 : 1, w * 0.85, depth + 1)
  }
  for (let i = 0; i < 14; i++) grow(0.5, 0.26 + random() * 0.06, i % 2 ? 1 : -1, 0.014 + 0.005 * random(), 0)
  arms.sort((a, b) => b.back - a.back)
  for (const a of arms) {
    const k = a.back ? 0.6 : 1, w = a.w
    stroke(a.x0, a.y0, a.elbowX, a.elbowY, w * 0.8, w, a.c, k * 0.9, 0)
    for (let y = a.elbowY; y < a.top - 0.01; ) {
      const seg = 0.04 + 0.03 * random(), y1 = min(a.top, y + seg)
      stroke(a.elbowX, y, a.elbowX, y1, w * 0.82, w * 1.02, a.c, k)
      y = y1
    }
    S.dab(a.elbowX, a.top, w * 0.9, w * 0.75, mix(a.c, [124, 154, 92], 0.35), k)
  }
  // From above: the tips of the arms in a disc.
  for (let i = 0; i < 46; i++) {
    const a = random() * 2 * PI, d = sqrt(random()) * 0.42, c = mix(sp.leaf, sp.leaf2, random())
    T.dab(0.5 + cos(a) * d, 0.5 + sin(a) * d, 0.045, 0.045, c, 0.6 + 0.2 * random())
    T.dab(0.5 + cos(a) * d - 0.012, 0.5 + sin(a) * d + 0.012, 0.026, 0.026, c, 1.05)
  }
  void ax
  return P
}

// Cussonia paniculata: a thick corky trunk and a few stout branches, each ending in a round head
// of large, deeply cut blue-grey leaves.
function paintCussonia(sp, seed) {
  const P = painter(sp, seed), { random, S, T, stroke, mix } = P
  const ax = 1 / sp.wide
  stroke(0.5, 0, 0.5, 0.44, 0.042, 0.034, sp.bark, 0.9)
  const heads = []
  const n = 3 + floor(random() * 3)
  for (let i = 0; i < n; i++) {
    const t = n > 1 ? i / (n - 1) - 0.5 : 0
    heads.push({ x: 0.5 + t * 0.62 + (random() - 0.5) * 0.06, y: 0.66 + (0.5 - Math.abs(t)) * 0.22 + random() * 0.05, r: 0.11 + 0.04 * random() })
  }
  for (const h of heads) stroke(0.5, 0.42, h.x, h.y - 0.03, 0.026, 0.016, sp.bark, 0.85, (random() - 0.5) * 0.04)
  const head = (h, k0, paint) => {
    // Dry leaves hang under the head; the living ones spread round it on long stalks.
    for (let i = 0; i < 10; i++) {
      const a = PI * (1.15 + 0.7 * random())
      for (let s = 1; s <= 8; s++) paint(h.x + cos(a) * h.r * 0.8 * s / 8 * ax, h.y + sin(a) * h.r * 0.9 * s / 8 - 0.01 * s / 8, 0.012, 0.012, [128, 104, 74], 0.7 * k0)
    }
    for (let i = 0; i < 34; i++) {
      const a = random() * 2 * PI, len = h.r * (0.6 + 0.4 * random()), k = k0 * (0.75 + 0.35 * sin(a + 0.8) * 0.5 + 0.2 * random())
      const c = mix(sp.leaf, sp.leaf2, random())
      for (let s = 1; s <= 9; s++) {
        const t = s / 9, w = 0.016 * (t < 0.4 ? 0.4 : 1 - (t - 0.4) * 0.9)
        paint(h.x + cos(a) * len * t * ax, h.y + sin(a) * len * t - 0.02 * t * t, w, w, c, k)
      }
    }
  }
  for (const h of heads) head(h, 1, S.dab)
  for (const h of heads) {
    const g = { x: 0.5 + (h.x - 0.5) * 0.9, y: 0.5 + (random() - 0.5) * 0.4, r: h.r * 1.3 }
    head(g, 1, (u, v, rx, ry, c, k) => T.dab(g.x + (u - g.x) * sp.wide, v, rx, ry, c, k))
  }
  return P
}

const PAINT = { crown: paintCrown, aloe: paintAloe, euphorbia: paintEuphorbia, cussonia: paintCussonia }

// ---- the shader --------------------------------------------------------------------------------
const f = (x) => (+x).toFixed(4)
function tables() {
  const shape = [], sway = [], share = []
  for (const kind of KINDS) {
    const total = kind.species.reduce((s, x) => s + x.weight, 0)
    let run = 0
    for (let v = 0; v < SLOTS; v++) {
      const sp = kind.species[v]
      if (sp) run += sp.weight / total
      shape.push(sp ? `vec4(${f(sp.h)},${f(sp.wide)},${f(sp.top)},${f(sp.crown)})` : 'vec4(1.0,1.0,0.46,0.62)')
      sway.push(f(sp ? sp.sway : 1))
      share.push(f(!sp ? 2 : v === kind.species.length - 1 ? 1 : run))
    }
  }
  const n = KINDS.length * SLOTS
  return /* glsl */ `
const vec4 FLORA_SHAPE[${n}] = vec4[${n}](${shape.join(',')});
const float FLORA_SWAY[${n}] = float[${n}](${sway.join(',')});
const float FLORA_SHARE[${n}] = float[${n}](${share.join(',')});`
}
const VERTEX_PARS = () => /* glsl */ `
attribute vec2 flora;
uniform float uWindTime, uWind;
uniform vec2 uWindDir;
${tables()}
float floraHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(.1031, .103, .0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}`
const VERTEX = /* glsl */ `
{
  int floraBase = int(flora.x + 0.5) * ${SLOTS};
#ifdef USE_INSTANCING
  vec2 floraAt = instanceMatrix[3].xz;
  float floraScale = length(instanceMatrix[1].xyz);
#else
  vec2 floraAt = vec2(0.0);
  float floraScale = 1.0;
#endif
  float floraPick = floraHash(floor(floraAt * 10.0) * 0.1 + 0.37);
  int pick = floraBase;
  for (int i = 0; i < ${SLOTS - 1}; i++) if (floraPick >= FLORA_SHARE[floraBase + i]) pick = floraBase + i + 1;
  vec4 shape = FLORA_SHAPE[pick];
#ifdef USE_MAP
  vMapUv.x += float(pick - floraBase) * ${f(1 / SLOTS)};
#endif
  float tall = floraScale * shape.x;
  float rise = transformed.y;
  if (flora.y > 0.5) {
    transformed.xz *= shape.z * shape.y;
    transformed.y = shape.w;
    rise = shape.w;
  } else transformed.xz *= shape.y * (0.8 + 0.22 * smoothstep(2.0, 9.0, tall));
  transformed *= shape.x;
  // Multi-phase wind: rolling gust lean, tree's primary slow swing, cross-axis harmonic sway & leaf flutter.
  vec2 across = vec2(-uWindDir.y, uWindDir.x);
  float gust = 0.5 + 0.5 * sin(dot(floraAt, uWindDir) * 0.06 - uWindTime * 0.5 + 1.7 * sin(dot(floraAt, across) * 0.015 + uWindTime * 0.07));
  float phase = floraHash(floraAt * 0.37 + 17.0) * 6.2832;
  float swingFreq = 5.65 * inversesqrt(max(tall, 1.0));
  float swing = sin(uWindTime * swingFreq + phase);
  float crossSwing = sin(uWindTime * swingFreq * 0.73 + phase * 1.9 + 1.1);
  float give = uWind * FLORA_SWAY[pick];
  float risePow = pow(max(rise, 0.0), 1.7);
  float lean = give * (0.45 * gust + 0.3 * swing * (0.4 + gust)) * risePow;
  float crossLean = give * 0.16 * crossSwing * (0.35 + gust) * risePow;
  float flutter = give * 0.22 * rise * (0.3 + gust) * sin(uWindTime * 9.0 + phase * 3.0 + (position.x + position.z) * 9.0);
  vec3 floraMove = (vec3(uWindDir.x, 0.0, uWindDir.y) * (lean + flutter) + vec3(across.x, 0.0, across.y) * (crossLean + flutter * 0.6)) * 0.05 * tall;
#ifdef USE_INSTANCING
  floraMove = vec3(dot(instanceMatrix[0].xyz, floraMove), dot(instanceMatrix[1].xyz, floraMove), dot(instanceMatrix[2].xyz, floraMove)) / (floraScale * floraScale);
#endif
  transformed += floraMove;
#ifdef FLORA_SHADED
  vFloraRise = clamp(rise, 0.0, 1.0);
  vFloraHue = floraHash(floraAt * 0.19 + 3.1);
  vFloraRad = clamp(length(position.xz) * 1.45, 0.0, 1.0);
#endif
}`

// Every painting in one atlas, RGBA, a row of SLOTS per pool: the side painting over the crown
// from above. About a second and a half of work, so the game has floraWorker.js do it.
export function paintAtlas(seed = 7411) {
  const W = CELL * SLOTS, H = ROW * KINDS.length
  const atlas = new Uint8Array(W * H * 4)
  KINDS.forEach((kind, k) => {
    kind.species.forEach((sp, v) => {
      const { side, top } = PAINT[sp.look](sp, seed + k * 977 + v * 131)
      for (let j = 0; j < CELL; j++) atlas.set(side.subarray(j * CELL * 4, (j + 1) * CELL * 4), ((k * ROW + j) * W + v * CELL) * 4)
      for (let j = 0; j < TOP; j++) atlas.set(top.subarray(j * CELL * 4, (j + 1) * CELL * 4), ((k * ROW + CELL + j) * W + v * CELL) * 4)
    })
  })
  return atlas
}

// Returns { material, depth, kinds: [{ geometry, height: [low, high], name, species }], setWind,
// wind, ready, dispose }. A tree stands on its origin and is one unit tall: scale an instance by its
// height in metres.
// worker: paint in floraWorker.js and show the trees when it is done (out.ready resolves then);
// without a Worker, or if it fails, the atlas is painted here.
export function createFlora({ anisotropy = 4, seed = 7411, worker = false } = {}) {
  const n = KINDS.length, W = CELL * SLOTS, H = ROW * n
  const background = worker && typeof Worker !== 'undefined'
  const atlas = background ? new Uint8Array(W * H * 4) : paintAtlas(seed)
  const map = new THREE.DataTexture(atlas, W, H, THREE.RGBAFormat)
  map.colorSpace = THREE.SRGBColorSpace
  map.generateMipmaps = true
  map.minFilter = THREE.LinearMipmapLinearFilter
  map.magFilter = THREE.LinearFilter
  map.anisotropy = anisotropy
  map.needsUpdate = true
  let painter = null
  const ready = !background ? Promise.resolve() : new Promise((resolve) => {
    const done = (data) => {
      painter?.terminate()
      painter = null
      map.image.data = data
      map.needsUpdate = true
      resolve()
    }
    try {
      painter = new Worker(new URL('./floraWorker.js', import.meta.url), { type: 'module' })
      painter.onmessage = (e) => done(new Uint8Array(e.data))
      painter.onerror = () => done(paintAtlas(seed))
      painter.postMessage({ seed })
    } catch {
      done(paintAtlas(seed))
    }
  })

  const wind = { strength: 0.4, heading: (3 * PI) / 4 }
  const uniforms = {
    uWindTime: { get value() { return performance.now() / 1000 } },
    uWind: { value: wind.strength },
    uWindDir: { value: new THREE.Vector2(sin(wind.heading), -cos(wind.heading)) },
  }
  const pars = VERTEX_PARS()
  const sway = (m, key, shaded = false) => {
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, uniforms)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n' + (shaded ? '#define FLORA_SHADED\nvarying float vFloraRise;\nvarying float vFloraHue;\nvarying float vFloraRad;\n' : '') + pars)
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + VERTEX)
      if (shaded) {
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\nvarying float vFloraRise;\nvarying float vFloraHue;\nvarying float vFloraRad;')
          .replace('#include <map_fragment>', '#include <map_fragment>\nfloat fCrown = smoothstep(0.16, 0.92, vFloraRise);\nfloat fAO = mix(0.62, 1.04, fCrown) * mix(0.84, 1.04, vFloraRad);\nvec3 fGrad = mix(vec3(0.82, 0.89, 0.96), vec3(1.06, 1.03, 0.93), fCrown);\nfloat fSat = fract(vFloraHue * 7.13);\nvec3 fTint = mix(vec3(0.92, 0.98, 0.95), vec3(1.06, 1.01, 0.92), vFloraHue) * (0.92 + 0.14 * fSat);\ndiffuseColor.rgb *= min(fAO * fGrad * fTint, vec3(1.22));')
          .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n#if NUM_DIR_LIGHTS > 0\n{\n  float fBack = pow(max(dot(-geometryViewDir, directionalLights[0].direction), 0.0), 3.0);\n  float fEdge = smoothstep(0.22, 0.95, vFloraRise) * smoothstep(0.18, 0.85, vFloraRad);\n  reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * fBack * fEdge * 0.42;\n}\n#endif')
      }
    }
    m.customProgramCacheKey = () => key
    return m
  }
  // Data textures are not flipped: row 0 of the atlas is v = 0. The paintings have y down.
  const material = sway(new THREE.MeshLambertMaterial({ map, alphaTest: 0.38, alphaToCoverage: true, shadowSide: THREE.DoubleSide }), 'kassie-flora', true)
  // The shadow pass draws the same species, shapes and sway.
  const depth = sway(new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map, alphaTest: 0.38 }), 'kassie-flora-depth', false)
  // For a test or a console: the material knows how to find its wind.
  material.userData.wind = wind
  material.userData.setWind = (strength, heading) => out.setWind(strength, heading)
  material.onBeforeRender = (renderer, scene, camera, geometry, object) => {
    if (object.customDepthMaterial !== depth) object.customDepthMaterial = depth
  }
  const kinds = KINDS.map((kind, k) => {
    const u0 = 0.002 / SLOTS, u1 = 0.998 / SLOTS
    const v0 = (k * ROW + 0.5) / H, v1 = (k * ROW + CELL - 0.5) / H, t0 = (k * ROW + CELL + 0.5) / H, t1 = ((k + 1) * ROW - 0.5) / H
    const pos = [], uv = [], tag = []
    // Side cards span one unit across; the shader widens them to the species.
    const card = (ax, az, bx, bz) => {
      // Both faces are drawn as fronts, so neither is lit as the underside of a leaf.
      pos.push(ax, 0, az, bx, 0, bz, bx, 1, bz, ax, 0, az, bx, 1, bz, ax, 1, az)
      uv.push(u0, v1, u1, v1, u1, v0, u0, v1, u1, v0, u0, v0)
      pos.push(bx, 0, bz, ax, 0, az, ax, 1, az, bx, 0, bz, ax, 1, az, bx, 1, bz)
      uv.push(u1, v1, u0, v1, u0, v0, u1, v1, u0, v0, u1, v0)
      for (let i = 0; i < 12; i++) tag.push(k, 0)
    }
    card(-0.5, 0, 0.5, 0)
    card(0, -0.5, 0, 0.5)
    // Canopy card, seen from above and casting the crown's shadow: the shader sets its height and size.
    pos.push(-1, 1, -1, 1, 1, 1, 1, 1, -1, -1, 1, -1, -1, 1, 1, 1, 1, 1)
    uv.push(u0, t0, u1, t1, u1, t0, u0, t0, u0, t1, u1, t1)
    for (let i = 0; i < 6; i++) tag.push(k, 1)
    // Leaves scatter light: every card is lit as if it faced the sky.
    const nor = pos.map((_, i) => (i % 3 === 1 ? 1 : 0))
    const geometry = new THREE.BufferGeometry()
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    geometry.setAttribute('flora', new THREE.Float32BufferAttribute(tag, 2))
    return { geometry, height: kind.height, name: kind.name, species: kind.species.map((s) => s.name) }
  })
  const out = {
    material,
    depth,
    kinds,
    ready,
    wind,
    setWind(strength = wind.strength, heading = wind.heading) {
      wind.strength = uniforms.uWind.value = max(0, min(3, strength))
      wind.heading = heading
      uniforms.uWindDir.value.set(sin(heading), -cos(heading))
    },
    // Which species stands at (x, z) in pool k: the shader's own choice, for tests and labels.
    speciesAt(k, x, z) {
      const kind = KINDS[k]
      const qx = floor(Math.fround(x) * 10) * 0.1 + 0.37, qz = floor(Math.fround(z) * 10) * 0.1 + 0.37
      const fr = (a) => a - floor(a)
      let q = [fr(qx * 0.1031), fr(qz * 0.103), fr(qx * 0.0973)]
      const d = q[0] * (q[1] + 33.33) + q[1] * (q[2] + 33.33) + q[2] * (q[0] + 33.33)
      q = q.map((c) => c + d)
      const r = fr((q[0] + q[1]) * q[2])
      const total = kind.species.reduce((s, x) => s + x.weight, 0)
      let run = 0
      for (const sp of kind.species) if (r < (run += sp.weight / total)) return sp
      return kind.species[kind.species.length - 1]
    },
    dispose() {
      painter?.terminate()
      map.dispose()
      material.dispose()
      depth.dispose()
      for (const k of kinds) k.geometry.dispose()
    },
  }
  return out
}
