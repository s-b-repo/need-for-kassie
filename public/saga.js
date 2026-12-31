// The whole campaign, "Road to Riches", in three acts of eight chapters. story.js plays it.
//
// A chapter is one of three kinds, the same as before:
//   sprint    track (an index into model.js tracks), pace (the rival's m/s), police (KSS units on the course)
//   showdown  foe and hits
//   drive     roam: an id in `missions` below, which world.js runs in the open world; vehicle: the car it hands over
// Every chapter has the card text (story, quote and speaker, result), an intro scene played before it starts and an
// outro scene played after it is won. A scene line is [speaker, text] or [speaker, text, { if, strong }]:
// speaker null is narration, `if: 'trust:kss'` shows the line only on that choice, and `strong` replaces the text
// when the voice rating is strong. Two choices change later chapters through `variants`, and the ending reads both.
// The chapter quote is the chapter's voiced intro line (story-intro-<id> in the sound stage), word for word.
//
// Act I is the first release's eight chapters, in the same order, so saved progress still counts from them.
// The court branch and the blue side (at the end of this file) are not chapters: a bust at the first race opens
// them, they play as cut scenes (cutscene.js) and they never move the chapter count.
// Everyone and everything here is invented: the KSS and its Kestrels, Task Force Ndlovu, Jackal Recovery, the
// Copper Kings and every person named. No real unit, company, gang or person is meant. The places are real.

export const acts = [
  { n: 1, title: 'Forty rand', tagline: 'One borrowed taxi and a last forty rand.', from: 0 },
  { n: 2, title: 'Wanted', tagline: 'Fame has a price, and the KSS wants it paid.', from: 8 },
  { n: 3, title: 'Lights out', tagline: 'The Copper Kings are back, and Soweto is in the dark.', from: 16 },
]

// Who speaks in the scenes: the line under the name and the colour of the nameplate.
export const cast = {
  Sbu: { tag: 'Mechanic, Soweto', colour: '#ffba26' },
  'Auntie Palesa': { tag: 'Tyre shop, Orlando', colour: '#ff8f6b' },
  'Bra Zakes': { tag: 'Rank marshal, Newtown', colour: '#7fd36b' },
  gogo: { tag: 'Passenger', colour: '#e7c9a0' },
  Fuse: { tag: 'Copper Kings', colour: '#d9894a' },
  Lerato: { tag: 'Parts dealer, Pretoria', colour: '#b98cff' },
  Chrome: { tag: 'Boss, Copper Kings', colour: '#c9d3dc' },
  'Zee Dube': { tag: 'Racer, Tembisa', colour: '#ff5fa2' },
  'Koos Venter': { tag: 'Jackal Recovery', colour: '#ffd93b' },
  'Captain Thandi Mokoena': { tag: 'KSS Kestrels', colour: '#5fb4ff' },
  'KSS control': { tag: 'Radio', colour: '#5fb4ff' },
  'Colonel Dlamini': { tag: 'Task Force Ndlovu', colour: '#9bb069' },
  'army radio': { tag: 'Task Force Ndlovu', colour: '#9bb069' },
  'security radio': { tag: 'Jackal Recovery radio', colour: '#ffd93b' },
  'protest leader': { tag: 'Orlando', colour: '#ff6b5f' },
  Steel: { tag: 'Copper Kings', colour: '#8fa3b5' },
  // The court branch and the blue side. Mokoena is a lieutenant at the first race (see 'tail').
  'Lieutenant Thandi Mokoena': { tag: 'KSS', colour: '#5fb4ff' },
  'Magistrate Mthembu': { tag: 'Regional court', colour: '#e9d08a' },
  'Prosecutor Mahlangu': { tag: 'For the State', colour: '#c9c4b8' },
  'Mr Seabi': { tag: 'Legal Aid', colour: '#d9a066' },
  'Court clerk': { tag: 'Courtroom 4', colour: '#f0a56b' },
  'Mama Sugar': { tag: 'Lekker Lekker Sweets', colour: '#ff7fb0' },
  Lucky: { tag: 'Lookout', colour: '#7fd36b' },
}

// The two choices. Each is asked once, after the outro of its chapter, and kept with the save.
export const choices = {
  koos: {
    chapter: 'koos',
    prompt: 'Koos is stuck in his overturned truck, and the KSS is on its way.',
    options: [
      { value: 'spared', label: 'Pull Koos out', hint: 'It costs a minute you do not have.',
        after: [['Sbu', 'Hold still, oom. And stop swearing at me, I’m helping you.'], ['Koos Venter', '…Dankie. I’ll still phone the KSS, you know. It’s my job.'], ['Sbu', 'Ja. I know.']] },
      { value: 'left', label: 'Leave him for the KSS', hint: 'They will open the door. Eventually.',
        after: [['Sbu', 'The KSS is coming, oom. They can open the door for you.'], ['Koos Venter', 'You’ll pay for this, Maseko! Every Jackal bakkie in Gauteng knows your plate!', { strong: 'Jou bliksem! You’ll pay for this, Maseko! Every Jackal bakkie in Gauteng knows your plate!' }]] },
    ],
  },
  trust: {
    chapter: 'blackout',
    prompt: 'Fuse can testify against Chrome. Where do you take him?',
    options: [
      { value: 'kss', label: 'To Captain Mokoena', hint: 'The KSS keeps a witness safe, if you trust the KSS.',
        after: [['Sbu', 'Get in. We’re going to see a captain who hates me.'], ['Fuse', 'The KSS? Maseko, are you mad?'], ['Sbu', 'She’s straight, Fuse. Annoying, but straight.']] },
      { value: 'street', label: 'To Bra Zakes’s people in Riverlea', hint: 'The street hides him, and keeps the KSS out of it.',
        after: [['Sbu', 'Get in. Bra Zakes has a cousin in Riverlea with a big yard and no questions.'], ['Fuse', 'And the KSS?'], ['Sbu', 'The KSS has been chasing me for a year. They can chase Chrome for a change.']] },
    ],
  },
}

