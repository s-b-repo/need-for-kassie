// Ten KSS drivers who are somebody. Each has a unit, a nerve, a flaw and a memory of him. All invented: no real officer,
// and nobody from the story. Pure logic; officers.js hangs it on the chase, roam.js does the driving.
//
//   const faces = createFaces(storage, { random })
//   faces.join(units, stars, hours, dt)   call it now and then during a chase: { face, unit } once somebody has come, else null.
//                              One a chase, from two stars. hours: the calendar's, counted from its first day
//   faces.now                  who is on this chase: { face, unit } or null
//   faces.caught(units, car)   he is busted: the one nearest to him takes the credit. News or null
//   faces.wrecked(unit, hours) a unit is wrecked by him. News or null
//   faces.over()               the chase has ended
//   faces.bounty(unit)         2 when it is somebody who has caught him and has not been paid back for it, else 1
//   faces.bribe(unit)          1; 0.5 for a hungry one; 0 for one who cannot be bought
//   faces.block                how much sooner or later roadblocks come (times the interval)
//   faces.desk(hours)          somebody who answers the dispatcher's phone now, or null
//   faces.list(hours)          for the page: [{ face, wins, losses, grudge, rank, met, where, until }]
//
// News: { type: 'caught' | 'wrecked', face, promoted, desk, paid }
// Saves need-for-kassie:kssfaces:1  { id: { wins, losses, grudge, rank, met, owes, desk, leaveUntil } }
const { min, max, hypot, floor } = Math
export const KEY = 'need-for-kassie:kssfaces:1'
export const LEAVE = 48, DESK = 240 // hours of the game's calendar: after a wreck; at a desk after the third
export const TOP_GRUDGE = 5, PROMOTED = 3, DESKED = 3, ON_ROAD = 3 // so many always stay on the road
export const FROM = 2 // stars
export const NEMESIS_FROM = 5 // stars for 2-officer nemesis pairs
const WAIT = 20 // s that a chase waits for the one it was given, before somebody takes a car that is there
const NEAR = 60 // m: whose bust it is

export const NEMESIS_PAIRS = [
  { ids: ['nkuna', 'botha'], title: 'Handbrake & Kerbs', callout: 'Handbrake Nkuna and Kerbs Botha are boxing you together — watch the bumper and the slide.' },
  { ids: ['mabena', 'maluleke'], title: 'Twin Kestrels', callout: 'Quiet Mabena and Sjoe Maluleke have paired up — silent flank on the left, interceptor on the right.' },
  { ids: ['hendricks', 'fourie'], title: 'By the Book', callout: 'Paperwork Hendricks and Tannie Fourie are running this chase — early roadblocks, zero cooldrinks.' },
  { ids: ['jantjies', 'kekana'], title: 'Night Shift Net', callout: 'Padkos Jantjies and Overtime Kekana are on frequency with the chopper — keep moving.' },
  { ids: ['baloyi', 'ndaba'], title: 'Anvil & Rhino', callout: 'Sunday Baloyi is herding you straight into Klap Ndaba’s Rhino — swerve late!' },
]
export const pairOf = (id) => {
  const def = NEMESIS_PAIRS.find((p) => p.ids.includes(id))
  if (!def) return null
  const partnerId = def.ids[0] === id ? def.ids[1] : def.ids[0]
  return { ...def, partnerId }
}

const BLUE_LINES = {
  nkuna: '“Wait — that is Mokoena’s wheelman! Still drifting on company petrol, hey?”',
  botha: '“Mokoena’s driver! I do not care whose badge is on your dash, I am keeping this bumper.”',
  mabena: 'Mabena breaks a year of silence on the radio: “Blue side or not, pull over.”',
  hendricks: '“Internal affairs is going to love Form 14B on our own liaison driver.”',
  jantjies: '“Aren’t you supposed to be on our payroll? At least share the cooldrink!”',
  baloyi: '“The captain vouched for you, driver. Do not make me write a long report.”',
  maluleke: '“Sjoe! Our own Kestrel driver running from us? Let us see who is faster!”',
  fourie: '“Captain Mokoena put her name on your file! Does she know how you drive off duty?”',
  kekana: '“Task force driver on the run — control, put me down for double overtime!”',
  ndaba: '“Badge or no badge, the Rhino does not brake for colleagues!”',
}

