// The people behind the counters: who runs each spaza, bottle store and market table, what they say, and the
// special sauce they keep for a customer they like. nightlife.js shows them; the sauce is an event of
// inventory.js use() ('boost' or 'slowmo-fill').
//
// The jokes follow banter.js's house rules: the keeper is the funny one and wins every exchange. The joke is on
// Sbu, his car, prices, load-shedding and neighbours; where somebody comes from is never the punchline, and
// nobody is cast as a crook for it. Everybody is invented.
//
//   keeperAt(kind, x, z)                       who runs the shop at this place: always the same person
//   const counter = createCounter({ random, now })   now() in seconds
//     counter.hello(keeper)                    the greeting
//     counter.sold(keeper, food)               food earns the sauce -> { text, sauce: null | { name, event } }
//     counter.refuse(keeper)                   what they say when he cannot pay or carry it
//
// What they remember of him is kept (keepertalk.js has the lines, keeperlife.js puts it on the road):
//
//   const regulars = createKeepers(storage, { played, random })   played(): seconds played ever
//     regulars.level(id), .visits(id), .next(id)   0 to 3 (LEVELS); buys at this counter; { need, name } to the next level
//     regulars.off(id)                share taken off the price: 0 to MOST, never more
//     regulars.bought(id)             a purchase. Counts as one visit every GAP seconds → { up: level or 0 }
//     regulars.room(id), .owed(id), .due(id)   what he may still take on the book, what stands there, seconds to pay it
//     regulars.lend(id, rand)         true when it goes on the book     regulars.settle(id)  it is paid → rand
//     regulars.frame()                → [{ type: 'due' | 'late', id, rand }]: a reminder, and a level lost
//     regulars.taste(id)              his sauce → { first, count, boss }      regulars.sauces, .boss
//     regulars.canRun(id), .ran(id)   one sauce run a keeper every RUN_EVERY     regulars.runs, .best (per cent)
//     regulars.canHide(id), .hid(id)  a place behind the shop, for family
//     regulars.sulk(ids, seconds)     they have heard something: SULK less for a while
//     regulars.hello(keeper, moment)  the greeting that fits, or null for the ordinary one of the counter
//   momentOf({ heat, fresh, damage, dark, hour, wet, taxi })   how he arrives: the one thing worth a remark
//   createPot(keeper)                 what is left of the sauce: frame(dt, side), knock(strength), .left, pay()
import { TALK } from './keepertalk.js'

export const SAUCE_EVERY = 480 // s before the same keeper gives another
export const KEEPERS_KEY = 'need-for-kassie:keepers:1'
export const LEVELS = [{ at: 0, name: 'A stranger', off: 0 }, { at: 5, name: 'A regular', off: 0.1 }, { at: 15, name: 'Family', off: 0.15 }, { at: 40, name: 'Behind the counter', off: 0.2 }]
export const MOST = 0.2, SULK = 0.05
export const GAP = 180 // s of play before buying at the same counter is another visit
export const BOOK = { from: 2, most: 500, time: 3600, warn: 600 } // the level it opens at, rand, seconds to pay, seconds of warning
export const RUN = { every: 1200, near: 2000, far: 9000, base: 300, per: 10, refuse: 30 }
export const HIDE = { from: 2, every: 600 }
export const BOSS = 1.5 // what a free sauce does for the Sauce Boss
const { abs, floor, min, max, round } = Math

