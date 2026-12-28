// The business on the street: what is true of the six fronts outside the ledger. Where each one stands, what it takes to
// empty its till in person, what its supplies are and where they come from, how long there is to get to a raid, who works
// there and what they are like, and the texts that want an answer. empire.js keeps the money and asks here; empireLife.js
// puts it on the road. Pure: random, time and distance are handed in.

const { min, max, round, floor, hypot } = Math
const clamp = (v, a, b) => min(b, max(a, v))

// The kerb of a local street in the suburb each front is said to be in (tests/empirestreet.test.mjs looks at the map):
// where the car stops, and the way the street runs there with the front on the left.
export const PLACES = Object.freeze({
  plates: { x: 3891, z: 27028, h: -0.302, road: 'Park Crescent' },
  spaza: { x: -10950.2, z: 24726, h: 2.567, road: 'Rikhozi Street' },
  chopshop: { x: 8676.6, z: 12192.1, h: 3.225, road: '3rd Street' },
  tavern: { x: 9878.9, z: 11622.9, h: 1.271, road: 'Reverend Sam Buti Street' },
  towfleet: { x: 18195, z: -18220.4, h: -0.299, road: 'Jean Avenue' },
  vault: { x: 5433.9, z: 11720.8, h: 0.732, road: 'Maude Street' },
})

// ---- the till ----------------------------------------------------------------------------------------------------
// Emptied in person there is no fee. Small money is as good as banked; a bag worth following is in the car until he is
// clear of the place.
export const COLLECT = { hold: 3, reach: 16, bag: 50000, odds: 0.35, clear: 1500, lost: 0.4 }
// A runner instead: his tenth (empire.js COLLECT_FEE), and now and then somebody waits for him.
export const RUNNER = { odds: 0.05, lost: 0.5 }

// ---- supplies ----------------------------------------------------------------------------------------------------
// one, many: a piece of the load     from: the kind of place it is fetched at     snag: what the drive is about
export const LOADS = Object.freeze({
  plates: { n: 6, one: 'box of blanks', many: 'boxes of blanks', from: 'The sign factory', does: 'Blank plates and letters', snag: 'patrol' },
  spaza: { n: 8, one: 'crate', many: 'crates', from: 'The cash and carry', does: 'Cooldrink, maize meal and airtime', snag: 'glass' },
  chopshop: { n: 5, one: 'panel', many: 'panels', from: 'The breaker\'s yard', does: 'Doors, bonnets and a box of locks', snag: 'patrol' },
  tavern: { n: 10, one: 'crate of quarts', many: 'crates of quarts', from: 'The brewery gate', does: 'Quarts, ice and a new speaker', snag: 'glass' },
  towfleet: { n: 4, one: 'winch', many: 'winches', from: 'The mining supplier', does: 'Winches and strobe lights', snag: 'rivals' },
  vault: { n: 3, one: 'ledger', many: 'ledgers', from: 'A lawyer\'s garage', does: 'Books nobody may read', snag: 'rivals' },
})
export const SNAGS = {
  glass: 'It breaks. Every crash costs you some of it',
  patrol: 'KSS knows this load. A patrol may want to look at it',
  rivals: 'Somebody else wants it. They will come for you on the way',
}
export const SUPPLY = { near: 1800, far: 5200, load: 3, pace: 11, knock: 0.03, every: 1200, crew: 2, share: 0.6, patrol: 0.7, rivals: 0.8 }
// What is left of a load after knocks: how far the damage bar has gone since it was put in the back.
export function createLoad(n) {
  let left = n, hurt = 0
  return {
    get left() { return left },
    get share() { return left / n },
    // How many went over the back just now.
    bump(harm) {
      if (!(harm > 0)) return 0
      hurt += harm
      let lost = 0
      while (hurt >= SUPPLY.knock && left > 0) { hurt -= SUPPLY.knock; left--; lost++ }
      return lost
    },
  }
}
export const supplyTime = (metres) => round(50 + (metres * 1.5) / SUPPLY.pace)

// ---- raids -------------------------------------------------------------------------------------------------------
export const RAID = {
  rest: 720, slow: 0.15, // seconds between two, and how much slower the risk moves than on paper
  there: 70, hold: 45, ring: 32, wrecks: 2, cars: 3, fight: 170, stars: 2, draw: 26, peace: 20,
}
export const deadline = (metres) => round(clamp(60 + max(0, metres) / 12, 120, 420))
export const guardOdds = (guards, tier, extra = 0) => (guards > 0 ? min(0.92, guards * 0.25 + (tier - 1) * 0.05 + extra) : 0)

