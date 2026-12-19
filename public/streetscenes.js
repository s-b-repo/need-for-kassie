// Cut scenes for the side careers, played by cutscene.js: the two crews of crime.js (Ghost Plates in
// their chop shop, The Ledger in a tavern's back room), the blue side's office in Marshalltown with a
// briefing for every KSS job, and the scenes where the two lives meet. The story's own scenes (the court,
// the blue-side ranks, the sweet shop) are in saga.js; these are kept apart so the story file stays the
// story. Everyone here is invented: the crews, the KSS, every person. The driving is shown; the crimes
// are never shown, only talked around.
//
//   import { streetScene, sceneFor, streetScenes, cast } from './streetscenes.js'
//   const id = sceneFor('crime-rank', { path: 'syndicate', rank: 2 })      // 'plates-rank-2'
//   const sc = streetScene(id, { rating, captain })                         // { id, set, title, cast, lines }
//   playCutscene({ ...sc, colours, onLine })                                // lines carry voice ids
//
// sceneFor(event, info) -> id | null, for the host to play at that moment:
//   'crime-first'  { path }           the first job for a crew (crime.js path: 'syndicate' or 'inkabi')
//   'crime-rank'   { path, rank }     a crew promotion (crime.done(...).promoted); rank 1..5
//   'blue-first'   {}                 the first time the KSS office is visited after the deal
//   'blue-brief'   { job }            before a KSS job (blueside.js BLUE_JOBS id)
//   'blue-cross'   { job, crime }     after a won KSS job against a crew Sbu has standing with (crime:
//                                     crime.js summary() or { syndicate: rank, inkabi: rank }); then
//                                     crime.cross(path, cost) from `crossing(job)`
//   'blue-crime'   {}                 a crew job done while on the blue side: Mokoena's warning (once)
//   'blue-top'     {}                 the top blue rank, in the office (saga.js blue-rank-5 is the world one)
// crossing(job) -> { path, scene, cost } | null: the crew a KSS job hurts, its crossover scene, and the
// standing it costs with that crew (crime.cross(path, cost)) once the job is done.
//
// Mokoena is a lieutenant until the blue side's Kestrel rank (BLUE.ranks[3]) and a captain from there:
// pass captain: true and her lieutenant's lines are spoken by the captain. Scenes of jobs that open at
// Kestrel or above are written for the captain already.
// Voice ids: `<scene>-<n>` as saga.js sceneOf (n counts every line from 1; narration has none). Append
// lines to a scene, never insert or reorder them, or recorded clips no longer match.
import { cast as story, spoken } from './saga.js'
import { BLUE, BLUE_JOBS } from './blueside.js'
import { paths } from './crime.js'

const LT = 'Lieutenant Thandi Mokoena', CPT = 'Captain Thandi Mokoena'

// The speakers these scenes add to the story's cast. Quiet never speaks.
export const people = {
  Doc: { tag: 'Ghost Plates', colour: '#9ab7d9' },
  Tiny: { tag: 'Ghost Plates', colour: '#b8bcc0' },
  'The Bookkeeper': { tag: 'The Ledger', colour: '#d9c49a' },
  'Two-Hats': { tag: 'The Ledger', colour: '#a68a6d' },
  Quiet: { tag: 'The Ledger', colour: '#6f6f6f' },
}
export const cast = { ...story, ...people }

// crime.js paths to the scenes' prefixes, and the networks.js ids the KSS jobs name in `against`.
const CREW = { syndicate: { prefix: 'plates', network: 'ghost' }, inkabi: { prefix: 'ledger', network: 'ledger' } }

