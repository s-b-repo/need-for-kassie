// Crime networks: the underworld the crews belong to. Five invented networks, each with a trade, the
// areas it works, its fronts, and links to the others: who supplies whom, who protects whom, who is
// at war with whom. Everything is invented: no real gang, person or business. Fronts are points on
// the street in the areas a network works, never a mapped business, and are named by suburb only.
// `spots` are the fronts' [lat, lon]: each on the kerb of a local street outside any building, chosen once
// against the map pack (tests/networks.test.mjs checks they still are, and that runs from them route).
//
// The player's standing with each network (-100 marked .. 100 trusted) follows what the player does:
// runs for a network and crew jobs raise it; hitting its runners, tipping off KSS about its fronts and
// wrecking its cars lower it, and the network's rivals like that. A network's strength (influence)
// falls when it is hurt and recovers over minutes; the suburbs it holds (turf) follow its strength, so
// a network hurt enough loses ground to a rival. Hurting a network also hurts the ones it supplies.
// In the turf of a network that has marked the car, lookouts watch the street; one that clocks the
// car calls its people, and a while later the host sends a car after the player (roam.js hunters).
//
// Where networks work is a game choice, spread from the workshops and yards to the offices of Sandton
// and Pretoria, so no one kind of place carries it. Pure logic.
//
//   const nets = createNetworks({ places, world, storage })
//       places: [{ name, x, z }] map places (suburbs, towns); world(lat, lon) -> [x, z] (geo.js)
//   nets.list                [{ id, name, trade, colour, about, boss, standing, title, influence, turf, fronts }]
//   nets.links               [[from, to, 'supplies' | 'protects' | 'rivals']]
//   nets.holdings            [{ name, x, z, network }] every place a network holds now, for the map
//   nets.turfAt(x, z)        { network, suburb, hostile } or null
//   nets.drops(frontId, all) the drops a run from that front may go to, best first: [{ f, d }]; raided fronts
//                            are left out unless `all`
//   nets.frame(dt, { x, z, speed, night }, random)  ->  news[]
//   nets.note(kind, { network })  ->  news[]   kind: 'job', 'cargo', 'runner-hit', 'crossed', 'raid', 'light', 'squad-wrecked'
//   nets.offers(x, z, near)  work on offer (a run's `drops` are the fallbacks after `to`), picked up within `near` m (default 15 km); a run's drop is a front
//                            of its own or of a network it supplies, or else a buyer in a suburb, and can be
//                            routed from the pick-up (routable): [{ id, kind: 'run' | 'hit', network, against, name, text, from, to, d, pay, heat, vehicle }]
//   nets.tip(frontId, random)  ->  { cash, traced, news } | null   KSS's tip line raids a known front
//   nets.fronts, nets.standing(id), nets.title(id), nets.reset()
//
// News: { type: 'turf', network, suburb, hostile }   entering a network's ground (network null: nobody's)
//       { type: 'lookout', network, suburb }          a lookout has clocked the car
//       { type: 'squad', network, level }             its people are coming (host: hunters.raise(level))
//       { type: 'front-found', front }                driven past one of its fronts: now on the map
//       { type: 'title', network, title, up }         the player's standing with it changed band
//       { type: 'turf-won' | 'turf-lost', network, suburb, from | to }
//       { type: 'traced', network }                   it worked out who tipped off KSS

const { hypot, exp, min, max, floor, round, abs } = Math
const clamp = (v, a, b) => min(b, max(a, v))
const KEY = 'need-for-kassie:networks:1'

