// Sky light from real Gauteng skies: ten Poly Haven HDRIs (CC0, polyhaven.com), all photographed in
// the province, one for each part of the day and kind of weather. Paint, glass, wet tar and water
// reflect them, and every lit surface takes their colour of light from above and below.
//
// The photos are clamped first, so the sun disc (the game's own sun light does that job) and street
// lamps never burn into reflections, and evened out to the same mean sky brightness; world.js sets
// how bright the sky light is from the weather. Each is turned so its sun stands where the game's
// sun is. A change of sky (the clock moving on, the weather turning) is a crossfade of a few steps,
// mixed on the GPU, never a jump.
//
//   const sky = createSkyLight({ renderer })
//   sky.update({ hours, kind, sun, level, flash, dt })   every frame: hours (game clock), kind (weather
//       kind), sun (Vector3 towards the sun), level (how bright, 0..1+), flash (lightning, 0..1)
//   sky.texture   the environment for scene.environment, or null until the first photo has loaded
//   sky.rotation  the Euler for scene.environmentRotation; sky.intensity for scene.environmentIntensity
//   sky.dispose()
//   skyFor(hours, kind)  which photo; prepare(data, width, height)  a photo's clamp, scale and sun (pure)
import * as THREE from './three.module.min.js'
import { HDRLoader } from './vendor-render.js'

const { atan2, max, min, cos, PI } = Math

// [id, where, from hour, to hour] for clear skies; the rest stand in for their weather at any hour of daylight.
export const SKIES = {
  zwartkops_start_morning: { place: 'Zwartkops raceway, Centurion', from: 5.2, to: 7 },
  zwartkops_straight_morning: { place: 'Zwartkops raceway, Centurion', from: 7, to: 10.5 },
  orlando_stadium: { place: 'Orlando Stadium, Soweto', from: 10.5, to: 14 },
  zwartkops_curve_afternoon: { place: 'Zwartkops raceway, Centurion', from: 14, to: 16.8 },
  highway_bridge_sunset: { place: 'a highway bridge, Bryanston', from: 16.8, to: 18.4 },
  sunset_jhbcentral: { place: 'a rooftop, Johannesburg CBD', from: 18.4, to: 19.4 },
  preller_drive: { place: 'Preller Drive, Northcliff', night: true },
  cedar_bridge_2: { place: 'Cedar Road bridge, Fourways', weather: 'cloudy' },
  suburban_soccer_park: { place: 'a soccer park, Centurion', weather: 'rain' },
  kloofendal_misty_morning: { place: 'Kloofendal, Roodepoort', weather: 'snow' },
}
// Radiance above this many times the mean sky is the sun or a lamp: clipped. (prepare measures the
// mean with the same clip in the photo's own units, where a clear sky averages about 1 to 2.)
export const CLIP = 12

export function skyFor(hours, kind = 'clear') {
  const h = ((hours % 24) + 24) % 24
  if (h < 5.2 || h >= 19.4) return 'preller_drive'
  if (h >= 18.4) return 'sunset_jhbcentral'
  if (kind === 'storm' || kind === 'rain') return 'suburban_soccer_park'
  if (kind === 'snow') return 'kloofendal_misty_morning'
  if (kind === 'cloudy' && h > 7 && h < 16.8) return 'cedar_bridge_2'
  for (const [id, s] of Object.entries(SKIES)) if (s.from !== undefined && h >= s.from && h < s.to) return id
  return 'orlando_stadium'
}

// A photo's numbers: the scale that brings its clipped sky to a mean of 1, and the bearing of its sun
// (the brightest point) as atan2(z, x) in three's equirectangular layout (row 0 at the top).
export function prepare(data, width, height) {
  let best = -1, at = 0, sum = 0, weight = 0
  for (let y = 0; y < height; y++) {
    const lat = (0.5 - (y + 0.5) / height) * PI, w = cos(lat)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4, L = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
      if (L > best) { best = L; at = x }
      if (lat > 0.05) { sum += min(L, CLIP) * w; weight += w }
    }
  }
  return { scale: weight && sum ? weight / sum : 1, sun: ((at + 0.5) / width - 0.5) * 2 * PI }
}

