// What Sbu sees when he has had too much of something, and nobody else does.
//
//   Mushrooms   hit a building and the car drives straight up it, imaginary KSS cars behind. Everybody
//               else (the traffic, the police, the other players online) sees a car stuck in a wall with its
//               wheels turning. Giant hadedas, too.
//   Dagga       two in a row and the tokoloshes come out: small, quick, and worth points.
//   Drink       from properly drunk, ghost taxis come at you. They are not there. The real ones still are.
//
// None of it touches the world: this file draws its own things, and moves the car's mesh and the camera only
// while the wall lasts. The host keeps the real car still (held), sends its real place online, and decides
// what it cost: driving like this is a crime, and the host charges for it (onWake).
//
//   const v = createVisions({ scene, root, storage, makeCar(vehicle), say, cue, pay, onWake, random })
//   v.took(effect, level)      something was taken: 'trip' | 'mellow' | 'drunk'. The anime moment, then the vision
//   v.crash({ x, y, z, nx, nz, impact, length })   the real car met a building (n: from the wall to the car). True: up it goes
//   v.frame(dt, { car, input: { gas, brake, dir }, feel, busy, ground(x, z) })
//   v.draw(mesh, camera, dt)   after the host's own camera. True while the wall has the view
//   v.held                     the host's car must stand still (and online shows its wheels turning)
//   v.wake(why)                'busted' | 'left': cut it short
//   v.next()                   the next of Bra Zakes's jobs, or null; v.start(id); v.active; v.done
//   v.again()                  one of them once more for half the pay when all are done, or null; v.start(id, true)
//   v.dispose()
import * as THREE from './three.module.min.js'

const { sin, cos, abs, min, max, hypot, floor, PI } = Math
const clamp = (v, a, b) => max(a, min(b, v))
export const TOWER = { height: 900, half: 13, lives: 5, top: 46, start: 3 }
export const NEEDED = 0.35 // how strong the mushrooms must be (trip.js feel().trip) before a wall is a road
export const HIT = 4.5 // m/s into the wall
export const SWARMS = {
  tokoloshes: { n: 14, time: 60, reach: 2.4, points: 100, title: 'TOKOLOSHES', sub: 'Drive through them. Mind the real people.', hue: 95 },
  hadedas: { n: 9, time: 60, reach: 3, points: 150, title: 'HAA-HAA-HADEDA', sub: 'Giant hadedas. Chase them out of the road.', hue: 300 },
  taxis: { n: 7, time: 60, reach: 2.2, points: 200, title: 'GHOST TAXIS', sub: 'They are not there. Dodge them anyway.', hue: 200, dodge: true },
}

// Bra Zakes's jobs, in order. goal: how many of the swarm, or 'top' of the wall (with shrooms picked on the way).
export const JOBS = [
  { id: 'zol', title: 'Zol and behold', gives: { dagga: 2 }, needs: 'tokoloshes', goal: 12, pay: 2500,
    text: 'Heita ntwana, it’s Bra Zakes. Two bankies of the good ntsangu are in your car. Smoke both, then tell me what is running in the road. Knock down twelve.' },
  { id: 'phuza', title: 'Phuza Friday', gives: { umqombothi: 3 }, needs: 'taxis', goal: 10, pay: 4000,
    text: 'Zakes again. Three cartons of umqombothi, from my gogo. When the taxis start coming at you, dodge ten. If one hits you and nothing happens, it was not a taxi.' },
  { id: 'hadeda', title: 'Hadeda hour', gives: { shrooms: 1 }, needs: 'hadedas', goal: 10, pay: 5000,
    text: 'Ntwana. One tub of mushrooms under your seat. The birds get big. Chase away ten before they wake the whole kasi.' },
  { id: 'wall', title: 'Straight up', gives: { shrooms: 2 }, needs: 'wall', goal: 0, pay: 9000,
    text: 'Listen carefully. Eat, wait for the colours, then drive into a building like it owes you zaka. The road goes up. Get to the roof.' },
  { id: 'buffet', title: 'The full buffet', gives: { shrooms: 2 }, needs: 'wall', goal: 14, pay: 16000,
    text: 'Last one, skhokho. Same wall, but bring me fourteen golden mushrooms off it on the way to the roof. Amagata will be behind you. Or will they?' },
]
// The same jobs once more. He has told the story to everybody by then.
export const AGAIN = {
  zol: 'Ntwana, they still talk about that Friday at the rank. Two bankies, in your car already. Same thing: knock down twelve of whatever runs in the road.',
  phuza: 'Zakes here. Gogo brewed again, and nobody else can drive after it. Three cartons. Dodge ten taxis, the ones that are not there.',
  hadeda: 'The birds are back, ntwana. One tub, under the seat. Chase away ten. You know how they get.',
  wall: 'My cousin does not believe me about the building. Eat, wait for the colours, drive up it. I will film from the bottom.',
  buffet: 'The full buffet, one more time. Fourteen golden mushrooms and the roof. After this we both drink water for a week.',
}
const KEY = 'need-for-kassie:visions:1'

