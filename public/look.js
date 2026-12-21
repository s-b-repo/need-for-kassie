// The camera and its light: everything between the free-roam scene and the screen, in one place.
//
//   const renderer = createRenderer({ canvas, low })
//   const look = createLook({ renderer, scene, camera, weather, low, settings })
//   each frame, after weather.update:  look.frame()
//   to draw it:                        look.draw(options, { dt, busy })   options as post.js render()
//   pause menu:                        look.choose(level), look.castShadows(on)
//   when the world closes:             look.dispose(), then the renderer's own
//
// What it holds:
//   sun shadows    three cascades (sunshadows.js); without them the weather's single map round the car
//   atmosphere     the clear sky's colours and sunlight (atmosphere.js), handed to the weather
//   sky light      a Poly Haven sky for the hour and weather as the environment (skylight.js), and a
//                  small dome of the weather's colours until the first has loaded
//   post           post.js; at effects 0 it still draws, plainly, so no material is ever compiled twice
//   keeper         holds the frame rate by shedding stages (createKeeper, below)
//
// settings.effects is the live level (0 off, 1 lens and bloom, 2 full, 3 ultra); the keeper moves it, and
// choose() sets what the player wants it to come back to. Nothing here is drawn on low except the scene.
import * as THREE from './three.module.min.js'
import { createPost } from './post.js'
import { createSunShadows } from './sunshadows.js'
import { createAtmosphere } from './atmosphere.js'
import { createSkyLight } from './skylight.js'
import { useRenderer as compressTextures, dispose as endTextures } from './textures.js'

const { min, max, round, sqrt } = Math

