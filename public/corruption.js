// Bribes, bent contacts and roadside speed traps. Everyone on the take is in the fictional KSS: no real
// force, unit or officer is meant. The game keeps score of what it costs (wanted.js).
//
// At a bust (or a speed trap) the player can offer cash instead of taking the fine:
//   const o = offer({ heat, kind, level, story })   ->  { can, price, chance, sting, fine, why }
//   attempt(o, random)                              ->  'accepted' | 'refused' | 'sting'
//   accepted: pay o.price, no fine; a story job goes on. refused: the fine doubles, 'bribe-refused' on the
//   docket. sting: an undercover officer; heat +2 and 'sting' on the docket, and the drive goes on hot.
//
// Bent contacts (bought on the black market, reputation.js 'dispatcher' and 'clerk'):
//   const bent = createCorruption(localStorage)
//   bent.quote('dispatcher', { heat, level })  ->  { ok, price, wait, why }   a call costs more the hotter it is
//   bent.use('dispatcher', { heat, level, pay }) ->  { ok, price, stars, blind } the caller drops `stars` and
//       keeps the units blind for `blind` seconds (chase.heat, chase.unseen)
//   bent.quote('clerk', { level, marked }) / bent.use('clerk', { level, marked, pay })  ->  the caller calls
//       wanted.drop(). marked: wanted.js docket.marked; a level a shooting marked cannot be lost, so he won't take it
//   bent.quote('dispatcher-tail', { level }) / bent.use('dispatcher-tail', { level, pay, tipoff })
//       ->  { ok, price, tail, line }: who is following the car with no chase on. tipoff is investigation.js
//       inv.tipoff() ({ tail: { vehicle, paint, name } | null, line }); the host shows `line` as his subtitle.
//       Cheaper than the blind, and no sting: nobody is arrested for asking
//   bent.tick(dt)       played time, for the contacts' cool-downs
//   bent.record         { paid, bribes, refused, stings, calls, dockets } for the docket card
//
// Speed traps: createTraps({ random }) and, every frame, traps.frame(dt, car, road, heat, near):
//   see createTraps below.

// How likely each kind of unit is to take cash. The army does not; Tactical and the armour rarely do.
export const ODDS = { patrol: 0.85, kestrel: 0.55, tactical: 0.25, rhino: 0.2, military: 0, block: 0.4, trap: 0.9, firm: 0.6 }
// The level factors from wanted.js, repeated so that this file stands alone.
const PRICE = [1, 1.25, 1.6, 2, 2.6, 3.4], TRUST = [1, 1, 0.9, 0.75, 0.55, 0.35]
const round50 = (n) => Math.round(n / 50) * 50
const lv = (n) => Math.max(0, Math.min(5, Math.floor(+n || 0)))

// The fine world.js charges at a bust, for comparison.
export const fineFor = (heat, job = false) => 400 + 350 * Math.ceil(Math.max(0, +heat || 0)) + (job ? 500 : 0)

export function offer({ heat = 1, kind = 'patrol', level = 0, story = false } = {}) {
  heat = Math.max(0, Math.min(8, +heat || 0))
  const fine = fineFor(heat, story)
  if (kind === 'military' || heat >= 8) return { can: false, fine, why: 'Task Force Ndlovu does not take cash.' }
  if (heat >= 7) return { can: false, fine, why: 'A road closure: too many officers and too many cameras.' }
  const odds = ODDS[kind] ?? ODDS.patrol
  const price = round50((150 + 300 * Math.max(1, heat)) * PRICE[lv(level)])
  const chance = Math.max(0, Math.min(0.95, odds * TRUST[lv(level)] * (heat >= 5 ? 0.65 : 1) * (story ? 0.85 : 1)))
  const sting = Math.min(0.2, 0.05 + 0.02 * lv(level))
  return { can: chance > 0, price, chance, sting, fine, kind, why: chance > 0 ? '' : 'This one will not take it.' }
}

export function attempt(o, random = Math.random) {
  if (!o?.can) return 'refused'
  const r = random()
  if (r < o.chance) return 'accepted'
  if (r < o.chance + o.sting) return 'sting'
  return 'refused'
}

// ---- bent contacts ----------------------------------------------------------------------------------
export const contacts = {
  dispatcher: {
    name: 'The dispatcher',
    text: 'A KSS radio dispatcher with a private number. For cash, the units chasing you get sent the wrong way.',
    wait: 240, // played seconds between calls
    price: (heat, level) => round50(1200 * Math.max(1, heat) * PRICE[lv(level)]),
  },
  clerk: {
    name: 'The clerk',
    text: 'A records clerk at KSS Central. For a price, a docket goes missing and your wanted level drops by one.',
    wait: 600,
    price: (heat, level) => [0, 8000, 20000, 45000, 90000, 160000][lv(level)],
  },
  // The same dispatcher, asked who is on Sbu's tail (investigation.js undercover tails).
  'dispatcher-tail': {
    name: 'The dispatcher',
    number: 'dispatcher', // the black-market number it needs (reputation.js); the others need their own id
    text: 'The same private number, asked a different question: is anybody following you who should not be?',
    wait: 120,
    price: (heat, level) => round50(800 * Math.max(1, lv(level))),
  },
}

