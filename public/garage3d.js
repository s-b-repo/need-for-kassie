// The garage's car in 3D: the same model free roam drives (cars3d.js, player detail), turning
// slowly on the garage floor so every looks-only part can be seen. Drag to turn it by hand.
//
//   const turntable = await createTurntable(host)   null when this machine should keep the 2D art
//   turntable.show(build, model, plate)             draws that build; false if it could not. plate: { text, prov }. model: a
//                                                   units3d.js kind drawn instead, once its models load
//   turntable.dispose()
//
// host is the element the 2D art is drawn into (#coupe). show() puts the canvas there in place of
// the art, so the caller writes the art only when show() returns false.
//
// It costs one more WebGL context and a few milliseconds a frame, so it stays off on a software
// renderer, draws at most 30 frames a second, and stops altogether while the garage is hidden or
// the page is in the background. localStorage 'kassie-garage-3d' set to 'on' or 'off' overrides
// the choice; 'on' is how a headless check sees it.
const KEY = 'kassie-garage-3d'
const SOFTWARE = /SwiftShader|llvmpipe|Software/i
const ASPECT = 960 / 425 // the 2D art's viewBox, so the floor layout does not move
const TURN = 0.22 // radians a second while nobody holds it
const REST = 2.5 // seconds after a drag before it turns again
const HERO_ANGLE = Math.PI - 0.62

import { CAMERA_PRESETS, SHOWROOM_MOODS, WASH_DURATION, showroomMoodById, cameraPresetById, lerpCameraPose, wearToPreview } from './showroom.js'

