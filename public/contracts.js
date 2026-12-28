// Contracts: what a crew asks of somebody at the top (crime.js, rank 5). Three jobs that belong together, one plan, one
// pay at the end. What happens in one is remembered in the next: a car KSS has seen is waited for at the border, and a
// car that comes in bent fetches less. Pure rules; crime.js keeps where he is, contractLife.js drives them.
export const REST = 1800 // seconds of play between two parts
export const AGAIN = 600 // after a part that went wrong, before they let him try once more
export const TRIES = 2 // parts that may go wrong before they find somebody else
export const PAY = [60000, 150000] // the first one, and with every star
export const BENT = { over: 0.3, cut: 0.2 } // damage, and what the buyer takes off for it
export const LATE = 0.1 // off for each part that had to be done twice
export const STARS = 5, EACH = 2 // stars at most; contracts to a star
export const STAR = 0.05 // on that crew's rate for each
export const MOST = 2.5 // and no rate above this, whatever adds up
export const SHARE = { every: 1200, first: 2000 } // of what the crew earns, every twenty minutes of play; doubled by each star
export const CLOSED = 3600 // the other crew does not want to see him for so long after he signs
export const JEALOUS = { stars: 3, from: 18, to: 23, every: 3600 } // the other crew's people come round, once an evening

export const PLANS = {
  syndicate: {
    name: 'A car to order', from: 'Doc', network: 'ghost', other: 'ledger',
    says: 'Somebody over the border wants one car, one colour, one owner. Three nights of work and one pay. Tiny is excited. Tiny is never excited.',
    steps: [
      { id: 'lift', name: 'Lift the car', text: 'It stands at the kerb in {place}. Stand beside it until the door is open, drive it to the yard, and shake whoever follows the tracker.', plan: 'Fetch it, lose the tracker, bring it to the yard. If a unit has a good look at it, they wait for it at the border.' },
      { id: 'swap', name: 'Swap the plates', text: 'The new plates are at {from}. Bring them to the yard. Drive like somebody with nothing in the boot.', plan: 'Fetch the plates and bring them to the yard. The door stays shut while KSS is behind you.' },
      { id: 'border', name: 'Run the border', text: 'Tonight it goes. Take it to {place}, where the truck for the border waits. In one piece: the buyer looks at everything.', plan: 'The long drive. More than 30% damage and the buyer pays a fifth less.' },
    ],
  },
  inkabi: {
    name: 'Two men', from: 'The Bookkeeper', network: 'ledger', other: 'ghost',
    says: 'Two of ours have to be somewhere, and somebody pays a guard car to prevent it. Find it, remove it, and take the two men home. In that order.',
    steps: [
      { id: 'find', name: 'Find the guard car', text: 'It drives its round in {place}. Follow it for a minute without being seen, and we know where it sleeps.', plan: 'Stay 20 to 60 metres behind it. If the driver sees you, he brings company the next time.' },
      { id: 'remove', name: 'Take it off the road', text: 'Same car, same round. Ram it to a standstill. KSS likes that driver.', plan: 'He is heavy and does not stop for a scratch. KSS comes along.' },
      { id: 'home', name: 'Take them home', text: 'The two men wait in {from}. Take them to {place}. They do not like bumps.', plan: 'Fetch them, and drive. More than 30% damage and they tell the boss: a fifth less.' },
    ],
  },
}
// The last job, at five stars, once. What it gives is a paint nobody sells (model.js coat, crime.js finale).
export const FINALES = {
  syndicate: { name: 'The last truck north', coat: 8, pay: 250000, text: 'Everything Ghost Plates owns goes over the line tonight, and you drive in front. The whole of KSS has been told.', heat: 5,
    scene: { id: 'plates-last', set: 'chopshop', title: { title: 'The last truck north', sub: 'Booysens • 05:10' }, cast: { Tiny: 'worker2' }, lines: [
      [null, 'The workshop is empty. Four stands, no car. Somebody has swept.', { shot: 'wide' }],
      ['Doc', 'Thirty years I change the names of cars. Tonight I had to think what mine was.'],
      ['Sbu', 'And?'],
      ['Doc', 'It is still Doc. But there is a tin at the back. I mixed it once, for a car I wanted to keep.', { shot: 'car' }],
      ['Tiny', 'He never kept one. Not one.'],
      ['Doc', 'It has no number and no name. Nobody who sees it can tell KSS what colour it was. Put it on something with wheels, taxi boy.'],
    ] } },
  inkabi: { name: 'Close the book', coat: 9, pay: 250000, text: 'One name is left in the ledger. He sits in a heavy bakkie with KSS behind him. After him the book is shut.', heat: 4,
    scene: { id: 'ledger-last', set: 'tavern', title: { title: 'Close the book', sub: 'Alexandra • 04:40' }, cast: {}, lines: [
      [null, 'A back room, two chairs, one lamp. The book lies shut on the table.', { shot: 'wide' }],
      ['The Bookkeeper', 'Every page is ruled off. I have not seen that since I was a clerk.'],
      ['Sbu', 'So what do you do now?'],
      ['The Bookkeeper', 'I count other things. Birds, my wife says.'],
      ['Two-Hats', 'He counted the birds yesterday. He says one is missing.'],
      ['The Bookkeeper', 'Take this. The red the covers were bound in. There was enough left for one car, and nobody else will ever have it.'],
    ] } },
}

export const starsFor = (done) => Math.min(STARS, Math.floor(Math.max(0, done) / EACH))
export const shareOf = (done) => (done > 0 ? SHARE.first * 2 ** starsFor(done) : 0)
export const payFor = (stars, notes = {}) => {
  const base = PAY[0] + ((PAY[1] - PAY[0]) * Math.min(STARS, stars)) / STARS
  return Math.round((base * (notes.bent ? 1 - BENT.cut : 1) * (1 - LATE * (notes.missed ?? 0))) / 100) * 100
}