// The drift strips and flat-out strips, drawn: dev-tools' public/zones.js keeps the score; this marks
// the way. Each strip has a start and a finish gate: two pillars of light at the kerbs, a banner of
// light over the road with the strip's name and par, and a chequered line painted across it. While a
// run is on, chevrons light the route ahead of the car. Nothing here is solid: they are markers, like
// the rings over the drops, so they never stand in a car's way or on a pavement's furniture.
// Drift strips are magenta, flat-out strips cyan.
//
//   const marks = createZoneMarks({ scene, zones: zonesJson.zones })
//   marks.update(dt, { state: zones.state, city, time, night })   city: for widths and road heights
//   marks.shown       ids of the gates drawn now (tests)
//   marks.dispose()
import * as THREE from './three.module.min.js'

const { min, max, hypot, atan2, floor, PI } = Math
export const COLOURS = { drift: [1.0, 0.25, 0.66], speed: [0.22, 0.84, 1.0] }
export const TITLES = { drift: 'DRIFT STRIP', speed: 'FLAT-OUT STRIP' }
export const SPACING = 18 // m between chevrons
const BANNER_LOW = 5.6, BANNER_HIGH = 6.8 // m: clear of any lorry

// Where a gate stands: the point and direction of the path at its start or its end.
export function gateAt(path, end = false) {
  const n = path.length / 2
  const [i, j] = end ? [n - 1, max(0, n - 3)] : [0, min(n - 1, 2)]
  const x = path[2 * i], z = path[2 * i + 1]
  let fx = path[2 * j] - x, fz = path[2 * j + 1] - z
  if (end) { fx = -fx; fz = -fz }
  const l = hypot(fx, fz) || 1
  return { x, z, fx: fx / l, fz: fz / l, h: atan2(fx / l, -fz / l) }
}
// Points every `step` metres along the path: [{ x, z, s, fx, fz }].
export function along(path, step = SPACING, from = step) {
  const out = []
  let s = 0, next = from
  for (let i = 0; i + 3 < path.length; i += 2) {
    const ax = path[i], az = path[i + 1], dx = path[i + 2] - ax, dz = path[i + 3] - az, l = hypot(dx, dz)
    while (l > 0 && next <= s + l) {
      const t = (next - s) / l
      out.push({ x: ax + dx * t, z: az + dz * t, s: next, fx: dx / l, fz: dz / l })
      next += step
    }
    s += l
  }
  return out
}

