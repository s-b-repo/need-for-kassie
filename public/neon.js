// Neon for the night city: glass-tube shop signs, blade signs, rooftop billboards, video walls,
// holograms, LED edge lighting and the small things that hang on walls, with their light on the
// street and their reflection in wet tar.
//
// The meshes and the sign pictures are made in Blender by tools/neon_assets.py and read here from
// public/assets/neon-*. Nothing else is needed: no loader library, one instanced draw per prop.
//
//   const neon = createNeon({ scene, low })
//   neon.road(shader)                  inside onBeforeCompile of the road and paving materials
//   neon.lit(shader)                   the same for open ground and plazas: the light, no stone
//   neon.paint(shader)                 inside onBeforeCompile of glossy paint (optional)
//   neon.strike(x, z, radius, y)       a car hit the street furniture there: returns what broke
//   for (const _ of neon.furnish(tile, city, terrain)) ...   when a tile's meshes are ready
//   neon.clear(tile)                   when the tile leaves
//   neon.update(dt, { x, z, night, wet, time, camera, effects })   every frame
//
// Space: x east, y up, z south, metres. Signs are fictional, as in public/city.js.
import * as THREE from './three.module.min.js'
import { loadAtlas } from './textures.js'
import { FRONTS, dressWall, loadFronts } from './streetFronts.js'
import { power, POWER_VERTEX } from './powermap.js'

const { floor, min, max, abs, hypot, sqrt, PI, sin, cos, round } = Math
export const LIGHTS = 8
// Faces of a prop, read from the alpha of its 'paint' attribute (see tools/neon_assets.py).
export const KINDS = ['plain', 'tube', 'sign', 'screen', 'beacon', 'panel']
// How far each prop is drawn, how many copies at most, and how strongly it lights the street.
export const PROPS = {
  board: { reach: 95, cap: 110, light: 2.0, size: 2.2, far: 'boardFar' },
  blade: { reach: 95, cap: 90, light: 1.7, size: 1.6, far: 'bladeFar' },
  // Beyond that a sign is only its lit face: two triangles.
  boardFar: { reach: 520, cap: 1100, light: 0, size: 0 },
  bladeFar: { reach: 420, cap: 600, light: 0, size: 0 },
  roofboard: { reach: 620, cap: 60, light: 0, size: 3.4 },
  screen: { reach: 760, cap: 40, light: 1.5, size: 4.6 },
  vending: { reach: 150, cap: 48, light: 0.8, size: 0.8 },
  aircon: { reach: 110, cap: 140, light: 0, size: 0 },
  arrow: { reach: 220, cap: 90, light: 0.9, size: 0.7 },
  pylon: { reach: 700, cap: 12, light: 0.9, size: 2.4 },
  roofkit: { reach: 400, cap: 50, light: 0, size: 0 },
  strip: { reach: 900, cap: 480, light: 0, size: 0 },
}
// Soft light on the wall behind a sign and on the pavement under it.
const ALL = { ...PROPS, ...FRONTS }
// What a car can knock over or smash. Masts, tanks, balconies and roof plant stand.
const FRAGILE = ['vending', 'bay', 'awning', 'stall', 'bin', 'blade', 'board', 'arrow', 'aircon', 'screen', 'dish']
const HALO = { reach: 260, cap: 900 }
const PALETTE = ['#ff2bd6', '#19f0ff', '#ffe23a', '#ff6a1a', '#9a4dff', '#3dff8b', '#ff2a3c', '#bfe6ff']

function rng(seed) {
  let s = seed >>> 0 || 1
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
}
function seedOf(text) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return h >>> 0
}
const linear = (hex) => {
  const c = new THREE.Color(hex)
  return [c.r, c.g, c.b]
}
function inside(p, x, z) {
  let c = false
  for (let i = 0, j = p.length - 2; i < p.length; j = i, i += 2)
    if (p[i + 1] > z !== p[j + 1] > z && x < ((p[j] - p[i]) * (z - p[i + 1])) / (p[j + 1] - p[i + 1]) + p[i]) c = !c
  return c
}

