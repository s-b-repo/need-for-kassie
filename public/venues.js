// Places Sbu can walk into, and what a night out does to his driving.
//
// Six kinds:
// - from OpenStreetMap through public/map/shops.json: taverns, pubs and bars, clubs, cannabis clubs;
// - from tools/venues.mjs → public/map/venues.json: cannabis lounges in the suburbs where a real chain
//   publishes branches, the strip clubs OpenStreetMap maps, and invented strip clubs and massage
//   parlours by the busiest nightlife. A parlour is never placed at a real massage business.
// Every sign is by kind and suburb only, never a business name.
//
// The two adult kinds, the gentlemen's club and the parlour, exist only at the 'strong' content rating
// (the `kassie-voice-rating` key, as soundstage.js, banter.js and hustle.js read it).
// House rules:
// - Dancers and workers are adults and professionals, and never the joke; the jokes land on Sbu.
// - Dancing is stage and pole dancing in stage costume.
// - Anything sexual happens off-screen: the host fades to black and shows `text`. Nothing is described.
// - Buying sex is a crime in South Africa (Sexual Offences Act, section 11), so the client risks a KSS
//   raid; the workers are never charged in the game.
//
// Pure logic, no DOM, no three.js. Times are game hours. world.js runs one game hour in 150 s.
//
//   visible(kind, rating)                  can this kind be shown at this content rating?
//   isOpen(kind, hour, day)                day 0 = Sunday, as Date.getDay()
//   price(kind, item)                      what an item costs at this kind of place, in rand
//   const blood = createBlood({ weight })  a Widmark blood-alcohol model
//     blood.drink(grams)  blood.step(hours)  blood.bac (g/100 ml)  blood.breath (mg/l)
//     blood.level (0..3)  blood.save() / blood.load(state)
//   impair(bac)                            { level, steer, wobble, lag, blur, sway, label }
//   drunkEffect(blood, EFFECTS.drunk)      an inv.effects()-shaped entry for trip.js, or null when sober
//   breathTest(bac, { professional, random })   { reading, limit, over, law, text }
//   roadside({ bac, stoned, professional, random })   what a KSS stop finds: [{ law, text }]
//   lift(metres, { night })                the price of a lift home
//   const visit = createVisit(kind, { wallet, blood, rating, hour, day, random, members })
//     visit.enter()          { ok, fee, line, text, reason }   the door
//     visit.menu()           [{ id, name, price, kind }]       what this place sells
//     visit.order(id)        { ok, cost, text, line, minutes, effect, give, fade, raid, law }
//     visit.tip(rand)        at the stage
//     visit.leave()          { minutes, spent, drinks, line }
//   createMembers(localStorage)   saved memberships for createVisit's `members`
//   LAWS                     the charges this module adds; wanted.js turns them into docket points
//   breathLine(part), drunkLine(), LIFT_LINE   voice ids for the stop and for getting in the car drunk
//
// The voice lines are `venue-*`, `breath-*` and `sbu-drunk-*` in the shipped soundstage.json
// (AI Music/voice/build-npc-lines.py).

export const RATINGS = ['clean', 'mild', 'strong']

