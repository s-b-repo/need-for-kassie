// The game's sense of humour, in one place: stunt captions, loading and pause tips, the end-of-run front page of
// "The Daily Gogga", Radio Gogga's talk between songs, and the street honours. Pure text from state; nothing
// here draws, plays or saves.
//
//   caption(kind, { rng, rating, detail })   a short shout for the HUD ('SHAVED', 'INSURANCE HAS LEFT THE CHAT')
//   tip(rng)                                 one loading or pause tip
//   tierOf(total)                            { title, at, next } for a banked hustle (hustle.js)
//   frontPage(stats, { rng, car, place })    { paper, motto, price, date, headline, sub, stories[], quote, ad,
//                                              photo } where photo is a caption for the picture slot
//   segment(state, { rng, played })          Radio Gogga between two songs: { kind, id, lines[] }. state: { car,
//                                              road, place, kmh, stars, night, rain, dark (robots out) }
//   HONOURS                                  [{ id, title, text, test(stats, lifetime) }]: hustle.js unlocks them
//
// Ratings work as the voice lines do ('clean' | 'mild' | 'strong', default 'strong'): a variant rated above the
// player's setting is never picked.
//
// House rules for the jokes (agreed across the project): punch up and sideways, never down. The targets are
// the player, KSS, the invented minister and his convoy, potholes, load-shedding, queues, insurance and the
// laws of physics. Every business, station, paper and person is invented; real roads and suburbs are fine.
// Nobody hurt is ever the joke: knocking someone down is not points and gets no gag. People at the robots
// are treated with respect. No slurs.

const RATING = { clean: 0, mild: 1, strong: 2 }
const pick = (list, rng = Math.random) => list[Math.min(list.length - 1, Math.floor(rng() * list.length))]
const allowed = (rating = 'strong') => (v) => RATING[v[1] ?? 'clean'] <= (RATING[rating] ?? 2)

