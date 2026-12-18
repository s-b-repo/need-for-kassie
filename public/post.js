// Camera pipeline for free roam: the scene is drawn in high dynamic range, then one pass adds
// contact shading from the depth buffer, bloom around bright lights, lens distortion and fringing
// for the dashcam, a vignette and sensor grain, and tone-maps the result for the screen.
// Costs four small extra draws a frame. world.js turns stages off if the frame rate suffers.
import * as THREE from './three.module.min.js'
import { GRADE } from './neon.js'

const VERT = /* glsl */ `
varying vec2 vUv;
void main() {
  vUv = uv;
  gl_Position = vec4(position.xy, 0.0, 1.0);
}`
// Contact shading at half resolution: how much of the hemisphere above each pixel is blocked nearby.
const SHADE = /* glsl */ `
precision highp float;
uniform sampler2D tDepth;
uniform mat4 uInverse;
uniform mat4 uProjection;
uniform vec2 uTexel;
uniform float uRadius;
varying vec2 vUv;
vec3 eye(vec2 uv) {
  float d = texture2D(tDepth, uv).x;
  vec4 p = uInverse * vec4(uv * 2.0 - 1.0, d * 2.0 - 1.0, 1.0);
  return p.xyz / p.w;
}
float ign(vec2 p) {
  return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715))));
}
void main() {
  float d = texture2D(tDepth, vUv).x;
  if (d >= 0.99999) { gl_FragColor = vec4(1.0); return; }
  vec3 p = eye(vUv);
  // Normal from the nearer neighbours, so edges do not smear.
  vec3 r = eye(vUv + vec2(uTexel.x, 0.0)) - p, l = p - eye(vUv - vec2(uTexel.x, 0.0));
  vec3 u = eye(vUv + vec2(0.0, uTexel.y)) - p, b = p - eye(vUv - vec2(0.0, uTexel.y));
  vec3 n = normalize(cross(abs(r.z) < abs(l.z) ? r : l, abs(u.z) < abs(b.z) ? u : b));
  float turn = ign(gl_FragCoord.xy) * 6.2831853, shade = 0.0;
  // The sampling disc shrinks with distance on screen but covers the same span of world.
  float reach = uRadius * uProjection[1][1] * 0.5 / max(0.3, -p.z);
  for (int i = 0; i < 9; i++) {
    float f = (float(i) + 0.5) / 9.0, a = turn + float(i) * 2.3999632;
    vec2 o = vec2(cos(a), sin(a)) * reach * sqrt(f);
    o.x *= uProjection[0][0] / uProjection[1][1];
    vec3 v = eye(vUv + o) - p;
    float dist = length(v);
    shade += max(0.0, dot(n, v / max(dist, 1e-4)) - 0.12) * smoothstep(uRadius * 1.6, uRadius * 0.4, dist);
  }
  float fade = smoothstep(260.0, 90.0, -p.z);
  gl_FragColor = vec4(vec3(1.0 - fade * clamp(shade / 9.0 * 2.2, 0.0, 0.85)), 1.0);
}`
// Bright parts of the picture at quarter resolution, then blurred each way.
const BRIGHT = /* glsl */ `
precision highp float;
uniform sampler2D tScene;
uniform vec2 uTexel;
uniform float uKnee;
varying vec2 vUv;
void main() {
  vec3 c = vec3(0.0);
  for (int x = -1; x <= 1; x += 2) for (int y = -1; y <= 1; y += 2) c += texture2D(tScene, vUv + vec2(float(x), float(y)) * uTexel).rgb;
  c *= 0.25;
  float m = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(min(c * max(0.0, m - uKnee) / max(m, 1e-4), vec3(24.0)), 1.0);
}`
const BLUR = /* glsl */ `
precision highp float;
uniform sampler2D tMap;
uniform vec2 uStep;
varying vec2 vUv;
void main() {
  vec3 c = texture2D(tMap, vUv).rgb * 0.227027;
  c += (texture2D(tMap, vUv + uStep * 1.3846).rgb + texture2D(tMap, vUv - uStep * 1.3846).rgb) * 0.316216;
  c += (texture2D(tMap, vUv + uStep * 3.2308).rgb + texture2D(tMap, vUv - uStep * 3.2308).rgb) * 0.070270;
  gl_FragColor = vec4(c, 1.0);
}`
const FINAL = /* glsl */ `
uniform sampler2D tScene;
uniform sampler2D tShade;
uniform sampler2D tBloom;
uniform vec2 uTexel;
uniform float uShade, uBloom, uLens, uGrain, uTime, uVignette, uRush, uNight;
varying vec2 vUv;
float hash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  // A wide dashcam lens bows straight lines and splits colour towards the corners.
  vec2 c = vUv - 0.5;
  float r2 = dot(c, c);
  vec2 uv = 0.5 + c * (1.0 + uLens * r2) / (1.0 + uLens * 0.5);
  vec2 fringe = c * r2 * uLens * 0.012;
  vec3 col = vec3(texture2D(tScene, uv + fringe).r, texture2D(tScene, uv).g, texture2D(tScene, uv - fringe).b);
  if (uRush > 0.0) {
    // At speed the edges of the frame streak towards the vanishing point, as on a real shutter.
    vec2 streak = c * uRush * smoothstep(0.03, 0.42, r2);
    vec3 sum = col;
    for (int i = 1; i <= 4; i++) sum += texture2D(tScene, uv - streak * float(i) * 0.25).rgb;
    col = sum / 5.0;
  }
  if (uShade > 0.0) {
    // A small blur hides the sampling pattern of the half-size pass.
    float s = 0.0;
    for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) s += texture2D(tShade, uv + vec2(float(x), float(y)) * uTexel * 2.0).r;
    col *= mix(1.0, s / 9.0, uShade);
  }
  col += texture2D(tBloom, uv).rgb * uBloom;
  col *= 1.0 - uVignette * smoothstep(0.18, 0.78, r2 * 1.6);
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  // A camera's contrast curve: deeper shadows and slightly fuller colour than the flat render.
  vec3 graded = gl_FragColor.rgb;
  graded = mix(graded, graded * graded * (3.0 - 2.0 * graded), 0.22);
  gl_FragColor.rgb = mix(vec3(dot(graded, vec3(0.2126, 0.7152, 0.0722))), graded, 1.07);
  ${GRADE}
  // Sensor grain, added after the curve so it reads the same in light and dark.
  float g = hash(gl_FragCoord.xy + fract(uTime) * 311.7) - 0.5;
  gl_FragColor.rgb += g * uGrain;
}`