// open/close in hours by day, Sunday first; a close past 24 runs into the next morning.
const DAYS = (week, fri = week, sat = fri, sun = week) => [sun, week, week, week, week, fri, sat]
export const KINDS = {
  tavern: {
    name: 'Tavern', sign: 'TAVERN', sub: 'COLD ONES · BRAAI · MUSIC', adult: false,
    hours: DAYS([10, 24], [10, 26], [10, 26], [10, 22]), door: 0, markup: 0.8, bouncer: 0.25,
    menu: ['quart', 'dumpie', 'cider', 'brandy', 'umqombothi', 'cooldrink', 'kota', 'wors', 'magwinya', 'mogodu', 'takeaway'],
  },
  pub: {
    name: 'Pub', sign: 'PUB & GRILL', sub: 'SPORT ON THE BIG SCREEN', adult: false,
    hours: DAYS([11, 24], [11, 26], [11, 26], [11, 22]), door: 0, markup: 1, bouncer: 0.2,
    menu: ['draught', 'cider', 'wine', 'brandy', 'shot', 'cooldrink', 'wings', 'burger', 'takeaway'],
  },
  club: {
    name: 'Club', sign: 'CLUB', sub: 'OPEN LATE', adult: false,
    hours: DAYS([0, 0], [21, 28], [21, 29], [0, 0]), door: 100, markup: 1.4, bouncer: 0.15,
    menu: ['dumpie', 'cider', 'shot', 'double', 'cocktail', 'energy', 'water'],
  },
  cannabis: {
    name: 'Cannabis club', sign: 'CANNABIS CLUB', sub: 'MEMBERS ONLY · 18+', adult: false,
    // the opening hours most of the chain's Gauteng branches publish
    hours: DAYS([9, 19], [9, 19], [9, 19], [9, 17]), door: 0, membership: 150, markup: 1, bouncer: 0.3,
    menu: ['preroll', 'edible', 'tea', 'munchies', 'water', 'bankie', 'spacemuffin'],
  },
  strip: {
    name: "Gentlemen's club", sign: "GENTLEMEN'S CLUB", sub: '18+ · DANCERS NIGHTLY', adult: true,
    hours: DAYS([20, 28], [20, 29], [20, 29], [0, 0]), door: 150, markup: 1.8, bouncer: 0.15,
    menu: ['dumpie', 'whisky', 'shot', 'champagne', 'water', 'dance', 'booth'],
  },
  parlour: {
    name: 'Massage parlour', sign: 'MASSAGE', sub: 'RELAX · RECHARGE · 18+', adult: true,
    hours: DAYS([10, 26], [10, 26], [10, 26], [12, 22]), door: 0, markup: 1, bouncer: 0.2,
    menu: ['massage', 'extra', 'water'],
  },
}
export const ORDER = Object.keys(KINDS)

// Grams of alcohol: volume (ml) × strength × 0.789 g/ml.
const grams = (ml, abv) => Math.round(ml * abv * 0.789 * 10) / 10
export const MENU = {
  quart: { name: 'Quart of lager (750 ml)', kind: 'drink', base: 40, grams: grams(750, 0.05), minutes: 25 },
  dumpie: { name: 'Dumpie (340 ml)', kind: 'drink', base: 28, grams: grams(340, 0.05), minutes: 12 },
  draught: { name: 'Pint of draught', kind: 'drink', base: 42, grams: grams(500, 0.05), minutes: 18 },
  cider: { name: 'Cider', kind: 'drink', base: 32, grams: grams(330, 0.045), minutes: 12 },
  wine: { name: 'Glass of red', kind: 'drink', base: 48, grams: grams(150, 0.135), minutes: 15 },
  brandy: { name: 'Brandy and Coke', kind: 'drink', base: 38, grams: grams(25, 0.43), minutes: 10 },
  shot: { name: 'Shot', kind: 'drink', base: 30, grams: grams(25, 0.43), minutes: 2 },
  double: { name: 'Double vodka mix', kind: 'drink', base: 55, grams: grams(50, 0.43), minutes: 10 },
  whisky: { name: 'Whisky on the rocks', kind: 'drink', base: 60, grams: grams(25, 0.43), minutes: 10 },
  cocktail: { name: 'Cocktail of the night', kind: 'drink', base: 75, grams: grams(45, 0.40), minutes: 15 },
  champagne: { name: 'Bottle of bubbly for the table', kind: 'drink', base: 900, grams: grams(250, 0.12), minutes: 40 },
  cooldrink: { name: 'Cooldrink', kind: 'soft', base: 18, minutes: 5 },
  umqombothi: { name: 'Umqombothi from the calabash', kind: 'drink', base: 20, grams: grams(1000, 0.03), minutes: 25 },
  magwinya: { name: 'Magwinya and polony', kind: 'food', base: 20, minutes: 8, food: 0.2 },
  mogodu: { name: 'Mogodu and pap', kind: 'food', base: 75, minutes: 25, food: 0.4 },
  spacemuffin: { name: 'Muffin with something extra, to take away', kind: 'item', base: 90, minutes: 2, give: 'muffin' },
  takeaway: { name: 'Quart to take away (sealed)', kind: 'item', base: 45, minutes: 2, give: 'quart' },
  // A member's bag to take home (inventory.js 'dagga': private use is legal; over four is a charge).
  bankie: { name: 'A bankie to take home', kind: 'item', base: 120, minutes: 2, give: 'dagga' },
  energy: { name: 'Energy drink', kind: 'soft', base: 35, minutes: 5 },
  water: { name: 'Water', kind: 'soft', base: 15, minutes: 3, sober: 0.05 },
  tea: { name: 'Rooibos', kind: 'soft', base: 20, minutes: 10, sober: 0.05 },
  kota: { name: 'Kota', kind: 'food', base: 45, minutes: 15, food: 0.3 },
  wors: { name: 'Wors roll', kind: 'food', base: 35, minutes: 10, food: 0.25 },
  wings: { name: 'Plate of wings', kind: 'food', base: 85, minutes: 20, food: 0.3 },
  burger: { name: 'Burger and chips', kind: 'food', base: 95, minutes: 25, food: 0.35 },
  munchies: { name: 'Toasted cheese', kind: 'food', base: 40, minutes: 10, food: 0.2 },
  preroll: { name: 'Pre-roll, smoked in the lounge', kind: 'smoke', base: 80, minutes: 20, effect: 'mellow' },
  edible: { name: 'Edible (it takes a while)', kind: 'smoke', base: 120, minutes: 5, effect: 'mellow', delay: 0.6 },
  dance: { name: 'Private dance', kind: 'service', base: 300, minutes: 10, fade: true, adult: true },
  booth: { name: 'Half an hour in a private booth', kind: 'service', base: 1200, minutes: 30, fade: true, adult: true },
  massage: { name: 'Back and shoulder massage, one hour', kind: 'service', base: 450, minutes: 60, fade: true, adult: true },
  extra: { name: 'Extras, by arrangement', kind: 'service', base: 1500, minutes: 60, fade: true, adult: true, raid: 0.06 },
}

