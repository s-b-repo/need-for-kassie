// Crimes you can stop. Now and then, ahead of the car, somebody is being robbed: a hijacking, a mugging, a phone
// snatched, a smashed window, a shop with a runner, cable thieves, wheels coming off a parked car, a television
// leaving a house. What you can do about it:
//
//   drive at them    a crook the car knocks over has been stopped, and it is no offence (world.js asks struck())
//   hoot or whistle  some lose their nerve and run with nothing
//   ram the getaway  hijackers who get the car drive off in it; hit it and they are out and running
//   stop beside      whoever was robbed, once it is over, and help: a thank-you, and it counts
//   nothing          and they get away with it
//
// Everyone is invented, no weapon is shown, and what a crook looks like is drawn at random.
//
//   const crimes = createCrimes({ scene, city, ground, random, walkers, bubbles, buildCar, looks, storage, say, pay, cue })
//     looks()  a build for a parked car
//   crimes.frame(dt, { car, busy, often })    before walkers.update. often: 1, or more where it is dark
//   crimes.struck(hit)      a walkers.hits entry of the player's: true when it was a crook, so not an offence
//   crimes.alarm(car, how)  'hoot' | 'whistle': how many crooks heard it
//   crimes.spawn(id, x, z), crimes.live, crimes.state { stopped, helped, rank, title }, crimes.clear(), crimes.dispose()
import * as THREE from './three.module.min.js'
import { along } from './roam.js'

// A drum of cable, and a television under somebody's arm.
export function loot(kind) {
  const g = new THREE.Group(), mat = (color, roughness = 0.6) => new THREE.MeshStandardMaterial({ color, roughness })
  const add = (geo, m, x, y, z, rx = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.x = rx; o.castShadow = true; g.add(o) }
  if (kind === 'reel') {
    const wood = mat(0x8a6a42, 0.9)
    for (const z of [-0.3, 0.3]) add(new THREE.CylinderGeometry(0.52, 0.52, 0.06, 20), wood, 0, 0.52, z, PI / 2)
    add(new THREE.CylinderGeometry(0.36, 0.36, 0.55, 18), mat(0x15161a, 0.5), 0, 0.52, 0, PI / 2)
    add(new THREE.CylinderGeometry(0.09, 0.09, 0.72, 10), mat(0xb5662e, 0.35), 0, 0.52, 0, PI / 2)
  } else {
    add(new THREE.BoxGeometry(0.98, 0.58, 0.05), mat(0x101114, 0.4), 0, 0.3, 0)
    add(new THREE.PlaneGeometry(0.93, 0.53), mat(0x1c222b, 0.08), 0, 0.3, 0.027)
  }
  return g
}

const { sin, cos, hypot, atan2, floor, min, max, abs, PI } = Math
export const KEY = 'need-for-kassie:street-hero:1'
export const GAP = [50, 110] // seconds between crimes
export const SEEN = 120 // metres from the car at which a crime starts to run its course
export const NOISE = 38 // metres at which crooks hear a hoot or a whistle
export const HELP = 9, HELPING = 1.6 // metres from whoever was robbed, and seconds standing still, to help
export const LOST = 240 // metres at which it is left behind
export const RANKS = [[0, 'Just driving past'], [3, 'Good Samaritan'], [10, 'Street guardian'], [25, 'One-car neighbourhood watch'], [60, 'The one skelms warn each other about']]
export const rankOf = (n) => RANKS.filter(([at]) => n >= at).length - 1
export const ROADSIDE_PATCH_CD = 180
export const ROADSIDE_PATCH_HEAL = 0.35
export const HERO_PERKS = [
  { rank: 1, rankNumber: 2, id: 'roadsidePatch', title: 'Grateful Mechanic', desc: 'Free roadside patch (restores 35% body damage every 3 min).' },
  { rank: 2, rankNumber: 3, id: 'dispatchAlerts', title: 'Neighbourhood Dispatch', desc: 'Live neighbourhood crime-watch alerts and armed getaway callouts.' },
  { rank: 3, rankNumber: 4, id: 'courtWitness', title: 'Court Character Witness', desc: '+15 magistrate points via Hero Reference Letters in court.' },
  { rank: 4, rankNumber: 5, id: 'shopDiscount', title: 'Kasi Protector', desc: '10% Kasi Protector discount at workshops, parts and crew stores.' },
]
export function heroPerks(stoppedOrRank = 0, { isRank = false } = {}) {
  const rank = isRank ? max(0, min(RANKS.length - 1, floor(+stoppedOrRank || 0))) : rankOf(max(0, floor(+stoppedOrRank || 0)))
  const unlocked = HERO_PERKS.filter((p) => rank >= p.rank)
  return {
    rank,
    rankNumber: rank + 1,
    title: RANKS[rank][1],
    roadsidePatch: rank >= 1,
    dispatchAlerts: rank >= 2,
    courtWitness: rank >= 3 ? 15 : 0,
    shopDiscount: rank >= 4 ? 0.1 : 0,
    unlocked,
  }
}
const ACT = { still: 0, phone: 1, talk: 2, fold: 3, film: 4, dance: 5, point: 6, shock: 7 }
const ANY = ['man', 'worker', 'woman', 'lady', 'youth', 'locs', 'strong', 'heavy', 'scrawny', 'hoodie', 'braids']

