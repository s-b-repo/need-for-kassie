// The buildings people know Gauteng by, built as they are instead of as raised outlines: Ponte with its
// hollow core, the Hillbrow and Brixton towers, the painted Orlando cooling towers with the walkway
// between them, the calabash of FNB Stadium, the Nelson Mandela Bridge, the Voortrekker Monument
// and the domed towers of the Union Buildings.
//
// Each stands on its own outline in the map pack, which goes on stopping cars; city.js leaves out the plain walls and
// roof of a building marked here (b.replica: 'gone', or 'open' where only the roof goes). They are ordinary
// meshes, so what is behind the camera or behind another building is left out (sight.js).
//
// Where the sizes come from: outlines and heights of parts, OpenStreetMap; Hillbrow's 13.7 m shaft and 232 m of
// concrete under a mast, Arup; the bridge's 66 + 176 + 42 m spans and 42 and 27 m pylons, Structurae and
// southafrica.info; the stadium's eight panel colours and 120 leaning columns, sbp and Boogertman. Paint on the
// Orlando towers is our own, in the spirit of theirs, and no sponsor's name is shown on anything.
//
//   const landmarks = createLandmarks({ scene, world: (lat, lon) => [x, z], ground })
//   landmarks.add(tile, city)      after city.add and before the tile is drawn; landmarks.remove(tile)
//   landmarks.covers(x, z)         true inside a stadium: no trees there
//   landmarks.carries(edge)        true for the cable bridge's deck: no piers under it
//   landmarks.blocks(x, z, reach)  the bridge's pylons, for barriers.lend
//   landmarks.update({ night })
import * as THREE from './three.module.min.js'
import { Kit, night, picture, srgb } from './kit.js'
const { abs, atan2, cos, floor, hypot, max, min, sin, sqrt, PI } = Math

const CONCRETE = srgb('#a39d92'), PALE = srgb('#c9c4b8'), DARK = srgb('#23262b'), GLASS = srgb('#2f4350'), LIT = srgb('#ffd9a0'), STEEL = srgb('#d9dcde'), RED = srgb('#c23127'), WHITE = srgb('#efede6')
const rand = (i, j = 0) => { const s = sin(i * 127.1 + j * 311.7) * 43758.5453; return s - floor(s) }

const centre = (p) => { let x = 0, z = 0; const n = p.length / 2; for (let i = 0; i < n; i++) { x += p[2 * i] / n; z += p[2 * i + 1] / n } return [x, z] }
const areaOf = (p) => { let a = 0; for (let i = 0, n = p.length / 2; i < n; i++) { const j = (i + 1) % n; a += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1] } return abs(a) / 2 }
const ringOf = (p, x, z) => Array.from({ length: p.length / 2 }, (_, i) => [p[2 * i] - x, p[2 * i + 1] - z])

// A steel lattice mast in red and white bands.
function lattice(k, x, z, y0, y1, w0, w1, bays) {
  for (let b = 0; b < bays; b++) {
    const a = b / bays, c = (b + 1) / bays, ya = y0 + (y1 - y0) * a, yb = y0 + (y1 - y0) * c, wa = (w0 + (w1 - w0) * a) / 2, wb = (w0 + (w1 - w0) * c) / 2
    const col = floor((b / bays) * 7) % 2 ? WHITE : RED, at = (i, w, y) => [x + (i === 0 || i === 3 ? -w : w), y, z + (i < 2 ? -w : w)]
    for (let i = 0; i < 4; i++) {
      const j = (i + 1) % 4
      k.tube(at(i, wa, ya), at(i, wb, yb), 0.13, col, 4)
      k.tube(at(i, wa, ya), at(j, wb, yb), 0.07, col, 3)
      k.tube(at(i, wa, ya), at(j, wa, ya), 0.07, col, 3)
    }
  }
}
const beacon = (k, x, y, z) => k.box(0.5, 0.7, 0.5, x, y, z, [1, 0.05, 0.03], 4)
// A floor of a tower's pod: a concrete rim, then a band of windows, some of them lit.
const floorRows = (r, y, h, rim = PALE) => [[r, y, rim], [r + 0.35, y + 0.15, rim], [r + 0.35, y + h * 0.32, rim], [r, y + h * 0.36, (i) => (rand(i, y) < 0.35 ? LIT : GLASS), (i) => (rand(i, y) < 0.35 ? 0.9 : 0)], [r, y + h * 0.96, rim]]

function ponte(k, { main, y }) {
  const h = main.h, ring = main.ring, R = max(...ring.map((p) => hypot(...p))), core = R * 0.47
  // The hollow: 54 floors of windows looking inwards, onto a dark well.
  const well = srgb('#6e675c')
  k.lathe([[core, 0, well], [core, h, well]], 40, { inside: true })
  const floors = 54, tall = h / floors
  for (let f = 1; f < floors; f++) for (let i = 0; i < 18; i++) {
    const a = ((i + 0.5) / 18) * 2 * PI, lit = rand(i, f) < 0.3, c = cos(a), s = sin(a), r = core - 0.06, w = 0.75, yy = f * tall + 0.9
    k.face([c * r - s * w, yy, s * r + c * w], [c * r + s * w, yy, s * r - c * w], [c * r + s * w, yy + 1.3, s * r - c * w], [c * r - s * w, yy + 1.3, s * r + c * w], [-c, 0, -s], lit ? LIT : GLASS, lit ? 1 : 0)
  }
  // The roof between the outer wall and the well.
  const n = ring.length, inner = (p) => { const l = hypot(...p); return [(p[0] / l) * core, (p[1] / l) * core] }
  for (let i = 0; i < n; i++) {
    const a = ring[i], b = ring[(i + 1) % n], c = inner(b), d = inner(a)
    k.face([a[0], h, a[1]], [b[0], h, b[1]], [c[0], h, c[1]], [d[0], h, d[1]], [0, 1, 0], CONCRETE)
  }
  // Ribs of raw concrete between the windows, standing on the outline's own corners.
  for (let i = 0; i < n; i += 2) {
    const [x, z] = ring[i], a = atan2(z, x)
    k.at(new THREE.Matrix4().makeRotationY(-a).setPosition(x, 0, z), () => k.box(0.7, h - 13, 0.42, 0.18, 0, 0, srgb('#a8745c')))
  }
  // The crown: a dark sign band right round the top, and the plant on the roof.
  k.prism(ring, h - 13, h - 12.2, PALE, { grow: 0.75 })
  k.prism(ring, h - 12.2, h + 1.2, srgb('#171a22'), { grow: 0.55 })
  k.prism(ring, h + 1.2, h + 2, PALE, { grow: 0.75 })
  for (let i = 0; i < 5; i++) { const a = i * 1.257, r = (R + core) / 2; k.box(3, 2.6 + rand(i) * 2, 3, cos(a) * r, h, sin(a) * r, CONCRETE) }
  beacon(k, R * 0.72, h + 4.5, 0)
  const map = picture(2048, 128, (g, w, hh) => {
    g.fillStyle = '#10131b'; g.fillRect(0, 0, w, hh)
    g.font = '900 108px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
    for (let i = 0; i < 4; i++) { g.fillStyle = i & 1 ? '#ffc93c' : '#ff4d3a'; g.fillText('JOZI', (i + 0.5) * (w / 4), hh / 2 + 6) }
  })
  return map ? [sign(map, R + 0.95, h - 11.4, h + 0.4)] : []
}
// A lit band of lettering round a tower.
function sign(map, r, y0, y1) {
  const g = new THREE.CylinderGeometry(r, r, y1 - y0, 64, 1, true).translate(0, (y0 + y1) / 2, 0)
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0.25, roughness: 0.6 })
  m.userData.night = 1.6
  return new THREE.Mesh(g, m)
}

