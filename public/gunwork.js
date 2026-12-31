// Where the gun (gunplay.js), its look (gunfx.js) and the hold-ups (holdups.js) meet the open world.
// world.js creates one and calls frame() and trigger(); everything of the host it touches is handed over.
//
//   const guns = createGunwork({ scene, root, storage, sparks, walkers, traffic, chase, hunters, cases, say, cue,
//                                raise, offence, filed, pay, hurt, glass, armour, ground, nearestRoad, route,
//                                owns, wallet, enabled, low, random })
//     raise(level, cap)    chase.raise          offence(level, range)  a patrol in range saw it (world.js)
//     filed(name, detail)  the docket: world.js filed(), which also tells the investigation (casework.js note)
//     cases                casework.js: its phone carries the hold-up offers
//     pay(amount, label)   money in (world.js earn)        hurt(blow)  carDamage.js wear.hit for enemy fire
//     glass() / armour()   the player's car's glass part and armour (spec)
//     ground(x, z)         the ground's height             nearestRoad(x, z, reach)  city.nearestRoad
//     route(from, to)      a street route: Promise of planLeg's { points: [x, z, …] } or null
//     owns(id)             reputation.js owns ('pistol')   enabled()  false while a panel or a scene has the keys
//     extra()              more targets (netplay.js: other players' cars, { id: 'peer:…', player: true, … },
//                          only those both sides allowed); a hit on one changes nothing here (gunplay hit.remote)
//     onShot(res)          after each shot fired, so netplay can send res.aimed to the others
//     pocket(id)           put an item in the pockets (inventory.js): the pistol, when the gun is handed over
//   guns.frame(dt, ctx)    ctx { car: { x, y, z, h, vx, vz }, racing, story, bust, job, night, time }
//   guns.pointer(u)        where the mouse is across the screen, 0 (left) .. 1 (right): the aim
//   guns.trigger()         one shot (left mouse button or Enter)
//   guns.buyAmmo()         a box of rounds from the black market -> gunplay buyAmmo's result
//   guns.marks             [{ x, z, h, role, colour }] for the minimap: the hold-up's vehicles
//   guns.offer()           the hold-up offer now, without waiting for it; guns.start() skips the text
//   guns.gun, guns.fx, guns.job, guns.dispose()
//
// Shooting: the aim is the car's heading turned by the mouse, up to AIM either side, pulled onto a target
// within ASSIST of it. A ring on the ground shows where it is going: amber on a target, pale on nothing. A shot scares the people near it, and a patrol in earshot answers it. What it hits
// goes on the docket (gunplay charges, also told to the investigation), raises the chase, and is drawn:
// a car with two flat tyres or a dead engine stops with its hazards on and its driver runs; a KSS unit
// that is disabled drops out of the chase; a person who is hit falls and stays down (walkers.fell), with
// nothing graphic. No shooting in a race, a story drive or a bust.
// Hold-ups: once the gun is bought, now and then a text offers the Kluis cash van's round (casework text).
// Taken, the van and its armed escort drive a real street route near the car (planLeg), marked on the
// map. The escort shoots back while Sbu is within 60 m (gunplay incoming). Disable the escort, then stop
// the van (tyres, or box it in); the guards hand over the cases and walk away, and nobody is hurt.
import * as THREE from './three.module.min.js'
import { createGun, incoming, rayHit, rayPerson, partOf, RANGE, SCARE, TOUGH_HITS } from './gunplay.js'
import { createGunFx, muzzleOf, endOf } from './gunfx.js'
import { createHoldup, shooters, settleDyeCash } from './holdups.js'
import { buildUnit } from './units3d.js'
import { buildCar } from './cars3d.js'
import { factory } from './model.js'
import { trafficLength } from './roam.js'

const { hypot, sin, cos, atan2, abs, min, max, floor, PI } = Math
export const AIM = 1.6 // radians either side of the car's heading the mouse can aim: out of either side window
export const ASSIST = 0.12 // radians: a target this close to the aim is aimed at
export const RATE = 0.18 // seconds between shots at most
export const OFFER = [240, 420] // seconds of free roam with the gun before the first hold-up offer
export const AGAIN = [720, 1200] // seconds between offers after that
export const VAN_SPEED = 13, ALARM_SPEED = 19, ESCORT_GAP = 14
export const ENGAGE = 150 // m: the crew notices Sbu (and the alarm and the lose rule start) this close, or at a shot
export const STRANDED = 30 // s a stopped or robbed van may be left more than LEFT m behind before it is called off
const LEFT = 400
const WIDTH = [1.76, 1.7, 1.9, 1.96, 2.5, 1.8]
const HEAVY = new Set(['tactical', 'rhino', 'military'])
const wrapAngle = (a) => atan2(sin(a), cos(a))
const clamp = (x, a, b) => max(a, min(b, x))
const money = (n) => 'R' + Math.round(n).toLocaleString('en-ZA')

