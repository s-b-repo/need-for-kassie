// Takedowns: KSS and the private firms' cars wrecked by the player's driving. Each one adds to a bounty held
// during the chase: more for heavier units, more at higher stars, more for takedowns in quick succession.
// Getting away banks the bounty as cash; a bust loses it. Pure logic: roam.js decides when a unit is wrecked
// (its car's damage reaches 1); the host says whether the player did it.
//
//   const takedowns = createTakedowns(localStorage)
//   takedowns.wrecked({ kind, byPlayer, stars })  ->  news[]   kind: roam.js u.kind, or 'firm' for a recovery
//                                                              firm's bakkie. Wrecks by traffic or scenery
//                                                              the player did not cause earn nothing.
//                                                              times: more for somebody he owed one (kssfaces.js)
//   takedowns.frame(dt)              runs the streak clock
//   takedowns.escaped()  ->  news[]  banks the bounty
//   takedowns.busted()   ->  news[]  loses it
//   takedowns.beat(play)             a police play beaten (plays.js); state.beaten { play: times }
//   takedowns.state      { held, count (this chase), streak, total (all time), best (biggest bounty banked) }
//
// News: { type: 'takedown', kind, bounty (this one), held, count, streak, big }
//       { type: 'bounty', cash, count }       banked on an escape
//       { type: 'bounty-lost', lost, count }  confiscated at a bust
// Feed each 'takedown' to hustle.event('takedown', { kind }); reputation.note('takedown') counts it too.
export const BOUNTY = { patrol: 500, kestrel: 800, firm: 600, tactical: 1200, rhino: 2500, military: 4000 }
export const STREAK = 20 // s between takedowns that keeps a streak going
const KEY = 'need-for-kassie:takedowns:1'

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

export function bountyFor(kind, stars = 0, streak = 1) {
  const base = BOUNTY[kind] ?? BOUNTY.patrol
  return Math.round(base * (1 + 0.25 * Math.max(0, stars)) * (1 + 0.5 * (Math.max(1, streak) - 1)))
}

export function createTakedowns(storage = memory()) {
  let life = { total: 0, best: 0, beaten: {} }
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? '{}') ?? {}
    const n = (x) => (Number.isFinite(+x) && +x >= 0 ? Math.floor(+x) : 0)
    life = { ...life, total: n(v.total), best: n(v.best), beaten: Object.fromEntries(Object.entries(v.beaten ?? {}).slice(0, 12).map(([k, x]) => [k, n(x)])) }
  } catch {}
  const save = () => { try { storage.setItem(KEY, JSON.stringify(life)) } catch {} }
  let held = 0, count = 0, streak = 0, since = Infinity

  return {
    wrecked({ kind = 'patrol', byPlayer = false, stars = 0, times = 1 } = {}) {
      if (!byPlayer) return []
      streak = since <= STREAK ? streak + 1 : 1
      since = 0
      const bounty = Math.round(bountyFor(kind, stars, streak) * times)
      held += bounty
      count++
      life.total++
      save()
      return [{ type: 'takedown', kind, bounty, held, count, streak, big: kind === 'rhino' || kind === 'military' }]
    },
    // A play of the KSS that he got out of (plays.js), counted by its name.
    beat(play) { life.beaten[play] = (life.beaten[play] ?? 0) + 1; save() },
    frame(dt) { if (dt > 0) since += dt },
    escaped() {
      if (!held) { count = 0; streak = 0; return [] }
      const cash = held
      life.best = Math.max(life.best, cash)
      save()
      const out = [{ type: 'bounty', cash, count }]
      held = 0; count = 0; streak = 0; since = Infinity
      return out
    },
    busted() {
      if (!held) { count = 0; streak = 0; return [] }
      const out = [{ type: 'bounty-lost', lost: held, count }]
      held = 0; count = 0; streak = 0; since = Infinity
      return out
    },
    get state() { return { held, count, streak: since <= STREAK ? streak : 0, total: life.total, best: life.best, beaten: { ...life.beaten } } },
  }
}
