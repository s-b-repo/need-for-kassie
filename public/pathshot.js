// A path-traced studio shot of the player's car: the car on a disc of tar under the real Gauteng sky
// photo the game is lit by (skylight.js), rendered by three-gpu-pathtracer (vendor-pathtracer.js; MIT,
// with three-mesh-bvh) in a GPU context of its own, then copied out as a picture. The city stays out:
// three million triangles of streets would take minutes to index; one car takes a moment.
//
//   const shot = await pathShot({ renderer, car, camera, photo, ground, samples, tiles, onProgress, signal })
//     car       the car's mesh (buildCar); copied as it stands, dents, lamps and all
//     photo     skylight's .photo: { texture, scale, sun }; without one, an even grey sky
//     ground    height of the road under the car
//   → a 2D canvas with the picture, or null if cancelled (signal.aborted)
//
// The tracer reads materials' plain parameters (colour, maps, vertex colours, roughness, metalness,
// emission, opacity), not the game's shader patches, so lacquer flakes, dents drawn in the shader and
// wind in the trees are not in the shot; what three's physical material can say about them is.
import * as THREE from './three.module.min.js'
import { WebGLPathTracer } from './vendor-pathtracer.js'

const WHITE = new THREE.Color(1, 1, 1), BLACK = new THREE.Color(0, 0, 0)

// The parts of a material the tracer understands, on a plain physical material.
export function plainMaterial(m) {
  const p = new THREE.MeshPhysicalMaterial({
    color: m.color ?? WHITE, map: m.map ?? null, vertexColors: !!m.vertexColors,
    roughness: m.roughness ?? 0.6, metalness: m.metalness ?? 0, roughnessMap: m.roughnessMap ?? null, metalnessMap: m.metalnessMap ?? null,
    normalMap: m.normalMap ?? null, emissive: m.emissive ?? BLACK, emissiveIntensity: m.emissiveIntensity ?? 1, emissiveMap: m.emissiveMap ?? null,
    transparent: !!m.transparent, opacity: m.opacity ?? 1, alphaMap: m.alphaMap ?? null, side: m.side ?? THREE.FrontSide,
    clearcoat: m.clearcoat ?? 0, clearcoatRoughness: m.clearcoatRoughness ?? 0, transmission: m.transmission ?? 0, ior: m.ior ?? 1.5,
  })
  if (m.normalScale) p.normalScale.copy(m.normalScale)
  return p
}

// Copies of every visible mesh under `car`, fixed in world space; instanced parts become one mesh each.
export function carCopies(car) {
  car.updateMatrixWorld(true)
  const out = [], made = new Map(), one = new THREE.Matrix4()
  const plain = (m) => {
    if (!made.has(m)) made.set(m, plainMaterial(m))
    return made.get(m)
  }
  car.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry?.attributes.position) return
    // Underglow and exhaust flames are added light, black when idle: solid here, they would be black cones.
    if (o.material?.blending === THREE.AdditiveBlending) return
    const material = Array.isArray(o.material) ? o.material.map(plain) : plain(o.material)
    const place = (matrix) => {
      const m = new THREE.Mesh(o.geometry, material)
      m.matrixAutoUpdate = false
      m.matrix.copy(matrix)
      m.matrixWorld.copy(matrix)
      out.push(m)
    }
    if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, one); place(new THREE.Matrix4().multiplyMatrices(o.matrixWorld, one)) }
    else place(o.matrixWorld)
  })
  return { meshes: out, materials: [...made.values()] }
}

// The studio: the car on 40 m of tar, under the photo.
export function studio(car, { photo = null, ground = 0, level = 1 } = {}) {
  const scene = new THREE.Scene()
  const { meshes, materials } = carCopies(car)
  for (const m of meshes) scene.add(m)
  const centre = new THREE.Vector3().setFromMatrixPosition(car.matrixWorld)
  const tar = new THREE.Mesh(new THREE.CircleGeometry(40, 64).rotateX(-Math.PI / 2), new THREE.MeshPhysicalMaterial({ color: 0x2b2b2d, roughness: 0.92 }))
  tar.position.set(centre.x, ground - 0.005, centre.z)
  scene.add(tar)
  materials.push(tar.material)
  if (photo?.texture) {
    photo.texture.mapping = THREE.EquirectangularReflectionMapping
    scene.environment = scene.background = photo.texture
    scene.environmentIntensity = scene.backgroundIntensity = photo.scale * level
  } else {
    scene.background = new THREE.Color(0.55, 0.6, 0.68)
    scene.add(new THREE.HemisphereLight(0xdfe8ff, 0x3a342c, 1.2))
  }
  return { scene, dispose: () => { for (const m of materials) m.dispose(); tar.geometry.dispose() } }
}

const nextFrame = () => new Promise((done) => requestAnimationFrame(() => done()))

export async function pathShot({ renderer: game, car, camera, photo = null, rotation = 0, ground = 0, level = 1, samples = 128, bounces = 4, tiles = 4, onProgress = null, signal = null }) {
  const { scene, dispose } = studio(car, { photo, ground, level })
  scene.environmentRotation.y = scene.backgroundRotation.y = rotation
  // The tracer gets a GPU context of its own. Its shader is enormous, and on a busy integrated GPU
  // building it can take long enough for the browser to reset the context: the game's own render
  // targets (the sky light, the atmosphere's tables) would not come back from that.
  const canvas = document.createElement('canvas')
  canvas.width = game.domElement.width
  canvas.height = game.domElement.height
  const renderer = new THREE.WebGLRenderer({ canvas, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(1)
  renderer.setSize(canvas.width, canvas.height, false)
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = game.toneMappingExposure
  const tracer = new WebGLPathTracer(renderer)
  try {
    tracer.renderToCanvas = true
    tracer.rasterizeScene = false
    tracer.renderDelay = 0
    tracer.fadeDuration = 0
    // Its own canvas pass fades the trace in over the raster view; with no raster view, draw it opaque.
    tracer.renderToCanvasCallback = (target, r, quad) => {
      quad.material.opacity = 1
      const clear = r.autoClear
      r.autoClear = false
      quad.render(r)
      r.autoClear = clear
    }
    tracer.minSamples = 0
    tracer.bounces = bounces
    tracer.filterGlossyFactor = 0.5
    // One tile is drawn a frame. Small tiles keep each draw short: on an integrated GPU a long draw
    // trips the driver's watchdog, which takes the whole game's GPU context down with it.
    tracer.tiles.set(tiles, tiles)
    // One car is a few thousand triangles: its index builds in milliseconds, so no worker is needed.
    onProgress?.({ stage: 'building', done: 0 })
    tracer.setScene(scene, camera)
    let picture = null
    while (tracer.samples < samples) {
      if (signal?.aborted) return null
      if (renderer.getContext().isContextLost()) throw new Error('the GPU gave up on the render')
      tracer.renderSample()
      onProgress?.({ stage: 'tracing', done: tracer.samples / samples, samples: Math.floor(tracer.samples) })
      if (tracer.samples >= samples) {
        picture = document.createElement('canvas')
        picture.width = canvas.width
        picture.height = canvas.height
        const pen = picture.getContext('2d')
        pen.fillStyle = '#000'
        pen.fillRect(0, 0, canvas.width, canvas.height)
        pen.drawImage(canvas, 0, 0)
        break
      }
      await nextFrame()
    }
    return picture
  } finally {
    tracer.dispose()
    dispose()
    renderer.dispose()
    renderer.forceContextLoss()
  }
}
