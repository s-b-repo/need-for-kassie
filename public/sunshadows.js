// Cascaded sun shadows: three's CSM (vendor-render.js). The view is split by distance into cascades,
// each with its own shadow map, so shadows are sharp at the car and still there half a kilometre
// down the street, where one map round the car stopped at about 140 m.
//
// CSM gives every cascade a light of its own and rewrites three's lighting chunks to pick the right
// one per pixel, so every lit material drawn in the world has to be set up for it (else it would take
// the sun once per cascade). Materials are set up as they are first drawn: the renderer's
// renderBufferDirect, which every draw in the world scene passes through before its program is
// built, is wrapped for that. Each material's own onBeforeCompile (most of the game's have one) runs
// first and CSM's after. The weather's sun keeps its job of deciding colour, strength and direction;
// it is hidden and its shadow is off, and the cascade lights copy it every frame.
//
//   const shadows = createSunShadows({ renderer, scene, camera, sun, cascades, far, size })
//     unseen(object, material)   true for what the picture can leave out (sight.js)
//     needless(object)          true for what no shadow map needs, its shadow being out of sight too
//   shadows.update(towardsSun)   every frame, after the weather has moved the sun (towards the sun or moon)
//   shadows.adopted              how many materials have been set up
//   shadows.dispose()            restores the renderer, the materials and the sun (the single map comes back)
import * as THREE from './three.module.min.js'
import { CSM } from './vendor-render.js'

// Materials three lights with its light chunks.
export const lit = (m) => !!m && (m.isMeshStandardMaterial || m.isMeshLambertMaterial || m.isMeshPhongMaterial || m.isMeshToonMaterial || (m.isShaderMaterial && m.lights === true))

// How often each cascade's shadow map is redrawn, in frames: the near one every frame, the middle one
// every second, the far one every fourth. A cascade not redrawn keeps the light matrix it was drawn
// with (three reads light.shadow.matrix, set only when the map is drawn), so its shadows stay put;
// the far cascade covers hundreds of metres, and four frames of driving move it a couple of metres.
export const STAGGER = [1, 2, 4]
// When the frame rate is short (sunShadows.thin = true): the far cascades are redrawn much less often.
// Turning cascades off instead would change every lit material's shader, and recompiling them all
// stalled a frame for 7.8 s on the Iris Xe; this changes no shader.
export const THIN = [1, 6, 12]
// How far the lens may drift from the one a cascade was drawn for before it is redrawn out of turn.
export const LENS_DRIFT = 0.02

