// What the taxi trade shows on the road (taxiwork.js decides what): the strip with the seats, the fares and the mood,
// the hand somebody holds up at the kerb, the ring where a passenger wants to get out, the board at a rank and the grill
// where the associations talk.
// Everything here is made once and moved; nothing is built while driving.
//
//   const view = createTaxiView(h)
//   view.strip({ seats, taken, next, fares, mood, text, tone, bar })   or view.strip(null)
//   view.hands([{ x, y, z, sign, word, good }])    y: above the head. good: the sign of your own line
//   view.ring(x, z)  or  view.ring(null)
//   view.rank({ x, z, h, name, line, colour, band })  or  view.rank(null)      band: small, in the coloured bar on top
//   view.grill({ x, z, h, board })  or  view.grill(null)       the fire they talk at, and its board
//   view.curtain(title, text)  or  view.curtain(null)          the screen goes dark and says why
//   view.frame(dt, night), view.dispose()
import * as THREE from './three.module.min.js'
import { SEATS, MOST } from './taxi.js'

const { abs, hypot, min, max, sin, round, PI } = Math
const STEEL = 0x3a4048, MEAT = 0x5a2f1c

// The three signs of the hand, drawn: a finger up, a finger down, and a hand held as if there were an orange in it.
const FINGER = '<rect x="8.6" y="13.4" width="15" height="14.4" rx="5"/><rect x="9.4" y="2.6" width="5" height="17" rx="2.5"/><path d="M15.2 13.8v5.4M19.2 14v5" fill="none" stroke="#071220" stroke-width="1.3"/>'
const HANDS = {
  up: '<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true">' + FINGER + '</svg>',
  down: '<svg viewBox="0 0 32 32" fill="currentColor" aria-hidden="true"><g transform="rotate(180 16 16)">' + FINGER + '</g></svg>',
  cup: '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-linecap="round" aria-hidden="true"><circle cx="16" cy="10.6" r="5.6" fill="#ff9a2e" stroke="none"/><path d="M5.6 9.4C4.8 25 27.2 25 26.4 9.4" stroke-width="5"/><path d="M16 22.6v5.6" stroke-width="6.4"/></svg>',
}
export const MOODS = [[85, 'Singing'], [65, 'Happy'], [45, 'Fine'], [25, 'Grumbling'], [0, 'Angry']]
export const moodWord = (n) => MOODS.find(([at]) => n >= at)[1]

