// Something to do today. Three jobs a day and one for the week, drawn from TASKS by what the player can do at the
// moment, and what doing them day after day is worth. Nothing in here draws or looks at the page: goalslife.js puts
// it in the game, honours.js has what is won once and for good.
//
// A day is a day of the game (worldclock.js): an hour of driving, or a night laid low. The T key turns the clock as
// well, so a new list also needs FRESH seconds of driving since the last one; until then the old list stands. A day
// the player never saw is no day missed. A clock that went back draws nothing and takes nothing.
//
//   const goals = createGoals(storage, { day, played, random })
//     day()      the game's day      played()   seconds played ever     random    draws the seed of a new save: two players, two lists
//   goals.refresh(state)    a new day, a new week: draws what is due (state: goalslife.js player(), or a function that gives it) → { day, week } what is new
//   goals.note(name, n)     something was done (every deeds.add): the news, [{ task, pay, week, streak, all }]. The host pays
//   goals.today             the three: [{ id, title, text, have, of, done, pay, where, go, pinned }]    goals.week   the one, or null
//   goals.pin(id)           the one on the screen; again: none        goals.pinned
//   goals.swap(id, state)   another one instead, once a day; false when it was used, or there is nothing else
//   goals.streak, goals.best, goals.rate, goals.next    days in a row, the most ever, what they multiply the pay with, and
//                           the next step { at, rate } or null
//   goals.spare             true while the free day of this week has not been needed
//   goals.done              tasks done ever
//   goals.hints             whether he wants to hear what comes next (set it)
//   goals.paid(id), goals.pay(ids)    what was paid once (honours.js): asked, and written down
//   goals.save()

export const GOALS_KEY = 'need-for-kassie:goals:1'
export const A_DAY = 3 // tasks
export const APART = 3 // days before a task comes back
export const FRESH = 1500, FRESH_WEEK = 3 * 3600 // seconds of driving between two lists, and between two weeks
export const STREAKS = [{ at: 3, rate: 1.25 }, { at: 7, rate: 1.5 }, { at: 14, rate: 1.75 }, { at: 30, rate: 2 }]
export const SPARE = 7 // lists before a second missed day is forgiven
export const ALL = 2500 // for all three of a day

const { floor, min, max, imul, round } = Math

