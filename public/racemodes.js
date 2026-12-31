// The other ways to race a course, and the race of the day. Pure rules; raceday.js runs them on the street.
//
//   MODES                    race, elim, dark, load, rush, wager, attack: what each is called, what it adds to the
//                            purse (racepay.js) and what it changes on the road
//   createEliminator(ids, gates)   the last car at every second gate is out
//     .pass(id, gate)        that car went through a gate (from 1; the last one is the finish)
//     .gone(id)              it crashed or gave up
//                            both return news: [{ type: 'cut', id, gate, place }, { type: 'last', id, gate }]
//     .left                  who is still running    .next  the next gate where somebody goes, or null
//   raceOrder(list, { time, len, early })   the standings when the player is home: who came, who will, who is out
//   glassLeft(harm)          the share of a load of glass still whole, after so much damage to the car
//   stakes(cash), wagerPay(stake, difficulty)   what can be put up, and what the winner takes home
//   raceOfTheDay(courses, day, hour)   { id, mode, seed, slot, left, name }: the same for the same day and hour

const { floor, max, min, imul } = Math
const clamp = (v, a, b) => min(b, max(a, v))

// add: a share of the purse on top. rivals: how many, when it is not the course's own number. traffic: how much of
// the player's traffic setting. timed: the time counts for medals and the ghost. key: on the start panel.
export const MODES = [
  { id: 'race', name: 'Race', timed: true, line: 'Rival crews, gate to gate. First across the line takes the purse.' },
  { id: 'elim', name: 'Eliminator', key: '6', gate: 400, line: 'The last car at every second gate is out. Every gate you survive pays, and the last one running wins.' },
  { id: 'dark', name: 'Lights out', key: '7', timed: true, add: 0.35, dark: true, line: 'Load-shedding along the whole course: no robots, no street lights, and nobody giving way.' },
  { id: 'load', name: 'Loaded run', key: '8', timed: true, add: 0.5, glass: true, line: 'A boot full of window glass. Every knock breaks some, and what is broken comes off your money.' },
  { id: 'rush', name: 'Rush hour', key: '9', timed: true, add: 0.25, traffic: 1.5, line: 'Half as much traffic again, whatever the clock says.' },
  { id: 'wager', name: 'Wager', key: '0', timed: true, rivals: 1, line: 'You against one driver, for money the two of you put up. No purse, and second place loses the stake.' },
  { id: 'attack', name: 'Time attack', key: 'T', timed: true, rivals: 0, traffic: 0.35, line: 'No rivals and a quiet road: you, the clock and a ghost. It pays only in medals.' },
]
export const raceMode = (id) => MODES.find((m) => m.id === id) ?? MODES[0]
export const CUT_EVERY = 2

export function createEliminator(ids, gates, every = CUT_EVERY) {
  const left = new Set(ids), at = new Map(ids.map((id) => [id, 0]))
  let cut = every, over = false
  // The finish sorts out whoever is still running, so nobody is cut there.
  const cuts = () => (cut < gates && left.size > 1 ? cut : null)
  function settle() {
    const news = []
    for (let g = cuts(); g; g = cuts()) {
      const behind = [...left].filter((id) => at.get(id) < g)
      if (behind.length > 1) break
      // Everybody left has gone through: the slowest of them went out when the one before came past.
      if (behind.length === 1) {
        news.push({ type: 'cut', id: behind[0], gate: g, place: left.size })
        left.delete(behind[0])
      }
      cut += every
    }
    if (left.size === 1 && !over) { over = true; news.push({ type: 'last', id: [...left][0], gate: at.get([...left][0]) }) }
    return news
  }
  return {
    get left() { return [...left] },
    get next() { return cuts() },
    has: (id) => left.has(id),
    pass(id, gate) {
      if (!left.has(id) || !(gate > at.get(id))) return []
      at.set(id, gate)
      return settle()
    },
    gone(id) { return left.delete(id) ? settle() : [] },
  }
}

// list: [{ name, crew, car, you, s, time, out }], time null for who is still on the road, out the gate somebody was put
// out at (0 before the first) or null, cut: by the rules of an eliminator, which is a place and not a wreck. Who is
// still driving gets the time the rest of the course takes at the pace held so far. early: an eliminator that was over
// before the finish, where nobody has a time and the order is who lasted longest.
export function raceOrder(list, { time, len, early = false }) {
  const rows = list.map((r) => {
    const about = !early && r.time === null && r.out === null
    return { ...r, about, time: early || r.out !== null ? null : about ? time + max(0.2, (len - r.s) / max(5, r.s / max(5, time))) : r.time }
  })
  rows.sort((a, b) => (a.out !== null) - (b.out !== null) || (a.out !== null ? b.out - a.out || b.s - a.s : early ? b.s - a.s : a.time - b.time))
  return rows.map((r, i) => ({ ...r, place: i + 1, gap: i && r.time !== null ? r.time - rows[0].time : 0 }))
}

// A third of the car's damage bar breaks the whole load.
export const GLASS = 1 / 3
export const GLASS_PANES = 12
export const glassLeft = (harm) => clamp(1 - max(0, harm || 0) / GLASS, 0, 1)

