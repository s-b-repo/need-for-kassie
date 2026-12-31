// How the taxi is dressed: the board in the back window, the one on the roof, a slogan under the window, a sound system
// and seats. The signwriter at a big rank does all of it (taxisign.js has his counter). Every piece does something for
// the queue or for the mood in the seats, and none of it is worth more than a tenth or so of a load: what fills a taxi
// is still where it stands and how it is driven.
//
//   const dress = createDress(taxi.part('dress'), { changed })     saved with the driver
//   dress.crowd                    how much faster a rank fills: the sound system, never more than a CROWD more
//   dress.boom                     how far the radio lifts the mood
//   dress.start(dirt)              the mood people get in with; dirt from 0 to 1
//   dress.drive(to)                the taxi sets out for that place: a board that follows the way turns to it
//   dress.rear()                   what stands in the back window now
//   dress.reads(to)                whether that tells somebody at the kerb where it goes
import { MOOD } from './taxi.js'

const { floor, max, min, round } = Math

export const BOARDS = ['SOWETO', 'BREE', 'NOORD', 'ALEX', 'BARA', 'SANDTON', 'ROSEBANK', 'RANDBURG', 'MIDRAND', 'THEMBISA', 'LENASIA', 'ORANGE FARM', 'DIEPSLOOT', 'GERMISTON', 'BENONI', 'KATLEHONG',
  'VOSLOORUS', 'KRUGERSDORP', 'CENTURION', 'BOSMAN', 'MAMELODI', 'SOSHANGUVE', 'VEREENIGING', 'FARADAY']
export const FRONTS = ['JOZI', 'EGOLI', 'KASI', 'MZANSI', 'TSHWANE', 'GAUTENG']
export const SLOGANS = [
  'Not fast, just late', 'My ex walks', 'Ask my mother', 'Patience is parked', 'The boss is asleep', 'Born to hoot', 'Slowly but Soweto', 'I brake for kota',
  'I brake for my mother', 'Still paying this off', 'Five more minutes', 'We’ll get there, neh?', 'No change for R200', 'Mind the bumper, it’s new', 'The road knows me', 'Too blessed to rush',
  'Gogo’s favourite', 'Love is a full taxi', 'One more can fit', 'What did the robot say?', 'Eish, Monday', 'My other car is a taxi', 'Hoot if you’re hungry', 'After robot, my love',
  'Late is also a time', 'Jozi made me do it', 'I know a short cut', 'Trust me, I’m an uncle', 'Cloud nine, row three', 'Windows down, worries out', 'Sharp, sharp and sharp', 'Home before the pap is cold',
  'Kasi first class', 'Don’t follow me home', 'Smile, I can see you', 'Pray, then indicate', 'Today, not tomorrow', 'He who hoots last', 'Sit. Pay. Relax.', 'Nobody walks alone',
]
// Unlockable prestige slogans earned at Line Legend or Association Vice-Chair.
export const LEGEND_SLOGANS = [
  'Line legend, no queue', 'King of Bree Street', 'Built at Maseko’s', 'Every rank is home',
  'Jozi’s finest sixteen', 'Sixteen seats of gold', 'Rank elder coming through', 'Chair of the tarmac',
]
export const GEAR = {
  rack: { id: 'rack', name: 'Roof rack', price: 14000, text: 'Traders load stock up top so they take one seat instead of two.' },
  bullbar: { id: 'bullbar', name: 'Heavy bullbar', price: 18000, text: 'Shrugs off tight brushes in traffic: halves scrape mood loss.' },
}
export const PAINT = 600 // rand for a slogan
export const HAPPY = 3 // what a slogan does for the mood they get in with
export const DIRTY = 8 // and what a taxi under a coat of mud takes from it
export const CROWD = 1.12
export const SOUND = [
  { name: 'Two speakers at the door', price: 4000 }, { name: 'A box under the back row', price: 12000 },
  { name: 'A wall of them', price: 25000 }, { name: 'The whole street hears it', price: 45000 },
]
export const COMFORT = [{ name: 'New covers', price: 8000, start: 75 }, { name: 'Foam that gives', price: 17000, start: 80 }, { name: 'A lounge suite', price: 30000, start: 85 }]
// Of the hands that go up: how many want his way, when the board says where that is and when it says something else.
export const READ = { yes: 0.66, no: 0.54 }

