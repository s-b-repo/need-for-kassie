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
// Composition grids shown inside the active frame (hidden when UI is hidden, never baked into PNGs).
export const GRIDS = [
  { id: 'off', name: 'Grid off', lines: [] },
  { id: 'thirds', name: 'Rule of thirds', lines: [1 / 3, 2 / 3] },
  { id: 'golden', name: 'Golden ratio', lines: [0.382, 0.618] },
  { id: 'cross', name: 'Center cross', lines: [0.5] },
]
// Quick camera framing presets (1-4 keys in photo mode). deltaYaw is measured relative to the
// car's rear (+z at heading 0): PI is straight in front, PI - 0.62 is front-right 3/4.
export const PHOTO_PRESETS = [
  { id: 'hero', name: 'Hero 3/4', deltaYaw: PI - 0.62, pitch: 0.16, dist: 5.8, lift: 0.12, fov: 42, roll: 0 },
  { id: 'rear', name: 'Rear Exhaust', deltaYaw: -0.42, pitch: 0.14, dist: 5.1, lift: 0.06, fov: 44, roll: 0 },
  { id: 'wheel', name: 'Wheel Stance', deltaYaw: PI * 0.56, pitch: 0.05, dist: 3.6, lift: -0.18, fov: 36, roll: -0.04 },
  { id: 'street', name: 'High Street', deltaYaw: 0.72, pitch: 0.44, dist: 10.5, lift: 0.35, fov: 50, roll: 0 },
]
export const POSE_STEER = [
  { id: 'straight', name: 'Wheels: Straight', value: 0 },
  { id: 'left', name: 'Wheels: Left', value: -0.85 },
  { id: 'right', name: 'Wheels: Right', value: 0.85 },
]
export const POSE_LIGHTS = [
  { id: 'auto', name: 'Lights: As shot' },
  { id: 'on', name: 'Lights: On', lights: true, brake: false, hazard: false, dark: false },
  { id: 'brake', name: 'Lights: Brakes', lights: true, brake: true, hazard: false, dark: false },
  { id: 'hazard', name: 'Lights: Hazards', lights: true, brake: false, hazard: true, dark: false },
  { id: 'off', name: 'Lights: Off', lights: false, brake: false, hazard: false, dark: true },
]
export const POSE_FLAMES = [
  { id: 'off', name: 'Flames: Off', boost: false, surge: false, backfire: 0 },
  { id: 'pop', name: 'Flames: Backfire', boost: false, surge: false, backfire: 0.95 },
  { id: 'boost', name: 'Flames: Boost', boost: true, surge: false, backfire: 0 },
  { id: 'surge', name: 'Flames: Surge', boost: true, surge: true, backfire: 0 },
]
export const POSE_GLOW = [
  { id: 'auto', name: 'Neon: As shot' },
  { id: 'solid', name: 'Neon: Solid' },
  { id: 'pulse', name: 'Neon: Pulse' },
  { id: 'breathe', name: 'Neon: Breathe' },
  { id: 'rainbow', name: 'Neon: Rainbow' },
  { id: 'split', name: 'Neon: Split' },
]
export const LIMITS = { dist: [1.8, 45], pitch: [-0.25, 1.45], fov: [14, 90], roll: [-0.6, 0.6], lift: [-0.6, 6], exposure: [0.4, 2.2] }
const clamp = (x, [a, b]) => max(a, min(b, x))
const wrapYaw = (a) => a - 2 * PI * Math.round(a / (2 * PI))

