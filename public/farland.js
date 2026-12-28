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
const BLOCKS = 4 // blocks a side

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
    uEdgeFog: { value: 0.2 },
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
        uniform float uEdgeFog;
        uniform float uDebug;
        uniform float uNatural;
        float sceneFog(float d) {
          if (uFog.z > 0.0) { float fd = uFog.z * d; return 1.0 - exp(-fd * fd); }
          return smoothstep(uFog.x, uFog.y, d);
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>
        // Macro Highveld koppie & veld patch breakup (pow-free) so distant 300 m ridges never read flat.
        float p1 = sin(vFarWorld.x * 0.0017 + cos(vFarWorld.z * 0.0021)) * cos(vFarWorld.z * 0.0015 - sin(vFarWorld.x * 0.0019));
        float p2 = sin(vFarWorld.x * 0.0053 + vFarWorld.z * 0.0041) * cos(vFarWorld.y * 0.045);
        float strata = sin(vFarWorld.y * 0.095 + p1 * 1.4);
        vec3 veldTint = mix(vec3(0.92, 0.96, 0.89), vec3(1.10, 1.01, 0.90), clamp(0.5 + 0.35 * p1 + 0.2 * p2, 0.0, 1.0));
        gl_FragColor.rgb *= veldTint * (0.94 + 0.08 * strata);
        // Aerial perspective by how far above the eye a point stands.
        float edge = uEdgeFog;
        float low = vFarDist < uEdge ? sceneFog(vFarDist) : edge + (max(edge, 0.95) - edge) * (1.0 - exp(-(vFarDist - uEdge) / 4000.0));
        float across = length(vFarWorld.xz - cameraPosition.xz);
        float above = smoothstep(-0.008, 0.02, (vFarWorld.y - cameraPosition.y) / max(across, 1.0));
        float natD = uNatural * vFarDist * 0.3;
        float seen = max(0.3, 1.0 - exp(-natD * natD));
        seen = max(seen, edge * (1.0 - smoothstep(uEdge, 2.5 * uEdge, vFarDist)));
        float clear = 1.0 - smoothstep(0.0003, 0.0009, uNatural);
        float out_ = smoothstep(uEdge, 2.5 * uEdge, vFarDist) * clear;
        low = mix(low, min(low, 0.82), out_);
        float haze = mix(low, min(low, seen), above);
        vec3 grey = vec3(dot(uFogColor, vec3(0.3, 0.59, 0.11))) * vec3(1.03, 0.98, 0.9);
        vec3 lowAir = mix(uFogColor, mix(uFogColor, grey, 0.6), out_);
        float warmAir = clamp((uFogColor.r - uFogColor.b) * 2.2, 0.0, 1.0);
        vec3 ridgeAir = mix(vec3(0.78, 0.84, 0.97), vec3(1.06, 0.86, 0.72), warmAir * 0.75);
        vec3 air = mix(lowAir, uFogColor * mix(vec3(1.0), ridgeAir, clear), above);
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
  // Drawn in blocks, so that the land behind the camera, or behind a building (sight.js), is left out. The
  // camera's own far plane is much nearer than the mountains, so the renderer's test cannot be used.
  mesh.layers.mask = 0
  const blocks = Array.from({ length: BLOCKS * BLOCKS }, () => {
    const b = new THREE.Mesh(new THREE.BufferGeometry(), material)
    Object.assign(b, { name: 'farland', frustumCulled: false, matrixAutoUpdate: false, renderOrder: mesh.renderOrder })
    b.userData.still = true
    mesh.add(b)
    return b
  })
  scene?.add(mesh)

  const corner = new THREE.Vector3()
  let cx = NaN, cz = NaN
  let lastBx0 = NaN, lastBz0 = NaN, lastBx1 = NaN, lastBz1 = NaN, lastEx = NaN, lastEz = NaN
  let lastFogR = NaN, lastFogG = NaN, lastFogB = NaN, lastFogX = NaN, lastFogY = NaN, lastFogZ = NaN, lastNat = NaN, lastEdge = NaN
  const smoothstep = (e0, e1, x) => { const t = min(1, max(0, (x - e0) / (e1 - e0 || 1e-6))); return t * t * (3 - 2 * t) }
  const build = (x, z) => {
    cx = round(x / spacing) * spacing
    cz = round(z / spacing) * spacing
    const g = sample(terrain, cx, cz, spacing, n)
    geometry.setAttribute('position', new THREE.BufferAttribute(g.position, 3))
    geometry.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3))
    geometry.setAttribute('color', new THREE.BufferAttribute(g.colour, 3))
    geometry.setIndex(n * n > 65535 ? new THREE.Uint32BufferAttribute(g.index, 1) : new THREE.Uint16BufferAttribute(g.index, 1))
    mesh.visible = true
    // The blocks share the vertices; each has its own run of the triangles.
    const cut = (k) => round((k * (n - 1)) / BLOCKS), Index = n * n > 65535 ? Uint32Array : Uint16Array
    blocks.forEach((b, k) => {
      const i0 = cut(k % BLOCKS), i1 = cut((k % BLOCKS) + 1), j0 = cut(floor(k / BLOCKS)), j1 = cut(floor(k / BLOCKS) + 1)
      const index = new Index((i1 - i0) * (j1 - j0) * 6), box = new THREE.Box3()
      let o = 0
      for (let j = j0; j < j1; j++) for (let c = 6 * (j * (n - 1) + i0); c < 6 * (j * (n - 1) + i1); c++) index[o++] = g.index[c]
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) box.expandByPoint(corner.fromArray(g.position, 3 * (j * n + i)))
      b.geometry.dispose()
      b.geometry = new THREE.BufferGeometry()
      for (const name of ['position', 'normal', 'color']) b.geometry.setAttribute(name, geometry.attributes[name])
      b.geometry.setIndex(new THREE.BufferAttribute(index, 1))
      b.geometry.boundingBox = box
    })
  }

  return {
    mesh,
    get centre() { return [cx, cz] },
    uniforms,
    update({ x, z, box, density }) {
      if (terrain?.flat) { mesh.visible = false; return }
      if (!(abs(x - cx) < RECENTRE && abs(z - cz) < RECENTRE)) build(x, z)
      let edgeChanged = false
      if (box && (box[0] !== lastBx0 || box[1] !== lastBz0 || box[2] !== lastBx1 || box[3] !== lastBz1 || !(abs(x - lastEx) <= 1) || !(abs(z - lastEz) <= 1))) {
        lastBx0 = box[0]; lastBz0 = box[1]; lastBx1 = box[2]; lastBz1 = box[3]; lastEx = x; lastEz = z
        uniforms.uBox.value.set(lastBx0, lastBz0, lastBx1, lastBz1)
        const dx0 = lastBx0 - x, dz0 = lastBz0 - z, dx1 = lastBx1 - x, dz1 = lastBz1 - z
        const eMax2 = max(dx0 * dx0 + dz0 * dz0, dx1 * dx1 + dz0 * dz0, dx0 * dx0 + dz1 * dz1, dx1 * dx1 + dz1 * dz1)
        const edge = Math.sqrt(eMax2)
        if (!(abs(edge - lastEdge) <= 0.5)) { uniforms.uEdge.value = lastEdge = edge; edgeChanged = true }
      }
      const fog = scene?.fog
      if (fog) {
        const fc = fog.color
        if (!(abs(fc.r - lastFogR) <= 1e-4 && abs(fc.g - lastFogG) <= 1e-4 && abs(fc.b - lastFogB) <= 1e-4)) {
          uniforms.uFogColor.value.copy(fc)
          lastFogR = fc.r; lastFogG = fc.g; lastFogB = fc.b
        }
        const fx = fog.isFogExp2 ? 0 : fog.near, fy = fog.isFogExp2 ? 0 : fog.far, fz = fog.isFogExp2 ? fog.density : 0
        const nat = density ?? (fog.isFogExp2 ? fog.density : 2 / max(1, fog.far))
        const fogChanged = !(abs(fx - lastFogX) <= 1e-4 && abs(fy - lastFogY) <= 1e-4 && abs(fz - lastFogZ) <= 1e-6)
        if (fogChanged) {
          uniforms.uFog.value.set(fx, fy, fz)
          lastFogX = fx; lastFogY = fy; lastFogZ = fz
        }
        if (!(abs(nat - lastNat) <= 1e-6)) { uniforms.uNatural.value = lastNat = nat }
        if (fogChanged || edgeChanged) {
          const e = uniforms.uEdge.value
          uniforms.uEdgeFog.value = fz > 0 ? 1 - Math.exp(-(fz * e) * (fz * e)) : smoothstep(fx, fy, e)
        }
      }
    },
    dispose() {
      scene?.remove(mesh)
      geometry.dispose()
      for (const b of blocks) b.geometry.dispose()
      material.dispose()
    },
  }
}
