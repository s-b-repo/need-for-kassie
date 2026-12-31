// What the story left behind in the open city. Every chapter hands over a reward with a name on it, and every
// one of them does one small thing here. This is the list: the number each one works with, and the sentence the
// player reads about it (Papers, Story; the chapter's own card). The progress is read from the story's own saves
// when free roam opens; only what works once a day, a week or ever is written down here.
//
//   const legacy = createLegacy(storage, { today })     today() the date the city lives by (worldclock.js)
//   legacy.has(id)          that chapter is won, or that choice was made
//   legacy.koos, .trust     'spared' | 'left' | null and 'kss' | 'street' | null
//   legacy.tone             'heart' | 'fire' | null: how Sbu has answered so far
//   legacy.ready(id)        there, and not used up: for the ones with a `once`
//   legacy.use(id)          takes it: false when it was not ready
//   legacy.chase()          a chase is over: what works once a chase is there again
//   legacy.first(id)        the line for the first time it does something, then null for ever
//   legacy.takings()        what waits at the workshop: { days, rand }     legacy.collect() → rand
//   legacy.page()           all of it for the Papers page: { won, of, acts, next, choices, tone }
//   combine(0.2, 0.1)       discounts one after the other, never more than CAP together
//   night(hour)             the hours of the night route
//   earned(chapter), leftBy(choice, value)   the sentence under a reward or a choice, for the story's cards
//   purseOf(storage, rand, won)              a solo sprint's purse or start fee with what the story adds: { pay, why }
import { nature } from './missionbeats.js'

export const LEGACY_KEY = 'need-for-kassie:legacy:1'
const PROGRESS = 'need-for-kassie:career:2', CHOICES = 'need-for-kassie:saga:1', TONES = 'need-for-kassie:saga-tone:1'
export const CAP = 0.6 // everybody's discounts together

// The numbers the effects work with. The sentences below are made from them, so that they cannot say anything else.
export const LEFT = {
  mend: 1.5, // the back-street fix, times this
  tips: 2,
  night: { from: 20, to: 5, pay: 0.1 },
  // Orlando East, where the story's own drives from the workshop start; Mandla's yard in Meadowlands while it is burnt.
  workshop: { name: 'Maseko Motor Works', at: [-26.23497, 27.92495] },
  shelter: { name: 'Mandla’s yard', at: [-26.21616, 27.87051] },
  purse: 0.1,
  stake: 25000,
  fine: 0.1,
  takings: { rand: 1500, days: 3 },
  fee: 2,
  wreck: 0.15,
  burnt: 150,
  zee: { stars: 3 },
  lamps: 300,
  cup: 40000,
  warn: 500,
  photos: 1.5,
  repair: 0.2,
  followers: 0.1,
  convoy: 180,
  copper: 0.25,
  blackout: 0.1,
  tow: { pay: [3000, 6000], every: 40 * 60 },
  jackal: { stars: 3 },
  mercy: 0.5,
  block: 10,
}
const R = (n) => 'R' + String(n).replace(/\B(?=(\d{3})+$)/g, ' '), pc = (n) => Math.round(n * 100) + '%'

