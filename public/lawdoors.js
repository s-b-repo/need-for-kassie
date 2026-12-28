// Doors of the law at the side of a street: the courts, the pounds, the testing yards. Each is found once its street is
// there (as the workshops are, workshop.js), gets a board on two posts, and notices when the car stands at it.
//
//   const doors = createDoors(h, [{ id, name, at: [lat, lon] or x and z, board }], { board: { name, line, foot, ... shopsign.js } })
//   doors.list                [{ ..., x, z, h, set, sign }]   set: the kerb is known
//   doors.frame(dt)           a few times a second: sets the kerbs, puts the boards up
//   doors.stood(dt)           the door he has stood at for a second, once until he leaves it, else null
//   doors.again()             ask again at the same door
//   doors.near(p)             metres to it     doors.get(id)     doors.nearest(ok)     doors.dispose()
import { shopSign } from './shopsign.js'

const { sin, cos, hypot } = Math
const SIGN = 700, DOOR = 13, GONE = 45

export function createDoors(h, list, boards) {
  const { car, city } = h
  const places = list.map((p) => { const [x, z] = p.at ? h.proj.world(...p.at) : [p.x, p.z]; return { ...p, x, z, h: 0, set: false, sign: null } })
  const signs = Object.fromEntries(Object.entries(boards).map(([id, { name, ...o }]) => {
    const m = shopSign(name, o)
    m.visible = false
    h.scene.add(m)
    // Its shader with the rest, not on the way there.
    try { h.renderer.compile?.(m, h.camera, h.scene) } catch {}
    return [id, m]
  }))
  const near = (p) => hypot(p.x - car.x, p.z - car.z)
  const nearest = (ok = () => true) => places.reduce((a, p) => (ok(p) && (!a || near(p) < near(a)) ? p : a), null)
  function find(p) {
    const r = city.nearestRoad(p.x, p.z, 170, (e) => !e.dead && e.kind >= 2 && e.kind <= 7 && e.len > 40 && !e.lift && !(e.flags & (h.F.bridge | h.F.tunnel | h.F.link)))
    if (!r) return
    const off = r.e.width / 2, lx = -cos(r.h), lz = -sin(r.h)
    Object.assign(p, { x: r.x + lx * (off - 1.4), z: r.z + lz * (off - 1.4), h: r.h, set: true, road: r.e, sign: { x: r.x + lx * (off + 3.1), z: r.z + lz * (off + 3.1) } })
  }
  let still = 0, asked = null
  return {
    list: places, near, nearest,
    get: (id) => places.find((p) => p.id === id) ?? null,
    frame() {
      for (const id in signs) {
        const p = nearest((q) => q.board === id), m = signs[id]
        if (!p || near(p) > SIGN) continue
        if (!p.set) find(p)
        if (!p.set || m.userData.at === p.id) continue
        m.position.set(p.sign.x, city.surface(p.sign.x, p.sign.z, h.ground(p.sign.x, p.sign.z) + 1).y, p.sign.z)
        m.rotation.y = -p.h
        m.visible = true
        m.userData.at = p.id
      }
    },
    stood(dt) {
      const p = nearest()
      if (!p?.set) return null
      const d = near(p)
      if (asked === p.id && d > GONE) asked = null
      still = d < DOOR && car.speed < 1 ? still + dt : 0
      if (still < 1 || asked === p.id) return null
      asked = p.id
      return p
    },
    again() { asked = null },
    dispose() { for (const m of Object.values(signs)) { h.scene.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose() } },
  }
}
