// Mama Sugar of Lekker Lekker Sweets in Orlando West, and the boxes with something under the sweets. Pure rules:
// sugarlife.js puts them on the road, the four scenes are in saga.js (sweets-first, -paid, -lost, -raid).
//
//   const sugar = createSugar(storage, { played, random })     played(): seconds played ever
//     sugar.state                  'hidden' until somebody sends him, 'open', and 'closed' for good after the raid
//     sugar.find()                 he has heard of her → true the first time
//     sugar.ready, .wait           whether there is a box, and seconds until there is
//     sugar.boxes(space)           how many she gives with so much room in the boot; 0: come back with a real car
//     sugar.pay(n, metres)         what a run brings; nothing while he owes her
//     sugar.party()                { what, says }: who the sweets are for
//     sugar.took(n)                the boxes are in the boot
//     sugar.delivered(n, paid)     → { runs, free, bonus }: free, one she did not pay for; bonus, the envelope of every third
//     sugar.lost()                 the KSS has them → { owed }
//     sugar.back()                 the run ended without the boxes being found: she takes them back, nobody owes anything
//     sugar.raid()                 → true when he knew her: she never gives him a sweet again
//     sugar.scene(id)              true the first time ever: every scene plays once
//     sugar.owed, .runs, .carrying
//   look(random)                   what the constable at the roadside does: 'sweets', or 'found'
const { min, max, floor, round } = Math

export const SUGAR_KEY = 'need-for-kassie:sugar:1'
export const BOX = { id: 'sweetbox', size: 2, value: 5500, least: 3, most: 8 }
export const REST = 600 // s of play until the next box is packed
export const PAY = { base: 700, box: 350, km: 250, least: 1500, most: 7000 }
export const THIRD = 3, ENVELOPE = 0.5 // every third paid run: half of what the three brought, on top
export const FREE = 2, DEBT = 4 // runs for nothing for a lost load, and the most she lets him owe
export const FOUND = 0.16 // of the looks into a box go under the sweets
export const PARTIES = [
  { what: 'a christening', says: 'A christening. The baby is not having any.' },
  { what: 'a retirement party', says: 'A man retires after forty years. Let him have something.' },
  { what: 'a matric dance', says: 'A matric dance. For the teachers.' },
  { what: 'a housewarming', says: 'A housewarming. The house is already warm, so do not stop.' },
  { what: 'an engagement', says: 'An engagement. The families do not like each other, so be quick.' },
  { what: 'a sixtieth birthday', says: 'Sixty years old. She asked for liquorice, she is getting this.' },
]

export const look = (random = Math.random) => (random() < FOUND ? 'found' : 'sweets')

export function createSugar(storage, { played = () => 0, random = Math.random } = {}) {
  let d = {}
  try { d = JSON.parse(storage?.getItem(SUGAR_KEY) ?? '{}') ?? {} } catch {}
  const whole = (v, most) => (Number.isFinite(v) ? min(most, max(0, floor(v))) : 0)
  let state = ['open', 'closed'].includes(d.state) ? d.state : 'hidden', last = null
  let runs = whole(d.runs, 1e6), owed = whole(d.owed, DEBT), carrying = whole(d.carrying, BOX.most), at = whole(d.at, 1e12), pot = whole(d.pot, PAY.most * THIRD), paid = whole(d.paid, THIRD - 1)
  const scenes = new Set(Array.isArray(d.scenes) ? d.scenes.filter((s) => typeof s === 'string').slice(0, 8) : [])
  const save = () => { try { storage?.setItem(SUGAR_KEY, JSON.stringify({ v: 1, state, runs, owed, carrying, at, pot, paid, scenes: [...scenes] })) } catch {} }
  const rest = () => { carrying = 0; at = floor(played()) + REST }
  return {
    get state() { return state }, get runs() { return runs }, get owed() { return owed }, get carrying() { return carrying },
    find() { if (state !== 'hidden') return false; state = 'open'; save(); return true },
    get wait() { return max(0, min(REST, at - played())) },
    get ready() { return state === 'open' && !carrying && at - played() <= 0 },
    // A driver who has shown that he comes back gets more of them.
    boxes(space) { const n = min(BOX.most, BOX.least + floor(runs / 2), floor(space / BOX.size)); return n < BOX.least ? 0 : n },
    pay: (n, metres) => (owed ? 0 : round(min(PAY.most, max(PAY.least, PAY.base + PAY.box * n + (PAY.km * metres) / 1000)) / 50) * 50),
    get toEnvelope() { return THIRD - paid },
    party() { let p; do p = PARTIES[floor(random() * PARTIES.length) % PARTIES.length]; while (p === last && random() < 0.9); return (last = p) },
    took(n) { carrying = min(BOX.most, max(1, floor(n))); save() },
    delivered(n, rand = 0) {
      const free = owed > 0
      let bonus = 0
      if (free) owed--
      else if (++paid === THIRD) { bonus = round(((pot + rand) * ENVELOPE) / 50) * 50; pot = paid = 0 } else pot += rand
      runs++
      rest()
      save()
      return { runs, free, bonus }
    },
    lost() { owed = min(DEBT, owed + FREE); rest(); save(); return { owed } },
    back() { rest(); save() },
    raid() { const knew = state === 'open'; state = 'closed'; owed = carrying = 0; save(); return knew },
    scene(id) { if (scenes.has(id)) return false; scenes.add(id); save(); return true },
    save,
  }
}