const tag = (kind) => `vec3(${COLOURS[kind].map((v) => v.toFixed(3)).join(', ')})`
function pillarMaterial(kind, fade) {
  return new THREE.ShaderMaterial({
    uniforms: { uTime: fade.time, uFade: fade.value },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uTime; uniform float uFade; varying vec2 vU;
      void main(){
        float y = vU.y;
        float core = pow(1.0 - abs(vU.x - 0.5) * 2.0, 2.0);
        float bands = 0.6 + 0.4 * smoothstep(0.3, 1.0, sin(y * 40.0 - uTime * 6.0));
        float a = core * (1.0 - y) * bands * uFade;
        gl_FragColor = vec4(${tag(kind)} * a * 1.8, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
  })
}
function bannerMaterial(map, kind, fade) {
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uTime: fade.time, uFade: fade.value },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform sampler2D uMap; uniform float uTime; uniform float uFade; varying vec2 vU;
      void main(){
        vec4 t = texture2D(uMap, vU);
        float scan = 0.82 + 0.18 * sin(vU.y * 140.0 + uTime * 9.0);
        float frame = smoothstep(0.04, 0.0, min(min(vU.x, 1.0 - vU.x) * 8.0, min(vU.y, 1.0 - vU.y)));
        vec3 c = ${tag(kind)};
        vec3 col = c * (0.22 + frame * 1.4) + t.rgb * 1.5;
        float a = (0.28 + frame * 0.7 + t.a * 0.9) * scan * uFade;
        gl_FragColor = vec4(col * a, a);
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  })
}
function lineMaterial(kind, fade) {
  return new THREE.ShaderMaterial({
    uniforms: { uFade: fade.value, uTime: fade.time },
    vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float uFade; uniform float uTime; varying vec2 vP;
      void main(){
        // Chequers 0.8 m, three rows.
        float q = mod(floor(vP.x / 0.8) + floor(vP.y / 0.8), 2.0);
        vec3 c = mix(vec3(0.06), vec3(0.95), q);
        vec3 glow = ${tag(kind)} * (0.25 + 0.2 * sin(uTime * 4.0));
        gl_FragColor = vec4(c + glow, 0.92 * uFade);
      }`,
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
  })
}
function bannerTexture(zone, end) {
  if (typeof document === 'undefined') return null
  const c = document.createElement('canvas')
  c.width = 1024
  c.height = 128
  const g = c.getContext('2d')
  if (!g) return null
  const unit = zone.kind === 'drift' ? ' pts' : ' km/h'
  const top = end ? 'FINISH' : TITLES[zone.kind] ?? 'STRIP'
  const sub = (zone.road || zone.name || '').toUpperCase()
  const par = end ? '' : (zone.par ?? []).map((p, k) => '★'.repeat(k + 1) + ' ' + p).join('    ') + (zone.par?.length ? unit : '')
  const fit = (t, x, y, w, size, weight) => {
    g.font = weight + ' ' + size + 'px Barlow, "Arial Narrow", Arial, sans-serif'
    const k = min(1, w / max(1, g.measureText(t).width))
    g.save()
    g.translate(x, y)
    g.scale(k, 1)
    g.fillText(t, 0, 0)
    g.restore()
  }
  g.fillStyle = '#ffffff'
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  fit(top + (sub ? '  ·  ' + sub : ''), 512, par ? 46 : 64, 960, par ? 58 : 72, 'italic 800')
  if (par) fit(par, 512, 100, 900, 30, '600')
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function createZoneMarks({ scene = null, zones = [], low = false } = {}) {
  const list = Array.isArray(zones) ? zones : zones?.zones ?? []
  const byId = new Map(list.map((z) => [z.id, z]))
  const group = new THREE.Group()
  group.name = 'zone-marks'
  if (scene) scene.add(group)
  const gates = new Map() // id + ':start' | ':end' -> { group, fade, owned, x, z, y }
  const time = { value: 0 }
  const shown = new Set()
  // Road height and width at a point: the street the path runs on.
  const road = (city, x, z) => {
    const r = city?.nearestRoad?.(x, z, 14)
    return { y: r ? r.y : city?.terrain?.height(x, z) ?? 0, width: r ? min(30, max(6, r.e.width)) : 10 }
  }
  function gate(zone, end, city) {
    const key = zone.id + (end ? ':end' : ':start')
    let g = gates.get(key)
    if (g) return g
    const at = gateAt(zone.path, end), { y, width } = road(city, at.x, at.z), half = width / 2 + 0.8
    const fade = { value: { value: 0 }, time }
    const owned = []
    const root = new THREE.Group()
    root.position.set(at.x, y, at.z)
    root.rotation.y = -at.h
    root.name = 'zone-gate-' + key
    const pillarGeo = new THREE.CylinderGeometry(0.45, 0.6, BANNER_HIGH + 0.6, 16, 1, true).translate(0, (BANNER_HIGH + 0.6) / 2, 0)
    const pm = pillarMaterial(zone.kind, fade)
    owned.push(pillarGeo, pm)
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(pillarGeo, pm)
      p.position.x = s * half
      p.renderOrder = 3
      root.add(p)
    }
    const map = bannerTexture(zone, end)
    if (map) {
      const geo = new THREE.PlaneGeometry(2 * half, BANNER_HIGH - BANNER_LOW)
      const bm = bannerMaterial(map, zone.kind, fade)
      owned.push(geo, bm, map)
      // Two faces, each reading the right way round for its side.
      for (const s of [0, PI]) {
        const b = new THREE.Mesh(geo, bm)
        b.position.y = (BANNER_LOW + BANNER_HIGH) / 2
        b.rotation.y = s
        b.renderOrder = 3
        root.add(b)
      }
    }
    const lineGeo = new THREE.PlaneGeometry(2 * half - 1.6, 2.4).rotateX(-PI / 2).translate(0, 0.04, 0)
    const lm = lineMaterial(zone.kind, fade)
    owned.push(lineGeo, lm)
    const line = new THREE.Mesh(lineGeo, lm)
    line.renderOrder = 1
    root.add(line)
    root.visible = false
    group.add(root)
    g = { key, root, fade: fade.value, owned, x: at.x, z: at.z }
    gates.set(key, g)
    return g
  }
  // The chevrons for the run in progress.
  let chev = null, chevFor = null
  const progress = { value: 0 }, chevFade = { value: 0 }
  function chevrons(zone, city) {
    if (chevFor === zone.id) return
    chevFor = zone.id
    if (chev) { group.remove(chev); chev.geometry.dispose(); chev.material.dispose(); chev = null }
    const pts = along(zone.path)
    if (!pts.length) return
    const geo = new THREE.PlaneGeometry(4.2, 4.0).rotateX(-PI / 2)
    const s = new THREE.InstancedBufferAttribute(new Float32Array(pts.length), 1)
    geo.setAttribute('aS', s)
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: time, uProgress: progress, uFade: chevFade },
      vertexShader: `attribute float aS; varying vec2 vU; varying float vS;
        void main(){ vU = uv; vS = aS; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float uTime; uniform float uProgress; uniform float uFade; varying vec2 vU; varying float vS;
        void main(){
          // A chevron pointing up the uv (along the way): two strokes meeting at the tip.
          vec2 p = vU - vec2(0.5, 0.0);
          float d = abs(p.y - (0.7 - abs(p.x) * 1.1));
          float stroke = smoothstep(0.16, 0.09, d) * step(abs(p.x), 0.48);
          float ahead = vS - uProgress;
          float show = smoothstep(-4.0, 6.0, ahead) * (1.0 - smoothstep(160.0, 260.0, ahead));
          float run = 0.45 + 0.55 * smoothstep(0.6, 1.0, sin(vS * 0.12 - uTime * 7.0));
          float a = stroke * show * run * uFade;
          gl_FragColor = vec4(${tag(byId.get(zone.id)?.kind ?? 'speed')} * a * 2.4, a);
        }`,
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4,
    })
    chev = new THREE.InstancedMesh(geo, mat, pts.length)
    const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), P = new THREE.Vector3()
    pts.forEach((p, i) => {
      const { y } = road(city, p.x, p.z)
      // The plane's uv runs up −z: turn it to face the way.
      Q.setFromAxisAngle(Y, -atan2(p.fx, -p.fz))
      M.compose(P.set(p.x, y + 0.05, p.z), Q, new THREE.Vector3(1, 1, 1))
      chev.setMatrixAt(i, M)
      s.setX(i, p.s)
    })
    chev.frustumCulled = false
    chev.renderOrder = 2
    group.add(chev)
  }
  function update(dt, { state = null, city = null, time: t = 0 } = {}) {
    dt = min(0.1, max(0, dt || 0))
    time.value = t
    const want = new Map() // key -> target fade
    const active = state?.active ? byId.get(state.active.id) : null
    if (active) {
      want.set(active.id + ':end', 1)
      // The start gate stays up a moment behind the car.
      want.set(active.id + ':start', (state.active.progress ?? 0) * (active.metres ?? 1) < 60 ? 1 : 0)
      chevrons(active, city)
      progress.value = (state.active.progress ?? 0) * (active.metres ?? 0)
    } else
      for (const n of state?.near ?? []) {
        const z = byId.get(n.id)
        if (z) want.set(z.id + ':start', 1)
      }
    chevFade.value += ((active ? 1 : 0) - chevFade.value) * min(1, dt * 3)
    if (chev) chev.visible = chevFade.value > 0.01
    for (const [key] of want) {
      const [id, which] = key.split(':')
      const z = byId.get(id)
      if (z && !gates.has(key)) gate(z, which === 'end', city)
    }
    shown.clear()
    for (const [key, g] of gates) {
      const target = want.get(key) ?? 0
      g.fade.value += (target - g.fade.value) * min(1, dt * 3)
      g.root.visible = g.fade.value > 0.01
      if (g.root.visible) shown.add(key)
      // Gates long out of use give their memory back.
      if (!g.root.visible && !want.has(key)) {
        g.idle = (g.idle ?? 0) + dt
        if (g.idle > 30) { group.remove(g.root); for (const o of g.owned) o.dispose?.(); gates.delete(key) }
      } else g.idle = 0
    }
  }
  return {
    group, update, shown,
    dispose() {
      for (const g of gates.values()) for (const o of g.owned) o.dispose?.()
      if (chev) { chev.geometry.dispose(); chev.material.dispose() }
      gates.clear()
      group.removeFromParent()
    },
  }
}