export const chapters = [
  // ---- Act I: Forty rand ---------------------------------------------------------------------------
  {
    id: 'fare', act: 1, title: 'Last forty rand', place: 'Soweto • 05:10', short: 'The fare', track: 0, pace: 56, prize: 4800,
    reward: 'Toolbox',
    story: 'At 24, Sbu Maseko sleeps behind his aunt’s tyre shop. His last R40 will buy a taxi ride to work or a place on the grid. He walks to work, then borrows her Vaya 16.',
    quote: '“Bring the car back in one piece. And bring bread.”', speaker: 'Auntie Palesa',
    result: 'Sbu brings two loaves and a socket set. By morning, the whole rank knows his name.',
    intro: [
      [null, 'Soweto, 05:10. The tyre shop is still dark. Sbu counts his money twice. It is still forty rand.'],
      ['Auntie Palesa', 'Up before the roosters. Either you’re going to work, or you’re going to do something stupid.'],
      ['Sbu', 'There’s a race at the rank this morning, Auntie. Forty rand to enter. The winner takes almost five thousand.'],
      ['Auntie Palesa', 'And the taxi fare to work?'],
      ['Sbu', 'I’ll walk. I’ll run if I have to. I just need a car.'],
      ['Auntie Palesa', 'Hhayi… The keys are on the nail. Bring the car back in one piece. And bring bread.'],
      [null, 'Word at the rank: a new KSS lieutenant has been asking about the morning races.'],
    ],
    outro: [
      [null, 'The Vaya 16 comes home without a scratch. The bread comes home slightly squashed.'],
      ['Bra Zakes', 'Hey, mechanic! That was you in the Vaya? You drive a taxi like it owes you money.'],
      ['Sbu', 'It’s my aunt’s taxi, Bra Zakes. It owes her money.'],
      ['Bra Zakes', 'Ha! Come and see me at the rank. I might have work for hands like those.'],
    ],
  },
  {
    id: 'cut', act: 1, title: 'After hours', place: 'Orlando • 20:40', short: 'The cut', foe: 'Fuse', hits: 3,
    reward: 'Rank colours',
    story: 'The Copper Kings run the local betting book. Their collector, Fuse, corners Sbu at closing time. He wants half of yesterday’s purse. The shutters come down.',
    quote: '“You won on our turf. That makes us partners.”', speaker: 'Fuse',
    result: 'Fuse backs off. The drivers at the rank give Sbu a gold racing jacket, stitched together at the upholstery shop.',
    intro: [
      [null, 'Orlando, 20:40. The roller door is half down when a copper-coloured coupé stops across the driveway.'],
      ['Fuse', 'Eish, the famous Maseko. Four thousand eight hundred rand, I hear.'],
      ['Sbu', 'News travels fast.'],
      ['Fuse', 'News works for the Copper Kings. So does that rank. You won on our turf. That makes us partners. Half.'],
      ['Sbu', 'Partners split the work too. Where were you at five this morning?'],
      ['Fuse', 'Sleeping, like a rich man. Last chance, mechanic.', { strong: 'Sleeping, like a rich man. Last chance, you little shit.' }],
      ['Auntie Palesa', 'Sbu! Close the door and come and eat!'],
      ['Sbu', 'In a minute, Auntie. I’m with a customer.'],
    ],
    outro: [
      ['Fuse', 'Okay, okay! Haibo. Keep your money.'],
      ['Fuse', 'But Chrome is going to hear about this. And Chrome doesn’t fight with his hands.'],
      [null, 'Across the road, the drivers at the rank have seen everything.'],
      ['Bra Zakes', 'Nobody has told Fuse no in three years. Come. We have a jacket for you.'],
    ],
  },
  {
    id: 'rank', act: 1, title: 'Night shift', place: 'Newtown • 22:30', short: 'The rank run', roam: 'rank-run', vehicle: 0, prize: 9500,
    reward: 'Night route', goal: 'Finish the rank run on time',
    story: 'The rank marshal needs a driver for the late loop. Newtown, up through Braamfontein, across to Hillbrow before the shift changes. Sixteen seats are paid for if the Vaya 16 arrives on time.',
    quote: '“Sixteen seats, one clock. Don’t make me look bad.”', speaker: 'Bra Zakes',
    result: 'Sixteen fares, on the minute. Bra Zakes signs Sbu on for the night route. The taxi now earns its keep after dark.',
    intro: [
      ['Bra Zakes', 'Here’s the deal. The late loop: Newtown, the bridge, Braam, Constitution Hill, Hillbrow, Ponte.'],
      ['Sbu', 'And if I’m late?'],
      ['Bra Zakes', 'Then sixteen people tell sixteen more people that Zakes hires slow drivers. Sixteen seats, one clock. Don’t make me look bad.'],
      [null, 'The passengers climb in. A gogo in the front seat puts on her seatbelt and holds her handbag with both hands.'],
      ['gogo', 'Driver, I have church at seven tomorrow. Get me there alive tonight.'],
    ],
    outro: [
      ['Bra Zakes', 'On the minute. On the actual minute! You know how long I’ve waited for a driver who can read a clock?'],
      ['Sbu', 'So the night route is mine?'],
      ['Bra Zakes', 'The night route is yours. And some advice for free: the Kings were asking about you at the rank.'],
    ],
  },
  {
    id: 'sponsor', act: 1, title: 'Purple rain', place: 'Pretoria • 17:25', short: 'The sponsor', track: 1, pace: 59, prize: 65000,
    reward: 'Workshop lease',
    story: 'Lerato runs a parts business in Pretoria. She’ll back a driver who can keep a clean line through the jacarandas. The prize could cover six months on an empty workshop.',
    quote: '“You want your name above the door? Earn the keys.”', speaker: 'Lerato',
    result: 'Sbu signs the lease. His aunt paints MASEKO MOTOR WORKS over a rusty roller door. Three taxis queue up before the paint dries.',
    intro: [
      [null, 'Pretoria, 17:25. The jacarandas are purple from one end of the street to the other.'],
      ['Lerato', 'So you’re the taxi boy who embarrassed Fuse.'],
      ['Sbu', 'I’m a mechanic. The taxi was my aunt’s.'],
      ['Lerato', 'I sell parts, Mr Maseko. I want a driver who breaks records, not gearboxes. There’s an empty workshop in Soweto with no name over the door.'],
      ['Sbu', 'What’s the catch?'],
      ['Lerato', 'You win. That’s the catch. You want your name above the door? Earn the keys.'],
    ],
    outro: [
      ['Lerato', 'A clean line through every corner. My test drivers can’t do that on an empty track.'],
      ['Auntie Palesa', 'I painted the sign. It leans to the left because I was crying. Don’t say anything.'],
      ['Sbu', 'It’s perfect, Auntie.'],
    ],
  },
  {
    id: 'tail', act: 1, title: 'Tail lights', place: 'Johannesburg • 21:50', short: 'The tail', roam: 'lose-tail', prize: 80000,
    reward: 'Race parts', heat: 3, goal: 'Lose the unmarked unit',
    story: 'A grey coupé with no markings has followed Sbu since Fordsburg. Chrome phoned in a false tip about the parts in the back. An impound would cost Sbu the qualifier. He needs to lose the unmarked KSS unit in the inner city.',
    quote: '“If they park outside my shop, my customers park somewhere else.”', speaker: 'Lerato',
    result: 'The grey coupé takes the wrong ramp. Sbu rolls into the workshop with his lights off. Lerato pays for the whole consignment and books him for the next one.',
    intro: [
      [null, 'Johannesburg, 21:50. Rain. A grey coupé with no markings has been behind Sbu since Fordsburg.'],
      ['Lerato', 'Sbu, listen. Somebody phoned the KSS and said the parts in your boot are stolen.'],
      ['Sbu', 'They’re your parts! You’ve got invoices!'],
      ['Lerato', 'And an impound takes three weeks to read an invoice. Miss the qualifier and we’re both finished. If they park outside my shop, my customers park somewhere else. Lose them.'],
      ['Sbu', 'Who phoned?'],
      ['Lerato', 'Who do you think? Chrome doesn’t fight with his hands.'],
    ],
    outro: [
      ['Sbu', 'They took the wrong ramp. I’m in the workshop, lights off.'],
      ['Lerato', 'Good boy. I’m paying for the whole consignment, and I’m booking you for the next one.'],
      [null, 'In a KSS office in Marshalltown, a young lieutenant named Thandi Mokoena pins a blurry photo of a taxi to her wall.'],
    ],
  },
  {
    id: 'heat', act: 1, title: 'Blue lights', place: 'Johannesburg • 23:05', short: 'The heat', track: 0, pace: 58, police: 5, prize: 180000,
    reward: 'Pro entry',
    story: 'The Copper Kings put a bounty on Sbu’s streak. The Kassie Street Squad, a fictional unit, joins the city sprint. Only the first car across the line qualifies for the pro final.',
    quote: '“Keep your eyes up, Sbu. The road belongs to everyone.”', speaker: 'Lerato',
    result: 'The clock puts Sbu through. A pro entry and a paid drive land on his workbench. So does a note from the Copper Kings.',
    intro: [
      [null, 'Johannesburg, 23:05. Somebody has paid a bounty on Sbu’s winning streak. Somebody else has told the KSS where the race starts.'],
      ['KSS control', 'All units, the taxi boy from Fordsburg is on the grid. The lieutenant wants him.'],
      ['Lerato', 'Five KSS units on the course tonight.'],
      ['Sbu', 'Five? For a street race?'],
      ['Lerato', 'For you. Only the first car across the line goes to the pro final. Keep your eyes up, Sbu. The road belongs to everyone.'],
    ],
    outro: [
      ['Sbu', 'Auntie, did you open this envelope?'],
      ['Auntie Palesa', 'Of course I opened it. It has a copper crown on it. It says Booysens, one o’clock tonight, come alone.'],
      ['Auntie Palesa', 'Which means don’t.'],
    ],
  },
  {
    id: 'boss', act: 1, title: 'No deal', place: 'Booysens • 01:15', short: 'The boss', foe: 'Chrome', hits: 5,
    reward: 'Captain’s jacket',
    story: 'Chrome, boss of the Copper Kings, offers cash to lose the final. Sbu slides the envelope back. Chrome blocks the door.',
    quote: '“Nobody turns down a sure thing.”', speaker: 'Chrome',
    result: 'Chrome steps aside. Outside, the crew are waiting with a violet team jacket. The next race is theirs to win.',
    intro: [
      [null, 'Booysens, 01:15. The Copper Kings’ garage smells of oil and new money.'],
      ['Chrome', 'Sbu Maseko. Sit. Have a drink. Let’s talk like businessmen.'],
      ['Sbu', 'I fix cars, Chrome. I’m not a businessman.'],
      ['Chrome', 'Everybody is a businessman. A hundred thousand rand. Lose the final by a car length. Nobody gets hurt, and your aunt keeps her shop.'],
      ['Sbu', 'My aunt keeps her shop either way.'],
      ['Chrome', 'Nobody turns down a sure thing.'],
    ],
    outro: [
      ['Chrome', 'Fine. Go. Win your little race.'],
      ['Chrome', 'But this city is long, Maseko, and I have a good memory.'],
      [null, 'Fuse watches from the doorway and says nothing.'],
    ],
  },
  {
    id: 'final', act: 1, title: 'Home straight', place: 'Soweto • 18:15', short: 'The final', track: 2, pace: 61, prize: 3000000,
    reward: 'Shop ownership',
    story: 'The last sprint runs past the painted towers. The prize is big enough to buy the workshop, pay the crew and put a second lift in his aunt’s shop.',
    quote: '“All these people came to see you. I came for my bread.”', speaker: 'Auntie Palesa',
    result: 'A crowd spills into the yard. Sbu holds up the keys to a workshop he now owns outright. In his other hand, a fresh loaf.',
    intro: [
      [null, 'Soweto, 18:15. The last sprint runs past the painted towers. The whole township is on the pavements.'],
      ['Bra Zakes', 'Every taxi from here to Kliptown brought passengers for free tonight. Don’t waste their petrol.'],
      ['Lerato', 'Three million rand, Sbu. Enough to buy the workshop outright.'],
      ['Auntie Palesa', 'All these people came to see you. I came for my bread.'],
    ],
    outro: [
      ['Auntie Palesa', 'Three million rand, and you bring me one loaf?'],
      ['Sbu', 'The second one is in the car, Auntie. I’m not stupid.'],
      [null, 'One year later, Maseko Motor Works has three lifts and a waiting list. The Copper Kings have gone quiet. Nobody in Soweto believes that will last.'],
    ],
  },

  // ---- Act II: Wanted ------------------------------------------------------------------------------
  {
    id: 'season', act: 2, title: 'New season', place: 'Johannesburg • 19:30', short: 'The challenger', track: 0, pace: 62, prize: 250000,
    reward: 'Season pass',
    story: 'A year after the final, Maseko Motor Works has three lifts and a waiting list. Then a matt-black hatchback parks across the gate. Zee Dube, the fastest driver out of Tembisa, has come to see whether the Soweto hero still races.',
    quote: '“Soweto had its hero. Tembisa wants a turn.”', speaker: 'Zee Dube',
    result: 'Sbu takes the line by a bumper. Zee laughs, writes her number on his windscreen in lipstick and says the season has only started.',
    intro: [
      [null, 'Johannesburg, 19:30. A matt-black hatchback is parked across the workshop gate. Its driver sits on the bonnet, eating a vetkoek.'],
      ['Zee Dube', 'So this is the famous Maseko Motor Works. Smaller than on TV.'],
      ['Sbu', 'Everything is smaller than on TV. Who are you?'],
      ['Zee Dube', 'Zee Dube. Tembisa. Undefeated, if you don’t count the times I let my cousin win.'],
      ['Zee Dube', 'Soweto had its hero. Tembisa wants a turn. Jozi Gold, tonight.'],
    ],
    outro: [
      ['Zee Dube', 'By a bumper. A bumper! I want that bumper measured.'],
      ['Sbu', 'Measure it yourself. It’s on my car.'],
      ['Zee Dube', 'Ha! Okay, Soweto. The season has only started.'],
    ],
  },
  {
    id: 'repo', act: 2, title: 'Repo men', place: 'Germiston • 06:45', short: 'The repo', roam: 'repo', vehicle: 3, prize: 120000,
    reward: 'Clean papers', goal: 'Get the bakkie to its owner in Primrose',
    story: 'A customer’s bakkie sits on Sbu’s lift with a new gearbox and an unpaid bill. Jackal Recovery says the finance was never settled and wants the bakkie before Sbu gets his money. Koos Venter’s yellow bakkies wait at both ends of the street. Drive it to its owner and shake them off on the way.',
    quote: '“Ek het ’n papier wat sê daai kar is myne, seun.”', speaker: 'Koos Venter',
    result: 'The owner pays cash and shows Sbu the settlement letter the finance house forgot to send to Jackal. Koos Venter does not apologise. He does write down Sbu’s plate.',
    intro: [
      [null, 'Germiston, 06:45. The bakkie has a brand-new gearbox and an owner who still owes eighteen thousand rand for it.'],
      ['Koos Venter', 'Môre. Koos Venter, Jackal Recovery. That bakkie is on my list.'],
      ['Sbu', 'That bakkie owes me for a gearbox, oom.'],
      ['Koos Venter', 'Then take it up with the finance house. Ek het ’n papier wat sê daai kar is myne, seun.'],
      ['Sbu', 'The owner says it’s paid off. He lives in Primrose. I’m taking it to him.'],
      ['Koos Venter', 'Then you’ll take it past my bakkies. Both ends of the street, laaitie.'],
    ],
    outro: [
      ['Koos Venter', 'Ja, well. Paperwork.', { strong: 'Ag, fok. Paperwork.' }],
      ['Koos Venter', 'I’m writing down your plate, Maseko. Just so we know each other.'],
    ],
  },
  {
    id: 'nest', act: 2, title: 'Kestrel’s nest', place: 'Pretoria • 22:10', short: 'The nest', track: 1, pace: 61, police: 6, prize: 400000,
    reward: 'Run-flat tyres',
    story: 'Captain Thandi Mokoena runs the KSS Kestrels and keeps a wall of photos of the cars that got away. Sbu’s is in the middle. When Zee enters him in a street sprint through the jacarandas, the captain puts six units on the route.',
    quote: '“My Kestrels have been waiting a year for you, Maseko.”', speaker: 'Captain Thandi Mokoena',
    result: 'Sbu crosses the line with a Kestrel on each door. The captain pins a new photo to her wall and circles it twice.',
    intro: [
      [null, 'Pretoria, 22:10. The blurry taxi from Fordsburg is still in the middle of the captain’s wall.'],
      ['Captain Thandi Mokoena', 'A year ago I was a lieutenant with a photo. Now I’m a captain with six Kestrels.'],
      ['KSS control', 'Captain, the Maseko entry is confirmed. Jacaranda Run, ten-thirty.'],
      ['Zee Dube', 'I may have entered you in a race, Sbu. Don’t be angry. Pretoria is beautiful at night.'],
      ['Sbu', 'Zee. The KSS is on the route.'],
      ['Zee Dube', 'Oh. Ja. That part is less beautiful.'],
      ['Captain Thandi Mokoena', 'My Kestrels have been waiting a year for you, Maseko.'],
    ],
    outro: [
      ['Captain Thandi Mokoena', 'Two units on his doors and he still crossed the line. Who taught this boy to drive?'],
      ['KSS control', 'His aunt, Captain. Apparently.'],
    ],
  },
  {
    id: 'koos', act: 2, title: 'Iron Koos', place: 'Benoni • 00:30', short: 'The tow yard', foe: 'Koos', hits: 6,
    reward: 'Tow hook',
    story: 'Koos Venter has impounded Auntie Palesa’s Vaya 16 over a paperwork error and wants R50 000 to release it. Sbu drives into the tow yard to take it back. Koos meets him in his armoured recovery truck.',
    quote: '“Nobody leaves my yard without paying, laaitie.”', speaker: 'Koos Venter',
    result: 'The truck lies on its side in the mud. Sbu tows the taxi home with the gate still hanging from its bumper. Koos phones the KSS.',
    intro: [
      ['Auntie Palesa', 'Sbu! They took my taxi! A yellow truck, right from in front of the shop!'],
      ['Auntie Palesa', 'The man says the licence disc is wrong and I owe fifty thousand to get it back. The disc is fine. I checked it twice.'],
      [null, 'Benoni, 00:30. The tow yard gate is chained. Sbu cuts the chain.'],
      ['Koos Venter', 'Nobody leaves my yard without paying, laaitie.'],
      ['Sbu', 'That’s my aunt’s taxi, oom. Step aside.'],
    ],
    outro: [
      [null, 'The armoured recovery truck lies on its side in the mud. Koos is stuck behind the wheel. Sirens are coming.'],
      ['Koos Venter', 'Help a man, Maseko! The door is jammed and the diesel is leaking!', { strong: 'Fok! Help a man, Maseko! The door is jammed and the diesel is leaking!' }],
    ],
    choice: 'koos',
  },
  {
    id: 'closure', act: 2, title: 'Roads closed', place: 'Johannesburg • 02:20', short: 'The closure', roam: 'closure', heat: 7, prize: 600000,
    reward: 'Back-road map', goal: 'Lose every unit inside the ring',
    story: 'Koos’s call reaches a captain who wanted it. Captain Mokoena orders the inner city closed: on-ramps, bridges, main roads. Sbu is inside the ring with seven stars on him. Lose every unit before sunrise.',
    quote: '“Close every road. Nobody leaves the ring until I have that car.”', speaker: 'Captain Thandi Mokoena',
    result: 'The sun comes up over an empty ring road. The KSS reopens the on-ramps and finds nothing. The captain asks for help from people who do not wear blue.',
    intro: [
      ['Captain Thandi Mokoena', 'Theft of an impounded vehicle. Damage to a recovery yard. That is enough for a warrant.'],
      ['KSS control', 'Captain, the on-ramps, the bridges, the ring road? All of it?'],
      ['Captain Thandi Mokoena', 'Close every road. Nobody leaves the ring until I have that car.'],
      ['Koos Venter', 'Maseko. It’s Koos. I told them about the gate. I didn’t tell them you pulled me out. Don’t make me regret it.', { if: 'koos:spared' }],
      ['Koos Venter', 'Maseko. It’s Koos. I told them everything. Enjoy your night, laaitie.', { if: 'koos:left' }],
      ['Sbu', 'Seven stars. Eish. Okay. Auntie’s taxi is home. Now I just have to get home too.'],
    ],
    outro: [
      ['KSS control', 'All units, no contact. Repeat, no contact. The ring is empty.'],
      ['Captain Thandi Mokoena', 'He didn’t get out. He disappeared inside it.'],
      ['Captain Thandi Mokoena', 'Get me Colonel Dlamini.'],
    ],
  },
  {
    id: 'midnight', act: 2, title: 'Midnight in Soweto', place: 'Soweto • 23:55', short: 'The rematch', track: 2, pace: 63, prize: 900000,
    reward: 'A rival’s respect',
    story: 'Zee wants her rematch on Sbu’s home roads, past the towers and the rank. Half of Tembisa has come in taxis to watch. Half of Soweto is already on the pavements.',
    quote: '“Your roads, your people. No excuses when you lose.”', speaker: 'Zee Dube',
    result: 'Sbu wins by the length of a taxi. Zee buys kota for the whole crowd and tells Sbu the army has been asking about him.',
    intro: [
      ['Zee Dube', 'I heard you made the KSS close the whole city. Respect. Now: my rematch.'],
      ['Sbu', 'Zee, I have seven stars and a captain who hates me.'],
      ['Zee Dube', 'Then race me where they can’t find you. Half of Tembisa is coming in taxis.'],
      ['Bra Zakes', 'And half of Soweto is already on the pavements. I’m charging the Tembisa people double.'],
      ['Zee Dube', 'Your roads, your people. No excuses when you lose.'],
    ],
    outro: [
      ['Zee Dube', 'By a taxi length. Fine. FINE. Kota for everybody, I’m paying.'],
      ['Zee Dube', 'Sbu, my cousin drives for the army. He says a colonel has been asking about you. That’s not a good thing, my friend.'],
    ],
  },
  {
    id: 'ndlovu', act: 2, title: 'Task Force Ndlovu', place: 'Midrand • 03:40', short: 'The army', roam: 'ndlovu', heat: 8, prize: 1500000,
    reward: 'Night-sight lamps', goal: 'Survive eight stars and disappear',
    story: 'Colonel Dlamini commands Task Force Ndlovu, an army unit lent to the KSS for one night: armoured cars, a helicopter with a thermal camera, and roadblocks that do not move. The colonel has never lost a target. Survive eight stars and disappear.',
    quote: '“Son, my armour does not chase. It waits.”', speaker: 'Colonel Dlamini',
    result: 'At dawn the helicopter turns for base with its fuel light on. The colonel writes one word in his log: lost. Then he asks for Sbu’s phone number.',
    intro: [
      [null, 'Midrand, 03:40. Task Force Ndlovu has been lent to the KSS for one night.'],
      ['Colonel Dlamini', 'Captain, I have read your file on this young man. Twelve escapes. Nobody hurt. No drugs, no guns. Just driving.'],
      ['Captain Thandi Mokoena', 'Just driving, Colonel. Through every roadblock I own.'],
      ['Colonel Dlamini', 'Then we will not chase him. Son, my armour does not chase. It waits.'],
      ['army radio', 'Ndlovu actual, eagle is airborne. Thermal is hot.'],
      ['Sbu', 'Eight stars. Auntie is going to kill me before the army does.', { strong: 'Eight stars. Fok. Auntie is going to kill me before the army does.' }],
    ],
    outro: [
      ['army radio', 'Ndlovu actual, eagle is low on fuel. Returning to base.'],
      ['Colonel Dlamini', 'Lost. In twenty years I have never written that word in this log.'],
      ['Colonel Dlamini', 'Captain, give me his number. A man who drives like that should be teaching my drivers, not running from them.'],
    ],
  },
  {
    id: 'homecoming', act: 2, title: 'Homecoming', place: 'Soweto • 18:30', short: 'The homecoming', track: 2, pace: 65, police: 8, prize: 5000000,
    reward: 'The Maseko Cup',
    story: 'The city wants peace. Captain Mokoena will drop every charge if Sbu runs one legal race: the first Maseko Cup through Soweto, with KSS units on the course as moving obstacles. Zee is on the grid. So is everyone Sbu has ever beaten.',
    quote: '“Win it clean, come home, and this time, bring the bread yourself.”', speaker: 'Auntie Palesa',
    result: 'Sbu crosses the line first, then slows down and stops for the KSS on purpose. Captain Mokoena shakes his hand on camera. Auntie Palesa hands him two loaves and a new socket set.',
    intro: [
      ['Captain Thandi Mokoena', 'Maseko. I offer this once. One legal race, the first Maseko Cup. My units are on the course as obstacles, not hunters. Win it clean and every charge disappears.'],
      ['Sbu', 'And if I lose?'],
      ['Captain Thandi Mokoena', 'Then you lose a race, like a normal person. Not your freedom.'],
      ['Zee Dube', 'I’m on the grid. So is everybody you’ve ever beaten. Don’t get sentimental.'],
      ['Auntie Palesa', 'Win it clean, come home, and this time, bring the bread yourself.'],
    ],
    outro: [
      ['Captain Thandi Mokoena', 'You stopped for my units. On purpose.'],
      ['Sbu', 'You said clean, Captain.'],
      ['Captain Thandi Mokoena', '…Charges dropped. Don’t make me regret it, Maseko.'],
      [null, 'That night, for the first time in a year, nobody follows Sbu home. At midnight the lights in Orlando flicker and go out.'],
    ],
  },

  // ---- Act III: Lights out -------------------------------------------------------------------------
  {
    id: 'blackout', act: 3, title: 'Lights out', place: 'Soweto • 20:10', short: 'The blackout', roam: 'blackout', vehicle: 0, prize: 60000,
    reward: 'The gogo network', goal: 'Deliver to every stop before the time runs out',
    story: 'The lights have been out in Soweto for three nights. Fridges are warm, phones are flat and the old people in Orlando West, Dube and Jabavu are sitting in the dark. Sbu loads Auntie Palesa’s Vaya 16 with paraffin, candles and blankets and does the rounds.',
    quote: '“Light one candle for me, my boy, and one for the fool who stole the cables.”', speaker: 'gogo',
    result: 'Every gogo on the list has light and a warm blanket. On the way back, a man steps into the road with his hands up. It is Fuse, and he has left the Copper Kings.',
    intro: [
      [null, 'Soweto, 20:10. The third night without lights. The only glow on the street comes from cooking fires.'],
      ['Auntie Palesa', 'The fridge is warm, the phone is dead, and the gogos in Dube have been sitting in the dark since Sunday.'],
      ['Sbu', 'Paraffin, candles, blankets. The taxi is loaded. Orlando West, Dube, Jabavu.'],
      ['protest leader', 'Three nights! Three nights and nobody from the council has come!'],
      ['gogo', 'Light one candle for me, my boy, and one for the fool who stole the cables.'],
    ],
    outro: [
      [null, 'On the way back, a man steps into the headlights with his hands up.'],
      ['Fuse', 'Don’t drive, don’t drive! Maseko, it’s me. Fuse.'],
      ['Sbu', 'Fuse. You have five seconds.'],
      ['Fuse', 'The lights. It’s the Kings. Chrome is out of jail. His crews are stripping copper from every substation in Soweto and selling it to a smelter in Alrode.'],
      ['Fuse', 'I told him the gogos are sitting in the dark. He laughed. So I left. Now they want me gone, and I have a phone full of photos.'],
    ],
    choice: 'trust',
  },
  {
    id: 'witness', act: 3, title: 'The witness', place: 'Mayfair • 23:30', short: 'The witness', roam: 'witness-kss', prize: 200000,
    reward: 'Fuse’s photos', goal: 'Get Fuse to Marshalltown alive',
    story: 'Fuse sits in the passenger seat with his phone held to his chest. The photos on it show Chrome’s trucks at the substations: dates, plates and faces. Two Copper Kings cars are already turning into the street.',
    quote: '“They know your car, Maseko. Drive like you mean it.”', speaker: 'Fuse',
    result: 'Captain Mokoena takes Fuse in through the back door of KSS Central. She looks at Sbu for a long time, then says thank you. It sounds like it hurts.',
    variants: {
      trust: {
        kss: {},
        street: {
          roam: 'witness-street', goal: 'Get Fuse to Riverlea alive',
          result: 'Bra Zakes’s cousin opens the yard gate in Riverlea, closes it behind them and puts the kettle on. Nobody in Riverlea has seen Fuse. Nobody in Riverlea has seen anything, ever.',
        },
      },
    },
    intro: [
      [null, 'Mayfair, 23:30. Rain on the windscreen. Fuse has his phone pressed to his chest.'],
      ['Fuse', 'Chrome’s trucks at four substations. Dates, plates, faces. It’s all here.'],
      ['Sbu', 'Why didn’t you take it to the KSS yourself?'],
      ['Fuse', 'Because I’d never get there. Look in your mirror.'],
      [null, 'Two copper-coloured cars turn into the street behind them with their headlights off.'],
      ['Fuse', 'They know your car, Maseko. Drive like you mean it.'],
      ['Sbu', 'Marshalltown. KSS Central. Hold on.', { if: 'trust:kss' }],
      ['Sbu', 'Riverlea. Bra Zakes’s cousin. Hold on.', { if: 'trust:street' }],
    ],
    outro: [
      ['Captain Thandi Mokoena', 'Maseko. You brought me a Copper King. Voluntarily.', { if: 'trust:kss' }],
      ['Sbu', 'He’s a witness, Captain. Keep him breathing.', { if: 'trust:kss' }],
      ['Captain Thandi Mokoena', '…Thank you. That was hard to say. Go home.', { if: 'trust:kss' }],
      ['Bra Zakes', 'Nobody in Riverlea has seen him. Nobody in Riverlea has seen anything, ever.', { if: 'trust:street' }],
      ['Fuse', 'Chrome knows it was you, Maseko. Go home. Check your shop.', { if: 'trust:street' }],
      [null, 'When Sbu turns into his street, the sky over the workshop is orange.'],
    ],
  },
  {
    id: 'ashes', act: 3, title: 'Ashes', place: 'Orlando East • 01:30', short: 'The fire', roam: 'ashes', heat: 3,
    reward: 'A clear name', goal: 'Lie low at Mandla’s workshop in Meadowlands',
    story: 'Maseko Motor Works is burning. Auntie Palesa got out, and so did the neighbours, but the lifts, the tools and the cars on them are gone. Then the KSS arrives with a tip that the owner set the fire himself for the insurance. Sbu runs.',
    quote: '“Don’t look at the fire, Sbu. Look at the road.”', speaker: 'Auntie Palesa',
    result: 'Captain Mokoena calls her units off at four in the morning. The tip came from a phone registered to a Copper Kings scrapyard, and she says so on the radio, where everyone can hear it.',
    variants: {
      trust: {
        kss: {},
        street: {
          roam: 'ashes-hot', heat: 4,
          result: 'At sunrise the chase gives up. Bra Zakes has fourteen witnesses who saw a copper-coloured car leave the yard before the fire. None of them will speak to the KSS. All of them will speak to Sbu.',
        },
      },
    },
    intro: [
      [null, 'Orlando East, 01:30. The workshop roof is already gone.'],
      ['Auntie Palesa', 'Everybody is out, Sbu! Everybody is out. Nobody is hurt.'],
      ['Sbu', 'The lifts. The tools. Three years, Auntie.', { strong: 'The lifts. The tools. Three fucking years, Auntie.' }],
      ['Auntie Palesa', 'Three years is in your hands, not in that building.'],
      ['KSS control', 'All units, Orlando East. The tip line says the owner set it himself. An insurance job. Suspect is on the scene.'],
      ['Sbu', 'Me? They think I did this?'],
      ['Captain Thandi Mokoena', 'All units, ease off! Bring him in, but nobody rams that car.', { if: 'trust:kss' }],
      ['Auntie Palesa', 'Don’t look at the fire, Sbu. Look at the road. Go!'],
      ['Auntie Palesa', 'Mandla has a workshop in Meadowlands, past Dube. Drive in, switch off and wait. Nobody looks for a car in a workshop.'],
    ],
    outro: [
      ['Captain Thandi Mokoena', 'The tip came from a phone registered to a Copper Kings scrapyard. All units, stand down. Maseko is not our arsonist.', { if: 'trust:kss' }],
      ['Sbu', 'Thanks, Captain.', { if: 'trust:kss' }],
      ['Captain Thandi Mokoena', 'Don’t thank me. Find me Chrome.', { if: 'trust:kss' }],
      ['Bra Zakes', 'Fourteen people saw a copper car leave your yard before the fire. Not one of them will talk to the KSS.', { if: 'trust:street' }],
      ['Sbu', 'But they’ll talk to me.', { if: 'trust:street' }],
      ['Bra Zakes', 'They’ll talk to you.', { if: 'trust:street' }],
      [null, 'Sbu sleeps in the taxi. In the morning there are forty people in the yard with brooms.'],
    ],
  },
  {
    id: 'benefit', act: 3, title: 'Benefit night', place: 'Pretoria • 21:00', short: 'The benefit', track: 1, pace: 64, prize: 750000,
    reward: 'Four new lifts',
    story: 'Zee and Lerato have put together a benefit race on the Jacaranda Run. Every rand of the purse goes to rebuilding Maseko Motor Works. Chrome has sent a driver to take it: Steel, the Copper Kings’ new enforcer, in a car with no number plates.',
    quote: '“Every rand in this purse has a name on it, Sbu. Don’t you dare lose it.”', speaker: 'Lerato',
    result: 'Steel finishes second and leaves without shaking hands. The purse buys four new lifts. Zee paints the first one matt black and refuses to discuss it.',
    intro: [
      ['Zee Dube', 'Tembisa raised money. Soweto raised money. Even Pretoria raised money, and Pretoria doesn’t like anybody.'],
      ['Lerato', 'Every rand in this purse has a name on it, Sbu. Don’t you dare lose it.'],
      [null, 'A car with no number plates rolls onto the grid. The driver does not take off his helmet.'],
      ['Steel', 'Chrome says hello. He says the purse is his.'],
      ['Sbu', 'And who are you?'],
      ['Steel', 'They call me Steel. Fuse was soft. I’m not.'],
    ],
    outro: [
      ['Zee Dube', 'Gone. No handshake, nothing. Rude.'],
      ['Lerato', 'Four new lifts, Sbu, and money left over for tools.'],
      ['Fuse', 'Maseko, listen. Steel runs the copper yard in Alrode now. Tonight a Kings truck broke down in City Deep with a cable drum on the back.'],
    ],
  },
  {
    id: 'tow', act: 3, title: 'Tow rope', place: 'City Deep • 04:30', short: 'The evidence', roam: 'tow', vehicle: 3, heat: 2, prize: 300000,
    reward: 'Proof on air', goal: 'Get the cable drum to the radio studio in Newtown',
    story: 'A Copper Kings truck has broken down beside the railway in City Deep with a cable drum on the back, stamped with the city’s own serial numbers. That drum is proof. A community radio studio in Newtown will put it on air at six, if Sbu can get it there.',
    quote: '“That drum is the whole case, Sbu. Get it on the radio before sunrise.”', speaker: 'Fuse',
    result: 'The drum goes on air at six. Koos Venter stands next to it in the photo with his arms folded, as if he towed it himself.',
    variants: {
      koos: {
        spared: {},
        left: {
          roam: 'tow-hard', heat: 3,
          result: 'The drum goes on air at six, with every serial number read out one by one. Somewhere in Benoni, Koos Venter switches off his radio.',
        },
      },
    },
    intro: [
      [null, 'City Deep, 04:30. A Copper Kings truck has broken down beside the railway. The serial numbers on its cable drum belong to the city.'],
      ['Fuse', 'That drum is the whole case, Sbu. Get it on the radio before sunrise.'],
      ['Koos Venter', 'Maseko. Koos. You pulled me out of that truck in Benoni. I have four yellow bakkies and nothing to do tonight.', { if: 'koos:spared' }],
      ['Sbu', 'Oom Koos. You’re going to help me steal a cable drum?', { if: 'koos:spared' }],
      ['Koos Venter', 'Recover. We recover things. It’s a different word.', { if: 'koos:spared' }],
      ['security radio', 'Jackal units, Mr Chrome pays double tonight. A bakkie with Soweto plates and a cable drum on the back.', { if: 'koos:left' }],
      ['Sbu', 'Koos is working for Chrome now. Of course he is.', { if: 'koos:left', strong: 'Koos is working for Chrome now. Of course he fucking is.' }],
    ],
    outro: [
      [null, 'Six o’clock. A studio in Newtown reads the serial numbers on air, one by one.'],
      ['Koos Venter', 'Put my name on the radio too. Venter. V-E-N-T-E-R.', { if: 'koos:spared' }],
      ['Fuse', 'Every taxi radio in Soweto is playing it. Chrome can’t hide now.'],
      ['Fuse', 'So he’ll move the copper. All of it, tonight, before the KSS gets a warrant for the yard.'],
    ],
  },
  {
    id: 'steel', act: 3, title: 'Copper yard', place: 'Alrode • 22:45', short: 'The yard', foe: 'Steel', hits: 7,
    reward: 'The convoy’s route',
    story: 'Steel runs the Copper Kings’ yard in Alrode, where the stolen cable is stripped and loaded. Sbu walks in through the front gate to stop the trucks before they leave.',
    quote: '“Walking in through the front gate, Maseko? Brave or stupid?”', speaker: 'Steel',
    result: 'Steel ends up sitting in a puddle of cutting oil. The yard is empty: the trucks left an hour ago. On his desk is their route, written on the back of a betting slip.',
    intro: [
      [null, 'Alrode, 22:45. Inside the fence, stripped copper glows like gold under the floodlights.'],
      ['Steel', 'Walking in through the front gate, Maseko? Brave or stupid?'],
      ['Sbu', 'Mechanic. We always come in through the front.'],
      ['Captain Thandi Mokoena', 'Maseko, the warrant is an hour away. Do not go in there.', { if: 'trust:kss' }],
      ['Sbu', 'Then I’ll see you in an hour, Captain.', { if: 'trust:kss' }],
      ['Bra Zakes', 'Forty taxis are parked across every road out of Alrode, my boy. Nobody leaves unless we say so.', { if: 'trust:street' }],
      ['Steel', 'Fuse was soft. I’m not.'],
    ],
    outro: [
      ['Steel', 'Too late, mechanic. The trucks left an hour ago.'],
      [null, 'On Steel’s desk, on the back of a betting slip: Elsburg, then Boksburg, then the highway at three.'],
      ['Sbu', 'Six trucks. Every drum Chrome has.'],
      ['Colonel Dlamini', 'Mr Maseko. Captain Mokoena gave me your number a year ago. I never used it. Tonight I think I will.'],
    ],
  },
  {
    id: 'convoy', act: 3, title: 'Last convoy', place: 'Elsburg • 02:50', short: 'The convoy', roam: 'convoy', heat: 3, prize: 2000000,
    reward: 'Chrome’s copper', goal: 'Catch the convoy at Boksburg',
    story: 'Chrome’s last convoy is carrying every drum of copper the Copper Kings stole, east towards the highway. Task Force Ndlovu is on the road, the KSS is on the road, and so is Sbu. Catch the convoy at Boksburg before it disappears.',
    quote: '“Tonight, son, everything on that road is my problem. Including you.”', speaker: 'Colonel Dlamini',
    result: 'The convoy stops at Boksburg with an armoured car in front and Sbu’s bumper behind. Colonel Dlamini counts the drums himself. Chrome is not in any of the trucks.',
    variants: {
      trust: {
        kss: {},
        street: {
          roam: 'convoy-hot', heat: 4,
          result: 'The convoy stops at Boksburg, boxed in by forty taxis and one very angry colonel. Every drum is there. Chrome is not.',
        },
      },
    },
    intro: [
      [null, 'Elsburg, 02:50. A storm. Six trucks and every drum of copper the Copper Kings have taken, heading east.'],
      ['army radio', 'Ndlovu actual, eagle has the convoy on thermal. Six trucks, eastbound.'],
      ['Colonel Dlamini', 'Tonight, son, everything on that road is my problem. Including you.'],
      ['Captain Thandi Mokoena', 'Your plate is on my green list tonight, Maseko. Don’t make me take it off.', { if: 'trust:kss' }],
      ['KSS control', 'All units, the Soweto car is in the convoy area. Treat it as hostile.', { if: 'trust:street' }],
      ['Sbu', 'Four stars and the Kings on my bumper. Auntie is going to kill me.', { if: 'trust:street' }],
      ['Fuse', 'Boksburg, Sbu. If they reach the highway, it’s gone.'],
    ],
    outro: [
      ['Colonel Dlamini', 'Six trucks. Every drum. Not bad for a mechanic.'],
      ['Sbu', 'Where’s Chrome?'],
      ['Fuse', 'Not with the trucks. Maseko, he’s posted a video. He’s challenging you. Soweto Rush, tomorrow night, in the dark. Winner takes the ranks.'],
      ['Sbu', 'He wants a race.'],
      ['Auntie Palesa', 'Then give him one. And then give him to the police.'],
    ],
  },
  {
    id: 'lights', act: 3, title: 'Lights on', place: 'Soweto • 23:00', short: 'The last race', track: 2, pace: 67, prize: 10000000,
    reward: 'Lights on',
    story: 'Chrome has challenged Sbu to one last race on the Soweto Rush, through streets that have been dark for a week. If Chrome wins, the Copper Kings take the ranks. If Sbu wins, Chrome walks to the KSS himself. All of Soweto is on the pavements with candles.',
    quote: '“Nobody turns down a sure thing, Maseko. So let’s see how sure you are.”', speaker: 'Chrome',
    result: 'Sbu crosses the line first. Chrome drives straight into Captain Mokoena’s roadblock and puts his hands on the roof. As the cuffs click, the streetlights of Soweto come back on, one street at a time.',
    variants: {
      trust: {
        kss: {},
        street: {
          result: 'Sbu crosses the line first. Chrome tries to run, but a hundred taxis close every road around the course and hold him there until the KSS arrives. As the cuffs click, the streetlights of Soweto come back on, one street at a time.',
        },
      },
    },
    intro: [
      [null, 'Soweto, 23:00. Seven nights in the dark. Tonight every pavement from Orlando to Kliptown is lined with candles.'],
      ['Chrome', 'Maseko. I waited two years for this.'],
      ['Sbu', 'You burned my workshop, Chrome. You left the gogos in the dark.'],
      ['Chrome', 'Business. Nobody turns down a sure thing, Maseko. So let’s see how sure you are.'],
      ['Bra Zakes', 'Every taxi in Soweto is parked around this course. Whatever happens, he’s not going anywhere.'],
      ['Auntie Palesa', 'Sbu. Win it. Then come home. I have bread.'],
    ],
    outro: [
      ['Captain Thandi Mokoena', 'Hands on the roof, Chrome. You are under arrest for theft of public cables, arson, and being a very bad loser.', { if: 'trust:kss' }],
      ['Bra Zakes', 'Hold him, boys! Nobody touches him, nobody lets him go. Somebody phone the KSS. Yes, I said the KSS.', { if: 'trust:street' }],
      [null, 'As the cuffs click, the streetlights come on. One street. Then another. Then all of Soweto at once.'],
      ['Auntie Palesa', 'Look at that. Light.'],
      ['Sbu', 'Told you I’d bring something home, Auntie.'],
    ],
  },
]

