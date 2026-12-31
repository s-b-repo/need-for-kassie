// Guns, in a driving game. Sbu shoots from the car, and so do rival crews (networks.js hunters) and the
// escorts of a hold-up (holdups.js). Shooting goes on the docket for good (wanted.js: the player asked
// for it to be on record and to leave a level that cannot be bought off).
//
// The rules of play:
// - Anything can be shot: cars (tyres, engine, glass, body), KSS units, people on foot and officers on foot.
//   It stays non-graphic: a disabled car stops and its people get out and run (`bailed`); a person who is
//   hit falls and stays down (`down`), with no blood, and the host fades them out like a knock-down.
// - Every shot scares the people near it (`shot` news carries where: walkers within SCARE m run).
// - KSS answers the way a chase does: the host raises the chase by `heat` stars, to at least `least`.
//   A unit or an officer hit: least 3. A person down: least 2. Shooting earns no hustle points.
// - The docket: fire() returns `charges`, wanted.js note() names: 'shooting' once an incident (shots more
//   than INCIDENT s apart), 'shot-unit' once for each KSS vehicle hit in an incident, 'shot-person' and
//   'shot-officer' for each person down. Each one puts the docket up a level and marks it.
// - Online, players can shoot each other's cars when both have switched it on (`pvp` in their state,
//   fairGame()). The player who is hit decides it: struck() traces the other's shots against its own car,
//   so a cheat cannot claim a hit that missed.
// - The pistol (an invented make) is sold on the black market (reputation.js 'pistol'); rounds come in
//   boxes. No gunfire in races.
//
// Pure logic, no DOM, no three.js. Coordinates: x east, z south; heading h, forward (sin h, -cos h).
//
//   const gun = createGun({ storage, random })
//   gun.owned / gun.give()          the black market hands it over (and inventory.js 'pistol' goes in the pockets)
//   gun.seize()                     a search took it (inventory.js LAWS 'firearm' seizes): no gun, no rounds
//   gun.ammo, gun.mag, gun.reloading
//   gun.buyAmmo(wallet)             a box of BOX rounds for BOX_PRICE, up to CARRY   -> { ok, cost, reason }
//   gun.frame(dt)                   reload time and the shooter's spread recovering
//   gun.fire({ x, z, aim, speed, targets, race, random })   one shot from the car along heading `aim`
//       targets: cars [{ id, x, z, h, length, width, kind, unit, armour, tyres, player }]
//                people [{ id, x, z, person: true, unit }]
//         kind: 'hunter' | 'escort' | 'van' | 'unit' | 'traffic' | ...; unit: KSS; player: another player's
//         car (pass it only when fairGame()); armour 0..1 (a cash van: 0.9) turns engine and glass hits away;
//         tyres 'solid' cannot go flat, 'tough' take TOUGH_HITS
//       -> { shot: true, aimed, hit: { id, part, fx, at, wheel, flat, disabled, bailed, down, remote } | null, heat, least, charges, news }
//          at: where the round landed {x, z}; fx: the gunfx.js hit kind (FX). Draw it with gunfx.js
//          fx.shot({ from: muzzleOf(car, aimed), to: hit ? at : endOf(from, aimed), hit: hit?.fx ?? null })
//          or { shot: false, reason }. aimed: the angle the shot went (online: send it in `shots`).
//   gun.state(id)                   what the shots have done to target id: { tyres: [4], engine, glass, disabled }
//   gun.forget(id)                  a target is gone (despawned, or the hold-up is over)
//
//   incoming(shooter, car, dt, { random, glass, armour })   an armed enemy's fire at the player's car:
//       shooter { x, z, h, speed, rate }, car { x, z, h, speed }
//       -> [{ zone, at, harm, glass, round }] blows for carDamage.js wear.hit (glass: the car's glass part;
//          bulletproof glass turns glass hits away (held), armour scales the harm; round: a round through the
//          side glass, which breaks a standard or laminated window whatever the harm). The host adds the
//          returned harm to car.damage, as for any blow.
//   fairGame(mine, theirs)          both players' states have pvp: true
//   struck(theirs, car, { glass, armour, me })   the other player's shots this packet (theirs.shots) against
//       this player's car -> [{ zone, at, harm, glass }] for wear.hit
//
// News: { type: 'shot', x, z }, { type: 'tyre', id, wheel }, { type: 'engine', id }, { type: 'glass', id },
//       { type: 'disabled', id, kind }, { type: 'bailed', id }, { type: 'down', id, unit },
//       { type: 'empty' }, { type: 'reload' }
// Voice: GUN_LINES (Sbu) and holdups.js HOLDUP_LINES (the crews and guards), in soundstage.json.

