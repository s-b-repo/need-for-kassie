// Camera pipeline for free roam, on pmndrs postprocessing and N8AO (vendor-render.js, see
// vendor-LICENSES.txt). The scene is drawn in high dynamic range (2× MSAA at the full setting), then:
//   N8AO        ambient occlusion from the depth buffer, half resolution and denoised (the "full"
//               camera setting; o.shade 0 turns it off)
//   bloom       a mipmapped glow round bright lights
//   AgX         tone mapping, which keeps colour in bright skies and lamps instead of burning to white
//   film look   a lookup table made from filmLook() below: contrast, colour, a cool-warm split tone
//   SMAA        for the edges MSAA cannot see: leaf cut-outs, wires, edges drawn by shaders
//   dashcam     the game's own pass: lens bow and fringing, speed streaks, vignette, the night grade
//               and sensor grain
// world.js sheds stages when the frame rate suffers; photo mode draws through the same render().
// With o.plain (camera effects off) the frame still goes through here, with no occlusion, bloom, lens or
// grain: the scene's materials then always draw into the same high-range target. Drawing straight to
// the canvas instead needs every one of them compiled again for its sRGB, tone-mapped output, a stall
// of seconds on an integrated GPU, and it toned with ACES rather than AgX.
import * as THREE from './three.module.min.js'
import {
  EffectComposer, RenderPass, EffectPass, ShaderPass, SMAAEffect, SMAAPreset, BloomEffect,
  ToneMappingEffect, ToneMappingMode, LUT3DEffect, LookupTexture, N8AOPostPass,
} from './vendor-render.js'
import { GRADE } from './neon.js'

const { min, max } = Math
const smooth = (x) => x * x * (3 - 2 * x)
const unit = (x) => min(1, max(0, x))

// The film look, sRGB in and sRGB out: a little contrast and colour back into AgX's flat picture, and
// next to no tint. Shade is already blue from the sky light; tinting it again made tar and tyres navy.
export function filmLook(r, g, b) {
  const c = [r, g, b].map((v) => v + 0.42 * (smooth(unit(v)) - v))
  const luma = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]
  const t = smooth(unit((luma - 0.14) / 0.62))
  const shadow = [0.99, 1, 1.012], light = [1.012, 1.001, 0.985]
  return c.map((v, i) => unit((luma + (v - luma) * 1.2) * (shadow[i] + (light[i] - shadow[i]) * t)))
}
// The look as a 3D lookup table (32 steps a side).
export function lookTable(size = 32) {
  const table = LookupTexture.createNeutral(size), d = table.image.data
  for (let i = 0; i < d.length; i += 4) {
    const [r, g, b] = filmLook(d[i], d[i + 1], d[i + 2])
    d[i] = r; d[i + 1] = g; d[i + 2] = b
  }
  table.needsUpdate = true
  return table
}

