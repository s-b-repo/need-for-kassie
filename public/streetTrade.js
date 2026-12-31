// Trade on the street, at places mapped in OpenStreetMap (public/map/shops.json, built by
// tools/osm_shops.py): bottle stores, taverns, pubs, clubs, cannabis clubs, markets and spaza shops, and
// the informal traders at mapped taxi ranks. Each place gets a sign by its kind only, never a business
// name, on its wall where the mapped point is inside a building, otherwise on two posts at the pavement.
// Markets and taxi ranks get rows of pavement stalls, and some spaza shops and bottle stores a stall out
// front; the stalls themselves are generated, only the places are mapped.
//
// People (walkers.hold): a trader behind each stall in the day, a few people outside taverns, pubs,
// clubs, bottle stores and cannabis clubs, more of them and more of them drunk after dark, and now and
// then someone weaving away from a tavern at night. The numbers are the game's own, not counts.
//
//   const trade = createStreetTrade({ scene, city, ground, shops, ranks, random })
//       shops: the shops.json document; ranks: [[x, z]] mapped taxi ranks
//   trade.update(dt, car, { night, rain, power })  ->  spots for walkers.hold, near the car
//       power(kind, x, z): how a place keeps going in load-shedding (grid.js trading). Its sign burns with power or a
//       generator, a candle makes it a warm board, and where it is shut nobody stands outside
//   trade.near(x, z, reach)                 the nearest placed site: { kind, x, z, d } or null
//   trade.dispose()
import * as THREE from './three.module.min.js'

const { sin, cos, atan2, hypot, floor, min, max, PI } = Math
export const KINDS = ['liquor', 'tavern', 'pub', 'club', 'cannabis', 'market', 'spaza']
export const LOOK = {
  liquor: { text: 'BOTTLE STORE', sub: 'LIQUOR · ICE · COLD', bg: '#7a1420', fg: '#fff3d6', glow: 0.7 },
  tavern: { text: 'TAVERN', sub: 'COLD ONES · BRAAI · MUSIC', bg: '#1f4d2b', fg: '#ffd84a', glow: 0.7 },
  pub: { text: 'PUB & GRILL', sub: 'SPORT ON THE BIG SCREEN', bg: '#2b2118', fg: '#f2d29b', glow: 0.6 },
  club: { text: 'CLUB', sub: 'OPEN LATE', bg: '#14071f', fg: '#ff4fd8', glow: 1.4 },
  cannabis: { text: 'CANNABIS CLUB', sub: 'MEMBERS ONLY · 18+', bg: '#0f3d1e', fg: '#c6ff7a', glow: 0.8 },
  market: { text: 'MARKET', sub: 'FRESH PRODUCE · CLOTHING', bg: '#c45a14', fg: '#ffffff', glow: 0.2 },
  spaza: { text: 'SPAZA SHOP', sub: 'BREAD · AIRTIME · COLD DRINKS', bg: '#f4e04d', fg: '#1b2a6b', glow: 0.3 },
}
const REACH = 230 // metres: how far from the car the street trade is drawn
const PEOPLE = 140 // and how far its people are put out
const CAP = { sign: 60, post: 120, stall: 90 }
const SHINE = { mains: 1, generator: 1, candle: 0.35, shut: 0 }
const roadFor = (e) => e && !e.dead && e.kind >= 1 && e.kind <= 8 && !e.lift && e.kind !== 0