// [text, rating]. Rating defaults to clean.
export const CAPTIONS = {
  'close-pass': [['YOH, NTWANA! TOO CLOSE'], ['HE SAID VOETSEK. YOU DIDN’T HEAR'], ['SHAVED'], ['CLOSE ENOUGH TO SWAP NUMBERS'], ['PAINT: STILL ATTACHED'], ['THAT WAS A HAIRCUT'], ['CLOSER THAN FAMILY AT A FUNERAL BUFFET'], ['HE FELT THAT IN HIS EXCESS'], ['HAIBO!'], ['WHISKER']],
  thread: [['SKHOKHO THROUGH THE GAP'], ['VAYA, VAYA, VAYA!'], ['THREADED THE NEEDLE'], ['GAP? WHAT GAP?'], ['MILLIMETRE MERCHANT'], ['YOH. YOH. YOH.'], ['THROUGH THE EYE OF THE TAXI'], ['SQUEEZED IN LIKE A 16-SEATER']],
  slingshot: [['SLINGSHOT!'], ['THANKS FOR THE LIFT'], ['FREE AIR, NO E-TOLL'], ['TUCKED IN, POPPED OUT'], ['CATAPULT, KASI STYLE']],
  overtake: [['SALA KAHLE!'], ['AFTER YOU. NO, AFTER ME'], ['MIRROR, SIGNAL, GONE'], ['SEE YOU AT THE NEXT ROBOT'], ['WAVE GOODBYE']],
  scrape: [['SWAPPING PAINT'], ['SIDE HUSTLE'], ['SPARKS ARE A FEATURE'], ["PANEL BEATER'S BONUS"]],
  drift: [['SPIN IT LIKE A GUSHESHE'], ['MAJITA, WATCH THIS'], ['SIDEWAYS IS A DIRECTION'], ['PROPER SPINNING, BRA'], ['TYRES: CRYING'], ['PARALLEL PARKING, BUT ANGRY'], ['SPINNING LIKE A PRESS STATEMENT'], ['SMOKE SHOW, NO TICKET']],
  air: [['PHEZULU! UP, UP!'], ['AIRTIME (NOT THE PREPAID KIND)'], ['CLEARED FOR TAKEOFF'], ['GRAVITY IS ON LEAVE'], ['PLEASE RETURN YOUR SEAT TO UPRIGHT'], ['THAT POTHOLE WAS A RAMP']],
  'big-air': [['BIG AIR: THE AIRLINE IS HIRING'], ['LANDING GEAR: OPTIONAL'], ['NEEDS A PILOT LICENCE FOR THAT'], ['HOUSTON, WE HAVE A KASI']],
  oncoming: [['WRONG SIDE, RIGHT ATTITUDE'], ['DRIVING LIKE A TOURIST'], ['PLAYING CHICKEN WITH A TAXI'], ["THEY'LL MOVE"]],
  speed: [['VAYA MFETHU!'], ['YOUR GOGO SAID SLOW DOWN'], ['SPEED LIMIT? NEVER MET HER'], ['FASTER THAN THE LICENCE QUEUE (NOT HARD)'], ['BREAKING THE SOUND BARRIER AND THE LAW'], ['WARP SPEED, KASI EDITION']],
  'red-light': [['AMAGATA SAW THAT, NTWANA'], ['ROBOT WAS A SUGGESTION'], ['ORANGE MEANS FASTER'], ['IT WAS GREEN IN YOUR HEART'], ['RED IS JUST A COLOUR']],
  'camera-flash': [['SMILE! THAT\'S A FINE'], ['SAY CHEESE, PAY CASH'], ['NEW PROFILE PIC'], ['THE CAMERA LOVES YOU (FINANCIALLY)']],
  escaped: [['BALEKA! AND HE BALEKA’D'], ['AMAGATA ARE STILL AT THE KOTA SHOP'], ['GONE. LIKE THE COPPER CABLES.'], ['KSS WILL CALL YOU BACK'], ['VANISHED LIKE A TENDER PAYMENT'], ['SEE YOU NEVER, KSS'], ['LOST THEM. EASY. (IT WAS NOT EASY.)']],
  'rammed-unit': [['TAXPAYER-FUNDED BUMPER CARS'], ['KSS PANEL DAMAGE: YOUR FAULT'], ['THAT VAN HAD IT COMING']],
  'rammed-block': [['ROADBLOCK? ROAD SUGGESTION'], ['SORRY, WE\'RE OPEN'], ['CHECKPOINT: CHECKED']],
  'vip-obstructed': [['MINISTERIAL PRIVILEGE: DENIED'], ['THE MINISTER WILL BE LATE FOR LUNCH'], ['BLOCKED THE BLUE LIGHTS']],
  'vip-rammed': [['NOW THAT\'S ACCOUNTABILITY'], ['SHOVED A MINISTER (NOT A METAPHOR)'], ['FIRST TIME HE\'S BEEN HELD TO ANYTHING']],
  pothole: [['EISH, THE RIM!'], ['THE ROAD ATE A WHEEL'], ['POTHOLE 1, SUSPENSION 0'], ['FOUND THE SHORTCUT TO AUSTRALIA'], ['THAT ONE HAD ITS OWN ECOSYSTEM'], ['MUNICIPALITY SAYS IT\'S A FEATURE']],
  wreck: [['THE MOTA IS A SKOROKORO NOW'], ['INSURANCE HAS LEFT THE CHAT'], ['COMBO? IN THIS ECONOMY?'], ['EISH.'], ["THAT'S GOING ON THE GROUP CHAT"], ['KAK.', 'mild'], ['AG, FOK.', 'strong'], ['SJOE, YOUR NO-CLAIM BONUS']],
  busted: [['BAKUBAMBILE, MFETHU'], ['HUSTLE CONFISCATED'], ['THE KSS SAY THANK YOU FOR YOUR CONTRIBUTION'], ['SHOULD HAVE PAID THE COOLDRINK']],
  takedown: [['SHARP! ONE LESS'], ['TAKEDOWN'], ['UNIT RETIRED EARLY'], ['KSS FLEET: ONE FEWER'], ['TOWING FEE: NOT YOURS'], ['THAT ONE IS GOING ON THE TENDER'], ['PARKED. PERMANENTLY.']],
  'takedown-big': [['BIG RHINO, BIGGER BILL'], ['ARMY SURPLUS, NOW'], ['THEY WILL NEED A BIGGER TOW TRUCK'], ['DEFENCE BUDGET: DENTED']],
  'zone-start': [['ZONE: GO!'], ['SHOW THEM'], ['CAMERAS ROLLING (NOT THE AARTO KIND)']],
  'zone-0': [['NO STARS. THE ROAD WON.'], ['MAYBE TAKE A TAXI'], ['EISH. AGAIN?']],
  'zone-1': [['ONE STAR: IT COUNTS'], ['PARTICIPATION TROPHY']],
  'zone-2': [['TWO STARS: SHARP'], ['NOW WE ARE TALKING']],
  'zone-3': [['THREE STARS: LEGENDARY'], ['FRAME THAT ONE'], ['THE ROAD SAYS THANK YOU']],
  'zone-fail': [['ZONE ABANDONED'], ['WRONG TURN, LITERALLY']],
  board: [['BOARD SMASHED'], ['ADVERTISING: RECEIVED'], ['MARKETING DEPARTMENT IN TEARS'], ['THAT WAS A LEASE']],
  slowmo: [['TIME: SLOWED'], ['SLOW-MO, KASI STYLE'], ['THINKING SPEED']],
  // Somebody was knocked down. The joke is never on them: the combo is simply void.
  void: [['COMBO VOID: PEOPLE ARE NOT POINTS']],
}

