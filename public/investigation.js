// The investigation: KSS quietly building a case on Sbu. The docket (wanted.js) is what is on record; this
// is the work behind it, and Sbu is never told it has started. It shows itself only sideways:
//   asking   people text him that someone was asking about him; passers-by say so when he stops
//   tail     an undercover car (cars3d buildCar(build, { covert })) follows him when he is cruising
//   friends  his friends are questioned: some warn him, and one has been turned and texts things that
//            are slightly off (his full name, an exact time, a plate, where he sleeps)
//   closing  tails change cars; when the file is full a warrant is served
// The file is six kinds of evidence on a board (KINDS), up to three pins each. What he does pins one of them; each has its
// own answer that takes it down again (CURE). He sees only what he has found out.
// The file fills with his docket level, shootings, chases, what a tail sees and what he tells the turned
// friend; it drains only slowly, and never below what his docket keeps it at. Pure logic: no DOM.
//
//   const inv = createInvestigation(localStorage, { random })
//   inv.note(name, detail)    'shooting' | 'shot-unit' | 'shot-person' | 'shot-officer' (wanted.js SHOOTINGS),
//                             'escaped' { peak }, 'busted', 'takedown', 'hot-job', 'rammed-unit'  ->  news[]
//   inv.frame(dt, ctx)        every frame  ->  news[]
//       ctx { docket: wanted level 0..5, marked: docket.marked, cruising: driving with no chase, chase: stars
//             > 0, race, story: no tails in either, stopped: still for a while, people: people near }
//   inv.spotted() / inv.lost() / inv.followed({ hideout })   from the host's Tail (roam.js)  ->  news[]
//   inv.reply(id, choice)     answer a message (choice: one of its replies' ids; hint: what it risks)  ->  news[]
//   inv.read(id)              mark a message read
//   inv.tipoff()              what the bent dispatcher can say: { tail, line } (corruption.js 'tipoff')
//   inv.overheard()           a passer-by's remark when Sbu stops near people, or null (stage 1 and up)
//   inv.board                 [{ id, name, pins, cure }] the six kinds of evidence. pins: 0 to 3 as he last saw it, or null
//   inv.glance(kinds)         he sees the board, or so much of it: a list of kinds, or how many of them
//   inv.look({ vehicle, paint, plate }, day)   how his car looks now  ->  the kinds of evidence that no longer fit
//   inv.spent(amount) / inv.laid(day)          money out in one go; he lay low somewhere
//   inv.morning(day, { armed })                once a day: what a quiet life takes off the board  ->  kinds
//   inv.burner()              another number: the friend who was turned is cut off  ->  their name, or null
//   inv.loyal                 friends who would warn him    inv.raid   the warrant is signed for the next dawn
//   inv.raidOver()            it has been and gone: seven pins are left
//   inv.state                 { file, stage, title, tail: { on, car, since } | null, turned, revealed }
//   inv.inbox                 [{ id, from, text, at, weird, replies, answered, read }], oldest first
//   inv.unread                messages not yet read
//
// News:
//   { type: 'message', message }                      a text for phone.js
//   { type: 'tail-start', car: { vehicle, paint, name }, gap: [min, max] }   spawn a covert car behind
//   { type: 'tail-swap', car, gap }                   the next car takes over (the old one peels off)
//   { type: 'tail-end', why: 'stint' | 'chase' | 'spotted' | 'lost' | 'race' | 'followed' }
//   { type: 'tail-made', line }                       Sbu notices (a subtitle in his voice)
//   { type: 'hideout-burnt', hideout }                hideouts.js burn(id): the tail saw him go in
//   { type: 'warrant' }                               the case is made: the host serves it (a raid)
//   { type: 'ambush', about } { type: 'decoy' }       what he told the turned friend: the truth, or a lie
//   { type: 'stage', stage, id }                      the case moved on (for tests and tools: never shown)
//
// All names are the saga's cast (saga.js); every message is invented, and none is rated above clean.
import { vehicles } from './model.js'

