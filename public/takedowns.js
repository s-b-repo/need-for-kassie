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

// Differentiated Takedown techniques with tiered cash, hustle & reputation multipliers.
export const VARIANTS = {
  'wall-slam': { id: 'wall-slam', name: 'Wall-Slam', cashMult: 1.35, hustleMult: 1.4, repMult: 1.25, callout: 'WALL-SLAM TAKEDOWN!' },
  'traffic-check': { id: 'traffic-check', name: 'Traffic-Check', cashMult: 1.45, hustleMult: 1.5, repMult: 1.3, callout: 'TRAFFIC-CHECK TAKEDOWN!' },
  'roadblock-shunt': { id: 'roadblock-shunt', name: 'Roadblock-Shunt', cashMult: 1.6, hustleMult: 1.65, repMult: 1.5, callout: 'ROADBLOCK-SHUNT!' },
  'rhino-topple': { id: 'rhino-topple', name: 'Rhino-Topple', cashMult: 1.85, hustleMult: 2.0, repMult: 1.75, callout: 'RHINO-TOPPLE!' },
}

export const TAKEDOWN_MILESTONES = [
  { id: 'wall-slam-3', variant: 'wall-slam', at: 3, title: 'Barrier Bruiser', cash: 2500, rep: 12 },
  { id: 'traffic-check-3', variant: 'traffic-check', at: 3, title: 'Rush-Hour Pinball', cash: 3000, rep: 15 },
  { id: 'roadblock-shunt-3', variant: 'roadblock-shunt', at: 3, title: 'Blockade Breaker', cash: 4500, rep: 20 },
  { id: 'rhino-topple-2', variant: 'rhino-topple', at: 2, title: 'Big Game Hunter', cash: 7500, rep: 30 },
  { id: 'total-10', variant: null, at: 10, title: 'Street Enforcer', cash: 5000, rep: 20 },
  { id: 'total-25', variant: null, at: 25, title: 'Jozi Menace', cash: 12000, rep: 40 },
  { id: 'total-50', variant: null, at: 50, title: 'Untouchable', cash: 25000, rep: 75 },
]

export function classifyTakedown({ kind = 'patrol', technique = null, variant = null, wallHit = false, trafficHit = false, roadblock = false, dropped = false, heavyImpact = false } = {}) {
  const explicit = technique ?? variant
  if (explicit && VARIANTS[explicit]) return explicit
  if (roadblock) return 'roadblock-shunt'
  if ((kind === 'rhino' || kind === 'military') && (heavyImpact || dropped)) return 'rhino-topple'
  if (trafficHit) return 'traffic-check'
  if (wallHit) return 'wall-slam'
  return null
}

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

export function bountyFor(kind, stars = 0, streak = 1, variant = null) {
  const base = BOUNTY[kind] ?? BOUNTY.patrol
  const vMult = variant && VARIANTS[variant] ? VARIANTS[variant].cashMult : 1
  return Math.round(base * (1 + 0.25 * Math.max(0, stars)) * (1 + 0.5 * (Math.max(1, streak) - 1)) * vMult)
}

export function createTakedowns(storage = memory()) {
  let life = { total: 0, best: 0, beaten: {}, variants: {}, milestones: [] }
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? '{}') ?? {}
    const n = (x) => (Number.isFinite(+x) && +x >= 0 ? Math.floor(+x) : 0)
    const variants = {}
    if (v.variants && typeof v.variants === 'object' && !Array.isArray(v.variants)) {
      for (const k of Object.keys(VARIANTS)) if (n(v.variants[k]) > 0) variants[k] = n(v.variants[k])
    }
    const milestones = Array.isArray(v.milestones)
      ? v.milestones.filter((id) => typeof id === 'string' && TAKEDOWN_MILESTONES.some((m) => m.id === id))
      : []
    life = {
      ...life,
      total: n(v.total),
      best: n(v.best),
      beaten: Object.fromEntries(Object.entries(v.beaten ?? {}).slice(0, 12).map(([k, x]) => [k, n(x)])),
      variants,
      milestones: [...new Set(milestones)],
    }
  } catch {}
  const save = () => { try { storage.setItem(KEY, JSON.stringify(life)) } catch {} }
  let held = 0, count = 0, streak = 0, since = Infinity

  return {
    wrecked({ kind = 'patrol', byPlayer = false, stars = 0, times = 1, technique = null, variant = null, wallHit = false, trafficHit = false, roadblock = false, dropped = false, heavyImpact = false } = {}) {
      if (!byPlayer) return []
      streak = since <= STREAK ? streak + 1 : 1
      since = 0
      const resolved = classifyTakedown({ kind, technique, variant, wallHit, trafficHit, roadblock, dropped, heavyImpact })
      const spec = resolved ? VARIANTS[resolved] : null
      const bounty = Math.round(bountyFor(kind, stars, streak, resolved) * times)
      held += bounty
      count++
      life.total++
      if (resolved) life.variants[resolved] = (life.variants[resolved] ?? 0) + 1
      const news = [{
        type: 'takedown',
        kind,
        bounty,
        held,
        count,
        streak,
        big: kind === 'rhino' || kind === 'military' || resolved === 'rhino-topple',
        variant: resolved,
        variantName: spec?.name ?? null,
        callout: spec?.callout ?? null,
        cashMult: spec?.cashMult ?? 1,
        hustleMult: spec?.hustleMult ?? 1,
        repMult: spec?.repMult ?? 1,
      }]
      for (const m of TAKEDOWN_MILESTONES) {
        if (life.milestones.includes(m.id)) continue
        const have = m.variant ? (life.variants[m.variant] ?? 0) : life.total
        if (have >= m.at) {
          life.milestones.push(m.id)
          news.push({ type: 'takedown-milestone', id: m.id, title: m.title, variant: m.variant, cash: m.cash, rep: m.rep })
        }
      }
      save()
      return news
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
    get state() {
      return {
        held,
        count,
        streak: since <= STREAK ? streak : 0,
        total: life.total,
        best: life.best,
        beaten: { ...life.beaten },
        variants: { ...life.variants },
        milestones: life.milestones.slice(),
      }
    },
  }
}
