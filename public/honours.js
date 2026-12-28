// What is won once and for good: the wall of honours, the logbook and what is closest. Pure: everything here reads one
// plain description of the player (goalslife.js player() makes it from the modules that keep the numbers), so what a save
// is worth can be worked out in a test.
//
//   TIERS                 the honours in bronze, silver and gold: [{ id, group, title, text, at, unit, have(s), where, go }]
//   tierOf(t, s)          0 none, 1 bronze, 2 silver, 3 gold
//   wall(s)               the whole wall: { tiers: [{ ...t, have, tier, next }], street: [{ id, title, text, hint, won, have, of }], won, of }
//   due(s, paid)          what has been reached and not been paid yet, tiers and milestones: [{ id, pay, title, metal }]
//   summed(list)          that list in one line: { pay, title, sub }
//   logbook(s)            { share, parts: [{ id, name, have, of, share }], next: { at, pay } | null }
//   closest(s, n = 3)     the unfinished things nearest to done, over every ladder: [{ id, group, text, where, go, have, of, share }]
import { HONOURS } from './banter.js'

const { min, max, floor, round } = Math
export const METALS = ['', 'Bronze', 'Silver', 'Gold']
export const TIER_PAY = [0, 2500, 10000, 35000]
export const MILESTONES = [{ at: 0.25, pay: 10000 }, { at: 0.5, pay: 25000 }, { at: 0.75, pay: 60000 }, { at: 1, pay: 150000 }]