export function caption(kind, { rng = Math.random, rating = 'strong' } = {}) {
  const list = (CAPTIONS[kind] ?? []).filter(allowed(rating))
  return list.length ? pick(list, rng)[0] : ''
}

// A banked hustle earns a title. Points are after the multiplier.
export const TIERS = [
  { at: 0, title: 'Small hustle' },
  { at: 500, title: 'Side hustle' },
  { at: 1500, title: 'Proper hustle' },
  { at: 4000, title: 'Full-time hustle' },
  { at: 8000, title: 'Tenderpreneur' },
  { at: 15000, title: 'Minister of Hustle' },
  { at: 30000, title: 'Legend of the N1' },
  { at: 60000, title: "They'll name a pothole after you" },
]
export function tierOf(total) {
  let i = 0
  while (i + 1 < TIERS.length && total >= TIERS[i + 1].at) i++
  return { title: TIERS[i].title, at: TIERS[i].at, next: TIERS[i + 1] ?? null }
}

export const TIPS = [
  'A robot is a traffic light. At 2 a.m. it is also a suggestion. KSS disagree.',
  'Taxis have right of way. This is not in the law. It is in the taxis.',
  'Potholes are mapped. Not by the municipality. By your suspension.',
  'Twelve demerit points and your licence goes on holiday without you.',
  'Laying low in a hideout cools the heat. Laying low in a licence queue cools everything, for six hours.',
  "The minister's convoy may run red lights. You may not. Yes, we checked.",
  'Run-flat tyres buy you eight seconds after a stinger. Use them to reflect on your choices.',
  '"Now now" means soon. "Just now" means maybe. "Now" means KSS are behind you.',
  "Bribes work until they don't. Then they're called evidence.",
  'Bulletproof glass stops a lot. It does not stop the group chat.',
  'Close passes fill the hustle meter. Hitting things empties it. Physics is a strict accountant.',
  "If you can see the air unit, it can see you. If you can't, it still can.",
  'Robots out? Treat the junction as a four-way stop. Nobody else will, which is the point.',
  'That bakkie in your mirror might be Jackal Recovery. Or a plumber. Drive accordingly.',
  'Small change at a robot helps someone with their day. Cooldrink money for a cop just helps the cop.',
  'Your docket remembers. The clerk can be persuaded to forget. Persuasion is extra.',
  'The speed limit on the N1 is the same at 3 a.m. as at 3 p.m. Tragic, but true.',
  'Spinning in a parking lot is a sport. Spinning on the M1 is a statement.',
  'Eight stars is the army. Congratulations: you are now a national security matter.',
  'A lucky-packet licence works perfectly until someone reads it.',
  'Afternoon storms on the Highveld arrive at four, as is tradition. Roads get slippery at five past.',
  'Variety pays: the same trick three times running is worth half. Ask any politician.',
  'A combo banks after a few calm seconds. Calm is relative.',
  'A shopkeeper who says "special price" means the price is special to them.',
  'Pepper sauce is not a performance part. It does fill the boost tank, though.',
  'If the generator is louder than your exhaust, respect the generator.',
  'Load-shedding is the only thing in Gauteng that starts exactly on time.',
  'The GPS says eleven minutes. The GPS has never met William Nicol at five.',
  'Never argue about braai fires. There is always an oom, and he has always got a torch.',
  'Your car is worth more with a full tank. In some suburbs, twice as much.',
  'Everybody on the N1 is late. Only you are late sideways.',
  'Hit a pedestrian and the combo is void. They are people, not a bonus round.',
]
export const tip = (rng = Math.random) => pick(TIPS, rng)

