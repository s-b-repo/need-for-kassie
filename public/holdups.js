// Hold-ups: stop an armed target on the road and take what it carries.
//
// Two kinds:
//   crew  A rival network's runner (networks.js), a car with cargo (inventory.js cargo items). Its crew
//         shoots back from the windows. Take it, and that network marks you.
//   cash  A cash convoy of the invented Kluis Cash Carriers: an armoured van with solid tyres and a gunner
//         in an escort car. Disable the escort first or the van cannot be stopped; the van's own tyres
//         take many hits. KSS hears the van's alarm at once.
//
// The steps: `tail` (follow it; its shooters fire while the player is within 60 m), `stopped` (the target is
// disabled: gunplay.js, or boxed in at a standstill for BOX_TIME seconds), `grab` (Sbu pulls up within
// GRAB_RANGE m and stops; GRAB_TIME seconds to load the cases), `done`. The crew or the guards give up when
// their vehicle is disabled: they hand over and walk away, and nobody is hurt.
// The target escapes if it gets LOSE_RANGE m away during the tail.
//
// Pure logic. The host spawns the vehicles (roam.js), feeds positions and gunplay news, and acts on news.
//
//   const job = createHoldup(kind, { random, network })   kind: 'crew' | 'cash'
//   job.vehicles     [{ id, role: 'van' | 'escort' | 'runner', kind, armour, tyres, armed, length, width }]
//   job.note(gunNews) feed gunplay.js news (only 'disabled' matters)
//   job.frame(dt, { car: { x, z, speed }, targets: { id: { x, z, speed } } })  ->  news[]
//   job.stage, job.take ({ cash, items: [{ id, n }] } once done), job.heat
//
// News: { type: 'holdup-alarm', heat }       KSS knows (cash: at once; crew: when the grab starts)
//       { type: 'holdup-stopped' }           the target can be robbed now
//       { type: 'holdup-grab', left }        loading (seconds left)
//       { type: 'holdup-done', take }        the take is in the car: add take.items to the boot, take.cash to the wallet
//       { type: 'holdup-lost' }              it got away
// Voice: holdup-* lines (guards giving up, crews swearing at Sbu, the van's radio) in soundstage.json.

// Voice ids (soundstage.json) for the host to play on the news.
export const HOLDUP_LINES = {
  taunt: ['holdup-crew-taunt-1', 'holdup-crew-taunt-2', 'holdup-crew-taunt-3'], // a crew's shooters, while tailing
  crewGiveUp: ['holdup-crew-giveup-1', 'holdup-crew-giveup-2'],              // holdup-stopped, crew
  guardsGiveUp: ['holdup-guard-giveup-1', 'holdup-guard-giveup-2', 'holdup-guard-giveup-3'], // holdup-stopped, cash
  alarm: ['holdup-radio-alarm-1', 'holdup-radio-alarm-2'],                   // holdup-alarm, on the scanner
  grab: ['sbu-holdup-grab-1', 'sbu-holdup-grab-2'], done: ['sbu-holdup-done-1', 'sbu-holdup-done-2'], lost: ['sbu-holdup-lost-1'],
}
export const BOX_TIME = 3, GRAB_TIME = 6, GRAB_RANGE = 12, LOSE_RANGE = 400
export const DYE_FENCE_FEE = 0.25, DYE_WASH_TIME = 120, ALARM_JAM_SECONDS = 20
const CARGO = ['bale', 'crate', 'phones', 'cats', 'smokes', 'cable']

// Dye-pack cash laundering: clean stained convoy bills at an owned Empire front (100% kept)
// or offload them quickly through a street fence (-25% fencing cut).
export function settleDyeCash(amount, method = 'fence', { hasFront = false } = {}) {
  const gross = Math.max(0, Math.round(+amount || 0))
  if (!gross) return { ok: false, reason: 'empty', gross: 0, fee: 0, net: 0, washSeconds: 0 }
  if (method === 'front') {
    if (!hasFront) return { ok: false, reason: 'no-front', gross, fee: 0, net: 0, washSeconds: 0 }
    return { ok: true, method: 'front', gross, fee: 0, net: gross, washSeconds: DYE_WASH_TIME }
  }
  const fee = Math.round(gross * DYE_FENCE_FEE)
  return { ok: true, method: 'fence', gross, fee, net: gross - fee, washSeconds: 0 }
}