export const TIERS = [
  { id: 'taxi-people', group: 'The taxi', title: 'Siyaya', text: 'people carried', at: [100, 500, 2000], have: (s) => s.taxiPeople, where: 'Stop at a rank in the Vaya 16', go: 'taxi' },
  { id: 'taxi-clean', group: 'The taxi', title: 'Smooth operator', text: 'clean taxi trips', at: [5, 25, 100], have: (s) => s.taxiClean, where: 'No knocks, no holes, no hard braking', go: 'taxi' },
  { id: 'race-wins', group: 'Racing', title: 'Chequered flag', text: 'races won', at: [5, 25, 100], have: (s) => s.wins, where: 'Job board, Races', go: 'races' },
  { id: 'race-gold', group: 'Racing', title: 'Gold rush', text: 'courses with a gold medal', at: [2, 8, 16], have: (s) => s.golds, where: 'A medal is a time. Every start shows it', go: 'races' },
  { id: 'cups', group: 'Racing', title: 'Shelf space', text: 'trophies from the cups', at: [1, 5, 15], have: (s) => s.trophies, where: 'Job board, C', go: 'races' },
  { id: 'ladder', group: 'Racing', title: 'Going up', text: 'places climbed on the Street Ladder', at: [4, 10, 16], have: (s) => s.climbed, where: 'Job board, L', go: 'ladder' },
  { id: 'duels', group: 'Racing', title: 'Just us two', text: 'street duels won', at: [3, 15, 50], have: (s) => s.duels, where: 'Hoot (2) next to a street racer', go: 'ladder' },
  { id: 'drag-robots', group: 'Racing', title: 'Green means go', text: 'robot-to-robot races won', at: [3, 15, 50], have: (s) => s.dragRobots, where: 'First at a red robot with two lanes', go: 'keys' },
  { id: 'drag-strip', group: 'Racing', title: 'Five hundred metres', text: 'people of the drag strip beaten', at: [2, 5, 8], have: (s) => s.strip, where: 'Job board, G', go: 'drags' },
  { id: 'threads', group: 'The wheel', title: 'Needlework', text: 'gaps threaded', at: [20, 100, 500], have: (s) => s.threads, where: 'Between two cars at speed' },
  { id: 'drift', group: 'The wheel', title: 'Tyre budget', text: 'metres of drift', unit: 'm', at: [1000, 10000, 50000], have: (s) => s.drift, where: 'Space in a corner, then hold it' },
  { id: 'air', group: 'The wheel', title: 'Flight mode', text: 'seconds in the air', unit: 's', at: [30, 120, 600], have: (s) => s.air, where: 'Ramps, bridges and hills' },
  { id: 'strips', group: 'The wheel', title: 'Three stars', text: 'stars on the drift and flat-out strips', at: [10, 25, 42], have: (s) => s.stars, where: 'Job board, D', go: 'strips' },
  { id: 'km', group: 'The province', title: 'Tar in the blood', text: 'kilometres driven', unit: 'km', at: [100, 1000, 5000], have: (s) => s.km, where: 'Anywhere' },
  { id: 'boards', group: 'The province', title: 'No more adverts', text: 'ad boards smashed', at: [25, 75, 150], have: (s) => s.boards, where: 'Beside the main roads' },
  { id: 'crimes', group: 'People', title: 'Somebody did something', text: 'street crimes stopped', at: [3, 25, 60], have: (s) => s.crimes, where: 'Hoot, whistle or drive at them' },
  { id: 'helped', group: 'People', title: 'Stayed a while', text: 'people helped after a crime', at: [3, 15, 50], have: (s) => s.helped, where: 'Stop beside whoever was robbed' },
  { id: 'gifts', group: 'People', title: 'Window down', text: 'gifts at the robots', at: [10, 50, 200], have: (s) => s.gifts, where: 'G at a red robot' },
  { id: 'followers', group: 'People', title: 'Seen that guy?', text: 'followers', at: [500, 10000, 40000], have: (s) => s.followers, where: 'Stop beside a pavement and press the full stop', go: 'will' },
  { id: 'will', group: 'People', title: 'Free will', text: 'level of free will', level: true, at: [3, 10, 20], have: (s) => s.will, where: 'F8: dares, and what the street asks', go: 'will' },
  { id: 'plates', group: 'Work', title: 'Ghost Plates', text: 'jobs for Ghost Plates', at: [2, 9, 20], have: (s) => s.plates, where: 'Job board, 9', go: 'crews' },
  { id: 'ledger', group: 'Work', title: 'The Ledger', text: 'jobs for The Ledger', at: [2, 9, 20], have: (s) => s.ledger, where: 'Job board, 0', go: 'crews' },
  { id: 'networks', group: 'Work', title: 'Friends of friends', text: 'runs for the networks', at: [3, 12, 40], have: (s) => s.networks, where: 'Job board, U', go: 'networks' },
  { id: 'kss', group: 'Work', title: 'The other side', text: 'jobs for the KSS', at: [2, 9, 20], have: (s) => s.kssJobs, where: 'They ask when they have reason to: a hot chase and a bust', go: 'kss' },
  { id: 'fronts', group: 'Work', title: 'Landlord', text: 'fronts of your own', at: [1, 3, 6], have: (s) => s.fronts, where: 'F4, the Crime empire', go: 'empire' },
  { id: 'fleet', group: 'Work', title: 'Taxi boss', text: 'check-ins from your own drivers', at: [5, 40, 150], have: (s) => s.checkIns ?? 0, where: 'F10, Business, Property: buy a taxi', go: 'taxi' },
  { id: 'sauce-runs', group: 'Work', title: 'Not a drop', text: 'pots of sauce delivered', at: [2, 10, 30], have: (s) => s.sauceRuns ?? 0, where: 'Job board, Work, From the kitchen', go: 'jobs' },
  { id: 'escapes', group: 'The law', title: 'Gone again', text: 'chases you got away from', at: [5, 25, 100], have: (s) => s.escapes, where: 'Out of sight, and stay there' },
  { id: 'takedowns', group: 'The law', title: 'Fleet reduction', text: 'units taken down', at: [10, 50, 200], have: (s) => s.takedowns, where: 'They have to be on you' },
  { id: 'name', group: 'The law', title: 'They know the car', text: 'level of your street name', level: true, at: [1, 3, 5], have: (s) => s.level, where: 'Escapes, hot jobs, races and the story' },
  { id: 'hearings', group: 'The law', title: 'Your Worship', text: 'court dates kept', at: [1, 5, 20], have: (s) => s.heard ?? 0, where: 'F10, The law, Court has the date' },
  { id: 'raids-broken', group: 'The law', title: 'Nobody home at four', text: 'dawn raids you drove out of', at: [1, 3, 10], have: (s) => s.broken ?? 0, where: 'When the case against you is ready, they come' },
  { id: 'ghosts', group: 'The law', title: 'No plate, no case', text: 'chases they never put a name to', at: [3, 15, 50], have: (s) => s.ghosts ?? 0, where: 'Away before they read the plates' },
  { id: 'story', group: 'The story', title: 'Read the whole thing', text: 'chapters of the story', at: [8, 16, 24], have: (s) => s.chapters, where: 'From the garage: Story' },
  { id: 'zakes', group: 'The story', title: 'What Zakes saw', text: 'of Zakes’s errands', at: [1, 3, 5], have: (s) => s.zakes, where: 'He texts when he needs somebody (Y)' },
  { id: 'tasks', group: 'Every day', title: 'Reliable', text: 'tasks done', at: [10, 50, 200], have: (s) => s.tasks, where: 'Goals, Today', go: 'today' },
  { id: 'streak', group: 'Every day', title: 'Clocking in', text: 'days in a row with a task done', at: [3, 7, 30], have: (s) => s.bestStreak, where: 'One a day is enough', go: 'today' },
]

