// Icons for the things in inventory.js, drawn as vectors on a 2D canvas. Original drawings: plain
// shapes, no brand, no lettering but a question mark on the parcel.
//
//   import { drawItem, itemIcon } from './itemicons.js'
//   drawItem(ctx, 'kota', x, y, size)        draws in the square at (x, y), size pixels on a side
//   itemIcon('kota', 64)                     a data: URL of a size × size PNG (cached)
import { ORDER } from './inventory.js'

const TAU = Math.PI * 2
function round(g, x, y, w, h, r) {
  g.beginPath()
  g.moveTo(x + r, y)
  g.arcTo(x + w, y, x + w, y + h, r)
  g.arcTo(x + w, y + h, x, y + h, r)
  g.arcTo(x, y + h, x, y, r)
  g.arcTo(x, y, x + w, y, r)
  g.closePath()
}
const fill = (g, c) => { g.fillStyle = c; g.fill() }
const line = (g, c, w) => { g.strokeStyle = c; g.lineWidth = w; g.stroke() }
function disc(g, x, y, r, c) {
  g.beginPath()
  g.arc(x, y, r, 0, TAU)
  fill(g, c)
}

// Each draws in a 100 × 100 box.
const ICONS = {
  dagga(g) {
    // A small zip bag, buds inside.
    round(g, 22, 18, 56, 66, 6)
    fill(g, 'rgba(225,240,235,0.55)')
    line(g, '#dfe9e4', 3)
    g.fillStyle = '#4f7c2c'
    for (const [x, y, r] of [[40, 58, 11], [58, 62, 12], [49, 46, 10], [63, 47, 8], [36, 72, 8], [55, 75, 9]]) disc(g, x, y, r, '#5d8f33')
    for (const [x, y] of [[44, 55], [61, 59], [51, 44], [57, 72]]) disc(g, x, y, 3, '#9bc25a')
    g.fillRect(22, 26, 56, 4)
    g.fillStyle = '#c8392b'
    g.fillRect(22, 26, 56, 3)
  },
  shrooms(g) {
    // A tub, two caps over the rim.
    round(g, 24, 50, 52, 36, 5)
    fill(g, '#e9e4da')
    line(g, '#a59d8f', 2.5)
    for (const [x, y, r, c] of [[40, 48, 16, '#b0703a'], [62, 44, 13, '#c4864b']]) {
      g.fillStyle = '#efe6d4'
      g.fillRect(x - 4, y, 8, 14)
      g.beginPath()
      g.ellipse(x, y, r, r * 0.62, 0, Math.PI, TAU)
      g.closePath()
      fill(g, c)
      disc(g, x - r * 0.35, y - r * 0.3, 2.5, '#f3dcb8')
      disc(g, x + r * 0.3, y - r * 0.38, 2, '#f3dcb8')
    }
  },
  kota(g) {
    // A quarter loaf, chips and a slice of polony out of the top.
    g.fillStyle = '#f2c24f'
    for (let i = 0; i < 7; i++) {
      g.save()
      g.translate(30 + i * 7, 34)
      g.rotate((i - 3) * 0.12)
      g.fillRect(-2.5, -16, 5, 22)
      g.restore()
    }
    g.beginPath()
    g.ellipse(50, 38, 25, 6, 0, 0, TAU)
    fill(g, '#d8556a')
    round(g, 20, 38, 60, 44, 10)
    fill(g, '#c98a43')
    round(g, 20, 38, 60, 10, 5)
    fill(g, '#e7b46e')
  },
  cooldrink(g) {
    // A bottle with drops of cold on it.
    g.beginPath()
    g.moveTo(43, 12); g.lineTo(57, 12); g.lineTo(57, 26); g.quadraticCurveTo(70, 34, 70, 46)
    g.lineTo(70, 86); g.quadraticCurveTo(70, 90, 66, 90); g.lineTo(34, 90); g.quadraticCurveTo(30, 90, 30, 86)
    g.lineTo(30, 46); g.quadraticCurveTo(30, 34, 43, 26); g.closePath()
    fill(g, '#e0582c')
    g.fillStyle = '#2b2b2b'
    g.fillRect(42, 8, 16, 7)
    g.fillStyle = '#f7f0e3'
    g.fillRect(30, 54, 40, 16)
    for (const [x, y] of [[36, 44], [62, 78], [38, 82], [64, 48]]) disc(g, x, y, 2.2, 'rgba(255,255,255,0.75)')
  },
  tape(g) {
    // A roll of grey tape and a cable tie.
    disc(g, 46, 50, 30, '#9aa1a6')
    disc(g, 46, 50, 16, '#3a3f44')
    disc(g, 46, 50, 12, '#d8c7a1')
    g.beginPath()
    g.moveTo(70, 66); g.quadraticCurveTo(90, 76, 84, 92)
    line(g, '#1f1f1f', 4)
    g.fillStyle = '#1f1f1f'
    g.fillRect(64, 60, 9, 9)
  },
  nitro(g) {
    // A blue bottle with its valve.
    round(g, 32, 26, 36, 64, 14)
    fill(g, '#2f6fd1')
    g.fillStyle = '#c4ccd4'
    g.fillRect(44, 12, 12, 16)
    g.fillRect(36, 14, 28, 5)
    g.fillStyle = '#ffffff'
    g.fillRect(32, 48, 36, 12)
    g.fillStyle = '#2f6fd1'
    g.beginPath(); g.moveTo(44, 50); g.lineTo(56, 50); g.lineTo(50, 58); g.closePath(); g.fill()
  },
  plates(g) {
    // Two plates, one behind the other, no letters.
    for (const [x, y, c] of [[16, 26, '#f2f2ec'], [24, 44, '#f4c430']]) {
      round(g, x, y, 62, 28, 4)
      fill(g, c)
      line(g, '#1d1d1d', 2.5)
      g.fillStyle = '#1d1d1d'
      for (let i = 0; i < 6; i++) g.fillRect(x + 8 + i * 8.5, y + 8, 5, 12)
    }
  },
  burner(g) {
    // A small phone with buttons.
    round(g, 32, 12, 36, 78, 7)
    fill(g, '#2b2f36')
    round(g, 37, 20, 26, 22, 3)
    fill(g, '#7fd1a4')
    g.fillStyle = '#9aa3ad'
    for (let r = 0; r < 4; r++) for (let c = 0; c < 3; c++) g.fillRect(38 + c * 9, 50 + r * 9, 6, 5)
  },
  spikes(g) {
    // A folded strip with its spikes.
    round(g, 10, 58, 80, 14, 4)
    fill(g, '#ffcf3f')
    g.fillStyle = '#1d1d1d'
    for (let i = 0; i < 8; i++) g.fillRect(14 + i * 10, 58, 5, 14)
    g.fillStyle = '#c9d1d8'
    for (let i = 0; i < 9; i++) {
      g.beginPath(); g.moveTo(12 + i * 9.5, 58); g.lineTo(16 + i * 9.5, 40); g.lineTo(20 + i * 9.5, 58); g.closePath(); g.fill()
    }
  },
  bale(g) {
    // A wrapped bale with straps.
    round(g, 14, 28, 72, 48, 8)
    fill(g, '#7c8b3a')
    g.fillStyle = '#c8a86a'
    g.fillRect(14, 44, 72, 7)
    g.fillRect(34, 28, 7, 48)
    g.fillRect(60, 28, 7, 48)
    g.fillStyle = 'rgba(255,255,255,0.18)'
    g.fillRect(18, 31, 64, 6)
  },
  crate(g) {
    // A slatted wooden crate.
    g.fillStyle = '#b5834b'
    g.fillRect(16, 28, 68, 52)
    g.fillStyle = '#8a5e31'
    for (const y of [28, 44, 60, 76]) g.fillRect(16, y, 68, 4)
    g.fillRect(16, 28, 6, 52)
    g.fillRect(78, 28, 6, 52)
    g.beginPath(); g.moveTo(22, 32); g.lineTo(78, 76)
    line(g, '#8a5e31', 5)
  },
  sweetbox(g) {
    // A bright box with lollipops on top.
    for (const [x, c] of [[34, '#ff5fa2'], [50, '#53c7f0'], [66, '#ffd23f']]) {
      g.fillStyle = '#f5f5f5'
      g.fillRect(x - 1.5, 22, 3, 22)
      disc(g, x, 20, 9, c)
      g.beginPath(); g.arc(x, 20, 5, 0, 4); line(g, 'rgba(255,255,255,0.8)', 2)
    }
    round(g, 18, 42, 64, 42, 4)
    fill(g, '#ff7b2e')
    g.fillStyle = '#ffe6a8'
    g.fillRect(18, 56, 64, 12)
    for (let i = 0; i < 5; i++) disc(g, 26 + i * 12, 62, 3.5, ['#ff5fa2', '#53c7f0', '#7cd35a', '#ffd23f', '#a874ff'][i])
  },
  smokes(g) {
    // A plain carton.
    round(g, 14, 30, 72, 42, 3)
    fill(g, '#ecebe6')
    g.fillStyle = '#7a1f24'
    g.fillRect(14, 30, 72, 12)
    g.fillStyle = '#c9c7bf'
    g.fillRect(14, 64, 72, 8)
    g.strokeStyle = '#bdbab0'
    g.lineWidth = 1.5
    for (let i = 1; i < 5; i++) { g.beginPath(); g.moveTo(14 + i * 14.4, 42); g.lineTo(14 + i * 14.4, 64); g.stroke() }
  },
  cable(g) {
    // A coil of stripped copper.
    for (let i = 0; i < 4; i++) {
      g.beginPath()
      g.ellipse(50, 52, 34 - i * 6, 24 - i * 4, -0.2, 0, TAU)
      line(g, i % 2 ? '#c46b2d' : '#e08a45', 5)
    }
    g.beginPath(); g.moveTo(80, 44); g.quadraticCurveTo(92, 30, 86, 18)
    line(g, '#e08a45', 5)
  },
  parcel(g) {
    // A taped brown parcel and a question mark.
    round(g, 18, 26, 64, 54, 4)
    fill(g, '#b88a57')
    g.fillStyle = '#d9c49a'
    g.fillRect(18, 48, 64, 10)
    g.fillRect(45, 26, 10, 54)
    g.fillStyle = '#2b2b2b'
    g.font = 'bold 34px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('?', 50, 54)
  },
}
export const DRAWN = Object.keys(ICONS)

export function drawItem(ctx, id, x, y, size) {
  const draw = ICONS[id]
  if (!draw) return false
  ctx.save()
  ctx.translate(x, y)
  ctx.scale(size / 100, size / 100)
  draw(ctx)
  ctx.restore()
  return true
}

const cache = new Map()
export function itemIcon(id, size = 64) {
  const k = id + ':' + size
  if (cache.has(k)) return cache.get(k)
  if (typeof document === 'undefined') return ''
  const c = document.createElement('canvas')
  c.width = c.height = size
  drawItem(c.getContext('2d'), id, 0, 0, size)
  const url = c.toDataURL('image/png')
  cache.set(k, url)
  return url
}
// Every item has an icon (tests check this against inventory.js ORDER).
export const MISSING = ORDER.filter((id) => !ICONS[id])