// One for every chapter, in the story's order. once: how often it works ('chase' | 'outing' | 'day' | 'week' |
// 'ever'); without it, always. first: said the first time it does something.
export const GIFTS = [
  { id: 'toolbox', chapter: 'fare', reward: 'Toolbox', says: `The back-street fix in the menu mends ${pc(0.35 * LEFT.mend)} instead of ${pc(0.35)}.`, first: 'Bra Zakes’s toolbox: the quick fix goes half as far again' },
  { id: 'colours', chapter: 'cut', reward: 'Rank colours', says: 'The dancers know the jacket: what you tip them counts double towards a dance-off.', first: 'They see the rank colours. That tip counted double' },
  { id: 'route', chapter: 'rank', reward: 'Night route', says: `A run that ends between ${LEFT.night.from}:00 and 0${LEFT.night.to}:00 pays ${pc(LEFT.night.pay)} more.`, first: 'You know the city after dark: the night route pays a little more' },
  { id: 'lease', chapter: 'sponsor', reward: 'Workshop lease', once: 'outing', says: `${LEFT.workshop.name} is on the map in Orlando. Park at the door and the car is mended for nothing, once every time you go out.`, first: 'Your own workshop. Nobody writes a bill' },
  { id: 'parts', chapter: 'tail', reward: 'Race parts', says: `Every race you win pays ${pc(LEFT.purse)} more.`, first: 'The race parts paid for themselves: a little more on the purse' },
  { id: 'entry', chapter: 'heat', reward: 'Pro entry', says: `They take bigger money from you now: up to ${R(LEFT.stake)} on a dare.`, first: 'Big money on a dare. They know who you are' },
  { id: 'jacket', chapter: 'boss', reward: 'Captain’s jacket', says: `KSS fines are ${pc(LEFT.fine)} lower. Nobody knows whose jacket it was, and nobody asks.`, first: 'The officer looks at the jacket on the seat, and writes a smaller number' },
  { id: 'shop', chapter: 'final', reward: 'Shop ownership', once: 'day', says: `The workshop makes ${R(LEFT.takings.rand)} a day for you and keeps up to ${LEFT.takings.days} days of it. Fetch it at the door.`, first: 'Your aunt has the envelope ready, with your name on it' },
  { id: 'season', chapter: 'season', reward: 'Season pass', says: 'The start fee of a solo sprint is doubled: losing costs you less.', first: 'The season pass: the start fee counts twice' },
  { id: 'papers', chapter: 'repo', reward: 'Clean papers', once: 'week', says: 'One camera fine a week goes missing between two desks.', first: 'Your papers are so clean that the camera fine went missing' },
  { id: 'tyres', chapter: 'nest', reward: 'Run-flat tyres', once: 'chase', says: 'The first spike strip of every chase does nothing.', first: 'Spikes, and the run-flats hold. The next strip will not be so kind' },
  { id: 'hook', chapter: 'koos', reward: 'Tow hook', once: 'outing', says: `The first wreck of an outing comes back with ${pc(LEFT.wreck)} damage instead of ${pc(0.35)}.`, first: 'Your own hook, your own rope: the car comes back in better shape' },
  { id: 'backroads', chapter: 'closure', reward: 'Back-road map', says: 'At the first star the nearest hideout can go on your sat-nav, and a burnt one is good again in half the time.', first: 'The back-road map knows a place to wait this out' },
  { id: 'zee', chapter: 'midnight', reward: 'A rival’s respect', once: 'outing', says: 'Once every time you go out, with three stars on you, Zee comes past and takes one of them along.', first: 'Zee Dube: “You owe me one, mechanic.” She has a unit on her tail now, and you have not' },
  { id: 'lamps', chapter: 'ndlovu', reward: 'Night-sight lamps', says: `After dark, patrols and speed traps within ${LEFT.lamps} m are on the small map.`, first: 'The night-sight lamps pick out a patrol. Look at the small map' },
  { id: 'cup', chapter: 'homecoming', reward: 'The Maseko Cup', once: 'week', says: `Your own race, once a week: ${R(LEFT.cup)} against people you know. It is on the job board, under Races.`, first: 'The first Maseko Cup with your name already on it' },
  { id: 'gogos', chapter: 'blackout', reward: 'The gogo network', says: `A gogo lets you know ${LEFT.warn} m before a speed trap or a corner where cars are taken.`, first: 'You brought them their medicine in the dark. The gogos have not forgotten' },
  { id: 'photos', chapter: 'witness', reward: 'Fuse’s photos', once: 'day', says: 'Fuse has pictures of everything: the first tip to KSS every day pays half as much again.', first: 'Fuse had a picture of that very door. KSS pays more for pictures' },
  { id: 'name', chapter: 'ashes', reward: 'A clear name', once: 'week', says: 'Once a week, when your docket says Person of interest or worse, it drops a whole level.', first: 'Your name was cleared once, and somebody still remembers: the docket drops a level' },
  { id: 'lifts', chapter: 'benefit', reward: 'Four new lifts', says: `Repairs cost ${pc(LEFT.repair)} less.`, first: 'Four lifts, and a price for family' },
  { id: 'air', chapter: 'tow', reward: 'Proof on air', says: `They know your voice from the radio: a clip brings ${pc(LEFT.followers)} more followers.`, first: 'People know you from the radio. The followers come quicker' },
  { id: 'convoys', chapter: 'steel', reward: 'The convoy’s route', says: `A motorcade is on your map ${LEFT.convoy / 60} minutes before it comes by.`, first: 'You can read a convoy’s route now. There is one on the map' },
  { id: 'copper', chapter: 'convoy', reward: 'Chrome’s copper', says: `Copper cable loads pay ${pc(LEFT.copper)} more.`, first: 'You know what copper is worth now, and so do they' },
  { id: 'lights', chapter: 'lights', reward: 'Lights on', says: `Hot work in a blackout pays another ${pc(LEFT.blackout)} on top.`, first: 'You brought the lights back. In the dark they pay you a little extra for it' },
]
// The two choices, and the way he talks. Each answer has a consequence of its own.
export const ANSWERS = {
  koos: {
    spared: { id: 'spared', chose: 'You pulled Koos out', says: `He still drives. Now and then he sends you a tow worth ${R(LEFT.tow.pay[0])} to ${R(LEFT.tow.pay[1])}.`, first: 'Koos has not forgotten who opened that door' },
    left: { id: 'left', chose: 'You left Koos to the KSS', says: 'He has not forgotten. With three stars on you, Jackal Recovery joins the chase.', first: 'Jackal Recovery is in this too. Koos sends his regards' },
  },
  trust: {
    kss: { id: 'kss', chose: 'You trusted the KSS', once: 'day', says: `Captain Mokoena keeps her word: the first fine of every day is ${LEFT.mercy === 0.5 ? 'halved' : pc(LEFT.mercy) + ' lower'}.`, first: 'Captain Mokoena has made a call: this fine is halved' },
    street: { id: 'street', chose: 'You trusted the street', once: 'chase', says: `Once a chase, a taxi pulls across the road behind you and holds them up for ${LEFT.block} seconds.`, first: 'A taxi has stalled across the road behind you. What bad luck for them' },
  },
}
export const TONE = {
  heart: { id: 'heart', chose: 'You spoke from the heart', says: 'The people behind the jobs talk to you like family.', first: null },
  fire: { id: 'fire', chose: 'You spoke with fire', says: 'The people behind the jobs give it back to you.', first: null },
}
const ACTS = [['Act I', 0, 8], ['Act II', 8, 16], ['Act III', 16, 24]]