function hillbrow(k) {
  // 13.7 m across, slip-formed, up to the pods.
  const shaft = srgb('#b3aca0')
  const rows = []
  for (let i = 0; i <= 45; i++) { rows.push([6.85, i * 4, shaft]); rows.push([6.85, i * 4 + 3.92, srgb('#8d877c')]) }
  k.lathe(rows, 40)
  for (let i = 0; i < 6; i++) { const a = (i / 6) * 2 * PI; k.tube([cos(a) * 6.9, 0, sin(a) * 6.9], [cos(a) * 6.9, 178, sin(a) * 6.9], 0.35, PALE, 5) }
  // The public floors, with their windows all round, then the narrower neck and the microwave decks.
  const pod = [[6.85, 178, PALE], [9.7, 182, PALE]]
  for (let f = 0; f < 6; f++) pod.push(...floorRows(9.7, 182 + f * 4.15, 4.15))
  pod.push([10.2, 206.9, PALE], [10.2, 207.8, CONCRETE], [6.4, 208, CONCRETE], [6.4, 211.4, PALE], [14.6, 212.4, PALE])
  k.lathe(pod, 48)
  for (const [y, r] of [[212.4, 15], [217, 14.2], [221.6, 13.2]]) {
    k.lathe([[6.2, y, CONCRETE], [r, y, PALE], [r, y + 0.7, CONCRETE], [6.2, y + 0.7, CONCRETE]], 48)
    k.lathe([[r - 0.1, y + 1.7, STEEL], [r - 0.1, y + 1.8, STEEL]], 48)
    for (let i = 0; i < 14; i++) {
      // Dishes and drums between the decks.
      const a = ((i + (y % 1)) / 14) * 2 * PI, c = cos(a), s = sin(a), d = 0.7 + rand(i, y) * 0.8
      k.tube([c * (r - 2.2), y + 2.4, s * (r - 2.2)], [c * (r - 1.1), y + 2.4, s * (r - 1.1)], d, WHITE, 12, 0, d * 1.05)
      k.tube([c * (r - 0.3), y + 0.7, s * (r - 0.3)], [c * (r - 0.3), y + 4.6, s * (r - 0.3)], 0.09, STEEL, 4)
    }
  }
  k.lathe([[6.2, 212, CONCRETE], [6.2, 226.4, PALE], [8.6, 226.6, PALE], [8.6, 228, CONCRETE], [4, 228.2, CONCRETE], [3.6, 233, PALE], [0.01, 233.2, PALE]], 32)
  // A ring of light round the pods at night.
  k.lathe([[10.35, 207, [0.25, 0.45, 1], 3], [10.35, 207.5, [0.25, 0.45, 1], 3]], 48)
  k.lathe([[15.1, 212.7, [1, 0.3, 0.75], 3], [15.1, 213, [1, 0.3, 0.75], 3]], 48)
  lattice(k, 0, 0, 233, 269, 3, 1, 12)
  beacon(k, 0, 269, 0); beacon(k, 7.6, 228, 0); beacon(k, -7.6, 228, 0)
}

function brixton(k) {
  // Wide at the foot, drawn in to a slim shaft by a third of its height.
  const rows = [], c = srgb('#b7b1a5'), seam = srgb('#96907f')
  for (let i = 0; i <= 43; i++) { const y = i * 4, r = 4.5 + 4.7 * max(0, 1 - y / 78) ** 2; rows.push([r, y, c], [4.5 + 4.7 * max(0, 1 - (y + 3.9) / 78) ** 2, y + 3.9, seam]) }
  k.lathe(rows, 36)
  const pod = [[4.6, 164, PALE], [8.2, 167, PALE]]
  for (let f = 0; f < 2; f++) pod.push(...floorRows(8.2, 167 + f * 3.5, 3.5))
  pod.push([8.7, 174, PALE], [8.7, 174.9, CONCRETE], [4, 175, CONCRETE], [4, 179, PALE], [0.01, 179.2, CONCRETE])
  k.lathe(pod, 40)
  for (let i = 0; i < 8; i++) { const a = (i / 8) * 2 * PI; k.tube([cos(a) * 4.7, 150 + (i % 3) * 4, sin(a) * 4.7], [cos(a) * 5.8, 150 + (i % 3) * 4, sin(a) * 5.8], 1.1, WHITE, 12) }
  lattice(k, 0, 0, 179, 210, 3.5, 2.6, 10)
  lattice(k, 0, 0, 210, 237, 1.5, 0.8, 9)
  beacon(k, 0, 237, 0); beacon(k, 1.6, 210, 1.6); beacon(k, 8.2, 175, 0); beacon(k, -8.2, 175, 0)
}

