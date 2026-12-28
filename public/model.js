export const paints = [
  '#ff592b',
  '#faca41',
  '#c3f54b',
  '#31eac4',
  '#478aff',
  '#ab72ff',
  '#ff458c',
  '#e1e6ec',
]
// Two paint finishes that bring their own colour, whatever paint is under them (contracts.js FINALES).
export const OWN_COLOUR = { 8: '#8fa3b8', 9: '#6e0a16' }
export const lights = [
  'off',
  '#ff4326',
  '#ffc136',
  '#bbff26',
  '#08ffb3',
  '#20dcff',
  '#a56aff',
  '#ff249a',
  // Added glow colours (indices 8..11) — kept after 0..7 so existing saves stay identical.
  '#00ff5e',
  '#ff8c1a',
  '#e8f4ff',
  '#ffd700',
]
// top, acc and grip are added to what the engine and the tyres give (spec below). drive is the front wheels' share of
// the pull: without it the four share it, near 1 the front wheels pull, near 0 the rear ones push. couple: how much of
// what those cannot put down reaches the other two (handling.js).
// 0–4 are drivable. 5–8 belong to the fictional Kassie Street Squad (KSS) and are driven by the game only.
export const vehicles = [
  { name: 'Vaya 16', body: 'Minibus taxi', top: -3, acc: 1, grip: -0.06, response: 7.2, voice: 0.75 },
  { name: 'Spaza GT', body: 'Hatchback', top: -1, acc: 0, grip: 0.1, response: 11, voice: 1.15 },
  { name: 'Kairo R7', body: 'Coupé', top: 3, acc: -1, grip: 0.09, response: 9, voice: 1 },
  { name: 'Veld 4×4', body: 'Bakkie', top: -3, acc: 3, grip: 0.03, response: 8, voice: 0.82, tough: 0.5 },
  { name: 'Highveld RS', body: 'Rally hatch', top: 6, acc: 4, grip: 0.14, response: 12, voice: 1.27 },
  { name: 'KSS Patrol', body: 'Patrol van', top: -6, acc: 0, grip: -0.04, response: 7, voice: 0.72 },
  { name: 'KSS Metro', body: 'Response hatch', top: -2, acc: 1, grip: 0.1, response: 11, voice: 1.1 },
  { name: 'KSS Ghost', body: 'Unmarked coupé', top: 2, acc: 0, grip: 0.05, response: 10, voice: 0.95 },
  { name: 'KSS 08', body: 'Patrol bakkie', top: -5, acc: 2, grip: 0.03, response: 8, voice: 0.8 },
  // Added after the KSS units, so saved builds and unit numbers keep their meaning. All invented names:
  // ibhubesi is isiZulu for lion, ingwe for leopard.
  { name: 'Bafana 1.6', body: 'Family saloon', top: -2, acc: 0, grip: 0, response: 9, voice: 0.9, drive: 0.25 },
  { name: 'Kasi Turbo', body: 'Hot hatch', top: 1, acc: 3, grip: 0.12, response: 12.5, voice: 1.2, drive: 1, couple: 0.75 },
  { name: 'Bhubesi SS', body: 'Muscle saloon', top: 9, acc: 6, grip: 0.02, response: 8.5, voice: 0.68, drive: 0.25 },
  { name: 'Ingwe X1', body: 'Supercar', top: 10, acc: 5, grip: 0.18, response: 13, voice: 1.35, drive: 0.1 },
  // 13 to 16 are won, never bought (rewards.js): no price in career.js. shisa is isiZulu for hot,
  // inkosi for king, phezulu for up high, inyathi for buffalo. tough scales the speed a wall hit takes
  // off (lower is tougher): the Inyathi shrugs off more than the Veld 4×4.
  { name: 'Shisa Spinner', body: 'Spinner', top: 0, acc: 3, grip: -0.1, response: 11, voice: 1.05, drive: 0.3 },
  { name: 'Inkosi Royale', body: 'Luxury saloon', top: 7, acc: 3, grip: 0.08, response: 8, voice: 0.6, drive: 0.2 },
  { name: 'Phezulu TA', body: 'Time-attack coupé', top: 6, acc: 4, grip: 0.24, response: 14, voice: 1.4, drive: 0.15 },
  { name: 'Inyathi Armour', body: 'Armoured bakkie', top: -4, acc: 1, grip: 0.04, response: 7.5, voice: 0.7, tough: 0.35 },
  // 17 to 20: new fictional South African icons appended after 0..16 so saves keep their vehicle IDs.
  // indlovu is isiZulu for elephant; iGoli is Johannesburg's City of Gold.
  { name: 'Kasi Box 325', body: 'Box-shape spinner', top: 2, acc: 3, grip: 0, response: 11.5, voice: 1.08, drive: 0.3 },
  { name: 'Indlovu V8', body: 'Armoured VIP SUV', top: 6, acc: 4, grip: 0.11, response: 8, voice: 0.65, tough: 0.38 },
  { name: 'Tlokwe Slam', body: 'Slammed double-cab', top: 0, acc: 3, grip: 0.06, response: 9.2, voice: 0.86, tough: 0.52, drive: 0.15 },
  { name: 'Igoli Hyper', body: 'Electric hyper-GT', top: 8, acc: 6, grip: 0.22, response: 14.5, voice: 1.85 },
  // 21: a berg wind is the hot, dry wind that blows down off the escarpment.
  { name: 'Bergwind R', body: 'Sports hatch', top: 2, acc: 2, grip: 0.15, response: 12.2, voice: 1.12, drive: 0.8 },
]
// The cars a player can own and drive, by vehicle number; 5 to 8 are the KSS units. playable is the
// count of the first five, kept for code that predates the later cars. 13 to 16 are reward cars:
// drivable once won (rewards.js owned()).
export const drivable = [0, 1, 2, 3, 4, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]
export const playable = 5
export const parts = {
  vehicle: vehicles.map((v) => v.name),
  paint: paints,
  glow: lights,
  graphics: ['Clean', 'Vector', 'Club 07', 'Twin stripe', 'Mzansi flag', 'Jozi gold', 'Carbon aero', 'Kasi checker', 'Apex drift', 'Night spec'],
  rims: ['Forged', 'Turbine', 'Crosslace', 'Five star', 'Mesh', 'Blade', 'Steelie', 'Turbofan'],
  finish: ['Alloy', 'Graphite', 'Bronze', 'Gloss black', 'Gold', 'Chrome', 'White', 'Copper'],
  wing: ['Stock', 'Lip', 'GT wing', 'Ducktail', 'Swan neck'],
  engine: ['Street', 'Torque', 'High rev'],
  tyres: ['Balanced', 'Grip', 'Slide'],
  boost: ['Sport', 'Burst', 'Endurance'],
  // Looks only: none of these changes how a car drives. The names are the general ones; the
  // garage renames a few for a body they do not suit (garageNames below).
  coat: ['Gloss', 'Metallic', 'Matte', 'Pearl', 'Chrome', 'Satin', 'Candy', 'Obsidian', 'No name', 'Bound red'], // the last two: contracts.js FINALES
  tint: ['Clear', 'Smoke', 'Limo', 'Gold mirror', 'Ice blue', 'Emerald', 'Crimson', 'Violet', 'Bronze mirror', 'Chameleon'],
  stance: ['Standard', 'Lowered', 'Lifted'],
  front: ['Standard', 'Splitter', 'Nudge bar', 'Aero bumper'],
  roof: ['Bare', 'Roof rack', 'Light bar', 'Roof box'],
  kit: ['Standard', 'Side skirts', 'Wide arches', 'Aero kit'],
  exhaust: ['Standard', 'Twin tips', 'Big bore', 'Quad tips', 'Centre exit'],
  calipers: ['Grey', 'Red', 'Yellow', 'Blue', 'Orange', 'Acid green', 'Rose pink', 'White'],
  glowZone: ['Full', 'Sides', 'Front', 'Front & sides', 'Rear', 'Split side'],
  headlight: ['Halogen', 'Xenon white', 'Ice blue', 'Amber gold', 'Emerald', 'Violet'],
  // Protection (see `protection` below): these change how the car takes a hit, not how it looks.
  armour: ['None', 'Plated', 'Armoured'],
  glass: ['Standard', 'Laminated', 'Bulletproof'],
  casing: ['Air', 'Run-flat', 'Solid rubber'],
  // Tuning (see `tuning` below): what the workshop does under the bonnet.
  stage: ['Standard', 'Stage 1', 'Stage 2', 'Stage 3'],
  turbo: ['None', 'Quick turbo', 'Big turbo'],
  gears: ['Standard', 'Short', 'Long'],
  brakes: ['Standard', 'Sport', 'Race'],
  springs: ['Standard', 'Soft', 'Hard'],
  weight: ['Full trim', 'Stripped'],
  diff: ['Standard', 'Limited slip', 'Locked'],
}
// Parts added after the first saves were written and the first peers paired. A build that
// lacks one of them is a build with the standard part: see known() and whole().
export const later = ['coat', 'tint', 'stance', 'front', 'roof', 'kit', 'exhaust', 'calipers', 'glowZone', 'headlight']
// Protection, opened by crew ranks (crime.js) and added after the first saves too: a build that lacks one
// has the standard part. Armour plating takes damage off every hit and weighs the car down; laminated glass
// holds against a smash-and-grab half the time and bulletproof glass always (robots.js); a run-flat casing
// rides a spike strip out in 8 seconds instead of 26, and solid rubber cannot be spiked at all, at the cost
// of grip and top speed.
export const protection = ['armour', 'glass', 'casing']
// Tuning, a third list for the same reason: a build without one of them is the car as it came. The stages of the engine
// each beat the one below; the others give something and take something (spec below, bench.js measures it).
export const tuning = ['stage', 'turbo', 'gears', 'brakes', 'springs', 'weight', 'diff']
const optional = [...later, ...protection, ...tuning]
// A few of those are renamed for a body they do not suit: a taxi carries a ladder rack where a
// coupé carries a roof rack, and a bakkie takes a bull bar where a hatch takes a splitter.
// Keyed by vehicle, each list is the same length and order as the part's own; an absent key
// keeps the general names.
export const garageNames = {
  0: {
    front: ['Standard', 'Push bar', 'Bull bar', 'Aero bumper'],
    roof: ['Bare', 'Ladder rack', 'Light bar', 'Roof box'],
    kit: ['Standard', 'Rub strips', 'Wheel arches', 'Side steps'],
    exhaust: ['Standard', 'Side pipes', 'Big bore', 'Quad tips', 'Centre exit'],
  },
  3: {
    front: ['Standard', 'Bull bar', 'Nudge bar', 'Winch bumper'],
    roof: ['Bare', 'Ladder rack', 'Light bar', 'Roof box'],
    kit: ['Standard', 'Rock sliders', 'Wide arches', 'Side steps'],
  },
  4: {
    front: ['Standard', 'Splitter', 'Brake ducts', 'Aero bumper'],
    exhaust: ['Standard', 'Turbo tips', 'Big bore', 'Quad tips', 'Centre exit'],
  },
}
// The Inyathi and Tlokwe Slam are bakkies too; Indlovu V8 takes SUV-fit names.
garageNames[16] = garageNames[3]
garageNames[19] = garageNames[3]
garageNames[18] = {
  front: ['Standard', 'Bull bar', 'Nudge bar', 'Winch bumper'],
  roof: ['Bare', 'Roof rack', 'Light bar', 'Roof box'],
  kit: ['Standard', 'Rock sliders', 'Wide arches', 'Side steps'],
}
// What the spoiler slot holds on a body that has no boot lid to put one on.
const BED = ['Stock', 'Tonneau', 'Sports bar', 'Canopy', 'Load hoops']
export const wingNames = { 0: ['Stock', 'Lip', 'Roof wing', 'Rear ladder', 'Air-con pod'], 3: BED, 16: BED, 19: BED }
// The name of option i of a part on this vehicle.
export const partName = (vehicle, k, i) => ((k === 'wing' ? wingNames[vehicle] : garageNames[vehicle]?.[k]) ?? parts[k])?.[i]
// What each spoiler costs in top speed (m/s) and gives in grip. A lip is the cheap middle; the ducktail is nearly free on
// the straight, the GT wing holds the bend, the swan neck holds it best and pays for it on the freeway.
export const WINGS = [{ drag: 0, grip: 0 }, { drag: 1, grip: 0.055 }, { drag: 2, grip: 0.11 }, { drag: 0.5, grip: 0.04 }, { drag: 2.5, grip: 0.15 }]
export const stock = {
  vehicle: 0,
  paint: 7,
  glow: 5,
  graphics: 1,
  rims: 0,
  finish: 0,
  wing: 1,
  engine: 0,
  tyres: 0,
  boost: 0,
  coat: 0,
  tint: 0,
  stance: 0,
  front: 0,
  roof: 0,
  kit: 0,
  exhaust: 0,
  calipers: 0,
  glowZone: 0,
  headlight: 0,
  armour: 0,
  glass: 0,
  casing: 0,
  stage: 0,
  turbo: 0,
  gears: 0,
  brakes: 0,
  springs: 0,
  weight: 0,
  diff: 0,
}
export const factory = [
  stock,
  { ...stock, vehicle: 1, paint: 1, glow: 6, rims: 2, wing: 1 },
  { ...stock, vehicle: 2, paint: 0, glow: 5, wing: 2 },
  { ...stock, vehicle: 3, paint: 3, glow: 2, graphics: 3, rims: 1, finish: 1, wing: 0, engine: 1 },
  { ...stock, vehicle: 4, paint: 4, glow: 0, graphics: 0, rims: 2, finish: 2, wing: 2, tyres: 1 },
  { ...stock, vehicle: 5, glow: 0, graphics: 0, wing: 0, finish: 1 },
  { ...stock, vehicle: 6, glow: 0, graphics: 0, wing: 1, finish: 1 },
  { ...stock, vehicle: 7, paint: 4, glow: 0, graphics: 0, wing: 0, finish: 1, engine: 2 },
  { ...stock, vehicle: 8, glow: 0, graphics: 0, wing: 0, finish: 1, engine: 1 },
  { ...stock, vehicle: 9, paint: 7, glow: 0, graphics: 0, rims: 0, finish: 0, wing: 0 },
  { ...stock, vehicle: 10, paint: 6, glow: 3, graphics: 1, rims: 1, wing: 1, tyres: 1 },
  { ...stock, vehicle: 11, paint: 0, glow: 1, graphics: 3, rims: 2, finish: 1, wing: 0, engine: 1 },
  { ...stock, vehicle: 12, paint: 2, glow: 5, graphics: 0, rims: 0, finish: 1, wing: 2, engine: 2 },
  // The reward cars. Their own looks (the TA's wing and splitter, the Inyathi's bull bar, plates and light
  // bar) are drawn by cars3d.js while these slots stay 0.
  { ...stock, vehicle: 13, paint: 1, glow: 4, graphics: 2, rims: 1, finish: 0, wing: 0 },
  { ...stock, vehicle: 14, paint: 7, glow: 0, graphics: 0, rims: 0, finish: 2, wing: 0 },
  { ...stock, vehicle: 15, paint: 6, glow: 3, graphics: 1, rims: 2, finish: 1, wing: 0, tyres: 1 },
  { ...stock, vehicle: 16, paint: 3, glow: 2, graphics: 0, rims: 1, finish: 1, wing: 0, engine: 1 },
  // New SA fleet (17..20): box-shape spinner, VIP armoured SUV, slammed double-cab, electric hyper-GT.
  { ...stock, vehicle: 17, paint: 0, glow: 9, graphics: 1, rims: 2, finish: 2, wing: 1, tyres: 2 },
  { ...stock, vehicle: 18, paint: 7, glow: 0, graphics: 0, rims: 1, finish: 1, wing: 0, engine: 1, tint: 2 },
  { ...stock, vehicle: 19, paint: 4, glow: 8, graphics: 3, rims: 2, finish: 0, wing: 1, stance: 1 },
  { ...stock, vehicle: 20, paint: 3, glow: 10, graphics: 0, rims: 1, finish: 1, wing: 2, engine: 2, boost: 1 },
  { ...stock, vehicle: 21, paint: 3, glow: 5, graphics: 0, rims: 5, finish: 1, wing: 1, calipers: 1 },
]
// Any build the game can draw, including KSS units.
export const known = (b) =>
  !!b &&
  Object.entries(parts).every(([k, v]) => {
    const i = b[k] ?? (optional.includes(k) ? 0 : undefined)
    return Number.isInteger(i) && i >= 0 && i < v.length
  })
