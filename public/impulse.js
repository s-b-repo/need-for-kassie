// "When I remember I have free will": the random things people get out and do on a pavement for no reason,
// as they do in the clips under #freewill. Sbu stops the car, gets out, and does one of ACTS.
// Three kinds of game:
//
//   beat     a marker crosses a bar; press as it passes through the mark. Eight beats, quicker each time.
//   balance  hold A or D against the wobble until the time is up. Going too far is the end of it.
//   talk     somebody's mood and three things to say. Three rounds; one answer suits the mood.
//
// How it went (0 to 3 stars) gives a clip its views; views pay and bring followers; followers raise the pay.
// Doing something different every time pays more, the same thing again pays less. Pure logic apart from
// createSbu, which puts him and his onlookers on the pavement (streetmoments.js stage, walkers.hold).
//
//   const free = createImpulse(storage, { random })
//   free.start(id) -> { ok, why }
//   free.press(k)                     beat: anything; talk: 0, 1 or 2 (as shown)
//   free.frame(dt, { lean, speed, busy }) -> null or how it ended: { name, stars, views, cash, followers, rank, left }
//                                     lean: -1, 0 or 1, the key held. Driving off or trouble ends it: left: true
//   free.quit(), free.active (what to draw), free.state
//   free.pull                         how quickly followers come: 1, unless people know him from somewhere else
import { along } from './roam.js'
import { stage } from './streetmoments.js'

export const KEY = 'need-for-kassie:impulse:1'
export const STILL = 2.5 // m/s: slower than this he can get out
export const BEATS = 8, STAND = 12, ANSWER = 9 // beats; seconds to balance; seconds for each answer
export const DUET = 1.5 // joining somebody in
const FADE = [1, 0.6, 0.35, 0.2]

