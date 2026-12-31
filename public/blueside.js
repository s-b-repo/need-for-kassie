import { activeStorage } from './accounts.js'

// The blue side: driving for the KSS. Sbu gets here only one way: caught at the first race with every
// unit of the raid on him, in court, and offered a deal by Lieutenant (later Captain) Thandi Mokoena:
// drive for the force instead of taking the sentence (saga.js `court`, `courtCase`, `scenes`). Joined, the KSS gives jobs against the crime networks; each job counts towards ranks that
// pay more, pay a bonus once and bring perks. Everything here is invented: the KSS and its ranks,
// every person and every network.
//
//   import { blueside, BLUE, BLUE_JOBS } from './blueside.js'
//   blueside.joined              false until the deal; nothing is offered before it
//   blueside.ends                how often the deal has been called off
//   blueside.join(how)           the deal was taken ('court'); returns true the first time
//   blueside.done(jobId)         a KSS job finished -> { rank, title, promoted, bonus, offers, issue, next } | null
//                                issue: inventory.js items the new rank hands over (the dash light)
//   blueside.failed(jobId)       a KSS job failed: probation counts it; three on probation ends the deal
//   blueside.offers()            ids of BLUE_JOBS open at the present rank
//   blueside.open(jobId)         false while a KSS job is above the rank (true for any other job)
//   blueside.perks()             { docket, scanner, chase } what the rank gives (below)
//   blueside.settle(wallet)      pays each rank's bonus once (wallet.award(id, amount, label))
//   blueside.summary()           { joined, jobs, rank, title, rate, next, probation, top, ended, cases }
//   blueside.hearing(verdict)    a court case was heard (saga.js courtCase verdict); counts `cases`
//   blueside.rate()              the pay factor at the present rank
//   blueside.once(what)          true the first time ever ('monday', 'brief-kss-ride' …): scenes play once
//   blueside.knows(what)         whether that has been
//   blueside.radio, listen(on)   the KSS radio that comes with the second rank, on or off
//
// The double life. Nobody stops Sbu from working for a crew as well; Mokoena only gets to hear of it.
//   blueside.suspicion           0 to 100
//   blueside.suspect(kind, { hidden, played })   'crew' | 'network' | 'seen' | 'bag' | 'tip' | 'duty' (SUSPICION)
//                                -> { suspicion, added, event }; hidden: a hoodie or cloned plates halve it.
//                                event 'warning' (once each time it climbs past WARN) or 'sting': the deal is over
//   blueside.cool(dt)            played seconds: a point wears off every COOL
//   blueside.tip(played)         a raid sold to the network it is meant for -> { ok, pay, why, event }
//   blueside.tipIn(played)       seconds until he has something to sell again      blueside.tipPay()
// The way in and the way back.
//   courtDoor({ peak, docket, joined, ended, chapters, busts })   does this bust in free roam lead to a court case
//   blueside.busted(court)       one more bust; blueside.busts counts them since the last one that ended in court
//   blueside.refuse()            said no to the offer; blueside.refused counts them
//   blueside.back(played)        null, or { open, wait, price }: what it takes to start again when the deal is off
//   blueside.goBack(wallet, played)  pays for it and is on the payroll again, rank kept
//   blueside.did(id)              how often he has done a job
//   blueside.rest(what, wait, played), blueside.resting(what, played)   something that does not come again for a while
//
// Perks: docket is a factor on docket points for offences while on the blue side (the captain makes
// calls); scanner: the KSS radio is heard without buying the scanner (soundstage.js scanner); chase:
// a factor on how soon a patrol starts a chase for a minor offence (units know the car).
// Probation: the first PROBATION jobs. Failing three of them sends the deal back to court: `ended`.
export const PROBATION = 5
// What makes Mokoena wonder: work for a crew, a run for a network or a load, being seen at it by a patrol, a bag of
// evidence that came up short, a raid sold. A KSS job well done makes up for some of it, and so does a minister's
// dossier on her desk (handylife.js).
export const SUSPICION = { crew: 12, network: 8, seen: 20, bag: 15, tip: 25, duty: -6, dossier: -25, patrol: -4 }
export const WARN = 60, CALM = 30, COOL = 75
// The end of it: stars, and a fine that takes at most half of what he has.
export const STING = { stars: 4, fine: 6000 }
// A bust in free roam that ends in court: one this big, or a docket this thick, and not more often than this.
export const DOOR = { peak: 5, docket: 3, busts: 5, refused: 5000 }
// What a network pays to hear of a raid, by rank, and the played seconds between two that are worth something.
export const TIPS = { pay: [5000, 9000, 15000, 22000, 30000, 40000], wait: 1200, rushBonus: 0.35 }
export const TIP_NETWORKS = {
  ghost: { id: 'ghost', name: 'Ghost Plates', path: 'syndicate' },
  ledger: { id: 'ledger', name: 'The Ledger', path: 'inkabi' },
}
export const PATROL_PAY = {
  speeder: { pay: 900, heatCool: 8, suspicion: -4 },
  stolen: { pay: 1800, heatCool: 12, suspicion: -5 },
  crime: { pay: 1400, heatCool: 10, suspicion: -5 },
}
export const KESTREL_LOANER = {
  vehicle: 7,
  name: 'KSS Ghost (Kestrel loaner)',
  rank: 5,
  build: { vehicle: 7, paint: 7, engine: 2, tyres: 1, boost: 2, armour: 1, glass: 1, glow: 0 },
}
// The way back: played seconds before anybody picks up the phone, and what it costs. Dearer every time.
export const BACK = { failed: { wait: 2700, price: 8000 }, sting: { wait: 5400, price: 25000 }, most: 100000 }
export const courtDoor = ({ peak = 0, docket = 0, joined = false, ended = false, chapters = 0, busts = DOOR.busts } = {}) =>
  !joined && !ended && chapters >= 1 && busts >= DOOR.busts && (peak >= DOOR.peak || docket >= DOOR.docket)