// The open-world drives that chapters name with `roam`. world.js merges these into its MISSIONS.
// start: [latitude, longitude, heading in degrees (optional, 0 north, 90 east)] of a street, facing the way the route leaves; stops: [name, latitude, longitude], every point on a drivable street.
// Each leg was planned with navigation.js planLeg against pack e59d4c36db61 (tests/saga.test.mjs checks them again).
// heat: the stars the KSS chase starts at; with no stops, the drive is won when the chase is lost. hunt: Copper Kings
// cars after the player (the hunters pursuit). taken: Jackal Recovery follows the car. hours, weather: the clock and
// sky at the start. dark: the streetlights are out (Act III).
export const missions = {
  repo: {
    title: 'Repo men', limit: 420, vehicle: 3, start: [-26.21778, 28.16625, 315], heat: 1, taken: true, hours: 6.75, weather: 'cloudy',
    brief: 'Jackal Recovery wants this bakkie. Get it to its owner in Primrose before they box you in.',
    stops: [['Primrose', -26.18421, 28.1601]],
  },
  closure: {
    title: 'Roads closed', limit: 480, start: [-26.20801, 28.04088], heat: 7, hours: 2.33, weather: 'clear',
    brief: 'Seven stars and every road out of the ring is closed. Break the line of sight and lose every unit.',
  },
  ndlovu: {
    title: 'Task Force Ndlovu', limit: 600, start: [-25.9866, 28.13861], heat: 8, hours: 3.67, weather: 'clear',
    brief: 'Eight stars. Armour, a thermal camera in the sky and roadblocks that do not move. Disappear.',
  },
  blackout: {
    title: 'Lights out', limit: 720, vehicle: 0, start: [-26.23497, 27.92495, 214], hours: 20.17, weather: 'clear', dark: true,
    brief: 'Paraffin, candles and blankets for the gogos. Orlando West, Dube, then Jabavu.',
    stops: [['Vilakazi Street, Orlando West', -26.23864, 27.90858], ['Dube', -26.23615, 27.88998], ['Jabavu', -26.24685, 27.8729]],
  },
  'witness-kss': {
    title: 'The witness', limit: 480, start: [-26.20302, 28.008, 280], hunt: 2, hours: 23.5, weather: 'rain',
    brief: 'Two Copper Kings cars are behind you. Get Fuse to KSS Central in Marshalltown. Lose them through Braamfontein.',
    stops: [['Braamfontein', -26.19286, 28.03489], ['KSS Central, Marshalltown', -26.20801, 28.04088]],
  },
  'witness-street': {
    title: 'The witness', limit: 480, start: [-26.20302, 28.008, 280], hunt: 2, hours: 23.5, weather: 'rain',
    brief: 'Two Copper Kings cars are behind you. Get Fuse to the yard in Riverlea by way of Langlaagte.',
    stops: [['Langlaagte', -26.20498, 27.99499], ['The yard, Riverlea', -26.21899, 27.977]],
  },
  ashes: {
    title: 'Ashes', limit: 600, start: [-26.23497, 27.92495, 214], heat: 3, hours: 1.5, weather: 'clear', dark: true,
    brief: 'The KSS thinks you burned your own workshop. Get past Dube to Mandla’s workshop in Meadowlands, park inside and lie low.',
    stops: [['Dube', -26.23615, 27.88998], ['Mandla’s workshop, Meadowlands', -26.21616, 27.87051]],
  },
  'ashes-hot': {
    title: 'Ashes', limit: 660, start: [-26.23497, 27.92495, 214], heat: 4, hours: 1.5, weather: 'clear', dark: true,
    brief: 'The KSS thinks you burned your own workshop, and nobody is calling them off. Get past Dube to Mandla’s workshop in Meadowlands and lie low.',
    stops: [['Dube', -26.23615, 27.88998], ['Mandla’s workshop, Meadowlands', -26.21616, 27.87051]],
  },
  tow: {
    title: 'Tow rope', limit: 600, vehicle: 3, start: [-26.22835, 28.07567, 31], heat: 2, hunt: 1, hours: 4.5, weather: 'cloudy',
    brief: 'The cable drum is on the back. Koos’s bakkies are keeping the Kings busy. Jeppestown, then the studio in Newtown.',
    stops: [['Jeppestown', -26.20502, 28.064], ['Radio studio, Newtown', -26.20223, 28.0312]],
  },
  'tow-hard': {
    title: 'Tow rope', limit: 600, vehicle: 3, start: [-26.22835, 28.07567, 31], heat: 3, hunt: 2, taken: true, hours: 4.5, weather: 'cloudy',
    brief: 'The cable drum is on the back, and Jackal Recovery is working for Chrome. Jeppestown, then the studio in Newtown.',
    stops: [['Jeppestown', -26.20502, 28.064], ['Radio studio, Newtown', -26.20223, 28.0312]],
  },
  convoy: {
    title: 'Last convoy', limit: 840, start: [-26.24698, 28.19605, 152], heat: 3, hours: 2.83, weather: 'storm',
    brief: 'The convoy is heading east. Follow it past Bluebell Street and catch it at Boksburg.',
    stops: [['Bluebell Street', -26.23024, 28.22801], ['The convoy, Boksburg', -26.21205, 28.25943]],
  },
  'convoy-hot': {
    title: 'Last convoy', limit: 900, start: [-26.24698, 28.19605, 152], heat: 4, hunt: 1, hours: 2.83, weather: 'storm',
    brief: 'Four stars and climbing, the Copper Kings riding shotgun, and the army on the same road. Follow the convoy past Bluebell Street and catch it at Boksburg.',
    stops: [['Bluebell Street', -26.23024, 28.22801], ['The convoy, Boksburg', -26.21205, 28.25943]],
  },
}

