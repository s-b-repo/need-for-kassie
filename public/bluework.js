// The work for the KSS as it is driven. blueside.js knows the ranks and who may do what; here are the numbers of the
// ten jobs, the small rules that only count, and what is said. kssjobs.js puts them on the street, kss.js on the board.
//
//   WORK[id]                    the numbers of a job          TEAM[id]   who talks during it (missionbeats.js contacts)
//   payFor(def, km, rate)       what a job pays
//   target(against, list, turf, away)  which network a job is against: 'any' is whoever holds the ground, or else the
//                               strongest. away(id): not that one, nobody is at home there
//   urgent(side, wait)          the job the captain needs most just now, which pays URGENT on top: the one he has done least
//   shelf(side, first)          the ten jobs for the board: [{ def, open, rank }], the open ones first, and first before all
//   createLight(o)              the dash light: 45 s on, 120 s until the next time
//   createNoise(o)              a dawn raid: how much they can hear of it
//   createShare(o)              a share of the pay that every knock takes something from (blood, a witness, a taken car)
//   tooBusy(o)                  whether a place has too many people about to stop a car there
//   crooked(def, path)          whether the captain would mind it: 'crew', 'network' or null (blueside.js SUSPICION)
//   courtScenes(o), offerText   the case in free roam (blueside.js courtDoor), on the story's sets
//   promotionScene(rank, o)     the scene of a new rank
import { BLUE, BLUE_JOBS } from './blueside.js'
import { sceneOf } from './saga.js'

const { min, max, round, ceil } = Math
export const DUTY = Object.fromEntries(BLUE_JOBS.map((j) => [j.id, j]))

export const WORK = {
  // The shop: seconds for each officer to get out, and the car that may bolt from behind it: how often, how much it takes,
  // how long there is to stop it, and what it is worth on top.
  'kss-ride': { officers: 4, out: 1, go: 4, bolt: 0.3, health: 3, seconds: 80, extra: 0.4 },
  'kss-stop': { hold: 3 },
  // The witness: how far off he waits, seconds to get in and out and until they come after him, what a knock takes of his
  // nerve and of the pay.
  'kss-escort': { fetch: [350, 800], aboard: 2, after: 5, out: 2, knock: 0.1, floor: 0.4 },
  // The found car: what it may be, how far off it stands, seconds to change cars, and when its new owners turn up.
  'kss-recover': { cars: [11, 12, 4, 14, 20, 10], fetch: [350, 800], swap: 1.5, after: 9, knock: 0.08, floor: 0.4 },
  // The bakkie: metres to its scrap yard, and the rolls of cable off the back: every so often while he is close behind.
  'kss-runner': { yard: [1700, 2800], every: 2.6, near: 7, far: 46, hold: 3, slow: 0.78, harm: 0.03 },
  'kss-blood': { knock: 0.1, floor: 0.3, early: 15, bonus: 0.1, hold: 1 },
  // The raid at first light: the hour, metres at which a lookout hears twice as much, the seconds left once they have
  // heard, and what silence and being first pay.
  'kss-raid': { hour: 5, from: 4, to: 6.2, officers: 6, out: 0.7, lookout: 32, clock: 40, silence: 0.15, first: 0.15 },
  // The yard: metres from it at which the roller door starts to come down, how long it takes, and who tries to leave.
  'kss-chop': { alarm: 420, door: 32, cars: 2, health: 3, seconds: 70, extra: 0.15, officers: 4, out: 0.6 },
  // The car with the money: close enough to be noticed, what a stop among people costs, and what is in the bag.
  'kss-ledger': { hold: 3, spook: 11, spooked: 3.5, busy: 0.1, floor: 0.5, bag: 6000 },
  // The boss and what he drives: his chase car takes the first hits, and Tactical comes after two minutes.
  'kss-boss': { car: 18, hold: 3, guard: 5, shield: 0.5, tactical: 120, slow: 0.62 },
}

