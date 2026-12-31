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

// Four prestige factory-edition unlock rewards earned across Taxi, Drag, Ladder & KSS Task Force.
export const PRESTIGE_REWARDS = [
  {
    id: 'taxi-legend', vehicle: 0, name: 'Vaya 16 Gold Edition', edition: 'Taxi Line Legend',
    how: 'Reach Taxi Line Legend (2 000 passengers carried)',
    perk: '+10% taxi fares & gold trim',
    need: (s) => [Math.min(5, count(s.taxiStep)), 5],
  },
  {
    id: 'drag-king', vehicle: 11, name: 'Bhubesi SS Strip King', edition: 'Drag Strip King',
    how: 'Win the Drag Strip Championship',
    perk: 'Faster nitrous spool & strip crown',
    need: (s) => [Math.min(1, count(s.dragKing)), 1],
  },
  {
    id: 'ladder-one', vehicle: 12, name: 'Ingwe X1 Apex Edition', edition: 'Street Ladder #1',
    how: 'Claim #1 on the Street Ladder',
    perk: 'Apex factory trim & #1 street crown',
    need: (s) => [Math.min(1, count(s.ladderOne)), 1],
  },
  {
    id: 'kss-liaison', vehicle: 4, name: 'KSS Task Force Interceptor', edition: 'KSS Task Force Liaison',
    how: 'Reach KSS Rank 5 and finish Task Force Ndlovu Op',
    perk: 'Exclusive KSS interceptor livery & liaison pass',
    need: (s) => [Math.min(1, count(s.ndlovuOp)), 1],
  },
]
const byPrestige = new Map(PRESTIGE_REWARDS.map((r) => [r.id, r]))

function memory() {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

export function createRewards(storage = memory()) {
  let won = [], prestigeWon = []
  // What the save holds now. Numeric entries are vehicle rewards (13..16); string entries are prestige IDs.
  // Keeping both in KEY preserves profile save registration & backwards compatibility with existing saves.
  const load = () => {
    try {
      const saved = JSON.parse(storage.getItem(KEY) ?? '[]')
      if (Array.isArray(saved)) {
        for (const v of saved) {
          if (typeof v === 'number' && byVehicle.has(v) && !won.includes(v)) won.push(v)
          else if (typeof v === 'string' && byPrestige.has(v) && !prestigeWon.includes(v)) prestigeWon.push(v)
        }
      }
    } catch {}
  }
  load()
  const save = () => { try { storage.setItem(KEY, JSON.stringify([...won, ...prestigeWon])) } catch {} }
  const met = (r, state) => {
    const [have, want] = r.need(state ?? {})
    return have >= want
  }

  return {
    get won() { load(); return [...won] },
    get prestigeWon() { load(); return [...prestigeWon] },
    owned: (vehicle) => { if (!byVehicle.has(vehicle)) return true; load(); return won.includes(vehicle) },
    hasPrestige: (id) => { load(); return prestigeWon.includes(id) },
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
    checkPrestige(state = {}) {
      load()
      const news = []
      for (const r of PRESTIGE_REWARDS)
        if (!prestigeWon.includes(r.id) && met(r, state)) {
          prestigeWon.push(r.id)
          news.push({ type: 'prestige', id: r.id, vehicle: r.vehicle, name: r.name, edition: r.edition, perk: r.perk, how: r.how })
        }
      if (news.length) save()
      return news
    },
    status: (state = {}) => (load(), REWARDS).map((r) => {
      const [have, want] = r.need(state)
      return { id: r.id, vehicle: r.vehicle, name: r.name, how: r.how, have, want, won: won.includes(r.vehicle) }
    }),
    prestigeStatus: (state = {}) => (load(), PRESTIGE_REWARDS).map((r) => {
      const [have, want] = r.need(state)
      return { id: r.id, vehicle: r.vehicle, name: r.name, edition: r.edition, perk: r.perk, how: r.how, have, want, won: prestigeWon.includes(r.id) }
    }),
    allStatus(state = {}) { return { vehicles: this.status(state), prestige: this.prestigeStatus(state) } },
    label(vehicle, state) {
      const r = byVehicle.get(vehicle)
      if (!r) return null
      load()
      if (won.includes(vehicle) || !state) return `Won by: ${r.how}`
      const [have, want] = r.need(state)
      return `Won by: ${r.how} (${have}/${want})`
    },
    prestigeLabel(id, state) {
      const r = byPrestige.get(id)
      if (!r) return null
      load()
      if (prestigeWon.includes(id) || !state) return `Prestige: ${r.how}`
      const [have, want] = r.need(state)
      return `Prestige: ${r.how} (${have}/${want})`
    },
  }
}
