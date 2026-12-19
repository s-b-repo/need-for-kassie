// Need for Kassie is rated 18+. It has strong language, drink and drugs, guns, crime, blood on the road
// and two adult venues: a gentlemen's club and a massage parlour, with everything sexual off-screen
// (venues.js). The player says once, at the first start (game.js), that they are 18 or older. That
// answer switches everything on (the user's choice, 2026-12-19):
//   - strong language (the 'kassie-voice-rating' key soundstage.js, banter.js, hustle.js, story.js,
//     satnav.js and venues.js read);
//   - blood marks (bloodfx.js's 'kassie-blood' flag);
//   - the adult venues (venues.js shows them at the strong rating; nightlife wiring also asks adult()).
// The pause menu can still turn the language down; the venues then close with it. Nobody who has not
// confirmed their age gets past the garage door.
//
//   adult(storage)       has this player confirmed they are 18 or older?
//   confirm(storage)     they have: record it and switch everything on
//   content(storage)     { adult, language, blood, venues } as the game should play now
export const AGE = 'kassie-age', LANGUAGE = 'kassie-voice-rating', BLOOD = 'kassie-blood'
export const LABEL = '18+'
export const CONTAINS = ['strong language', 'drink and drugs', 'guns and crime', 'blood', 'adult venues, nothing sexual on screen']

const read = (storage, key) => { try { return storage?.getItem(key) ?? null } catch { return null } }
const write = (storage, key, value) => { try { storage?.setItem(key, value) } catch {} }

export function adult(storage = globalThis.localStorage) {
  return read(storage, AGE) === '18'
}

export function confirm(storage = globalThis.localStorage) {
  write(storage, AGE, '18')
  write(storage, LANGUAGE, 'strong')
  write(storage, BLOOD, 'on')
}

export function content(storage = globalThis.localStorage) {
  const of = adult(storage), language = read(storage, LANGUAGE) ?? 'strong'
  return { adult: of, language, blood: of && read(storage, BLOOD) === 'on', venues: of && language === 'strong' }
}
