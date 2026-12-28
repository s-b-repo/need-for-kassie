// The few things of the KSS side that are not cars or people: the light on his dash, the rolls of cable that come off a
// bakkie, the roller door of a yard. Each is made once, before the drive, and only shown when it is wanted.
//   props.light(on, now)              the blue light on the roof of his car, and on the road round it
//   props.rolls.load(c, n)            so many of them on the back of a car
//   props.rolls.throw(c)              one of those comes off            .frame(dt, hit(roll))   they bounce, lie and are hit
//   props.door.put(x, z, h) .set(open)   the yard's front at a kerb, and how far its door is up, 0 to 1
//   props.nothing()                   a mesh of nothing, for something solid that is drawn by somebody else
//   props.away()                      everything but the light goes     props.dispose()
import * as THREE from './three.module.min.js'

const { sin, cos, hypot, abs, min, max, PI } = Math
const ROLLS = 18

// One double flash, then the dark, as the lights on the KSS cars do.
export const flashing = (now) => { const t = now % 0.86; return t < 0.13 || (t > 0.22 && t < 0.35) }

function paper(w, h, draw) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  draw(c.getContext('2d'))
  const t = new THREE.CanvasTexture(c)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 4
  return t
}

export function createKssProps(h) {
  const { scene, car } = h, owned = []
  const keep = (x) => (owned.push(x), x)

  // ---- the dash light ---------------------------------------------------------------------------------------------
  const glass = keep(new THREE.MeshStandardMaterial({ color: 0x0b2a78, emissive: 0x2f7bff, emissiveIntensity: 0.4, roughness: 0.25 }))
  const lamp = new THREE.Mesh(keep(new THREE.CylinderGeometry(0.075, 0.1, 0.13, 12)), glass)
  lamp.visible = false
  const pool = new THREE.Mesh(keep(new THREE.PlaneGeometry(13, 13).rotateX(-PI / 2)), keep(new THREE.MeshBasicMaterial({
    map: keep(paper(64, 64, (g) => {
      const r = g.createRadialGradient(32, 32, 0, 32, 32, 32)
      r.addColorStop(0, '#fff')
      r.addColorStop(0.35, '#888')
      r.addColorStop(1, '#000')
      g.fillStyle = r
      g.fillRect(0, 0, 64, 64)
    })), color: 0x2f7bff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
  })))
  pool.visible = false
  scene.add(lamp, pool)
  function light(on, now) {
    lamp.visible = pool.visible = on
    if (!on) return
    const flash = flashing(now)
    if (lamp.parent !== h.mesh) h.mesh.add(lamp)
    lamp.position.set(-0.34, h.body.height + 0.02, -0.25)
    glass.emissiveIntensity = flash ? 7 : 0.5
    pool.material.opacity = flash ? 0.14 + 0.5 * h.night : 0
    pool.position.set(car.x, car.y + 0.09, car.z)
  }

  // ---- cable off the back of a bakkie -------------------------------------------------------------------------------
  const rolls = [], field = new THREE.InstancedMesh(keep(new THREE.TorusGeometry(0.4, 0.17, 8, 18)), keep(new THREE.MeshStandardMaterial({ color: 0xb4602c, roughness: 0.42, metalness: 0.55 })), ROLLS)
  field.frustumCulled = false
  field.castShadow = true
  field.visible = false
  field.count = 0
  scene.add(field)
  const spot = new THREE.Object3D(), bed = { c: null, n: 0 }
  const put = (i, x, y, z) => { spot.position.set(x, y, z); spot.updateMatrix(); field.setMatrixAt(i, spot.matrix) }
  const cable = {
    get left() { return bed.n },
    load(c, n) { bed.c = c; bed.n = min(6, n) },
    throw(c, back = c.hl ?? 2.4) {
      if (!bed.n) return
      bed.n--
      if (rolls.length >= ROLLS - 6) rolls.shift()
      const side = (h.random() - 0.5) * 2, v = c.speed * 0.45
      rolls.push({
        x: c.x - sin(c.h) * (back + 0.4) + cos(c.h) * side * 0.5, y: (c.y ?? 0) + 1.2, z: c.z + cos(c.h) * (back + 0.4) + sin(c.h) * side * 0.5,
        vx: sin(c.h) * v + cos(c.h) * side * 2.6, vy: 2.2, vz: -cos(c.h) * v + sin(c.h) * side * 2.6, h: c.h + side, turn: 0, flat: 0, t: 0, hit: false,
      })
    },
    frame(dt, hit) {
      field.count = 0
      field.visible = rolls.length + bed.n > 0
      if (!field.visible) return
      for (let i = rolls.length - 1; i >= 0; i--) {
        const r = rolls[i], ground = h.ground(r.x, r.z)
        r.t += dt
        r.vy -= 16 * dt
        r.x += r.vx * dt; r.y += r.vy * dt; r.z += r.vz * dt
        if (r.y < ground + 0.45 && r.vy < 0) { r.y = ground + 0.45; r.vy *= abs(r.vy) > 1.5 ? -0.38 : 0 }
        const v = hypot(r.vx, r.vz), drag = max(0, 1 - 0.55 * dt)
        r.vx *= drag; r.vz *= drag
        r.turn += (v * dt) / 0.45
        // It rolls until it is slow, and then it falls over.
        r.flat = v < 2.2 && r.y < ground + 0.5 ? min(1, r.flat + dt * 1.6) : r.flat
        if (!r.hit && abs(r.y - car.y) < 1.4 && hypot(r.x - car.x, r.z - car.z) < 4) {
          const dx = r.x - car.x, dz = r.z - car.z, on = dx * sin(car.h) - dz * cos(car.h), off = dx * cos(car.h) + dz * sin(car.h)
          if (abs(on) < car.hl + 0.4 && abs(off) < car.hw + 0.35 && car.speed > 4) {
            r.hit = true
            r.flat = 0
            r.vx = car.vx * 0.9 + cos(car.h) * (off > 0 ? 5 : -5); r.vz = car.vz * 0.9 + sin(car.h) * (off > 0 ? 5 : -5); r.vy = 4.5
            hit(r)
          }
        }
        if (r.t > 26 || hypot(r.x - car.x, r.z - car.z) > 260) rolls.splice(i, 1)
      }
      // Two stacks of three behind the cab, lying flat; the top ones go first.
      let i = 0
      spot.rotation.set(PI / 2, 0, 0)
      for (; i < bed.n; i++) { const c = bed.c, back = i % 2 ? 1.95 : 0.95; put(i, c.x - sin(c.h) * back, c.y + 0.98 + 0.3 * (i >> 1), c.z + cos(c.h) * back) }
      for (const r of rolls) {
        // Upright along its way while it rolls, and flat on the road when it has fallen over.
        if (r.flat) spot.rotation.set((PI / 2) * r.flat, -r.h, 0, 'YXZ')
        else spot.rotation.set(-r.turn, -r.h + PI / 2, 0, 'YXZ')
        put(i++, r.x, r.y - 0.28 * r.flat, r.z)
      }
      field.count = i
      field.instanceMatrix.needsUpdate = true
    },
    clear() { rolls.length = bed.n = 0; bed.c = null; field.visible = false; field.count = 0 },
  }

  // ---- the roller door ------------------------------------------------------------------------------------------------
  // The front of a yard: a wall with a gap, and in the gap a door that comes down. It stands across the kerb's side.
  const wall = keep(new THREE.MeshStandardMaterial({ roughness: 0.92, map: keep(paper(512, 128, (g) => {
    g.fillStyle = '#8d8474'; g.fillRect(0, 0, 512, 128)
    for (let y = 0; y < 128; y += 16) for (let x = (y / 16) % 2 ? -16 : 0; x < 512; x += 32) { g.fillStyle = ['#94897a', '#877d6e', '#9a907f', '#8f8475'][((x * 7 + y * 13) >> 4) & 3]; g.fillRect(x + 1, y + 1, 30, 14) }
  })) }))
  const board = keep(new THREE.MeshStandardMaterial({ roughness: 0.7, map: keep(paper(512, 96, (g) => {
    g.fillStyle = '#d9b23a'; g.fillRect(0, 0, 512, 96)
    g.fillStyle = '#1a1c22'; g.fillRect(0, 86, 512, 10)
    g.font = 'italic 900 58px Barlow, sans-serif'
    g.textAlign = 'center'
    g.fillText('DOC’S PANELS & SPRAY', 256, 66, 490)
  })) }))
  const slats = keep(new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.35, map: keep(paper(64, 256, (g) => {
    for (let y = 0; y < 256; y += 16) { const s = g.createLinearGradient(0, y, 0, y + 16); s.addColorStop(0, '#c9ccd0'); s.addColorStop(0.55, '#8c9196'); s.addColorStop(1, '#4b4f55'); g.fillStyle = s; g.fillRect(0, y, 64, 16) }
  })) }))
  const box = (w, t, d, m, x, y, z) => { const o = new THREE.Mesh(keep(new THREE.BoxGeometry(w, t, d)), m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; return o }
  const yard = new THREE.Group(), shutter = box(5.6, 3.6, 0.09, slats, 0, 1.8, 0)
  yard.add(box(3.4, 4.6, 0.32, wall, -4.5, 2.3, 0), box(3.4, 4.6, 0.32, wall, 4.5, 2.3, 0), box(5.6, 1, 0.32, wall, 0, 4.1, 0), box(6.4, 1.1, 0.08, board, 0, 4.45, 0.24), shutter)
  yard.visible = false
  scene.add(yard)
  const door = {
    put(x, z, heading) {
      yard.position.set(x, h.city.surface(x, z, h.ground(x, z) + 1).y, z)
      yard.rotation.y = -heading
      yard.visible = true
      door.set(1)
    },
    // The door hangs from the top of the gap: only its lower edge moves.
    set(open) { const s = max(0.06, 1 - open); shutter.scale.y = s; shutter.position.y = 3.6 - 1.8 * s },
    get shown() { return yard.visible },
  }

  // Their shaders with the rest, not on the first job.
  for (const o of [lamp, pool, field, yard]) { const was = o.visible; o.visible = true; try { h.renderer.compile?.(o, h.camera, scene) } catch {} ; o.visible = was }

  return {
    light, rolls: cable, door, nothing: () => new THREE.Group(),
    away() { cable.clear(); yard.visible = false },
    dispose() {
      lamp.removeFromParent()
      scene.remove(pool, field, yard)
      field.dispose()
      for (const o of owned) o.dispose()
    },
  }
}