// Anchors: [lat, lon] of the areas a network works from (industrial areas, a CBD, office districts); its
// turf spreads from them. Spots: where its fronts stand, one for each anchor.
export const NETWORKS = [
  {
    id: 'ghost', name: 'Ghost Plates', trade: 'Car theft', colour: '#6fd3ff', crew: 'syndicate', boss: 'the Foreman', vehicle: 2,
    about: 'Cars taken to order, re-plated in back-street workshops and driven north in convoys. They pay in cash and in cars.',
    fronts: ['chop shop', 'plate workshop', 'holding yard', 'spray booth'],
    anchors: [[-26.226, 28.033], [-26.03, 27.955], [-25.745, 28.13], [-26.25, 28.17]],
    spots: [[-26.23375, 28.03111], [-26.031, 27.95176], [-25.74248, 28.12478], [-26.2522, 28.16751]],
    run: 'Ghost Plates need a car moved from the {from} to the {to}. The plates are fresh, but the tracking unit is still live and a Kestrel has the description.',
  },
  {
    id: 'ledger', name: 'The Ledger', trade: 'Hired guns', colour: '#ff6464', crew: 'inkabi', boss: 'the Accountant', vehicle: 1,
    about: 'Izinkabi for hire, booked through an accountant nobody has met. The money is counted in offices in the north.',
    fronts: ['booking office', 'counting room', 'safe house'],
    anchors: [[-26.107, 28.056], [-26.06, 28.012], [-25.772, 28.236]],
    spots: [[-26.10731, 28.05132], [-26.06384, 28.01126], [-25.77388, 28.23329]],
    run: 'The Ledger wants an envelope carried from the {from} to the {to}. Do not open it. Do not be followed.',
  },
  {
    id: 'copper', name: 'Copper Kings', trade: 'Cable theft and scrap', colour: '#f0913c', boss: 'Chrome', vehicle: 3,
    about: "Chrome's crews. Cable cut at night, burnt clean and sold by the kilogram through yards that ask no questions.",
    fronts: ['scrap yard', 'burning ground', 'weighbridge'],
    anchors: [[-26.31, 28.13], [-26.215, 28.11], [-26.245, 27.915], [-26.205, 28.165]],
    spots: [[-26.30391, 28.12661], [-26.22, 28.11493], [-26.24889, 27.91981], [-26.20352, 28.17082]],
    run: 'A boot-load of stripped cable from the {from} to the {to}. The scale there pays by the kilogram and asks nothing.',
  },
  {
    id: 'line', name: 'The Long Line', trade: 'Smuggling', colour: '#b6e05a', boss: 'the Dispatcher', vehicle: 3,
    about: 'Untaxed cigarettes and fuel up and down the N1, and taken cars the other way. Trucks, depots and drivers who keep the logbook clean.',
    fronts: ['truck depot', 'fuel tank yard', 'warehouse'],
    anchors: [[-25.99, 28.13], [-25.625, 28.09], [-26.13, 28.215]],
    spots: [[-25.98689, 28.12863], [-25.627, 28.09633], [-26.13158, 28.2216]],
    run: 'Cartons with no tax stamps, from the {from} to the {to}. A KSS patrol has been sniffing round the depot. The Long Line pays on delivery and counts the boxes.',
  },
  {
    id: 'silk', name: 'Silk Purse', trade: 'Fencing and laundering', colour: '#c88cff', boss: 'the Notary', vehicle: 0,
    about: 'Buys what the others take and washes what they earn: pawn counters at the front, invented companies at the back, a desk in Sandton at the top.',
    fronts: ['fence counter', 'storeroom', 'shell company office'],
    anchors: [[-26.204, 28.045], [-26.146, 28.041], [-25.746, 28.188]],
    spots: [[-26.20385, 28.05194], [-26.14231, 28.03808], [-25.74695, 28.1824]],
    run: 'Pawned goods and a folder of invented invoices, from the {from} to the {to}. Silk Purse does not like a scratch on either.',
  },
]
export const LINKS = [
  ['ghost', 'silk', 'supplies'],
  ['ghost', 'line', 'supplies'],
  ['copper', 'silk', 'supplies'],
  ['line', 'silk', 'supplies'],
  ['ledger', 'silk', 'protects'],
  ['ledger', 'copper', 'protects'],
  ['ghost', 'copper', 'rivals'],
  ['line', 'ledger', 'rivals'],
]
export const TITLES = [[-60, 'Marked'], [-20, 'Unwelcome'], [20, 'Unknown'], [60, 'Useful'], [Infinity, 'Trusted']]
export const titleOf = (s) => TITLES.find(([top]) => s < top)[1]
export const HOSTILE = -20
export const REACH = 3200 // m: how far a network's hold reaches from an anchor
export const HOLD = 0.35 // a suburb is a network's turf when its presence times strength reaches this
export const LOOKOUT = 1 / 45 // per second, in the turf of a network that has marked the car
// A leg is routed only inside a box of at most 144 tiles of TILE m (navigation.js planLeg; roam.js TILE).
export const TILE = 500
export const DROP = 9000 // m: the furthest front a run delivers to; beyond it, a buyer in a suburb
export const routable = (a, b) =>
  (floor(max(a.x, b.x) / TILE) - floor(min(a.x, b.x) / TILE) + 3) * (floor(max(-a.z, -b.z) / TILE) - floor(min(-a.z, -b.z) / TILE) + 3) <= 144