const { min, max, floor: floor_ } = Math
export const KEY = 'need-for-kassie:investigation:1'
export const STAGES = [
  { id: 'quiet', file: 0 },
  { id: 'asking', file: 12 },
  { id: 'tail', file: 30 },
  { id: 'friends', file: 55 },
  { id: 'closing', file: 80 },
]
export const FULL = 100
export const GAP = [60, 150] // metres along the player's trail
// File points for what Sbu does.
export const POINTS = {
  shooting: 10, 'shot-unit': 18, 'shot-person': 25, 'shot-officer': 30,
  busted: 4, takedown: 2, 'hot-job': 3, 'rammed-unit': 2,
  honest: 8, followed: 12, tailMinute: 2,
}

// The board: a sixth of the file each, three pins to a kind.
export const KINDS = [
  { id: 'plates', name: 'Number plates', cure: 'New plates on the car' },
  { id: 'car', name: 'The car', cure: 'Another colour' },
  { id: 'hideouts', name: 'Where he hides', cure: 'Two days without lying low' },
  { id: 'friends', name: 'Friends', cure: 'A new phone, or no answer' },
  { id: 'money', name: 'Money', cure: 'Spend it in small amounts, under R25 000 at a time' },
  { id: 'shells', name: 'Shells', cure: 'A day without the pistol in the car' },
]
export const PINS = 3, SHARE = FULL / KINDS.length, PIN = SHARE / PINS
export const LEFT = 7 // pins on the board after a raid
export const BIG = 25000 // spent in one go, it is noticed
const KIND = { shooting: 'shells', 'shot-unit': 'shells', 'shot-person': 'shells', 'shot-officer': 'shells', busted: 'car', takedown: 'car', 'hot-job': 'money', 'rammed-unit': 'car', escaped: 'plates' }
const ROUND = 3400 // seconds before another friend is turned: about a day of the game

// The cars a tail drives: everyday bodies, everyday colours.
export const TAIL_CARS = [9, 9, 1, 3, 11]
export const TAIL_PAINTS = [['#5b6068', 'grey'], ['#9aa0a8', 'silver'], ['#d8dbde', 'white'], ['#1f2a3d', 'navy'], ['#16181c', 'black'], ['#4a1c22', 'maroon']]