// ---- where things go ---------------------------------------------------------------------------
// plan() decides what hangs where in one 500 m tile. It only reads the tile, so the same tile is
// always dressed the same way. It yields now and then so the caller can spread the work.
// signs: [{ colour, second }] from neon-props.json. density: 0..1 thins the signs out. Returns { items: { prop: [...] }, lights: [...] }.
export function* plan(tile, city, terrain, signs = [], density = 1) {
  const random = rng(seedOf(tile.id))
  const detail = rng(seedOf(tile.id + "-street"))
  const items = Object.fromEntries(Object.keys(ALL).filter((k) => !k.endsWith('Far')).map((k) => [k, []]))
  const lights = [], halos = []
  const out = { items, lights, halos }
  const count = signs.length || 16
  const tall = tile.buildings.reduce((n, b) => n + (b.h > 13 && !b.made ? 1 : 0), 0)
  // A township street or a suburb gets a sign here and there. The glare belongs to town.
  const town = tall >= 14 ? 1 : tall >= 4 ? 0.6 : 0.22
  const limit = { board: round(150 * town * density) + 2, blade: round(80 * town * density) + 1, roofboard: round(8 * town), screen: tall >= 8 ? 6 : 0, vending: round(8 * town) + 1, aircon: round(26 * town) + 6, arrow: round(12 * town) + 1, pylon: tall >= 10 ? 2 : 0, roofkit: round(8 * town), strip: round(84 * town) }
  const room = (k) => items[k].length < limit[k]
  const paving = (e) => e.kind < 9 && !(e.flags & 4)
  // One copy of a prop: where, which way it faces, how big, which sign, which colour.
  const put = (prop, b, x, y, z, nx, nz, { sx = 1, sy = 1, sz = 1, sign = -1, tint = null, glow = 1 } = {}) => {
    const k = sign < 0 ? floor(random() * count) : sign
    const hue = tint ?? linear(signs[k]?.colour ?? PALETTE[k % PALETTE.length])
    const second = linear(signs[k]?.second ?? PALETTE[(k + 3) % PALETTE.length])
    // Columns: right along the wall, up, out from the wall.
    const m = [nz * sx, 0, -nx * sx, 0, 0, sy, 0, 0, nx * sz, 0, nz * sz, 0, x, y, z, 1]
    const item = { b, x, z, m, tint: prop === 'board' || prop === 'blade' || prop === 'roofboard' ? second : hue, tile: [k % 4, floor(k / 4), random(), sx] }
    items[prop].push(item)
    const p = PROPS[prop]
    if (p.light * glow > 0) lights.push({ b, x: x + nx * (prop === 'pylon' ? 0 : 1.4), y: prop === 'pylon' ? y + 11 : y, z: z + nz * (prop === 'pylon' ? 0 : 1.4), nx: prop === 'pylon' ? 0 : nx, nz: prop === 'pylon' ? 0 : nz, size: p.size * sx, hue: hue.map((v) => v * p.light * glow) })
    if (p.light > 0 && prop !== 'pylon') {
      // The glow on the wall behind it.
      const w = p.size * sx * 3.4, h = p.size * sx * 2.5, up = prop === 'vending' ? 1.2 : 0
      halos.push({ b, x, z, m: [nz * w, 0, -nx * w, 0, 0, h, 0, 0, nx, 0, nz, 0, x + nx * 0.05, y + up, z + nz * 0.05, 1], tint: hue, tile: [0.2 * p.light, 0, random(), 0] })
      // And on the pavement below, laid to the slope of the ground.
      const gx = x + nx * 2.6, gz = z + nz * 2.6, gy = terrain.height(gx, gz), drop = y - gy
      if (drop > -0.5 && drop < 13 && (prop !== 'board' || random() < 0.6)) {
        const tr = (terrain.height(gx + nz * 1.5, gz - nx * 1.5) - terrain.height(gx - nz * 1.5, gz + nx * 1.5)) / 3
        const to = (terrain.height(gx + nx * 1.5, gz + nz * 1.5) - terrain.height(gx - nx * 1.5, gz - nz * 1.5)) / 3
        const lr = hypot(1, tr), lo = hypot(1, to), a = p.size * sx * 3.6 + 2, d = p.size * sx * 2.2 + 3
        const X = [nz / lr, tr / lr, -nx / lr], Y = [nx / lo, to / lo, nz / lo]
        const Z = [X[1] * Y[2] - X[2] * Y[1], X[2] * Y[0] - X[0] * Y[2], X[0] * Y[1] - X[1] * Y[0]]
        const flip = Z[1] < 0 ? -1 : 1
        halos.push({ b, x: gx, z: gz, m: [X[0] * a, X[1] * a, X[2] * a, 0, Y[0] * d, Y[1] * d, Y[2] * d, 0, Z[0] * flip, Z[1] * flip, Z[2] * flip, 0, gx, gy + 0.2, gz, 1], tint: hue, tile: [0.3 * p.light / (1 + (drop / 5.5) ** 2), 1, random(), 0] })
      }
    }
    return item
  }
  let done = 0
  for (const b of tile.buildings) {
    if (++done % 2 === 0) yield out
    const p = b.pts, n = p.length / 2
    if (b.made || b.down || b.replica || b.bazaar || n < 3 || b.h < 4.2) continue
    let cx = 0, cz = 0, area = 0
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      cx += p[2 * i]; cz += p[2 * i + 1]
      area += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1]
    }
    cx /= n; cz /= n
    area = abs(area) / 2
    if (area < 90) continue
    const base = b.g + b.base, top = b.g + b.h, tower = b.h >= 22
    let fronts = 0
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n
      const ax = p[2 * i], az = p[2 * i + 1], bx = p[2 * j], bz = p[2 * j + 1], len = hypot(bx - ax, bz - az)
      if (len < 5) continue
      let nx = (bz - az) / len, nz = -(bx - ax) / len
      const mx = (ax + bx) / 2, mz = (az + bz) / 2
      if (inside(p, mx + nx * 0.4, mz + nz * 0.4)) { nx = -nx; nz = -nz }
      // A wall against the neighbour carries nothing.
      const other = city.inBuilding?.(mx + nx * 1.3, mz + nz * 1.3)
      if (other && other !== b) continue
      const at = (t, off = 0) => [ax + (bx - ax) * t + nx * off, az + (bz - az) * t + nz * off]
      // Air-conditioners go on any wall, front or back.
      if (len > 5 && room('aircon') && random() < 0.22 * (b.h > 9 ? 1.5 : 1)) {
        const [x, z] = at(0.15 + random() * 0.7)
        const storey = floor(random() * min(4, floor((b.h - 2) / 3.2)))
        if (b.h > 5.4 + storey * 3.2) put('aircon', b, x, base + 3.6 + storey * 3.2, z, nx, nz, { tint: [0.2, 1, 0.4] })
      }
      // The street this wall looks onto, and the clear width between wall and carriageway.
      const road = city.nearestRoad?.(mx + nx * 5, mz + nz * 5, 24, paving)
      if (!road || road.lift > 1) continue
      const ahead = (road.x - mx) * nx + (road.z - mz) * nz
      const gap = ahead - road.e.width / 2
      if (ahead < 2 || gap < 0.5 || gap > 16) continue
      const busy = (road.e.kind <= 3 ? 1 : road.e.kind <= 5 ? 0.75 : road.e.kind === 6 ? 0.3 : 0.16) * (town > 0.5 ? 1 : 0.6)
      fronts++
      dressWall(items, city, terrain, detail, b, ax, az, at, nx, nz, len, gap, busy, density)
      const shop = b.base === 0
      // A long frontage is several shops, each with its own sign.
      const bays = shop && len >= 7 ? max(1, floor(len / 10)) : 0
      for (let k = 0; k < bays; k++) {
        if (!room('board') || random() > 0.55 * busy * density) continue
        const [x, z] = at((k + 0.5) / bays)
        // Above the shopfront lettering the city already paints, or on the parapet of a low shop.
        const y = b.h < 8.2 ? top + 0.2 : base + 5.6 + floor(random() * min(3, (b.h - 8) / 3.2)) * 3.2
        const board = put('board', b, x, y, z, nx, nz)
        if (b.h >= 8.2 && len >= 9 && room('arrow') && random() < 0.3) {
          const [ux, uz] = at((k + 0.5) / bays - 3.1 / len)
          put('arrow', b, ux, base + 5.0, uz, nx, nz, { sign: board.tile[0] + board.tile[1] * 4 })
        }
      }
      if (b.h >= 9.5 && gap >= 0.9)
        for (const t of len >= 16 ? [0.08, 0.92] : [random() < 0.5 ? 0.12 : 0.88]) {
          if (!room('blade') || random() > 0.4 * busy * density) continue
          const [x, z] = at(t)
          put('blade', b, x, base + 5.4 + random() * min(6, b.h - 9.4), z, nx, nz)
        }
      if (tower && len >= 13 && busy >= 0.7 && room('screen') && random() < 0.34) {
        const s = min(1.6, max(0.8, len / 11)), y = base + min(b.h * 0.55, 9 + random() * 12)
        if (y + 2.6 * s < top - 1 && y - 3 * s > base + 4.3) {
          const [x, z] = at(0.5)
          const hue = linear(PALETTE[floor(random() * PALETTE.length)])
          put('screen', b, x, y, z, nx, nz, { sx: s, sy: s, sz: s, tint: hue })
        }
      }
      if (shop && gap >= 3.5 && len >= 6 && room('vending') && random() < 0.09 * busy) {
        const [x, z] = at(0.2 + random() * 0.6)
        put('vending', b, x, terrain.height(x + nx * 0.5, z + nz * 0.5), z, nx, nz, { tint: [0.1, 0.85, 1] })
      }
      // LED lines: along the roof edge of mid-rise blocks, up the corners of towers.
      if (b.h >= 16 && len >= 8 && room('strip') && random() < 0.42 * busy) {
        const hue = linear(PALETTE[floor(seedOf(b.key) / 7) % PALETTE.length])
        put('strip', b, mx + nx * 0.07, top - 0.3, mz + nz * 0.07, nx, nz, { sx: len, sy: 0.14, sz: 0.1, tint: hue })
        if (tower && random() < 0.7)
          for (const t of [0, 1]) {
            const [x, z] = at(t, 0.07)
            put('strip', b, x, base + 3.5 + (b.h - 3.5) / 2, z, nx, nz, { sx: 0.14, sy: b.h - 3.5, sz: 0.1, tint: hue })
          }
      }
      if (b.h >= 8 && b.h <= 42 && area >= 300 && len >= 8 && busy >= 0.7 && room('roofboard') && random() < 0.16) {
        const [x, z] = at(0.5, -0.5)
        put('roofboard', b, x, top, z, nx, nz)
      }
    }
    if (fronts && b.h >= 9 && area > 270 && !b.holes?.length && detail() < 0.52 * density &&
        [-2, 2].every(dx => [-2, 2].every(dz => inside(p, cx + dx, cz + dz)))) {
      const type = detail() < 0.5 ? 'bulkhead' : 'hvac'
      if (items[type].length < 14) items[type].push({ b, x: cx, z: cz, tint: [1,1,1], tile: [0,0,0,0],
        m: [1,0,0,0, 0,1,0,0, 0,0,1,0, cx,top,cz,1] })
    }
    if (b.h >= 18 && area >= 250 && room('roofkit') && random() < (fronts ? 0.5 : 0.25) && inside(p, cx, cz)) {
      const a = random() * PI * 2
      // The antenna kit has first claim on the centre of the roof.
      for (const type of ['bulkhead', 'hvac']) if (items[type].at(-1)?.b === b) items[type].pop()
      put('roofkit', b, cx, top, cz, sin(a), cos(a))
    }
  }
  // Hologram masts stand on open ground beside a junction in town.
  if (limit.pylon) {
    const seen = new Set()
    for (const e of tile.edges) {
      if (!room('pylon')) break
      if (e.kind > 5 || e.lift || e.flags & 6) continue
      const node = city.nodes?.get(e.a)
      if (!node || seen.has(node.key) || node.edges.length < 3) continue
      seen.add(node.key)
      yield out
      for (let tries = 0; tries < 6; tries++) {
        const a = random() * PI * 2, r = 9 + random() * 9
        const x = node.x + cos(a) * r, z = node.z + sin(a) * r
        if (floor(x / 500) !== tile.tx || floor(-z / 500) !== tile.ty) continue
        if (!(city.offRoad(x, z) > 3.6)) continue
        let free = true
        for (const [dx, dz] of [[0, 0], [1.6, 0], [-1.6, 0], [0, 1.6], [0, -1.6]]) if (city.inBuilding(x + dx, z + dz)) free = false
        if (!free) continue
        const k = floor(random() * count)
        put('pylon', null, x, terrain.height(x, z), z, 0, 1, { sign: k })
        break
      }
    }
  }
  return out
}