const WOMEN = ['lady', 'braids', 'woman', 'curvy', 'thick'], MEN = ['man', 'locs', 'heavy', 'hoodie', 'strong']
// talk rounds: [what they do or say, the answer that suits it, two that do not]
export const ACTS = [
  { id: 'dance', kind: 'beat', name: 'Dance with no music', text: 'Pick a spot. Move like the speaker is on.', pose: 'dance', win: 'Three strangers joined in. Nobody asked what song it was.', lose: 'A child told you to stop.' },
  { id: 'wave', kind: 'beat', name: 'Wave as if you are famous', text: 'Every car. Every window. With confidence.', pose: 'point', win: 'Somebody asked for a selfie. They still do not know who you are.', lose: 'One man waved back. He was calling a taxi.' },
  { id: 'highfive', kind: 'beat', name: 'High-five the whole pavement', text: 'Do not leave anybody hanging.', pose: 'point', win: 'Not one hand missed. The street feels lighter.', lose: 'You high-fived a gogo’s shopping.' },
  { id: 'commentate', kind: 'beat', name: 'Commentate on the traffic', text: 'Call it like a cup final.', pose: 'talk', win: 'A taxi changed lanes and the whole corner cheered.', lose: 'You ran out of breath before the robot changed.' },
  { id: 'kerb', kind: 'balance', name: 'Walk the kerb like a tightrope', text: 'The road is lava. It has always been lava.', pose: 'dance', win: 'End to end. Somebody hummed circus music.', lose: 'The lava got you.' },
  { id: 'statue', kind: 'balance', name: 'Stand dead still', text: 'Until somebody asks if you are okay.', pose: 'still', win: 'They put R5 at your feet.', lose: 'You sneezed.' },
  { id: 'kotas', kind: 'balance', name: 'Carry six kotas at once', text: 'Two trips are for other people.', pose: 'fold', win: 'Six kotas, no casualties.', lose: 'The atchar has landed.' },
  { id: 'stare', kind: 'balance', name: 'Point at the sky and look worried', text: 'Say nothing. See how many people look up.', pose: 'point', win: 'Eleven people looking up. A man says he sees it too.', lose: 'You laughed first.' },
  { id: 'apple', kind: 'talk', name: 'Ask a stranger for a bite', text: 'They have an apple. You have free will.', pose: 'talk', win: 'You got the bigger half.', lose: 'They finished it while looking at you.', rounds: [
    ['Frowns and holds the apple closer', 'Sorry, that sounded mad. It just looks good', 'Give it here', 'Is it even yours?'],
    ['Laughs: “You want MY apple?”', 'One bite. I will rate it out of ten', 'I can pay by EFT', 'Never mind, I hate apples'],
    ['Holds it out: “Small bite, hey”', 'Small bite. My word', 'Take the whole thing', 'What is wrong with it?']] },
  { id: 'compliment', kind: 'talk', name: 'Compliment a stranger', text: 'One true thing, and then let them go.', pose: 'talk', win: 'They walked off taller. So did you.', lose: 'They checked their pockets.', rounds: [
    ['Hurrying, bag half open', 'Your bag is open, and it is a great bag', 'Stop, I must tell you something', 'Why the rush?'],
    ['Adjusts a bright yellow hat, waits for you to say something', 'That hat is winning today', 'Is that a real hat?', 'My uncle had one, he is late now'],
    ['Smiles, looks at the time', 'That was all. Go well!', 'So, what are you doing later?', 'I have nine more']] },
  { id: 'photo', kind: 'talk', name: 'Ask a stranger into your family photo', text: 'Every family has one nobody can explain.', pose: 'talk', win: 'He is in the frame at your mother’s house now.', lose: 'You are a family of one.', rounds: [
    ['“Do I know you?”', 'No! That is the whole idea', 'You owe me money', 'Yes. Act normal'],
    ['“What must I do with my face?”', 'Like you are proud of me', 'Nothing, stay out of it', 'Cry a little'],
    ['“So who am I in the family?”', 'The uncle from Durban', 'The suspect', 'Nobody important']] },
  { id: 'usual', kind: 'talk', name: 'Order “the usual” where nobody knows you', text: 'You have never been here in your life.', pose: 'talk', win: 'There is a usual now. It has your name.', lose: 'They gave you a menu, slowly.', rounds: [
    ['“The usual… which usual?”', 'The one you make best', 'You should know this', 'Forget it'],
    ['Squints: “You are Thabo’s brother?”', 'Everybody is Thabo’s brother', 'Who is Thabo?', 'Prove it'],
    ['“With chilli, like always?”', 'Like always', 'I am allergic to always', 'What chilli?']] },
]
export const RANKS = [[0, 'Nobody yet', 0], [500, 'That one from the clip', 0.1], [2500, 'Known on this street', 0.2], [10000, 'Known in the province', 0.35], [40000, 'Free will influencer', 0.5]]
export const rankOf = (followers) => RANKS.filter(([n]) => followers >= n).length - 1

const count = (v) => (Number.isFinite(v) && v > 0 ? Math.min(1e9, Math.floor(v)) : 0)
const memory = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }

export function createImpulse(storage = memory(), { random = Math.random } = {}) {
  let raw = null
  try { raw = JSON.parse(storage.getItem(KEY) ?? 'null') } catch {}
  const ids = ACTS.map((a) => a.id)
  const best = Object.fromEntries(ids.map((id) => [id, Math.min(3, count(raw?.best?.[id]))]))
  let followers = count(raw?.followers), recent = Array.isArray(raw?.recent) ? raw.recent.filter((id) => ids.includes(id)).slice(-6) : []
  let run = null

  // Different things in a row, newest first, before one comes round again.
  const variety = (id) => { const seen = new Set([id]); for (const r of [...recent].reverse()) { if (seen.has(r)) break; seen.add(r) } return seen.size - 1 }
  const worth = (id) => { const again = recent.slice(-4).filter((r) => r === id).length; return again ? FADE[Math.min(3, again)] : 1 + 0.1 * Math.min(5, variety(id)) }

  function beat() { run.at = 0; run.long = 1.45 - 0.075 * run.n; run.wide = 0.26 - 0.014 * run.n; run.mark = 0.42 + random() * 0.4 }
  function round() {
    const [mood, ...say] = run.act.rounds[run.n], order = [0, 1, 2]
    for (let i = 2; i > 0; i--) { const j = Math.floor(random() * (i + 1)) % (i + 1); [order[i], order[j]] = [order[j], order[i]] }
    run.mood = mood; run.say = order.map((i) => say[i]); run.right = order.indexOf(0); run.t = 0
  }
  const step = (hit) => { run.n++; run.last = hit; if (hit) run.hits++ }
  function press(k) {
    if (!run) return
    if (run.act.kind === 'beat') {
      if (run.n >= BEATS) return
      step(Math.abs(run.at - run.mark) <= run.wide / 2)
      if (run.n < BEATS) beat()
    } else if (run.act.kind === 'talk' && k >= 0 && k < 3) {
      if (run.n >= run.act.rounds.length) return
      step(k === run.right)
      if (run.n < run.act.rounds.length) round()
    }
  }
  function end(left = false) {
    const { act, hits, t, duet } = run
    const rawStars = left ? 0 : act.kind === 'beat' ? (hits >= BEATS ? 3 : hits >= 6 ? 2 : hits >= 4 ? 1 : 0) : act.kind === 'talk' ? hits : t >= STAND ? 3 : t >= 8 ? 2 : t >= 4.5 ? 1 : 0
    const stars = Math.min(3, Math.max(0, rawStars))
    run = null
    if (left) return { id: act.id, name: act.name, left: true, stars: 0, views: 0, cash: 0, followers, rank: 0, text: '' }
    const was = rankOf(followers), views = Math.round(([300, 6000, 18000, 45000][stars] * (0.7 + 0.6 * random()) * worth(act.id) * (duet ? DUET : 1)) / 100) * 100
    const cash = stars ? Math.min(1500, Math.round(((60 + views / 60) * (1 + RANKS[was][2])) / 10) * 10) : 0
    if (stars) followers = count(followers + views * 0.02 * free.pull)
    best[act.id] = Math.max(best[act.id], stars)
    recent = [...recent, act.id].slice(-6)
    try { storage.setItem(KEY, JSON.stringify({ best, followers, recent })) } catch {}
    const now = rankOf(followers)
    return { id: act.id, name: act.name, left: false, stars, views, cash, followers, rank: now > was ? now : 0, text: stars ? act.win : act.lose }
  }
  const free = {
    press, worth, pull: 1,
    get active() {
      if (!run) return null
      const { act, n, hits, last, at, mark, wide, x, t, mood, say } = run
      return { id: act.id, kind: act.kind, name: act.name, text: act.text, n, hits, last, at, mark, wide, x, t, mood, say, of: act.kind === 'beat' ? BEATS : act.kind === 'talk' ? act.rounds.length : STAND }
    },
    get state() { const r = rankOf(followers); return { followers, best, rank: r, title: RANKS[r][1], next: RANKS[r + 1]?.[0] ?? null, bonus: RANKS[r][2] } },
    // duet: somebody on the pavement is doing the same thing and he joins in.
    start(id, { speed = 0, duet = false } = {}) {
      const act = ACTS.find((a) => a.id === id)
      if (run || !act) return { ok: false, why: run ? 'One thing at a time' : 'No such thing' }
      if (speed > STILL) return { ok: false, why: 'Stop the car first' }
      run = { act, duet, n: 0, hits: 0, last: null, t: 0, x: 0, v: 0, push: random() < 0.5 ? -1 : 1, turn: 1 }
      if (act.kind === 'beat') { beat(); run.at = -0.6 } else if (act.kind === 'talk') round()
      return { ok: true }
    },
    // The act that would pay best now, for whoever cannot choose.
    any() { const most = Math.max(...ids.map(worth)), list = ids.filter((id) => worth(id) >= most - 1e-9); return list[Math.floor(random() * list.length) % list.length] },
    quit: () => (run ? end(true) : null),
    frame(dt, { lean = 0, speed = 0, busy = false } = {}) {
      if (!run) return null
      if (busy || speed > STILL + 1) return end(true)
      dt = Math.max(0, Math.min(0.1, +dt || 0))
      run.t += dt
      const { kind } = run.act
      if (kind === 'beat') {
        if (run.n < BEATS && (run.at += dt / run.long) > 1) { step(false); if (run.n < BEATS) beat() }
        return run.n >= BEATS ? end() : null
      }
      if (kind === 'talk') {
        if (run.n < run.act.rounds.length && run.t > ANSWER) { step(false); if (run.n < run.act.rounds.length) round() }
        return run.n >= run.act.rounds.length ? end() : null
      }
      // The wobble: it leans further the further it leans, and a gust comes from one side or the other.
      if ((run.turn -= dt) <= 0) { run.turn = 0.7 + random() * 1.1; run.push = (random() < 0.5 ? -1 : 1) * (0.5 + 0.5 * random()) }
      run.v += (run.x * 1.1 + run.push * (0.4 + run.t * 0.03) + Math.sign(lean) * 2 - run.v * 1.3) * dt
      run.x += run.v * dt
      if (Math.abs(run.x) >= 1) { run.x = Math.sign(run.x); return end() }
      return run.t >= STAND ? end() : null
    },
  }
  return free
}