// Convert a car-relative preset into world-space orbit values for a car facing heading `h` (0 = north / -z).
export function presetOrbit(preset, heading = 0) {
  const p = typeof preset === 'string' ? (PHOTO_PRESETS.find((x) => x.id === preset) ?? PHOTO_PRESETS[0]) : (preset ?? PHOTO_PRESETS[0])
  const h = Number.isFinite(heading) ? heading : 0
  return {
    yaw: wrapYaw(p.deltaYaw - h),
    pitch: clamp(p.pitch, LIMITS.pitch),
    dist: clamp(p.dist, LIMITS.dist),
    lift: clamp(p.lift, LIMITS.lift),
    fov: clamp(p.fov, LIMITS.fov),
    roll: clamp(p.roll, LIMITS.roll),
  }
}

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
.grid{position:absolute;pointer-events:none;overflow:hidden}
.grid i{position:absolute;background:rgba(255,245,220,.32);box-shadow:0 0 2px rgba(0,0,0,.65)}
.grid i.v{top:0;bottom:0;width:1px}
.grid i.h{left:0;right:0;height:1px}
.hidden .grid{display:none}
.vig{position:absolute;inset:0;pointer-events:none;background:radial-gradient(ellipse at center,rgba(0,0,0,0) 55%,rgba(0,0,0,.55) 100%);opacity:0;transition:opacity .2s}
.grab{position:absolute;inset:0;pointer-events:auto;cursor:grab;touch-action:none}
.grab:active{cursor:grabbing}
.dock{position:absolute;left:50%;bottom:18px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:8px;max-width:min(96vw,1140px);pointer-events:none}
.bar{position:static;transform:none;display:flex;gap:10px;align-items:center;flex-wrap:wrap;justify-content:center;
  max-width:100%;padding:10px 14px;border-radius:14px;background:rgba(12,12,16,.72);backdrop-filter:blur(8px);pointer-events:auto;
  box-shadow:0 6px 24px rgba(0,0,0,.45);border:1px solid rgba(255,255,255,.08)}