// ---- choices, variants and the ending -------------------------------------------------------------
export const flagKeys = Object.keys(choices)

// The chapter an open-world drive belongs to: a chapter's own roam, or a variant's (witness-street is The witness).
// world.js runs drives by mission id; the sound stage plays the chapter's voiced lines from it.
export function chapterOf(mission) {
  if (!mission) return null
  for (const c of chapters) {
    if (c.roam === mission) return c.id
    for (const options of Object.values(c.variants ?? {}))
      for (const v of Object.values(options ?? {})) if (v?.roam === mission) return c.id
  }
  return null
}
// A chapter as it plays with these choices made: its variant fields over its own.
export function resolve(chapter, flags = {}) {
  if (!chapter?.variants) return chapter
  let out = chapter
  for (const [key, by] of Object.entries(chapter.variants)) {
    const v = by[flags[key]]
    if (v && Object.keys(v).length) out = { ...out, ...v }
  }
  return out
}
// The choice keys a chapter needs before it can be played.
export const needs = (chapter) => Object.keys(chapter?.variants ?? {})
// Whether a scene line is shown with these choices.
export function shown(line, flags = {}) {
  const cond = line[2]?.if
  if (!cond) return true
  const [key, value] = cond.split(':')
  return flags[key] === value
}
// The text of a scene line at this voice rating.
export const spoken = (line, rating = 'strong') => (rating === 'strong' && line[2]?.strong) || line[1]

