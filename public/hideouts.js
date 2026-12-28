// Hideouts: real places to lay low. Each is a parkade, underground parking or a workshop that is mapped in
// OpenStreetMap (ODbL) with no business name, so no real business is tied to anything that happens in the
// game; the game names them by suburb only. The spot is the driveway: the nearest service road or side
// street to the mapped place, checked against the map pack (tests/hideouts.test.mjs).
//
// Pull in, stop and stay unseen: after SETTLE seconds the car is laid low. Then the chase cools COOL times
// faster, the helicopter cannot see the car, the docket's bar drains (wanted.js lay) and a workshop patches
// the car up. Pull in with a unit watching and the spot is burnt for BURN seconds: KSS knows it.
//
//   const hide = createHideouts((lat, lon) => projection.world(lat, lon))
//   hide.spots                 [{ id, name, place, kind, x, z, repair }] for the map and the minimap
//   hide.nearest(x, z)         { spot, distance } or null
//   hide.frame(dt, car, chase) every frame. car { x, z, speed }, chase { seen, heat }. Returns
//                              { spot, state, laying, cool, repair, news }: state 'none' | 'settling' | 'laying'
//                              | 'burnt'; news: 'hideout-near' { spot }, 'hideout-in', 'hideout-burnt',
//                              'hideout-clear' (the chase ended while laid low)
//   hide.burnt(id)             seconds left on a burnt spot (0 when it is usable)
//   hide.burn(id, seconds)     KSS learnt of a spot some other way (a secret tail followed the car in:
//                              Blender's investigation.js): burnt for `seconds` (burnFor by default)
//   hide.burnFor               how long a spot stays burnt from now on: BURN, unless somebody knows better
//   hide.colourOf(id)          its square on the two maps
//   hide.keeper                who looks after the spots he has bought (propertylife.js), or null: { has(id), hot(id) seconds,
//                              found(id) somebody followed him in, door(id) a door that shuts, careless seconds, settle
//                              seconds }. The rules for all the others do not change
//
// What the host does while `laying` (world.js): set car.hidden = true, so that Pursuit treats the car as out
// of sight of the air unit and of units further than 45 m; take `cool` times the normal cooling off the heat
// (coolChase below does that); call docket.lay(dt) once the heat is 0; take `repair` * dt off car.damage.

export const HIDEOUTS = [
  { id: 'meadowlands', place: 'Meadowlands', kind: 'Workshop', at: [-26.21659, 27.87072] },
  { id: 'crown', place: 'Crown', kind: 'Workshop', at: [-26.21317, 27.9999] },
  { id: 'newtown', place: 'Newtown', kind: 'Parkade', at: [-26.20216, 28.03539] },
  { id: 'marshalltown', place: 'Marshalltown', kind: 'Parkade', at: [-26.21115, 28.03904] },
  { id: 'hillbrow', place: 'Hillbrow', kind: 'Parkade', at: [-26.18783, 28.0415] },
  { id: 'jeppestown', place: 'Jeppestown', kind: 'Parkade', at: [-26.19684, 28.06816] },
  { id: 'marlboro', place: 'Marlboro', kind: 'Workshop', at: [-26.09344, 28.08875] },
  { id: 'sandton', place: 'Sandton', kind: 'Parkade', at: [-26.07543, 28.06395] },
  { id: 'fairland', place: 'Fairland', kind: 'Workshop', at: [-26.14568, 27.95303] },
  { id: 'halfway-house', place: 'Halfway House', kind: 'Underground parking', at: [-25.98904, 28.13954] },
  { id: 'rhodesfield', place: 'Rhodesfield', kind: 'Parkade', at: [-26.10447, 28.22648] },
  { id: 'jansenpark', place: 'Jansenpark', kind: 'Parkade', at: [-26.18236, 28.23968] },
  { id: 'sunnyside', place: 'Sunnyside', kind: 'Parkade', at: [-25.76003, 28.21223] },
  { id: 'arcadia', place: 'Arcadia', kind: 'Parkade', at: [-25.74332, 28.20705] },
  { id: 'mamelodi', place: 'Mamelodi', kind: 'Workshop', at: [-25.7138, 28.37606] },
  { id: 'soshanguve', place: 'Soshanguve', kind: 'Underground parking', at: [-25.52623, 28.10433] },
]
export const RADIUS = 20 // metres from the spot that count as inside
export const SETTLE = 4 // seconds stopped and unseen before the car is laid low
export const BURN = 300 // seconds a burnt spot stays burnt
export const COOL = 4 // the chase cools this many times faster while laid low
export const NEAR = 150 // 'hideout-near' within this distance
export const REPAIR = 0.01 // damage a workshop takes off per second