// ---- shaders -----------------------------------------------------------------------------------
// Shared by every material that shows neon light: the nearest few glowing signs as uniforms.
export const SHINE = /* glsl */ `
uniform vec4 uNeonAt[${LIGHTS}];
uniform vec3 uNeonHue[${LIGHTS}];
uniform vec2 uNeonFace[${LIGHTS}];
uniform int uNeonCount;
uniform sampler2D uNeonTar;
uniform float uNeonWet;
varying vec3 vNeonAt;
// Light from the signs on a surface at P, and their image in it. spread: how rough the film of
// water is. stretch: how far the image is drawn out towards the eye (a wet road draws a sign into
// a long streak, a car door does not). mirror: how much of the image shows.
vec3 neonShine(vec3 P, vec3 N, vec3 V, vec3 albedo, float spread, float stretch, float mirror) {
  if (uNeonCount <= 0) return vec3(0.0);
  vec3 R = reflect(-V, N), sum = vec3(0.0);
  for (int i = 0; i < ${LIGHTS}; i++) {
    if (i >= uNeonCount) break;
    vec3 to = uNeonAt[i].xyz - P;
    float d2 = max(dot(to, to), 1e-4), size = uNeonAt[i].w;
    float invD = inversesqrt(d2);
    vec3 L = to * invD;
    float s2 = size * size;
    vec3 hue = uNeonHue[i] * clamp(0.4 * (1.4 - dot(uNeonFace[i], to.xz)), 0.0, 1.0);
    sum += hue * albedo * max(dot(N, L), 0.0) * 3.0 * s2 / (d2 + 3.0 * s2);
    if (mirror > 0.001) {
      vec3 off = R - L;
      float wide = s2 / d2 + spread * spread;
      float image = exp(-dot(off.xz, off.xz) / wide - off.y * off.y / (wide * stretch + 0.004));
      sum += hue * mirror * image * clamp(size * invD * inversesqrt(wide) * 1.6, 0.2, 1.0);
    }
  }
  return sum;
}`
const ROAD_NORMAL = /* glsl */ `
  // Stone chips stand proud of the bitumen. Standing water lies flat over them.
  vec3 neonTar = texture2D(uNeonTar, vNeonAt.xz * 0.83).rgb;
  float neonPool = NEON_POOL;
  vec2 neonTilt = (neonTar.xy - 0.5) * (0.5 + 0.5 * uNeonWet) * (1.0 - neonPool);
  normal = normalize(normal + (viewMatrix * vec4(neonTilt.x, 0.0, neonTilt.y, 0.0)).xyz);
`
const ROAD_SHINE = /* glsl */ `
  if (uNeonCount > 0) {
    vec3 nV = normalize(cameraPosition - vNeonAt);
    vec3 nN = inverseTransformDirection(normal, viewMatrix);
    float nF1 = 1.0 - clamp(dot(nN, nV), 0.0, 1.0), nF2 = nF1 * nF1;
    float nF = 0.03 + 0.97 * nF2 * nF2 * nF1;
    float film = uNeonWet * (0.3 + 0.7 * neonPool);
    totalEmissiveRadiance += neonShine(vNeonAt, nN, nV, diffuseColor.rgb, mix(0.075, 0.014, neonPool), 34.0, nF * (0.05 + 0.95 * film) * 1.25);
  }
`
const LAND_SHINE = /* glsl */ `
  if (uNeonCount > 0) {
    vec3 nV = normalize(cameraPosition - vNeonAt);
    vec3 nN = inverseTransformDirection(normal, viewMatrix);
    float nF1 = 1.0 - clamp(dot(nN, nV), 0.0, 1.0), nF2 = nF1 * nF1;
    float nF = 0.03 + 0.97 * nF2 * nF2 * nF1;
    totalEmissiveRadiance += neonShine(vNeonAt, nN, nV, diffuseColor.rgb, 0.11, 12.0, nF * 0.5 * uNeonWet * (1.0 - roughnessFactor));
  }
`
const PAINT_SHINE = /* glsl */ `
  if (uNeonCount > 0) {
    vec3 nV = normalize(cameraPosition - vNeonAt);
    vec3 nN = inverseTransformDirection(normal, viewMatrix);
    float nF1 = 1.0 - clamp(dot(nN, nV), 0.0, 1.0), nF2 = nF1 * nF1;
    float nF = 0.05 + 0.95 * nF2 * nF2 * nF1;
    totalEmissiveRadiance += neonShine(vNeonAt, nN, nV, diffuseColor.rgb, 0.05 + roughnessFactor * 0.3, 1.0, nF * (1.0 - roughnessFactor) * (0.6 + 0.4 * uNeonWet));
  }
`
// A camera's night look, for the last pass of public/post.js: cool shadows, warm-magenta
// highlights. 'night' is 0..1. Paste after the contrast curve; it costs a few multiplies.
export const GRADE = /* glsl */ `
  float neonLuma = dot(gl_FragColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 neonSplit = mix(vec3(0.86, 1.0, 1.14), vec3(1.1, 0.96, 1.06), smoothstep(0.08, 0.7, neonLuma));
  gl_FragColor.rgb = mix(gl_FragColor.rgb, gl_FragColor.rgb * neonSplit, 0.6 * uNight);
`
const PROP_VERTEX = /* glsl */ `
attribute vec4 paint;
attribute vec3 tint;
attribute vec4 tile;
varying vec4 vPaint;
varying vec3 vTint;
varying vec4 vTile;
varying vec2 vFace;
`
const PROP_FRAGMENT = /* glsl */ `
uniform sampler2D uNeonSigns;
uniform sampler2D uNeonGlow;
uniform vec2 uNeonGrid;
uniform float uNeonOn, uNeonTime;
varying float vPower;
varying vec4 vPaint;
varying vec3 vTint;
varying vec4 vTile;
varying vec2 vFace;
vec3 gNeon;
float gNeonGloss;
float neonHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
vec2 neonTile(vec2 cell, vec2 f) {
  f = clamp(f, 0.012, 0.988);
  return vec2((cell.x + f.x) / uNeonGrid.x, 1.0 - (cell.y + 1.0 - f.y) / uNeonGrid.y);
}`
const PROP_COLOUR = /* glsl */ `
  float kind = floor(vPaint.a * 7.0 + 0.5), seed = vTile.z;
  vec3 own = vPaint.rgb * vPaint.rgb;
  vec2 at = neonTile(vTile.xy, vFace);
  vec3 board = texture2D(uNeonSigns, at).rgb, lit = texture2D(uNeonGlow, at).rgb;
  float pitch = fwidth(vFace.x);
  // Mains hum, and now and then a transformer on its way out.
  float hum = 0.95 + 0.05 * sin(uNeonTime * 41.0 + seed * 90.0);
  float failing = step(0.88, seed);
  float stutter = step(0.3, neonHash(vec2(floor(uNeonTime * 12.0), seed * 71.0))) * (0.45 + 0.55 * step(0.4, neonHash(vec2(floor(uNeonTime * 2.3), seed))));
  float power = uNeonOn * hum * mix(1.0, stutter, failing);
  gNeon = vec3(0.0);
  gNeonGloss = 0.0;
  if (kind < 0.5) {
    diffuseColor.rgb = own;
  } else if (kind < 1.5) {
    // Glass tube: milky by day, the gas colour at night.
    diffuseColor.rgb = mix(vec3(0.55), vTint, 0.35) * 0.55;
    gNeon = vTint * (0.5 + 0.7 * vTint) * 2.1 * power;
    gNeonGloss = 0.8;
  } else if (kind < 2.5) {
    // A rendered sign: the board by day, and at night the tubes with the light they throw on it.
    // One sign in a dozen has lost a section.
    float dead = step(0.9, fract(seed * 13.7)) * step(abs(floor(vFace.x * 5.0) - floor(fract(seed * 7.3) * 5.0)), 0.5) * step(0.32, vFace.y);
    diffuseColor.rgb = board;
    // Far off, the thin tubes average away into the dark board. The eye still sees them burn.
    float thin = 1.0 + clamp((pitch - 0.004) * 220.0, 0.0, 2.6);
    gNeon = lit * (0.7 * lit + 0.45) * 2.3 * thin * power * (1.0 - 0.94 * dead * step(0.25, neonHash(vec2(floor(uNeonTime * 7.0), seed))));
    gNeonGloss = 0.45;
  } else if (kind < 3.5) {
    // Video wall: light-emitting diodes on a 5 cm pitch showing one advert after another.
    vec2 grid = vec2(176.0, 99.0);
    vec2 cell = floor(vFace * grid), dot_ = fract(vFace * grid) - 0.5;
    float t = uNeonTime * 0.11 + seed * 17.0, part = fract(t);
    float pick = floor(neonHash(vec2(floor(t), seed * 31.0)) * uNeonGrid.x * uNeonGrid.y);
    vec2 c = (cell + 0.5) / grid;
    float tear = step(0.993, neonHash(vec2(cell.y, floor(uNeonTime * 9.0) + seed)));
    vec2 z = (c - 0.5) * (1.0 - 0.07 * part) + 0.5;
    z.x = fract(z.x + tear * 0.13);
    vec3 ad = textureLod(uNeonGlow, neonTile(vec2(mod(pick, uNeonGrid.x), floor(pick / uNeonGrid.x)), z), 1.5).rgb;
    vec3 wash = mix(vTint, vTint.zxy, smoothstep(0.0, 1.0, c.y + 0.3 * sin(c.x * 3.0 + uNeonTime * 0.4))) * 0.17;
    wash += vTint * 0.1 * step(0.5, fract(c.y * 5.0 - c.x * 2.0 - uNeonTime * 0.22));
    vec3 picture = wash + ad * (ad + 0.5) * 1.5;
    picture = mix(vec3(0.9), picture, smoothstep(0.0, 0.035, part));
    picture *= 1.0 + 0.3 * smoothstep(0.07, 0.0, abs(fract(c.y - uNeonTime * 0.06) - 0.5));
    float close = 1.0 - smoothstep(0.25, 0.9, pitch * grid.x);
    picture *= mix(0.62, smoothstep(0.5, 0.26, length(dot_)) * 1.55, close);
    diffuseColor.rgb = vec3(0.012);
    gNeon = picture * 2.3 * mix(0.7, 1.0, uNeonOn) * hum;
    gNeonGloss = 0.7;
  } else if (kind < 4.5) {
    // Aircraft warning light: one slow flash, day and night.
    diffuseColor.rgb = own * 0.3;
    gNeon = own * 7.0 * smoothstep(0.82, 1.0, sin(uNeonTime * 3.3 + seed * 6.283));
  } else {
    diffuseColor.rgb = own * 0.5;
    gNeon = own * 1.05 * uNeonOn * hum;
    gNeonGloss = 0.6;
  }
  // Load-shedding: all of it goes dark but the warning lights, which have batteries.
  if (kind < 3.5 || kind > 4.5) gNeon *= vPower;
`
const HOLO_VERTEX = POWER_VERTEX + /* glsl */ `
attribute vec3 tint;
attribute vec4 tile;
varying vec2 vUv;
varying vec3 vTint;
varying vec4 vTile;
varying float vFar;
void main() {
  vUv = uv; vTint = tint; vTile = tile;
  vec4 eye = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vFar = -eye.z;
  gl_Position = powerAt((modelMatrix * instanceMatrix[3]).xz) > 0.5 ? projectionMatrix * eye : vec4(2.0, 2.0, 2.0, 1.0);
}`
const HOLO_FRAGMENT = /* glsl */ `
uniform sampler2D uNeonGlow;
uniform vec2 uNeonGrid;
uniform float uNeonOn, uNeonTime, uNeonReach, uNeonFog;
varying vec2 vUv;
varying vec3 vTint;
varying vec4 vTile;
varying float vFar;
float neonHash(vec2 p) {
  vec3 q = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  q += dot(q, q.yzx + 33.33);
  return fract((q.x + q.y) * q.z);
}
void main() {
  // The picture turns slowly round the mast, twice around the drum.
  float seed = vTile.z;
  vec2 c = vec2(fract(vUv.x * 2.0 + uNeonTime * 0.035 + seed), (vUv.y - 0.3) / 0.46);
  vec2 f = clamp(c, 0.012, 0.988);
  vec3 ad = texture2D(uNeonGlow, vec2((vTile.x + f.x) / uNeonGrid.x, 1.0 - (vTile.y + 1.0 - f.y) / uNeonGrid.y)).rgb;
  ad *= step(0.0, c.y) * step(c.y, 1.0);
  float lines = 0.72 + 0.28 * sin(vUv.y * 420.0 - uNeonTime * 6.0) * (1.0 - smoothstep(60.0, 260.0, vFar));
  float rings = smoothstep(0.035, 0.0, abs(fract(vUv.y * 5.0 - uNeonTime * 0.3) - 0.5)) * 0.35;
  float vy1 = 1.0 - vUv.y;
  float column = vy1 * vy1 * 0.22 + 0.04;
  float drop = step(0.06, neonHash(vec2(floor(uNeonTime * 20.0), seed))) * (0.9 + 0.1 * neonHash(vec2(floor(uNeonTime * 60.0), seed + 3.0)));
  float edge = smoothstep(0.0, 0.1, vUv.y) * smoothstep(1.0, 0.86, vUv.y);
  vec3 col = (ad * (ad + 0.4) * 2.1 + vTint * (column + rings)) * lines * drop * edge;
  col *= (gl_FrontFacing ? 1.0 : 0.4) * uNeonOn * (1.0 - smoothstep(uNeonReach * 0.7, uNeonReach, vFar)) * exp(-uNeonFog * uNeonFog * vFar * vFar);
  gl_FragColor = vec4(col, 1.0);
}`