// What a fade to black says afterwards. Off-screen, non-explicit, the joke on Sbu.
const AFTER = {
  dance: [
    'Three minutes, one song, and the strict understanding that your hands stay on your knees. They do.',
    'She dances. You nod along like you know the song. You do not know the song.',
  ],
  booth: [
    'Half an hour of conversation you will not repeat, and a bill you will try to forget.',
  ],
  massage: [
    'An hour later your shoulders are somewhere near where they used to be in 2019.',
    'They find a knot from every roadblock you ever ran. It hurts in the right way.',
  ],
  extra: [
    'What happens behind the curtain stays behind the curtain. You leave an hour later, lighter in every sense.',
    'An hour later you are back on the pavement, R1,500 poorer and unusually calm about it.',
  ],
}

export const LAWS = {
  'drunk-driving': { label: 'Driving under the influence of alcohol', fine: 10000, points: 45, court: true },
  'drug-driving': { label: 'Driving under the influence of a drug', fine: 8000, points: 35, court: true },
  'paying-for-sex': { label: 'Paying for sexual services', fine: 5000, points: 25 },
}

// Legal limits (National Road Traffic Act s65): blood 0.05 g/100 ml, or 0.02 for professional drivers
// (taxis, buses, trucks); breath 0.24 mg/1000 ml and 0.10. Breath is blood over 2100.
export const LIMIT = { blood: 0.05, professional: 0.02 }
// The breath limits as the law prints them (National Road Traffic Act s65): mg per 1,000 ml of breath.
export const BREATH_LIMIT = { blood: 0.24, professional: 0.10 }
const BREATH = 2100
export const breathOf = (bac) => Math.round((bac * 10000 / BREATH) * 1000) / 1000

export function visible(kind, rating = 'strong') {
  const k = KINDS[kind]
  return !!k && (!k.adult || rating === 'strong')
}

export function isOpen(kind, hour, day = 5) {
  const k = KINDS[kind]
  if (!k) return false
  const h = ((+hour % 24) + 24) % 24, d = Number.isFinite(+day) ? ((Math.floor(+day) % 7) + 7) % 7 : 5
  const [o, c] = k.hours[d], [po, pc] = k.hours[(d + 6) % 7]
  if (o !== c && h >= o && h < Math.min(c, 24)) return true
  return po !== pc && pc > 24 && h < pc - 24 // last night's late shift
}