export const payFor = (def, km = 0, rate = 1) => round(((def.pay ?? def.base + def.per * max(0, km)) * rate) / 10) * 10

// against: a network's id, 'any', or nothing. list: networks.js list. turf: who holds the ground here (turfAt), or null.
export function target(against, list = [], turf = null, away = () => false) {
  if (!against) return null
  if (against !== 'any') return against
  const here = turf?.network ?? turf, home = list.filter((n) => !away(n.id))
  if (here && home.some((n) => n.id === here)) return here
  return home.reduce((a, b) => (!a || b.influence > a.influence ? b : a), null)?.id ?? null
}

export const rankFor = (id) => max(0, BLUE.ranks.findIndex((r) => r.offers?.includes(id)))
export const shelf = (side, first = null) => BLUE_JOBS.map((def) => ({ def, rank: rankFor(def.id), open: side.open(def.id) }))
  .sort((a, b) => b.open - a.open || (b.def.id === first) - (a.def.id === first) || (a.open ? b.rank - a.rank : a.rank - b.rank))

// Always another job that is worth the detour: new work first, then whatever he has left lying longest.
// And the two that pay a fortune do not come round again at once: played seconds until the next bag moves, or until a
// boss is back from his lawyer (each network has its own).
export const URGENT = 0.25, REST = { 'kss-ledger': 1200, 'kss-boss': 2400 }
export const urgent = (side, wait = () => 0) => side.offers().filter((id) => !(wait(id) > 0))
  .sort((a, b) => side.did(a) - side.did(b) || rankFor(b) - rankFor(a))[0] ?? null

// ---- the dash light ----
export const LIGHT = { on: 45, wait: 120, reach: 90 }
export function createLight({ on = LIGHT.on, wait = LIGHT.wait } = {}) {
  let left = 0, until = 0
  return {
    get on() { return left > 0 },
    get ready() { return left <= 0 && until <= 0 },
    get left() { return left },
    get wait() { return until },
    // 0 to 1: what is left of it while it is on, how much is charged again after that.
    get charge() { return left > 0 ? left / on : 1 - until / wait },
    use() { if (left > 0 || until > 0) return false; left = on; return true },
    // Switched off early: what was not used comes off the waiting.
    stop() { if (left > 0) { until = wait * (1 - left / on); left = 0 } },
    // True in the moment it goes out by itself.
    frame(dt) {
      if (left > 0) { left -= dt; if (left <= 0) { left = 0; until = wait; return true } } else if (until > 0) until = max(0, until - dt)
      return false
    },
  }
}

// ---- how much they can hear ----
// quiet: m/s that nobody notices. A lookout close by hears twice as much.
export function createNoise({ quiet = 22, over = 0.03, boost = 0.2, crash = 0.28, hoot = 0.3, falls = 0.06 } = {}) {
  let level = 0, heard = false
  return {
    get level() { return level },
    get heard() { return heard },
    // True in the moment they hear it.
    frame(dt, { speed = 0, boosting = false, knocks = 0, hooting = false, lookout = false } = {}) {
      if (heard) return false
      const loud = (max(0, speed - quiet) * over + (boosting ? boost : 0) + (hooting ? hoot : 0)) * dt + knocks * crash
      level = min(1, max(0, level + (loud > 0 ? loud * (lookout ? 2 : 1) : -falls * dt)))
      if (level < 1) return false
      heard = true
      return true
    },
  }
}

// ---- what is left of the pay ----
export function createShare({ knock = 0.1, floor = 0.4 } = {}) {
  let share = 1, knocks = 0
  return {
    get share() { return share },
    get knocks() { return knocks },
    get lost() { return round((1 - share) * 100) },
    hit() { knocks++; share = max(floor, round((share - knock) * 100) / 100); return share },
    of: (pay) => round((pay * share) / 10) * 10,
  }
}