export function ending(flags = {}) {
  const kss = flags.trust !== 'street', spared = flags.koos !== 'left'
  return {
    title: kss ? 'Clean hands' : 'Kasi legend',
    place: 'Soweto • 06:00',
    text: [
      'A year later, the lights in Soweto stay on. The copper is back in the ground, and Chrome is waiting for his trial.',
      kss
        ? 'Captain Mokoena keeps one photo on her wall now: Sbu shaking her hand at the Maseko Cup. Twice a month he teaches her Kestrels to take a corner, while Colonel Dlamini takes notes.'
        : 'The KSS still has Sbu’s photo on the wall, but nobody has been sent to find him in a year. The ranks look after their own, and every taxi driver in Soweto knows his number.',
      spared
        ? 'Jackal Recovery’s yellow bakkies tow every broken car in Soweto to Maseko Motor Works, and Koos Venter tells everyone it was his idea.'
        : 'Koos Venter still writes down Sbu’s plate whenever he sees it. Sbu waves every time.',
      'Maseko Motor Works has five lifts, fourteen salaries and a racing school for young mechanics. The first toolbox still lives under the front desk, next to a loaf of bread.',
    ].join(' '),
    quote: '“That first forty rand? Best money I ever spent.”',
    speaker: 'Sbu',
  }
}

