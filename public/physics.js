// Rigid bodies for loose things: cones, barriers and bags a car knocks flying. Rapier
// (vendor-physics.js, Apache-2.0; WebAssembly) does the tumbling, bouncing, colliding and settling.
// The engine is fetched once, the first time it is wanted (about 4 MB), and costs nothing per frame
// while no body is moving.
//
//   const physics = createPhysics()
//   physics.warm()                       start loading early; physics.ready once it can take bodies
//   const body = physics.add({ shape, half, at, rotation, velocity, spin, mass, ground, lift })
//     shape 'box' (half: {x, y, z}) | 'cone' (half: {y, r}) | 'ball' (half: {r})
//     ground(x, z) the height of the land; lift: how far above it the thing stood (a bridge deck)
//   physics.step(dt)                      every frame
//   body.translation(), body.rotation()   Rapier's own (vectors and a quaternion)
//   physics.remove(body); physics.dispose()
//
// The land under a knock is a heightfield 48 m across with 2 m cells, sampled from ground(); knocks
// near one share it. A body that leaves its field is pinned where it is, so it never falls through.
const { abs, min } = Math

export const SPAN = 48, CELL = 2, STEP = 1 / 60

// Heights for a field centred on (x, z), in Rapier's order: the first index runs along x.
export function fieldHeights(ground, x, z, lift = 0, span = SPAN, cell = CELL) {
  const n = Math.round(span / cell), heights = new Float32Array((n + 1) * (n + 1))
  for (let ix = 0; ix <= n; ix++)
    for (let iz = 0; iz <= n; iz++) heights[ix * (n + 1) + iz] = ground(x - span / 2 + ix * cell, z - span / 2 + iz * cell) + lift
  return { n, heights }
}

export function createPhysics({ span = SPAN, cell = CELL, maxSteps = 4 } = {}) {
  let R = null, world = null, loading = null, acc = 0, disposed = false
  const fields = [] // { x, z, lift, collider, bodies: Set }
  const bodies = new Map() // body -> field
  const out = {
    get ready() { return !!world },
    get count() { return bodies.size },
    warm() {
      loading ??= import('./vendor-physics.js')
        .then(async ({ RAPIER }) => {
          await RAPIER.init()
          if (disposed) return
          R = RAPIER
          world = new R.World({ x: 0, y: -9.81, z: 0 })
        })
        .catch((e) => console.warn('physics', e))
      return loading
    },
    add({ shape = 'box', half, at, rotation = null, velocity = null, spin = null, mass = 5, friction = 0.8, restitution = 0.2, ground, lift = 0 }) {
      if (!world) return null
      const field = fieldAt(at.x, at.z, lift, ground)
      const desc = R.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setCcdEnabled(true).setLinearDamping(0.05).setAngularDamping(0.3)
      if (rotation) desc.setRotation(rotation)
      if (velocity) desc.setLinvel(velocity.x, velocity.y, velocity.z)
      if (spin) desc.setAngvel(spin)
      const body = world.createRigidBody(desc)
      const collider = shape === 'cone' ? R.ColliderDesc.cone(half.y, half.r) : shape === 'ball' ? R.ColliderDesc.ball(half.r) : R.ColliderDesc.cuboid(half.x, half.y, half.z)
      world.createCollider(collider.setMass(mass).setFriction(friction).setRestitution(restitution), body)
      field.bodies.add(body)
      bodies.set(body, field)
      return body
    },
    remove(body) {
      const field = bodies.get(body)
      if (!field) return
      bodies.delete(body)
      field.bodies.delete(body)
      world.removeRigidBody(body)
      if (!field.bodies.size) {
        world.removeCollider(field.collider, false)
        fields.splice(fields.indexOf(field), 1)
      }
    },
    step(dt) {
      if (!world || !bodies.size) return
      acc = min(acc + dt, STEP * maxSteps)
      while (acc >= STEP) {
        world.step()
        acc -= STEP
      }
      // Past the edge of its land: pin it where it is.
      for (const [body, field] of bodies) {
        if (body.isFixed() || body.isSleeping()) continue
        const p = body.translation()
        if (abs(p.x - field.x) > span / 2 - 1 || abs(p.z - field.z) > span / 2 - 1) body.setBodyType(R.RigidBodyType.Fixed, false)
      }
    },
    dispose() {
      disposed = true
      world?.free()
      world = null
      fields.length = 0
      bodies.clear()
    },
  }
  // The field a knock at (x, z) lands in: an existing one with room round the point, or a new one.
  function fieldAt(x, z, lift, ground) {
    for (const f of fields) if (abs(f.x - x) < span / 2 - 14 && abs(f.z - z) < span / 2 - 14 && abs(f.lift - lift) < 0.5) return f
    const { n, heights } = fieldHeights(ground, x, z, lift, span, cell)
    const collider = world.createCollider(R.ColliderDesc.heightfield(n, n, heights, { x: span, y: 1, z: span }).setTranslation(x, 0, z).setFriction(0.9))
    const f = { x, z, lift, collider, bodies: new Set() }
    fields.push(f)
    return f
  }
  return out
}