const key = 'need-for-kassie:corruption:1'
const count = (n) => (Number.isInteger(n) && n >= 0 ? Math.min(n, 999999999) : 0)
function memory() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}

export function createCorruption(storage = memory()) {
  const record = { paid: 0, bribes: 0, refused: 0, stings: 0, calls: 0, dockets: 0 }
  let played = 0
  const last = { dispatcher: -Infinity, clerk: -Infinity, 'dispatcher-tail': -Infinity }
  try {
    const s = JSON.parse(storage.getItem(key) ?? 'null')
    if (s) {
      for (const k of Object.keys(record)) record[k] = count(s.record?.[k])
      played = Number.isFinite(+s.played) && +s.played >= 0 ? +s.played : 0
      for (const k of Object.keys(last)) if (Number.isFinite(+s.last?.[k])) last[k] = Math.min(played, +s.last[k])
    }
  } catch {}
  let since = 0
  function save() {
    since = 0
    const l = Object.fromEntries(Object.entries(last).filter(([, v]) => Number.isFinite(v)))
    try { storage.setItem(key, JSON.stringify({ record, played: Math.round(played), last: l })) } catch {}
  }
  const bent = {
    get record() { return { ...record } },
    tick(dt) {
      played += Math.max(0, Math.min(0.25, +dt || 0))
      if ((since += dt) > 10) save()
    },
    // The outcome of a roadside bribe, for the record. paid: what changed hands.
    bribed(outcome, paid = 0) {
      if (outcome === 'accepted') { record.bribes++; record.paid += count(Math.round(paid)) }
      else if (outcome === 'refused') record.refused++
      else if (outcome === 'sting') record.stings++
      save()
    },
    quote(id, { heat = 0, level = 0, marked = 0 } = {}) {
      const c = contacts[id]
      if (!c) return { ok: false, why: 'unknown' }
      const wait = Math.max(0, Math.ceil(last[id] + c.wait - played))
      if (wait > 0) return { ok: false, wait, why: `${c.name} is not answering. Try again in ${Math.ceil(wait / 60)} min.` }
      if (id === 'dispatcher') {
        if (heat < 1) return { ok: false, why: 'Nobody is after you.' }
        if (heat >= 8) return { ok: false, why: 'The army has its own radio net. The dispatcher cannot touch it.' }
      }
      if (id === 'clerk' && lv(level) === 0) return { ok: false, why: 'There is no docket to lose.' }
      if (id === 'clerk' && lv(level) <= marked) return { ok: false, why: 'A shooting stays on file. Not even I can lose that one.' }
      return { ok: true, price: c.price(heat, level), wait: 0 }
    },
    // pay(amount, label) -> true when the wallet paid. The caller applies the result.
    use(id, { heat = 0, level = 0, marked = 0, pay, tipoff = null } = {}) {
      const q = bent.quote(id, { heat, level, marked })
      if (!q.ok) return q
      if (!pay?.(q.price, contacts[id].name)) return { ok: false, why: 'cash', price: q.price }
      last[id] = played
      record.paid += q.price
      if (id === 'clerk') record.dockets++
      else record.calls++
      save()
      if (id === 'dispatcher') return { ok: true, price: q.price, stars: Math.min(2, Math.max(0, Math.floor(heat) - 1)), blind: 10 }
      if (id === 'dispatcher-tail') return { ok: true, price: q.price, tail: tipoff?.tail ?? null, line: tipoff?.line ?? 'Nothing on the board with your plates. Today.' }
      return { ok: true, price: q.price }
    },
    save,
  }
  return bent
}