const got = (v) => (Number.isFinite(v) && v > 0 ? v : 0)
export const tierOf = (t, s) => { const n = got(t.have(s)); return t.at.reduce((k, a, i) => (n >= a ? i + 1 : k), 0) }

// The street honours are won in hustle.js. How far along each of them is, and how it is done: the lifetime numbers count
// up, the others are for one time out.
const HINTS = {
  'lucky-packet': ['Speed cameras. More than twelve points and it is gone', (s) => [s.points, 13]],
  tenderpreneur: ['Chain tricks: a chain multiplies. Breathe to bank it', (s) => [s.bestHustle, 8000]],
  minister: ['Drift, thread and jump without a pause. A crash loses it all', (s) => [s.bestHustle, 15000]],
  'pothole-sommelier': ['They find you', (s) => [s.potholes, 25]],
  'camera-ready': ['A yellow box beside a main road, and too much speed', (s) => [s.cameras, 5]],
  ministerial: ['Blue lights on a main road. Get in front and take your time', (s) => [s.convoys, 3]],
  seamstress: ['Between two cars at speed, touching neither', (s) => [s.threads, 20]],
  'national-security': ['Hit their cars, break their roadblocks, do not stop', (s) => [s.peak, 8]],
  'army-what-army': ['Eight stars, and then nobody. A hideout helps'],
  spinning: ['Space in a corner', (s) => [s.drift, 1000]],
  'frequent-flyer': ['Ramps, bridges, hills', (s) => [s.air, 30]],
  tourist: ['The right-hand lane, at speed', (s) => [s.oncoming, 2000]],
  'panel-beater': ['You will get there', (s) => [s.crashes, 50]],
  'law-abiding': ['Keep to the limit, stop at the robots, touch nobody'],
  ubuntu: ['G at a red robot', (s) => [s.gifts, 10]],
  cooldrink: ['X when the KSS has you at the window', (s) => [s.bribes, 5]],
  'fleet-manager': ['Shove them into a wall while they are after you', (s) => [s.takedowns, 25]],
  billboard: ['They stand beside the main roads. Drive through them', (s) => [s.boards, 50]],
  'sauce-boss': ['Something to eat at every keeper’s shop. F10, Business, Kasi shows who is left', (s) => [s.sauces, 7]],
  'zone-master': ['Job board, D', (s) => [s.threeStars, 7]],
}

export function wall(s) {
  const tiers = TIERS.map((t) => { const tier = tierOf(t, s); return { ...t, have: got(t.have(s)), tier, next: t.at[tier] ?? null } })
  const street = HONOURS.map((h) => {
    const [hint, count] = HINTS[h.id] ?? [''], won = !!s.honours?.[h.id], [have, of] = count ? count(s) : [won ? 1 : 0, 1]
    return { id: h.id, title: h.title, text: h.text, hint, won, have: won ? of : min(got(have), of), of }
  })
  return { tiers, street, won: tiers.reduce((n, t) => n + t.tier, 0) + street.filter((h) => h.won).length, of: tiers.length * 3 + street.length }
}