export function price(kind, item) {
  const k = KINDS[kind], m = MENU[item]
  if (!k || !m) return null
  if (m.kind === 'service') return m.base
  return Math.round((m.base * k.markup) / 5) * 5 || 5
}

// Widmark: BAC (g/100 ml) = absorbed grams / (r × body weight in grams) × 100, burnt off at β per hour.
// Drinks absorb over about 40 game minutes; food in the stomach slows that and lowers the peak.
export function createBlood({ weight = 78, r = 0.68, beta = 0.015 } = {}) {
  let stomach = 0, absorbed = 0, food = 0, pending = [], since = 0 // since: game hours this round of drinking
  const volume = r * weight * 1000
  const blood = {
    drink(g) { if (g > 0) stomach += g; return blood },
    eat(f) { food = Math.min(0.6, food + Math.max(0, f)); return blood },
    later(effect, hours) { pending.push({ effect, at: hours }); return blood },
    step(hours) {
      if (!(hours > 0)) return []
      const rate = 1.5 * (1 - food) // fraction of the stomach absorbed per hour
      const take = stomach * Math.min(1, rate * hours)
      stomach -= take
      absorbed += take * (1 - food * 0.3) // some never reaches the blood with a full stomach
      absorbed = Math.max(0, absorbed - (beta / 100) * volume * hours)
      food = Math.max(0, food - 0.15 * hours)
      since = stomach + absorbed > 0 ? since + hours : 0
      const due = []
      pending = pending.filter((p) => ((p.at -= hours) > 0 ? true : (due.push(p.effect), false)))
      return due
    },
    sober(fraction) { absorbed *= 1 - Math.max(0, Math.min(0.2, fraction)); return blood },
    get bac() { return Math.round((absorbed / volume) * 100 * 10000) / 10000 },
    get breath() { return breathOf(blood.bac) },
    get level() { return impair(blood.bac).level },
    get stomach() { return stomach },
    get since() { return since },
    save() { return { stomach, absorbed, food, since, pending: pending.map((p) => ({ ...p })) } },
    load(s) {
      if (!s) return blood
      stomach = Math.max(0, +s.stomach || 0); absorbed = Math.max(0, +s.absorbed || 0)
      food = Math.max(0, Math.min(0.6, +s.food || 0)); since = Math.max(0, +s.since || 0)
      pending = Array.isArray(s.pending) ? s.pending.filter((p) => typeof p?.effect === 'string' && p.at > 0) : []
      return blood
    },
  }
  return blood
}

// How a level of alcohol drives. steer: fraction of steering kept; lag: seconds the hands are late;
// wobble: drift amplitude; blur, sway: for the screen.
const STEPS = [
  { at: 0.02, level: 1, label: 'Tipsy' },
  { at: 0.08, level: 2, label: 'Drunk' },
  { at: 0.15, level: 3, label: 'Hammered' },
]
export function impair(bac) {
  const b = Math.max(0, +bac || 0)
  let s = null
  for (const t of STEPS) if (b >= t.at) s = t
  if (!s) return { level: 0, steer: 1, wobble: 0, lag: 0, blur: 0, sway: 0, label: 'Sober' }
  const x = Math.min(1, b / 0.25)
  return {
    level: s.level, label: s.label,
    steer: Math.round((1 - 0.35 * x) * 100) / 100,
    wobble: Math.round(Math.min(1.5, 4 * x * x) * 100) / 100,
    lag: Math.round(0.45 * x * 100) / 100,
    blur: Math.round(3 * x * 10) / 10,
    sway: Math.round(x * 100) / 100,
  }
}

// An entry for the list trip.js reads (inventory.js inv.effects() shape), in real seconds: age since the
// first drink of the round, left until below the first step. trip.js fades it in over its first 4 s of
// age and out over its last 6 s of left. Pass inventory.js EFFECTS.drunk as `effect`.
export const HOUR = 150 // real seconds per game hour in world.js
export function drunkEffect(blood, effect = null) {
  const bac = typeof blood === 'number' ? blood : blood?.bac ?? 0
  const im = impair(bac)
  if (!im.level) return null
  const left = Math.round((Math.max(0, bac - STEPS[0].at) / 0.015) * HOUR)
  const age = Math.round((typeof blood === 'number' ? 0 : blood?.since ?? 0) * HOUR)
  return { id: 'drunk', level: im.level, left, age, seconds: left + age, effect, impair: im }
}

