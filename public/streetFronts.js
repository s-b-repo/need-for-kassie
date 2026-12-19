// The Blender storefront atlas and street kit use their own paint channels and seed.
// Adding detail must not change existing signs, street lights or their random sequence.
import * as THREE from './three.module.min.js'
import { loadAtlas } from './textures.js'
import { streetPack } from './streetPack.js'

const { floor, sin, min, max, abs } = Math
export const FRONTS = {
  bay: { reach: 170, cap: 330 }, awning: { reach: 105, cap: 42 },
  downpipe: { reach: 75, cap: 70 }, balcony: { reach: 105, cap: 42 },
  dish: { reach: 85, cap: 25 }, tank: { reach: 105, cap: 12 },
  bulkhead: { reach: 200, cap: 12 }, hvac: { reach: 175, cap: 14 },
  stall: { reach: 95, cap: 9 }, bin: { reach: 80, cap: 32 },
}
// Keep the painted trade names from city.js paired with the right shop interiors.
const trades = [2, 3, 2, 0, 7, 2, 1, 6]
const hash = (x, z) => {
  const s = sin(x * 127.1 + z * 311.7) * 43758.5453
  return s - floor(s)
}
const cloth = [0xb34737, 0xffc444, 0x286247, 0x247291, 0xdb6131, 0x8b364b].map(c => new THREE.Color(c).toArray())
const plain = [1, 1, 1]

export function dressWall(items, city, terrain, rand, b, ax, az, at, nx, nz, len, gap, busy, density) {
  if (b.base || b.h <= 4.2 || items.bay.length >= 380 || len < 6) return
  const place = (name, t, offset, y, sx = 1, sy = 1, tint = plain, sheet = 0) => {
    const [x, z] = at(t, offset)
    items[name].push({
      b, x, z, tint, tile: [sheet % 4, 1 - floor(sheet / 4), 0, 0],
      m: [nz * sx, 0, -nx * sx, 0, 0, sy, 0, 0, nx, 0, nz, 0, x, y, z, 1],
    })
  }
  const tint = cloth[floor(rand() * cloth.length)]
  const house = b.kind === 1 || b.kind === 2 || b.kind === 10 || b.h < 7.5 && !b.kind
  const commercial = !house && !(b.kind >= 11 && b.kind <= 14 || b.kind >= 18 && b.kind <= 22)
  const [x, z] = at(0.5)
  const ground = terrain.height(x, z)
  const signed = commercial && len > 9 && hash(ax, az) < 0.36
  if (commercial && (signed || rand() < (0.34 + 0.64 * busy) * density)) {
    // Start under the sign and work out along the frontage. Check the grade per bay.
    const sides = min(4, max(0, floor((len - 5.2) / 9)))
    const width = min(4.55, (len - 0.7) / (2 * sides + 1))
    let previous = -1
    for (let k = -sides; k <= sides; k++) {
      const t = 0.5 + k * width / len
      const [bx, bz] = at(t, 0.04)
      const y = terrain.height(bx, bz)
      if (abs(y - b.g) > 1.3 || city.inBuilding?.(bx + nx * 0.4, bz + nz * 0.4)) continue
      let shop = k === 0 && signed ? trades[floor(hash(az, ax) * trades.length)] : floor(rand() * 8)
      if (shop === previous && k !== 0) shop = (shop + 3) % 8
      previous = shop
      place('bay', t, 0.055, y - 0.04, (width - 0.09) / 4, 1.015, plain, shop)
      if (gap > 2.4 && (!signed || abs(k) > 1) && rand() < 0.36 && shop !== 4)
        place('awning', t, 0.06, y + 2.84, (width - 0.22) / 4, 0.68, tint)
    }
  }
  if (rand() < 0.45 * density && abs(ground - b.g) < 1)
    place('downpipe', 0.24 / len, 0.08, ground, 1, b.g + b.h - ground)
  if (b.h >= 9.3 && b.h < 38 && gap > 1.9 && len > 8 && rand() < 0.35 * density) {
    const t = len > 16 ? 0.23 : 0.5
    for (let level = 7.1; level < min(b.h - 1.4, 21); level += 3.2)
      place('balcony', t, 0, b.g + level)
    place('dish', t + 1.85 / len, 0, b.g + 8)
  }
  // Leave a clear pavement between the decor and the road, including at corners.
  const type = house ? 'tank' : busy > 0.35 && gap > 6 && len > 12 && rand() < 0.29 ? 'stall' : 'bin'
  if (gap < (type === 'bin' ? 3.8 : 5) || rand() > (house ? 0.16 : 0.37) * density) return
  const t = type === 'bin' ? 0.7 / len : 2.5 / len
  const offset = type === 'stall' ? 0.7 : 0.12
  const [gx, gz] = at(t, offset + 0.45)
  const gy = terrain.height(gx, gz)
  for (const s of [-1, 1]) {
    const [dx, dz] = at(t + s * (type === 'stall' ? 2.1 : 0.7) / len, offset + (type === 'bin' ? 0.85 : 2))
    if (city.inBuilding?.(dx, dz) || city.offRoad?.(dx, dz) < 2.5 || abs(terrain.height(dx, dz) - gy) > 0.19) return
  }
  place(type, t, offset, gy, 1, 1, type === 'tank' ? [0.04, 0.26, 0.13] : tint)
}

export async function loadFronts(base, query, uniforms, anisotropy, add, textures, gone) {
  const kit = new THREE.MeshLambertMaterial()
  kit.customProgramCacheKey = () => 'kassie-street-kit'
  kit.onBeforeCompile = s => {
    s.uniforms.uDusk = uniforms.uNeonOn
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 paint; attribute vec3 tint; varying vec4 vKit;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat k = floor(paint.a * 7.0 + 0.5); vKit = vec4(paint.rgb * paint.rgb * (k == 1.0 ? tint : vec3(1.)), step(4.5,k));')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDusk; varying vec4 vKit;')
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= vKit.rgb; totalEmissiveRadiance += vKit.rgb * vKit.a * uDusk * 2.0;')
  }
  const pack = await streetPack('facade-props', base, query)
  if (gone()) { for (const g of pack) g.dispose(); kit.dispose(); return }
  for (const g of pack) add(g.name, g, kit)
  if (typeof document === 'undefined') return
  // GPU-compressed when this GPU can take it (textures.js), the .webp otherwise.
  const [map, emissiveMap] = await Promise.all(['facade-bays', 'facade-glow'].map(async name => {
    const t = await loadAtlas(base, name, { query, colour: true })
    if (gone()) { t.dispose(); return }
    t.anisotropy = anisotropy
    textures.push(t)
    return t
  }))
  if (gone()) return
  const shop = new THREE.MeshStandardMaterial({ map, emissiveMap, emissive: 0xffffff, roughness: 0.35 })
  shop.customProgramCacheKey = () => 'kassie-street-shops'
  shop.onBeforeCompile = s => {
    s.uniforms.uDusk = uniforms.uNeonOn
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 tile;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvMapUv = (tile.xy + mix(vec2(0.006), vec2(0.994), uv)) * vec2(.25, .5); vEmissiveMapUv = vMapUv;')
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uDusk;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= 1.75 * uDusk;')
  }
  add('bay', new THREE.PlaneGeometry(4, 2.5).translate(0, 1.25, 0), shop)
}