const MIX = /* glsl */ `
uniform sampler2D tA, tB;
uniform float uScaleA, uScaleB, uMix, uClip;
varying vec2 vUv;
vec3 clipped(vec3 c) {
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  return c * min(1.0, uClip / max(l, 1e-6));
}
void main() {
  // Evened out first, then clipped: a lamp in the night photo is no brighter, against its sky, than the sun's glare in a day one.
  vec3 a = clipped(texture2D(tA, vUv).rgb * uScaleA);
  vec3 b = clipped(texture2D(tB, vUv).rgb * uScaleB);
  vec3 c = mix(a, b, uMix);
  // With the sun clipped away only blue sky is left, and open shade came out navy. In a street the walls
  // and tar in the sun light the shade as well, warm on cool: the blue is eased by that much. Dawn and
  // dusk, warmer than they are blue, keep all their colour.
  float cool = clamp(2.0 * (c.b - c.r) / max(c.b, 1e-4), 0.0, 1.0);
  c = mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))) * vec3(1.02, 1.0, 0.98), 0.72 * cool);
  gl_FragColor = vec4(c, 1.0);
}`

export function createSkyLight({ renderer, url = (id) => `/assets/sky-${id}.bin` }) {
  const loader = new HDRLoader().setDataType(THREE.FloatType)
  const skies = new Map() // id -> { texture, scale, sun } once loaded, or a promise while loading
  const pmrem = new THREE.PMREMGenerator(renderer)
  const flat = new THREE.WebGLRenderTarget(1024, 512, { type: THREE.HalfFloatType, depthBuffer: false })
  flat.texture.mapping = THREE.EquirectangularReflectionMapping
  const material = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: MIX, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: { tA: { value: null }, tB: { value: null }, uScaleA: { value: 1 }, uScaleB: { value: 1 }, uMix: { value: 0 }, uClip: { value: CLIP } },
  })
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), material)
  quad.frustumCulled = false
  const lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  let shown = null, from = null, fade = 1, target = null, step = -1
  const out = { texture: null, rotation: new THREE.Euler(), intensity: 0 }

  function load(id) {
    if (skies.has(id)) return
    skies.set(id, loader.loadAsync(url(id)).then((t) => {
      const facts = prepare(t.image.data, t.image.width, t.image.height)
      t.minFilter = t.magFilter = THREE.NearestFilter
      t.generateMipmaps = false
      t.needsUpdate = true
      skies.set(id, { texture: t, ...facts })
    }).catch(() => skies.set(id, null)))
  }
  const ready = (id) => { const s = skies.get(id); return s && !(s instanceof Promise) ? s : null }

  // Mix the two photos into the flat target and rebuild the environment from it.
  function bake(a, b, t) {
    material.uniforms.tA.value = a.texture; material.uniforms.uScaleA.value = a.scale
    material.uniforms.tB.value = b.texture; material.uniforms.uScaleB.value = b.scale
    material.uniforms.uMix.value = t
    const was = renderer.getRenderTarget()
    renderer.setRenderTarget(flat)
    renderer.render(quad, lens)
    renderer.setRenderTarget(was)
    const next = pmrem.fromEquirectangular(flat.texture)
    target?.dispose()
    target = next
    out.texture = next.texture
  }

  out.update = ({ hours = 12, kind = 'clear', sun = null, level = 1, flash = 0, dt = 0 } = {}) => {
    const want = skyFor(hours, kind)
    load(want)
    const next = ready(want)
    if (next && shown !== want) {
      // Start a crossfade from whatever is showing (or show the first photo straight away).
      from = shown && ready(shown) ? shown : want
      shown = want
      fade = from === want ? 1 : 0
      step = -1
    }
    const a = ready(from), b = ready(shown)
    if (!b) return out
    fade = min(1, fade + dt / 2.5)
    const s = fade >= 1 ? 8 : Math.floor(fade * 8)
    if (s !== step) { step = s; bake(a ?? b, b, s / 8) }
    // Turn the photo so its sun stands at the game's: three looks the environment up through the
    // negated Euler for render-target textures, so the turn is the photo's bearing less the game's.
    const bearing = a && fade < 1 ? a.sun + (b.sun - a.sun) * fade : b.sun
    if (sun) out.rotation.set(0, bearing - atan2(sun.z, sun.x), 0)
    out.intensity = max(0, level) * (1 + 2.5 * flash)
    return out
  }
  // The photo now showing, unclipped, for the path-traced studio shot (pathshot.js): { texture (an
  // equirectangular DataTexture), scale, sun (bearing of its brightest column), id }.
  Object.defineProperty(out, 'photo', { get: () => { const s = ready(shown); return s ? { ...s, id: shown } : null } })
  out.dispose = () => {
    for (const s of skies.values()) if (s && !(s instanceof Promise)) s.texture.dispose()
    target?.dispose()
    flat.dispose()
    pmrem.dispose()
    material.dispose()
    quad.geometry.dispose()
  }
  return out
}