// def: a job, a load for the boot or a run for a network; path: the crew it is for (crime.js pathOf). Whatever brings
// stars by itself is somebody's crime, whoever gave it out. Races are only races.
export function crooked(def, path = null) {
  if (!def || def.police || def.story || def.racers || def.race) return null
  if (path) return 'crew'
  if (def.network || def.drug || def.load) return 'network'
  return def.heat > 0 || def.category === 'crime' ? 'crew' : null
}

// Somewhere quiet: a side street with hardly a car or a person near.
export const tooBusy = ({ kind = 7, cars = 0, people = 0 } = {}) => kind <= 3 || cars >= 4 || people >= 7

// ---- who talks ----
const BLUE_COLOUR = '#5fb4ff'
const who = (name, lines) => ({ name, colour: BLUE_COLOUR, ...lines })
export const TEAM = {
  'kss-ride': who('Sergeant Nkosi', {
    open: ['Four of us, one warrant, no aircon. Drive.', 'Constable Vuyo gets carsick. I’m telling you now, not later.'],
    half: ['Vests on. Vuyo, that’s a vest, not a cushion.', 'If they’re selling sweets, I’m buying one. After.'],
    late: ['He’s going to phone them, Maseko. Faster.'],
    hurt: ['We’re still in here!', 'Vuyo has dropped the warrant. Nobody move.'],
    won: ['Door’s open, hands are up. Nice driving.', 'In and out. Vuyo only fell over once.'],
    lost: ['Empty shelves. Not even a sweet. Back to the station.'],
  }),
  'kss-stop': who('KSS control', {
    open: ['Runner in front of you. Put him against a kerb.', 'He’s seen you. He’s pretending he hasn’t.'],
    half: ['Nearly. He’s leaking something, and it’s not only his car.'],
    late: ['If he reaches a front, he’s gone. Now, please.'],
    hurt: ['That was you, not him.'],
    won: ['Runner in custody. He says you drive like a taxi. He means it kindly.', 'Good stop. The mushrooms are on their way to the lab.'],
    lost: ['Lost him. We’ll see him again on Friday. They always work on Fridays.'],
  }),
  'kss-escort': who('Mr Naidoo', {
    open: ['Thirty years I sell bread and airtime. Now I’m a witness.', 'I brought sandwiches. For after. If there’s an after.'],
    half: ['I wrote it all down. In the bread book. Nobody looks in the bread book.', 'My wife said, say nothing. I said, Shanthi, I’ve been saying nothing for six years.'],
    late: ['Court doesn’t wait. My cousin was late once. He’s still waiting.'],
    hurt: ['Aiyo! The sandwiches!', 'I can do this. I can do this. Please drive straight.'],
    won: ['They’re calling my name. Thank you, driver. Take a sandwich.', 'My knees are shaking, but my pen isn’t.'],
    lost: ['I’m sorry. I have grandchildren. I didn’t see anything.'],
  }),
  'kss-recover': who('Constable Vuyo', {
    open: ['There’s a car in a yard that isn’t the yard’s. I’m standing next to it. It’s very nice.'],
    half: ['I’m behind you in yours. Your seat is very low. Is that on purpose?', 'Somebody phoned the owner. She cried, and then she asked about the paint.'],
    late: ['The pound shuts its gate, and then we both sleep outside.'],
    hurt: ['That’s going in the report. In small letters.', 'The owner asked about the paint!'],
    won: ['Signed for. The owner’s bringing you a cake. I’m having some of it.', 'One car, going home. That’s a good day.'],
    lost: ['It’s gone again. I’ll phone her. You owe me for that phone call.'],
  }),
  'kss-runner': who('KSS control', {
    open: ['Bakkie in front, cable on the back. Somebody’s streetlights are on there.', 'Mind the back of it. They throw things.'],
    half: ['He’s slower now. So is his friend on the back.'],
    late: ['The yard has its gate open for him. Close him before it does.'],
    hurt: ['Eyes on the road. There’s cable all over it.'],
    won: ['Got it. Electricians are asking who to thank. I said a taxi driver.', 'That’s four streets that get their lights back.'],
    lost: ['He’s through the gate. By tonight it’s melted.'],
  }),
  'kss-blood': who('Sister Grace', {
    open: ['Two units, on ice, with a name on each. Quick and smooth, please, driver.', 'This is theatre. We’re scrubbed and waiting for you.'],
    half: ['She’s nineteen. She was on her way to write matric maths.', 'You’re doing well. I can hear you on the radio traffic.'],
    late: ['Driver, we’re running out of time, and she of everything else.'],
    hurt: ['Careful! It’s blood, not milk!', 'Is the box shut? Please tell me the box is shut.'],
    won: ['It’s here. Thank you. Go and sit down somewhere.', 'She’s holding. You did that. Eat something, driver.'],
    lost: ['We found some at another hospital. Just. Please, next time.'],
  }),
  'kss-raid': who('Sergeant Nkosi', {
    open: ['No sirens, no hooter, no hero stuff. We’re three cars going to work early.', 'Keep it under eighty. At this hour they hear everything.'],
    half: ['Lookout on the corner. Drive like you’re late for a shift, not for a raid.', 'Vuyo, if you sneeze, I’ll arrest you.'],
    late: ['The sun is coming up. So are they.'],
    hurt: ['That was the whole street’s alarm clock.', 'Quietly! Who taught you quietly?'],
    won: ['Counting machines still warm. Look at their faces.', 'Room full, nobody warned. Breakfast is on me.'],
    lost: ['An empty table and a warm kettle. They heard us.'],
  }),
  'kss-chop': who('Sergeant Nkosi', {
    open: ['Yard, roller door, one way out. You’re the lid on the pot.', 'When we get there, stop across the entrance and don’t move. Whatever comes.'],
    half: ['They change number plates in there faster than I change socks.'],
    late: ['That door’s nearly down. Go, go.'],
    hurt: ['We need the car for the blocking part, Maseko.'],
    won: ['Eleven cars, two bakkies and half a bus. Good blocking.', 'He said you were in the way. I said, yes.'],
    lost: ['Door’s down, back’s open. By the time we’re in, it’s a church hall.'],
  }),
  'kss-ledger': who('Captain Thandi Mokoena', {
    open: ['White taxi, no plates. Stay back, and pick your street.', 'He does not know you. Keep it that way until it is quiet.'],
    half: ['He is finished. He only has not stopped yet.'],
    late: ['He is minutes from a counting room with a back door. Now, Maseko.'],
    hurt: ['His car, not yours.'],
    won: ['Tactical has him. They are counting it on my bonnet.', 'Good. Somewhere tonight a man with a pen is very upset.'],
    lost: ['He is home. The next one will have three cars round it.'],
  }),
  'kss-boss': who('Captain Thandi Mokoena', {
    open: ['Chase car first. While it runs, you will hardly scratch him.', 'Tactical is two minutes out. Keep him busy until then.'],
    half: ['He is on the phone to his lawyer. I can see it from here.'],
    late: ['If he reaches the highway, I have to write a letter. I hate letters.'],
    hurt: ['That chase car is good. Be better.'],
    won: ['He asked for my name. I spelled it for him.', 'Put it on the wall of cars, Maseko. In the middle.'],
    lost: ['Gone. He waved. I saw him wave.'],
  }),
}

