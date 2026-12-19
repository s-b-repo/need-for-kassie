// The investigation: KSS quietly building a case on Sbu. The docket (wanted.js) is what is on record; this
// is the work behind it, and Sbu is never told it has started. It shows itself only sideways:
//   asking   people text him that someone was asking about him; passers-by say so when he stops
//   tail     an undercover car (cars3d buildCar(build, { covert })) follows him when he is cruising
//   friends  his friends are questioned: some warn him, and one has been turned and texts things that
//            are slightly off (his full name, an exact time, a plate, where he sleeps)
//   closing  tails change cars; when the file is full a warrant is served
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
//   inv.reply(id, choice)     answer a message (choice: one of its replies' ids)  ->  news[]
//   inv.read(id)              mark a message read
//   inv.tipoff()              what the bent dispatcher can say: { tail, line } (corruption.js 'tipoff')
//   inv.overheard()           a passer-by's remark when Sbu stops near people, or null (stage 1 and up)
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
//   { type: 'stage', stage, id }                      the case moved on (for tests and tools: never shown)
//
// All names are the saga's cast (saga.js); every message is invented, and none is rated above clean.
import { vehicles } from './model.js'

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

// The cars a tail drives: everyday bodies, everyday colours.
export const TAIL_CARS = [9, 9, 1, 3, 11]
export const TAIL_PAINTS = [['#5b6068', 'grey'], ['#9aa0a8', 'silver'], ['#d8dbde', 'white'], ['#1f2a3d', 'navy'], ['#16181c', 'black'], ['#4a1c22', 'maroon']]