// ---- the logbook ----------------------------------------------------------------------------------------------------
// One figure for the whole game, made of the ladders that end somewhere. Every part weighs the same: a hundred and
// fifty boards are no more of the game than twenty-four chapters. A part the map pack does not have (of is 0), and one
// that is closed for good, is not counted, so a hundred per cent can always be reached.
const PARTS = [
  ['chapters', 'The story', (s) => [s.chapters, 24]],
  ['courses', 'Courses won', (s) => [s.coursesWon, s.courses]],
  ['golds', 'Gold medals', (s) => [s.golds, s.courses]],
  ['trophies', 'Trophies from the cups', (s) => [s.trophies, s.trophiesOf]],
  ['ladder', 'The Street Ladder', (s) => [s.climbed, 16]],
  ['strip', 'The drag strip', (s) => [s.strip, s.stripOf]],
  ['stars', 'Stars on the strips', (s) => [s.stars, s.strips * 3]],
  ['boards', 'Ad boards', (s) => [s.boards, s.boardsOf]],
  ['taxi', 'Ranks of the taxi', (s) => [s.taxiStep, s.taxiSteps]],
  ['plates', 'Ghost Plates', (s) => [s.platesRank, 5]],
  ['ledger', 'The Ledger', (s) => [s.ledgerRank, 5]],
  ['kss', 'The KSS', (s) => [s.kssRank, s.kssClosed ? 0 : s.kssRanks]],
  ['name', 'Street name', (s) => [s.level, 5]],
  ['hero', 'Street hero', (s) => [s.hero, s.heroRanks]],
  ['clips', 'Clips', (s) => [s.fame, s.fames]],
  ['will', 'Free will', (s) => [s.willDone, s.willOf]],
  ['empire', 'The Crime empire', (s) => [s.achievements, s.achievementsOf]],
  ['zakes', 'Zakes’s errands', (s) => [s.zakes, s.zakesOf]],
  ['honours', 'Street honours', (s) => [Object.keys(s.honours ?? {}).filter((id) => HONOURS.some((h) => h.id === id)).length, HONOURS.length]],
]
export function logbook(s) {
  const parts = PARTS.map(([id, name, count]) => { const [have, of] = count(s); return { id, name, have: min(floor(got(have)), got(of)), of: got(of) } }).filter((p) => p.of > 0).map((p) => ({ ...p, share: p.have / p.of }))
  const share = parts.length ? parts.reduce((n, p) => n + p.share, 0) / parts.length : 0
  return { share, parts, next: MILESTONES.find((m) => share < m.at - 1e-9) ?? null }
}

// ---- what is paid once ----------------------------------------------------------------------------------------------
export function due(s, paid) {
  const out = []
  for (const t of TIERS) for (let k = 1; k <= tierOf(t, s); k++) { const id = t.id + ':' + k; if (!paid(id)) out.push({ id, pay: TIER_PAY[k], title: t.title, metal: k, text: number(t.at[k - 1]) + ' ' + t.text, level: t.level }) }
  const { share } = logbook(s)
  for (const m of MILESTONES) { const id = 'log:' + round(m.at * 100); if (share >= m.at - 1e-9 && !paid(id)) out.push({ id, pay: m.pay, title: round(m.at * 100) + '% of everything', metal: 0, text: 'The logbook' }) }
  return out
}
export const number = (n) => String(floor(n)).replace(/(?=(?:[0-9]{3})+$)(?!^)/g, ' ')
export function summed(list) {
  const pay = list.reduce((n, d) => n + d.pay, 0)
  if (list.length === 1) { const d = list[0]; return { pay, title: d.title, sub: d.metal ? METALS[d.metal] + '  ·  ' + (d.level ? d.text.replace(/^(\d+) (.*)$/, (_, n, what) => what + ' ' + n) : d.text) : d.text } }
  const medals = list.filter((d) => d.metal), best = max(0, ...medals.map((d) => d.metal))
  const parts = [medals.length && medals.length + (medals.length === 1 ? ' honour' : ' honours'), list.length > medals.length && 'the logbook'].filter(Boolean)
  return { pay, title: parts.join(' and ').replace(/^./, (c) => c.toUpperCase()), sub: best === 3 ? 'Up to gold' : best ? 'Up to ' + METALS[best].toLowerCase() : '' }
}

