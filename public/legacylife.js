// The story's rewards at work in the open city. What each one is, the number it works with and the sentence about it
// are in legacy.js; this is where they get hold of the world. None of it works in a story drive.
//   legacy.rules          what is won and what is used up (createLegacy)
//   legacy.cup            the Maseko Cup of this week: { course, open }
import * as THREE from './three.module.min.js'
import { createLegacy, combine, night, LEFT } from './legacy.js'
import { setState } from './missionbeats.js'
import { rivals } from './rivals.js'
import { sprints } from './sprints.js'
import { stock } from './model.js'
import { buildUnit } from './units3d.js'
import { metres } from './jobkit.js'
import { createKoosTow } from './koostow.js'
import { shopSign } from './shopsign.js'

const { sin, cos, hypot, abs, min, max, round, floor, ceil, PI } = Math
const GOLD = '#ffb62e'
// The people of the Maseko Cup, and what they come in. Koos only when he is still driving.
const FIELD = [
  { name: 'Zee Dube', build: { vehicle: 4, paint: 6, coat: 2, tint: 2, glow: 7, wing: 1, rims: 2 } },
  { name: 'Fuse', build: { vehicle: 17, paint: 0, coat: 1, tint: 1, glow: 0, rims: 1 } },
  { name: 'Lerato', build: { vehicle: 2, paint: 5, coat: 3, tint: 1, glow: 6, rims: 3 } },
]
const KOOS = { name: 'Koos Venter', build: { vehicle: 3, paint: 1, coat: 0, front: 2, glow: 0, stance: 2 } }
const GOGOS = ['Gogo Nomsa', 'Gogo Sibeko', 'Gogo Martha', 'Gogo Dlamini', 'Gogo Betty']
const TRAP = ['KSS is standing in {road} with that little gun. Slow down, my child', 'There is a policeman behind a tree in {road}. He is not looking for birds', 'My grandson paid in {road} this morning. Slow down', 'They are catching people in {road}. Drive like I am in the car']
const TAKEN = ['They take cars around {place}. Windows up, and do not stop', 'Not through {place} tonight, my child. And if you must, not slowly', 'My neighbour’s car went in {place} last week. Keep moving']