export const KEEPERS = [
  { id: 'blessing', name: 'Mama Blessing', from: 'Lagos', shop: 'Blessing’s Provisions', kinds: ['spaza', 'market'],
    hello: ['“My customer! You have lost weight. Sit. Buy something.”', '“Welcome! Don’t mind the generator. The generator is the only one here who works weekends.”', '“Ah, it’s you! I told my sister in Lagos about your driving. She is fasting for you.”', '“Customer, there are two kinds of jollof. Mine, and an apology.”'],
    sold: ['“God bless you. And your gearbox. Mostly your gearbox.”', '“For you, special price. It is the same price, but I say it with love.”', '“Good choice. The last man who bought that is now somebody’s husband.”', '“Take it. Greet your mother. Tell her I am feeding you.”'],
    refuse: ['“Customer, love is free. This one is not.”', '“You want credit? I want a house in Sandton. Let us both keep praying.”'],
    sauce: { name: 'Mama Blessing’s pepper sauce', event: 'boost', lines: ['“Wait! Special sauce, only for you. If you see your ancestors, greet them.”', '“Small-small pepper. In Lagos we give this to babies.” It is not small. The boost tank fills itself in fear.'] } },
  { id: 'emeka', name: 'Uncle Emeka', from: 'Enugu', shop: 'Emeka Everything Store', kinds: ['spaza', 'liquor', 'market'],
    hello: ['“Boss! Chairman! Director! What can I get for the whole board?”', '“I have two degrees and a shop. The shop is the one that phones me back.”', '“If I don’t have it, you don’t need it. If you need it, come back Thursday.”', '“Chairman, is that your car, or did it follow you?”'],
    sold: ['“Quality! My own brother uses that one. He complains, but he complains about everything.”', '“Receipt? Chairman, my face is the receipt. Fine, here is a receipt.”', '“Pleasure doing business. I have already told everybody you shop here.”'],
    refuse: ['“Chairman, the board has rejected your application.”', '“Come back with money. Or come back with stories. But the money first.”'],
    sauce: { name: 'Emeka’s suya spice', event: 'boost', lines: ['“Special sauce for the chairman. My grandmother’s recipe. She said never share it, but she also said never open a shop.”', '“Try this one. No, sit down first.” The engine can smell it too.'] } },
  { id: 'marlene', name: 'Tannie Marlene', from: 'Brakpan', shop: 'Marlene se Tuisnywerheid', kinds: ['spaza', 'market'],
    hello: ['“Hello my skat! Wipe your feet. Wipe your tyres also.”', '“Ag shame, look how thin. Your car as well.”', '“The koeksisters are fresh. The gossip is fresher.”', '“No swearing in here, please. That’s what the parking lot is for.”'],
    sold: ['“Lekker, my skat. And that Tupperware comes BACK, hey. I have your number plate.”', '“I put in an extra one. Don’t tell the dominee, I told him we’re out.”', '“Drive safely. I say that to everybody, but with you I mean it.”'],
    refuse: ['“Ag no, my skat. Prayers I give away. Stock I sell.”', '“Not today, liefie. I still have an unpaid milk tart from 1998.”'],
    sauce: { name: 'Tannie Marlene’s blatjang', event: 'slowmo-fill', lines: ['“Here’s my special sauce. Three people know the recipe and I’m not speaking to two of them.”', '“Blatjang, my skat. It goes on everything. Oom Piet put it on a wasp sting.” Time slows down respectfully.'] } },
  { id: 'kobus', name: 'Oom Kobus', from: 'Krugersdorp', shop: 'Kobus Drankwinkel', kinds: ['liquor'],
    hello: ['“Middag! I’m only here for five minutes.” He has been here since 1987.', '“Ja, no, well, fine. What are we braaiing?”', '“You know what your problem is? Tyre pressure. Everybody’s problem is tyre pressure.”', '“Quiet, the rugby’s on. Okay, it’s a replay. Still quiet.”'],
    sold: ['“That’s not for driving, hey. That’s for the fire. The fire is thirsty.”', '“Now you just need wood, meat, a grid and somebody who listens to advice.”', '“Good man. My shorts and I salute you.”'],
    refuse: ['“Boet, even my brother-in-law pays. Eventually.”', '“No money? Ag, then at least hold this torch while I fix the inverter.”'],
    sauce: { name: 'Oom Kobus’s braai sauce', event: 'boost', lines: ['“Special sauce. Secret ingredient: more of it.”', '“Don’t get it on the paint. Actually, the rust might like it.” The boost tank gets some as well.'] } },
  { id: 'craig', name: 'Craig', from: 'Parkhurst', shop: 'Craig’s Small-Batch Goods', kinds: ['market', 'liquor'],
    hello: ['“Hey bru. Everything here is hand-made, slowly, by somebody with a trust fund. Me.”', '“Welcome to the space. It’s not a shop, it’s a journey. The journey takes card.”', '“I left corporate for this. Corporate threw a party.”', '“That’s not dust, that’s patina. Your car has amazing patina.”'],
    sold: ['“Beautiful choice. It pairs well with a second one.”', '“I’ve wrapped it in newspaper. The newspaper is R60, but I’m not charging you. This once.”', '“Thanks bru. You’re basically family. I don’t give family discounts either.”'],
    refuse: ['“Ja, it’s not about the money, bru. But it’s a bit about the money.”', '“No stress. You can just look at it. Looking is artisanal.”'],
    sauce: { name: 'Craig’s heritage tomato reduction', event: 'slowmo-fill', lines: ['“Special sauce, just for you. It’s a sun-kissed heritage tomato reduction.” It is tomato sauce in a jam jar.', '“Aged eleven days. I check on it at night.” Everything slows down while he explains it.'] } },
  { id: 'thandi', name: 'Gogo Thandi', from: 'Orlando West', shop: 'Kwa-Gogo Tuck Shop', kinds: ['spaza'], voice: true,
    hello: ['“Sbu. I heard you before I saw you. The whole street did.”', '“Take off the cap when you greet me. Now put it back, that hair needs a clinic.”', '“You are late. For what? For everything, my child.”', '“The stove is on, the lights are on. Buy quickly, before the municipality notices.”'],
    sold: ['“Eat it here, where I can see you eat it.”', '“Good. Now you have food and no excuse.”', '“Keep the change? With what change, my child? You gave me the exact money and a button.”'],
    refuse: ['“I have a book for people who will pay tomorrow. It is a long book and a short tomorrow.”', '“No. And stand up straight while I say it.”'],
    sauce: { name: 'Gogo’s atchar', event: 'slowmo-fill', lines: ['“Special sauce for you. Not because you are special. Because you are thin.”', '“My atchar. It has buried three husbands and it is still good.” You see the whole street very slowly.'] } },
  { id: 'yusuf', name: 'Uncle Yusuf', from: 'Fordsburg', shop: 'Yusuf & Daughters', kinds: ['spaza', 'market'],
    hello: ['“Come in, come in! My daughters run the shop. I run the talking.”', '“For you, my friend, the best price. For the car, my condolences.”', '“You want mild, medium, or the one my doctor asked me to stop selling?”'],
    sold: ['“Excellent! My eldest says I must not give a discount, so I give you advice: change your oil.”', '“There we go. Fresh today. Yesterday was also today, once.”', '“Take a samoosa for the road. The road is long and the samoosa is short.”'],
    refuse: ['“My friend, I would, but the eldest is looking at me.”', '“Your pocket is fasting? Come back when it breaks.”'],
    sauce: { name: 'Uncle Yusuf’s green chutney', event: 'boost', lines: ['“Special sauce! Free! Don’t tell the daughters. They can see us. Act normal.”', '“One drop.” He gives you four. The boost tank says a small prayer.'] } },
]