export function breathTest(bac, { professional = false, random = Math.random } = {}) {
  // The printed limit, and a reading rounded as the device shows it: over means over what is shown.
  const limit = professional ? BREATH_LIMIT.professional : BREATH_LIMIT.blood
  const reading = Math.max(0, Math.round(breathOf(bac) * (0.97 + 0.06 * random()) * 100) / 100)
  const over = reading > limit
  return {
    reading, limit, over, law: over ? 'drunk-driving' : null,
    text: over
      ? `${reading.toFixed(2)} mg per litre. The limit for you is ${limit.toFixed(2)}. Step out of the vehicle.`
      : `${reading.toFixed(2)} mg per litre. Under the limit. Drive safe.`,
  }
}

// A KSS stop: the breathalyser, and an officer's nose for dagga (there is no roadside test for it).
export function roadside({ bac = 0, stoned = 0, professional = false, random = Math.random } = {}) {
  const out = []
  if (bac > 0) {
    const t = breathTest(bac, { professional, random })
    if (t.over) out.push({ law: 'drunk-driving', text: t.text, reading: t.reading })
  }
  if (stoned > 0 && random() < 0.25 + 0.2 * Math.min(3, stoned)) out.push({ law: 'drug-driving', text: 'Red eyes, slow answers and a smell in the car. You are under arrest.' })
  return out
}

// A lift home: the car stays where it is. Rand, base plus distance, dearer late at night.
export function lift(metres, { night = false } = {}) {
  const km = Math.max(0, +metres || 0) / 1000
  return Math.round(((35 + 12 * km) * (night ? 1.3 : 1)) / 5) * 5
}

const pick = (list, random) => list[Math.min(list.length - 1, Math.floor(random() * list.length))]
const lineId = (kind, part, random, n) => `venue-${kind}-${part}-${String(1 + Math.floor(random() * n)).padStart(2, '0')}`
// How many recorded takes each prompt has (build-npc-lines.py writes the same numbers).
export const TAKES = { welcome: 3, refuse: 2, closed: 1, order: 3, tip: 2, leave: 2, raid: 1, members: 1 }

// Memberships (the cannabis lounge), saved: one fee joins for good, kept as the kinds joined.
export const MEMBERS_KEY = 'need-for-kassie:venues:1'
export function createMembers(storage = null) {
  let set = new Set()
  try { const v = JSON.parse(storage?.getItem(MEMBERS_KEY) ?? '[]'); if (Array.isArray(v)) set = new Set(v.filter((k) => KINDS[k]?.membership)) } catch {}
  const save = () => { try { storage?.setItem(MEMBERS_KEY, JSON.stringify([...set])) } catch {} }
  return { has: (k) => set.has(k), add(k) { if (KINDS[k]?.membership) { set.add(k); save() } }, clear() { set.clear(); save() } }
}

// Lines the host says around a visit (stage.scene(id)): a KSS breath test, and Sbu getting into the car drunk.
export const breathLine = (part, random = Math.random) => `breath-${part}-0${1 + Math.floor(random() * 2)}` // part: ask | over | under
export const drunkLine = (random = Math.random) => `sbu-drunk-${1 + Math.floor(random() * 4)}`
export const LIFT_LINE = 'sbu-drunk-lift-1'