function choice() {
  try {
    return globalThis.localStorage?.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

export async function createTurntable(host, { force = choice() } = {}) {
  if (!host || typeof document === 'undefined' || force === 'off') return null
  let THREE, buildCar, bodies, setCoat, finish, units, modelLights
  try {
    ;[THREE, { buildCar, bodies }, { setCoat, finish }, units, { lights: modelLights }] = await Promise.all([
      import('./three.module.min.js'), import('./cars3d.js'), import('./carPaint.js'), import('./units3d.js'), import('./model.js'),
    ])
  } catch {
    return null
  }
  const canvas = document.createElement('canvas')
  canvas.className = 'turntable'
  canvas.style.cssText = `display:block;width:100%;aspect-ratio:${ASPECT};touch-action:pan-y;cursor:grab`
  canvas.setAttribute('aria-label', 'Your car. Drag to turn it.')
  let renderer
  try {
    renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' })
  } catch {
    return null
  }
  const gl = renderer.getContext()
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const name = String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER))
  if (force !== 'on' && SOFTWARE.test(name)) {
    renderer.dispose()
    renderer.forceContextLoss?.()
    return null
  }
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, 2))
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.setClearColor(0x000000, 0)

  const scene = new THREE.Scene()
  // A studio for the lacquer to mirror: a dark room with soft boxes overhead and to each
  // side, one long one behind the camera, and a warm strip at the back, after the garage art's sunset window.
  const studio = new THREE.Scene()
  studio.add(new THREE.Mesh(new THREE.SphereGeometry(30, 24, 12), new THREE.MeshBasicMaterial({ color: 0x18202c, side: THREE.BackSide })))
  // power: how much brighter than white a box burns, so that it still reads as a light in the paint.
  const panel = (w, h, colour, x, y, z, power = 1) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(colour).multiplyScalar(power), side: THREE.DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    studio.add(m)
  }
  panel(16, 5, 0xffffff, 0, 16, 0, 3)
  panel(14, 3, 0xb8cfff, -13, 7, 8, 3.2)
  panel(14, 3, 0xfff0dc, 13, 7, 8, 3.2)
  panel(26, 2, 0xff8a3c, 0, 3, -22, 2.4)
  // One long low box behind the camera draws the line along the flanks.
  panel(30, 2.2, 0xe6eeff, 0, 5, 22, 2)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const sky = pmrem.fromScene(studio, 0.02)
  scene.environment = sky.texture
  scene.environmentIntensity = 1.3
  pmrem.dispose()
  studio.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })

  const key = new THREE.DirectionalLight(0xfff1dc, 1.9)
  key.position.set(2.5, 10, 5)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 25 })
  key.shadow.radius = 3
  key.shadow.bias = -0.00022
  key.shadow.normalBias = 0.02
  // Warm Jozi-sunset rim light from behind-left (matching the skyline window behind the showroom)
  // plus a crisp cool studio fill on the right to sculpt bodywork creases and wheel spokes.
  const rim = new THREE.DirectionalLight(0xff9644, 1.35)
  rim.position.set(-5.5, 4.2, -7.5)
  const fill = new THREE.DirectionalLight(0x9ec4ff, 0.55)
  fill.position.set(6.5, 3.2, 4.5)
  const hemi = new THREE.HemisphereLight(0xbcd0ea, 0x2a2622, 0.42)
  scene.add(key, rim, fill, hemi)
  // The garage art is the floor: the canvas only adds the car's shadow and underglow bounce on it.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.42 }))
  floor.receiveShadow = true
  scene.add(floor)
  // Sculpted rounded-chassis contact shadow with wheel-well darkening (replaces circular blot).
  const blot = document.createElement('canvas')
  blot.width = blot.height = 128
  const g = blot.getContext('2d')
  const blotImg = g.createImageData(128, 128)
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const u = ((x + 0.5) / 128) * 2 - 1, v = ((y + 0.5) / 128) * 2 - 1
    const qx = Math.max(0, Math.abs(u) - 0.34), qy = Math.max(0, Math.abs(v) - 0.5)
    const sd = Math.hypot(qx, qy) - 0.14
    const body = Math.max(0, Math.min(1, 1 - (sd + 0.06) / 0.44))
    const soft = body * body * (3 - 2 * body)
    const wx = Math.abs(u) - 0.34, wy = Math.abs(v) - 0.42
    const wheel = Math.exp(-(wx * wx * 28 + wy * wy * 22)) * 0.25
    const a = Math.min(1, soft * 0.72 + wheel * soft)
    const o = (y * 128 + x) * 4
    blotImg.data[o + 3] = Math.round(255 * a)
  }
  g.putImageData(blotImg, 0, 0)
  const texAniso = Math.min(8, renderer.capabilities?.getMaxAnisotropy?.() || 4)
  const blotTex = new THREE.CanvasTexture(blot)
  blotTex.anisotropy = texAniso
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blotTex, transparent: true, depthWrite: false }))
  pool.position.y = 0.004
  pool.renderOrder = -2
  // Soft under-chassis coloured floor glow bounce that illuminates the garage floor art cleanly.
  const glowCanvas = document.createElement('canvas')
  glowCanvas.width = glowCanvas.height = 128
  const gg = glowCanvas.getContext('2d')
  const glowImg = gg.createImageData(128, 128)
  for (let y = 0; y < 128; y++) for (let x = 0; x < 128; x++) {
    const u = ((x + 0.5) / 128) * 2 - 1, v = ((y + 0.5) / 128) * 2 - 1
    const qx = Math.max(0, Math.abs(u) - 0.28), qy = Math.max(0, Math.abs(v) - 0.44)
    const d = Math.hypot(qx, qy)
    const fall = Math.max(0, Math.min(1, 1 - d / 0.58))
    const a = fall * fall * (3 - 2 * fall)
    const o = (y * 128 + x) * 4
    glowImg.data[o] = glowImg.data[o + 1] = glowImg.data[o + 2] = 255
    glowImg.data[o + 3] = Math.round(255 * a)
  }
  gg.putImageData(glowImg, 0, 0)
  const glowTex = new THREE.CanvasTexture(glowCanvas)
  glowTex.anisotropy = texAniso
  const glowPool = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({
      map: glowTex, color: 0x000000, transparent: true, opacity: 0, depthWrite: false,
      blending: THREE.CustomBlending, blendEquation: THREE.AddEquation,
      blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
    }),
  )
  glowPool.position.y = 0.006
  glowPool.renderOrder = -1
  glowPool.visible = false

  const camera = new THREE.PerspectiveCamera(24, ASPECT, 0.1, 100)
  const turn = new THREE.Group()
  turn.add(pool, glowPool)
  scene.add(turn)

  let car = null, shownKey = '', shownPlate = '', angle = HERO_ANGLE, spinVel = 0, rest = 0, last = 0, frame = 0, live = true, drag = null
  let wanted = '', glowHex = null, reachNow = 4.6, bodyH = 1.45
  let moodGoal = SHOWROOM_MOODS[0]
  const moodCur = { ...SHOWROOM_MOODS[0] }
  let camGoal = { ...CAMERA_PRESETS[0] }
  const camCur = { ...CAMERA_PRESETS[0] }
  let angleGoal = null
  const glowColorTmp = new THREE.Color()
  const ctrl = {
    glowMode: 'solid',
    lights: true,
    brake: false,
    hazard: false,
    dark: false,
    backfire: 0,
    boost: false,
    brights: false,
    rockRoll: 0,
    rockPitch: 0,
    revving: false,
    dirt: 0,
    dents: null,
    wearFx: null,
    wearParts: null,
    washing: false,
    washLeft: 0,
    washStartDirt: 0,
    detailShine: 0,
  }
  function applyCondition() {
    if (!car) return
    car.userData.dirt?.(ctrl.dirt)
    car.userData.dents?.(ctrl.dents)
    if (ctrl.wearFx) car.userData.wear?.(ctrl.wearFx, ctrl.wearParts)
  }
  function applyCamera() {
    camera.position.set(0, reachNow * camCur.elev, reachNow * camCur.dist)
    camera.lookAt(0, bodyH * camCur.lookY, 0)
    if (Math.abs(camera.fov - camCur.fov) > 0.05) {
      camera.fov = camCur.fov
      camera.updateProjectionMatrix()
    }
  }
  function fit(v, own) {
    const body = own ? { length: own.hl * 2, width: own.hw * 2, height: own.height } : bodies[v] ?? bodies[1]
    // Frame the longest body the same size on screen, so a change of car reads as a change of car.
    reachNow = Math.max(4.6, body.length)
    bodyH = body.height
    applyCamera()
    pool.scale.set(body.width * 1.56, 1, body.length * 1.24)
    glowPool.scale.set(body.width * 2.0, 1, body.length * 1.42)
  }
  function size() {
    const w = canvas.clientWidth, h = canvas.clientHeight
    if (!w || !h) return false
    const p = renderer.getPixelRatio()
    if (canvas.width !== Math.round(w * p) || canvas.height !== Math.round(h * p)) {
      renderer.setSize(w, h, false)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
    }
    return true
  }
  const visible = () => live && canvas.isConnected && canvas.offsetParent !== null && !document.hidden
  function draw(ms) {
    frame = 0
    if (!visible()) return
    const dt = last ? Math.min(0.1, (ms - last) / 1000) : 0
    const fast = ctrl.revving || ctrl.backfire > 0.02 || ctrl.brights || ctrl.washing || angleGoal !== null
    if (dt && dt < (fast ? 1 / 62 : 1 / 32)) {
      // Thirty frames a second are plenty at rest; step up to 60 fps during live rev/backfire/camera slews.
      frame = requestAnimationFrame(draw)
      return
    }
    last = ms
    const timeSec = ms / 1000
    if (ctrl.washLeft > 0) {
      ctrl.washLeft = Math.max(0, ctrl.washLeft - dt)
      const p = 1 - ctrl.washLeft / WASH_DURATION
      ctrl.dirt = ctrl.washStartDirt * Math.max(0, 1 - p)
      ctrl.detailShine = 0.25 + 0.75 * p
      if (ctrl.washLeft <= 0) { ctrl.dirt = 0; ctrl.washing = false; ctrl.detailShine = 1 }
      car?.userData.dirt?.(ctrl.dirt)
    } else if (ctrl.detailShine > 0) {
      ctrl.detailShine = Math.max(0, ctrl.detailShine - dt * 0.14)
    }
    if (!drag) {
      if (angleGoal !== null) {
        const diff = angleGoal - angle - Math.PI * 2 * Math.round((angleGoal - angle) / (Math.PI * 2))
        if (Math.abs(diff) < 0.008) {
          angle = angleGoal
          angleGoal = null
          rest = REST
        } else {
          angle += diff * Math.min(1, dt * 7.5)
        }
      } else if (Math.abs(spinVel) > 0.005) {
        angle += spinVel * dt
        spinVel *= Math.exp(-dt * 5.2)
      } else if (rest > 0) rest -= dt
      else angle += TURN * dt
    }
    const camNext = lerpCameraPose({ ...camCur, angle }, { ...camGoal, angle }, dt)
    camCur.elev = camNext.elev
    camCur.dist = camNext.dist
    camCur.lookY = camNext.lookY
    camCur.fov = camNext.fov
    applyCamera()

    const mk = Math.min(1, dt * 6)
    for (const k of ['key', 'hemi', 'rim', 'fill', 'env', 'glow', 'poolOp', 'night']) {
      moodCur[k] += (moodGoal[k] - moodCur[k]) * mk
    }
    const flashBoost = ctrl.brights ? 0.35 : 0
    const shineBoost = ctrl.detailShine * 0.22
    key.intensity = moodCur.key + flashBoost + shineBoost * 0.6
    hemi.intensity = moodCur.hemi
    rim.intensity = moodCur.rim + shineBoost
    fill.intensity = moodCur.fill + flashBoost * 0.4
    scene.environmentIntensity = moodCur.env + shineBoost * 0.5
    // Keep setCoat(1, 0) indoors (below 1.08 rain-bead threshold & night=0); only enable wet sheen in explicit 'wet' mood.
    if (moodGoal.wet) setCoat(1.38, moodCur.night)
    else setCoat(1, 0)

    turn.rotation.y = angle
    if (car) {
      car.rotation.z = ctrl.rockRoll
      car.rotation.x = ctrl.rockPitch
    }
    car?.userData.update?.({
      speed: 0,
      steer: drag ? 0 : Math.sin(ms / 2400) * 0.35,
      time: timeSec,
      dt,
      lights: ctrl.lights,
      brake: ctrl.brake,
      hazard: ctrl.hazard,
      dark: ctrl.dark,
      backfire: ctrl.backfire,
      boost: ctrl.boost,
      glowMode: ctrl.glowMode,
    })
    finish.glow = moodCur.glow
    if (glowHex && !ctrl.dark) {
      glowPool.visible = true
      let op = moodCur.poolOp
      if (ctrl.glowMode === 'pulse') op *= 0.45 + 0.75 * Math.pow(0.5 + 0.5 * Math.sin(timeSec * 8), 2)
      else if (ctrl.glowMode === 'breathe') op *= 0.35 + 0.8 * (0.5 + 0.5 * Math.sin(timeSec * 2.4))
      if (ctrl.glowMode === 'rainbow') {
        glowColorTmp.setHSL((timeSec * 0.28) % 1, 1, 0.52)
        glowPool.material.color.copy(glowColorTmp)
      } else {
        glowPool.material.color.set(glowHex)
      }
      glowPool.material.opacity = Math.min(0.9, op)
    } else {
      glowPool.visible = false
    }
    if (size()) renderer.render(scene, camera)
    frame = requestAnimationFrame(draw)
  }
  const wake = () => {
    if (!frame && visible()) {
      last = 0
      frame = requestAnimationFrame(draw)
    }
  }
  document.addEventListener('visibilitychange', wake)
  canvas.addEventListener('pointerdown', (e) => {
    drag = { x: e.clientX, lastX: e.clientX, lastT: performance.now(), angle }
    angleGoal = null
    spinVel = 0
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return
    const now = performance.now(), dtDrag = Math.max(0.008, (now - drag.lastT) / 1000)
    const nextAngle = drag.angle + ((e.clientX - drag.x) / Math.max(1, canvas.clientWidth)) * Math.PI * 2
    spinVel = Math.max(-6, Math.min(6, ((e.clientX - drag.lastX) / Math.max(1, canvas.clientWidth)) * Math.PI * 2 / dtDrag))
    angle = nextAngle
    drag.lastX = e.clientX
    drag.lastT = now
  })
  const release = () => {
    drag = null
    rest = REST
    canvas.style.cursor = 'grab'
  }
  canvas.addEventListener('dblclick', () => {
    camGoal = { ...CAMERA_PRESETS[0] }
    angleGoal = HERO_ANGLE
    spinVel = 0
    rest = REST
    wake()
  })
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener('webglcontextlost', (e) => {
    // Give the page back its 2D art. A later show() returns false and the caller redraws it.
    e.preventDefault()
    live = false
  })

  const table = {
    show(build, model = null, plate = null) {
      if (!live || !build) return false
      try {
        const ready = model && units.unitsReady()
        const k = JSON.stringify(build) + (ready ? model : '')
        const mine = (wanted = JSON.stringify(build) + (model ?? ''))
        if (model && !ready)
          units.loadUnits().then((ok) => { if (ok && live && wanted === mine && canvas.parentNode === host) table.show(build, model, plate) })
        if (k !== shownKey) {
          const special = ready ? units.buildUnit(model) : null
          const next = special ?? buildCar(build)
          next.traverse((o) => {
            if (o.isMesh && o.name !== 'fx') o.castShadow = o.name !== 'glass'
            // Glow and flames add light to the colour and leave the canvas's alpha alone, so on
            // this see-through canvas they brighten the garage art instead of blacking it out.
            if (o.name === 'fx')
              Object.assign(o.material, {
                blending: THREE.CustomBlending,
                blendEquation: THREE.AddEquation,
                blendSrc: THREE.OneFactor,
                blendDst: THREE.OneFactor,
                blendSrcAlpha: THREE.ZeroFactor,
                blendDstAlpha: THREE.OneFactor,
              })
          })
          if (car) {
            turn.remove(car)
            car.userData.dispose?.()
          }
          car = next
          turn.add(car)
          shownKey = k
          shownPlate = ''
          fit(build.vehicle, special?.userData.size)
          const rawGlow = !special && build.glow ? modelLights?.[build.glow] : null
          glowHex = rawGlow && rawGlow !== 'off' ? rawGlow : null
          if (glowHex) glowPool.material.color.set(glowHex)
          setCoat(1, 0)
          applyCondition()
        }
        const number = plate && !model ? plate.text + plate.prov : ''
        if (number && number !== shownPlate) { car.userData.plate?.(plate.text, plate.prov); shownPlate = number }
        if (canvas.parentNode !== host || host.childNodes.length !== 1) host.replaceChildren(canvas)
        wake()
        return true
      } catch {
        return false
      }
    },
    // Switch showroom mood ('default'/'studio', 'lights'/'night', 'wet', or mood object).
    setMood(mode = 'default') {
      moodGoal = typeof mode === 'object' && mode ? mode : showroomMoodById(mode)
      wake()
    },
    // Smoothly transition camera angle & framing to a showroom preset ('hero', 'rear', 'wheel', 'low').
    setCamera(preset = 'hero') {
      const p = typeof preset === 'object' && preset ? preset : cameraPresetById(preset)
      camGoal = { ...p }
      angleGoal = p.angle
      spinVel = 0
      rest = REST
      wake()
    },
    // Live showroom grime/dent condition preview from carwear.js or explicit { dirt, dents, wear }.
    setCondition({ dirt, dents, wear = null } = {}) {
      if (wear) {
        const p = wearToPreview(wear, { grime: dirt })
        ctrl.dirt = p.dirt
        ctrl.dents = dents !== undefined ? dents : p.dents
        ctrl.wearFx = { smoke: (wear.oil ?? 1) <= 0.22 ? 0.45 : 0, wobble: 0, sag: wear.suspension ?? 0, windows: wear.windows ?? { left: false, right: false } }
        ctrl.wearParts = wear
      } else {
        if (dirt !== undefined) ctrl.dirt = Math.max(0, Math.min(1, Number(dirt) || 0))
        if (dents !== undefined) ctrl.dents = dents
        ctrl.wearFx = null
        ctrl.wearParts = null
      }
      ctrl.washing = false
      ctrl.washLeft = 0
      applyCondition()
      wake()
    },
    // Animated showroom "Wash & Detail" preview: scrubs dirt to 0 and polishes studio rim sheen.
    washAndDetail() {
      ctrl.washStartDirt = ctrl.dirt
      ctrl.washLeft = WASH_DURATION
      ctrl.washing = true
      ctrl.detailShine = 0.25
      wake()
      return { washing: true, duration: WASH_DURATION }
    },
    // Live showroom car state from showroom.js (rev rock, exhaust flame, headlights/hazards, animated glowMode, grime/dents).
    setControls(next = {}) {
      if (next.glowMode !== undefined) ctrl.glowMode = next.glowMode
      if (next.lights !== undefined) ctrl.lights = !!next.lights
      if (next.brake !== undefined) ctrl.brake = !!next.brake
      if (next.hazard !== undefined) ctrl.hazard = !!next.hazard
      if (next.dark !== undefined) ctrl.dark = !!next.dark
      if (next.backfire !== undefined) ctrl.backfire = Number(next.backfire) || 0
      if (next.boost !== undefined) ctrl.boost = !!next.boost
      if (next.brights !== undefined) ctrl.brights = !!next.brights
      if (next.rockRoll !== undefined) ctrl.rockRoll = Number(next.rockRoll) || 0
      if (next.rockPitch !== undefined) ctrl.rockPitch = Number(next.rockPitch) || 0
      if (next.revving !== undefined) ctrl.revving = !!next.revving
      if (next.dirt !== undefined && ctrl.washLeft <= 0) {
        const d = Math.max(0, Math.min(1, Number(next.dirt) || 0))
        if (d !== ctrl.dirt) { ctrl.dirt = d; car?.userData.dirt?.(d) }
      }
      if (next.dents !== undefined && next.dents !== ctrl.dents) {
        ctrl.dents = next.dents
        car?.userData.dents?.(ctrl.dents)
      }
      if (next.detailShine !== undefined && ctrl.washLeft <= 0) ctrl.detailShine = Math.max(0, Math.min(1, Number(next.detailShine) || 0))
      wake()
    },
    get canvas() {
      return canvas
    },
    dispose() {
      live = false
      cancelAnimationFrame(frame)
      document.removeEventListener('visibilitychange', wake)
      if (car) car.userData.dispose?.()
      sky.dispose()
      pool.material.map.dispose()
      pool.material.dispose()
      pool.geometry.dispose()
      glowPool.material.map.dispose()
      glowPool.material.dispose()
      glowPool.geometry.dispose()
      floor.geometry.dispose()
      floor.material.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
  return table
}
