// The clear sky's colour and the sun's from a physical model of the atmosphere over Gauteng: Eric
// Bruneton's precomputed scattering as packaged in takram's three-atmosphere (vendor-render.js; MIT
// and BSD, see vendor-LICENSES.txt). The tables are built once on the GPU when the game starts.
//
// weather.js keeps drawing the sky dome, with its clouds, stars, moon, sun disc and lightning; this
// gives it what lies behind them:
//   texture       a small cube map of the cloudless sky as seen from Johannesburg, 1,750 m up,
//                 re-rendered when the sun moves (the game's own x east, y up, z south); its
//                 values are the model's radiance: multiply by exposure
//   exposure      set once so a sun 60 degrees up gives the game's own noon zenith
//   sunLight(d)   the colour of sunlight after its path through the air, brightest channel 1
//                 (white at noon, amber and then red as the sun sets)
//   horizon       the average colour of the sky 3 degrees above the horizon, for the fog, so far
//                 land meets the sky without a seam (read back from the GPU a frame or two late)
//
//   const air = createAtmosphere({ renderer })
//   air.frame(towardsSun, dt)   every frame while it is in use; does nothing until the tables are ready
//   air.ready, air.failed
//   air.dispose()
import * as THREE from './three.module.min.js'
import { SkyMaterial, PrecomputedTexturesGenerator, Ellipsoid, Geodetic, radians, getSunLightColor } from './vendor-render.js'

export const JOBURG = { lat: -26.2, lon: 28.04, height: 1750 }

// The game's axes (x east, y up, z south, metres from the map origin) into the Earth-centred frame
// the model works in.
export function worldToECEF({ lat, lon, height } = JOBURG, target = new THREE.Matrix4()) {
  const at = new Geodetic(radians(lon), radians(lat), height).toECEF()
  const east = new THREE.Vector3(), north = new THREE.Vector3(), up = new THREE.Vector3()
  Ellipsoid.WGS84.getEastNorthUpVectors(at, east, north, up)
  return target.makeBasis(east, up, north.negate()).setPosition(at)
}

// Directions the horizon colour is averaged over: all round, 3 degrees up.
const AROUND = 24
export const horizonDirections = (lift = radians(3)) =>
  Array.from({ length: AROUND }, (_, i) => {
    const a = (i / AROUND) * Math.PI * 2
    return new THREE.Vector3(Math.cos(lift) * Math.cos(a), Math.sin(lift), Math.cos(lift) * Math.sin(a))
  })

// Brightest channel to 1; black stays black.
export function normalise(colour) {
  const top = Math.max(colour.r, colour.g, colour.b)
  return top > 1e-6 ? colour.multiplyScalar(1 / top) : colour.setRGB(0, 0, 0)
}

const probeVertex = /* glsl */ `void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }`
const probeFragment = /* glsl */ `
uniform samplerCube uCube;
uniform vec3 uDirs[${AROUND}];
void main() {
  vec3 sum = vec3(0.0);
  for (int i = 0; i < ${AROUND}; i++) sum += textureCube(uCube, uDirs[i]).rgb;
  gl_FragColor = vec4(sum / float(${AROUND}), 1.0);
}`

// Noon's clear zenith in the game's own sky palette (weather.js zenithDay), luminance: the model's
// sky is scaled once so a high sun gives that, and keeps its own brightness at every other hour.
const ZENITH_NOON = 0.2126 * 0.085 + 0.7152 * 0.24 + 0.0722 * 0.7