export function createHoldup(kind, { random = Math.random, network = null, alarmDelay = 0, dyePack = null } = {}) {
  if (kind !== 'crew' && kind !== 'cash' && kind !== 'convoy') throw new Error('no such hold-up: ' + kind)
  const vehicles = kind === 'convoy'
    ? [
        { id: 'van', role: 'van', kind: 'van', armour: 0.92, tyres: 'tough', armed: false, length: 6.4, width: 2.25 },
        { id: 'lead', role: 'escort', kind: 'escort', armour: 0.45, tyres: 'normal', armed: true, rate: 1.7, length: 4.9, width: 1.92 },
        { id: 'tail', role: 'escort', kind: 'escort', armour: 0.45, tyres: 'normal', armed: true, rate: 1.7, length: 4.9, width: 1.92 },
      ]
    : kind === 'cash'
    ? [
        { id: 'van', role: 'van', kind: 'van', armour: 0.9, tyres: 'tough', armed: false, length: 6.2, width: 2.2 },
        { id: 'escort', role: 'escort', kind: 'escort', armour: 0.3, tyres: 'normal', armed: true, rate: 1.6, length: 4.8, width: 1.9 },
      ]
    : [{ id: 'runner', role: 'runner', kind: 'hunter', armour: 0, tyres: 'normal', armed: true, rate: 1.1, length: 4.6, width: 1.8 }]
  const main = vehicles[0].id
  const escortIds = vehicles.filter((v) => v.role === 'escort').map((v) => v.id)
  const disabled = new Set()
  const stained = dyePack !== null ? !!dyePack : kind === 'convoy'
  let stage = 'tail', boxed = 0, grab = 0, alarm = false, take = null, delayLeft = Math.max(0, +alarmDelay || 0), laundered = false
  const heat = kind === 'convoy' ? 6 : kind === 'cash' ? 5 : 3
  // The van's tyres are tough rather than solid: gunplay.js reads 'solid' as no flats, so the host gives the
  // van extra tyre hits by feeding it only every third tyre hit (see `tough`).
  let toughHits = 0
  const news = []
  const done = () => {
    const rawCash = kind === 'convoy'
      ? 120000 + Math.round(random() * 16) * 5000
      : kind === 'cash'
      ? 40000 + Math.round(random() * 16) * 5000
      : 0
    take = kind === 'crew'
      ? { cash: 0, items: [{ id: CARGO[Math.floor(random() * CARGO.length)], n: 1 + Math.floor(random() * 3) }], dyePack: false }
      : { cash: rawCash, items: [], dyePack: stained, dirtyCash: stained ? rawCash : 0 }
    stage = 'done'
    news.push({ type: 'holdup-done', take, network, dyePack: stained })
  }
  return {
    kind, vehicles, network,
    get stage() { return stage },
    get take() { return take },
    get heat() { return heat },
    get dyePack() { return stained },
    get alarmDelayed() { return !alarm && delayLeft > 0 },
    get alarmDelay() { return delayLeft },
    jamAlarm(seconds = ALARM_JAM_SECONDS) {
      if (alarm) return false
      delayLeft = Math.max(delayLeft, Math.max(0, +seconds || 0))
      return delayLeft > 0
    },
    launder(method = 'fence', opts = {}) {
      if (!take?.dyePack || laundered) return { ok: false, reason: laundered ? 'laundered' : 'clean' }
      const res = settleDyeCash(take.dirtyCash || take.cash, method, opts)
      if (res.ok) laundered = true
      return res
    },
    isDisabled: (id) => disabled.has(id),
    // A cash van's tyre hit only counts every third time (tough tyres). Ask before passing one to gunplay.
    tough(id) { return id === 'van' && ++toughHits % 3 !== 0 },
    note(gunNews = []) {
      for (const n of gunNews) if (n.type === 'disabled' && vehicles.some((v) => v.id === n.id)) disabled.add(n.id)
    },
    frame(dt, { car, targets = {}, jammed = 0 } = {}) {
      news.length = 0
      if (stage === 'done' || stage === 'lost') return []
      if (!alarm && jammed > 0 && delayLeft <= 0) delayLeft = jammed
      if ((kind === 'cash' || kind === 'convoy') && !alarm) {
        if (delayLeft > 0) {
          delayLeft = Math.max(0, delayLeft - Math.max(0, +dt || 0))
          if (delayLeft === 0) { alarm = true; news.push({ type: 'holdup-alarm', heat }) }
        } else {
          alarm = true
          news.push({ type: 'holdup-alarm', heat })
        }
      }
      const t = targets[main]
      if (!t || !car) return news.splice(0)
      const d = Math.hypot(t.x - car.x, t.z - car.z)
      if (stage === 'tail') {
        if (d > LOSE_RANGE) { stage = 'lost'; news.push({ type: 'holdup-lost' }); return news.splice(0) }
        // The van needs its escort(s) out of the way first.
        const escortOut = escortIds.every((id) => disabled.has(id))
        const still = Math.abs(t.speed ?? 0) < 0.5 && d < 15
        boxed = still && escortOut ? boxed + dt : 0
        if ((disabled.has(main) && escortOut) || boxed >= BOX_TIME) { stage = 'stopped'; news.push({ type: 'holdup-stopped' }) }
      } else if (stage === 'stopped') {
        if (d < GRAB_RANGE && Math.abs(car.speed ?? 0) < 1) {
          stage = 'grab'; grab = GRAB_TIME
          if (!alarm && delayLeft <= 0) { alarm = true; news.push({ type: 'holdup-alarm', heat }) }
        }
      } else if (stage === 'grab') {
        if (d >= GRAB_RANGE || Math.abs(car.speed ?? 0) >= 1) { stage = 'stopped' }
        else if ((grab -= dt) <= 0) done()
        else news.push({ type: 'holdup-grab', left: Math.ceil(grab) })
      }
      return news.splice(0)
    },
  }
}

// Which armed vehicles of a hold-up are shooting at the player now (for gunplay.js incoming()).
export function shooters(job, targets) {
  if (!job || job.stage !== 'tail') return []
  return job.vehicles.filter((v) => v.armed && targets[v.id] && !job.isDisabled(v.id)).map((v) => ({ ...targets[v.id], rate: v.rate }))
}
