// A stokvel: ten people, the same amount from each every round, and each round one of them takes the whole pot home.
// Pure rules; stokvellife.js puts them on the phone, on the Kasi page and, once in a while, on the road.
//
//   const club = createStokvel(storage, { played, random, date })     played(): seconds played ever; date(): the calendar
//   purse: { cash, take(rand) }     the wallet; take returns true when it was paid
//     club.offered, club.offer()    whether he has been asked at all (once)
//     club.open(tier)               a club of that size takes him     club.join(tier) → true
//     club.in, .club, .tier         the club he is in: TIERS[tier] with rand, pot and name
//     club.round, .order, .mine     0 to 9; who gets the pot when, 0 is he; his own round
//     club.left                     seconds until this round is paid out
//     club.paid, .owes, .auto       this round is paid; rounds behind; whether it is paid by itself (set with standing(on))
//     club.pay(purse)               what he owes and this round → { ok, rand, late }
//     club.frame(purse)             → news, see below
//     club.ask, club.answer(yes)    { kind: 'swap' | 'lend', who, rand, place } waiting for 1 yes, 0.5 half or 0 no
//     club.canJump, club.jump()     with trust enough: his turn now, once a cycle
//     club.credit, club.borrow(rand, purse)   what the club lends him, and doing it (purse.give)
//     club.lent, .loan, .debt       who owes him; what he owes back; what is left of a club he was thrown out of
//     club.leave(purse)             he goes by himself: his money back less one round, or what is still open of a pot he had →
//                                   { back, debt }, or null when he is in no club
//     club.envelope, club.fetch()   a pot that is his and has not been handed over → rand
//     club.heist, club.caught(won)  the treasurer is on the road with the pot; how that ended → rand back to the club
//     club.trust, .cycles           0 to 100; full cycles finished
//   news: { type }: 'paid' { rand }, 'remind' { rand, left }, 'behind' { rand }, 'out' { back, debt }, 'turn' { who, rand },
//     'pot' { rand, split }, 'split' { who, rand }, 'ask' (club.ask), 'gone' (the treasurer), 'lostpot', 'repaid' { who, rand },
//     'loan' { rand, ok }, 'december' { cash }, 'cycle' { bonus, next }, 'debt' { rand, left }
const { min, max, floor, round } = Math

export const STOKVEL_KEY = 'need-for-kassie:stokvel:1'
export const ROUND = 1200, WARN = 120 // seconds of play in a round, and before its end that somebody without the money hears of it
export const SIZE = 10, BONUS = 0.1
export const TIERS = [
  { rand: 200, name: 'Sunday Shoes Savings' },
  { rand: 1000, name: 'Phanda Pusha Club' },
  { rand: 5000, name: 'Ten Good Friends' },
].map((t) => ({ ...t, pot: t.rand * SIZE }))
export const TRUST = { start: 50, paid: 2, late: -5, yes: 4, half: 2, jump: 60, lend: 40, out: -25, left: -8, caught: 15 }
export const OFFER = 5000 // rand earned before anybody asks him
export const RUNS_OFF = 1 / 25 // of the rounds, the treasurer goes with the pot
export const SAVED = 0.9 // of the pot comes back when he is caught
export const ASKS = 0.4 // of the rounds somebody wants something
export const SULKS = { ids: ['blessing', 'yusuf'], seconds: 3600 }
export const FEE = 0.1 // on what the club lends
export const DECEMBER = 16 // from this day of December the next round is the last of the year