// Upgradeable Orlando East Maseko Motor Works HQ tiers, gated by Act progress.
export const HQ_TIERS = [
  { tier: 0, name: 'Maseko Motor Works', daily: LEFT.takings.rand, tuneCut: 0, repairCut: 0, fleetServiceCut: 0, school: false, need: 'shop' },
  { tier: 1, name: 'Four-Lift Workshop HQ', daily: 4500, tuneCut: 0.35, repairCut: 0.5, fleetServiceCut: 0.5, school: true, need: 'lifts' },
  { tier: 2, name: 'Maseko HQ & Racing School', daily: 8000, tuneCut: 0.5, repairCut: 0.6, fleetServiceCut: 0.5, school: true, need: 'lights' },
]
// Weekly Maseko Racing School trials mentoring young mechanics.
export const SCHOOL_TRIALS = [
  { id: 'orlando-brakes', name: 'Orlando Braking Line', apprentice: 'Tshepo (Apprentice)', text: 'Show the new bay hands how late you can brake into Orlando without locking up.', pay: 15000, targetSec: 95 },
  { id: 'soweto-chicane', name: 'Soweto Towers Slalom', apprentice: 'Naledi (Apprentice)', text: 'Clean lines past the towers — zero scrapes so the crew sees how grip beats raw power.', pay: 18000, targetSec: 105 },
  { id: 'jacaranda-apex', name: 'Jacaranda Apex Clinic', apprentice: 'Bongani (Apprentice)', text: 'Hold full speed through the sweeping bends while the apprentices time every split.', pay: 22000, targetSec: 115 },
  { id: 'highveld-sprint', name: 'Highveld Graduation Run', apprentice: 'Kagiso (Apprentice)', text: 'Set the weekly benchmark lap for Maseko Racing School’s top mechanics.', pay: 25000, targetSec: 120 },
]
// Rotating guest stars for defending-champion Maseko Cup runs (streak >= 1).
export const CUP_GUESTS = [
  { id: 'ayesha', name: 'Ayesha', title: 'Street Ladder Legend', build: { vehicle: 12, paint: 4, coat: 2, tint: 2, glow: 5, wing: 2, rims: 3 } },
  { id: 'mokoena', name: 'Off-duty Mokoena', title: 'KSS Kestrel Captain', build: { vehicle: 4, paint: 7, coat: 1, tint: 2, glow: 0, wing: 1, rims: 2 } },
  { id: 'minister', name: 'Minister Without Brakes', title: 'Blue-Light Special', build: { vehicle: 18, paint: 0, coat: 4, tint: 2, glow: 2, wing: 0, rims: 3 } },
]