export function createTaxiView(h) {
  const { root, el, scene, camera, canvas, city, ground, money, random } = h
  let spit = 0

  // ---- the strip ------------------------------------------------------------------------------------------------
  const strip = el('div')
  strip.id = 'rw-taxi'
  strip.hidden = true
  strip.setAttribute('role', 'group')
  strip.setAttribute('aria-label', 'The taxi')
  const seats = el('div', 'tx-seats'), dots = [], fares = el('b', 'tx-fares'), mood = el('span', 'tx-mood'), fill = el('span'), word = el('span', 'tx-word'), row = el('div', 'tx-row'), line = el('div', 'tx-next'), bar = el('div', 'tx-bar'), barFill = el('span')
  for (let i = 0; i < MOST; i++) { const d = el('span'); dots.push(d); seats.append(d) }
  mood.append(fill)
  row.append(fares, mood, word)
  bar.append(barFill)
  strip.append(seats, row, line, bar)
  root.append(strip)
  const was = {}
  const put = (key, value, fn) => { if (was[key] !== value) { was[key] = value; fn(value) } }

  // ---- hands at the kerb ----------------------------------------------------------------------------------------
  const hands = [0, 1].map(() => {
    const box = el('div', 'tx-hand'), pic = el('span', 'tx-pic'), text = el('b')
    box.append(pic, text)
    box.hidden = true
    root.append(box)
    return { box, pic, text, sign: '', word: null }
  })
  const at = new THREE.Vector3()

  // ---- the ring and the board -------------------------------------------------------------------------------------
  // Light that rises out of the kerb and is gone at the height of a roof: seen from a block away, not in the way close by.
  const glow = document.createElement('canvas')
  glow.width = 4
  glow.height = 64
  const paint_ = glow.getContext('2d'), up = paint_.createLinearGradient(0, 64, 0, 0)
  up.addColorStop(0, '#ffffffff')
  up.addColorStop(0.12, '#ffffff99')
  up.addColorStop(0.5, '#ffffff33')
  up.addColorStop(1, '#ffffff00')
  paint_.fillStyle = up
  paint_.fillRect(0, 0, 4, 64)
  const light = new THREE.CanvasTexture(glow), gold = new THREE.MeshBasicMaterial({ color: 0xffce38, map: light, transparent: true, opacity: 0.6, side: THREE.DoubleSide, depthWrite: false, toneMapped: false })
  const ring = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.3, 4.4, 24, 1, true), gold)
  ring.visible = false
  scene.add(ring)
  const steel = new THREE.MeshBasicMaterial({ color: STEEL }), plate = new THREE.PlaneGeometry(2.1, 0.79), pole = new THREE.BoxGeometry(0.1, 2.44, 0.1), back = new THREE.BoxGeometry(2.16, 0.85, 0.05)
  // A board on a pole: one for the rank near the car, one for the grill where the associations talk.
  function signpost() {
    const face = document.createElement('canvas')
    face.width = 512
    face.height = 192
    const map = new THREE.CanvasTexture(face), front = new THREE.MeshBasicMaterial({ map }), group = new THREE.Group()
    map.colorSpace = THREE.SRGBColorSpace
    map.anisotropy = 4
    for (const side of [1, -1]) {
      const p = new THREE.Mesh(plate, front)
      p.position.set(0, 2.85, 0.03 * side)
      if (side < 0) p.rotation.y = PI
      group.add(p)
    }
    const slab = new THREE.Mesh(back, steel), post = new THREE.Mesh(pole, steel)
    slab.position.y = 2.85
    post.position.set(0, 1.22, 0)
    group.add(slab, post)
    group.visible = false
    scene.add(group)
    let shown = ''
    function paint({ name, line, colour, band = '' }) {
      const g = face.getContext('2d')
      g.fillStyle = '#0b1220'
      g.fillRect(0, 0, 512, 192)
      g.fillStyle = colour
      g.fillRect(0, 0, 512, 38)
      g.fillRect(0, 172, 512, 20)
      g.textAlign = 'center'
      g.textBaseline = 'middle'
      g.font = '700 25px Space, sans-serif'
      g.fillText(line, 256, 146, 480)
      g.fillStyle = '#0b1220'
      g.fillText(band.toUpperCase(), 256, 20, 480)
      g.fillStyle = '#ffffff'
      let size = 74
      do { g.font = 'italic 800 ' + size + 'px Barlow, sans-serif'; size -= 4 } while (size > 26 && g.measureText(name.toUpperCase()).width > 470)
      g.fillText(name.toUpperCase(), 256, 90)
      map.needsUpdate = true
    }
    return {
      put(r) {
        group.visible = !!r
        if (!r) return
        const key = [r.name, r.line, r.colour, r.band].join('|')
        if (key !== shown) { shown = key; paint(r) }
        group.position.set(r.x, ground(r.x, r.z), r.z)
        group.rotation.y = -r.h
      },
      light: (k) => front.color.setScalar(k),
      dispose() { scene.remove(group); front.dispose(); map.dispose() },
    }
  }
  const rank = signpost(), eatery = signpost()
  // Half a drum on four legs with a fire in it, and the table beside it.
  const fire = new THREE.Group(), hot = new THREE.MeshBasicMaterial({ color: 0xff6a1f, toneMapped: false }), meat = new THREE.MeshBasicMaterial({ color: MEAT })
  const parts = [[new THREE.CylinderGeometry(0.34, 0.34, 1.2, 12, 1, false, PI, PI).rotateZ(PI / 2), steel, [0, 0.92, 0]], [new THREE.BoxGeometry(1.14, 0.03, 0.6), hot, [0, 0.89, 0]], [new THREE.BoxGeometry(1.15, 0.05, 0.75), steel, [1.75, 0.76, 0.1]]]
  const leg = new THREE.BoxGeometry(0.05, 0.72, 0.05), chop = new THREE.BoxGeometry(0.2, 0.05, 0.13)
  for (const x of [-0.5, 0.5, 1.3, 2.2]) for (const z of [-0.22, 0.24]) parts.push([leg, steel, [x, 0.36, z]])
  for (const [x, z] of [[-0.35, 0.1], [-0.1, -0.12], [0.12, 0.13], [0.36, -0.05], [1.6, 0.1]]) parts.push([chop, meat, [x, x > 1 ? 0.81 : 0.93, z]])
  for (const [shape, look, [x, y, z]] of parts) { const m = new THREE.Mesh(shape, look); m.position.set(x, y, z); fire.add(m) }
  fire.visible = false
  scene.add(fire)

  // ---- a dark moment ------------------------------------------------------------------------------------------------
  const curtain = el('div'), said = el('strong'), more = el('p')
  curtain.id = 'rw-curtain'
  curtain.append(said, more)
  root.append(curtain)

  return {
    strip(s) {
      if (strip.hidden !== !s) strip.hidden = !s
      if (!s) return
      put('seats', s.taken + '/' + s.next + '/' + s.seats, () => dots.forEach((d, i) => {
        // From the left: who gets out next, who rides on, the free seats, and past fifteen the ones who should not be there.
        d.className = i >= s.taken ? '' : i >= SEATS ? 'over' : i < s.next ? 'next' : 'on'
        d.hidden = i >= max(SEATS, s.taken)
      }))
      put('label', s.taken, (n) => seats.setAttribute('aria-label', n + ' of ' + SEATS + ' seats taken'))
      put('fares', money(s.fares), (t) => { fares.textContent = t })
      put('mood', round(s.mood), (n) => { fill.style.transform = 'scaleX(' + n / 100 + ')'; mood.className = 'tx-mood ' + (n >= 65 ? 'good' : n >= 45 ? 'fair' : 'bad') })
      put('word', moodWord(s.mood), (t) => { word.textContent = t })
      put('text', s.text ?? '', (t) => { line.textContent = t; line.hidden = !t })
      put('tone', s.tone ?? '', (t) => { line.className = 'tx-next ' + t })
      put('bar', s.bar === undefined ? null : round(s.bar * 60) / 60, (n) => { bar.hidden = n === null; if (n !== null) barFill.style.transform = 'scaleX(' + min(1, max(0, n)) + ')' })
    },
    hands(list) {
      hands.forEach((b, i) => {
        const o = list[i]
        if (!o) { if (!b.box.hidden) b.box.hidden = true; return }
        at.set(o.x, o.y, o.z).project(camera)
        const off = at.z > 1 || abs(at.x) > 1.05 || abs(at.y) > 1.05 || city.blocked(camera.position.x, camera.position.z, o.x, o.z, 2.2, false)
        if (b.box.hidden !== off) b.box.hidden = off
        if (off) return
        if (b.sign !== o.sign) { b.sign = o.sign; b.pic.innerHTML = HANDS[o.sign] }
        if (b.word !== o.word) { b.word = o.word; b.text.textContent = o.word; b.text.hidden = !o.word }
        const cls = 'tx-hand' + (o.good ? ' good' : '')
        if (b.box.className !== cls) b.box.className = cls
        b.box.style.transform = 'translate(' + (((at.x + 1) / 2) * canvas.clientWidth).toFixed(1) + 'px, ' + (((1 - at.y) / 2) * canvas.clientHeight).toFixed(1) + 'px) translate(-50%, -100%)'
      })
    },
    ring(x, z, y) {
      ring.visible = x !== null && x !== undefined
      if (ring.visible) ring.position.set(x, (Number.isFinite(y) ? y : city.surface(x, z, ground(x, z) + 1).y) + 2.2, z)
    },
    rank: rank.put,
    grill(g) {
      eatery.put(g?.board ?? null)
      fire.visible = !!g
      if (!g) return
      fire.position.set(g.x, ground(g.x, g.z), g.z)
      fire.rotation.y = -g.h
    },
    // The screen goes dark over something nobody needs to see, and says what it was.
    curtain(title, text = '') {
      curtain.classList.toggle('on', !!title)
      if (title) { said.textContent = title; more.textContent = text }
    },
    frame(dt, night, now) {
      // The boards are lit from above at night, not bright as day.
      const lit = 1 - 0.38 * min(1, night)
      rank.light(lit)
      eatery.light(lit)
      steel.color.setHex(STEEL).multiplyScalar(lit)
      if (fire.visible) {
        meat.color.setHex(MEAT).multiplyScalar(lit)
        hot.color.setRGB(1, 0.34 + 0.09 * sin(now * 7) * sin(now * 2.3), 0.1)
        if ((spit -= dt) < 0) { spit = 0.5 + random(); h.sparks.emit(fire.position.x, fire.position.y + 1, fire.position.z, 0, 0, 0.12) }
      }
      if (ring.visible) gold.opacity = (0.72 + 0.16 * sin(now * 4)) * min(1, 0.25 + hypot(ring.position.x - h.car.x, ring.position.z - h.car.z) / 45)
    },
    dispose() {
      strip.remove()
      curtain.remove()
      for (const b of hands) b.box.remove()
      scene.remove(ring, fire)
      rank.dispose()
      eatery.dispose()
      for (const x of [ring.geometry, gold, light, plate, pole, back, steel, hot, meat, ...new Set(parts.map(([shape]) => shape))]) x.dispose()
    },
  }
}