// ---- before the magistrate, in free roam ----
const LT = 'Lieutenant Thandi Mokoena', CPT = 'Captain Thandi Mokoena'
// She was a lieutenant when the court was recorded. Where she is a captain by now everybody says so: a line with the old
// word in it is changed and read, and the others are heard as they are.
function promoted(sc) {
  const who = (name) => (name === LT ? CPT : name)
  return { ...sc, cast: Object.fromEntries(Object.entries(sc.cast ?? {}).map(([name, mark]) => [who(name), mark])), lines: sc.lines.map(([name, text, o]) => {
    const said = text.replace(/Lieutenant/g, 'Captain').replace(/lieutenant/g, 'captain')
    return [who(name), said, said === text ? o : { ...o, id: undefined }]
  }) }
}
const units = (stars) => (stars >= 7 ? 'half the KSS' : ['two', 'two', 'three', 'four', 'five', 'six', 'seven'][max(0, min(6, stars))] + ' KSS units')
// The story's court (saga.js) with what fits any bust kept as it was recorded, by voice id, and the rest written for this
// one: how big the chase was, what the docket says, whether he has said no before, whether she is a captain by now.
export function courtScenes({ stars = 5, title = 'Clean', refused = 0, rating = 'strong', captain = false } = {}) {
  const from = (id) => sceneOf(id, { rating }), cell = from('court-cell'), hearing = from('court-hearing'), recess = from('court-recess'), offer = from('court-offer')
  const n = max(1, Math.floor(stars))
  const scenes = [
    { ...cell, id: 'free-cell', title: { title: 'KSS station', sub: 'Interview room 2' }, lines: [
      [null, 'The car stands in the KSS yard, with a ticket under the wiper.', { shot: 'cctv' }],
      [LT, `Sbu Maseko. ${n === 1 ? 'One star' : n + ' stars'} on my board, and it still took all night.`],
      ['Sbu', 'Your drivers are good, Lieutenant. They’re just not from here.'],
      title === 'Clean' ? [LT, 'No docket worth the name, until now. Congratulations.'] : [LT, `Your docket says “${title}”. Somebody had to find a thicker folder.`],
      cell.lines[5],
    ] },
    { ...hearing, id: 'free-hearing', lines: [
      hearing.lines[0], hearing.lines[1],
      ['Prosecutor Mahlangu', `Your worship, the accused was asked to stop by ${units(n)}. He stopped for the last one.`],
      ['Mr Seabi', 'He works, your worship. He has an aunt. And he did stop.'],
      hearing.lines[5], hearing.lines[6],
    ] },
    { ...recess },
    { ...offer, id: 'free-offer', title: { title: 'Under the court', sub: 'Ten minutes' }, lines: [
      offer.lines[0],
      [LT, `${n === 1 ? 'One star' : n + ' stars'}, and you were still driving. I have people with ten years who would have parked.`],
      offer.lines[2],
      refused ? [LT, 'I said I would ask once. I was wrong about the number. The State withdraws the charges. You drive for the KSS.'] : offer.lines[3],
      ...(refused ? [] : [offer.lines[4]]),
      offer.lines[5], offer.lines[6], offer.lines[7],
    ] },
  ]
  return captain ? scenes.map(promoted) : scenes
}
export function takenScene({ rating = 'strong', captain = false } = {}) {
  const sc = sceneOf('court-taken', { rating })
  return captain ? promoted(sc) : sc
}
export function refusedScene({ refused = 1, rating = 'strong', captain = false } = {}) {
  const sc = sceneOf('court-refused', { rating }), lines = [...sc.lines.slice(0, 3), refused > 1 ? [LT, 'I will ask again, Maseko. You will keep running, and I will keep having empty seats.'] : sc.lines[4]]
  const mine = { ...sc, id: 'free-refused', lines }
  return captain ? promoted(mine) : mine
}
// The scene of a rank. At Kestrel the pips on her shoulders are new, unless the story made her a captain long ago.
export function promotionScene(rank, { rating = 'strong', captain = false } = {}) {
  const sc = sceneOf('blue-rank-' + rank, { rating, captain })
  return rank !== 3 || !captain ? sc : { ...sc, id: 'free-rank-3', lines: [
    [CPT, 'Nine jobs, Maseko, and the only people who complain are the ones we came for.'],
    ['Sbu', 'Does this make me a Kestrel?'],
    sc.lines[3],
  ] }
}
// The same offer where no scene can play.
export const offerText = (refused = 0, captain = false) => (refused ? 'Maseko. Same offer, same chair. ' : 'Maseko. ' + (captain ? 'Captain' : 'Lieutenant') + ' Mokoena, KSS. You drive too well for a cell. ') + 'The charges go away, and you drive for us. Say no, and it is R5 000 before the magistrate.'