// ---- The Daily Gogga ----------------------------------------------------------------------------------------
// stats as hustle.js keeps them for a run: topKmh, metres, crashes, potholes, cameras, fines (rand), finesUnpaid,
// threads, closePasses, peakStars, escapes, busted, convoy, rammed, bestHustle, airSeconds, driftMetres, knocked.
const fmt = (n) => Math.round(n).toLocaleString('en-ZA').replace(/[\u00a0\u202f,]/g, ' ')
const STORIES = [
  // [weight(stats), headline, sub]
  [(s) => (s.peakStars >= 8 && s.escapes ? 100 : 0), 'ARMY LOSES ONE CAR', 'Defence spokesperson: "It was a very small car and a very big Gauteng."'],
  [(s) => (s.busted && s.peakStars >= 6 ? 90 : 0), '{stars}-STAR MENACE STOPPED AT LAST', 'KSS: "We were always in control." Witnesses: "They were not."'],
  // Who he drives for is nobody's business, so the paper only wonders.
  [(s) => (s.duty >= 3 ? 72 : 0), 'WHO IS THE DRIVER THE KSS WILL NOT NAME?', 'Spokesperson: "What driver?" That makes {duty} jobs since the last edition.'],
  [(s) => (s.duty ? 52 : 0), 'MYSTERY DRIVER HELPS KSS', 'Nobody saw a face. Everybody saw the {car}.'],
  [(s) => (s.convoy ? 80 + s.convoy : 0), 'MINISTER LATE FOR OWN ROAD SAFETY SPEECH', 'Convoy held up by "a vehicle with no respect for blue lights", says aide.'],
  [(s) => (s.topKmh >= 200 ? 60 + (s.topKmh - 200) / 5 : 0), 'LOCAL DRIVER DOES {kmh} KM/H, BLAMES ROBOT FOR BEING RED', 'Neighbours describe the {car} as "mostly a sound".'],
  [(s) => (s.escapes && s.peakStars >= 4 ? 55 + 5 * s.peakStars : 0), 'KSS LOSE {car} AGAIN', 'Spokesperson blames "a very fast car" and "the roads, generally".'],
  [(s) => (s.cameras >= 3 ? 45 + 3 * s.cameras : 0), 'SPEED CAMERA FALLS IN LOVE', '"{cameras} photos and he never once smiled."'],
  [(s) => (s.potholes >= 10 ? 40 + s.potholes : 0), 'MOTORIST HITS {potholes} POTHOLES, MUNICIPALITY CALLS IT "ROAD ENGAGEMENT"', 'Suspension unavailable for comment.'],
  [(s) => (s.bestHustle >= 8000 ? 50 + s.bestHustle / 1000 : 0), 'TENDERPRENEUR OF THE TARMAC', 'A {hustle}-point hustle and not one invoice.'],
  [(s) => (s.threads >= 8 ? 35 + 2 * s.threads : 0), 'DRIVER FITS THROUGH GAPS "THAT WERE NOT THERE"', 'Taxi drivers call for an inquiry, then ask for lessons.'],
  [(s) => (s.crashes >= 10 ? 30 + s.crashes : 0), 'PANEL BEATERS DECLARE PUBLIC HOLIDAY', '{crashes} crashes in one outing. "God is good," says one.'],
  [(s) => (s.finesUnpaid >= 2000 ? 25 + s.finesUnpaid / 500 : 0), 'R{fines} IN FINES. DRIVER "WAITING FOR THE AMNESTY"', 'Traffic department sends a strongly worded SMS.'],
  [(s) => (s.airSeconds >= 5 ? 20 + 2 * s.airSeconds : 0), 'NEW AIRLINE LAUNCHES ON THE M1', 'Passengers: one. Landings: technically all of them.'],
  [(s) => (s.driftMetres >= 300 ? 20 + s.driftMetres / 50 : 0), 'CAR SEEN TRAVELLING SIDEWAYS FOR {drift} METRES', 'Tyre shop shares rise.'],
  [(s) => (s.busted && !s.peakStars ? 15 : 0), 'MAN ARRESTED FOR DRIVING NORMALLY', 'KSS: "It looked suspicious."'],
  [(s) => (s.metres >= 20000 && !s.crashes && !s.cameras ? 18 : 0), 'MOTORIST DRIVES {km} KM WITHOUT INCIDENT', 'Experts baffled. KSS opens investigation anyway.'],
  [() => 1, 'QUIET DAY IN JOZI', 'Too quiet. Police "monitoring the situation" from a nearby kota shop.'],
]
const QUOTES = [
  ['"He waved. I waved. Then he was gone."', 'a newspaper seller at the robot'],
  ['"I have never seen a car go that way. The road does not go that way."', 'a taxi marshal'],
  ['"My hair is still moving."', 'a gogo at the bus stop'],
  ['"We had him. Then we did not have him."', 'a KSS officer who asked not to be named'],
  ['"That was my parking."', 'a security guard in a reflective vest'],
  ['"Sharp sharp."', 'everyone at the taxi rank'],
  ['"Is that the one from the news? He is the news."', 'a car guard'],
]
const ADS = [
  'WANTED: panel beater. Must work fast. No questions. Ask for Sbu.',
  'FOR SALE: rear bumper, slightly used, still attached to a KSS van. Collect.',
  'LOST: one minister\'s patience. Last seen on the N1. Reward.',
  'DRIVING LESSONS: Uncle Kgosi. Pass first time or the second time is free.',
  'PRAYER & PANEL: we fix dents. We cannot fix decisions.',
  'LUCKY PACKET LICENCES: the sweets are better than the licence.',
]
const fill = (text, v) => text.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '')

