// Photo mode: the world held still, a free camera round the car, a few film looks, and a picture to
// keep. The host pauses its own loop and opens it; this draws until it is closed.
//
//   const shot = openPhotoMode({ renderer, scene, camera, target, hud, post, effects, ground, onClose })
//     target   the car's Object3D (or anything with .position, or { x, y, z })
//     hud      elements to hide while it is open (one or a list); they come back on close
//     post     world.js's createPost() pipeline, drawn with effects (post.render's options), or none
//     ground   (x, z) -> the ground height, so the camera stays above it
//     onClose  called once when it closes (Esc, V, Backspace or the Back button)
//   shot.close(), shot.state { yaw, pitch, dist, roll, fov, lift, look, frame, exposure, ui }
//
// Mouse or one finger: turn round the car. Wheel or two fingers: nearer and further.
// Keys: arrows turn, + and - zoom, Q and E roll, R and F raise and lower the aim, [ and ] lens,
// L the next look, B the next frame, H hides the controls, Enter or S saves a PNG.
// The looks are CSS filters on the game's canvas, and the same filter on a 2D canvas for the saved
// picture, so what is saved is what was seen.
import * as THREE from './three.module.min.js'

const { min, max, sin, cos, atan2, hypot, PI } = Math
export const LOOKS = [
  { id: 'plain', name: 'As shot', filter: 'none' },
  { id: 'gold', name: 'Golden hour', filter: 'sepia(0.28) saturate(1.3) contrast(1.06) brightness(1.04)' },
  { id: 'winter', name: 'Highveld winter', filter: 'saturate(0.78) hue-rotate(-14deg) contrast(1.1) brightness(1.03)' },
  { id: 'noir', name: 'Noir', filter: 'grayscale(1) contrast(1.4) brightness(0.94)' },
  { id: 'neon', name: 'Neon night', filter: 'saturate(1.65) contrast(1.18) hue-rotate(10deg)' },
  { id: 'print', name: 'Faded print', filter: 'sepia(0.38) saturate(0.72) contrast(0.86) brightness(1.1)' },
  { id: 'dust', name: 'Dust storm', filter: 'sepia(0.6) saturate(1.2) contrast(0.92) brightness(1.02) hue-rotate(-10deg)' },
]
// Frames: the share of the height kept, as an aspect ratio over the screen (null: all of it).
export const FRAMES = [
  { id: 'full', name: 'Full frame', aspect: null },
  { id: 'cinema', name: 'Cinema 2.39', aspect: 2.39 },
  { id: 'square', name: 'Square', aspect: 1 },
  { id: 'poster', name: 'Poster 4:5', aspect: 0.8 },
]
export const LIMITS = { dist: [1.8, 45], pitch: [-0.25, 1.45], fov: [14, 90], roll: [-0.6, 0.6], lift: [-0.6, 6], exposure: [0.4, 2.2] }
const clamp = (x, [a, b]) => max(a, min(b, x))

// Where the camera stands for an orbit about a focus point: yaw 0 behind a car heading north.
export function orbit({ yaw, pitch, dist, lift = 0 }, focus, out = { x: 0, y: 0, z: 0 }) {
  const c = cos(pitch)
  out.x = focus.x + sin(yaw) * c * dist
  out.y = focus.y + lift + sin(pitch) * dist
  out.z = focus.z + cos(yaw) * c * dist
  return out
}
// The orbit that puts the camera where it already is, looking at the focus.
export function orbitFrom(camera, focus) {
  const dx = camera.x - focus.x, dy = camera.y - focus.y, dz = camera.z - focus.z, dist = hypot(dx, dy, dz) || 6
  return { yaw: atan2(dx, dz), pitch: clamp(Math.asin(max(-1, min(1, dy / dist))), LIMITS.pitch), dist: clamp(dist, LIMITS.dist) }
}
// The part of a w x h picture a frame keeps: { x, y, w, h }.
export function frameRect(w, h, frame) {
  const a = frame?.aspect
  if (!a) return { x: 0, y: 0, w, h }
  if (w / h > a) { const fw = h * a; return { x: (w - fw) / 2, y: 0, w: fw, h } }
  const fh = w / a
  return { x: 0, y: (h - fh) / 2, w, h: fh }
}
// A file name for a picture taken now.
export const fileName = (date = new Date()) => 'kassie-' + date.toISOString().slice(0, 19).replace(/[-:]/g, '').replace('T', '-') + '.png'