// Sbu's lines for the gun (voice ids, soundstage.json): pick one of a list at random.
export const GUN_LINES = {
  reload: ['sbu-gun-reload-1', 'sbu-gun-reload-2'], empty: ['sbu-gun-empty-1'], flat: ['sbu-gun-flat-1', 'sbu-gun-flat-2'],
  bailed: ['sbu-gun-bailed-1', 'sbu-gun-bailed-2'], incoming: ['sbu-gun-incoming-1', 'sbu-gun-incoming-2', 'sbu-gun-incoming-3'],
  held: ['sbu-gun-held-1'],
}
export const MAG = 15, CARRY = 90, BOX = 30, BOX_PRICE = 450, RELOAD = 1.8
export const RANGE = 80 // metres a shot carries
export const SCARE = 35 // metres: people this near a shot run
export const WEAPON_MODS = {
  suppressor: { id: 'suppressor', name: 'Suppressor', price: 8500, scareRadius: 12, callDelay: 12, desc: 'Cuts gunshot scare radius to 12 m and delays KSS patrol call-in.' },
  extmag: { id: 'extmag', name: 'Extended Mag', price: 5500, mag: 24, carry: 120, desc: 'Expands magazine to 24 rounds and carry limit to 120.' },
  ap: { id: 'ap', name: 'Tyre-Shredder / AP Rounds', price: 11000, armourCut: 0.6, solidHits: 4, toughHits: 3, normalHits: 1, desc: 'Armour-piercing rounds cut vehicle armour by 60% and shred solid Rhino & tough Kluis tyres.' },
}
// gunfx.js (Blender session) hit kinds, by the part a round hit. A miss: hit null, and gunfx.js endOf(from, aim).
export const FX = { tyre: 'tyre', glass: 'glass', engine: 'metal', body: 'metal', person: 'person' }
export const INCIDENT = 20 // seconds: shots closer together than this are one shooting on the docket
export const PERSON = 0.35 // metres: a person's radius, for the shot
const KEY = 'need-for-kassie:gun:1'
const TYRE_HITS = 2, ENGINE_HITS = 8
export const TOUGH_HITS = 6 // tyres: 'tough' (the cash van) take three times the hits of a normal tyre
const { sin, cos, abs, hypot, min, max, PI } = Math
const clamp = (x, a, b) => min(b, max(a, x))

// Where a ray from (x, z) along heading `aim` first meets a car's footprint: distance and the hit point in the
// car's own frame (u along its length, forward positive; v across, right positive), or null.
export function rayHit(x, z, aim, t) {
  if (![x, z, aim, t?.x, t?.z, t?.h].every(Number.isFinite)) return null
  const dx = sin(aim), dz = -cos(aim)
  const fx = sin(t.h), fz = -cos(t.h), rx = cos(t.h), rz = sin(t.h)
  const ox = x - t.x, oz = z - t.z
  // into the car's frame
  const ou = ox * fx + oz * fz, ov = ox * rx + oz * rz
  const du = dx * fx + dz * fz, dv = dx * rx + dz * rz
  const L = (t.length ?? 4.4) / 2, W = (t.width ?? 1.8) / 2
  let t0 = 0, t1 = RANGE
  for (const [o, d, lim] of [[ou, du, L], [ov, dv, W]]) {
    if (abs(d) < 1e-9) { if (abs(o) > lim) return null; continue }
    let a = (-lim - o) / d, b = (lim - o) / d
    if (a > b) [a, b] = [b, a]
    t0 = max(t0, a); t1 = min(t1, b)
    if (t0 > t1) return null
  }
  return { d: t0, u: ou + du * t0, v: ov + dv * t0, L, W }
}

// Where a ray meets a person (a circle of radius PERSON): the distance, or null.
export function rayPerson(x, z, aim, p) {
  if (![x, z, aim, p?.x, p?.z].every(Number.isFinite)) return null
  const dx = sin(aim), dz = -cos(aim), ox = p.x - x, oz = p.z - z
  const along = ox * dx + oz * dz
  if (along < 0 || along > RANGE) return null
  const off = abs(ox * dz - oz * dx)
  return off <= PERSON ? { d: along - Math.sqrt(PERSON * PERSON - off * off) } : null
}

