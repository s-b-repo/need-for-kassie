// The four cars that are won, never bought: vehicles 13 to 16 (cars3d.js styles spinner, royale, attack
// and brute; model.js gives them their names and how they drive). Each is won once, by one feat, and kept
// for good: a save that later loses the feat (a zone best reset, say) keeps the car. Pure logic.
//
//   const rewards = createRewards(localStorage)
//   rewards.check(state)    ->  news[]: { type: 'reward', id, vehicle, name, how } for each car won just now
//   rewards.owned(vehicle)  ->  true once won (and for any vehicle that is not a reward: the shop sells those)
//   rewards.status(state)   ->  [{ id, vehicle, name, how, have, want, won }] for the garage
//   rewards.label(vehicle, state)  ->  'Won by: …' (with the count so far while it is still locked), or null
//   rewards.won             the vehicles won, in order
//
// state, gathered by the host from the modules that keep it (any field may be missing; it counts as none):
//   progress    chapters finished (career.js count, key need-for-kassie:career:2); the saga is done at
//               saga.js chapters.length
//   reputation  reputation.js street.level (0..5)
//   zones       zones.js zones.bests: { id: { score, stars } }
//   zoneCount   how many zones there are (zones.js zones.list.length)
//   takedowns   takedowns.js takedowns.state.total (all time)
//
// The garage shows a reward car with its 'Won by' line and no price; one not yet won is locked, never sold.
import { chapters } from './saga.js'

export const KEY = 'need-for-kassie:rewards:1'

const count = (n) => (Number.isFinite(n) && n > 0 ? Math.floor(n) : 0)
const threeStars = (zones) => Object.values(zones && typeof zones === 'object' ? zones : {}).filter((b) => b?.stars >= 3).length

export const REWARDS = [
  {
    id: 'spinner', vehicle: 13, name: 'Shisa Spinner', body: 'Spinner',
    how: 'Become a street legend (street name level 5)',
    need: (s) => [Math.min(5, count(s.reputation)), 5],
  },
  {
    id: 'royale', vehicle: 14, name: 'Inkosi Royale', body: 'Luxury saloon',
    how: 'Finish the story',
    need: (s) => [Math.min(chapters.length, count(s.progress)), chapters.length],
  },
  {
    id: 'attack', vehicle: 15, name: 'Phezulu TA', body: 'Time-attack coupé',
    how: 'Three stars on every drift and flat-out strip',
    // Until the host says how many zones there are, nothing can be all of them.
    need: (s) => {
      const want = count(s.zoneCount)
      return want ? [Math.min(want, threeStars(s.zones)), want] : [0, 1]
    },
  },
  {
    id: 'brute', vehicle: 16, name: 'Inyathi Armour', body: 'Armoured bakkie',
    how: 'Take down 50 units',
    need: (s) => [Math.min(50, count(s.takedowns)), 50],
  },
]
export const rewardVehicles = REWARDS.map((r) => r.vehicle)
const byVehicle = new Map(REWARDS.map((r) => [r.vehicle, r]))

function memory() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

export function createRewards(storage = memory()) {
  let won = []
  // What the save holds now. The garage and the open world each keep one of these, so a car won in one
  // must never be lost by the other saving an older list: every read merges the save in first.
  const load = () => {
    try {
      const saved = JSON.parse(storage.getItem(KEY) ?? '[]')
      if (Array.isArray(saved)) for (const v of saved) if (byVehicle.has(v) && !won.includes(v)) won.push(v)
    } catch {}
  }
  load()
  const save = () => { try { storage.setItem(KEY, JSON.stringify(won)) } catch {} }
  const met = (r, state) => {
    const [have, want] = r.need(state ?? {})
    return have >= want
  }

  return {
    get won() { load(); return [...won] },
    owned: (vehicle) => { if (!byVehicle.has(vehicle)) return true; load(); return won.includes(vehicle) },
    check(state = {}) {
      load()
      const news = []
      for (const r of REWARDS)
        if (!won.includes(r.vehicle) && met(r, state)) {
          won.push(r.vehicle)
          news.push({ type: 'reward', id: r.id, vehicle: r.vehicle, name: r.name, how: r.how })
        }
      if (news.length) save()
      return news
    },
    status: (state = {}) => (load(), REWARDS).map((r) => {
      const [have, want] = r.need(state)
      return { id: r.id, vehicle: r.vehicle, name: r.name, how: r.how, have, want, won: won.includes(r.vehicle) }
    }),
    label(vehicle, state) {
      const r = byVehicle.get(vehicle)
      if (!r) return null
      load()
      if (won.includes(vehicle) || !state) return `Won by: ${r.how}`
      const [have, want] = r.need(state)
      return `Won by: ${r.how} (${have}/${want})`
    },
  }
}
