// Trade pictograms for painted shop signs, one for each looks.js SIGNS kind: the simple pictures
// South African shop signs carry beside the trade word (a kota for takeaways, scissors for a salon, a
// tyre for fitment). Original drawings, as SVG path data in a 100 x 100 box, so a sign painter draws
// them on its canvas at once with no file to load. No logos, brands or protected emblems: the clinic
// is a heart with a pulse, not a red cross.
//
//   PICTOGRAMS[sign]   { d, rule } or null for 0 (no sign). rule: 'nonzero' or 'evenodd'
//   drawPictogram(ctx, sign, x, y, size, colour)   fills it on a 2D canvas, top-left at (x, y)
//
// Paths use absolute M, L, H, V, C and Z only (circles are four cubic arcs), which keeps them easy to
// check (tests/pictograms.test.mjs rasterises every one).
import { SIGNS } from './looks.js'

const { cos, sin, PI } = Math
const n = (v) => +v.toFixed(2)
const K = 0.5523
// A circle, clockwise on screen, or anticlockwise (a hole under nonzero).
function circle(cx, cy, r, hole = false) {
  const p = [[cx + r, cy], [cx, cy + r], [cx - r, cy], [cx, cy - r]]
  const t = [[0, 1], [-1, 0], [0, -1], [1, 0]] // tangents at those points, clockwise (y down)
  const order = hole ? [0, 3, 2, 1] : [0, 1, 2, 3]
  let d = `M${n(p[order[0]][0])} ${n(p[order[0]][1])}`
  for (let i = 0; i < 4; i++) {
    const a = order[i], b = order[(i + 1) % 4], s = hole ? -1 : 1
    const c1 = [p[a][0] + s * t[a][0] * r * K, p[a][1] + s * t[a][1] * r * K]
    const c2 = [p[b][0] - s * t[b][0] * r * K, p[b][1] - s * t[b][1] * r * K]
    d += ` C${n(c1[0])} ${n(c1[1])} ${n(c2[0])} ${n(c2[1])} ${n(p[b][0])} ${n(p[b][1])}`
  }
  return d + ' Z'
}
// A rectangle centred at (cx, cy), turned by angle (radians), clockwise on screen unless a hole.
function rect(cx, cy, w, h, angle = 0, hole = false) {
  const c = cos(angle), s = sin(angle)
  let pts = [[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]]
  if (hole) pts = pts.reverse()
  return 'M' + pts.map(([x, y]) => `${n(cx + x * c - y * s)} ${n(cy + x * s + y * c)}`).join(' L') + ' Z'
}
const poly = (pts) => 'M' + pts.map(([x, y]) => `${n(x)} ${n(y)}`).join(' L') + ' Z'
// A drop of water, its round end at the bottom.
const drop = (x, y, r) => `M${x} ${y - 2.4 * r} C${x + 0.3 * r} ${y - 1.4 * r} ${x + r} ${y - 0.7 * r} ${x + r} ${y} C${x + r} ${y + 0.55 * r} ${x + 0.55 * r} ${y + r} ${x} ${y + r} C${x - 0.55 * r} ${y + r} ${x - r} ${y + 0.55 * r} ${x - r} ${y} C${x - r} ${y - 0.7 * r} ${x - 0.3 * r} ${y - 1.4 * r} ${x} ${y - 2.4 * r} Z`

const tread = []
for (let k = 0; k < 12; k++) {
  const a = (k / 12) * 2 * PI
  // Notches cut into the rim, open to the outside.
  tread.push(rect(50 + 39.6 * cos(a), 50 + 39.6 * sin(a), 7, 5, a + PI / 2))
}
const chips = [[27, 30, -0.18], [37, 27, -0.06], [47, 25, 0.04], [57, 27, 0.1], [67, 30, 0.22], [42, 33, -0.12], [62, 33, 0.16]]