// ---- Orlando: two cooling towers -----------------------------------------------------------------
const SHELL = { foot: 7, throat: 0.6, at: 0.78 }
const shellAt = (R, h) => { const rt = R * SHELL.throat, yt = h * SHELL.at, b = yt / sqrt(1 / SHELL.throat ** 2 - 1); return (y) => rt * hypot(1, (y - yt) / b) }
const SKY = ['#1a2a6c', '#7a2c7d', '#e2572b', '#ffb52e']
function township(g, w, h) {
  // Dusk over Soweto, a train, the houses and the people of the street, right round the tower.
  const sky = g.createLinearGradient(0, 0, 0, h * 0.7)
  SKY.forEach((c, i) => sky.addColorStop(i / 3, c))
  g.fillStyle = sky; g.fillRect(0, 0, w, h)
  for (const x of [0.16, 0.66]) {
    for (let r = 9; r >= 0; r--) { g.fillStyle = r % 2 ? '#ffd65a' : '#ff8a2b'; g.beginPath(); g.arc(w * x, h * 0.42, 24 + r * 17, 0, 7); g.fill() }
    g.fillStyle = '#fff1b8'; g.beginPath(); g.arc(w * x, h * 0.42, 30, 0, 7); g.fill()
  }
  g.fillStyle = '#3d1d4f'
  g.beginPath(); g.moveTo(0, h * 0.6)
  for (let x = 0; x <= w; x += 32) g.lineTo(x, h * (0.57 + 0.035 * sin((x / w) * 6 * PI) + 0.018 * sin((x / w) * 22 * PI)))
  g.lineTo(w, h); g.lineTo(0, h); g.fill()
  const walls = ['#e8563f', '#2f9e8f', '#f2b134', '#5476c9', '#d9d0bd', '#c8447f']
  for (let i = 0; i < 26; i++) {
    const x = (i / 26) * w, s = 58 + rand(i) * 20, y = h * (0.7 + rand(i, 2) * 0.06)
    g.fillStyle = walls[i % 6]; g.fillRect(x, y, s, 60)
    g.fillStyle = '#4a2b23'; g.beginPath(); g.moveTo(x - 6, y); g.lineTo(x + s / 2, y - 26); g.lineTo(x + s + 6, y); g.fill()
    g.fillStyle = '#ffe9a8'; g.fillRect(x + 10, y + 16, 14, 16); g.fillStyle = '#2b1a18'; g.fillRect(x + s - 24, y + 20, 14, 40)
  }
  g.fillStyle = '#f4c430'; g.fillRect(0, h * 0.815, w, 40)
  g.fillStyle = '#31529b'; g.fillRect(0, h * 0.815 + 26, w, 14)
  for (let x = 8; x < w; x += 36) { g.fillStyle = '#20304a'; g.fillRect(x, h * 0.815 + 6, 24, 15) }
  // Dancers.
  for (let i = 0; i < 14; i++) {
    const x = ((i + 0.5) / 14) * w, y = h * 0.955, a = sin(i * 2.1) * 0.5
    g.strokeStyle = g.fillStyle = '#1b1020'; g.lineCap = 'round'; g.lineWidth = 11
    g.beginPath(); g.moveTo(x, y - 40); g.lineTo(x + a * 18, y - 78); g.stroke()
    g.lineWidth = 7
    g.beginPath(); g.moveTo(x - 14, y); g.lineTo(x, y - 40); g.lineTo(x + 18, y - 4); g.stroke()
    g.beginPath(); g.moveTo(x + a * 18 - 24, y - 98 + a * 20); g.lineTo(x + a * 18, y - 74); g.lineTo(x + a * 18 + 24, y - 96 - a * 20); g.stroke()
    g.beginPath(); g.arc(x + a * 20, y - 92, 9, 0, 7); g.fill()
  }
}
function pattern(g, w, h) {
  // Painted-house geometry in bold bands, the name of the place across it.
  const c = ['#e23d28', '#f6b81a', '#1c8f5a', '#2456a6', '#f3ead8', '#1a1a1e']
  g.fillStyle = c[4]; g.fillRect(0, 0, w, h)
  const band = (y, t, n, a, b, e) => {
    g.fillStyle = a; g.fillRect(0, y, w, t)
    for (let i = 0; i < n; i++) {
      const x = (i / n) * w, s = w / n
      g.fillStyle = b; g.beginPath(); g.moveTo(x, y + t); g.lineTo(x + s / 2, y); g.lineTo(x + s, y + t); g.fill()
      g.fillStyle = e; g.beginPath(); g.moveTo(x + s * 0.25, y + t); g.lineTo(x + s / 2, y + t / 2); g.lineTo(x + s * 0.75, y + t); g.fill()
    }
  }
  const line = (y, t, col) => { g.fillStyle = col; g.fillRect(0, y, w, t) }
  band(h * 0.02, h * 0.12, 20, c[3], c[1], c[0]); line(h * 0.14, 14, c[5])
  band(h * 0.17, h * 0.1, 28, c[0], c[4], c[5]); line(h * 0.27, 14, c[5])
  line(h * 0.3, h * 0.27, c[5])
  g.font = '900 210px "Arial Black", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'
  for (const x of [0.25, 0.75]) { g.fillStyle = c[1]; g.fillText('SOWETO', w * x, h * 0.445, w * 0.42) }
  line(h * 0.58, 14, c[1])
  band(h * 0.6, h * 0.13, 18, c[2], c[1], c[5]); line(h * 0.73, 14, c[5])
  band(h * 0.76, h * 0.1, 24, c[1], c[0], c[4]); line(h * 0.86, 14, c[5])
  band(h * 0.88, h * 0.12, 16, c[3], c[4], c[2])
}
function orlando(k, { parts, ground, x, y, z }) {
  const out = [], tops = []
  parts.sort((a, b) => a.cx - b.cx).forEach((b, i) => {
    const R = sqrt(areaOf(b.pts) / PI), h = b.h, r = shellAt(R, h), cx = b.cx - x, cz = b.cz - z, y0 = b.g - y, n = 72
    // The shell on its crossed legs, the basin behind them.
    const plain = srgb(i ? '#c9b48c' : '#8d7f9c')
    k.at(new THREE.Matrix4().makeTranslation(cx, y0, cz), () => {
      for (let j = 0; j < 40; j++) for (const s of [-1, 1]) {
        const a = (j / 40) * 2 * PI, e = a + (s * PI) / 40
        k.tube([cos(a) * (R + 0.6), -1, sin(a) * (R + 0.6)], [cos(e) * r(SHELL.foot), SHELL.foot + 0.3, sin(e) * r(SHELL.foot)], 0.42, CONCRETE, 6)
      }
      k.lathe([[R * 0.93, -1, DARK], [R * 0.93, SHELL.foot, DARK]], 40)
      k.lathe([[R + 0.9, -1, CONCRETE], [R + 0.9, 0.9, PALE], [R - 0.4, 0.9, CONCRETE]], n)
      k.lathe([[r(SHELL.foot) + 0.35, SHELL.foot - 0.6, PALE], [r(SHELL.foot + 1) + 0.35, SHELL.foot + 1, PALE], [r(SHELL.foot + 1), SHELL.foot + 1.05, PALE]], n)
      const rim = r(h)
      k.lathe([[rim, h - 1.6, PALE], [rim + 0.7, h - 1.2, PALE], [rim + 0.7, h, CONCRETE], [rim - 0.5, h, CONCRETE]], n)
      k.lathe([[r(h * 0.6) - 0.5, h * 0.6, DARK], [r(SHELL.at * h) - 0.5, h * SHELL.at, DARK], [rim - 0.5, h, DARK]], n, { inside: true })
      for (let j = 0; j < 36; j++) { const a = (j / 36) * 2 * PI; k.tube([cos(a) * rim, h, sin(a) * rim], [cos(a) * rim, h + 1.1, sin(a) * rim], 0.05, STEEL, 3) }
      k.lathe([[rim, h + 1.05, STEEL], [rim, h + 1.13, STEEL]], n)
      beacon(k, rim, h, 0); beacon(k, -rim, h, 0)
      tops.push({ x: cx, z: cz, r: rim, y: y0 + h })
    })
    const map = picture(2048, 1024, i ? pattern : township), rows = 28, profile = []
    for (let j = 0; j <= rows; j++) { const yy = SHELL.foot + ((h - 1.4 - SHELL.foot) * j) / rows; profile.push(new THREE.Vector2(r(yy), yy)) }
    const g = new THREE.LatheGeometry(profile, n), m = new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : new THREE.Color(...plain), roughness: 0.9, side: THREE.DoubleSide })
    const shell = new THREE.Mesh(g.translate(cx, y0, cz), m)
    out.push(shell)
  })
  if (tops.length === 2) {
    // The walkway, hung from rim to rim, with the jump platform in the middle and a lift up one side.
    const [a, b] = tops, dx = b.x - a.x, dz = b.z - a.z, L = hypot(dx, dz), ux = dx / L, uz = dz / L, s0 = a.r, s1 = L - b.r, N = 24, top = min(a.y, b.y) + 0.4
    const at = (s, up, side = 0) => { const t = (s - s0) / (s1 - s0); return [a.x + ux * s - uz * side, top + up - 5 * t * (1 - t) * 4 * 0.35, a.z + uz * s + ux * side] }
    for (let i = 0; i < N; i++) {
      const p = s0 + ((s1 - s0) * i) / N, q = s0 + ((s1 - s0) * (i + 1)) / N
      k.face(at(p, 0, -0.7), at(q, 0, -0.7), at(q, 0, 0.7), at(p, 0, 0.7), [0, 1, 0], STEEL)
      for (const side of [-0.75, 0.75]) {
        k.tube(at(p, 0, side), at(q, 0, side), 0.09, RED, 4); k.tube(at(p, 1.2, side), at(q, 1.2, side), 0.05, STEEL, 3)
        k.tube(at(p, 0, side), at(p, 1.2, side), 0.03, STEEL, 3); k.tube(at(p, 0, side), at(q, 1.2, side), 0.02, STEEL, 3)
      }
    }
    const mid = at((s0 + s1) / 2, 0)
    k.box(5, 0.25, 5, mid[0], mid[1] - 0.2, mid[2], srgb('#e5a413'))
    k.box(1.6, 2.2, 1.6, mid[0], mid[1], mid[2], srgb('#c23127'))
    const gx = a.x + ux * (a.r + 9), gz = a.z + uz * (a.r + 9), foot = ground(x + gx, z + gz) - y
    lattice(k, gx, gz, foot, top + 2, 2.2, 2.2, 26)
    k.tube([gx, top, gz], at(s0 + 2, 0), 0.4, STEEL, 4)
  }
  return out
}

