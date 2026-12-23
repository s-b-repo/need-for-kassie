// The garage's car in 3D: the same model free roam drives (cars3d.js, player detail), turning
// slowly on the garage floor so every looks-only part can be seen. Drag to turn it by hand.
//
//   const turntable = await createTurntable(host)   null when this machine should keep the 2D art
//   turntable.show(build, model)                    draws that build; false if it could not. model: a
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
const GLOW = 0.4 // the underglow under the showroom's lamps
const REST = 2.5 // seconds after a drag before it turns again

function choice() {
  try {
    return globalThis.localStorage?.getItem(KEY) ?? ''
  } catch {
    return ''
  }
}

export async function createTurntable(host, { force = choice() } = {}) {
  if (!host || typeof document === 'undefined' || force === 'off') return null
  let THREE, buildCar, bodies, setCoat, finish, units
  try {
    ;[THREE, { buildCar, bodies }, { setCoat, finish }, units] = await Promise.all([import('./three.module.min.js'), import('./cars3d.js'), import('./carPaint.js'), import('./units3d.js')])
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
  renderer.toneMapping = THREE.NeutralToneMapping
  renderer.toneMappingExposure = 1.05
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
  key.shadow.radius = 4
  key.shadow.bias = -0.0005
  scene.add(key, new THREE.HemisphereLight(0xbcd0ea, 0x2a2622, 0.4))
  // The garage art is the floor: the canvas only adds the car's shadow on it.
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(20, 20).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.42 }))
  floor.receiveShadow = true
  scene.add(floor)
  // And a soft dark pool under the body, where the sun's shadow alone would look too sharp.
  const blot = document.createElement('canvas')
  blot.width = blot.height = 64
  const g = blot.getContext('2d')
  const fade = g.createRadialGradient(32, 32, 4, 32, 32, 32)
  fade.addColorStop(0, 'rgba(0,0,0,0.7)')
  fade.addColorStop(1, 'rgba(0,0,0,0)')
  g.fillStyle = fade
  g.fillRect(0, 0, 64, 64)
  const pool = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(blot), transparent: true, depthWrite: false }))
  pool.position.y = 0.004
  scene.add(pool)

  const camera = new THREE.PerspectiveCamera(24, ASPECT, 0.1, 100)
  const turn = new THREE.Group()
  scene.add(turn)

  let car = null, shownKey = '', angle = Math.PI - 0.62, rest = 0, last = 0, frame = 0, live = true, drag = null
  let wanted = '' // the newest show(), for a model that arrives late
  function fit(v, own) {
    const body = own ? { length: own.hl * 2, width: own.hw * 2, height: own.height } : bodies[v] ?? bodies[1]
    // Frame the longest body the same size on screen, so a change of car reads as a change of car.
    const reach = Math.max(4.6, body.length)
    camera.position.set(0, reach * 0.34, reach * 1.72)
    camera.lookAt(0, body.height * 0.36, 0)
    pool.scale.set(body.width * 1.5, 1, body.length * 1.15)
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
    if (dt && dt < 1 / 32) {
      // Thirty frames a second are plenty for a car on a turntable.
      frame = requestAnimationFrame(draw)
      return
    }
    last = ms
    if (!drag) {
      if (rest > 0) rest -= dt
      else angle += TURN * dt
    }
    turn.rotation.y = angle
    car?.userData.update?.({ speed: 0, steer: drag ? 0 : Math.sin(ms / 2400) * 0.35, time: ms / 1000, dt, lights: true })
    finish.glow = GLOW // free roam sets its own every frame, by the hour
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
    drag = { x: e.clientX, angle }
    canvas.setPointerCapture(e.pointerId)
    canvas.style.cursor = 'grabbing'
  })
  canvas.addEventListener('pointermove', (e) => {
    if (!drag) return
    angle = drag.angle + ((e.clientX - drag.x) / Math.max(1, canvas.clientWidth)) * Math.PI * 2
  })
  const release = () => {
    drag = null
    rest = REST
    canvas.style.cursor = 'grab'
  }
  canvas.addEventListener('pointerup', release)
  canvas.addEventListener('pointercancel', release)
  canvas.addEventListener('webglcontextlost', (e) => {
    // Give the page back its 2D art. A later show() returns false and the caller redraws it.
    e.preventDefault()
    live = false
  })

  const table = {
    show(build, model = null) {
      if (!live || !build) return false
      try {
        const ready = model && units.unitsReady()
        const k = JSON.stringify(build) + (ready ? model : '')
        const mine = (wanted = JSON.stringify(build) + (model ?? ''))
        if (model && !ready)
          units.loadUnits().then((ok) => { if (ok && live && wanted === mine && canvas.parentNode === host) table.show(build, model) })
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
          fit(build.vehicle, special?.userData.size)
          setCoat(1, 0)
        }
        if (canvas.parentNode !== host || host.childNodes.length !== 1) host.replaceChildren(canvas)
        wake()
        return true
      } catch {
        return false
      }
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
      floor.geometry.dispose()
      floor.material.dispose()
      renderer.dispose()
      canvas.remove()
    },
  }
  return table
}
