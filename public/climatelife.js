// The weather on the street (climate.js plans it, weather.js draws it): what hail does to a car and where it is safe from
// it, dips under water, the greasy first rain, black ice, mist in the low places, who puts up an umbrella, what a storm
// does to the lights and to the helicopter, and what is said about it all. It gives the forecast to the papers (gridlife.js)
// and to the pause menu.
//
// The K key and weather.set() win: a weather chosen by hand is left alone (h.skyHeld) and gets what belongs to it, a
// storm its hail and its water. A story drive keeps the weather it was written with.
import * as THREE from './three.module.min.js'
import { createClimate, BREW, hazardBadge, formatClockTag } from './climate.js'
import { createBergwind } from './bergwind.js'
import { declination, sun, calendarDay } from './rhythm.js'
import { clock } from './grid.js'

const { sin, cos, hypot, min, max, abs, floor, ceil, PI } = Math
export const HAIL = { harm: 0.004, most: 0.5, stop: 0.9 } // a second, in one storm, and where it stops: hail wrecks no car
export const WATER = { fast: 40 / 3.6, stall: 4, rest: 3 }
export const OILY = 0.62, ICY = 0.42
export const TRIP = 0.3 // the share of storms that take the block's power with them
const LIFTED = 2.5 // metres a deck has to be over the car to be a roof
const ramp = (v, a, b) => max(0, min(1, (v - a) / (b - a)))
const NAMES = { clear: 'Clear', cloudy: 'Cloudy', rain: 'Rain', storm: 'Storm', snow: 'Snow' }

// Whether something is over this point that keeps hail off: a deck, the roof of a tunnel, the canopy of a filling station.
export function sheltered(city, blocks, x, z, y) {
  const over = city.surface(x, z, Infinity, {})
  if (max(over.y, over.cover ?? -Infinity) > y + LIFTED) return true
  return (blocks?.(x, z, 9) ?? []).some((b) => b.kind === 'fuel')
}

// The low spots of a street, where water stands after a storm: the ground rises both ways along it.
export function dipsOf(e, height, { step = 14, reach = 60, rise = 0.55 } = {}) {
  const out = [], p = e.pts
  let best = null, walked = 0
  for (let i = 0; i + 3 < p.length; i += 2) {
    const dx = p[i + 2] - p[i], dz = p[i + 3] - p[i + 1], l = hypot(dx, dz)
    if (l < 1) continue
    for (let s = step - walked; s < l; s += step) {
      const x = p[i] + (dx / l) * s, z = p[i + 1] + (dz / l) * s, y = height(x, z), up = min(height(x + (dx / l) * reach, z + (dz / l) * reach), height(x - (dx / l) * reach, z - (dz / l) * reach)) - y
      if (up > rise) { if (!best || up > best.up) best = { x, z, y, up, wide: e.width } }
      else if (best) { out.push(best); best = null }
    }
    walked = (walked + l) % step
  }
  if (best) out.push(best)
  return out
}