// ---- FNB Stadium ---------------------------------------------------------------------------------
const POT = ['#8a4b2a', '#a8623a', '#c07a48', '#6f3a22', '#d3995f', '#b56a35', '#935632', '#5b3322'].map(srgb)
// How far an outline reaches from (0, 0) in each of n directions.
function reachRound(ring, n) {
  return Array.from({ length: n }, (_, i) => {
    const a = (i / n) * 2 * PI, c = cos(a), s = sin(a)
    let far = 0
    for (let j = 0; j < ring.length; j++) {
      const [x0, z0] = ring[j], [x1, z1] = ring[(j + 1) % ring.length], ex = x1 - x0, ez = z1 - z0, det = c * ez - s * ex
      if (abs(det) < 1e-9) continue
      const t = (x0 * ez - z0 * ex) / det, u = (x0 * s - z0 * c) / det
      if (t > 0 && u >= -1e-6 && u <= 1 + 1e-6) far = max(far, t)
    }
    return far
  })
}
function stadium(k, { main, x, y, z, ground }) {
  const N = 240, out = reachRound(main.ring, N), hole = main.holes.length ? reachRound(ringOf(main.holes[0], x, z), N) : out.map((r) => r * 0.42)
  const at = (list, i, d, y) => { const j = ((i % N) + N) % N, q = floor(j), a = (j / N) * 2 * PI, r = list[q] + (list[(q + 1) % N] - list[q]) * (j - q) + d; return [cos(a) * r, y, sin(a) * r] }
  const top = max(36, main.h + 6), foot = 6.5, rows = 14
  const belly = (t) => -5.5 + 6.5 * sin(PI * (0.1 + 0.62 * t)) // in at the foot, out at the belly, in again at the lip
  // The floor lies above the highest ground inside, so the hillside never shows through the grass.
  let F = 0.6
  for (let i = 0; i < N; i += 6) for (const t of [0, 0.3, 0.6, 0.9, 1.15]) { const a = (i / N) * 2 * PI, r = hole[i] * t; F = max(F, ground(x + cos(a) * r, z + sin(a) * r) - y + 0.35) }
  // The pot: panels in eight fired-clay colours with open ones between, cut by ten dark slots.
  for (let i = 0; i < N; i++) {
    const slot = i % 24 === 0, way = at(out, i + 0.5, 0, 0)
    for (let j = 0; j < rows; j++) {
      const t0 = j / rows, t1 = (j + 0.94) / rows, y0 = foot + (top - foot) * t0, y1 = foot + (top - foot) * t1, u = rand(i, j), open = slot || u < 0.09
      const col = open ? (rand(j, i) < 0.6 ? LIT : DARK) : POT[floor(((u - 0.09) / 0.91) * 8)]
      const in_ = open ? -0.5 : 0
      k.face(at(out, i + 0.03, belly(t0) + in_, y0), at(out, i + 1, belly(t0) + in_, y0), at(out, i + 1, belly(t1) + in_, y1), at(out, i, belly(t1) + in_, y1), [way[0], 0, way[2]], col, open && col === LIT ? 1.1 : 0)
    }
    // Behind the panels, so the joints read as shadow.
    k.face(at(out, i, -6.5, foot), at(out, i + 1, -6.5, foot), at(out, i + 1, belly(1) - 1, top - 0.3), at(out, i, belly(1) - 1, top - 0.3), [way[0], 0, way[2]], DARK)
    if (i % 2 === 0) k.tube(at(out, i, -7.5, -1.5), at(out, i, belly(0) - 0.6, foot), 0.55, PALE, 6, 0, 0.42)
    // The ramps' edge above the columns, the lit concourse behind, and the lip.
    k.face(at(out, i, belly(0) + 0.8, foot - 0.7), at(out, i + 1, belly(0) + 0.8, foot - 0.7), at(out, i + 1, belly(0) + 0.8, foot), at(out, i, belly(0) + 0.8, foot), [way[0], 0, way[2]], PALE)
    k.face(at(out, i, -12, -1.5), at(out, i + 1, -12, -1.5), at(out, i + 1, -12, foot), at(out, i, -12, foot), [way[0], 0, way[2]], i % 6 < 4 ? srgb('#7b6a55') : LIT, i % 6 < 4 ? 0 : 0.8)
    k.face(at(out, i, belly(1) + 0.4, top), at(out, i + 1, belly(1) + 0.4, top), at(out, i + 1, belly(1) - 2, top + 1), at(out, i, belly(1) - 2, top + 1), [0, 1, 0], PALE)
    // The roof: a pale cloth over trusses, to the edge of the opening.
    const lip = belly(1) - 2, ring = (t) => (j) => { const q = ((j % N) + N) % N, a = (q / N) * 2 * PI, r = (out[q] + lip) * (1 - t) + hole[q] * t; return [cos(a) * r, top + 1 + 5 * sin(PI * t * 0.75), sin(a) * r] }
    for (let s = 0; s < 6; s++) { const p = ring(s / 6), q = ring((s + 1) / 6); k.face(p(i), p(i + 1), q(i + 1), q(i), [0, 1, 0], s === 5 ? srgb('#8f8f8a') : i % 6 === 0 ? srgb('#b8a98c') : srgb('#dccfb2'), 0) }
    const edge = ring(1)
    const e0 = edge(i), e1 = edge(i + 1)
    k.face([e0[0], e0[1] - 2.2, e0[2]], [e1[0], e1[1] - 2.2, e1[2]], e1, e0, [-way[0], 0, -way[2]], i % 3 ? srgb('#5d5f61') : WHITE, i % 3 ? 0 : 2.5)
    // The stands: three tiers of seats in orange and clay, down to the field.
    const seat = [srgb('#d9711c'), srgb('#c25a18'), srgb('#e58a2c')]
    const bowl = (t) => (j) => { const q = ((j % N) + N) % N, a = (q / N) * 2 * PI, r = (out[q] - 14) * (1 - t) + hole[q] * 0.8 * t; return [cos(a) * r, F + (top - 8 - F) * (1 - t) ** 1.25, sin(a) * r] }
    for (const [t0, t1, col] of [[0, 0.27, 1], [0.27, 0.32, 0], [0.32, 0.6, 1], [0.6, 0.65, 0], [0.65, 0.95, 1], [0.95, 1, 0]]) {
      const p = bowl(t0), q = bowl(t1)
      k.face(p(i), p(i + 1), q(i + 1), q(i), [0, 1, 0], col ? (i % 12 === 0 ? PALE : seat[floor(rand(i, floor(t0 * 9)) * 3)]) : DARK)
    }
    k.fan([0, F, 0], bowl(1)(i), bowl(1)(i + 1), [0, 1, 0], srgb('#44803a'))
  }
  // The field, mown in stripes, squared up with the opening: the turn at which a box round it is smallest.
  let way = 0, least = Infinity
  for (let d = 0; d < 180; d++) {
    const c = cos((d * PI) / 180), s = sin((d * PI) / 180)
    let l = 0, w = 0
    for (let i = 0; i < N; i += 2) { const a = (i / N) * 2 * PI, X = cos(a) * hole[i], Z = sin(a) * hole[i]; l = max(l, abs(X * c + Z * s)); w = max(w, abs(Z * c - X * s)) }
    if (l >= w && l * w < least) { least = l * w; way = (d * PI) / 180 }
  }
  k.at(new THREE.Matrix4().makeRotationY(-way).setPosition(0, F - 0.6, 0), () => {
    for (let s = 0; s < 14; s++) k.box(7.6, 0.05, 72, -53.2 + 7.6 * (s + 0.5), 0.64, 0, srgb(s % 2 ? '#3f8a35' : '#4c9a40'))
    const l = (w, d, px, pz) => k.box(w, 0.04, d, px, 0.7, pz, WHITE)
    for (const s of [-1, 1]) { l(105, 0.25, 0, s * 34); l(0.25, 68, s * 52.5, 0); l(0.25, 40.3, s * 36, 0); l(16.5, 0.25, s * 44.25, 20.15); l(16.5, 0.25, s * 44.25, -20.15); for (const q of [-3.66, 3.66]) k.tube([s * 52.5, 0.6, q], [s * 52.5, 3.1, q], 0.08, WHITE, 4); k.tube([s * 52.5, 3.1, -3.66], [s * 52.5, 3.1, 3.66], 0.08, WHITE, 4) }
    l(0.25, 68, 0, 0)
    k.lathe([[9.05, 0.72, WHITE], [9.3, 0.72, WHITE]], 32)
  })
}

