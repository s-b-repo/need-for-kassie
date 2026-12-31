// The blue-light brigade: a minister's motorcade. An invented minister of an invented department, with a
// KSS escort, doing 140 on the main roads, through red robots, with everyone else told to get out of the way.
// Nobody in it is a real person, party or office.
//
// Three tiers of convoy: deputy (3 cars), minister (4 cars, default), and cabinet (6 armoured vehicles).
// Now and then, with no chase on and the player on a main road, a convoy comes up from behind on the same
// road: a KSS Metro hatch in front, KSS escorts and the principal's car between them. It keeps to
// the main roads, choosing the straightest way on at every junction, and leaves after TRIP metres.
//
//   const vip = createBlueLights(city, { random })
//   vip.frame(dt, car, heat)   every frame. car { x, z, h, speed }. Returns news (below).
//   vip.cars                   [{ x, z, h, speed, role, build, hurt, broken }] to draw, with
//                              blue lights on the escorts; empty when there is no convoy
//   vip.siren                  { x, z, distance } of the lead car for the soundstage (unit kind 'vip'), or null
//   vip.draft                  true while the player is tucked in behind it at speed: no speeding offences
//   vip.clearAhead             { x, z, h, reach } traffic in front of the lead car should pull left (host)
//   vip.plough, vip.shove(x, z, y) the box the lead car drives people out of, and for a traffic car at (x, z)
//                              inside it the spot on the verge to push it to: { x, z, h, side }, else null (host)
//   vip.contact(x, z, vx, vz)  the host's collision check for the player's car (centre x, z, velocity vx, vz):
//                              { shove, push: [dvx, dvz], spin, damage } when the convoy runs it off the road
//                              (news 'vip-shoved'), { role, rel } when the player hits a convoy car, else null
//   vip.spawn(car, tier, opts) start a convoy ('deputy' | 'minister' | 'cabinet'); returns true when it could
//   vip.tier, vip.title, vip.minister, vip.dossier, vip.principal, vip.hurt, vip.brokenRole, vip.grabbed
//   vip.due                    seconds until the next one is on its way, or null while one is
//   vip.route = { x, z, h }    where the next one is to come by, for somebody who knows its route: a place on a
//                              main road (without it, wherever the player is)
//   vip.racing                 true while it is not a convoy but ministers racing each other (the 'night' tier):
//                              no escort, no siren, two abreast, and they get it wrong now and then. frame's
//                              opts.night lets them out; staying ahead of them for LEAD seconds is 'vip-outrun'
//   news: 'vip-coming', 'vip-hoot', 'vip-obstructed', 'vip-rammed' { role }, 'vip-shoved' { role },
//   'vip-broken' { role, dossier }, 'vip-dossier' { amount, title }, 'vip-draft', 'vip-gone'
//
// Collisions are the host's: the convoy cars are moved along their path and not pushed by anything,
// but ramming them hurts them (contact's damage): break one and the convoy stops around it.