// People who tell him someone was asking (stage 1 and up).
const ASKING = [
  ['Bra Zakes', 'Sbu. Somebody at the rank this morning asking which car you drive now. Not a regular. Clean shoes.', 'car'],
  ['Mama Sugar', 'A lady bought one lollipop with a R200 note and asked about the boy with the loud car. She did not want her change.', 'car'],
  ['Lucky', 'some oke with a notebook was by the garage asking what time u open. said hes from insurance. insurance doesnt sit in a car 3 hours', 'hideouts'],
  ['Auntie Palesa', 'A man phoned the shop and asked for you by your full name. Nobody calls you that but me.', 'friends'],
  ['Lerato', 'Someone at the parts market asked if I know you. I said everybody knows you. Was that the right answer?', 'friends'],
  ['Zee Dube', 'Guy at the Tembisa meet was asking who builds your engines. Never seen him race. Never seen him smile either.', 'car'],
  ['Mama Sugar', 'Two men had tea at my table and wrote down number plates for an hour. They paid with a slip. Who asks for a slip for tea?', 'plates'],
  ['Bra Zakes', 'There is a new marshal at the rank. He does not know one hand sign, but he knows your number plate by heart.', 'plates'],
  ['Lerato', 'A woman wanted copies of every invoice with your name on it. I gave her the one for a wiper blade.', 'money'],
  ['Zee Dube', 'Someone is paying for photos of cars at the meets. Good money. Only blurry ones of yours so far.', 'plates'],
  ['Lucky', 'bra a guy in the bottle store asked where a person could park a car quietly around here. i said church', 'hideouts'],
  ['Auntie Palesa', 'The bank lady at my church says somebody asked how a boy who fixes taxis buys what you buy.', 'money'],
  ['Mama Sugar', 'They were on their knees by the bus stop with little plastic bags, picking up shells. Not the kind from Durban.', 'shells'],
  ['Bra Zakes', 'A man showed the drivers a drawing of you. It looks like my nephew. My nephew is very upset.', 'friends'],
  ['Lerato', 'The scrapyard called. Somebody bought your old bumper. Just the bumper. Who buys a bumper and asks for a bag?', 'car'],
  ['Zee Dube', 'Heard there is a map with pins in it somewhere in town and you are most of the pins.', 'hideouts'],
  ['Lucky', 'they asked my cousin at the range who buys that size of bullet. he said everybody. he was sweating tho', 'shells'],
  ['Auntie Palesa', 'A young man came to read the meter. We have prepaid, Sibusiso. He looked at your photo for a long time.', 'friends'],
]
// Friends who were questioned and what that tells him about the board.
const HINT = { 'Zee Dube': 'car', 'Bra Zakes': 'plates', Lerato: 'money', Lucky: 'hideouts', 'Auntie Palesa': 'friends' }
// Friends who were questioned and tell him so (stage 3 and up).
const WARNINGS = {
  'Zee Dube': 'They pulled me over in Tembisa and asked about you for an hour. Told them nothing. They know about the races.',
  'Bra Zakes': 'Two men sat at my rank all morning and never took a taxi. They asked my marshals your name.',
  Lerato: 'KSS phoned the shop asking what parts you buy. I said cash customers only, no names.',
  Lucky: 'two okes asked Mama Sugar about u. she sold them sweets lol. they didnt eat them',
  'Auntie Palesa': 'A man came to the tyre shop asking if you still stay with me. I said I don\u2019t know any Sbu. Who is he, Sibusiso?',
}
export const FRIENDS = Object.keys(WARNINGS)
// The turned friend's texts: each slightly off. honest pins what it is about
// and has somebody wait there; a lie sends them the wrong way; ask may get a confession. The last word is the kind of evidence.
const PROBES = {
  'Zee Dube': [
    ['Hey Sibusiso. Where are you sleeping these days? Want to drop something off.', 'At Auntie\u2019s in Orlando. Come by.', 'Durban for the month, bru.', 'Since when do you call me Sibusiso?', 'hideouts'],
    ['What time do you leave the garage at night? Exactly. Want to race you home lol', 'Around ten, most nights.', 'I don\u2019t keep times.', 'Why do you need it exact?', 'hideouts'],
    ['Yo. New guy wants to buy a car like yours. What colour is it now, and what is on the plate? Exact plate bru.', 'White. Plate is still the same.', 'Sold it. I take the bus.', 'You have ridden in it. You know the colour.', 'plates'],
    ['Need to stash something heavy for a night. Where do you put yours? Give me the address, written out.', 'The parkade. Second floor, at the back.', 'I keep nothing, bru.', 'Written out? Who writes things out?', 'hideouts'],
  ],
  'Bra Zakes': [
    ['Morning my brother. For the rank book: the plate on the car you drive now. The full plate please.', 'KX 24 FT GP, Bra.', 'Changed cars. I\u2019ll tell you.', 'The rank book never needed my plate.', 'plates'],
    ['Who are you working with these days? Names. I need to know who comes onto my ranks.', 'Same people as always.', 'Nobody. I work alone.', 'You never asked for names before, Bra.', 'friends'],
    ['My brother, a man here wants to pay you in cash. How much do you keep at home? He must bring the same.', 'About fifty, Bra. In the freezer.', 'I use the bank like everybody.', 'What man pays by matching, Bra?', 'money'],
    ['Greetings. The marshals want to know when you sleep, so that they do not call. What street do you park in?', 'Behind the workshop, after midnight.', 'I park at the police station. Safest place.', 'The marshals never cared before, Bra.', 'hideouts'],
  ],
  Lerato: [
    ['New number, save it. Are you racing Friday? Where exactly, and what time? The sponsors need it exact.', 'Friday, the usual spot, after ten.', 'Not racing this week.', 'Why the new number?', 'friends'],
    ['Can you send me photos of everything in your boot? For the insurance on the sponsor car.', 'Sending now.', 'The boot is empty.', 'Insurance never wanted photos before.', 'money'],
    ['Quick one for the books: how did you pay for the last car? Cash? From whom did the cash come?', 'Cash. From the night work.', 'My auntie won a raffle.', 'You do my books. You tell me.', 'money'],
    ['The workshop needs your car for an hour tonight. Which colour is it since last week, so that they find it?', 'Same as always, the loud one.', 'It is green now. Very green.', 'They have had it on the lift four times, Lerato.', 'car'],
  ],
  Lucky: [
    ['bru the thing from last week, where did u put it? asking for a friend', 'Under the seat, where else.', 'What thing?', 'Which friend, Lucky?', 'hideouts'],
    ['where u at right now? exact street pls', 'Main Road, by the garage.', 'Home.', 'Why exact?', 'hideouts'],
    ['bru do u still have the thing that goes bang. asking bc my uncle wants to see 1', 'In the glovebox, tell him to relax.', 'Never had one. Allergic.', 'You do not have an uncle, Lucky.', 'shells'],
    ['whats ur number plate again i want to get it as a tattoo', 'KX 24 FT GP. Send a photo.', 'I drive without one. Very modern.', 'A tattoo. Of my plate.', 'plates'],
  ],
  'Auntie Palesa': [
    ['Sibusiso this is Auntie. Please write down for me every place you go at night. Every place. So I don\u2019t worry.', 'Auntie, the garage and the ranks.', 'Only home, Auntie.', 'Auntie, who is with you right now?', 'hideouts'],
    ['Your cousin\u2019s friend wants to know which cars you fixed this month, and which were from the races. He is just interested.', 'Three, Auntie. Two from the races.', 'Only taxis.', 'Which cousin, Auntie?', 'car'],
    ['Sibusiso, who are your friends now? Please give name and surname. I want to pray for them one by one.', 'Zee and Lucky, Auntie. You know them.', 'I only have you, Auntie.', 'Since when does prayer need a surname?', 'friends'],
    ['My child, I found bullets when I did the washing. How many must there be? I want to count them.', 'There should be twelve, Auntie.', 'Those are for the sewing machine.', 'You have not done my washing since I was nineteen.', 'shells'],
  ],
}
const CONFESS = {
  'Zee Dube': 'Sorry. They pulled me over with a boot full of parts. Help them or I\u2019m done, they said. Deleting this number. Stay off the N1 for a while.',
  'Bra Zakes': 'Forgive an old man, my brother. They came to the rank with papers. They have your plate already. Watch who sits in a car too long.',
  Lerato: 'They froze the sponsor account until I answered some questions. I\u2019m sorry. Don\u2019t text the new number again.',
  Lucky: 'ok ok they got me with stuff on me. they said text u. sorry bru. delete this',
  'Auntie Palesa': 'There is a lady from KSS in my kitchen drinking my tea. She told me to send those. I\u2019m sorry, my child. Come home when it is quiet.',
}
const SHRUG = ['Haha relax, just asking.', 'Eish, forget it.', 'Just curious man.']
const SEEN_TAIL = [
  ['Zee Dube', 'Was that a {car} behind you on the way out? It took every turn you took.'],
  ['Lucky', 'bru theres a {car} parked across from the garage again. same 1 as yesterday'],
  ['Bra Zakes', 'A {car} followed you out of the rank. It didn\u2019t pick anybody up.'],
  ['Mama Sugar', 'There was a {car} across the road all through your lunch. He ate nothing. I do not trust a man who eats nothing.'],
  ['Lerato', 'You just went past the shop, and then a {car} did, slowly, twice.'],
  ['Zee Dube', 'Bru, a {car} is doing your exact line. Badly.'],
  ['Lucky', 'yo the {car} behind u has 2 aerials. who listens to 2 radios'],
  ['Auntie Palesa', 'Who is your friend in the {car}? He never comes in to greet.'],
  ['Bra Zakes', 'My driver says a {car} let him in at the robot, behind you. Nobody lets a taxi in. That is KSS.'],
]
const OVERHEARD = [
  'Is that him? The one they were asking about?',
  'That\u2019s the car. The man with the notebook described that car.',
  'Shame, they were asking about you at the shops, bhuti.',
  'Don\u2019t stand by him. They\u2019re watching him.',
  'My cousin got R50 for telling them about that car. I got nothing.',
  'Look away. Look away. No, not like that.',
  'He is shorter than on the drawing.',
  'They had his plate on a piece of cardboard, bhuti. Cardboard.',
  'I told them he is a nice boy. They wrote down “nice boy”.',
  'Two of them slept in a car on our corner. One snores.',
  'If he asks, we sell tomatoes.',
  'That one owes me nothing and I have seen nothing. Next.',
  'My uncle says there is a whole wall with string on it.',
  'They asked what he eats. Why would they want to know what he eats?',
  'Take his picture. No. Yes. No, put it away.',
  'He greeted me once. Now I have to go and make a statement.',
]
const MADE = ['Same car. Three turns now.', 'That car again. Nobody drives like that by accident.', 'Ja. I see you.']

