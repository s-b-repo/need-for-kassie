// What the cars mirror: the street they are standing in. A small cube of the scene is taken from the
// player's car, one face at a time over several frames, prefiltered (PMREM) and given to every lacquered
// car as its environment, so bonnets, flanks and glass carry the real buildings, road, signs and sky, and
// a car in the shade of a tower is lit as one. Without it (low setting, or until the first cube is
// finished) cars keep the sky photo and carPaint.js's made-up skyline.
//
//   const street = createStreetMirror({ renderer, scene })
//   street.update({ x, y, z, hide, dt })   after the frame is drawn, so the sun's shadow maps are already
//                                          made; hide: objects left out (the player's own car and lights)
//   street.ready                           whether the cars are using it
//   street.dispose()                       gives the cars the sky back
import * as THREE from './three.module.min.js'

// The same size as the sky photo's environment (1024 wide / 4). three writes the size into each shader,
// so another one here would have every car material compiled again.
export const FACE = 256

// Frames between one step and the next. Six faces and the filtering make seven steps: about eight new
// pictures a second on a fast machine, one every couple of seconds on one that is already short of time.
export const pace = (dt) => (dt < 0.02 ? 1 : dt < 0.03 ? 2 : dt < 0.045 ? 4 : 6)

export function createStreetMirror({ renderer, scene, near = 0.4, far = 320 }) {
  const cube = new THREE.WebGLCubeRenderTarget(FACE, { type: THREE.HalfFloatType, generateMipmaps: false })
  const eye = new THREE.CubeCamera(near, far, cube)
  const pmrem = new THREE.PMREMGenerator(renderer)
  const worn = new Set(), out = []
  let target = null, step = 0, wait = 0, smooth = 0.016

  function wear() {
    scene.traverse((o) => {
      const m = o.material
      if (!m?.userData?.probe || worn.has(m)) return // carPaint.js lacquer() and mirrors() mark a car's materials
      m.envMap = target.texture
      m.userData.probe.value = 1
      worn.add(m)
      m.addEventListener('dispose', function gone() { m.removeEventListener('dispose', gone); worn.delete(m) })
    })
  }

  return {
    get ready() { return !!target },
    update({ x, y, z, hide = [], dt = 0.016 }) {
      smooth += (Math.min(0.2, dt) - smooth) * 0.05
      if (wait-- > 0) return
      wait = pace(smooth) - 1
      if (step === 6) {
        target = pmrem.fromCubemap(cube.texture, target)
        wear()
        step = 0
        return
      }
      // All six faces from one point: a car on the move would otherwise leave seams between them.
      if (step === 0) {
        eye.position.set(x, y + 0.9, z)
        if (eye.coordinateSystem !== renderer.coordinateSystem) {
          eye.coordinateSystem = renderer.coordinateSystem
          eye.updateCoordinateSystem()
        }
        eye.updateMatrixWorld(true)
      }
      // Out of the picture by layer, not by `visible`: the headlamps are part of what is hidden, and a scene
      // with fewer lights in it has three work out, and compile, every lit material over again.
      const was = renderer.getRenderTarget()
      out.length = 0
      for (const o of hide) o.traverse((c) => { if ((c.isMesh || c.isSprite || c.isPoints || c.isLine) && c.layers.mask) out.push([c, c.layers.mask]) })
      for (const [c] of out) c.layers.mask = 0
      try {
        renderer.setRenderTarget(cube, step)
        renderer.clear()
        renderer.render(scene, eye.children[step])
      } finally {
        for (const [c, mask] of out) c.layers.mask = mask
        renderer.setRenderTarget(was)
      }
      step++
    },
    dispose() {
      for (const m of worn) { m.envMap = null; m.userData.probe.value = 0 }
      worn.clear()
      target?.dispose()
      target = null
      cube.dispose()
      pmrem.dispose()
    },
  }
}