export function keeperAt(kind, x, z) {
  const list = KEEPERS.filter((k) => k.kinds.includes(kind))
  if (!list.length) return null
  const h = Math.imul(floor(x) ^ 0x9e3779b9, 73856093) ^ Math.imul(floor(z), 19349663)
  return list[abs((h ^ (h >>> 13)) | 0) % list.length]
}

export function createCounter({ random = Math.random, now = () => Date.now() / 1000 } = {}) {
  const last = new Map(), given = new Map()
  // Never the same line twice running from one keeper.
  function line(keeper, part, list = keeper[part]) {
    const key = keeper.id + part
    let i = min(list.length - 1, floor(random() * list.length))
    if (i === last.get(key)) i = (i + 1) % list.length
    last.set(key, i)
    return list[i]
  }
  return {
    hello: (keeper) => line(keeper, 'hello'),
    refuse: (keeper) => line(keeper, 'refuse'),
    sold(keeper, food = false) {
      if (food && now() - (given.get(keeper.id) ?? -Infinity) >= SAUCE_EVERY) {
        given.set(keeper.id, now())
        return { text: line(keeper, 'sauce', keeper.sauce.lines), sauce: { name: keeper.sauce.name, event: keeper.sauce.event } }
      }
      return { text: line(keeper, 'sold'), sauce: null }
    },
  }
}