// The same build with every later part written out. Returns a new object.
export const whole = (b) => ({ ...Object.fromEntries(optional.map((k) => [k, 0])), ...b })
// A build a player may drive, save or send to a peer.
export const valid = (b) => known(b) && drivable.includes(b.vehicle)
export function spec(b) {
  const chassis = vehicles[b.vehicle]
  const armour = b.armour ?? 0, casing = b.casing ?? 0
  const wing = WINGS[b.wing], stage = b.stage ?? 0, turbo = b.turbo ?? 0, gears = b.gears ?? 0, springs = b.springs ?? 0, diff = b.diff ?? 0
  const cut = [0, -6, 5][gears]
  const top = chassis.top + [76, 74, 83][b.engine] + [0, 2, 4, 7][stage] + cut - wing.drag - [0, 2, -2][b.tyres] - [0, 3, 7][armour] - [0, 0, 3][casing]
  const s = {
    top,
    acc: chassis.acc + [14, 17, 12][b.engine] + [0, 1.2, 2.6, 4.2][stage] + (b.weight ? 1 : 0) - [0, 1.5, 3][armour],
    grip: chassis.grip + [1, 1.25, 0.84][b.tyres] + wing.grip + (springs === 2 ? 0.04 : 0) - [0, 0.03, 0.12][casing],
    power: [20, 29, 15][b.boost],
    duration: [4, 2.9, 6][b.boost],
    // The share of every hit's damage the plating takes off (handling.js, roam.js).
    armour: [0, 0.3, 0.5][armour],
    glass: b.glass ?? 0,
    casing,
  }
  // What drive() (handling.js) takes for granted is only written down where the car differs from it.
  if (chassis.drive !== undefined) s.drive = chassis.drive
  if (chassis.couple !== undefined || diff) s.couple = 1 - (1 - (chassis.couple ?? 1)) * [1, 0.5, 0][diff]
  if (diff) s.bite = [0, 0.53, 0.6][diff]
  if (turbo) { s.turbo = [0, 0.08, 0.17][turbo]; s.lag = [0, 0.4, 0.9][turbo] }
  if (cut) s.geared = top / (top - cut)
  if (b.brakes) s.brakes = [1, 1.08, 1.16][b.brakes]
  if (springs === 1) s.sure = 0.4
  if (b.weight) s.frail = 1.25 // a stripped car takes a quarter more from every knock (world.js)
  return s
}
// Which wheels are driven, in words.
export const driveOf = (vehicle) => { const d = vehicles[vehicle]?.drive; return d === undefined ? 'All-wheel drive' : d > 0.5 ? 'Front-wheel drive' : 'Rear-wheel drive' }
export const tracks = [
  {
    name: 'Jozi Gold',
    city: 'Johannesburg',
    level: 'Street',
    length: 2480,
    turns: [
      [200, 260, 0.7],
      [540, 280, -0.87],
      [960, 310, 0.95],
      [1320, 245, -0.78],
      [1670, 280, -0.98],
      [2010, 230, 0.8],
    ],
  },
  {
    name: 'Jacaranda Run',
    city: 'Pretoria',
    level: 'Pro',
    length: 3210,
    turns: [
      [140, 350, -0.83],
      [550, 230, 1.13],
      [805, 250, -1.17],
      [1210, 370, 0.99],
      [1660, 245, 1.2],
      [1920, 250, -1.12],
      [2330, 290, 0.9],
      [2670, 300, -1.04],
    ],
  },
  {
    name: 'Soweto Rush',
    city: 'Soweto',
    level: 'Expert',
    length: 3610,
    turns: [
      [120, 270, 0.95],
      [425, 195, -1.15],
      [635, 210, 1.21],
      [860, 300, -0.96],
      [1230, 220, -1.08],
      [1460, 320, 1.2],
      [1910, 330, -1.18],
      [2280, 160, 0.94],
      [2450, 190, -1.05],
      [2710, 300, 1.09],
      [3070, 250, -1.15],
    ],
  },
]
export function bend(track, z) {
  for (const [start, len, n] of track.turns)
    if (z >= start && z < start + len) return n * Math.sin((Math.PI * (z - start)) / len)
  return 0
}
export const car = (x = 0) => ({
  x,
  z: 0,
  v: 0,
  steer: 0,
  tank: 1,
  fire: false,
  hit: false,
  time: 0,
  line: 0,
  launch: false,
  done: false,
})
export const clamp = (x, min, max) => Math.max(min, Math.min(max, x))
export function step(c, t, b, k, dt) {
  if (c.done) return
  const s = spec(b),
    curve = bend(t, c.z)
  // A clean high-speed line on a bend adds charge to the boost tank.
  c.line = !k.boost && Math.abs(curve) > 0.43 && Math.abs(c.x) < 2.1 && c.v > 43
  c.fire = k.boost && c.tank > 0 && c.v > 5 && k.gas && !k.brake
  c.tank = clamp(c.tank + dt * (c.fire ? -1 / s.duration : k.boost ? 0 : c.line ? 0.165 : 0.037), 0, 1)
  const target = s.top + (c.fire ? s.power : 0)
  c.v = clamp(
    c.v +
      dt *
        (k.brake
          ? -29
          : k.gas
            ? (c.v > target ? -10 : s.acc * (1 - 0.66 * (c.v / target) ** 2)) +
              (c.fire ? 14 : 0) +
              (c.launch && c.time < 1.25 ? 9 : 0)
            : -6),
    0,
    108,
  )
  c.steer +=
    (k.dir - c.steer) * (1 - Math.exp(-dt * (b.tyres === 2 ? 5 : vehicles[b.vehicle].response)))
  const drift = (curve * 10.8 * (c.v / 76) ** 2) / s.grip
  c.x += dt * (c.steer * Math.min(c.v * 0.55, 8 + c.v * 0.055) * Math.sqrt(s.grip) - drift)
  c.hit = Math.abs(c.x) > 6.8
  if (c.hit) {
    c.v = Math.max(0, c.v - dt * (4 + c.v * 0.49 * (vehicles[b.vehicle].tough ?? 1)))
    c.x = clamp(c.x, -7.4, 7.4) - Math.sign(c.x) * dt * 1.6
  }
  c.time += dt
  c.z += c.v * dt
  if (c.z >= t.length) {
    // Correct the overshoot only when the car is actually moving; a state restored at the line
    // with v = 0 would otherwise divide by zero and poison the clock with NaN.
    if (c.v > 0) c.time -= (c.z - t.length) / c.v
    c.z = t.length
    c.done = true
  }
}