export function createClimateLife(h) {
  const { weather, car, chase, mains, city, el } = h
  if (h.mission || !weather) return null
  const sky = createClimate(h.storage, { now: () => h.calendar.total, date: () => h.calendar.date, random: h.random })
  const berg = createBergwind({ seed: sky.seed, now: () => h.calendar.total, date: () => h.calendar.date, proj: h.proj })
  const effect = h.env.sky = { grip: 1, gas: 1, sight: 1, crosswind: 0, dust: 0, smoke: 0, degrees: 20, hazard: '', clockTag: '' } // what the weather adds to the road: world.js step() reads it
  const pieces = h.low ? 8 : 26
  let planned = null, held = 0, kindWas = '', handStormId = 0, slow = 0, state = sky.at(h.calendar.total), today = -1
  let bergNow = berg.at(h.calendar.total, { x: car.x, z: car.z, reuse: true })
  let calMod = calendarDay(h.calendar.date, h.calendar.total % 24)
  let covered = false, harm = 0, storm = '', rattle = 0, told = {}, stall = 0, dryOut = 0, trip = 0, low = 0, lowAt = null, ice = false, sightSaid = 0
  let dirtAccum = 0, dirtWait = 0
  // Reusable flood-dip caution records registered into traffic.stops while dips are flooded (zero per-frame allocs).
  const floodStops = Array.from({ length: 6 }, (_, i) => ({ id: 'climate-flood-' + i, x: 0, y: 0, z: 0, radius: 6, slow: 5.5, kind: 'flood' }))
  let floodStopsOn = 0

  // Pools and umbrellas are made once and only moved about. A pool has a soft edge: its outer ring runs out to nothing.
  const pool = new THREE.RingGeometry(0.001, 1, 32, 6).rotateX(-PI / 2), at = pool.attributes.position, shade = new Float32Array(at.count * 4)
  for (let i = 0; i < at.count; i++) { const r = hypot(at.getX(i), at.getZ(i)); shade.set([1, 1, 1, min(1, (1 - r) / 0.34)], i * 4) }
  pool.setAttribute('color', new THREE.BufferAttribute(shade, 4))
  const water = new THREE.InstancedMesh(pool, new THREE.MeshStandardMaterial({ color: 0x75654d, vertexColors: true, roughness: 0.08, metalness: 0.1, transparent: true, opacity: 0.9, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), 10)
  const brollies = new THREE.InstancedMesh(new THREE.ConeGeometry(0.66, 0.3, 8, 1, true), new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), pieces)
  const tint = new THREE.Color(), m = new THREE.Matrix4(), PAINTS = [0x15171b, 0x9c2030, 0x1f4fa0, 0x15171b, 0x1b7a4c, 0xe0b020, 0x7a3a8c, 0x15171b]
  for (let i = 0; i < pieces; i++) brollies.setColorAt(i, tint.setHex(PAINTS[i % PAINTS.length]))
  for (const mesh of [water, brollies]) { mesh.count = 0; mesh.frustumCulled = false; h.scene.add(mesh) }
  water.name = 'climate-water'; brollies.name = 'climate-umbrellas'
  water.receiveShadow = true
  const known = new WeakMap(), pools = []
  let queue = [], scanned = null

  const once = (key, text, seconds = 5, wait = 240) => { if (h.played - (told[key] ?? -1e9) < wait) return; told[key] = h.played; h.say(text, seconds) }
  const mavis = (text) => 'Mavis: “' + text + '”'

  // The streets round the car, a few a frame: where their dips are does not change.
  function scan() {
    if (!scanned || hypot(car.x - scanned.x, car.z - scanned.z) > 140) {
      scanned = { x: car.x, z: car.z }
      queue = []
      for (const e of city.edges) if (e.kind < 8 && !e.lift && !(e.flags & (h.F.bridge | h.F.tunnel)) && e.len > 30 && abs(e.pts[0] - car.x) < 520 && abs(e.pts[1] - car.z) < 520) queue.push(e)
      pools.length = 0
    }
    for (let k = 0; k < 14 && queue.length; k++) {
      const e = queue.pop()
      if (e.dead) continue
      if (!known.has(e)) known.set(e, dipsOf(e, (x, z) => city.terrain.height(x, z)))
      for (const d of known.get(e)) if (hypot(d.x - car.x, d.z - car.z) < 480 && pools.every((q) => hypot(q.x - d.x, q.z - d.z) > 45)) pools.push(d)
    }
    if (!queue.length) pools.sort((a, b) => hypot(a.x - car.x, a.z - car.z) - hypot(b.x - car.x, b.z - car.z))
  }
  const spread = (d) => min(13, d.wide * 0.8 + 3 + d.up * 1.5) * (0.45 + 0.55 * state.flood)
  function syncFloodStops() {
    const stops = h.traffic?.stops
    if (!stops) return
    const want = state.flood > 0.35 ? min(floodStops.length, pools.length) : 0
    if (want === 0 && floodStopsOn === 0) return
    // Remove stale flood entries first when count shrinks.
    for (let i = stops.length - 1; i >= 0; i--) {
      const id = stops[i]?.id
      if (typeof id === 'string' && id.startsWith('climate-flood-')) stops.splice(i, 1)
    }
    for (let i = 0; i < want; i++) {
      const d = pools[i], s = floodStops[i]
      s.x = d.x; s.y = d.y; s.z = d.z; s.radius = spread(d) * 0.9
      stops.push(s)
    }
    floodStopsOn = want
  }
  function shelterTrafficFromHail() {
    const t = h.traffic
    if (!t?.hold || !(state.hail > 0.15)) return
    for (let i = 0; i < t.n; i++) {
      if (t.state?.[i] || t.hold[i] > 1 || abs(t.x[i] - car.x) > 160 || abs(t.z[i] - car.z) > 160) continue
      const ty = t.y?.[i] ?? 0
      if (sheltered(city, h.barriers?.blocks, t.x[i], t.z[i], ty)) {
        t.hold[i] = max(t.hold[i], 3.5)
        if (t.v) t.v[i] = min(t.v[i], 2.5)
      }
    }
  }
  function wade(dt) {
    let n = 0
    if (state.flood > 0.02) {
      scan()
      for (const d of pools) {
        if (n >= 10) break
        const r = spread(d)
        water.setMatrixAt(n++, m.makeScale(r, 1, r).setPosition(d.x, d.y + 0.04 + 0.12 * state.flood, d.z))
      }
      if (n) water.instanceMatrix.needsUpdate = true
    }
    water.count = n
    syncFloodStops()
    dryOut = max(0, dryOut - dt)
    if (stall > 0) { stall = max(0, stall - dt); if (!stall) { dryOut = WATER.rest; h.say('She coughs, and she runs', 2.5) } }
    if (state.flood < 0.35 || car.air || car.deck > 1) return
    const d = pools.find((q) => hypot(q.x - car.x, q.z - car.z) < spread(q) * 0.8)
    if (!d) return
    const drag = 1 - min(0.5, dt * 0.9)
    if (car.speed > 5) { car.vx *= drag; car.vz *= drag }
    if (car.speed > WATER.fast && !stall && !dryOut) { stall = WATER.stall; h.bump(3); h.say('Too fast through the water: the engine is drowned  ·  ' + WATER.stall + ' s', 4) }
    else if (!stall) once('water', 'Water over the road. Under 40 the engine stays dry', 4, 120)
  }
  function umbrellas() {
    let n = 0
    if (weather.rain > 0.2) for (const p of h.walkers.people) {
      if (n >= pieces) break
      if (p.state !== 'up' || p.gone || hypot(p.x - car.x, p.z - car.z) > 75) continue
      if ((p.brolly ??= h.random()) > 0.62) continue
      brollies.setMatrixAt(n++, m.makeRotationY(p.brolly * 20).setPosition(p.x, (Number.isFinite(p.y) ? p.y : h.ground(p.x, p.z)) + 2.02, p.z))
    }
    if (n) brollies.instanceMatrix.needsUpdate = true
    brollies.count = n
  }
  function hail(dt) {
    if (!(state.hail > 0.1)) return
    if ((rattle -= dt) <= 0) { rattle = covered ? 0.5 : 0.16 + 0.12 * h.random(); h.cue('hail', { roof: covered }) }
    if (covered) return once('safe', 'Under a roof. Let it pass', 4, 60)
    if (harm < HAIL.most && car.damage < HAIL.stop) { const n = min(HAIL.harm * state.hail * dt, HAIL.most - harm); harm += n; car.damage = min(HAIL.stop, car.damage + n) }
    once('hail', 'Hail! It dents the car. Get under a bridge or a filling station roof', 6, 60)
  }

  // What the plan says, or what a weather chosen by hand brings with it.
  function look(dt) {
    const t = h.calendar.total, now = sky.at(t)
    if (h.skyHeld) planned = null
    else if (planned !== now.kind) { weather.set(now.kind, planned === null && h.now < 3); planned = now.kind }
    if (weather.kind !== kindWas) { kindWas = weather.kind; held = 0; if (weather.kind === 'storm') handStormId++ }
    held += dt
    if (planned === weather.kind) state = now
    else {
      const wild = weather.kind === 'storm'
      state = { ...now, kind: weather.kind, spell: null, brew: 0, mist: 0, haze: 0, ice: 0, oil: 0, hail: wild ? min(ramp(held, 25, 28), 1 - ramp(held, 95, 98)) : 0, flood: wild ? ramp(held, 45, 75) : 0 }
    }
    if (floor(t / 24) !== today) { today = floor(t / 24); weather.declination = declination(h.calendar.date) }
    if (state.kind === 'storm') {
      const id = state.spell ? 'plan' + state.spell.from.toFixed(2) : 'hand' + handStormId
      if (id !== storm) { storm = id; harm = 0; trip = h.random() < TRIP ? 15 + 45 * h.random() : 0 }
    }
  }
  // Mist lies where the ground is lower than the country round it.
  function lie() {
    if (lowAt && hypot(car.x - lowAt.x, car.z - lowAt.z) < 60) return
    lowAt = { x: car.x, z: car.z }
    let mean = 0
    for (let k = 0; k < 8; k++) mean += city.terrain.height(car.x + sin(k * PI / 4) * 800, car.z - cos(k * PI / 4) * 800) / 8
    low = ramp(mean - city.terrain.height(car.x, car.z), 1, 12)
  }
  function often() {
    covered = state.hail > 0 || state.brew > 0 ? sheltered(city, h.barriers?.blocks, car.x, car.z, car.y) : false
    const road = state.ice ? city.nearestRoad(car.x, car.z, 14, undefined, car.y) : null
    ice = !!road && (!!road.e.lift || !!(road.e.flags & h.F.bridge)) && road.d < road.e.width / 2 + 1
    chase.grounded = state.kind === 'storm'
    calMod = calendarDay(h.calendar.date, h.calendar.total % 24)
    const badge = hazardBadge(state, bergNow, { ice, mist: state.mist * low, wetness: weather.wetness })
    const tag = formatClockTag(state, bergNow, { ice, mist: state.mist * low, wetness: weather.wetness })
    effect.degrees = state.degrees
    effect.hazard = badge
    effect.clockTag = tag
    weather.label = tag
    if (state.hail > 0.15) shelterTrafficFromHail()
    if (h.racing()) return
    if (state.brew > 0) {
      const next = sky.next(h.calendar.total, BREW, (s) => s.kind === 'storm')
      if (next?.hail) once('warn-hail', mavis('There is hail in that cloud, dear. One would do well to know where the next roof is'), 7, 120)
      else once('warn', mavis('A storm is coming in. One turns on one’s lights'), 6, 120)
    }
    if (state.oil > 0.5 && weather.wetness > 0.15) once('oil', 'First rain after a dry spell: the oil is up, and the road is like soap', 6, 600)
    if (ice) once('ice', 'Black ice on the bridge. Hands still, feet off', 4, 120)
    if (state.mist * low > 0.6) once('mist', 'Mist in the low ground. Nobody sees further than 120 m, the KSS neither', 6, 600)
    if (bergNow.smoke > 0.32) once('veld-smoke', (bergNow.fireName || 'Veld fire smoke') + ' drifting across the highway. Watch your sightlines', 6, 360)
    else if (bergNow.devil > 0.35) once('dust-devil', 'Dust devil crossing the tar! Hold the wheel straight', 4.5, 180)
    else if (bergNow.dust > 0.35) once('bergwind', 'Highveld Bergwind blowing ochre dust off the dumps — watch crosswinds on the flyovers', 6, 420)
    if (calMod.id === 'payday-friday') once('cal-payday', 'Payday Friday in Gauteng: heavier mall traffic, busy ranks, and +15% hustle & taxi tips', 6, 1800)
    else if (calMod.id === 'heritage-day') once('cal-heritage', 'Heritage Day: braai smoke over the suburbs and calmer holiday roads', 6, 1800)
    else if (calMod.id === 'coast-exodus') once('cal-exodus', 'December Coast Exodus: quiet suburbs, packed N1/N3 freeways south', 6, 1800)
    if (state.kind === 'storm' && chase.heat >= 4) once('air', 'No helicopter flies in this', 4, 300)
  }

  // ---- the forecast ------------------------------------------------------------------------------------------------
  function strip() {
    const box = el('div', 'rw-sky')
    box.setAttribute('role', 'list')
    const { rise, set } = sun(h.calendar.date)
    for (const f of sky.forecast(h.calendar.total, 12)) {
      const hour = (f.at + 0.5) % 24
      const cell = el('div', f.kind + (f.hail ? ' hail' : '') + (f.mist ? ' mist' : '') + (hour < rise || hour > set ? ' dark' : '')), said = f.hail ? 'Hail' : f.mist && f.kind === 'clear' ? 'Mist' : NAMES[f.kind]
      cell.setAttribute('role', 'listitem')
      cell.append(el('b', '', clock(f.at)), el('i', ''), el('span', '', said), el('small', '', f.degrees + '°'))
      box.append(cell)
    }
    return box
  }
  function words() {
    const t = h.calendar.total, s = sky.next(t, 12, (x) => x.kind === 'storm'), r = s ?? sky.next(t, 12, (x) => x.kind === 'rain' || x.kind === 'snow')
    const now = state.kind === 'storm' && state.spell ? 'The storm goes on until ' + clock(state.spell.to) + '.' : ''
    return (now + ' ' + (r ? { storm: 'A storm from ', rain: 'Rain from ', snow: 'Snow, of all things, from ' }[r.kind] + clock(r.from) + ' to ' + clock(r.to) + (r.hail ? ', with hail around ' + clock(r.hail[0]) + '. Be under a roof by then.' : '.') : now ? '' : 'No rain in the next twelve hours.')).trim()
  }
  function page() {
    const { rise, set } = sun(h.calendar.date)
    const extra = [
      bergNow.active ? (bergNow.fireName ? bergNow.fireName + ' active nearby.' : 'Bergwind dust gusts active.') : '',
      calMod.name ? calMod.name + (calMod.tipBonus > 1 ? ' (+' + Math.round((calMod.tipBonus - 1) * 100) + '% tips).' : '.') : '',
    ].filter(Boolean).join(' ')
    const out = [el('h3', 'rw-sec', 'The next twelve hours'), strip(), el('p', '', words() + ' The sun is up from ' + clock(rise) + ' to ' + clock(set) + '.' + (extra ? ' ' + extra : ''))]
    if (h.skyHeld) out.push(el('p', '', 'You chose the weather yourself. In ' + ceil(h.skyHeld / 60) + ' min it goes back to this.'))
    return out
  }

  return {
    sky, page, bergwind: berg,
    clockTag: () => effect.clockTag || formatClockTag(state, bergNow, { ice, mist: state.mist * low, wetness: weather.wetness }),
    get hazard() { return effect.hazard },
    get calendarMods() { return calMod },
    get state() { return state },
    get covered() { return covered },
    tune(what, value, detail) {
      if (what === 'pay' && calMod.tipBonus > 1 && (detail?.kind === 'hustle' || detail?.kind === 'taxi')) {
        return Math.round(value * calMod.tipBonus)
      }
      return value
    },
    frame(dt) {
      if (!(dt > 0)) return
      look(dt)
      lie()
      bergNow = berg.at(h.calendar.total, {
        stormBrew: state.brew,
        stormActive: state.kind === 'storm',
        rain: weather.rain,
        x: car.x,
        z: car.z,
        lift: car.deck ?? 0,
        reuse: true,
      })
      if ((slow -= dt) <= 0) { slow = 0.25; often() }
      // The city keeps the thick of it to the low places; a little hangs everywhere.
      weather.mist = state.mist * (0.12 + 0.88 * low)
      weather.brew = state.brew
      weather.haze = state.haze
      weather.hail = covered && state.hail ? state.hail * 0.55 : state.hail
      weather.dust = bergNow.dust
      weather.smoke = max(bergNow.smoke, calMod.braaiSmoke * 0.35)
      weather.gustX = bergNow.windX
      weather.gustZ = bergNow.windZ
      if (bergNow.dirtRate > 0 && h.setCarDirty) {
        dirtAccum += bergNow.dirtRate * dt
        if ((dirtWait -= dt) <= 0 && dirtAccum >= 0.002) {
          dirtWait = 1
          const curDirt = h.mesh?.userData?.dirt?.() ?? 0
          h.setCarDirty(min(1, curDirt + dirtAccum))
          dirtAccum = 0
        }
      }
      if (trip > 0 && state.kind === 'storm' && (trip -= dt) <= 0 && h.controls.loadShed === 'auto' && !h.racing()) {
        const b = h.blockAt(car.x, car.z)
        trip = 0
        if (!mains.off(b)) { mains.cut(b, 0.75); h.syncGrid(); h.say('A strike took the substation. Block ' + (b + 1) + ' is dark until ' + clock(mains.outage(b)?.to ?? 0), 6) }
      }
      hail(dt)
      wade(dt)
      umbrellas()
      const wet = weather.grip
      effect.grip = (state.oil > 0 && weather.wetness > 0.15 ? 1 + (min(1, OILY / wet) - 1) * state.oil : 1) * (ice ? ICY : 1) * (1 - 0.35 * (weather.white ?? 0))
      effect.gas = stall > 0 ? 0 : 1
      effect.sight = min(1, max(120 / 220, weather.sight / 220))
      effect.crosswind = covered ? 0 : bergNow.crosswind
      effect.dust = bergNow.dust
      effect.smoke = weather.smoke
    },
    // The water on the road near him, and where a roof is while that matters.
    marks() {
      const wet = state.flood > 0.35 ? pools.slice(0, 6).map((d) => ({ x: d.x, z: d.z, colour: '#3f8fd0', r: 3.5, map: false })) : []
      if (!(state.hail > 0 || state.brew > 0) || covered) return wet
      const out = []
      for (const b of h.barriers?.blocks?.(car.x, car.z, 900) ?? []) if (b.kind === 'fuel' && out.every((o) => hypot(o.x - b.x, o.z - b.z) > 40)) out.push({ x: b.x, z: b.z, colour: '#8ecbff', r: 5 })
      return out.sort((a, b) => hypot(a.x - car.x, a.z - car.z) - hypot(b.x - car.x, b.z - car.z)).slice(0, 4).map((o, i) => ({ ...o, edge: i === 0, map: false })).concat(wet)
    },
    menu: () => [{ group: 'status', rows: [strip()] }],
    landed() { lowAt = null; scanned = null },
    dispose() {
      h.env.sky = null
      chase.grounded = false
      if (h.traffic?.stops) {
        for (let i = h.traffic.stops.length - 1; i >= 0; i--) {
          if (typeof h.traffic.stops[i]?.id === 'string' && h.traffic.stops[i].id.startsWith('climate-flood-')) h.traffic.stops.splice(i, 1)
        }
      }
      for (const mesh of [water, brollies]) { h.scene.remove(mesh); mesh.geometry.dispose(); mesh.material.dispose(); mesh.dispose() }
    },
  }
}