// Mokoena's texts, once he drives for her.
export const TEXTS = {
  joined: 'Marshalltown, six o’clock. The work is on your job board, under KSS. Bring your own car, and your own coffee.',
  sting: 'I drove past the job myself, Maseko. I saw you. The deal is off.',
  back: 'I hear you have been asking about your old chair. It costs more now, and so does my patience. Job board, under KSS.',
}
export function minutes(s) {
  const m = max(1, ceil(s / 60)), h = Math.floor(m / 60)
  return [h && h + ' h', m % 60 && (m % 60) + ' min'].filter(Boolean).join(' ')
}

// ---- on-duty free patrol (dash light active) & double-agent tip choices ----
export const PATROL_TYPES = {
  speeder: { id: 'speeder', title: 'Reckless speeder', pay: 900, heatCool: 8, suspicion: -4, hold: 2.2, range: 120, speedMin: 18 },
  stolen: { id: 'stolen', title: 'Stolen car alert', pay: 1800, heatCool: 12, suspicion: -5, hold: 2.8, range: 140, speedMin: 4 },
  crime: { id: 'crime', title: 'Street crime intercept', pay: 1400, heatCool: 10, suspicion: -5, hold: 0, range: 140, speedMin: 0 },
}

export const TIP_CHOICES = [
  { id: 'ghost', name: 'Ghost Plates', path: 'syndicate', desc: 'Warn Ghost Plates so their yard clears before Nkosi arrives (+8 standing).' },
  { id: 'ledger', name: 'The Ledger', path: 'inkabi', desc: 'Warn The Ledger so their counting room empties ahead of the warrant (+8 standing).' },
]