const HALO_VERTEX = POWER_VERTEX + /* glsl */ `
attribute vec3 tint;
attribute vec4 tile;
varying vec2 vUv;
varying vec3 vTint;
varying vec4 vTile;
varying float vFar;
void main() {
  vUv = uv; vTint = tint; vTile = tile;
  vec4 eye = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  vFar = length(eye.xyz);
  // Seen edge on, a pool of light on the pavement would pile up into a bright bar. Let it go.
  vec3 flat_ = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * vec3(0.0, 0.0, 1.0));
  vTile.x *= mix(1.0, smoothstep(0.03, 0.3, abs(dot(flat_, normalize(eye.xyz)))), tile.y);
  gl_Position = powerAt((modelMatrix * instanceMatrix[3]).xz) > 0.5 ? projectionMatrix * eye : vec4(2.0, 2.0, 2.0, 1.0);
}`
const HALO_FRAGMENT = /* glsl */ `
uniform float uNeonOn, uNeonTime, uNeonFog, uNeonWet;
varying vec2 vUv;
varying vec3 vTint;
varying vec4 vTile;
varying float vFar;
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float r2 = max(0.0, 1.0 - dot(p, p));
  float fall = r2 * r2;
  float hum = 0.94 + 0.06 * sin(uNeonTime * 41.0 + vTile.z * 90.0);
  // On the ground the pool is brighter on a wet surface, which throws more of it at the eye.
  float gain = vTile.x * mix(1.0, 0.75 + 0.7 * uNeonWet, vTile.y);
  float air = exp(-uNeonFog * uNeonFog * vFar * vFar) * (1.0 - smoothstep(210.0, 300.0, vFar));
  gl_FragColor = vec4(vTint * fall * gain * hum * uNeonOn * air, 1.0);
}`

