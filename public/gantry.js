// The Gantry Office and the traffic police: the account for tolls he did not pay, the letters about it, the days on which
// the tolls are scrapped, driving without a licence, the bus lane, and what clean driving takes off the licence. Pure
// logic: gantrylife.js puts it on the road. The licence and its points themselves are in cameras.js.
//
//   const office = createGantry(storage, { random })          hours: the calendar's, counted from its first day
//   office.fee(fee, hours)            what the gantry takes now: 0 while the tolls are scrapped
//   office.missed(fee, hours, dodged) he did not pay: { added, owed, wait } (3 times the fee and R60, for the stamp).
//                                     dodged: he flew past. wait: after DODGES of those a patrol stands past the next gate
//   office.waiting, office.met()      a patrol stands past the next gate; it has been there now
//   office.owed, office.wanted(hours) rand on the account; from SIGHT rand any unit stops him for it
//   office.pay(wallet)                all of it: the rand paid, or 0
//   office.tick(hours)                news, one at a time: { type: 'scrapped' | 'back' } or { type: 'letter', text, n }
//   office.frozen(hours)              hours until the tolls come back, or 0
//   office.stopped(vehicle)           an officer has found him driving without a licence: 1, 2 or 3 (then the car goes)
//   office.fresh()                    he has his licence back: that count begins again
//   office.clean(dt, rolling)         seconds of clean driving; true each time CLEAN of them are full
//   office.dirty()                    and from the start again     office.cleanFor
//   office.lane(dt, inLane, rush)     true when he has been in the bus lane for LANE.seconds in the rush hour
//   office.exam(luck)                 'pass' or 'sting': the examiner who can be paid
const { max, min, floor, round } = Math

export const TOLLS_KEY = 'need-for-kassie:tolls:1'
export const TIMES = 3, STAMP = 60 // what is not paid at the gate: so many times the fee, and the stamp
export const DODGES = 5 // flown past so many: a patrol waits
export const SIGHT = 5000 // rand on the account from which he is stopped on sight
export const SCRAP = { every: 20, hours: 48 } // game days between two announcements, about; hours the tolls stay off
export const NO_LICENCE = { fine: 2500, bribe: 800, third: 3 }
export const CLEAN = 1800 // seconds of driving
export const LANE = { seconds: 6, fine: 500, rest: 90 }
export const TEST = { price: 450, points: 6, bribe: 1500, sting: 0.15 }
export const LETTER = 20 // hours between two letters
export const ETAG = { price: 1500, initialCredit: 500, discount: 0.25, maxBalance: 10000 }
export const CLONED_ETAG = { price: 18000, heatChance: 0.08 }

export const LETTERS = [
  'Dear road user. Our records show a small amount outstanding: {owed}. We are sure it slipped your mind. The Gantry Office',
  'Dear Mr Maseko. We wrote before. You drove under our second letter as well. {owed} now, please.',
  'Mr Maseko. The gantry has your photograph. You are smiling in it. Nobody who owes {owed} should smile like that.',
  'Maseko. Do you think the gantry hangs there for decoration? {owed}. The envelope is prepaid, which is more than we can say for you.',
  'To the driver of that car. {owed}. My colleague cried when she printed this. She is new. I am not.',
  'FINAL NOTICE, the fourth one. {owed}. We have a man with a clipboard and he has asked for your street.',
  'You again. {owed}. I have stopped using the letterhead. Pay the money, my friend, I would like to go home at four.',
  'This letter costs more than your first toll did. {owed}. I hope it falls out of your sun visor every single day.',
]
export const SCRAPPED = 'The Deputy Minister of Roads & Gantries has scrapped the tolls. “The people have spoken, and hooted.” Accounts are frozen until further notice'
export const RETURNED = 'The Deputy Minister of Roads & Gantries has read the budget. The tolls are back, and so are the accounts'

export const rush = (hour, weekday) => weekday > 0 && weekday < 6 && ((hour >= 6 && hour < 9) || (hour >= 15.5 && hour < 18.5))
const num = (v, d = 0, hi = 1e9) => (typeof v === 'number' && Number.isFinite(v) ? min(hi, max(0, v)) : d)
const whole = (v, hi) => floor(num(v, 0, hi))
// The day of the announcement in each stretch of SCRAP.every days: never the same distance twice, always the same in one game.
const dayIn = (k) => k * SCRAP.every + 6 + ((k * 7919 + 13) % 11)

