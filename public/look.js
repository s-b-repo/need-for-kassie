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
//   street mirror  the street round the player's car, for every car to reflect (reflect.js)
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
import { createStreetMirror } from './reflect.js'
import { useRenderer as compressTextures, dispose as endTextures } from './textures.js'

const { min, max, round, sqrt, abs } = Math

// Per-cascade CSM shadow bias calibration: tight near cascade keeps tyre/kerb shadows grounded
// without peter-panning, while mid/far cascades scale normalBias up to suppress facade shadow acne.
const CASCADE_BIAS = [
  { bias: -0.00018, normalBias: 0.025 },
  { bias: -0.00025, normalBias: 0.045 },
  { bias: -0.00035, normalBias: 0.075 },
]

export function tuneCascadeShadows(sunShadows) {
  const lights = sunShadows?.csm?.lights
  if (!Array.isArray(lights)) return 0
  let tuned = 0
  for (let i = 0; i < lights.length; i++) {
    const sh = lights[i]?.shadow
    if (!sh) continue
    const cfg = CASCADE_BIAS[min(i, CASCADE_BIAS.length - 1)]
    sh.bias = cfg.bias
    sh.normalBias = cfg.normalBias
    tuned++
  }
  return tuned
}

// The canvas has no multisampling of its own. On the normal setting every frame reaches it as post's
// full-screen pass, already smoothed by SMAA, where canvas MSAA does nothing but hold a multisampled
// framebuffer (about 46 MB at 1600×900, twice that at a 1.5 pixel ratio) and resolve it each frame.
// Low never had it. Anything that would draw the game's scene straight to the canvas (a 'world' cut
// scene, say) should draw through look.post instead: a direct draw compiles every material again.
// Smart software-WebGL detection (SwiftShader, llvmpipe, Microsoft Basic Render Driver, etc.)
// so low-end/software contexts shed pixel ratio, MSAA, and heavy occlusion immediately.
export function detectSoftwareRenderer(renderer) {
  try {
    const gl = renderer?.getContext?.()
    if (!gl) return false
    const ext = gl.getExtension?.('WEBGL_debug_renderer_info')
    const raw = ext
      ? String(gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) ?? '')
      : String(gl.getParameter?.(gl.RENDERER) ?? '')
    return /swiftshader|llvmpipe|softpipe|software|basic render driver|warp/i.test(raw)
  } catch {
    return false
  }
}