// ---- The court branch: busted at the first race ---------------------------------------------------------
// The KSS raids the rank race of chapter 'fare' with `court.raid` units. A bust there does not just say
// "Try again": Sbu goes to the cells and to court. If every unit of the raid was on him when he was caught
// (max stars: he ran from all of it), Lieutenant Mokoena offers a deal, the one choice of `court.deal`: drive
// for the KSS (blueside.js) and the charges are withdrawn, or refuse and take the magistrate's fine. A bust
// with units still to come is a first offence: a fine and a suspended sentence. Either way the chapter is
// replayed as before; the court never moves the chapter count, and a case is kept with blueside.js.
//
// The host (game.js, world.js) works out `stars` and `top` its own way:
//   arcade sprint   stars: raid units that have joined the chase (mode no longer 'wait'); top: the raid's units
//   open world      stars: the chase's stars; top: the most the race allows (roam.js Pursuit TOP)
// courtCase() picks the scenes; the deal's choice adds its own; story.js plays them with cutscene.js.
//
// Scenes are cut scenes: { set, title, cast, lines }. set is a cutscene.js set (court, cell, sweetshop,
// world: the game's own scene round the car, only where there is one). Lines are [speaker, text, opts] as
// in the chapters, with opts { shot, pose, wait, strong }: shot is one of the set's shot ids.
// Fines are taken with wallet.fine(), which never takes more than Sbu has: the aunt pays the rest.
export const court = {
  from: 'fare',
  raid: 2,
  fine: 3000,
  refused: 5000,
  again: 6000,
  ended: 6000,
  deal: {
    prompt: 'Lieutenant Mokoena offers a deal: drive for the KSS, and the charges go away.',
    options: [
      { value: 'taken', label: 'Take the deal', hint: 'Five KSS jobs on probation. The charges are withdrawn.', scene: 'court-taken' },
      { value: 'refused', label: 'Take your chances upstairs', hint: 'A fine and a suspended sentence. The street stays yours.', scene: 'court-refused' },
    ],
  },
  // Secondary Act-II Probation Entry for clean Ch.1 winners after Homecoming.
  probationDeal: {
    prompt: 'Captain Mokoena offers a clean-record probation secondment to the KSS Kestrels.',
    options: [
      { value: 'taken', label: 'Accept KSS Probation', hint: 'Opens the Blue Side without a criminal charge on your name.', scene: 'probation-taken' },
      { value: 'refused', label: 'Stay independent', hint: 'Keep the workshop and the streets free of badges.', scene: 'probation-refused' },
    ],
  },
  // The card story.js shows after the last scene.
  result: {
    deal: 'The charges are withdrawn. The KSS expects Sbu in Marshalltown on Monday at six.',
    refused: 'Fined R5,000, six months suspended. The street is still his, for now.',
    fine: 'Fined R3,000, three months suspended. The rank race goes on without the KSS knowing his name. Yet.',
    again: 'Fined R6,000. The magistrate knows his name now.',
    blue: 'The lieutenant makes it go away. Once.',
    probation: 'Clean-record KSS probation active. Captain Mokoena expects Sbu in Marshalltown.',
    independent: 'Sbu keeps his hands on the spanners and stays independent.',
  },
}
export const PROBATION_AFTER = 'homecoming'