// ---- Pretoria ------------------------------------------------------------------------------------
function monument(k, { main }) {
  const granite = srgb('#8c6f56'), light = srgb('#a58a6e'), deep = srgb('#6b5341'), r = main.ring, h = 40
  const e = [r[1][0] - r[0][0], r[1][1] - r[0][1]], W = sqrt(areaOf(main.pts)), a = atan2(e[1], e[0])
  k.at(new THREE.Matrix4().makeRotationY(-a), () => {
    for (let i = 0; i < 4; i++) k.box(W + 7 - i * 1.6, 0.8 + (i ? 0 : 1.5), W + 7 - i * 1.6, 0, i * 0.8 - (i ? 0 : 1.5), 0, i % 2 ? granite : light)
    // The block, a little narrower towards the top, in courses.
    for (let c = 0; c < 14; c++) { const w = W - c * 0.1; k.box(w, 2.02, w, 0, 3.2 + c * 2, 0, c % 2 ? granite : srgb('#927559')) }
    k.box(W + 0.4, 1, W + 0.4, 0, 31.2, 0, light)
    for (let i = 0; i < 4; i++) k.at(new THREE.Matrix4().makeRotationY((i * PI) / 2), () => {
      const f = W / 2
      // The great arched window with its lattice, in a deep surround.
      const arch = (w, top, d, col, glow) => { const n = 14, sp = top - w / 2; k.face([-w / 2, 6, d], [w / 2, 6, d], [w / 2, sp, d], [-w / 2, sp, d], [0, 0, 1], col, glow); for (let q = 0; q < n; q++) { const t0 = (q / n) * PI, t1 = ((q + 1) / n) * PI; k.face([0, sp, d], [cos(t0) * w / 2, sp + sin(t0) * w / 2, d], [cos((t0 + t1) / 2) * w / 2, sp + sin((t0 + t1) / 2) * w / 2, d], [cos(t1) * w / 2, sp + sin(t1) * w / 2, d], [0, 0, 1], col, glow) } }
      arch(11, 27.5, f + 0.12, light, 0); arch(9.4, 26.6, f + 0.2, srgb('#c79a4e'), 0.7)
      for (let q = -4; q <= 4; q++) k.box(0.28, 15 + 3.6 * sqrt(1 - (q / 5) ** 2), 0.4, q, 6, f + 0.35, deep)
      for (let q = 0; q < 8; q++) k.box(9.2, 0.26, 0.4, 0, 7.5 + q * 2, f + 0.35, deep)
      // The zigzag frieze under the cornice, and the piers at the corners.
      const teeth = 13, s = W / teeth
      for (let q = 0; q < teeth; q++) { const x0 = -W / 2 + q * s; k.face([x0, 29.2, f + 0.3], [x0 + s / 2, 30.9, f + 0.3], [x0 + s, 29.2, f + 0.3], [x0 + s / 2, 28.6, f + 0.3], [0, 0, 1], light) }
      for (const c of [-1, 1]) { k.box(2.6, 26, 1.1, c * (W / 2 - 2), 3.2, f + 0.3, light); k.box(1.4, 24, 0.7, c * (W / 2 - 5), 3.2, f + 0.25, granite) }
      // A figure on each corner.
      k.at(new THREE.Matrix4().makeRotationY(PI / 4).setPosition(f + 0.6, 3.2, f + 0.6), () => { k.lathe([[1.1, 0, granite], [0.9, 2, light], [0.75, 3.6, light], [0.95, 4.3, light], [0.3, 4.8, light], [0.42, 5.2, light], [0.4, 5.7, light], [0.01, 5.95, light]], 12) })
    })
    k.box(W - 3.4, 4.2, W - 3.4, 0, 32.2, 0, granite); k.box(W - 2.8, 0.7, W - 2.8, 0, 36.4, 0, light)
    k.box(W - 7, h - 37.1 - 0.6, W - 7, 0, 37.1, 0, granite); k.box(W - 6.4, 0.6, W - 6.4, 0, h - 0.6, 0, light)
  })
}
function domes(k, { parts, x, y, z }) {
  const sand = srgb('#c9a878'), pale = srgb('#dcc096'), lead = srgb('#6f7f80')
  for (const b of parts) k.at(new THREE.Matrix4().makeTranslation(b.cx - x, b.g + b.base - y, b.cz - z), () => {
    k.box(9.4, 0.8, 9.4, 0, 0, 0, pale); k.box(7.6, 4.4, 7.6, 0, 0.8, 0, sand); k.box(8.6, 0.6, 8.6, 0, 5.2, 0, pale)
    for (const s of [-1, 1]) for (const q of [-1, 1]) { k.box(1.5, 5, 1.5, s * 3.6, 0.8, q * 3.6, pale); k.lathe([[0.5, 5.8, pale], [0.6, 6.6, pale], [0.01, 7.4, pale]], 8, { x: s * 3.6, z: q * 3.6 }) }
    // An open round of columns, then the dome and its lantern.
    k.lathe([[2.1, 5.8, sand], [2.1, 11.6, sand]], 20)
    for (let i = 0; i < 12; i++) { const a = (i / 12) * 2 * PI; k.tube([cos(a) * 3.1, 5.8, sin(a) * 3.1], [cos(a) * 3.1, 11.4, sin(a) * 3.1], 0.28, pale, 8) }
    k.lathe([[3.6, 11.4, pale], [3.7, 11.9, pale], [3.7, 12.4, pale], [3.2, 12.6, pale]], 28)
    const d = [[3.2, 12.6, lead]]
    for (let i = 1; i <= 9; i++) { const t = (i / 9) * 1.45; d.push([3.2 * cos(t), 12.6 + 3.7 * sin(t), lead]) }
    k.lathe([...d, [0.55, 16.4, pale], [0.55, 17.4, pale], [0.75, 17.5, lead], [0.01, 18.3, lead]], 28)
    k.tube([0, 18.2, 0], [0, 20.4, 0], 0.14, srgb('#b08d3c'), 6, 0, 0.05)
    k.lathe([[2.3, 6, LIT, 0.8], [2.3, 6.2, LIT, 0.8]], 20)
  })
}