export function combine(...cuts) {
  let left = 1
  for (const c of cuts) if (c > 0) left *= 1 - Math.min(1, c)
  return Math.min(CAP, 1 - left)
}
export const night = (hour) => hour >= LEFT.night.from || hour < LEFT.night.to
export const earned = (chapter) => GIFTS.find((g) => g.chapter === chapter)?.says ?? ''
export const leftBy = (choice, value) => ANSWERS[choice]?.[value]?.says ?? ''

// How far the story is, from its own saves: { won, koos, trust, tone }.
export function progress(storage) {
  const read = (key) => { try { return JSON.parse(storage?.getItem(key) ?? 'null') } catch { return null } }
  const n = Number(read(PROGRESS)), flags = read(CHOICES), tones = read(TONES)
  const pick = (choice) => (flags && ANSWERS[choice][flags[choice]] && Object.hasOwn(ANSWERS[choice], flags[choice]) ? flags[choice] : null)
  return { won: Number.isInteger(n) ? Math.max(0, Math.min(GIFTS.length, n)) : 0, koos: pick('koos'), trust: pick('trust'), tone: nature(tones && typeof tones === 'object' ? tones : {}) }
}

export function purseOf(storage, rand, won) {
  const id = won ? 'parts' : 'season', have = GIFTS.findIndex((g) => g.id === id) < progress(storage).won
  if (!have || !(rand > 0)) return { pay: rand, why: '' }
  return won ? { pay: rand + Math.round((rand * LEFT.purse) / 10) * 10, why: 'race parts +' + pc(LEFT.purse) } : { pay: rand * LEFT.fee, why: 'season pass, doubled' }
}

const pad = (n) => String(n).padStart(2, '0')
const dayOf = (d) => d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())
// The Monday of its week: the same for the seven days from Monday to Sunday, in any year.
const weekOf = (d) => dayOf(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)))
const noon = (day) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d, 12) }

