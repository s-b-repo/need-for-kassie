// Blood marks: an opt-in, 'strong'-rating-only flag for knock-downs. Marks on the road and nothing else:
// a pool where the person comes to rest, a splat or two between, and the tyres' smears through it, all of
// which dry darker and fade; and, after a fast hit, a few flecks on the windscreen that fade in seconds.
// No gore, no bodies, no sound; nothing here changes a score, a fine, heat or the hustle.
//
// Off unless localStorage 'kassie-blood' is 'on' AND the voice rating is 'strong' (the option, or the
// 'kassie-voice-rating' key; unset counts as the shipped 'strong'). The flag is read on every hit, so a
// settings toggle takes effect at once.
//
//   const blood = createBloodFx({ THREE, scene, ground, storage: localStorage, rating, overlay })
//     ground(x, z)  the ground height, used when a hit gives no y
//     rating        optional: the voice rating string, or a function returning it
//     overlay       optional: an element (the HUD root) for the windscreen flecks; without it, none
//   blood.hit({ x, z, y, speed, heading, track })  a knock-down at (x, z); speed m/s; heading radians,
//                 0 north (−z), clockwise; track: the car's track width (m), which sets the tyre's width.
//                 Returns the marks laid ([] if off).
//   blood.update(dt)   ages the marks and the flecks
//   blood.clear()      wipes everything (a new run)
//   blood.dispose()
//   bloodOn(storage, rating)   whether the flag is on
//   marksFor({ speed, heading, track }, rng)   the marks one hit lays, as plain numbers (tests, tools)
export const FLAG = 'kassie-blood'
export const CAPACITY = 48, LIFE = 120, DRY = 40, FLECK = 2.5 // marks, s to fade, s to dry, s the flecks last

export function bloodOn(storage, rating) {
  let flag = null, said = null
  try { flag = storage?.getItem(FLAG) ?? null } catch {}
  try { said = storage?.getItem('kassie-voice-rating') ?? null } catch {}
  const r = (typeof rating === 'function' ? rating() : rating) ?? said ?? 'strong'
  return flag === 'on' && r === 'strong'
}

const KIND = { pool: 0, splat: 1, smear: 2 }

// The marks of one hit, relative to the impact point, in metres: { kind, along, side, length, width, seed }.
// along runs the way the car was going. A faster hit carries the person further and smears longer, within
// limits: the pool is at most 0.8 m across.
export function marksFor({ speed = 8, track = 1.5 } = {}, rng = Math.random) {
  const v = Math.max(0, Math.min(40, Number(speed) || 0))
  const rest = Math.min(14, 1.2 + v * 0.45)
  const marks = []
  const pool = 0.9 + Math.min(0.7, v * 0.03) + rng() * 0.15
  marks.push({ kind: 'pool', along: rest, side: (rng() - 0.5) * 0.8, length: pool, width: pool * (0.75 + rng() * 0.2), seed: rng() * 100 })
  const splats = v > 6 ? 1 + (v > 14 ? 1 : 0) : 0
  for (let i = 0; i < splats; i++) {
    const s = 0.7 + rng() * 0.5
    marks.push({ kind: 'splat', along: rest * (0.3 + 0.35 * i) + rng() * 0.5, side: (rng() - 0.5) * 1.2, length: s * 1.4, width: s, seed: rng() * 100 })
  }
  // A tyre runs through the pool and carries a streak out of it, fading over a few metres.
  if (v > 3) marks.push({ kind: 'smear', along: rest + pool * 0.3, side: marks[0].side, length: Math.min(9, 2 + v * 0.3), width: Math.min(0.32, 0.14 + track * 0.1), seed: rng() * 100 })
  return marks
}

const VERT = /* glsl */ `
attribute vec4 aMark;
varying vec2 vUv;
varying vec4 vMark;
#include <fog_pars_vertex>
void main() {
  vUv = uv;
  vMark = aMark;
  vec4 mvPosition = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}
`
const FRAG = /* glsl */ `
varying vec2 vUv;
varying vec4 vMark;
#include <fog_pars_fragment>
float hash(float n) { return fract(sin(n) * 43758.5453); }
void main() {
  vec2 p = vUv * 2.0 - 1.0;
  float kind = vMark.x, seed = vMark.y, life = vMark.z, dry = vMark.w;
  float ang = atan(p.y, p.x), a = 0.0;
  if (kind < 0.5) {
    // A pool: round but never a circle, thicker (darker) in the middle.
    float r = 0.8 + 0.07 * sin(ang * 3.0 + seed * 6.0) + 0.05 * sin(ang * 7.0 + seed * 13.0);
    a = smoothstep(r, r - 0.07, length(p)) * (0.8 + 0.2 * smoothstep(r, 0.0, length(p)));
  } else if (kind < 1.5) {
    // A splat: a small blob and drops thrown ahead of it.
    float r = 0.38 + 0.06 * sin(ang * 5.0 + seed * 9.0);
    a = smoothstep(r, r - 0.05, length(p - vec2(0.0, -0.4)));
    for (int i = 0; i < 7; i++) {
      float f = float(i);
      vec2 c = vec2(hash(seed + f) * 1.3 - 0.65, hash(seed * 1.7 + f) * 1.0 - 0.1);
      float rr = 0.04 + 0.08 * hash(seed * 2.3 + f);
      a = max(a, smoothstep(rr, rr - 0.03, length(p - c)));
    }
  } else {
    // A tyre's smear: a tread, heavy where it leaves the pool (p.y = -1), gone by the far end.
    float streak = smoothstep(0.85, 0.55, abs(p.x));
    float tread = 0.6 + 0.4 * step(0.45, fract(p.y * 10.0 + seed));
    a = streak * tread * smoothstep(1.0, -0.6, p.y) * smoothstep(-1.0, -0.92, p.y) * (0.55 + 0.45 * hash(floor(p.y * 6.0) + seed));
  }
  // Fresh blood on tar is a dark red; dried, nearly brown-black.
  vec3 col = mix(vec3(0.26, 0.018, 0.02), vec3(0.11, 0.035, 0.025), dry);
  gl_FragColor = vec4(col, a * life * 0.88);
  #include <fog_fragment>
}
`