export const streetScenes = {
  // ---- Ghost Plates: the chop shop ----
  'plates-meet': {
    set: 'chopshop', title: { title: 'Ghost Plates', sub: 'Booysens • 23:40' }, cast: { Tiny: 'worker2' },
    lines: [
      [null, 'A workshop with no sign, a roller door half down, and a car with no doors on four stands.', { shot: 'wide' }],
      ['Doc', 'So you are the taxi boy. Tiny says you can drive anything with wheels.'],
      ['Sbu', 'Anything with wheels, Doc. That one has none.', { shot: 'car' }],
      ['Doc', 'It had wheels at nine o’clock. Ghost Plates works fast. We take cars to order, we change their names, and they go where nobody asks.'],
      ['Tiny', 'Doc pays cash. Doc pays on time. Doc does not like questions.'],
      ['Doc', 'Plates first. A box of them to the yard in town. Drive like a man with nothing in the boot.', { shot: 'plates' }],
    ],
  },
  'plates-rank-1': {
    set: 'chopshop', title: { title: 'Spotter', sub: 'Ghost Plates' }, cast: { Tiny: 'worker2' },
    lines: [
      ['Doc', 'Two jobs, no scratches, no stories. You are a spotter now: you see a car, you tell Tiny, Tiny tells me.'],
      ['Tiny', 'And here. A hatch with a new exhaust. Doc says you earned it.'],
      ['Sbu', 'Whose hatch was it?'],
      ['Doc', 'Yours. Since this morning.', { pose: 'fold' }],
    ],
  },
  'plates-rank-2': {
    set: 'chopshop', title: { title: 'Runner', sub: 'Ghost Plates' },
    lines: [
      ['Doc', 'Runner. You do not touch the cars any more, you move them. A new coat on the next one, on the house.'],
      ['Sbu', 'And the plates?'],
      ['Doc', 'The plates are always new. That is why they call us ghosts.', { shot: 'plates' }],
    ],
  },
  'plates-rank-3': {
    set: 'chopshop', title: { title: 'Booster', sub: 'Ghost Plates' }, cast: { Tiny: 'worker2' },
    lines: [
      [null, 'There is a coupé under a sheet, and Doc is smiling, which nobody has seen before.', { shot: 'car' }],
      ['Doc', 'Booster. You take them yourself now. This one is yours, with a body kit and tyres nobody can spike.'],
      ['Tiny', 'Doc never gives cars. Doc likes you.'],
      ['Doc', 'Doc likes money. Maseko makes money.'],
    ],
  },
  'plates-rank-4': {
    set: 'chopshop', title: { title: 'Foreman', sub: 'Ghost Plates' }, cast: { Tiny: 'worker2' },
    lines: [
      ['Doc', 'Foreman. Tiny answers to you now, and the border runs go out on your word.'],
      ['Tiny', 'It is true, boss. I answer to you. Can I have Friday off?'],
      ['Sbu', 'No.', { pose: 'still' }],
      ['Tiny', 'He is a natural, Doc.'],
    ],
  },
  'plates-rank-5': {
    set: 'chopshop', title: { title: 'Partner', sub: 'Ghost Plates' },
    lines: [
      ['Doc', 'Partner. Half of what comes through that door is yours, and so is the rally car under the sheet.'],
      ['Sbu', 'And the other half?'],
      ['Doc', 'The other half pays for me forgetting your name, if the KSS ever asks me for it.', { pose: 'fold' }],
      [null, 'On the wall, the calendar has every day crossed out up to the eighteenth. Nobody says why.', { shot: 'bench' }],
    ],
  },
  // ---- The Ledger: the tavern's back room ----
  'ledger-meet': {
    set: 'tavern', title: { title: 'The Ledger', sub: 'A tavern, Soweto • 21:15' },
    lines: [
      [null, 'The back room of a tavern. Through the curtain, the match and the music. In here, only a book.', { shot: 'wide' }],
      ['The Bookkeeper', 'Sit. You are the driver who does not ask questions. I keep the book. That is all you need to know about me.'],
      ['Sbu', 'And them?', { shot: 'heavies' }],
      ['The Bookkeeper', 'Quiet, and Two-Hats. Quiet does not talk. Two-Hats has one hat. Nobody remembers why.'],
      ['Two-Hats', 'There were two. It was a long night.'],
      ['The Bookkeeper', 'We pay for driving, and for not remembering. Drive them where they need to be, and look at the road. Only the road.', { shot: 'ledger' }],
    ],
  },
  'ledger-rank-1': {
    set: 'tavern', title: { title: 'Driver', sub: 'The Ledger' },
    lines: [
      ['The Bookkeeper', 'Two jobs. Two times you looked at the road. Your name goes in the book.', { shot: 'ledger' }],
      ['Sbu', 'In pencil, I hope.'],
      ['The Bookkeeper', 'In ink. The book does not rub out. And tint on your windows: nobody needs to see who drives for us.'],
    ],
  },
  'ledger-rank-2': {
    set: 'tavern', title: { title: 'Trusted', sub: 'The Ledger' },
    lines: [
      ['The Bookkeeper', 'Trusted. A bakkie with plates in its doors and glass that stops more than rain.'],
      ['Two-Hats', 'He drove us through a roadblock and did not even blink.'],
      ['The Bookkeeper', 'Blinking is free. He chooses not to. That is why he is trusted.'],
    ],
  },
  'ledger-rank-3': {
    set: 'tavern', title: { title: 'Wheelman', sub: 'The Ledger' },
    lines: [
      ['The Bookkeeper', 'Wheelman. When there is quiet work, you will hear about it from Quiet.'],
      [null, 'Quiet says nothing.', { shot: 'heavy1' }],
      ['The Bookkeeper', 'Exactly.'],
    ],
  },
  'ledger-rank-4': {
    set: 'tavern', title: { title: 'Right hand', sub: 'The Ledger' },
    lines: [
      ['The Bookkeeper', 'Right hand. You drive me now. Very few people have seen where I go after this room.'],
      ['Sbu', 'Where do you go?'],
      ['The Bookkeeper', 'Home. To my wife, who thinks I sell insurance. Drive carefully, Maseko. She worries.'],
    ],
  },
  'ledger-rank-5': {
    set: 'tavern', title: { title: 'Ledger keeper', sub: 'The Ledger' },
    lines: [
      [null, 'The Bookkeeper turns the book round and slides the pen across the table.', { shot: 'ledger' }],
      ['The Bookkeeper', 'Ledger keeper. From tonight, you write the names. I am retiring.'],
      ['Sbu', 'Retiring? From this?'],
      ['The Bookkeeper', 'Nobody retires from this, Maseko. They just stop being in the book. Look after it.', { pose: 'still' }],
    ],
  },
  // ---- The blue side: the KSS office ----
  'blue-monday': {
    set: 'office', title: { title: 'KSS, Marshalltown', sub: 'Monday • 06:00' }, cast: { [LT]: 'desk-up' },
    lines: [
      [null, 'Six o’clock on a Monday. Sbu is early, which surprises everyone, Sbu most of all.', { shot: 'wide' }],
      [LT, 'Sit. That wall is every car that got away from my units this year.', { shot: 'wall' }],
      ['Sbu', 'The one in the middle looks like my aunt’s taxi.'],
      [LT, 'It is your aunt’s taxi. It is the only one we caught. I keep it there to remind my drivers that anybody can be caught.'],
      [LT, 'Your first job is on the board. A sweet shop, a warrant, four officers. You drive. They do the rest.', { shot: 'board' }],
      ['Sbu', 'Operation Sweet Tooth?'],
      [LT, 'I did not name it.', { pose: 'fold' }],
    ],
  },
  'blue-warning': {
    set: 'office', title: { title: 'KSS, Marshalltown', sub: 'A word' }, cast: { [LT]: 'desk' },
    lines: [
      [LT, 'A car was seen last night on a job for a crew, with a driver who corners exactly like you.'],
      ['Sbu', 'Lots of people corner like me. I taught half of them.'],
      [LT, 'Then teach them to stay out of my reports. The next time it is you, the deal is off.', { pose: 'fold' }],
    ],
  },
  'blue-colonel': {
    set: 'office', title: { title: 'Task force liaison', sub: 'KSS, Marshalltown' }, cast: { [CPT]: 'desk-up', 'Colonel Dlamini': 'colonel' },
    lines: [
      [null, 'Colonel Dlamini does not sit down. He looks at the wall of cars for a long time.', { shot: 'wall' }],
      ['Colonel Dlamini', 'The taxi in the middle. That is you?'],
      ['Sbu', 'That was me, Colonel.'],
      ['Colonel Dlamini', 'Task Force Ndlovu has eight-star nights and no driver who knows these streets. The captain says you are the best she ever caught.'],
      [CPT, 'The only one, Colonel.'],
      ['Colonel Dlamini', 'Then she caught the right one.'],
    ],
  },
  // Briefings: one for every KSS job, at the desk.
  'brief-kss-ride': {
    set: 'office', title: { title: 'Raid ride', sub: 'Briefing' }, cast: { [LT]: 'desk' },
    lines: [
      [LT, 'Raid ride. Four officers in the back, a warrant in the front. Get them to the door before the lookout gets on his phone.'],
      ['Sbu', 'And if he does?'],
      [LT, 'Then you drive faster. That is the whole job.'],
    ],
  },
  'brief-kss-stop': {
    set: 'office', title: { title: 'Runner stop', sub: 'Briefing' }, cast: { [LT]: 'desk' },
    lines: [
      [LT, 'A runner is moving mushrooms out of a front. Put his car against a kerb and keep it there. The Kestrels make the arrest, not you.'],
      ['Sbu', 'Gently?'],
      [LT, 'Firmly. Gently is for taxis.'],
    ],
  },
  'brief-kss-escort': {
    set: 'office', title: { title: 'Witness escort', sub: 'Briefing' }, cast: { [LT]: 'desk' },
    lines: [
      [LT, 'A shopkeeper saw the books and will say so in court. The network knows his face, and now it knows your car. Get him there in one piece.'],
      ['Sbu', 'What if they come for us?'],
      [LT, 'Then drive the way you drove at the rank. In the right direction this time.'],
    ],
  },
  'brief-kss-recover': {
    set: 'office', title: { title: 'Recovered car', sub: 'Briefing' }, cast: { [LT]: 'desk' },
    lines: [
      [LT, 'A taken car turned up in a yard with its plates already off. Drive it to the pound before its new owners come back for it.'],
      ['Sbu', 'What if I know the yard?'],
      [LT, 'Then you know the way.', { pose: 'fold' }],
    ],
  },
  'brief-kss-runner': {
    set: 'office', title: { title: 'Cable bakkie', sub: 'Briefing' }, cast: { [LT]: 'desk' },
    lines: [
      [LT, 'Somebody is cutting Soweto’s copper and selling it by the kilogram. Stop the bakkie before it reaches the scrap yard.'],
      ['Sbu', 'My aunt has been without lights for three nights.'],
      [LT, 'Then you know why we stop it.'],
    ],
  },
  'brief-kss-blood': {
    set: 'office', title: { title: 'Blood run', sub: 'Briefing' }, cast: { [LT]: 'desk' },
    lines: [
      [LT, 'No crooks today. A pile-up on the highway, and a hospital short of blood. The Kestrels clear the robots. You drive the cool box.'],
      ['Sbu', 'How fast?'],
      [LT, 'As fast as you drove away from my units. Faster.'],
    ],
  },
  'brief-kss-raid': {
    set: 'office', title: { title: 'Dawn raid', sub: 'Briefing' }, cast: { [CPT]: 'desk' },
    lines: [
      [CPT, 'A counting room, lookouts on every corner. If they hear us coming, the room is empty when we get there.'],
      ['Sbu', 'So no sirens.'],
      [CPT, 'No sirens until the door. You have been reading my whiteboard.', { shot: 'board' }],
    ],
  },
  'brief-kss-chop': {
    set: 'office', title: { title: 'Chop-shop raid', sub: 'Briefing' }, cast: { [CPT]: 'desk' },
    lines: [
      [CPT, 'Ghost Plates strips cars in a yard in Booysens. We know the yard. We know the man they call Doc.'],
      ['Sbu', '…Everybody knows Doc.', { pose: 'still' }],
      [CPT, 'Then everybody will be surprised when the roller door does not come down in time.'],
    ],
  },
  'brief-kss-ledger': {
    set: 'office', title: { title: 'Counting-house car', sub: 'Briefing' }, cast: { [CPT]: 'desk' },
    lines: [
      [CPT, 'The Ledger moves cash in a car with no plates. Tactical wants it stopped somewhere quiet. You choose where.'],
      ['Sbu', 'They will know it was me.'],
      [CPT, 'They will know it was the KSS. You are the KSS now, Maseko. Act like it.'],
    ],
  },
  'brief-kss-boss': {
    set: 'office', title: { title: 'The boss car', sub: 'Briefing' }, cast: { [CPT]: 'desk' },
    lines: [
      [CPT, 'Heavy and armoured, with a chase car behind. Put the chase car off the road first, then the boss car. Tactical is two minutes out.'],
      ['Sbu', 'Two minutes is a long time.'],
      [CPT, 'Not for you.'],
    ],
  },
  // ---- Where the two lives meet ----
  'cross-ghost': {
    set: 'chopshop', title: { title: 'Chop-shop raid', sub: 'Booysens • 05:50' }, cast: { [CPT]: 'door', Tiny: 'worker2' },
    lines: [
      [null, 'The roller door is halfway down when the KSS convoy turns into the yard.', { shot: 'wide' }],
      [CPT, 'KSS. Hands where I can see them, Doc. You too, Tiny.'],
      ['Doc', 'Maseko? You brought them here?', { shot: 'boss' }],
      ['Sbu', 'You said the plates are always new, Doc. So is my job.'],
      ['Tiny', 'I never got my Friday off.'],
      ['Doc', 'Ghost Plates does not forget a face. Even a new one.', { pose: 'still' }],
    ],
  },
  'cross-ledger': {
    set: 'tavern', title: { title: 'The Ledger', sub: 'The back room • 23:30' }, cast: { Quiet: 'door' },
    lines: [
      ['The Bookkeeper', 'The car with no plates was stopped tonight, by a driver who knew exactly where it would be.'],
      ['Sbu', 'Lots of drivers know the roads.'],
      ['The Bookkeeper', 'Only one of them is in my book. I am drawing a line under your name, Maseko. In ink.', { shot: 'ledger' }],
      [null, 'Quiet opens the curtain. It is time to leave.', { shot: 'door' }],
    ],
  },
}