export function blueRecognition(face, { joined = false, rank = 0, suspicion = 0 } = {}) {
  if (!joined || !face) return null
  if (rank >= 5) return `${nameOf(face)}: “Task force liaison on the run?! Control, verify the badge — ${BLUE_LINES[face.id] ?? 'all units box them in!'}`
  if (suspicion >= 50) return `${nameOf(face)}: “I knew you were playing both sides! ${BLUE_LINES[face.id] ?? 'Mokoena is going to hear about this.'}`
  return `${nameOf(face)}: ${BLUE_LINES[face.id] ?? '“Hold on — that is one of Mokoena’s drivers!”'}`
}

export function pairCallout(primary, partner, blueCtx = null) {
  if (!primary || !partner) return ''
  const def = pairOf(primary.id)
  const base = def && def.partnerId === partner.id
    ? `${def.title}: ${def.callout}`
    : `${nameOf(primary)} & ${nameOf(partner)} are working this chase together.`
  const blue = blueCtx?.joined ? blueRecognition(primary, blueCtx) : null
  return blue ? `${base} ${blue}` : base
}

// temper: how often they slip (mistakes.js), 1 is anybody. keen: faster or slower than others in the same car. close: sits on
// the bumper. block: on the roadblock interval. play: what they like best (plays.js).
export const FACES = [
  { id: 'nkuna', rank: 'Constable', nick: 'Handbrake', last: 'Nkuna', kind: 'patrol', temper: 1.8, keen: 0.02, play: 'box', about: 'Fast, and late for every corner. Take one more turn and it goes round by itself.',
    come: 'in sideways', win: '“Did you see that slide? Please say you saw that slide.”', lose: '“Tell them it was oil. There was oil.”' },
  { id: 'botha', rank: 'Sergeant', nick: 'Kerbs', last: 'Botha', kind: 'patrol', temper: 1.5, close: true, play: 'box', about: 'Never leaves your bumper, and never learns to brake for what you brake for.',
    come: 'on your bumper', win: '“I told you. I do not let go.”', lose: '“Third set of rims this month. They will make me sign for these.”' },
  { id: 'mabena', rank: 'Warrant Officer', nick: 'Quiet', last: 'Mabena', kind: 'kestrel', temper: 0.6, quiet: true, play: 'pit', about: 'Says nothing on the radio. Watch the side streets.',
    come: 'there, and has been for a while', win: 'Mabena says nothing, and only holds up the cuffs.', lose: 'The first word on the radio all year: “Eish.”' },
  { id: 'hendricks', rank: 'Captain', nick: 'Paperwork', last: 'Hendricks', kind: 'patrol', temper: 0.9, block: 0.7, honest: true, play: 'funnel', about: 'Roadblocks come a third sooner, each with a form in triplicate. Cannot be bought.',
    come: 'out, and the roads get closed', win: '“Sign here, here, and initial there.”', lose: '“There is a form for this. There are four.”' },
  { id: 'jantjies', rank: 'Constable', nick: 'Padkos', last: 'Jantjies', kind: 'patrol', temper: 1.2, hungry: true, play: 'rolling', about: 'Always hungry, always eating at the wheel. Takes a cooldrink at half price.',
    come: 'behind you, with a pie', win: '“You made me drop my pie. So, what is in your pocket for a pie?”', lose: '“My lunch was in there.”' },
  { id: 'baloyi', rank: 'Sergeant', nick: 'Sunday', last: 'Baloyi', kind: 'patrol', temper: 0.5, keen: -0.06, honest: true, play: 'rolling', about: 'Slower than the rest and never wrong. Get away on a long straight. Cannot be bought.',
    come: 'coming, at a good safe speed', win: '“Slow is smooth, my friend. Now switch it off.”', lose: '“Thirty years without a scratch. Until today.”' },
  { id: 'maluleke', rank: 'Sergeant', nick: 'Sjoe', last: 'Maluleke', kind: 'kestrel', temper: 1.4, keen: 0.03, hungry: true, play: 'pit', about: 'The fastest car in the building and no patience. Brake when it comes alongside. Half price.',
    come: 'very fast', win: '“Sjoe! That was nice. Shall we talk about the price?”', lose: '“Sjoe. That was a nice car.”' },
  { id: 'fourie', rank: 'Warrant Officer', nick: 'Tannie', last: 'Fourie', kind: 'tactical', temper: 0.6, honest: true, play: 'rolling', about: 'Taught half of them to drive and is ashamed of the other half. Cannot be bought.',
    come: 'out from behind the desk', win: '“Does your mother know how you drive?”', lose: '“Right. Now I am cross.”' },
  { id: 'kekana', rank: 'Constable', nick: 'Overtime', last: 'Kekana', kind: 'patrol', temper: 0.8, play: 'net', about: 'Nights, weekends, public holidays. The helicopter crew knows the voice.',
    come: 'on, for the third shift today', win: '“That is time and a half. Thank you.”', lose: '“And who pays the overtime for this?”' },
  { id: 'ndaba', rank: 'Captain', nick: 'Klap', last: 'Ndaba', kind: 'rhino', temper: 1.1, close: true, play: 'ram', about: 'Drives the Rhino like a bakkie and comes at you head-on. Swerve late.',
    come: 'here, in the Rhino', win: '“You drove into me. That is what I am writing.”', lose: '“It is supposed to be armoured!”' },
]
export const nameOf = (f) => f.nick + ' ' + f.last
export const fullName = (f) => f.rank + ' ‘' + f.nick + '’ ' + f.last