// Police heat. Fictional KSS units hold a rolling block ahead, then follow once passed.
// Deterministic: positions depend only on the course, the unit count and the player's car.
export const squad = [6, 7, 5, 8]
export function patrol(n, t) {
  // Spread the units over the clamped count: dividing by the raw n would clump them together
  // whenever more than eight are asked for.
  const count = clamp(Math.floor(n) || 0, 0, 8)
  return Array.from({ length: count }, (_, i) => ({
    vehicle: squad[i % squad.length],
    x: i % 2 ? 2.7 : -2.7,
    z: 380 + (i * (t.length - 900)) / count,
    v: 0,
    cruise: 38 + ((i * 5) % 9),
    top: 61 + (i % 3) * 2,
    mode: 'wait',
  }))
}
export function pursue(units, c, t, b, dt) {
  let near = 0,
    lit = 0
  c.bump = false
  if (c.done || c.busted) return
  for (const u of units) {
    let gap = u.z - c.z
    if (u.mode === 'wait' && gap < 260) u.mode = 'block'
    if (u.mode !== 'block') continue
    let target, aim, rate
    if (gap > 5) {
      // Cruise and drift across the driver's line. Drop back to box in anyone crawling.
      target = c.v < 22 && gap < 130 ? (gap > 16 ? c.v - 8 : c.v) : u.cruise
      aim = gap < 120 ? c.x : u.x
      rate = 2.3
    } else {
      // Draw alongside without ramming.
      const side = Math.sign(u.x - c.x) || 1
      target = Math.min(u.top, c.v + (gap < -10 ? 9 : -1))
      aim = c.x + side * 2.9
      rate = 3.2
    }
    u.v = Math.max(-8, u.v + clamp(target - u.v, -24 * dt, 11 * dt))
    u.x = clamp(u.x + clamp(aim - u.x, -rate * dt, rate * dt), -6.3, 6.3)
    u.z += u.v * dt
    gap = u.z - c.z
    if (u.z >= t.length - 60 || gap < -150) {
      u.mode = 'off'
      continue
    }
    lit++
    if (Math.abs(gap) < 4.7 && Math.abs(u.x - c.x) < 2.05) {
      c.bump = true
      const side = Math.sign(c.x - u.x) || 1
      if (gap > 0) c.v = Math.min(c.v, Math.max(0, u.v - 3))
      else u.v = Math.min(u.v, c.v)
      c.v = Math.max(0, c.v - dt * 9 * (vehicles[b.vehicle].tough ?? 1))
      c.x = clamp(c.x + side * dt * 5, -7.4, 7.4)
      u.x = clamp(u.x - side * dt * 3, -6.3, 6.3)
    }
    if (Math.abs(gap) < 28) near++
  }
  c.near = near
  c.lit = lit
  // Dawdling beside a unit fills the meter. Driving on clears it.
  c.heat = clamp((c.heat ?? 0) + dt * (near && c.v < 17 ? 0.4 : -0.25), 0, 1)
  if (c.heat >= 1) c.busted = true
}
// Solo opponent. Pace is the most it asks for in m/s on a straight. It drives the same car model as the
// player (step): it steers and pedals, and the engine, grip and barriers decide the rest.
const pedals = { gas: false, brake: false, boost: false, dir: 0 }
export function pacer(r, t, dt, pace = 61, b = factory[1]) {
  if (r.done) return
  const s = spec(b), curve = bend(t, r.z)
  const drift = (curve * 10.8 * (r.v / 76) ** 2) / s.grip
  const push = Math.max(1, Math.min(r.v * 0.55, 8 + r.v * 0.055) * Math.sqrt(s.grip))
  const aim = 2.55 * Math.cos(r.z / 137) - curve
  pedals.gas = r.v < pace - Math.abs(curve) * 9
  pedals.dir = clamp((drift + 1.5 * (aim - r.x)) / push, -1, 1)
  step(r, t, b, pedals, dt)
}