// Which part a hit point is: a tyre near a wheel, the engine in the front third, glass in the middle, body behind.
export function partOf({ u, v, L, W }) {
  const wu = L * 0.68, near = 0.75
  for (const [i, su, sv] of [[0, 1, -1], [1, 1, 1], [2, -1, -1], [3, -1, 1]])
    if (abs(u - su * wu) < near && abs(abs(v) - W) < 0.45 && Math.sign(v || 1) === sv) return { part: 'tyre', wheel: i }
  if (u > L / 3) return { part: 'engine' }
  if (u > -L / 3) return { part: 'glass' }
  return { part: 'body' }
}

export function createGun({ storage = null, random = Math.random } = {}) {
  const blankMods = () => ({ suppressor: false, extmag: false, ap: false })
  let saved = { owned: false, ammo: 0, mods: blankMods(), ammoType: 'std' }
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? 'null')
    if (v) {
      const mods = {
        suppressor: v.mods?.suppressor === true,
        extmag: v.mods?.extmag === true,
        ap: v.mods?.ap === true,
      }
      const maxC = mods.extmag ? WEAPON_MODS.extmag.carry : CARRY
      saved = {
        owned: !!v.owned,
        ammo: clamp(Math.floor(+v.ammo || 0), 0, maxC),
        mods,
        ammoType: mods.ap && v.ammoType === 'ap' ? 'ap' : 'std',
      }
    }
  } catch {}
  const maxMag = () => (saved.mods.extmag ? WEAPON_MODS.extmag.mag : MAG)
  const maxCarry = () => (saved.mods.extmag ? WEAPON_MODS.extmag.carry : CARRY)
  const save = () => { try { storage?.setItem(KEY, JSON.stringify(saved)) } catch {} }
  let mag = min(maxMag(), saved.ammo), reloading = 0, spread = 0
  const wear = new Map(), downed = new Set(), unitsHit = new Set()
  let clock = 0, lastShot = -Infinity
  const stateOf = (id) => {
    if (!wear.has(id)) wear.set(id, { tyres: [0, 0, 0, 0], engine: 0, glass: 0, disabled: false })
    return wear.get(id)
  }
  return {
    get owned() { return saved.owned },
    get ammo() { return saved.ammo },
    get mag() { return mag },
    get maxMag() { return maxMag() },
    get maxCarry() { return maxCarry() },
    get mods() { return { ...saved.mods } },
    get ammoType() { return saved.ammoType },
    get reloading() { return reloading > 0 },
    setAmmoType(type) {
      if (type === 'ap' && !saved.mods.ap) return false
      saved.ammoType = type === 'ap' ? 'ap' : 'std'
      save()
      return true
    },
    buyMod(id, wallet) {
      const m = WEAPON_MODS[id]
      if (!m) return { ok: false, reason: 'unknown' }
      if (!saved.owned) return { ok: false, reason: 'no-gun' }
      if (saved.mods[id]) return { ok: false, reason: 'owned' }
      if (!wallet?.spend?.(m.price, 'Weapon mod: ' + m.name)) return { ok: false, reason: 'cash', price: m.price }
      saved.mods[id] = true
      if (id === 'ap') saved.ammoType = 'ap'
      if (id === 'extmag') mag = min(maxMag(), saved.ammo)
      save()
      return { ok: true, mod: m, paid: m.price }
    },
    grantMod(id) {
      if (!WEAPON_MODS[id]) return false
      saved.mods[id] = true
      if (id === 'ap') saved.ammoType = 'ap'
      if (id === 'extmag') mag = min(maxMag(), saved.ammo)
      save()
      return true
    },
    give() { if (!saved.owned) { saved.owned = true; saved.ammo = max(saved.ammo, MAG * 2); mag = min(maxMag(), saved.ammo); save() } },
    seize() { saved = { owned: false, ammo: 0, mods: blankMods(), ammoType: 'std' }; mag = 0; reloading = 0; save() },
    buyAmmo(wallet) {
      if (!saved.owned) return { ok: false, cost: 0, reason: 'No gun to load' }
      if (saved.ammo >= maxCarry()) return { ok: false, cost: 0, reason: 'You carry enough' }
      if (!wallet || wallet.cash < BOX_PRICE || !wallet.spend(BOX_PRICE, 'Rounds')) return { ok: false, cost: BOX_PRICE, reason: 'Not enough cash' }
      saved.ammo = min(maxCarry(), saved.ammo + BOX); save()
      if (!mag) mag = min(maxMag(), saved.ammo)
      return { ok: true, cost: BOX_PRICE }
    },
    frame(dt) {
      dt = max(0, +dt || 0)
      clock += dt
      spread = max(0, spread - dt * 2.5)
      if (reloading > 0 && (reloading -= dt) <= 0) { reloading = 0; mag = min(maxMag(), saved.ammo); return [{ type: 'reload' }] }
      return []
    },
    reload() {
      if (reloading || mag >= min(maxMag(), saved.ammo) || !saved.ammo) return false
      reloading = RELOAD
      return true
    },
    fire({ x, z, aim, speed = 0, targets = [], race = false, random: rnd = random } = {}) {
      if (!saved.owned) return { shot: false, reason: 'no gun' }
      if (race) return { shot: false, reason: 'not in a race' }
      if (reloading) return { shot: false, reason: 'reloading' }
      if (!mag) { if (saved.ammo) reloading = RELOAD; return { shot: false, reason: 'empty', news: [{ type: 'empty' }] } }
      mag--; saved.ammo--; save()
      const suppressed = !!saved.mods.suppressor
      const apOn = !!saved.mods.ap && saved.ammoType === 'ap'
      const scareRadius = suppressed ? WEAPON_MODS.suppressor.scareRadius : SCARE
      const callDelay = suppressed ? WEAPON_MODS.suppressor.callDelay : 0
      const meta = { suppressed, scareRadius, callDelay, ammoType: apOn ? 'ap' : 'std' }
      // A shot from a moving car is wild; quick shots climb.
      const cone = (1.2 + min(4, abs(speed) / 8) + spread * 2.2) * PI / 180
      spread = min(3, spread + 0.8)
      const a = aim + (rnd() * 2 - 1) * cone
      let best = null
      for (const t of targets) {
        const r = t.person ? rayPerson(x, z, a, t) : rayHit(x, z, a, t)
        if (r && (!best || r.d < best.r.d)) best = { t, r }
      }
      const news = [{ type: 'shot', x, z }]
      const aimed = Math.round(a * 1e4) / 1e4
      // A new incident when the last shot was long enough ago.
      const charges = []
      if (clock - lastShot > INCIDENT) { charges.push('shooting'); unitsHit.clear() }
      lastShot = clock
      if (!best) return { shot: true, aimed, hit: null, heat: 0, least: 0, charges, news, ...meta }
      const { t, r } = best
      // Where the round landed, for gunfx.js shot({ from, to, hit }).
      const at = { x: Math.round((x + sin(a) * r.d) * 100) / 100, z: Math.round((z - cos(a) * r.d) * 100) / 100 }
      if (t.person) {
        if (downed.has(t.id)) return { shot: true, aimed, hit: null, heat: 0, least: 0, charges, news, ...meta }
        downed.add(t.id)
        news.push({ type: 'down', id: t.id, unit: !!t.unit })
        charges.push(t.unit ? 'shot-officer' : 'shot-person')
        return { shot: true, aimed, hit: { id: t.id, kind: 'person', part: 'person', fx: 'person', at, down: true, d: Math.round(r.d) }, heat: 1, least: t.unit ? 3 : 2, charges, news, ...meta }
      }
      if (t.unit && !unitsHit.has(t.id)) { unitsHit.add(t.id); charges.push('shot-unit') }
      const p = partOf(r)
      const hit = { id: t.id, kind: t.kind, part: p.part, fx: FX[p.part], at, wheel: p.wheel ?? null, d: Math.round(r.d), flat: false, disabled: false, bailed: false, pierced: false }
      const heat = t.unit ? 1 : 0, least = t.unit ? 3 : 0
      // Another player's car: that player's game decides what the shot did (struck()).
      if (t.player) { hit.remote = true; return { shot: true, aimed, hit, heat: 0, least: 0, charges, news, ...meta } }
      const s = stateOf(t.id)
      if (s.disabled) return { shot: true, aimed, hit, heat, least, charges, news, ...meta }
      const rawArmour = clamp(+t.armour || 0, 0, 1)
      const armour = apOn ? rawArmour * (1 - WEAPON_MODS.ap.armourCut) : rawArmour
      const needTyre = apOn
        ? (t.tyres === 'solid' ? WEAPON_MODS.ap.solidHits : t.tyres === 'tough' ? WEAPON_MODS.ap.toughHits : WEAPON_MODS.ap.normalHits)
        : (t.tyres === 'tough' ? TOUGH_HITS : TYRE_HITS)
      if (p.part === 'tyre') {
        const canPop = t.tyres !== 'solid' || apOn
        if (canPop) {
          if (apOn && (t.tyres === 'solid' || t.tyres === 'tough')) hit.pierced = true
          if (++s.tyres[p.wheel] === needTyre) { hit.flat = true; news.push({ type: 'tyre', id: t.id, wheel: p.wheel }) }
        }
      } else if (p.part === 'engine') {
        if (rnd() >= armour) {
          s.engine++
          if (apOn && rawArmour >= 0.5) hit.pierced = true
          news.push({ type: 'engine', id: t.id })
        }
      } else if (p.part === 'glass') {
        if (rnd() >= armour) {
          s.glass++
          if (apOn && rawArmour >= 0.5) hit.pierced = true
          news.push({ type: 'glass', id: t.id })
        }
      }
      const flats = s.tyres.filter((n) => n >= needTyre).length
      if (s.engine >= ENGINE_HITS || flats >= 2) {
        s.disabled = hit.disabled = hit.bailed = true
        news.push({ type: 'disabled', id: t.id, kind: t.kind }, { type: 'bailed', id: t.id })
      }
      return { shot: true, aimed, hit, heat, least, charges, news, ...meta }
    },
    state: (id) => (wear.has(id) ? structuredClone(wear.get(id)) : null),
    forget(id) { wear.delete(id); downed.delete(id) },
  }
}