// One task: what is counted (event: a name deeds.js counts), how often, what it pays, and who can do it. kind: two of
// one kind are never on the same day. where: the line that says how. go: what the button opens (goalslife.js GO).
// needs(s): s is the player as goalslife.js player() has him.
const always = () => true
export const TASKS = [
  // the taxi
  { id: 'taxi-people', kind: 'taxi', title: 'Full seats', text: 'Carry 30 people in the taxi', event: 'taxi-people', n: 30, pay: 3500, where: 'In the Vaya 16, from any rank or kerb', go: 'taxi', needs: (s) => s.taxi },
  { id: 'taxi-clean', kind: 'taxi', title: 'Not a drop spilled', text: 'Two clean taxi trips', event: 'taxi-clean', n: 2, pay: 4000, where: 'No knocks, no hard braking, no holes', go: 'taxi', needs: (s) => s.taxi },
  { id: 'taxi-trips', kind: 'taxi', title: 'Up and down', text: 'Four taxi trips to the end of the line', event: 'taxi-trip', n: 4, pay: 4000, where: 'Stop at a rank and pick a line', go: 'taxi', needs: (s) => s.taxi },
  { id: 'taxi-charter', kind: 'taxi', title: 'Booked', text: 'Drive today’s charter', event: 'taxi-charter', n: 1, pay: 5000, where: 'Job board, Taxi', go: 'taxi', needs: (s) => s.taxi && s.taxiStep >= 3 },
  // races
  { id: 'race-win', kind: 'race', title: 'First across', text: 'Win a race', event: 'race-first', n: 1, pay: 4000, where: 'Job board, Races: any course, any mode', go: 'races', needs: always },
  { id: 'race-podium', kind: 'race', title: 'On the box', text: 'Two top three places', event: 'race-top', n: 2, pay: 4000, where: 'Job board, Races', go: 'races', needs: always },
  { id: 'race-hot', kind: 'race', title: 'With company', text: 'Win a race with the police heat on', event: 'race-first-hot', n: 1, pay: 7000, where: 'The switch is on the start panel', go: 'races', needs: (s) => s.wins >= 3 },
  { id: 'race-tidy', kind: 'race', title: 'Clean sheet', text: 'Win a race with hardly a scratch', event: 'race-first-tidy', n: 1, pay: 6000, where: 'No more than a rub from the start to the line', go: 'races', needs: (s) => s.wins >= 1 },
  { id: 'race-medal', kind: 'race', title: 'Against the clock', text: 'Beat your own time on a course', event: 'race-record', n: 1, pay: 4500, where: 'One you have raced before, or a time attack', go: 'races', needs: (s) => s.runs >= 1 },
  { id: 'race-town-freeway', kind: 'race', title: 'Long legs', text: 'Finish a freeway race', event: 'race-freeway', n: 1, pay: 4000, where: 'Job board, Freeway races', go: 'freeway', needs: (s) => s.runs >= 1 },
  { id: 'cup-round', kind: 'race', title: 'Points on the board', text: 'Finish a round of a cup', event: 'cup-round', n: 1, pay: 5000, where: 'Job board, Races, Cups', go: 'races', needs: (s) => s.wins >= 1 },
  { id: 'ladder-race', kind: 'rival', title: 'Faces you know', text: 'Two races against people of the Street Ladder', event: 'ladder-race', n: 2, pay: 4000, where: 'Job board, L', go: 'ladder', needs: (s) => s.runs >= 1 },
  { id: 'ladder-up', kind: 'rival', title: 'One up', text: 'Take a place on the Street Ladder', event: 'ladder-up', n: 1, pay: 5000, where: 'Beat whoever is right above you', go: 'ladder', needs: (s) => s.runs >= 1 && s.ladder > 1 && !s.wall },
  { id: 'duel', kind: 'rival', title: 'You and me', text: 'Win a street duel', event: 'street-duel-won', n: 1, pay: 4500, where: 'Hoot (2) next to a street racer', go: 'ladder', needs: (s) => s.minutes >= 20 },
  { id: 'drag-robot', kind: 'rival', title: 'When it goes green', text: 'Win a robot-to-robot race', event: 'drag-robot-won', n: 1, pay: 3500, where: 'First at a red robot with two lanes: hold Space and W', go: 'keys', needs: (s) => s.minutes >= 20 },
  { id: 'slipstream', kind: 'drive', title: 'In the tow', text: 'Slingshot out of three slipstreams', event: 'slingshot', n: 3, pay: 3000, where: 'Sit close behind a fast car, then pull out', needs: (s) => s.runs >= 2 },
  { id: 'overtake', kind: 'drive', title: 'Excuse me', text: 'Pass eight racers', event: 'overtake', n: 8, pay: 3000, where: 'In any race, or on the road', go: 'races', needs: (s) => s.runs >= 1 },
  // the wheel
  { id: 'thread', kind: 'drive', title: 'Needle and thread', text: 'Thread six gaps', event: 'thread', n: 6, pay: 3000, where: 'Between two cars at speed, touching neither', needs: always },
  { id: 'close', kind: 'drive', title: 'Mind the mirror', text: 'Twenty near misses', event: 'close-pass', n: 20, pay: 2500, where: 'Fast and close past the traffic', needs: always },
  { id: 'drift', kind: 'drive', title: 'Sideways', text: 'Drift 400 metres in all', event: 'drift-metres', n: 400, pay: 3000, where: 'Space in a corner, then hold it', unit: 'm', needs: always },
  { id: 'air', kind: 'drive', title: 'Wheels up', text: 'Four seconds in the air', event: 'air-seconds', n: 4, pay: 3500, where: 'Any ramp, any bridge, any hill', unit: 's', needs: always },
  { id: 'combo', kind: 'drive', title: 'Bank it', text: 'Bank a hustle of 2 000 points', event: 'hustle-big', n: 1, pay: 3500, where: 'One trick after the other, then breathe', needs: always },
  { id: 'clean-km', kind: 'drive', title: 'Sunday driver', text: 'Four clean kilometres in a row', event: 'clean-4km', n: 1, pay: 3000, where: 'No knock, no red robot, no camera', needs: always },
  { id: 'no-holes', kind: 'drive', title: 'Eyes on the tar', text: 'Six kilometres without a pothole', event: 'smooth-6km', n: 1, pay: 3000, where: 'Look at the road, not at the phone', needs: always },
  { id: 'strips', kind: 'strip', title: 'On the strip', text: 'Finish two drift or flat-out strips', event: 'zone', n: 2, pay: 3500, where: 'Job board, D', go: 'strips', needs: (s) => s.strips > 0 },
  { id: 'strip-stars', kind: 'strip', title: 'Two stars will do', text: 'Two stars or better on a strip', event: 'zone-two', n: 1, pay: 4500, where: 'Job board, D', go: 'strips', needs: (s) => s.strips > 0 && s.stars >= 2 },
  { id: 'boards', kind: 'strip', title: 'Critic', text: 'Smash two ad boards', event: 'board', n: 2, pay: 3500, where: 'Beside the main roads. Do not slow down', needs: (s) => s.boardsLeft >= 6 },
  // the province
  { id: 'km', kind: 'road', title: 'On the tar', text: 'Drive 20 kilometres', event: 'km', n: 20, pay: 2500, where: 'Anywhere', unit: 'km', needs: always },
  { id: 'km-soweto', kind: 'road', title: 'South-west', text: 'Drive five kilometres in Soweto', event: 'km-soweto', n: 5, pay: 3000, where: 'Tab for the map', go: 'map', unit: 'km', needs: always },
  { id: 'km-pretoria', kind: 'road', title: 'Up the road', text: 'Drive five kilometres in Pretoria', event: 'km-pretoria', n: 5, pay: 3000, where: 'Tab for the map', go: 'map', unit: 'km', needs: always },
  { id: 'km-east', kind: 'road', title: 'East Rand', text: 'Drive five kilometres round Benoni and Boksburg', event: 'km-east', n: 5, pay: 3000, where: 'Tab for the map', go: 'map', unit: 'km', needs: always },
  { id: 'km-sandton', kind: 'road', title: 'The glass side', text: 'Drive five kilometres in Sandton', event: 'km-sandton', n: 5, pay: 2500, where: 'Tab for the map', go: 'map', unit: 'km', needs: always },
  { id: 'km-night', kind: 'road', title: 'After dark', text: 'Drive ten kilometres at night', event: 'km-night', n: 10, pay: 3000, where: 'T moves the clock on three hours', unit: 'km', needs: always },
  { id: 'km-online', kind: 'road', title: 'Together', text: 'Drive ten kilometres online', event: 'km-online', n: 10, pay: 3000, where: 'Where the others can see you', unit: 'km', needs: (s) => s.online },
  // people
  { id: 'gifts', kind: 'people', title: 'Window down', text: 'Give at four robots', event: 'gift', n: 4, pay: 2500, where: 'Wait at a red robot. G gives', needs: always },
  { id: 'film', kind: 'people', title: 'Somebody film this', text: 'Get two clips on the pavement', event: 'photo', n: 2, pay: 3500, where: 'Stop beside a scene and press 3, or do something yourself', needs: always },
  { id: 'crime', kind: 'people', title: 'Not today', text: 'Stop a street crime', event: 'crime-stopped', n: 1, pay: 3500, where: 'Hoot, whistle or drive at them', needs: always },
  { id: 'crime-hoot', kind: 'people', title: 'Just the hooter', text: 'Stop a crime without touching anybody', event: 'crime-hooted', n: 1, pay: 4500, where: 'Hoot (2) or whistle (0) until they run', needs: (s) => s.hero >= 1 },
  { id: 'helped', kind: 'people', title: 'Are you alright?', text: 'Help somebody after a crime', event: 'crime-helped', n: 1, pay: 3500, where: 'Stop beside whoever was robbed', needs: (s) => s.hero >= 1 },
  { id: 'dares', kind: 'people', title: 'Because you can', text: 'Win two dares', event: 'dare-won', n: 2, pay: 3500, where: 'F8, any level', go: 'will', needs: always },
  { id: 'calls', kind: 'people', title: 'The street asks', text: 'Answer two street calls', event: 'street-call', n: 2, pay: 2500, where: 'They come while you drive: 1, 2 or 3', needs: always },
  { id: 'acts', kind: 'people', title: 'Free will', text: 'Do something just because', event: 'free-act', n: 1, pay: 2500, where: 'Stop beside a pavement and press the full stop', go: 'will', needs: always },
  { id: 'shops', kind: 'people', title: 'Support local', text: 'Buy three things at a shop or a market', event: 'shop-bought', n: 3, pay: 2000, where: 'Stop at the door and press 4', needs: always },
  // work
  { id: 'jobs', kind: 'work', title: 'Honest day', text: 'Finish three jobs of any kind', event: 'job-done', n: 3, pay: 4000, where: 'J for the board', go: 'jobs', needs: always },
  { id: 'crew', kind: 'work', title: 'They know your number', text: 'Two jobs for Ghost Plates or The Ledger', event: 'job-crew', n: 2, pay: 5000, where: 'Job board, Crews', go: 'crews', needs: (s) => s.crewJobs > 0 && !s.blue },
  { id: 'hot-job', kind: 'work', title: 'Hot work', text: 'Finish a job that has stars on it', event: 'job-hot', n: 1, pay: 4500, where: 'Job board: look for the stars', go: 'jobs', needs: (s) => !s.blue },
  { id: 'network', kind: 'work', title: 'Friends of friends', text: 'A run for one of the networks', event: 'job-network', n: 1, pay: 4500, where: 'Job board, U', go: 'networks', needs: (s) => s.level >= 1 && !s.blue },
  { id: 'load', kind: 'work', title: 'Do not ask what is in it', text: 'Bring a load across town', event: 'job-load', n: 1, pay: 5000, where: 'Job board, T', go: 'loads', needs: (s) => s.level >= 1 && s.loads && !s.blue },
  { id: 'kss-jobs', kind: 'kss', title: 'On duty', text: 'Two jobs for the KSS', event: 'kss-job', n: 2, pay: 5500, where: 'Job board, K', go: 'kss', needs: (s) => s.blue },
  { id: 'kss-tidy', kind: 'kss', title: 'Bring it back whole', text: 'A KSS job with hardly a scratch', event: 'kss-tidy', n: 1, pay: 5500, where: 'She counts the dents', go: 'kss', needs: (s) => s.blue },
  // the law
  { id: 'escape', kind: 'law', title: 'Gone', text: 'Get away from the KSS', event: 'escaped', n: 1, pay: 3500, where: 'Break their line of sight, then stay out of it', needs: (s) => !s.blue },
  { id: 'escape-hot', kind: 'law', title: 'Three stars and gone', text: 'Get away with three stars on you', event: 'escaped-hot', n: 1, pay: 6500, where: 'Side streets, bushes, a hideout', needs: (s) => s.level >= 1 && !s.blue },
  { id: 'takedown', kind: 'law', title: 'Paperwork', text: 'Take down two units', event: 'takedown', n: 2, pay: 5500, where: 'They have to be on you, and it has to be you', needs: (s) => s.level >= 1 && !s.blue },
  { id: 'hideout', kind: 'law', title: 'Nobody home', text: 'Lay low until a chase is over', event: 'hideout-clear', n: 1, pay: 4500, where: 'Pull into a hideout unseen and stand still', go: 'map', needs: (s) => s.minutes >= 30 && !s.blue },
  { id: 'service', kind: 'law', title: 'Sorry, community', text: 'A delivery of your community service', event: 'service-done', n: 1, pay: 3000, where: 'Job board, Work', go: 'jobs', needs: (s) => s.service > 0 },
  { id: 'ghost-escape', kind: 'law', title: 'Like it never happened', text: 'Get away before they read your plates', event: 'ghost-escape', n: 1, pay: 6000, where: 'Out of sight early, and no patrol close by', needs: (s) => s.level >= 1 && s.escapes >= 3 && !s.blue },
  { id: 'sauce-run', kind: 'work', title: 'Mind the pot', text: 'Carry a pot of sauce to another keeper', event: 'sauce-run-done', n: 1, pay: 3500, where: 'Job board, Work, From the kitchen', go: 'jobs', needs: (s) => s.keepers > 0 },
  { id: 'check-in', kind: 'taxi', title: 'The boss is coming', text: 'Two check-ins with your drivers', event: 'check-in', n: 2, pay: 3500, where: 'Your own taxis pay in while you play', go: 'taxi', needs: (s) => s.fleet > 0 },
]