.bar button{all:unset;cursor:pointer;padding:7px 12px;border-radius:9px;background:rgba(255,255,255,.08);color:#f4f0e6;font-weight:700;letter-spacing:.02em;white-space:nowrap}
.bar button:hover,.bar button:focus-visible{background:rgba(255,200,60,.22);outline:1px solid rgba(255,200,60,.6)}
.bar button.on{background:rgba(255,208,64,.26);outline:1px solid rgba(255,208,64,.68);color:#ffe484}
.bar button.save{background:linear-gradient(180deg,#ffd34d,#f2a900);color:#1a1405}
.bar label{display:flex;gap:6px;align-items:center;font-size:12px;text-transform:uppercase;letter-spacing:.08em;color:#cfc8b8}
.bar input[type=range]{width:92px;accent-color:#f2b400}
.pose-bar{position:static;transform:none;display:flex;gap:8px;align-items:center;flex-wrap:wrap;justify-content:center;
  max-width:100%;padding:8px 12px;border-radius:12px;background:rgba(12,12,18,.78);backdrop-filter:blur(8px);pointer-events:auto;
  box-shadow:0 6px 22px rgba(0,0,0,.45);border:1px solid rgba(255,211,77,.24)}
.pose-bar[hidden]{display:none}
.pose-bar button{all:unset;cursor:pointer;padding:6px 10px;border-radius:8px;background:rgba(255,255,255,.08);color:#f4f0e6;font-size:13px;font-weight:700;letter-spacing:.02em;white-space:nowrap}
.pose-bar button:hover,.pose-bar button:focus-visible{background:rgba(255,200,60,.22);outline:1px solid rgba(255,200,60,.6)}
.pose-bar button.on{background:rgba(69,255,208,.18);outline:1px solid rgba(69,255,208,.6);color:#8fffe3}
.pose-bar i{width:1px;height:18px;background:rgba(255,255,255,.16);margin:0 2px}
.title{position:absolute;left:18px;top:14px;font:italic 800 20px/1 Barlow,"Arial Narrow",Arial,sans-serif;letter-spacing:.04em;text-transform:uppercase;
  color:#ffd34d;text-shadow:0 2px 8px rgba(0,0,0,.6);pointer-events:none}
.hint{position:absolute;left:18px;top:42px;font-size:12px;color:#e8e2d4;opacity:.8;text-shadow:0 1px 4px rgba(0,0,0,.7);pointer-events:none;max-width:60vw}
.flash{position:absolute;inset:0;background:#fff;opacity:0;pointer-events:none;transition:opacity .35s}
.toast{position:absolute;left:50%;top:18px;transform:translateX(-50%);padding:6px 14px;border-radius:8px;background:rgba(12,12,16,.8);opacity:0;transition:opacity .3s;pointer-events:none}
.hidden .dock,.hidden .bar,.hidden .pose-bar,.hidden .hint,.hidden .title{display:none}
@media (prefers-reduced-motion:reduce){.flash,.vig,.toast{transition:none}}
`

export function openPhotoMode({ renderer, scene, camera, target = null, hud = [], post = null, effects = {}, ground = null, heading = null, pose = null, onClose = null } = {}) {
  if (!renderer || !scene || !camera) throw Error('photo mode needs a renderer, a scene and a camera')
  const canvas = renderer.domElement
  const focusOf = () => {
    const p = target?.position ?? target
    return p ? { x: p.x ?? 0, y: (p.y ?? 0) + 0.9, z: p.z ?? 0 } : { x: 0, y: 0.9, z: 0 }
  }
  const headingOf = () => {
    if (Number.isFinite(heading)) return heading
    const ry = target?.rotation?.y
    return Number.isFinite(ry) ? -ry : 0
  }
  const cam = camera.clone()
  cam.matrixAutoUpdate = true
  const start = orbitFrom(camera.position, focusOf())
  const state = {
    ...start, roll: 0, fov: camera.fov ?? 50, lift: 0, look: 0, frame: 0, grid: 0,
    exposure: renderer.toneMappingExposure ?? 1, vignette: false, ui: true,
    poseOpen: false, preset: -1, steer: 0, lights: 0, flames: 0, glow: 0, clean: false,
  }
  const before = { exposure: renderer.toneMappingExposure, filter: canvas.style.filter }
  const hidden = []
  for (const el of [hud].flat().filter(Boolean)) { hidden.push([el, el.style.visibility]); el.style.visibility = 'hidden' }

  const posePayload = () => ({
    steer: POSE_STEER[state.steer],
    lights: POSE_LIGHTS[state.lights],
    flames: POSE_FLAMES[state.flames],
    glow: POSE_GLOW[state.glow],
    clean: state.clean,
  })
  const applyPose = () => {
    if (typeof pose !== 'function') return
    try { pose(posePayload(), { preview: true, time: t }) } catch {}
  }

  // ---- the controls ----
  const host = document.createElement('div')
  host.className = 'photo-host'
  const root = host.attachShadow({ mode: 'open' })
  const presetBtns = PHOTO_PRESETS.map((p, i) => `<button data-preset="${i}" title="${p.name} (${i + 1})">${i + 1} ${p.name}</button>`).join('')
  const carPoseBtns = typeof pose === 'function'
    ? `<i></i><button data-a="steer"></button><button data-a="lights"></button><button data-a="flames"></button><button data-a="glow"></button><button data-a="clean"></button>`
    : ''
  root.innerHTML = `<style>${CSS}</style>
    <div class="pm">
      <div class="vig"></div>
      <div class="grid"></div>
      <div class="mask" data-m="0"></div><div class="mask" data-m="1"></div>
      <div class="grab"></div>
      <div class="flash"></div>
      <div class="toast"></div>
      <div class="title">Photo mode</div>
      <div class="hint">Drag to turn · wheel to zoom · 1–4 angles · P pose · Q/E roll · R/F aim · [ ] lens · L look · B frame · G grid · H hide · S save · Esc back</div>
      <div class="dock">
        <div class="pose-bar" role="toolbar" aria-label="Car pose and angles" hidden>${presetBtns}${carPoseBtns}</div>
        <div class="bar" role="toolbar" aria-label="Photo mode">
          <button data-a="pose" title="Car pose & camera angles (P)">Pose</button>
          <button data-a="look" title="Look (L)"></button>
          <button data-a="frame" title="Frame (B)"></button>
          <button data-a="grid" title="Composition grid (G)"></button>
          <label>Lens <input data-r="fov" type="range" min="${LIMITS.fov[0]}" max="${LIMITS.fov[1]}" step="1"></label>
          <label>Roll <input data-r="roll" type="range" min="${LIMITS.roll[0]}" max="${LIMITS.roll[1]}" step="0.01"></label>
          <label>Light <input data-r="exposure" type="range" min="${LIMITS.exposure[0]}" max="${LIMITS.exposure[1]}" step="0.02"></label>
          <button data-a="vignette" title="Vignette"></button>
          <button data-a="ui" title="Hide controls (H)">Hide</button>
          <button data-a="save" class="save" title="Save picture (S)">Save picture</button>
          <button data-a="close" title="Back (Esc)">Back ›</button>
        </div>
      </div>
    </div>`
  document.body.appendChild(host)
  const $ = (s) => root.querySelector(s)
  const pm = $('.pm'), grab = $('.grab'), masks = [...root.querySelectorAll('.mask')], gridEl = $('.grid'), poseBar = $('.pose-bar')
  const sync = () => {
    $('[data-a=pose]').classList.toggle('on', state.poseOpen)
    poseBar.hidden = !state.poseOpen
    root.querySelectorAll('[data-preset]').forEach((b) => b.classList.toggle('on', Number(b.dataset.preset) === state.preset))
    if (typeof pose === 'function') {
      $('[data-a=steer]').textContent = POSE_STEER[state.steer].name
      $('[data-a=lights]').textContent = POSE_LIGHTS[state.lights].name
      $('[data-a=flames]').textContent = POSE_FLAMES[state.flames].name
      $('[data-a=glow]').textContent = POSE_GLOW[state.glow].name
      $('[data-a=clean]').textContent = state.clean ? 'Wash: Clean' : 'Wash: As driven'
      $('[data-a=clean]').classList.toggle('on', state.clean)
    }
    $('[data-a=look]').textContent = 'Look: ' + LOOKS[state.look].name
    $('[data-a=frame]').textContent = FRAMES[state.frame].name
    $('[data-a=grid]').textContent = GRIDS[state.grid].name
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
    Object.assign(gridEl.style, { left: r.left + f.x + 'px', top: r.top + f.y + 'px', width: f.w + 'px', height: f.h + 'px' })
    const gLines = GRIDS[state.grid].lines
    gridEl.innerHTML = gLines.map((p) => `<i class="v" style="left:${(p * 100).toFixed(2)}%"></i><i class="h" style="top:${(p * 100).toFixed(2)}%"></i>`).join('')
  }
  const toast = (text) => {
    const tEl = $('.toast')
    tEl.textContent = text
    tEl.style.opacity = 1
    clearTimeout(toast.t)
    toast.t = setTimeout(() => (tEl.style.opacity = 0), 1600)
  }
  const applyPreset = (idx) => {
    const p = PHOTO_PRESETS[idx]
    if (!p) return
    Object.assign(state, presetOrbit(p, headingOf()), { preset: idx })
    sync()
    toast(p.name)
  }
  const act = (a) => {
    if (a === 'pose') state.poseOpen = !state.poseOpen
    else if (a === 'steer') { state.steer = (state.steer + 1) % POSE_STEER.length; applyPose() }
    else if (a === 'lights') { state.lights = (state.lights + 1) % POSE_LIGHTS.length; applyPose() }
    else if (a === 'flames') { state.flames = (state.flames + 1) % POSE_FLAMES.length; applyPose() }
    else if (a === 'glow') { state.glow = (state.glow + 1) % POSE_GLOW.length; applyPose() }
    else if (a === 'clean') { state.clean = !state.clean; applyPose() }
    else if (a === 'look') state.look = (state.look + 1) % LOOKS.length
    else if (a === 'frame') state.frame = (state.frame + 1) % FRAMES.length
    else if (a === 'grid') state.grid = (state.grid + 1) % GRIDS.length
    else if (a === 'vignette') state.vignette = !state.vignette
    else if (a === 'ui') state.ui = !state.ui
    else if (a === 'save') return save()
    else if (a === 'close') return close()
    sync()
  }
  root.querySelectorAll('[data-a]').forEach((b) => b.addEventListener('click', () => act(b.dataset.a)))
  root.querySelectorAll('[data-preset]').forEach((b) => b.addEventListener('click', () => applyPreset(Number(b.dataset.preset))))
  root.querySelectorAll('[data-r]').forEach((r) => r.addEventListener('input', () => { state[r.dataset.r] = clamp(+r.value, LIMITS[r.dataset.r]) }))

  // Pointer: one pointer turns, two pinch.
  const pointers = new Map()
  let pinch = 0
  grab.addEventListener('pointerdown', (e) => { grab.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }) })
  grab.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId)
    if (!p) return
    if (pointers.size === 1) {
      state.preset = -1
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
  grab.addEventListener('wheel', (e) => { e.preventDefault(); state.preset = -1; state.dist = clamp(state.dist * Math.exp(e.deltaY * 0.0012), LIMITS.dist) }, { passive: false })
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
    if (k === 'p') return act('pose')
    if (k === '1' || k === '2' || k === '3' || k === '4') return applyPreset(Number(k) - 1)
    if (k === 'l') return act('look')
    if (k === 'b') return act('frame')
    if (k === 'g') return act('grid')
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
    // Animate active pose effects (hazards blinking, pulse/rainbow neon, flame flicker) live in photo preview.
    if (typeof pose === 'function' && (state.lights === 3 || state.flames > 0 || state.glow > 1)) applyPose()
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
    if (typeof pose === 'function') { try { pose(null, { restore: true }) } catch {} }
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