const SHOUTS = {
  trip: ['HAIBO!!', 'YOH YOH YOH!', 'KUYANYAKAZA!!'], // it is all moving
  mellow: ['PHOLA…', 'MOJA…', 'SHAP SHAP…'],
  drunk: ['HIC!', 'DRONK!!', 'BABALAAS LOADING…'],
}
const CSS = `
:host { all: initial }
.cut { position: fixed; inset: 0; z-index: 50; pointer-events: none; overflow: hidden; font-family: Impact, 'Barlow Condensed', 'Arial Narrow', sans-serif }
.lines { position: absolute; inset: -30%; background: repeating-conic-gradient(from 0deg, hsla(var(--h), 100%, 60%, .85) 0 3deg, hsla(calc(var(--h) + 50), 100%, 12%, .8) 3deg 7deg);
  animation: spin 1.7s linear both, fade 1.7s both; -webkit-mask: radial-gradient(circle, transparent 24%, #000 52%); mask: radial-gradient(circle, transparent 24%, #000 52%) }
.band { position: absolute; left: -10%; right: -10%; top: 30%; height: 36%; background: #0b0b12; border-block: 8px solid #fff; transform: skewY(-4deg);
  animation: slam 1.7s cubic-bezier(.1, 1, .2, 1) both; overflow: hidden }
.band svg { position: absolute; left: 50%; top: 50%; height: 118%; overflow: visible; transform: translate(-50%, -50%) skewY(4deg) }
.shout { position: absolute; left: 0; right: 0; top: 65%; text-align: center; font-size: clamp(48px, 11vw, 150px); line-height: 1; color: #fff; -webkit-text-stroke: 3px #0b0b12;
  text-shadow: 6px 6px 0 hsl(var(--h), 100%, 55%), 12px 12px 0 #0b0b12; transform: rotate(-5deg); animation: pop 1.7s cubic-bezier(.2, 1.6, .4, 1) both }
.pupil { transform-box: fill-box; transform-origin: center; animation: spin 1s linear infinite }
.hud { position: fixed; left: 50%; top: 152px; transform: translateX(-50%); z-index: 40; pointer-events: none; text-align: center; color: #fff; font: 800 15px/1.3 system-ui, sans-serif;
  text-shadow: 0 2px 6px #000, 0 0 14px hsl(var(--h), 100%, 50%) }
.hud b { display: block; font: 400 30px/1.05 Impact, 'Arial Narrow', sans-serif; letter-spacing: .04em; color: hsl(var(--h), 100%, 72%) }
.white { position: fixed; inset: 0; z-index: 51; background: #fff; pointer-events: none; animation: fade .9s both }
@keyframes spin { to { transform: rotate(50deg) } }
@keyframes fade { 0%, 60% { opacity: 1 } 100% { opacity: 0 } }
@keyframes slam { 0% { transform: skewY(-4deg) scaleY(0) } 14%, 78% { transform: skewY(-4deg) scaleY(1) } 100% { transform: skewY(-4deg) scaleY(0) } }
@keyframes pop { 0% { opacity: 0; transform: rotate(-14deg) scale(2.6) } 16%, 78% { opacity: 1; transform: rotate(-5deg) scale(1) } 100% { opacity: 0; transform: rotate(-3deg) scale(1.15) } }
@media (prefers-reduced-motion: reduce) { .lines, .pupil { animation: fade 1.7s both } .shout, .band { animation: fade 1.7s both } }
`
// Sbu's eyes, close up, with a spiral for a pupil (dagga: half shut; drink: one going its own way).
function eyes(kind) {
  const spiral = 'M0 0C4-6 12-2 9 6S-8 14-12 3-4-18 9-15 26 4 18 19'
  const eye = (x, y, lid) =>
    '<g transform="translate(' + x + ' ' + y + ')"><path d="M-62 4Q0-52 62-4Q20 42-62 4Z" fill="#fff"/><circle r="27" fill="' + (kind === 'mellow' ? '#8a2f2f' : '#3a1c0c') + '"/>' +
    '<g class="pupil"><path d="' + spiral + '" fill="none" stroke="#ffe04a" stroke-width="5" stroke-linecap="round"/></g><circle cx="-10" cy="-11" r="6" fill="#fff"/>' +
    (lid ? '<path d="M-66 6Q0-60 66-6L62 ' + (lid - 20) + 'Q0 ' + (lid - 26) + '-62 ' + (lid - 8) + 'Z" fill="#6b3f22"/>' : '') +
    '<path d="M-70 -' + (lid ? 34 : 50) + 'Q0-86 70-' + (lid ? 40 : 58) + '" fill="none" stroke="#120a06" stroke-width="13" stroke-linecap="round"/></g>'
  const lid = kind === 'mellow' ? 26 : kind === 'drunk' ? 16 : 0
  return '<svg viewBox="-190 -90 380 180" aria-hidden="true"><rect x="-900" y="-140" width="1800" height="280" fill="#8a5230"/><path d="M-14 70Q0 92 14 70" fill="none" stroke="#4a2a16" stroke-width="6"/>' +
    eye(-88, 0, lid) + eye(88, kind === 'drunk' ? 14 : 0, kind === 'trip' ? 0 : lid) + '<path d="M150-60q14 22 0 34q-14-12 0-34" fill="#8fdcff"/></svg>'
}

