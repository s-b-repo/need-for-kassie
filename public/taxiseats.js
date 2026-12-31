// The people in the seats, as they are seen through the windows of the player's own taxi: the bench at the back fills
// first, they lean out of the corners and nod when he brakes. Somebody sits at the wheel for as long as anybody sits
// behind him. Bodies, heads and hair are one drawn piece each, made once, for eighteen people and the driver.
//
//   const seats = createSeats(h)
//   seats.frame(dt, riders)      riders: who is in the taxi now (taxi.js createTrip), or an empty list
//   seats.dispose()
//   placesIn(cabin)              where they sit, in the order the seats are taken: [across, forwards] in metres
import * as THREE from './three.module.min.js'
import { MOST } from './taxi.js'

const { floor, max, min, sin, PI } = Math
const clamp = (x, a, b) => max(a, min(b, x))
const wrap = (a) => a - 2 * PI * Math.round(a / (2 * PI))
const CLOTH = [0xc9c4b8, 0x2f4a7a, 0x8a2f2a, 0x3a6b4a, 0xd9b23a, 0x2b2d36, 0xe8e6e0, 0x6b4a8a, 0xc96a2a, 0x4f8fb8, 0xb23a6b, 0x2f7a6b]
const SKIN = [0x5a3a28, 0x6b4630, 0x7a5238, 0x4a3022, 0x8a6244, 0xb98a66, 0x3a2419, 0x9c7150]
const HAIR = [0x17120f, 0x1d1512, 0x241a14, 0x0f0d0c, 0x6d6862]
const HATS = [0xc0392b, 0x2f5fa8, 0xe0a526, 0x2f7a4b, 0xf2efe6, 0xd9691e]
const DOEK = [0xb23a6b, 0xe0a526, 0x2f7a6b, 0x7a3fa0, 0xd9482b]
// How some of them are dressed; whoever is not here wears what there is.
const WEARS = {
  choir: { cloth: [0xf2efe6, 0x5b2d82, 0x243b6b], hat: [0xf2efe6, 0xe8d9ff] },
  gogo: { cloth: [0x6b3a7a, 0x2f6b5a, 0x8a3a4a], hat: DOEK },
  trader: { cloth: [0xc96a2a, 0xd9b23a, 0x2f7a6b], hat: DOEK },
  late: { cloth: [0xe8e6e0, 0xbcd0e6, 0x2b3a55] },
  student: { cloth: [0x1f365c, 0x2a5a42, 0x6b2232], hat: [0x17120f, 0x241a14] },
  sleeper: { cloth: [0x4a5568, 0x3b4252, 0x6b5b4a], slouch: 0.22 },
  uncle: { cloth: [0x6e5a42, 0x4d5259], hat: [0x5a4632, 0x3b3f46] },
}

export function placesIn({ front, benches }) {
  const back = [...benches].reverse()
  // Four to a bench, two beside the driver, and then the ones who squeeze in between.
  return [...back.flatMap((u) => [-0.6, 0.6, -0.2, 0.2].map((x) => [x, u])), [-0.47, front], [-0.09, front], ...back.map((u) => [0, u + 0.2]), [-0.28, front + 0.2]].slice(0, MOST)
}