// cast: [role, along the pavement, away from the road (m; under 0 is in the gutter), facing (a role, 'car' the parked
// one, 'road' or 'wall'), pose, figures]. A role that starts with 'crook' is one. time: seconds until they have
// what they came for. car: how the parked car stands. flee: 'car' they drive off in it, 'foot'. pay: [least, most].
export const CRIMES = {
  hijack: {
    title: 'Hijacking', time: 17, car: true, flee: 'car', pay: [1400, 2400],
    cast: [['victim', 0.6, 0.5, 'crook1', 'shock', ANY], ['crook1', 0.4, -0.6, 'victim', 'point', ANY], ['crook2', 1.6, -3.1, 'car', 'point', ANY]],
    lines: { victim: ['Take it! Just take it!', 'My child’s seat is in the back!', 'Vimbani! Help!', 'It is not even paid off!'], crook: ['Keys! Now!', 'Out! Out! Out!', 'Where is the tracker?', 'Which one is reverse?'] },
    lost: 'The hijackers got away with the car', saved: 'Hijacking stopped',
  },
  mugging: {
    title: 'Mugging', time: 13, flee: 'foot', pay: [500, 950],
    cast: [['victim', 0, 0.8, 'crook1', 'shock', ANY], ['crook1', 1.1, 0.6, 'victim', 'point', ANY], ['crook2', -1, 0.4, 'victim', 'fold', ANY]],
    lines: { victim: ['I only have R40 and a loyalty card!', 'Please, that’s my rent', 'Somebody! Hey! HELP!'], crook: ['Phone. Wallet. Watch', 'Don’t shout, just pay', 'Is this phone from 2009?'] },
    lost: 'The muggers got away', saved: 'Mugging stopped',
  },
  snatch: {
    title: 'Phone snatched', time: 2.5, flee: 'foot', pay: [400, 800],
    cast: [['victim', 0, 0.4, 'crook1', 'phone', ANY], ['crook1', 1.3, 0, 'victim', 'still', ANY]],
    lines: { victim: ['Vimba! Vimba! My phone!', 'I was on hold for an HOUR on that phone!', 'Catch that one! Catch them!'], crook: ['Thanks for the upgrade!', 'It was ringing for me!', 'Finders keepers!'] },
    lost: 'The phone is gone', saved: 'Phone back with its owner',
  },
  smash: {
    title: 'Smash-and-grab', time: 7, car: true, flee: 'foot', pay: [450, 900], sound: 'glass',
    cast: [['victim', -3, 0.6, 'car', 'shock', ANY], ['crook1', 0.9, -0.5, 'car', 'point', ANY]],
    lines: { victim: ['That’s my laptop! And my LUNCH!', 'I was inside for ONE minute!', 'Hey! That window was new!'], crook: ['It was open. Now', 'I’m checking your insurance!', 'Who leaves a bag on a seat?'] },
    lost: 'The bag from the car is gone', saved: 'Smash-and-grab stopped',
  },
  shoplift: {
    title: 'Shoplifter', time: 1.5, flee: 'foot', chase: true, pay: [350, 700],
    cast: [['victim', -2.4, 1, 'crook1', 'point', ANY], ['crook1', 0.6, 0.3, 'road', 'still', ANY]],
    lines: { victim: ['That’s not how “buy one get one” works!', 'Come back with my polony!', 'Stop! Slip! You need a SLIP!'], crook: ['Put it on my account!', 'It’s a free sample!', 'I’ll bring it back tomorrow!'] },
    lost: 'The shoplifter got away, with the polony', saved: 'Shoplifter caught',
  },
  cable: {
    title: 'Cable thieves', time: 20, flee: 'foot', pay: [700, 1300], reel: true,
    cast: [['crook1', 0, 0.9, 'wall', 'point', ANY], ['crook2', 1.4, 0.7, 'crook1', 'talk', ANY], ['victim', -7, 0.8, 'crook1', 'phone', ANY]],
    lines: { victim: ['There goes stage six!', 'My freezer has meat in it, man!', 'Hello, control room? Hello? …Hold music'], crook: ['Is it the red one or the blue one?', 'We’re from the municipality. Honest', 'Pull! Not THAT one!'] },
    lost: 'The cable is gone, and so are the lights', saved: 'Cable thieves stopped',
  },
  wheels: {
    title: 'Wheel thieves', time: 16, car: true, flee: 'foot', pay: [550, 1000],
    cast: [['crook1', 1.5, -0.6, 'car', 'point', ANY], ['crook2', -1.6, -0.5, 'car', 'point', ANY], ['victim', -6, 0.9, 'car', 'shock', ANY]],
    lines: { victim: ['I am STILL PAYING for those!', 'At least leave me one!', 'Those are eighteens! EIGHTEENS!'], crook: ['Lefty loosey!', 'Free tyre rotation!', 'Bricks, bricks, where are the bricks?'] },
    lost: 'The car is on bricks', saved: 'The wheels stay on',
  },
  burglar: {
    title: 'Burglar', time: 3, flee: 'foot', chase: true, pay: [450, 900], tv: true,
    cast: [['victim', -2.8, 1.2, 'crook1', 'point', ANY], ['crook1', 0.4, 0.4, 'road', 'still', ANY]],
    lines: { victim: ['That’s my TV! The match starts at three!', 'And they took the remote!', 'Voetsek with my flat screen!'], crook: ['I’m the repair man!', 'It’s going to a better home!', 'You weren’t even watching it!'] },
    lost: 'The television is gone', saved: 'The television is going home',
  },
  getaway: {
    title: 'Armed getaway', time: 14, car: true, flee: 'car', armed: true, pay: [2200, 3600],
    cast: [['victim', 0.6, 0.5, 'crook1', 'shock', ANY], ['crook1', 0.4, -0.6, 'victim', 'point', ANY], ['crook2', 1.6, -3.1, 'car', 'point', ANY]],
    lines: { victim: ['They took the shop cash box!', 'Watch out — they are armed!', 'Stop that car!'], crook: ['Floor it! Floor it!', 'Back off or we shoot!', 'Lose this hero!'] },
    lost: 'The armed getaway crew escaped', saved: 'Armed getaway stopped',
  },
}
const RUNS = ['The hooter! It’s the hooter! Run!', 'Leave it! LEAVE IT!', 'Too much noise! Go, go!', 'I told you today was a bad day!', 'My mother is going to hear about this!']
const STAYS = ['Hoot somewhere else!', 'Mind your own business!', 'Drive on, hero!', 'You didn’t see anything!']
const DOWN = ['Eish… my everything', 'Okay. Okay. I’ll get a job', 'Did you SEE that car?', 'I want my lawyer. And my shoe', 'Tell them I fought back', 'You could have hooted!', 'I’m retiring', 'It was his idea!']
const THANKS = ['You are a STAR! Thank you!', 'Ngiyabonga! Thank you!', 'My hero drives like a maniac. Good!', 'You’re invited to Sunday lunch. Every Sunday', 'I thought nobody would stop', 'God bless you and that bumper', 'Your next kota is on me', 'They came for me and YOU came for them!']
const COMFORT = ['Thank you for stopping. Nobody stops', 'I’m okay. I’m okay. Just stay a minute', 'You phoned it in? Thank you, my friend', 'It’s only things. But thank you', 'My hands are still shaking. Thank you']
const WRONG = ['I’m the VICTIM! The VICTIM!', 'Not ME! THEM!', 'First they rob me and then YOU?']
const LEFT = ['Everybody just drives past…', 'You saw it! You SAW it!', 'And nobody did a thing']

