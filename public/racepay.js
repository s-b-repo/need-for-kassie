// What a race asks and what it pays: four difficulties, the purse of a course, and what every place takes home.
// Pure: the start panel works the sums out live with it, and world.js pays by the same sums at the line.
//
//   basePurse(course)         { purse, fee } of a town course (sprints.js) or a freeway route (n1.json)
//   raceTerms({ ... })        the terms of one race, fixed at the start: base purse and fee, difficulty, heat,
//                             the winning streak, the mode, how often it was won here today, tonight's double
//   racePay(terms, place, { field, glass, gates })   { total, lines }: what this place is owed, and why
//   payTable(terms, field)    [[place, amount]] for the start panel
//   gatePay(mode, id)         what one gate of an eliminator pays on that difficulty
//   levelFor(id, level)       how good the crews are on a difficulty, for a street name's level (0 to 1)
//   tough(id)                 what freewayRace() hands to raceField(): { pace, corner, errors }
//   isOpen(id, wins)          a difficulty opens with a win on the one below it, course by course
//
// Everything on top of the purse is added up, not multiplied: heat and three wins in a row are +50% and +30%,
// so +80%. Only the difficulty, a course won too often today and tonight's double multiply the whole.
import { purses, fees } from './career.js'

const { round, min, max } = Math
const r10 = (n) => round(n / 10) * 10

// pace and corner are added to the crews' own (freeway.js Racer), errors times their mistakes (racewrecks.js).
// floor: however unknown the player is, the crews are at least this good. pick: so many cars are looked at for every
// place on the grid, and the quickest come. over: the best crews take a bend at the limit already; how much of what
// their tyres can still do beyond it (raceclass.js spare) they use as well. thin: so much of the traffic
// is left on the road, where a way of racing does not bring its own (racemodes.js). rep: what a win does for the
// street name.
export const DIFFICULTIES = [
  { id: 'street', name: 'Street', pace: -0.06, corner: -0.08, errors: 1.4, floor: 0, pick: 1, over: 0, thin: 0.6, pay: 0.8, rep: 8, line: 'Slower crews who slip up, and few cars about. Arrows on the road show where to brake.' },
  { id: 'pro', name: 'Pro', pace: 0, corner: 0, errors: 1, floor: 0, pick: 1, over: 0, pay: 1, rep: 10, line: 'The crews as they drive for somebody with your street name.' },
  { id: 'expert', name: 'Expert', pace: 0.04, corner: 0.05, errors: 0.6, floor: 0.5, pick: 2, over: 0.5, pay: 1.6, rep: 13, line: 'Good crews in quick cars. They brake late and seldom slip up.' },
  { id: 'legend', name: 'Kasi legend', pace: 0.07, corner: 0.08, errors: 0.35, floor: 0.8, pick: 3, over: 1, pay: 2.2, rep: 16, line: 'The best of every crew, flat out, with hardly a mistake in them.' },
]
export const difficulty = (id) => DIFFICULTIES.find((d) => d.id === id) ?? DIFFICULTIES[1]
export const SHARES = [1, 0.45, 0.25] // of the purse, for the podium
export const FEE = 0.1 // of the purse, for everybody else who finishes
export const SCALE = 3 // how many times the arcade's purse a race on real streets is worth
export const HEAT = 0.5 // half the purse again with KSS told at the start
export const STREAK = 0.1, STREAK_MOST = 0.5 // for each win in a row before this race
export const PODIUM_REP = 3
// The first three wins on one course in a game day pay in full; after that the crowd has seen it.
export const AGAIN = [1, 1, 1, 0.75, 0.5]

export function basePurse(c) {
  if (c?.purse > 0) return { purse: c.purse, fee: c.fee ?? r10(c.purse * FEE) }
  if (c?.track != null && purses[c.track]) return { purse: purses[c.track] * SCALE, fee: fees[c.track] * SCALE }
  const purse = r10((1200 + max(0, c?.metres || 0) * 0.25) * SCALE)
  return { purse, fee: r10(purse * FEE) }
}

export const streakBonus = (wins) => min(STREAK_MOST, STREAK * max(0, wins || 0))
export const againShare = (wins) => AGAIN[min(AGAIN.length - 1, max(0, wins || 0))]
export const levelFor = (id, level) => max(level, difficulty(id).floor)
export const tough = (id) => { const { pace, corner, errors } = difficulty(id); return { pace, corner, errors } }

