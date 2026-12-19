// Random KSS roadside stops while Sbu cruises: who flags him down, what they want, and what it costs.
// Everyone here is in the fictional KSS. The joke is on the system and on Sbu, never on the public.
//
// Six officers, picked at random (more bent ones at month-end and at night):
//   book       by the book: licence and a breath test (venues.js breathTest). Offer cash and he may be a sting.
//   cooldrink  "something for a cooldrink": R200 and you go. Haggle, and he may take R100 or want R300.
//              Refuse, and he finds a fine or searches the car.
//   thirsty    wants a cold one out of your car (inventory 'quart'), or R200 if there is none.
//   smoker     smells dagga (you have some, or you smoked); share it and you never met.
//   lazy       does not care. Waves you on, drunk or not.
//   joker      a breath test with commentary ("there is blood in your alcohol"); sometimes generous.
//
// Pure logic, no DOM. The host shows the stop (a panel, like venueUI.js) and acts on what choose() returns.
//
//   const stops = createStops({ random })
//   stops.frame(dt, { speed, hour, day, date, heat, busy, has, stoned })  -> null, or a stop kind when one happens now
//       busy: a chase, a race, a story drive or a venue: no stops. dt in real seconds. has(id) and stoned
//       (as for startStop) let the officer who smells dagga turn up: without them he never does.
//   const s = startStop(kind, { bac, stoned, professional, has, level, random })
//       has(id): does the car hold inventory item id ('quart', 'dagga')
//   s.officer, s.open  ->  { line, text, choices: [{ id, label, cost }] }
//   s.choose(id)       ->  { done, go, pay, take, laws, docket, search, line, text, choices }
//       go: drive on. pay: rand to take from the wallet. take: an inventory item id to hand over.
//       laws: venues.js / inventory.js law ids to charge (docket.note('charge', { law })).
//       docket: wanted.js events ('bribe', 'bribe-refused', 'sting'). search: run inventory search().
//       done false: the stop goes on with the new `choices`.
//   s.player           Sbu's own line for this moment (voice id), or null
//
// Voice ids: stop-<officer>-<part>-<nn> and sbu-stop-*, all in soundstage.json (AI Music/voice/build-npc-lines.py).
import { breathTest } from './venues.js'

export const BRIBE = 200
export const OFFICERS = {
  book: { name: 'Officer, by the book', weight: 30 },
  cooldrink: { name: 'Officer, thirsty for cash', weight: 25 },
  thirsty: { name: 'Officer, thirsty for real', weight: 12 },
  smoker: { name: 'Officer with a nose', weight: 10 },
  lazy: { name: 'Officer at the end of his shift', weight: 15 },
  joker: { name: 'Officer with a breathalyser and opinions', weight: 8 },
}
export const ORDER = Object.keys(OFFICERS)

// Recorded takes per part (build-npc-lines.py writes the same). Each officer keeps one voice for the stop.
export const TAKES = {
  book: { greet: 3, pass: 1, over: 1, refused: 2, sting: 1, took: 1 },
  cooldrink: { ask: 4, paid: 2, fine: 1, search: 1, 'haggle-ok': 1, 'haggle-no': 1 },
  thirsty: { ask: 3, none: 1, given: 2, paid: 1, refused: 1, pass: 1, over: 1 },
  smoker: { ask: 3, given: 2, paid: 1, search: 1 },
  lazy: { wave: 4, 'drunk-wave': 1 },
  joker: { blow: 2, over: 2, under: 1, generous: 1, paid: 1 },
}
const id = (officer, part, random) => `stop-${officer}-${part}-${String(1 + Math.floor(random() * (TAKES[officer][part] ?? 1))).padStart(2, '0')}`
const sbu = (part, n, random) => `sbu-stop-${part}-${1 + Math.floor(random() * n)}`

// How often: about one stop per 12 real minutes of cruising by day, one per 5 at night, more on
// Friday and Saturday nights. Never sooner than 4 minutes after the last.
const GAP = 240
export function rate({ hour = 12, day = 3 } = {}) {
  const h = ((+hour % 24) + 24) % 24, night = h >= 20 || h < 4
  return (night ? 1 / 300 : 1 / 720) * (night && (day === 5 || day === 6) ? 1.5 : 1)
}