// ---- speed traps ------------------------------------------------------------------------------------
// Now and then, with no chase on, a KSS patrol parks beside a main road with a speed gun. Passing it fast
// flags the car; the driver then has 15 seconds to pull over within 350 m of it. Stopped, they choose: the
// fine or a cooldrink for the officer (offer() with kind 'trap'). Driving on starts a two-star chase.
//
//   const traps = createTraps({ random })
//   traps.frame(dt, car, road, heat, place)  every frame. car { x, z, h, speed }; road: what city.nearestRoad
//       gives for the car ({ e } with e.kind, e.speed m/s) or null; place(x, z) -> a roadside point
//       { x, z, h } for the unit, or null. Returns news, a list of { name, ... } (see below).
//   traps.often   1, or 2 where they come twice as often
//   traps.unit    { x, z, h } while a trap is set, for the host to draw a parked patrol and an officer
//   traps.state   'none' | 'set' | 'flagged' | 'stopped'
//   traps.ticket  { fine, bribe, over } once stopped: the fine, the cooldrink and the km/h over the limit
//   traps.settle(choice, random) -> { outcome, paid }  with choice 'fine' or 'bribe' once stopped
//   news: 'trap-set', 'trap-flagged' { over }, 'trap-stopped' { fine, bribe }, 'trap-paid' { paid },
//         'trap-bribed' { paid }, 'trap-refused' { paid }, 'trap-evaded' (raise heat 2, note 'evaded-trap')
export const TRAP = { every: [70, 160], ahead: 260, range: 55, grace: 15, reach: 350, over: 1.2, slack: 2 }
const MAIN = 4 // road kinds up to this one are main roads (motorway, trunk, primary, secondary, tertiary)

export function createTraps({ random = Math.random } = {}) {
  let wait = TRAP.every[0] + random() * (TRAP.every[1] - TRAP.every[0])
  let state = 'none', unit = null, flagged = 0, over = 0, limit = 0, ticket = null, idle = 0
  const traps = {
    often: 1, // times as many of them (precinctlife.js)
    get state() { return state },
    get unit() { return unit },
    get ticket() { return ticket },
    clear() {
      state = 'none'; unit = null; ticket = null
      wait = TRAP.every[0] + random() * (TRAP.every[1] - TRAP.every[0])
    },
    frame(dt, car, road, heat = 0, place = () => null) {
      const news = []
      dt = Math.max(0, Math.min(0.25, +dt || 0))
      const d = unit ? Math.hypot(car.x - unit.x, car.z - unit.z) : Infinity
      if (state === 'none') {
        if (heat > 0 || !road || road.e.kind > MAIN) return news
        if ((wait -= dt * traps.often) > 0) return news
        const p = place(car.x + Math.sin(car.h) * TRAP.ahead, car.z - Math.cos(car.h) * TRAP.ahead)
        if (!p) { wait = 5; return news }
        unit = p
        limit = road.e.speed
        state = 'set'
        idle = 0
        news.push({ name: 'trap-set' })
      } else if (state === 'set') {
        // A chase or a long time out of range ends it. Passing it slowly leaves it set for the next car.
        if (heat > 0 || (idle += dt) > 120 || d > 900) { traps.clear(); return news }
        if (d < TRAP.range) {
          const lim = limit > 0 ? limit : road?.e?.speed
          if (car.speed > lim * TRAP.over + TRAP.slack) {
            state = 'flagged'
            flagged = 0
            over = Math.round((car.speed - lim) * 3.6)
            news.push({ name: 'trap-flagged', over })
          }
        }
      } else if (state === 'flagged') {
        flagged += dt
        if (car.speed < 1 && d < TRAP.reach) {
          state = 'stopped'
          const fine = 500 + 15 * over
          ticket = { fine, over, bribe: Math.max(100, round50(fine * 0.4)) }
          news.push({ name: 'trap-stopped', fine, bribe: ticket.bribe })
        } else if (heat > 0) {
          traps.clear()
        } else if (flagged > TRAP.grace || d > TRAP.reach + 150) {
          news.push({ name: 'trap-evaded' })
          traps.clear()
        }
      } else if (state === 'stopped') {
        // Driving off before settling is driving off.
        if (car.speed > 4 && d > 40) { news.push({ name: 'trap-evaded' }); traps.clear() }
      }
      return news
    },
    // The driver's answer once stopped. A cooldrink is cheap and usually taken; refused, the fine doubles.
    // Pass optional opts ({ cash, pay, defer }) so the host can confirm cash spend before clearing the trap.
    settle(choice, random2 = random, opts = null) {
      if (state !== 'stopped' || !ticket) return null
      const t = ticket
      if (choice === 'bribe' && opts?.cash !== undefined && opts.cash < t.bribe) return null
      const commit = () => { if (ticket === t) traps.clear() }
      const finish = (res) => {
        if (opts?.defer) return { ...res, commit }
        commit()
        return res
      }
      if (choice !== 'bribe') return finish({ outcome: 'paid', paid: t.fine })
      const bribe = t.bribe
      const o = { can: true, price: bribe, chance: ODDS.trap, sting: 0.04 }
      const outcome = attempt(o, random2)
      if (outcome === 'accepted') {
        if (typeof opts?.pay === 'function' && !opts.pay(bribe)) return { outcome: 'unpaid', paid: 0 }
        return finish({ outcome: 'bribed', paid: bribe })
      }
      if (outcome === 'sting') return finish({ outcome: 'sting', paid: 0 })
      return finish({ outcome: 'refused', paid: t.fine * 2 })
    },
  }
  return traps
}
