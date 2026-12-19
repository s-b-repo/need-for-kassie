// The land beyond the streamed tiles: ridges, koppies and mountains out to the horizon, from the same
// elevation grid the near ground is built from (terrain.js, Copernicus GLO-30), so the Magaliesberg,
// the Witwatersrand ridges, the Klipriviersberg and the rises round Centurion stand where they are.
//
// The near ground is streamed in 500 m tiles, a few around the car; without this, past about 1.3 km
// there was only sky. Here one coarse grid, world-aligned so its vertices never swim as the car
// moves, reaches REACH metres all round. It is drawn behind everything else: its depth is squeezed
// into a thin band just in front of the sky (BAND), ordered by distance within it, so it never
// covers a street, a building or a tree, it needs no change to the camera's far plane, and ridges
// still hide the ridges behind them. Under the streamed tiles it is sunk out of sight.
//
// Haze: land at or below the horizon line takes the scene's own fog, so there is no seam at the
// tiles' edge; ridges that rise above the line take the weather's visibility instead, in a blue a
// little darker than the sky, so far mountains read as mountains through the haze, as on the
// Highveld, and vanish in rain or mist.
//
//   const far = createFarland({ scene, terrain, low })
//   far.update({ x, z, box: [x0, z0, x1, z1], density })   every frame; box: where the tiles are drawn;
//                                       density: the weather's fog before world.js thickens it
//   far.dispose()
//   sample(terrain, cx, cz, spacing, n)   heights, normals and colours of one grid (pure, for tests)
import * as THREE from './three.module.min.js'

const { floor, round, hypot, max, min, sqrt, abs } = Math
export const BAND = [0.9999, 0.999995] // the depth range it is drawn in, near to far
export const REACH = 36000
const RECENTRE = 3000

// Colours (linear): Highveld grass, bush on the slopes and kloofs, bare rock on the steepest faces.
const GRASS = [0.2, 0.19, 0.11], BUSH = [0.085, 0.1, 0.055], ROCK = [0.2, 0.18, 0.15]

// One grid of n x n vertices, spacing apart, centred on (cx, cz), which must be on the spacing.
export function sample(terrain, cx, cz, spacing, n) {
  const half = (n - 1) / 2, h = new Float32Array(n * n)
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) h[j * n + i] = terrain.height(cx + (i - half) * spacing, cz + (j - half) * spacing)
  const position = new Float32Array(n * n * 3), normal = new Float32Array(n * n * 3), colour = new Float32Array(n * n * 3)
  const at = (i, j) => h[min(n - 1, max(0, j)) * n + min(n - 1, max(0, i))]
  for (let j = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const k = j * n + i, x = cx + (i - half) * spacing, z = cz + (j - half) * spacing
      const gx = (at(i + 1, j) - at(i - 1, j)) / (2 * spacing), gz = (at(i, j + 1) - at(i, j - 1)) / (2 * spacing)
      const l = hypot(gx, 1, gz)
      position.set([x, h[k], z], 3 * k)
      normal.set([-gx / l, 1 / l, -gz / l], 3 * k)
      // Slope picks the cover: grass on the flats, bush from about 8 degrees, rock on the cliffs;
      // a koppie's top is a little paler than the land round it.
      const slope = hypot(gx, gz), rise = h[k] - (at(i - 3, j) + at(i + 3, j) + at(i, j - 3) + at(i, j + 3)) / 4
      const bush = min(1, max(0, (slope - 0.1) / 0.18)), rock = min(1, max(0, (slope - 0.45) / 0.3))
      for (let c = 0; c < 3; c++) {
        let v = GRASS[c] + (BUSH[c] - GRASS[c]) * bush
        v += (ROCK[c] - v) * rock
        colour[3 * k + c] = v * (1 + max(-0.15, min(0.15, rise / 120)))
      }
    }
  const index = []
  for (let j = 0; j < n - 1; j++)
    for (let i = 0; i < n - 1; i++) {
      // The same diagonal as terrain.js: south-east to north-west.
      const a = j * n + i, b = a + 1, c = a + n, d = c + 1
      index.push(a, c, b, b, c, d)
    }
  return { position, normal, colour, index }
}