// One for the week, which is seven days of the game. The numbers are what a good evening or two brings.
export const WEEKS = [
  { id: 'week-km', title: 'Round the province', text: 'Drive 120 kilometres', event: 'km', n: 120, pay: 25000, where: 'Anywhere', unit: 'km', needs: always },
  { id: 'week-jobs', title: 'Overtime', text: 'Finish fifteen jobs', event: 'job-done', n: 15, pay: 32000, where: 'J for the board', go: 'jobs', needs: always },
  { id: 'week-races', title: 'Race week', text: 'Win five races', event: 'race-first', n: 5, pay: 40000, where: 'Job board, Races', go: 'races', needs: (s) => s.runs >= 1 },
  { id: 'week-podiums', title: 'Always on the box', text: 'Eight top three places', event: 'race-top', n: 8, pay: 34000, where: 'Job board, Races', go: 'races', needs: always },
  { id: 'week-taxi', title: 'The whole kasi', text: 'Carry 150 people in the taxi', event: 'taxi-people', n: 150, pay: 35000, where: 'From any rank or kerb', go: 'taxi', needs: (s) => s.taxi },
  { id: 'week-hero', title: 'Neighbourhood watch', text: 'Stop six street crimes', event: 'crime-stopped', n: 6, pay: 35000, where: 'Hoot, whistle or drive at them', needs: always },
  { id: 'week-boards', title: 'Bad press', text: 'Smash ten ad boards', event: 'board', n: 10, pay: 30000, where: 'Beside the main roads', needs: (s) => s.boardsLeft >= 14 },
  { id: 'week-duels', title: 'Any robot, any time', text: 'Win four street duels', event: 'street-duel-won', n: 4, pay: 38000, where: 'Hoot (2) next to a street racer', go: 'ladder', needs: (s) => s.duels >= 1 },
  { id: 'week-ladder', title: 'Rung by rung', text: 'Take three places on the Street Ladder', event: 'ladder-up', n: 3, pay: 45000, where: 'Job board, L', go: 'ladder', needs: (s) => s.runs >= 2 && s.ladder > 6 },
  { id: 'week-escapes', title: 'Never seen again', text: 'Get away from the KSS six times', event: 'escaped', n: 6, pay: 38000, where: 'Side streets, bushes, a hideout', needs: (s) => s.level >= 1 && !s.blue },
  { id: 'week-crews', title: 'Company man', text: 'Eight jobs for the crews', event: 'job-crew', n: 8, pay: 50000, where: 'Job board, Crews', go: 'crews', needs: (s) => s.crewJobs >= 2 && !s.blue },
  { id: 'week-kss', title: 'A full roster', text: 'Seven jobs for the KSS', event: 'kss-job', n: 7, pay: 55000, where: 'Job board, K', go: 'kss', needs: (s) => s.blue },
  { id: 'week-tasks', title: 'Reliable', text: 'Finish ten of the daily tasks', event: 'goal-done', n: 10, pay: 40000, where: 'This page', needs: (s) => s.minutes >= 60 },
]
const byId = new Map([...TASKS, ...WEEKS].map((t) => [t.id, t]))