const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const num = (v, d = 0) => (Number.isFinite(+v) ? +v : d)
const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

export function stageOf(file) {
  let s = 0
  STAGES.forEach((st, i) => { if (file >= st.file) s = i })
  return s
}
// The floor the file cannot drain through: what the docket keeps open.
export const floorOf = (docket = 0, marked = 0) => clamp(num(docket) * 11 + num(marked) * 5, 0, 85)

export function createInvestigation(storage = memory(), { random = Math.random } = {}) {
  const pick = (list) => list[Math.floor(random() * list.length) % list.length]
  let s = { ev: Object.fromEntries(KINDS.map((k) => [k.id, 0])), eased: 0, known: {}, used: {}, gone: [], rest: 0, raid: false, look: null, laid: null, day: null, shots: false, big: false, turned: null, revealed: false, probes: {}, inbox: [], seq: 0, warned: [] }
  const total = () => Math.round(KINDS.reduce((a, k) => a + s.ev[k.id], 0) * 1e6) / 1e6, pins = (id) => min(PINS, floor_(s.ev[id] / PIN + 1e-6))
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? 'null')
    if (v && typeof v === 'object') {
      // An older game knew only one number: it goes over the whole board.
      const file = clamp(num(v.file), 0, FULL), ev = v.ev && typeof v.ev === 'object' ? v.ev : null
      for (const k of KINDS) s.ev[k.id] = clamp(ev ? num(ev[k.id]) : file / KINDS.length, 0, SHARE)
      s.eased = clamp(num(v.eased), 0, FULL)
      if (v.known && typeof v.known === 'object') for (const k of KINDS) if (Number.isInteger(v.known[k.id])) s.known[k.id] = clamp(v.known[k.id], 0, PINS)
      if (v.used && typeof v.used === 'object') for (const p of ['asking', 'seen', 'heard']) if (Array.isArray(v.used[p])) s.used[p] = v.used[p].filter(Number.isInteger)
      s.gone = Array.isArray(v.gone) ? v.gone.filter((f) => FRIENDS.includes(f)) : []
      s.rest = clamp(num(v.rest), 0, ROUND)
      s.raid = !!v.raid
      s.look = v.look && typeof v.look === 'object' ? v.look : null
      for (const k of ['laid', 'day']) if (Number.isFinite(v[k])) s[k] = v[k]
      s.shots = !!v.shots
      s.big = !!v.big
      s.turned = FRIENDS.includes(v.turned) ? v.turned : null
      s.revealed = !!v.revealed
      s.probes = v.probes && typeof v.probes === 'object' ? v.probes : {}
      s.inbox = Array.isArray(v.inbox) ? v.inbox.filter((m) => m && typeof m.text === 'string').slice(-40) : []
      s.seq = Math.max(num(v.seq), ...s.inbox.map((m) => num(m.id)), 0)
      s.warned = Array.isArray(v.warned) ? v.warned.filter((f) => FRIENDS.includes(f)) : []
    }
  } catch {}
  const save = () => { try { storage.setItem(KEY, JSON.stringify({ ...s, file: total() })) } catch {} }
  // Run-time only: the clocks and the tail.
  let clock = 0, nextAsk = 90 + random() * 120, nextFriend = 150 + random() * 150, cruise = 0
  let wait = 60 + random() * 120, tail = null, burnt = 0, floor = 0, stageNow = stageOf(total()), saved = 0

  // Pins of one kind; what no longer fits on its corner of the board goes where there is least.
  function put(kind, points) {
    while (points > 1e-6) {
      const id = kind && s.ev[kind] < SHARE ? kind : KINDS.reduce((a, k) => (s.ev[k.id] < s.ev[a] ? k.id : a), KINDS[0].id)
      const n = min(points, SHARE - s.ev[id])
      if (n <= 1e-9) return
      s.ev[id] += n
      points -= n
      kind = null
    }
  }
  function drain(points) {
    while (points > 1e-6) {
      const id = KINDS.reduce((a, k) => (s.ev[k.id] > s.ev[a] ? k.id : a), KINDS[0].id), n = min(points, s.ev[id])
      if (n <= 1e-9) return
      s.ev[id] -= n
      points -= n
    }
  }
  function add(points, news, kind = null) {
    put(kind, points)
    moved(news)
  }
  // An answer to one kind of evidence: so many pins come down, and what the docket keeps open leaves them down for a while.
  function ease(kind, n) {
    const off = min(s.ev[kind], n * PIN)
    if (off <= 0) return false
    s.ev[kind] -= off
    s.eased = min(FULL, s.eased + off)
    if (s.known[kind] !== undefined) s.known[kind] = min(s.known[kind], pins(kind))
    moved([])
    return true
  }
  const see = (kind) => { s.known[kind] = pins(kind) }
  // One of a pool that has not been used yet; when they have all been, it starts again.
  function fresh(pool, list, ok = () => true) {
    const used = s.used[pool] ?? [], all = list.map((_, i) => i).filter((i) => ok(list[i]))
    let left = all.filter((i) => !used.includes(i))
    if (!left.length) { s.used[pool] = []; left = all }
    const i = pick(left)
    s.used[pool] = [...(s.used[pool] ?? []), i]
    return list[i]
  }
  // drift: the slow creep of frame(), saved every few seconds rather than every frame.
  function moved(news, drift = false) {
    const st = stageOf(total())
    let changed = !drift
    if (st !== stageNow) {
      if (st > stageNow) news.push({ type: 'stage', stage: st, id: STAGES[st].id })
      stageNow = st
      changed = true
    }
    if (st >= 3 && !s.turned && s.rest <= 0) {
      // Rather one who has not just told him that somebody was asking.
      const free = FRIENDS.filter((f) => !s.gone.includes(f)), silent = free.filter((f) => !s.inbox.some((m) => m.from === f)), left = silent.length ? silent : free
      s.turned = pick(left.length ? left : FRIENDS)
      changed = true
    }
    if (total() >= FULL - 1e-6) {
      // Signed once: until the raid has been, nothing more comes of a full board.
      if (!s.raid) news.push({ type: 'warrant' })
      s.raid = true
      // The case goes on after a warrant: back to where tails swap, never to nothing.
      drain(total() - Math.max(STAGES[4].file - 10, floor))
      stageNow = stageOf(total())
      changed = true
    }
    if (changed || clock - saved > 5) { saved = clock; save() }
  }
  function text(from, body, extra = {}) {
    const message = { id: ++s.seq, from, text: body, at: Date.now(), weird: false, read: false, ...extra }
    s.inbox.push(message)
    if (s.inbox.length > 40) s.inbox.splice(0, s.inbox.length - 40)
    save()
    return { type: 'message', message }
  }
  const carOf = () => {
    const vehicle = pick(TAIL_CARS), [paint, colour] = pick(TAIL_PAINTS)
    return { vehicle, paint, name: `${colour} ${vehicles[vehicle]?.name.split(' ')[0] ?? 'car'}` }
  }
  function endTail(why, news) {
    if (!tail) return news
    tail = null
    news.push({ type: 'tail-end', why })
    return news
  }

  return {
    get state() {
      return { file: total(), stage: stageNow, title: STAGES[stageNow].id, tail: tail && { on: true, car: tail.car, since: tail.age }, turned: s.turned, revealed: s.revealed }
    },
    get inbox() { return s.inbox.map((m) => ({ ...m })) },
    get unread() { return s.inbox.filter((m) => !m.read).length },
    note(name, detail = {}) {
      const news = []
      if (name === 'escaped') add(Math.max(0, num(detail.peak) - 2) * 2, news, KIND.escaped)
      else if (POINTS[name] && !['honest', 'followed', 'tailMinute'].includes(name)) { if (KIND[name] === 'shells') s.shots = true; add(POINTS[name], news, KIND[name]) }
      return news
    },
    frame(dt, ctx = {}) {
      const news = []
      const step = clamp(num(dt), 0, 5)
      if (!step) return news
      clock += step
      s.eased = Math.max(0, s.eased - step / 150)
      floor = Math.max(0, floorOf(ctx.docket, ctx.marked) - s.eased)
      // After one friend is found out or cut off, it takes them a day to turn the next one.
      if (s.rest > 0 && (s.rest -= step) <= 0) { s.rest = 0; s.turned = null; s.revealed = false }
      // The case drifts up to what the docket keeps open, and only slowly back down to it.
      const file = total()
      if (file < floor) put(null, Math.min(floor - file, step / 20))
      else if (file > floor && !tail) drain(Math.min(file - floor, step / 90))
      moved(news, true)
      const stage = stageNow
      if (burnt > 0) burnt = Math.max(0, burnt - step)
      // The tail: never in a chase, a race or a story drive.
      if (tail) {
        tail.age += step
        tail.logged += step
        if (ctx.chase) endTail('chase', news)
        else if (ctx.race || ctx.story) endTail('race', news)
        else {
          if (tail.logged >= 60) { tail.logged -= 60; add(POINTS.tailMinute, news, 'car') }
          if (tail.age >= tail.stint) {
            if (stage >= 4 && random() < 0.6) {
              tail.car = carOf(); tail.age = 0; tail.stint = 120 + random() * 180
              news.push({ type: 'tail-swap', car: tail.car, gap: GAP })
            } else endTail('stint', news)
          } else if (!tail.told && tail.age > 60 && stage >= 2) {
            tail.told = true
            if (random() < 0.15) {
              const [from, line] = fresh('seen', SEEN_TAIL, ([f]) => f !== s.turned || s.revealed)
              news.push(text(from, line.replace('{car}', tail.car.name)))
            }
          }
        }
      }
      cruise = ctx.cruising && !ctx.chase && !ctx.race && !ctx.story ? cruise + step : 0
      if (!tail && stage >= 2 && burnt <= 0 && cruise >= 25) {
        wait -= step
        if (wait <= 0) {
          tail = { car: carOf(), age: 0, logged: 0, stint: 120 + random() * 180, told: false }
          wait = stage >= 4 ? 30 + random() * 90 : 60 + random() * 180
          news.push({ type: 'tail-start', car: tail.car, gap: GAP })
        }
      }
      // Texts: never in the middle of a chase.
      if (!ctx.chase && stage >= 1 && clock >= nextAsk) {
        nextAsk = clock + 180 + random() * 180
        const [from, line, kind] = fresh('asking', ASKING, ([f]) => f !== s.turned || s.revealed)
        see(kind)
        news.push(text(from, line))
      }
      if (!ctx.chase && stage >= 3 && clock >= nextFriend) {
        nextFriend = clock + (stage >= 4 ? 180 : 240) + random() * 180
        const used = s.probes[s.turned] ?? 0
        if (s.turned && !s.revealed && used < PROBES[s.turned].length && random() < 0.6) {
          const [line, honest, lie, ask, kind] = PROBES[s.turned][used]
          s.probes[s.turned] = used + 1
          news.push(text(s.turned, line, { weird: true, kind, replies: [{ id: 'honest', text: honest, hint: 'The truth' }, { id: 'lie', text: lie, hint: 'Send them the wrong way' }, { id: 'ask', text: ask, hint: 'Ask back' }] }))
        } else {
          const left = FRIENDS.filter((f) => f !== s.turned && !s.warned.includes(f))
          if (left.length) {
            const from = pick(left)
            s.warned.push(from)
            see('friends')
            see(HINT[from])
            news.push(text(from, WARNINGS[from]))
          }
        }
      }
      return news
    },
    spotted() {
      const news = []
      if (!tail) return news
      endTail('spotted', news)
      news.push({ type: 'tail-made', line: pick(MADE) })
      burnt = 480
      return news
    },
    lost() {
      const news = []
      if (tail) { endTail('lost', news); burnt = 120 }
      return news
    },
    followed({ hideout } = {}) {
      const news = []
      if (!tail) return news
      if (hideout != null) news.push({ type: 'hideout-burnt', hideout })
      add(POINTS.followed, news, 'hideouts')
      endTail('followed', news)
      return news
    },
    reply(id, choice) {
      const news = []
      const m = s.inbox.find((x) => x.id === id)
      if (!m || !m.replies || m.answered) return news
      const r = m.replies.find((x) => x.id === choice)
      if (!r) return news
      m.answered = choice
      m.read = true
      if (choice === 'honest') {
        add(POINTS.honest, news, m.kind ?? 'friends')
        news.push({ type: 'ambush', about: m.kind ?? 'friends' })
      } else if (choice === 'lie') {
        endTail('decoy', news)
        burnt = Math.max(burnt, 480)
        news.push({ type: 'decoy' })
      }
      else if (choice === 'ask') {
        if (random() < 0.55 && m.from === s.turned) {
          s.revealed = true
          s.gone = [...s.gone, m.from].slice(-3)
          s.rest = ROUND
          see('friends')
          news.push(text(m.from, CONFESS[m.from]))
        } else news.push(text(m.from, pick(SHRUG), { weird: m.from === s.turned }))
      }
      save()
      return news
    },
    read(id) {
      const m = s.inbox.find((x) => x.id === id)
      if (m && !m.read) { m.read = true; save() }
    },
    tipoff() {
      if (tail) return { tail: tail.car, line: `There\u2019s a ${tail.car.name} on you. Unmarked, a few cars back. You didn\u2019t hear it from me.` }
      if (stageNow >= 2) return { tail: null, line: 'Nobody on you right now. But your name is on a board in Marshalltown.' }
      return { tail: null, line: 'Your name doesn\u2019t come up. Yet.' }
    },
    overheard() {
      return stageNow >= 1 && random() < 0.5 ? fresh('heard', OVERHEARD) : null
    },
    get board() { return KINDS.map((k) => ({ ...k, pins: s.known[k.id] ?? null })) },
    get raid() { return s.raid },
    get loyal() { return FRIENDS.filter((f) => f !== s.turned && !s.gone.includes(f)) },
    glance(kinds = KINDS.length) {
      const list = Array.isArray(kinds) ? kinds : KINDS.map((k) => k.id).sort((a, b) => (s.known[a] === undefined ? 0 : 1) - (s.known[b] === undefined ? 0 : 1) || s.ev[b] - s.ev[a]).slice(0, kinds)
      list.forEach(see)
      save()
      return list
    },
    look(now, day = 0) {
      const was = s.look, out = []
      s.look = { ...now, painted: was?.painted ?? null, plated: was?.plated ?? null }
      if (!was) { save(); return out }
      // Another car altogether does not match either. Once a day each: they are not that stupid.
      if ((was.paint !== now.paint || was.vehicle !== now.vehicle) && was.painted !== day && ease('car', 1)) { out.push('car'); s.look.painted = day }
      if (was.plate !== now.plate && was.vehicle === now.vehicle && was.plated !== day && ease('plates', 2)) { out.push('plates'); s.look.plated = day }
      if (was.paint !== now.paint || was.vehicle !== now.vehicle || was.plate !== now.plate) save()
      return out
    },
    spent(amount) {
      const news = []
      if (!(amount >= BIG)) return news
      s.big = true
      if (stageNow >= 1) add(min(6, (amount / BIG) * 2), news, 'money')
      return news
    },
    laid(day) {
      const news = []
      if (s.laid !== day && stageNow >= 2) add(3, news, 'hideouts')
      s.laid = day
      save()
      return news
    },
    morning(day, { armed = false } = {}) {
      if (s.day === null || day <= s.day) { if (s.day === null) { s.day = day; save() } return [] }
      s.day = day
      const out = []
      if (!armed && !s.shots && ease('shells', 1)) out.push('shells')
      if (!s.big && ease('money', 1)) out.push('money')
      if (!(day - s.laid < 2) && ease('hideouts', 1)) out.push('hideouts')
      s.shots = s.big = false
      save()
      return out
    },
    burner() {
      const who = s.turned
      ease('friends', PINS)
      if (who) { s.gone = [...s.gone.filter((f) => f !== who), who].slice(-3); s.turned = null; s.revealed = false; s.rest = ROUND }
      // The number they had is gone: what waits for an answer will not get one.
      for (const m of s.inbox) if (m.replies && !m.answered) m.answered = 'late'
      save()
      return who
    },
    raidOver() {
      s.raid = false
      const off = max(0, total() - (LEFT + 0.01) * PIN)
      drain(off)
      s.eased = min(FULL, s.eased + off)
      for (const k of KINDS) see(k.id)
      moved([])
      save()
    },
  }
}