export function createFarland({ scene, terrain, low = false } = {}) {
  const spacing = low ? 600 : 300, reach = low ? REACH * 2 / 3 : REACH
  const n = 2 * round(reach / spacing) + 1
  const uniforms = {
    uBox: { value: new THREE.Vector4(0, 0, 0, 0) },
    uFogColor: { value: new THREE.Color(0xb9cfe0) },
    uFog: { value: new THREE.Vector3(300, 2600, 0) }, // near, far, density (exp2 fog when > 0)
    uEdge: { value: 1800 },
    uNatural: { value: 0.00016 }, // the weather's own fog density, before world.js thickens it at the tiles' edge
    uDebug: { value: 0 }, // 1: draw it plain red, to see where it is
  }
  const material = new THREE.MeshLambertMaterial({ vertexColors: true, fog: false })
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms)
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFarWorld;\nvarying float vFarDist;\nuniform vec4 uBox;')
      // Under the streamed tiles it sinks out of sight; it shows there only through a gap in them
      // (an empty tile at the edge of the map, a tile still loading), never as a ghost of a hill.
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        if (transformed.x > uBox.x && transformed.x < uBox.z && transformed.z > uBox.y && transformed.z < uBox.w) transformed.y -= 12.0;`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        vFarWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;
        vFarDist = length(mvPosition.xyz);
        // Behind everything, in front of the sky, ordered by distance (window depth BAND).
        float farD = ${BAND[0].toFixed(6)} + ${(BAND[1] - BAND[0]).toFixed(6)} * clamp(vFarDist / ${(REACH * 2).toFixed(1)}, 0.0, 1.0);
        gl_Position.z = (2.0 * farD - 1.0) * gl_Position.w;`)
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vFarWorld;
        varying float vFarDist;
        uniform vec4 uBox;
        uniform vec3 uFogColor;
        uniform vec3 uFog;
        uniform float uEdge;
        uniform float uDebug;
        uniform float uNatural;
        float sceneFog(float d) {
          if (uFog.z > 0.0) return 1.0 - exp(-uFog.z * uFog.z * d * d);
          return smoothstep(uFog.x, uFog.y, d);
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        // Aerial perspective by how far above the eye a point stands. Land at or below the horizon
        // line takes the scene's fog, thick at the tiles' edge (world.js hides the streaming there),
        // so the seam does not show. Ridges rising above the line fade in over the first few
        // kilometres past the tiles, then take the weather's own visibility: clear on a fine day,
        // gone in rain or mist.
        float edge = sceneFog(uEdge);
        float low = vFarDist < uEdge ? sceneFog(vFarDist) : edge + (max(edge, 0.95) - edge) * (1.0 - exp(-(vFarDist - uEdge) / 4000.0));
        float across = length(vFarWorld.xz - cameraPosition.xz);
        float above = smoothstep(-0.008, 0.02, (vFarWorld.y - cameraPosition.y) / max(across, 1.0));
        float seen = max(0.3, 1.0 - exp(-pow(uNatural * vFarDist * 0.3, 2.0)));
        seen = max(seen, edge * (1.0 - smoothstep(uEdge, 2.5 * uEdge, vFarDist)));
        // Past the tiles the low land turns from the fog's blue to the grey, slightly warm haze of
        // distant veld and suburbs, and lets a little of its own colour through: a band of pure fog
        // blue there read as a sea.
        float clear = 1.0 - smoothstep(0.0003, 0.0009, uNatural);
        float out_ = smoothstep(uEdge, 2.5 * uEdge, vFarDist) * clear;
        low = mix(low, min(low, 0.82), out_);
        float haze = mix(low, min(low, seen), above);
        vec3 grey = vec3(dot(uFogColor, vec3(0.3, 0.59, 0.11))) * vec3(1.03, 0.98, 0.9);
        vec3 lowAir = mix(uFogColor, mix(uFogColor, grey, 0.6), out_);
        vec3 air = mix(lowAir, uFogColor * mix(vec3(1.0), vec3(0.78, 0.84, 0.97), clear), above);
        gl_FragColor.rgb = mix(gl_FragColor.rgb, air, haze);
        if (uDebug > 0.5) gl_FragColor.rgb = vec3(1.0, 0.0, 0.0);`)
  }
  material.customProgramCacheKey = () => 'kassie-farland'

  const geometry = new THREE.BufferGeometry()
  const mesh = new THREE.Mesh(geometry, material)
  mesh.name = 'farland'
  mesh.frustumCulled = false
  mesh.matrixAutoUpdate = false
  mesh.renderOrder = 999 // after the opaque world, before the sky (1000)
  mesh.castShadow = mesh.receiveShadow = false
  mesh.visible = false // until the first grid is built
  scene?.add(mesh)

  let cx = NaN, cz = NaN
  const build = (x, z) => {
    cx = round(x / spacing) * spacing
    cz = round(z / spacing) * spacing
    const g = sample(terrain, cx, cz, spacing, n)
    geometry.setAttribute('position', new THREE.BufferAttribute(g.position, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(g.colour, 3))
    geometry.setIndex(n * n > 65535 ? new THREE.Uint32BufferAttribute(g.index, 1) : new THREE.Uint16BufferAttribute(g.index, 1))
    mesh.visible = true
  }

  return {
    mesh,
    get centre() { return [cx, cz] },
    uniforms,
    update({ x, z, box, density }) {
      if (terrain?.flat) { mesh.visible = false; return }
      if (!(abs(x - cx) < RECENTRE && abs(z - cz) < RECENTRE)) build(x, z)
      if (box) {
        uniforms.uBox.value.set(box[0], box[1], box[2], box[3])
        // The farthest a tile corner can be from the car: there the near ground's fog ends.
        uniforms.uEdge.value = max(hypot(box[0] - x, box[1] - z), hypot(box[2] - x, box[1] - z), hypot(box[0] - x, box[3] - z), hypot(box[2] - x, box[3] - z))
      }
      const fog = scene?.fog
      if (fog) {
        uniforms.uFogColor.value.copy(fog.color)
        if (fog.isFogExp2) uniforms.uFog.value.set(0, 0, fog.density)
        else uniforms.uFog.value.set(fog.near, fog.far, 0)
        uniforms.uNatural.value = density ?? (fog.isFogExp2 ? fog.density : 2 / max(1, fog.far))
      }
    },
    dispose() {
      scene?.remove(mesh)
      geometry.dispose()
      material.dispose()
    },
  }
}