const ICONS = {
  // A shopping basket with its handle.
  spaza: ['evenodd', 'M12 44 H88 L79 88 H21 Z ' + rect(32, 66, 6, 30) + ' ' + rect(50, 66, 6, 30) + ' ' + rect(68, 66, 6, 30) + ' M26 44 C26 10 74 10 74 44 H66 C66 20 34 20 34 44 Z'],
  // A bottle with a label.
  liquor: ['evenodd', 'M42 6 H58 V28 C58 36 71 40 71 53 V90 C71 93 69 95 66 95 H34 C31 95 29 93 29 90 V53 C29 40 42 36 42 28 Z M35 58 H65 V80 H35 Z M40 0 H60 V6 H40 Z'],
  // Scissors, open.
  hair: ['nonzero', [circle(28, 76, 15), circle(28, 76, 8, true), circle(72, 76, 15), circle(72, 76, 8, true), 'M35 62 L74 5 L80 10 L44 67 Z', 'M56 67 L20 10 L26 5 L65 62 Z'].join(' ')],
  // A butcher's cleaver.
  butchery: ['evenodd', 'M8 26 H70 V62 C70 67 66 71 61 71 H8 Z ' + circle(17, 35, 5) + ' M70 41 H92 C95 41 96 43 96 46 V51 C96 54 95 56 92 56 H70 Z'],
  // A tyre: tread blocks round the rim, the sidewall and a hub.
  auto: ['evenodd', [circle(50, 50, 42), circle(50, 50, 26), circle(50, 50, 13), circle(50, 50, 4), ...tread].join(' ')],
  // A kota: a quarter loaf filled, chips standing out of it.
  food: ['nonzero', ['M12 50 H88 V82 C88 89 83 93 76 93 H24 C17 93 12 89 12 82 Z', ...chips.map(([x, y, a]) => rect(x, y, 7, 38, a))].join(' ')],
  // A T-shirt.
  clothing: ['nonzero', 'M34 10 L12 22 L4 42 L21 49 L26 40 V93 H74 V40 L79 49 L96 42 L88 22 L66 10 C61 20 39 20 34 10 Z'],
  // A hammer: head, striking face and handle.
  hardware: ['nonzero', [rect(37, 32, 54, 17, -PI / 4), rect(20, 49, 12, 24, -PI / 4), rect(62, 62, 13, 62, -PI / 4)].join(' ')],
  // A plus, the sign of a chemist.
  pharmacy: ['nonzero', 'M37 8 H63 V37 H92 V63 H63 V92 H37 V63 H8 V37 H37 Z'],
  // An apple with a leaf.
  grocery: ['nonzero', 'M50 32 C64 19 89 25 87 51 C85 77 67 96 50 87 C33 96 15 77 13 51 C11 25 36 19 50 32 Z ' + rect(50, 20, 5, 22, 0.15) + ' M54 22 C58 8 73 5 80 10 C76 21 62 25 54 22 Z'],
  // A cellphone.
  phones: ['evenodd', 'M36 4 H64 C69 4 72 7 72 12 V88 C72 93 69 96 64 96 H36 C31 96 28 93 28 88 V12 C28 7 31 4 36 4 Z M33 14 H67 V78 H33 Z ' + circle(50, 87, 4) + ' M44 8 H56 V10 H44 Z'],
  // A sofa.
  furniture: ['nonzero', [rect(50, 44, 60, 30), rect(50, 66, 74, 18), rect(14, 60, 14, 32), rect(86, 60, 14, 32), rect(19, 80, 6, 10), rect(81, 80, 6, 10)].join(' ')],
  // A car under drops of water.
  // Its windows run anticlockwise: holes.
  carwash: ['nonzero', ['M8 80 V66 L19 63 L30 48 H68 L80 63 L92 66 V80 Z', poly([[35, 52], [30, 61], [48, 61], [48, 52]]), poly([[52, 52], [52, 61], [72, 61], [65, 52]]), circle(28, 80, 9), circle(72, 80, 9), drop(30, 26, 6), drop(50, 18, 6), drop(70, 26, 6)].join(' ')],
  // A cross.
  church: ['nonzero', 'M43 6 H57 V28 H76 V41 H57 V94 H43 V41 H24 V28 H43 Z'],
  // An open book.
  school: ['evenodd', ['M50 28 C40 20 24 18 8 22 V80 C24 76 40 78 50 86 Z', 'M50 28 C60 20 76 18 92 22 V80 C76 76 60 78 50 86 Z', rect(30, 38, 26, 3, -0.08), rect(30, 48, 26, 3, -0.04), rect(30, 58, 26, 3, 0), rect(70, 38, 26, 3, 0.08), rect(70, 48, 26, 3, 0.04), rect(70, 58, 26, 3, 0)].join(' ')],
  // A heart with a pulse line through it.
  clinic: ['evenodd', 'M50 90 C20 68 6 52 6 34 C6 20 17 10 30 10 C40 10 46 16 50 24 C54 16 60 10 70 10 C83 10 94 20 94 34 C94 52 80 68 50 90 Z M14 44 H33 L40 30 L48 58 L56 38 L61 44 H86 V50 H58 L56 47 L48 72 L40 42 L37 50 H14 Z'],
  // A shopping bag.
  shop: ['evenodd', 'M16 36 H84 L90 94 H10 Z M32 36 V28 C32 10 68 10 68 28 V36 H61 V28 C61 17 39 17 39 28 V36 Z'],
}

export const PICTOGRAMS = SIGNS.map((name) => (ICONS[name] ? { d: ICONS[name][1], rule: ICONS[name][0] } : null))

export function drawPictogram(ctx, sign, x, y, size, colour) {
  const p = PICTOGRAMS[sign]
  if (!p || typeof Path2D === 'undefined') return false
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 100, size / 100)
  ctx.fillStyle = colour
  ctx.fill(new Path2D(p.d), p.rule)
  ctx.restore()
  return true
}
