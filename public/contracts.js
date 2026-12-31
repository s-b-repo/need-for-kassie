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
export const PREP_SPEEDUP = { cost: 5000, cut: 900 } // pay to shave 15 min off the 30-min REST timer

// Part-0 approach choice: quiet reduces heat and pays 10% less; loud raises heat and pays 25% more.
export const APPROACHES = {
  quiet: { id: 'quiet', name: 'Quiet approach', payMult: 0.9, heatMod: -1, text: 'Lower KSS heat and lighter escorts, ten per cent less pay.' },
  loud: { id: 'loud', name: 'Loud approach', payMult: 1.25, heatMod: 1, text: 'Heavier KSS heat and aggressive escorts, twenty-five per cent more pay.' },
}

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

// 3 rotating 3-part Contract Archetypes per crew (archetype 0 is the original PLANS entry).
export const ARCHETYPES = {
  syndicate: [
    { id: 'order', ...PLANS.syndicate },
    {
      id: 'showroom', name: 'Showroom switch', from: 'Doc', network: 'ghost', other: 'ledger',
      says: 'A Sandton showroom holds a twin to our client’s wrecked coupé. Swap them before Monday’s audit and nobody blinks.',
      steps: [
        { id: 'lift', name: 'Lift the showroom twin', text: 'The twin sits outside the dealer in {place}. Pop the door, bring it to Tiny’s bay, and lose the tracker car.', plan: 'Lift the showroom car and lose the tracker before rolling into the bay.' },
        { id: 'swap', name: 'Clone the logbook & VIN', text: 'The forged logbook waits in {from}. Bring it to the yard cleanly without dragging KSS to the door.', plan: 'Collect the cloned papers and deliver them to Tiny while clean.' },
        { id: 'border', name: 'Deliver the clean switch', text: 'Run the switched coupé across to {place} before the morning handover. No dents on the panels.', plan: 'Long delivery run. Over 30% damage knocks a fifth off the purse.' },
      ],
    },
    {
      id: 'harbour', name: 'Harbour container run', from: 'Doc', network: 'ghost', other: 'ledger',
      says: 'A sealed container leaves City Deep rail siding at dawn. Fill it with one exotic and clean customs stamps.',
      steps: [
        { id: 'lift', name: 'Pull the export car', text: 'It is parked outside a club in {place}. Open it quietly, shake the tracker, and tuck it in the bay.', plan: 'Steal the export target and beat the tracker back to the yard.' },
        { id: 'swap', name: 'Fetch customs seals', text: 'A bent clerk left the container seals in {from}. Fetch them before the shift ends.', plan: 'Pick up the customs seals and bring them back without blue lights.' },
        { id: 'border', name: 'Beat the container lock', text: 'Drive the car straight to the loading crane in {place}. KSS watches the freight gates.', plan: 'High-heat sprint to the container depot. Keep damage under 30%.' },
      ],
    },
  ],
  inkabi: [
    { id: 'two-men', ...PLANS.inkabi },
    {
      id: 'vault', name: 'Vault skim', from: 'The Bookkeeper', network: 'ledger', other: 'ghost',
      says: 'A private counting house moves off-book cash every Thursday. Tail the courier, break the escort, and drop the bags.',
      steps: [
        { id: 'find', name: 'Tail the courier', text: 'The scout sedan leaves {place}. Stay on its tail for a minute so we know the handover street.', plan: 'Keep 20 to 60 metres behind without spooking the courier.' },
        { id: 'remove', name: 'Break the escort car', text: 'Take the escort bakkie off the road before it reaches the drop. KSS responds fast.', plan: 'Ram the heavy escort to a halt and lose the responding units.' },
        { id: 'home', name: 'Run the skim bags', text: 'Collect the two bags in {from} and drop them at the counting room in {place}.', plan: 'Outrun rival hunters and arrive with damage under 30%.' },
      ],
    },
    {
      id: 'blackout-extract', name: 'Blackout safehouse extraction', from: 'The Bookkeeper', network: 'ledger', other: 'ghost',
      says: 'When the grid drops, our witness moves. Mark the watch car, clear the street, and get him across town.',
      steps: [
        { id: 'find', name: 'Mark the watch car', text: 'An unmarked watch car circles {place}. Shadow it for a minute to log its blind spot.', plan: 'Shadow the watch car cleanly without blowing cover.' },
        { id: 'remove', name: 'Clear the street block', text: 'Put the watch car out of commission before the blackout window closes.', plan: 'Disable the watch car and shake off KSS pursuit.' },
        { id: 'home', name: 'Extract the guest', text: 'Pick up our guest in {from} and drive him straight to the safehouse in {place}.', plan: 'Escort him through hostile cars with under 30% damage.' },
      ],
    },
  ],
}
export function planFor(path, done = 0) {
  const list = ARCHETYPES[path]
  if (!list?.length) return PLANS[path] ?? null
  const idx = ((Math.floor(Math.max(0, done || 0)) % list.length) + list.length) % list.length
  return list[idx]
}

