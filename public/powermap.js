// Which streets have power, for the shaders: a small picture of the city round the car, one dot for every 62.5 m, white
// where the lights are on and black where they are off. Windows, street lamps, neon and shop signs look themselves up
// in it, so when a block goes off its lights go out where it is, also in the distance, and nothing is compiled or
// created for it: the same picture gets other dots.
//
// The picture is 8 km wide and wraps round: a street keeps its dot while the car drives, and only the dots that come
// into range are worked out, a few hundred a frame.
//
//   power.uniforms          { uPower } for a material's onBeforeCompile
//   POWER_VERTEX            what a vertex shader needs: float powerAt(vec2 xz), 0 or 1
//   lampPower(material)     a MeshBasicMaterial with vertex colours, plain or instanced, that is dark without power
//   power.begin(blockAt)    a world opens: every light is on
//   power.look(x, z, off)   every frame; off(block) → true without power. Cheap when nothing has changed
//   power.at(x, z)          0 or 1, as the shaders see it. For the many who ask often about places near the car
import * as THREE from './three.module.min.js'

export const DOTS = 128, DOT = 62.5
export const SPAN = DOTS * DOT
const BUDGET = 384 // dots worked out in a frame
const { floor, abs } = Math
const wrap = (i) => ((i % DOTS) + DOTS) % DOTS

export const POWER_VERTEX = /* glsl */ `
uniform sampler2D uPower;
float powerAt(vec2 xz) { return texture2D(uPower, xz / ${SPAN.toFixed(1)}).r; }`

function createPower() {
  const lit = new Uint8Array(DOTS * DOTS * 4).fill(255), block = new Int16Array(DOTS * DOTS).fill(-1)
  // Which place each dot stands for now: the wrapped picture shows another one once the car has moved on.
  const placeI = new Int32Array(DOTS * DOTS).fill(1e9), placeJ = new Int32Array(DOTS * DOTS).fill(1e9)
  const texture = new THREE.DataTexture(lit, DOTS, DOTS)
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.minFilter = texture.magFilter = THREE.NearestFilter
  texture.needsUpdate = true
  let blockAt = null, ci = 1e9, cj = 1e9, left = 0, scan = 0, mask = -1
  const put = (k, on) => { const v = on ? 255 : 0; if (lit[k * 4] === v) return false; lit[k * 4] = lit[k * 4 + 1] = lit[k * 4 + 2] = v; return true }
  const power = {
    texture, uniforms: { uPower: { value: texture } },
    begin(fn) {
      blockAt = fn
      block.fill(-1); placeI.fill(1e9); placeJ.fill(1e9); lit.fill(255)
      ci = cj = 1e9
      mask = -1
      texture.needsUpdate = true
    },
    look(x, z, off, budget = BUDGET) {
      if (!blockAt) return
      let changed = false
      const i = floor(x / DOT), j = floor(z / DOT)
      // Moved on: look all the dots over again, and work out those that stand for another place now.
      if (abs(i - ci) > 3 || abs(j - cj) > 3) { ci = i; cj = j; left = DOTS * DOTS }
      let now = 0
      for (let b = 0; b < 12; b++) if (off(b)) now |= 1 << b
      for (let n = budget; left > 0 && n > 0; left--) {
        const a = wrap(scan), c = floor(scan / DOTS), k = c * DOTS + a
        scan = (scan + 1) % (DOTS * DOTS)
        const pi = ci - DOTS / 2 + wrap(a - (ci - DOTS / 2)), pj = cj - DOTS / 2 + wrap(c - (cj - DOTS / 2))
        if (placeI[k] === pi && placeJ[k] === pj) continue
        placeI[k] = pi; placeJ[k] = pj
        block[k] = blockAt((pi + 0.5) * DOT, (pj + 0.5) * DOT)
        if (put(k, !(now >> block[k] & 1))) changed = true
        n--
      }
      if (now !== mask) {
        mask = now
        for (let k = 0; k < block.length; k++) if (block[k] >= 0 && put(k, !(now >> block[k] & 1))) changed = true
      }
      if (changed) texture.needsUpdate = true
    },
    at(x, z) { return lit[(wrap(floor(z / DOT)) * DOTS + wrap(floor(x / DOT))) * 4] ? 1 : 0 },
    get settled() { return left === 0 },
  }
  return power
}
export const power = createPower()

export function lampPower(material) {
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, power.uniforms)
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + POWER_VERTEX).replace('#include <color_vertex>', `#include <color_vertex>
  {
    vec4 lampAt = vec4(position, 1.0);
    #ifdef USE_INSTANCING
      lampAt = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
    #endif
    vColor.rgb *= powerAt((modelMatrix * lampAt).xz);
  }`)
  }
  material.customProgramCacheKey = () => 'kassie-lamp-power'
  return material
}