// ---- the people --------------------------------------------------------------------------------------------------
export const FIRST = ['Nomvula', 'Sipho', 'Lerato', 'Thabo', 'Zanele', 'Kagiso', 'Palesa', 'Bongani', 'Dineo', 'Vusi', 'Refilwe', 'Mandla', 'Ayesha', 'Riaan', 'Precious', 'Tshepo', 'Naledi', 'Jabu', 'Fatima', 'Xolani', 'Karabo', 'Themba', 'Lindiwe', 'Neo']
export const LAST = ['Mokoena', 'Khumalo', 'Naidoo', 'van Wyk', 'Sithole', 'Molefe', 'Mabaso', 'Radebe', 'Botha', 'Maseko', 'Pillay', 'Tladi', 'Ndaba', 'Jacobs', 'Mahlangu', 'Phiri']
export const WAGE = 0.04 // of what the front makes, for each of them
export const PAYDAY = 1200 // seconds of play
export const BOND = 3
// yield, risk, odds (guards), wash (its rate), supply, crew (their own runs come sooner), wage: shares.
// raids: rarer KSS raids. fee: off the wash, in points. bond: how well they know him from the start.
export const TRAITS = Object.freeze({
  late: { name: 'Never late', does: '+5% takings', yield: 0.05 },
  fingers: { name: 'Light fingers', does: '-6% takings, -20% risk', yield: -0.06, risk: -0.2 },
  constable: { name: 'Knows a constable', does: 'KSS raids 10% rarer', raids: 0.1 },
  voice: { name: 'Big voice', does: '+8% for the guards in a raid', odds: 0.08 },
  sums: { name: 'Does sums in the head', does: 'Wash 10% faster', wash: 0.1 },
  cousin: { name: 'Cousin at the bank', does: 'Wash fee -0.3 points', fee: 0.003 },
  foot: { name: 'Heavy foot', does: '+10% supplies, +5% risk', supply: 0.1, risk: 0.05 },
  early: { name: 'Up at four', does: 'Own supply runs 15% sooner', crew: 0.15 },
  church: { name: 'Church on Sundays', does: '-10% risk, -2% takings', risk: -0.1, yield: -0.02 },
  talker: { name: 'Talks to everybody', does: '+7% takings, +10% risk', yield: 0.07, risk: 0.1 },
  saver: { name: 'Lives with ouma', does: 'A quarter less in wages', wage: -0.25 },
  family: { name: 'From your street', does: 'Stays when money is short', bond: 2 },
})
export const TRAIT_IDS = Object.freeze(Object.keys(TRAITS))
export const MOST = 9 // three of each role

const hash = (a, b, c) => {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35) ^ Math.imul(c + 0x1b873593, 0x27d4eb2f)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  return (h ^ (h >>> 13)) >>> 0
}
export const nameOf = (p) => FIRST[p.n % FIRST.length] + ' ' + LAST[floor(p.n / FIRST.length) % LAST.length]
export const firstOf = (p) => FIRST[p.n % FIRST.length]
// Somebody who could work for him: the same seed is the same person. taken: names he already has.
export function somebody(role, seed, at = 0, taken = []) {
  const all = FIRST.length * LAST.length
  let n = hash(seed, at, 7) % all
  while (taken.includes(n)) n = (n + 1) % all
  const trait = TRAIT_IDS[hash(seed, at, 31) % TRAIT_IDS.length]
  return { n, role, trait, bond: TRAITS[trait].bond ?? 0 }
}
// What a save says about them, made to agree with how many there are in each role.
export function cleanPeople(list, staff, seed = 1, taken = []) {
  const out = [], names = [...taken]
  for (const role of Object.keys(staff)) {
    const want = staff[role]
    let have = 0
    for (const p of Array.isArray(list) ? list : []) {
      if (have >= want) break
      if (!p || p.role !== role || !Number.isInteger(p.n) || p.n < 0 || p.n >= FIRST.length * LAST.length || names.includes(p.n) || !Object.hasOwn(TRAITS, p.trait)) continue
      names.push(p.n)
      out.push({ n: p.n, role, trait: p.trait, bond: Number.isFinite(p.bond) ? clamp(floor(p.bond), 0, BOND) : 0, more: Number.isFinite(p.more) ? clamp(floor(p.more), 0, 2) : 0 })
      have++
    }
    for (; have < want; have++) {
      const p = somebody(role, seed, out.length + have * 11, names)
      names.push(p.n)
      out.push({ ...p, more: 0 })
    }
  }
  return out
}
// What all of them together come to. Somebody who knows him well is worth more: a fifth for each step.
export function bearing(people = []) {
  const sum = { yield: 0, risk: 0, raids: 0, odds: 0, wash: 0, fee: 0, supply: 0, crew: 0, wage: 0 }
  for (const p of people) {
    const t = TRAITS[p.trait] ?? {}, k = 1 + 0.2 * (p.bond ?? 0)
    for (const key of ['yield', 'raids', 'odds', 'wash', 'fee', 'supply', 'crew']) if (t[key]) sum[key] += t[key] * (t[key] > 0 ? k : 1)
    if (t.risk) sum.risk += t.risk * (t.risk < 0 ? k : 1)
    sum.wage += WAGE * (1 + (t.wage ?? 0)) * (1 + 0.25 * (p.more ?? 0))
  }
  sum.yield = clamp(sum.yield, -0.3, 0.3)
  sum.risk = clamp(sum.risk, -0.6, 0.6)
  sum.raids = clamp(sum.raids, 0, 0.5)
  sum.wage = clamp(sum.wage, 0, 0.6)
  return sum
}
// Now and then one of them wants something. yes and no: what the answer does: bond, more (a step on the wage), leaves (the
// chance that they go), cost (a share of what their front makes in an hour, at least LEAST).
export const LEAST = 300
export const ASKS = Object.freeze([
  { id: 'advance', says: 'My mother has to go to the clinic in Mthatha. Can I get something ahead of payday?', yes: 'Here it is. Go.', no: 'Not this month.', cost: 0.06, up: { bond: 1 }, down: { leaves: 0.15 } },
  { id: 'raise', says: 'I do the work of two people here, and you know it. I want a bit more.', yes: 'Fair enough.', no: 'Everybody wants more.', cost: 0, up: { bond: 1, more: 1 }, down: { leaves: 0.3 } },
  { id: 'poach', says: 'Somebody down the road offered me double. I would sooner stay. Match half of it?', yes: 'Stay. I\'ll match half.', no: 'Then go well.', cost: 0.1, up: { bond: 1 }, down: { leaves: 1 } },
  { id: 'school', says: 'School fees are due and I am short. It is the last time I ask.', yes: 'Education first.', no: 'I can\'t now.', cost: 0.04, up: { bond: 1 }, down: { leaves: 0.05 } },
])
export const askCost = (ask, perMin) => (ask.cost ? max(LEAST, round((perMin * 60 * ask.cost) / 50) * 50) : 0)