export function createVisions({ scene, root = globalThis.document?.body, storage = null, makeCar = () => new THREE.Group(), say = () => {}, cue = () => {}, pay = () => {},
  onWake = () => {}, random = Math.random } = {}) {
  let saved = { done: [], best: 0, seen: [] }
  try {
    const s = JSON.parse(storage?.getItem(KEY) ?? 'null')
    if (s) saved = { done: Array.isArray(s.done) ? s.done.filter((id) => JOBS.some((j) => j.id === id)) : [], best: max(0, +s.best || 0), seen: [] }
  } catch {}
  const save = () => { try { storage?.setItem(KEY, JSON.stringify({ done: saved.done, best: saved.best })) } catch {} }
  let job = null, wall = null, swarm = null, clock = 0, rest = 0, wantSwarm = null
  const kept = [] // geometries and materials to dispose of
  const keep = (x) => (kept.push(x), x)

  // ---- the page: the anime moment and one line of score ------------------------------------------
  let shadow = null, hud = null, hudText = ''
  if (root && globalThis.document) {
    const host = document.createElement('div')
    shadow = host.attachShadow({ mode: 'open' })
    shadow.innerHTML = '<style>' + CSS + '</style><div class="hud" hidden><b></b><span></span></div>'
    hud = shadow.querySelector('.hud')
    root.append(host)
  }
  const later = new Set()
  const drop = (el, ms) => { const id = setTimeout(() => { later.delete(id); el.remove() }, ms); later.add(id) }
  function anime(kind, shout, hue) {
    cue('vision-cut')
    if (!shadow) return
    const el = document.createElement('div')
    el.className = 'cut'
    el.style.setProperty('--h', hue)
    el.innerHTML = '<div class="lines"></div><div class="band">' + eyes(kind) + '</div><div class="shout"></div>'
    el.querySelector('.shout').textContent = shout
    shadow.append(el)
    drop(el, 1750)
  }
  function white() {
    if (!shadow) return
    const el = document.createElement('div')
    el.className = 'white'
    shadow.append(el)
    drop(el, 950)
  }
  function show(title, line, hue) {
    if (!hud) return
    const text = title + '|' + line
    if (text === hudText) return
    hudText = text
    hud.hidden = !title
    hud.style.setProperty('--h', hue ?? 50)
    hud.firstChild.textContent = title
    hud.lastChild.textContent = line
  }

  // ---- shapes ------------------------------------------------------------------------------------
  const flat = (color, more = {}) => keep(new THREE.MeshBasicMaterial({ color, fog: false, ...more }))
  let shapes = null
  function kit() {
    if (shapes) return shapes
    const ball = keep(new THREE.SphereGeometry(1, 14, 10)), cone = keep(new THREE.ConeGeometry(1, 1, 12)), box = keep(new THREE.BoxGeometry(1, 1, 1)), rod = keep(new THREE.CylinderGeometry(1, 1, 1, 10))
    const mats = { white: flat(0xffffff), black: flat(0x14101c), gold: flat(0xffd23a), cap: flat(0xff3f6e), eye: flat(0xeaff5a), toko: flat(0x3d2a52), tokoB: flat(0x5b3f78), grey: flat(0x8d8a7c), green: flat(0x2fd19a),
      beak: flat(0xff6a4a), ghost: flat(0x9fe8ff, { transparent: true, opacity: 0.45, depthWrite: false }), lamp: flat(0xfff6b0), blue: flat(0x3a7bff), red: flat(0xff3355), steel: flat(0xc6cfda), dark: flat(0x2b3350), cloth: flat(0xff8ad8), cloth2: flat(0x7affc0) }
    const part = (g, m, x, y, z, sx, sy = sx, sz = sx, rx = 0) => { const o = new THREE.Mesh(g, mats[m]); o.position.set(x, y, z); o.scale.set(sx, sy, sz); o.rotation.x = rx; return o }
    const group = (...parts) => { const g = new THREE.Group(); g.add(...parts); return g }
    shapes = {
      mats,
      mushroom: () => group(part(rod, 'white', 0, 0.5, 0, 0.28, 1, 0.28), part(ball, 'gold', 0, 1, 0, 0.85, 0.55, 0.85), part(ball, 'white', 0.4, 1.3, 0.35, 0.16), part(ball, 'white', -0.35, 1.35, 0.3, 0.13), part(ball, 'white', 0, 1.25, -0.55, 0.15)),
      // Short, broad, big ears, lamp eyes. Front is −z, like the cars.
      tokoloshes: () => group(part(ball, 'toko', 0, 0.55, 0, 0.42, 0.55, 0.36), part(ball, 'tokoB', 0, 1.2, 0, 0.44), part(ball, 'eye', -0.17, 1.26, -0.38, 0.11), part(ball, 'eye', 0.17, 1.26, -0.38, 0.11),
        part(cone, 'tokoB', -0.45, 1.5, 0, 0.13, 0.5, 0.1), part(cone, 'tokoB', 0.45, 1.5, 0, 0.13, 0.5, 0.1), part(box, 'white', 0, 1.02, -0.4, 0.3, 0.07, 0.05), part(ball, 'toko', -0.42, 0.6, -0.15, 0.13, 0.35, 0.13), part(ball, 'toko', 0.42, 0.6, -0.15, 0.13, 0.35, 0.13)),
      hadedas: () => {
        const g = group(part(ball, 'grey', 0, 0, 0, 0.7, 0.6, 1.25), part(ball, 'grey', 0, 0.55, -1.25, 0.34), part(cone, 'beak', 0, 0.38, -2.1, 0.12, 1.5, 0.12, -PI / 2 + 0.25), part(ball, 'eye', -0.27, 0.66, -1.42, 0.1), part(ball, 'eye', 0.27, 0.66, -1.42, 0.1),
          part(box, 'red', -0.15, -0.9, 0.2, 0.06, 0.9, 0.06), part(box, 'red', 0.15, -0.9, 0.2, 0.06, 0.9, 0.06))
        for (const s of [-1, 1]) { const w = new THREE.Group(); w.add(part(box, 'green', s * 1.1, 0, 0.1, 2.1, 0.08, 1.1)); w.position.set(s * 0.4, 0.25, 0); w.userData.wing = s; g.add(w) }
        return g
      },
      taxis: () => group(part(box, 'ghost', 0, 1.15, 0, 1.75, 1.7, 4.6), part(box, 'ghost', 0, 2.12, -0.4, 0.8, 0.24, 0.4), part(ball, 'lamp', -0.6, 0.85, -2.33, 0.19), part(ball, 'lamp', 0.6, 0.85, -2.33, 0.19), part(box, 'black', 0, 1.6, -2.32, 1.4, 0.55, 0.04)),
      // Things that stick out of a wall when the wall is the road. Local z is away from the wall.
      aircon: () => group(part(box, 'steel', 0, 0, 0.5, 2.2, 1.5, 1), part(rod, 'dark', 0, 0, 1.02, 0.55, 0.06, 0.55, PI / 2)),
      dish: () => group(part(rod, 'steel', 0, 0, 0.5, 0.1, 1, 0.1, PI / 2), part(ball, 'white', 0, 0, 1.1, 1.15, 1.15, 0.35), part(ball, 'red', 0, 0, 1.6, 0.16)),
      washing: () => group(part(box, 'steel', 0, 0, 1, 5, 0.08, 0.08), part(box, 'cloth', -1.5, 0, 0.55, 1.1, 0.1, 0.9), part(box, 'cloth2', 0, 0, 0.55, 1.1, 0.1, 0.9), part(box, 'gold', 1.5, 0, 0.55, 1.1, 0.1, 0.9)),
    }
    return shapes
  }
  let facade = null
  function towerMaterial() {
    if (facade) return facade
    if (!globalThis.document?.createElement) return (facade = flat(0x3b2a66))
    const c = document.createElement('canvas')
    c.width = 512; c.height = 512
    const g = c.getContext('2d')
    if (!g) return (facade = flat(0x3b2a66))
    const sky = g.createLinearGradient(0, 0, 512, 0)
    sky.addColorStop(0, '#2b1a55'); sky.addColorStop(0.5, '#4b2a7c'); sky.addColorStop(1, '#2b1a55')
    g.fillStyle = sky
    g.fillRect(0, 0, 512, 512)
    const lit = ['#ffd23a', '#ff5fa8', '#59f0ff', '#8dff7a', '#1b1238', '#1b1238', '#241a48']
    for (let y = 0; y < 8; y++) for (let x = 0; x < 10; x++) {
      if (x === 4 || x === 5) continue
      g.fillStyle = lit[floor(random() * lit.length)]
      g.fillRect(x * 51 + 9, y * 64 + 12, 33, 40)
      g.fillStyle = 'rgba(0,0,0,.35)'
      g.fillRect(x * 51 + 24, y * 64 + 12, 3, 40)
    }
    // The tar goes up the middle.
    g.fillStyle = '#22202c'; g.fillRect(196, 0, 120, 512)
    g.fillStyle = '#fff'; g.fillRect(200, 0, 5, 512); g.fillRect(307, 0, 5, 512)
    g.fillStyle = '#ffd23a'
    for (let y = 0; y < 8; y++) g.fillRect(253, y * 64 + 8, 6, 34)
    const t = keep(new THREE.CanvasTexture(c))
    t.wrapS = t.wrapT = THREE.RepeatWrapping
    t.repeat.set(1, TOWER.height / 26)
    t.anisotropy = 4
    if (THREE.SRGBColorSpace) t.colorSpace = THREE.SRGBColorSpace
    return (facade = flat(0xffffff, { map: t }))
  }

  // ---- up the wall -------------------------------------------------------------------------------
  const up = new THREE.Vector3(0, 1, 0)
  const m4 = new THREE.Matrix4(), q0 = new THREE.Quaternion(), q1 = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3(), c3 = new THREE.Vector3()
  function climb(hit) {
    const k = kit(), len = hypot(hit.nx, hit.nz) || 1
    const n = new THREE.Vector3(hit.nx / len, 0, hit.nz / len), r = new THREE.Vector3().crossVectors(up, n)
    const at = new THREE.Vector3(hit.x, hit.y, hit.z).addScaledVector(n, -(hit.length ?? 4.2) / 2 + 0.25)
    const group = new THREE.Group()
    group.matrixAutoUpdate = false
    group.matrix.makeBasis(r, up, n).setPosition(at)
    const box = new THREE.Mesh(new THREE.BoxGeometry(TOWER.half * 2 + 4, TOWER.height, 12), towerMaterial())
    box.position.set(0, TOWER.height / 2, -6)
    group.add(box)
    const things = []
    const put = (make, kind, l, s, size) => { const o = make(); o.position.set(l, s, 0); if (kind === 'gold') o.rotation.x = PI / 2; group.add(o); things.push({ o, kind, l, s, size, gone: false }) }
    for (let s = 34; s < TOWER.height - 30; s += 13 + random() * 7) {
      const kind = ['aircon', 'dish', 'washing'][floor(random() * 3)]
      const l = (random() * 2 - 1) * (TOWER.half - 3)
      put(k[kind], kind, l, s, kind === 'washing' ? 2.6 : 1.3)
      if (random() < 0.4) put(k.aircon, 'aircon', l > 0 ? l - 9 : l + 9, s + 2, 1.3)
    }
    for (let s = 24; s < TOWER.height - 20; s += 34) { const l = (random() * 2 - 1) * (TOWER.half - 3); for (let i = 0; i < 4; i++) put(k.mushroom, 'gold', clamp(l + sin(i) * 1.6, -TOWER.half + 1, TOWER.half - 1), s + i * 4.2, 1.7) }
    const chasers = [0, 1, 2].map((i) => { const mesh = makeCar(5 + (i % 2)); scene?.add(mesh); return { mesh, l: (i - 1) * 5, s: -8 - i * 5, phase: i * 2.1, cool: 0 } })
    scene?.add(group)
    wall = { n, r, at, group, box, things, chasers, t: 0, s: TOWER.start, l: 0, v: 14, vl: 0, turn: 0, lives: TOWER.lives, golds: 0, hurt: 0, fly: 0, from: null, camera: null }
    swarmOff()
    anime('trip', 'HAMBA PHEZULU!!', 320)
    cue('vision-wall')
    say('The road goes up. W to climb, A and D to steer', 5)
    return true
  }
  function wallOff() {
    if (!wall) return
    scene?.remove(wall.group)
    wall.box.geometry.dispose()
    for (const c of wall.chasers) { scene?.remove(c.mesh); c.mesh.userData.dispose?.() }
    wall = null
    show('', '')
  }
  function wakeWall(won, why) {
    const w = wall, golds = w.golds, height = floor(w.s)
    wallOff()
    white()
    rest = 20
    const cash = golds * 100 + (won ? 1500 : 0)
    if (cash) pay(cash, won ? 'Drove up a building' : 'Golden mushrooms')
    saved.best = max(saved.best, height)
    save()
    if (won && job?.needs === 'wall') { if (golds >= job.goal) finish(); else say('Zakes: “' + golds + ' mushrooms? I said ' + job.goal + '. Eat again.”', 6) }
    cue('vision-wake')
    onWake({ kind: 'wall', won, why, golds, height, seconds: w.t })
  }
  function climbFrame(dt, input) {
    const w = wall
    w.t += dt
    if (w.t < 1.1) return // the nose comes up
    if (w.fly > 0) {
      w.fly += dt
      w.s += w.v * dt
      if (w.fly > 2.4) wakeWall(true, 'top')
      return
    }
    w.hurt = max(0, w.hurt - dt)
    const target = 20 + 26 * clamp(input.gas ?? 0, 0, 1) - 10 * clamp(input.brake ?? 0, 0, 1)
    w.v += (min(TOWER.top, target) - w.v) * min(1, dt * 1.5)
    w.vl += (clamp(input.dir ?? 0, -1, 1) * 15 - w.vl) * min(1, dt * 6)
    w.l += w.vl * dt
    if (abs(w.l) > TOWER.half - 1) { w.l = clamp(w.l, -TOWER.half + 1, TOWER.half - 1); w.vl *= -0.3 }
    w.turn += (clamp(w.vl / max(12, w.v), -0.6, 0.6) - w.turn) * min(1, dt * 8)
    w.s += w.v * dt
    const knock = (by) => {
      if (w.hurt > 0) return
      w.hurt = 1.2; w.lives--; w.v *= 0.45
      cue('crash', { strength: 5 })
      if (w.lives > 0) say(by + ' · ' + w.lives + (w.lives === 1 ? ' grip' : ' grips') + ' on reality left', 2)
    }
    for (const th of w.things) {
      if (th.gone || abs(th.s - w.s) > 3) continue
      const near = abs(th.l - w.l)
      if (th.kind === 'gold') { if (near < th.size + 0.9 && abs(th.s - w.s) < 2.4) { th.gone = true; th.o.visible = false; w.golds++; cue('vision-pop') } }
      else if (near < th.size + 0.8 && abs(th.s - w.s) < 2.4) { th.gone = true; th.o.visible = false; knock(th.kind === 'washing' ? 'Somebody’s washing' : 'Mind the wall') }
    }
    for (const c of w.chasers) {
      c.cool = max(0, c.cool - dt)
      // Each drops back and comes up alongside in turn, leaning in when it is level.
      const gap = 3 - 8 * sin(w.t * 0.55 + c.phase), aim = w.l + (c.l > w.l ? 1 : -1) * (gap < 4 && gap > -5 ? 1.5 : 4)
      c.s += w.v * dt + (w.s - gap - c.s) * min(1, dt * 1.8)
      c.l += clamp(aim - c.l, -5.5 * dt, 5.5 * dt)
      if (c.cool <= 0 && w.t > 5 && abs(c.s - w.s) < 3.4 && abs(c.l - w.l) < 1.9) { c.cool = 5; w.vl += c.l > w.l ? -12 : 12; knock('Amagata! They are not even real') }
    }
    if (w.lives <= 0) return wakeWall(false, 'grip')
    if (w.s >= TOWER.height - 6) { w.fly = 0.001; w.v = 38; anime('trip', 'SIYA EMOYENI!!', 45); cue('vision-top') }
    show(floor(w.s) + ' m UP', '🍄 ' + w.golds + (job?.goal && job.needs === 'wall' ? '/' + job.goal : '') + '   ' + '●'.repeat(max(0, w.lives)) + '○'.repeat(TOWER.lives - max(0, w.lives)), 320)
  }
  // Where something at (l, s) on the wall is, facing up it and turned by turn.
  function place(o, l, s, off, turn, spin = 0) {
    const w = wall
    a.copy(up).multiplyScalar(cos(turn)).addScaledVector(w.r, sin(turn))
    b.copy(w.r).multiplyScalar(cos(turn)).addScaledVector(up, -sin(turn))
    q1.setFromRotationMatrix(m4.makeBasis(b, w.n, c3.copy(a).negate()))
    if (spin) q1.multiply(q0.setFromAxisAngle(c3.set(1, 0, 0), spin))
    o.quaternion.copy(q1)
    o.position.copy(w.at).addScaledVector(w.r, l).addScaledVector(up, s).addScaledVector(w.n, off)
  }
  function draw(mesh, camera, dt = 0.016) {
    const w = wall
    if (!w) return false
    if (!w.from) w.from = { p: mesh.position.clone(), q: mesh.quaternion.clone(), cp: camera.position.clone() }
    const k = clamp(w.t / 1.1, 0, 1), ease = k * k * (3 - 2 * k)
    place(mesh, w.l, w.s, 0.1 + (w.fly ? w.fly * 3 : 0), w.turn, w.fly * 4)
    if (ease < 1) { mesh.position.lerpVectors(w.from.p, c3.copy(mesh.position), ease); mesh.quaternion.slerpQuaternions(w.from.q, q0.copy(mesh.quaternion), ease) }
    mesh.visible = true
    mesh.userData.update?.({ speed: w.v, steer: w.turn * 0.6, lights: true, time: clock, dt })
    for (const c of w.chasers) {
      place(c.mesh, c.l, max(1, c.s), 0.1, clamp((w.l - c.l) * 0.05, -0.3, 0.3))
      c.mesh.visible = !w.fly && c.s > 1
      c.mesh.userData.update?.({ speed: w.v, steer: 0, lights: true, siren: true, time: clock, dt })
    }
    for (const th of w.things) if (th.kind === 'gold' && !th.gone) th.o.rotation.y = clock * 2.5 + th.s
    // Behind and off the wall, with the wall as the ground. The jump is watched from the roof's edge.
    const back = w.fly ? 9 + w.fly * 4 : 12.5
    a.copy(w.at).addScaledVector(w.r, w.l * 0.75).addScaledVector(up, w.fly ? TOWER.height - 2 : w.s - back).addScaledVector(w.n, w.fly ? 9 : 5.8)
    if (!w.camera) w.camera = w.from.cp.clone()
    w.camera.lerp(a, w.t < 1.4 ? min(1, dt * 5) : min(1, dt * 14))
    camera.position.copy(w.camera)
    camera.up.copy(ease < 1 ? c3.copy(up).lerp(w.n, ease).normalize() : w.n)
    camera.lookAt(w.fly ? mesh.position : b.copy(w.at).addScaledVector(w.r, w.l * 0.85).addScaledVector(up, w.s + 14).addScaledVector(w.n, 1.4))
    return true
  }

  // ---- things in the road that are not there -----------------------------------------------------
  function swarmOn(kind) {
    if (wall || swarm) return
    const def = SWARMS[kind], k = kit()
    swarm = { kind, def, left: def.time, count: 0, fresh: true, list: Array.from({ length: def.n }, (_, i) => { const o = k[kind](); o.visible = false; scene?.add(o); return { o, x: 0, z: 0, y: 0, h: 0, phase: i * 1.7, on: false, pop: 0, close: Infinity } }) }
    say(def.title.charAt(0) + def.title.slice(1).toLowerCase() + '. ' + def.sub, 5)
    cue('vision-' + kind)
  }
  function swarmOff() {
    if (!swarm) return
    for (const e of swarm.list) scene?.remove(e.o)
    swarm = null
    show('', '')
  }
  function swarmEnd() {
    const { count, def, kind } = swarm
    swarmOff()
    rest = 25
    if (count) pay(round50(count * def.points * 0.5), def.title.toLowerCase())
    if (job?.needs === kind) say('Zakes: “' + count + ' of ' + job.goal + '. Go again, ntwana.”', 6)
  }
  const round50 = (n) => Math.round(n / 50) * 50
  function score(e) {
    swarm.count++
    e.pop = 0.35
    cue('vision-pop')
    if (job?.needs === swarm.kind && swarm.count >= job.goal) { const { def, count } = swarm; swarmOff(); rest = 25; pay(round50(count * def.points * 0.5), def.title.toLowerCase()); finish() }
  }
  function swarmFrame(dt, car, ground) {
    const w = swarm, { def } = w, fx = sin(car.h), fz = -cos(car.h)
    w.left -= dt
    if (w.left <= 0) return swarmEnd()
    for (const e of w.list) {
      if (e.pop > 0) { e.pop -= dt; e.o.scale.setScalar(1 + (0.35 - e.pop) * 5); e.o.rotation.y += dt * 20; e.o.position.y += dt * 9; if (e.pop <= 0) e.on = false; if (!swarm) return; continue }
      const ahead = (e.x - car.x) * fx + (e.z - car.z) * fz
      if (!e.on || ahead < -14 || abs(e.x - car.x) + abs(e.z - car.z) > 170) {
        // A ghost taxi that went by without touching the car was dodged.
        if (e.on && def.dodge && ahead < -14 && e.close < 7 && e.close > def.reach) { e.close = Infinity; e.on = false; score(e); e.pop = 0; if (!swarm) return }
        const d = 32 + random() * 70, side = (random() * 2 - 1) * (def.dodge ? 5 : 11)
        e.x = car.x + fx * d - fz * side; e.z = car.z + fz * d + fx * side
        e.on = true; e.close = Infinity
      }
      const dx = car.x - e.x, dz = car.z - e.z, d = hypot(dx, dz) || 1
      e.close = min(e.close, d)
      if (w.kind === 'taxis') { e.h = car.h + PI; e.x -= fx * 13 * dt; e.z -= fz * 13 * dt }
      else if (w.kind === 'hadedas') { e.h = Math.atan2(dx, -dz); const v = d > 12 ? 7 : -3; e.x += (dx / d) * v * dt + sin(clock + e.phase) * 2 * dt; e.z += (dz / d) * v * dt }
      else { e.h = Math.atan2(-dx, dz) + sin(clock * 3 + e.phase) * 0.7; const v = d < 30 ? 5.5 : 2; e.x += sin(e.h) * v * dt; e.z -= cos(e.h) * v * dt }
      const g = ground?.(e.x, e.z) ?? car.y ?? 0
      e.y = g + (w.kind === 'hadedas' ? 2.1 + 0.5 * sin(clock * 2 + e.phase) : w.kind === 'tokoloshes' ? 0.55 * abs(sin(clock * 7 + e.phase)) : 0.1)
      e.o.visible = true
      e.o.scale.setScalar(w.kind === 'hadedas' ? 1.35 : 1)
      e.o.position.set(e.x, e.y, e.z)
      e.o.rotation.set(0, -e.h, 0)
      if (w.kind === 'hadedas') for (const c of e.o.children) if (c.userData.wing) c.rotation.z = c.userData.wing * (0.2 + 0.7 * sin(clock * 9 + e.phase))
      if (d < def.reach + 0.6) {
        if (def.dodge) { e.pop = 0.3; e.close = Infinity; w.left -= 3; cue('vision-ghost'); say('Straight through it. Not a taxi', 1.6) }
        else { score(e); if (!swarm) return }
      }
    }
    show(def.title, w.count + (job?.needs === w.kind ? '/' + job.goal : '') + '  ·  ' + Math.ceil(max(0, w.left)) + ' s', def.hue)
  }
  function finish() {
    const j = job
    job = null
    if (!j) return
    if (!saved.done.includes(j.id)) saved.done.push(j.id)
    save()
    pay(j.pay, j.title)
    cue('mission-done')
    say(j.title + ' done. Zakes: “Moja, ntwana! Drink some water.”', 7)
  }

  const v = {
    get held() { return !!wall },
    get active() { return job },
    get swarm() { return swarm ? { kind: swarm.kind, count: swarm.count, left: swarm.left } : null },
    get wall() { return wall ? { s: wall.s, v: wall.v, l: wall.l, lives: wall.lives, golds: wall.golds, fly: wall.fly > 0 } : null },
    get done() { return [...saved.done] },
    get best() { return saved.best },
    next: () => (job ? null : JOBS.find((j) => !saved.done.includes(j.id)) ?? null),
    again() {
      if (job || JOBS.some((j) => !saved.done.includes(j.id))) return null
      const j = JOBS[floor(random() * JOBS.length) % JOBS.length]
      return { ...j, text: AGAIN[j.id], pay: j.pay / 2, again: true }
    },
    start(id, again = false) { const j = JOBS.find((x) => x.id === id); job = j ? (again ? { ...j, pay: j.pay / 2 } : j) : null; rest = 0; return job },
    quit() { job = null },
    took(effect, level = 1) {
      if (!SHOUTS[effect] || wall) return
      const s = SHOUTS[effect]
      anime(effect, s[floor(random() * s.length)], effect === 'trip' ? 310 : effect === 'mellow' ? 110 : 205)
      wantSwarm = effect === 'trip' ? (job?.needs === 'wall' ? null : 'hadedas') : effect === 'mellow' ? (level >= 2 ? 'tokoloshes' : null) : level >= 2 ? 'taxis' : null
      if (effect === 'trip') say('The buildings look like roads. Drive into one and see', 6)
    },
    crash(hit) { return !wall && hit && hit.impact >= HIT && Number.isFinite(hit.x + hit.y + hit.z) && hypot(hit.nx, hit.nz) > 0.5 ? climb(hit) : false },
    frame(dt, { car, input = {}, feel = {}, busy = false, ground = null } = {}) {
      clock += dt
      rest = max(0, rest - dt)
      if (wall) return climbFrame(dt, input)
      if (busy) { swarmOff(); return }
      const strong = { tokoloshes: feel.haze, hadedas: feel.trip, taxis: feel.drunk }
      if (swarm) { if (!((strong[swarm.kind] ?? 0) > 0.05)) return swarmEnd(); return swarmFrame(dt, car, ground) }
      if (rest > 0 || !car) return
      if (wantSwarm && strong[wantSwarm] > 0.3) { const k = wantSwarm; wantSwarm = null; swarmOn(k) }
      else if (!wantSwarm && feel.drunk > 0.6) swarmOn('taxis')
    },
    draw,
    wake(why = 'left') { wantSwarm = null; if (wall) wakeWall(false, why); swarmOff() },
    dispose() {
      wallOff(); swarmOff()
      for (const id of later) clearTimeout(id)
      shadow?.host.remove()
      for (const x of kept) x.dispose?.()
    },
  }
  return v
}
