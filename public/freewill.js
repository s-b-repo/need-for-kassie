// Free will: things Sbu does because he decided to. Nobody hands them out and nothing in the story needs them.
//
//   Dares       pick one, pick how hard, put money on yourself. Win and the stake comes back with more on
//               top; lose and it is gone. The same dare again and again pays less each time.
//   The clock   any place on the map, against a time.
//   Calls       now and then the street asks something of him while he drives. Three answers, or drive on.
//               What he answers makes him Heart, Hustle or Chaos, and some people come back later.
// All of it fills one list (maxed). Pure logic: the host moves the money and draws the news.
//
//   const will = createFreeWill(storage, { random })
//   will.start(id, level, stake, { cash, place }) -> { ok, why }   id: a DARES id or 'clock' (place: { name, x, z });
//                                                                  the host takes the stake when it is ok
//   will.frame(dt, car, { busy, cash }) -> news[]   car: { x, z, speed (m/s), slip (rad), air, oncoming }
//   will.event(kind, detail) -> news[]              the sound events hustle.js hears too
//   will.choose(i, cash)     -> { ok, why } or the answer: { say, cash, heat, repair, boost, side, news }
//   will.quit()              -> news[]              gives up the dare; the stake is lost
//   will.active, will.call, will.state
// News: { type: 'won', name, cash, repair, boost, first } { type: 'lost', name, why, stake } { type: 'call', call }
//       { type: 'level', level, title } { type: 'path', side, title, perk } { type: 'maxed', cash }
export const KEY = 'need-for-kassie:freewill:1'
export const LEVELS = ['Easy', 'Hard', 'Mad']
export const STAKES = [0, 500, 2500, 10000]
export const ODDS = [1.5, 2, 3] // what comes back for each rand put down
const PURSE = [400, 1200, 3500], XP = [20, 45, 90], FADE = [1, 0.7, 0.45, 0.25]
export const MAXED_CASH = 250000
const HIT = 4 // m/s: hustle.js WRECK, softer knocks are scrapes
const JUMP = 60 // m in one frame: fast travel, not driving

// goal: per level. time: seconds, per level. unit: how the count is shown.
export const DARES = [
  { id: 'speed', name: 'Foot flat', text: (k) => `Hold ${[120, 160, 200][k]} km/h or more for ${[10, 12, 15][k]} seconds in all`, goal: [10, 12, 15], over: [120, 160, 200], time: [120, 120, 120], unit: 's' },
  { id: 'drift', name: 'Sideways', text: (k) => `Drift ${[150, 400, 900][k]} metres`, goal: [150, 400, 900], time: [120, 150, 180], unit: 'm' },
  { id: 'air', name: 'Wheels up', text: (k) => `Spend ${[2, 5, 10][k]} seconds off the ground`, goal: [2, 5, 10], time: [180, 240, 300], unit: 's' },
  { id: 'oncoming', name: 'Wrong side', text: (k) => `Drive ${[500, 1200, 2500][k]} metres into the oncoming traffic`, goal: [500, 1200, 2500], time: [150, 180, 240], unit: 'm' },
  { id: 'gaps', name: 'Needle and thread', text: (k) => `${[4, 10, 20][k]} near misses or threaded gaps`, goal: [4, 10, 20], time: [180, 210, 240], unit: '' },
  { id: 'clean', name: 'Not a scratch', text: (k) => `${[2, 5, 10][k]} km without hitting anything`, goal: [2000, 5000, 10000], time: [240, 420, 600], unit: 'm' },
  { id: 'saint', name: 'Model citizen', text: (k) => `${[1.5, 3, 5][k]} km under 60 km/h, no red lights, no hits, no offences`, goal: [1500, 3000, 5000], time: [240, 420, 660], unit: 'm' },
  { id: 'escape', name: 'Catch me', text: (k) => `Get chased at ${['one star', 'three stars', 'five stars'][k]} or more and get away`, goal: [1, 1, 1], stars: [1, 3, 5], time: [300, 480, 720], unit: '' },
]
export const CLOCK = { id: 'clock', name: 'Race the clock', kmh: [35, 50, 70] }
export const NEAR = 60 // m: arrived
// The time for a place this far off as the crow flies, in seconds: streets are about a third longer.
export const clockFor = (metres, level) => Math.round((metres * 1.33) / (CLOCK.kmh[level] / 3.6) + 15)

