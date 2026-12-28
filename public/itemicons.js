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
  umqombothi(g) {
    // A tall carton with a gable top and a clay-pot mark.
    g.fillStyle = '#c96a2c'
    g.fillRect(30, 34, 40, 52)
    g.beginPath()
    g.moveTo(30, 34); g.lineTo(38, 18); g.lineTo(62, 18); g.lineTo(70, 34)
    g.closePath()
    fill(g, '#e08a45')
    g.fillStyle = '#f7e6c8'
    g.fillRect(38, 12, 24, 7)
    disc(g, 50, 61, 14, '#f7e6c8')
    disc(g, 50, 63, 9, '#6b3a1c')
    g.fillStyle = '#6b3a1c'
    g.fillRect(43, 50, 14, 5)
  },
  muffin(g) {
    g.beginPath()
    g.moveTo(28, 52); g.lineTo(72, 52); g.lineTo(65, 86); g.lineTo(35, 86)
    g.closePath()
    fill(g, '#e7c9a0')
    g.strokeStyle = '#b98f5e'
    for (const x of [40, 50, 60]) { g.beginPath(); g.moveTo(x, 54); g.lineTo(x, 84); line(g, '#b98f5e', 2) }
    for (const [x, y, r] of [[36, 46, 13], [50, 38, 17], [64, 46, 13]]) disc(g, x, y, r, '#8a5a2e')
    for (const [x, y] of [[42, 36], [55, 31], [61, 45], [35, 47], [50, 45]]) disc(g, x, y, 2.6, '#7fae45')
  },
  bunny(g) {
    // A hollowed half loaf, curry to the brim, its plug leaning on it.
    round(g, 22, 40, 50, 44, 6)
    fill(g, '#d99a4e')
    line(g, '#a86c2c', 3)
    g.beginPath()
    g.ellipse(47, 42, 21, 8, 0, 0, TAU)
    fill(g, '#b5431b')
    for (const [x, y] of [[38, 41], [48, 39], [57, 43]]) disc(g, x, y, 4, '#e0b050')
    round(g, 64, 58, 20, 26, 4)
    fill(g, '#f0d6a6')
    line(g, '#a86c2c', 2.5)
  },
  gemmer(g) {
    round(g, 34, 36, 32, 50, 8)
    fill(g, '#d9a441')
    line(g, '#9b6d1f', 2.5)
    g.fillStyle = '#d9a441'
    g.fillRect(43, 18, 14, 20)
    g.fillStyle = '#3f8f4f'
    g.fillRect(41, 12, 18, 9)
    for (const [x, y] of [[42, 50], [55, 47], [50, 60], [58, 68], [43, 72]]) disc(g, x, y, 3, '#5a3310')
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
  quart(g) {
    // A tall brown quart bottle with a gold label and a crown cap, beaded with cold.
    g.beginPath()
    g.moveTo(45, 8); g.lineTo(55, 8); g.lineTo(55, 26); g.quadraticCurveTo(68, 34, 68, 46)
    g.lineTo(68, 88); g.quadraticCurveTo(68, 92, 64, 92); g.lineTo(36, 92); g.quadraticCurveTo(32, 92, 32, 88)
    g.lineTo(32, 46); g.quadraticCurveTo(32, 34, 45, 26); g.closePath()
    fill(g, '#5a3410')
    g.fillStyle = '#c9a23a'
    g.fillRect(43, 5, 14, 6)
    g.fillRect(32, 56, 36, 20)
    g.fillStyle = '#8c1d18'
    g.fillRect(32, 62, 36, 6)
    for (const [x, y] of [[38, 44], [62, 82], [40, 84], [63, 50]]) disc(g, x, y, 2.2, 'rgba(255,255,255,0.7)')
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
  brick(g) {
    // A brick wrapped in tan tape, two bands of clear tape round it, and an embossed diamond stamp.
    round(g, 12, 30, 76, 44, 5)
    fill(g, '#c9a56b')
    g.fillStyle = 'rgba(90,60,25,0.35)'
    g.fillRect(12, 64, 76, 10)
    g.fillStyle = 'rgba(255,255,255,0.32)'
    g.fillRect(27, 30, 8, 44)
    g.fillRect(65, 30, 8, 44)
    g.fillStyle = 'rgba(255,255,255,0.2)'
    g.fillRect(16, 33, 68, 5)
    g.beginPath(); g.moveTo(50, 40); g.lineTo(58, 51); g.lineTo(50, 62); g.lineTo(42, 51); g.closePath()
    line(g, '#7a5426', 3)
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
  vetkoek(g) {
    // A round golden vetkoek split open, mince inside.
    g.beginPath()
    g.ellipse(50, 60, 34, 20, 0, 0, TAU)
    fill(g, '#c7893f')
    g.beginPath()
    g.ellipse(50, 52, 30, 10, 0, 0, TAU)
    fill(g, '#7a3b22')
    for (const [x, y] of [[38, 51], [50, 49], [61, 53], [45, 55], [56, 56]]) disc(g, x, y, 3, '#9c4f2c')
    g.beginPath()
    g.ellipse(50, 42, 33, 16, 0, Math.PI, TAU)
    fill(g, '#e0a552')
    g.beginPath()
    g.ellipse(44, 34, 10, 3, -0.2, 0, TAU)
    fill(g, 'rgba(255,240,200,0.5)')
  },
  hoodie(g) {
    // A dark hoodie with a cap on top.
    g.beginPath()
    g.moveTo(22, 86); g.lineTo(26, 44); g.quadraticCurveTo(50, 28, 74, 44); g.lineTo(78, 86); g.closePath()
    fill(g, '#2d3440')
    g.beginPath()
    g.moveTo(38, 44); g.quadraticCurveTo(50, 66, 62, 44); g.closePath()
    fill(g, '#1b2028')
    g.fillStyle = '#9aa4b2'
    g.fillRect(44, 50, 2, 16); g.fillRect(54, 50, 2, 16)
    g.beginPath()
    g.ellipse(50, 30, 20, 12, 0, Math.PI, TAU)
    fill(g, '#c23b3b')
    g.fillStyle = '#9e2c2c'
    g.fillRect(48, 28, 28, 5)
  },
  spare(g) {
    // A tyre on a steel rim.
    disc(g, 50, 52, 36, '#222428')
    disc(g, 50, 52, 22, '#9aa1a8')
    disc(g, 50, 52, 8, '#5d646b')
    g.fillStyle = '#3a3e44'
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU
      disc(g, 50 + Math.cos(a) * 14, 52 + Math.sin(a) * 14, 2.5, '#3a3e44')
    }
    g.strokeStyle = '#33363b'
    g.lineWidth = 3
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU
      g.beginPath()
      g.moveTo(50 + Math.cos(a) * 30, 52 + Math.sin(a) * 30)
      g.lineTo(50 + Math.cos(a) * 35, 52 + Math.sin(a) * 35)
      g.stroke()
    }
  },
  jerry(g) {
    // A red can with a cross pressed into it and a short spout.
    g.fillStyle = '#23262d'
    g.fillRect(28, 14, 14, 12)
    g.lineWidth = 6
    g.strokeStyle = '#8f1f16'
    g.strokeRect(46, 16, 24, 14)
    round(g, 22, 26, 56, 60, 8)
    fill(g, '#c8392b')
    line(g, '#7d1a12', 3)
    g.beginPath()
    g.moveTo(32, 38); g.lineTo(68, 76)
    g.moveTo(68, 38); g.lineTo(32, 76)
    line(g, '#9c281d', 5)
  },
  slimjim(g) {
    // A long flat bar with a hook, and a screwdriver across it.
    g.save()
    g.translate(50, 50)
    g.rotate(-0.6)
    g.fillStyle = '#b7bcc2'
    g.fillRect(-36, -4, 66, 8)
    g.beginPath()
    g.moveTo(30, -4); g.lineTo(38, -12); g.lineTo(42, -8); g.lineTo(34, 4); g.closePath()
    fill(g, '#b7bcc2')
    g.restore()
    g.save()
    g.translate(50, 54)
    g.rotate(0.7)
    round(g, -34, -6, 26, 12, 5)
    fill(g, '#e2b33a')
    g.fillStyle = '#8a9096'
    g.fillRect(-8, -2.5, 40, 5)
    g.restore()
  },
  jammer(g) {
    // A black box with four short aerials and a red light.
    round(g, 22, 44, 56, 38, 6)
    fill(g, '#1f2226')
    g.strokeStyle = '#4b5056'
    g.lineWidth = 4
    for (const x of [30, 43, 57, 70]) {
      g.beginPath(); g.moveTo(x, 44); g.lineTo(x + (x - 50) * 0.25, 18); g.stroke()
    }
    disc(g, 34, 63, 5, '#ff3b3b')
    g.fillStyle = '#5a6068'
    g.fillRect(46, 58, 24, 4); g.fillRect(46, 66, 24, 4)
  },
  oranges(g) {
    // A net bag, five oranges showing through, knotted at the top.
    for (const [x, y] of [[36, 46], [58, 42], [30, 66], [52, 66], [70, 62]]) { disc(g, x, y, 13, '#f08a1c'); disc(g, x - 4, y - 5, 3, '#ffc873') }
    g.strokeStyle = 'rgba(200,40,40,0.65)'
    g.lineWidth = 2
    for (let i = 0; i < 6; i++) {
      g.beginPath(); g.moveTo(18 + i * 13, 34); g.lineTo(30 + i * 13, 82); g.stroke()
      g.beginPath(); g.moveTo(30 + i * 11, 34); g.lineTo(16 + i * 11, 82); g.stroke()
    }
    g.beginPath(); g.moveTo(24, 34); g.quadraticCurveTo(50, 22, 78, 34)
    line(g, '#c8392b', 4)
    round(g, 44, 12, 12, 16, 4)
    fill(g, '#c8392b')
  },
  peanuts(g) {
    // A twist of newspaper, nuts heaped over the rim.
    g.beginPath(); g.moveTo(24, 40); g.lineTo(76, 40); g.lineTo(52, 90); g.closePath()
    fill(g, '#e8e2d2')
    g.strokeStyle = '#9a9484'; g.lineWidth = 2
    for (const [x0, y, x1] of [[32, 50, 66], [36, 59, 62], [41, 68, 58]]) { g.beginPath(); g.moveTo(x0, y); g.lineTo(x1, y); g.stroke() }
    for (const [x, y, a] of [[34, 36, 0.4], [48, 30, -0.5], [62, 34, 0.7], [44, 40, 1.2], [58, 41, -0.2], [70, 40, 0.5]]) {
      g.save(); g.translate(x, y); g.rotate(a)
      disc(g, -4.5, 0, 6, '#c08a4a'); disc(g, 4.5, 0, 6, '#c08a4a')
      g.fillStyle = '#a5723a'; g.fillRect(-1, -4, 2, 8)
      g.restore()
    }
  },
  dossier(g) {
    // A buff folder with a red seal and a ribbon, papers sticking out.
    g.save(); g.translate(50, 52); g.rotate(-0.08)
    g.fillStyle = '#f4f1e8'; g.fillRect(-26, -36, 54, 66)
    round(g, -32, -28, 64, 62, 4)
    fill(g, '#c9a15e')
    round(g, -32, -36, 26, 12, 4)
    fill(g, '#c9a15e')
    g.strokeStyle = '#8e6c36'; g.lineWidth = 2; g.strokeRect(-24, -16, 48, 2)
    g.fillStyle = '#8f1d22'; g.fillRect(-3, 6, 6, 26)
    disc(g, 0, 6, 11, '#b3262c')
    disc(g, 0, 6, 6, '#8f1d22')
    g.restore()
  },
  pistol(g) {
    // A plain dark pistol side on: slide, frame, trigger guard and grip, no maker's marks.
    g.fillStyle = '#2b2f35'
    round(g, 16, 30, 64, 16, 3)
    g.fill()
    g.fillStyle = '#3a3f46'
    g.fillRect(20, 33, 56, 4)
    g.fillStyle = '#23262b'
    g.beginPath()
    g.moveTo(46, 46); g.lineTo(78, 46); g.lineTo(80, 50); g.lineTo(70, 84); g.lineTo(56, 84); g.lineTo(60, 56); g.lineTo(46, 56)
    g.closePath(); g.fill()
    g.strokeStyle = '#23262b'; g.lineWidth = 4
    g.beginPath(); g.moveTo(58, 56); g.quadraticCurveTo(46, 58, 47, 66); g.lineTo(58, 64); g.stroke()
    g.fillStyle = '#4a5059'
    for (const y of [62, 68, 74]) g.fillRect(60, y, 14, 2)
  },
  rounds(g) {
    // A small card box, its lid open on rows of brass.
    round(g, 18, 40, 64, 42, 4)
    fill(g, '#5c4a32')
    g.fillStyle = '#3d3122'
    g.fillRect(18, 40, 64, 8)
    for (let i = 0; i < 6; i++) {
      const x = 24 + i * 9.5
      g.fillStyle = '#c9a24a'; g.fillRect(x, 26, 7, 16)
      g.fillStyle = '#8f7a5a'; g.beginPath(); g.arc(x + 3.5, 26, 3.5, Math.PI, 0); g.fill()
    }
    g.fillStyle = '#e9dcc0'
    g.fillRect(30, 58, 40, 12)
  },
  bluelight(g) {
    // A dash light: a blue dome on a black base, with its glow.
    disc(g, 50, 48, 34, 'rgba(70,140,255,0.18)')
    round(g, 24, 62, 52, 14, 4)
    fill(g, '#1b1d21')
    g.beginPath()
    g.ellipse(50, 62, 22, 26, 0, Math.PI, TAU)
    fill(g, '#2f6bff')
    g.beginPath()
    g.ellipse(43, 50, 6, 10, -0.3, 0, TAU)
    fill(g, 'rgba(220,235,255,0.7)')
  },
  phones(g) {
    // Three phones fanned out.
    for (const [a, c] of [[-0.35, '#2b2e33'], [0, '#3a3f46'], [0.35, '#24272b']]) {
      g.save()
      g.translate(50, 60)
      g.rotate(a)
      round(g, -13, -40, 26, 48, 5)
      fill(g, c)
      round(g, -10, -36, 20, 38, 3)
      fill(g, '#5b8cc9')
      g.restore()
    }
  },
  cats(g) {
    // A catalytic converter: a steel body with a pipe at each end, cut off clean.
    g.fillStyle = '#8d939a'
    g.fillRect(10, 46, 18, 10)
    g.fillRect(72, 46, 18, 10)
    round(g, 26, 34, 48, 34, 14)
    fill(g, '#a9b0b7')
    g.strokeStyle = '#7c838a'
    g.lineWidth = 2
    for (const x of [38, 50, 62]) { g.beginPath(); g.moveTo(x, 36); g.lineTo(x, 66); g.stroke() }
    disc(g, 10, 51, 5, '#5c6268')
    disc(g, 90, 51, 5, '#5c6268')
  },
  cash(g) {
    // A zipped bag with notes showing.
    g.beginPath()
    g.moveTo(16, 82); g.lineTo(22, 40); g.quadraticCurveTo(50, 30, 78, 40); g.lineTo(84, 82); g.closePath()
    fill(g, '#2e3a2c')
    g.fillStyle = '#7fb069'
    g.fillRect(30, 30, 18, 14); g.fillRect(46, 28, 18, 14)
    g.fillStyle = '#4e7a3e'
    g.fillRect(34, 34, 10, 6); g.fillRect(50, 32, 10, 6)
    g.strokeStyle = '#c9b46a'
    g.lineWidth = 3
    g.beginPath(); g.moveTo(24, 46); g.quadraticCurveTo(50, 38, 76, 46); g.stroke()
    g.fillStyle = '#e8d690'
    g.font = 'bold 22px sans-serif'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('R', 50, 64)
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