// Where a place's sign, pavement and stalls go. Pure apart from the city queries, so it can be tested
// with a stand-in city: { nearestRoad(x, z, reach, filter), inBuilding(x, z) }.
export function site(city, kind, x, z) {
  const hit = city.nearestRoad(x, z, 70, roadFor)
  if (!hit) return null
  const half = (hit.e.width ?? 7) / 2
  let nx = x - hit.x, nz = z - hit.z, d = hypot(nx, nz)
  if (d < 0.5) { nx = -cos(hit.h); nz = -sin(hit.h); d = 1 } // on the road: the left side
  nx /= d; nz /= d
  // The sign faces the road: heading toward it.
  const face = atan2(-nx, nz)
  const kerb = half + 0.6, walk = half + 2.4
  const out = { kind, x, z, face, nx, nz, road: hit.h, rx: hit.x, rz: hit.z, half, d }
  const shopIn = city.inBuilding(x, z)
  if (shopIn && d > kerb) {
    // Out from the mapped point toward the road until clear of the wall.
    let t = d
    while (t > kerb && city.inBuilding(hit.x + nx * t, hit.z + nz * t)) t -= 0.5
    if (t <= kerb + 0.6 || d - t > 40) return null // the place is deep inside a block: no street front
    out.mount = 'wall'
    out.sx = hit.x + nx * (t - 0.2); out.sz = hit.z + nz * (t - 0.2)
    out.top = (shopIn.h ?? 4) > 4.4 ? 3.3 : max(2.4, (shopIn.h ?? 3) - 0.6)
    out.walk = max(kerb + 0.4, min(walk, t - 1))
  } else {
    if (d > 45) return null
    let t = min(d, half + 1.2)
    while (t > kerb && city.inBuilding(hit.x + nx * t, hit.z + nz * t)) t -= 0.4
    if (t <= kerb) t = kerb
    out.mount = 'post'
    out.sx = hit.x + nx * t; out.sz = hit.z + nz * t
    out.top = 2.9
    out.walk = min(walk, max(t + 1, kerb + 1))
  }
  out.wx = hit.x + nx * out.walk; out.wz = hit.z + nz * out.walk
  return out
}