export function frontPage(stats = {}, { rng = Math.random, car = 'car', place = 'Jozi', date = null } = {}) {
  const s = { topKmh: 0, metres: 0, crashes: 0, potholes: 0, cameras: 0, fines: 0, finesUnpaid: 0, threads: 0, closePasses: 0, peakStars: 0, escapes: 0, busted: false, convoy: 0, rammed: 0, bestHustle: 0, airSeconds: 0, driftMetres: 0, duty: 0, ...stats }
  const v = {
    car: car.toUpperCase(), carName: car, place, stars: s.peakStars, kmh: Math.round(s.topKmh), cameras: s.cameras, potholes: s.potholes,
    hustle: fmt(s.bestHustle), crashes: s.crashes, fines: fmt(s.finesUnpaid || s.fines), drift: fmt(s.driftMetres), km: Math.round(s.metres / 1000), duty: s.duty,
  }
  const ranked = STORIES.map(([w, head, sub]) => ({ w: w(s), head, sub })).filter((x) => x.w > 0).sort((a, b) => b.w - a.w)
  const lead = ranked[0]
  const q = pick(QUOTES, rng)
  return {
    paper: 'THE DAILY GOGGA',
    motto: 'All the news that fits in a taxi',
    price: 'R7.50',
    date,
    headline: fill(lead.head, v),
    sub: fill(lead.sub, v),
    stories: ranked.slice(1, 3).filter((x) => x.w > 1).map((x) => fill(x.head, v)),
    quote: { text: q[0], by: q[1] },
    ad: pick(ADS, rng),
    photo: s.peakStars >= 3 ? `The ${car} near ${place}, moments before leaving` : `A ${car} near ${place}, allegedly`,
    stats: s,
  }
}