export function createLegacyLife(h) {
  const legacy = createLegacy(h.storage)
  if (h.mission) return { rules: legacy }
  // Outside the story too, people know which way he chose and how he talks (missionbeats.js).
  setState({ tone: legacy.tone, flags: { koos: legacy.koos, trust: legacy.trust } })
  const { car, chase, city, money } = h
  const has = legacy.has, told = (id, seconds = 6, now = false) => { const line = legacy.first(id); if (line) now ? h.sayNow(line, seconds) : h.say(line, seconds, { level: 'story' }); return !!line }
  const tow = legacy.koos === 'spared' ? createKoosTow(h, LEFT.tow.every) : null
  if (has('air')) h.free.pull = 1 + LEFT.followers
  if (has('backroads')) h.hide.burnFor = LEFT.burnt
  if (has('left')) chase.grudge = LEFT.jackal.stars

  // ---- the numbers of the world it changes (features.js tune) ----------------------------------------------
  function fine(cut, due) {
    if (has('jacket')) { cut = max(cut, combine(cut, LEFT.fine)); if (due) told('jacket') }
    if (legacy.ready('kss')) { cut = max(cut, combine(cut, LEFT.mercy)); if (due) { legacy.use('kss'); told('kss') } }
    return cut
  }
  // What a job pays on top, each with its own line on the result card.
  function pay(total, job) {
    if (!(total > 0) || job.police) return total
    let sum = total
    const more = (id, share, label) => {
      const n = round((total * share) / 10) * 10
      if (!n) return
      sum += n
      ;(job.rows ??= []).push([label, '+' + money(n)])
      told(id)
    }
    const race = job.racers || job.race || job.kind === 'dash'
    if (race && has('parts') && !(job.medal > 0)) more('parts', LEFT.purse, 'Race parts')
    if (!race && job.kind === 'run' && has('route') && night(h.hour)) more('route', LEFT.night.pay, 'Night route')
    if (job.load?.item === 'cable' && has('copper')) more('copper', LEFT.copper, 'Chrome’s copper')
    if (h.blackout && job.heat && has('lights')) told('lights')
    return sum
  }
  function tune(what, value, detail) {
    if (what === 'fine') return fine(value, detail?.due)
    if (what === 'repair') {
      const base = has('lifts') ? max(value, combine(value, LEFT.repair)) : value
      const atHq = !!(detail?.atHq || (door?.set && hypot(car.x - door.x, car.z - door.z) < 25))
      return atHq && legacy.hq.repairCut > 0 ? max(base, combine(base, legacy.hq.repairCut)) : base
    }
    if (what === 'pay') return pay(value, detail)
    if (what === 'blackout') return has('lights') ? value + LEFT.blackout : value
    if (what === 'mend' && has('toolbox')) { told('toolbox'); return value * LEFT.mend }
    if (what === 'stakes' && has('entry')) return [...value, LEFT.stake]
    if (what === 'tip' && has('colours')) { told('colours'); return value * LEFT.tips }
    if (what === 'fee' && has('season')) return value * LEFT.fee
    if (what === 'front' && legacy.use('photos')) { told('photos'); return round((value * LEFT.photos) / 10) * 10 }
    if (what === 'wreck' && legacy.use('hook')) { told('hook'); return LEFT.wreck }
  }
  // Service all worn fleet taxis at Orlando East Maseko HQ for 50% off!
  function serviceFleetAtHq() {
    const fl = h.features?.get?.('fleet')?.fleet
    if (!fl || !(legacy.hq.fleetServiceCut > 0)) return { count: 0, spent: 0 }
    const wallet = { spend: (n, label) => h.charge?.(n, label, 'repairs') ?? false }
    let count = 0, spent = 0
    for (const t of fl.taxis) {
      if (t.worn < 60) continue
      const before = h.wallet?.cash ?? 0
      if (fl.service(t.id, wallet, { cut: legacy.hq.fleetServiceCut })) {
        count++
        spent += max(0, before - (h.wallet?.cash ?? before))
      }
    }
    if (count) h.say('Maseko HQ serviced ' + count + (count === 1 ? ' fleet taxi' : ' fleet taxis') + ' at 50% off', 5)
    return { count, spent }
  }

  // ---- Maseko Motor Works -----------------------------------------------------------------------------------
  // Burnt down between the fire and the benefit night: then the family works from Mandla's yard.
  const shop = !has('lease') ? null : has('name') && !has('lifts') ? LEFT.shelter : LEFT.workshop
  let door = null, sign = null, at = 0, been = false, hinted = false
  if (shop) {
    const [x, z] = h.proj.world(shop.at[0], shop.at[1])
    door = { x, z, h: 0, set: false }
    sign = shopSign(shop.name)
    sign.visible = false
    h.scene.add(sign)
    // Its shader with the rest, not on the way there.
    try { h.renderer.compile?.(sign, h.camera, h.scene) } catch {}
  }
  // Once its street is there: the door at the kerb, the sign beside it, square to the road.
  function setDoor() {
    const r = city.nearestRoad(door.x, door.z, 90, (e) => !e.dead && e.kind >= 3 && e.kind <= 8 && !e.lift && !(e.flags & (h.F.bridge | h.F.tunnel)))
    if (!r) return
    const off = r.e.width / 2, lx = -cos(r.h), lz = -sin(r.h)
    Object.assign(door, { x: r.x + lx * (off - 1.4), z: r.z + lz * (off - 1.4), h: r.h, set: true })
    const sx = r.x + lx * (off + 3.1), sz = r.z + lz * (off + 3.1)
    sign.position.set(sx, city.surface(sx, sz, h.ground(sx, sz) + 1).y, sz)
    sign.rotation.y = -r.h
    sign.visible = true
  }
  function workshop(dt) {
    const d = hypot(car.x - door.x, car.z - door.z)
    if (!door.set) { if (d < 700) setDoor(); return }
    const waiting = legacy.takings().rand, bent = car.damage > 0.02 && legacy.ready('lease')
    if (d > 30) been = false
    if (d > 120) { hinted = false; at = 0; return }
    if (d < 90 && !hinted && !h.job && chase.heat <= 0 && (waiting || bent)) {
      hinted = true
      h.say(shop.name + '  ·  stop at the sign' + (waiting ? ', there is ' + money(waiting) + ' waiting' : ' and they mend the car'), 5, { key: 'workshop' })
    }
    at = d < 13 && car.speed < 1 && chase.heat <= 0 && !h.bust ? at + dt : 0
    if (at < 1.2 || been) return
    been = true
    const mended = bent && legacy.use('lease'), rand = legacy.collect()
    if (mended) { car.damage = 0; car.flat = 0; h.wear.reset(0); h.cue('repair') }
    if (rand) h.pay(rand, shop.name + ': the envelope', 'empire')
    if (mended || rand) {
      h.showCallout(shop.name, [mended && 'The car is mended', rand && money(rand) + ' in the envelope'].filter(Boolean).join('  ·  '), 'gold', 3)
      if (mended) told('lease')
      if (rand) told('shop')
    } else h.say(shop.name + '  ·  nothing to mend and nothing to fetch. ' + (legacy.ready('lease') ? 'Bring the car when it is bent' : 'The next free mend is for the next time you go out'), 5, { key: 'workshop' })
  }

  // ---- the chase --------------------------------------------------------------------------------------------
  // One helper at a time, and none before there is a chase to speak of.
  let hot = false, asked = -Infinity, armed = false, block = null, blockIn = 0, zeeIn = 0, zee = null, lured = null, seeking = false
  function opened() {
    hot = armed = true
    blockIn = 6
    zeeIn = 9
    chase.holds = legacy.ready('tyres') ? 1 : 0
    askHideout()
  }
  function over() {
    hot = armed = false
    chase.holds = 0
    legacy.chase()
    h.prompts.close('backroads')
  }
  // At the first star, the way to somewhere quiet, if there is somewhere: not every time to somebody who said no.
  function askHideout() {
    if (!has('backroads') || h.job || h.played < asked) return
    let best = null, far = 6000
    for (const s of h.hide.spots) { const d = hypot(s.x - car.x, s.z - car.z); if (d < far && !(h.hide.burnt(s.id) > 0)) { far = d; best = s } }
    if (!best) return
    h.prompts.ask({ id: 'backroads', who: 'The back-road map', text: best.kind + ' in ' + best.place + ', ' + metres(far) + ' from here. Nobody is watching it.', seconds: 9, urgent: true, colour: '#b78cff',
      options: [
        { label: 'Take me there', side: 'hustle', fn: () => { h.setGps(best.kind + ', ' + best.place, best.x, best.z); told('backroads') } },
        { label: 'I know my own way', side: 'chaos', fn: () => { asked = h.played + 600 } },
      ] })
  }
  // The road the player is on, some metres behind or ahead of him, followed round its bends as long as it goes on.
  function along(d) {
    const x = car.x + sin(car.h) * d, z = car.z - cos(car.h) * d
    return city.roadAlong(x, z, car.h, 14)
  }
  // Once a chase a taxi pulls across the road behind him: whoever is behind it waits, or tries to go round.
  function stall(dt) {
    if (block) {
      block.t -= dt
      const c = block.actor.car, bx = sin(block.h), bz = -cos(block.h)
      if (block.t > 0) for (const u of chase.units) {
        const dx = u.car.x - c.x, dz = u.car.z - c.z, back = dx * bx + dz * bz
        if (u.role !== 3 && back < 4 && back > -40 && abs(dx * cos(block.h) + dz * sin(block.h)) < 16) u.emp = max(u.emp ?? 0, 0.25)
      } else if (!block.gone) { block.gone = true; block.actor.hazard = false; h.sayNow('The taxi has found its gear again', 2.5) }
      if (block.t < 0 && (block.actor.dist > 170 || block.t < -60)) { block.actor.remove(); block = null }
      return
    }
    if (!legacy.ready('street') || zee || seeking || (blockIn -= dt) > 0 || chase.heat < 2 || !chase.seen || car.speed < 12 || h.bust || car.air) return
    blockIn = 0.5
    const behind = chase.units.some((u) => { const dx = u.car.x - car.x, dz = u.car.z - car.z, f = dx * sin(car.h) - dz * cos(car.h); return u.role !== 3 && f < -24 && f > -110 && u.car.speed > 8 })
    const r = behind && along(-17)
    if (!r || r.e.width > 15 || r.e.kind < 2 || r.e.lift || r.e.flags & (h.F.bridge | h.F.tunnel)) return
    const dir = cos(r.h - car.h) >= 0 ? r.h : r.h + PI
    block = { t: LEFT.block, h: dir, gone: false, actor: h.actors.add({ id: 'legacy-taxi', name: 'A taxi', vehicle: 0, x: r.x, z: r.z, h: dir + PI / 2 - 0.12, y: r.y, hazard: true, blocks: true, mass: 3 }) }
    legacy.use('street')
    h.playToneFX('hoot')
    if (!told('street', 5, true)) h.sayNow('A taxi has pulled across behind you', 3)
  }
  // Once an outing, at three stars: Zee comes past from behind, and a unit goes after her instead.
  // She is on her way to a suburb he is heading for: that is further than the streets round him are loaded. If her way
  // there turns off before it reaches him she does not come yet.
  async function callZee() {
    seeking = true
    zeeIn = 6
    try {
      const back = along(-70) ?? along(-50) ?? along(-100), far = (p) => hypot(p[2] - car.x, -p[3] - car.z)
      const to = back && [2000, 3500].map((d) => h.suburbAt(car.x + sin(car.h) * d, car.z - cos(car.h) * d)).find((p) => p && far(p) > 500), there = to && { x: to[2], z: -to[3], name: '' }
      const line = there && h.routable(car, there) ? await h.actors.line({ x: back.x, z: back.z }, there) : null
      if (!line || !hot || h.bust || h.job?.police || chase.heat < 1 || h.actors.along(line, car.x, car.z).d > 14 || !legacy.use('zee')) return
      const actor = h.actors.add({ id: 'zee', name: 'Zee Dube', build: { ...stock, ...FIELD[0].build, engine: 2, tyres: 2, boost: 2 }, x: back.x, z: back.z, h: car.h, y: back.y, colour: '#ff5fa2', edge: true, speed: max(18, car.speed + 6), tune: { ...h.spec_, top: max(62, h.spec_.top * 1.12), acc: h.spec_.acc * 1.25 }, lights: true })
      actor.follow(line, { s: 0, off: -1.7, pace: 1.08, corner: 1, passes: true })
      zee = { actor, line, t: 0, took: false }
      h.playToneFX('hoot')
    } finally { seeking = false }
  }
  function zeeFrame(dt) {
    const z = zee
    z.t += dt
    if (!z.took) {
      // The unit nearest to him, once she is past: it goes by him after her.
      const ahead = (z.actor.car.x - car.x) * sin(car.h) - (z.actor.car.z - car.z) * cos(car.h)
      let u = null, near = 170
      if (ahead > 4 || z.t > 12) for (const v of chase.units) if (v.role !== 3 && !v.firm && v.car.speed > 1) { const d = hypot(v.car.x - car.x, v.car.z - car.z); if (d < near) { near = d; u = v } }
      if (u && chase.lure(u, 45)) {
        z.took = true
        lured = h.actors.add({ id: 'zee-unit', name: 'KSS', vehicle: u.vehicle, build: { ...stock, vehicle: u.vehicle, paint: 7, glow: 0 }, look: () => buildUnit(u.kind, { detail: h.low ? 0 : 1 }), x: u.car.x, z: u.car.z, y: u.car.y, h: u.car.h, speed: u.car.speed, siren: true, colour: '#3d8bff' })
        lured.follow(z.line, { s: max(0, h.actors.along(z.line, u.car.x, u.car.z).s), off: -1.7, pace: 1, corner: 0.95, passes: true })
        if (!told('zee', 6, true)) h.sayNow('Zee Dube flies past, and one of them goes after her', 4)
      }
    }
    if (z.t > 90 || (z.t > 45 && z.actor.dist > 90) || (z.t > 8 && z.actor.dist > 420) || (z.t > 3 && z.actor.arrived && z.actor.dist > 60)) { z.actor.remove(); lured?.remove(); zee = lured = null }
  }

  // ---- what others tell him ---------------------------------------------------------------------------------
  let lookIn = 1, trapSeen = null, gogoIn = 0, lampSeen = false, calm = 0
  const warned = new Map(), lamps = []
  const pick = (list) => list[floor(h.random() * list.length) % list.length]
  function gogo(text) { gogoIn = 25; told('gogos'); h.say(pick(GOGOS) + ': “' + text + '”', 7, { level: 'story' }) }
  function warnings() {
    if (gogoIn > 0 || h.job?.racers || chase.heat > 0 || car.speed < 6) return
    const u = h.traps.state === 'set' ? h.traps.unit : null
    if (u && u !== trapSeen) {
      const dx = u.x - car.x, dz = u.z - car.z, d = hypot(dx, dz)
      if (d < LEFT.warn + 40 && d > 130 && dx * sin(car.h) - dz * cos(car.h) > d * 0.5) {
        trapSeen = u
        return gogo(pick(TRAP).replace('{road}', city.nearestRoad(u.x, u.z, 40)?.e.name || 'this road'))
      }
    }
    const z = h.zone ? null : h.hotspots.at(car.x + sin(car.h) * LEFT.warn, car.z - cos(car.h) * LEFT.warn)
    if (z && h.played - (warned.get(z.station) ?? -Infinity) > 1200) { warned.set(z.station, h.played); gogo(pick(TAKEN).replace('{place}', z.station)) }
  }
  // The night-sight lamps: patrols and traps nearby, on the small map. The same few objects every time.
  function lampMarks() {
    lamps.length = 0
    if (!has('lamps') || h.night < 0.3) return lamps
    const near = (x, z, colour) => { if (abs(x - car.x) < LEFT.lamps && abs(z - car.z) < LEFT.lamps && hypot(x - car.x, z - car.z) < LEFT.lamps) lamps.push({ x, z, colour, r: 3.6, edge: false, map: false }) }
    for (let i = 0; i < h.traffic.n; i++) if (h.traffic.kind[i] === 5) near(h.traffic.x[i], h.traffic.z[i], '#66aaff')
    if (h.traps.unit) near(h.traps.unit.x, h.traps.unit.z, '#ff9a5c')
    if (lamps.length && !lampSeen && h.quiet()) { lampSeen = true; told('lamps') }
    return lamps
  }
  // The convoy's route: where the next one comes by, three minutes before it does. The longest of them has to have room to
  // line up there, and still has when the streets round him have changed.
  let route = null
  const comesBy = (r) => h.vip.spawn(r, 'state', { forced: true, dry: true })
  function convoy() {
    const due = h.vip.due
    if (h.vip.on || due === null || due > LEFT.convoy || h.job || chase.heat > 0) { if (h.vip.on || due === null) route = null; return }
    if (route && (hypot(route.x - car.x, route.z - car.z) > 2400 || !comesBy(route))) route = null
    if (!route) {
      for (let k = 0; k < 10 && !route; k++) {
        const a = h.random() * 2 * PI, d = 450 + 900 * h.random()
        const r = city.nearestRoad(car.x + sin(a) * d, car.z - cos(a) * d, 200, (e) => e.kind <= 3 && !e.dead && e.len > 80 && !(e.flags & (h.F.link | h.F.tunnel)))
        const at = r && r.e.name && { x: r.x, z: r.z, h: r.e.flags & h.F.oneway || h.random() < 0.5 ? r.h : r.h + PI, name: r.e.name }
        if (at && comesBy(at)) route = at
      }
      if (!route) return
      if (!told('convoys')) h.say('A motorcade comes by in ' + route.name + ' in ' + h.clockText(due) + '. It is on the map', 6, { key: 'convoy', level: 'story' })
    }
    h.vip.route = route
  }
  // A clear name: the first time the docket says Person of interest, somebody makes it say less.
  function clearName() {
    if (h.docket.level < 2 || !legacy.ready('name') || !h.quiet()) { calm = 0; return }
    if (++calm < 8) return
    const was = h.docket.level, title = h.docket.title
    if (h.docket.drop() < was) { legacy.use('name'); told('name', 7); h.say('Docket: ' + title + ' → ' + h.docket.title, 5, { level: 'story' }) }
  }

  // ---- the Maseko Cup & Maseko Racing School ----------------------------------------------------------------
  // Another course every week. Defending-champion streaks bring rotating guest stars and bonus purses.
  const weekNum = () => { const d = new Date(); return floor((floor(d.getTime() / 864e5 - d.getTimezoneOffset() / 1440) + 3) / 7) }
  const cup = {
    get course() { return sprints[weekNum() % sprints.length] },
    get open() { return legacy.ready('cup') },
    get streak() { return legacy.cupStreak },
    get guest() { return legacy.cupGuest(weekNum()) },
    start() {
      const w = weekNum(), course = sprints[w % sprints.length], level = min(1, max(0.35, h.fame.level / 5) + 0.15 + min(0.15, legacy.cupStreak * 0.03))
      const guest = legacy.cupGuest(w)
      const second = guest ?? FIELD[floor(h.random() * 2) + 1]
      const field = [FIELD[0], ...(legacy.koos === 'spared' ? [second, KOOS] : guest ? [guest, FIELD[2]] : FIELD.slice(1))]
      const stand = rivals(field.length, 7, { level })
      const purse = LEFT.cup + legacy.cupBonus
      told('cup')
      return h.freewayRace({ ...course, track: null, name: 'The Maseko Cup  ·  ' + course.name + (legacy.cupStreak ? '  (Defence ×' + legacy.cupStreak + ')' : ''), purse, fee: 1500, text: course.text + (guest ? ' Guest star: ' + guest.name + '.' : '') }, {
        city: true, tough: { pace: 0.02 + min(0.06, legacy.cupStreak * 0.015), corner: 0.05, errors: max(0.45, 0.8 - legacy.cupStreak * 0.08) }, more: { masekoCup: true },
        field: field.map((f, i) => ({ ...stand[i], name: f.name, crew: 'The Maseko Cup', body: f.build.vehicle, build: { ...stand[i].build, ...f.build, engine: 2, tyres: 2, boost: max(1, stand[i].build.boost) } })),
      })
    },
  }
  const school = {
    get trial() { return legacy.schoolTrial(weekNum()) },
    get open() { return legacy.schoolReady() },
    start() {
      if (!school.open) return false
      const t = school.trial, course = sprints[(weekNum() + 2) % sprints.length]
      return h.freewayRace({ ...course, track: null, name: 'Maseko Racing School  ·  ' + t.name, purse: t.pay, fee: 0, text: t.text }, {
        city: true, tough: { pace: 0.0, corner: 0.02, errors: 0.9 }, more: { masekoSchool: true },
        field: [{ ...rivals(1, 5, { level: 0.45 })[0], name: t.apprentice, crew: 'Maseko Racing School', body: 1, build: { ...stock, vehicle: 1, paint: 1, engine: 1, tyres: 1 } }],
      })
    },
  }

  // ---- the hooks --------------------------------------------------------------------------------------------
  function frame(dt) {
    const heat = chase.heat
    if (heat > 0 && !hot) opened()
    else if (heat <= 0 && hot) over()
    if (block || (hot && has('street'))) stall(dt)
    if (zee) zeeFrame(dt)
    else if (hot && (zeeIn -= dt) < 0 && heat >= LEFT.zee.stars && !seeking && !block && legacy.ready('zee') && chase.seen && chase.units.length > 1 && car.speed > 10 && !h.job?.police && !h.bust && !h.cutting) callZee()
    if (shop) workshop(dt)
    tow?.frame(dt)
    gogoIn -= dt
    if ((lookIn -= dt) > 0) return
    lookIn = 0.5
    if (has('gogos')) warnings()
    if (has('convoys')) convoy()
    if (has('name')) clearName()
  }
  const marks = []
  return {
    rules: legacy, cup, school, serviceFleetAtHq, tune, frame, tow,
    heard(name, detail) {
      if (name === 'spikes-held' && armed && legacy.ready('tyres') && !chase.holds) { legacy.use('tyres'); told('tyres') }
      else if (name === 'recovery' && has('left') && !chase.taken) told('left')
      else if (name === 'camera-flash' && detail?.fine && legacy.use('papers') && h.licence.tear()) { told('papers'); h.say('That camera fine has gone missing. ' + money(detail.fine) + ' you do not owe', 5, { level: 'story' }) }
    },
    moved(amount, label) {
      if (amount < 0 && has('lifts') && /fix|patch|repair/i.test(label)) told('lifts')
      else if (amount === -LEFT.stake && has('entry') && label === 'Dare stake') told('entry')
      else if (amount > 0 && has('air') && /^Clip: /.test(label)) told('air')
    },
    ended({ job, won, paid }) {
      tow?.ended(job)
      if (job.id === 'koos-tow' && won) told('spared')
      if (job.masekoCup || job.cup === true) {
        if (won && job.medal === 0 && paid) {
          legacy.use('cup')
          const st = legacy.wonCup()
          h.cards.honour('The Maseko Cup', st > 1 ? 'Defending champion ×' + st : 'Yours for a week', 'gold')
        } else if (!won || (job.medal > 0 && paid)) {
          legacy.lostCup()
        }
      }
      if (job.masekoSchool && won && job.medal === 0) {
        legacy.completeSchool(weekNum())
        h.cards.honour('Maseko Racing School', 'Weekly mentor trial complete', 'mint')
      }
      if (won && job.sprint && job.medal > 0 && job.course?.track != null && has('season')) told('season')
    },
    marks() {
      marks.length = 0
      if (door) marks.push({ x: door.x, z: door.z, colour: GOLD, r: 4.6, edge: false })
      if (route) marks.push({ x: route.x, z: route.z, colour: '#7fb2ff', r: 4.6, edge: true })
      return marks.concat(lampMarks())
    },
    map(g, { X, Y }) {
      g.font = '700 15px Space, sans-serif'
      g.lineWidth = 4
      g.strokeStyle = '#061020'
      const label = (p, text, colour, down = 5) => { g.fillStyle = colour; g.strokeText(text, X(p.x) + 10, Y(-p.z) + down); g.fillText(text, X(p.x) + 10, Y(-p.z) + down) }
      if (door) label(door, shop.name, GOLD)
      // The whole province is on that map: two of them in the same part of town would be written over each other.
      const near = door && route && abs(X(door.x) - X(route.x)) < 170 && abs(Y(-door.z) - Y(-route.z)) < 16
      if (route) label(route, 'Motorcade in ' + h.clockText(h.vip.due ?? 0), '#7fb2ff', near ? 5 + Y(-door.z) - Y(-route.z) + 17 : 5)
    },
    jobs({ tags, button }) {
      if (!has('cup')) return null
      const rows = []
      const b = button('', () => cup.start()), c = cup.course, guest = cup.guest
      b.disabled = !cup.open
      b.dataset.key = 'Y'
      b.append(h.el('strong', '', 'The Maseko Cup   ·   ' + c.name + (cup.streak ? '  ·  Streak ×' + cup.streak : '')),
        h.el('small', '', cup.open ? c.city + ', ' + (c.metres / 1000).toFixed(1) + ' km against Zee Dube' + (guest ? ', ' + guest.name : ', Fuse') + ' and the rest. Another course every week.' : 'Yours this week. The next one is on Monday, on another course.'),
        tags([['pay', money(LEFT.cup + legacy.cupBonus)], ['', 'Race'], ['', 'Once a week']]))
      rows.push(b)
      if (legacy.hq.school || has('lights')) {
        const t = school.trial, sb = button('', () => school.start())
        sb.disabled = !school.open
        sb.append(h.el('strong', '', 'Maseko Racing School   ·   ' + t.name),
          h.el('small', '', school.open ? t.text + ' Mentor: ' + t.apprentice + '.' : 'Completed for this week. New apprentice challenge on Monday.'),
          tags([['pay', money(t.pay)], ['', 'Weekly trial']]))
        rows.push(sb)
      }
      return [{ tab: 'races', title: 'Your own race', rows, first: true }]
    },
    papers: () => [{ tab: 'Story', at: 30, body: page }],
    dispose() {
      tow?.dispose()
      if (sign) { h.scene.remove(sign); sign.geometry.dispose(); sign.material.map.dispose(); sign.material.dispose() }
      chase.grudge = chase.holds = 0
    },
  }

  // ---- Papers: what the story left you ----------------------------------------------------------------------
  function page() {
    const { el, button, chip } = h, p = legacy.page(), out = [], status = el('div', 'rw-status')
    status.append(chip('Chapters won', p.won + ' of ' + p.of), chip('What it left you', p.won ? p.won + (p.won === 1 ? ' thing' : ' things') : 'Nothing yet'))
    out.push(status)
    const line = (g, cls = '') => {
      const row = el('div', ('rw-line ' + cls).trim())
      row.append(el('span', '', g.reward), el('b', '', g.state ?? ''), el('small', '', g.says))
      return row
    }
    if (!p.won) out.push(el('p', '', 'The story is in the garage, under Story mode. Every chapter you win leaves you something that works out here as well.'))
    if (shop) {
      const hq = legacy.hq
      const b = button('', () => { h.setGps(shop.name, door.x, door.z); h.closePanel() }), d = hypot(door.x - car.x, door.z - car.z), { rand } = legacy.takings()
      b.append(el('strong', '', shop.name + (hq.tier ? '  ·  ' + hq.name : '')), el('small', '', metres(d) + ' from here. ' + (rand ? money(rand) + ' waiting. ' : '') + (legacy.ready('lease') ? 'One free mend this time out. ' : 'The free mend is used for this time out. ') + (hq.fleetServiceCut ? '50% off fleet taxi servicing, at-cost tuning. ' : '') + 'Sat-nav there.'))
      out.push(b)
      if (hq.canUpgrade && hq.nextTier) {
        const ub = button('', () => {
          const up = legacy.upgradeHq()
          if (up) { h.showCallout(up.name, money(up.daily) + '/day takings  ·  50% off fleet servicing', 'gold', 4); h.features?.get?.('papers')?.open?.('Story') }
        })
        ub.append(el('strong', '', 'Upgrade HQ: ' + hq.nextTier.name), el('small', '', 'Scale daily takings to ' + money(hq.nextTier.daily) + '/day, unlock 50%-off fleet servicing, at-cost tuning & Maseko Racing School.'))
        out.push(ub)
      }
      if (hq.fleetServiceCut > 0 && h.features?.get?.('fleet')?.fleet?.taxis?.some((t) => t.worn >= 60)) {
        const fb = button('', () => { serviceFleetAtHq(); h.features?.get?.('papers')?.open?.('Story') })
        fb.append(el('strong', '', 'Service fleet taxis at Maseko HQ (50% off)'), el('small', '', 'Reset wear on all worn fleet taxis at half price.'))
        out.push(fb)
      }
    }
    for (const c of p.choices.length ? [['What you chose', p.choices]] : []) { out.push(el('h3', 'rw-sec', c[0])); for (const g of c[1]) out.push(line(g, 'open')) }
    for (const a of p.acts.slice().reverse()) { out.push(el('h3', 'rw-sec', a.title)); for (const g of a.gifts) out.push(line(g, 'open')) }
    if (p.next) { out.push(el('h3', 'rw-sec', 'Next')); out.push(line({ reward: 'Chapter ' + p.next.chapter + ': ' + p.next.reward, says: p.next.says })) }
    out.push(el('p', '', 'All your discounts together never pass 60%.'))
    return out
  }
}