const OUT = ['Out! Run!', 'My neck! Run!', 'Who gave them a LICENCE? Run!']
// Everything said here, for the voices (tools/street_voices.mjs).
export const SPOKEN = {
  crook: [...Object.values(CRIMES).flatMap((d) => d.lines.crook), ...RUNS, ...STAYS, ...DOWN, ...OUT],
  victim: [...Object.values(CRIMES).flatMap((d) => d.lines.victim), ...THANKS, ...COMFORT, ...WRONG, ...LEFT],
}

export function createCrimes({ scene, city, ground, random = Math.random, walkers, bubbles, buildCar = null, looks = () => ({}), storage = null, say = () => {}, pay = () => {}, cue = () => {}, thing = loot } = {}) {
  let wait = 25, car = null, stopped = 0, helped = 0, serial = 0, lastPatchAt = -Infinity, clock = 0
  const live = [], bag = [], marks = []
  // Who is who, over their heads: red for a crook, green for whoever needs help.
  const cone = new THREE.ConeGeometry(0.17, 0.34, 4).rotateX(PI), paint = { red: new THREE.MeshBasicMaterial({ color: 0xff3b30, toneMapped: false }), green: new THREE.MeshBasicMaterial({ color: 0x35d07f, toneMapped: false }) }
  function mark() {
    let n = 0
    const put = (p, colour) => {
      const m = marks[n] ?? (marks.push(new THREE.Mesh(cone, paint.red)), scene.add(marks[n]), marks[n])
      n++
      m.visible = true; m.material = paint[colour]
      m.position.set(p.x, (p._y ?? ground(p.x, p.z)) + 2.35 * p.size + 0.07 * sin(4 * (live[0]?.age ?? 0)), p.z)
      m.rotation.y = 1.5 * (live[0]?.age ?? 0)
    }
    for (const c of live) {
      if (!c.told) continue
      if (c.phase !== 'over') { for (const p of c.crooks) if (isUp(p) && p.crime) put(p, 'red') }
      else if (c.victim?.crime && isUp(c.victim) && !c.helped && !c.wronged) put(c.victim, 'green')
      if (c.ride?.moving) put({ x: c.ride.x, z: c.ride.z, size: 0.9 }, 'red')
    }
    for (let i = n; i < marks.length; i++) marks[i].visible = false
  }
  try { const s = JSON.parse(storage?.getItem(KEY) ?? 'null'); stopped = max(0, floor(+s?.stopped || 0)); helped = max(0, floor(+s?.helped || 0)) } catch {}
  const save = () => { try { storage?.setItem(KEY, JSON.stringify({ stopped, helped })) } catch {} }
  const pick = (a) => a[floor(random() * a.length) % a.length]
  const heading = (p, t) => atan2(t.x - p.x, p.z - t.z)
  const wrap = (a) => atan2(sin(a), cos(a))
  const fits = (e) => e && !e.dead && e.kind >= 3 && e.kind <= 7 && !e.lift && !(e.flags & (4 | 8 | 16 | 64)) && e.len > 45
  const no = () => false
  const isUp = (p) => p.state === 'up' && !p.gone
  // Beside street e, s metres along it: v metres in from the edge of the pavement, on one side.
  const place = (e, s, side, v) => { const a = along(e, s, {}), k = e.width / 2 + 1.45 + v; return { x: a.x - cos(a.h) * side * k, z: a.z - sin(a.h) * side * k, h: a.h } }
  const clear = (e, p) => { if (city.inBuilding(p.x, p.z)) return false; const r = city.nearestRoad(p.x, p.z, 12, (q) => q !== e && !q.dead); return !r || r.d > r.e.width / 2 + 0.3 }

  // Somebody standing where they are until told otherwise. Slow to notice a car, being busy.
  function stand(p, face, act) { p.path = [{ x: p.x, z: p.z, go: no }]; p.leg = 0; p.face = face; p.act = ACT[act] ?? 0 }
  function person(c, role, at, act, figures) {
    const p = walkers.send(c.e, [{ x: at.x, z: at.z }], { figure: pick(figures) })
    if (!p) return null
    p.crime = c.key; p.crimeRole = role
    if (role !== 'victim') p.reflex = 1.4
    stand(p, at.h, act)
    p.h = at.h
    return p
  }
  // Out of the world: walkers.js drops whoever's street has gone.
  const vanish = (p) => { p.e = { dead: true } }
  // An ordinary passer-by again, off at a run or at their own pace.
  function let_go(p, fright = 0) {
    if (!p || p.gone) return
    p.crime = p.crimeRole = null; p.path = null; p.act = 0; p.face = null
    if (p.state === 'up') { p.fear = max(0.01, fright); p.delay = 0; p.think = 0; p.fx = car?.x ?? p.x; p.fz = car?.z ?? p.z }
  }
  // Along the gutter, where a car can follow, for as far as the street goes.
  function run(c, p, dir, v = -1.9) {
    const h = city.nearestRoad(p.x, p.z, 30, (q) => q === c.e), path = [{ x: p.x, z: p.z }]
    let s = h?.e === c.e ? h.s : c.s
    for (let n = 0; n < 40; n++) {
      s += dir * 4
      if (s < 5 || s > c.e.len - 5) break
      const q = place(c.e, s, c.side, v)
      if (city.inBuilding(q.x, q.z)) break
      path.push({ x: q.x, z: q.z, run: true })
    }
    p.act = 0; p.face = null; p.wait = 0
    if (path.length < 3) { p.path = null; p.fear = 9; p.delay = 0; p.think = 0; p.fx = car.x; p.fz = car.z } else { p.path = path; p.leg = 1 }
    p.off = true
  }

  function setOut(id, x, z) {
    const def = CRIMES[id], hit = def && city.nearestRoad(x, z, 70, fits)
    if (!hit || !fits(hit.e)) return null
    const e = hit.e, s = max(14, min(e.len - 14, hit.s)), first = random() < 0.5 ? 1 : -1
    for (const side of [first, -first]) {
      const spots = {}
      let ok = true
      for (const [role, u, v] of def.cast) { const p = place(e, s + u, side, v); if (!clear(e, p)) { ok = false; break } spots[role] = p }
      const mid = place(e, s, side, 0.4)
      // Where there are houses or shops, not out in the veld.
      if (!ok || !city.cell(floor(mid.x / 25), floor(mid.z / 25))?.walls.length) continue
      const c = { id, def, key: 'crime' + ++serial, e, s, side, x: mid.x, z: mid.z, age: 0, t: 0, phase: 'on', told: false, crooks: [], victim: null, down: 0, scared: 0, away: 0, still: 0, line: 1.2, ride: null, props: [] }
      if (def.car) {
        const at = place(e, s, side, -2.75)
        // The way the traffic on that side goes: they keep left.
        c.ride = { x: at.x, z: at.z, h: side > 0 ? at.h : at.h + PI, v: 0, mesh: null, moving: false, e, s, dir: side > 0 ? 1 : -1 }
      }
      for (const [role, , , face, act, figures] of def.cast) {
        const at = spots[role], road = at.h + (side * PI) / 2
        const to = face === 'car' ? c.ride : spots[face]
        const p = person(c, role, { ...at, h: to ? heading(at, to) : face === 'wall' ? at.h - (side * PI) / 2 : road }, act, figures)
        if (!p) { for (const q of [...c.crooks, c.victim]) if (q) vanish(q); return null }
        if (role === 'victim') c.victim = p
        else c.crooks.push(p)
      }
      if (c.ride && buildCar) {
        c.ride.mesh = buildCar(looks())
        scene.add(c.ride.mesh)
      }
      if (thing && (def.reel || def.tv)) { const m = thing(def.reel ? 'reel' : 'tv'); if (m) { scene.add(m); c.props.push(m) } }
      live.push(c)
      draw(c, 0)
      return c
    }
    return null
  }
  function draw(c, dt) {
    const r = c.ride
    if (r?.mesh) {
      r.mesh.position.set(r.x, ground(r.x, r.z) + 0.07, r.z)
      r.mesh.rotation.set(0, -r.h, 0, 'YXZ')
      r.mesh.userData.update?.({ speed: r.v, steer: 0, lights: r.moving, siren: false, time: c.age, dt })
    }
    // A reel stands by the first of them, a television is under the arm of whoever is carrying it.
    for (const m of c.props) {
      const p = c.crooks[0]
      if (!p || p.gone) { m.visible = false; continue }
      if (c.def.tv && isUp(p) && p.crime) { m.position.set(p.x + cos(p.h) * 0.36, (p._y ?? ground(p.x, p.z)) + 0.62, p.z + sin(p.h) * 0.36); m.rotation.y = PI / 2 - p.h }
      else if (!m.userData.set) { m.userData.set = true; m.position.set(p.x + 0.9 * cos(p.h), ground(p.x, p.z), p.z + 0.9 * sin(p.h)); m.rotation.y = -p.h }
    }
  }
  function strike(c) {
    if (c.ride?.mesh) { scene.remove(c.ride.mesh); c.ride.mesh.userData.dispose?.(); c.ride.mesh = null }
    for (const m of c.props) { scene.remove(m); m.traverse?.((o) => { o.geometry?.dispose?.(); o.material?.dispose?.() }) }
    for (const p of [...c.crooks, c.victim]) if (p?.crime === c.key) let_go(p)
    live.splice(live.indexOf(c), 1)
  }
  const speak = (p, list, mood = '') => { if (p && !p.gone && hypot(p.x - car.x, p.z - car.z) < 60) bubbles?.say(p, pick(list), '', mood) }

  // They have what they came for, or have lost their nerve.
  function bolt(c, empty = false) {
    if (c.phase !== 'on') return
    c.phase = 'flee'; c.t = 0; c.empty = empty
    const dir = hypot(...diff(place(c.e, min(c.e.len, c.s + 8), c.side, 0), car)) > hypot(...diff(place(c.e, max(0, c.s - 8), c.side, 0), car)) ? 1 : -1
    if (!empty && c.def.flee === 'car' && c.ride && c.crooks.every(isUp)) {
      for (const p of c.crooks) vanish(p)
      c.inside = c.crooks.length; c.crooks = []
      Object.assign(c.ride, { moving: true, v: 1 })
      say('They have the car! Ram it to stop them', 5)
      return
    }
    c.crooks.forEach((p, i) => { if (isUp(p)) run(c, p, c.crooks.length > 1 && i ? -dir : dir, -1.9 - 0.5 * i) })
    if (c.def.chase && !empty && c.victim && isUp(c.victim)) run(c, c.victim, dir, 0.2)
  }
  const diff = (p, q) => [p.x - q.x, p.z - q.z]

  // The stolen car: along its street, on at every corner, faster than is wise.
  function drive(c, dt) {
    const r = c.ride
    const topV = c.def.armed ? 20 : 15
    const accel = c.def.armed ? 4.5 : 3.2
    r.v = min(topV, r.v + accel * dt)
    r.s += r.dir * r.v * dt
    if (c.def.armed && car && hypot(r.x - car.x, r.z - car.z) < 55) {
      c.shotIn = (c.shotIn ?? 2.2) - dt
      if (c.shotIn <= 0) {
        c.shotIn = 2.6
        cue('crime-shots', { x: r.x, z: r.z, id: c.id })
        say('Warning shots from the getaway car! Ram them off the road', 3)
      }
    }
    if (r.s < 0 || r.s > r.e.len) {
      const node = city.nodes.get(r.s < 0 ? r.e.a : r.e.b), next = node?.edges.filter((q) => q !== r.e && !q.dead && q.kind <= 7 && !(q.flags & 4)) ?? []
      if (!next.length) { r.s = max(0, min(r.e.len, r.s)); r.dir *= -1; r.v = 2 }
      else { const q = pick(next), from = q.a === node.key; r.e = q; r.s = from ? 0.01 : q.len - 0.01; r.dir = from ? 1 : -1; r.v *= 0.7 }
    }
    const a = along(r.e, r.s, {}), h = a.h + (r.dir < 0 ? PI : 0), off = r.e.width / 4
    const x = a.x - cos(h) * off, z = a.z - sin(h) * off, k = 1 - Math.exp(-5 * dt)
    r.x += (x - r.x) * min(1, k * 1.6); r.z += (z - r.z) * min(1, k * 1.6)
    r.h += wrap(h - r.h) * k
  }
  // The player's car against the one in the scene: it is pushed off it, and a hard one ends a getaway.
  function bump(c) {
    const r = c.ride
    if (!r || (car.deck ?? 0) > 2.5) return
    let hit = null
    // Two circles along each car: near enough for a shove.
    for (const a of [-1.15, 1.15]) for (const b of [-1.15, 1.15]) {
      const dx = car.x + sin(car.h) * a - r.x - sin(r.h) * b, dz = car.z - cos(car.h) * a - r.z + cos(r.h) * b, d = hypot(dx, dz)
      if (d < 1.85 && (!hit || d < hit.d)) hit = { d, nx: d > 0.01 ? dx / d : 1, nz: d > 0.01 ? dz / d : 0 }
    }
    if (!hit) return
    const into = -((car.vx - sin(r.h) * r.v) * hit.nx + (car.vz + cos(r.h) * r.v) * hit.nz)
    car.x += hit.nx * (1.85 - hit.d); car.z += hit.nz * (1.85 - hit.d)
    if (into > 0) { car.vx += hit.nx * into * 0.9; car.vz += hit.nz * into * 0.9 }
    if (into > 1.5 && c.age > (c.bumped ?? 0)) { c.bumped = c.age + 0.8; cue('impact', { speed: into }) }
    if (r.moving && into > 3) {
      r.moving = false; r.v = 0
      Object.assign(c, { e: r.e, s: r.s, side: r.dir > 0 ? 1 : -1, x: r.x, z: r.z, t: 0 })
      // Out of both doors and away.
      for (let i = 0; i < (c.inside ?? 0); i++) {
        const side = i ? -1 : 1, at = { x: r.x + cos(r.h) * 1.5 * side, z: r.z + sin(r.h) * 1.5 * side, h: r.h }
        const p = person(c, 'crook' + (i + 1), at, 'still', ANY)
        if (p) { c.crooks.push(p); run(c, p, i ? -r.dir : r.dir, -1.9 - 0.7 * i); speak(p, OUT, 'angry') }
        else c.scared++
      }
      c.inside = 0; c.back = true
      say('You stopped the car. Now get them', 4)
    }
  }
  // It has come to an end: what it was worth, and what is left to do.
  function finish(c) {
    const n = c.down + c.scared + c.away
    c.phase = 'over'; c.t = 0
    const good = c.down > 0 || !!c.back || (!!c.empty && c.scared > 0)
    c.good = good
    cue('crime-over', { id: c.id, good: good && !c.wronged, x: c.x, z: c.z })
    if (good && !c.wronged) {
      const before = rankOf(stopped)
      stopped++; save()
      const [lo, hi] = c.def.pay, share = max(0.35, (c.down + 0.45 * c.scared) / max(1, n)), rank = rankOf(stopped)
      pay(floor(((lo + (hi - lo) * random()) * share * (1 + 0.1 * rank)) / 10) * 10, c.def.saved + (c.down ? '  ·  ' + c.down + ' down' : '  ·  they ran'))
      cue('crime-stopped', { down: c.down })
      if (rank > before) c.rank = RANKS[rank][1]
    } else if (!c.wronged) { say(c.def.lost, 4); if (hypot(c.x - car.x, c.z - car.z) < 60) speak(c.victim, LEFT, 'angry') }
    // Whoever was chasing them stops and waits.
    const p = c.victim
    if (p && isUp(p) && p.crime) { p.fear = 0; stand(p, heading(p, car), good ? 'talk' : 'shock') }
  }

  const api = {
    live,
    get state() { const r = rankOf(stopped); return { stopped, helped, rank: r, title: RANKS[r][1], next: RANKS[r + 1]?.[0] ?? null } },
    get perks() { return heroPerks(stopped) },
    discount(price) {
      const p = max(0, Number(price) || 0)
      const rate = heroPerks(stopped).shopDiscount
      return rate > 0 ? Math.round(p * (1 - rate)) : p
    },
    useRoadsidePatch(targetCar, nowSec = clock) {
      if (!heroPerks(stopped).roadsidePatch) return { ok: false, reason: 'rank' }
      if (!targetCar) return { ok: false, reason: 'car' }
      const left = max(0, lastPatchAt + ROADSIDE_PATCH_CD - nowSec)
      if (left > 0) return { ok: false, reason: 'cooldown', wait: Math.ceil(left) }
      const before = max(0, min(1, +targetCar.damage || 0))
      if (before <= 0.01) return { ok: false, reason: 'clean' }
      targetCar.damage = max(0, Number((before - ROADSIDE_PATCH_HEAL).toFixed(3)))
      lastPatchAt = nowSec
      const healed = Number((before - targetCar.damage).toFixed(3))
      say('Grateful mechanic patched your car at the kerb for free!', 4)
      cue('repair')
      return { ok: true, healed, damage: targetCar.damage }
    },
    dispatchAlert(fromCar = car) {
      if (!heroPerks(stopped).dispatchAlerts) return { ok: false, reason: 'rank' }
      if (live.length) {
        const c = live[0]
        return { ok: true, existing: true, id: c.id, title: c.def.title, x: c.x, z: c.z }
      }
      if (!fromCar) return { ok: false, reason: 'car' }
      const a = (fromCar.h ?? 0) + (random() - 0.5) * 0.8, d = 95 + random() * 65
      const pool = rankOf(stopped) >= 2 ? ['getaway', 'hijack', 'cable', 'mugging'] : ['hijack', 'mugging', 'wheels']
      const c = setOut(pick(pool), fromCar.x + sin(a) * d, fromCar.z - cos(a) * d)
      if (!c) return { ok: false, reason: 'no-spot' }
      c.told = true
      say('Neighbourhood Watch dispatch: ' + c.def.title + ' reported ahead!', 5)
      cue('crime', { id: c.id, dispatch: true })
      return { ok: true, existing: false, id: c.id, title: c.def.title, x: c.x, z: c.z, crime: c }
    },
    // Going after them just now: what the police let pass.
    get after() { return live.some((c) => c.told && (c.phase !== 'over' || c.t < 4) && (c.ride?.moving ? hypot(c.ride.x - car.x, c.ride.z - car.z) < 120 : hypot(c.x - car.x, c.z - car.z) < 90)) },
    spawn(id, x = car?.x, z = car?.z) { return setOut(id, x, z) },
    frame(dt, ctx) {
      car = ctx.car
      clock += max(0, +dt || 0)
      if (!ctx.busy && !live.length && (wait -= dt * (ctx.often ?? 1)) <= 0) {
        wait = 1.5
        if (!bag.length) {
          const all = Object.keys(CRIMES).filter((id) => id !== 'getaway' || rankOf(stopped) >= 2)
          while (all.length) bag.push(all.splice(floor(random() * all.length) % all.length, 1)[0])
        }
        const a = (car.h ?? 0) + (random() - 0.5) * 1.1, d = 85 + random() * 70
        const c = setOut(bag[0], car.x + sin(a) * d, car.z - cos(a) * d)
        if (c && hypot(c.x - car.x, c.z - car.z) < 45) { for (const p of [...c.crooks, c.victim]) vanish(p); c.crooks = []; c.victim = null; strike(c) } // not out of thin air
        else if (c) { bag.shift(); wait = GAP[0] + (GAP[1] - GAP[0]) * random() }
      }
      const speed = hypot(car.vx ?? 0, car.vz ?? 0)
      for (let i = live.length - 1; i >= 0; i--) {
        const c = live[i], v = c.victim, d = c.ride?.moving ? hypot(c.ride.x - car.x, c.ride.z - car.z) : hypot(c.x - car.x, c.z - car.z)
        c.age += dt
        if (c.phase !== 'over' && (d > LOST || c.e.dead)) { if (c.told) { say(c.def.lost, 3); cue('crime-over', { id: c.id, good: false, x: c.x, z: c.z }) } strike(c); continue }
        if (c.phase === 'over' && (d > 130 || c.t > 45 || c.e.dead)) { strike(c); continue }
        // They stand their ground when the rest of the pavement runs.
        for (const p of [...c.crooks, v]) if (p?.crime && isUp(p) && p.path && p.fear > 0) p.fear = 0
        if (d < SEEN || c.t > 0) c.t += dt
        if (!c.told && c.phase === 'on' && d < 95) { c.told = true; say(c.def.title + ' ahead!  Drive at them, or hoot (2)', 5); cue('crime', { id: c.id }) }
        if (c.phase === 'on') {
          if ((c.line -= dt) <= 0 && d < 55) { c.line = 2.4 + random(); const k = c.crooks.find(isUp); random() < 0.55 && v ? speak(v, c.def.lines.victim, 'angry') : speak(k, c.def.lines.crook) }
          if (c.t > c.def.time) { if (c.def.sound) cue('crime-glass', { distance: d }); bolt(c); speak(v, c.def.lines.victim, 'angry') }
        }
        if (c.phase === 'flee') {
          if (c.ride?.moving) drive(c, dt)
          for (let k = c.crooks.length - 1; k >= 0; k--) {
            const p = c.crooks[k], far = hypot(p.x - car.x, p.z - car.z)
            if (p.crimeDown) continue
            const done = p.gone || (p.path && p.leg >= p.path.length)
            if (done || far > 110 || c.t > 32) { c[c.empty ? 'scared' : 'away']++; if (!p.gone) let_go(p, 6); c.crooks.splice(k, 1) }
          }
          if (!c.ride?.moving && c.crooks.every((p) => p.crimeDown)) finish(c)
          else if (c.ride?.moving && c.t > 75) { c.ride.moving = false; say(c.def.lost, 4); vanishRide(c); c.wronged = true; finish(c) }
        }
        bump(c)
        // Stopped beside whoever it happened to.
        if (c.phase === 'over' && v && isUp(v) && v.crime && !c.helped && !c.wronged) {
          const near = hypot(v.x - car.x, v.z - car.z)
          if (near < 45 && !c.asked) { c.asked = true; if (c.rank) say('Now they call you: ' + c.rank, 4); else say('Stop beside them to help', 4) }
          if (near < HELP && speed < 1.2) c.still += dt
          else c.still = 0
          v.face = heading(v, car)
          if (c.still > HELPING) {
            c.helped = true; helped++; save(); c.t = 30
            bubbles?.say(v, pick(c.good ? THANKS : COMFORT), '', '', 4.5)
            v.act = ACT[c.good ? 'dance' : 'talk']
            pay(c.good ? 250 : 120, c.good ? 'They insisted' : 'You stopped to help')
          }
        }
        draw(c, dt)
      }
      mark()
    },
    struck(hit) {
      const p = hit?.p
      if (!p?.crime) return false
      const c = live.find((o) => o.key === p.crime)
      if (!c) return false
      if (p === c.victim) {
        // The one person here who had done nothing.
        c.wronged = true; p.crime = null; p.path = null
        bubbles?.say(p, pick(WRONG), '', 'angry', 4)
        say('That was the victim!', 4)
        if (c.phase === 'on') bolt(c)
        return false
      }
      if (p.crimeDown) return true
      p.crimeDown = true; p.path = null; p.downFor = 60; p.act = 0
      c.down++
      bubbles?.say(p, pick(DOWN), '', '', 4.5)
      cue('crime-hit', { speed: hit.speed })
      if (c.phase === 'on') bolt(c, true)
      return true
    },
    alarm(from, how = 'hoot') {
      let n = 0
      for (const c of live) {
        if (c.phase !== 'on') continue
        const ears = c.crooks.filter((p) => isUp(p) && hypot(p.x - from.x, p.z - from.z) < NOISE)
        if (!ears.length) continue
        n += ears.length
        // Every one makes them more nervous; a whistle less so than a hoot.
        c.nerves = (c.nerves ?? 0) + (how === 'hoot' ? 0.2 : 0.13) + 0.22 * random()
        if (c.nerves > 0.55) { speak(ears[0], RUNS); bolt(c, true) } else speak(pick(ears), STAYS, 'angry')
      }
      return n
    },
    clear() { while (live.length) strike(live[0]); mark(); wait = 20 },
    dispose() { while (live.length) strike(live[0]); for (const m of marks) scene.remove(m); cone.dispose(); paint.red.dispose(); paint.green.dispose() },
  }
  function vanishRide(c) { if (c.ride?.mesh) { scene.remove(c.ride.mesh); c.ride.mesh.userData.dispose?.(); } c.ride = null }
  return api
}