// ---- Radio Gogga -----------------------------------------------------------------------------------------------
// Talk between songs, shown as the station's subtitle line (or voiced when recorded clips exist: an ad's id is
// stable so a clip can be made for it). Every business is invented.
export const STATION = { name: 'Radio Gogga', slogan: 'The only station louder than your exhaust.' }
export const RADIO_ADS = [
  { id: 'ad-tow', lines: ['Sharp Sharp Towing.', 'Sometimes we arrive before the accident.', 'Sharp Sharp Towing: we were already in the area.'] },
  { id: 'ad-kota', lines: ["Mam' Lindi's Kota Kingdom.", 'A quarter loaf, a slap chip, an atchar, a polony, a russian, a cheese, an egg and your feelings.', 'Open until the bread runs out.'] },
  { id: 'ad-pothole', lines: ['Pothole Plus insurance.', 'You hit it, we laugh, then we pay.', 'Mostly we laugh. Terms and conditions are in the pothole.'] },
  { id: 'ad-carwash', lines: ['Dlala Car Wash, Soweto.', 'Cars, bakkies, taxis, and the mud from wherever you were last night.', 'We wash. We do not ask.'] },
  { id: 'ad-lights', lines: ['Lekker Lights generators.', 'For when the power goes and the braai must not.', 'Lekker Lights: because candles are for birthdays.'] },
  { id: 'ad-school', lines: ["Uncle Kgosi's Driving School.", 'We teach the K53. You forget it the day you pass. Everybody wins.'] },
  { id: 'ad-church', lines: ['The Church of the Open Robot.', 'Sunday service at ten. Parking is a miracle.'] },
  { id: 'ad-gym', lines: ['Jika Gym, Braamfontein.', 'Why run from the KSS when you could run on a treadmill?', 'First month free. Second month also free if you can find us.'] },
]
export const IDENTS = [
  'Radio Gogga. The only station louder than your exhaust.',
  "You're on Radio Gogga. If you can hear this over the sirens, turn it up.",
  'Radio Gogga: playing the hits while the robots are out.',
  "Radio Gogga. Gqom, amapiano and traffic reports we're not proud of.",
]
const TRAFFIC = {
  chase: [
    'Traffic now. {road} is moving nicely, mostly because one {car} is moving at {kmh}. KSS are in pursuit, in the sense that they can see it.',
    'Listener reports a {car} on {road} with {stars} stars and no plans. KSS ask motorists to stay calm and also out of the way.',
    "Breaking: KSS confirm they are 'closing in' on a {car} near {place}. They confirmed the same thing twenty minutes ago.",
  ],
  army: ['Traffic now. Avoid {place}. Avoid it a lot. There are tanks. We are not exaggerating, we checked twice.'],
  fast: ['Shout-out to the {car} that just went past the studio at {kmh}. We felt that in the building.', 'A listener on {road} says a {car} overtook them "from the future". Lekker.'],
  dark: ["Power news: the robots around {place} are out. Treat every junction as a four-way stop and as a test of character."],
  rain: ['Weather: the four o\'clock storm is here, as is tradition. Gauteng drivers are advised to remember what rain is.'],
  night: ['Late-night traffic: the M1 is empty, the N1 is emptier, and the speed limit has not changed. Tragic.'],
  calm: [
    'Traffic now. The N1 north is a parking lot, the M1 is a slower parking lot, and a taxi on {road} has invented a new lane.',
    'Good news from {place}: no incidents reported. Bad news: nobody reported anything at all, which is suspicious.',
  ],
}
export function segment(state = {}, { rng = Math.random, played = new Set() } = {}) {
  const v = { car: state.car ?? 'car', road: state.road || 'the M1', place: state.place || 'Jozi', kmh: `${Math.round(state.kmh ?? 0)} km/h`, stars: state.stars ?? 0 }
  const roll = rng()
  // Roughly: a third traffic about you, a third ads, the rest idents and weather.
  if (roll < 0.4) {
    const key = state.stars >= 8 ? 'army' : state.stars >= 2 ? 'chase' : (state.kmh ?? 0) >= 160 ? 'fast' : state.dark ? 'dark' : state.rain ? 'rain' : state.night ? 'night' : 'calm'
    return { kind: 'traffic', id: `traffic-${key}`, lines: [fill(pick(TRAFFIC[key], rng), v)] }
  }
  if (roll < 0.75) {
    const fresh = RADIO_ADS.filter((a) => !played.has(a.id))
    const ad = pick(fresh.length ? fresh : RADIO_ADS, rng)
    played.add(ad.id)
    return { kind: 'ad', id: ad.id, lines: ad.lines }
  }
  return { kind: 'ident', id: 'ident', lines: [pick(IDENTS, rng)] }
}