// A sign seen from far off: only its lit face. corners: [x, y, z] x 4 per face, anticlockwise.
function faces(list) {
  const g = new THREE.BufferGeometry(), n = list.length * 4
  const position = new Float32Array(n * 3), normal = new Float32Array(n * 3), uv = new Float32Array(n * 2), paint = new Uint8Array(n * 4), index = []
  list.forEach(([corners, nrm], f) => {
    corners.forEach((c, i) => {
      position.set(c, (f * 4 + i) * 3)
      normal.set(nrm, (f * 4 + i) * 3)
      uv.set([[0, 0], [1, 0], [1, 1], [0, 1]][i], (f * 4 + i) * 2)
      paint.set([255, 255, 255, round((2 / 7) * 255)], (f * 4 + i) * 4)
    })
    index.push(f * 4, f * 4 + 1, f * 4 + 2, f * 4, f * 4 + 2, f * 4 + 3)
  })
  g.setAttribute('position', new THREE.BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.BufferAttribute(normal, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setAttribute('paint', new THREE.BufferAttribute(paint, 4, true))
  g.setIndex(index)
  return g
}
const FAR = {
  boardFar: [[[[-2, -1, 0.262], [2, -1, 0.262], [2, 1, 0.262], [-2, 1, 0.262]], [0, 0, 1]]],
  bladeFar: [
    [[[0.122, -1.3, 0.28], [0.122, 1.3, 0.28], [0.122, 1.3, 1.58], [0.122, -1.3, 1.58]], [1, 0, 0]],
    [[[-0.122, -1.3, 1.58], [-0.122, 1.3, 1.58], [-0.122, 1.3, 0.28], [-0.122, -1.3, 0.28]], [-1, 0, 0]],
  ],
}

function stripBox() {
  // A unit box for LED strips, in the props' own vertex format.
  const g = new THREE.BoxGeometry(1, 1, 1)
  const n = g.attributes.position.count
  const paint = new Uint8Array(n * 4)
  for (let i = 0; i < n; i++) paint.set([255, 255, 255, round(255 / 7)], i * 4)
  g.setAttribute('paint', new THREE.BufferAttribute(paint, 4, true))
  g.attributes.uv.array.fill(-1)
  return g
}

export function createNeon({ scene, low = false, density = 1, anisotropy = 4, base = new URL('./assets/', import.meta.url), stamp = '' } = {}) {
  const uniforms = {
    uNeonAt: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector4(0, -1e4, 0, 1)) },
    uNeonHue: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector3()) },
    uNeonFace: { value: Array.from({ length: LIGHTS }, () => new THREE.Vector2()) },
    uNeonCount: { value: 0 },
    uNeonTar: { value: null },
    uNeonWet: { value: 0 },
    uNeonSigns: { value: null },
    uNeonGlow: { value: null },
    uNeonGrid: { value: new THREE.Vector2(4, 4) },
    uNeonOn: { value: 0 },
    uNeonTime: { value: 0 },
    uNeonReach: { value: PROPS.pylon.reach },
    uNeonFog: { value: 0 },
  }
  // Until the pictures arrive the shaders read a 1 x 1 placeholder.
  const blank = (r, g, b) => {
    const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1)
    t.needsUpdate = true
    return t
  }
  const flat = blank(128, 128, 0), dark = blank(0, 0, 0)
  uniforms.uNeonTar.value = flat
  uniforms.uNeonSigns.value = uniforms.uNeonGlow.value = dark
  const patch = (shader, shine, bump) => {
    if (shader.fragmentShader.includes('neonShine')) return shader
    Object.assign(shader.uniforms, { uNeonAt: uniforms.uNeonAt, uNeonHue: uniforms.uNeonHue, uNeonFace: uniforms.uNeonFace, uNeonCount: uniforms.uNeonCount, uNeonTar: uniforms.uNeonTar, uNeonWet: uniforms.uNeonWet })
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vNeonAt;')
      .replace('#include <project_vertex>', '#include <project_vertex>\n  vec4 neonAt = vec4(transformed, 1.0);\n  #ifdef USE_INSTANCING\n  neonAt = instanceMatrix * neonAt;\n  #endif\n  vNeonAt = (modelMatrix * neonAt).xyz;')
    // Where the host shader already decides where water stands, the stone and the reflection agree with it.
    const pool = /\bfloat\s+pool\s*=/.test(shader.fragmentShader) ? 'pool' : 'smoothstep(0.42, 0.74, texture2D(uNeonTar, vNeonAt.xz * 0.043).b) * uNeonWet'
    let f = shader.fragmentShader.replace('#include <common>', '#include <common>\n' + SHINE)
    if (bump) f = f.replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + ROAD_NORMAL.replace('NEON_POOL', pool))
    shader.fragmentShader = f.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n' + shine)
    return shader
  }
  const idle = { ready: Promise.resolve(false), uniforms, on: false, road: (s) => s, lit: (s) => s, paint: (s) => s, strike: () => [], *furnish() {}, clear() {}, update() {}, dispose() { flat.dispose(); dark.dispose() }, stats: () => ({ props: 0, lights: 0, triangles: 0 }) }
  if (low || !scene) return idle

  const group = new THREE.Group()
  group.name = 'neon'
  scene.add(group)
  const material = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0.25 })
  material.customProgramCacheKey = () => 'kassie-neon-props'
  material.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uNeonSigns: uniforms.uNeonSigns, uNeonGlow: uniforms.uNeonGlow, uNeonGrid: uniforms.uNeonGrid, uNeonOn: uniforms.uNeonOn, uNeonTime: uniforms.uNeonTime, ...power.uniforms })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\n' + POWER_VERTEX + '\nvarying float vPower;\n' + PROP_VERTEX)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n  vPaint = paint; vTint = tint; vTile = tile; vFace = uv; vPower = powerAt((modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xz);')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PROP_FRAGMENT)
      .replace('#include <color_fragment>', '#include <color_fragment>\n' + PROP_COLOUR)
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 0.16, gNeonGloss);')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n  totalEmissiveRadiance += gNeon;')
  }
  const holoMaterial = new THREE.ShaderMaterial({
    vertexShader: HOLO_VERTEX, fragmentShader: HOLO_FRAGMENT,
    uniforms: { uNeonGlow: uniforms.uNeonGlow, uNeonGrid: uniforms.uNeonGrid, uNeonOn: uniforms.uNeonOn, uNeonTime: uniforms.uNeonTime, uNeonReach: uniforms.uNeonReach, uNeonFog: uniforms.uNeonFog, ...power.uniforms },
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide,
  })

  const haloMaterial = new THREE.ShaderMaterial({
    vertexShader: HALO_VERTEX, fragmentShader: HALO_FRAGMENT,
    uniforms: { uNeonOn: uniforms.uNeonOn, uNeonTime: uniforms.uNeonTime, uNeonFog: uniforms.uNeonFog, uNeonWet: uniforms.uNeonWet, ...power.uniforms },
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  })

  const meshes = {} // prop -> { mesh, tints, tiles, cap, triangles }
  const textures = [], streetMaterials = new Set()
  let signs = [], holo = null, halo = null, gone = false
  const instanced = (name, geometry, mat, cap, triangles) => {
    const mesh = new THREE.InstancedMesh(geometry, mat, cap)
    mesh.name = 'neon-' + name
    mesh.frustumCulled = false
    mesh.count = 0
    mesh.matrixAutoUpdate = false
    const tints = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3)
    const tiles = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4)
    geometry.setAttribute('tint', tints)
    geometry.setAttribute('tile', tiles)
    group.add(mesh)
    return { mesh, tints, tiles, cap, triangles }
  }
  const query = stamp ? '?v=' + stamp : ''
  const ready = (async () => {
    const [meta, bin] = await Promise.all([
      fetch(new URL('neon-props.json' + query, base)).then((r) => (r.ok ? r.json() : Promise.reject(Error('neon-props.json ' + r.status)))),
      fetch(new URL('neon-props.bin' + query, base)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(Error('neon-props.bin ' + r.status)))),
    ])
    if (gone) return false
    signs = meta.signs ?? []
    if (meta.atlas) uniforms.uNeonGrid.value.set(meta.atlas.columns, meta.atlas.rows)
    for (const p of meta.props) {
      if (!PROPS[p.name]) continue
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(bin, p.position[0], p.position[1]), 3))
      g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(bin, p.normal[0], p.normal[1]), 3, true))
      g.setAttribute('paint', new THREE.BufferAttribute(new Uint8Array(bin, p.colour[0], p.colour[1]), 4, true))
      g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(bin, p.uv[0], p.uv[1]), 2))
      g.setIndex(new THREE.BufferAttribute(p.vertices < 65536 ? new Uint16Array(bin, p.index[0], p.index[1]) : new Uint32Array(bin, p.index[0], p.index[1]), 1))
      meshes[p.name] = instanced(p.name, g, material, PROPS[p.name].cap, p.triangles)
    }
    meshes.strip = instanced('strip', stripBox(), material, PROPS.strip.cap, 12)
    for (const name in FAR) meshes[name] = instanced(name, faces(FAR[name]), material, PROPS[name].cap, FAR[name].length * 2)
    // The hologram: an open drum above each mast.
    const drum = new THREE.CylinderGeometry(1, 1, 1, 28, 1, true)
    drum.translate(0, 0.5, 0)
    holo = instanced('holo', drum, holoMaterial, PROPS.pylon.cap, 56)
    holo.mesh.renderOrder = 5
    halo = instanced('halo', new THREE.PlaneGeometry(1, 1), haloMaterial, HALO.cap, 2)
    halo.mesh.renderOrder = 4
    // GPU-compressed when this GPU can take it (textures.js), the .webp otherwise.
    const picture = async (name, key, colour) => {
      const t = await loadAtlas(base, name, { query, colour })
      if (gone) return t.dispose()
      if (!colour) t.wrapS = t.wrapT = THREE.RepeatWrapping
      t.anisotropy = anisotropy
      textures.push(t)
      uniforms[key].value = t
    }
    // A picture that fails to load leaves its placeholder: dark signs, flat tar.
    const fronts = loadFronts(base, query, uniforms, anisotropy, (name, g, mat) => {
      streetMaterials.add(mat)
      meshes[name] = instanced(name, g, mat, FRONTS[name].cap, g.index.count / 3)
      stale = true
    }, textures, () => gone)
    const loaded = await Promise.allSettled([fronts, picture('neon-signs', 'uNeonSigns', true), picture('neon-glow', 'uNeonGlow', true), picture('neon-tar', 'uNeonTar', false)])
    for (const l of loaded) if (l.status === 'rejected' && typeof document !== 'undefined') console.error('neon', l.reason)
    stale = true
    return true
  })()
  ready.catch((e) => console.error('neon', e))

  const tiles = new Map() // tile id -> { tile, items, lights }
  let stale = true, since = 0, lastX = Infinity, lastZ = Infinity, near = [], shown = 0, drawn = 0
  let lastWet = NaN, lastFog = NaN, lastOn = NaN, lastHaloN = -1
  let lastSx = NaN, lastSy = NaN, lastSz = NaN, lastFx = NaN, lastFz = NaN, lastShineOn = NaN, lastHasCam = false
  const order = [], refillCounts = {}, prevSlotCounts = {}
  const items0 = (name) => !(name in FAR)
  function refill(x, z) {
    stale = false; since = 0; lastX = x; lastZ = z; lastShineOn = NaN
    order.length = 0
    for (const t of tiles.values()) {
      const dx = (t.tile.tx + 0.5) * 500 - x, dz = -(t.tile.ty + 0.5) * 500 - z
      t._d2 = dx * dx + dz * dz
      order.push(t)
    }
    order.sort((a, b) => a._d2 - b._d2)
    shown = drawn = 0
    const fill = (slot, it, n) => {
      slot.mesh.instanceMatrix.array.set(it.m, n * 16)
      slot.tints.array.set(it.tint, n * 3)
      slot.tiles.array.set(it.tile, n * 4)
    }
    for (const name in meshes) refillCounts[name] = 0
    refillCounts.holo = 0
    for (const name in meshes) {
      if (!items0(name)) continue
      const slot = meshes[name], reach2 = ALL[name].reach * ALL[name].reach
      const farName = ALL[name].far, far = meshes[farName], far2 = far ? PROPS[PROPS[name].far].reach * PROPS[PROPS[name].far].reach : 0
      const hm = name === 'pylon' && holo ? holo : null
      const hmArr = hm ? hm.mesh.instanceMatrix.array : null
      for (let ti = 0; ti < order.length; ti++) {
        const list = order[ti].items[name]
        if (!list) continue
        for (let i = 0, len = list.length; i < len; i++) {
          const it = list[i]
          if (it.b?.down || it.dead) continue
          const dx = it.x - x, dz = it.z - z, d2 = dx * dx + dz * dz
          if (d2 <= reach2 && refillCounts[name] < slot.cap) {
            const n = refillCounts[name]++
            fill(slot, it, n)
            if (hm) {
              const o = n * 16
              hmArr[o] = 2.5; hmArr[o + 1] = 0; hmArr[o + 2] = 0; hmArr[o + 3] = 0
              hmArr[o + 4] = 0; hmArr[o + 5] = 7.2; hmArr[o + 6] = 0; hmArr[o + 7] = 0
              hmArr[o + 8] = 0; hmArr[o + 9] = 0; hmArr[o + 10] = 2.5; hmArr[o + 11] = 0
              hmArr[o + 12] = it.x; hmArr[o + 13] = it.m[13] + 8.3; hmArr[o + 14] = it.z; hmArr[o + 15] = 1
              hm.tints.array.set(it.tint, n * 3)
              hm.tiles.array.set(it.tile, n * 4)
            }
          } else if (far && d2 <= far2 && refillCounts[farName] < far.cap) fill(far, it, refillCounts[farName]++)
        }
      }
      if (hm) refillCounts.holo = refillCounts[name]
    }
    const flushSlot = (name, slot) => {
      const n = refillCounts[name] ?? 0
      slot.mesh.count = n
      shown += n
      drawn += n * slot.triangles
      if (n > 0 || (prevSlotCounts[name] ?? -1) > 0) {
        prevSlotCounts[name] = n
        slot.mesh.instanceMatrix.needsUpdate = slot.tints.needsUpdate = slot.tiles.needsUpdate = true
      }
    }
    for (const name in meshes) flushSlot(name, meshes[name])
    if (holo) flushSlot('holo', holo)
    if (halo) {
      const m = halo.mesh.instanceMatrix.array, tint = halo.tints.array, tl = halo.tiles.array, reach2 = HALO.reach * HALO.reach
      let n = 0
      for (let ti = 0; ti < order.length; ti++) {
        const halos = order[ti].halos
        for (let i = 0, len = halos.length; i < len && n < halo.cap; i++) {
          const it = halos[i]
          if (it.b?.down || it.dead) continue
          const dx = it.x - x, dz = it.z - z
          if (dx * dx + dz * dz > reach2) continue
          m.set(it.m, n * 16); tint.set(it.tint, n * 3); tl.set(it.tile, n * 4)
          n++
        }
      }
      halo.mesh.count = n
      if (n > 0 || lastHaloN > 0) {
        lastHaloN = n
        halo.mesh.instanceMatrix.needsUpdate = halo.tints.needsUpdate = halo.tiles.needsUpdate = true
      }
      drawn += n * 2
    }
    near.length = 0
    for (let ti = 0; ti < order.length; ti++) {
      const lights = order[ti].lights
      for (let i = 0, len = lights.length; i < len; i++) {
        const l = lights[i]
        if (l.b?.down || l.dead) continue
        const dx = l.x - x, dz = l.z - z
        if (dx * dx + dz * dz < 90000 && power.at(l.x, l.z)) near.push(l)
      }
    }
  }
  const best = [], look = new THREE.Vector3()
  function shine(state, on) {
    if (on <= 0) {
      if (uniforms.uNeonCount.value !== 0) {
        uniforms.uNeonCount.value = 0
        for (let i = 0; i < LIGHTS; i++) {
          uniforms.uNeonHue.value[i].set(0, 0, 0)
          uniforms.uNeonAt.value[i].set(0, -1e4, 0, 1)
        }
      }
      lastShineOn = 0
      return
    }
    const cam = state.camera, hasCam = !!cam
    let ex = state.x, ey = 0, ez = state.z, fx = 0, fz = 0
    if (cam) {
      ex = cam.position.x; ey = cam.position.y; ez = cam.position.z
      cam.getWorldDirection(look)
      fx = look.x; fz = look.z
    }
    if (hasCam === lastHasCam && abs(on - lastShineOn) < 0.002 && abs(ex - lastSx) < 0.5 && abs(ey - lastSy) < 0.5 && abs(ez - lastSz) < 0.5 && (!hasCam || fx * lastFx + fz * lastFz > 0.9995)) return
    lastHasCam = hasCam; lastShineOn = on; lastSx = ex; lastSy = ey; lastSz = ez; lastFx = fx; lastFz = fz
    best.length = 0
    for (let li = 0, nlen = near.length; li < nlen; li++) {
      const l = near[li]
      if (l.b?.down || l.dead) continue
      const dx = l.x - ex, dz = l.z - ez, d2 = dx * dx + dz * dz + 30
      const ahead = cam ? (dx * fx + dz * fz) / sqrt(d2) : 1
      const behind = l.nx * dx + l.nz * dz > 3 ? 0.2 : 1
      l.score = (l.size * l.size) / d2 * (0.3 + 0.7 * min(1, max(0, ahead * 2.5 + 0.6))) * behind
      let i = best.length
      if (i < LIGHTS + 1) best.push(l)
      else if (l.score > best[i - 1].score) best[--i] = l
      else continue
      for (i = best.length - 1; i > 0 && best[i].score > best[i - 1].score; i--) { const s = best[i]; best[i] = best[i - 1]; best[i - 1] = s }
    }
    const cut = best.length > LIGHTS ? best[LIGHTS].score : 0
    uniforms.uNeonCount.value = min(LIGHTS, best.length)
    for (let i = 0; i < LIGHTS; i++) {
      const l = best[i], at = uniforms.uNeonAt.value[i], hue = uniforms.uNeonHue.value[i]
      if (!l) { hue.set(0, 0, 0); at.set(0, -1e4, 0, 1); continue }
      uniforms.uNeonFace.value[i].set(l.nx, l.nz)
      const w = on * min(1, (l.score - cut) / (l.score * 0.4 + 1e-9))
      at.set(l.x, l.y, l.z, l.size)
      hue.set(l.hue[0] * w, l.hue[1] * w, l.hue[2] * w)
    }
  }
  return {
    ready, uniforms, on: true, group,
    road: (shader) => patch(shader, ROAD_SHINE, true),
    lit: (shader) => patch(shader, LAND_SHINE, false),
    paint: (shader) => patch(shader, PAINT_SHINE, false),
    // Dress one tile. A generator: step it between frames, or run it through with for...of.
    *furnish(tile, city, terrain) {
      if (gone || tiles.has(tile.id)) return
      const it = plan(tile, city, terrain, signs, density)
      let step = it.next()
      while (!step.done) { yield; step = it.next() }
      if (gone || !city.tiles || city.tiles.get(tile.id) !== tile) return
      tiles.set(tile.id, { tile, ...step.value })
      stale = true
    },
    clear(tile) {
      if (tiles.delete(tile.id ?? tile)) stale = true
    },
    // Something drove into the street furniture at (x, z). Whatever stands within radius and
    // within reach of a car (y is the ground there) goes dark and is taken away, with the glow
    // it threw. Returns what broke, [{ prop, x, y, z, tint, glass }], for sparks and debris.
    // The tile is dressed afresh the next time it streams in.
    strike(x, z, radius = 1.6, y = null) {
      const hit = [], r2 = radius * radius
      for (const t of tiles.values()) {
        const x0 = t.tile.tx * 500, z1 = -t.tile.ty * 500
        if (x < x0 - radius || x > x0 + 500 + radius || z > z1 + radius || z < z1 - 500 - radius) continue
        // Only this tile's own breaks may darken this tile's lights: `hit` collects every tile's
        // breaks, and matching against it would let a neighbour's smash kill lights across the
        // tile border where nothing here broke.
        const own = []
        for (const prop of FRAGILE) {
          const list = t.items[prop]
          if (!list) continue
          for (const it of list) {
            if (it.dead || it.b?.down || (it.x - x) ** 2 + (it.z - z) ** 2 > r2) continue
            if (y !== null && (it.m[13] > y + 3.4 || it.m[13] < y - 2)) continue
            it.dead = true
            own.push({ prop, x: it.x, y: it.m[13], z: it.z, tint: it.tint, glass: prop === 'bay' || prop === 'screen' || prop === 'vending' })
          }
        }
        if (!own.length) continue
        hit.push(...own)
        // The light and the glow go with the thing that made them.
        for (const group of [t.lights, t.halos])
          for (const l of group)
            if (!l.dead && own.some((h) => (l.x - h.x) ** 2 + (l.z - h.z) ** 2 < 9)) l.dead = true
      }
      if (hit.length) stale = true
      return hit
    },
    update(dt, state) {
      const night = state.night ?? 0, wet = state.wet ?? 0, fogD = scene.fog?.density ?? 0
      const visible = state.effects !== 0
      group.visible = visible
      if (!(abs(wet - lastWet) <= 1e-4)) { uniforms.uNeonWet.value = lastWet = wet }
      if (!(abs(fogD - lastFog) <= 1e-6)) { uniforms.uNeonFog.value = lastFog = fogD }
      // Lit from dusk, and under heavy cloud and rain by day, as shopkeepers do.
      const dusk = min(1, max(0, (night - 0.16) / 0.3))
      const on = !visible ? 0 : max(0.1, dusk * dusk * (3 - 2 * dusk), 0.55 * min(1, wet * 1.6))
      if (!(abs(on - lastOn) <= 1e-4)) { uniforms.uNeonOn.value = lastOn = on }
      if (!visible) { shine(state, 0); return }
      uniforms.uNeonTime.value = state.time ?? uniforms.uNeonTime.value + dt
      since += dt
      const dx = state.x - lastX, dz = state.z - lastZ
      if (stale || since > 0.35 || dx * dx + dz * dz > 324) refill(state.x, state.z)
      shine(state, on)
    },
    // draws: batches that hold something just now. An empty batch is skipped by the renderer.
    stats: () => ({ props: shown, triangles: drawn, lights: near.length, tiles: tiles.size, draws: [...Object.values(meshes), holo, halo].filter((s) => s?.mesh.count > 0).length }),
    dispose() {
      gone = true
      scene.remove(group)
      for (const s of [...Object.values(meshes), ...(holo ? [holo, halo] : [])]) { s.mesh.geometry.dispose(); s.mesh.dispose() }
      for (const m of streetMaterials) m.dispose()
      material.dispose(); holoMaterial.dispose(); haloMaterial.dispose()
      for (const t of textures) t.dispose()
      flat.dispose(); dark.dispose()
      tiles.clear()
    },
  }
}
