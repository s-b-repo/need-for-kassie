// Kasi taal: the street's own words on the screen. The lines the game says are written in plain English;
// taal() turns the ones the kasi has a better line for into tsotsitaal. Numbers, names and keys to press
// always survive. GLOSSARY explains every word used here (the Kasi taal page of the pause menu).
//
//   import { taal, GLOSSARY, readTaal, saveTaal, LEVELS } from './taal.js'
//   taal('Pulled over by KSS. Fined R750.', { level: 'full' })   -> 'Bakubambile! ...'
//   level: 'off' plain English, 'some' the reactions only, 'full' (default) instructions as well
export const LEVELS = ['off', 'some', 'full']
export const LEVEL_NAMES = { off: 'Off', some: 'A bit', full: 'Full kasi' }
const KEY = 'kassie-taal'
export function readTaal(storage = globalThis.localStorage) {
  try { const v = storage?.getItem(KEY); return LEVELS.includes(v) ? v : 'full' } catch { return 'full' }
}
export function saveTaal(level, storage = globalThis.localStorage) {
  if (!LEVELS.includes(level)) return
  try { storage?.setItem(KEY, level) } catch {}
}

export const GLOSSARY = [
  ['Heita / hola', 'Hello'], ['Sharp / shap', 'Fine, goodbye, thanks, all right'], ['Moja', 'Good, great'], ['Ntwana', 'Youngster, my boy'], ['Mfethu', 'My brother'],
  ['Majita', 'The guys'], ['Bra', 'Brother, a respectful title'], ['Skhokho', 'A boss, someone who is very good at it'], ['Outie', 'A guy'], ['Topi / timer', 'Old man, father'],
  ['Amagata', 'The police'], ['Zaka / nyuku', 'Money'], ['Klipa', 'R100'], ['Stena', 'R1 000'], ['Mota', 'Car'], ['Skorokoro', 'An old wreck of a car'], ['Gusheshe', 'A box-shaped car for spinning'],
  ['Dladla', 'Home, your place'], ['Spana', 'Work'], ['Phanda', 'To hustle'], ['Vaya', 'Go, drive'], ['Zwakala', 'Come here'], ['Baleka', 'Run away'], ['Phola', 'Relax, cool down'], ['Ringa', 'Talk'],
  ['Phuza', 'Drink'], ['Dronk', 'Drunk'], ['Babalaas', 'A hangover'], ['Ntsangu / zol', 'Dagga, a joint'], ['Umqombothi', 'Home-brewed sorghum beer'], ['Tokoloshe', 'A small, naughty spirit of folklore'],
  ['Haibo / yoh', 'What?! Wow'], ['Eish', 'Oh no, oh well'], ['Voetsek', 'Get lost'], ['Aowa', 'No'], ['Kasi', 'The township'], ['Robot', 'Traffic light'], ['Lekker', 'Nice'],
]