// Extra cooling for a Pursuit-like chase ({ heat, unseen }) laid low: the stars fall `COOL` times as fast as
// out of sight in the open (roam.js: dt / (4 + 1.5 * level) once unseen long enough), starting at once.
export function coolChase(chase, dt, factor = COOL) {
  const level = Math.min(8, Math.floor(chase.heat))
  if (level < 1) return
  chase.unseen = Math.max(Number.isFinite(chase.unseen) ? chase.unseen : 0, 8 + Math.min(level, 5) + 0.01)
  chase.heat = Math.max(0.5, chase.heat - (dt * (factor - 1)) / (4 + 1.5 * level))
}

export function createHideouts(world, list = HIDEOUTS) {
  const spots = list.map((h) => {
    const [x, z] = world(h.at[0], h.at[1])
    return { id: h.id, place: h.place, kind: h.kind, name: `${h.kind}, ${h.place}`, x, z, repair: h.kind === 'Workshop' ? REPAIR : 0 }
  })
  const burnt = new Map() // id -> seconds left
  let settle = 0, inside = null, told = null, watched = 0, laying = false
  const mine = (id) => !!hide.keeper?.has(id)
  const hide = {
    spots,
    burnt: (id) => Math.max(0, burnt.get(id) ?? 0, mine(id) ? hide.keeper.hot(id) : 0),
    burnFor: BURN,
    // On both maps: grey while KSS knows it, gold when it is his own.
    colourOf: (id) => (hide.burnt(id) > 0 ? '#5d6573' : mine(id) ? '#ffc23d' : '#b78cff'),
    keeper: null,
    burn(id, seconds = hide.burnFor) {
      if (!spots.some((s) => s.id === id)) return false
      if (mine(id)) { hide.keeper.found(id); return true }
      burnt.set(id, Math.max(burnt.get(id) ?? 0, +seconds || hide.burnFor))
      return true
    },
    nearest(x, z) {
      let best = null, d = Infinity
      for (const s of spots) {
        const e = Math.hypot(s.x - x, s.z - z)
        if (e < d) { d = e; best = s }
      }
      return best ? { spot: best, distance: d } : null
    },
    frame(dt, car, chase = {}) {
      dt = Math.max(0, Math.min(0.25, +dt || 0))
      const news = []
      for (const [id, t] of burnt) if (t - dt <= 0) burnt.delete(id); else burnt.set(id, t - dt)
      const n = hide.nearest(car.x, car.z)
      const spot = n && n.distance < RADIUS ? n.spot : null
      if (n && n.distance < NEAR && told !== n.spot.id && !hide.burnt(n.spot.id)) { told = n.spot.id; news.push({ name: 'hideout-near', spot: n.spot }) }
      if (n && n.distance > NEAR * 2 && told === n.spot.id) told = null
      // Seen close to a spot in the last few seconds: going in now gives it away.
      watched = chase.seen && n && n.distance < 80 ? 3 : Math.max(0, watched - dt)
      if (spot !== inside) { inside = spot; settle = 0 }
      const was = laying
      laying = false
      let state = 'none'
      if (spot) {
        // Behind a door of his own only somebody who sees him go in knows where he went.
        const own = mine(spot.id), door = own && hide.keeper.door(spot.id)
        if (hide.burnt(spot.id)) state = 'burnt'
        else if ((door ? chase.seen : watched > 0) && chase.heat >= 1 && car.speed < 6) {
          burnt.set(spot.id, own ? hide.keeper.careless : hide.burnFor)
          state = 'burnt'
          news.push({ name: 'hideout-burnt', spot })
        } else if (car.speed < 1 && !chase.seen) {
          settle += dt
          state = settle >= (door ? hide.keeper.settle : SETTLE) ? 'laying' : 'settling'
          laying = state === 'laying'
          if (laying && !was) news.push({ name: 'hideout-in', spot })
        } else settle = 0
      }
      if (laying && was && (chase.heat ?? 0) === 0 && hide.hot) { hide.hot = false; news.push({ name: 'hideout-clear', spot }) }
      if (laying && (chase.heat ?? 0) >= 1) hide.hot = true
      if (!laying) hide.hot = false
      return { spot, state, laying, cool: laying ? COOL : 1, repair: laying && spot ? spot.repair : 0, news }
    },
    hot: false,
  }
  return hide
}