export const PATHS = {
  heart: { name: 'Heart', titles: ['Good neighbour', 'Kasi angel', 'Saint of Soweto'], perk: ['A win patches 10% of the car', 'A win patches 20% of the car', 'A win patches 35% of the car'], value: [0.1, 0.2, 0.35] },
  hustle: { name: 'Hustle', titles: ['Dealmaker', 'Mover', 'King of the corner'], perk: ['Wins pay 10% more', 'Wins pay 20% more', 'Wins pay 30% more'], value: [0.1, 0.2, 0.3] },
  chaos: { name: 'Chaos', titles: ['Loose bolt', 'Bad idea', 'Force of nature'], perk: ['5% more time, and a win fills some boost', '10% more time, and a win fills most of the boost', '15% more time, and a win fills the boost'], value: [0.05, 0.1, 0.15], boost: [0.4, 0.7, 1] },
}
export const STEPS = [3, 8, 15] // answers for each title
const TITLES = [[1, 'Passenger'], [3, 'Own driver'], [6, 'Nobody’s errand boy'], [10, 'Free agent'], [15, 'Main character'], [20, 'Maxed out']]
export const titleOf = (level) => TITLES.filter(([n]) => level >= n).at(-1)[1]
const levelOf = (xp) => { let n = 1; while (n < 20 && xp >= 50 * n * (n + 1)) n++; return n }