export function createSeats(h) {
  const { car, random, low } = h, all = MOST + 1
  const cloth = new THREE.MeshLambertMaterial({ color: 0xb4b4b4 }), round = low ? 7 : 12
  // Seated on the origin, looking forwards (-z).
  const body = new THREE.CapsuleGeometry(0.165, 0.27, low ? 2 : 4, round).scale(1.18, 1, 0.74).translate(0, 0.27, 0)
  const head = new THREE.SphereGeometry(0.104, round, round - 2).scale(0.92, 1.16, 1).translate(0, 0.665, -0.015)
  const hair = new THREE.SphereGeometry(0.117, round, low ? 4 : 7, 0, 2 * PI, 0, PI * 0.52).scale(0.95, 1.08, 1.02).rotateX(0.42).translate(0, 0.688, 0.004)
  const group = new THREE.Group(), [bodies, heads, hairs] = [body, head, hair].map((g) => { const m = new THREE.InstancedMesh(g, cloth, all); m.frustumCulled = false; m.count = 0; for (let i = 0; i < all; i++) m.setColorAt(i, new THREE.Color(1, 1, 1)); group.add(m); return m })
  // They sit in the same places, all three.
  heads.instanceMatrix = hairs.instanceMatrix = bodies.instanceMatrix
  const looks = new Map(), taken = new Array(MOST).fill(null), shown = [], colour = new THREE.Color(), at = new THREE.Object3D()
  at.rotation.order = 'YXZ'
  const pick = (list) => list[floor(random() * list.length) % list.length]
  const look = (type) => { const w = WEARS[type] ?? {}; return { cloth: pick(w.cloth ?? CLOTH), skin: pick(SKIN), hair: w.hat ? pick(w.hat) : random() < 0.28 ? pick(HATS) : pick(HAIR), size: 0.93 + 0.13 * random(), turn: 0.5 * (random() - 0.5), soft: 0.75 + 0.5 * random(), beat: 6 * random(), slouch: w.slouch ?? 0, type } }
  const driver = { cloth: 0x2f4a7a, skin: 0x6b4630, hair: 0xd9b23a, size: 1, turn: 0, soft: 0.5, beat: 0 }
  let on = null, places = [], count = 0, lastV = 0, lastH = 0, roll = 0, nod = 0, time = 0

  // Who got in and who got out since the last time: each keeps his seat until he leaves.
  function sit(riders, cabin) {
    let changed = false
    for (let i = 0; i < MOST; i++) if (taken[i] && !riders.includes(taken[i])) { looks.delete(taken[i]); taken[i] = null; changed = true }
    for (const r of riders) if (!looks.has(r)) { const i = taken.indexOf(null); if (i < 0) break; taken[i] = r; looks.set(r, look(r.type)); changed = true }
    if (!changed) return
    shown.length = 0
    taken.forEach((r, i) => { if (r) shown.push({ ...looks.get(r), x: places[i][0], z: -places[i][1] }) })
    if (shown.length) shown.push({ ...driver, x: 0.47, z: -cabin.front })
    shown.forEach((p, i) => { bodies.setColorAt(i, colour.setHex(p.cloth)); heads.setColorAt(i, colour.setHex(p.skin)); hairs.setColorAt(i, colour.setHex(p.hair)) })
    for (const m of [bodies, heads, hairs]) { m.count = shown.length; m.instanceColor.needsUpdate = true }
  }
  return {
    group, get shown() { return shown },
    frame(dt, riders) {
      const mesh = h.mesh, cabin = mesh?.userData.vehicle === 0 ? mesh.userData.cabin : null
      if (mesh !== on) {
        group.removeFromParent()
        on = mesh
        taken.fill(null)
        looks.clear()
        shown.length = 0
        count = 0
        for (const m of [bodies, heads, hairs]) m.count = 0
        if (cabin) { places = placesIn(cabin); mesh.getObjectByName('chassis').add(group) }
      }
      if (!cabin || (!riders.length && !shown.length)) return
      if (riders.length !== count || riders.some((r) => !looks.has(r))) { count = riders.length; sit(riders, cabin) }
      if (!dt) return
      // Out of the corner, and forwards when he brakes.
      const v = car.speed, soft = min(1, dt * 6)
      roll += (clamp((0.042 * v * wrap(car.h - lastH)) / dt, -0.28, 0.28) - roll) * soft
      nod += (clamp((0.03 * (v - lastV)) / dt, -0.3, 0.1) - nod) * soft
      lastV = v
      lastH = car.h
      time += dt
      const bump = low ? 0 : 0.014 * min(1, v / 9)
      shown.forEach((p, i) => {
        at.position.set(p.x, cabin.y, p.z)
        at.rotation.set(nod * p.soft + bump * sin(time * 7 + p.beat) + (p.slouch ?? 0) * 0.45, p.turn, roll * p.soft + bump * sin(time * 5.3 + 2 * p.beat) + (p.slouch ?? 0))
        at.scale.setScalar(p.size)
        at.updateMatrix()
        bodies.setMatrixAt(i, at.matrix)
      })
      bodies.instanceMatrix.needsUpdate = true
    },
    dispose() { group.removeFromParent(); for (const m of [bodies, heads, hairs]) { m.geometry.dispose(); m.dispose() } cloth.dispose() },
  }
}