const blank = () => ({ wins: 0, losses: 0, grudge: 0, rank: 0, met: 0, owes: false, desk: false, leaveUntil: 0 })
const whole = (n, top = 1e6) => (Number.isFinite(+n) && +n > 0 ? min(top, floor(+n)) : 0)

export function createFaces(storage, { random = Math.random } = {}) {
  const book = Object.fromEntries(FACES.map((f) => [f.id, blank()]))
  try {
    const v = JSON.parse(storage?.getItem(KEY) ?? 'null')
    for (const f of FACES) {
      const s = v?.[f.id]
      if (s && typeof s === 'object') Object.assign(book[f.id], { wins: whole(s.wins), losses: whole(s.losses), grudge: whole(s.grudge, TOP_GRUDGE), rank: whole(s.rank, 1), met: whole(s.met), owes: s.owes === true, desk: s.desk === true, leaveUntil: Number.isFinite(s.leaveUntil) ? max(0, s.leaveUntil) : 0 })
    }
  } catch {}
  const save = () => { try { storage?.setItem(KEY, JSON.stringify(book)) } catch {} }
  let given = null, unit = null, out = false, waited = 0
  let partner = null, partnerUnit = null, partnerOut = false

  // A calendar set back (another account, a new game) sends nobody on leave for ever.
  function away(f, hours) {
    const s = book[f.id]
    if (s.leaveUntil && (hours >= s.leaveUntil || s.leaveUntil - hours > (s.desk ? DESK : LEAVE))) { s.leaveUntil = 0; s.desk = false; save() }
    return s.leaveUntil > 0
  }
  // A patrol officer with a good year behind him gets a Kestrel; the others drive theirs better.
  const kindOf = (f) => (book[f.id].rank && f.kind === 'patrol' ? 'kestrel' : f.kind)
  const free = (u, f) => u.role !== 3 && !u.firm && !u.civil && !u.gone && u.kind === kindOf(f)
  function pick(list) {
    let sum = 0
    for (const f of list) sum += 1 + 2 * book[f.id].grudge
    let r = random() * sum
    for (const f of list) if ((r -= 1 + 2 * book[f.id].grudge) < 0) return f
    return list.at(-1) ?? null
  }
  function sit(f, u, isPartner = false) {
    if (isPartner) partnerUnit = u
    else unit = u
    Object.assign(u, { face: f.id, temper: f.temper, keen: (f.keen ?? 0) + (book[f.id].rank && f.kind !== 'patrol' ? 0.03 : 0), close: !!f.close, ...(isPartner && { partner: true }) })
    return u
  }
  const faces = {
    get now() { return given && unit ? { face: given, unit } : null },
    get pair() {
      if (!given || !unit || !partner || !partnerUnit) return null
      const def = pairOf(given.id)
      return { primary: given, partner, unit, partnerUnit, title: def?.title ?? `${nameOf(given)} & ${nameOf(partner)}` }
    },
    get block() {
      const a = given && unit ? given.block ?? 1 : 1
      const b = partner && partnerUnit ? partner.block ?? 1 : 1
      return min(a, b)
    },
    callout(blueCtx = null) {
      if (given && unit && partner && partnerUnit) return pairCallout(given, partner, blueCtx)
      if (given && unit) return blueRecognition(given, blueCtx) ?? `${nameOf(given)} is ${given.come}`
      return ''
    },
    joinPair(units, stars, hours, { dt = 0, blueside = null } = {}) {
      if (stars < NEMESIS_FROM || out || partnerOut) return null
      if (!given || !unit) faces.join(units, stars, hours, dt)
      if (!given || !unit) return null
      if (partnerUnit) {
        if (units.includes(partnerUnit) && !partnerUnit.gone) return null
        partnerUnit = null
      }
      const pDef = pairOf(given.id)
      const cand = pDef ? FACES.find((f) => f.id === pDef.partnerId && !away(f, hours)) : null
      const fallback = cand ?? FACES.find((f) => f !== given && !away(f, hours))
      if (!fallback) return null
      const u2 = units.find((x) => x !== unit && !x.face && free(x, fallback))
        ?? units.find((x) => x !== unit && !x.face && x.role !== 3 && !x.firm && !x.civil && !x.gone)
      if (!u2) return null
      const already = !!partner
      partner = fallback
      sit(partner, u2, true)
      if (already) return null
      book[partner.id].met++
      save()
      return {
        primary: given,
        partner,
        unit,
        partnerUnit: u2,
        title: pDef?.title ?? `${nameOf(given)} & ${nameOf(partner)}`,
        callout: pairCallout(given, partner, blueside),
        blueLine: blueRecognition(given, blueside),
      }
    },
    join(units, stars, hours, dt = 0) {
      if (out) return null
      if (unit) {
        if (units.includes(unit) && !unit.gone) return null
        unit = null // the car peeled away; the officer comes back in the next one
      }
      if (!given && stars < FROM) return null
      const met = !!given && waited < 0
      const duty = FACES.filter((f) => !away(f, hours))
      given ??= pick(duty)
      if (!met && (waited += dt) > WAIT && !units.some((u) => free(u, given))) given = pick(duty.filter((f) => units.some((u) => free(u, f)))) ?? given
      const u = given && units.find((x) => free(x, given))
      if (!u) return null
      sit(given, u)
      if (met) return null
      waited = -1
      book[given.id].met++
      save()
      return faces.now
    },
    caught(units, car) {
      if (!unit || !units.length) return null
      let best = null, near = NEAR
      for (const u of units) { const d = hypot(u.car.x - car.x, u.car.z - car.z); if (d < near) { near = d; best = u } }
      if (best !== unit) return null
      const s = book[given.id]
      s.wins++
      s.grudge = min(TOP_GRUDGE, s.grudge + 1)
      s.owes = true
      const promoted = s.grudge >= PROMOTED && !s.rank
      if (promoted) s.rank = 1
      save()
      return { type: 'caught', face: given, promoted, desk: false, paid: false }
    },
    wrecked(u, hours) {
      if (!u) return null
      if (u === partnerUnit && partner) {
        const f = partner, s = book[f.id], paid = s.owes, others = FACES.filter((x) => x !== f && !book[x.id].desk).length
        s.losses++
        s.grudge = max(0, s.grudge - 1)
        s.owes = false
        const desk = s.losses % DESKED === 0 && others >= ON_ROAD
        s.desk = desk
        s.leaveUntil = hours + (desk ? DESK : LEAVE)
        save()
        partnerOut = true
        partnerUnit = null
        return { type: 'wrecked', face: f, promoted: false, desk, paid, partner: true }
      }
      if (u !== unit) return null
      const s = book[given.id], paid = s.owes, others = FACES.filter((f) => f !== given && !book[f.id].desk).length
      s.losses++
      s.grudge = max(0, s.grudge - 1)
      s.owes = false
      const desk = s.losses % DESKED === 0 && others >= ON_ROAD
      s.desk = desk
      s.leaveUntil = hours + (desk ? DESK : LEAVE)
      save()
      out = true
      unit = null
      return { type: 'wrecked', face: given, promoted: false, desk, paid }
    },
    over() { given = unit = partner = partnerUnit = null; out = partnerOut = false; waited = 0 },
    bounty: (u) => {
      if (!u) return 1
      if (u === unit && given && book[given.id].owes) return 2
      if (u === partnerUnit && partner && book[partner.id].owes) return 2
      return 1
    },
    bribe: (u) => {
      const f = u === unit ? given : u === partnerUnit ? partner : null
      return !f ? 1 : f.honest ? 0 : f.hungry ? 0.5 : 1
    },
    desk: (hours) => FACES.find((f) => away(f, hours) && book[f.id].desk) ?? null,
    list: (hours) => FACES.map((f) => {
      const gone = away(f, hours), s = book[f.id]
      return { face: f, ...s, kind: kindOf(f), where: gone ? (s.desk ? 'desk' : 'leave') : 'road', until: s.leaveUntil }
    }),
  }
  return faces
}