// Each answer: [side, label, what happens, { cash, heat, repair, boost }]. A call with `after` comes only once
// that call was given that answer. Everybody is invented.
export const CALLS = [
  { id: 'gogo', who: 'A gogo at the kerb', text: 'My child, the taxi left me and the clinic closes at four.', options: [
    ['heart', 'Pay her a cab', 'She writes your name in her Bible.', { cash: -200 }],
    ['hustle', 'Sell her your airtime', 'R50 richer. She counted it out in coins.', { cash: 50 }],
    ['chaos', 'Hoot until a taxi stops', 'Four taxis stop. Then the shouting starts.', { boost: 0.3 }]] },
  { id: 'wallet', who: 'On the tar', text: 'A fat wallet, a bank card and a photo of twins.', options: [
    ['heart', 'Phone the owner', 'He cries on the phone. He says he owes you one.', {}],
    ['hustle', 'Keep the cash, post the cards', 'R1 200. The twins look disappointed.', { cash: 1200 }],
    ['chaos', 'Throw the notes out the window', 'The whole street loves you for eleven seconds.', { boost: 0.5 }]] },
  { id: 'racer', who: 'A boy in a borrowed Citi', text: 'Uncle! Teach me to drive like you.', options: [
    ['heart', 'Send him to a driving school', 'You pay the first lesson. His mother phones to thank you.', { cash: -500 }],
    ['hustle', 'Charge him for a lesson', 'R400 for “look far ahead”. True, though.', { cash: 400 }],
    ['chaos', 'Show him a burnout', 'He films it. So does the camera on the pole.', { heat: 1, boost: 1 }]] },
  { id: 'pothole', who: 'Men with a bucket of sand', text: 'We fix the holes, boss. The council forgot them.', options: [
    ['heart', 'Buy them real tar', 'By lunch the road is better than the N1.', { cash: -800 }],
    ['hustle', 'Tell them which street pays', 'They cut you in for R300.', { cash: 300 }],
    ['chaos', 'Paint a face on the hole', 'It is on the news. The hole has fans.', {}]] },
  { id: 'dog', who: 'A dog in the fast lane', text: 'Brown, wet, and not moving for anybody.', options: [
    ['heart', 'Stop the traffic for it', 'It gets in. It smells like a river. It stays an hour.', { repair: 0.05 }],
    ['hustle', 'Find the reward poster', 'His name is Advocate and he is worth R900.', { cash: 900 }],
    ['chaos', 'Let it hang out the window', 'You are both barking now.', { boost: 0.6 }]] },
  { id: 'wedding', who: 'A groom next to a dead limousine', text: 'She is at the church. I am here. Please.', options: [
    ['heart', 'Send a friend with a car', 'He makes it with a minute left. You are invited to everything, forever.', {}],
    ['hustle', 'Name your price', 'R2 000. Love is not cheap on a Saturday.', { cash: 2000 }],
    ['chaos', 'Tell him to run', 'He runs. In those shoes. What a man.', { boost: 0.3 }]] },
  { id: 'poster', who: 'A man with campaign posters', text: 'R600 if you put my face on your car for the day.', options: [
    ['heart', 'Ask what he did for the street', 'He fixes one street lamp to prove a point. It works.', {}],
    ['hustle', 'Take the R600', 'His face is on the boot. Nobody looks at the boot.', { cash: 600 }],
    ['chaos', 'Draw a moustache on all of them', 'He gains two points in the polls.', {}]] },
  { id: 'meter', who: 'A car guard in a new bib', text: 'First day, boss. Nobody has given me anything.', options: [
    ['heart', 'Give him R100 and your cap', 'He stands two centimetres taller.', { cash: -100 }],
    ['hustle', 'Teach him the good corner', 'He pays you back by lunch, with interest.', { cash: 250 }],
    ['chaos', 'Swap jobs for ten minutes', 'You park a judge’s car on a flower bed.', { heat: 1 }]] },
  { id: 'scale', who: 'A scrap dealer', text: 'Bring me that old gate and I ask you nothing.', options: [
    ['heart', 'Tell him it is the school’s gate', 'He looks at his shoes. He donates a hinge.', {}],
    ['hustle', 'Sell him your own old parts', 'R1 500 for things that were rattling anyway.', { cash: 1500 }],
    ['chaos', 'Sell him his own fence', 'R900. He will work it out on Tuesday.', { cash: 900, heat: 1 }]] },
  { id: 'choir', who: 'A choir with no bus', text: 'Twenty of us, one competition, no wheels.', options: [
    ['heart', 'Pay for the bus', 'They sing for you at the robot. All verses.', { cash: -1500 }],
    ['hustle', 'Hire them for an advert', 'You take R1 000 for the introduction.', { cash: 1000 }],
    ['chaos', 'Have them sing at KSS', 'The patrol joins in on the chorus, then remembers itself.', { heat: 1 }]] },
  // People who remember.
  { id: 'gogo2', after: ['gogo', 0], who: 'The gogo from the clinic', text: 'I told my son about you. He has a panel shop.', options: [
    ['heart', 'Let him fix the neighbour’s car', 'He does both. Yours too. No argument allowed.', { repair: 0.25 }],
    ['hustle', 'Ask for the family discount', 'Fixed, and R500 for sending customers.', { cash: 500, repair: 0.15 }],
    ['chaos', 'Ask if he does flames', 'He does flames. He puts something in the tank as well.', { boost: 1 }]] },
  { id: 'wallet2', after: ['wallet', 0], who: 'The twins’ father', text: 'You gave me back my rent. Let me do this properly.', options: [
    ['heart', 'Tell him to spend it on the twins', 'He sends a drawing of your car. It has nine wheels.', { repair: 0.1 }],
    ['hustle', 'Accept the envelope', 'R4 000 and a handshake that hurts.', { cash: 4000 }],
    ['chaos', 'Put it all on the next dare', 'He fills your bottle and shouts at the sky.', { boost: 1 }]] },
  { id: 'wallet3', after: ['wallet', 1], who: 'Unknown number', text: 'I know who had my wallet. There were twins on the photo.', options: [
    ['heart', 'Give it back, and more', 'He is quiet for a long time. “Okay,” he says.', { cash: -2000 }],
    ['hustle', 'Settle it for R1 000', 'It is cheaper than a court. It feels like one.', { cash: -1000 }],
    ['chaos', 'Say it was somebody else', 'He gives KSS your number plate.', { heat: 2 }]] },
  { id: 'racer2', after: ['racer', 2], who: 'The boy, in a different car', text: 'Uncle, look! I can do the burnout now. Whose car? Eish.', options: [
    ['heart', 'Make him take it back', 'He leaves it washed, with petrol in it.', { cash: -300 }],
    ['hustle', 'Phone the owner about a finder’s fee', 'R1 800. The boy learns about business.', { cash: 1800 }],
    ['chaos', 'Race him to the corner', 'You win. The sirens come second.', { heat: 2, boost: 1 }]] },
  { id: 'dog2', after: ['dog', 0], who: 'The dog', text: 'It is back. It has brought a second dog.', options: [
    ['heart', 'Find them both a home', 'The panel beater takes them. He throws in a dent.', { repair: 0.2 }],
    ['hustle', 'Rent them out as guard dogs', 'R1 100. They sleep through the whole shift.', { cash: 1100 }],
    ['chaos', 'Start a gang', 'You are now the third most senior member.', { boost: 1 }]] },
  { id: 'scale2', after: ['scale', 2], who: 'The scrap dealer', text: 'Tuesday. I counted my fence.', options: [
    ['heart', 'Help him put it up again', 'Your hands hurt. He makes tea.', { cash: -900 }],
    ['hustle', 'Sell him a guard for it', 'R700. You recommend a dog.', { cash: 700 }],
    ['chaos', 'Offer him the gate', 'He laughs so much that he forgets to be angry. Almost.', { heat: 1 }]] },
]
const byId = new Map(CALLS.map((c) => [c.id, c]))
export const CALL_FOR = 22 // s a call waits for an answer
const GAP = [150, 270] // s between calls

