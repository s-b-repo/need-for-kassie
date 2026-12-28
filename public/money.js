// The book behind the wallet (career.js holds the cash): where money came from, what it went on, and the
// hot money. The three biggest contracts keep their price, but they have to be earned, they close for a
// while after each win, and nine tenths of what they pay is notes no dealer will touch: it buys on the
// black market and into the business, or it is washed first, and some of it stays behind in the wash.
//
//   const book = createMoney(storage, { played, day })
//     played()   seconds played ever (world.js)     day()   the game's day
//   book.note(amount, label, from)   every movement of the wallet: in above zero, out below. from: one of
//                                    SOURCES or COSTS; without it the label decides
//   book.by(span), book.out(span)    { source: rand } and { cost: rand }, span 'run' or 'life'
//   book.contract(id, { level })     null for an ordinary job, else { open, needs, wait }: what is missing in
//                                    words, and the seconds until they will deal again
//   book.won(id, amount)             { clean, hot }: how a contract is paid; it is closed from now on
//   book.convoy()                    a motorcade broken and its dossier taken: counts towards the contracts
//   book.forced(amount)              what a dossier is worth from a convoy called up from the menu
//   book.drop()                      0 when a stash drop may be called up, else the seconds to wait
//   book.dropped()                   one was
//   book.hot, book.heat(n), book.spend(n)   hot money, more of it, and paying with it (true when it was enough)
//   book.pay(price, wallet, label)   hot money first, the wallet for the rest; false when both fall short
//   book.washable(limits), book.wash(n, limits)   { ok, gross, fee, net, left }: limits { fee, day }

export const MONEY_KEY = 'need-for-kassie:money:1'
export const SOURCES = { taxi: 'The taxi', jobs: 'Jobs', crews: 'Crews and networks', contracts: 'Motorcades', loads: 'Loads', races: 'Races', street: 'The street', empire: 'The business', rent: 'Rent', duty: 'KSS pay', story: 'The story', other: 'Other' }
export const COSTS = { fines: 'Fines and court', bribes: 'Cooldrinks', repairs: 'Repairs', fuel: 'Fuel', tolls: 'Tolls', cars: 'Cars', parts: 'Parts and paint', food: 'Food, drink and nights out', goods: 'Goods', stakes: 'Stakes', people: 'People and rent', empire: 'The business', property: 'Homes and lock-ups', stolen: 'Taken off you', other: 'Other' }

// The names of the reputation levels (reputation.js) from which the three contracts are offered.
export const CONTRACTS = {
  'deputy-hit': { level: 3, name: 'Wanted', convoys: 3, rest: 45 * 60 },
  'senate-hit': { level: 4, name: 'Most wanted', convoys: 6, rest: 90 * 60 },
  'president-hit': { level: 5, name: 'Kasi legend', convoys: 10, rest: 180 * 60 },
}
export const CLEAN = 0.1 // the share of a contract that is paid in clean money
export const FORCED = 24000 // a convoy called up from the menu is worth no more than a Cabinet one met by chance
export const CALL = 600 // seconds of play between two stash drops called up from the menu
export const WASH = { fee: 0.18, day: 250000 } // without a business of his own
const CAP = 999999999

const IN = [
  ['taxi', /fare|passenger|rank run|^taxi/i], ['races', /race|sprint|\blap\b|dash|podium|duel|outran|ladder|\bdrag\b|\b(1st|2nd|3rd|[4-9]th) of|start fee|( win)$/i],
  ['story', /^(story|side goal)\b/i], ['duty', /tip line|kss pay|commendation/i], ['contracts', /dossier|motorcade|minister/i],
  ['loads', /^load|taxed|copper cable|delivery fee/i], ['empire', /empire|vault|front|laund|guild/i], ['crews', /ghost plates|the ledger|network|kluis/i],
  ['street', /hustle|dare|first time|stash|drop|blitz|board|strip|bounty|close call|air|drift|roadblock|clip|video|stops|street call|free will|escaped|cooldrink|mushroom|building/i],
]
const OUT = [
  ['bribes', /cooldrink|dispatcher|clerk|docket/i], ['fines', /fine|court|bail|pound|traffic|reinstate|licen[cs]e/i], ['stolen', /smash|carjack|robbed|taken|^the (copper|cedi|night|veld)/i],
  ['repairs', /repair|fix|recovery|\btow|panel|patch|wheel|tyre/i], ['fuel', /fuel|petrol|diesel|\bfill/i], ['tolls', /toll|gantry|plaza|e-tag/i], ['cars', /^car \d/i],
  ['food', /kota|shisa|entry|membership|drink|tip|beer|coffee|bunny|vetkoek|club/i], ['stakes', /stake|bet|wager|entry fee/i], ['people', /wage|rent|salary|keeper|crew pay|stokvel/i],
  ['empire', /empire|front|guild|staff|upgrade (the|a) /i], ['parts', /upgrade|part|paint|engine|gearbox|nitro|armour|gadget|jammer|surge|smoke|emp\b|wash/i],
]
const find = (rules, label) => { for (const [k, re] of rules) if (re.test(label)) return k; return 'other' }
export const sourceOf = (label) => find(IN, String(label ?? ''))
export const costOf = (label) => find(OUT, String(label ?? ''))