export function createPost(renderer) {
  const tri = new THREE.BufferGeometry()
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2))
  const quad = new THREE.Mesh(tri, null)
  quad.frustumCulled = false
  const lens = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
  const raw = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false })
  const shade = raw(SHADE, { tDepth: { value: null }, uInverse: { value: new THREE.Matrix4() }, uProjection: { value: new THREE.Matrix4() }, uTexel: { value: new THREE.Vector2() }, uRadius: { value: 1.1 } })
  const bright = raw(BRIGHT, { tScene: { value: null }, uTexel: { value: new THREE.Vector2() }, uKnee: { value: 1.15 } })
  const blur = raw(BLUR, { tMap: { value: null }, uStep: { value: new THREE.Vector2() } })
  const final = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FINAL, depthTest: false, depthWrite: false,
    uniforms: { tScene: { value: null }, tShade: { value: null }, tBloom: { value: null }, uTexel: { value: new THREE.Vector2() }, uShade: { value: 1 }, uBloom: { value: 0.5 }, uLens: { value: 0 }, uRush: { value: 0 }, uNight: { value: 0 }, uGrain: { value: 0.02 }, uTime: { value: 0 }, uVignette: { value: 0.3 } },
  })
  let scene = null, half = null, quarterA = null, quarterB = null, width = 0, height = 0
  const size = new THREE.Vector2()
  function resize() {
    renderer.getDrawingBufferSize(size)
    if (size.x === width && size.y === height && scene) return
    width = size.x; height = size.y
    for (const t of [scene, half, quarterA, quarterB]) t?.dispose()
    scene?.depthTexture?.dispose()
    const depth = new THREE.DepthTexture(width, height)
    depth.type = THREE.UnsignedIntType
    scene = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: 4, depthTexture: depth })
    const small = (w, h, type) => new THREE.WebGLRenderTarget(Math.max(1, w), Math.max(1, h), { type, depthBuffer: false })
    half = small(width >> 1, height >> 1, THREE.UnsignedByteType)
    quarterA = small(width >> 2, height >> 2, THREE.HalfFloatType)
    quarterB = small(width >> 2, height >> 2, THREE.HalfFloatType)
  }
  const pass = (material, target) => {
    quad.material = material
    renderer.setRenderTarget(target)
    renderer.render(quad, lens)
  }
  return {
    // options: { shade 0..1, bloom, lens (0 none, about 0.5 dashcam), rush (speed streaks, 0..0.1), grain, vignette, time }
    render(world, camera, o = {}) {
      resize()
      renderer.setRenderTarget(scene)
      renderer.render(world, camera)
      const u = final.uniforms
      u.uShade.value = o.shade ?? 1
      if (u.uShade.value > 0) {
        shade.uniforms.tDepth.value = scene.depthTexture
        shade.uniforms.uInverse.value.copy(camera.projectionMatrixInverse)
        shade.uniforms.uProjection.value.copy(camera.projectionMatrix)
        shade.uniforms.uTexel.value.set(2 / width, 2 / height)
        pass(shade, half)
      }
      u.uBloom.value = o.bloom ?? 0.5
      if (u.uBloom.value > 0) {
        bright.uniforms.tScene.value = scene.texture
        bright.uniforms.uTexel.value.set(1 / width, 1 / height)
        pass(bright, quarterA)
        for (let i = 0; i < 2; i++) {
          blur.uniforms.tMap.value = quarterA.texture
          blur.uniforms.uStep.value.set((1 + i) * 4 / width, 0)
          pass(blur, quarterB)
          blur.uniforms.tMap.value = quarterB.texture
          blur.uniforms.uStep.value.set(0, (1 + i) * 4 / height)
          pass(blur, quarterA)
        }
      }
      u.tScene.value = scene.texture
      u.tShade.value = half.texture
      u.tBloom.value = quarterA.texture
      u.uTexel.value.set(1 / width, 1 / height)
      u.uLens.value = o.lens ?? 0
      u.uRush.value = o.rush ?? 0
      u.uNight.value = o.night ?? 0
      u.uGrain.value = o.grain ?? 0.02
      u.uVignette.value = o.vignette ?? 0.3
      u.uTime.value = o.time ?? 0
      pass(final, null)
    },
    dispose() {
      for (const t of [scene, half, quarterA, quarterB]) t?.dispose()
      scene?.depthTexture?.dispose()
      for (const m of [shade, bright, blur, final]) m.dispose()
      tri.dispose()
    },
  }
}
