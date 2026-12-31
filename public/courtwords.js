// What is said round an arrest: the officer in the cell, the clerk's texts, and the hearing on the story's own court set
// (saga.js court-hearing, cutscene.js). Lines that fit any case keep their recorded voice; the rest is text only.
import { sceneOf } from './saga.js'

const { max, min, floor } = Math
export const pick = (list, random = Math.random) => list[min(list.length - 1, floor(random() * list.length))]

// {n}: the officer    {p}: the suburb
export const CELL = [
  'You drive like somebody is paying you by the corner. Who is paying you?',
  'Shoelaces, belt, phone. The phone keeps ringing, by the way. Your aunt.',
  'I had tickets for the derby tonight. I listened to it on this radio, behind you.',
  'Do you know what a set of tyres costs the KSS? Neither do I. They stopped telling me.',
  'Sit. The tea is from this morning. So is the tea bag.',
  'You waved at a camera in {p}. We are having it framed.',
  'My captain wants to know how you took that last corner. Off the record.',
  'I will write it down slowly, so you have time to be sorry.',
  'The man in the next cell says he taught you to drive. He is not proud.',
  'You could have stopped in {p}. It was a nice evening until {p}.',
  'Four pages. My hand hurts. You did that to my hand.',
  'We called your aunt. She asked if you had eaten. Then she asked what it costs.',
]
export const CELL_RAID = 'We came at five so that you would be home. It is the only polite thing I do all week.'
export const CELL_FLED = 'You put it in the garage and went to bed. We have your address, my friend. It is on the licence.'
export const CELL_WARRANT = 'Nine o’clock, courtroom four. The magistrate asked for you by name. Twice.'
export const cellLine = (b, random) => (b.raid ? CELL_RAID : b.fled ? CELL_FLED : b.warrant ? CELL_WARRANT : pick(CELL, random)).replaceAll('{p}', b.place || 'town')

export const EVENING = [
  'Tomorrow at nine, {court}. Doors open at half past seven. Wash the car. He looks out of the window.',
  'A reminder: nine o’clock tomorrow, {court}. Come sober and come early, he counts both.',
  'You are on the roll for nine tomorrow, {court}. Wear the shirt with the collar.',
]
export const MORNING = [
  'This morning, nine o’clock, {court}. The doors open at half past seven.',
  'Today is the day. {court}, nine o’clock. Parking is terrible, so stop at the board.',
]
export const MISSED = 'The magistrate waited half an hour, which he does not do. There is a warrant out now. Come to {court} by yourself and he will still hear you.'

const STATE = [
  [7, 'Your worship, the accused was asked to stop by half the KSS and a helicopter. He took it as a suggestion.'],
  [5, 'Your worship, {n} stars. The State has run out of cones to mark it out with.'],
  [0, 'Your worship, the accused was asked to stop, more than once. He stopped when there was no road left.'],
]
const ALONE = [['Magistrate Mthembu', 'I see an empty chair next to you, Mr Maseko.'], ['Sbu', 'The chair is cheaper than the man, your worship.']]
const SEABI = ['He works, your worship. He has an aunt. And he did stop.', 'My client has written a letter to every tyre he damaged, your worship.', 'The defence would like to point out that the car is very clean, your worship.']
const PLEA = {
  guilty: ['Sbu', 'It was me, your worship. I am sorry. I will drive like my aunt is on the back seat.'],
  silent: ['Sbu', 'I have nothing to add, your worship.'],
  not: ['Sbu', 'It was a car like mine, your worship. There are many cars like mine.'],
}
const VERDICT = {
  dismissed: ['The State has four pages and no witness who will say it twice. Dismissed. And I am striking part of the docket, before somebody else trips over it.', 'I have read it twice and I still do not know what he hit. Case dismissed, Mr Maseko. Walk to the car. Do not run.'],
  fine: ['A fine, Mr Maseko, and what the arrest put on your docket stays there. Pay the clerk on the way out. She does not take cards.', 'You were wrong and you know it. A fine. The clerk is through that door and she is not in a good mood either.'],
  service: ['Money teaches you nothing, I see that. Three deliveries for people who cannot drive themselves. When they are done, a good part of this docket goes in the bin.', 'You like to drive? Good. There are old people in this city waiting for a parcel. Three of them, Mr Maseko. By the speed limit.'],
  suspended: ['Suspended for ten days. The next time they bring you in, everything costs double. I will know. I read everything.', 'I am tired, Mr Maseko, and you are why. The sentence hangs over you for ten days. Do not make it fall.'],
}
export const CARD_LINES = {
  hero_letters: ['Mr Seabi', 'Three neighbours signed letters, your worship. He stopped a hijacking on their corner last week.'],
  mokoena_word: ['Magistrate Mthembu', 'I received a quiet note from Marshalltown before nine. Captain Mokoena says you are useful to them.'],
  missing_evidence: ['Sbu', 'Your worship, half the boxes on their own case board are empty. Where is the evidence?'],
  bent_prosecutor: ['Prosecutor Mahlangu', 'Ahem. The State seems to have misplaced pages two through six of the docket, your worship.'],
  immunity: ['Magistrate Mthembu', 'My clerk has just handed me a call from a Minister’s office. The State withdraws every count.'],
}
export function hearingScene({ stars, lawyer, plea, verdict, court, room = 4, rating = 'strong', random = Math.random, cards = [], immunity = false }) {
  const sc = sceneOf('court-hearing', { rating })
  if (!sc) return null
  const [rise, seated] = sc.lines
  const extra = []
  if (immunity) extra.push(CARD_LINES.immunity)
  else for (const id of cards) if (CARD_LINES[id]) extra.push(CARD_LINES[id])
  return { ...sc, id: 'free-roll', title: { title: court, sub: 'Courtroom ' + room + ' • 09:00' }, cast: { 'Auntie Palesa': 'gallery1' }, lines: [
    rise, seated,
    ['Prosecutor Mahlangu', STATE.find(([from]) => stars >= from)[1].replace('{n}', max(1, stars))],
    ...(lawyer ? [['Mr Seabi', pick(SEABI, random)]] : ALONE),
    ...extra,
    PLEA[plea] ?? PLEA.silent,
    ['Magistrate Mthembu', pick(VERDICT[verdict], random)],
  ] }
}

// Parcels for the community, each with real driving rules (court.js PARCEL_RULES).
export const PARCELS = [
  { id: 'blankets', name: 'Blankets for the clinic', text: 'Twelve blankets, folded by somebody who was in the army. The clinic in {place} closes its door on time.' },
  { id: 'books', name: 'Library boxes', text: 'Forty school books for {place}. Six of them are overdue since before you were born. Brake smoothly.' },
  { id: 'soup', name: 'Soup for the old-age home', text: 'Two big pots, tied down with a seat belt. {place} eats at a fixed time. Do not spill it.' },
  { id: 'wheelchair', name: 'Wheelchair, repaired', text: 'Gogo Dlamini in {place} has been sitting in her kitchen for a week. Bring her the wheels without a knock.' },
  { id: 'shoes', name: 'School shoes', text: 'Thirty pairs, all black, all left where the bakkie broke down. {place} has assembly. Keep it under 65 km/h.' },
  { id: 'medicine', name: 'Medicine round', text: 'A cool box for {place}. Strict timer — it has a name on every packet, and none of them is yours.' },
]