// The KSS jobs that hurt a crew Sbu may work for: the scene where it shows, and what it costs him there.
export function crossing(job) {
  const j = BLUE_JOBS.find((x) => x.id === job)
  const path = Object.keys(CREW).find((p) => CREW[p].network === j?.against)
  if (!path) return null
  return { path, scene: 'cross-' + CREW[path].network, cost: 5 }
}

const rankOf = (crime, path) => (Array.isArray(crime) ? crime.find((c) => c.path === path)?.rank : crime?.[path]) ?? 0

export function sceneFor(event, info = {}) {
  const has = (id) => (streetScenes[id] ? id : null)
  const crew = CREW[info.path]
  switch (event) {
    case 'crime-first':
      return crew ? has(crew.prefix + '-meet') : null
    case 'crime-rank':
      return crew && info.rank >= 1 && info.rank < paths[info.path].ranks.length ? has(`${crew.prefix}-rank-${info.rank}`) : null
    case 'blue-first':
      return 'blue-monday'
    case 'blue-brief':
      return has('brief-' + info.job)
    case 'blue-cross': {
      const c = crossing(info.job)
      return c && rankOf(info.crime, c.path) >= 1 ? c.scene : null
    }
    case 'blue-crime':
      return 'blue-warning'
    case 'blue-top':
      return 'blue-colonel'
    default:
      return null
  }
}

// The blue side's rank where Mokoena is a captain.
export const CAPTAIN_FROM = BLUE.ranks.findIndex((r) => r.title === 'Kestrel')

// A scene ready for cutscene.js, as saga.js sceneOf: lines at the voice rating, voice ids, Mokoena by rank.
export function streetScene(id, { rating = 'strong', captain = false } = {}) {
  const sc = streetScenes[id]
  if (!sc) return null
  const who = (name) => (captain && name === LT ? CPT : name)
  const castOf = Object.fromEntries(Object.entries(sc.cast ?? {}).map(([name, mark]) => [who(name), mark]))
  const lines = sc.lines.map((l, i) => [l[0] && who(l[0]), spoken(l, rating), l[0] ? { ...l[2], id: id + '-' + (i + 1) } : { ...l[2] }])
  return { id, set: sc.set, title: sc.title ?? null, cast: castOf, lines }
}