// Parallel 3-Part KSS Task Force Ndlovu Operation unlocked at Blue-Side Rank 4–5.
export const NDLOVU_OP = {
  id: 'ndlovu-op',
  name: 'Task Force Ndlovu Operation',
  from: 'Colonel Dlamini',
  minRank: 4,
  pay: 180000,
  reward: { id: 'kss-liaison', name: 'KSS Task Force Interceptor Livery', coat: 8 },
  says: 'Colonel Dlamini and Captain Mokoena need a clean driver for a three-part joint operation against the copper syndicate.',
  steps: [
    { id: 'recon', name: 'Recon the staging yard', text: 'Shadow the syndicate scout car out of {place} for a minute so Ndlovu can log the warehouse.', plan: 'Tail the scout car cleanly from 20 to 60 metres without alerting them.' },
    { id: 'interdict', name: 'Interdict the convoy', text: 'Intercept the lead copper bakkie before it reaches the highway. Put it off the road.', plan: 'Ram the heavily loaded convoy lead to a halt.' },
    { id: 'raid', name: 'Raid the warehouse', text: 'Lead Captain Mokoena’s Kestrels to the syndicate warehouse in {place} before they torch the ledgers.', plan: 'High-speed blitz to the warehouse gate against hostile blockers.' },
  ],
}

export function createNdlovuOp(saved = null) {
  const s = saved && typeof saved === 'object' ? { ...saved } : {}
  let active = !!s.active, step = Number.isInteger(s.step) ? Math.max(0, Math.min(2, s.step)) : 0
  let approach = APPROACHES[s.approach] ? s.approach : 'quiet'
  let done = Number.isInteger(s.done) && s.done > 0 ? s.done : 0
  let until = Number.isFinite(s.until) && s.until > 0 ? s.until : 0
  return {
    get active() { return active },
    get step() { return step },
    get approach() { return approach },
    get done() { return done },
    get until() { return until },
    get currentStep() { return active ? NDLOVU_OP.steps[step] : null },
    canStart(blueRank) { return !active && (blueRank ?? 0) >= NDLOVU_OP.minRank },
    start(blueRank, app = 'quiet', played = 0) {
      if (!this.canStart(blueRank)) return false
      active = true; step = 0; approach = APPROACHES[app] ? app : 'quiet'; until = played
      return true
    },
    speedUp(played = 0, cut = PREP_SPEEDUP.cut) {
      if (!active) return 0
      until = speedUpWait(until, played, cut)
      return Math.max(0, until - played)
    },
    completeStep(played = 0) {
      if (!active || played < until) return null
      if (step < NDLOVU_OP.steps.length - 1) {
        step++
        until = played + REST
        return { finished: false, step, until }
      }
      active = false; step = 0; done++
      const mult = APPROACHES[approach]?.payMult ?? 1
      const pay = Math.round((NDLOVU_OP.pay * mult) / 100) * 100
      return { finished: true, pay, done, reward: NDLOVU_OP.reward }
    },
    failStep(played = 0) {
      if (!active) return false
      until = played + AGAIN
      return true
    },
    snapshot() { return { active, step, approach, done, until } },
  }
}

export const speedUpWait = (until, played, cut = PREP_SPEEDUP.cut) => Math.max(played, until - Math.max(0, cut))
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
  const appMult = notes?.approach && APPROACHES[notes.approach] ? APPROACHES[notes.approach].payMult : 1
  return Math.round((base * appMult * (notes.bent ? 1 - BENT.cut : 1) * (1 - LATE * (notes.missed ?? 0))) / 100) * 100
}