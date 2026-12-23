// The Daily Gogga: the end-of-run front page, drawn from banter.js frontPage(stats, { car, place }).
// Newsprint, a masthead with the paper's beetle, a headline as wide as the page, a half-toned photo of
// the car, two more stories, the quote, the classifieds and a box of the run's numbers. It spins in
// like a newspaper in an old film (a plain fade with prefers-reduced-motion).
//
//   showFrontPage(root, page, { onClose, photo }) -> { el, close }
//     root     where to put it (it covers the window whatever root is)
//     page     banter.js frontPage(): { paper, motto, price, date, headline, sub, stories, quote,
//              ad, photo, stats }
//     photo    optional: anything drawImage takes (a canvas grabbed from the chase camera, an image)
//              or a data URL; it is half-toned. Without one the paper runs a blurred action shot.
//     onClose  called once, when the reader presses Enter, Escape or Space, or the button.
//   grabFrame(canvas)        a 2D copy of the game's canvas, for photo. Call it straight after a
//                            render, in the same task: the game's WebGL canvas keeps no copy.
//   halftone(canvas, source)  draws source on canvas as newspaper dots.
//   statRows(stats)           the numbers the box shows: [[label, value], ...], at most eight.
//
// The writing is banter.js's; nothing here names a real paper, person or place beyond the page given.
const INK = '#1d1b17', PAPER = '#efe8d6'

// ---- the numbers box -------------------------------------------------------------------------
const STATS = [
  ['topKmh', 'Top speed', (v) => Math.round(v) + ' km/h'],
  ['peakStars', 'Peak heat', (v) => '★'.repeat(Math.max(0, Math.min(8, Math.round(v))))],
  ['bestHustle', 'Best hustle', (v) => Math.round(v).toLocaleString('en-ZA') + ' pts'],
  ['metres', 'Distance', (v) => (v / 1000).toFixed(1) + ' km'],
  ['escapes', 'Escapes', (v) => String(v)],
  ['rammed', 'Units rammed', (v) => String(v)],
  ['crashes', 'Crashes', (v) => String(v)],
  ['potholes', 'Potholes found', (v) => String(v)],
  ['cameras', 'Cameras flashed', (v) => String(v)],
  ['finesUnpaid', 'Fines unpaid', (v) => String(v)],
  ['airSeconds', 'Airtime', (v) => v.toFixed(1) + ' s'],
  ['driftMetres', 'Drift', (v) => Math.round(v) + ' m'],
  ['threads', 'Gaps threaded', (v) => String(v)],
  ['closePasses', 'Close passes', (v) => String(v)],
  ['convoy', 'Convoy run-ins', (v) => String(v)],
  ['busted', 'Busted', (v) => String(v)],
]
export function statRows(stats = {}) {
  const rows = []
  for (const [key, label, show] of STATS) {
    const v = Number(stats?.[key])
    if (Number.isFinite(v) && v > 0 && rows.length < 8) rows.push([label, show(v)])
  }
  return rows
}