export const BLUE = {
  force: 'KSS',
  title: 'The blue side',
  about: 'Mokoena\'s deal: drive for the force instead of taking the sentence. The networks will not forget it.',
  ranks: [
    { title: 'Informant', jobs: 0, rate: 1, offers: ['kss-ride', 'kss-stop'], perks: { docket: 0.8, scanner: false, chase: 1 } },
    { title: 'Driver', jobs: 2, rate: 1.15, bonus: 3000, offers: ['kss-escort', 'kss-recover'], perks: { docket: 0.7, scanner: true, chase: 1.2 } },
    { title: 'Pursuit driver', jobs: 5, rate: 1.3, bonus: 9000, offers: ['kss-runner', 'kss-blood'], issue: ['bluelight'], perks: { docket: 0.6, scanner: true, chase: 1.4 } },
    { title: 'Kestrel', jobs: 9, rate: 1.5, bonus: 22000, offers: ['kss-raid', 'kss-chop'], perks: { docket: 0.5, scanner: true, chase: 1.6 } },
    { title: 'Tactical driver', jobs: 14, rate: 1.75, bonus: 50000, offers: ['kss-boss', 'kss-ledger'], perks: { docket: 0.4, scanner: true, chase: 2 } },
    { title: 'Task force liaison', jobs: 20, rate: 2, bonus: 120000, perks: { docket: 0.3, scanner: true, chase: 2.5, kestrelLoaner: true } },
  ],
}
// The jobs, in world.js JOBS form (kind 'run': reach {place} by the pace; 'stop': ram the car to a
// standstill). police: a KSS job: units do not chase the player while it runs, and a finished one
// counts here. against: the network it hurts (networks.js ids), or 'any' for the strongest near by.
const KSS = 'KSS'
export const BLUE_JOBS = [
  { id: 'kss-ride', name: 'Raid ride', kind: 'run', police: true, against: 'any', text: 'Four officers and a warrant, and a sweet shop in {place} that sells more than sweets. Get them there before the stock moves.', per: 300, base: 900, pace: 13 },
  { id: 'kss-stop', name: 'Runner stop', kind: 'stop', police: true, against: 'any', text: 'A runner is taking a boot of mushrooms out of a front. Ram the car to a standstill; the Kestrels do the arrest.', pay: 2400, vehicle: 1, limit: 150 },
  { id: 'kss-escort', name: 'Witness escort', kind: 'run', police: true, text: 'A shopkeeper who saw the books has to reach the court in {place}. The network knows the car.', per: 380, base: 1400, pace: 12, hunt: 2 },
  { id: 'kss-runner', name: 'Cable bakkie', kind: 'stop', police: true, against: 'copper', text: 'A bakkie full of stripped cable is heading for a scrap yard. Stop it before it gets there.', pay: 5200, vehicle: 3, limit: 170, health: 9 },
  { id: 'kss-raid', name: 'Dawn raid', kind: 'run', police: true, against: 'any', text: 'Lead the ' + KSS + ' convoy to a counting room in {place}. Lookouts are on the corners; be quick or it is empty.', per: 520, base: 2600, pace: 15 },
  { id: 'kss-recover', name: 'Recovered car', kind: 'run', police: true, against: 'ghost', text: 'A taken car turned up in a yard, plates already off. Drive it to the KSS pound in {place} before the crew that took it comes back.', per: 340, base: 1100, pace: 12, hunt: 1 },
  { id: 'kss-blood', name: 'Blood run', kind: 'run', police: true, text: 'A hospital in {place} is short of blood after a pile-up on the highway. The Kestrels clear the robots; you drive the cool box.', per: 460, base: 2000, pace: 17 },
  { id: 'kss-chop', name: 'Chop-shop raid', kind: 'run', police: true, against: 'ghost', text: 'Ghost Plates strips cars in a yard in {place}. Get the raid team there before the roller door comes down.', per: 560, base: 3000, pace: 15 },
  { id: 'kss-ledger', name: 'Counting-house car', kind: 'stop', police: true, against: 'ledger', text: 'The Ledger is moving a bag of cash across town in a car with no plates. Stop it; Tactical does the arrest.', pay: 18000, vehicle: 0, limit: 185, health: 12 },
  { id: 'kss-boss', name: 'The boss car', kind: 'stop', police: true, against: 'any', text: 'A network boss moves in a heavy car with a chase car behind. Put the boss car off the road; Tactical is two minutes out.', pay: 16000, vehicle: 2, limit: 190, health: 14 },
]
const ids = new Set(BLUE_JOBS.map((j) => j.id))
const gate = new Map()
BLUE.ranks.forEach((r, rank) => { for (const id of r.offers ?? []) gate.set(id, rank) })
const rankOf = (jobs) => BLUE.ranks.findLastIndex((r) => jobs >= r.jobs)