export const keeperOf = (id) => KEEPERS.find((k) => k.id === id) ?? null

export function momentOf({ heat = 0, fresh = false, damage = 0, dark = false, hour = 12, wet = 0, taxi = false } = {}) {
  return heat > 0 ? 'stars' : fresh ? 'fresh' : damage > 0.45 ? 'wreck' : dark ? 'dark' : hour < 4 ? 'night' : wet > 0.35 ? 'rain' : taxi ? 'taxi' : ''
}

// How a sauce behaves in a corner: thin ones run, thick ones forgive.
const RUNNY = { blessing: 1.15, emeka: 0.8, marlene: 0.9, kobus: 1, craig: 1.25, thandi: 0.85, yusuf: 1.1 }
export function createPot(id) {
  const runny = RUNNY[id] ?? 1
  let left = 100
  return {
    get left() { return left },
    get percent() { return round(left) },
    // side: metres per second squared, sideways or in a hard stop. An ordinary corner spills nothing.
    frame(dt, side) { const over = abs(side) - 3.5; if (over > 0 && dt > 0) left = max(0, left - over * 2.4 * runny * min(dt, 0.1)) },
    knock(strength) { if (strength > 0.8) left = max(0, left - min(30, 4 + strength * 3) * runny) },
    get refused() { return round(left) < RUN.refuse },
    pay: () => (round(left) < RUN.refuse ? 0 : RUN.base + RUN.per * round(left)),
  }
}