export function createLegacy(storage, { today = () => new Date() } = {}) {
  const at = progress(storage)
  const all = [...GIFTS, ...Object.values(ANSWERS.koos), ...Object.values(ANSWERS.trust)], byId = Object.fromEntries(all.map((g) => [g.id, g]))
  let s = null
  try { s = JSON.parse(storage?.getItem(LEGACY_KEY) ?? 'null') } catch {}
  if (!s || typeof s !== 'object') s = {}
  // used: the day, the Monday of the week, or true for ever. told: whose first line has been said.
  const used = {}, told = new Set(Array.isArray(s.told) ? s.told.filter((id) => byId[id]) : [])
  for (const g of all) { const v = s.used?.[g.id]; if (g.once && ((g.once === 'ever' && v === true) || (typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v)))) used[g.id] = v }
  const outing = new Set(), chase = new Set()
  const has = (id) => (id === 'spared' || id === 'left' ? at.koos === id : id === 'kss' || id === 'street' ? at.trust === id : GIFTS.findIndex((g) => g.id === id) >= 0 && GIFTS.findIndex((g) => g.id === id) < at.won)
  const maxHqTier = () => (has('lights') ? 2 : has('lifts') ? 1 : 0)
  let hqTier = Number.isInteger(s.hqTier) ? Math.max(0, Math.min(maxHqTier(), s.hqTier)) : 0
  let cupStreak = Number.isInteger(s.cupStreak) && s.cupStreak > 0 ? Math.min(999, s.cupStreak) : 0
  let schoolWeek = typeof s.schoolWeek === 'string' && /^\d{4}-\d\d-\d\d$/.test(s.schoolWeek) ? s.schoolWeek : null
  const save = () => { try { storage?.setItem(LEGACY_KEY, JSON.stringify({ used, told: [...told], ...(hqTier ? { hqTier } : {}), ...(cupStreak ? { cupStreak } : {}), ...(schoolWeek ? { schoolWeek } : {}) })) } catch {} }
  const mark = (once) => (once === 'week' ? weekOf(today()) : once === 'day' ? dayOf(today()) : true)
  const legacy = {
    ...at,
    has,
    get hq() {
      const m = maxHqTier(), cur = HQ_TIERS[hqTier] ?? HQ_TIERS[0]
      return { ...cur, maxTier: m, canUpgrade: has('shop') && hqTier < m, nextTier: hqTier < m ? HQ_TIERS[hqTier + 1] : null }
    },
    upgradeHq() {
      const m = maxHqTier()
      if (!has('shop') || hqTier >= m) return null
      hqTier++
      save()
      return HQ_TIERS[hqTier]
    },
    get cupStreak() { return cupStreak },
    get cupBonus() { return Math.min(5, cupStreak) * 10000 },
    cupGuest(week = 0) { return cupStreak >= 1 ? CUP_GUESTS[((Math.floor(week) % CUP_GUESTS.length) + CUP_GUESTS.length) % CUP_GUESTS.length] : null },
    wonCup() { cupStreak = Math.min(999, cupStreak + 1); save(); return cupStreak },
    lostCup() { if (!cupStreak) return 0; cupStreak = 0; save(); return 0 },
    schoolReady() { return (hqTier >= 1 || has('lights')) && schoolWeek !== weekOf(today()) },
    schoolTrial(week = 0) { return SCHOOL_TRIALS[((Math.floor(week) % SCHOOL_TRIALS.length) + SCHOOL_TRIALS.length) % SCHOOL_TRIALS.length] },
    completeSchool(week = 0) {
      if (!legacy.schoolReady()) return 0
      schoolWeek = weekOf(today())
      save()
      return legacy.schoolTrial(week).pay
    },
    ready(id) {
      const g = byId[id]
      if (!g || !has(id)) return false
      if (g.once === 'outing') return !outing.has(id)
      if (g.once === 'chase') return !chase.has(id)
      return !g.once || used[id] !== mark(g.once)
    },
    use(id) {
      if (!legacy.ready(id)) return false
      const g = byId[id]
      if (g.once === 'outing') outing.add(id)
      else if (g.once === 'chase') chase.add(id)
      else if (g.once) { used[id] = mark(g.once); save() }
      return true
    },
    chase() { chase.clear() },
    first(id) {
      const g = byId[id]
      if (!g?.first || told.has(id)) return null
      told.add(id)
      save()
      return g.first
    },
    // A day's takings the first time, then one for every day since the envelope was last fetched. Scales with HQ tier.
    takings() {
      if (!has('shop')) return { days: 0, rand: 0 }
      const daily = (HQ_TIERS[hqTier] ?? HQ_TIERS[0]).daily
      const days = typeof used.shop === 'string' ? Math.max(0, Math.min(LEFT.takings.days, Math.round((noon(dayOf(today())) - noon(used.shop)) / 864e5))) : 1
      return { days, rand: days * daily }
    },
    collect() {
      const { rand } = legacy.takings()
      if (rand) { used.shop = dayOf(today()); save() }
      return rand
    },
    // What the reader is told about a gift that is not always there.
    state(id) {
      const g = byId[id]
      if (!g?.once || !has(id)) return ''
      if (id === 'shop') { const { days, rand } = legacy.takings(); return days ? R(rand) + ' waiting' : 'Fetched today' }
      if (id === 'name') return legacy.ready(id) ? 'Still yours' : 'Used'
      return legacy.ready(id) ? 'Ready' : 'Used ' + { chase: 'in this chase', outing: 'this time out', day: 'today', week: 'this week' }[g.once]
    },
    page() {
      const row = (g) => ({ id: g.id, reward: g.reward ?? g.chose, says: g.says, state: legacy.state(g.id) })
      return {
        won: at.won, of: GIFTS.length,
        acts: ACTS.map(([title, from, to]) => ({ title, gifts: GIFTS.slice(from, Math.min(to, at.won)).map(row) })).filter((a) => a.gifts.length),
        next: GIFTS[at.won] ? { chapter: at.won + 1, reward: GIFTS[at.won].reward, says: GIFTS[at.won].says } : null,
        choices: [at.koos && ANSWERS.koos[at.koos], at.trust && ANSWERS.trust[at.trust], at.tone && TONE[at.tone]].filter(Boolean).map(row),
      }
    },
  }
  return legacy
}
