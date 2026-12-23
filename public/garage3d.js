// The garage's car in 3D: the same model free roam drives (cars3d.js, player detail), turning
// slowly on the garage floor so every looks-only part can be seen. Drag to turn it by hand.
//
//   const turntable = await createTurntable(host)   null when this machine should keep the 2D art
//   turntable.show(build)                           draws that build; false if it could not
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
  let THREE, buildCar, bodies, setCoat, finish
  try {
    ;[THREE, { buildCar, bodies }, { setCoat, finish }] = await Promise.all([import('./three.module.min.js'), import('./cars3d.js'), import('./carPaint.js')])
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
  // A studio for the lacquer to mirror: a dark room with three soft boxes overhead and a warm
  // strip low on one side, after the garage art's sunset window.
  const studio = new THREE.Scene()
  studio.add(new THREE.Mesh(new THREE.SphereGeometry(30, 24, 12), new THREE.MeshBasicMaterial({ color: 0x0b111a, side: THREE.BackSide })))
  const panel = (w, h, colour, x, y, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide }))
    m.position.set(x, y, z)
    m.lookAt(0, 0, 0)
    studio.add(m)
  }
  panel(14, 3, 0xffffff, 0, 16, 0)
  panel(10, 2.4, 0xb8cfff, -12, 9, 6)
  panel(10, 2.4, 0xfff0dc, 12, 9, -6)
  panel(26, 1.2, 0xff8a3c, 0, 2, -22)
  panel(26, 0.8, 0x3a6dff, 0, 1.5, 22)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const sky = pmrem.fromScene(studio, 0.02)
  scene.environment = sky.texture
  scene.environmentIntensity = 1.3
  pmrem.dispose()
  studio.traverse((o) => {
    o.geometry?.dispose()
    o.material?.dispose()
  })

  const key = new THREE.DirectionalLight(0xfff1dc, 1.5)
  key.position.set(1.5, 11, 3)
  key.castShadow = true
  key.shadow.mapSize.set(1024, 1024)
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 25 })
  key.shadow.radius = 4
  key.shadow.bias = -0.0005
  scene.add(key, new THREE.HemisphereLight(0xbcd0ea, 0x2a2622, 0.25))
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
  function fit(v) {
    const body = bodies[v] ?? bodies[1]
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

  return {
    show(build) {
      if (!live || !build) return false
      try {
        const k = JSON.stringify(build)
        if (k !== shownKey) {
          const next = buildCar(build)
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
          fit(build.vehicle)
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
}