const CSS = `
:host{all:initial}
.pm{position:fixed;inset:0;z-index:2147483000;pointer-events:none;font:500 14px/1.3 Barlow,"Arial Narrow",Arial,sans-serif;color:#f4f0e6}
.mask{position:absolute;background:#000;pointer-events:none}
.vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(0,0,0,.55) 100%);opacity:0;transition:opacity .2s}
.grab{position:absolute;inset:0;pointer-events:auto;cursor:grab;touch-action:none}
.grab:active{cursor:grabbing}
.bar{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center;
  max-width:min(96vw,1100px);padding:10px 14px;border-radius:14px;background:rgba(12,12,16,.72);backdrop-filter:blur(8px);pointer-events:auto;
  box-shadow:0 6px 24px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.08)}
.bar button{all:unset;cursor:pointer;padding:7px 12px;border-radius:9px;background:rgba(255,255,255,.08);color:#f4f0e6;font-weight:700;letter-spacing:.02em;white-space:nowrap}
.bar button:hover,.bar button:focus-visible{background:rgba(255,200,60,.22);outline:1px solid rgba(255,200,60,.6)}
.bar button.save{background:linear-gradient(180deg,#ffd34d,#f2a900);color:#1a1405}
.bar label{display:flex;gap:6px;align-items:center;font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#cfc8b8}
.bar input[type=range]{width:92px;accent-color:#f2b400}
.title{position:absolute;left:18px;top:14px;font:italic 800 20px/1 Barlow,"Arial Narrow",Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase;
  color:#ffd34d;text-shadow:0 2px 8px rgba(0,0,0,.6);pointer-events:none}
.hint{position:absolute;left:18px;top:42px;font-size:12px;color:#e8e2d4;opacity:.8;text-shadow:0 1px 4px rgba(0,0,0,.7);pointer-events:none;max-width:60vw}
.flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .35s}
.toast{position:absolute;left:50%;top:18px;transform:translateX(-50%);padding:6px 14px;border-radius:8px;background:rgba(12,12,16,.8);opacity:0;transition:opacity .3s;pointer-events:none}
.hidden .bar,.hidden .hint,.hidden .title{display:none}
@media (prefers-reduced-motion:reduce){.flash,.vig,.toast{transition:none}}
`