function label(look) {
  const c = document.createElement('canvas')
  c.width = 512; c.height = 160
  const g = c.getContext('2d')
  g.fillStyle = look.bg; g.fillRect(0, 0, 512, 160)
  g.strokeStyle = look.fg; g.lineWidth = 6; g.strokeRect(9, 9, 494, 142)
  g.fillStyle = look.fg; g.textAlign = 'center'; g.textBaseline = 'middle'
  let size = 78
  g.font = `900 ${size}px "Arial Black", Impact, sans-serif`
  while (g.measureText(look.text).width > 460 && size > 30) g.font = `900 ${(size -= 4)}px "Arial Black", Impact, sans-serif`
  g.fillText(look.text, 256, 66)
  g.font = '700 26px Arial, sans-serif'
  g.fillText(look.sub, 256, 128)
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

// Boxes into one geometry, coloured per part.
function merge(parts) {
  const list = parts.map(([geo, colour, [x, y, z], ry = 0, rx = 0]) => {
    const g = geo.index ? geo.toNonIndexed() : geo.clone()
    if (rx) g.rotateX(rx)
    if (ry) g.rotateY(ry)
    g.translate(x, y, z)
    const c = new THREE.Color(colour), n = g.attributes.position.count, col = new Float32Array(n * 3)
    for (let i = 0; i < n; i++) col.set([c.r, c.g, c.b], i * 3)
    g.setAttribute('color', new THREE.BufferAttribute(col, 3))
    g.deleteAttribute('uv')
    geo.dispose()
    return g
  })
  const n = list.reduce((t, g) => t + g.attributes.position.count, 0), out = new THREE.BufferGeometry()
  for (const [k, size] of [['position', 3], ['normal', 3], ['color', 3]]) {
    const a = new Float32Array(n * size)
    let o = 0
    for (const g of list) { a.set(g.attributes[k].array, o); o += g.attributes[k].array.length }
    out.setAttribute(k, new THREE.BufferAttribute(a, size))
  }
  for (const g of list) g.dispose()
  out.computeBoundingSphere()
  return out
}
const box = (w, h, d) => new THREE.BoxGeometry(w, h, d)
const rod = (h) => new THREE.CylinderGeometry(0.025, 0.025, h, 5)
function stallGeometry() {
  const metal = 0x5c5f63, wood = 0x8a6a46
  const parts = [[box(1.9, 0.05, 0.85), wood, [0, 0.82, 0]]]
  for (const [x, z] of [[-0.9, -0.38], [0.9, -0.38], [-0.9, 0.38], [0.9, 0.38]]) {
    parts.push([rod(0.82), metal, [x, 0.41, z]])
    parts.push([rod(1.55), metal, [x, 1.6, z]])
  }
  // What is for sale: oranges and tomatoes in crates, bags of sweets, a stack of airtime boxes.
  const fruit = [0xf08a1c, 0xd23a22, 0x7fae2e, 0xf2c230]
  for (let k = 0; k < 4; k++) {
    parts.push([box(0.38, 0.12, 0.3), 0x9a7650, [-0.66 + k * 0.44, 0.9, -0.12]])
    for (let j = 0; j < 4; j++) parts.push([new THREE.IcosahedronGeometry(0.06, 0), fruit[k], [-0.74 + k * 0.44 + (j % 2) * 0.15, 1.0, -0.18 + floor(j / 2) * 0.13]])
  }
  parts.push([box(0.5, 0.22, 0.22), 0x2a6bc4, [0.55, 0.96, 0.22]])
  parts.push([box(0.3, 0.16, 0.2), 0xe8e2d0, [-0.35, 0.93, 0.24]])
  return merge(parts)
}
function canopyGeometry() {
  // A tarpaulin pitched over the frame: two slopes and a valance.
  const parts = [
    [box(2.1, 0.03, 0.62), 0xffffff, [0, 2.48, -0.26], 0, 0.28],
    [box(2.1, 0.03, 0.62), 0xffffff, [0, 2.48, 0.26], 0, -0.28],
    [box(2.1, 0.18, 0.02), 0xffffff, [0, 2.3, -0.56]],
    [box(2.1, 0.18, 0.02), 0xffffff, [0, 2.3, 0.56]],
  ]
  return merge(parts)
}
const TARPS = [0x2f6fb5, 0xd43c2f, 0x2c8a4a, 0xe6b021, 0xe8e6df, 0x7a3e9d, 0x1f8f8a]

export function createStreetTrade({ scene, city, ground, shops, ranks = [], random = Math.random }) {
  const places = (shops?.places ?? []).map(([k, x, z], i) => ({ i, kind: KINDS[k], x, z, at: undefined, tried: -1e9 }))
  const rankSites = ranks.map(([x, z], i) => ({ i: 10000 + i, kind: 'rank', x, z, at: undefined, tried: -1e9 }))
  const all = places.concat(rankSites)
  const boards = new Map(), group = new THREE.Group()
  group.name = 'street-trade'
  for (const k of KINDS) {
    const map = label(LOOK[k])
    const material = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.6 })
    material.customProgramCacheKey = () => 'kassie-trade-sign'
    material.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aPower;\nvarying float vPower;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPower = aPower;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vPower;').replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance *= vPower > 0.9 ? vec3(1.0) : vPower * vec3(1.0, 0.62, 0.3);')
    }
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(2.4, 0.75, 0.07), material, CAP.sign)
    mesh.geometry.setAttribute('aPower', new THREE.InstancedBufferAttribute(new Float32Array(CAP.sign).fill(1), 1))
    mesh.count = 0; mesh.frustumCulled = false
    group.add(mesh)
    boards.set(k, mesh)
  }
  const postMaterial = new THREE.MeshStandardMaterial({ color: 0x3b3e42, roughness: 0.5, metalness: 0.4 })
  const posts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.05, 0.05, 1, 6), postMaterial, CAP.post)
  const stallMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 })
  const stalls = new THREE.InstancedMesh(stallGeometry(), stallMaterial, CAP.stall)
  const tarpMaterial = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide })
  const tarps = new THREE.InstancedMesh(canopyGeometry(), tarpMaterial, CAP.stall)
  tarps.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(CAP.stall * 3), 3)
  for (const m of [posts, stalls, tarps]) { m.count = 0; m.frustumCulled = false; group.add(m) }
  for (const m of [stalls, tarps]) { m.castShadow = true }
  scene.add(group)

  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), v = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
  const colour = new THREE.Color()
  const hash = (a, b) => { const h = sin(a * 127.1 + b * 311.7) * 43758.5453; return h - floor(h) }
  let clock = 0, wait = 0, near = [], spots = []

  // The stalls for a site: along the pavement, their backs to the road where there is room.
  function stallsFor(p) {
    const a = p.at, along = [cos(a.road), sin(a.road)], n = p.kind === 'market' ? 5 : p.kind === 'rank' ? 4 : 1
    const out = []
    for (let k = 0; k < n; k++) {
      const off = (k - (n - 1) / 2) * 2.6 + (p.kind === 'rank' || p.kind === 'market' ? 0 : 3.2)
      const x = a.wx + along[0] * off + a.nx * 0.3, z = a.wz + along[1] * off + a.nz * 0.3
      if (city.inBuilding(x, z) || city.inBuilding(x + a.nx * 0.6, z + a.nz * 0.6)) continue
      // A row at a bend or a corner would run on into the road.
      const road = city.nearestRoad(x, z, 14, roadFor)
      if (road && hypot(road.x - x, road.z - z) < (road.e.width ?? 7) / 2 + 0.7) continue
      out.push({ x, z, h: a.face, tarp: TARPS[floor(hash(p.i * 7 + k, p.x) * TARPS.length)] })
    }
    return out
  }
  function sited(p) {
    if (p.at !== undefined && p.at !== null) return p.at
    if (clock - p.tried < 6) return null
    p.tried = clock
    const a = site(city, p.kind, p.x, p.z)
    if (a) {
      p.at = a
      const wants = p.kind === 'market' || p.kind === 'rank' || (p.kind === 'spaza' && hash(p.i, 3) < 0.5) || (p.kind === 'liquor' && hash(p.i, 5) < 0.25)
      p.stalls = wants ? stallsFor(p) : []
    }
    return a
  }
  function draw(night) {
    for (const mesh of boards.values()) mesh.count = 0
    posts.count = stalls.count = tarps.count = 0
    for (const p of near) {
      const a = p.at
      if (p.kind !== 'rank') {
        const mesh = boards.get(p.kind)
        if (mesh.count < CAP.sign) {
          const y = ground(a.sx, a.sz)
          q.setFromAxisAngle(up, PI - a.face) // local +z, the board's face, toward the road
          m4.compose(v.set(a.sx, y + a.top, a.sz), q, s.set(1, 1, 1))
          mesh.geometry.attributes.aPower.array[mesh.count] = SHINE[p.power]
          mesh.setMatrixAt(mesh.count++, m4)
          if (a.mount === 'post' && posts.count + 2 <= CAP.post) {
            for (const side of [-1, 1]) {
              const px = a.sx + cos(a.face) * side * 1.05, pz = a.sz + sin(a.face) * side * 1.05
              m4.compose(v.set(px, y + (a.top + 0.35) / 2, pz), q.identity(), s.set(1, a.top + 0.35, 1))
              posts.setMatrixAt(posts.count++, m4)
            }
          }
        }
      }
      for (const st of p.stalls ?? []) {
        if (stalls.count >= CAP.stall) break
        q.setFromAxisAngle(up, PI - st.h)
        m4.compose(v.set(st.x, ground(st.x, st.z), st.z), q, s.set(1, 1, 1))
        tarps.setColorAt(tarps.count, colour.setHex(st.tarp))
        stalls.setMatrixAt(stalls.count++, m4)
        tarps.setMatrixAt(tarps.count++, m4)
      }
    }
    for (const mesh of [...boards.values(), posts, stalls, tarps]) mesh.instanceMatrix.needsUpdate = true
    tarps.instanceColor.needsUpdate = true
    for (const [k, mesh] of boards) { mesh.material.emissiveIntensity = night * LOOK[k].glow; mesh.geometry.attributes.aPower.needsUpdate = true }
  }
  // Who is there now. Keys are stable while nothing changes, so walkers.hold keeps the same people.
  function people(car, night, rain) {
    const out = []
    const shift = floor(clock / 150) // a fresh drunk now and then
    for (const p of near) {
      const a = p.at
      if (hypot(a.wx - car.x, a.wz - car.z) > PEOPLE || p.power === 'shut') continue
      const r = hash(p.i, 11), dark = night > 0.5
      // Traders keep the day; most pack up after dark and in rain.
      if (!dark && rain < 0.5) for (const [k, st] of (p.stalls ?? []).entries()) {
        if (hash(p.i, k + 20) < 0.8) out.push({ key: `v${p.i}.${k}`, kind: 'vendor', x: st.x + a.nx * 0.75, z: st.z + a.nz * 0.75, h: st.h, n: 1 })
      }
      const drinks = p.kind === 'tavern' || p.kind === 'pub' || p.kind === 'club' || p.kind === 'liquor'
      const busy = drinks ? (dark ? 1 : p.kind === 'club' ? 0 : 0.35) : p.kind === 'cannabis' ? 0.4 : p.kind === 'spaza' ? (dark ? 0.2 : 0.5) : 0
      if (r < busy && rain < 0.7) {
        const n = 2 + floor(hash(p.i, 13) * (dark && drinks ? 3 : 2))
        const along = (hash(p.i, 17) - 0.5) * 4
        out.push({ key: `g${p.i}.${dark ? 1 : 0}`, kind: 'group', n, drunk: drinks ? (dark ? 0.6 : 0.2) : 0,
          x: a.wx + cos(a.road) * along, z: a.wz + sin(a.road) * along })
      }
      if (dark && (p.kind === 'tavern' || p.kind === 'pub' || p.kind === 'club') && hash(p.i, shift) < 0.45)
        out.push({ key: `d${p.i}.${shift}`, kind: 'drunk', n: 1, x: a.wx, z: a.wz })
    }
    return out
  }

  return {
    group,
    get sites() { return near },
    update(dt, car, { night = 0, rain = 0, power = null } = {}) {
      clock += dt || 0
      if ((wait -= dt || 0) > 0) return spots
      wait = 0.5
      near = []
      for (const p of all) {
        if (Math.abs(p.x - car.x) > REACH || Math.abs(p.z - car.z) > REACH) continue
        if (hypot(p.x - car.x, p.z - car.z) > REACH) continue
        if (!sited(p)) continue
        p.power = power ? power(p.kind, p.x, p.z) : 'mains'
        near.push(p)
      }
      draw(night)
      spots = people(car, night, rain)
      return spots
    },
    near(x, z, reach = 40) {
      let best = null
      for (const p of near) {
        const d = hypot(p.at.wx - x, p.at.wz - z)
        if (d < reach && (!best || d < best.d)) best = { kind: p.kind, x: p.at.wx, z: p.at.wz, d, power: p.power }
      }
      return best
    },
    nearbyCount(x, z, reach = 80, kind = null) {
      let n = 0
      for (const p of near) {
        if (kind && p.kind !== kind) continue
        if (hypot(p.at.wx - x, p.at.wz - z) <= reach) n++
      }
      return n
    },
    dispose() {
      scene.remove(group)
      for (const mesh of [...boards.values(), posts, stalls, tarps]) {
        mesh.geometry.dispose()
        mesh.material.map?.dispose()
        mesh.material.dispose()
        mesh.dispose()
      }
    },
  }
}