const LT = 'Lieutenant Thandi Mokoena', CPT = 'Captain Thandi Mokoena'
export const scenes = {
  // Only where the bust happens in the open world: the arrest at the car.
  'court-arrest': {
    set: 'world', title: { title: 'The rank, Orlando', sub: '05:31' }, cast: { [LT]: 'officer' },
    lines: [
      [null, 'Two KSS units, one minibus taxi, and nowhere left to drive.', { shot: 'high' }],
      [LT, 'Engine off. Hands on the wheel where I can see them. Slowly.'],
      ['Sbu', 'It’s my aunt’s taxi, Lieutenant. Please don’t scratch it.'],
      [LT, 'You put two of my units in a ditch, and you are worried about the paint?'],
    ],
  },
  'court-cell': {
    set: 'cell', title: { title: 'KSS station, Orlando', sub: 'Interview room 2 • 06:40' }, cast: { [LT]: 'officer' },
    lines: [
      [null, 'Auntie Palesa’s Vaya 16 stands in the KSS yard, with a ticket under the wiper.', { shot: 'cctv' }],
      [LT, 'Sbu Maseko. Twenty-four. Mechanic, Orlando. No record, until this morning.'],
      ['Sbu', 'It was one race, Lieutenant. Forty rand to enter.'],
      [LT, 'One race. Two units. A minibus taxi through Orlando at twice the limit, at half past five in the morning.'],
      ['Sbu', 'The Vaya doesn’t do twice the limit. Not uphill.'],
      [LT, 'Tell it to the magistrate. You are on the roll at nine.', { pose: 'fold' }],
      [null, 'She leaves a folder on the table. Sbu does not touch it. The camera in the corner watches him not touching it.', { shot: 'mirror' }],
    ],
  },
  'court-hearing': {
    set: 'court', title: { title: 'Regional court', sub: 'Courtroom 4 • 09:00' }, cast: { [LT]: 'captain', 'Auntie Palesa': 'gallery1' },
    lines: [
      ['Court clerk', 'All rise. The court is in session, Magistrate Mthembu presiding.'],
      ['Magistrate Mthembu', 'Be seated. Case four on the roll: the State against Sbu Maseko. Reckless driving, and failing to stop for the KSS.'],
      ['Prosecutor Mahlangu', 'Your worship, the accused raced a minibus taxi on a public road and led two KSS units through Orlando before he was boxed in at the rank.'],
      ['Mr Seabi', 'My client has no previous convictions, your worship. He works. He supports his aunt. And the taxi came back without a scratch.'],
      ['Magistrate Mthembu', 'Without a scratch. The KSS vehicles were less fortunate, I read.'],
      ['Sbu', 'They drove into me, your worship.', { pose: 'still' }],
      ['Mr Seabi', 'My client means that he regrets the whole morning, your worship.'],
      [null, 'In the gallery, Auntie Palesa holds a loaf of bread on her lap like a handbag.', { shot: 'gallery' }],
    ],
  },
  'court-fine': {
    set: 'court', title: null, cast: { 'Auntie Palesa': 'gallery1' },
    lines: [
      ['Magistrate Mthembu', 'A first offence. And when the KSS boxed you in, Mr Maseko, you stopped. That counts for something.'],
      ['Magistrate Mthembu', 'A fine of R3,000, and three months suspended for a year. Race at a track, Mr Maseko. Not at a taxi rank.'],
      ['Sbu', 'I don’t have R3,000, your worship. I had forty rand this morning.'],
      ['Auntie Palesa', 'I will pay it, your worship. He will pay me back. A loaf at a time.'],
      ['Magistrate Mthembu', 'The court thanks the aunt. Next case.'],
    ],
  },
  // Every unit was on him: the lieutenant asks for ten minutes.
  'court-recess': {
    set: 'court', title: null, cast: { [LT]: 'captain-up' },
    lines: [
      [LT, 'Your worship, before sentence: may the KSS speak to the accused? Ten minutes.'],
      ['Prosecutor Mahlangu', 'The State has no objection, your worship.'],
      ['Magistrate Mthembu', 'Ten minutes, Lieutenant. Not eleven.'],
      [null, 'Down the stairs, into a room with one table and no windows.', { shot: 'door' }],
    ],
  },
  'court-offer': {
    set: 'cell', title: { title: 'Under the court', sub: '09:40' }, cast: { [LT]: 'officer' },
    lines: [
      [null, 'The lieutenant puts a folder on the table and does not open it.', { shot: 'wide' }],
      [LT, 'Two units on you, and you ran from both of them in a taxi. I have drivers with ten years who could not do that.'],
      ['Sbu', 'Is this the part where you say well done?'],
      [LT, 'This is the part where I make an offer, once. The State withdraws the charges. You drive for the KSS.'],
      ['Sbu', 'Drive what?'],
      [LT, 'Raid teams to the door before the stock moves. Runners off the road before they reach a front. Five jobs on probation. Fail three and we go back upstairs.'],
      ['Sbu', 'And if I say no?'],
      [LT, 'Then Magistrate Mthembu decides. He has a long roll today, and he does not like taxis.', { pose: 'fold' }],
    ],
  },
  'court-taken': {
    set: 'court', title: null, cast: { [LT]: 'captain-up', 'Auntie Palesa': 'gallery1' },
    lines: [
      ['Prosecutor Mahlangu', 'Your worship, by agreement with the KSS, the State withdraws the charges against the accused.'],
      ['Magistrate Mthembu', 'By agreement. I hope the KSS knows what it is getting. Mr Maseko, you are free to go. Do not come back.'],
      ['Sbu', 'Yes, your worship. Thank you, your worship.'],
      [LT, 'Monday, six o’clock, Marshalltown. Bring your own car. My drivers are never late.'],
      ['Auntie Palesa', 'The police? You? Hhayi. Wait until the rank hears about this.'],
      ['Sbu', 'The rank will not hear about this, Auntie.', { shot: 'dock-close' }],
    ],
  },
  'court-refused': {
    set: 'court', title: null, cast: { [LT]: 'captain-up', 'Auntie Palesa': 'gallery1' },
    lines: [
      [LT, 'Your worship, the KSS has nothing further. The accused prefers your judgement to mine.'],
      ['Magistrate Mthembu', 'Brave. Reckless driving and failing to stop: a fine of R5,000, and six months suspended for three years.'],
      ['Magistrate Mthembu', 'If I see you in this court again, Mr Maseko, those six months will not be suspended.'],
      ['Auntie Palesa', 'I will pay it, your worship. He will pay me back. A loaf at a time.'],
      [LT, 'The offer was once, Maseko. I hope the rank is worth it.'],
    ],
  },
  // A second bust at the rank race, off the blue side.
  'court-again': {
    set: 'cell', title: { title: 'KSS station, Orlando', sub: 'Interview room 2' }, cast: { [LT]: 'officer-up' },
    lines: [
      [LT, 'Maseko. Again. Same rank, same taxi, same lieutenant.'],
      ['Sbu', 'Different morning.'],
      [LT, 'And a bigger fine: R6,000, and the magistrate knows your name now. Go home and fix tyres.', { pose: 'fold' }],
    ],
  },
  // A bust at the rank race while on the blue side.
  'court-again-blue': {
    set: 'cell', title: { title: 'KSS station, Orlando', sub: 'Interview room 2' }, cast: { [LT]: 'officer-up' },
    lines: [
      [LT, 'One of my drivers, boxed in at a street race. By my own units.'],
      ['Sbu', 'In my defence, they’re very good. Somebody trained them.'],
      [LT, 'I will make this go away, once. The next time, you explain it to the magistrate yourself.', { pose: 'fold' }],
    ],
  },
  // Probation failed: three KSS jobs lost before the fifth was done.
  'blue-ended': {
    set: 'cell', title: { title: 'KSS, Marshalltown', sub: 'The deal' }, cast: { [LT]: 'officer' },
    lines: [
      [LT, 'Three jobs on probation, three failures. I put my name on you, Maseko.'],
      ['Sbu', 'The runner had a head start…'],
      [LT, 'The deal is off. The charges are back, and the fine is R6,000. The next time a race calls you, let it ring.', { pose: 'fold' }],
    ],
  },
  // The blue side's ranks (blueside.js BLUE.ranks 1 to 5), after the job that earns each. In the open world,
  // round the car. From Kestrel on, the lieutenant is a captain.
  'blue-rank-1': {
    set: 'world', title: { title: 'Driver', sub: 'KSS • the blue side' }, cast: { [LT]: 'officer' },
    lines: [
      [LT, 'Two jobs and no complaints. The raid team says you drive like you are late for your own wedding.'],
      ['Sbu', 'Is that good?'],
      [LT, 'For them, yes. You get a radio now. Listen more than you talk.'],
    ],
  },
  'blue-rank-2': {
    set: 'world', title: { title: 'Pursuit driver', sub: 'KSS • probation over' }, cast: { [LT]: 'officer' },
    lines: [
      [LT, 'Five jobs. Probation is over, and the charges stay withdrawn for good.'],
      ['Sbu', 'So I can go back to the rank?'],
      [LT, 'You can. Or you can chase cable bakkies at night for better money. Your choice, Maseko. It always was.'],
    ],
  },
  'blue-rank-3': {
    set: 'world', title: { title: 'Kestrel', sub: 'KSS • the blue side' }, cast: { [CPT]: 'officer' },
    lines: [
      [null, 'There are new pips on the lieutenant’s shoulders.', { shot: 'officer' }],
      [CPT, 'Captain, Maseko. Your raids did that. Don’t let it go to your head.'],
      ['Sbu', 'Too late. Does this make me a Kestrel?'],
      [CPT, 'It makes the Kestrels drive with you. Some of them are not happy about it.'],
    ],
  },
  'blue-rank-4': {
    set: 'world', title: { title: 'Tactical driver', sub: 'KSS • the blue side' }, cast: { [CPT]: 'officer' },
    lines: [
      [CPT, 'Tactical wants you for the counting rooms. Big doors, heavy cars, and people who do not like visitors.'],
      ['Sbu', 'And my aunt thinks I fix tyres in Marshalltown.'],
      [CPT, 'You do. Ours. Every one you have burst.'],
    ],
  },
  'blue-rank-5': {
    set: 'world', title: { title: 'Task force liaison', sub: 'KSS • the blue side' }, cast: { [CPT]: 'officer' },
    lines: [
      [CPT, 'Colonel Dlamini asked for you by name. Task Force Ndlovu needs a driver who knows the streets the maps forget.'],
      ['Sbu', 'The army? Captain, a year ago I was racing for forty rand.'],
      [CPT, 'And now the army is asking. That forty rand was the best bet you ever made, Maseko. Even though you lost it.'],
    ],
  },
  // The candy-shop front (networks.js): the street side's sweet runs, and the blue side's raid on the shop.
  'sweets-first': {
    set: 'sweetshop', title: { title: 'Lekker Lekker Sweets', sub: 'Orlando West • 16:20' },
    lines: [
      [null, 'A sweet shop with a hand-painted sign, a fridge that hums too loud and a back room behind a curtain.', { shot: 'front' }],
      ['Mama Sugar', 'You are the new driver? Lucky says you drive fast and talk slow.'],
      ['Sbu', 'Lucky says a lot of things, Mama.'],
      ['Mama Sugar', 'Take the box. Do not open it. Deliver it where the paper says, and come straight back.'],
      [null, 'Sweets on top.', { shot: 'jars' }],
      ['Mama Sugar', 'If the KSS stops you, you bought sweets for a party. A very big party.', { pose: 'fold' }],
    ],
  },
  'sweets-paid': {
    set: 'sweetshop', title: { title: 'Lekker Lekker Sweets', sub: 'Orlando West' },
    lines: [
      ['Mama Sugar', 'Three boxes, three parties, no questions. Here. Count it outside, not in my shop.'],
      ['Lucky', 'Mama, a KSS car went past twice. Slowly.', { shot: 'street' }],
      ['Mama Sugar', 'Then the next box goes out the back, and the sweets go on top of the sweets.'],
    ],
  },
  'sweets-lost': {
    set: 'sweetshop', title: { title: 'Lekker Lekker Sweets', sub: 'Orlando West' },
    lines: [
      ['Mama Sugar', 'The KSS has my box, and you still have your car. That is the wrong way round.'],
      ['Sbu', 'They searched the whole boot, Mama. The sweets did not fool them.'],
      ['Mama Sugar', 'Then you owe me a box. Drive two more for nothing, and we are square.', { pose: 'fold' }],
    ],
  },
  'sweets-raid': {
    set: 'sweetshop', title: { title: 'Lekker Lekker Sweets', sub: 'KSS raid • 06:00' }, cast: { [LT]: 'buyer', Sbu: 'street' },
    lines: [
      [null, 'Four officers, one warrant, and a sweet shop that opens early for once.', { shot: 'front' }],
      [LT, 'KSS. We have a warrant for the back room. Step away from the counter, please.'],
      ['Mama Sugar', 'For sweets? You bring a warrant for sweets?'],
      [LT, 'For what is under the sweets.', { shot: 'curtain' }],
      ['Mama Sugar', 'And you, driver. I know that car. You will never get a sweet from me again.'],
      ['Sbu', 'I never liked your sweets, Mama.'],
    ],
  },
  // Act-II clean-record probation entry (for players who beat Ch.1 cleanly without going to court).
  'probation-offer': {
    set: 'cell', title: { title: 'KSS Central, Marshalltown', sub: 'After the Maseko Cup' }, cast: { [CPT]: 'officer' },
    lines: [
      [CPT, 'You beat every car on the grid and still stopped at my roadblock on purpose.'],
      ['Sbu', 'You said win it clean, Captain.'],
      [CPT, 'Which is why your file is empty. I need a driver on probation for the Kestrels, no charges hanging over him.'],
      ['Sbu', 'You are offering me a badge after a year of chasing me?'],
      [CPT, 'I am offering you five probation drives. Say yes and Marshalltown opens its gate.'],
    ],
  },
  'probation-taken': {
    set: 'cell', title: { title: 'KSS Central, Marshalltown', sub: 'Probation signed' }, cast: { [CPT]: 'officer-up' },
    lines: [
      ['Sbu', 'Five drives. No dirty work, and my aunt’s workshop stays out of it.'],
      [CPT, 'Agreed. Monday morning, Marshalltown. Welcome to the blue side, Maseko.'],
      ['Sbu', 'Don’t tell Bra Zakes.'],
    ],
  },
  'probation-refused': {
    set: 'cell', title: { title: 'KSS Central, Marshalltown', sub: 'No badge' }, cast: { [CPT]: 'officer' },
    lines: [
      ['Sbu', 'I fix cars, Captain. I don’t wear a badge.'],
      [CPT, 'Fair enough. Keep it clean out there, Maseko. The door stays open if you change your mind.'],
      ['Sbu', 'See you at the next Maseko Cup.'],
    ],
  },
}