const EFFECT = {
  job: { standing: 6, rival: -3 },
  cargo: { standing: 8, influence: 0.05, rival: -4 },
  'runner-hit': { standing: -15, influence: -0.12, rival: 5, supplied: -0.04 },
  crossed: { standing: -10, influence: -0.08, rival: 3 },
  // A KSS raid that somebody drove to their door, and a blue light that went on in front of it for no reason.
  raid: { standing: -8, influence: -0.1, rival: 3, supplied: -0.03 },
  light: { standing: -3 },
  'squad-wrecked': { standing: -5, influence: -0.03 },
  // The other two kinds of work, a favour done or not done, and a debt brought in (networkLife.js).
  tail: { standing: 6, rival: -2 },
  watch: { standing: 5, rival: -2 },
  favour: { standing: 8 },
  refused: { standing: -4 },
  debt: { standing: 5 },
  'turf-tag': { standing: 3, rival: -1 },
}
const byId = Object.fromEntries(NETWORKS.map((n) => [n.id, n]))
export const rivalsOf = (id) => LINKS.filter((l) => l[2] === 'rivals' && (l[0] === id || l[1] === id)).map((l) => (l[0] === id ? l[1] : l[0]))
export const suppliedBy = (id) => LINKS.filter((l) => l[2] === 'supplies' && l[0] === id).map((l) => l[1])

// What standing is good for: the second mark on the bar is worth more than the first. every: seconds of play between uses.
export const USEFUL = 20, TRUSTED = 60
export const PERKS = {
  ghost: { name: 'Free plates', use: 'Fetch the plates', every: [1200, 600], text: ['A set of cloned plates every twenty minutes', 'A set of cloned plates every ten minutes'] },
  ledger: { name: 'An escort', use: 'Call the escort', every: [7200, 3600], seconds: 90, text: ['A car behind you for 90 seconds, once in two hours. Whoever follows you has to get past it', 'The same car, once an hour'] },
  copper: { name: 'Lights out', use: 'Put the lights out', every: [null, 1200], seconds: 120, text: ['10% more for cable', '20% more for cable, and the street lights round you out for two minutes, every twenty'] },
  line: { name: 'The open road', text: ['No tolls', 'No tolls, and cigarettes at cost at any depot'] },
  silk: { name: 'A better counter', text: ['8% more at every fence, and the wash a point cheaper', '15% more at every fence, and the wash two points cheaper'] },
}
export const levelOf = (s) => (s >= TRUSTED ? 2 : s >= USEFUL ? 1 : 0)
// One pair of rivals is at it each week: Best-of-5 Tug-of-War, Monday War Spoils Payout, and 48h Turf Tribute.
export const WARS = LINKS.filter((l) => l[2] === 'rivals').map(([a, b]) => [a, b])
export const SPOILS = 2
export const WAR_TARGET = 5
export const WAR_SPOILS_BASE = 25000
export const WAR_TRIBUTE_HOURS = 48
export const WAR_TRIBUTE_TRADE_BONUS = 0.15
export const SITDOWN = Object.freeze({ threshold: HOSTILE, baseCost: 15000, perPoint: 450, targetStanding: -15 })
export const weekOf = (day) => floor((day + 3) / 7) // days since 1970, a Thursday
export const warOf = (week) => WARS[floor(hash(week, 77) * WARS.length)]