// [what the game says, what the kasi says, 'full' when only the full setting changes it]. A list picks one.
const LINES = [
  [/^Not enough cash.*$/, ['Ayikho zaka, mfethu', 'Your pockets are dry, ntwana', 'Zaka ziphelile. Phanda first']],
  [/^No cash on you$/, 'Ayikho zaka. Not even a klipa'],
  [/^Need (R[\d  ]+) for (.+)$/, 'You are short, ntwana: $1 for $2', 'full'],
  [/^Pulled over by (.+?)\. /, 'Bakubambile! $1 got you. '],
  [/^Wrecked\. Recovery is on the way\.$/, 'Yoh, the mota is finished! The tow truck is on its way'],
  [/^The engine has died$/, 'Haibo! The engine has died. It is a skorokoro now'],
  [/^Engine flooded\. Towed back to the street\.$/, 'Eish, you drowned the mota. Towed back to the street'],
  [/^Car washed · gleaming$/, 'The mota is shining, skhokho!'],
  [/^Hard landing$/, ['Yoh, my back!', 'Eish! Hard landing']],
  [/^Landed$/, ['Sharp landing', 'Moja, all four wheels']],
  [/^Clean stop  /, 'Moja, clean stop  '],
  [/^Route complete$/, 'Shap, route done. Phola a bit'],
  [/^Arrived  ·  /, 'We are here, majita  ·  '],
  [/^Back on the street$/, 'Back in the kasi. Vaya!'],
  [/^Back in Gauteng$/, 'Welcome back to Gauteng, mfethu'],
  [/^Finish the job first$/, 'Aowa, finish the spana first'],
  [/^Busy with another job\. That one is gone$/, 'You are still on another spana. That one is gone'],
  [/^Too late\. That work is gone$/, 'Too late, ntwana. Somebody took that spana'],
  [/^You lost the shot$/, 'Eish, you lost the shot'],
  [/^You knocked someone down$/, 'Haibo! You knocked someone down'],
  [/^You got away from a carjacking$/, 'You got away, skhokho! Those tsotsis wanted your mota'],
  [/^You drove off from a speed trap\. (.+) is coming$/, 'Baleka! You ran from a speed trap and $1 is coming'],
  [/^Speed camera ahead$/, 'Phola, ntwana. Speed camera ahead', 'full'],
  [/^Speed camera: /, 'Smile, skhokho! Speed camera: '],
  [/^Speeding fine /, 'There goes your zaka: speeding fine '],
  [/^Speed trap: (.+) Pull over within 350 m$/, 'Amagata have you: $1 Pull over within 350 m', 'full'],
  [/^New plates on\. They are looking for another car$/, 'New plates on. Amagata are looking for some other mota'],
  [/^The officer wrote down the wrong number plate\./, 'Yoh! The officer wrote down the wrong number plate.'],
  [/^The officer pockets /, 'Shap, the officer pockets '],
  [/^Undercover! That was a sting\. Drive!$/, 'Undercover! It was a trap. Baleka!'],
  [/^Outran a roaming street racer/, 'Dust! That outie thought he could race you'],
  [/^Street duel passed/, 'Dust!'],
  [/^Mellow wears off$/, 'The ntsangu is wearing off. Phola'],
  [/^Tripping wears off$/, 'The buildings are buildings again. Eish'],
  [/^Drunk wears off$/, 'Babalaas is coming'],
  [/^Back down to earth$/, 'Sharp, back down to earth'],
  [/^You have none$/, 'Aowa, you have none'],
  [/^Nobody behind you to stop$/, 'Who are you running from, ntwana? Nobody is there'],
  [/^The tank is full$/, 'The tank is full, skhokho'],
  [/^Nothing is broken$/, 'Nothing is broken. The mota is moja'],
  [/^Not while they can see you$/, 'Haibo, not while they can see you!'],
  [/^Load-shedding (.+?) · robots & streetlights out/, 'Eish! Load-shedding $1 · robots & streetlights out'],
  [/^No power: the robots are out$/, 'Eish, no power: the robots are out'],
  [/^Power restored · grid back online$/, 'The lights are back! Quick, put the kettle on'],
  [/^Road rage! /, 'Haibo, this outie is hot! '],
  [/^HOOT! (\d+) cars? moved aside$/, 'Voetsek! $1 moved out of your way'],
  [/^Walked off|^You walked off the floor$/, 'You ran from the dance floor, ntwana'],
  [/^Docket: /, 'Amagata are writing. Docket: '],
  [/^Offline: just you on the streets$/, 'Offline. Just you and the kasi'],
  [/^Searched: nothing found$/, 'They searched and found nothing. Moja'],
  [/^Hold W to launch   •   Hold Shift for boost$/, 'Hold W and vaya!   •   Shift for boost', 'full'],
  [/^Boxed in! A car has cut across your nose\. Drive, now$/, 'They boxed you in! Vaya, vaya, VAYA!', 'full'],
  [/^Someone tried the passenger window\./, 'Haibo! Someone tried the passenger window.'],
  [/^Controller connected$/, 'Sharp, controller connected'],
  [/^Patching up at the garage$/, 'Phola, the mota is with the panel beater'],
]

export function taal(text, { level = readTaal(), random = Math.random } = {}) {
  if (level === 'off' || typeof text !== 'string') return text
  for (const [from, to, need] of LINES) {
    if (need === 'full' && level !== 'full') continue
    if (!from.test(text)) continue
    return text.replace(from, Array.isArray(to) ? to[Math.min(to.length - 1, Math.floor(random() * to.length))] : to)
  }
  return text
}

// A street name for another driver online, always the same for the same player id. Nothing about the person
// is sent for it: every game works it out from the id, which is new each time somebody goes online.
const FIRST = ['Skhokho', 'Bra', 'Mshefane', 'Ntwana', 'Topi', 'Malume', 'Gusheshe', 'Skorokoro', 'Mjita', 'Dladla', 'Laaitie', 'Sharpman', 'Spinza', 'Timer', 'Magriza', 'Tsotsi']
const LAST = ['Vaya', 'Zwakala', 'Kota', 'Magwinya', 'Atchar', 'Zaka', 'Phanda', 'Smiley', 'Stena', 'Klipa', 'Mogodu', 'Achaar', 'Bunny', 'Robot', 'Taxi', 'Hadeda']
export function streetName(id) {
  let h = 2166136261
  for (const c of String(id)) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0
  // Stir it well: ids that differ little must not share a name.
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  return FIRST[h & 15] + ' ' + LAST[(h >>> 4) & 15] + ' ' + (10 + ((h >>> 8) % 90))
}