// ---- a mosque and a temple -----------------------------------------------------------------------
// The Nizamiye Mosque in Midrand: the dome 24 m across and 31 m high, four minarets of 55 m with three balconies each,
// half-domes on four sides and small domes round them, after the Selimiye in Edirne.
function nizamiye(k, { main }) {
  const h = main.h, stone = srgb('#ddd3bd'), pale = srgb('#efe9da'), lead = srgb('#7d8a93'), gold = srgb('#d9a83a'), S = 15.4
  const dome = (r, y, x, z, from = 0, to = 2 * PI, tall = 0.92) => { const rows = []; for (let i = 0; i <= 10; i++) { const t = (i / 10) * PI / 2; rows.push([max(0.01, r * cos(t)), y + r * tall * sin(t), lead]) } k.lathe(rows, max(10, floor(r * 3)), { x, z, from, to }) }
  const finial = (x, y, z, s) => k.lathe([[0.12 * s, y, gold], [0.3 * s, y + 0.4 * s, gold], [0.08 * s, y + 0.8 * s, gold], [0.2 * s, y + 1.1 * s, gold], [0.01, y + 2 * s, gold]], 8, { x, z })
  k.box(S * 2 + 2, 2.2, S * 2 + 2, 0, -1.2, 0, stone); k.box(S * 2, 13, S * 2, 0, 1, 0, pale); k.box(S * 2 + 0.7, 0.6, S * 2 + 0.7, 0, 13.8, 0, stone)
  // Two storeys of arched stained glass on every side.
  for (let i = 0; i < 4; i++) k.at(new THREE.Matrix4().makeRotationY((i * PI) / 2), () => {
    for (let j = -5; j <= 5; j++) for (const [y, w, tall] of [[2.6, 1.5, 3.4], [8.2, 1.3, 2.8]]) {
      const x = j * 2.7, col = [srgb('#2f6fa3'), srgb('#c98a2a'), srgb('#2f8a72')][(j + 9 + (y > 5 ? 1 : 0)) % 3], z = S + 0.06
      if (abs(j) < 2) continue
      k.box(w + 0.5, tall + 0.5, 0.1, x, y - 0.2, S, stone); k.box(w, tall - w / 2, 0.04, x, y, z, col, 0.8)
      k.at(new THREE.Matrix4().makeTranslation(x, y + tall - w / 2, z), () => { for (let q = 0; q < 6; q++) k.fan([0, 0, 0.03], [cos(q * PI / 6) * w / 2, sin(q * PI / 6) * w / 2, 0.03], [cos((q + 1) * PI / 6) * w / 2, sin((q + 1) * PI / 6) * w / 2, 0.03], [0, 0, 1], col, 0.8) })
    }
    // The portal, and a half-dome leaning on the great one.
    k.box(7, 9.6, 1.6, 0, 0.5, S + 0.5, stone); k.box(4.2, 6, 0.1, 0, 1, S + 1.35, srgb('#6b4a2c')); k.box(3.6, 5.4, 0.05, 0, 1.1, S + 1.42, LIT, 0.35)
    k.lathe([[7.4, 14.2, pale], [7.4, 17.2, pale]], 20, { x: 0, z: 8.4, from: 0, to: PI }); dome(7.6, 17.2, 0, 8.4, 0, PI, 0.7)
    k.lathe([[2.6, 14.2, pale], [2.6, 15.4, pale]], 14, { x: 11.6, z: 11.6 }); dome(2.7, 15.4, 11.6, 11.6); finial(11.6, 17.8, 11.6, 0.6)
    for (const x of [-8.8, 8.8]) { dome(1.5, 14.3, x, 14); finial(x, 15.6, 14, 0.4) }
  })
  // The drum with its ring of windows, and the great dome.
  k.lathe([[12.6, 14.2, stone], [12.6, 18.4, pale], [12.9, 18.5, stone], [12.9, 19, stone], [12.1, 19.1, pale]], 48)
  for (let i = 0; i < 32; i++) { const a = (i / 32) * 2 * PI, c = cos(a), s = sin(a), r = 12.68; k.face([c * r - s * 0.5, 15.6, s * r + c * 0.5], [c * r + s * 0.5, 15.6, s * r - c * 0.5], [c * r + s * 0.5, 17.9, s * r - c * 0.5], [c * r - s * 0.5, 17.9, s * r + c * 0.5], [c, 0, s], LIT, 0.8) }
  dome(12, 19, 0, 0, 0, 2 * PI, (h - 19) / 12); finial(0, h - 0.1, 0, 1.6)
  const posts = []
  for (const x of [-1, 1]) for (const z of [-1, 1]) {
    const px = x * (S + 1.4), pz = z * (S + 1.4), ring = (y) => [[1.35, y, stone], [2.1, y + 0.9, stone], [2.1, y + 1.9, pale], [1.9, y + 1.9, pale], [1.35, y + 0.95, pale]]
    k.box(3.6, 9, 3.6, px, -1, pz, stone)
    k.lathe([[1.7, 8, stone], [1.45, 10.5, pale], ...ring(21), ...ring(30.5), ...ring(40), [1.3, 46.5, pale], [1.55, 46.6, lead], [0.05, 53.4, lead]], 16, { x: px, z: pz })
    finial(px, 53.2, pz, 0.9)
    for (const y of [22.95, 32.45, 41.95]) k.lathe([[2.12, y, LIT, 2], [2.12, y + 0.12, LIT, 2]], 16, { x: px, z: pz })
    posts.push({ x: px, z: pz, r: 1.9 })
  }
  return { posts }
}
// The gopuram of the Mariamman Temple in Marabastad: a doorway tower in tiers of painted figures and little shrines, each
// smaller than the one below, with a barrel roof. Its height and exact spot are our estimate.
function gopuram(k) {
  const paints = ['#e8b04a', '#d9577a', '#3f9bb5', '#5aa866', '#e0703a', '#8c6bb8', '#f0e2c0', '#c8402f'].map(srgb), cream = srgb('#f1e4c6'), gold = srgb('#e0ac3c')
  k.box(5.6, 3.6, 4.4, 0, -0.3, 0, cream); k.box(1.9, 2.8, 4.5, 0, 0, 0, srgb('#3a2418')); k.box(6, 0.35, 4.8, 0, 3.3, 0, srgb('#c8402f'))
  for (const x of [-1, 1]) for (const z of [-1, 1]) for (const i of [0.42, 0.9]) k.lathe([[0.2, 0, gold], [0.16, 0.3, cream], [0.16, 2.9, cream], [0.24, 3.2, gold]], 8, { x: x * i * 2.75, z: z * 2.28 })
  let y = 3.65, w = 5.2, d = 4
  for (let t = 0; t < 5; t++) {
    const h = 1.45 - t * 0.11
    k.box(w, h, d, 0, y, 0, paints[t % 8]); k.box(w + 0.35, 0.16, d + 0.35, 0, y + h - 0.12, 0, t % 2 ? gold : paints[(t + 3) % 8])
    for (let i = 0; i < 4; i++) k.at(new THREE.Matrix4().makeRotationY((i * PI) / 2), () => {
      const span = i % 2 ? d : w, off = (i % 2 ? w : d) / 2, n = max(3, floor(span / 0.62))
      for (let j = 0; j < n; j++) {
        const x = -span / 2 + (span * (j + 0.5)) / n, c = paints[(j * 3 + t * 5 + i) % 8], z = off + 0.12
        k.lathe([[0.16, y + 0.05, c], [0.12, y + h * 0.45, c], [0.17, y + h * 0.6, paints[(j + t) % 8]], [0.06, y + h * 0.7, cream], [0.09, y + h * 0.78, cream], [0.01, y + h * 0.98, gold]], 7, { x, z })
        if (j % 2) k.lathe([[0.2, y + h, gold], [0.24, y + h + 0.16, c], [0.01, y + h + 0.42, gold]], 7, { x, z: off })
      }
    })
    y += h; w *= 0.82; d *= 0.82
  }
  // The barrel roof with its row of brass pots.
  const n = 10, r = d * 0.55
  for (let i = 0; i < n; i++) { const a = (i / n) * PI, b = ((i + 1) / n) * PI; k.face([-w / 2, y + sin(a) * r * 1.3, cos(a) * r], [w / 2, y + sin(a) * r * 1.3, cos(a) * r], [w / 2, y + sin(b) * r * 1.3, cos(b) * r], [-w / 2, y + sin(b) * r * 1.3, cos(b) * r], [0, sin((a + b) / 2), cos((a + b) / 2)], paints[i % 2 ? 2 : 0]) }
  for (let i = 0; i < 5; i++) k.lathe([[0.05, y + d * 0.7, gold], [0.14, y + d * 0.7 + 0.18, gold], [0.04, y + d * 0.7 + 0.32, gold], [0.01, y + d * 0.7 + 0.6, gold]], 8, { x: -w * 0.4 + i * w * 0.2 })
}