export function createGantry(storage, { random = Math.random } = {}) {
  const s = { owed: 0, dodged: 0, letters: 0, wrote: 0, frozenUntil: 0, said: -1, stops: 0, clean: 0, etag: false, etagBalance: 0, clonedEtag: false, clonedActive: false }
  try {
    const v = JSON.parse(storage?.getItem(TOLLS_KEY) ?? 'null')
    if (v && typeof v === 'object' && !Array.isArray(v)) Object.assign(s, {
      owed: whole(v.owed, 1e8), dodged: whole(v.dodged, DODGES), letters: whole(v.letters, 1e4),
      wrote: num(v.wrote), frozenUntil: num(v.frozenUntil), said: Number.isInteger(v.said) ? max(-1, v.said) : -1,
      stops: whole(v.stops, NO_LICENCE.third), clean: num(v.clean, 0, CLEAN),
      etag: v.etag === true, etagBalance: whole(v.etagBalance, ETAG.maxBalance),
      clonedEtag: v.clonedEtag === true, clonedActive: v.clonedEtag === true && v.clonedActive === true,
    })
  } catch {}
  let unsaved = 0, inLane = 0, rest = 0, spoofLeft = 0
  const save = () => { unsaved = 0; try { storage?.setItem(TOLLS_KEY, JSON.stringify(s)) } catch {} }
  const frozen = (hours) => (s.frozenUntil > hours && s.frozenUntil - hours <= SCRAP.hours ? s.frozenUntil - hours : 0)
  const office = {
    get owed() { return s.owed },
    get dodged() { return s.dodged },
    get waiting() { return s.dodged >= DODGES },
    get stops() { return s.stops },
    get cleanFor() { return s.clean },
    get cleanProgress() { return { seconds: s.clean, total: CLEAN, pct: round((s.clean / CLEAN) * 100) } },
    get etag() { return { owned: s.etag, balance: s.etagBalance, discount: ETAG.discount } },
    get clonedEtag() { return { owned: s.clonedEtag, active: s.clonedEtag && s.clonedActive, spoofLeft } },
    get spoofing() { return spoofLeft > 0 || (s.clonedEtag && s.clonedActive) },
    frozen,
    spoof(seconds = 10) { spoofLeft = max(spoofLeft, num(seconds, 0, 120)); return spoofLeft },
    tickSpoof(dt) { if (spoofLeft > 0 && dt > 0) spoofLeft = max(0, spoofLeft - dt); return spoofLeft },
    buyEtag(wallet) {
      if (s.etag) return { ok: false, reason: 'owned' }
      if (!wallet?.spend?.(ETAG.price, 'Prepaid e-Tag transponder')) return { ok: false, reason: 'cash', price: ETAG.price }
      s.etag = true
      s.etagBalance = min(ETAG.maxBalance, s.etagBalance + ETAG.initialCredit)
      save()
      return { ok: true, paid: ETAG.price, balance: s.etagBalance }
    },
    topUpEtag(amount, wallet) {
      const add = whole(amount, ETAG.maxBalance)
      if (!s.etag) return { ok: false, reason: 'unowned' }
      if (!add || s.etagBalance >= ETAG.maxBalance) return { ok: false, reason: 'full' }
      const room = min(add, ETAG.maxBalance - s.etagBalance)
      if (!wallet?.spend?.(room, 'e-Tag top-up')) return { ok: false, reason: 'cash', price: room }
      s.etagBalance += room
      save()
      return { ok: true, paid: room, balance: s.etagBalance }
    },
    buyClonedEtag(wallet) {
      if (s.clonedEtag) return { ok: false, reason: 'owned' }
      if (!wallet?.spend?.(CLONED_ETAG.price, 'Cloned e-Tag Jammer')) return { ok: false, reason: 'cash', price: CLONED_ETAG.price }
      s.clonedEtag = true
      s.clonedActive = true
      save()
      return { ok: true, paid: CLONED_ETAG.price }
    },
    toggleClonedEtag(on) {
      if (!s.clonedEtag) return false
      s.clonedActive = on === undefined ? !s.clonedActive : !!on
      save()
      return s.clonedActive
    },
    // Unified gantry pass resolution: scrapped > Flipper Mk3 spoof > Cloned e-Tag Jammer > Prepaid e-Tag > Standard.
    pass(rawFee, hours, { random: rnd = random } = {}) {
      if (frozen(hours)) return { fee: 0, deducted: 0, mode: 'scrapped', alerted: false }
      if (spoofLeft > 0) return { fee: 0, deducted: 0, mode: 'spoofed', alerted: false }
      if (s.clonedEtag && s.clonedActive) {
        const alerted = rnd() < CLONED_ETAG.heatChance
        return { fee: 0, deducted: 0, mode: 'cloned', alerted }
      }
      if (s.etag && s.etagBalance > 0) {
        const disc = round(rawFee * (1 - ETAG.discount))
        if (s.etagBalance >= disc) {
          s.etagBalance -= disc
          save()
          return { fee: 0, deducted: disc, balance: s.etagBalance, mode: 'etag', alerted: false }
        }
      }
      return { fee: rawFee, deducted: 0, mode: 'standard', alerted: false }
    },
    fee: (fee, hours) => {
      if (frozen(hours) || spoofLeft > 0 || (s.clonedEtag && s.clonedActive)) return 0
      if (s.etag) return round(fee * (1 - ETAG.discount))
      return fee
    },
    missed(fee, hours, dodged = false) {
      if (frozen(hours)) return { added: 0, owed: s.owed, wait: false }
      const added = round(fee * TIMES + STAMP)
      // The first letter comes a while after the first toll, not the same minute.
      if (!s.owed) s.wrote = hours - LETTER + 3
      s.owed += added
      if (dodged) s.dodged = min(DODGES, s.dodged + 1)
      save()
      return { added, owed: s.owed, wait: s.dodged >= DODGES }
    },
    met() { s.dodged = 0; save() },
    wanted: (hours) => s.owed >= SIGHT && !frozen(hours),
    pay(wallet) {
      const due = s.owed
      if (!due || !wallet?.spend?.(due, 'Gantry Office, tolls')) return 0
      Object.assign(s, { owed: 0, dodged: 0, letters: 0 })
      save()
      return due
    },
    tick(hours) {
      if (s.wrote > hours + LETTER) s.wrote = hours // the clock was put back
      if (s.frozenUntil && hours >= s.frozenUntil) { s.frozenUntil = 0; s.wrote = hours; save(); return { type: 'back' } }
      const k = floor(hours / 24 / SCRAP.every)
      if (k > s.said && hours >= dayIn(k) * 24 + 7) {
        s.said = k
        s.frozenUntil = hours + SCRAP.hours
        save()
        return { type: 'scrapped' }
      }
      if (!s.owed || frozen(hours) || hours - s.wrote < LETTER) return null
      const n = s.letters++
      s.wrote = hours
      save()
      return { type: 'letter', n, text: LETTERS[n < LETTERS.length ? n : LETTERS.length - 2 + (n % 2)] }
    },
    stopped() { s.stops = min(NO_LICENCE.third, s.stops + 1); save(); return s.stops },
    fresh() { if (s.stops) { s.stops = 0; save() } },
    clean(dt, rolling) {
      if (!rolling) return false
      s.clean += dt
      if ((unsaved += dt) > 20) save()
      if (s.clean < CLEAN) return false
      s.clean = 0
      save()
      return true
    },
    dirty() { if (s.clean > 1) { s.clean = 0; save() } },
    lane(dt, there, busy) {
      rest = max(0, rest - dt)
      inLane = there && busy ? inLane + dt : max(0, inLane - dt * 2)
      if (inLane < LANE.seconds || rest > 0) return false
      inLane = 0
      rest = LANE.rest
      return true
    },
    get inLane() { return inLane },
    exam: (luck = random()) => (luck < TEST.sting ? 'sting' : 'pass'),
    save,
  }
  return office
}
