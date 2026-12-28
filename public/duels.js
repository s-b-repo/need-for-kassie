// A duel between two cars on an open road, and who turns up for one. Pure rules, no road and no cars: the glue
// (streetracers.js) says how far each of them is along the way, and does what this says.
//
//   const duel = createDuel({ gate, lead, level })
//     gate    metres along the way at which it is over     lead   so far ahead for HELD seconds wins it before that
//     level   seconds side by side before it goes (LEVEL; 0: it goes at once)
//   duel.step(dt, me, them) → news, a list:
//     me      { s, speed, off, wrecked }    metres along, m/s, off the road, the car is done for
//     them    { s, speed, out, gone }       out: they crashed; gone: they are nowhere near any more
//     { type: 'count', n }                  level for so long: 3, 2, 1
//     { type: 'early' }                     he went before the go: the count starts again
//     { type: 'go' }
//     { type: 'lead', mine }                the lead has changed hands
//     { type: 'road', left }                off the road: so many seconds to get back
//     { type: 'over', won, why, close }     why: 'gate', 'lead', 'road', 'wreck', 'out' or 'time'
//     { type: 'off', why }                  it never went: 'early' (three times), 'apart' or 'gone'
//   duel.state   'level', 'run' or 'over'     duel.gap   metres he is ahead     duel.left   metres to the gate
//
//   stakeFor(rank, cash)       { stake, free }: what each puts down; free: he cannot, so it is for the place only
//   formPace(form)             what the last three duels (true: he won) add to a rival's pace, so that they stay close
//   whoComes(entries, rank, random)   which of the ladder's people he meets: mostly the one right above, those with a
//                              grudge, and those near him on it
import { stakeAt } from './ladder.js'

const { abs, min, max, ceil } = Math
export const LEVEL = 3, WAIT = 30, LEAD = 200, HELD = 2.5, OFF = 6, SLOW = 11, BESIDE = 32, JUMP = 14, EARLY = 3, TIME = 240, CLOSE = 25
export const GATE = [1500, 3000] // metres
export const LEAST = 500 // rand; below that nobody bothers with money

export function createDuel({ gate = 2000, lead = LEAD, level = LEVEL, time = TIME } = {}) {
  let count = 0, waited = 0, shown = 0, early = 0, off = 0, away = 0, warned = false, front = 0, clock = 0
  const duel = { state: 'level', gap: 0, left: gate, count: 0, result: null }
  const over = (news, won, why) => {
    duel.state = 'over'
    duel.result = { type: 'over', won, why, close: abs(duel.gap) < CLOSE && (why === 'gate' || why === 'time') }
    news.push(duel.result)
    return news
  }
  const cancel = (news, why) => { duel.state = 'over'; duel.result = { type: 'off', why }; news.push(duel.result); return news }
  duel.step = (dt, me, them) => {
    const news = []
    if (duel.state === 'over') return news
    duel.gap = me.s - them.s
    if (duel.state === 'level') {
      waited += dt
      if (them.gone || them.out) return cancel(news, 'gone')
      if (me.wrecked) return cancel(news, 'gone')
      // Side by side at a driving pace. Falling out of it takes the count back, not off the board at once.
      const beside = abs(duel.gap) < BESIDE && me.speed > SLOW && them.speed > SLOW
      if (count > 0.4 && duel.gap > JUMP && me.speed > them.speed + 4) {
        count = shown = 0
        waited = max(0, waited - 4)
        if (++early >= EARLY) return cancel(news, 'early')
        news.push({ type: 'early' })
        return news
      }
      count = beside ? count + dt : max(0, count - 2 * dt)
      if (!count) shown = 0
      duel.count = count
      if (count >= level) {
        duel.state = 'run'
        front = duel.gap >= 0 ? 1 : -1
        news.push({ type: 'go' })
        return news
      }
      const n = ceil(level - count)
      if (count > 0 && n !== shown && (!shown || n < shown)) { shown = n; news.push({ type: 'count', n }) }
      return waited > WAIT + level && !count ? cancel(news, 'apart') : news
    }
    clock += dt
    duel.left = max(0, gate - me.s)
    if (me.wrecked) return over(news, false, 'wreck')
    if (them.out) return over(news, true, 'out')
    // Both over the line in the same step: the one further on was first.
    if (me.s >= gate || them.s >= gate) return over(news, me.s >= them.s, 'gate')
    away = abs(duel.gap) >= lead ? away + dt : 0
    if (away >= HELD) return over(news, duel.gap > 0, 'lead')
    off = me.off ? off + dt : 0
    if (!off) warned = false
    if (off >= OFF) return over(news, false, 'road')
    if (off > 1.5 && !warned) { warned = true; news.push({ type: 'road', left: ceil(OFF - off) }) }
    if (clock >= time) return over(news, duel.gap > 0, 'time')
    // The lead changes hands once one is clear of the other.
    if (front * duel.gap < -5) { front = -front; news.push({ type: 'lead', mine: front > 0 }) }
    return news
  }
  return duel
}

// Nobody can lose more than half of what he has on him.
export function stakeFor(rank, cash = 0) {
  const most = max(0, cash) / 2
  let stake = stakeAt(rank)
  if (stake > most) stake = Math.floor(most / 500) * 500
  return stake < LEAST ? { stake: 0, free: true } : { stake, free: false }
}

export const formPace = (form = []) => min(0.05, max(-0.08, form.slice(-3).reduce((a, won) => a + (won ? 0.018 : -0.03), 0)))

export function whoComes(entries, rank, random = Math.random, not = () => false) {
  const bag = []
  for (const e of entries) {
    if (e.you || not(e.id)) continue
    const d = rank - e.rank
    bag.push([e.id, d === 1 ? 5 : e.mood === 'angry' ? 4 : d > 0 && d <= 4 ? 2 : d === -1 ? 2 : d < 0 && d >= -3 ? 1 : 0.15])
  }
  let left = random() * bag.reduce((a, [, w]) => a + w, 0)
  for (const [id, w] of bag) if ((left -= w) <= 0) return id
  return bag.at(-1)?.[0] ?? null
}