export function createSunShadows({ renderer, scene, camera, sun, cascades = 3, far = 480, size = 2048, stagger = STAGGER, unseen = null, needless = null }) {
  const csm = new CSM({
    camera, parent: scene, cascades, maxFar: far, mode: 'practical', shadowMapSize: size,
    lightDirection: new THREE.Vector3(0, -1, 0), lightIntensity: sun.intensity, lightNear: 1, lightFar: 3000, lightMargin: 240, shadowBias: -0.0003,
  })
  csm.fade = true
  for (const light of csm.lights) {
    light.shadow.normalBias = 0.06
    light.shadow.autoUpdate = false
    light.shadow.needsUpdate = true
    light.name = 'sun-cascade'
  }
  let tick = 0, rates = stagger
  const sunShadow = sun.castShadow
  sun.castShadow = false
  sun.visible = false
  const seen = new WeakSet(), adopted = new Map()
  const plainKey = THREE.Material.prototype.customProgramCacheKey
  function adopt(material) {
    seen.add(material)
    if (!lit(material)) return
    const own = material.onBeforeCompile, ownKey = material.customProgramCacheKey
    const had = Object.hasOwn(material, 'onBeforeCompile'), hadKey = Object.hasOwn(material, 'customProgramCacheKey')
    csm.setupMaterial(material)
    const theirs = material.onBeforeCompile
    material.onBeforeCompile = function (shader, r) {
      own.call(this, shader, r)
      theirs.call(this, shader, r)
    }
    // three keys its compiled programs by onBeforeCompile's source text, and this wrapper's text is
    // the same for every material: key by the material's own patch instead, or two differently patched
    // materials would share one program.
    material.customProgramCacheKey = function () { return 'csm:' + (ownKey === plainKey ? own.toString() : ownKey.call(this)) }
    // A disposed material is put back as it was; drawn again, it is set up again.
    material.addEventListener('dispose', function gone() { material.removeEventListener('dispose', gone); restore(material); seen.delete(material) })
    adopted.set(material, { own, ownKey, had, hadKey })
    material.needsUpdate = true
  }
  // CSM's own dispose deletes every onBeforeCompile it saw, which would strip the game's patches too.
  function restore(material) {
    const was = adopted.get(material)
    if (!was) return
    if (was.had) material.onBeforeCompile = was.own
    else delete material.onBeforeCompile
    if (was.hadKey) material.customProgramCacheKey = was.ownKey
    else delete material.customProgramCacheKey
    delete material.defines.USE_CSM
    delete material.defines.CSM_CASCADES
    delete material.defines.CSM_FADE
    material.needsUpdate = true
    adopted.delete(material)
    csm.shaders.delete(material)
  }
  function release() {
    for (const material of [...adopted.keys()]) restore(material)
    csm.shaders.clear()
  }
  const direct = renderer.renderBufferDirect
  // A kind of thing with none of it in sight still costs a full set-up for a draw of nothing. It is let
  // through once in each pass, so its program is built while the streets load, and skipped from then on.
  const primed = new WeakMap(), built = new WeakSet()
  function nothing(object, material, picture) {
    if (!object?.isInstancedMesh || object.count > 0) return false
    const was = primed.get(object) ?? primed.set(object, { picture: -1, shade: -1 }).get(object)
    const key = picture ? 'picture' : 'shade', stamp = material.id * 4096 + material.version
    if (was[key] === stamp) return true
    was[key] = stamp
    return false
  }
  renderer.renderBufferDirect = function (cam, drawn, geometry, material, object, group) {
    if (drawn === scene && material && !seen.has(material)) adopt(material)
    if ((drawn === scene || drawn === null) && material && nothing(object, material, drawn === scene)) return
    // Behind a building (sight.js). The first draw of a material goes through all the same, so that its
    // program is built while the streets load and not the moment it comes into view.
    if (drawn === scene && cam === camera && unseen && material) {
      if (!built.has(material)) built.add(material)
      else if (unseen(object, material)) return
    }
    if (drawn === null && needless?.(object)) return
    return direct.call(this, cam, drawn, geometry, material, object, group)
  }
  const down = new THREE.Vector3(), lens = new THREE.Matrix4()
  // The lens each cascade's map was last drawn for: the picture's width and height scales.
  const drawnFor = csm.lights.map(() => [0, 0])
  const drifted = (now, was) => Math.abs(now / was - 1) > LENS_DRIFT || !(was > 0)
  return {
    csm,
    get adopted() { return adopted.size },
    get thin() { return rates !== stagger },
    set thin(on) { rates = on ? THIN : stagger },
    update(towardsSun) {
      sun.visible = false
      down.copy(towardsSun).normalize().negate()
      csm.lightDirection.copy(down)
      tick++
      csm.lights.forEach((light, i) => {
        light.color.copy(sun.color)
        light.intensity = sun.intensity
        const every = rates[i] ?? 1
        if (every <= 1 || (tick + i) % every === 0) light.shadow.needsUpdate = true
      })
      // A new lens (the window resized, the field of view widened with speed) resizes the cascades. The
      // view widens a hair every frame while the car gathers speed, and a map keeps the matrix it was drawn
      // with, so for that each waits its turn; only a real change of lens has them all redrawn at once.
      if (!lens.equals(camera.projectionMatrix)) {
        lens.copy(camera.projectionMatrix)
        csm.updateFrustums()
      }
      const wide = lens.elements[0], tall = lens.elements[5]
      csm.lights.forEach((light, i) => {
        const was = drawnFor[i]
        if (drifted(wide, was[0]) || drifted(tall, was[1])) light.shadow.needsUpdate = true
        if (light.shadow.needsUpdate) { was[0] = wide; was[1] = tall }
      })
      csm.update()
    },
    dispose() {
      renderer.renderBufferDirect = direct
      csm.remove()
      release()
      for (const light of csm.lights) light.shadow.dispose()
      sun.castShadow = sunShadow
      sun.visible = true
    },
  }
}