export function pick({ hour = 12, date = 15, has = () => false, stoned = 0 } = {}, random = Math.random) {
  const h = ((+hour % 24) + 24) % 24, night = h >= 20 || h < 4
  const w = Object.fromEntries(ORDER.map((k) => [k, OFFICERS[k].weight]))
  if (date >= 25 || date <= 2) w.cooldrink *= 1.6 // month-end: payday is far
  if (night) { w.book *= 1.3; w.lazy *= 1.3 }
  if (!(has('dagga') || stoned > 0)) w.smoker = 0
  const total = ORDER.reduce((n, k) => n + w[k], 0)
  let r = random() * total
  for (const k of ORDER) if ((r -= w[k]) < 0) return k
  return 'book'
}

export function createStops({ random = Math.random } = {}) {
  let since = GAP * 0.5
  return {
    frame(dt, ctx = {}) {
      since += dt
      if (ctx.busy || (ctx.heat ?? 0) > 0 || !(ctx.speed > 3) || since < GAP) return null
      if (random() >= rate(ctx) * dt) return null
      since = 0
      return pick(ctx, random)
    },
    get since() { return since },
  }
}

export function startStop(kind, { bac = 0, stoned = 0, professional = false, has = () => false, level = 0, random = Math.random } = {}) {
  if (!OFFICERS[kind]) throw new Error('no such officer: ' + kind)
  const test = () => breathTest(bac, { professional, random })
  const go = (extra) => ({ done: true, go: true, pay: 0, take: null, laws: [], docket: [], search: false, ...extra })
  const pay = (n, extra) => go({ pay: n, docket: ['bribe'], ...extra })
  const C = {
    blow: { id: 'blow', label: 'Blow into it' },
    bribe: { id: 'bribe', label: `Offer R${BRIBE}`, cost: BRIBE },
    pay: { id: 'pay', label: `Pay R${BRIBE}`, cost: BRIBE },
    haggle: { id: 'haggle', label: 'Offer R100', cost: 100 },
    refuse: { id: 'refuse', label: 'Refuse' },
    quart: { id: 'quart', label: 'Hand over a quart' },
    dagga: { id: 'dagga', label: 'Share the dagga' },
    drive: { id: 'drive', label: 'Drive on' },
    generous: { id: 'generous', label: `Pay R${BRIBE}`, cost: BRIBE },
  }
  let player = null
  let open
  const say = (part) => id(kind, part, random)
  // The breath test's result, in this officer's voice.
  const verdict = () => {
    const t = test(), joke = kind === 'joker'
    if (!t.over) return go({ reading: t.reading, line: say(joke ? 'under' : 'pass'), text: joke ? 'Very little alcohol in your blood. Very little blood in your alcohol. You can go.' : t.text })
    return go({ go: false, laws: ['drunk-driving'], reading: t.reading, line: say('over'), text: joke ? `${t.reading.toFixed(2)}. Your alcohol has some blood in it. Out of the car.` : t.text })
  }
  const choose = {
    book(c) {
      if (c === 'blow') return verdict()
      if (c === 'bribe') {
        const r = random()
        if (r < 0.15) return pay(BRIBE, { line: say('took'), text: 'He looks both ways, and the note is gone. "Drive safe."' })
        if (r < 0.15 + 0.05 + 0.02 * Math.max(0, Math.min(5, level))) return go({ go: false, docket: ['sting'], line: say('sting'), text: 'He smiles and taps his chest. A camera. "Thank you, sir. That is on record."' })
        const t = test()
        return go({ go: !t.over, laws: t.over ? ['drunk-driving'] : [], docket: ['bribe-refused'], reading: t.reading, line: say('refused'), text: 'Are you trying to bribe an officer? Blow. Now.' + (t.over ? ` ${t.reading.toFixed(2)}. Out of the car.` : ' Lucky for you, you are under the limit.') })
      }
      return null
    },
    cooldrink(c) {
      if (c === 'pay') { player = sbu('cooldrink', 3, random); return pay(BRIBE, { line: say('paid'), text: 'The note disappears. "Pleasure doing business. I never saw you."' }) }
      if (c === 'haggle') {
        if (random() < 0.5) return pay(100, { line: say('haggle-ok'), text: '"One hundred? Eish. Fine. Today only."' })
        return { done: false, line: say('haggle-no'), text: '"One hundred? You think I am a cheap cop? Now it is three hundred."', choices: [{ id: 'pay300', label: 'Pay R300', cost: 300 }, C.refuse] }
      }
      if (c === 'pay300') return pay(300, { line: say('paid'), text: '"See? Not so hard."' })
      if (c === 'refuse') {
        if (random() < 0.5) return go({ pay: 500, line: say('fine'), text: '"No cooldrink? Then let us see. Your number plate is very dirty. That is a five hundred rand fine."' })
        return go({ search: true, line: say('search'), text: '"Okay. Out of the car. We are going to search everything."' })
      }
      return null
    },
    thirsty(c) {
      if (c === 'quart') return go({ take: 'quart', line: say('given'), text: '"Ah, cold! You are a good citizen." He waves you on with it.' })
      if (c === 'pay') return pay(BRIBE, { line: say('paid'), text: '"Then I will buy my own. Go well."' })
      if (c === 'refuse') return { done: false, line: say('refused'), text: '"Fine. Then we do this properly. Blow."', choices: [C.blow] }
      if (c === 'blow') return verdict()
      return null
    },
    smoker(c) {
      if (c === 'dagga') return go({ take: 'dagga', line: say('given'), text: '"Confiscated. For the evidence room. My evidence room."' })
      if (c === 'pay') return pay(BRIBE, { line: say('paid'), text: '"Cash also smells nice. Go."' })
      if (c === 'refuse') return go({ search: true, line: say('search'), text: '"No? Then I search the car, and I keep what I find."' })
      return null
    },
    lazy() { return go({ text: 'He is already back in his chair.' }) },
    joker(c) {
      if (c === 'blow') {
        const t = test()
        if (t.over && bac < 0.1 && random() < 0.5) return { done: false, reading: t.reading, line: say('generous'), text: `${t.reading.toFixed(2)}. "Today I am feeling generous. Two hundred, and this machine is broken."`, choices: [C.generous, C.refuse] }
        return verdict()
      }
      if (c === 'generous') return pay(BRIBE, { line: say('paid'), text: '"See? Broken. Terrible machine. Drive slowly."' })
      if (c === 'refuse') return go({ go: false, laws: ['drunk-driving'], line: say('over'), text: '"Then the machine works again. Out of the car."' })
      return null
    },
  }
  switch (kind) {
    case 'book': open = { line: say('greet'), text: '"Good evening, driver. Licence, and blow into this for me."', choices: [C.blow, C.bribe] }; break
    case 'cooldrink': open = { line: say('ask'), text: `"It is month-end, driver. Something for a cooldrink? R${BRIBE}."`, choices: [C.pay, C.haggle, C.refuse] }; break
    case 'thirsty':
      open = has('quart')
        ? { line: say('ask'), text: '"Hot day, hey? You got a cold one in the car? For me, not for you."', choices: [C.quart, C.pay, C.refuse] }
        : { line: say('none'), text: `"Nothing cold to drink in there? Then it is R${BRIBE}, my friend."`, choices: [C.pay, C.refuse] }
      break
    case 'smoker': open = { line: say('ask'), text: '"What is that smell? Hmm. Share, and we never met."', choices: has('dagga') ? [C.dagga, C.pay, C.refuse] : [C.pay, C.refuse] }; break
    case 'lazy':
      open = { line: say(bac >= 0.05 ? 'drunk-wave' : 'wave'), text: bac >= 0.05 ? '"You smell like a tavern on payday. Not my problem. Go."' : '"Go, go, go. My shift ends in ten minutes."', choices: [C.drive] }
      player = sbu('lazy', 2, random)
      break
    case 'joker': open = { line: say('blow'), text: '"Blow, blow. Long one. Hmm. Sir, there is blood in your alcohol."', choices: [C.blow] }; player = sbu('blood', 2, random); break
  }
  return {
    officer: kind,
    get open() { return open },
    get player() { return player },
    choose(c) {
      if (!open.choices.some((x) => x.id === c)) return null
      const r = choose[kind](c)
      if (r && !r.done) open = { line: r.line, text: r.text, choices: r.choices }
      return r
    },
  }
}