// Number 0 is Sbu. figure: who they are in a scene and on the
// pavement (cutscene.js, walkers.js). hands: said over an envelope. swap: why they would like another turn, or some money.
export const MEMBERS = [
  { name: 'You', first: 'You', job: 'driver', skin: '#8a5a3c', top: '#ffce38', hair: 'cap', hat: '#22303f' },
  { name: 'Sister Zanele', figure: 'lady', first: 'Zanele', job: 'nurse, night shift', skin: '#6f4630', top: '#e9f4f7', hair: 'bun', hat: '#1c1512',
    hands: 'I counted it twice, with gloves on. Do not spend it all on tyres.', swap: 'My daughter’s school wants the fees before Friday.' },
  { name: 'Bra Vusi', figure: 'elder', first: 'Vusi', job: 'rank marshal', skin: '#5b3826', top: '#e0702b', hair: 'hat', hat: '#7a2f1c',
    hands: 'Money in, money out, no pushing. Next!', swap: 'The gearbox of my cousin’s taxi is lying in my kitchen.' },
  { name: 'Mama Blessing', figure: 'woman', first: 'Blessing', job: 'Blessing’s Provisions', skin: '#4d2f20', top: '#2f8f5b', hair: 'wrap', hat: '#d6402b',
    hands: 'Take it, my customer. And remember where the good rice is sold.', swap: 'My fridge has resigned. A shop without a fridge is a cupboard.' },
  { name: 'Uncle Yusuf', figure: 'elder', first: 'Yusuf', job: 'Yusuf & Daughters', skin: '#a8754f', top: '#f3ead7', hair: 'beard', hat: '#4a4038',
    hands: 'Count it here, in front of everybody. Then we eat.', swap: 'Both daughters marry in the same month. They planned it.' },
  { name: 'Thabo', figure: 'worker', first: 'Thabo', job: 'welder', skin: '#6a4129', top: '#3b5b86', hair: 'short', hat: '#15100d',
    hands: 'Here. If the envelope breaks, I can weld it.', swap: 'My machine burned out. It took the wall plug along.' },
  { name: 'Gogo Dlamini', figure: 'gogo', first: 'Gogo', job: 'grandmother of eleven', skin: '#74492f', top: '#8a3b74', hair: 'wrap', hat: '#8a3b74',
    hands: 'It is all there. I sat on it the whole taxi ride.', swap: 'Eleven grandchildren, eleven pairs of school shoes. You do the sum.' },
  { name: 'Teacher Refilwe', figure: 'braids', first: 'Refilwe', job: 'maths, grade nine', skin: '#7d5036', top: '#c99b2c', hair: 'braids', hat: '#1b1411',
    hands: 'Ten times the same number. Even you can check that.', swap: 'The laptop with all the marks on it went swimming.' },
  { name: 'Lwazi', figure: 'youth', first: 'Lwazi', job: 'panel beater’s apprentice', skin: '#5f3b28', top: '#cfd6dd', hair: 'fade', hat: '#120d0b',
    hands: 'I did not even smell it. All right, I smelled it.', swap: 'I found a car. It has no engine, but the price is sweet.' },
  { name: 'Mr Motaung', figure: 'man', first: 'Mr Motaung', job: 'treasurer', skin: '#6b452f', top: '#2b2f3a', hair: 'glasses', hat: '#3a3029',
    hands: 'The books are in order. The books are always in order.', swap: 'A small matter with a small loan and a large man.' },
]
export const TREASURER = 9
export const HEIR = { name: 'Mrs Motaung', figure: 'lady', first: 'Mrs Motaung', job: 'treasurer, she has the key now', hair: 'bun', top: '#5a2f63', hands: 'I counted it. He did not come near it.', swap: 'He took the car and left me the instalments.' }

const LEND = [300, 5000]
const tens = (n) => round(n / 100) * 100
const clamp = (v, a, b) => min(b, max(a, v))