export function openPhotoMode({ renderer, scene, camera, target = null, hud = [], post = null, effects = {}, ground = null, onClose = null } = {}) {
  if (!renderer || !scene || !camera) throw Error('photo mode needs a renderer, a scene and a camera')
  const canvas = renderer.domElement
  const focusOf = () => {
    const p = target?.position ?? target
    return p ? { x: p.x ?? 0, y: (p.y ?? 0) + 0.9, z: p.z ?? 0 } : { x: 0, y: 0.9, z: 0 }
  }
  const cam = camera.clone()
  cam.matrixAutoUpdate = true
  const start = orbitFrom(camera.position, focusOf())
  const state = { ...start, roll: 0, fov: camera.fov ?? 50, lift: 0, look: 0, frame: 0, exposure: renderer.toneMappingExposure ?? 1, vignette: false, ui: true }
  const before = { exposure: renderer.toneMappingExposure, filter: canvas.style.filter }
  const hidden = []
  for (const el of [hud].flat().filter(Boolean)) { hidden.push([el, el.style.visibility]); el.style.visibility = 'hidden' }

  // ---- the controls ----
  const host = document.createElement('div')
  host.className = 'photo-host'
  const root = host.attachShadow({ mode: 'open' })
  root.innerHTML = `<style>${CSS}</style>
    <div class="pm">
      <div class="vig"></div>
      <div class="mask" data-m="0"></div><div class="mask" data-m="1"></div>
      <div class="grab"></div>
      <div class="flash"></div>
      <div class="toast"></div>
      <div class="title">Photo mode</div>
      <div class="hint">Drag to turn · wheel to zoom · Q/E roll · R/F aim · [ ] lens · L look · B frame · H hide · S save · Esc back</div>
      <div class="bar" role="toolbar" aria-label="Photo mode">
        <button data-a="look" title="Look (L)"></button>
        <button data-a="frame" title="Frame (B)"></button>
        <label>Lens <input data-r="fov" type="range" min="${LIMITS.fov[0]}" max="${LIMITS.fov[1]}" step="1"></label>
        <label>Roll <input data-r="roll" type="range" min="${LIMITS.roll[0]}" max="${LIMITS.roll[1]}" step="0.01"></label>
        <label>Light <input data-r="exposure" type="range" min="${LIMITS.exposure[0]}" max="${LIMITS.exposure[1]}" step="0.02"></label>
        <button data-a="vignette" title="Vignette"></button>
        <button data-a="ui" title="Hide controls (H)">Hide</button>
        <button data-a="save" class="save" title="Save picture (S)">Save picture</button>
        <button data-a="close" title="Back (Esc)">Back ›</button>
      </div>
    </div>`
  document.body.appendChild(host)
  const $ = (s) => root.querySelector(s)
  const pm = $('.pm'), grab = $('.grab'), masks = [...root.querySelectorAll('.mask')]
  const sync = () => {
    $('[data-a=look]').textContent = 'Look: ' + LOOKS[state.look].name
    $('[data-a=frame]').textContent = FRAMES[state.frame].name
    $('[data-a=vignette]').textContent = state.vignette ? 'Vignette on' : 'Vignette off'
    for (const k of ['fov', 'roll', 'exposure']) $(`[data-r=${k}]`).value = state[k]
    canvas.style.filter = LOOKS[state.look].filter === 'none' ? before.filter : LOOKS[state.look].filter
    $('.vig').style.opacity = state.vignette ? 1 : 0
    pm.classList.toggle('hidden', !state.ui)
    // The frame's black bars over the screen.
    const r = canvas.getBoundingClientRect(), f = frameRect(r.width, r.height, FRAMES[state.frame])
    const wide = f.w < r.width
    Object.assign(masks[0].style, wide ? { left: r.left + 'px', top: r.top + 'px', width: f.x + 'px', height: r.height + 'px' } : { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: f.y + 'px' })
    Object.assign(masks[1].style, wide ? { left: r.left + f.x + f.w + 'px', top: r.top + 'px', width: r.width - f.x - f.w + 'px', height: r.height + 'px' } : { left: r.left + 'px', top: r.top + f.y + f.h + 'px', width: r.width + 'px', height: r.height - f.y - f.h + 'px' })
  }
  const toast = (text) => {
    const t = $('.toast')
    t.textContent = text
    t.style.opacity = 1
    clearTimeout(toast.t)
    toast.t = setTimeout(() => (t.style.opacity = 0), 1600)
  }
  const act = (a) => {
    if (a === 'look') state.look = (state.look + 1) % LOOKS.length
    else if (a === 'frame') state.frame = (state.frame + 1) % FRAMES.length
    else if (a === 'vignette') state.vignette = !state.vignette
    else if (a === 'ui') state.ui = !state.ui
    else if (a === 'save') return save()
    else if (a === 'close') return close()
    sync()
  }
  root.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => act(b.dataset.a)))
  root.querySelectorAll('[data-r]').forEach((r) => r.addEventListener('input', () => { state[r.dataset.r] = clamp(+r.value, LIMITS[r.dataset.r]) }))

  // Pointer: one pointer turns, two pinch.
  const pointers = new Map()
  let pinch = 0
  grab.addEventListener('pointerdown', (e) => { grab.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }) })
  grab.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId)
    if (!p) return
    if (pointers.size === 1) {
      state.yaw -= (e.clientX - p.x) * 0.006
      state.pitch = clamp(state.pitch + (e.clientY - p.y) * 0.005, LIMITS.pitch)
    }
    p.x = e.clientX
    p.y = e.clientY
    if (pointers.size === 2) {
      const [a, b] = [...pointers.values()], d = hypot(a.x - b.x, a.y - b.y)
      if (pinch) state.dist = clamp(state.dist * (pinch / d), LIMITS.dist)
      pinch = d
    }
  })
  const up = (e) => { pointers.delete(e.pointerId); pinch = 0 }
  grab.addEventListener('pointerup', up)
  grab.addEventListener('pointercancel', up)
  grab.addEventListener('wheel', (e) => { e.preventDefault(); state.dist = clamp(state.dist * Math.exp(e.deltaY * 0.0012), LIMITS.dist) }, { passive: false })
  const held = new Set()
  const keys = (e) => {
    const k = (e.key ?? '').toLowerCase()
    // Enter or Space on one of the buttons is that button's: it reaches it, and the host stops it
    // from going any further (below).
    if ((k === 'enter' || k === ' ') && root.activeElement?.tagName === 'BUTTON' && e.composedPath?.().includes(host)) return
    // Nothing else reaches the game while this is open.
    e.stopPropagation()
    if (e.type === 'keyup') { held.delete(k); return }
    if (k === 'escape' || k === 'v' || k === 'backspace') { e.preventDefault(); return close() }
    if (k === 's' || k === 'enter') { e.preventDefault(); return save() }
    if (k === 'l') return act('look')
    if (k === 'b') return act('frame')
    if (k === 'h') return act('ui')
    if (k === '[') { state.fov = clamp(state.fov - 3, LIMITS.fov); return sync() }
    if (k === ']') { state.fov = clamp(state.fov + 3, LIMITS.fov); return sync() }
    held.add(k)
    if (k.startsWith('arrow') || k === ' ') e.preventDefault()
  }
  window.addEventListener('keydown', keys, true)
  window.addEventListener('keyup', keys, true)
  for (const type of ['keydown', 'keyup']) host.addEventListener(type, (e) => e.stopPropagation())
  const resize = () => sync()
  window.addEventListener('resize', resize)

  // ---- drawing ----
  const pos = { x: 0, y: 0, z: 0 }, aim = new THREE.Vector3(), up3 = new THREE.Vector3()
  let frame = 0, last = performance.now(), open = true, t = 0
  function place(dt) {
    const k = (name) => (held.has(name) ? 1 : 0)
    state.yaw += (k('arrowleft') - k('arrowright')) * dt * 1.4
    state.pitch = clamp(state.pitch + (k('arrowup') - k('arrowdown')) * dt * 0.9, LIMITS.pitch)
    state.dist = clamp(state.dist * Math.exp((k('-') + k('_') - k('+') - k('=')) * dt * 1.2), LIMITS.dist)
    state.roll = clamp(state.roll + (k('e') - k('q')) * dt * 0.5, LIMITS.roll)
    state.lift = clamp(state.lift + (k('r') - k('f')) * dt * 1.5, LIMITS.lift)
    if (held.size) for (const r of ['fov', 'roll']) $(`[data-r=${r}]`).value = state[r]
    const f = focusOf()
    orbit(state, f, pos)
    if (ground) pos.y = max(pos.y, ground(pos.x, pos.z) + 0.25)
    cam.position.set(pos.x, pos.y, pos.z)
    aim.set(f.x, f.y + state.lift, f.z)
    cam.up.set(0, 1, 0)
    cam.lookAt(aim)
    cam.rotateZ(state.roll)
    cam.fov = state.fov
    cam.aspect = canvas.clientWidth / max(1, canvas.clientHeight) || cam.aspect
    cam.updateProjectionMatrix()
    renderer.toneMappingExposure = state.exposure
  }
  function draw() {
    if (post) {
      try { post.render(scene, cam, { ...effects, time: t, rush: 0 }) ; return } catch { /* fall through to a plain draw */ }
    }
    renderer.setRenderTarget(null)
    renderer.render(scene, cam)
  }
  function tick(now) {
    if (!open) return
    const dt = min(0.05, (now - last) / 1000)
    last = now
    t += dt
    place(dt)
    draw()
    frame = requestAnimationFrame(tick)
  }
  // The picture: drawn now, then copied with the look and the frame onto a 2D canvas.
  function save() {
    place(0)
    draw()
    const w = canvas.width, h = canvas.height, f = frameRect(w, h, FRAMES[state.frame])
    const out = document.createElement('canvas')
    out.width = Math.round(f.w)
    out.height = Math.round(f.h)
    const g = out.getContext('2d')
    const look = LOOKS[state.look].filter
    if (look !== 'none' && 'filter' in g) g.filter = look
    g.drawImage(canvas, f.x, f.y, f.w, f.h, 0, 0, out.width, out.height)
    g.filter = 'none'
    if (state.vignette) {
      const r = hypot(out.width, out.height) / 2, v = g.createRadialGradient(out.width / 2, out.height / 2, r * 0.55, out.width / 2, out.height / 2, r)
      v.addColorStop(0, 'rgba(0,0,0,0)')
      v.addColorStop(1, 'rgba(0,0,0,0.55)')
      g.fillStyle = v
      g.fillRect(0, 0, out.width, out.height)
    }
    // A small mark in the corner.
    const s = max(12, Math.round(out.height * 0.022))
    g.font = `italic 800 ${s}px Barlow, "Arial Narrow", Arial, sans-serif`
    g.textAlign = 'right'
    g.textBaseline = 'bottom'
    g.fillStyle = 'rgba(255,211,77,0.85)'
    g.shadowColor = 'rgba(0,0,0,0.6)'
    g.shadowBlur = s * 0.4
    g.fillText('NEED FOR KASSIE', out.width - s, out.height - s * 0.7)
    const fl = $('.flash')
    fl.style.transition = 'none'
    fl.style.opacity = 0.85
    requestAnimationFrame(() => { fl.style.transition = ''; fl.style.opacity = 0 })
    out.toBlob((blob) => {
      if (!blob) return toast('Could not save the picture')
      const url = URL.createObjectURL(blob), a = document.createElement('a')
      a.href = url
      a.download = fileName()
      document.body.appendChild(a)
      a.click()
      a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 4000)
      toast('Saved ' + a.download)
      shot.last = { width: out.width, height: out.height, name: a.download, size: blob.size }
    }, 'image/png')
    return out
  }
  function close() {
    if (!open) return
    open = false
    cancelAnimationFrame(frame)
    window.removeEventListener('keydown', keys, true)
    window.removeEventListener('keyup', keys, true)
    window.removeEventListener('resize', resize)
    renderer.toneMappingExposure = before.exposure
    canvas.style.filter = before.filter
    for (const [el, v] of hidden) el.style.visibility = v
    host.remove()
    onClose?.()
  }
  sync()
  frame = requestAnimationFrame(tick)
  const shot = { state, close, save, camera: cam, get open() { return open }, last: null }
  return shot
}