export function allEndings() {
  const out = []
  for (const koos of ['spared', 'left'])
    for (const trust of ['kss', 'street']) out.push({ flags: { koos, trust }, ending: ending({ koos, trust }) })
  return out
}
// Secondary Act-II Probation Entry into KSS Blue Side for clean Ch.1 winners after Homecoming.
export function probationOffer({ progress = 0, joined = false, ended = false, cases = 0 } = {}) {
  const need = chapters.findIndex((c) => c.id === PROBATION_AFTER) + 1
  if (progress < need || joined || ended || cases > 0) return null
  return { scene: 'probation-offer', deal: court.probationDeal }
}
export function probationOutcome(value) {
  const o = court.probationDeal.options.find((x) => x.value === value)
  if (!o) return null
  const join = value === 'taken'
  return { scene: o.scene, join, result: join ? court.result.probation : court.result.independent }
}

// What a bust means. chapter: the chapter's id; busted; stars and top as above; world: the host can play a
// 'world' scene (an open-world bust); record: blueside.js summary() plus its `cases`. Returns null when the
// court has nothing to do with it, else { verdict, scenes, fine, deal } where deal says court.deal is asked
// after the scenes (its option adds its own scene and fine).
export function courtCase({ chapter, busted = false, stars = 0, top = 1, world = false, record = {} } = {}) {
  if (chapter !== court.from || !busted) return null
  const arrest = world ? ['court-arrest'] : []
  if (record.cases > 0) {
    const blue = !!record.joined
    return { verdict: blue ? 'blue' : 'again', scenes: [...arrest, blue ? 'court-again-blue' : 'court-again'], fine: blue ? 0 : court.again, deal: false }
  }
  const max = top > 0 && stars >= top
  return max
    ? { verdict: 'deal', scenes: [...arrest, 'court-cell', 'court-hearing', 'court-recess', 'court-offer'], fine: 0, deal: true }
    : { verdict: 'fine', scenes: [...arrest, 'court-cell', 'court-hearing', 'court-fine'], fine: court.fine, deal: false }
}
// The deal's answer: { scene, join, fine, result }.
export function dealOutcome(value) {
  const o = court.deal.options.find((x) => x.value === value)
  if (!o) return null
  const join = value === 'taken'
  return { scene: o.scene, join, fine: join ? 0 : court.refused, result: join ? court.result.deal : court.result.refused }
}
// The scene that marks a blue-side rank (1..5), or null.
export const rankScene = (rank) => scenes['blue-rank-' + rank] ? 'blue-rank-' + rank : null
// Voice ids: append lines to a scene, never insert or reorder, or the recorded clips no longer match.
// A scene ready for cutscene.js: its lines at this voice rating, and Mokoena by her rank at the time
// (captain: true once the blue side has reached Kestrel, or in the main story's Act II and later).
export function sceneOf(id, { rating = 'strong', captain = false } = {}) {
  const sc = scenes[id]
  if (!sc) return null
  const who = (name) => (captain && name === LT ? CPT : name)
  const cast = Object.fromEntries(Object.entries(sc.cast ?? {}).map(([name, mark]) => [who(name), mark]))
  // A spoken line's voice id is the scene's id and the line's place in it, from 1: court-hearing-3.
  const lines = sc.lines.map((l, i) => [l[0] && who(l[0]), spoken(l, rating), l[0] ? { ...l[2], id: id + '-' + (i + 1) } : { ...l[2] }])
  return { id, set: sc.set, title: sc.title ?? null, cast, lines }
}