// Calibrates post-processing options handed to post.js against live Gauteng weather & time of day.
// - Tames daylight bloom so crisp white cars & bright sky never halo or wash out.
// - Lifts bloom subtly at golden hour, dusk, night, rain-wet streets, and lightning flashes.
// - Tunes AO shade, film grain, vignette, and ultra-mode polish while capping software WebGL cost.
export function calibrateLookOptions(options = {}, weather = null, { effects = 2, software = false } = {}) {
  const plain = !!options.plain || !effects
  if (plain) return { ...options, plain: true, ultra: false, shade: 0, lens: 0, rush: 0, grain: 0, vignette: 0, night: 0, chroma: 0, rain: 0, golden: 0, slowmo: 0, pursuit: 0, sunGlow: null }
  const night = min(1, max(0, options.night ?? weather?.night ?? 0))
  const wetness = min(1, max(0, weather?.wetness ?? 0)) * (1 - min(1, max(0, weather?.snow ?? 0)))
  const cover = min(1, max(0, weather?.cover ?? 0))
  const flash = min(1, max(0, weather?.flash ?? 0))
  const alt = weather?.sunDirection?.y ?? 0.5
  const golden = (1 - min(1, max(0, (alt + 0.04) / 0.36))) * (1 - night) * (1 - 0.65 * cover)
  const ultra = effects >= 3 && !software

  // Crisp daylight keeps bloom selective (prevents sunlit white car blowout); night/wet/flash sing.
  // Explicit 0 inputs stay 0 so callers/photo modes can disable individual effects cleanly.
  const rawBloom = options.bloom ?? (0.35 + 0.4 * night)
  const bloomScale = 0.62 + 0.38 * night + 0.14 * golden + 0.12 * wetness + 0.22 * flash
  const bloom = rawBloom > 0 ? min(ultra ? 0.92 : 0.88, max(0.08, rawBloom * bloomScale * (ultra ? 0.92 : 1))) : 0

  // Midday hard Highveld sun gets slightly crisper contact AO; thick overcast/fog softens it.
  const rawShade = software ? 0 : (options.shade ?? (effects > 1 ? 0.85 : 0))
  const shade = rawShade > 0
    ? min(ultra ? 0.98 : 0.92, rawShade * (1.06 - 0.16 * cover - 0.08 * night))
    : 0

  // Reactive speed rush, boost/overdrive chromatic kick, dashcam rain droplets, slow-mo & pursuit wash.
  const boost = min(1, max(0, options.boost ?? 0))
  const surge = min(1, max(0, options.surge ?? 0))
  const impact = min(1, max(0, options.impact ?? 0))
  const baseRush = max(0, options.rush ?? 0)
  const rush = min(ultra ? 0.105 : 0.092, baseRush + (effects > 1 ? boost * 0.022 + surge * 0.036 : 0))
  const chroma = min(0.02, max(0, (options.chroma ?? 0) + boost * 0.007 + surge * 0.013 + impact * 0.012))
  const dashCam = (options.lens ?? 0) > 0.15
  const liveRain = weather?.rain ?? (weather?.kind === 'rain' ? 0.65 : weather?.kind === 'storm' ? 1 : 0)
  const rain = !software && dashCam ? min(1, max(0, options.rain ?? liveRain)) : 0
  const slowmo = min(1, max(0, options.slowmo ?? 0))
  const pursuit = min(1, max(0, options.pursuit ?? 0))

  // Subtle dynamic vignette & cleaner daylight film grain (sensor grain lifts naturally at night).
  const rawVignette = options.vignette ?? 0.26
  const vignette = rawVignette > 0 ? min(0.56, max(0.08, rawVignette + 0.04 * golden + 0.05 * night + rush * 0.7)) : 0
  const rawGrain = options.grain ?? 0.014
  const grain = rawGrain > 0 ? min(0.055, max(0.004, rawGrain * (0.72 + 0.34 * night + 0.1 * flash))) : 0

  return { ...options, plain: false, ultra, shade, bloom, rush, vignette, grain, night, chroma, rain, golden, slowmo, pursuit }
}