export function createBloodFx({ THREE, scene, ground = () => 0, storage = globalThis.localStorage, rating = null, overlay = null, capacity = CAPACITY, rng = Math.random } = {}) {
  const geometry = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2)
  const mark = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4)
  mark.setUsage(THREE.DynamicDrawUsage)
  geometry.setAttribute('aMark', mark)
  const material = new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG, fog: true, transparent: true, depthWrite: false,
    polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4,
    uniforms: THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
  })
  const mesh = new THREE.InstancedMesh(geometry, material, capacity)
  mesh.name = 'blood-marks'
  mesh.count = 0
  mesh.frustumCulled = false // the marks are spread over the city
  mesh.renderOrder = 1
  scene?.add(mesh)
  // Each slot: { age } or null. New marks take the oldest slot once all are used.
  const slots = new Array(capacity).fill(null)
  let next = 0, used = 0
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), at = new THREE.Vector3(), size = new THREE.Vector3()

  // The windscreen: a few dark flecks, as CSS spots, faded out in seconds.
  let fleck = 0, spots = null
  const lay = (amount) => {
    if (!overlay) return
    if (!spots) {
      spots = overlay.ownerDocument?.createElement('div') ?? document.createElement('div')
      spots.className = 'blood-flecks'
      Object.assign(spots.style, { position: 'fixed', inset: '0', pointerEvents: 'none', opacity: '0', zIndex: '3' })
      overlay.append(spots)
    }
    const dots = []
    for (let i = 0; i < 4 + Math.floor(amount * 5); i++) {
      const x = 15 + rng() * 70, y = 6 + rng() * 40, r = 3 + rng() * 9
      dots.push(`radial-gradient(circle at ${x.toFixed(1)}% ${y.toFixed(1)}%, rgba(92,8,10,0.9) 0 ${r.toFixed(1)}px, rgba(92,8,10,0) ${(r + 2.5).toFixed(1)}px)`)
    }
    spots.style.background = dots.join(', ')
  }

  function hit({ x, z, y, speed = 8, heading = 0, track = 1.5 } = {}) {
    if (!Number.isFinite(x) || !Number.isFinite(z) || !bloodOn(storage, rating)) return []
    const dir = [Math.sin(heading), -Math.cos(heading)], right = [Math.cos(heading), Math.sin(heading)]
    const laid = marksFor({ speed, track }, rng)
    for (const m of laid) {
      const cx = x + dir[0] * m.along + right[0] * m.side, cz = z + dir[1] * m.along + right[1] * m.side
      // A smear starts at the pool and runs on ahead: its middle is half its length further on.
      const mx = m.kind === 'smear' ? cx + dir[0] * m.length / 2 : cx, mz = m.kind === 'smear' ? cz + dir[1] * m.length / 2 : cz
      const gy = (Number.isFinite(y) ? y : ground(mx, mz)) + 0.03
      const yaw = m.kind === 'smear' ? -heading : -heading + (m.seed % 6.283)
      m4.compose(at.set(mx, gy, mz), q.setFromAxisAngle(up, yaw), size.set(m.width, 1, m.length))
      const i = next
      mesh.setMatrixAt(i, m4)
      mark.setXYZW(i, KIND[m.kind], m.seed, 1, 0)
      slots[i] = { age: 0 }
      next = (next + 1) % capacity
      used = Math.min(capacity, used + 1)
      Object.assign(m, { x: mx, z: mz, y: gy })
    }
    mesh.count = used
    mesh.instanceMatrix.needsUpdate = true
    mark.needsUpdate = true
    if (speed > 8 && overlay) {
      lay(Math.min(1, (speed - 8) / 12))
      fleck = FLECK
    }
    return laid
  }

  function update(dt = 0) {
    const step = Math.max(0, Number(dt) || 0)
    let changed = false
    for (let i = 0; i < used; i++) {
      const s = slots[i]
      if (!s || s.age >= LIFE) continue
      s.age = Math.min(LIFE, s.age + step)
      // Full strength for most of its life, then a slow fade; drying darkens it meanwhile.
      const life = Math.min(1, (LIFE - s.age) / (LIFE * 0.35))
      mark.setZ(i, life)
      mark.setW(i, Math.min(1, s.age / DRY))
      changed = true
    }
    if (changed) mark.needsUpdate = true
    if (spots) {
      fleck = Math.max(0, fleck - step)
      spots.style.opacity = (0.75 * Math.min(1, fleck / (FLECK * 0.6))).toFixed(3)
    }
  }

  function clear() {
    slots.fill(null)
    next = used = 0
    mesh.count = 0
    fleck = 0
    if (spots) spots.style.opacity = '0'
  }

  return {
    mesh,
    hit,
    update,
    clear,
    get count() { return used },
    get fleck() { return fleck },
    life: (i) => mark.getZ(i),
    dispose() {
      scene?.remove(mesh)
      geometry.dispose()
      material.dispose()
      mesh.dispose?.()
      spots?.remove()
    },
  }
}