export const EVERY = [120, 300] // seconds between convoys
export const SPEED = { fast: 39, main: 31, turn: 11 } // m/s: kind 0-1, kind 2-3, a sharp turn
export const GAP = 13 // metres between the cars
export const TRIP = 4000 // metres a convoy drives before it leaves
export const BEHIND = 320 // where it starts, metres behind the player along the road
export const MAIN = 3 // road kinds up to this are main roads (motorway, trunk, primary, secondary)
// The escort does not wait for anyone. A car in the way is run off the road: the lead car comes on at
// `closing` m/s over the car's own speed and, on contact, shoves it sideways (`side` m/s, a `spin` in
// rad/s and a little `damage`). Traffic in the `reach` metres ahead, within `width` of its line, is
// pushed off the carriageway onto the verge (shove(x, z, y) says where to).
export const SHOVE = { closing: 4, side: 7, spin: 1.4, damage: 0.05, reach: 45, width: 3.4, verge: 2.5 }
// Ministers racing at night: m/s by road as SPEED, metres between the starters, slips a second each, seconds
// the player must lead them all, and what that pays.
export const RACE = { fast: 54, main: 40, turn: 11, gap: 11, slip: 1 / 30, lead: 10, prize: 5000 }
// They are moved along the road, so what the tyres of every other car decide is worked out here: the grip they may
// corner with and brake with, m/s² (handling.js gives about 9.5), and the metres a sharp corner is rounded over.
export const TYRES = { side: 8.5, brake: 8, round: 12 }
const ONEWAY = 1
// `official`: a ministerial car (cars3d.js): black, smoked glass, hidden blue strobes and four antennas on the roof.
export const BUILDS = {
  lead: { vehicle: 6, paint: 7, glow: 4, graphics: 0, rims: 0, finish: 0, wing: 0, engine: 1, tyres: 0, boost: 0 },
  escort: { vehicle: 7, paint: 7, glow: 4, graphics: 0, rims: 0, finish: 1, wing: 0, engine: 1, tyres: 0, boost: 0 },
  tactical: { vehicle: 8, paint: 7, glow: 4, graphics: 0, rims: 1, finish: 1, wing: 0, engine: 1, tyres: 0, boost: 0 },
  principal: { vehicle: 18, paint: 7, glow: 0, graphics: 0, rims: 1, finish: 1, wing: 0, engine: 1, tyres: 0, boost: 0, coat: 1, tint: 2, armour: 1, glass: 2, official: true },
  backup: { vehicle: 16, paint: 7, glow: 0, graphics: 0, rims: 1, finish: 1, wing: 0, engine: 1, tyres: 0, boost: 0, tint: 2, armour: 2, glass: 2, official: true },
  sweep: { vehicle: 6, paint: 7, glow: 4, graphics: 0, rims: 0, finish: 0, wing: 0, engine: 1, tyres: 0, boost: 0 },
}
// The deputy rides in a saloon; the other principals and the close protection have 4x4s.
export const SALOON = { ...BUILDS.principal, vehicle: 14 }
const buildFor = (tier, role) => tier.builds?.[role] ?? BUILDS[role]
// Matches cars3d.js bodies half-extents (kept inline so bluelights.js stays pure for Node tests).
export const BODY_EXTENTS = {
  6: { hl: 2.0, hw: 0.875 },
  7: { hl: 2.2, hw: 0.925 },
  8: { hl: 2.65, hw: 0.925 },
  14: { hl: 2.625, hw: 0.96 },
  16: { hl: 2.7, hw: 0.95 },
  18: { hl: 2.59, hw: 0.96 },
}
const DEFAULT_EXTENT = { hl: 2.2, hw: 0.95 }
const ROLE_TOUGH = { lead: 14, sweep: 14, escort: 14, tactical: 24 }
const extentFor = (c) => BODY_EXTENTS[c.build?.vehicle] ?? DEFAULT_EXTENT
// Invented departments and offices only.
export const TIERS = {
  deputy: {
    id: 'deputy',
    title: 'Deputy Minister of Roads & Gantries',
    minister: 'Deputy Minister',
    roles: ['lead', 'principal', 'escort'],
    builds: { principal: SALOON },
    dossier: 6500,
    trip: 3200,
    tough: 18,
  },
  minister: {
    id: 'minister',
    title: 'Minister of Infrastructure & Blue Lights',
    minister: 'Minister',
    roles: ['lead', 'escort', 'principal', 'escort'],
    dossier: 12500,
    trip: 4000,
    tough: 18,
  },
  cabinet: {
    id: 'cabinet',
    title: 'Cabinet Summit Motorcade',
    minister: 'Cabinet Secretary',
    roles: ['lead', 'tactical', 'escort', 'principal', 'backup', 'sweep'],
    dossier: 24000,
    trip: 4800,
    tough: 24,
  },
  state: {
    id: 'state',
    title: 'Statehouse Presidential Motorcade',
    minister: 'President of the Republic',
    roles: ['lead', 'tactical', 'escort', 'backup', 'principal', 'backup', 'escort', 'sweep'],
    dossier: 25000000,
    trip: 6000,
    tough: 34,
  },
}
// Not a convoy: three ministers in their own official cars, racing (ministers.js has the field for the job board).
// Not in TIER_ORDER, which is the convoys by weight.
TIERS.night = {
  id: 'night',
  title: 'Midnight Cabinet Grand Prix',
  minister: 'racing minister',
  roles: ['racer', 'racer', 'racer'],
  field: [BUILDS.principal, SALOON, BUILDS.backup].map((b) => ({ ...b, armour: 0, engine: 2, tyres: 1, boost: 1 })),
  names: ['The Minister of Blue Lights', 'The Deputy Minister of Gantries', 'The Minister of Potholes'],
  race: true,
  dossier: 9000,
  trip: 5200,
  tough: 16,
}
export const TIER_ORDER = ['deputy', 'minister', 'cabinet', 'state']
// The president's own motorcade is met by chance only by somebody with a docket this thick, this often, and then its
// dossier is worth what the papers pay, not what the big contract does.
export const STATE = { docket: 3, share: 0.03, met: 90000 }

// 3-way buyer choices when a player steals a sealed VIP dossier from a disabled motorcade.
export const DOSSIER_BUYERS = {
  press: { id: 'press', label: 'Daily Gogga Press Scandal', side: 'hustle' },
  blackmail: { id: 'blackmail', label: 'Blackmail Minister (Court Immunity)', side: 'chaos' },
  mokoena: { id: 'mokoena', label: 'Hand to Captain Mokoena', side: 'duty' },
}

export function dossierPromptOptions({ amount = 12500, title = 'Sealed dossier', tier = 'minister', joined = false } = {}) {
  const cash = Math.max(0, Math.round(+amount || 0))
  const hush = Math.round((cash * 0.35) / 50) * 50
  const rep = tier === 'state' ? 60 : tier === 'cabinet' ? 35 : 20
  return [
    {
      id: 'press',
      label: DOSSIER_BUYERS.press.label,
      note: 'R' + cash.toLocaleString('en-ZA') + ' + ' + rep + ' fame',
      side: 'hustle',
      can: true,
      why: '',
      title,
    },
    {
      id: 'blackmail',
      label: DOSSIER_BUYERS.blackmail.label,
      note: '1 court immunity + R' + hush.toLocaleString('en-ZA'),
      side: 'chaos',
      can: true,
      why: '',
      title,
    },
    {
      id: 'mokoena',
      label: DOSSIER_BUYERS.mokoena.label,
      note: 'KSS suspicion −25',
      side: 'duty',
      can: !!joined,
      why: joined ? '' : 'Join KSS Blue Side first',
      title,
    },
  ]
}