// An enemy's fire at the player's car. Shooters fire in bursts; distance, speed and a passing angle spoil
// their aim. The blow lands on the face that looks at the shooter.
export function incoming(shooter, car, dt, { random = Math.random, glass = 0, armour = 0 } = {}) {
  const dx = car.x - shooter.x, dz = car.z - shooter.z, d = hypot(dx, dz)
  if (d > 60 || d < 1) return []
  const shots = (shooter.rate ?? 1.2) * dt
  const n = Math.floor(shots) + (random() < shots % 1 ? 1 : 0)
  const out = []
  for (let i = 0; i < n; i++) {
    const p = clamp(0.55 - d / 140 - abs((car.speed ?? 0) - (shooter.speed ?? 0)) / 80, 0.05, 0.55)
    if (random() >= p) continue
    // Which face of the player's car looks at the shooter.
    const fx = sin(car.h), fz = -cos(car.h), along = (-dx * fx + -dz * fz) / d, across = (-dx * cos(car.h) + -dz * sin(car.h)) / d
    const zone = abs(along) > abs(across) ? (along > 0 ? 'front' : 'rear') : (across > 0 ? 'right' : 'left')
    const at = clamp((zone === 'front' || zone === 'rear' ? across : along) + (random() - 0.5) * 0.6, -1, 1)
    const onGlass = (zone === 'left' || zone === 'right') && random() < 0.4
    if (onGlass && glass >= 2) { out.push({ zone, at, harm: 0, glass, held: true }); continue }
    out.push({ zone, at, harm: Math.round(0.012 * (1 - clamp(armour, 0, 0.6)) * 1000) / 1000, glass: onGlass ? glass : undefined, round: onGlass })
  }
  return out
}