const DASHCAM_VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = position.xy * 0.5 + 0.5;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`
const DASHCAM = /* glsl */ `
uniform sampler2D inputBuffer;
uniform float uLens, uGrain, uTime, uVignette, uRush, uNight;
uniform float uChroma, uRain, uGolden, uSlowmo, uPursuit;
uniform vec3 uSunGlow; // xy: screen UV of low sun, z: golden forward-scatter weight
varying vec2 vUv;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
// Analytic windshield raindrop beads & trails (runs only when dashcam is active in rain).
vec3 rainDrops(vec2 uv, float t, float scale) {
  vec2 aspect = vec2(1.75, 1.0);
  vec2 st = uv * aspect * scale;
  float col = floor(st.x);
  float seed = hash(vec2(col, scale));
  st.y += t * (0.45 + seed * 0.45) + seed * 17.3;
  vec2 id = floor(st);
  vec2 f = fract(st) - 0.5;
  float h = hash(id + scale * 19.1);
  if (h < 0.46) return vec3(0.0);
  float wx = (hash(id + 7.1) - 0.5) * 0.52 + sin(st.y * 1.4 + h * 6.283) * 0.08;
  float wy = (fract(t * (0.28 + h * 0.35) + h * 9.7) - 0.5) * 0.65;
  vec2 d = f - vec2(wx, wy);
  float drop = smoothstep(0.24, 0.04, length(d * vec2(1.0, 1.45)));
  // Thin wet trail above the bead as gravity pulls it down the windscreen.
  float trail = smoothstep(0.11, 0.015, abs(d.x)) * smoothstep(-0.02, 0.06, d.y) * (1.0 - smoothstep(0.06, 0.44, d.y)) * 0.42;
  return vec3(d * (drop * 1.15 + trail * 0.35), max(drop, trail));
}
void main() {
  // A wide dashcam lens bows straight lines and splits colour towards the corners.
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  vec2 uv = 0.5 + c * (1.0 + uLens * r2) / (1.0 + uLens * 0.5);
  float rainBead = 0.0;
  if (uRain > 0.01) {
    vec3 r1 = rainDrops(uv, uTime, 8.5);
    vec3 r2d = rainDrops(uv + vec2(0.37, 0.19), uTime * 1.22, 15.0);
    uv = clamp(uv + (r1.xy * 0.022 + r2d.xy * 0.013) * uRain, 0.002, 0.998);
    rainBead = clamp(r1.z * 0.7 + r2d.z * 0.5, 0.0, 1.0) * uRain;
  }
  vec2 fringe = c * (r2 * uLens * 0.012 + smoothstep(0.04, 0.45, r2) * uChroma);
  vec3 col = (uLens > 0.0005 || uChroma > 0.0005)
    ? vec3(texture2D(inputBuffer, uv + fringe).r, texture2D(inputBuffer, uv).g, texture2D(inputBuffer, uv - fringe).b)
    : texture2D(inputBuffer, uv).rgb;
  if (uRush > 0.0) {
    // At speed (and boost/overdrive) the edges of the frame streak towards the vanishing point.
    vec2 streak = c * uRush * smoothstep(0.03, 0.42, r2);
    vec3 sum = col;
    for (int i = 1; i <= 4; i++) sum += texture2D(inputBuffer, uv - streak * float(i) * 0.25).rgb;
    col = sum / 5.0;
  }
  if (rainBead > 0.01) {
    // Wet beads catch a crisp specular glint from lamps & sky.
    col += vec3(0.055, 0.068, 0.085) * rainBead * (0.45 + 0.55 * (1.0 - uNight * 0.4));
  }
  if (uGolden > 0.01) {
    float luma = clamp(dot(col, vec3(0.2126, 0.7152, 0.0722)), 0.0, 1.0);
    vec3 split = mix(vec3(0.985, 0.99, 1.018), vec3(1.055, 1.01, 0.945), smoothstep(0.08, 0.85, luma));
    col *= mix(vec3(1.0), split, uGolden * 0.65);
  }
  if (uSunGlow.z > 0.01) {
    vec2 sd = (uv - uSunGlow.xy) * vec2(1.55, 1.0);
    float d2 = dot(sd, sd);
    float halo = exp(-d2 * 3.4) * 0.22 + exp(-abs(sd.y) * 9.5 - abs(sd.x) * 1.7) * 0.075;
    col += vec3(1.0, 0.66, 0.34) * (halo * uSunGlow.z);
  }
  if (uSlowmo > 0.01) {
    float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
    col = mix(col, vec3(lum * 0.88, lum * 0.98, lum * 1.08), uSlowmo * 0.36);
  }
  float vig = uVignette + uSlowmo * 0.14;
  col *= 1.0 - vig * smoothstep(0.18, 0.78, r2 * 1.6);
  if (uPursuit > 0.01) {
    // Subtle rear-pursuit blue/red strobe wash at the far left & right frame borders.
    float rim = smoothstep(0.30, 0.52, abs(c.x)) * (0.4 + 0.6 * smoothstep(0.0, 0.45, abs(c.y) + 0.15));
    float pulse = step(0.5, fract(uTime * 3.4));
    float side = step(0.0, c.x);
    float blue = (1.0 - side) * pulse + side * (1.0 - pulse) * 0.2;
    float red = side * (1.0 - pulse) + (1.0 - side) * pulse * 0.2;
    col += (vec3(0.08, 0.28, 0.95) * blue + vec3(0.95, 0.10, 0.08) * red) * (rim * uPursuit * 0.22);
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
  ${GRADE}
  // Sensor grain, added last so it reads the same in light and dark.
  float g = hash(gl_FragCoord.xy + fract(uTime) * 311.7) - 0.5;
  gl_FragColor.rgb += g * uGrain;
}`

export function createPost(renderer) {
  const composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0, stencilBuffer: true }) // the stencil cuts the potholes open (streetExtras.js)
  const shot = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera())
  const size = new THREE.Vector2()
  renderer.getDrawingBufferSize(size)
  const ao = new N8AOPostPass(shot.scene, shot.camera, size.x, size.y)
  Object.assign(ao.configuration, {
    aoRadius: 1.8, distanceFalloff: 0.6, intensity: 2.4, aoSamples: 8, denoiseSamples: 4, denoiseRadius: 6,
    halfRes: true, gammaCorrection: false,
    // N8AO otherwise leaves the shading out wherever anything see-through is drawn. Here that is mostly added
    // light (underglow, idle exhaust flames, lamp pools), often black: it cut bright cones and patches out of
    // the shade under the cars, and cost two more passes over the scene.
    transparencyAware: false,
  })
  ao.autoDetectTransparency = false
  const bloom = new BloomEffect({ mipmapBlur: true, levels: 5, luminanceThreshold: 1.0, luminanceSmoothing: 0.35, radius: 0.7, intensity: 0.8 })
  const tone = new ToneMappingEffect({ mode: ToneMappingMode.AGX })
  const table = lookTable()
  const look = new LUT3DEffect(table)
  const smaa = new SMAAEffect({ preset: SMAAPreset.MEDIUM })
  const grade = new EffectPass(shot.camera, bloom, tone, look)
  // The same tone and look without bloom, for o.plain: its own effects, as an effect belongs to one pass.
  const plainGrade = new EffectPass(shot.camera, new ToneMappingEffect({ mode: ToneMappingMode.AGX }), new LUT3DEffect(table))
  plainGrade.enabled = false
  const edges = new EffectPass(shot.camera, smaa)
  const dashcam = new ShaderPass(new THREE.ShaderMaterial({
    vertexShader: DASHCAM_VERT, fragmentShader: DASHCAM, depthTest: false, depthWrite: false, toneMapped: false,
    uniforms: {
      inputBuffer: { value: null }, uLens: { value: 0 }, uRush: { value: 0 }, uNight: { value: 0 },
      uGrain: { value: 0.02 }, uTime: { value: 0 }, uVignette: { value: 0.3 },
      uChroma: { value: 0 }, uRain: { value: 0 }, uGolden: { value: 0 }, uSlowmo: { value: 0 }, uPursuit: { value: 0 },
      uSunGlow: { value: new THREE.Vector3(0.5, 0.5, 0) },
    },
  }))
  for (const p of [shot, ao, grade, plainGrade, edges, dashcam]) composer.addPass(p)
  const u = dashcam.fullscreenMaterial.uniforms
  const css = new THREE.Vector2(), seen = new THREE.Vector2()
  const plainOpts = { plain: true, shade: 0, lens: 0, rush: 0, grain: 0, vignette: 0, night: 0, chroma: 0, rain: 0, golden: 0, slowmo: 0, pursuit: 0, sunGlow: null, time: 0 }
  let last = performance.now()

  // msaa: multisampling under SMAA, 0 unless set (2 or 4 for a stronger GPU).
  const out = {
    msaa: null,
    // options: { shade 0..1 (ambient occlusion), bloom, lens (0 none, about 0.5 dashcam), rush (speed
    // streaks, 0..0.1), grain, vignette, night, time, chroma, rain, golden, sunGlow, slowmo, pursuit,
    // plain (camera effects off: all of those off) }
    render(world, camera, o = {}) {
      if (o.plain) { plainOpts.time = o.time ?? 0; o = plainOpts }
      renderer.getSize(css)
      if (!css.equals(seen)) { seen.copy(css); composer.setSize(css.x, css.y, false) }
      shot.mainScene = world
      shot.mainCamera = camera
      ao.scene = world
      ao.camera = camera
      grade.mainCamera = camera
      plainGrade.mainCamera = camera
      edges.mainCamera = camera
      grade.enabled = !o.plain
      plainGrade.enabled = !!o.plain
      ao.enabled = (o.shade ?? 1) > 0
      // SMAA alone smooths the edges at low/full; Ultra (o.ultra) adds 2x MSAA, richer AO & wider bloom.
      const ultra = !!o.ultra && !o.plain
      const samples = out.msaa ?? (ultra ? 2 : 0)
      if (composer.multisampling !== samples) composer.multisampling = samples
      ao.configuration.aoSamples = ultra ? 12 : 8
      ao.configuration.denoiseSamples = ultra ? 6 : 4
      ao.configuration.aoRadius = ultra ? 2.2 : 1.8
      ao.configuration.intensity = (ultra ? 3.2 : 2.8) * (o.shade ?? 1)
      bloom.intensity = (ultra ? 1.95 : 1.6) * (o.bloom ?? 0.5)
      u.uLens.value = o.lens ?? 0
      u.uRush.value = o.rush ?? 0
      u.uNight.value = o.night ?? 0
      u.uGrain.value = o.grain ?? 0.02
      u.uVignette.value = o.vignette ?? 0.3
      u.uTime.value = o.time ?? 0
      u.uChroma.value = o.chroma ?? 0
      u.uRain.value = o.rain ?? 0
      u.uGolden.value = o.golden ?? 0
      u.uSlowmo.value = o.slowmo ?? 0
      u.uPursuit.value = o.pursuit ?? 0
      if (o.sunGlow && o.sunGlow.length >= 3) u.uSunGlow.value.set(o.sunGlow[0], o.sunGlow[1], o.sunGlow[2])
      else u.uSunGlow.value.set(0.5, 0.5, 0)
      const now = performance.now()
      composer.render(min(0.1, (now - last) / 1000))
      last = now
    },
    dispose() {
      composer.dispose()
      table.dispose()
    },
  }
  return out
}