export function resolveDossierChoice(choice, { amount = 12500, title = 'Sealed dossier', tier = 'minister', joined = false } = {}) {
  const cash = Math.max(0, Math.round(+amount || 0))
  if (choice === 'mokoena') {
    if (!joined) return { ok: false, reason: 'not-kss', choice }
    return {
      ok: true, choice: 'mokoena', tier,
      cash: 0, repGain: 0, courtImmunity: 0, suspicion: -25, precinctCool: 15, headline: false,
      label: 'Minister dossier, handed to Captain Mokoena', source: 'duty',
      line: 'Mokoena locks the sealed folder in her safe. KSS suspicion −25, local precinct cooled.',
    }
  }
  if (choice === 'blackmail') {
    const hush = Math.round((cash * 0.35) / 50) * 50
    return {
      ok: true, choice: 'blackmail', tier,
      cash: hush, repGain: 0, courtImmunity: 1, suspicion: 0, precinctCool: 0, headline: false,
      label: 'Minister hush settlement · ' + title, source: 'contracts',
      line: 'A quiet phone call from the Minister’s office: your next court case disappears, plus R' + hush.toLocaleString('en-ZA') + '.',
    }
  }
  const repGain = tier === 'state' ? 60 : tier === 'cabinet' ? 35 : 20
  return {
    ok: true, choice: 'press', tier,
    cash, repGain, courtImmunity: 0, suspicion: 0, precinctCool: 0, headline: true,
    label: 'Frontpage Press scandal · ' + title, source: 'contracts',
    line: 'The Daily Gogga runs the frontpage scandal: +R' + cash.toLocaleString('en-ZA') + ' and +' + repGain + ' street fame!',
  }
}

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

// The points and road heights of an edge in the direction of travel from `node` (a node key).
function along(e, key, city) {
  const p = e.pts, n = p.length / 2, pts = [], ys = []
  const yAt = (i) => {
    const seg = Math.min(i, Math.max(0, n - 2))
    const t = i === n - 1 && n > 1 ? 1 : 0
    return city?.roadY ? city.roadY(e, seg, t, p[2 * i], p[2 * i + 1]) : city?.terrain?.height?.(p[2 * i], p[2 * i + 1]) ?? 0
  }
  if (e.a === key) for (let i = 0; i < n; i++) { pts.push(p[2 * i], p[2 * i + 1]); ys.push(yAt(i)) }
  else for (let i = n - 1; i >= 0; i--) { pts.push(p[2 * i], p[2 * i + 1]); ys.push(yAt(i)) }
  return { pts, ys }
}
const heading = (ax, az, bx, bz) => Math.atan2(bx - ax, -(bz - az))

