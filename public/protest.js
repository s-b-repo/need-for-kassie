// What the protest crowd (unrest.js) shouts: chants while it holds the road, shouts at a car that
// pushes in, and cries when someone is hit. Shown as speech bubbles over the crowd; the sound stage
// plays recorded crowd voices for the same moments when it has them (cues protest-chant,
// protest-yell, protest-hit).
//
// The grievances are generic ones (water, power, work, housing, roads, "the councillor"). No real
// party, politician, union or organisation is named. Lines were written by Claude in the same
// language mix as the street voice lines and have not been checked by a native speaker.

export const CHANTS = [
  { text: 'Amandla!', meaning: 'Power!', lang: 'isiZulu', reply: 'Awethu!' },
  { text: 'Siyafuna amanzi!', meaning: 'We want water!', lang: 'isiZulu' },
  { text: 'Re batla motlakase!', meaning: 'We want electricity!', lang: 'Sesotho' },
  { text: 'Ons soek werk!', meaning: 'We want work!', lang: 'Afrikaans' },
  { text: 'Fix our roads!', lang: 'English' },
  { text: 'No lights, no peace!', lang: 'English' },
  { text: 'Phansi nge-councillor, phansi!', meaning: 'Down with the councillor!', lang: 'isiZulu' },
  { text: 'Sifuna izindlu!', meaning: 'We want houses!', lang: 'isiZulu' },
  { text: 'Asikhathali!', meaning: 'We are not tired!', lang: 'isiZulu' },
  { text: 'Load-shedding, voetsek!', meaning: 'Load-shedding, get lost!', lang: 'SA English' },
  { text: 'Twenty years and still no toilets!', lang: 'English' },
  { text: 'Ke nako!', meaning: 'It is time!', lang: 'Sesotho' },
  { text: 'Viva the people, viva!', lang: 'English' },
  { text: 'Promises, promises!', lang: 'English' },
  { text: 'Re kgathetse!', meaning: 'We are fed up!', lang: 'Sesotho' },
  { text: 'Hayi, sikhathele!', meaning: 'No, we are tired of this!', lang: 'isiZulu' },
]

// At a car that drives at the crowd or through it.
export const SHOUTS = [
  { text: 'Hey! Uyaphi wena?!', meaning: 'Hey! Where do you think you are going?!', lang: 'isiZulu' },
  { text: 'Mbambe! Mbambe!', meaning: 'Grab him! Grab him!', lang: 'isiZulu' },
  { text: 'Is jy mal?!', meaning: 'Are you mad?!', lang: 'Afrikaans' },
  { text: 'O a hlanya!', meaning: 'You are crazy!', lang: 'Sesotho' },
  { text: 'Suka lapha, sbhanxa!', meaning: 'Get out of here, idiot!', lang: 'isiZulu' },
  { text: 'Voetsek, wena!', meaning: 'Get lost, you!', lang: 'SA English' },
  { text: 'Hamba! Hamba!', meaning: 'Go away! Go away!', lang: 'isiZulu' },
  { text: 'Get out of the car!', lang: 'English' },
  { text: 'Shaya imoto!', meaning: 'Smash the car!', lang: 'isiZulu' },
  { text: 'Jou idioot!', meaning: 'You idiot!', lang: 'Afrikaans' },
  { text: 'Bheka phambili!', meaning: 'Look where you are going!', lang: 'isiZulu' },
  { text: 'The road is closed, can you not see?!', lang: 'English' },
]

// When someone in the crowd has been knocked down.
export const HIT = [
  { text: 'Uyasibulala!', meaning: 'You are killing us!', lang: 'isiZulu' },
  { text: 'Jou moordenaar!', meaning: 'You murderer!', lang: 'Afrikaans' },
  { text: 'Bizani i-ambulensi!', meaning: 'Call an ambulance!', lang: 'isiZulu' },
  { text: 'That car hit someone!', lang: 'English' },
  { text: 'Mo thuse! Mo thuse!', meaning: 'Help them! Help them!', lang: 'Sesotho' },
  { text: 'Bambani le moto!', meaning: 'Stop that car!', lang: 'isiZulu' },
  { text: 'Nee, nee, nee!', meaning: 'No, no, no!', lang: 'Afrikaans' },
  { text: 'Yoh! Yoh! Yoh!', lang: 'SA English' },
  { text: 'Stop that car!', lang: 'English' },
  { text: 'Get the number plate!', lang: 'English' },
]

// Context-matched chants by grievance cause (fictional/generic only — no real parties or politicians).
export const CAUSES = ['service', 'power', 'petrol']
export const CAUSE_CHANTS = {
  service: CHANTS,
  power: [
    { text: 'Re batla motlakase!', meaning: 'We want electricity!', lang: 'Sesotho' },
    { text: 'No lights, no peace!', lang: 'English' },
    { text: 'Load-shedding, voetsek!', meaning: 'Load-shedding, get lost!', lang: 'SA English' },
    { text: 'Switch the lights back on!', lang: 'English' },
    { text: 'Stage six is killing our business!', lang: 'English' },
    { text: 'Fix the substation now!', lang: 'English' },
    { text: 'Sifuna ugesi!', meaning: 'We want power!', lang: 'isiZulu' },
    { text: 'Amandla!', meaning: 'Power!', lang: 'isiZulu', reply: 'Awethu!' },
  ],
  petrol: [
    { text: 'Petrol is too high!', lang: 'English' },
    { text: 'Drop the fuel price!', lang: 'English' },
    { text: 'Taxi fares are going up again!', lang: 'English' },
    { text: 'Siyahlupheka nge-petrol!', meaning: 'We are suffering from the petrol price!', lang: 'isiZulu' },
    { text: 'Die petrol is te duur!', meaning: 'The petrol is too expensive!', lang: 'Afrikaans' },
    { text: 'How do we get to work?!', lang: 'English' },
    { text: 'Amandla!', meaning: 'Power!', lang: 'isiZulu', reply: 'Awethu!' },
  ],
}

// When the player gives a Solidarity Hoot near a peaceful barricade.
export const CHEERS = [
  { text: 'Sharp, my brother! Open the way!', lang: 'SA English' },
  { text: 'Sho! One of us! Let them through!', lang: 'SA English' },
  { text: 'Amandla! Make a gap!', meaning: 'Power! Make a gap!', lang: 'isiZulu' },
  { text: 'Yebo! Respect, driver!', meaning: 'Yes! Respect, driver!', lang: 'isiZulu' },
]

// Preferred placard atlas cell indices (0..7 in unrest.js) per cause.
export const CAUSE_PLACARDS = {
  service: [0, 1, 2, 3, 5, 6],
  power: [4, 7, 3, 4, 7, 0],
  petrol: [3, 2, 0, 3, 5, 2],
}

// The next line for one member of the crowd. mood: 'chant' | 'shout' | 'hit' | 'cheer'. last: the line shown
// just before, so a call gets its answer ("Amandla!" is answered "Awethu!"). cause: optional 'service' | 'power' | 'petrol'.
export function line(mood, random = Math.random, last = null, cause = null) {
  if (mood === 'cheer') return CHEERS[Math.floor(random() * CHEERS.length) % CHEERS.length]
  if (mood === 'chant' && last?.reply && random() < 0.85) return { text: last.reply, lang: last.lang, answer: true }
  const chants = cause && CAUSE_CHANTS[cause] ? CAUSE_CHANTS[cause] : CHANTS
  const list = mood === 'hit' ? HIT : mood === 'shout' ? SHOUTS : chants
  return list[Math.floor(random() * list.length) % list.length]
}