// ---- the Nelson Mandela Bridge -------------------------------------------------------------------
export const SPANS = { north: 66, main: 176, south: 42 }
export function pylonsOf(e) {
  // The street's bridge way covers most of the 284 m; the spans are centred on it, north end first.
  const n = e.pts.length / 2, ax = e.pts[0], az = e.pts[1], bx = e.pts[2 * n - 2], bz = e.pts[2 * n - 1], L = hypot(bx - ax, bz - az), north = az < bz
  const s = north ? [ax, az, (bx - ax) / L, (bz - az) / L] : [bx, bz, (ax - bx) / L, (az - bz) / L], total = SPANS.north + SPANS.main + SPANS.south, from = (L - total) / 2
  return { x: s[0], z: s[1], ux: s[2], uz: s[3], L, from, to: from + total, a: from + SPANS.north, b: from + SPANS.north + SPANS.main, north }
}
function bridge(k, { edge: e, city, ground, x, y, z }) {
  const q = pylonsOf(e), w = e.width / 2, n = e.pts.length / 2, side = w + 2.3, posts = []
  const deckAt = (s) => { // how high the road is, along from the north end
    const t = min(e.len, max(0, q.north ? s : e.len - s)); let i = 0
    while (i < n - 2 && e.cum[i + 1] < t) i++
    const f = min(1, max(0, (t - e.cum[i]) / (e.cum[i + 1] - e.cum[i] || 1)))
    return e.top[i] + (e.top[i + 1] - e.top[i]) * f - y
  }
  const at = (s, off, yy) => [q.x + q.ux * s - q.uz * off - x, yy, q.z + q.uz * s + q.ux * off - z]
  const white = srgb('#e8e9ea')
  for (const [s, tall, reach, back, many, behind] of [[q.a, 42, 108, SPANS.north - 6, 9, 6], [q.b, 27, 56, SPANS.south - 5, 5, 4]]) {
    const [px, , pz] = at(s, 0, 0), foot = ground(px + x, pz + z) - y, top = foot + tall, deck = deckAt(s), dir = s === q.a ? 1 : -1
    for (const o of [-1, 1]) {
      // A pair of steel tubes, leaning in a little, standing either side of the deck.
      const base = at(s, o * (side + 1.1), foot - 1), head = at(s, o * (side - 0.9), top)
      k.tube(base, head, 0.95, white, 14, 0, 0.6)
      k.lathe([[1.9, foot - 1, CONCRETE], [1.9, foot + 1.2, PALE], [0.8, foot + 1.4, PALE]], 14, { x: base[0], z: base[2] })
      k.tube(head, [head[0], top + 1.2, head[2]], 0.62, white, 12, 0, 0.1)
      k.tube(at(s - 0.95 * dir, o * (side + 1.4), deck + 1), at(s - 0.62 * dir, o * (side - 0.6), top - 1), 0.08, o * dir > 0 ? [0.95, 0.15, 0.7] : [0.15, 0.4, 1], 4, 5)
      beacon(k, head[0], top + 1.2, head[2])
      posts.push({ x: base[0] + x, z: base[2] + z, y: foot + y, r: 1.2, kind: 'landmark' })
      const from = (i, c) => { const t = 0.96 - 0.32 * (i / c); return at(s, o * (side + 1.1 - 2 * t), foot + tall * t) }
      for (let i = 0; i < many; i++) { const u = s + dir * (reach * (i + 1)) / many; k.tube(from(many - 1 - i, many), at(u, o * (w + 0.9), deckAt(u) + 0.2), 0.075, white, 4) }
      for (let i = 0; i < behind; i++) { const u = s - dir * (back * (i + 1)) / behind; k.tube(from(behind - 1 - i, behind), at(u, o * (w + 0.9), deckAt(u) + 0.2), 0.075, white, 4) }
    }
    for (const yy of [deck - 1.9, foot + (deck - foot) * 0.4]) k.tube(at(s, -side - 0.8, yy), at(s, side + 0.8, yy), 0.6, white, 10)
  }
  // The steel edge beams the cables hold, with a line of light, from end to end of the mapped deck.
  for (const o of [-1, 1]) for (let s = 0; s < q.L; s += 6) {
    const t = min(q.L, s + 6)
    k.tube(at(s, o * (w + 0.9), deckAt(s) - 0.35), at(t, o * (w + 0.9), deckAt(t) - 0.35), 0.45, white, 8)
    k.tube(at(s, o * (w + 1.38), deckAt(s) - 0.2), at(t, o * (w + 1.38), deckAt(t) - 0.2), 0.05, [0.2, 0.55, 1], 3, 4)
  }
  return { posts }
}