// ---- what is closest ------------------------------------------------------------------------------------------------
const plural = (n, one, many = one + 's') => number(n) + ' ' + (n === 1 ? one : many)
// Every ladder's next step in words. ease puts things that can be done in a minute before things that take an evening
// when both are as far along; open says whether he can do it at all now.
function steps(s) {
  const out = [], add = (id, group, have, of, text, where, go, ease = 0.5, open = true) => { if (open && of > have) out.push({ id, group, have: got(have), of, share: got(have) / of, text: text(max(1, Math.ceil(of - got(have)))), where, go, ease }) }
  const n = s.next ?? {}
  if (n.taxi) add('taxi', 'taxi', n.taxi.have, n.taxi.of, (k) => 'Carry ' + (k === 1 ? 'one more person' : number(k) + ' more people') + ' to be ' + n.taxi.name, 'Any rank, in the Vaya 16', 'taxi', 0.8)
  if (n.ladder) add('ladder', 'ladder', s.climbed, s.climbed + 1, () => (n.ladder.wall ? 'Beat ' + n.ladder.name + ' one to one: nobody passes a captain any other way' : 'Beat ' + n.ladder.name + ' and take place ' + n.ladder.rank), 'Job board, L', 'ladder', 0.55, s.runs >= 1)
  if (n.name) add('name', 'law', n.name.have, n.name.of, (k) => plural(k, 'point') + ' to be called ' + n.name.name, 'Escapes, hot jobs, races and the story', 'jobs', 0.4)
  for (const id of ['plates', 'ledger']) if (n[id]) add(id, 'crews', n[id].have, n[id].of, (k) => plural(k, 'more job') + ' for ' + n[id].crew + ' to be ' + n[id].name, 'Job board, ' + (id === 'plates' ? 9 : 0), 'crews', 0.6, !s.blue)
  if (n.kss) add('kss', 'crews', n.kss.have, n.kss.of, (k) => plural(k, 'more job') + ' for the KSS to be ' + n.kss.name, 'Job board, K', 'kss', 0.7, s.blue)
  if (n.hero) add('hero', 'people', n.hero.have, n.hero.of, (k) => 'Stop ' + plural(k, 'more crime') + ' to be ' + n.hero.name, 'Hoot, whistle or drive at them', 'none', 0.45)
  if (n.clips) add('clips', 'people', n.clips.have, n.clips.of, (k) => plural(k, 'more follower') + ' to be ' + n.clips.name, 'Stop beside a pavement and press the full stop', 'will', 0.5)
  if (n.course) add('course', 'races', 0, 1, () => 'Win ' + n.course + (s.coursesWon ? ', which nobody has seen you do yet' : ': your first'), 'Job board, S for town, N for the freeways', 'races', 0.75)
  if (n.gold) add('gold', 'races', s.golds, s.golds + 1, () => 'Gold on ' + n.gold.name + ' is ' + n.gold.time, 'Job board, Races', 'races', 0.5, s.coursesWon > 0)
  if (s.strips) add('strips', 'wheel', s.stars % 3, 3, (k) => plural(k, 'more star') + ' on the strips', 'Job board, D', 'strips', 0.45, s.stars < s.strips * 3)
  if (s.boardsOf) add('board-ten', 'wheel', s.boards % 10, min(10, s.boardsOf - (s.boards - (s.boards % 10))), (k) => 'Smash ' + plural(k, 'more ad board') + ' for the next bonus', 'Beside the main roads', 'none', 0.5, s.boards < s.boardsOf)
  if (s.chapters < 24) add('story', 'story', s.chapters, s.chapters + 1, () => (s.chapters ? 'Chapter ' + (s.chapters + 1) + ' of the story is waiting' : 'The story has not begun yet'), 'From the garage: Story', 'none', 0.35)
  if (s.strip < s.stripOf) add('drag', 'drags', s.strip, s.strip + 1, () => 'Beat ' + (n.drag ?? 'the next one') + ' on the drag strip', 'Job board, G', 'drags', 0.4, s.runs >= 1)
  const groupOf = { 'The taxi': 'taxi', Racing: 'races', 'The wheel': 'wheel', 'The province': 'province', People: 'people', Work: 'crews', 'The law': 'law', 'The story': 'story', 'Every day': 'today' }
  for (const t of TIERS) {
    const tier = tierOf(t, s)
    if (tier === 3 || t.level || (t.id === 'kss' && !s.blue) || (s.blue && ['plates', 'ledger', 'networks', 'takedowns'].includes(t.id))) continue
    if (['taxi-people', 'ladder', 'drag-strip', 'story', 'followers', 'zakes', 'race-gold'].includes(t.id)) continue // these have a line of their own above, or wait for somebody
    add('tier-' + t.id, groupOf[t.group], floor(got(t.have(s))), t.at[tier], (k) => number(k) + ' more: ' + number(t.at[tier]) + ' ' + t.text + ' is ' + METALS[tier + 1].toLowerCase(), t.where, t.go ?? 'none', 0.3)
  }
  return out
}
export function closest(s, n = 3) {
  const out = [], seen = new Set()
  // Half of a ladder's last step done counts for more than an easy thing not begun.
  const all = steps(s).map((x) => [x, min(1, x.share) + x.ease * 0.6]).sort((a, b) => b[1] - a[1] || (a[0].id < b[0].id ? -1 : 1))
  for (const [x] of all) if (out.length < n && !seen.has(x.group)) { seen.add(x.group); out.push(x) }
  return out
}