// ---- the photo -------------------------------------------------------------------------------
export function grabFrame(source, width = 800) {
  try {
    const sw = source.width, sh = source.height
    if (!sw || !sh) return null
    const c = document.createElement('canvas')
    c.width = width
    c.height = Math.round((width * sh) / sw)
    c.getContext('2d').drawImage(source, 0, 0, c.width, c.height)
    return c
  } catch {
    return null
  }
}
// Newspaper dots: the picture's darkness as dot size on a 45° screen, a little ink spread and grain.
export function halftone(canvas, source) {
  const g = canvas.getContext('2d')
  if (!g) return false
  const W = canvas.width, H = canvas.height, cell = Math.max(3, Math.round(W / 150))
  const cols = Math.ceil(W / cell) + 2, rows = Math.ceil(H / cell) + 2
  const small = document.createElement('canvas')
  small.width = cols
  small.height = rows
  const s = small.getContext('2d', { willReadFrequently: true })
  try {
    // Cover: fill the frame, cut the overflow.
    const sw = source.videoWidth || source.naturalWidth || source.width, sh = source.videoHeight || source.naturalHeight || source.height
    const k = Math.max(cols / sw, rows / sh)
    s.drawImage(source, (cols - sw * k) / 2, (rows - sh * k) / 2, sw * k, sh * k)
  } catch {
    return false
  }
  let data
  try {
    data = s.getImageData(0, 0, cols, rows).data
  } catch {
    return false
  }
  g.fillStyle = PAPER
  g.fillRect(0, 0, W, H)
  g.fillStyle = INK
  g.save()
  g.translate(W / 2, H / 2)
  g.rotate(Math.PI / 4)
  const R = Math.hypot(W, H) / 2
  for (let y = -R; y < R; y += cell)
    for (let x = -R; x < R; x += cell) {
      // Back to the picture's own pixels to read the tone under this dot.
      const px = (x - y) * Math.SQRT1_2 + W / 2, py = (x + y) * Math.SQRT1_2 + H / 2
      if (px < -cell || py < -cell || px > W + cell || py > H + cell) continue
      const i = (Math.max(0, Math.min(rows - 1, Math.floor(py / cell))) * cols + Math.max(0, Math.min(cols - 1, Math.floor(px / cell)))) * 4
      const lum = (0.3 * data[i] + 0.59 * data[i + 1] + 0.11 * data[i + 2]) / 255
      const r = dotRadius(lum, cell)
      if (r < 0.25) continue
      g.beginPath()
      g.arc(x + cell / 2, y + cell / 2, r, 0, Math.PI * 2)
      g.fill()
    }
  g.restore()
  grain(g, W, H)
  return true
}
// How big a dot is for a tone: none for paper white, touching its neighbours for black.
export function dotRadius(lum, cell) {
  const dark = 1 - Math.max(0, Math.min(1, lum))
  return Math.sqrt(dark) * cell * 0.62
}
function grain(g, W, H) {
  const n = Math.round((W * H) / 90)
  for (let i = 0; i < n; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(29,27,23,0.09)' : 'rgba(239,232,214,0.16)'
    g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 1.5, 1)
  }
}
// The stand-in when there is no photo: a blurred car tearing past a lamp post, lights behind it.
function actionShot(W, H) {
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  const sky = g.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#9a9a9a')
  sky.addColorStop(0.55, '#d8d8d8')
  sky.addColorStop(0.56, '#6a6a6a')
  sky.addColorStop(1, '#3c3c3c')
  g.fillStyle = sky
  g.fillRect(0, 0, W, H)
  // Buildings along the far side.
  g.fillStyle = '#7c7c7c'
  for (let x = 0, k = 1; x < W; x += W * 0.09, k = (k * 7) % 11) g.fillRect(x, H * (0.22 + k * 0.02), W * 0.085, H * 0.4)
  // A lamp post, sharp, and the road's edge.
  g.fillStyle = '#2c2c2c'
  g.fillRect(W * 0.78, H * 0.08, W * 0.012, H * 0.6)
  g.fillRect(W * 0.72, H * 0.08, W * 0.07, H * 0.015)
  g.fillStyle = '#e8e8e8'
  g.fillRect(0, H * 0.83, W, H * 0.012)
  // The car, smeared by its speed: a low wedge drawn over itself, fading backwards.
  const car = (x, a) => {
    g.globalAlpha = a
    g.fillStyle = '#161616'
    g.beginPath()
    g.moveTo(x, H * 0.74)
    g.lineTo(x + W * 0.05, H * 0.6)
    g.lineTo(x + W * 0.17, H * 0.55)
    g.lineTo(x + W * 0.29, H * 0.6)
    g.lineTo(x + W * 0.36, H * 0.66)
    g.lineTo(x + W * 0.37, H * 0.76)
    g.lineTo(x, H * 0.77)
    g.closePath()
    g.fill()
    g.fillStyle = '#9b9b9b'
    g.fillRect(x + W * 0.1, H * 0.6, W * 0.14, H * 0.05)
    g.fillStyle = '#0a0a0a'
    for (const wx of [0.08, 0.29]) {
      g.beginPath()
      g.arc(x + W * wx, H * 0.77, H * 0.065, 0, Math.PI * 2)
      g.fill()
    }
  }
  for (let k = 9; k >= 1; k--) car(W * 0.2 - k * W * 0.035, 0.08)
  car(W * 0.2, 1)
  g.globalAlpha = 1
  // Speed streaks and, far behind, a blue light.
  g.strokeStyle = '#f0f0f0'
  g.lineWidth = 2
  for (let k = 0; k < 7; k++) {
    const y = H * (0.58 + k * 0.03)
    g.beginPath()
    g.moveTo(0, y)
    g.lineTo(W * (0.12 + (k % 3) * 0.04), y)
    g.stroke()
  }
  const blue = g.createRadialGradient(W * 0.04, H * 0.6, 0, W * 0.04, H * 0.6, H * 0.18)
  blue.addColorStop(0, '#ffffff')
  blue.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = blue
  g.fillRect(0, H * 0.4, W * 0.25, H * 0.4)
  return c
}