// The same day, the same player, the same list.
const hash = (text) => { let h = 2166136261; for (const ch of String(text)) h = imul(h ^ ch.charCodeAt(0), 16777619); h ^= h >>> 15; h = imul(h, 2246822507); return (h ^ (h >>> 13)) >>> 0 }
const order = (list, seed) => list.map((t) => [hash(seed + ':' + t.id), t]).sort((a, b) => a[0] - b[0]).map(([, t]) => t)
const fits = (t, s) => { try { return !!t.needs(s) } catch { return false } }

// Three that can be done now, of three kinds, none of those in `not`. The first is always one that needs nothing
// but driving, so that no day is only hard work. When too little is left, first the kinds may repeat and then the
// tasks of the days before.
const EASY = ['road', 'drive', 'people']
export function draw(state, seed, not = [], n = A_DAY) {
  const open = order(TASKS.filter((t) => fits(t, state)), seed), out = []
  const take = (list) => { for (const t of list) { if (out.length >= n) return; if (!out.includes(t)) out.push(t) } }
  const kinds = () => out.map((t) => t.kind)
  const fresh = open.filter((t) => !not.includes(t.id))
  if (n > 1) take(fresh.filter((t) => EASY.includes(t.kind)).slice(0, 1))
  for (const t of fresh) if (out.length < n && !kinds().includes(t.kind)) out.push(t)
  take(fresh)
  take(open)
  return out.map((t) => t.id)
}
// The very first list is no draw: three things that happen to somebody who only drives off and has R40 in his pocket.
export const FIRST_DAY = ['close', 'jobs', 'calls']
export const drawWeek = (state, seed, not = []) => { const open = order(WEEKS.filter((t) => fits(t, state)), seed); return (open.find((t) => !not.includes(t.id)) ?? open[0])?.id ?? null }
export const rateOf = (streak) => STREAKS.reduce((r, s) => (streak >= s.at ? s.rate : r), 1)