// ---- The ad boards (boards.js): invented businesses only, each with one line for its face --------------------
export const BOARD_ADS = [
  { id: 'tow', brand: 'SHARP SHARP TOWING', line: 'We were already in the area.' },
  { id: 'kota', brand: "MAM' LINDI'S KOTA KINGDOM", line: 'A quarter loaf of happiness.' },
  { id: 'pothole', brand: 'POTHOLE PLUS', line: 'Insurance for the roads we have.' },
  { id: 'lights', brand: 'LEKKER LIGHTS GENERATORS', line: 'Because candles are for birthdays.' },
  { id: 'gym', brand: 'JIKA GYM', line: 'Run from your problems. Indoors.' },
  { id: 'panel', brand: 'PRAYER & PANEL', line: 'Dents fixed. Decisions not.' },
  { id: 'licence', brand: 'LUCKY PACKET LICENCES', line: 'The sweets are better.' },
  { id: 'wash', brand: 'DLALA CAR WASH', line: 'We wash. We do not ask.' },
  { id: 'school', brand: "UNCLE KGOSI'S DRIVING SCHOOL", line: 'Pass first time, or the second is free.' },
  { id: 'radio', brand: 'RADIO GOGGA', line: 'Louder than your exhaust.' },
  { id: 'paper', brand: 'THE DAILY GOGGA', line: 'All the news that fits in a taxi.' },
  { id: 'shaya', brand: 'SHAYA SHAYA PANEL BEATERS', line: 'You hit it. We shaya it straight.' },
  { id: 'eish', brand: 'EISH ELECTRONICS', line: 'Airtime, chargers and small miracles.' },
  { id: 'tyres', brand: "BRA TEBZA'S TYRES", line: 'Round. Black. Mostly legal.' },
]

// ---- Street honours ----------------------------------------------------------------------------------------------
// test(run, lifetime): run is this outing's stats, lifetime the running totals hustle.js keeps across runs.
export const HONOURS = [
  { id: 'lucky-packet', title: 'Lucky Packet Licence', text: 'Lose your licence to demerit points.', test: (r, l) => l.suspended > 0 },
  { id: 'tenderpreneur', title: 'Tenderpreneur', text: 'Bank an 8 000-point hustle.', test: (r) => r.bestHustle >= 8000 },
  { id: 'minister', title: 'Minister of Hustle', text: 'Bank a 15 000-point hustle.', test: (r) => r.bestHustle >= 15000 },
  { id: 'pothole-sommelier', title: 'Pothole Sommelier', text: 'Hit 25 potholes. Savour each one.', test: (r, l) => l.potholes >= 25 },
  { id: 'camera-ready', title: 'Camera Ready', text: 'Get flashed by 5 speed cameras.', test: (r, l) => l.cameras >= 5 },
  { id: 'ministerial', title: 'Ministerial Inconvenience', text: "Hold up the minister's convoy 3 times.", test: (r, l) => l.convoy >= 3 },
  { id: 'seamstress', title: 'Seamstress of the M1', text: 'Thread 20 gaps.', test: (r, l) => l.threads >= 20 },
  { id: 'national-security', title: 'National Security Matter', text: 'Reach eight stars.', test: (r) => r.peakStars >= 8 },
  { id: 'army-what-army', title: 'Army? What Army?', text: 'Escape from eight stars.', test: (r) => r.peakStars >= 8 && r.escapes > 0 },
  { id: 'spinning', title: 'Spinning Champion', text: 'Drift a kilometre in total.', test: (r, l) => l.driftMetres >= 1000 },
  { id: 'frequent-flyer', title: 'Frequent Flyer', text: 'Spend 30 seconds in the air in total.', test: (r, l) => l.airSeconds >= 30 },
  { id: 'tourist', title: 'Driving Like a Tourist', text: 'Drive 2 km on the wrong side.', test: (r, l) => l.oncomingMetres >= 2000 },
  { id: 'panel-beater', title: "Panel Beater's Favourite", text: 'Crash 50 times. They know your name.', test: (r, l) => l.crashes >= 50 },
  { id: 'law-abiding', title: 'Suspiciously Law-Abiding', text: 'Drive 10 km in one outing with no offence, crash or camera.', test: (r) => r.cleanMetres >= 10000 },
  { id: 'ubuntu', title: 'Ubuntu on Wheels', text: 'Give something at a robot 10 times.', test: (r, l) => l.gifts >= 10 },
  { id: 'cooldrink', title: 'Cooldrink Economy', text: 'Have 5 bribes accepted.', test: (r, l) => l.bribes >= 5 },
  { id: 'fleet-manager', title: 'KSS Fleet Manager', text: 'Take down 25 units in total.', test: (r, l) => l.takedowns >= 25 },
  { id: 'billboard', title: 'Out-of-Home Media Critic', text: 'Smash 50 ad boards.', test: (r, l) => l.boards >= 50 },
  { id: 'sauce-boss', title: 'Sauce Boss', text: 'Taste the special sauce of all seven keepers.', test: (r, l) => l.sauces >= 7 },
  { id: 'zone-master', title: 'Zone Defence', text: 'Hold three stars on 7 zones.', test: (r, l) => l.threeStarZones >= 7 },
]