export function createVisit(kind, { wallet = null, blood = null, rating = 'strong', hour = 21, day = 5, random = Math.random, members = null } = {}) {
  const k = KINDS[kind]
  if (!k) throw new Error('no such venue kind: ' + kind)
  let inside = false, minutes = 0, spent = 0, drinks = 0, danced = false
  const pay = (cost, what) => {
    if (!cost) return true
    if (!wallet || wallet.cash < cost || !wallet.spend(cost, what)) return false
    spent += cost
    return true
  }
  const voice = (part) => lineId(kind, part, random, TAKES[part] ?? 1)
  return {
    kind, get inside() { return inside }, get spent() { return spent },
    enter() {
      if (!visible(kind, rating)) return { ok: false, reason: 'rating', text: 'Nothing here but a closed door.' }
      if (!isOpen(kind, hour, day)) return { ok: false, reason: 'closed', line: voice('closed'), text: `The ${k.name.toLowerCase()} is closed.` }
      if (blood && blood.bac >= k.bouncer) return { ok: false, reason: 'drunk', line: voice('refuse'), text: 'The bouncer takes one look at you and shakes his head. Not tonight.' }
      let fee = k.door
      const joining = k.membership && members && !members.has?.(kind)
      if (joining) fee += k.membership
      if (!pay(fee, k.name + (joining ? ' membership' : ' entry'))) return { ok: false, reason: 'cash', fee, line: voice('refuse'), text: `It is R${fee} to get in. You do not have it.` }
      if (joining) members.add?.(kind)
      inside = true
      return { ok: true, fee, line: joining ? voice('members') : voice('welcome'), text: fee ? `R${fee} at the door. You are in.` : 'You are in.' }
    },
    menu() {
      return k.menu.filter((id) => MENU[id] && (!MENU[id].adult || rating === 'strong'))
        .map((id) => ({ id, name: MENU[id].name, price: price(kind, id), kind: MENU[id].kind }))
    },
    order(id) {
      const m = MENU[id]
      if (!inside) return { ok: false, text: 'You are not inside.' }
      if (!m || !k.menu.includes(id) || (m.adult && rating !== 'strong')) return { ok: false, text: 'They do not do that here.' }
      if (m.kind === 'drink' && blood && blood.bac >= k.bouncer) return { ok: false, line: voice('refuse'), text: 'The barman slides you a water instead. You have had enough.' }
      const cost = price(kind, id)
      if (!pay(cost, m.name)) return { ok: false, cost, text: `That is R${cost}. Not tonight.` }
      minutes += m.minutes
      const out = { ok: true, cost, minutes: m.minutes, line: voice('order'), text: m.name + '.' }
      if (m.give) out.give = m.give // an inventory.js item for the car (the host adds it, if there is room)
      if (m.grams && blood) { blood.drink(m.grams); drinks++ }
      if (m.food && blood) blood.eat(m.food)
      if (m.sober && blood) blood.sober(m.sober)
      if (m.effect) {
        if (m.delay && blood) { blood.later(m.effect, m.delay); out.text = 'You eat it and feel nothing. Yet.' }
        else out.effect = m.effect
      }
      if (m.fade) { out.fade = true; out.text = pick(AFTER[id] ?? [m.name + '.'], random) }
      if (m.raid && random() < m.raid) { out.raid = true; out.fade = false; out.law = 'paying-for-sex'; out.line = voice('raid'); out.text = 'Boots on the stairs and a torch in your face. KSS. The receptionist is asked for a statement; you are asked for your ID.' }
      return out
    },
    tip(rand) {
      const n = Math.round(+rand || 0)
      if (!inside || kind !== 'strip') return { ok: false, text: 'Nobody here to tip.' }
      if (n < 10) return { ok: false, text: 'Keep your coins.' }
      if (!pay(n, 'Tip at the stage')) return { ok: false, text: 'Your wallet disagrees.' }
      minutes += 2
      return { ok: true, cost: n, line: voice('tip'), text: n >= 200 ? 'A nod from the stage. The MC calls you "the big spender in the back". Everyone turns. You regret everything.' : 'A nod from the stage, and back to the routine.' }
    },
    // The club's dance-off (dance.js, danceUI.js): once a visit. dance() gives the rival's skill (drink makes
    // the floor harder: the rival is no better, but the host may pass the blood's impair() lag to the UI);
    // danced(result) pays the prize into the wallet.
    dance() {
      if (!inside || kind !== 'club' || danced) return null
      danced = true
      minutes += 6
      return { skill: 0.35 + random() * 0.4, seed: Math.floor(random() * 2 ** 31), rival: pick(['The house champion', 'A dancer in white sneakers', 'The birthday girl\'s cousin', 'A man who learnt it all online'], random) }
    },
    danced(result) {
      if (!result?.won || !(result.prize > 0)) return { ok: false }
      wallet?.earn?.(result.prize, 'Dance-off at the club')
      return { ok: true, prize: result.prize }
    },
    leave() {
      inside = false
      return { minutes, spent, drinks, line: voice('leave') }
    },
  }
}