// Sbu on the pavement beside his car, with onlookers. spot: what walkers.hold takes, or null for nowhere to stand.
export function createSbu({ city, walkers, random = Math.random, look = () => 'locs' }) {
  let spot = null, view = null, serial = 0
  const who = (role) => walkers.people.find((p) => spot && p.pin === spot.key && p.role === role)
  return {
    get spot() { return spot },
    get view() { return spot && view },
    // avoid: { x, z }, people he must not be put on top of.
    out(act, car, avoid = null) {
      const fits = (e) => e && !e.dead && e.kind >= 3 && e.kind <= 7 && !e.lift && !(e.flags & (4 | 8 | 16 | 64)) && e.len > 26
      const hit = city.nearestRoad(car.x, car.z, 30, fits)
      if (!hit || !fits(hit.e)) return false
      const talk = act.kind === 'talk'
      const def = { cast: [
        ['sbu', 0, 0, talk ? 'other' : -90, act.pose, look() ?? 'locs', { top: 0xffce38, legs: 0x1b1b24 }],
        ['other', 1.3, 0.1, 'sbu', talk ? 'fold' : 'still', [...WOMEN, ...MEN]],
        ['fan', -1.9, 0.6, 'sbu', 'film', random() < 0.5 ? WOMEN : MEN],
        ...(talk ? [] : [['late', 2.7, 0.7, 'sbu', 'fold', random() < 0.5 ? WOMEN : MEN]]),
      ] }
      // A few metres ahead of the bonnet, on the side the car stands on if there is room there.
      const at = along(hit.e, hit.s, {}), face = Math.cos(car.h - at.h) >= 0 ? 1 : -1
      const side = (car.x - at.x) * -Math.cos(at.h) + (car.z - at.z) * -Math.sin(at.h) >= 0 ? 1 : -1
      for (const ahead of [9, 12, 15, 7, 18]) for (const k of [side, -side]) {
        const s = hit.s + face * ahead
        if (s < 6 || s > hit.e.len - 6) continue
        const set = stage(city, def, hit.e, s, k, random)
        if (!set || (avoid && Math.hypot(set.x - avoid.x, set.z - avoid.z) < 6)) continue
        spot = { key: 'impulse' + ++serial, kind: 'cast', x: set.x, z: set.z, n: set.cast.length, cast: set.cast }
        // Where to film him from: out in the road, looking at the pavement.
        const from = along(hit.e, s, {}), him = set.cast[0], d = Math.hypot(from.x - him.x, from.z - him.z) || 1
        view = { x: him.x, z: him.z, dx: (from.x - him.x) / d, dz: (from.z - him.z) / d }
        return true
      }
      return false
    },
    // How the people round him take it: pose numbers are streetmoments.js ACT.
    react(role, act) { const p = who(role); if (p) p.act = act },
    gone: () => !!spot && !!walkers.people.length && !who('sbu'),
    away() { spot = null },
  }
}