const { floor, min, max, round } = Math
const amount = (v) => (Number.isFinite(v) && v > 0 ? min(CAP, floor(v)) : 0)
const sums = (o, names) => { const r = {}; for (const k of Object.keys(names)) { const v = amount(o?.[k]); if (v) r[k] = v } return r }

export function createMoney(storage, { played = () => 0, day = () => 0 } = {}) {
  let s = null
  try { s = JSON.parse(storage?.getItem(MONEY_KEY) ?? 'null') } catch {}
  if (!s || typeof s !== 'object') s = {}
  let hot = amount(s.hot), convoys = min(1e6, amount(s.convoys)), dropAt = amount(s.drop)
  const life = { by: sums(s.by, SOURCES), out: sums(s.out, COSTS) }, run = { by: {}, out: {} }, next = {}
  for (const id of Object.keys(CONTRACTS)) next[id] = amount(s.next?.[id])
  let washed = Number.isInteger(s.washed?.day) ? { day: s.washed.day, n: amount(s.washed.n) } : { day: -1, n: 0 }
  let dirty = false
  function save() {
    if (!dirty) return
    dirty = false
    try { storage?.setItem(MONEY_KEY, JSON.stringify({ v: 1, hot, by: life.by, out: life.out, convoys, next, drop: dropAt, washed })) } catch { dirty = true }
  }
  const change = () => { dirty = true; save() }
  const book = {
    note(n, label, from = null) {
      if (!Number.isFinite(n) || n === 0) return
      const side = n > 0 ? 'by' : 'out', names = n > 0 ? SOURCES : COSTS
      const k = from && names[from] ? from : n > 0 ? sourceOf(label) : costOf(label)
      for (const t of [life, run]) t[side][k] = min(CAP, (t[side][k] ?? 0) + Math.abs(round(n)))
      dirty = true // written with the other throttled saves: a bank of tricks is not worth a write of its own
    },
    by: (span = 'life') => ({ ...(span === 'run' ? run : life).by }),
    out: (span = 'life') => ({ ...(span === 'run' ? run : life).out }),
    contract(id, { level = 0 } = {}) {
      const c = CONTRACTS[id]
      if (!c) return null
      const wait = max(0, next[id] - played()), short = c.convoys - convoys, needs = []
      if (level < c.level) needs.push('the street name ' + c.name)
      if (short > 0) needs.push(short + ' more ' + (short === 1 ? 'motorcade' : 'motorcades') + ' broken')
      return { open: !needs.length && wait <= 0, needs, wait }
    },
    won(id, n) {
      const c = CONTRACTS[id]
      if (!c) return { clean: n, hot: 0 }
      const clean = round(n * CLEAN)
      next[id] = floor(played()) + c.rest
      hot = min(CAP, hot + n - clean)
      change()
      return { clean, hot: n - clean }
    },
    convoy() { convoys = min(1e6, convoys + 1); change() },
    get convoys() { return convoys },
    forced: (n) => min(n, FORCED),
    drop: () => max(0, dropAt - played()),
    dropped() { dropAt = floor(played()) + CALL; change() },
    get hot() { return hot },
    heat(n) { if (amount(n)) { hot = min(CAP, hot + amount(n)); change() } return hot },
    spend(n) {
      n = Math.ceil(n)
      if (!(n >= 0) || n > hot) return false
      hot -= n
      change()
      return true
    },
    pay(price, wallet, label) {
      price = Math.ceil(price)
      if (!(price >= 0) || hot + wallet.cash < price) return false
      const h = min(hot, price)
      if (price > h && !wallet.spend(price - h, label)) return false
      if (h) { hot -= h; change() }
      return true
    },
    washable({ day: limit = WASH.day } = {}) { return max(0, min(hot, limit - (washed.day === day() ? washed.n : 0))) },
    wash(n, { fee = WASH.fee, day: limit = WASH.day } = {}) {
      const gross = min(amount(n), book.washable({ day: limit }))
      if (!gross) return { ok: false, gross: 0, fee: 0, net: 0, left: book.washable({ day: limit }) }
      const cut = Math.ceil(gross * min(1, max(0, fee)))
      if (washed.day !== day()) washed = { day: day(), n: 0 }
      washed.n += gross
      hot -= gross
      change()
      return { ok: true, gross, fee: cut, net: gross - cut, left: book.washable({ day: limit }) }
    },
    save,
  }
  return book
}