function memory() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}
function hash(a, b) {
  let h = Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(b + 0x632be5ab, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 13), 0x27d4eb2f)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}

export function createNetworks({ places = [], world = null, storage = memory() } = {}) {
  let saved = {}
  try { saved = JSON.parse(storage.getItem(KEY) ?? '{}') ?? {} } catch {}
  const standing = Object.fromEntries(NETWORKS.map((n) => [n.id, clamp(saved.standing?.[n.id] ?? 0, -100, 100)]))
  const influence = Object.fromEntries(NETWORKS.map((n) => [n.id, clamp(saved.influence?.[n.id] ?? 1, 0.2, 1.6)]))
  const known = new Set(saved.known ?? [])
  const raided = new Map(Object.entries(saved.raided ?? {}))
  const used = Object.fromEntries(Object.entries(saved.used && typeof saved.used === 'object' ? saved.used : {}).filter(([k, v]) => Object.hasOwn(byId, k) && Number.isFinite(v) && v >= 0))
  function cleanWar(raw) {
    if (!Number.isInteger(raw?.week)) return { week: null, side: null, score: null, winner: null }
    const pair = warOf(raw.week), [a, b] = pair
    const side = pair.includes(raw.side) ? raw.side : null
    const rawScore = raw.score && typeof raw.score === 'object' && !Array.isArray(raw.score) ? raw.score : null
    const sa = Number.isInteger(rawScore?.[a]) ? clamp(rawScore[a], 0, WAR_TARGET) : side === a ? 1 : 0
    const sb = Number.isInteger(rawScore?.[b]) ? clamp(rawScore[b], 0, WAR_TARGET) : side === b ? 1 : 0
    const winner = pair.includes(raw.winner) ? raw.winner : sa >= WAR_TARGET ? a : sb >= WAR_TARGET ? b : null
    return { week: raw.week, side, score: { [a]: sa, [b]: sb }, winner }
  }
  function cleanTribute(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw) || !Object.hasOwn(byId, raw.network)) return null
    const until = Number.isFinite(raw.until) && raw.until > 0 ? raw.until : 0
    const suburbs = Array.isArray(raw.suburbs) ? raw.suburbs.filter((s) => typeof s === 'string').slice(0, 80) : []
    return { network: raw.network, until, suburbs, tradeBonus: WAR_TRIBUTE_TRADE_BONUS, safePassage: true }
  }
  let war = cleanWar(saved.war)
  let tribute = cleanTribute(saved.tribute)
  const warLeader = (w = war) => {
    if (w.week === null) return null
    if (w.winner) return w.winner
    const [a, b] = warOf(w.week)
    const sa = w.score?.[a] ?? 0, sb = w.score?.[b] ?? 0
    if (sa > sb) return a
    if (sb > sa) return b
    return w.side
  }
  const save = () => {
    try { storage.setItem(KEY, JSON.stringify({ used, war, tribute, standing, influence: Object.fromEntries(Object.entries(influence).map(([k, v]) => [k, round(v * 1000) / 1000])), known: [...known], raided: Object.fromEntries(raided) })) } catch {}
  }

  // Anchors and fronts in world metres.
  const anchors = NETWORKS.map((n) => (world ? n.anchors.map(([lat, lon]) => world(lat, lon)) : []))
  const nearestPlace = (x, z) => {
    let best = null, bd = Infinity
    for (const p of places) { const d = hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p } }
    return best
  }
  const fronts = []
  if (world) NETWORKS.forEach((n) => n.spots.forEach(([lat, lon], k) => {
    const [x, z] = world(lat, lon), kind = n.fronts[k % n.fronts.length]
    const where = nearestPlace(x, z)?.name ?? 'Gauteng'
    fronts.push({ id: `${n.id}-${k}`, network: n.id, kind, suburb: where, label: `${kind} in ${where}`, x, z })
  }))

  // Presence of each network in each place, then who holds it at the present strengths.
  const presence = places.map((p) => NETWORKS.map((n, ni) => {
    let s = 0
    for (const [ax, az] of anchors[ni]) s += exp(-((hypot(p.x - ax, p.z - az) / REACH) ** 2))
    return min(1.4, s) * (0.85 + 0.3 * hash(floor(p.x), floor(p.z) + ni))
  }))
  const holders = () => {
    const held = places.map((p, i) => {
      let best = null, top = HOLD
      NETWORKS.forEach((n, ni) => { const v = presence[i][ni] * influence[n.id]; if (v >= top) { top = v; best = n.id } })
      return best
    })
    const lead = warLeader()
    if (lead) {
      const other = warOf(war.week).find((id) => id !== lead), ni = NETWORKS.findIndex((n) => n.id === lead)
      held.map((id, i) => ({ id, i })).filter((o) => o.id !== lead).sort((a, b) => (b.id === other) - (a.id === other) || presence[b.i][ni] - presence[a.i][ni]).slice(0, SPOILS).forEach((o) => { held[o.i] = lead })
    }
    return held
  }
  let turf = holders()

  let here, watch = null, cooldown = 0, clock = 0, settle = 0
  const titleNow = (id) => titleOf(standing[id])

  // Strength changed: some places may change hands.
  function shift(news) {
    const next = holders()
    places.forEach((p, i) => {
      if (next[i] === turf[i]) return
      if (turf[i]) news.push({ type: 'turf-lost', network: turf[i], suburb: p.name, to: next[i] })
      if (next[i]) news.push({ type: 'turf-won', network: next[i], suburb: p.name, from: turf[i] })
    })
    turf = next
  }
  function adjust(id, ds, di, news) {
    if (!byId[id]) return
    const before = titleNow(id)
    if (ds) standing[id] = clamp(standing[id] + ds, -100, 100)
    if (di) influence[id] = clamp(influence[id] + di, 0.2, 1.6)
    const after = titleNow(id)
    if (after !== before) news.push({ type: 'title', network: id, title: after, up: TITLES.findIndex((t) => t[1] === after) > TITLES.findIndex((t) => t[1] === before) })
  }
  function tributeActive(nowHours = 0) {
    if (!tribute) return null
    if (Number.isFinite(nowHours) && nowHours > 0 && tribute.until > 0 && nowHours >= tribute.until) { tribute = null; save(); return null }
    return { ...tribute, suburbs: tribute.suburbs.slice() }
  }
  function turfAt(x, z, nowHours = 0) {
    let best = -1, bd = 2500
    places.forEach((p, i) => { const d = hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = i } })
    if (best < 0 || !turf[best]) return null
    const trib = tributeActive(nowHours)
    const safePassage = !!trib && (trib.network === turf[best] || trib.suburbs.includes(places[best].name))
    return { network: turf[best], suburb: places[best].name, hostile: safePassage ? false : standing[turf[best]] <= HOSTILE, safePassage }
  }
  // Where a run ends when no front is in reach: a buyer in a suburb about 3 km from the pick-up (three
  // suburbs, in case the street graph cannot reach the first).
  const buyers = (from) => places
    .map((p) => ({ p, d: hypot(p.x - from.x, p.z - from.z) }))
    .filter((o) => o.d >= 2000 && o.d <= 4500 && routable(from, o.p))
    .sort((a, b) => abs(a.d - 3000) - abs(b.d - 3000))
    .slice(0, 3)
    .map(({ p, d }) => ({ d, f: { id: 'buyer:' + p.name, network: null, kind: 'buyer', suburb: p.name, label: `buyer in ${p.name}`, x: p.x, z: p.z } }))
  // A run from a front goes to the furthest front in reach of its own network or of one it supplies; with
  // none, to a buyer. The host routes the drop and moves on to the next one when it cannot.
  const drops = (from) => [
    ...fronts
      .filter((f) => f !== from && (f.network === from.network || suppliedBy(from.network).includes(f.network)))
      .map((f) => ({ f, d: hypot(f.x - from.x, f.z - from.z) }))
      .filter((o) => o.d > 1500 && o.d <= DROP && routable(from, o.f))
      .sort((a, b) => b.d - a.d),
    ...buyers(from),
  ]
  const usable = (f) => !(Number(raided.get(f.id) ?? 0) > Date.now())

  const api = {
    links: LINKS,
    fronts,
    get holdings() { return places.flatMap((p, i) => (turf[i] ? [{ name: p.name, x: p.x, z: p.z, network: turf[i] }] : [])) },
    get list() {
      return NETWORKS.map((n) => ({
        id: n.id, name: n.name, trade: n.trade, colour: n.colour, about: n.about, boss: n.boss,
        standing: standing[n.id], title: titleNow(n.id), influence: influence[n.id],
        turf: places.filter((_, i) => turf[i] === n.id).map((p) => p.name),
        fronts: fronts.filter((f) => f.network === n.id).map((f) => ({ ...f, known: known.has(f.id), raided: !usable(f) })),
      }))
    },
    standing: (id) => standing[id] ?? 0,
    title: (id) => titleNow(id),
    known: (id) => known.has(id),
    turfAt,
    // A perk: seconds of play until it can be used again (null: nothing to press at this standing), and using it.
    level: (id) => levelOf(standing[id] ?? 0),
    perkLeft(id, played) {
      const every = PERKS[id]?.every?.[levelOf(standing[id] ?? 0) - 1]
      return every ? max(0, used[id] === undefined ? 0 : used[id] + every - played) : null
    },
    usePerk(id, played) {
      if (api.perkLeft(id, played) !== 0) return false
      used[id] = played
      save()
      return true
    },
    // The war of the week: Best-of-5 Tug-of-War { week, pair, side, score, leader, winner, target }.
    get war() {
      const pair = war.week === null ? null : warOf(war.week)
      return { week: war.week, pair, side: war.side, score: war.score ? { ...war.score } : null, leader: warLeader(), winner: war.winner, target: WAR_TARGET }
    },
    get tribute() { return tribute ? { ...tribute, suburbs: tribute.suburbs.slice() } : null },
    tributeActive,
    tradeBonus(x, z, nowHours = 0) {
      const trib = tributeActive(nowHours)
      if (!trib) return 0
      const at = turfAt(x, z, nowHours)
      return at && (at.network === trib.network || trib.suburbs.includes(at.suburb)) ? trib.tradeBonus : 0
    },
    week(n, { nowHours = null } = {}) {
      if (!Number.isInteger(n) || n === war.week) return []
      const news = [{ type: 'war', pair: warOf(n) }]
      if (war.week !== null) {
        const champ = warLeader(war)
        if (champ && war.side === champ) {
          const pts = war.score?.[champ] ?? 1
          const payout = WAR_SPOILS_BASE + pts * 5000
          const captured = places.filter((_, i) => turf[i] === champ).map((p) => p.name)
          const until = Number.isFinite(nowHours) && nowHours > 0 ? nowHours + WAR_TRIBUTE_HOURS : WAR_TRIBUTE_HOURS
          tribute = { network: champ, until, suburbs: captured, tradeBonus: WAR_TRIBUTE_TRADE_BONUS, safePassage: true }
          news.push({ type: 'war-spoils', week: war.week, winner: champ, payout, score: war.score ? { ...war.score } : null, tributeHours: WAR_TRIBUTE_HOURS, tradeBonus: WAR_TRIBUTE_TRADE_BONUS, suburbs: captured })
        }
      }
      const [a, b] = warOf(n)
      war = { week: n, side: null, score: { [a]: 0, [b]: 0 }, winner: null }
      shift(news)
      save()
      return news
    },
    help(id) {
      if (war.week === null || !warOf(war.week).includes(id)) return []
      if (war.side && war.side !== id) return []
      const [a, b] = warOf(war.week)
      war.score ??= { [a]: 0, [b]: 0 }
      const first = !war.side
      if (!first && war.winner) return []
      war.side = id
      war.score[id] = min(WAR_TARGET, (war.score[id] ?? 0) + 1)
      if (war.score[id] >= WAR_TARGET) war.winner = id
      const news = [first
        ? { type: 'war-side', network: id, score: { ...war.score }, leader: warLeader(), won: war.winner === id }
        : { type: 'war-point', network: id, reason: 'job', score: { ...war.score }, leader: warLeader(), won: war.winner === id }]
      shift(news)
      save()
      return news
    },
    pushWar(id, points = 1, { reason = 'flashpoint' } = {}) {
      if (war.week === null || war.winner || !warOf(war.week).includes(id)) return []
      const [a, b] = warOf(war.week)
      war.score ??= { [a]: 0, [b]: 0 }
      const add = max(1, floor(Number(points) || 1))
      if (!war.side && reason !== 'rival') war.side = id
      war.score[id] = min(WAR_TARGET, (war.score[id] ?? 0) + add)
      if (war.score[id] >= WAR_TARGET) war.winner = id
      const news = [{ type: 'war-point', network: id, reason, score: { ...war.score }, leader: warLeader(), won: war.winner === id }]
      shift(news)
      save()
      return news
    },
    sitDownCost(id) {
      if (!byId[id] || standing[id] > SITDOWN.threshold) return null
      return round((SITDOWN.baseCost + abs(standing[id] - SITDOWN.threshold) * SITDOWN.perPoint) / 500) * 500
    },
    sitDown(id, { mode = 'cash', spend = null, cargoDelivered = false } = {}) {
      if (!byId[id]) return { ok: false, reason: 'unknown' }
      if (standing[id] > SITDOWN.threshold) return { ok: false, reason: 'not-hostile' }
      const cost = api.sitDownCost(id)
      if (mode === 'cash') {
        if (typeof spend !== 'function' || spend(cost, 'Sit-Down Tribute • ' + byId[id].name) !== true) {
          return { ok: false, reason: 'insufficient-funds', cost }
        }
      } else if (mode === 'cargo') {
        if (!cargoDelivered) return { ok: false, reason: 'cargo-not-delivered' }
      } else {
        return { ok: false, reason: 'invalid-mode' }
      }
      const news = []
      const delta = SITDOWN.targetStanding - standing[id]
      adjust(id, delta, 0, news)
      if (watch?.network === id) watch = null
      news.push({ type: 'sit-down', network: id, mode, standing: standing[id] })
      save()
      return { ok: true, network: id, mode, cost: mode === 'cash' ? cost : 0, standing: standing[id], title: titleNow(id), news }
    },
    drops: (id, all = false) => { const f = fronts.find((q) => q.id === id); return f ? drops(f).filter((o) => all || usable(o.f)) : [] },
    frame(dt, car, random = Math.random) {
      const news = []
      clock += dt
      const at = turfAt(car.x, car.z), id = at?.network ?? null
      if (id !== here) {
        here = id
        news.push({ type: 'turf', network: id, suburb: at?.suburb ?? null, hostile: !!at?.hostile })
      }
      // Strength comes back over about ten minutes; who holds what is looked at every few seconds.
      let moved = false
      for (const n of NETWORKS) {
        const v = influence[n.id], next = v + (1 - v) * min(1, dt / 600)
        if (abs(next - v) > 1e-6) { influence[n.id] = next; moved = true }
      }
      if (moved && (settle -= dt) <= 0) { settle = 5; shift(news) }
      // Driving slowly past a front shows it for good.
      for (const f of fronts)
        if (!known.has(f.id) && hypot(f.x - car.x, f.z - car.z) < 70) { known.add(f.id); news.push({ type: 'front-found', front: f }); save() }
      // Lookouts in hostile turf; the people they call come later, if the car is still on their ground.
      if (watch) {
        if ((watch.t -= dt) <= 0) {
          if (here === watch.network) news.push({ type: 'squad', network: watch.network, level: titleNow(watch.network) === 'Marked' ? 3 : 2 })
          watch = null
          cooldown = 150
        }
      } else if (cooldown > 0) cooldown -= dt
      else if (at?.hostile) {
        const rate = LOOKOUT * (0.5 - standing[id] / 100) * ((car.speed ?? 0) < 8 ? 1.8 : 1) * (1 + 0.5 * (car.night ?? 0))
        if (random() < rate * dt) {
          watch = { network: id, t: 12 + random() * 12 }
          news.push({ type: 'lookout', network: id, suburb: at.suburb })
        }
      }
      return news
    },
    note(kind, { network } = {}) {
      const e = EFFECT[kind], news = []
      if (!e || !byId[network]) return news
      adjust(network, e.standing ?? 0, e.influence ?? 0, news)
      if (e.rival) for (const r of rivalsOf(network)) adjust(r, e.rival, 0, news)
      if (e.supplied) for (const s of suppliedBy(network)) adjust(s, 0, e.supplied, news)
      if (e.influence) shift(news)
      save()
      return news
    },
    offers(x, z, near = 15000) {
      const out = []
      for (const n of NETWORKS) {
        if (standing[n.id] <= HOSTILE) continue
        // A run: from the network's nearest front to one of its own or of a network it supplies.
        const own = fronts.filter((f) => f.network === n.id && usable(f))
        if (!own.length) continue
        const from = own.reduce((a, b) => (hypot(a.x - x, a.z - z) <= hypot(b.x - x, b.z - z) ? a : b))
        if (hypot(from.x - x, from.z - z) > near) continue
        const to = drops(from).find((o) => usable(o.f))
        if (!to) continue
        const km = to.d / 1000, trust = 1 + max(0, standing[n.id]) / 200
        out.push({
          id: `run:${n.id}:${to.f.id}`, kind: 'run', network: n.id, name: `${n.name} run`, from, to: to.f, d: to.d,
          drops: drops(from).filter((o) => o.f !== to.f && usable(o.f)).map((o) => o.f),
          text: n.run.replace('{from}', from.label).replace('{to}', to.f.label),
          pay: round(((900 + 420 * min(km, 25)) * trust) / 10) * 10, heat: { ghost: 1, line: 1 }[n.id] ?? 0,
        })
      }
      // A hit: a network the player is in with wants a rival's runner off the road.
      for (const n of NETWORKS) {
        if (standing[n.id] < 10) continue
        for (const r of rivalsOf(n.id)) {
          out.push({
            id: `hit:${n.id}:${r}`, kind: 'hit', network: n.id, against: r, name: `${byId[r].name} runner`,
            text: `${n.name} want a ${byId[r].name} runner off the road. It is in the car ahead. Ram it to a standstill.`,
            pay: round((3800 + 30 * standing[n.id]) / 10) * 10, vehicle: byId[r].vehicle,
          })
        }
      }
      return out
    },
    tip(frontId, random = Math.random) {
      const f = fronts.find((q) => q.id === frontId)
      if (!f || !known.has(f.id) || !usable(f)) return null
      const news = [], trusted = standing[f.network] >= 20
      raided.set(f.id, Date.now() + 15 * 60 * 1000)
      adjust(f.network, 0, -0.25, news)
      for (const s of suppliedBy(f.network)) adjust(s, 0, -0.06, news)
      for (const r of rivalsOf(f.network)) adjust(r, 4, 0, news)
      shift(news)
      // Those who trusted the player are quicker to work out who talked.
      const traced = random() < (trusted ? 0.6 : 0.3)
      if (traced) { adjust(f.network, -35, 0, news); news.push({ type: 'traced', network: f.network }) }
      save()
      return { cash: round((1500 + 2500 * influence[f.network]) / 50) * 50, traced, news }
    },
    // A raid by the KSS itself: the front is shut for a while, and everybody knows now where it was.
    raid(frontId, minutes = 15) {
      const f = fronts.find((q) => q.id === frontId)
      if (!f) return false
      raided.set(f.id, Date.now() + minutes * 60 * 1000)
      known.add(f.id)
      save()
      return true
    },
    reset() {
      for (const n of NETWORKS) { standing[n.id] = 0; influence[n.id] = 1 }
      for (const k of Object.keys(used)) delete used[k]
      const pair = war.week === null ? null : warOf(war.week)
      war = { week: war.week, side: null, score: pair ? { [pair[0]]: 0, [pair[1]]: 0 } : null, winner: null }
      tribute = null
      known.clear(); raided.clear(); turf = holders(); save()
    },
  }
  return api
}