// Visual fragility & shake meter snapshot for Loaded run (raceday.js).
export function glassState(harm, { jolt = 0, speed = 0 } = {}) {
  const left = glassLeft(harm)
  const panes = Math.round(left * GLASS_PANES)
  const pct = Math.round(left * 100)
  const shake = clamp((Number(jolt) || 0) + (left < 1 && speed > 30 ? (speed - 30) * 0.008 : 0), 0, 1)
  const cracks = left <= 0 ? 4 : left < 0.25 ? 3 : left < 0.5 ? 2 : left < 0.8 ? 1 : 0
  const status = cracks === 4 ? 'smashed' : cracks === 3 ? 'shattering' : cracks === 2 ? 'cracked' : shake > 0.35 ? 'rattling' : 'intact'
  const warning = cracks === 4
    ? 'LOAD SHATTERED'
    : cracks === 3
      ? 'LAST PANES!'
      : cracks === 2
        ? 'CRACKS SPREADING'
        : shake > 0.35
          ? 'GLASS RATTLING'
          : ''
  const pips = '▮'.repeat(panes) + '▯'.repeat(GLASS_PANES - panes)
  return { left, pct, panes, total: GLASS_PANES, cracks, shake: Math.round(shake * 100) / 100, status, warning, pips }
}

// What two drivers put up. Never more than half of what is in the wallet, so a lost wager is a bad evening and not
// the end of the road. A stronger rival gives better odds, and three wins in a game day is when people stop taking
// the player's bets.
export const STAKES = [500, 1000, 2500, 5000, 10000, 20000]
export const ODDS = { street: 0.6, pro: 1, expert: 1.5, legend: 2 }
export const WAGERS_A_DAY = 3
export const RAISE_MULTS = [1, 1.5, 2]
export const stakes = (cash) => STAKES.filter((n) => n <= (cash || 0) / 2)
export const wagerPay = (stake, difficulty, { raiseLevel = 0 } = {}) => {
  const bonus = raiseLevel >= 2 ? 0.2 : raiseLevel === 1 ? 0.1 : 0
  return stake + Math.round((stake * ((ODDS[difficulty] ?? 1) + bonus)) / 10) * 10
}
// Counter-Raise in Wager mode: escalates stake 1.5x or 2x (capped at 75% of wallet) with rival trash-talk & better odds.
export function counterRaise(baseStake, cash, { difficulty = 'pro', level = 1 } = {}) {
  const step = clamp(floor(level), 0, RAISE_MULTS.length - 1)
  const cap = floor(((cash || 0) * 0.75) / 100) * 100
  const raw = Math.round((baseStake * RAISE_MULTS[step]) / 100) * 100
  const stake = step === 0 ? baseStake : min(cap, raw)
  const canRaise = step > 0 && stake > baseStake && stake <= (cash || 0)
  const back = wagerPay(canRaise ? stake : baseStake, difficulty, { raiseLevel: canRaise ? step : 0 })
  const lines = [
    '',
    '“That all? Put another ' + (stake - baseStake) + ' on the bonnet and let us race properly.”',
    '“Double down then! Winner takes the whole boot — no crying at the finish.”',
  ]
  return {
    level: canRaise ? step : 0,
    stake: canRaise ? stake : baseStake,
    extra: canRaise ? stake - baseStake : 0,
    back,
    canRaise,
    rivalLine: canRaise ? lines[step] : '',
  }
}

// ---- the race of the day ------------------------------------------------------------------------
// Six a day, four hours of the game's clock each (ten minutes of play). The first win of a game day pays double.
export const SLOT = 4
const mix = (...n) => { let h = 2166136261; for (const v of n) { h = imul(h ^ (v & 0xffff), 16777619); h = imul(h ^ (v >>> 16), 16777619); h ^= h >>> 13 } return h >>> 0 }
// Which modes suit which hours, starting at two in the morning: lights out needs the dark, rush hour a rush hour.
const BY_HOUR = [['race', 'dark', 'elim'], ['rush', 'race', 'load'], ['race', 'elim', 'load'], ['rush', 'elim', 'race'], ['dark', 'race', 'elim'], ['dark', 'elim', 'load']]
export const slotOf = (day, hour) => floor((day * 24 + hour - 2) / SLOT)
// courses: [{ id, gates }], gates counting the start, as sprints.js and n1.json have them.
export function raceOfTheDay(courses, day, hour) {
  const slot = slotOf(day, hour), n = courses.length
  if (!n) return null
  // Through the whole list before a course comes round again: each round of n slots has its own order, and never
  // starts with the course the round before ended on.
  const round = floor(slot / n), shuffled = (r) => courses.map((c, i) => [mix(r, i, 77), c]).sort((a, b) => a[0] - b[0]).map(([, c]) => c)
  const order = shuffled(round)
  if (n > 2 && order[0] === shuffled(round - 1)[n - 1]) [order[0], order[1]] = [order[1], order[0]]
  const course = order[slot - round * n]
  const list = BY_HOUR[((slot % 6) + 6) % 6].filter((m) => m !== 'elim' || course.gates.length > 5)
  return {
    id: course.id, mode: list[mix(slot, 5) % list.length], seed: mix(slot, 9), slot,
    left: (slot + 1) * SLOT + 2 - (day * 24 + hour), // hours of the game's clock until the next one
    name: hour >= 5 && hour < 14 ? 'Today’s race' : 'Tonight’s race',
  }
}