// A path along route points (flat [x, z, …]): where a distance s along it is, and its heading there.
export function pathOf(points) {
  const xs = [], zs = [], ss = []
  let s = 0
  for (let i = 0; i + 1 < points.length; i += 2) {
    if (xs.length) {
      const d = hypot(points[i] - xs[xs.length - 1], points[i + 1] - zs[zs.length - 1])
      if (d < 0.5) continue
      s += d
    }
    xs.push(points[i]); zs.push(points[i + 1]); ss.push(s)
  }
  return {
    length: s,
    at(t) {
      const u = clamp(t, 0, s)
      let lo = 0, hi = ss.length - 1
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (ss[m] <= u) lo = m; else hi = m }
      const k = (u - ss[lo]) / max(1e-6, ss[hi] - ss[lo])
      return { x: xs[lo] + (xs[hi] - xs[lo]) * k, z: zs[lo] + (zs[hi] - zs[lo]) * k, h: atan2(xs[hi] - xs[lo], -(zs[hi] - zs[lo])) }
    },
  }
}

export function createGunwork({
  scene = null, root = null, storage, sparks = null, walkers = null, traffic = null, chase = null, hunters = null, cases = null, city = null,
  hijack = null, tactical = null, empire = null,
  say = () => {}, cue = () => {}, raise = () => {}, offence = () => {}, filed = null, pay = () => {}, hurt = () => {},
  glass = () => 0, armour = () => 0, ground = () => 0, nearestRoad = () => null, route = async () => null,
  owns = () => false, enabled = () => true, extra = () => [], onShot = () => {}, pocket = () => {}, low = false, random = Math.random,
} = {}) {
  const file = typeof filed === 'function' ? filed : null
  const surfOut = {}
  const gun = createGun({ storage, random })
  const fx = createGunFx(scene, { sparks, random })
  let aimU = 0.5, wait = 0, time = 0, car = null, ctxNow = {}, offerIn = OFFER[0] + random() * (OFFER[1] - OFFER[0]), offer = null
  let job = null, convoy = null, hud = null, alive = true, pocketed = false, pendingDye = null
  let hijackRef = hijack, tacticalRef = tactical
  // Targets hit, by id, with what they were then: traffic slots and walkers' places are reused by others,
  // whose wear must start clean (gun.forget).
  const marked = new Map()
  const sigOf = (i) => traffic.kind[i] + ':' + (traffic.tint?.[i] ?? '') + ':' + (traffic.born?.[i] ?? traffic.ids?.[i] ?? '')
  const unitIds = new WeakMap()
  let unitSeq = 0
  const idOfUnit = (u) => { if (!unitIds.has(u)) unitIds.set(u, 'u' + ++unitSeq); return unitIds.get(u) }

  if (root && typeof document !== 'undefined') {
    hud = document.createElement('div')
    hud.className = 'gun-hud'
    Object.assign(hud.style, { position: 'fixed', left: '2.1rem', bottom: '14.4rem', zIndex: 39, font: '600 0.82rem Barlow, "Barlow Condensed", sans-serif', letterSpacing: '0.08em', color: '#e9edf2', background: '#0d1118cc', padding: '0.25rem 0.6rem', borderRadius: '0.5rem', pointerEvents: 'none', display: 'none' })
    root.append(hud)
  }

  // ---- what can be shot --------------------------------------------------------------------------
  function targets() {
    const out = [], c = car, r2 = (RANGE + 8) ** 2
    const near = (x, z) => (x - c.x) ** 2 + (z - c.z) ** 2 < r2
    if (traffic)
      for (let i = 0; i < traffic.n; i++) {
        if (!near(traffic.x[i], traffic.z[i]) || traffic.wrecked?.[i]) continue
        const k = traffic.kind[i], id = 't' + i
        // A new car in the slot of one that was shot (a different look, or that one was disabled and this
        // one drives): its wear starts clean.
        if (marked.has(id) && (marked.get(id) !== sigOf(i) || gun.state?.(id)?.disabled)) { gun.forget?.(id); marked.delete(id) }
        out.push({ id, i, x: traffic.x[i], z: traffic.z[i], h: traffic.h[i], length: trafficLength[k] ?? 4.5, width: WIDTH[k] ?? 1.8, kind: 'traffic', unit: k === 5 })
      }
    for (const [list, kind] of [[chase?.units ?? [], 'unit'], [hunters?.units ?? [], 'hunter']])
      for (const u of list) {
        const uc = u.car
        if (!uc || u.gone || u.role === 3 || !near(uc.x, uc.z)) continue
        out.push({ id: idOfUnit(u), u, x: uc.x, z: uc.z, h: uc.h, length: 4.8, width: 1.9, kind, unit: kind === 'unit' && !u.firm, armour: HEAVY.has(u.kind) ? 0.6 : 0.1, tyres: u.kind === 'rhino' || u.kind === 'military' ? 'solid' : 'normal' })
      }
    if (convoy)
      for (const v of convoy.vehicles) {
        if (!near(v.x, v.z)) continue
        // The van's tough tyres go to gunplay as they are: it counts the hits a flat takes (TOUGH_HITS).
        out.push({ id: v.id, v, x: v.x, z: v.z, h: v.h, length: v.length, width: v.width, kind: v.kind, armour: v.armour, tyres: v.tyres })
      }
    if (walkers?.people)
      walkers.people.forEach((p, i) => {
        if (!(p.state === 'up' || p.state === undefined)) return
        const id = 'p' + i
        // Up again in a slot where somebody was shot: somebody else (walkers.js swaps people into freed slots).
        if (marked.has(id)) { gun.forget?.(id); marked.delete(id) }
        if (near(p.x, p.z)) out.push({ id, x: p.x, z: p.z, person: true })
      })
    for (const t of extra() ?? []) if (t && near(t.x, t.z)) out.push(t)
    return out
  }
  // The aim: the car's heading turned by the mouse. A shot already lined up on something goes where it is
  // aimed (a tyre can be picked off); one that just misses is pulled onto the nearest target within ASSIST:
  // a person's middle, or a vehicle's engine bay, where the spread also finds its front tyre.
  function aimAt(list) {
    const aim = car.h + (aimU - 0.5) * 2 * AIM
    let best = null, bd = ASSIST
    for (const t of list) {
      const d = hypot(t.x - car.x, t.z - car.z)
      if (d < 2 || d > RANGE) continue
      const off = abs(wrapAngle(atan2(t.x - car.x, -(t.z - car.z)) - aim))
      if (off < bd) { bd = off; best = t }
    }
    return { aim, best }
  }
  // Where an assisted shot is pulled to on a target: a person's middle; on a vehicle, the tyre on the
  // shooter's side that is not flat yet, front then rear (two flats stop it: gunplay.js), else the engine bay.
  function aimPoint(t) {
    if (t.person) return [t.x, t.z]
    const L = (t.length ?? 4.4) / 2, W = (t.width ?? 1.8) / 2
    const fx = sin(t.h), fz = -cos(t.h), rx = cos(t.h), rz = sin(t.h)
    const sv = (car.x - t.x) * rx + (car.z - t.z) * rz < 0 ? -1 : 1
    if (t.tyres !== 'solid' && !t.player) {
      const worn = gun.state?.(t.id)?.tyres ?? [0, 0, 0, 0], need = t.tyres === 'tough' ? TOUGH_HITS : 2
      for (const [i, su] of sv < 0 ? [[0, 1], [2, -1]] : [[1, 1], [3, -1]])
        if ((worn[i] ?? 0) < need) { const u = su * L * 0.68; return [t.x + fx * u + rx * sv * W, t.z + fz * u + rz * sv * W] }
    }
    const u = L * 0.56
    return [t.x + fx * u, t.z + fz * u]
  }
  // The whole aim: the mouse's line, then the assist. A line already on a person, a tyre or an engine is
  // left alone (a tyre can be picked off); one that would only meet glass or the boot is pulled onto that
  // vehicle's engine bay; one on nothing is pulled onto the nearest target within ASSIST.
  // -> { aim, muzzle, side, target, mark: [x, z] }
  function solve(list) {
    const pick = aimAt(list)
    const side = wrapAngle(pick.aim - car.h) < -0.25 ? -1 : 1
    const muzzle = muzzleOf({ x: car.x, y: car.y ?? 0, z: car.z, h: car.h }, pick.aim, { side })
    let first = null, fd = Infinity, part = null
    for (const t of list) {
      const r = t.person ? rayPerson(muzzle[0], muzzle[2], pick.aim, t) : rayHit(muzzle[0], muzzle[2], pick.aim, t)
      if (r && r.d < fd) { fd = r.d; first = t; part = t.person ? 'person' : partOf(r).part }
    }
    const keep = first && (part === 'person' || part === 'tyre' || part === 'engine')
    const target = keep ? first : first ?? pick.best
    const p = !keep && target ? aimPoint(target) : null
    const aim = p ? atan2(p[0] - muzzle[0], -(p[1] - muzzle[2])) : pick.aim
    const mark = keep ? [muzzle[0] + sin(aim) * fd, muzzle[2] - cos(aim) * fd] : p ?? [car.x + sin(aim) * 18, car.z - cos(aim) * 18]
    return { aim, muzzle, side, target, mark }
  }
  // The aim ring: one small mesh, made once.
  let ring = null
  if (scene && !low) {
    ring = new THREE.Mesh(new THREE.RingGeometry(0.42, 0.6, 28).rotateX(-PI / 2),
      new THREE.MeshBasicMaterial({ color: 0xffc457, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false, toneMapped: false }))
    ring.renderOrder = 20
    ring.frustumCulled = false
    ring.visible = false
    scene.add(ring)
  }
  const allowed = () => gun.owned && car && !ctxNow.racing && !ctxNow.story && !ctxNow.bust

  function trigger() {
    if (!allowed() || !enabled() || wait > 0) return null
    wait = RATE
    const list = targets(), { aim, muzzle } = solve(list)
    const res = gun.fire({ x: muzzle[0], z: muzzle[2], aim, speed: hypot(car.vx ?? 0, car.vz ?? 0), targets: list, race: !!ctxNow.racing, random })
    if (!res.shot) {
      if (res.reason === 'empty') { cue('gun-empty'); say(gun.ammo ? 'Reloading' : 'Out of rounds. The black market sells them by the box', 2) }
      return res
    }
    cue('gun-fire')
    try { onShot(res) } catch (e) { console.error('gunwork: onShot', e) }
    // What it looks like: to where the round stopped, or as far as it carries.
    const hit = res.hit, kind = hit?.fx ?? null
    const to = hit?.at ? [hit.at.x, hit.fx === 'tyre' ? ground(hit.at.x, hit.at.z) + 0.35 : hit.fx === 'person' ? ground(hit.at.x, hit.at.z) + 1.1 : ground(hit.at.x, hit.at.z) + 0.95, hit.at.z]
      : endOf(muzzle, res.aimed, RANGE, -0.6)
    fx.shot({ from: muzzle, to, hit: kind ?? (hit ? 'metal' : null) })
    // The docket, the investigation, the chase.
    // (world.js filed() tells the investigation too.)
    for (const c of res.charges ?? []) file?.(c)
    // The heat a shot adds, then the floor it sets (raise() adds to the stars there are, so the floor last).
    if (res.heat > 0) raise(res.heat, 6)
    if (res.least > floor(chase?.heat ?? 0)) raise(res.least, res.least)
    if (!res.least && !res.heat) offence(2, res.suppressed ? 85 : 220)
    // Gunfire scatters/aborts active carjacking attackers (hijack.js).
    if (hijackRef && hijackRef.state && hijackRef.state !== 'none') {
      const ab = hijackRef.onGunshot?.({ x: muzzle[0], z: muzzle[2], aim, hit: res.hit })
      if (ab?.name === 'hijack-aborted') {
        cue('hijack-aborted')
        say('Your shots scattered the hijackers!', 4)
      }
    }
    for (const n of res.news ?? []) news(n, list, muzzle, res)
    job?.note?.(res.news ?? [])
    if (hit) struck(hit, list, muzzle)
    return res
  }
  function news(n, list, muzzle, res = null) {
    if (n.type === 'shot') { walkers?.scare?.(n.x, n.z, res?.scareRadius ?? SCARE); cue('shots-fired') }
    else if (n.type === 'tyre') cue('gun-flat')
    else if (n.type === 'reload') cue('gun-reload')
    else if (n.type === 'bailed') { cue('gun-bailed'); say('The driver jumped out and ran', 3) }
    else if (n.type === 'down') cue('gun-down')
  }
  // What a hit does to whoever was hit.
  function struck(hit, list, muzzle) {
    const t = list.find((x) => x.id === hit.id)
    // Another player's car: their game traces the shot and applies it.
    if (!t || t.player || hit.remote) return
    if (t.person) {
      marked.set(t.id, 'down')
      if (walkers?.people?.[+t.id.slice(1)]?.crime) cue('crook-down') // one of the criminals (crimes.js)
      walkers?.fell?.(hit.at.x, hit.at.z, 1.5, { x: muzzle[0], z: muzzle[2] })
      walkers?.scare?.(hit.at.x, hit.at.z, 45)
      return
    }
    if (t.i !== undefined && traffic) {
      const i = t.i
      marked.set(t.id, sigOf(i))
      if (hit.flat) traffic.v[i] *= 0.5
      if (hit.disabled) {
        const v = traffic.v[i]
        traffic.knock?.(i, sin(traffic.h[i]) * v * 0.5, -cos(traffic.h[i]) * v * 0.5, 0)
        traffic.wrecked[i] = 1
        if (traffic.harm) traffic.harm[i] = 1
        traffic.timer[i] = 120
        traffic.wrecks++
        walkers?.scare?.(traffic.x[i], traffic.z[i], 40)
      }
    } else if (t.u) {
      const uc = t.u.car
      if (hit.flat) { uc.vx *= 0.6; uc.vz *= 0.6 }
      if (hit.disabled) { uc.damage = 1; t.u.byPlayer = true }
    } else if (t.v) {
      if (convoy) convoy.engaged = true
      if (hit.flat) t.v.flats++
      if (hit.disabled) t.v.disabled = true
    }
  }

  // ---- hold-ups ----------------------------------------------------------------------------------
  function offerJob() {
    const mine = { until: time + 90, id: null }
    offer = mine
    const reply = (choice) => {
      if (offer !== mine) { if (choice === 'in') say('Two-Hats: “Too late. The van has gone past.”', 4); return }
      offer = null
      if (choice === 'in') startCash().catch((e) => console.error('gunwork: hold-up', e))
    }
    mine.id = cases?.text?.('Two-Hats', 'A Kluis van does its round near you in a few minutes. The escort car is the problem. You in?',
      [{ id: 'in', text: 'I’m in.' }, { id: 'out', text: 'Not tonight.' }], reply)
  }
  // Returns what happened: 'started', or why not. crew: { network, name, vehicle, take(items) }, a rival's runner
  // instead of the van (tradeLife.js): no escort, and what is in his boot goes to take().
  async function startCash(crew = null, { kind = null } = {}) {
    if (!car || convoy) return convoy ? 'under way' : 'no car'
    // Join a main road a few hundred metres ahead, and drive on a couple of kilometres from there.
    const fx0 = sin(car.h), fz0 = -cos(car.h)
    // (The far end may be outside the loaded tiles: the route planner finds the street there itself.)
    const a = nearestRoad(car.x + fx0 * 320, car.z + fz0 * 320, 160) ?? nearestRoad(car.x, car.z, 200)
    const b = a && { x: a.x + fx0 * 1500, z: a.z + fz0 * 1500 }
    const leg = a ? await route({ x: a.x, z: a.z }, b).catch(() => null) : null
    if (!leg?.points || leg.points.length < 4) {
      if (!crew) say('Two-Hats: “The van changed its round tonight. Another time.”', 4)
      return a ? 'no route' : 'no road'
    }
    // A lot can change while the route is planned: the run ended, a race or story drive began.
    if (!alive) return 'gone'
    if (convoy || !car) return 'under way'
    if (ctxNow.racing || ctxNow.story || ctxNow.bust) return 'not now'
    const holdupKind = crew ? 'crew' : (kind === 'convoy' ? 'convoy' : 'cash')
    job = createHoldup(holdupKind, { random, network: crew?.network ?? null })
    // Every cash/convoy run's vehicles are reset so the last run's wear is not this one's.
    for (const v of job.vehicles) gun.forget?.(v.id)
    const path = pathOf(leg.points)
    const vehicles = job.vehicles.map((v) => {
      const mesh = v.role === 'runner' ? buildCar({ ...(factory[crew.vehicle] ?? factory[1] ?? {}), vehicle: crew.vehicle ?? 1, glow: 0 }, { detail: low ? 0 : 1 }) : v.role === 'van'
        ? buildUnit('cashvan') ?? buildCar({ ...(factory[2] ?? {}), vehicle: 2 }, { detail: low ? 0 : 1, covert: '#1c4034' })
        : buildCar({ ...(factory[9] ?? {}), vehicle: 9, wing: 0, glow: 0 }, { detail: low ? 0 : 1, covert: '#1c4034' })
      scene?.add(mesh)
      const s0 = v.id === 'lead' ? ESCORT_GAP * 2 + 8 : v.role === 'escort' ? 0 : ESCORT_GAP + 4
      return { ...v, mesh, s: s0, v: 0, x: 0, z: 0, h: 0, flats: 0, disabled: false }
    })
    convoy = { crew, kind: holdupKind, name: crew ? 'The runner' : holdupKind === 'convoy' ? 'The armored convoy' : 'The van', path, vehicles, alarm: false, over: false, engaged: false, away: 0 }
    for (const v of vehicles) placeVehicle(v, 0)
    if (crew) { say(crew.name + '\'s runner is ahead of you, green on the map. Shoot his tyres, or get across his nose for three seconds', 7); return 'started' }
    say(holdupKind === 'convoy' ? 'Armored Kluis Convoy ahead (2 escorts + vault van). Disable both escorts first — dye-packed cash inside!' : 'The Kluis van is on its round ahead of you, with its escort. Green on the map. Disable the escort first', 6)
    if (file) file('hot-job')
    else cases?.note?.('hot-job')
    return 'started'
  }
  function placeVehicle(v, dt) {
    const p = convoy.path.at(v.s)
    v.x = p.x; v.z = p.z; v.h = p.h
    const hint = Number.isFinite(v.y) ? v.y + 2.5 : Number.isFinite(car?.y) ? car.y + 2.5 : Infinity
    const res = city?.surface ? city.surface(p.x, p.z, hint, surfOut) : null
    const sy = typeof res === 'number' ? res : (res?.y ?? surfOut.y)
    const y = city?.surface && Number.isFinite(sy) ? sy : ground(p.x, p.z)
    v.y = y
    v.mesh.position.set(p.x, y + 0.02, p.z)
    v.mesh.rotation.set(0, -p.h, 0, 'YXZ')
    v.mesh.userData.update?.({ speed: v.v, steer: 0, lights: (ctxNow.night ?? 0) > 0.3, siren: v.role === 'van' && convoy.alarm && !convoy.over, hazard: v.disabled, time, dt })
  }
  function driveConvoy(dt) {
    const van = convoy.vehicles.find((v) => v.role !== 'escort')
    const fast = convoy.alarm ? ALARM_SPEED : VAN_SPEED
    for (const v of convoy.vehicles) {
      // Handed over (or robbed): the crew has walked away and nothing moves. Got away: it drives on.
      const parked = (job && job.stage !== 'tail') || convoy.how === 'done'
      let want = v.disabled || parked ? 0 : fast * (v.flats ? 0.6 : 1)
      if (v.role === 'escort' && van) {
        const targetGap = v.id === 'lead' ? ESCORT_GAP + 2 : -ESCORT_GAP
        const wantS = van.s + targetGap
        want = v.s < wantS - 3 ? want * 1.15 : v.s > wantS + 2 ? want * 0.6 : want
        if (van.disabled) want = min(want, Math.abs(v.s - van.s) > 10 ? 4 : 0)
      }
      // Boxed in: the player's car close across its nose.
      if (car) {
        const f = [sin(v.h), -cos(v.h)], dx = car.x - v.x, dz = car.z - v.z
        const ahead = dx * f[0] + dz * f[1], across = abs(dx * f[1] - dz * f[0])
        if (ahead > 0 && ahead < 9 && across < 2.6) want = 0
      }
      v.v += clamp(want - v.v, -8 * dt, 3 * dt)
      v.s = min(convoy.path.length, v.s + max(0, v.v) * dt)
      placeVehicle(v, dt)
      // Solid to the player.
      if (car) {
        const dx = car.x - v.x, dz = car.z - v.z, d = hypot(dx, dz), r = v.role === 'van' ? 3.1 : 2.6
        if (d < r && d > 1e-3) { car.x = v.x + (dx / d) * r; car.z = v.z + (dz / d) * r }
      }
    }
    // The van made it to the end of its round.
    if (van && van.s >= convoy.path.length - 1 && job && job.stage === 'tail') { const { name, crew } = convoy; finish('lost'); say(name + (crew ? ' is home' : ' made it to the depot'), 4) }
  }
  function finish(how) {
    if (!convoy) return
    convoy.over = true
    convoy.how = how
    convoy.leftAt = time
    job = how === 'done' || how === 'lost' ? null : job
  }
  function clearConvoy() {
    if (!convoy) return
    for (const v of convoy.vehicles) { scene?.remove(v.mesh); v.mesh.userData.dispose?.(); gun.forget?.(v.id) }
    convoy = null
  }
  function holdupFrame(dt) {
    if (!convoy) return
    driveConvoy(dt)
    const van = convoy.vehicles.find((v) => v.role !== 'escort')
    const { crew } = convoy
    const dVan = van ? hypot(van.x - car.x, van.z - car.z) : Infinity
    // The crew notices him when he closes in (or shoots): only then the alarm, and the rule that the van
    // is lost if he falls LOSE_RANGE behind. Until then it is just a van on its round.
    if (!convoy.engaged && dVan < ENGAGE) {
      convoy.engaged = true
      const jamSec = tacticalRef?.alarmJamLeft ?? 0
      if (jamSec > 0 && job?.jamAlarm?.(jamSec)) say('Jammer holding the Kluis van alarm · ' + Math.ceil(jamSec) + ' s head start!', 4)
    }
    // A stopped or robbed van left far behind is called off, so the job ends and new offers come.
    if (job && job.stage !== 'tail' && !convoy.over) {
      convoy.away = dVan > LEFT ? convoy.away + dt : 0
      if (convoy.away > STRANDED) { say((crew ? 'The runner' : 'The Kluis van') + ' was left behind. The job is off', 4); finish('lost') }
    }
    if (job && convoy.engaged) {
      const targetsNow = {}
      for (const v of convoy.vehicles) targetsNow[v.id] = { x: v.x, z: v.z, h: v.h, speed: v.v }
      for (const v of convoy.vehicles) if (v.disabled && !job.isDisabled?.(v.id)) job.note([{ type: 'disabled', id: v.id, kind: v.kind }])
      const jamSec = tacticalRef?.alarmJamLeft ?? 0
      for (const n of job.frame(dt, { car: { x: car.x, z: car.z, speed: hypot(car.vx ?? 0, car.vz ?? 0) }, targets: targetsNow, jammed: jamSec })) {
        if (n.type === 'holdup-alarm') {
          convoy.alarm = true
          cue('holdup-alarm')
          raise(n.heat ?? 2, 5)
          file?.('offence', { level: 3 })
          say(crew ? 'Somebody saw it and called KSS' : 'The van’s alarm is on. KSS knows', 4)
        } else if (n.type === 'holdup-stopped') {
          cue(crew ? 'holdup-crew-giveup' : 'holdup-guard-giveup')
          say(crew ? 'He hands over and walks away. Pull up beside his car and stop' : 'The guards hand over and walk away. Pull up beside the van and stop', 5)
        } else if (n.type === 'holdup-grab') {
          cue('holdup-grab')
          say('Loading the cases  ·  ' + Math.ceil(n.left) + ' s', 1.2)
        } else if (n.type === 'holdup-done') {
          const cash = n.take?.cash ?? 0
          cue('holdup-done')
          if (crew) crew.take?.(n.take?.items ?? [])
          else if (n.take?.dyePack && cash > 0) {
            pendingDye = { amount: cash, title: convoy.name }
            const hasFront = !!(empire?.fronts?.some?.((f) => f.owned) || empire?.owned?.length)
            say('Dye-packed cash grabbed (' + money(cash) + ')! ' + (hasFront ? 'Launder at an owned front for 100%, or fence now (−25%)' : 'No Empire front owned — fence it (−25% cut) or buy a front to wash 100%'), 7)
          } else {
            if (cash) pay(cash, 'Kluis van')
            say('The cases are in the boot  ·  ' + money(cash) + '. Now get away', 6)
          }
          finish('done')
        } else if (n.type === 'holdup-lost') {
          cue('holdup-lost')
          say((crew ? 'The runner' : 'The Kluis van') + ' got away', 4)
          finish('lost')
        }
      }
      // The escort shoots back while Sbu is close.
      if (job)
        for (const sh of shooters(job, targetsNow)) {
          const blows = incoming({ ...sh, x: sh.x, z: sh.z }, { x: car.x, z: car.z, h: car.h, speed: hypot(car.vx ?? 0, car.vz ?? 0) }, dt, { random, glass: glass(), armour: armour() })
          for (const b of blows) {
            const from = muzzleOf({ x: sh.x, y: ground(sh.x, sh.z), z: sh.z, h: sh.h ?? 0 }, atan2(car.x - sh.x, -(car.z - sh.z)), { side: -1 })
            fx.shot({ from, to: [car.x + (random() - 0.5), (car.y ?? 0) + 1, car.z + (random() - 0.5)], hit: b.held ? 'glass' : 'metal' })
            cue('gun-far', { distance: hypot(car.x - sh.x, car.z - sh.z) })
            if (b.held) cue('gun-held')
            else { hurt(b); cue('gun-incoming') }
          }
        }
    }
    // Over: the vehicles stay until the player is well away.
    if (convoy?.over && time - convoy.leftAt > 5) {
      const far = convoy.vehicles.every((v) => hypot(v.x - car.x, v.z - car.z) > 250)
      if (far || time - convoy.leftAt > 240) clearConvoy()
    }
  }

  return {
    gun,
    fx,
    get job() { return job },
    get marks() { return convoy && !convoy.over ? convoy.vehicles.map((v) => ({ x: v.x, z: v.z, h: v.h, role: v.role, colour: v.role !== 'escort' ? '#2fbf71' : '#9fe8c0' })) : [] },
    pointer(u) { if (Number.isFinite(u)) aimU = clamp(u, 0, 1) },
    // Offer a hold-up now (a text from Two-Hats), if the gun is owned and none is under way.
    offer() { if (gun.owned && !convoy && !offer) offerJob() },
    // Start the cash hold-up now, without the text: a Promise of 'started' or why not.
    start: () => startCash().catch((e) => 'failed: ' + e.message),
    // Start the 3-vehicle Armored Convoy Escort Heist (dye-packed cash!).
    startConvoy: () => startCash(null, { kind: 'convoy' }).catch((e) => 'failed: ' + e.message),
    // A rival's runner, the same way.
    runner: (crew) => startCash(crew).catch((e) => 'failed: ' + e.message),
    setHijack(j) { hijackRef = j },
    setTactical(t) { tacticalRef = t },
    get pendingDye() { return pendingDye ? { ...pendingDye } : null },
    launderDye(method = 'fence', { hasFront = false } = {}) {
      if (!pendingDye) return { ok: false, reason: 'none' }
      const frontOk = hasFront || !!(empire?.fronts?.some?.((f) => f.owned) || empire?.owned?.length)
      const res = settleDyeCash(pendingDye.amount, method, { hasFront: frontOk })
      if (!res.ok) return res
      pendingDye = null
      pay(res.net, res.method === 'front' ? 'Kluis convoy cash (laundered)' : 'Kluis convoy cash (fenced)')
      say(res.method === 'front' ? 'Dye-pack cash cleaned at your front · +' + money(res.net) : 'Fenced stained cash · +' + money(res.net) + ' (−' + money(res.fee) + ' cut)', 5)
      return res
    },
    get busy() { return !!convoy || !!offer },
    trigger,
    buyAmmo(wallet) { return gun.buyAmmo(wallet) },
    buyMod(id, wallet) { return gun.buyMod(id, wallet) },
    frame(dt, ctx = {}) {
      const step = clamp(+dt || 0, 0, 0.1)
      ctxNow = ctx
      car = ctx.car ?? car
      time += step
      wait = max(0, wait - step)
      // The black market's pistol becomes the gun.
      if (!gun.owned && owns('pistol')) { gun.give(); say('The pistol is under the seat. Left mouse button or Enter to shoot', 5) }
      // In the pockets too (once a run), so a search can find it and take it (inventory.js 'firearm').
      if (!gun.owned) pocketed = false
      else if (!pocketed) { pocketed = true; try { pocket('pistol') } catch {} }
      for (const n of gun.frame(step)) if (n.type === 'reload') cue('gun-reload')
      fx.frame(step)
      if (hud) {
        const show = gun.owned && !ctx.racing && !ctx.story && !ctx.bust
        hud.style.display = show ? '' : 'none'
        const tags = [gun.mods.suppressor && 'SIL', gun.ammoType === 'ap' && 'AP'].filter(Boolean)
        const tagTxt = tags.length ? ` [${tags.join('·')}]` : ''
        if (show) hud.textContent = gun.reloading ? `PISTOL${tagTxt}  ·  RELOADING` : `PISTOL${tagTxt}  ${gun.mag} / ${gun.ammo - gun.mag}`
      }
      if (ring) {
        const show = !!car && allowed() && enabled() && !gun.reloading
        ring.visible = show
        if (show) {
          const { mark, target } = solve(targets())
          ring.position.set(mark[0], ground(mark[0], mark[1]) + 0.06, mark[1])
          ring.material.color.set(target ? 0xffc457 : 0xdfe6ee)
          ring.material.opacity = target ? 0.9 : 0.35
          ring.scale.setScalar(target ? 1 + 0.12 * sin(time * 9) : 0.8)
        }
      }
      if (!car || !step) return
      // A hold-up offer now and then, in free roam with the gun.
      const free = gun.owned && !ctx.racing && !ctx.story && !ctx.bust && !ctx.job && !(chase?.heat > 0)
      if (offer && time > offer.until) { cases?.close?.(offer.id); offer = null }
      if (free && !convoy && !offer && (offerIn -= step) <= 0) { offerIn = AGAIN[0] + random() * (AGAIN[1] - AGAIN[0]); offerJob() }
      if (ctx.racing || ctx.story) { if (convoy) { job = null; clearConvoy() } return }
      if (ctx.bust) return
      holdupFrame(step)
    },
    dispose() {
      alive = false
      offer = null
      if (ring) { scene?.remove(ring); ring.geometry.dispose(); ring.material.dispose() }
      clearConvoy()
      fx.dispose()
      hud?.remove()
    },
  }
}