const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
const num = (v, most = 1e9) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? min(most, v) : 0)
const whole = (v, most) => floor(num(v, most))
const texts = (a, most) => (Array.isArray(a) ? a.filter((x) => typeof x === 'string').slice(-most) : [])

export function createGoals(storage, { day = () => 0, played = () => 0, profile = '', random = Math.random } = {}) {
  let raw = {}
  try { raw = plain(JSON.parse(storage?.getItem(GOALS_KEY) ?? 'null')) } catch {}
  // A task of an older save that is not in the game any more is dropped, and another one drawn in its place.
  const pick = (p, list) => { const t = byId.get(p?.id); return t && list.includes(t) ? { id: t.id, have: num(p.have), done: p.done === true } : null }
  const list = (l, from) => (l && typeof l === 'object' && Number.isInteger(l.day) ? { day: l.day, at: num(l.at), picks: (Array.isArray(l.picks) ? l.picks : []).map((p) => pick(p, from)).filter(Boolean) } : null)
  const s = {
    // What the lists are drawn from besides the day: every save has its own.
    seed: typeof raw.seed === 'string' && raw.seed ? raw.seed.slice(0, 40) : profile || String(floor(random() * 1e9)),
    today: list(raw.today, TASKS), week: list(raw.week, WEEKS), before: (Array.isArray(raw.before) ? raw.before : []).slice(0, APART - 1).map((d) => texts(d, A_DAY + 1)), last: texts(raw.last, 3),
    lists: whole(raw.lists), streak: whole(raw.streak, 9999), best: whole(raw.best, 9999), missed: Number.isInteger(raw.missed) ? raw.missed : -SPARE, swapped: raw.swapped === true, all: raw.all === true,
    pin: typeof raw.pin === 'string' && byId.has(raw.pin) ? raw.pin : null, done: whole(raw.done), hints: raw.hints !== false, paid: new Set(texts(raw.paid, 400)),
  }
  if (s.today) s.today.picks.length = min(s.today.picks.length, A_DAY)
  if (s.week) s.week.picks.length = min(s.week.picks.length, 1)
  s.best = max(s.best, s.streak)
  let dirty = false
  function save() {
    if (!dirty) return
    dirty = false
    try { storage?.setItem(GOALS_KEY, JSON.stringify({ v: 1, ...s, paid: [...s.paid] })) } catch { dirty = true }
  }
  const touch = () => { dirty = true }
  const view = (p) => { const t = byId.get(p.id); return { ...t, have: min(t.n, p.have), of: t.n, done: p.done, pay: WEEKS.includes(t) ? t.pay : pays(t), pinned: s.pin === p.id } }
  const pays = (t) => round((t.pay * rateOf(max(1, s.streak + (anyDone() ? 0 : 1)))) / 50) * 50
  const anyDone = () => !!s.today?.picks.some((p) => p.done)
  const weekOf = (d) => floor(d / 7)

  const goals = {
    refresh(who) {
      // He is only looked at when there is something to draw: that takes a walk through all his books.
      const d = floor(day()), t = played(), out = { day: false, week: false }
      let known = null
      const state = () => (known ??= (typeof who === 'function' ? who() : who) ?? {})
      // The seconds played are saved by somebody else: when they were lost, the wait starts from here.
      for (const l of [s.today, s.week]) if (l && l.at > t) { l.at = t; touch() }
      if (!s.today || (d > s.today.day && t - s.today.at >= FRESH)) {
        if (s.today) {
          // Yesterday counts when one thing was done. Once in SPARE lists a day off is nobody's business.
          if (!anyDone() && s.streak) { if (s.lists - s.missed >= SPARE) s.missed = s.lists; else s.streak = 0 }
          s.before = [s.today.picks.map((p) => p.id), ...s.before].slice(0, APART - 1)
        }
        s.today = { day: d, at: t, picks: (!s.lists && (state().minutes ?? 0) < 30 ? FIRST_DAY : draw(state(), s.seed + ':' + d, s.before.flat())).map((id) => ({ id, have: 0, done: false })) }
        s.lists++
        s.swapped = s.all = false
        out.day = true
      } else if (s.today.picks.length < A_DAY) {
        for (const id of draw(state(), s.seed + ':' + d, s.before.flat().concat(s.today.picks.map((p) => p.id)), A_DAY - s.today.picks.length)) if (!s.today.picks.some((p) => p.id === id)) { s.today.picks.push({ id, have: 0, done: false }); out.day = true }
      }
      if (!s.week || !s.week.picks.length || (weekOf(d) > weekOf(s.week.day) && t - s.week.at >= FRESH_WEEK)) {
        if (s.week?.picks[0]) s.last = [s.week.picks[0].id, ...s.last].slice(0, 2)
        const id = drawWeek(state(), s.seed + ':w' + weekOf(d), s.last)
        s.week = { day: d, at: t, picks: id ? [{ id, have: 0, done: false }] : [] }
        out.week = !!id
      }
      if (out.day || out.week) {
        if (s.pin && ![...s.today.picks, ...s.week.picks].some((p) => p.id === s.pin && !p.done)) s.pin = null
        s.pin ??= s.today.picks.find((p) => !p.done)?.id ?? null
        touch()
        save()
      }
      return out
    },
    note(name, n = 1) {
      if (!(n > 0)) return []
      const news = []
      for (const [l, week] of [[s.today, false], [s.week, true]]) for (const p of l?.picks ?? []) {
        const t = byId.get(p.id)
        if (p.done || t.event !== name) continue
        p.have = min(t.n, p.have + n)
        touch()
        if (p.have < t.n - 1e-6) continue
        const first = !week && !anyDone()
        const pay = week ? t.pay : pays(t)
        p.done = true
        s.done++
        if (first) { s.streak++; s.best = max(s.best, s.streak) }
        // The next one that is still open goes on the screen.
        if (s.pin === p.id) s.pin = [...s.today.picks, ...(s.week?.picks ?? [])].find((q) => !q.done)?.id ?? null
        const all = !week && !s.all && s.today.picks.length === A_DAY && s.today.picks.every((q) => q.done)
        if (all) s.all = true
        news.push({ task: view(p), pay, week, streak: first ? s.streak : 0, all: all ? ALL : 0 })
      }
      if (news.length) save()
      return news
    },
    get today() { return (s.today?.picks ?? []).map(view) },
    get week() { const p = s.week?.picks[0]; return p ? { ...view(p), left: max(0, (weekOf(s.week.day) + 1) * 7 - floor(day())) } : null },
    pin(id) {
      s.pin = s.pin === id || !goals.today.concat(goals.week ?? []).some((t) => t.id === id && !t.done) ? null : id
      touch(); save()
      return s.pin
    },
    get pinned() { const p = [...(s.today?.picks ?? []), ...(s.week?.picks ?? [])].find((q) => q.id === s.pin && !q.done); return p ? view(p) : null },
    get canSwap() { return !s.swapped },
    swap(id, state) {
      const i = s.today?.picks.findIndex((p) => p.id === id && !p.done) ?? -1
      if (s.swapped || i < 0) return false
      const now = s.today.picks.map((p) => p.id), kinds = s.today.picks.filter((p) => p.id !== id).map((p) => byId.get(p.id).kind)
      const open = order(TASKS.filter((t) => fits(t, state) && !now.includes(t.id) && !s.before.flat().includes(t.id)), s.seed + ':swap' + s.today.day)
      const other = open.find((t) => !kinds.includes(t.kind)) ?? open[0]
      if (!other) return false
      s.today.picks[i] = { id: other.id, have: 0, done: false }
      s.swapped = true
      if (s.pin === id) s.pin = other.id
      touch(); save()
      return true
    },
    get streak() { return s.streak }, get best() { return s.best }, get rate() { return rateOf(s.streak) },
    get next() { return STREAKS.find((x) => s.streak < x.at) ?? null },
    get spare() { return s.lists - s.missed >= SPARE },
    get done() { return s.done },
    get hints() { return s.hints }, set hints(on) { s.hints = !!on; touch(); save() },
    paid: (id) => s.paid.has(id),
    pay(ids) { for (const id of ids) s.paid.add(id); if (ids.length) { touch(); save() } },
    save,
  }
  return goals
}