// The canvas has no multisampling of its own. On the normal setting every frame reaches it as post's
// full-screen pass, already smoothed by SMAA, where canvas MSAA does nothing but hold a multisampled
// framebuffer (about 46 MB at 1600×900, twice that at a 1.5 pixel ratio) and resolve it each frame.
// Low never had it. Anything that would draw the game's scene straight to the canvas (a 'world' cut
// scene, say) should draw through look.post instead: a direct draw compiles every material again.
export function createRenderer({ canvas, low = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
  compressTextures(renderer)
  renderer.setPixelRatio(low ? 1 : min(globalThis.devicePixelRatio || 1, 1.5))
  renderer.shadowMap.enabled = !low
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.08
  return renderer
}

// The frame-rate keeper. Long frames (over 24 ms) build up lag; after about three seconds of them it
// sheds a stage. Smooth ones (under 19 ms) build up calm, and after `patience` seconds of that a
// stage comes back; patience doubles each time a stage is shed, so a machine that cannot hold one is
// not asked again and again. The stages, measured on the Iris Xe on 2026-12-19:
//   full effects -> lens and bloom   about 9 fps (the occlusion pass)
//   cascades thinned                 2 to 5 fps: the far ones are redrawn every 6th and 12th frame
//   lens and bloom -> off            the rest
// None of them changes a material's shader: switching the cascades off, or drawing past post, did,
// and the recompile stalled a frame for 7.8 s.
//   const keeper = createKeeper(level)
//   keeper.frame(dt, { level, thin, cascades, busy }) -> null | { level, thin }
//     busy: streets are being built, so a long frame says less about what the look costs
export function createKeeper(level) {
  const k = {
    wanted: level, lag: 0, calm: 0, patience: 20,
    choose(n) {
      k.wanted = n
      k.lag = k.calm = 0
      k.patience = 20
    },
    frame(dt, { level, thin = false, cascades = false, busy = false }) {
      k.lag = dt > 0.024 ? k.lag + dt * (busy ? 0.25 : 1) : max(0, k.lag - dt * 0.5)
      k.calm = dt < 0.019 ? k.calm + dt : max(0, k.calm - 1)
      const thinnable = cascades && !thin
      if (k.lag > 3 && (level > 0 || thinnable)) {
        k.lag = k.calm = 0
        k.patience = min(320, k.patience * 2)
        return level > 1 || !thinnable ? { level: level - 1, thin } : { level, thin: true }
      }
      if (k.calm > k.patience && (level < k.wanted || thin)) {
        k.lag = k.calm = 0
        return level < min(1, k.wanted) || (!thin && level < k.wanted) ? { level: level + 1, thin } : { level, thin: false }
      }
      return null
    },
  }
  return k
}

export function createLook({ renderer, scene, camera, weather = null, low = false, settings }) {
  // Sun shadows. Switching them changes every lit material's shader, so only the pause menu does it.
  let sunShadows = null
  const castShadows = (on) => {
    sunShadows?.dispose()
    sunShadows = null
    if (on && !low && weather?.sun) {
      try { sunShadows = createSunShadows({ renderer, scene, camera, sun: weather.sun }) } catch (e) { console.error('shadows', e) }
    }
  }
  castShadows(true)

  // The physical sky. Its tables take a moment to build; the weather's own palette fills in until then.
  let air = null
  if (weather && !low) {
    try { air = weather.atmosphere = createAtmosphere({ renderer }) } catch (e) { console.error('atmosphere', e) }
  }

  const environment = !low && weather?.ambient ? createEnvironment({ renderer, scene, weather }) : null

  let post = null
  if (!low) {
    try { post = createPost(renderer) } catch (e) { console.error('post', e) }
  }
  const keeper = createKeeper(settings.effects)

  return {
    get post() { return post },
    get sunShadows() { return sunShadows },
    get air() { return air },
    // The Poly Haven sky being shown, for the studio shot (skylight.js `photos`), or null.
    get photos() { return environment?.photos ?? null },
    get wanted() { return keeper.wanted },
    castShadows,
    choose(level) {
      settings.effects = level
      keeper.choose(level)
    },
    frame() {
      if (weather) sunShadows?.update(weather.lightDirection)
      environment?.update()
    },
    draw(options, { dt = 0, busy = false } = {}) {
      if (!post) {
        renderer.render(scene, camera)
        return
      }
      try {
        post.render(scene, camera, { ...options, plain: !settings.effects, ultra: settings.effects >= 3 })
      } catch (e) {
        console.error('post', e)
        post.dispose()
        post = null
        renderer.setRenderTarget(null)
        return
      }
      const step = keeper.frame(dt, { level: settings.effects, thin: !!sunShadows?.thin, cascades: !!sunShadows, busy })
      if (step) {
        settings.effects = step.level
        if (sunShadows) sunShadows.thin = step.thin
      }
    },
    dispose() {
      sunShadows?.dispose()
      sunShadows = null
      air?.dispose()
      environment?.dispose()
      post?.dispose()
      post = null
      endTextures()
    },
  }
}

// Sky light: the sky every surface reflects according to how glossy it is. Wet tar, glass and paint
// pick it up; dry tar barely does. It is a real Gauteng sky for the hour and weather (skylight.js,
// Poly Haven photographs); until the first has loaded, a small dome of the sky as the weather has it,
// prefiltered again only when the weather's look changes.
function createEnvironment({ renderer, scene, weather }) {
  const photos = createSkyLight({ renderer })
  const pmrem = new THREE.PMREMGenerator(renderer)
  const dome = new THREE.Mesh(new THREE.SphereGeometry(10, 24, 12), new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, toneMapped: false }))
  const around = new THREE.Scene()
  around.add(dome)
  const pos = dome.geometry.attributes.position, tint = new Float32Array(pos.count * 3)
  dome.geometry.setAttribute('color', new THREE.BufferAttribute(tint, 3))
  const zenith = new THREE.Color(), horizon = new THREE.Color(), soil = new THREE.Color(), mixed = new THREE.Color()
  let key = '', target = null, at = performance.now()
  return {
    photos,
    update() {
      const t = performance.now(), dt = min(0.25, (t - at) / 1000)
      at = t
      photos.update({ hours: weather.time, kind: weather.kind, sun: weather.sunDirection, level: weather.ambient.intensity * 0.45, dt })
      if (photos.texture) {
        scene.environment = photos.texture
        scene.environmentRotation.copy(photos.rotation)
        scene.environmentIntensity = photos.intensity
        return
      }
      const now = round(weather.night * 30) + weather.kind + round((weather.cover ?? 0) * 6) + (weather.flash > 0.2 ? 'f' : '')
      if (now === key) return
      key = now
      const level = weather.ambient.intensity
      zenith.copy(weather.ambient.color).multiplyScalar(level * 0.8)
      horizon.copy(scene.fog?.color ?? zenith).multiplyScalar(0.55 + 0.45 * level)
      soil.copy(weather.ambient.groundColor).multiplyScalar(level * 0.22)
      for (let i = 0; i < pos.count; i++) {
        const up = pos.getY(i) / 10
        if (up >= 0) mixed.copy(horizon).lerp(zenith, sqrt(up))
        else mixed.copy(horizon).lerp(soil, min(1, -up * 5))
        tint[3 * i] = mixed.r; tint[3 * i + 1] = mixed.g; tint[3 * i + 2] = mixed.b
      }
      dome.geometry.attributes.color.needsUpdate = true
      const next = pmrem.fromScene(around, 0, 0.1, 50)
      target?.dispose()
      target = next
      scene.environment = next.texture
      scene.environmentIntensity = 0.5
    },
    dispose() {
      photos.dispose()
      scene.environment = null
      target?.dispose()
      pmrem.dispose()
      dome.geometry.dispose()
      dome.material.dispose()
    },
  }
}