// at: where; r: how far off a part may stand; take(b): the mapped parts it replaces; main(list): the outline it is built on.
const biggest = (l) => l.reduce((a, b) => (areaOf(b.pts) > areaOf(a.pts) ? b : a))
const tallest = (l) => l.reduce((a, b) => (b.h > a.h ? b : a))
export const LANDMARKS = [
  { id: 'ponte', name: 'Ponte City', at: [-26.19058, 28.05716], r: 22, take: (b) => b.h > 100, how: 'open', main: tallest, build: ponte },
  { id: 'hillbrow', name: 'Hillbrow Tower', at: [-26.18699, 28.04928], r: 20, take: (b) => b.h > 100, main: tallest, build: hillbrow },
  { id: 'brixton', name: 'Brixton Tower', at: [-26.19238, 28.00687], r: 12, take: (b) => b.h > 100, main: tallest, build: brixton },
  { id: 'orlando', name: 'Orlando Towers', at: [-26.25427, 27.92667], r: 75, take: (b) => b.h > 60, main: biggest, need: 2, build: orlando },
  { id: 'fnb', name: 'FNB Stadium', at: [-26.23468, 27.98259], r: 40, take: (b) => areaOf(b.pts) > 30000, main: biggest, build: stadium, bowl: true },
  { id: 'voortrekker', name: 'Voortrekker Monument', at: [-25.77637, 28.1758], r: 12, take: (b) => b.h > 20, main: biggest, build: monument },
  { id: 'union', name: 'Union Buildings', at: [-25.7405, 28.21191], r: 60, take: (b) => b.base > 20 && b.h > 35, main: biggest, need: 2, build: domes },
  { id: 'nizamiye', name: 'Nizamiye Mosque', at: [-26.01427, 28.12958], r: 12, take: (b) => b.h > 25, main: tallest, build: nizamiye, tall: 55 },
  { id: 'mariamman', name: 'Mariamman Temple', at: [-25.73927, 28.17546], r: 9, take: (b) => areaOf(b.pts) < 25, main: biggest, build: gopuram, tall: 11.5 },
]
export const BRIDGE = /^Nelson Mandela Bridge$/i

export function createLandmarks({ scene, world, ground }) {
  const sites = LANDMARKS.map((l) => { const [x, z] = world(...l.at); return { ...l, x, z } })
  const up = new Map() // id -> { tiles, group, posts, bowl }
  function raise(id, tile, name, x, y, z, build) {
    const k = new Kit(), group = new THREE.Group()
    const made = build(k) ?? []
    group.name = 'landmark-' + id
    group.position.set(x, y, z)
    group.add(k.mesh('landmark-' + id))
    for (const m of Array.isArray(made) ? made : []) { m.name = 'landmark-' + id; m.castShadow = m.receiveShadow = true; m.geometry.computeBoundingSphere(); group.add(m) }
    group.updateMatrixWorld(true)
    group.traverse((o) => { o.matrixAutoUpdate = false })
    scene?.add(group)
    up.set(id, { tile, name, group, posts: (made.posts ?? []).map((p) => (p.kind ? p : { ...p, x: p.x + x, z: p.z + z, y, kind: 'landmark' })), x, z, bowl: 0, triangles: k.triangles })
    return up.get(id)
  }
  function add(tile, city) {
    for (const l of sites) {
      if (!tile.buildings.length || abs(l.x - (tile.tx + 0.5) * 500) > 250 + l.r || abs(-l.z - (tile.ty + 0.5) * 500) > 250 + l.r) continue
      const parts = tile.buildings.filter((b) => { if (b.made || b.down || !l.take(b)) return false; [b.cx, b.cz] = centre(b.pts); return hypot(b.cx - l.x, b.cz - l.z) < l.r })
      if (parts.length < (l.need ?? 1) || up.has(l.id)) continue
      for (const b of parts) b.replica = l.how ?? 'gone'
      const main = l.main(parts), [x, z] = [main.cx, main.cz], y = main.g
      const site = raise(l.id, tile, l.name, x, y, z, (k) => l.build(k, { parts: [...parts], main: { ...main, pts: main.pts, ring: ringOf(main.pts, x, z) }, x, y, z, ground, city }))
      if (l.bowl) site.bowl = sqrt(areaOf(main.pts) / PI) * 1.15
    }
    for (const e of tile.edges) if (BRIDGE.test(e.name) && e.lift && e.len > 150 && !up.has('mandela')) {
      const x = e.pts[0], z = e.pts[1], y = ground(x, z)
      raise('mandela', tile, 'Nelson Mandela Bridge', x, y, z, (k) => bridge(k, { edge: e, city, ground, x, y, z }))
    }
  }
  function remove(tile) {
    for (const [id, s] of up) if (s.tile === tile) { drop(s); up.delete(id) }
  }
  function drop({ group }) {
    scene?.remove(group)
    group.children.forEach((m, i) => { m.geometry.dispose(); if (i) { m.material.map?.dispose(); m.material.dispose() } })
  }
  return {
    add, remove, up,
    // The road a landmark carries on its own cables: city.js stands no piers under it.
    carries: (e) => up.has('mandela') && BRIDGE.test(e?.name ?? ''),
    covers: (x, z) => { for (const s of up.values()) if (s.bowl && hypot(x - s.x, z - s.z) < s.bowl) return true; return false },
    blocks(x, z, reach) { const out = []; for (const s of up.values()) for (const p of s.posts) if (abs(p.x - x) <= reach && abs(p.z - z) <= reach) out.push(p); return out },
    update({ night: dark = 0 } = {}) {
      night.value = dark
      for (const s of up.values()) for (const m of s.group.children) if (m.material.userData.night) m.material.emissiveIntensity = 0.12 + m.material.userData.night * dark
    },
    dispose() { for (const s of up.values()) drop(s); up.clear() },
  }
}