export function createBlueLights(city, { random = Math.random } = {}) {
  let wait = EVERY[0] + random() * (EVERY[1] - EVERY[0])
  let path = null // { xs, zs, ys, cum, edge, node, h }
  let tier = TIERS.minister
  let tripLimit = TRIP
  let s = 0, v = 0, gone = 0, blocked = 0, hoot = 0, drafted = false, told = false
  let rammed = tier.roles.map(() => 0)
  // Damage the player has done by ramming, per car (tier.roles order). A car at 1 is broken: the
  // convoy stops around it and leaves once the player does.
  let hurt = tier.roles.map(() => 0)
  let brokenAge = 0, toldBroken = false, dossierHold = 0, dossierTaken = false, pendingDossier = null
  const cars = []
  let runners = [], led = 0, outrun = false
  let met = false // on the road by itself, not called up
  const worth = () => (met ? Math.min(tier.dossier, STATE.met) : tier.dossier)
  const pickRandomTier = (night) => {
    if (night && random() < 0.6) return 'night'
    if (vip.docket >= STATE.docket && random() < STATE.share) return 'state'
    const r = random()
    return r < 0.25 ? 'deputy' : r < 0.8 ? 'minister' : 'cabinet'
  }
  const vip = {
    cars,
    siren: null,
    draft: false,
    clearAhead: null,
    plough: null,
    blockedBy: null,
    route: null,
    docket: 0, // the level of his docket (wanted.js), for who he meets
    get due() { return path ? null : Math.max(0, wait) },
    get on() { return !!path },
    get racing() { return !!path && !!tier.race },
    get tier() { return tier.id },
    get title() { return tier.title },
    get minister() { return tier.minister },
    get dossier() { return worth() },
    get hurt() { return hurt.slice() },
    get grabbed() { return dossierTaken },
    get pendingDossier() { return pendingDossier ? { ...pendingDossier } : null },
    chooseDossier(choice, { joined = false, pay = null, fame = null, court = null, blueside = null, precincts = null, precinctId = null, played = 0 } = {}) {
      if (!pendingDossier) return { ok: false, reason: 'none' }
      const d = pendingDossier
      const res = resolveDossierChoice(choice, { amount: d.amount, title: d.title, tier: d.tier, joined: joined || !!blueside?.joined })
      if (!res.ok) return res
      pendingDossier = null
      if (res.cash > 0) pay?.(res.cash, res.label, res.source)
      if (res.repGain > 0) fame?.note?.('hot-job', { heat: d.tier === 'state' ? 6 : 4 })
      if (res.courtImmunity > 0) court?.grantImmunity?.(res.courtImmunity)
      if (res.suspicion < 0) blueside?.suspect?.('dossier', { played })
      if (res.precinctCool > 0 && precinctId != null) precincts?.cool?.(precinctId, res.precinctCool)
      return res
    },
    get brokenRole() {
      const i = hurt.findIndex((h) => h >= 1)
      return i >= 0 ? tier.roles[i] : null
    },
    get principal() {
      return cars.find((c) => c.role === 'principal') ?? null
    },
    get progress() {
      const p = vip.principal
      return p ? p.hurt : 0
    },
    clear() {
      path = null
      cars.length = 0
      vip.siren = vip.clearAhead = vip.plough = vip.blockedBy = vip.route = null
      vip.draft = false
      tier = TIERS.minister
      tripLimit = TRIP
      s = v = gone = blocked = hoot = 0
      rammed = tier.roles.map(() => 0)
      hurt = tier.roles.map(() => 0)
      brokenAge = 0
      toldBroken = false
      dossierHold = 0
      dossierTaken = false
      pendingDossier = null
      drafted = told = outrun = false
      runners = []
      led = 0
      wait = EVERY[0] + random() * (EVERY[1] - EVERY[0])
    },
    // Start a convoy on the main road the player is on, BEHIND metres back. Returns true when it could. dry: only whether
    // it could, for somebody who wants to know where the next one can come by.
    spawn(car, which = 'minister', opts = {}) {
      const chosen = TIERS[which] ?? TIERS.minister
      const roles = chosen.roles
      const minBack = (opts.ahead ? 0 : BEHIND) + GAP * (roles.length - 1) + 20
      const r = city.nearestRoad(car.x, car.z, opts.forced ? 180 : 25, (e) => e.kind <= MAIN && !e.dead)
      if (!r) return false
      // Travel the way the player is facing along the edge.
      const forward = Math.cos(wrap(r.h - car.h)) > 0
      if (!forward && r.e.flags & ONEWAY) {
        if (!opts.forced) return false
      }
      const goFwd = r.e.flags & ONEWAY ? true : forward
      const from = goFwd ? r.e.a : r.e.b
      const xs = [], zs = [], ys = [], ks = [], ow = []
      const ws = []
      const first = along(r.e, from, city)
      for (let i = 0; i < first.pts.length; i += 2) { xs.push(first.pts[i]); zs.push(first.pts[i + 1]); ys.push(first.ys[i / 2]); ws.push(r.e.width); ks.push(r.e.kind); ow.push(!!(r.e.flags & ONEWAY)) }
      let behind = goFwd ? r.s : r.e.len - r.s, key = from, edge = r.e, guard = 0
      while (behind < minBack && guard++ < 28) {
        const node = city.nodes.get(key)
        if (!node) break
        const h = heading(xs[0], zs[0], xs[1], zs[1])
        let best = null, score = -Infinity
        for (const e of node.edges) {
          if (e === edge || e.a === e.b || e.kind > MAIN || e.dead) continue
          if (e.flags & ONEWAY && e.b !== key) continue
          const res = along(e, e.a === key ? e.b : e.a, city), p = res.pts, n = p.length
          if (n < 4) continue
          const turn = Math.abs(wrap(h - heading(p[n - 4], p[n - 3], p[n - 2], p[n - 1])))
          if (turn > 1.2) continue
          const sc = -turn - (e.kind <= 1 ? 0 : 0.15)
          if (sc > score) { score = sc; best = { e, p, ys: res.ys } }
        }
        if (!best) break
        const n = best.p.length
        for (let i = n - 4; i >= 0; i -= 2) { xs.unshift(best.p[i]); zs.unshift(best.p[i + 1]); ys.unshift(best.ys[i / 2]); ws.unshift(best.e.width); ks.unshift(best.e.kind); ow.unshift(!!(best.e.flags & ONEWAY)) }
        behind += best.e.len
        edge = best.e
        key = best.e.a === key ? best.e.b : best.e.a
      }
      if (!opts.forced && behind < BEHIND + GAP * (roles.length - 1) + 20) return false
      if (behind < GAP * (roles.length - 1) + 20 && !opts.ahead) return false
      if (opts.dry) return true
      tier = chosen
      met = false
      tripLimit = Number.isFinite(opts.trip) && opts.trip > 400 ? opts.trip : chosen.trip
      const cum = [0]
      for (let i = 1; i < xs.length; i++) cum.push(cum[i - 1] + Math.hypot(xs[i] - xs[i - 1], zs[i] - zs[i - 1]))
      const at = cum[cum.length - 1] - (goFwd ? r.e.len - r.s : r.s)
      path = { xs, zs, ys, cum, ks, ow, ws, edge: r.e, node: goFwd ? r.e.b : r.e.a }
      s = opts.ahead ? Math.min(cum[cum.length - 1] - 4, Math.max(GAP * (roles.length - 1) + 12, at + opts.ahead)) : Math.max(GAP * (roles.length - 1) + 20, at - BEHIND)
      v = SPEED.main
      gone = blocked = hoot = 0
      rammed = roles.map(() => 0)
      hurt = roles.map(() => 0)
      brokenAge = 0
      toldBroken = false
      dossierHold = 0
      dossierTaken = false
      pendingDossier = null
      drafted = told = false
      vip.blockedBy = null
      led = 0
      outrun = false
      runners = chosen.race ? roles.map((_, i) => ({ s: s - i * RACE.gap, v, side: i % 2, off: null, pace: 1.04 - 0.03 * i, think: 0, slip: null, left: 0, t: 0, turn: 1 })) : []
      extend()
      return true
    },
    frame(dt, car, heat = 0, opts = {}) {
      dt = Math.max(0, Math.min(0.25, +dt || 0))
      const news = []
      if (!path) {
        if (heat > 0 || opts?.hold) return news
        if ((wait -= dt * (opts?.night ? 1.6 : 1)) > 0) return news
        const which = pickRandomTier(opts?.night), route = vip.route
        vip.route = null
        if (!(route && vip.spawn(route, which, { forced: true })) && !vip.spawn(car, which)) { wait = 6; return news }
        met = true
      }
      extend()
      if (tier.race) return raceFrame(dt, car, opts, news)
      const roles = tier.roles
      // Speed: fast on the big roads, slower on the rest and into sharp bends; held up by a car in front.
      const lead = point(s)
      const ahead = point(s + 40)
      const bend = Math.abs(wrap(ahead.h - lead.h))
      let want = bend > 0.6 ? SPEED.turn : lead.kind <= 1 ? SPEED.fast : SPEED.main
      want = Math.min(want, bendLimit(s, v))
      let blockedBy = null
      if (opts?.blockers?.length) {
        const fx = Math.sin(lead.h), fz = -Math.cos(lead.h), rx = Math.cos(lead.h), rz = Math.sin(lead.h)
        const reach = Math.max(16, v * 1.4)
        let closest = Infinity
        for (const b of opts.blockers) {
          if (!b || !Number.isFinite(b.x) || !Number.isFinite(b.z)) continue
          if (b.y !== undefined && Number.isFinite(lead.y) && Math.abs(b.y - lead.y) > 3) continue
          const bx = b.x - lead.x, bz = b.z - lead.z
          const lon = bx * fx + bz * fz, lat = bx * rx + bz * rz
          const rad = b.radius ?? 3.5
          if (lon > 0 && lon < reach && Math.abs(lat) < rad && lon < closest) {
            closest = lon
            blockedBy = b
          }
        }
      }
      vip.blockedBy = blockedBy
      const dx = car.x - lead.x, dz = car.z - lead.z, d = Math.hypot(dx, dz)
      const inFront = d < 30 && Math.sin(lead.h) * dx - Math.cos(lead.h) * dz > 2 && Math.abs(Math.cos(lead.h) * dx + Math.sin(lead.h) * dz) < 3.5
      // Somebody in the way is not waited for: the lead car comes on, a little faster than they go.
      if (inFront) want = Math.min(want, Math.max(car.speed + SHOVE.closing, 8))
      // Roadblocks, unrest or wrecks directly ahead stop the convoy instead of letting it pass through.
      if (blockedBy) {
        want = 0
        if (Math.hypot(blockedBy.x - lead.x, blockedBy.z - lead.z) < (blockedBy.radius ?? 3.5) + 4) v = 0
      }
      // A broken car or a dead end stops the convoy dead.
      const atEnd = path.cum[path.cum.length - 1] > 0 && s >= path.cum[path.cum.length - 1] - 2
      if (atEnd) { want = 0; v = 0 }
      const brokenAt = hurt.findIndex((h) => h >= 1)
      if (brokenAt >= 0) {
        want = 0
        brokenAge += dt
        if (!toldBroken) {
          toldBroken = true
          news.push({ name: 'vip-broken', role: roles[brokenAt], dossier: worth(), tier: tier.id, title: tier.title })
        }
      }
      const decel = blockedBy ? 24 : 9
      v += Math.max(-decel * dt, Math.min(4 * dt, want - v))
      s += v * dt
      gone += v * dt
      // Lay out the cars behind the lead one.
      cars.length = 0
      roles.forEach((role, i) => {
        const p = placed(s - i * GAP)
        cars.push({ x: p.x, y: p.y, z: p.z, h: p.h, speed: v, role, build: buildFor(tier, role), hurt: hurt[i], broken: hurt[i] >= 1 })
      })
      const big = tier.id === 'cabinet' || tier.id === 'state'
      vip.siren = { x: lead.x, y: lead.y, z: lead.z, distance: d }
      vip.clearAhead = { x: lead.x, y: lead.y, z: lead.z, h: lead.h, reach: big ? 120 : 90 }
      vip.plough = { x: lead.x, y: lead.y, z: lead.z, h: lead.h, width: SHOVE.width, reach: big ? 60 : SHOVE.reach }
      if (!told && d < 260) {
        told = true
        news.push({ name: 'vip-coming', tier: tier.id, title: tier.title, minister: tier.minister, count: roles.length })
      }
      // In the way: the lead car hoots, and after a while it is an offence.
      if (brokenAt < 0 && !blockedBy && inFront && v < want + 6 && car.speed < SPEED.main - 4) {
        blocked += dt
        if ((hoot -= dt) <= 0) { hoot = 2.5; news.push({ name: 'vip-hoot' }) }
        if (blocked > 7) { blocked = -20; news.push({ name: 'vip-obstructed' }) }
      } else blocked = Math.max(0, blocked - dt)
      // Stopping beside a broken convoy for 3 s scoops the minister's blackmail dossier.
      if (brokenAt >= 0 && !dossierTaken) {
        const p = vip.principal ?? cars[brokenAt]
        const sameY = !p || !Number.isFinite(car.y) || !Number.isFinite(p.y) || Math.abs(car.y - p.y) <= 3
        const pd = p && sameY ? Math.hypot(car.x - p.x, car.z - p.z) : Infinity
        if (pd < 20 && Math.abs(car.speed ?? 0) < 12) {
          dossierHold += dt
          if (dossierHold >= 3) {
            dossierTaken = true
            pendingDossier = { amount: worth(), tier: tier.id, title: tier.title }
            news.push({ name: 'vip-dossier', amount: worth(), tier: tier.id, title: tier.title, choices: dossierPromptOptions({ amount: worth(), title: tier.title, tier: tier.id }) })
          }
        } else dossierHold = Math.max(0, dossierHold - dt * 0.5)
      }
      // Tucked in behind the last car at speed: drafting the motorcade.
      const tail = cars[cars.length - 1]
      const tx = car.x - tail.x, tz = car.z - tail.z, td = Math.hypot(tx, tz)
      vip.draft = td < 35 && car.speed > 22 && Math.cos(wrap(car.h - tail.h)) > 0.94 && -(Math.sin(tail.h) * tx - Math.cos(tail.h) * tz) > 3
      if (vip.draft && !drafted) { drafted = true; news.push({ name: 'vip-draft', tier: tier.id }) }
      for (let i = 0; i < rammed.length; i++) rammed[i] = Math.max(0, rammed[i] - dt)
      if (gone > tripLimit || d > 1100 || (brokenAge > 0 && (d > 320 || brokenAge > 45))) {
        news.push({ name: 'vip-gone', tier: tier.id })
        vip.clear()
      }
      return news
    },
    // The player's car touching a convoy car. Either the convoy is running the player off the road
    // (the player ahead of it and slower): { shove: true, push: [dvx, dvz], spin, damage, news 'vip-shoved' },
    // to add to the player's velocity and yaw rate; no offence, the player was in the way. Or the player
    // hit the convoy: { role, rel, damage, broken, news 'vip-rammed' }. Null when nothing touches, or too gently.
    contact(x, z, vx = 0, vz = 0, opts = {}) {
      if (!path) return null
      const roles = tier.roles
      const phl = opts?.hl ?? 2.25, phw = opts?.hw ?? 0.95
      const hasY = opts?.y !== undefined && Number.isFinite(opts.y)
      for (let ci = 0; ci < cars.length; ci++) {
        if ((rammed[ci] ?? 0) > 0) continue
        const c = cars[ci]
        if (hasY && Number.isFinite(c.y) && Math.abs(opts.y - c.y) > 2.5) continue
        const ext = extentFor(c)
        const dx = x - c.x, dz = z - c.z
        const lon = Math.sin(c.h) * dx - Math.cos(c.h) * dz, lat = Math.cos(c.h) * dx + Math.sin(c.h) * dz
        if (Math.abs(lon) > ext.hl + phl || Math.abs(lat) > ext.hw + phw) continue
        const fx = Math.sin(c.h), fz = -Math.cos(c.h), closing = c.speed - (vx * fx + vz * fz)
        if (lon > 1.0 && Math.abs(lat) < 1.6 && closing > 1 && c.speed > 5) {
          // To the side the player is on, or to the left kerb when dead ahead (South Africa drives on the left).
          const side = lat > 0.3 ? 1 : -1, rx = Math.cos(c.h) * side, rz = Math.sin(c.h) * side
          rammed[ci] = 1.2
          return {
            role: c.role, rel: closing, shove: true,
            push: [rx * SHOVE.side + fx * closing * 0.6, rz * SHOVE.side + fz * closing * 0.6],
            spin: side * SHOVE.spin, damage: SHOVE.damage, news: { name: 'vip-shoved', role: c.role },
          }
        }
        const rel = Math.hypot(vx - Math.sin(c.h) * c.speed, vz + Math.cos(c.h) * c.speed)
        if (rel < 3) continue // a gentle touch: keep checking the other cars, do not end the search
        rammed[ci] = 1.5
        const role = roles[ci]
        const tough = role === 'principal' || role === 'backup' || role === 'racer' ? tier.tough : role === 'tactical' ? Math.max(24, tier.tough) : ROLE_TOUGH[role] ?? 14
        hurt[ci] = Math.min(1, hurt[ci] + rel / tough)
        return { role: c.role, rel, damage: hurt[ci], broken: hurt[ci] >= 1, news: { name: 'vip-rammed', role: c.role } }
      }
      return null
    },
  }
  // A traffic car at (x, z, y) in the lead car's way or alongside the convoy: where to push it, off
  // the carriageway onto the verge on its side of the convoy's line ({ x, z, h, side }), or null.
  vip.shove = (x, z, y) => {
    const p = vip.plough
    if (!p) return null
    const hasY = y !== undefined && Number.isFinite(y)
    if (hasY && Number.isFinite(p.y) && Math.abs(y - p.y) > 3) return null
    const dx = x - p.x, dz = z - p.z
    const lon = Math.sin(p.h) * dx - Math.cos(p.h) * dz, lat = Math.cos(p.h) * dx + Math.sin(p.h) * dz
    let hit = lon >= 2 && lon <= p.reach && Math.abs(lat) <= p.width
    let refH = p.h, refLat = lat
    if (!hit && Math.abs(lat) >= 1.2 && Math.abs(lat) <= p.width && lon <= 2 && lon >= -(cars.length - 1) * GAP - 3) hit = true
    if (!hit) {
      for (const c of cars) {
        if (hasY && Number.isFinite(c.y) && Math.abs(y - c.y) > 3) continue
        const ext = extentFor(c)
        const cdx = x - c.x, cdz = z - c.z
        const clon = Math.sin(c.h) * cdx - Math.cos(c.h) * cdz, clat = Math.cos(c.h) * cdx + Math.sin(c.h) * cdz
        if (Math.abs(clon) <= ext.hl + 0.25 && Math.abs(clat) <= p.width) { hit = true; refH = c.h; refLat = clat; break }
      }
    }
    if (!hit) return null
    const road = city.nearestRoad(x, z, 15, undefined, hasY ? y : undefined)
    if (!road) return null
    // The road's own right-hand normal, turned to point the way the car is to go.
    const side = refLat > 0.3 ? 1 : -1
    let nx = Math.cos(road.h), nz = Math.sin(road.h)
    if (nx * Math.cos(refH) + nz * Math.sin(refH) < 0) { nx = -nx; nz = -nz }
    const out = road.e.width / 2 + SHOVE.verge
    return { x: road.x + nx * side * out, z: road.z + nz * side * out, h: road.h, side }
  }
  // The path ahead of the lead car is grown junction by junction: the straightest main road on, never back.
  function extend() {
    if (!path) return
    let guard = 0
    while (path.cum[path.cum.length - 1] < s + 260 && guard++ < 20) {
      const node = city.nodes.get(path.node)
      if (!node) break
      const n = path.xs.length
      const h = heading(path.xs[n - 2], path.zs[n - 2], path.xs[n - 1], path.zs[n - 1])
      let best = null, score = -Infinity
      for (const e of node.edges) {
        if (e === path.edge || e.kind > MAIN || e.dead) continue
        if (e.flags & ONEWAY && e.a !== node.key) continue
        const res = along(e, node.key, city), p = res.pts
        if (p.length < 4) continue
        const turn = Math.abs(wrap(heading(p[0], p[1], p[2], p[3]) - h))
        if (turn > 1.9) continue
        const sc = -turn - (e.kind <= 1 ? 0 : 0.15)
        if (sc > score) { score = sc; best = { e, p, ys: res.ys } }
      }
      if (!best) break
      for (let i = 2; i < best.p.length; i += 2) {
        const x = best.p[i], z = best.p[i + 1], k = path.xs.length - 1
        path.cum.push(path.cum[k] + Math.hypot(x - path.xs[k], z - path.zs[k]))
        path.xs.push(x); path.zs.push(z); path.ys.push(best.ys[i / 2])
        path.ks.push(best.e.kind); path.ws.push(best.e.width); path.ow.push(!!(best.e.flags & ONEWAY))
      }
      path.edge = best.e
      path.node = best.e.a === node.key ? best.e.b : best.e.a
    }
    // A dead end of the main roads: the convoy stops at it and leaves once the player is away.
    const end = path.cum[path.cum.length - 1]
    if (s >= end - 2) { s = end - 2; v = 0 }
  }
  // A point `at` metres along the path, in the fast lane (left of the centre line on a two-way road).
  function point(at, side) {
    const { xs, zs, ys, cum } = path
    at = Math.max(0, Math.min(cum[cum.length - 1], at))
    let i = 1
    while (i < cum.length - 1 && cum[i] < at) i++
    const t = (at - cum[i - 1]) / (cum[i] - cum[i - 1] || 1)
    const h = heading(xs[i - 1], zs[i - 1], xs[i], zs[i])
    const x = xs[i - 1] + (xs[i] - xs[i - 1]) * t, z = zs[i - 1] + (zs[i] - zs[i - 1]) * t
    const y = ys ? ys[i - 1] + (ys[i] - ys[i - 1]) * t : 0
    const off = side ?? (path.ow[i] ? 0 : -1.7)
    return { x: x + Math.cos(h) * off, y, z: z + Math.sin(h) * off, h, kind: path.ks[i], oneway: path.ow[i], width: path.ws[i] ?? 7 }
  }
  // The speed at `at` from which every bend ahead can still be taken on those tyres.
  function bendLimit(at, v) {
    let best = Infinity
    for (let d = 0, far = (v * v) / (2 * TYRES.brake) + TYRES.round; d <= far; d += 8) {
      const turn = Math.abs(wrap(point(at + d + TYRES.round).h - point(at + d - TYRES.round).h))
      if (turn < 0.04) continue
      best = Math.min(best, Math.sqrt((TYRES.side * 2 * TYRES.round) / turn + 2 * TYRES.brake * Math.max(0, d - TYRES.round)))
    }
    return best
  }
  // Where a car is drawn and hit: corners rounded, and the nose turning through them instead of snapping round.
  function placed(at, side) {
    const p = point(at, side), a = point(at - TYRES.round, 0), b = point(at + TYRES.round, 0)
    if (Math.abs(wrap(b.h - a.h)) < 0.02) return p
    // Along the middle of the road first, then out to its lane on the way the nose points.
    const c = point(at, 0), h = heading(a.x, a.z, b.x, b.z), off = side ?? (p.oneway ? 0 : -1.7)
    return { ...p, x: (a.x + 2 * c.x + b.x) / 4 + Math.cos(h) * off, z: (a.z + 2 * c.z + b.z) / 4 + Math.sin(h) * off, h }
  }
  // Ministers racing: each has a place along the path, a lane (0 or 1) and a nerve that comes and goes.
  function raceFrame(dt, car, opts, news) {
    const end = path.cum[path.cum.length - 1] - 2
    const carAt = (r) => { const p = point(r.s, r.off ?? 0), dx = car.x - p.x, dz = car.z - p.z; return { lon: Math.sin(p.h) * dx - Math.cos(p.h) * dz, lat: Math.cos(p.h) * dx + Math.sin(p.h) * dz } }
    const front = Math.max(...runners.map((r) => r.s))
    runners.forEach((r, i) => {
      const here = point(r.s), later = point(r.s + Math.max(15, r.v * 1.2))
      // Two lanes to race in: the carriageway's on a one-way, the wide road's own two, or the wrong side of a narrow one.
      const lanes = here.oneway ? [-1.8, 1.8] : here.width >= 11 ? [-1.7, -4.7] : [-1.7, 1.7]
      if (r.off === null) r.off = lanes[r.side]
      const bend = Math.abs(wrap(later.h - here.h))
      if ((r.think -= dt) <= 0) { r.think = 3 + 4 * random(); r.pace = 0.93 + 0.12 * random() }
      let want = (bend > 0.6 ? RACE.turn : bend > 0.25 ? RACE.main * 0.75 : here.kind <= 1 ? RACE.fast : RACE.main) * r.pace * (front - r.s > 25 ? 1.08 : 1)
      want = Math.min(want, bendLimit(r.s, r.v))
      const broken = hurt[i] >= 1
      // Round whoever is ahead: another minister, or the player.
      const near = (lon, lat) => lon > 1 && lon < Math.max(14, r.v * 0.8) && Math.abs(lat) < 2.2
      const me = carAt(r)
      let ahead = near(me.lon, me.lat)
      for (const o of runners) if (o !== r && near(o.s - r.s, (o.off ?? 0) - r.off)) ahead = true
      if (ahead && !(r.moved > 0)) { r.side = 1 - r.side; r.moved = 1.5 }
      r.moved = Math.max(0, (r.moved ?? 0) - dt)
      if (ahead && me.lon > 1 && me.lon < 12 && Math.abs(me.lat) < 1.6) want = Math.min(want, Math.max(8, (car.speed ?? 0) + SHOVE.closing))
      // They are politicians, not drivers.
      if (!broken && !r.slip && r.v > 18 && random() < 1 - Math.exp(-RACE.slip * (1 + 2 * bend) * dt)) {
        const x = random()
        r.slip = x < 0.45 ? 'wide' : x < 0.8 ? 'lockup' : 'spin'
        r.left = r.slip === 'spin' ? 1.6 : 1.2
        r.t = 0
        r.turn = random() < 0.5 ? -1 : 1
        news.push({ name: 'vip-slip', kind: r.slip, who: tier.names[i], distance: Math.hypot(car.x - cars[i]?.x, car.z - cars[i]?.z) || 0 })
      }
      let aim = lanes[r.side], spin = 0, grip = 6
      if (r.slip) {
        r.t += dt
        if (r.slip === 'wide') { aim += 2 * r.turn; want *= 0.75 } else { want = r.slip === 'spin' ? 4 : 10; grip = 14 }
        if (r.slip === 'spin') spin = r.turn * 2 * Math.PI * Math.min(1, r.t / 1.6)
        if ((r.left -= dt) <= 0) r.slip = null
      }
      // A roadblock, a wreck or a protest in the way stops them like anyone.
      for (const b of opts?.blockers ?? []) {
        const dx = b.x - here.x, dz = b.z - here.z, lon = Math.sin(here.h) * dx - Math.cos(here.h) * dz, lat = Math.cos(here.h) * dx + Math.sin(here.h) * dz, rad = b.radius ?? 3.5
        if (b.y !== undefined && Math.abs(b.y - here.y) > 3) continue
        if (lon > 0 && lon < Math.max(20, r.v * 1.6) + rad && Math.abs(lat) < rad + 1) { want = 0; grip = 24; if (lon < rad + 5) r.v = 0 }
      }
      if (broken) { want = 0; grip = 9 }
      r.v += Math.max(-Math.max(grip, 9) * dt, Math.min(6 * dt, want - r.v))
      r.s += r.v * dt
      if (r.s >= end) { r.s = end; r.v = 0 }
      r.off += Math.max(-4 * dt, Math.min(4 * dt, aim - r.off))
      r.spin = spin
    })
    const going = runners.filter((_, i) => hurt[i] < 1)
    const best = going.reduce((a, r) => (!a || r.s > a.s ? r : a), null)
    if (best) { gone += Math.max(0, best.s - s); s = Math.max(s, best.s); v = best.v }
    cars.length = 0
    runners.forEach((r, i) => {
      const p = placed(r.s, r.off)
      cars.push({ x: p.x, y: p.y, z: p.z, h: p.h + r.spin, speed: r.v, role: 'racer', name: tier.names[i], build: tier.field[i], hurt: hurt[i], broken: hurt[i] >= 1 })
    })
    const far = Math.min(...cars.map((c) => Math.hypot(car.x - c.x, car.z - c.z)))
    const lead = cars[runners.indexOf(best ?? runners[0])]
    // No lights and no siren: they are not here. Traffic still has to look out for itself.
    vip.siren = vip.clearAhead = vip.blockedBy = null
    vip.plough = best ? { x: lead.x, y: lead.y, z: lead.z, h: lead.h, width: SHOVE.width, reach: 30 } : null
    if (!told && far < 260) {
      told = true
      news.push({ name: 'vip-coming', tier: tier.id, title: tier.title, minister: tier.minister, count: cars.length })
    }
    const brokenAt = hurt.findIndex((h) => h >= 1)
    if (brokenAt >= 0) {
      brokenAge += dt
      if (!toldBroken) { toldBroken = true; news.push({ name: 'vip-broken', role: 'racer', dossier: tier.dossier, tier: tier.id, title: tier.title }) }
      const c = cars[brokenAt], level = !Number.isFinite(car.y) || !Number.isFinite(c.y) || Math.abs(car.y - c.y) <= 3
      dossierHold = level && Math.hypot(car.x - c.x, car.z - c.z) < 20 && Math.abs(car.speed ?? 0) < 12 ? dossierHold + dt : Math.max(0, dossierHold - dt * 0.5)
      if (dossierHold >= 3 && !dossierTaken) {
        dossierTaken = true
        pendingDossier = { amount: tier.dossier, tier: tier.id, title: tier.title }
        news.push({ name: 'vip-dossier', amount: tier.dossier, tier: tier.id, title: tier.title, choices: dossierPromptOptions({ amount: tier.dossier, title: tier.title, tier: tier.id }) })
      }
    }
    // In front of every one of them, at speed, for long enough: beaten.
    if (best && !outrun) {
      const at = carAt(best)
      led = at.lon > 3 && at.lon < 200 && Math.abs(at.lat) < 25 && car.speed > 20 ? led + dt : Math.max(0, led - dt)
      if (led >= RACE.lead) { outrun = true; news.push({ name: 'vip-outrun', prize: RACE.prize }) }
    }
    vip.draft = false
    for (let i = 0; i < rammed.length; i++) rammed[i] = Math.max(0, rammed[i] - dt)
    if (far > 1100 || (gone > tripLimit && far > 250) || (brokenAge > 0 && (Math.hypot(car.x - cars[brokenAt].x, car.z - cars[brokenAt].z) > 320 || brokenAge > 45))) {
      news.push({ name: 'vip-gone', tier: tier.id })
      vip.clear()
    }
    return news
  }
  return vip
}