// A place as a board has it: 'Victory Park Shopping Centre' is VICTORY PARK to everybody who waits for a taxi there.
const TAIL = /\s+(rank|station|mall|shopping|commuter|community|cent(re|er)|park and ride|informal|settlement|golf|estates?|township|agricultural|holdings|a\. h\.|ext( \d+)?|zone( \d+)?)$/i
export function boardFor(name = '') {
  let s = name.trim()
  while (TAIL.test(s)) s = s.replace(TAIL, '')
  const words = s.toUpperCase().split(' ')
  let out = words[0]
  for (const w of words.slice(1)) { if ((out + ' ' + w).length > 18) break; out += ' ' + w }
  return out
}

export function createDress(part = {}, { changed = () => {} } = {}) {
  const step = (x, list) => (Number.isFinite(x) ? max(0, min(list.length, floor(x))) : 0)
  const validSlogan = (s) => SLOGANS.includes(s) || LEGEND_SLOGANS.includes(s)
  // board: null follows the way. last: where the taxi went last, which is what the board still says.
  Object.assign(part, {
    board: BOARDS.includes(part.board) ? part.board : null, front: FRONTS.includes(part.front) ? part.front : FRONTS[0], slogan: validSlogan(part.slogan) ? part.slogan : null,
    last: typeof part.last === 'string' ? part.last.slice(0, 18) : BOARDS[0], sound: step(part.sound, SOUND), seats: step(part.seats, COMFORT),
    rack: part.rack === true, bullbar: part.bullbar === true,
  })
  const LISTS = { sound: SOUND, seats: COMFORT }
  return {
    get board() { return part.board }, get front() { return part.front }, get slogan() { return part.slogan }, get sound() { return part.sound }, get seats() { return part.seats },
    get rack() { return part.rack }, get bullbar() { return part.bullbar },
    get traderSeats() { return part.rack ? 1 : 2 },
    get scrapeMult() { return part.bullbar ? 0.5 : 1 },
    // null: the board follows the way he drives.
    setBoard(name) { part.board = BOARDS.includes(name) ? name : null; changed() },
    setFront(name) { if (FRONTS.includes(name)) { part.front = name; changed() } },
    paint(slogan, { legend = false } = {}) {
      const ok = SLOGANS.includes(slogan) || (legend && LEGEND_SLOGANS.includes(slogan))
      part.slogan = ok ? slogan : null
      changed()
    },
    fit(what) {
      if (!GEAR[what] || part[what]) return null
      part[what] = true
      changed()
      return GEAR[what]
    },
    // The next step of 'sound' or 'seats', or null when he has it all.
    next: (what) => LISTS[what][part[what]] ?? null,
    build(what) { if (!LISTS[what][part[what]]) return null; part[what]++; changed(); return LISTS[what][part[what] - 1] },
    get crowd() { return min(CROWD, 1 + 0.03 * part.sound) },
    get boom() { return MOOD.music + part.sound },
    start: (dirt = 0) => max(COMFORT[part.seats - 1]?.start ?? 0, MOOD.start + (part.slogan ? HAPPY + (LEGEND_SLOGANS.includes(part.slogan) ? 2 : 0) : 0) - round(DIRTY * max(0, min(1, dirt)))),
    // The way starts: the board has it from now on.
    drive(to) { const b = boardFor(to); if (b && b !== part.last) { part.last = b; changed() } },
    rear: () => part.board ?? part.last,
    reads: (to) => !part.board || part.board === boardFor(to),
  }
}
