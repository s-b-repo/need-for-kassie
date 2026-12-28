// The first week in Jozi: what a new player is told, when it is true, by Auntie Palesa, who has seen them come and go.
// One key and one line, on the card where the first keys were; done when it has been done, not when it has been read.
// Pure: lessonslife.js says how things stand and draws the card.
//
//   const tutor = createLessons(storage, { played, random })   played: seconds driven when the world opened: over VETERAN
//                          and never taught, he is left alone until he switches it on in the menu
//   tutor.frame(dt, s)     s: how things stand (lessonslife.js)  → { type: 'show' | 'hide', lesson } or null
//   tutor.did(name)        something was done: a key ('key:KeyO') or an event ('gift') → what it finished: [{ lesson, pay, all }]
//   tutor.now              the lesson on the card, or null     tutor.on (set it)     tutor.done(id), tutor.count, tutor.total
//
// Never two inside GAP, none for a chase outside one, and nothing but those in one. One that is not taken up goes away
// after STAY and may come back twice, later.
export const LESSONS_KEY = 'need-for-kassie:tutor:1'
export const PAY = 250, ALL_PAY = 5000, GAP = 60, STAY = 24, AGAIN = 240, TIMES = 3, VETERAN = 3600
export const BAG = [['spare', 'a spare wheel'], ['tape', 'tape'], ['cooldrink', 'a cooldrink']]

// key: the row of keymap.js on the cap. when(s): it applies now. done: the names that finish it. always: also with stars
// on him. extra: not everybody gets to it, so it is not needed for the last one. first: goes before the others.
export const LESSONS = [
  { id: 'boost', key: 'boost', text: 'The road is open. So is the tank.', when: (s) => s.speed > 13 && s.tank > 0.4 && s.alone, done: ['key:ShiftLeft', 'key:ShiftRight'] },
  { id: 'slide', key: 'handbrake', text: 'Tap it into the corner. The back follows, eventually.', when: (s) => s.speed > 14 && s.turning, done: ['drifted'] },
  { id: 'hoot', key: 'hoot', text: 'That one is asleep. Hoot, they do move.', when: (s) => s.blocked, done: ['hoot'] },
  { id: 'stuck', key: 'recover', first: true, text: 'You are not getting out of there. Take the road back.', when: (s) => s.stuck > 3, done: ['key:KeyR'] },
  { id: 'give', key: 'give', first: true, text: 'Window down. It costs you ten rand.', when: (s) => s.asking, done: ['gift'] },
  { id: 'shop', key: 'enter', text: 'They are open. Buy something, do not just stand there.', when: (s) => s.shop, done: ['shop-bought', 'market-bought', 'key:Digit4'] },
  { id: 'film', key: 'film', first: true, text: 'Film that. People pay for less.', when: (s) => s.scene, done: ['photo'] },
  { id: 'chase', cap: '★', first: true, always: true, text: 'Stars. Get out of their sight and stay out of it.', when: (s) => s.heat > 0, done: ['escaped', 'hideout-clear'] },
  { id: 'hideout', key: 'handbrake', first: true, always: true, text: 'There is a place to hide right here. Pull in and stand still.', when: (s) => s.hideout, done: ['hideout-in'] },
  { id: 'dent', key: 'menu', text: 'You drove it like that? Menu, Services, back-street fix.', when: (s) => s.damage > 0.25, done: ['pitstop-patch', 'repair'] },
  { id: 'dark', key: 'drive', text: 'Dead robot. Everybody stops, then one goes. Yes, you too.', when: (s) => s.dark && s.speed > 3, done: ['stopped-at-dark'] },
  { id: 'phone', key: 'phone', text: 'Your phone. Somebody wants something, they always do.', when: (s) => s.texts, done: ['phone-read'] },
  { id: 'radio', key: 'radio', text: 'Not this song again. Next.', when: (s) => s.radio && s.minutes > 3 && s.speed > 8, done: ['key:KeyO'] },
  { id: 'slowmo', key: 'slowmo', text: 'The world can wait for you, for five seconds.', when: (s) => s.slow >= 0.5 && s.speed > 15, done: ['slowmo-on'] },
  { id: 'jobs', key: 'jobs', text: 'Driving round does not pay the rent. There is work.', when: (s) => s.idle > 60, done: ['key:KeyJ'] },
  { id: 'rank', key: 'jobs', cap: 'Stop', text: 'A rank, just there, and people waiting. You have sixteen seats.', when: (s) => s.queue > 0, done: ['taxi-load'] },
  { id: 'map', key: 'map', text: 'Lost already? Everything is on the map.', when: (s) => s.minutes > 4 && s.idle > 30, done: ['key:Tab'] },
  { id: 'goals', key: 'goals', cap: 'J H', text: 'Three small things a day. Even you can manage one.', when: (s) => s.minutes > 6 && s.tasks > 0, done: ['goals-open'] },
  { id: 'lights', key: 'garage', text: 'It is dark, and the car is not. Have a look at the lights.', when: (s) => s.night, done: ['key:F3'] },
  { id: 'will', key: 'will', text: 'Nobody told you what to do for five minutes. Dare yourself.', when: (s) => s.idle > 120 && s.minutes > 8, done: ['key:F8'] },
  { id: 'fines', key: 'papers', text: 'You owe money. It is half price while it is fresh.', when: (s) => s.owed > 0, done: ['fine', 'key:F10'] },
  { id: 'boot', key: 'boot', text: 'You bought it, now use it. Pockets and boot.', when: (s) => s.carrying && s.speed < 20, done: ['key:KeyI'] },
  { id: 'racer', key: 'hoot', first: true, extra: true, text: 'That is no taxi next to you. Hoot, and see what they do.', when: (s) => s.racer, done: ['street-duel-run', 'key:Digit2'] },
  { id: 'kss', key: 'trade', cap: 'J K', extra: true, text: 'So you drive for them now. There is work waiting, don’t be late.', when: (s) => s.kss, done: ['kss-job', 'kss-began'] },
]
const byId = new Map(LESSONS.map((l) => [l.id, l]))
const whole = (v) => (Number.isInteger(v) && v >= 0 ? v : 0)