export function createStokvel(storage, { played = () => 0, random = Math.random, date = () => new Date() } = {}) {
  let s
  const fresh = () => ({ v: 1, offered: false, tier: -1, round: 0, order: [], paid: false, warned: false, trust: TRUST.start, due: 0, owes: 0, put: 0, auto: true, loans: [], loan: null, ask: null, split: 0, jumped: false, clean: true, envelope: 0, heist: null, heir: false, cycles: 0, best: 0, year: 0, debt: 0, next: 0, got: 0 })
  function read() {
    let d = null
    try { d = JSON.parse(storage?.getItem(STOKVEL_KEY) ?? 'null') } catch {}
    const f = fresh()
    if (!d || typeof d !== 'object' || Array.isArray(d)) return f
    const n = (k, a, b) => { if (Number.isFinite(d[k])) f[k] = clamp(d[k], a, b) }
    for (const k of ['offered', 'paid', 'warned', 'auto', 'jumped', 'clean', 'heir']) if (typeof d[k] === 'boolean') f[k] = d[k]
    f.got = d.got === true ? 1 : Number.isFinite(d.got) ? clamp(d.got, 0, 1) : 0
    n('trust', 0, 100); n('due', 0, 1e12); n('owes', 0, 1); n('put', 0, SIZE); n('envelope', 0, 1e6); n('cycles', 0, 1e6); n('best', 0, TIERS.length - 1); n('year', 0, 9999); n('debt', 0, 1e6); n('next', 0, 1e12)
    f.loans = Array.isArray(d.loans) ? d.loans.filter((l) => l && MEMBERS[l.who] && Number.isFinite(l.rand) && Number.isFinite(l.at)).slice(0, 4).map((l) => ({ who: l.who, rand: clamp(l.rand, 0, 1e4), at: l.at })) : []
    if (d.loan && Number.isFinite(d.loan.rand) && Number.isFinite(d.loan.at)) f.loan = { rand: clamp(d.loan.rand, 0, 1e4), at: d.loan.at }
    const order = Array.isArray(d.order) && d.order.length === SIZE && new Set(d.order).size === SIZE && d.order.every((i) => MEMBERS[i])
    if (order && Number.isInteger(d.tier) && TIERS[d.tier] && Number.isInteger(d.round) && d.round >= 0 && d.round < SIZE) {
      Object.assign(f, { tier: d.tier, order: [...d.order], round: d.round })
      if (Number.isInteger(d.split) && d.split > 0 && d.split < SIZE) f.split = d.split
      if (d.ask && ['swap', 'lend'].includes(d.ask.kind) && MEMBERS[d.ask.who]) f.ask = { kind: d.ask.kind, who: d.ask.who, rand: clamp(+d.ask.rand || 0, 0, 5000), place: f.order.indexOf(d.ask.who) }
    }
    if (d.heist && Number.isFinite(d.heist.pot) && Number.isFinite(d.heist.at) && MEMBERS[d.heist.who]) f.heist = { pot: clamp(d.heist.pot, 0, 1e6), who: d.heist.who, at: d.heist.at }
    return f
  }
  s = read()
  const save = () => { try { storage?.setItem(STOKVEL_KEY, JSON.stringify(s)) } catch {} }
  const trust = (n) => { s.trust = clamp(s.trust + n, 0, 100) }
  const mine = () => s.order.indexOf(0), tier = () => TIERS[s.tier]
  const is = () => s.tier >= 0
  // His own turn, or that of the one he shares two turns with.
  const his = (r) => s.order[r] === 0 || (s.split > 0 && s.order[r] === s.split)

  function begin(t) {
    const order = MEMBERS.map((_, i) => i)
    for (let i = SIZE - 1; i > 0; i--) { const j = floor(random() * (i + 1)) % (i + 1); [order[i], order[j]] = [order[j], order[i]] }
    Object.assign(s, { offered: true, tier: t, order, round: 0, paid: false, warned: false, owes: 0, put: 0, due: played() + ROUND, ask: null, split: 0, jumped: false, clean: true, got: 0 })
  }
  function pay(purse) {
    const n = s.owes + (s.paid ? 0 : 1), rand = is() ? n * tier().rand : 0
    if (!rand || purse.cash < rand || !purse.take(rand)) return { ok: false, rand, late: s.owes }
    const late = s.owes
    if (!s.paid) trust(TRUST.paid)
    s.put += n
    s.owes = 0
    s.paid = true
    save()
    return { ok: true, rand, late }
  }
  // Thrown out: what he put in comes back less one round for the trouble. Had the pot (or half of it) already? Settle against the share taken.
  function out(purse, news, hurt = TRUST.out) {
    const t = tier(), took = round(SIZE * clamp(s.got === true ? 1 : +s.got || 0, 0, 1))
    const back = max(0, s.put - took - 1) * t.rand
    let debt = max(0, took - s.put) * t.rand
    const now = min(debt, max(0, floor(purse.cash)))
    if (now && purse.take(now)) debt -= now
    s.debt += debt
    trust(hurt)
    Object.assign(s, { tier: -1, order: [], round: 0, ask: null, split: 0, owes: 0, paid: false, got: 0, next: played() + ROUND * 3 })
    s.envelope += back
    news.push({ type: 'out', back, debt })
  }
  function wants() {
    if (random() >= ASKS || s.round > SIZE - 2) return null
    const m = mine(), later = s.order.slice(s.round).filter((i) => i && i !== s.split), who = later[floor(random() * later.length) % later.length]
    if (!who) return null
    if (m >= s.round && !s.split && random() < 0.5) return { kind: 'swap', who, rand: 0, place: s.order.indexOf(who) }
    return s.loans.length < 2 ? { kind: 'lend', who, rand: clamp(tens(tier().rand * (0.6 + random() * 1.4)), ...LEND), place: s.order.indexOf(who) } : null
  }
  function settle(purse, news) {
    const t = tier()
    if (!s.paid && s.auto) { const r = pay(purse); if (r.ok) news.push({ type: 'paid', rand: r.rand }) }
    if (!s.paid) {
      s.owes++
      s.clean = false
      trust(TRUST.late)
      if (s.owes >= 2) return out(purse, news)
      if (!his(s.round)) news.push({ type: 'behind', rand: t.rand })
    }
    const who = s.order[s.round]
    if (his(s.round)) {
      // What he is behind with comes out of the envelope before he sees it.
      const share = s.split ? 0.5 : 1
      const rand = t.pot * share - s.owes * t.rand
      s.put += s.owes
      s.owes = 0
      s.envelope += rand
      s.got = min(1, (s.got === true ? 1 : +s.got || 0) + share)
      news.push(who ? { type: 'split', who, rand } : { type: 'pot', rand, split: s.split })
    } else if (!s.heir && !s.heist && random() < RUNS_OFF) {
      s.heist = { pot: t.pot, who, at: played() + ROUND }
      news.push({ type: 'gone', who, rand: t.pot })
    } else news.push({ type: 'turn', who, rand: t.pot })
    const d = date()
    if (d.getMonth() === 11 && d.getDate() >= DECEMBER && s.year !== d.getFullYear()) { s.year = d.getFullYear(); news.push({ type: 'december', cash: t.rand / 2 }); s.envelope += t.rand / 2 }
    Object.assign(s, { round: s.round + 1, paid: false, warned: false, ask: null })
    s.due = played() - s.due > ROUND ? played() + ROUND : s.due + ROUND
    if (s.round >= SIZE) {
      // Somebody who still owes a round has it taken out of the bonus and of what is left.
      const bonus = s.clean && !s.owes ? round(t.pot * BONUS) : 0, was = s.tier
      if (s.owes) { s.debt += s.owes * t.rand; s.owes = 0 }
      s.cycles++
      if (bonus) { s.envelope += bonus; s.best = max(s.best, min(TIERS.length - 1, was + 1)) }
      Object.assign(s, { tier: -1, order: [], round: 0, split: 0, got: 0 })
      return void news.push({ type: 'cycle', bonus, next: s.best > was ? was + 1 : -1, was })
    }
    if ((s.ask = wants())) news.push({ type: 'ask' })
  }

  return {
    get offered() { return s.offered }, offer() { s.offered = true; save() },
    get in() { return is() }, get club() { return is() ? tier() : null }, get tier() { return s.tier },
    open: (t) => !is() && !s.debt && !!TIERS[t] && t <= s.best && played() >= s.next,
    get wait() { return max(0, s.next - played()) },
    join(t) { if (is() || s.debt || !TIERS[t] || t > s.best || played() < s.next) return false; begin(t); save(); return true },
    get round() { return s.round }, get order() { return s.order }, get mine() { return mine() }, get split() { return s.split }, his,
    member: (i) => (i === TREASURER && s.heir ? { ...MEMBERS[i], ...HEIR } : MEMBERS[i]),
    get left() { return is() ? max(0, s.due - played()) : 0 },
    get paid() { return s.paid }, get owes() { return s.owes }, get auto() { return s.auto }, standing(on) { s.auto = !!on; save() },
    get trust() { return s.trust }, get cycles() { return s.cycles }, get best() { return s.best }, get got() { return s.got }, get heir() { return s.heir },
    get lent() { return s.loans }, get loan() { return s.loan }, get debt() { return s.debt }, get envelope() { return s.envelope }, get heist() { return s.heist }, get ask() { return s.ask },
    pay,
    leave(purse) {
      if (!is()) return null
      const news = []
      out(purse, news, TRUST.left)
      save()
      return { back: news[0].back, debt: news[0].debt }
    },
    fetch() { const n = s.envelope; s.envelope = 0; save(); return n },
    answer(yes, purse) {
      const a = s.ask
      if (!a) return null
      s.ask = null
      let rand = 0
      if (yes && a.kind === 'swap') {
        const m = mine(), at = s.order.indexOf(a.who)
        if (yes === 1) { s.order[m] = a.who; s.order[at] = 0 } else s.split = a.who
      } else if (yes) {
        rand = yes === 1 ? a.rand : tens(a.rand / 2)
        if (purse.cash < rand || !purse.take(rand)) { s.ask = a; return { ok: false, rand } }
        s.loans.push({ who: a.who, rand: round(rand * 1.05), at: played() + ROUND * 2 })
      }
      trust(yes === 1 ? TRUST.yes : yes ? TRUST.half : 0)
      save()
      return { ok: true, rand, who: a.who, kind: a.kind }
    },
    get canJump() { return is() && s.trust >= TRUST.jump && !s.jumped && !s.split && !s.owes && mine() > s.round },
    jump() {
      const m = mine()
      if (!is() || s.trust < TRUST.jump || s.jumped || s.split || s.owes || m <= s.round) return false
      ;[s.order[s.round], s.order[m]] = [0, s.order[s.round]]
      s.jumped = true
      if (s.ask?.kind === 'swap') s.ask = null
      trust(-10)
      save()
      return true
    },
    get credit() { return is() && !s.loan && !s.owes && s.trust >= TRUST.lend ? clamp(tens((tier().rand * 2 * s.trust) / 100), ...LEND) : 0 },
    borrow(rand, purse) {
      if (!(rand > 0) || rand > this.credit) return false
      s.loan = { rand: round(rand * (1 + FEE)), at: played() + ROUND * 2 }
      purse.give(rand)
      save()
      return true
    },
    caught(won) {
      if (!s.heist) return 0
      const back = won ? round(s.heist.pot * SAVED) : 0
      if (won) trust(TRUST.caught)
      s.heist = null
      s.heir = true
      save()
      return back
    },
    frame(purse, { chasing = false } = {}) {
      const t = played(), news = []
      for (let i = s.loans.length - 1; i >= 0; i--) if (t >= s.loans[i].at) { const [l] = s.loans.splice(i, 1); s.envelope += l.rand; news.push({ type: 'repaid', who: l.who, rand: l.rand }) }
      if (s.loan && t >= s.loan.at) {
        const { rand } = s.loan, ok = purse.cash >= rand && purse.take(rand)
        if (ok) s.loan = null
        else { s.loan.at = t + ROUND; trust(TRUST.late * 2) }
        news.push({ type: 'loan', rand, ok })
      }
      if (s.debt && t >= s.next) {
        const n = min(s.debt, max(0, floor(purse.cash)))
        s.next = t + ROUND
        if (n && purse.take(n)) { s.debt -= n; news.push({ type: 'debt', rand: n, left: s.debt }) }
      }
      if (s.heist && !chasing && t >= s.heist.at) { s.heist = null; s.heir = true; news.push({ type: 'lostpot' }) }
      if (is()) {
        const need = (1 + s.owes) * tier().rand
        if (!s.paid && !s.warned && s.due - t <= WARN && t < s.due && (!s.auto || purse.cash < need)) { s.warned = true; news.push({ type: 'remind', rand: need, left: s.due - t }) }
        if (t >= s.due) settle(purse, news)
      }
      if (news.length) save()
      return news
    },
    save,
  }
}
