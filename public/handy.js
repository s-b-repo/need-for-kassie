// The small things in his pockets that do something, and what a good name is worth: the rules of it.
// handylife.js puts them on the street.
//
//   createJim({ random })        a parked car and a slim jim: six seconds beside it, and then it is open or it screams
//     jim.on                     null, or the car he is busy with: { key, t }
//     jim.risk(played)           the chance of an alarm now. The street remembers: more with every car in ten minutes
//     jim.done(key)              he has been in that one
//     jim.begin(key)             false when he is busy or has been in that one
//     jim.frame(dt, key, played) key: the car he stands beside, or null. null while it goes on, else what came of
//                                it: { left } he drove off, { alarm }, { cash } or { thing } an item for the pocket
//   looking(n)                   how many see it, in words
//   createDossiers(storage)      ministers' dossiers he did not sell on the spot: the item in the pocket (inventory.js)
//     .list                      [{ amount, title }], the dearest first
//     .fit(n)                    the pocket is right: what a search took is gone here too
//     .keep({ amount, title }), .take(dearest)    one more, and one out: the dearest or the cheapest
//   price(dossier, to)           'papers' or 'network': what somebody gives for one
//   FROM_ROBOT                   what a vendor at the robots sells that goes in a pocket (robots.js ITEMS)
//   lenient(rank)                the chance that a patrol lets a small thing go, by his rank on the street (crimes.js)

const { min, max, floor, round } = Math

export const JIM = { hold: 6, alarm: 0.25, more: 0.12, most: 0.85, within: 600, eyes: 40, far: 70, stars: 2, cash: [150, 900], thing: 0.25 }
// What people leave on the back seat, and how often.
export const SEAT = [['cooldrink', 3], ['tape', 2], ['hoodie', 2], ['burner', 2], ['oranges', 1]]
// The signal jammer: seconds the KSS radio is dead, and seconds a recovery firm has lost a taken car.
export const JAM = { radio: 10, firm: 60 }
export const DOSSIER = { network: 1.6, most: 3, seconds: 12 }
export const FROM_ROBOT = { 'a cold drink': 'cooldrink', 'a bag of oranges': 'oranges', peanuts: 'peanuts' }

export const lenient = (rank) => 0.05 * max(0, min(4, floor(+rank || 0)))
export const looking = (n) => (n > 1 ? n + ' people are looking' : n === 1 ? 'one person is looking' : 'nobody is looking')
export const price = ({ amount }, to) => round((amount * (to === 'network' ? DOSSIER.network : 1)) / 100) * 100

export function createJim({ random = Math.random } = {}) {
  const been = new Set()
  let times = [], on = null
  const jim = {
    get on() { return on },
    done: (key) => been.has(key),
    risk(played) {
      times = times.filter((t) => played - t < JIM.within && played >= t)
      return min(JIM.most, JIM.alarm + JIM.more * times.length)
    },
    begin(key) {
      if (on || !key || been.has(key)) return false
      on = { key, t: 0 }
      return true
    },
    frame(dt, key, played) {
      if (!on) return null
      if (key !== on.key) { on = null; return { left: true } }
      if ((on.t += dt) < JIM.hold) return null
      const risk = jim.risk(played)
      been.add(on.key)
      times.push(played)
      on = null
      if (random() < risk) return { alarm: true }
      if (random() < JIM.thing) {
        let n = random() * SEAT.reduce((sum, [, w]) => sum + w, 0)
        return { thing: SEAT.find(([, w]) => (n -= w) < 0)?.[0] ?? SEAT[0][0] }
      }
      // Mostly the parking money, now and then a pay packet.
      return { cash: round((JIM.cash[0] + (JIM.cash[1] - JIM.cash[0]) * random() ** 1.6) / 10) * 10 }
    },
  }
  return jim
}

const KEY = 'need-for-kassie:dossiers:1'
export function createDossiers(storage) {
  let list = []
  try {
    const s = JSON.parse(storage?.getItem(KEY) ?? 'null')
    if (Array.isArray(s?.list)) list = s.list.filter((d) => d && Number.isFinite(d.amount) && d.amount > 0).slice(0, DOSSIER.most).map((d) => ({ amount: min(1e6, round(d.amount)), title: String(d.title ?? 'A minister').slice(0, 60) }))
  } catch {}
  const sort = () => list.sort((a, b) => b.amount - a.amount)
  sort()
  const save = () => { try { storage?.setItem(KEY, JSON.stringify({ v: 1, list })) } catch {} }
  return {
    get list() { return list },
    fit(n) {
      if (list.length <= n) return
      list.length = max(0, n)
      save()
    },
    keep({ amount, title }) {
      if (list.length >= DOSSIER.most || !(amount > 0)) return false
      list.push({ amount: round(amount), title })
      sort()
      save()
      return true
    },
    take(dearest = true) {
      const one = (dearest ? list.shift() : list.pop()) ?? null
      if (one) save()
      return one
    },
  }
}