export function createLessons(storage, { played = 0 } = {}) {
  let raw = null
  try { raw = JSON.parse(storage?.getItem(LESSONS_KEY) ?? 'null') } catch {}
  const fresh = !raw || typeof raw !== 'object' || Array.isArray(raw)
  if (fresh) raw = {}
  const done = new Set((Array.isArray(raw.done) ? raw.done : []).filter((id) => byId.has(id))), shown = {}
  for (const l of LESSONS) shown[l.id] = whole(raw.shown?.[l.id])
  let on = fresh ? played < VETERAN : raw.on !== false, all = raw.all === true, now = null, t = 0, wait = 0
  const rest = {} // seconds until one that was left lying may come back
  const save = () => { try { storage?.setItem(LESSONS_KEY, JSON.stringify({ v: 1, on, all, done: [...done], shown })) } catch {} }
  const put = (l) => { now = null; t = 0; wait = GAP; return { type: 'hide', lesson: l } }
  const needed = LESSONS.filter((l) => !l.extra)
  const tutor = {
    get now() { return now }, get on() { return on },
    set on(v) { on = !!v; if (!on) now = null; else for (const l of LESSONS) { rest[l.id] = 0; shown[l.id] = 0 } save() },
    done: (id) => done.has(id), get count() { return done.size }, total: LESSONS.length, get all() { return all },
    frame(dt, s) {
      if (!on) return null
      for (const id in rest) if (rest[id] > 0) rest[id] -= dt
      if (now) {
        // A lesson about a chase has nothing to say after it, and no other has during one.
        if ((t += dt) > STAY || s.busy || (s.heat > 0) !== !!now.always) { rest[now.id] = AGAIN; return put(now) }
        return null
      }
      if (wait > 0 && (wait -= dt) > 0 && !(s.heat > 0 && wait < GAP - 15)) return null
      if (s.busy) return null
      const open = LESSONS.filter((l) => !done.has(l.id) && shown[l.id] < TIMES && !(rest[l.id] > 0) && (s.heat > 0) === !!l.always && l.when(s))
      const l = open.find((x) => x.first) ?? open[0]
      if (!l) return null
      now = l
      t = 0
      shown[l.id]++
      save()
      return { type: 'show', lesson: l }
    },
    // Done is done, whether it was on the card or not; paid only when he was being taught.
    did(name) {
      if (!on) return []
      const out = []
      for (const l of LESSONS) if (l.done.includes(name) && !done.has(l.id) && (now === l || !name.startsWith('key:'))) {
        // What he does by himself before anybody mentions it, he knew: no card, and the same money.
        done.add(l.id)
        const last = !all && needed.every((x) => done.has(x.id))
        if (last) all = true
        out.push({ lesson: l, pay: PAY, all: last, card: now === l })
        if (now === l) put(l)
      }
      if (out.length) save()
      return out
    },
  }
  return tutor
}
