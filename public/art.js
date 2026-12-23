import { rearVehicle } from './vehicles.js'
import { lights, paints, clamp, bend, factory } from './model.js'
let g
function seed(s) {
  return () => (s = (Math.imul(1664525, s) + 1013904223) >>> 0) / 4294967296
}
function rect(c, ...p) {
  g.fillStyle = c
  g.fillRect(...p)
}
function poly(c, x, y, ...p) {
  g.beginPath()
  g.moveTo(x, y)
  for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1])
  g.closePath()
  g.fillStyle = c
  g.fill()
}
function grad(a, b, c, d, ...colors) {
  const l = g.createLinearGradient(a, b, c, d)
  colors.forEach((v, i) => l.addColorStop(i / (colors.length - 1), v))
  return l
}
const vertical = (y, end, ...cs) => grad(0, y, 0, end, ...cs)
function halo(x, y, w, h, c) {
  g.save()
  g.translate(x, y)
  g.scale(w, h)
  const l = g.createRadialGradient(0, 0, 0, 0, 0, 1)
  l.addColorStop(0, c)
  l.addColorStop(1, c.slice(0, 7) + '00')
  rect(l, -1, -1, 2, 2)
  g.restore()
}
function text(s, x, y, size, c = '#fff', align = 'left', style = 'italic 800', face = 'Barlow') {
  g.fillStyle = c
  g.font = style + ' ' + size + 'px ' + face
  g.textAlign = align
  g.fillText(s, x, y)
}
function noise(w, h, amt) {
  const im = g.getImageData(0, 0, w, h),
    r = seed(5)
  for (let i = 0; i < im.data.length; i += 4) {
    const n = (r() - 0.5) * amt
    for (let j = 0; j < 3; j++) im.data[i + j] += n
  }
  g.putImageData(im, 0, 0)
}
// The garage: a dark showroom over the city at dusk. The skyline is out of focus behind the glass, as a
// camera set on the car would see it, and the polished floor gives it and the lamps back.
export function garage(canvas) {
  scenes()
  g = canvas.getContext('2d')
  const r = seed(21), EDGE = 446
  const soft = (px, fn, more = '') => {
    g.save()
    g.filter = `blur(${px}px) ${more}`
    fn()
    g.restore()
  }
  rect(vertical(0, EDGE, '#0a0c10', '#14171c', '#1b1f25'), 0, 0, 1600, 900)
  // The city through the glass.
  g.save()
  g.beginPath()
  g.rect(0, 128, 1600, 262)
  g.clip()
  soft(7, () => g.drawImage(skies[0], 300, 60, 1500, 420, -40, 96, 1680, 330), 'saturate(.62) brightness(.72)')
  rect(vertical(128, 390, '#0b122099', '#1b152433', '#0a0c1299'), 0, 128, 1600, 262)
  // Out-of-focus lamps, the discs a wide lens makes of them.
  for (let i = 0; i < 64; i++) {
    const x = r() * 1600, y = 318 + r() * 74, w = 2.5 + r() * 6
    g.globalAlpha = 0.1 + r() * 0.26
    disk(['#ffcf8a', '#ffb067', '#ffe9c9', '#ff7d5c', '#a9d4ff'][Math.floor(r() * 5)], x, y, w)
  }
  g.globalAlpha = 1
  // The room's own lamps, faint in the glass.
  soft(5, () => { for (const x of [250, 700, 1150]) rect('#ffffff16', x, 172, 260, 7) })
  g.restore()
  // Frames, lit on the edge that faces the room.
  for (const x of [-6, 330, 690, 1050, 1410]) {
    rect(grad(x, 0, x + 15, 0, '#07080a', '#1c2026', '#0c0e11'), x, 122, 15, 274)
    rect('#ffd2a01f', x + 14, 128, 1.5, 262)
  }
  rect(vertical(116, 130, '#23272e', '#0a0b0e'), 0, 116, 1600, 14)
  rect(vertical(386, 400, '#3a3d42', '#111317'), 0, 386, 1600, 12)
  // Concrete under the sill, and the shadow gap it meets the floor with.
  rect(vertical(398, EDGE, '#2a2d31', '#191b1f'), 0, 398, 1600, EDGE - 398)
  for (let x = 150; x < 1600; x += 300) rect('#00000055', x, 398, 1.5, EDGE - 398)
  // Lamps in the ceiling: three long soft boxes.
  rect(vertical(0, 116, '#050608', '#0d0f13'), 0, 0, 1600, 116)
  for (const [x, w] of [[180, 330], [640, 330], [1100, 330]]) {
    soft(26, () => rect('#dfeaff55', x - 14, 88, w + 28, 26))
    poly('#eef4ff', x + 12, 92, x + w - 12, 92, x + w, 103, x, 103)
  }
  // The floor: polished concrete, brighter where the lamps reach it.
  rect(vertical(EDGE, 900, '#22262b', '#2b3036', '#191c21', '#0b0d10'), 0, EDGE, 1600, 900 - EDGE)
  soft(24, () => {
    for (let i = 0; i < 90; i++) {
      g.globalAlpha = 0.05 + r() * 0.07
      disk(r() < 0.5 ? '#000000' : '#aab4c0', r() * 1600, EDGE + 20 + r() * 440, 40 + r() * 150, 8 + r() * 34)
    }
  })
  g.globalAlpha = 1
  // What it mirrors: the wall upside down, drawn out and softened by the grain of the floor.
  const glass = surface(1600, EDGE)
  glass.getContext('2d').drawImage(canvas, 0, 0, 1600, EDGE, 0, 0, 1600, EDGE)
  g.save()
  g.beginPath()
  g.rect(0, EDGE, 1600, 900 - EDGE)
  g.clip()
  g.globalAlpha = 0.34
  g.translate(0, EDGE)
  g.scale(1, -0.86)
  soft(9, () => g.drawImage(glass, 0, -EDGE))
  g.restore()
  // Slab joints running to one vanishing point, and across.
  for (let i = -5; i < 7; i++) poly('#0000004a', 547 + i * 210, EDGE, 548.4 + i * 210, EDGE, 549 + i * 520, 900, 546 + i * 520, 900)
  for (const y of [482, 560, 706]) rect('#0000003d', 0, y, 1600, 1.6)
  rect(vertical(EDGE - 4, EDGE + 16, '#00000000', '#000000aa', '#00000000'), 0, EDGE - 4, 1600, 20)
  // A pool of light for the car, then the room falling away from it.
  halo(547, 560, 1180, 330, '#dfe9f72e')
  rect(grad(0, 0, 520, 0, '#06080be0', '#06080b66', '#06080b00'), 0, 0, 520, 440)
  rect(vertical(610, 860, '#06080b00', '#06080bcc'), 0, 610, 1600, 290)
  noise(1600, 900, 5)
}
const surface = (w, h) => Object.assign(document.createElement('canvas'), { width: w, height: h })
function disk(col, x, y, w, h = w) {
  g.fillStyle = col
  g.beginPath()
  g.ellipse(x, y, w, h, 0, 0, Math.PI * 2)
  g.fill()
}
function ridge(r, y, amp, color) {
  let h = y
  for (let u = -42; u < 2200; u += 42) {
    const rise = y + Math.sin(u / 168) * amp * 0.54 + Math.sin(u / 56) * amp * 0.28 + r() * amp * 0.17
    poly(color, u, h, u + 42, rise, u + 42, 490, u, 490)
    h = rise
  }
}
function mineDump(x, y, w) {
  g.save()
  g.translate(x, y)
  g.scale(w / 500, 1)
  poly('#c56345', -86, 85, 18, 41, 35, 41, 94, 7, 172, 6, 190, -5, 301, -5, 337, 16, 393, 17, 516, 85)
  poly(
    '#ffbb57',
    -86,
    85,
    18,
    41,
    35,
    41,
    94,
    7,
    172,
    6,
    190,
    -5,
    301,
    -5,
    224,
    10,
    104,
    12,
    66,
    44,
    44,
    45,
  )
  poly('#894053', 165, 83, 239, 12, 303, -5, 337, 16, 393, 17, 516, 85)
  for (let i = 0; i < 6; i++) rect('#fcc76744', 34 - i * 12, 42 + i * 6, 194, 1.5)
  g.restore()
}
// Johannesburg's communications mast, circular apartments and stepped office blocks.
function hillbrow(x, y, scale) {
  g.save()
  g.translate(x, y)
  g.scale(scale, scale)
  const steel = '#261c34'
  poly(steel, -14, 0, -8, -184, 8, -184, 14, 0)
  rect('#e79c63', -9, -185, 2, 178)
  rect(steel, -5, -239, 10, 68)
  for (let j = 0; j < 6; j++) {
    let w = j === 5 ? 25 : j === 0 ? 32 : 30
    rect(steel, -w, -212 + j * 7, 2 * w, 7)
    rect(j % 2 ? '#c96b5f' : '#8a4a53', -w, -212 + j * 7, 2 * w, 1.6)
    rect('#ffd284', -w, -212 + j * 7, 7, 1.6)
  }
  rect(steel, -2, -282, 4, 53)
  for (let j = 0; j < 5; j++) rect('#facabe', -2, -240 - j * 9, 4, 3)
  for (let j = 0; j < 3; j++) {
    rect('#181723', -12, -235 + j * 8, 24, 4)
    rect('#ea8982', -12, -235 + j * 8, 24, 1)
  }
  disk('#ff4553', 0, -283, 3)
  halo(0, -283, 13, 13, '#fc3b53bb')
  g.restore()
}
function ponte(x, y) {
  const w = 43
  rect(
    grad(x - w, 0, x + w, 0, '#ef946b', '#733543', '#4b293c', '#282335', '#181a2f'),
    x - w,
    y,
    w * 2,
    200,
  )
  for (let j = 0; j < 24; j++) {
    rect('#191023aa', x - w, y + j * 7, w * 2, 4)
    for (let k = 0; k < 15; k++)
      if ((j * j * k + j + k) % 7 < 2) rect('#ffe092ad', x - w + 3 + k * 5.5, y + j * 7 + 1, 3, 2)
  }
  rect('#271e30', x - 33, y - 25, 66, 15)
  rect('#e05245', x - w, y - 20, w * 2, 20)
  rect('#ffb665', x - w, y - 20, w * 2, 2)
  for (let i = 0; i < 9; i++)
    poly(
      '#fff0cf',
      x - w + 7 + 9 * i,
      y - 5,
      x - w + 11 + 9 * i,
      y - 15,
      x - w + 15 + 9 * i,
      y - 15,
      x - w + 11 + 9 * i,
      y - 5,
    )
}
function union() {
  g.save()
  g.translate(1225, 258)
  const sandstone = vertical(0, 75, '#f3bd8f', '#af6b6b', '#4e2e50')
  for (let s of [-1, 1]) {
    g.save()
    g.scale(s, 1)
    rect(sandstone, -1, 6, 191, 70)
    poly('#582d54', -1, 9, 32, -3, 184, -3, 201, 9)
    for (let i = 5; i < 188; i += 10) {
      rect('#3d244b', i, 13, 6, 31)
      disk('#3d244b', i + 3, 13, 3)
      rect('#ffd894', i, 38, 5, 6)
    }
    rect(sandstone, 186, -5, 94, 83)
    poly('#703657', 181, -5, 201, -20, 266, -20, 286, -5)
    for (let x = 196; x < 275; x += 10) for (let y = 6; y < 52; y += 14) rect('#3a2455', x, y, 6, 10)
    rect('#623156', 101, -44, 37, 105)
    rect(sandstone, 101, -44, 26, 105)
    rect('#482345', 95, -48, 48, 6)
    rect('#ffbd81', 104, -65, 30, 18)
    for (let i = 107; i < 136; i += 7) rect('#452447', i, -64, 4, 15)
    disk('#4a2949', 119, -65, 15)
    rect('#542b49', 117, -87, 4, 14)
    g.restore()
  }
  g.restore()
}
function coolingTower(x, y, w, variant) {
  g.save()
  g.translate(x, y)
  g.scale(w / 150, w / 150)
  for (let i = -82; i < 85; i += 14) {
    poly('#39273a', i, 158, i + 19, 205, i + 26, 205, i + 7, 158)
    poly('#39273a', i, 158, i - 19, 205, i - 26, 205, i - 7, 158)
  }
  g.beginPath()
  g.moveTo(-72, 0)
  g.bezierCurveTo(-59, 58, -63, 126, -91, 177)
  g.lineTo(91, 177)
  g.bezierCurveTo(63, 126, 59, 58, 72, 0)
  g.closePath()
  g.clip()
  rect(variant ? '#0caaa9' : '#ed5547', -94, 0, 188, 180)
  disk('#ffe783', variant ? 28 : -25, 53, 44)
  for (let i = 0; i < 3; i++) {
    const y = 112 + i * 22
    poly(
      ['#fb9162', '#313767', '#100f29'][i],
      -95,
      190,
      -95,
      y - 36,
      -64,
      y - 61,
      -15,
      y,
      31,
      y - 51,
      58,
      y - 42,
      90,
      y - 65,
      90,
      190,
    )
  }
  for (let i = 0; i < 6; i++)
    poly(
      variant ? '#ffd96d' : '#4adaca',
      i * 32 - 112,
      151,
      i * 32 - 96,
      136,
      i * 32 - 80,
      151,
      i * 32 - 96,
      165,
    )
  for (let i = 0; i < 8; i++) rect('#0d203a22', -84 + i * 22, 0, 1, 175)
  rect(
    grad(-80, 0, 85, 0, '#301b39ba', '#3919423d', '#36173600', '#ffd5a04c', '#72344270'),
    -95,
    0,
    190,
    180,
  )
  rect('#331c30', -96, 0, 192, 5)
  rect('#25182b', -96, 171, 192, 6)
  g.restore()
}
function sky(id) {
  const c = surface(2200, 860)
  g = c.getContext('2d')
  const r = seed(id + 41)
  const colors = [
    ['#20183b', '#713363', '#e8535c', '#ff9857', '#ffcc69'],
    ['#0c163a', '#48256c', '#8f4ba3', '#ea7295', '#ffb765'],
    ['#35233b', '#b54e4f', '#fa7943', '#ffbb4c', '#fff5ab'],
  ][id]
  rect(vertical(0, 395, ...colors), 0, 0, 2200, 860)
  const sun = [978, 806, 1300][id]
  for (let i = 0; i < 270; i++) rect('#ffffff92', r() * 2200, r() * 172, 1 + r(), 1)
  halo(sun, 265, 494, 331, '#ffb354ba')
  halo(sun, 262, 204, 201, '#ffe166a3')
  disk(vertical(170, 336, '#fffed5', '#fff5a0', '#ffb667'), sun, 252, 77)
  // Layered highveld clouds with sunlit rims.
  for (let i = 0; i < 59; i++) {
    const x = r() * 2200,
      y = 92 + r() * 191,
      w = 65 + r() * 192,
      h = 1 + r() * 6
    poly(
      '#ffc69259',
      x,
      y,
      x + w * 0.22,
      y - h,
      x + w * 0.48,
      y - h * 1.6,
      x + w * 0.71,
      y - h,
      x + w,
      y - h * 1.4,
    )
    poly('#af435922', x, y, x + w * 0.2, y - h * 1.4, x + w * 0.52, y - h * 2, x + w, y - h * 1.4)
  }
  ridge(r, 304, 68, id === 1 ? '#b65589' : '#cf6258')
  ridge(r, 326, 51, id === 1 ? '#823c75' : '#9d494e')
  if (id === 1) union()
  if (id !== 1) {
    for (let x of [240, 955, 1690]) mineDump(x, 310, 504)
  }
  for (let layer = 0; layer < 2; layer++) {
    const ink = ['#873c53', '#43243c'][layer]
    for (let x = 0; x < 2200;) {
      const w = 14 + r() * 42
      const tall = id === 0 ? Math.max(0, Math.sin(x * 0.0092 + 2.42)) ** 2 * 114 : 0
      let y = 358 + layer * 18 - (tall + 48) * r()
      if (id === 0 && x > 1060 && x < 1440) y += 29
      rect(ink, x, y, w, 410 - y)
      rect('#fd996a44', x, y, w * 0.2, 410 - y)
      if (r() < 0.5) rect(ink, x + w * 0.5, y - 12, w * 0.4, 17)
      for (let j = y + 7; j < 399; j += 8)
        for (let k = x + 3; k < x + w - 4; k += 6)
          if (r() < 0.35) rect(r() < 0.4 ? '#ffe29aaf' : '#ffbf9166', k, j, 3, 3)
      x += w + 2 + r() * 9
    }
  }
  if (id === 0) {
    hillbrow(1190, 394, 1)
    ponte(1330, 244)
    rect('#291d35', 1489, 187, 78, 217)
    rect('#35233f', 1505, 180, 48, 15)
    for (let y = 189; y < 395; y += 6) rect('#da866658', 1491, y, 73, 3)
    for (let x = 1489; x < 1568; x += 13) rect('#372237', x, 188, 4, 209)
  }
  if (id === 2) {
    coolingTower(819, 201, 148, true)
    coolingTower(1020, 182, 165, false)
  }
  rect(vertical(316, 437, '#ffbd6e00', '#ff976757'), 0, 316, 2200, 120)
  for (let j = 0; j < 3; j++) {
    const ink = ['#412137', '#251c35', '#101329'][j]
    for (let x = -30; x < 2200;) {
      const w = 15 + r() * 65,
        y = 395 + j * 32 - r() * 37 + Math.sin(x / 168) * 17
      rect(ink, x, y, w, 860 - y)
      poly(ink, x - 6, y + 3, x + 14, y - 12, x + w - 13, y - 12, x + w + 5, y + 3)
      for (let u = x + 6; u < x + w - 8; u += 12)
        if (r() < 0.57) {
          rect('#ffc278', u, y + 6, 7, 4)
          halo(u, y + 8, 15, 10, '#f89c4159')
        }
      if (r() < 0.55) {
        const h = 23 + r() * 28
        rect(ink, x, y - h, 3, h)
        rect(ink, x - 7, y - h + 3, 16, 2)
        if (r() < 0.34) {
          disk('#ffffae', x, y - h, 2)
          halo(x, y - h, 23, 19, '#ffa24b8c')
        }
      }
      x += w + r() * 14
    }
  }
  // Low rooftops and lit streets beneath the elevated highway.
  for (let k = 0; k < 5; k++) {
    const y = 495 + k * 36
    for (let x = -18; x < 2200;) {
      const top = y - r() * 26,
        w = 18 + r() * 75
      rect(k % 2 ? '#10111f' : '#171528', x, top, w, 68)
      rect('#af594633', x, top, w, 2)
      for (let v = 0; v < 2; v++)
        for (let j = x + 7; j < x + w - 5; j += 15)
          if (r() < 0.35) rect(r() < 0.5 ? '#eb968967' : '#ffad5c87', j, top + 11 + v * 14, 7, 4)
      x += w + r() * 15
    }
  }
  rect(vertical(475, 810, '#16132900', '#0c0f1d'), 0, 475, 2200, 385)
  noise(2200, 860, 7)
  return c
}
let skies
function scenes() {
  skies ??= [sky(0), sky(1), sky(2)]
}
export function preview(canvas, id) {
  scenes()
  g = canvas.getContext('2d')
  g.drawImage(skies[id], [770, 704, 676][id], 74, 840, 393, 0, 0, 300, 140)
  poly('#171327', 63, 140, 145, 115, 155, 115, 237, 140)
  for (let side of [-1, 1])
    poly(
      side === 1 ? '#50ffff' : '#ffd270',
      150 + side * 9,
      115,
      150 + side * 70,
      140,
      150 + side * 80,
      140,
    )
}
export function clock(t) {
  const cs = Math.round(t * 100)
  return (
    String(Math.floor(cs / 6000)).padStart(2, '0') +
    ':' +
    ((cs % 6000) / 100).toFixed(2).padStart(5, '0')
  )
}
function jacaranda(variant) {
  const c = surface(520, 520)
  g = c.getContext('2d')
  const r = seed(30 + variant)
  const trunk = '#19112a'
  poly(trunk, 247, 520, 281, 520, 258, 330, 282, 240, 255, 290, 232, 157, 211, 168, 238, 336)
  const foliage =
    variant === 1
      ? ['#321e50', '#53287e', '#7e43b3', '#cb7ef0']
      : variant === 2
        ? ['#281a30', '#482139', '#73413a', '#ca6c49']
        : ['#241832', '#472149', '#713266', '#a94e89']
  for (let k = 0; k < 21; k++) {
    const a = (k / 21) * Math.PI,
      x = 260 + 183 * Math.cos(a),
      y = 252 - 135 * Math.sin(a) - 37 * r()
    poly(trunk, 246, 324, x, y, x + 11, y + 3, 249, 354)
    for (let j = 0; j < 17; j++) {
      const cx = x + 80 * r() - 40,
        cy = y + 64 * r() - 32,
        w = 10 + r() * 33
      disk(foliage[0], cx, cy, w, w * 0.76)
      disk(foliage[1], cx, cy - 12, w, w * 0.6)
      disk(foliage[2], cx - w * 0.2, cy - w * 0.64, w * 0.76, w * 0.44)
      for (let k = 0; k < 8; k++)
        disk(foliage[3], cx + (r() - 0.7) * w, cy - w * (0.8 + r() * 0.36), r() * 4)
    }
  }
  return c
}
function highwaySign(id, alt) {
  const c = surface(455, 196)
  g = c.getContext('2d')
  const [route, place] = [
    [
      ['M1', 'JOHANNESBURG'],
      ['M2', 'GERMISTON'],
    ],
    [
      ['N1', 'PRETORIA'],
      ['N4', 'TSHWANE'],
    ],
    [
      ['M70', 'SOWETO'],
      ['M68', 'DIEPKLOOF'],
    ],
  ][id][alt]
  rect('#111524', 0, 0, 455, 196)
  rect('#f9fffb', 3, 3, 449, 184)
  rect(alt ? '#076948' : '#15448c', 9, 9, 437, 172)
  text(route, 27, 74, 58, '#ffdb4e', 'left', 'bold', 'Space')
  text(place, 26, 147, place === 'JOHANNESBURG' ? 47 : 60, '#fff', 'left', '600')
  poly('#fff', 373, 109, 373, 63, 354, 78, 344, 67, 383, 31, 422, 67, 412, 78, 393, 63, 393, 109)
  return c
}
const surroundings = []
function roadside(i, x, y, f, side, curve, id) {
  const color = side === 1 ? '#57efff' : '#ffcd47'
  const { tree, signs } = surroundings[id]
  g.save()
  g.translate(x, y)
  g.scale((f * side) / 100, f / 100)
  if ((i + (side > 0 ? 1 : 0)) % (id === 1 ? 2 : 4) === 0) {
    g.drawImage(tree, -176, -810, 725, 725)
  }
  if (i % 3 === 1) {
    poly('#171522', 0, 0, 16, 0, 16, -655, -76, -734, -232, -734, -232, -716, -81, -716, 0, -646)
    rect('#ffecc9', -235, -719, 156, 12)
    halo(-152, -713, 172, 61, '#ffbe907a')
    rect(color, 0, -420, 10, 342)
    halo(1, -198, 24, 324, color + '55')
  } else if (Math.abs(curve) > 0.4 && curve * side < 0) {
    rect('#fff8df', 0, -265, 150, 193)
    poly('#df302b', 5, -171, 79, -252, 135, -252, 61, -171, 135, -92, 79, -92)
  } else {
    rect('#141528', 0, -190, 16, 190)
    rect(color, 0, -188, 17, 68)
  }
  if (side === -1 && i % 10 === 2) {
    rect('#141528', 112, -450, 19, 369)
    rect('#141528', 344, -450, 19, 369)
    g.scale(-1, 1)
    g.drawImage(signs[Math.floor(i / 10) % 2], -478, -524)
  }
  g.restore()
}
function arch(x, y, f, finish) {
  g.save()
  g.translate(x, y)
  g.scale(f / 100, f / 100)
  for (let s of [-1, 1]) {
    rect('#17142a', s * 820 - 35, -688, 70, 690)
    rect('#ffce38', s * 810, -563, 12, 550)
  }
  rect('#0a0d1b', -867, -730, 1734, 184)
  rect('#ffce38', -865, -553, 1730, 12)
  text(finish ? 'FINISH' : 'NEED FOR KASSIE', 0, -590, 147, '#fff', 'center')
  for (let i = -13; i < 14; i++)
    for (let k = 0; k < 3; k++) if ((k + i) % 2 === 0) rect('#fff', i * 60, k * 9, 60, 9)
  g.restore()
}
function rear(b, x, y, scale, lean, fire, brake) {
  // Only the coupé is painted here. Every other body, KSS units included, comes from vehicles.js.
  if (b.vehicle !== 2) return rearVehicle(g, b, x, y, scale, lean, fire, brake)
  const p = paints[b.paint],
    light = lights[b.glow]
  g.save()
  g.translate(x, y)
  g.scale(scale, scale)
  halo(0, -4, 198, 32, '#000000ee')
  if (b.glow) {
    halo(0, 10, 195, 46, light + 'ea')
    halo(0, 34, 116, 72, light + '4a')
    rect(light, -107, -9, 214, 7)
  }
  g.transform(1, lean * 0.029, -lean * 0.12, 1, 0, 0)
  for (let s of [-1, 1]) {
    rect('#050611', s * 100 - 18, -52, 36, 53)
    for (let j = 0; j < 4; j++) rect('#191921', s * 100 - 14 + j * 8, -29, 3, 27)
    rect('#080d19', s * 122 - 14, -105, 28, 10)
    rect(p, s * 123 - 11, -107, 22, 5)
  }
  poly(
    p,
    -124,
    -30,
    -122,
    -88,
    -96,
    -99,
    -71,
    -141,
    -41,
    -147,
    41,
    -147,
    71,
    -141,
    96,
    -99,
    122,
    -88,
    124,
    -30,
    104,
    -12,
    -104,
    -12,
  )
  poly(vertical(-143, -96, '#77385a', '#272041', '#0d1123'), -84, -99, -64, -138, 64, -138, 84, -99)
  for (let k = 0; k < 6; k++) rect('#f9bcda36', -64 - k * 3, -134 + k * 6, 128 + k * 6, 1)
  poly('#ffffff99', -119, -87, -90, -98, 90, -98, 119, -87, 88, -94, -88, -94)
  rect(vertical(-92, -14, '#0e091021', '#160c1c94', '#1a0c1e36'), -121, -88, 242, 66)
  if (b.graphics === 3) for (let x of [-21, 6]) rect('#121531', x, -146, 15, 8)
  if (b.graphics === 1)
    for (let s of [-1, 1])
      poly('#121526', s * 72, -47, s * 115, -44, s * 87, -39, s * 104, -38, s * 67, -31)
  if (b.wing) {
    let h = (b.wing === 2 || b.wing === 4) ? -117 : -94
    for (let x of [-76, 70]) rect('#090a15', x, h, 8, -86 - h)
    rect('#070913', -125, h, 250, 9)
    rect('#c5cde5', -125, h, 250, 1.5)
    if ((b.wing === 2 || b.wing === 4)) for (let x of [-128, 123]) rect('#121524', x, h - 4, 6, 19)
  }
  poly('#100b16', -122, -83, 122, -83, 117, -53, -117, -53)
  for (let s of [-1, 1]) {
    g.save()
    g.scale(s, 1)
    halo(76, -68, brake ? 89 : 62, brake ? 55 : 26, brake ? '#ff0000ff' : '#ff001664')
    rect('#ff133a', 36, -79, 77, 21)
    rect('#600627', 39, -75, 70, 13)
    rect('#ffe0ce', 37, -78, 75, 3)
    rect('#ff2e49', 37, -70, 75, 3)
    if (brake) rect('#ffb5a1', 37, -78, 75, 16)
    g.restore()
  }
  rect('#f7e3d1', -6, -69, 12, 3)
  poly('#0d101a', -122, -36, -69, -25, 69, -25, 122, -36, 112, -10, -112, -10)
  rect('#10101a', -32, -48, 64, 23)
  text(b.graphics === 2 ? 'CLUB 07' : 'GP 07', 0, -31, 18, 'white', 'center', '600')
  for (let s of [-1, 1]) {
    rect(['#98afbb', '#526072', '#c9a170'][b.finish], s * 81 - 13, -26, 26, 13)
    rect('#08060c', s * 81 - 10, -24, 20, 10)
    if (fire) {
      halo(s * 81, -7, 45, 53, '#0edbff')
      poly('#30c4ff', s * 81 - 12, -24, s * 81 + 11, -24, s * 84, 35 + Math.random() * 28)
      poly('#ebffff', s * 81 - 9, -24, s * 81 + 8, -24, s * 82, 23)
    }
  }
  g.restore()
}
export function draw(canvas, track, id, c, foe, b, other, elapsed, rtt, online, units = []) {
  scenes()
  surroundings[id] ??= { tree: jacaranda(id), signs: [highwaySign(id, 0), highwaySign(id, 1)] }
  g = canvas.getContext('2d')
  const curve = bend(track, c.z),
    cam = c.x * 0.82
  const h = 371 + (c.fire ? 8 : 0)
  g.drawImage(skies[id], -380 - curve * 178 - c.x * 7, h - 400)

  const road = []
  // Integrate curvature in world space, projecting each cross-section from a trailing camera.
  let offset = 0,
    angle = 0
  for (let d = 6; d <= 470; d += 2) {
    const z = c.z + d - 10,
      f = 940 / d
    road.push({ z, f, x: 720 + (offset - cam) * f, y: h + 3.45 * f })
    angle += 0.0064 * bend(track, z)
    offset += 2 * angle
  }
  function strip(a, b, l, r, color) {
    poly(color, a.x + a.f * l, a.y, a.x + a.f * r, a.y, b.x + b.f * r, b.y + 1, b.x + b.f * l, b.y + 1)
  }
  const asphalt = vertical(h, 810, '#724959', '#3e313b', '#1f1f2c', '#181928')
  // Merge subpixel strips at distance to avoid thousands of redundant fills.
  for (let i = road.length - 1; i > 0;) {
    const a = road[i]
    i -= i > 100 ? 4 : i > 51 ? 2 : 1
    const b = road[i]
    strip(a, b, -8, 8, asphalt)
    for (let s of [-1, 1]) {
      const color = s === 1 ? '#54eeff' : '#ffc32f'
      strip(a, b, 8 * s, 10 * s, '#111024')
      strip(a, b, 7.7 * s, 8 * s, color)
      strip(a, b, 7.35 * s, 7.48 * s, s === -1 ? '#ffce38' : '#fff8ec')
      strip(a, b, 6.7 * s, 7.7 * s, color + '25')
      strip(a, b, 5.6 * s, 6.7 * s, color + '10')
      const raised = (a, bottom, top) => [
        a.x + 8 * s * a.f,
        a.y - bottom * a.f,
        a.x + 8 * s * a.f,
        a.y - top * a.f,
      ]
      const wall = (lo, hi, col) => poly(col, ...raised(a, lo, hi), ...raised(b, hi, lo))
      wall(0, 1, '#141526')
      wall(0.72, 1, Math.floor(a.z / 6) % 2 ? color : '#393453')
      wall(0.06, 0.14, color)
    }
  }
  function at(z) {
    let d = z - c.z + 10,
      u = clamp((d - 6) / 2, 0, road.length - 2),
      i = Math.floor(u),
      f = 940 / d
    return { x: road[i].x + (road[i + 1].x - road[i].x) * (u - i), y: h + 3.45 * f, f }
  }
  for (let i = Math.floor((c.z + 430) / 12); i >= Math.floor(c.z / 12) - 1; i--) {
    if (i * 12 - c.z + 10 < 4) continue
    const a = at(i * 12 + 4.6),
      b = at(i * 12)
    for (let s of [-1, 1]) {
      strip(a, b, s * 2.6, s * 2.72, '#f1e4ffb5')
      strip(a, b, s * 7.02, s * 7.24, '#fff9')
    }
  }
  for (let i = Math.floor((c.z + 390) / 16); i * 16 > c.z - 6; i--) {
    let z = i * 16
    const { x, y, f } = at(z)
    for (let s of [-1, 1]) roadside(i, x + 8.25 * s * f, y, f, s, bend(track, z), id)
  }
  for (let z of [0, track.length])
    if (z > c.z - 5 && z < c.z + 400) {
      let { x, y, f } = at(z)
      arch(x, y, f, z > 0)
    }
  if (c.fire || c.hit) {
    const r = seed(Math.floor(c.z) * 11)
    for (let i = 0; i < 42; i++) {
      let x = r() * 1700 - 110,
        y = h + r() * 500
      if (Math.abs(x - 720) > 360)
        poly(
          c.hit ? '#ff9d49be' : '#80ecff77',
          x,
          y,
          x + 2,
          y,
          x + (x - 720) * 0.26,
          y + (y - h) * 0.26,
        )
    }
  }
  const diff = foe.z - c.z,
    flash = Math.floor(performance.now() / 180) % 2
  function rival() {
    const { x, y, f } = at(foe.z),
      xx = x + foe.x * f
    rear(other, xx, y, f / 91, 0, foe.fire, false)
    text(
      online ? 'PEER' : 'RIVAL',
      xx,
      y - f * (other.vehicle === 0 ? 2.65 : 1.8) - 9,
      19,
      '#fff',
      'center',
      'bold',
      'Space',
    )
  }
  function unit(u) {
    const { x, y, f } = at(u.z),
      xx = x + u.x * f
    rear(factory[u.vehicle], xx, y, f / 91, 0, false, u.v < c.v - 8)
    text('KSS', xx, y - f * 2.75 - 9, 19, flash ? '#7fd4ff' : '#ff7a8c', 'center', 'bold', 'Space')
  }
  // Everything else on the road, far to near. Cars level with or behind the player go over them.
  const traffic = units
    .filter((u) => u.mode !== 'off' && u.z - c.z > -3 && u.z - c.z < 300)
    .map((u) => ({ z: u.z, show: () => unit(u) }))
  if (!(diff < -3 || diff > 280 || (foe.done && diff < 2))) traffic.push({ z: foe.z, show: rival })
  traffic.sort((a, b) => b.z - a.z)
  for (const t of traffic) if (t.z >= c.z) t.show()
  rear(b, 720 + (c.x - cam) * 94, h + 324, c.fire ? 0.96 : 1.07, c.steer, c.fire, c.brake)
  for (const t of traffic) if (t.z < c.z) t.show()
  // Blue and red wash from units that are close behind, where the camera can't see them.
  let tail = Infinity
  for (const u of units) if (u.mode === 'block' && u.z < c.z) tail = Math.min(tail, c.z - u.z)
  if (tail < 90 && !c.done) {
    const glow = Math.round(clamp(1 - tail / 90, 0.25, 1) * 150)
      .toString(16)
      .padStart(2, '0')
    halo(flash ? 0 : 1440, 810, 520, 330, (flash ? '#1e7bff' : '#ff2a3c') + glow)
    halo(flash ? 1440 : 0, 810, 300, 190, (flash ? '#ff2a3c' : '#1e7bff') + glow)
  }
  rect(vertical(0, 170, '#050916f5', '#06071800'), 0, 0, 1440, 170)
  rect(vertical(654, 810, '#03071600', '#020512c9'), 0, 654, 1440, 156)
  halo(115, 745, 287, 125, '#030617dd')
  halo(1340, 743, 260, 128, '#030617e6')
  const gold = '#ffce38',
    label = (s, x, y, a = 'left', col = '#e3eafa') => text(s, x, y, 17, col, a, 'bold', 'Space')
  label(track.name.toUpperCase(), 44, 47)
  text(c.z >= foe.z ? '1ST' : '2ND', 44, 112, 68, gold)
  text('/ 2', 163, 111, 36)
  label(
    online ? 'PEER   •   ' + rtt + ' ms' : units.length ? 'SOLO   /   POLICE HEAT' : 'SOLO   /   SPRINT',
    1395,
    47,
    'right',
  )
  text(clock(c.time), 1395, 106, 55, 'white', 'right')
  label(Math.floor(c.z) + '  /  ' + track.length + ' m', 720, 48, 'center')
  rect('#ffffff45', 483, 69, 474, 6)
  rect(gold, 483, 69, (474 * c.z) / track.length, 6)
  for (const u of units)
    if (u.mode !== 'off') rect(flash ? '#58b8ff' : '#ff5266', 481 + (474 * u.z) / track.length, 66, 4, 12)
  rect('#ff508a', 480 + (474 * foe.z) / track.length, 63, 6, 18)
  rect('white', 480 + (474 * c.z) / track.length, 63, 6, 18)
  if (units.length) {
    // Units still on the road, and how close the driver is to being pulled over.
    const live = units.filter((u) => u.mode === 'block').length
    label('KSS HEAT', 44, 158, 'left', live ? (flash ? '#7fd4ff' : '#ff7a8c') : '#e3eafa')
    for (let i = 0; i < units.length; i++)
      rect(units[i].mode === 'block' ? (i % 2 === flash ? '#2f8dff' : '#ff3b4f') : units[i].mode === 'off' ? '#3b4658' : '#7c8799', 150 + i * 17, 144, 12, 15)
    rect('#ffffff38', 44, 170, 240, 6)
    rect(c.heat > 0.6 ? '#ff3b4f' : gold, 44, 170, 240 * (c.heat ?? 0), 6)
    if (tail < 90 && !c.done) label('KSS BEHIND   •   ' + Math.round(tail) + ' m', 720, 716, 'center', '#cfe6ff')
  }
  text(Math.round(c.v * 3.6), 1315, 754, 98, 'white', 'right')
  label('KM/H', 1330, 750, 'left', gold)
  label('BOOST    /    SHIFT', 48, 713)
  for (let i = 0; i < 16; i++)
    poly(
      i < c.tank * 16 ? '#46eeff' : '#566072',
      44 + i * 17,
      753,
      52 + i * 17,
      730,
      66 + i * 17,
      730,
      58 + i * 17,
      753,
    )
  if (elapsed < 0.85 || c.done) {
    g.shadowBlur = 28
    g.shadowColor = '#13101e'
    text(
      c.done ? 'FINISHED' : elapsed < 0 ? String(Math.min(3, Math.ceil(-elapsed))) : 'GO!',
      720,
      324,
      135,
      gold,
      'center',
    )
    g.shadowBlur = 0
    label(
      c.done
        ? 'Waiting for rival   /   Esc to leave'
        : 'W  Accelerate     S  Brake     A D  Steer     Shift  Boost',
      720,
      765,
      'center',
    )
  } else if (c.hit) text('BARRIER', 720, 229, 48, '#ffbd7a', 'center')
  else if (c.bump) text('CONTACT', 720, 229, 48, '#9fd2ff', 'center')
  else {
    const turn = bend(track, c.z + Math.max(43, c.v * 1.1))
    if (Math.abs(turn) > 0.48) text(turn > 0 ? '› › ›' : '‹ ‹ ‹', 720, 177, 72, gold, 'center')
  }
}