export function tipOffer(rank = 0, network = 'ghost', rush = false) {
  const base = [5000, 9000, 15000, 22000, 30000, 40000][max(0, min(5, Math.floor(+rank || 0)))]
  const target = TIP_CHOICES.find((c) => c.id === network) ?? TIP_CHOICES[0]
  const bonus = rush ? round((base * 0.35) / 10) * 10 : 0
  return { ...target, basePay: base, rushBonus: bonus, pay: base + bonus, standingGain: rush ? 12 : 8 }
}

export function createPatrol({ random = Math.random } = {}) {
  let target = null, cool = 0, grace = 0
  const stats = { total: 0, speeder: 0, stolen: 0, crime: 0 }
  const dist = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz)

  function scan({ active = false, car = null, traffic = null, crimes = null, rate = 1 } = {}) {
    if (!active || !car || target || cool > 0) return null
    // Priority 1: active street crime in crimes.js
    for (const c of crimes?.live ?? []) {
      if (c.phase === 'over') continue
      const d = dist(c.x, c.z, car.x, car.z)
      if (d <= PATROL_TYPES.crime.range) {
        const def = PATROL_TYPES.crime
        target = {
          id: 'patrol-crime-' + c.key,
          kind: 'crime',
          crimeKey: c.key,
          title: 'Street crime: ' + (c.def?.title ?? 'Incident'),
          x: c.x, z: c.z,
          hold: 0, need: 0,
          pay: round((def.pay * rate) / 10) * 10,
          heatCool: def.heatCool,
          suspicion: def.suspicion,
        }
        grace = 0
        return { event: 'flagged', target: { ...target } }
      }
    }
    // Priority 2: nearby traffic speeder or flagged stolen car
    if (traffic && traffic.n > 0) {
      let best = null, bestD = PATROL_TYPES.stolen.range
      for (let i = 0; i < traffic.n; i++) {
        if (traffic.kind?.[i] === 5 || traffic.wrecked?.[i]) continue
        const tx = traffic.x[i], tz = traffic.z[i], tv = traffic.v?.[i] ?? 0
        const d = dist(tx, tz, car.x, car.z)
        if (d < 8 || d > bestD) continue
        const isSpeeder = tv >= PATROL_TYPES.speeder.speedMin
        const isStolen = !isSpeeder && tv >= PATROL_TYPES.stolen.speedMin && random() < 0.28
        if (!isSpeeder && !isStolen) continue
        bestD = d
        best = { i, kind: isSpeeder ? 'speeder' : 'stolen', x: tx, z: tz }
      }
      if (best) {
        const def = PATROL_TYPES[best.kind]
        target = {
          id: 'patrol-' + best.kind + '-' + best.i,
          kind: best.kind,
          trafficIndex: best.i,
          title: def.title,
          x: best.x, z: best.z,
          hold: 0, need: def.hold,
          pay: round((def.pay * rate) / 10) * 10,
          heatCool: def.heatCool,
          suspicion: def.suspicion,
        }
        grace = 0
        return { event: 'flagged', target: { ...target } }
      }
    }
    return null
  }

  function step(dt, ctx = {}) {
    dt = max(0, min(0.5, +dt || 0))
    if (cool > 0) cool = max(0, cool - dt)
    if (!target) return scan(ctx)
    const { active = false, car = null, traffic = null, crimes = null } = ctx
    if (!car) return null
    if (!active) {
      grace += dt
      if (grace > 14) { target = null; cool = 8; return { event: 'lost', reason: 'light-off' } }
    } else grace = 0

    if (target.kind === 'crime') {
      const c = (crimes?.live ?? []).find((x) => x.key === target.crimeKey)
      if (!c) { target = null; cool = 6; return { event: 'lost', reason: 'gone' } }
      target.x = c.ride?.moving ? c.ride.x : c.x
      target.z = c.ride?.moving ? c.ride.z : c.z
      if (c.phase === 'over') {
        const done = target
        target = null
        cool = 12
        if (c.good && !c.wronged) {
          stats.total++; stats.crime++
          return { event: 'intercepted', kind: 'crime', title: done.title, pay: done.pay, heatCool: done.heatCool, suspicion: done.suspicion }
        }
        return { event: 'lost', reason: 'missed' }
      }
      return null
    }

    const i = target.trafficIndex
    if (!traffic || i >= traffic.n || traffic.wrecked?.[i]) {
      const done = target
      target = null; cool = 10
      if (traffic?.wrecked?.[i]) {
        stats.total++; stats[done.kind]++
        return { event: 'intercepted', kind: done.kind, title: done.title, pay: done.pay, heatCool: done.heatCool, suspicion: done.suspicion }
      }
      return { event: 'lost', reason: 'gone' }
    }
    target.x = traffic.x[i]; target.z = traffic.z[i]
    const d = dist(target.x, target.z, car.x, car.z)
    if (d > 260) { target = null; cool = 8; return { event: 'lost', reason: 'escaped' } }
    if (active && d < 36 && traffic.v) traffic.v[i] = max(0, traffic.v[i] - 11 * dt)
    const tv = traffic.v?.[i] ?? 0
    if (d < 16 && Math.abs(car.speed ?? 0) < 5 && tv < 4.5) {
      target.hold += dt
      if (target.hold >= target.need) {
        const done = target
        target = null; cool = 15
        stats.total++; stats[done.kind]++
        return { event: 'intercepted', kind: done.kind, title: done.title, pay: done.pay, heatCool: done.heatCool, suspicion: done.suspicion }
      }
    } else target.hold = max(0, target.hold - dt * 0.5)
    return null
  }

  return {
    get target() { return target ? { ...target } : null },
    get stats() { return { ...stats } },
    scan, step,
    clear() { target = null; grace = 0 },
  }
}