// ---- the beetle on the masthead (the paper's own mascot, drawn here) --------------------------
const BEETLE = `<svg class="gogga-bug" viewBox="0 0 64 64" aria-hidden="true"><g fill="${INK}">
<ellipse cx="32" cy="38" rx="15" ry="19"/><circle cx="32" cy="16" r="8"/>
<path d="M28 9 Q22 2 15 4 M36 9 Q42 2 49 4" stroke="${INK}" stroke-width="2.4" fill="none" stroke-linecap="round"/>
<path d="M18 30 L6 24 M18 40 L5 40 M19 50 L8 58 M46 30 L58 24 M46 40 L59 40 M45 50 L56 58" stroke="${INK}" stroke-width="3" stroke-linecap="round"/>
</g><path d="M32 21 L32 56" stroke="${PAPER}" stroke-width="1.6"/><circle cx="25" cy="32" r="3" fill="${PAPER}"/><circle cx="39" cy="44" r="2.4" fill="${PAPER}"/><circle cx="28.5" cy="15" r="1.6" fill="${PAPER}"/><circle cx="35.5" cy="15" r="1.6" fill="${PAPER}"/></svg>`

// Inside its own shadow root: the game's page styles (header, aside, footer, h1...) stay out of it.
const CSS = `
:host { all: initial; }
.gogga { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: radial-gradient(ellipse at center, #0b0d12cc, #05060aee); font-family: Georgia, 'Liberation Serif', 'Times New Roman', serif; color: ${INK}; }
.gogga-paper { container-type: inline-size; position: relative; width: min(94vw, 112vh, 1040px); max-height: 96vh; overflow: hidden; padding: 1.6% 2.4% 2%; display: grid; gap: 0.6cqw; box-shadow: 0 2.4cqw 6cqw #000a, 0 0 0 1px #0004;
  background-color: ${PAPER};
  background-image: linear-gradient(180deg, #0000 49.6%, #0000000f 50%, #ffffff22 50.4%, #0000 51%), radial-gradient(ellipse at 50% 40%, #0000 55%, #6b5a3022 100%), url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 .2 0 0 0 0 .18 0 0 0 0 .14 0 0 0 .22 0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23n)'/%3E%3C/svg%3E");
  animation: gogga-spin 1.15s cubic-bezier(.2,.75,.25,1) both; transform-origin: 50% 50%; rotate: -1.2deg; }
@keyframes gogga-spin { from { transform: rotate(-1440deg) scale(0.02); } 82% { transform: rotate(4deg) scale(1.04); } to { transform: none; } }
@media (prefers-reduced-motion: reduce) { .gogga-paper { animation: gogga-fade .4s ease both; rotate: none; } }
@keyframes gogga-fade { from { opacity: 0; } }
.gogga-ears { display: flex; justify-content: space-between; align-items: center; font: 600 1.35cqw/1 Barlow, sans-serif; letter-spacing: .12em; text-transform: uppercase; border-bottom: .12cqw solid ${INK}; padding-bottom: .5cqw; }
.gogga-ears em { font: italic 1.45cqw/1 Georgia, serif; letter-spacing: 0; text-transform: none; }
.gogga-mast { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: 1.2cqw; }
.gogga-mast h1 { margin: 0; text-align: center; font: 900 8.2cqw/0.9 'Old English Text MT', 'UnifrakturMaguntia', Georgia, 'Liberation Serif', serif; letter-spacing: -0.02em; white-space: nowrap; transform: scaleY(1.08); }
.gogga-bug { width: 6.6cqw; height: 6.6cqw; }
.gogga-bug.flip { transform: scaleX(-1); }
.gogga-rule { display: flex; justify-content: space-between; border-block: .35cqw double ${INK}; padding: .35cqw 0; font: 600 1.25cqw/1 Barlow, sans-serif; letter-spacing: .14em; text-transform: uppercase; }
.gogga-head { margin: .4cqw 0 0; font: 800 7cqw/0.92 Barlow, 'Arial Narrow', sans-serif; text-transform: uppercase; letter-spacing: -0.01em; text-align: center; text-wrap: balance; }
.gogga-sub { margin: 0; text-align: center; font: italic 2.2cqw/1.15 Georgia, serif; }
.gogga-body { display: grid; grid-template-columns: 1.55fr 1fr; gap: 1.6cqw; border-top: .12cqw solid ${INK}; padding-top: 1cqw; min-height: 0; }
.gogga-photo { position: relative; margin: 0; display: grid; gap: .5cqw; align-content: start; }
.gogga-photo canvas { width: 100%; aspect-ratio: 16 / 9; display: block; border: .12cqw solid ${INK}; filter: contrast(1.05); }
.gogga-photo figcaption { font: italic 1.45cqw/1.2 Georgia, serif; }
.gogga-photo figcaption b { font: 600 1.3cqw/1 Barlow, sans-serif; letter-spacing: .1em; text-transform: uppercase; margin-right: .5em; }
.gogga-side { display: grid; gap: 1.1cqw; align-content: start; }
.gogga-story h3 { margin: 0 0 .5cqw; font: 800 2.45cqw/0.98 Barlow, sans-serif; text-transform: uppercase; }
.gogga-text { display: grid; gap: .5cqw; margin: 0; }
.gogga-text i { display: block; height: .5cqw; background: repeating-linear-gradient(90deg, #1d1b1799 0 .9cqw, #0000 .9cqw 1.25cqw, #1d1b1766 1.25cqw 2.6cqw, #0000 2.6cqw 3cqw); border-radius: 1px; }
.gogga-quote { margin: 0; border-left: .5cqw solid ${INK}; padding: .2cqw 0 .2cqw 1cqw; font: italic 2cqw/1.15 Georgia, serif; }
.gogga-quote cite { display: block; margin-top: .5cqw; font: 600 1.2cqw/1.2 Barlow, sans-serif; letter-spacing: .08em; text-transform: uppercase; font-style: normal; }
.gogga-inside { border-top: .35cqw double ${INK}; padding-top: .5cqw; }
.gogga-inside h4 { margin: 0 0 .4cqw; font: 800 1.6cqw/1 Barlow, sans-serif; letter-spacing: .14em; text-transform: uppercase; }
.gogga-inside div { display: flex; justify-content: space-between; border-bottom: .1cqw dotted #1d1b1788; font: 1.45cqw/1.3 Georgia, serif; }
.gogga-inside b { font: 600 1.6cqw/1.2 Barlow, sans-serif; }
.gogga-foot { display: grid; grid-template-columns: 1.55fr 1fr; gap: 1.6cqw; border-top: .35cqw double ${INK}; padding-top: .9cqw; }
.gogga-foot h4 { margin: 0 0 .5cqw; font: 800 1.6cqw/1 Barlow, sans-serif; letter-spacing: .14em; text-transform: uppercase; }
.gogga-stats dl { margin: 0; display: grid; grid-template-columns: repeat(2, 1fr); column-gap: 2cqw; row-gap: .35cqw; }
.gogga-stats div { display: flex; justify-content: space-between; gap: 1cqw; border-bottom: .1cqw dotted #1d1b1788; font: 1.45cqw/1.25 Georgia, serif; }
.gogga-stats dd { margin: 0; font: 600 1.6cqw/1.2 Barlow, sans-serif; }
.gogga-ad { border: .2cqw solid ${INK}; padding: .7cqw 1cqw; font: 1.5cqw/1.25 Georgia, serif; background: #fff8; }
.gogga-close { position: absolute; right: 2.4%; bottom: 1.6%; border: .2cqw solid ${INK}; background: ${INK}; color: ${PAPER}; font: 800 italic 1.7cqw/1 Barlow, sans-serif; letter-spacing: .06em; text-transform: uppercase; padding: .8cqw 1.6cqw; cursor: pointer; rotate: -2deg; box-shadow: .4cqw .4cqw 0 #1d1b1755; }
.gogga-close:hover, .gogga-close:focus-visible { background: #c8102e; border-color: #c8102e; outline: none; }
.gogga-stamp { position: absolute; right: 4%; top: 7%; white-space: nowrap; padding: .6cqw 1.4cqw; border: .45cqw solid #c8102ecc; color: #c8102ecc; font: 800 italic 2.6cqw/1 Barlow, sans-serif; letter-spacing: .1em; text-transform: uppercase; rotate: 9deg; mix-blend-mode: multiply; animation: gogga-stamp .35s 1.2s cubic-bezier(.3,1.6,.5,1) both; }
@keyframes gogga-stamp { from { opacity: 0; scale: 2.4; } }
@media (prefers-reduced-motion: reduce) { .gogga-stamp { animation: none; } }
`