export function createRenderer({ canvas, low = false }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, stencil: true, powerPreference: 'high-performance' })
  compressTextures(renderer)
  const software = detectSoftwareRenderer(renderer)
  renderer.setPixelRatio(low || software ? 1 : min(globalThis.devicePixelRatio || 1, 1.5))
  renderer.shadowMap.enabled = !low
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.outputColorSpace = THREE.SRGBColorSpace
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.04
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
//     work: seconds of this frame spent in the game's own code. When that is most of a long frame, the
//     look is not what is slow and shedding it would cost the picture and gain nothing, so it is kept.
export function createKeeper(level) {
  const k = {
    wanted: level, lag: 0, calm: 0, patience: 20,
    choose(n) {
      k.wanted = n
      k.lag = k.calm = 0
      k.patience = 20
    },
    frame(dt, { level, thin = false, cascades = false, busy = false, work = 0 }) {
      k.lag = dt > 0.024 && work > dt * 0.6 ? max(0, k.lag - dt * 0.5) : dt > 0.024 ? k.lag + dt * (busy ? 0.25 : 1) : max(0, k.lag - dt * 0.5)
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

export function createLook({ renderer, scene, camera, weather = null, low = false, settings, unseen = null, needless = null, shadows = true }) {
  // Sun shadows. Switching them changes every lit material's shader, so only the pause menu does it.
  // When cascades are off (low/software or shadows toggled off), keep occlusion culling (sight.js)
  // and empty-instance draw skipping active directly on renderBufferDirect.
  let sunShadows = null, directFilter = null
  const detachFilter = () => {
    if (!directFilter) return
    if (renderer.renderBufferDirect === directFilter.wrapped) renderer.renderBufferDirect = directFilter.orig
    directFilter = null
  }
  const attachFilter = () => {
    if (directFilter || sunShadows || !renderer?.renderBufferDirect) return
    const orig = renderer.renderBufferDirect
    const primed = new WeakMap(), built = new WeakSet()
    const wrapped = function (cam, drawn, geometry, material, object, group) {
      if (drawn === scene && material && object?.isInstancedMesh && object.count <= 0) {
        const stamp = material.id * 4096 + material.version
        if (primed.get(object) === stamp) return
        primed.set(object, stamp)
      }
      if (drawn === scene && cam === camera && unseen && material) {
        if (!built.has(material)) built.add(material)
        else if (unseen(object, material)) return
      }
      return orig.call(this, cam, drawn, geometry, material, object, group)
    }
    renderer.renderBufferDirect = wrapped
    directFilter = { orig, wrapped }
  }
  const castShadows = (on) => {
    detachFilter()
    sunShadows?.dispose()
    sunShadows = null
    if (on && !low && weather?.sun) {
      try {
        sunShadows = createSunShadows({ renderer, scene, camera, sun: weather.sun, unseen, needless })
        tuneCascadeShadows(sunShadows)
      } catch (e) { console.error('shadows', e) }
    }
    if (!sunShadows) attachFilter()
  }
  castShadows(shadows)

  // The physical sky. Its tables take a moment to build; the weather's own palette fills in until then.
  let air = null
  if (weather && !low) {
    try { air = weather.atmosphere = createAtmosphere({ renderer }) } catch (e) { console.error('atmosphere', e) }
  }

  const environment = !low && weather?.ambient ? createEnvironment({ renderer, scene, weather }) : null

  const software = detectSoftwareRenderer(renderer)
  // The street as the cars mirror it. Costs a small extra view of the scene every few frames.
  let mirror = null
  if (!low && !software) {
    try { mirror = createStreetMirror({ renderer, scene }) } catch (e) { console.error('mirror', e) }
  }
  let post = null
  if (!low) {
    try {
      post = createPost(renderer)
      if (software && post) post.msaa = 0
    } catch (e) { console.error('post', e) }
  }
  const keeper = createKeeper(settings.effects)
  const sunVec = new THREE.Vector3(), camFwd = new THREE.Vector3(), sunGlow = [0.5, 0.5, 0]
  function updateSunGlow(eye, golden) {
    sunGlow[2] = 0
    if (!(golden > 0.04) || !weather?.sunDirection || !eye?.getWorldDirection) return sunGlow
    eye.getWorldDirection(camFwd)
    const align = camFwd.dot(weather.sunDirection)
    if (align <= 0.15) return sunGlow
    sunVec.copy(eye.position).addScaledVector(weather.sunDirection, 1000).project(eye)
    const margin = max(0, max(abs(sunVec.x) - 0.85, abs(sunVec.y) - 0.85))
    const onScreen = max(0, 1 - margin * 1.45)
    sunGlow[0] = sunVec.x * 0.5 + 0.5
    sunGlow[1] = sunVec.y * 0.5 + 0.5
    sunGlow[2] = min(1, golden * max(0, (align - 0.15) / 0.85) * onScreen)
    return sunGlow
  }

  return {
    get post() { return post },
    get sunShadows() { return sunShadows },
    get air() { return air },
    get isSoftware() { return software },
    // The Poly Haven sky being shown, for the studio shot (skylight.js `photos`), or null.
    get photos() { return environment?.photos ?? null },
    get wanted() { return keeper.wanted },
    get mirror() { return mirror },
    // After the frame is drawn: take the next piece of the street round the car at (x, y, z).
    reflect(at) {
      try { mirror?.update(at) } catch (e) {
        console.error('mirror', e)
        mirror?.dispose()
        mirror = null
      }
    },
    castShadows,
    choose(level) {
      settings.effects = level
      keeper.choose(level)
    },
    frame() {
      if (weather) sunShadows?.update(weather.lightDirection)
      environment?.update()
    },
    // One picture from another camera (a cut scene round the car), through the same passes: straight to the canvas,
    // every material in the street would need a second shader.
    from(eye, options) {
      if (post) {
        const tuned = calibrateLookOptions(options, weather, { effects: settings.effects, software })
        if (!tuned.plain) tuned.sunGlow = updateSunGlow(eye, tuned.golden)
        post.render(scene, eye, tuned)
      } else renderer.render(scene, eye)
    },
    draw(options, { dt = 0, busy = false, began = 0 } = {}) {
      if (!post) {
        renderer.render(scene, camera)
        return
      }
      try {
        const tuned = calibrateLookOptions(options, weather, { effects: settings.effects, software })
        if (!tuned.plain) tuned.sunGlow = updateSunGlow(camera, tuned.golden)
        post.render(scene, camera, tuned)
      } catch (e) {
        console.error('post', e)
        post.dispose()
        post = null
        renderer.setRenderTarget(null)
        return
      }
      const step = keeper.frame(dt, { level: settings.effects, thin: !!sunShadows?.thin, cascades: !!sunShadows, busy, work: began ? (performance.now() - began) / 1000 : 0 })
      if (step) {
        settings.effects = step.level
        if (sunShadows) sunShadows.thin = step.thin
      }
    },
    dispose() {
      detachFilter()
      sunShadows?.dispose()
      sunShadows = null
      air?.dispose()
      air = null
      environment?.dispose()
      mirror?.dispose()
      mirror = null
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
  const zenith = new THREE.Color(), horizon = new THREE.Color(), soil = new THREE.Color(), mixed = new THREE.Color(), sunGlow = new THREE.Color()
  let key = '', target = null, at = performance.now()
  return {
    photos,
    update() {
      const t = performance.now(), dt = min(0.25, (t - at) / 1000)
      at = t
      const wet = (weather.wetness ?? 0) * (1 - (weather.snow ?? 0))
      const alt = weather.sunDirection?.y ?? 0.5
      const golden = (1 - min(1, max(0, (alt + 0.04) / 0.34))) * (1 - (weather.night ?? 0))
      const envGain = 0.43 + 0.09 * golden + 0.1 * wet + 0.06 * (weather.night ?? 0)
      photos.update({
        hours: weather.time,
        kind: weather.kind,
        sun: weather.sunDirection,
        level: max(0.08, weather.ambient.intensity * envGain),
        flash: weather.flash ?? 0,
        dt,
      })
      if (photos.texture) {
        scene.environment = photos.texture
        scene.environmentRotation.copy(photos.rotation)
        scene.environmentIntensity = photos.intensity
        return
      }
      const sunStep = round((weather.sunDirection?.y ?? 0) * 8)
      const now = round(weather.night * 30) + weather.kind + round((weather.cover ?? 0) * 6) + sunStep + (weather.flash > 0.2 ? 'f' : '')
      if (now === key) return
      key = now
      const level = weather.ambient.intensity
      const sx = weather.sunDirection?.x ?? 0, sy = weather.sunDirection?.y ?? 1, sz = weather.sunDirection?.z ?? 0
      zenith.copy(weather.ambient.color).multiplyScalar(level * 0.78)
      horizon.copy(scene.fog?.color ?? zenith).multiplyScalar(0.58 + 0.42 * level)
      soil.copy(weather.ambient.groundColor).multiplyScalar(level * 0.28)
      sunGlow.setRGB(1, 0.62, 0.34).multiplyScalar(golden * 0.65 * max(0.25, level))
      for (let i = 0; i < pos.count; i++) {
        const vx = pos.getX(i) / 10, up = pos.getY(i) / 10, vz = pos.getZ(i) / 10
        if (up >= 0) {
          mixed.copy(horizon).lerp(zenith, sqrt(up))
          if (golden > 0.01) {
            const sd = max(0, vx * sx + up * sy + vz * sz)
            const k = sd * sd * (1 - up) * (1 - up)
            mixed.r += sunGlow.r * k; mixed.g += sunGlow.g * k; mixed.b += sunGlow.b * k
          }
        } else mixed.copy(horizon).lerp(soil, min(1, -up * 5))
        tint[3 * i] = mixed.r; tint[3 * i + 1] = mixed.g; tint[3 * i + 2] = mixed.b
      }
      dome.geometry.attributes.color.needsUpdate = true
      const next = pmrem.fromScene(around, 0, 0.1, 50)
      target?.dispose()
      target = next
      scene.environment = next.texture
      scene.environmentIntensity = 0.48 + 0.14 * wet + 0.08 * golden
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