const key = 'need-for-kassie:blueside:1'
function memory() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}
const whole = (n) => (Number.isInteger(n) && n >= 0 ? Math.min(n, 9999) : 0)
const seconds = (n) => (Number.isFinite(n) && n >= 0 ? n : 0)

export function createBlueSide(storage = memory()) {
  let joined = false, jobs = 0, fails = 0, ended = false, how = '', cases = 0, last = ''
  // suspicion and warned as above; ends: how often the deal was off, over: what for, endedAt and lastTip: played
  // seconds; told: what plays or is said once; busts: since the last hearing; refused: offers turned down.
  let suspicion = 0, warned = false, ends = 0, over = '', endedAt = 0, lastTip = -1, told = [], busts = DOOR.busts, refused = 0, radio = true
  // did: how often each job was done. rests: played seconds at which a boss is out again, or the next bag moves.
  let did = {}, rests = {}, patrols = 0, lastTipTarget = ''
  try {
    const s = JSON.parse(storage.getItem(key) ?? 'null')
    joined = !!s?.joined
    jobs = whole(s?.jobs)
    fails = whole(s?.fails)
    ended = !!s?.ended
    how = typeof s?.how === 'string' ? s.how.slice(0, 20) : ''
    cases = whole(s?.cases)
    last = typeof s?.last === 'string' ? s.last.slice(0, 20) : ''
    suspicion = Math.min(100, seconds(s?.suspicion))
    warned = !!s?.warned
    ends = whole(s?.ends)
    over = s?.over === 'sting' ? 'sting' : ended ? 'failed' : ''
    endedAt = seconds(s?.endedAt)
    lastTip = Number.isFinite(s?.lastTip) ? s.lastTip : -1
    if (Array.isArray(s?.told)) told = s.told.filter((x) => typeof x === 'string').slice(0, 60)
    if (Number.isInteger(s?.busts)) busts = whole(s.busts)
    refused = whole(s?.refused)
    radio = s?.radio !== false
    patrols = whole(s?.patrols)
    lastTipTarget = s?.lastTipTarget === 'ghost' || s?.lastTipTarget === 'ledger' ? s.lastTipTarget : ''
    for (const id of ids) if (whole(s?.did?.[id])) did[id] = whole(s.did[id])
    for (const [what, at] of Object.entries(s?.rests ?? {}).slice(0, 20)) if (seconds(at)) rests[what] = at
  } catch {}
  const save = () => {
    try {
      storage.setItem(key, JSON.stringify({ joined, jobs, fails, ended, how, cases, last, suspicion: Math.round(suspicion * 10) / 10, warned, ends, over, endedAt, lastTip, told, busts, refused, radio, did, rests, patrols, lastTipTarget }))
    } catch {}
    side.onchange?.()
  }
  const rank = () => (joined ? rankOf(jobs) : 0)
  const next = () => {
    const r = BLUE.ranks[rank() + 1]
    return joined && r ? { title: r.title, jobs: r.jobs, need: r.jobs - jobs } : null
  }
  function finish(why, played) {
    ended = true
    over = why
    ends++
    endedAt = seconds(played)
    // Nobody waits for him again before the time is served, however the drive ends.
    suspicion = 0
    warned = false
  }
  const side = {
    onchange: null,
    get joined() { return joined && !ended },
    get ended() { return ended },
    get ends() { return ends },
    join(via = 'court') {
      if (joined && !ended) return false
      joined = true
      ended = false
      fails = 0
      suspicion = 0
      warned = false
      how = String(via)
      save()
      return true
    },
    rank,
    title: () => (joined ? BLUE.ranks[rank()].title : ''),
    rate: () => (joined ? BLUE.ranks[rank()].rate : 1),
    offers: () => (side.joined ? BLUE.ranks.slice(0, rank() + 1).flatMap((r) => r.offers ?? []) : []),
    open: (jobId) => !ids.has(jobId) || (side.joined && rank() >= gate.get(jobId)),
    perks: () => (side.joined ? { ...BLUE.ranks[rank()].perks } : { docket: 1, scanner: false, chase: 1 }),
    done(jobId) {
      if (!side.joined || !ids.has(jobId)) return null
      const before = rank()
      jobs = Math.min(9999, jobs + 1)
      did[jobId] = Math.min(9999, side.did(jobId) + 1)
      save()
      const now = rank(), gained = BLUE.ranks.slice(before + 1, now + 1)
      return { rank: now, title: BLUE.ranks[now].title, promoted: now > before, bonus: gained.reduce((s, r) => s + (r.bonus ?? 0), 0), offers: gained.flatMap((r) => r.offers ?? []), issue: gained.flatMap((r) => r.issue ?? []), next: next() }
    },
    failed(jobId, played = 0) {
      if (!side.joined || !ids.has(jobId) || jobs >= PROBATION) return { ended: false }
      fails++
      if (fails >= 3) finish('failed', played)
      save()
      return { ended, fails }
    },
    settle(wallet) {
      let bonus = 0
      if (!wallet || !joined) return { bonus }
      BLUE.ranks.forEach((r, i) => {
        if (i === 0 || i > rank() || !r.bonus) return
        if (wallet.award('blue:' + i, r.bonus, BLUE.force + '  •  ' + r.title)) bonus += r.bonus
      })
      return { bonus }
    },
    did: (jobId) => did[jobId] ?? 0,
    rest(what, wait, played = 0) {
      for (const k in rests) if (rests[k] <= played) delete rests[k]
      rests[what] = seconds(played) + wait
      save()
    },
    // Never longer than an hour, should the played time of this save have been lost.
    resting: (what, played = 0) => Math.min(3600, Math.max(0, (rests[what] ?? 0) - played)),
    knows: (what) => told.includes(what),
    get radio() { return radio },
    listen(on) { radio = !!on; save(); return radio },
    once(what) {
      if (told.includes(what)) return false
      told.push(what)
      save()
      return true
    },
    get suspicion() { return Math.round(suspicion) },
    suspect(kind, { hidden = false, played = 0 } = {}) {
      const by = SUSPICION[kind]
      if (!side.joined || !by) return { suspicion: side.suspicion, added: 0, event: null }
      const was = suspicion
      suspicion = Math.min(100, Math.max(0, suspicion + (by > 0 && hidden && kind !== 'tip' && kind !== 'bag' ? Math.ceil(by / 2) : by)))
      let event = null
      const at = suspicion
      if (at >= 100) { event = 'sting'; finish('sting', played) }
      else if (at >= WARN && !warned) { event = 'warning'; warned = true }
      else if (at < CALM) warned = false
      save()
      return { suspicion: Math.round(at), added: Math.round(at - was), event }
    },
    // Not written every frame: with whatever is saved next (keep).
    cool(dt) {
      if (!side.joined || !(suspicion > 0) || !(dt > 0)) return
      suspicion = Math.max(0, suspicion - dt / COOL)
      if (suspicion < CALM) warned = false
    },
    keep: save,
    tipPay: () => TIPS.pay[rank()],
    tipIn: (played = 0) => (lastTip < 0 || played < lastTip ? 0 : Math.max(0, lastTip + TIPS.wait - played)),
    get lastTipTarget() { return lastTipTarget },
    tip(played = 0, opts = null) {
      if (!side.joined) return { ok: false, why: 'You do not drive for KSS' }
      if (side.tipIn(played) > 0) return { ok: false, why: 'No raid worth selling yet' }
      const basePay = side.tipPay()
      const netId = typeof opts === 'string' ? opts : opts?.network ?? null
      const rush = !!(typeof opts === 'object' && opts?.rush)
      const target = netId ? (TIP_NETWORKS[netId] ?? TIP_NETWORKS.ghost) : null
      const rushBonus = rush ? Math.round((basePay * TIPS.rushBonus) / 10) * 10 : 0
      const pay = basePay + rushBonus
      lastTip = seconds(played)
      if (target) lastTipTarget = target.id
      const res = side.suspect('tip', { played })
      return { ok: true, pay, basePay, rushBonus, target, standingGain: target ? (rush ? 12 : 8) : 0, ...res }
    },
    get patrols() { return patrols },
    loanerAvailable: () => side.joined && rank() >= KESTREL_LOANER.rank,
    patrolDone(kind = 'speeder', { played = 0 } = {}) {
      if (!side.joined) return { ok: false, why: 'You do not drive for KSS' }
      const spec = PATROL_PAY[kind] ?? PATROL_PAY.speeder
      patrols = Math.min(9999, patrols + 1)
      const was = suspicion
      suspicion = Math.max(0, suspicion + spec.suspicion)
      if (suspicion < CALM) warned = false
      save()
      const pay = Math.round((spec.pay * side.rate()) / 10) * 10
      return { ok: true, kind, patrols, pay, heatCool: spec.heatCool, suspicion: side.suspicion, delta: Math.round(suspicion - was), played }
    },
    get busts() { return busts },
    // court: this one ended before the magistrate, so the count starts again.
    busted(court = false) {
      busts = court ? 0 : Math.min(9999, busts + 1)
      save()
      return busts
    },
    get refused() { return refused },
    refuse() {
      refused = Math.min(9999, refused + 1)
      last = 'refused'
      save()
      return refused
    },
    back(played = 0) {
      if (!joined || !ended) return null
      const b = BACK[over] ?? BACK.failed, wait = Math.max(0, Math.min(b.wait, endedAt + b.wait - played))
      return { open: wait <= 0, wait, price: Math.min(BACK.most, b.price * Math.max(1, ends)), why: over || 'failed' }
    },
    goBack(wallet, played = 0) {
      const b = side.back(played)
      if (!b?.open || !wallet?.spend(b.price, BLUE.force + '  •  the way back')) return false
      side.join('back')
      return true
    },
    get cases() { return cases },
    hearing(verdict = '') {
      cases = Math.min(9999, cases + 1)
      last = String(verdict).slice(0, 20)
      save()
      return cases
    },
    summary: () => ({ joined: side.joined, ended, how, cases, last, jobs, rank: rank(), title: side.title(), rate: side.rate(), next: next(), probation: side.joined && jobs < PROBATION ? { left: PROBATION - jobs, fails } : null, top: BLUE.ranks.length - 1, suspicion: side.suspicion, refused, patrols, kestrelLoaner: side.loanerAvailable() }),
    reset() {
      joined = warned = ended = false
      jobs = fails = cases = suspicion = ends = endedAt = refused = patrols = 0
      busts = DOOR.busts
      lastTip = -1
      told = []
      did = {}
      rests = {}
      how = last = over = lastTipTarget = ''
      save()
    },
  }
  return side
}

// The deal and its ranks belong to the active local profile (accounts.js); switching reloads.
let local
try {
  local = activeStorage(globalThis.localStorage ?? undefined)
} catch {
  local = undefined
}
export const blueside = createBlueSide(local ?? memory())