const el = (tag, cls, text) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = String(text)
  return e
}

export function showFrontPage(root, page = {}, { onClose = null, photo = null } = {}) {
  const host = document.createElement('div')
  host.className = 'gogga-host'
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = CSS
  shadow.append(style)
  const wrap = el('div', 'gogga')
  wrap.setAttribute('role', 'dialog')
  wrap.setAttribute('aria-modal', 'true')
  wrap.setAttribute('aria-label', (page.paper ?? 'The Daily Gogga') + ': ' + (page.headline ?? ''))
  const paper = el('article', 'gogga-paper')
  // Ears: price, motto, date.
  const ears = el('div', 'gogga-ears')
  ears.append(el('span', '', page.price ?? 'R7.50'), el('em', '', page.motto ?? ''), el('span', '', page.date ?? today()))
  const mast = el('header', 'gogga-mast')
  const h1 = el('h1', '', page.paper ?? 'THE DAILY GOGGA')
  mast.insertAdjacentHTML('beforeend', BEETLE)
  mast.append(h1)
  mast.insertAdjacentHTML('beforeend', BEETLE.replace('class="gogga-bug"', 'class="gogga-bug flip"'))
  const rule = el('div', 'gogga-rule')
  rule.append(el('span', '', 'Late final'), el('span', '', 'Jozi edition'), el('span', '', 'Street sport · Traffic · Crime'))
  const head = el('h2', 'gogga-head', page.headline ?? '')
  const sub = el('p', 'gogga-sub', page.sub ?? '')
  // The photo and the side column.
  const body = el('div', 'gogga-body')
  const fig = el('figure', 'gogga-photo')
  const canvas = document.createElement('canvas')
  canvas.width = 800
  canvas.height = 450
  fig.append(canvas)
  const cap = el('figcaption')
  cap.append(el('b', '', 'Picture: reader'), document.createTextNode(page.photo ?? ''))
  fig.append(cap)
  const side = el('aside', 'gogga-side')
  for (const [k, story] of (page.stories ?? []).slice(0, 2).entries()) {
    const sec = el('section', 'gogga-story')
    sec.append(el('h3', '', story), column(k ? 4 : 6, k))
    side.append(sec)
  }
  if (page.quote?.text) {
    const q = el('blockquote', 'gogga-quote', page.quote.text)
    q.append(el('cite', '', page.quote.by ? '— ' + page.quote.by : ''))
    side.append(q)
  }
  // The index of the inside pages fills the column under a short front page.
  const inside = el('section', 'gogga-inside')
  inside.append(el('h4', '', 'Inside'))
  for (const [what, n] of INSIDE.slice(0, (page.stories?.length ?? 0) >= 2 ? 3 : INSIDE.length)) {
    const row = el('div')
    row.append(el('span', '', what), el('b', '', n))
    inside.append(row)
  }
  side.append(inside)
  body.append(fig, side)
  // Foot: the numbers and the classifieds.
  const foot = el('footer', 'gogga-foot')
  const box = el('section', 'gogga-stats')
  box.append(el('h4', '', 'By the numbers'))
  const dl = el('dl')
  for (const [label, value] of statRows(page.stats)) {
    const row = el('div')
    row.append(el('dt', '', label), el('dd', '', value))
    dl.append(row)
  }
  box.append(dl)
  const ad = el('section', 'gogga-ad')
  ad.append(el('h4', '', 'Classifieds'), el('p', '', page.ad ?? ''))
  ad.lastChild.style.margin = '0'
  foot.append(box, ad)
  const stamp = page.stats?.busted ? el('div', 'gogga-stamp', 'Busted') : page.stats?.escapes ? el('div', 'gogga-stamp', 'Still at large') : null
  const close = el('button', 'gogga-close', 'Back to the streets ›')
  close.type = 'button'
  paper.append(ears, mast, rule, head, sub, body, foot, close)
  if (stamp) fig.append(stamp)
  wrap.append(paper)
  shadow.append(wrap)
  ;(root ?? document.body).append(host)
  // The picture: the photo given, or the stand-in, as dots.
  if (typeof photo === 'string') {
    const img = new Image()
    img.onload = () => halftone(canvas, img) || halftone(canvas, actionShot(800, 450))
    img.onerror = () => halftone(canvas, actionShot(800, 450))
    img.src = photo
  } else if (!photo || !halftone(canvas, photo)) halftone(canvas, actionShot(800, 450))
  // Closing: the button or a key. The keys stop here, so the car does not take them too.
  let open = true
  const keys = (e) => {
    if (!open) return
    if (['Enter', 'Escape', ' ', 'Spacebar'].includes(e.key)) {
      e.preventDefault()
      e.stopImmediatePropagation()
      if (e.type === 'keydown' && !e.repeat) shut()
    }
  }
  function shut() {
    if (!open) return
    open = false
    removeEventListener('keydown', keys, true)
    removeEventListener('keyup', keys, true)
    host.remove()
    onClose?.()
  }
  addEventListener('keydown', keys, true)
  addEventListener('keyup', keys, true)
  close.addEventListener('click', shut)
  // Focus once the paper has landed, so a held key does not close it on arrival.
  setTimeout(() => open && close.focus({ preventScroll: true }), 900)
  return { el: host, close: shut }
}

const INSIDE = [['Traffic', '3'], ['Crime', '5'], ['Taxi rank news', '8'], ['Potholes of the week', '11'], ['Classifieds', '14'], ['Sport', '22']]
// Body copy, as grey lines of type: the paper is for the headlines.
function column(lines, seed) {
  const p = el('p', 'gogga-text')
  for (let i = 0; i < lines; i++) {
    const line = el('i')
    const last = i === lines - 1
    line.style.width = last ? 40 + ((seed * 17 + i * 13) % 30) + '%' : 100 - ((seed * 7 + i * 11) % 9) + '%'
    p.append(line)
  }
  return p
}
function today() {
  try {
    return new Date().toLocaleDateString('en-ZA', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
  } catch {
    return ''
  }
}