export function createKeepers(storage, { played = () => 0, random = Math.random } = {}) {
  let s = null
  try { s = JSON.parse(storage?.getItem(KEEPERS_KEY) ?? 'null') } catch {}
  const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {}), num = (v, hi) => (typeof v === 'number' && Number.isFinite(v) ? min(hi, max(0, v)) : null)
  const some = (o, hi) => { const r = {}; for (const k of KEEPERS) { const v = num(plain(o)[k.id], hi); if (v !== null) r[k.id] = v } return r }
  s = plain(s)
  const visits = some(s.visits, 1e6), run = some(s.run, 1e9), hide = some(s.hide, 1e9), last = some(s.last, 1e9), sauces = KEEPERS.map((k) => k.id).filter((id) => Array.isArray(s.sauces) && s.sauces.includes(id)), book = {}
  for (const k in visits) visits[k] = floor(visits[k])
  for (const k of KEEPERS) { const [rand, due, state] = Array.isArray(plain(s.book)[k.id]) ? s.book[k.id] : []; if (num(rand, BOOK.most) > 0) book[k.id] = [round(num(rand, BOOK.most)), num(due, 1e9) ?? played() + BOOK.time, state === 1 || state === 2 ? state : 0] }
  let runs = floor(num(s.runs, 1e6) ?? 0), best = floor(num(s.best, 100) ?? 0), sulk = plain(s.sulk), said = {}
  sulk = { until: num(sulk.until, 1e9) ?? 0, ids: Array.isArray(sulk.ids) ? sulk.ids.filter(keeperOf) : [] }
  const save = () => { try { storage?.setItem(KEEPERS_KEY, JSON.stringify({ v: 1, visits, sauces, book, run, hide, last, runs, best, sulk })) } catch {} }
  const level = (id) => LEVELS.findLastIndex((l) => (visits[id] ?? 0) >= l.at)
  const pick = (id, part) => {
    const list = [TALK[id]?.[part] ?? []].flat()
    if (!list.length) return null
    let i = min(list.length - 1, floor(random() * list.length))
    if (said[id + part] === i) i = (i + 1) % list.length
    said[id + part] = i
    return list[i]
  }
  const sulking = (id) => sulk.until > played() && sulk.ids.includes(id)
  const keepers = {
    visits: (id) => visits[id] ?? 0,
    level,
    next(id) { const l = LEVELS[level(id) + 1]; return l ? { need: l.at - (visits[id] ?? 0), name: l.name, off: l.off } : null },
    off: (id) => min(MOST, max(0, LEVELS[level(id)].off - (sulking(id) ? SULK : 0))),
    bought(id) {
      if (!keeperOf(id) || played() - (last[id] ?? -Infinity) < GAP) return { up: 0 }
      const was = level(id)
      visits[id] = (visits[id] ?? 0) + 1
      last[id] = played()
      save()
      return { up: level(id) > was ? level(id) : 0 }
    },
    owed: (id) => book[id]?.[0] ?? 0,
    due: (id) => (book[id] ? book[id][1] - played() : Infinity),
    // Somebody who is late takes nothing more until the page is clean.
    room: (id) => (level(id) < BOOK.from || book[id]?.[2] === 2 ? 0 : BOOK.most - (book[id]?.[0] ?? 0)),
    lend(id, rand) {
      if (!(rand > 0) || rand > keepers.room(id)) return false
      book[id] = [(book[id]?.[0] ?? 0) + round(rand), book[id]?.[1] ?? played() + BOOK.time, book[id]?.[2] ?? 0]
      save()
      return true
    },
    settle(id) { const rand = book[id]?.[0] ?? 0; delete book[id]; if (rand) save(); return rand },
    frame() {
      const out = []
      for (const id in book) {
        const b = book[id], left = b[1] - played()
        if (left <= 0 && b[2] < 2) {
          b[2] = 2
          // One level down: back to the first day of the one before.
          const l = level(id)
          if (l > 0) visits[id] = LEVELS[l - 1].at
          out.push({ type: 'late', id, rand: b[0] })
        } else if (left > 0 && left <= BOOK.warn && !b[2]) { b[2] = 1; out.push({ type: 'due', id, rand: b[0] }) }
      }
      if (out.length) save()
      return out
    },
    get sauces() { return sauces.slice() },
    get boss() { return sauces.length === KEEPERS.length },
    taste(id) {
      const first = !!keeperOf(id) && !sauces.includes(id)
      if (first) { sauces.push(id); save() }
      return { first, count: sauces.length, boss: first && sauces.length === KEEPERS.length }
    },
    canRun: (id) => played() - (run[id] ?? -Infinity) >= RUN.every,
    ran(id) { run[id] = played(); save() },
    delivered(percent) { runs++; best = max(best, min(100, round(percent))); save() },
    get runs() { return runs }, get best() { return best },
    canHide: (id) => level(id) >= HIDE.from && played() - (hide[id] ?? -Infinity) >= HIDE.every,
    hid(id) { hide[id] = played(); save() },
    sulk(ids, seconds) { sulk = { until: played() + seconds, ids: ids.filter(keeperOf) }; save() },
    sulking,
    line: pick,
    hello(keeper, moment = '') {
      const id = keeper.id
      if (book[id]?.[2] === 2) return pick(id, 'late')
      if (moment === 'taxi' ? random() < 0.4 : moment) return pick(id, moment)
      if (book[id]?.[2] === 1) return pick(id, 'due')
      const r = random()
      if (level(id) >= 1 && r < 0.3) return pick(id, 'gossip')
      return level(id) >= 2 && r < 0.7 ? pick(id, 'known') : null
    },
    save,
  }
  return keepers
}