// wins: { street, pro, expert, legend } on this course. Street and Pro are open to anyone.
export function isOpen(id, wins = {}) {
  const i = DIFFICULTIES.findIndex((d) => d.id === id)
  return i >= 0 && (i < 2 || (wins[DIFFICULTIES[i - 1].id] || 0) > 0 || (wins[id] || 0) > 0)
}
// The hardest one open, no harder than the one asked for.
export function bestOpen(id, wins = {}) {
  for (let i = DIFFICULTIES.findIndex((d) => d.id === id); i >= 0; i--) if (isOpen(DIFFICULTIES[i].id, wins)) return DIFFICULTIES[i].id
  return 'pro'
}

// mode: { name, add, glass, gate } of racemodes.js; extra: [[label, share]] from elsewhere (a trophy's perk).
// stake and back: a wager, with what the player puts up at the start and what the winner takes home.
export function raceTerms({ purse = 0, fee = 0, difficulty: id = 'pro', heat = false, streak = 0, again = 0, double = false, mode = null, extra = [], stake = 0, back = 0 } = {}) {
  return { purse, fee, difficulty: difficulty(id).id, heat: !!heat, streak: max(0, streak | 0), again: max(0, again | 0), double: !!double, mode, extra, stake, back }
}

const percent = (share) => (share < 0 ? '−' : '+') + round(Math.abs(share) * 100) + '%'
// What is added to the purse and why. glass: the share of a load that is still whole (racemodes.js).
export function bonuses(t, { glass = 1 } = {}) {
  const out = []
  if (t.heat) out.push(['Police heat', HEAT])
  if (t.streak) out.push([t.streak === 1 ? 'Won the last race' : t.streak + ' wins in a row', streakBonus(t.streak)])
  if (t.mode?.glass) out.push([glass >= 1 ? 'Every pane whole' : round(glass * 100) + '% of the glass whole', t.mode.add * (2 * glass - 1)])
  else if (t.mode?.add) out.push([t.mode.name, t.mode.add])
  for (const x of t.extra) out.push(x)
  return out
}
export const nth = (n) => n + (n % 10 === 1 && n % 100 !== 11 ? 'st' : n % 10 === 2 && n % 100 !== 12 ? 'nd' : n % 10 === 3 && n % 100 !== 13 ? 'rd' : 'th')

// What an eliminator pays for one gate.
export const gatePay = (mode, id) => (mode?.gate ? r10(mode.gate * difficulty(id).pay) : 0)

// place 1 of field cars; the last car home is never on the podium, however few there are.
export function racePay(t, place, { field = 4, glass = 1, gates = 0 } = {}) {
  const d = difficulty(t.difficulty), lines = []
  if (t.stake) return place === 1 ? { total: t.back, lines: [['Your stake back', t.stake], ['Their stake', t.back - t.stake]] } : { total: 0, lines: [['Your stake, lost', -t.stake]] }
  const podium = place <= SHARES.length && (place === 1 || place < field)
  let sum
  if (podium) {
    const more = bonuses(t, { glass }), add = more.reduce((n, [, a]) => n + a, 0), again = againShare(t.again)
    sum = t.purse * d.pay * max(0, 1 + add) * SHARES[place - 1] * again * (t.double ? 2 : 1)
    if (t.purse) {
      lines.push(['Purse', t.purse])
      if (d.pay !== 1) lines.push([d.name, '×' + d.pay])
      for (const [label, a] of more) if (a) lines.push([label, percent(a)])
      if (again < 1) lines.push([nth(t.again + 1) + ' win here today', '×' + again])
      if (t.double) lines.push(['First win of the day', '×2'])
      if (place > 1) lines.push([nth(place) + ' place', round(SHARES[place - 1] * 100) + '%'])
    }
  } else {
    sum = t.fee * d.pay
    if (sum) lines.push(['Start fee', r10(sum)])
  }
  sum = r10(sum)
  // The eliminator pays for every gate survived, whatever the place.
  const gate = gatePay(t.mode, d.id) * max(0, gates)
  if (gate) lines.push([gates + (gates === 1 ? ' gate survived' : ' gates survived'), gate])
  return { total: sum + gate, lines }
}

// The purse for each place, as the start panel shows it: [[label, amount]]. A double or a course won often today
// only touches the podium, as at the line.
export function payTable(t, field) {
  const out = []
  for (let p = 1; p <= min(SHARES.length, field); p++) if (p === 1 || p < field) out.push([nth(p), racePay(t, p, { field }).total])
  if (field > out.length) out.push([field - out.length > 1 ? 'The rest' : nth(field), racePay(t, field, { field }).total])
  return out
}