// People who tell him someone was asking (stage 1 and up).
const ASKING = [
  ['Bra Zakes', 'Sbu. Somebody at the rank this morning asking which car you drive now. Not a regular. Clean shoes.'],
  ['Mama Sugar', 'A lady bought one lollipop with a R200 note and asked about the boy with the loud car. She did not want her change.'],
  ['Lucky', 'some oke with a notebook was by the garage asking what time u open. said hes from insurance. insurance doesnt sit in a car 3 hours'],
  ['Auntie Palesa', 'A man phoned the shop and asked for you by your full name. Nobody calls you that but me.'],
  ['Lerato', 'Someone at the parts market asked if I know you. I said everybody knows you. Was that the right answer?'],
  ['Zee Dube', 'Guy at the Tembisa meet was asking who builds your engines. Never seen him race. Never seen him smile either.'],
]
// Friends who were questioned and tell him so (stage 3 and up).
const WARNINGS = {
  'Zee Dube': 'They pulled me over in Tembisa and asked about you for an hour. Told them nothing. They know about the races.',
  'Bra Zakes': 'Two men sat at my rank all morning and never took a taxi. They asked my marshals your name.',
  Lerato: 'KSS phoned the shop asking what parts you buy. I said cash customers only, no names.',
  Lucky: 'two okes asked Mama Sugar about u. she sold them sweets lol. they didnt eat them',
  'Auntie Palesa': 'A man came to the tyre shop asking if you still stay with me. I said I don\u2019t know any Sbu. Who is he, Sibusiso?',
}
export const FRIENDS = Object.keys(WARNINGS)
// The turned friend's texts: each slightly off. honest feeds the file; lie does nothing; ask may get a confession.
const PROBES = {
  'Zee Dube': [
    ['Hey Sibusiso. Where are you sleeping these days? Want to drop something off.', 'At Auntie\u2019s in Orlando. Come by.', 'Durban for the month, bru.', 'Since when do you call me Sibusiso?'],
    ['What time do you leave the garage at night? Exactly. Want to race you home lol', 'Around ten, most nights.', 'I don\u2019t keep times.', 'Why do you need it exact?'],
  ],
  'Bra Zakes': [
    ['Morning my brother. For the rank book: the plate on the car you drive now. The full plate please.', 'KX 24 FT GP, Bra.', 'Changed cars. I\u2019ll tell you.', 'The rank book never needed my plate.'],
    ['Who are you working with these days? Names. I need to know who comes onto my ranks.', 'Same people as always.', 'Nobody. I work alone.', 'You never asked for names before, Bra.'],
  ],
  Lerato: [
    ['New number, save it. Are you racing Friday? Where exactly, and what time? The sponsors need it exact.', 'Friday, the usual spot, after ten.', 'Not racing this week.', 'Why the new number?'],
    ['Can you send me photos of everything in your boot? For the insurance on the sponsor car.', 'Sending now.', 'The boot is empty.', 'Insurance never wanted photos before.'],
  ],
  Lucky: [
    ['bru the thing from last week, where did u put it? asking for a friend', 'Under the seat, where else.', 'What thing?', 'Which friend, Lucky?'],
    ['where u at right now? exact street pls', 'Main Road, by the garage.', 'Home.', 'Why exact?'],
  ],
  'Auntie Palesa': [
    ['Sibusiso this is Auntie. Please write down for me every place you go at night. Every place. So I don\u2019t worry.', 'Auntie, the garage and the ranks.', 'Only home, Auntie.', 'Auntie, who is with you right now?'],
    ['Your cousin\u2019s friend wants to know which cars you fixed this month, and which were from the races. He is just interested.', 'Three, Auntie. Two from the races.', 'Only taxis.', 'Which cousin, Auntie?'],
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
]
const OVERHEARD = [
  'Is that him? The one they were asking about?',
  'That\u2019s the car. The man with the notebook described that car.',
  'Shame, they were asking about you at the shops, bhuti.',
  'Don\u2019t stand by him. They\u2019re watching him.',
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
  let s = { file: 0, turned: null, revealed: false, probes: {}, inbox: [], seq: 0, asked: [], warned: [] }
  try {
    const v = JSON.parse(storage.getItem(KEY) ?? 'null')
    if (v && typeof v === 'object') {
      s.file = clamp(num(v.file), 0, FULL)
      s.turned = FRIENDS.includes(v.turned) ? v.turned : null
      s.revealed = !!v.revealed
      s.probes = v.probes && typeof v.probes === 'object' ? v.probes : {}
      s.inbox = Array.isArray(v.inbox) ? v.inbox.filter((m) => m && typeof m.text === 'string').slice(-40) : []
      s.seq = Math.max(num(v.seq), ...s.inbox.map((m) => num(m.id)), 0)
      s.asked = Array.isArray(v.asked) ? v.asked.slice(-4) : []
      s.warned = Array.isArray(v.warned) ? v.warned.filter((f) => FRIENDS.includes(f)) : []
    }
  } catch {}
  const save = () => { try { storage.setItem(KEY, JSON.stringify(s)) } catch {} }
  // Run-time only: the clocks and the tail.
  let clock = 0, nextAsk = 90 + random() * 120, nextFriend = 150 + random() * 150, cruise = 0
  let wait = 60 + random() * 120, tail = null, burnt = 0, floor = 0, stageNow = stageOf(s.file), saved = 0

  function add(points, news) {
    s.file = clamp(s.file + points, 0, FULL)
    moved(news)
  }
  // drift: the slow creep of frame(), saved every few seconds rather than every frame.
  function moved(news, drift = false) {
    const st = stageOf(s.file)
    let changed = !drift
    if (st !== stageNow) {
      if (st > stageNow) news.push({ type: 'stage', stage: st, id: STAGES[st].id })
      stageNow = st
      if (st >= 3 && !s.turned) s.turned = pick(FRIENDS)
      changed = true
    }
    if (s.file >= FULL) {
      news.push({ type: 'warrant' })
      // The case goes on after a warrant: back to where tails swap, never to nothing.
      s.file = Math.max(STAGES[4].file - 10, floor)
      stageNow = stageOf(s.file)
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
      return { file: s.file, stage: stageNow, title: STAGES[stageNow].id, tail: tail && { on: true, car: tail.car, since: tail.age }, turned: s.turned, revealed: s.revealed }
    },
    get inbox() { return s.inbox.map((m) => ({ ...m })) },
    get unread() { return s.inbox.filter((m) => !m.read).length },
    note(name, detail = {}) {
      const news = []
      if (name === 'escaped') add(Math.max(0, num(detail.peak) - 2) * 2, news)
      else if (POINTS[name] && !['honest', 'followed', 'tailMinute'].includes(name)) add(POINTS[name], news)
      return news
    },
    frame(dt, ctx = {}) {
      const news = []
      const step = clamp(num(dt), 0, 5)
      if (!step) return news
      clock += step
      floor = floorOf(ctx.docket, ctx.marked)
      // The case drifts up to what the docket keeps open, and only slowly back down to it.
      if (s.file < floor) s.file = Math.min(floor, s.file + step / 20)
      else if (s.file > floor && !tail) s.file = Math.max(floor, s.file - step / 90)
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
          if (tail.logged >= 60) { tail.logged -= 60; add(POINTS.tailMinute, news) }
          if (tail.age >= tail.stint) {
            if (stage >= 4 && random() < 0.6) {
              tail.car = carOf(); tail.age = 0; tail.stint = 120 + random() * 180
              news.push({ type: 'tail-swap', car: tail.car, gap: GAP })
            } else endTail('stint', news)
          } else if (!tail.told && tail.age > 60 && stage >= 2) {
            tail.told = true
            if (random() < 0.15) {
              const [from, line] = pick(SEEN_TAIL)
              if (from !== s.turned || s.revealed) news.push(text(from, line.replace('{car}', tail.car.name)))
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
        const fresh = ASKING.filter(([from]) => !s.asked.includes(from) && (from !== s.turned || s.revealed))
        const [from, line] = pick(fresh.length ? fresh : ASKING)
        s.asked = [...s.asked, from].slice(-3)
        news.push(text(from, line))
      }
      if (!ctx.chase && stage >= 3 && clock >= nextFriend) {
        nextFriend = clock + (stage >= 4 ? 180 : 240) + random() * 180
        const used = s.probes[s.turned] ?? 0
        if (s.turned && !s.revealed && used < PROBES[s.turned].length && random() < 0.6) {
          const [line, honest, lie, ask] = PROBES[s.turned][used]
          s.probes[s.turned] = used + 1
          news.push(text(s.turned, line, { weird: true, replies: [{ id: 'honest', text: honest }, { id: 'lie', text: lie }, { id: 'ask', text: ask }] }))
        } else {
          const left = FRIENDS.filter((f) => f !== s.turned && !s.warned.includes(f))
          if (left.length) {
            const from = pick(left)
            s.warned.push(from)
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
      add(POINTS.followed, news)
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
      if (choice === 'honest') add(POINTS.honest, news)
      else if (choice === 'ask') {
        if (random() < 0.55 && m.from === s.turned) {
          s.revealed = true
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
      return stageNow >= 1 && random() < 0.5 ? pick(OVERHEARD) : null
    },
  }
}