// Online: both players switched shooting on.
export const fairGame = (mine, theirs) => mine?.pvp === true && theirs?.pvp === true

// The other player's shots (theirs.shots: angles, at most SHOTS a packet) traced against this player's car.
// Only this player's game applies them, so a hit counts only if the geometry says it hit.
export const SHOTS = 4
export function struck(theirs, car, { glass = 0, armour = 0, me = null } = {}) {
  if (!Array.isArray(theirs?.shots) || (me && !fairGame(me, theirs)) || !Number.isFinite(theirs.x) || !Number.isFinite(theirs.z)) return []
  const out = []
  for (const a of theirs.shots.slice(0, SHOTS)) {
    if (!Number.isFinite(a)) continue
    const r = rayHit(theirs.x, theirs.z, a, car)
    if (!r) continue
    const p = partOf(r)
    const zone = p.part === 'engine' ? 'front' : p.part === 'body' ? 'rear' : r.v > 0 ? 'right' : 'left'
    const at = clamp(zone === 'front' || zone === 'rear' ? r.v / r.W : r.u / r.L, -1, 1)
    if (p.part === 'glass' && glass >= 2) { out.push({ zone, at, harm: 0, glass, held: true }); continue }
    out.push({ zone, at, harm: Math.round(0.012 * (1 - clamp(armour, 0, 0.6)) * 1000) / 1000, glass: p.part === 'glass' ? glass : undefined, round: p.part === 'glass', wheel: p.wheel })
  }
  return out
}