export function createAtmosphere({ renderer, place = JOBURG, size = 64 }) {
  const toECEF = worldToECEF(place)
  const at = new THREE.Vector3().setFromMatrixPosition(toECEF)
  const sky = new SkyMaterial({ sun: false, moon: false, ground: false })
  sky.uniforms.worldToECEFMatrix.value.copy(toECEF)
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), sky)
  quad.frustumCulled = false
  const stage = new THREE.Scene().add(quad)
  const cube = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter })
  const eye = new THREE.CubeCamera(0.1, 10, cube)
  stage.add(eye)

  const probe = new THREE.ShaderMaterial({
    vertexShader: probeVertex, fragmentShader: probeFragment, depthTest: false, depthWrite: false,
    uniforms: { uCube: { value: cube.texture }, uDirs: { value: horizonDirections() } },
  })
  const probeQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), probe)
  probeQuad.frustumCulled = false
  const probeStage = new THREE.Scene().add(probeQuad)
  const probeTarget = new THREE.WebGLRenderTarget(1, 1, { type: THREE.FloatType, depthBuffer: false })
  const probeCamera = new THREE.Camera()
  const pixel = new Float32Array(4)

  const ecefSun = new THREE.Vector3(), lastSun = new THREE.Vector3(0, -2, 0), probedSun = new THREE.Vector3(0, -3, 0), sunTmp = new THREE.Vector3()
  const out = {
    texture: null, horizon: null, exposure: 1, ready: false, failed: false,
    sunLight(towardsSun, target = new THREE.Color()) {
      if (!out.ready) return target.setRGB(1, 1, 1)
      sunTmp.copy(towardsSun).transformDirection(toECEF)
      getSunLightColor(sky.transmittanceTexture, at, sunTmp, target)
      return normalise(target)
    },
    frame(towardsSun, dt = 0) {
      if (!out.ready || disposed) return
      since += dt
      if (lastSun.distanceToSquared(towardsSun) > 4e-6 || since > 2) render(towardsSun)
      sinceProbe += dt
      // The sky is a function of the sun alone: with the sun where it was, so is the horizon's colour.
      // Fetching it holds the frame up, so while it is hardly changing it is fetched less often.
      const every = calm && probedSun.distanceToSquared(lastSun) < 4e-4 ? 6 : 1.5
      if (sinceProbe > every && !reading && !(out.horizon && probedSun.equals(lastSun))) readHorizon()
    },
    dispose() {
      disposed = true
      generator.dispose()
      sky.dispose(); quad.geometry.dispose(); cube.dispose()
      probe.dispose(); probeQuad.geometry.dispose(); probeTarget.dispose()
    },
  }
  let since = 0, sinceProbe = 9, reading = false, disposed = false, calm = false

  function render(towardsSun) {
    lastSun.copy(towardsSun)
    since = 0
    ecefSun.copy(towardsSun).normalize().transformDirection(toECEF)
    sky.uniforms.sunDirection.value.copy(ecefSun)
    eye.update(renderer, stage)
  }
  // The average of a few cube directions, averaged on the GPU and read back without stalling it.
  async function average(dirs) {
    probe.uniforms.uDirs.value = dirs
    const target = renderer.getRenderTarget()
    renderer.setRenderTarget(probeTarget)
    renderer.render(probeStage, probeCamera)
    // three's own readRenderTargetPixelsAsync first asks the context which formats it can read, and that
    // question waits for every frame already queued: a hitch of tens of milliseconds. A float target can
    // always be read as RGBA floats, so it is not asked here.
    const gl = renderer.getContext(), buffer = gl.createBuffer()
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
    gl.bufferData(gl.PIXEL_PACK_BUFFER, pixel.byteLength, gl.STREAM_READ)
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.FLOAT, 0)
    gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    renderer.setRenderTarget(target)
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
    gl.flush()
    try {
      for (;;) {
        await new Promise((r) => setTimeout(r, 8))
        const state = gl.clientWaitSync(sync, 0, 0)
        if (state === gl.WAIT_FAILED || gl.isContextLost()) throw new Error('atmosphere: the sky could not be read')
        if (state !== gl.TIMEOUT_EXPIRED) break
      }
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, buffer)
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, pixel)
      gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null)
    } finally {
      gl.deleteSync(sync)
      gl.deleteBuffer(buffer)
    }
    return new THREE.Color(pixel[0], pixel[1], pixel[2])
  }
  async function readHorizon() {
    reading = true
    sinceProbe = 0
    probedSun.copy(lastSun)
    try {
      const c = await average(horizonDirections())
      if (disposed) return
      c.multiplyScalar(out.exposure)
      const was = out.horizon
      // Steady to a five-hundredth since last time: at that rate it is within a hundredth in 6 s.
      calm = !!was && Math.max(Math.abs(c.r - was.r), Math.abs(c.g - was.g), Math.abs(c.b - was.b)) < 0.002 * Math.max(c.r, c.g, c.b)
      out.horizon = c
    } catch (e) {
      out.horizon = null
    }
    reading = false
  }

  const generator = new PrecomputedTexturesGenerator(renderer)
  generator.update().then(async (textures) => {
    if (disposed) return
    Object.assign(sky, textures)
    // Calibrate once against the game's own noon zenith, with the sun 60 degrees up.
    render(sunTmp.set(0.5, Math.sqrt(3) / 2, 0))
    const zenith = await average(Array.from({ length: AROUND }, () => new THREE.Vector3(0, 1, 0)))
    const lum = 0.2126 * zenith.r + 0.7152 * zenith.g + 0.0722 * zenith.b
    if (!(lum > 0) || disposed) throw new Error('atmosphere: the sky came out black')
    out.exposure = ZENITH_NOON / lum
    out.texture = cube.texture
    lastSun.set(0, -2, 0)
    out.ready = true
  }).catch((e) => {
    out.failed = true
    console.warn('atmosphere', e)
  })
  return out
}