const count = (v, most = 1e6) => (Number.isFinite(v) && v > 0 ? Math.min(most, Math.floor(v)) : 0)
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

export function createFreeWill(storage = memory(), { random = Math.random } = {}) {
  let raw = null
  try { raw = JSON.parse(storage.getItem(KEY) ?? 'null') } catch {}
  const ids = [...DARES.map((d) => d.id), 'clock']
  // Only what checks out is taken from a save.
  const wins = Object.fromEntries(ids.map((id) => [id, LEVELS.map((_, k) => count(raw?.wins?.[id]?.[k]))]))
  const sides = Object.fromEntries(Object.keys(PATHS).map((s) => [s, count(raw?.sides?.[s])]))
  const picks = new Map(CALLS.map((c) => [c.id, raw?.picks?.[c.id]]).filter(([, v]) => Number.isInteger(v) && v >= 0 && v < 3))
  let xp = count(raw?.xp), paid = raw?.paid === true
  let recent = Array.isArray(raw?.recent) ? raw.recent.filter((id) => ids.includes(id)).slice(-4) : []
  let run = null, call = null, wait = 60 + random() * 40, lastCall = null

  function save() {
    try { storage.setItem(KEY, JSON.stringify({ wins, sides, picks: Object.fromEntries(picks), xp, paid, recent })) } catch {}
  }
  const rank = (side) => STEPS.filter((n) => sides[side] >= n).length // 0 to 3
  const perk = (side, list = 'value') => (rank(side) ? PATHS[side][list][rank(side) - 1] : 0)
  function progress() {
    const list = [
      ...ids.map((id) => ({ name: id === 'clock' ? CLOCK.name : DARES.find((d) => d.id === id).name, done: wins[id].filter(Boolean).length, of: 3 })),
      ...Object.keys(PATHS).map((s) => ({ name: PATHS[s].name, done: rank(s), of: 3 })),
      { name: 'Street calls answered', done: picks.size, of: CALLS.length },
    ]
    const done = list.reduce((n, x) => n + x.done, 0), of = list.reduce((n, x) => n + x.of, 0)
    return { list, done, of, part: done / of }
  }
  function gain(points, news) {
    const was = levelOf(xp)
    xp = count(xp + points)
    const now = levelOf(xp)
    if (now > was) news.push({ type: 'level', level: now, title: titleOf(now) })
    if (!paid && progress().part >= 1) { paid = true; news.push({ type: 'maxed', cash: MAXED_CASH }) }
    save()
    return news
  }
  const fade = (id) => FADE[Math.min(FADE.length - 1, recent.filter((r) => r === id).length)]
  // What a win pays: the stake back, the odds on it and a purse.
  function prize(id, level, stake, metres = 0) {
    const purse = id === 'clock' ? Math.min(25, metres / 1000) * 400 * [1, 1.6, 2.5][level] : PURSE[level]
    return Math.round(stake + (purse + stake * (ODDS[level] - 1)) * fade(id) * (1 + perk('hustle')))
  }
  function win() {
    const r = run, first = !wins[r.id][r.level], cash = prize(r.id, r.level, r.stake, r.metres)
    run = null
    wins[r.id][r.level]++
    recent = [...recent, r.id].slice(-4)
    return gain(XP[r.level] * (first ? 2 : 1), [{ type: 'won', name: r.name, cash, first, repair: perk('heart'), boost: perk('chaos', 'boost') }])
  }
  function lose(why) {
    const r = run
    run = null
    return [{ type: 'lost', name: r.name, why, stake: r.stake }]
  }
  const met = () => (run && run.have >= run.goal ? win() : [])

  return {
    prize,
    get active() { return run && { ...run, left: Math.max(0, run.time - run.t) } },
    get call() { return call && { id: call.id, who: call.who, text: call.text, left: call.left, options: call.options.map(([side, label, , fx]) => ({ side, label, cost: Math.max(0, -(fx.cash ?? 0)) })) } },
    get state() {
      const level = levelOf(xp)
      return {
        xp, level, title: titleOf(level), next: level < 20 ? 50 * level * (level + 1) : null, wins, progress: progress(),
        paths: Object.keys(PATHS).map((s) => ({ id: s, name: PATHS[s].name, count: sides[s], rank: rank(s), title: rank(s) ? PATHS[s].titles[rank(s) - 1] : '', perk: rank(s) ? PATHS[s].perk[rank(s) - 1] : '', next: STEPS[rank(s)] ?? null })),
      }
    },
    start(id, level, stake = 0, { cash = 0, place = null, from = null, stakes = STAKES } = {}) {
      if (run) return { ok: false, why: 'One dare at a time' }
      if (!ids.includes(id) || !LEVELS[level] || !stakes.includes(stake)) return { ok: false, why: 'No such dare' }
      if (stake > cash) return { ok: false, why: 'You do not have that to put down' }
      const more = 1 + perk('chaos')
      if (id === 'clock') {
        const metres = place && from ? Math.hypot(place.x - from.x, place.z - from.z) : NaN
        if (!(metres >= 500)) return { ok: false, why: 'Pick a place further off' }
        run = { id, level, stake, name: 'To ' + place.name, text: 'Get there in time', goal: 1, have: 0, unit: '', t: 0, time: clockFor(metres, level) * more, place: { ...place }, metres }
      } else {
        const d = DARES.find((x) => x.id === id)
        run = { id, level, stake, name: d.name, text: d.text(level), goal: d.goal[level], have: 0, unit: d.unit, t: 0, time: d.time[level] * more }
      }
      return { ok: true }
    },
    quit: () => (run ? lose('You called it off') : []),
    frame(dt, car, { busy = false } = {}) {
      const news = []
      dt = Math.max(0, Math.min(0.25, +dt || 0))
      if (run) {
        const r = run, went = r.x === undefined ? 0 : Math.hypot(car.x - r.x, car.z - r.z)
        r.x = car.x; r.z = car.z
        r.t += dt
        const step = Math.abs(car.speed) * dt, kmh = Math.abs(car.speed) * 3.6
        if (went > JUMP) news.push(...lose('You took a lift'))
        else {
          const d = DARES.find((x) => x.id === r.id)
          if (r.id === 'speed') { if (kmh >= d.over[r.level]) r.have += dt }
          else if (r.id === 'drift') { if (!car.air && car.speed > 10 && car.slip > 0.26) r.have += step }
          else if (r.id === 'air') { if (car.air) r.have += dt }
          else if (r.id === 'oncoming') { if (car.oncoming && car.speed > 8) r.have += step }
          else if (r.id === 'clean' || r.id === 'saint') r.have += step
          else if (r.id === 'clock') { r.metresLeft = Math.hypot(r.place.x - car.x, r.place.z - car.z); if (r.metresLeft < NEAR) r.have = 1 }
          if (r.id === 'saint' && kmh > 63) news.push(...lose('Over 60. A model citizen does not'))
          else if (r.have >= r.goal) news.push(...met())
          else if (r.t >= r.time) news.push(...lose('Out of time'))
        }
      }
      if (call) {
        if ((call.left -= dt) <= 0 || busy) { call = null; wait = 60 + random() * 60 }
      } else if (!busy && (wait -= dt) <= 0) {
        // Somebody who remembers him comes first; then the calls not had yet; then any but the last.
        const open = CALLS.filter((c) => c.id !== lastCall && (c.after ? !picks.has(c.id) && picks.get(c.after[0]) === c.after[1] : true))
        const back = open.filter((c) => c.after && c.after[0] !== lastCall), fresh = open.filter((c) => !c.after && !picks.has(c.id))
        const from = back.length ? back : fresh.length ? fresh : open.filter((c) => !c.after)
        const next = from[Math.min(from.length - 1, Math.floor(random() * from.length))]
        lastCall = next.id
        call = { ...next, left: CALL_FOR }
        wait = GAP[0] + random() * (GAP[1] - GAP[0])
        news.push({ type: 'call', call: this.call })
      }
      return news
    },
    event(kind, detail = {}) {
      if (!run) return []
      const id = run.id
      if (kind === 'crash' && (detail?.strength ?? HIT) >= HIT && (id === 'clean' || id === 'saint')) return lose('You hit something')
      if (id === 'saint' && ['red-light', 'offence', 'camera-flash', 'knocked'].includes(kind)) return lose('That was not a model citizen')
      if (kind === 'busted') return lose('Busted')
      if (id === 'gaps' && (kind === 'close-pass' || kind === 'thread')) { run.have++; return met() }
      if (id === 'escape' && kind === 'escaped') {
        const need = DARES.find((d) => d.id === 'escape').stars[run.level]
        if ((detail?.peak ?? 0) >= need) { run.have = 1; return met() }
      }
      return []
    },
    choose(i, cash = 0) {
      const option = call && byId.get(call.id).options[i]
      if (!option) return { ok: false, why: '' }
      const [side, , say, fx] = option
      if ((fx.cash ?? 0) < 0 && cash < -fx.cash) return { ok: false, why: 'You do not have that on you' }
      const id = call.id, was = rank(side), fresh = !picks.has(id), news = []
      call = null
      // People remember the last thing he said to them, so another answer another day opens the other door.
      picks.set(id, i)
      sides[side] = count(sides[side] + 1)
      if (rank(side) > was) news.push({ type: 'path', side, title: PATHS[side].titles[was], perk: PATHS[side].perk[was] })
      gain(fresh ? 25 : 8, news)
      return { ok: true, side, say, cash: fx.cash ?? 0, heat: fx.heat ?? 0, repair: fx.repair ?? 0, boost: fx.boost ?? 0, news }
    },
    // For the scripted checks: the next call comes at once.
    hurry() { wait = 0 },
  }
}