// ---- the texts that want an answer --------------------------------------------------------------------------------
// Six of the twelve events of the business (empire.js EVENTS). drive: seconds to be there. Prices are a share of what
// the front cost, so that the first front is asked for hundreds and the last for a hundred thousand.
export const EVENT_GAP = 420, EVENT_FIRST = 200, EVENT_LONG = 3
export const CHOICES = Object.freeze({
  'heist-tip': { from: 'A friend in blue', drive: 240, share: 0.2, most: 45000, sell: 4000, text: (o) => 'The patrol off the N1 ramp has gone for lunch. There is a bag of money behind ' + o.place + ', and it will be gone in four minutes.', yes: 'I\'m driving.', no: (o) => 'Sell the tip for ' + o.sell + '.' },
  'black-market-drop': { from: 'Bra Zakes', drive: 240, share: 0.25, most: 60000, text: (o) => 'A crate with no owner came off a truck at ' + o.place + '. Fetch it for ' + o.front + ' before somebody else does.', yes: 'On my way.', no: () => 'Send one of ours: half, and it is noticed.' },
  'rival-hijack': { from: 'One of your drivers', drive: 200, text: (o) => 'There is a car behind me and it is not here to say hello. I have this week\'s money of ' + o.front + ' on the seat. I am at ' + o.place + '.', yes: 'Keep driving. I\'m coming.', no: () => 'Drop the bag and run.' },
  'turf-tax': { from: 'The people of the street', share: 0.05, text: (o) => 'Everybody on this street pays ' + o.cost + ' towards its peace. You also like peace?', yes: (o) => 'Pay ' + o.cost + '.', no: () => 'We don\'t pay rent twice.' },
  'bribe-leak': { from: 'A clerk', share: 0.03, text: (o) => 'I type the patrol schedule. For ' + o.cost + ' I could type it twice.', yes: (o) => 'Pay ' + o.cost + '.', no: () => 'Wrong number, my sister.' },
  'tax-audit': { from: 'Your bookkeeper', share: 0.04, text: (o) => 'Two auditors with lunch boxes are here at ' + o.front + '. They like koeksisters and ' + o.cost + '.', yes: (o) => 'Give them ' + o.cost + '.', no: () => 'Let them read.' },
})
export const CHOICE_IDS = Object.freeze(Object.keys(CHOICES))
export function choiceSum(id, cost, tier = 1) {
  const c = CHOICES[id]
  if (!c?.share) return 0
  const n = cost * c.share * (c.drive ? 0.6 + 0.4 * tier : 1)
  return max(500, round(min(n, c.most ?? 250000) / 50) * 50)
}
// The tip sold on instead of driven to.
export const sellFor = (sum) => min(CHOICES['heist-tip'].sell, round((sum * 0.35) / 50) * 50)

// ---- the wash ------------------------------------------------------------------------------------------------------
// One machine for all of it, notes from the tills and hot money from contracts alike. It holds half an hour of work; the
// quick way does ten minutes of work at once (or as much as the cousin with the car washes did in a day), at six points
// more, and then has to cool down.
export const WASH = { hold: 30, express: 10, least: 250000, more: 0.06, rest: 600 }

// ---- while he was away -------------------------------------------------------------------------------------------
export const AWAY = { hours: 8, share: 0.25, least: 0.25 }
export const awayHours = (ms) => { const h = ms / 3600000; return Number.isFinite(h) && h >= AWAY.least ? min(AWAY.hours, h) : 0 }

export const nearestFront = (x, z, reach = Infinity) => {
  let best = null, near = reach
  for (const [id, p] of Object.entries(PLACES)) { const d = hypot(p.x - x, p.z - z); if (d < near) { near = d; best = { id, d, ...p } } }
  return best
}
