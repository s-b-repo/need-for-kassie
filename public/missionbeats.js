// What happens inside a mission, between the scenes saga.js plays before and after it: who talks to Sbu while
// he drives, races and fights, what he does at a stop, the side goal, the last checkpoint and his replies.
//
//   replies[chapter]    one moment in the intro where the player answers for Sbu (story.js scene)
//   drives[mission]     an open-world story drive (world.js runJob), by mission id
//   sprints[chapter]    a story sprint (game.js frame, through story.during)
//   foes[foe]           a showdown (story.js fight): what the foe does, and what is said
//   jobs[id]            free-roam work (world.js JOBS and LOADS)
//   createDirector()    decides which line is said when. It draws nothing and has its own tests
//   createView()        the line, the stop's progress and the side goal on the screen
//
// A line is [speaker, text] or [speaker, text, { if, strong }], as in saga.js; besides the story's choices,
// 'tone:heart' and 'tone:fire' read how the player has answered so far. These lines are text only: they have no
// recordings. They wait while the sound stage is speaking, so nobody talks over a voiced line.
// The content rules of STORY.md apply here too: nobody and nothing real is named.

const { min, max } = Math

// ---- Sbu's replies ------------------------------------------------------------------------------------
// at: the reply comes before this line of the chapter's intro (counted before choices filter it).
// say: Sbu's line. back: the answer to it. tone: 'heart' keeps the peace, 'fire' does not.
export const replies = {
  fare: { at: 5, options: [
    { tone: 'heart', say: 'One race, Auntie. Then the roof stops leaking.', back: [['Auntie Palesa', 'The roof can leak. You can’t. Remember which one I need.']] },
    { tone: 'fire', say: 'I’m tired of being the one who fixes other people’s cars.', back: [['Auntie Palesa', 'Then drive like it. But don’t come home with only a story.']] },
  ] },
  cut: { at: 6, options: [
    { tone: 'heart', say: 'Go home, Fuse. I don’t want this, and I don’t think you do either.', back: [['Fuse', 'What I want has nothing to do with it. You think Chrome asks me what I want?']] },
    { tone: 'fire', say: 'You want half? Come and take it.', back: [['Fuse', 'Haibo. The mechanic has teeth.']] },
  ] },
  rank: { at: 3, options: [
    { tone: 'heart', say: 'I’ll get them all home, Bra Zakes. That’s the job.', back: [['Bra Zakes', 'That is the job. You’d be surprised how many drivers never work that out.']] },
    { tone: 'fire', say: 'Keep your watch out. I’ll be early.', back: [['Bra Zakes', 'Early! He says early. Ladies and gentlemen, hold your handbags.']] },
  ] },
  sponsor: { at: 5, options: [
    { tone: 'heart', say: 'That workshop would put three people from my street in a job.', back: [['Lerato', 'Then don’t drive for me tonight. Drive for the three.']] },
    { tone: 'fire', say: 'I’ve already picked the colour for the sign.', back: [['Lerato', 'Confident. I like confident. I like winning more.']] },
  ] },
  tail: { at: 4, options: [
    { tone: 'heart', say: 'I’ll lose them clean. Nobody gets hurt over gearbox parts.', back: [['Lerato', 'Good. Side streets, no heroics. Call me when it’s quiet.']] },
    { tone: 'fire', say: 'Let them come. They’re about to learn where the alleys are.', back: [['Lerato', 'Sbu. My parts are in that boot. Impress me at home.']] },
  ] },
  heat: { at: 4, options: [
    { tone: 'heart', say: 'I could just not race. But then he owns me for free.', back: [['Lerato', 'Then make it expensive for him.']] },
    { tone: 'fire', say: 'Five of them. They should have brought ten.', back: [['Lerato', 'Say that again at the finish line.']] },
  ] },
  boss: { at: 5, options: [
    { tone: 'heart', say: 'The rank drivers pay you every Friday. They’ve got children, Chrome.', back: [['Chrome', 'Everybody has children. That is why everybody pays.']] },
    { tone: 'fire', say: 'You’re scared. That’s what this envelope is.', back: [['Chrome', 'Careful. The last man who called me scared walks with a stick.']] },
  ] },
  final: { at: 3, options: [
    { tone: 'heart', say: 'Look at them all. I used to stand on that corner and watch.', back: [['Bra Zakes', 'And some child is standing there now, watching you. So drive properly.']] },
    { tone: 'fire', say: 'Tell them to keep their phones ready. This one goes fast.', back: [['Bra Zakes', 'Ha! They’ve been recording since you parked.']] },
  ] },
  season: { at: 4, options: [
    { tone: 'heart', say: 'You drove all the way from Tembisa to be rude to me? Come in. There’s tea.', back: [['Zee Dube', 'After. I don’t drink with people I’m about to beat.']] },
    { tone: 'fire', say: 'Your left front tyre is flat on one side. You brake too late.', back: [['Zee Dube', '…My cousin said the same thing. I don’t talk to him now.']] },
  ] },
  repo: { at: 5, options: [
    { tone: 'heart', say: 'If your paper is right, oom, I’ll bring it back to you myself.', back: [['Koos Venter', 'Ja, and I’m the tooth mouse. Pas op, laaitie.']] },
    { tone: 'fire', say: 'Your paper is out of date, and so is your bakkie.', back: [['Koos Venter', 'My bakkie has eaten better cars than yours for breakfast.']] },
  ] },
  nest: { at: 6, options: [
    { tone: 'heart', say: 'She’s only doing her job, Zee. I’d chase me too.', back: [['Zee Dube', 'Don’t respect her now. Respect her after the finish.']] },
    { tone: 'fire', say: 'Good. Let the captain get a better photo.', back: [['Zee Dube', 'Smile for it. Chin up. Third gear.']] },
  ] },
  koos: { at: 4, options: [
    { tone: 'heart', say: 'She carries children to school in that taxi, oom. Give it back.', back: [['Koos Venter', 'Everybody has a sad story at my gate. I charge by the day.']] },
    { tone: 'fire', say: 'I’ve already paid. That was your chain.', back: [['Koos Venter', 'That chain was new! My pa gave me that chain!']] },
  ] },
  closure: { at: 5, options: [
    { tone: 'heart', say: 'Auntie, if you’re listening: lock the door, and keep some supper for me.', back: [['Auntie Palesa', 'It’s in the oven. You have until it burns.']] },
    { tone: 'fire', say: 'They closed a whole city for me. I should send flowers.', back: [['Auntie Palesa', 'You should send an apology. Come home!']] },
  ] },
  midnight: { at: 4, options: [
    { tone: 'heart', say: 'Win or lose, Zee, the kota is on me.', back: [['Zee Dube', 'Oh no. You don’t get to be nice before a race. That’s cheating.']] },
    { tone: 'fire', say: 'I know every pothole on this road by name.', back: [['Zee Dube', 'Then introduce me. At two hundred.']] },
  ] },
  ndlovu: { at: 5, options: [
    { tone: 'heart', say: 'Colonel, I never hurt anybody. I’m not going to start tonight.', back: [['Colonel Dlamini', 'I believe you, son. My orders do not ask me what I believe.']] },
    { tone: 'fire', say: 'Then wait, Colonel. I’m not stopping.', back: [['Colonel Dlamini', 'Good. My men were getting bored.']] },
  ] },
  homecoming: { at: 4, options: [
    { tone: 'heart', say: 'Fair is fair, Captain. I’ll stop when it’s done.', back: [['Captain Thandi Mokoena', 'I have heard that from a lot of men in a lot of cars. Surprise me.']] },
    { tone: 'fire', say: 'And when I win, that photo comes off your wall.', back: [['Captain Thandi Mokoena', 'It has been there so long it holds up the plaster. Win first.']] },
  ] },
  blackout: { at: 4, options: [
    { tone: 'heart', say: 'Shout. You’re right to shout. I’ll be back with light.', back: [['protest leader', 'Then we shout until you’re back. Go!']] },
    { tone: 'fire', say: 'The council isn’t coming. So we are.', back: [['protest leader', 'You hear that? The mechanic is coming! Open the road for him!']] },
  ] },
  witness: { at: 4, options: [
    { tone: 'heart', say: 'You did the right thing, Fuse. Seatbelt.', back: [['Fuse', 'Nobody has ever said that to me. The first part. Or the second.']] },
    { tone: 'fire', say: 'You held my collar in my own workshop. Now I’m your taxi.', back: [['Fuse', 'I know. I know! Can you be angry and drive at the same time?']] },
  ] },
  ashes: { at: 2, options: [
    { tone: 'heart', say: 'Everybody? You counted them?', back: [['Auntie Palesa', 'Twice. Then I counted you, and you weren’t here. Don’t ever make me do that again.']] },
    { tone: 'fire', say: 'Chrome. I’m going to find him.', back: [['Auntie Palesa', 'You’re going to breathe first. Then you’re going to listen to me.']] },
  ] },
  benefit: { at: 2, options: [
    { tone: 'heart', say: 'Fourteen salaries, Lerato. I read every name on the list.', back: [['Lerato', 'Good. Then you know how heavy the car is tonight.']] },
    { tone: 'fire', say: 'They burned my roof. I’m taking their purse.', back: [['Lerato', 'It’s our purse. But I like the spirit.']] },
  ] },
  tow: { at: 2, options: [
    { tone: 'heart', say: 'This drum is three streets of light. Tie it down properly.', back: [['Fuse', 'Tied. Twice. I even said sorry to it.']] },
    { tone: 'fire', say: 'He stole it with a truck. I’ll bring it back with a bakkie.', back: [['Fuse', 'And his boys will chase it with everything else he owns.']] },
  ] },
  steel: { at: 3, options: [
    { tone: 'heart', say: 'He’ll drop you like he dropped Fuse. You know that.', back: [['Steel', 'Fuse talked. I don’t.']] },
    { tone: 'fire', say: 'You raced me and lost. This is the short version.', back: [['Steel', 'There’s no finish line in here, mechanic.']] },
  ] },
  convoy: { at: 3, options: [
    { tone: 'heart', say: 'Let me through, Colonel, and there’s light in Soweto on Friday.', back: [['Colonel Dlamini', 'Then you had better keep up, son.']] },
    { tone: 'fire', say: 'With respect, Colonel, try to keep up.', back: [['Colonel Dlamini', 'Ha. My drivers were told to expect that.']] },
  ] },
  lights: { at: 4, options: [
    { tone: 'heart', say: 'I’m not racing you, Chrome. I’m racing for them.', back: [['Chrome', 'Then they can watch you lose.']] },
    { tone: 'fire', say: 'Two years you waited. You’ll wait at the finish as well.', back: [['Chrome', 'Big mouth. It’s the first thing I’ll take.']] },
  ] },
}

// How the player has answered over the story: 'heart', 'fire' or null before the first reply or on a tie.
export function nature(tones = {}) {
  let heart = 0, fire = 0
  for (const t of Object.values(tones ?? {})) t === 'heart' ? heart++ : t === 'fire' ? fire++ : 0
  return heart === fire ? null : heart > fire ? 'heart' : 'fire'
}
// The epilogue's paragraph about it.
export const NATURE = {
  heart: 'Ask anyone at the rank what Sbu is like and they do not mention the racing. They tell you what he said to them on a bad day.',
  fire: 'Half of what Sbu said that year is painted on the back windows of taxis. Auntie Palesa pretends she cannot read it.',
}

// ---- the open-world drives -------------------------------------------------------------------------------
// open: said as the drive begins. legs[i]: said on the way to stop i, 0.35 of the way there.
// stops[i]: { hold, doing, lines }: at stop i the player stands still for hold seconds, and the lines are said.
//   Without hold a stop is driven through, as before. Drives with somebody on the player's bumper have none.
// The rest answer what happens, a line at a time: hurt (a hard knock), seen (KSS has the car in sight), clear
// (it lost sight), close (Copper Kings near), late (45 s left), stars[n] (the heat has fallen to n).
// bonus: a side goal, paid once with the chapter. keep(r) says whether it still stands; r is { damage, time,
//   limit, knocks }. fail: what is said when the drive is lost, by reason: time, bust, boxed, wreck.
const TOW = {
  open: [['Fuse', 'Drum’s tied down. It weighs more than my whole flat. Brake early.']],
  legs: [
    [['Fuse', 'You know I loaded these for him? Two years. I never asked where they came from.'], ['Sbu', 'You knew.'], ['Fuse', '…Ja. I knew.']],
    [['Fuse', 'The studio’s on now. Listen. She’s telling people to stay by their radios.'], ['Sbu', 'What did she say it’s about?'], ['Fuse', 'She said, “A mechanic is bringing you your streetlights.”']],
  ],
  hurt: [['Fuse', 'The drum! The drum moved!'], ['Sbu', 'Hold on, hold on. Still there.'], ['Fuse', 'If the serial numbers scratch off, we’ve got nothing!']],
  seen: [['KSS control', 'Bakkie with a load, heading into town. Stop and search.'], ['Fuse', 'Blue lights. How do we explain a cable drum?']],
  clear: [['Fuse', 'They’ve lost us. Breathe.']],
  close: [['Fuse', 'Copper paint, behind us. That’s Kings.'], ['Fuse', 'They don’t want us. They want the drum. Don’t stop.']],
  late: [['Fuse', 'She’s on air at six, Sbu. With us or without us.']],
  bonus: { label: 'Keep the drum steady: body damage under 35%', pay: 25000, keep: (r) => r.damage < 0.35 },
  fail: { time: ['Fuse', 'Six o’clock. They played a song instead. We’ll have to find her another hour.'], bust: ['KSS control', 'Bakkie stopped. One cable drum, no paperwork. Bring them in.'], boxed: ['Fuse', 'They took the drum. They didn’t even hurry.'], wreck: ['Fuse', 'The drum’s in the road, the bakkie’s in the wall. Are you okay? Say something.'] },
}
const ASHES = {
  open: [[null, 'In the mirror the sky over the workshop is orange. Every tool he owns is in there.'], ['Auntie Palesa', 'Don’t look back, Sbu. Tools can be bought. Drive.']],
  legs: [
    [['Bra Zakes', 'My boy. I’m in the yard with buckets and forty people. We’ll save what we can.'], ['Sbu', 'The toolbox. Under the front desk. The first one.'], ['Bra Zakes', 'I’ll go in for it myself.']],
    [['Bra Zakes', 'I have it. Hot, black and ugly, but I have it.'], ['Sbu', '…Thank you, Bra Zakes.'], ['Bra Zakes', 'Mandla has opened his door. Lights off when you turn in.']],
  ],
  hurt: [['Sbu', 'Focus. Focus. Be angry tomorrow.'], ['Auntie Palesa', 'I heard that! Slow down!']],
  seen: [['KSS control', 'Eyes on the arson suspect. Soweto plates, moving fast.'], ['Sbu', 'I burned my own shop? Who believes that?']],
  clear: [['Sbu', 'Gone. Streets are black. For once that helps.']],
  late: [['Bra Zakes', 'Mandla can’t keep that door open all night, Sbu.']],
  bonus: { label: 'Don’t wreck the last car you own: damage under 50%', pay: 10000, keep: (r) => r.damage < 0.5 },
  fail: { time: ['Bra Zakes', 'Mandla had to close up. There were blue lights on his corner. We try again.'], bust: ['Captain Thandi Mokoena', 'Sit down, Maseko. Tell me about the fire. From the beginning.'], wreck: ['Auntie Palesa', 'Leave the car. Leave it! I can’t lose two things in one night.'] },
}
const WITNESS = {
  open: [['Fuse', 'They’ve switched their lights on. They want us to know.']],
  hurt: [['Fuse', 'I’m a witness! I have to be alive for that!'], ['Fuse', 'My phone! …Okay. Okay, it’s still working.'], ['Sbu', 'You’re fine. Head down.']],
  close: [['Fuse', 'That’s Bongs driving. I taught him to drive like that. Sorry.'], ['Fuse', 'They’re trying to box us. Don’t let one get in front!'], ['Sbu', 'Hold the door handle and stop helping.']],
  late: [['Fuse', 'If we’re not there soon, somebody’s going to move us somewhere else.']],
  bonus: { label: 'Keep Fuse in one piece: damage under 45%', pay: 15000, keep: (r) => r.damage < 0.45 },
  fail: { time: ['Fuse', 'We’re too late, the street’s full of copper cars. Turn round. We’ll try another way.'], boxed: ['Fuse', 'Don’t get out. Don’t get out! …Give them the phone, Sbu. I’ve got a copy.'], wreck: ['Fuse', 'I can’t feel my… no, wait, I can. We need another car.'] },
}
const CONVOY = {
  open: [['army radio', 'Ndlovu actual to the Soweto car. Convoy is two kilometres ahead of you.'], ['Fuse', 'Chrome paid the drivers double not to stop. Not for robots, not for anybody.']],
  legs: [
    [['Fuse', 'Every drum on those trucks has a street’s name on it. Vilakazi. Mooki. Your auntie’s street.'], ['Sbu', 'Then let’s go and fetch them.']],
    [['Colonel Dlamini', 'We have the front. I need somebody behind them, son. Close the door.'], ['Sbu', 'I’m the door?'], ['Colonel Dlamini', 'Tonight you are the door.']],
  ],
  hurt: [['Sbu', 'Water on the road. Easy. Easy.'], ['Fuse', 'They can’t get away if you’re upside down! I mean… you know what I mean!']],
  seen: [['KSS control', 'Unit has the Soweto car in sight.'], ['Sbu', 'I’m on your side tonight! Somebody tell them!', { if: 'trust:kss' }], ['Sbu', 'Of course. Chase the one car that’s helping.', { if: 'trust:street' }]],
  clear: [['Sbu', 'Lost them in the rain. Back to the trucks.']],
  close: [['Fuse', 'Kings, behind you. They’re guarding the tail.']],
  late: [['army radio', 'Convoy is approaching the on-ramp. Time is short.']],
  bonus: { label: 'Close the door with a minute to spare', pay: 100000, keep: (r) => r.limit - r.time >= 60 },
  fail: { time: ['army radio', 'Convoy is on the highway. We have lost the trucks. Repeat, we have lost the trucks.'], bust: ['Colonel Dlamini', 'That was my driver you arrested, constable. Release that vehicle.'], boxed: ['Fuse', 'They stopped you, not the trucks. That was the plan all along.'], wreck: ['Colonel Dlamini', 'Medic to the Soweto car. Son, stay awake. We go again.'] },
}
export const drives = {
  'rank-run': {
    open: [['gogo', 'Driver, there’s a hole in this seat.'], ['Sbu', 'It’s vintage, Gogo.']],
    legs: [
      [['gogo', 'My late husband drove this road. In 1976. Faster than you, and nobody spilled anything.']],
      [[null, 'Coins come forward from row to row. Someone in the back is short, and the row pays for them without a word.'], ['Sbu', 'Thank you, back row.']],
      [['gogo', 'You’re Palesa’s boy. I know that nose. Does she know you’re out this late?'], ['Sbu', 'She knows, Gogo.'], ['gogo', 'She worries. I’ll tell her you indicate.']],
      [[null, 'The taxi is singing now. Nobody started it. Even the students know the words.']],
      [['gogo', 'Ponte. That’s me. Forty-first floor, and the lift is broken since Easter.'], ['Sbu', 'I’ll carry the bag to the door.']],
    ],
    stops: [
      { hold: 2, doing: 'Letting passengers on', lines: [['Bra Zakes', 'One stop down. I’ve got my watch in my hand.']] },
      { hold: 2, doing: 'Dropping the students', lines: [[null, 'Four students climb out. One of them pats the roof twice.']] },
      { hold: 2, doing: 'Dropping two nurses', lines: [[null, 'Two nurses run for the night shift. “Same time tomorrow, driver!”']] },
      { hold: 2, doing: 'Dropping the market women', lines: [['Bra Zakes', 'Hillbrow already? Don’t get proud. Ponte.']] },
      { hold: 2, doing: 'Helping Gogo out', lines: [] },
    ],
    hurt: [['gogo', 'Hhayi! My eggs!'], ['gogo', 'I said ALIVE, driver.'], [null, 'Sixteen people breathe in at the same time.']],
    late: [['Bra Zakes', 'Sbu. The next shift is standing here looking at me. So am I.']],
    bonus: { label: 'Gogo’s eggs: keep body damage under 20%', pay: 1500, keep: (r) => r.damage < 0.2 },
    fail: { time: ['Bra Zakes', 'Sixteen seats, one clock, and you missed it. Come. Fill up. Do it again.'], bust: ['gogo', 'Officer, this boy was taking me home. Shame on you. …Shame on both of you.'], wreck: ['gogo', 'I’m walking. I’m eighty-one and I’m walking.'] },
  },
  'lose-tail': {
    open: [['Sbu', 'Grey coupé. No plates on the front. Still there.'], ['Lerato', 'Don’t stay on the big roads. Turn, and turn again before they come round.']],
    at: [[45, [['Lerato', 'Rain’s on your side. Their windows are fogging too.']]], [110, [['Lerato', 'I’m looking at the lease for your workshop. It has your name on it. Just so you know.']]]],
    stars: { 2: [['Sbu', 'They’ve dropped back. One more street.']], 1: [['Lerato', 'Nearly. Lights off, breathe, keep moving.']] },
    hurt: [['Lerato', 'What was that? Tell me that wasn’t my gearbox.']],
    seen: [['Sbu', 'He’s got me again. Come on, corner, corner…'], ['KSS control', 'Unmarked unit has visual.']],
    clear: [['Sbu', 'Mirror’s empty. Don’t trust it.'], ['Lerato', 'Quiet is good. Stay quiet.']],
    late: [['Lerato', 'They’re calling for more cars, Sbu. End it now.']],
    bonus: { label: 'Not a scratch on Lerato’s parts: damage under 30%', pay: 8000, keep: (r) => r.damage < 0.3 },
    fail: { time: ['Lerato', 'They’ve called half of Marshalltown. Pull in, we’ll try when it’s quiet.'], bust: ['Lerato', 'Three weeks in an impound. Tell me you’re joking. …Okay. I’ll make a call.'], wreck: ['Lerato', 'Forget the parts. Are you hurt?'] },
  },
  repo: {
    open: [['Koos Venter', 'All bakkies, he’s rolling. Remember, no dents. I sell that thing on Monday.'], ['Sbu', 'I can hear your radio, oom.']],
    legs: [[['Sbu', 'New gearbox. Listen to that. You don’t give that to a man with a clipboard.'], ['Koos Venter', 'I can hear YOUR radio, laaitie.']]],
    stops: [{ hold: 2.5, doing: 'Handing over the keys', lines: [] }],
    hurt: [['Koos Venter', 'That’s MY bumper you’re breaking!'], ['Sbu', 'I’ll fix it for free. I’ll fix it for free.']],
    seen: [['KSS control', 'Recovery firm reports a bakkie in Germiston. Unit attending.'], ['Sbu', 'He phoned the KSS as well? For a gearbox?']],
    clear: [['Sbu', 'Nobody. Primrose, here we come.']],
    late: [['Koos Venter', 'The owner leaves for work at seven, seun. Then it’s just you and me.']],
    bonus: { label: 'Deliver it like new: damage under 25%', pay: 18000, keep: (r) => r.damage < 0.25 },
    fail: { time: ['Koos Venter', 'He’s gone to work. Nobody home. Give me the keys, laaitie.'], bust: ['Koos Venter', 'Thank you, officer. I’ll take it from here.'], wreck: ['Koos Venter', 'Now it’s worth nothing to either of us. Well done.'] },
  },
  closure: {
    open: [['KSS control', 'Ring is closed. All on-ramps, all bridges.'], ['Sbu', 'Then I don’t leave. I just stop being here.']],
    at: [[60, [['Zee Dube', 'It’s on the radio! They’re naming the streets they’ve closed. You know what that means? You know which ones they haven’t.']]], [150, [['Auntie Palesa', 'The supper is getting dry, Sbu.']]], [270, [['Zee Dube', 'Two hours to sunrise. After that they can see you from the moon.']]]],
    stars: { 5: [['KSS control', 'Units report no visual. Widen the search.']], 3: [['Captain Thandi Mokoena', 'He is a mechanic in a car. Find him.']], 1: [['Sbu', 'One star. One. Don’t breathe on anything.']] },
    hurt: [['Sbu', 'Still rolling. Still rolling.'], ['Zee Dube', 'I heard that from Tembisa.']],
    seen: [['Captain Thandi Mokoena', 'I see you, Maseko. Pull over and we talk like adults.'], ['KSS control', 'Visual, visual! Close the next block!']],
    clear: [['Captain Thandi Mokoena', 'Where is he? Somebody tell me where he is.'], ['Sbu', 'Tunnel, alley, bridge. Just like when we were kids.']],
    late: [['Zee Dube', 'The sky’s going grey, Sbu. Now or never.']],
    bonus: { label: 'Home before the supper burns: under 5 minutes', pay: 40000, keep: (r) => r.time < 300 },
    fail: { time: ['Captain Thandi Mokoena', 'Good morning, Maseko. It is very light out, isn’t it?'], bust: ['Captain Thandi Mokoena', 'A year. A whole year. Turn off the engine.'], wreck: ['Captain Thandi Mokoena', 'Get him out of there. Carefully. Carefully!'] },
  },
  ndlovu: {
    open: [['army radio', 'Eagle has a heat signature. One vehicle, one driver.'], ['Sbu', 'It’s cold, I’m scared, and I’m the warmest thing in Midrand.']],
    at: [[70, [['Colonel Dlamini', 'You drive with your eyes, son. Most men drive with their fear.']]], [170, [['Zee Dube', 'My cousin says the helicopter can’t see through concrete. You didn’t hear it from him.']]], [330, [['army radio', 'Eagle to actual, fuel at one third.']]]],
    stars: { 6: [['Colonel Dlamini', 'He is not running from us. He is reading us. Interesting.']], 4: [['army radio', 'Actual, we have lost him twice in one minute.']], 2: [['Sbu', 'It’s going quiet. Please stay quiet.']] },
    hurt: [['Sbu', 'That was a tank. That was nearly a tank.'], ['Colonel Dlamini', 'Nobody touches that car without my order.']],
    seen: [['army radio', 'Thermal has him. Marking.'], ['Colonel Dlamini', 'There you are.']],
    clear: [['army radio', 'Signature lost. He’s under something.'], ['Sbu', 'Bridge. Thank you, bridge.']],
    late: [['Colonel Dlamini', 'Dawn, gentlemen. Finish it.']],
    bonus: { label: 'Leave them no evidence: damage under 60%', pay: 75000, keep: (r) => r.damage < 0.6 },
    fail: { time: ['Colonel Dlamini', 'Sunrise. You can come out, son. We have coffee.'], bust: ['Colonel Dlamini', 'You stopped in front of my armour, not behind it. Remember that next time.'], wreck: ['Colonel Dlamini', 'Medics forward. He is not to be harmed. That is an order.'] },
  },
  blackout: {
    open: [[null, 'No streetlights, no windows. Only your headlights, and people lifting a hand as the taxi passes.'], ['Auntie Palesa', 'Slowly, Sbu. There are children in the road and they can’t see you.']],
    legs: [
      [['Sbu', 'You can see the stars, Auntie. I’ve never seen them from here.'], ['Auntie Palesa', 'I’d rather see the television.']],
      [[null, 'A man at a corner directs traffic with a torch. He has been there for three nights. Nobody asked him to.'], ['Sbu', 'Respect, boss!']],
      [['Auntie Palesa', 'The last one is Gogo Mabaso. She’s on oxygen, Sbu. The neighbours have been pumping it by hand.'], ['Sbu', 'I’m going as fast as I can.']],
    ],
    stops: [
      { hold: 3, doing: 'Carrying in paraffin', lines: [['gogo', 'Is it Palesa’s boy? Come in, come in, mind the step. Light it here, by the photograph.'], [null, 'The candle catches. In the photograph a young man in uniform is smiling.']] },
      { hold: 3, doing: 'Handing out blankets', lines: [[null, 'Three sisters share two blankets and give the third one back. “Take it to somebody who’s cold.”']] },
      { hold: 3, doing: 'Connecting the battery', lines: [] },
    ],
    hurt: [['Auntie Palesa', 'There’s paraffin in the back! PARAFFIN!'], [null, 'A box of candles goes over. They’ll be crooked now, but they’ll burn.']],
    late: [['Auntie Palesa', 'She’s waiting, Sbu. Jabavu. Hurry.']],
    bonus: { label: 'Don’t spill the paraffin: damage under 25%', pay: 6000, keep: (r) => r.damage < 0.25 },
    fail: { time: ['Auntie Palesa', 'The neighbours managed tonight. They can’t manage every night. Load it again.'], wreck: ['Auntie Palesa', 'Get away from the car, it’s leaking! We’ll carry it if we have to.'], bust: ['protest leader', 'You’re arresting the only one who came? Let him go!'] },
  },
  'witness-kss': { ...WITNESS,
    legs: [
      [['Fuse', 'That’s the rank where I used to collect. Every Friday. That old man there paid me in coins.'], ['Sbu', 'And now?'], ['Fuse', 'Now I want to give it back, and I don’t know how.']],
      [['Fuse', 'A captain. If she locks me up, will you tell my mother?'], ['Sbu', 'She won’t lock you up.'], ['Fuse', 'Will you tell her, though.'], ['Sbu', '…I’ll tell her.']],
    ] },
  'witness-street': { ...WITNESS,
    legs: [
      [['Fuse', 'I burned a spaza once because he told me to. An empty one. It still smells, in my head.'], ['Sbu', 'You tell that to a judge.'], ['Fuse', 'I’m telling it to you first.']],
      [['Bra Zakes', 'The gate is open. When you hear a dog, that’s it. When you hear two dogs, that’s the wrong one.'], ['Fuse', 'What does that MEAN?']],
    ] },
  ashes: ASHES,
  'ashes-hot': { ...ASHES, seen: [['KSS control', 'Arson suspect sighted. All units.'], ['Sbu', 'Nobody’s going to call this off, are they?']] },
  tow: { ...TOW, open: [...TOW.open, ['Koos Venter', 'My bakkies are behind you, Maseko. Anything copper comes past, we recover it.']], close: [['Koos Venter', 'One got through, I’m on him! Keep driving!'], ...TOW.close] },
  'tow-hard': { ...TOW, open: [...TOW.open, ['Koos Venter', 'I see you, Maseko. I told you I had your plate.']], close: [['Koos Venter', 'Nothing personal, laaitie. Chrome pays on time.'], ...TOW.close] },
  convoy: CONVOY,
  'convoy-hot': { ...CONVOY, open: [['Bra Zakes', 'My taxis are on every side road, Sbu. They can only go forward.'], ...CONVOY.open] },
}
// The stop action at one stop of a drive: { hold, doing } or null.
export const actionAt = (mission, step) => {
  const a = drives[mission]?.stops?.[step]
  return a?.hold > 0 ? a : null
}

// ---- the sprints --------------------------------------------------------------------------------------------
// open: off the line. half, last: at half distance and with the finish close. ahead, behind: well in front or
// well back. passed, passing: the lead changes hands. hurt: contact. police: a KSS unit is on the car.
// fail: lost to the rival (time) or to a bust.
export const sprints = {
  fare: {
    open: [['Bra Zakes', 'Is that Palesa’s taxi? Somebody phone Palesa!']],
    half: [['Sbu', 'Forty rand. That’s all it was. Forty rand, and now I can’t lift my foot.']],
    last: [['Bra Zakes', 'He’s going to do it. In a TAXI. He’s going to do it!']],
    ahead: [['Sbu', 'Nobody in the mirror. Is that right? Is that allowed?']], behind: [['Sbu', 'Come on, old lady. You carried sixteen people yesterday. Carry one.']],
    passing: [['Sbu', 'Excuse me! Sorry! Passenger service!']], passed: [['Sbu', 'No, no, no. Bread. Think about the bread.']],
    hurt: [['Sbu', 'One piece. She said ONE piece.']], police: [['KSS control', 'Two units on a minibus taxi. Yes. A minibus taxi.']],
    bonus: { label: 'Clean sweep: 0 crashes', pay: 1500, keep: (r) => (r.hits ?? 0) === 0 },
    fail: { time: ['Auntie Palesa', 'You came second? So you came home. Good. There’s tea. Try again tomorrow.'], bust: ['Auntie Palesa', 'I said bring bread. I didn’t say bring the KSS.'] },
  },
  sponsor: {
    open: [['Lerato', 'I’m timing you myself. No pressure. Some pressure.']],
    half: [['Lerato', 'Petals on the road, Sbu. They’re pretty, and they’re like ice.']],
    last: [['Lerato', 'I’m holding the keys up. Can you see them? Come and get them.']],
    ahead: [['Lerato', 'Clean. Very clean. Don’t get creative.']], behind: [['Lerato', 'My test driver was faster here, and he’s on crutches.']],
    passing: [['Lerato', 'There! That’s a line!']], passed: [['Sbu', 'He brakes late. Fine. I’ll brake once.']],
    hurt: [['Lerato', 'That’s coming out of the purse.']],
    bonus: { label: 'Lead every split past halfway with 0 hits', pay: 12000, keep: (r) => (r.hits ?? 0) === 0 && (r.halfLead ?? 0) >= 0 },
    fail: { time: ['Lerato', 'The workshop is still empty. So is the line above the door. Again.'] },
  },
  heat: {
    open: [['KSS control', 'He’s off the line. All five, go.']],
    half: [['Lerato', 'Half way. The clock is good. The company is terrible.']],
    last: [['Lerato', 'Straight road. Foot down. Don’t look at them, look at the line!']],
    ahead: [['Lerato', 'You’re first. Now stay out of handcuffs.']], behind: [['Lerato', 'Only the FIRST car goes through, Sbu.']],
    passing: [['Sbu', 'He was busy with his mirrors. I don’t have time for mirrors.']], passed: [['Sbu', 'Let him go first. Let him meet the roadblock.']],
    hurt: [['Lerato', 'Shake it off. Shake it off!']], police: [['KSS control', 'I’m alongside. He just… waved at me.'], ['Sbu', 'Evening, officer. Can’t stop.']],
    bonus: { label: 'Untouched through five units: 0 crashes', pay: 25000, keep: (r) => (r.hits ?? 0) === 0 },
    fail: { time: ['Lerato', 'The clock says no. The clock is an idiot. Go again.'], bust: ['KSS control', 'Got him. Tell the lieutenant to bring her camera.'] },
  },
  final: {
    open: [['Bra Zakes', 'LISTEN to them! They can hear you in Kliptown!']],
    half: [['Auntie Palesa', 'I’m not looking. Zakes, tell me what’s happening. No. Don’t tell me.']],
    last: [['Auntie Palesa', 'I’m looking! Go, my boy! GO!']],
    ahead: [['Bra Zakes', 'There goes our mechanic! That’s our mechanic!']], behind: [['Bra Zakes', 'Nobody’s sitting down, Sbu. They think you can still do it. So do I.']],
    passing: [[null, 'The noise from the pavements comes through the windscreen like weather.']], passed: [['Sbu', 'Not here. Not on my own street.']],
    hurt: [['Auntie Palesa', 'What was that? Zakes, what was that?']],
    bonus: { label: 'Grandstand finish: lead at half and 0 crashes', pay: 80000, keep: (r) => (r.hits ?? 0) === 0 && (r.halfLead ?? 0) >= 0 },
    fail: { time: ['Auntie Palesa', 'They’re still clapping, listen. Second, and they’re still clapping. Go and give them a reason.'] },
  },
  season: {
    open: [['Zee Dube', 'Radio’s open, Soweto. I like to talk when I win.']],
    half: [['Zee Dube', 'You’re quiet. Are you sad? You sound sad.'], ['Sbu', 'I’m driving.']],
    last: [['Zee Dube', 'Okay. Okay! No more talking!']],
    ahead: [['Zee Dube', 'Enjoy it. I’m letting you. I’m not letting you.']], behind: [['Zee Dube', 'Is that you back there? I thought it was a bus.']],
    passing: [['Zee Dube', 'Hey! That was MY corner!']], passed: [['Zee Dube', 'Tembisa says good evening!']],
    hurt: [['Zee Dube', 'Careful, champ. Those cost money.']],
    bonus: { label: 'Clean lines against Zee: 0 crashes', pay: 30000, keep: (r) => (r.hits ?? 0) === 0 },
    fail: { time: ['Zee Dube', 'I’ll tell Tembisa you were polite about it. Same time tomorrow?'] },
  },
  nest: {
    open: [['Captain Thandi Mokoena', 'Kestrels, he is live. Nobody rams him. I want him awake for this.']],
    half: [['Zee Dube', 'Six. I count six. I am SO sorry.']],
    last: [['Captain Thandi Mokoena', 'Do not let him reach that line!']],
    ahead: [['Captain Thandi Mokoena', 'He is racing AND running. Who does both?']], behind: [['Zee Dube', 'Forget them! There’s a race here as well!']],
    passing: [['Sbu', 'Thank you, Captain. You moved him over for me.']], passed: [['Sbu', 'Six behind me, one in front. Start with the one.']],
    hurt: [['Zee Dube', 'Still going? Still going! He’s still going!']], police: [['KSS control', 'Kestrel two, on his door.'], ['Captain Thandi Mokoena', 'Hold him there. Hold him…']],
    bonus: { label: 'Outrun six Kestrels with 0 crashes', pay: 50000, keep: (r) => (r.hits ?? 0) === 0 },
    fail: { time: ['Zee Dube', 'You got away from six Kestrels and lost to a man named Trevor. We don’t tell anyone.'], bust: ['Captain Thandi Mokoena', 'Engine off. Smile, Maseko. This one won’t be blurry.'] },
  },
  midnight: {
    open: [['Zee Dube', 'Home crowd. They’re all shouting your name. I’m pretending it’s mine.']],
    half: [['Zee Dube', 'Why do you do this, Sbu? Really?'], ['Sbu', 'For a loaf of bread. Then it got out of hand.']],
    last: [['Zee Dube', 'Side by side. This is how it should be. Now lose.']],
    ahead: [['Bra Zakes', 'Tembisa has gone very quiet over here.']], behind: [['Bra Zakes', 'I have money on this, my boy. I’m telling you as a friend.']],
    passing: [['Zee Dube', 'There’s no road there! How is there road there?']], passed: [['Zee Dube', 'I practised that one. All week!']],
    hurt: [['Zee Dube', 'Hey! You all right? …Good. Then I’m not slowing down.']],
    bonus: { label: 'Home turf mastery: lead every split past half', pay: 90000, keep: (r) => (r.halfLead ?? 0) >= 0 && (r.minLead ?? 0) >= -10 },
    fail: { time: ['Zee Dube', 'On your own street! I’m going to need a bigger mouth to laugh with. Best of three?'] },
  },
  homecoming: {
    open: [['Captain Thandi Mokoena', 'Obstacles, not hunters. That is an order. I will be watching you too, Maseko.']],
    half: [['Zee Dube', 'Everybody you ever beat is behind you right now. That’s a nice photo.']],
    last: [['Auntie Palesa', 'The bread, Sbu! Somebody must win the bread!']],
    ahead: [['Captain Thandi Mokoena', 'He is going round my units like they are parked.']], behind: [['Captain Thandi Mokoena', 'Clean, I said. I did not say slow.']],
    passing: [['Zee Dube', 'Go. Go! I mean, no. Come back!']], passed: [['Zee Dube', 'Don’t get sentimental, I said!']],
    hurt: [['Captain Thandi Mokoena', 'That counts as touching, Maseko.']], police: [['Captain Thandi Mokoena', 'Give him room. It’s a race, not a warrant.']],
    bonus: { label: 'Win it spotless for the Captain: 0 hits', pay: 150000, keep: (r) => (r.hits ?? 0) === 0 },
    fail: { time: ['Captain Thandi Mokoena', 'The offer stands. I don’t know why. Line up again.'], bust: ['Captain Thandi Mokoena', 'I said clean. That was not clean. Once more, Maseko.'] },
  },
  benefit: {
    open: [['Steel', 'Your workshop burned nicely. You could see it from Alrode.']],
    half: [['Lerato', 'Ignore him. Fourteen names, Sbu. Drive.']],
    last: [['Zee Dube', 'He’s got no plates and no friends. BEAT HIM!']],
    ahead: [['Steel', 'Enjoy the front. I like to see where I’m aiming.']], behind: [['Lerato', 'That purse is leaving with him, Sbu.']],
    passing: [['Sbu', 'That was for the lifts.']], passed: [['Steel', 'Too soft, mechanic.']],
    hurt: [['Steel', 'Oops.']],
    bonus: { label: 'Fourteen salaries: lead at half with at most 1 bump', pay: 85000, keep: (r) => (r.halfLead ?? 0) >= 0 && (r.hits ?? 0) <= 1 },
    fail: { time: ['Lerato', 'He took the purse. The donors have put in again. Every one of them. Don’t ask me how.'] },
  },
  lights: {
    open: [['Chrome', 'Dark enough for you? I did this. One switch at a time.']],
    half: [[null, 'Candles on both sides, street after street. They are holding them up so that you can see the road.']],
    last: [['Auntie Palesa', 'Come home, Sbu. Come home!'], ['Sbu', 'I’m coming, Auntie.']],
    ahead: [['Chrome', 'A hundred thousand. Two hundred! Slow down and name it!']], behind: [['Bra Zakes', 'Don’t chase him, Sbu. Drive your own streets. He doesn’t know them.']],
    passing: [['Chrome', 'No. No! I OWN this road!']], passed: [['Chrome', 'Nobody turns down a sure thing, remember?']],
    hurt: [['Chrome', 'Still a mechanic. Go and fix that.']],
    bonus: { label: 'Flawless run in the dark: 0 crashes', pay: 250000, keep: (r) => (r.hits ?? 0) === 0 },
    fail: { time: ['Bra Zakes', 'The ranks haven’t handed over anything yet, my boy. They say they didn’t see the finish. Very dark, you know. Race him again.'] },
  },
}

// ---- the showdowns ---------------------------------------------------------------------------------------
// attack, guard, open: what the foe is doing, for the player to read (the move that answers it is still
// marked). start, half, low: said as the fight begins, at half strength and at the last hit. hit: the foe lands
// one. down: Sbu is on the floor and has one chance to get up. fail: the fight is lost.
export const foes = {
  Fuse: {
    attack: ['Fuse swings the padlock chain', 'Fuse rushes you off the workbench', 'Fuse throws a wild right'],
    guard: ['Fuse backs up against the lift', 'Fuse hides behind his elbows', 'Fuse waits for you to come'],
    open: ['Fuse slips on the oil', 'Fuse looks at the door', 'Fuse has dropped his hands'],
    signature: { id: 'double-attack', name: 'Fast double-attack', desc: 'Swings twice in quick succession — stay ready to block the second swing' },
    bonus: { label: 'Flawless showdown: 0 hits taken', pay: 4000, keep: (r) => (r.hitsTaken ?? 1) === 0 },
    start: ['Fuse', 'I don’t even like this part of the job.'], half: ['Fuse', 'Why won’t you just PAY, like everybody else?'], low: ['Fuse', 'Wait, wait, wait. Let’s talk.'],
    hit: ['Auntie Palesa', 'Sbu? What’s falling over in there?'], down: ['Auntie Palesa', 'Sbu! Your food is getting cold!'],
    fail: ['Fuse', 'Half, he said. I’ll be back tomorrow. Put ice on that.'],
  },
  Chrome: {
    attack: ['Chrome swings a wheel spanner', 'Chrome kicks the tool trolley at you', 'Chrome comes over the desk'],
    guard: ['Chrome circles, smiling', 'Chrome lifts the briefcase', 'Chrome keeps the car between you'],
    open: ['Chrome straightens his cuffs', 'Chrome looks for his men', 'Chrome is out of breath'],
    signature: { id: 'bribe-feint', name: 'Bribe-feint trap', desc: 'Flashes a cash envelope to bait a greedy strike — hold back until he drops his guard' },
    bonus: { label: 'Refuse the bait: never bite on Chrome’s bribe feint', pay: 30000, keep: (r) => !r.baited && (r.hitsTaken ?? 1) <= 1 },
    start: ['Chrome', 'I haven’t done this myself in ten years. I’ve missed it.'], half: ['Chrome', 'Fuse! FUSE! Are you just going to stand there?'], low: ['Chrome', 'Two hundred thousand. Last offer. Look at me when I pay you!'],
    hit: ['Chrome', 'That one was for the rank.'], down: ['Sbu', 'My aunt keeps her shop. Get up. My aunt keeps her shop.'],
    fail: ['Chrome', 'Leave him on the pavement. He’ll think about my offer.'],
  },
  Koos: {
    attack: ['Koos drops the truck into low range and charges', 'Koos swings the tow hook', 'Koos reverses at you, hooter blaring'],
    guard: ['Koos parks across the gate', 'Koos drops the steel bumper', 'Koos sits behind the armour, revving'],
    open: ['The big truck slides in the mud', 'Koos can’t find reverse', 'The hook is caught in the fence'],
    signature: { id: 'armour-charge', name: 'Armoured double-block stagger', desc: 'Heavy armoured charge needs two consecutive blocks to stagger open' },
    bonus: { label: 'Iron nerve: stagger Koos without going down', pay: 45000, keep: (r) => !r.floored && (r.staggers ?? 0) >= 1 },
    start: ['Koos Venter', 'Four tons, laaitie! You brought a spanner!'], half: ['Koos Venter', 'That’s my good side! That’s the side I SHOW people!'], low: ['Koos Venter', 'She’s tipping. No, no, no. She’s TIPPING!', { strong: 'She’s tipping. Hier kom kak. She’s TIPPING!' }],
    hit: ['Koos Venter', 'I charge extra for that!'], down: ['Auntie Palesa', 'Leave the taxi, Sbu! It’s only a taxi!'],
    fail: ['Koos Venter', 'That’s fifty thousand for the taxi and another ten for the gate.'],
  },
  Steel: {
    attack: ['Steel swings a length of cable', 'Steel comes through the drums at you', 'Steel throws a crowbar, then himself'],
    guard: ['Steel stands still, hands up, watching', 'Steel lets the grinder run between you', 'Steel shows you nothing'],
    open: ['Steel steps in the cutting oil', 'The floodlight catches Steel in the eyes', 'Steel’s helmet has slipped'],
    signature: { id: 'oil-window', name: 'Cutting-oil open window', desc: 'Slips in the cutting oil for a sudden brief window where a strike hits for double' },
    bonus: { label: 'Flawless yard: 0 hits taken against Steel', pay: 75000, keep: (r) => (r.hitsTaken ?? 1) === 0 },
    start: ['Steel', 'No crowd here. No candles. Just us.'], half: ['Steel', 'You hit like a man with something to lose.'], low: ['Steel', 'He said you were only a mechanic.'],
    hit: ['Steel', 'That’s what the workshop felt like.'], down: ['Sbu', 'Fourteen salaries. Gogo’s oxygen. Up. UP.'],
    fail: ['Steel', 'Put him outside the gate. The front one. He likes the front.'],
  },
}
export const sprintBonus = (id) => sprints[id]?.bonus ?? null
export const showdownBonus = (foe) => foes[foe]?.bonus ?? null
export const bossSignature = (foe) => foes[foe]?.signature ?? null
// How long the player has to answer, in ms: it shortens as the foe weakens.
export const answerTime = (hits, left) => {
  const [slow, fast] = hits > 3 ? [1120, 900] : [1500, 1250]
  return Math.round(fast + (slow - fast) * min(1, max(0, hits > 1 ? (left - 1) / (hits - 1) : 1)))
}
export const QUICK = 0.4 // an answer in the first two fifths of the time counts towards a combo
export const COMBO = 3 // this many in a row, and the next strike counts double

// ---- free-roam work ------------------------------------------------------------------------------------------
// The people behind the jobs on the board, each with a voice of their own. One line of each kind is picked.
// heart, fire: how they talk to somebody whose answers in the story were mostly the one or the other.
export const contacts = {
  marshal: { name: 'Rank marshal', colour: '#7fd36b', open: ['Full load. They’ve paid, so they complain. Drive nicely.', 'Sixteen in, one bag of live chickens. Don’t ask.'], half: ['The back row says you missed a short cut. The back row is always right.', 'Somebody’s asleep on somebody. Gentle on the corners.'], late: ['They’re looking at their phones, driver. That’s bad.'], hurt: ['Those are people back there, not potatoes!'], won: ['All home. That’s a clean trip.'], lost: ['They got out and walked. Walked!'],
    heart: { open: ['They asked for you by name, driver. Not for the taxi. For you.', 'There’s a gogo in front who says you once carried her bag. Drive like you still have it.'], won: ['They all said thank you at the door. Do you know how rare that is?'] },
    fire: { open: ['They want the loud one. That’s you. Not too loud, there’s a baby.', 'Somebody painted your words on the back window. I’m not washing it off.'], won: ['All home, and you only insulted two people. I’m impressed.'] } },
  ghost: { name: 'Ghost Plates', colour: '#8fd8ff', open: ['Nice and boring, please. Boring cars don’t get looked at.', 'You’ve got clean plates and a dirty boot. Drive like it’s the other way round.'], half: ['Half way. The yard’s light is on.', 'Someone’s asking on the radio about a car like yours. There are many cars like yours.'], late: ['The yard closes when I say, and I’m about to say.'], hurt: ['You’re denting the merchandise.'], seen: ['They’ve read the plate. Now you drive.'], clear: ['Off their screens. Lovely.'], won: ['Never saw you. Good work, nobody.'], lost: ['That car had a buyer. You didn’t.'],
    heart: { open: ['I don’t usually say this. Drive safe.'], won: ['Quiet and polite. If you ever want honest work, don’t call me.'] },
    fire: { open: ['Keep that mouth shut at the robots and nobody will remember you.'], won: ['Fast and rude. The buyer liked you.'] } },
  ledger: { name: 'The Ledger', colour: '#d3b36b', open: ['You were told what to do. You were not told why. Keep it like that.', 'The two in the back don’t make conversation. Neither do you.'], half: ['On schedule. We notice that.'], late: ['We do not write “late” in the book. We write a name.'], hurt: ['Quietly.'], seen: ['You have company. We do not.'], clear: ['Better.'], won: ['It is written down. You will be paid.'], lost: ['It is written down.'],
    heart: { open: ['You speak softly. We appreciate that in a driver.'], won: ['The family sends its thanks. It does not do that.'] },
    fire: { open: ['You talk too much. You also drive very well. We have weighed it up.'], won: ['You said something clever to our man at the gate. He has written it down.'] } },
  fixer: { name: 'The Fixer', colour: '#ffb45c', open: ['Phone on the seat, eyes on the road. I’ll talk, you drive.', 'If anyone asks, you’re delivering pizza.'], half: ['Half way, and nobody’s crying. I’m proud of us.', 'I’ve got someone at the other end pretending to smoke.'], late: ['My guy has finished pretending to smoke. Hurry.'], hurt: ['Is the stuff okay? Are you okay? In that order.'], seen: ['Blue lights! Take a side street. Any side street!'], clear: ['They’ve lost you. I’d also like to be lost.'], won: ['Beautiful. Forget my number until I phone you.'], lost: ['We never spoke. Again.'],
    heart: { open: ['My mother says hello. You were kind to her on the phone. You weren’t supposed to phone her.'], won: ['You’re too nice for this work. Same time next week?'] },
    fire: { open: ['No speeches this time. Okay, one speech. Short.'], won: ['They heard you before they saw you. It worked. Don’t ask me why.'] } },
  chaser: { name: 'The Fixer', colour: '#ffb45c', open: ['That’s them in front. Don’t follow, hit.', 'They think they’re only late for supper. Correct them.'], half: ['They’re limping! Again!'], late: ['If they reach the highway, I’m paying you in advice.'], hurt: ['Use THEIR car to stop their car.'], seen: ['KSS has noticed the noise.'], won: ['Stopped. Now walk away like you’re looking for a shop.'], lost: ['Gone. I could see them smiling.'],
    heart: { open: ['Ask them nicely to stop. Then hit them.'], won: ['Did you just ask that driver if he was okay? Go home. You’re too good for me.'] },
    fire: { open: ['Say that thing you say. Then hit them.'], won: ['They’ll tell their children about you. With hand movements.'] } },
}
const BY = {
  taxi: 'marshal', parts: 'ghost', boost: 'ghost', plates: 'ghost', border: 'ghost', rival: 'chaser', tracker: 'chaser', cable: 'chaser', van: 'chaser', inkabi: 'chaser',
  wheel: 'ledger', drop: 'ledger', mark: 'ledger', guard: 'ledger', silence: 'ledger', boss: 'ledger', witness: 'fixer',
  'convoy-hit': 'chaser', 'cabinet-raid': 'chaser', 'deputy-hit': 'chaser', 'senate-hit': 'chaser', 'president-hit': 'chaser',
  'blue-decoy': 'fixer', 'hush-money': 'fixer', 'toll-dash': 'fixer', 'blackout-run': 'fixer', 'copper-convoy': 'fixer', 'spaza-drop': 'fixer',
}
// The beats of a free-roam job, in the shape of a drive, or null for a race. job.contact: somebody of its own who
// talks to him, in the shape of the contacts above.
export function jobBeats(job, random = Math.random) {
  if (!job || job.race || job.racers || job.kind === 'dash') return null
  const c = job.contact ?? contacts[BY[job.id] ?? (job.load ? 'fixer' : job.kind === 'stop' ? 'chaser' : job.kind === 'run' ? 'fixer' : '')]
  if (!c) return null
  const one = (list) => (list?.length ? [[c.name, list[Math.floor(random() * list.length) % list.length]]] : undefined)
  const all = (list) => list?.map((text) => [c.name, text])
  // Half the time the first and the last word are meant for the way he talks.
  const own = (kind) => { const mine = c[state.tone]?.[kind]; return one(mine && random() < 0.5 ? mine : c[kind]) }
  return { colour: c.colour, open: own('open'), half: one(c.half), late: one(c.late), hurt: all(c.hurt), seen: all(c.seen), clear: all(c.clear), won: own('won')?.[0], lost: one(c.lost)?.[0] }
}

// ---- the director -------------------------------------------------------------------------------------------
// How long a line stays up: long enough to read with half an eye on the road.
export const readTime = (text) => min(7, max(2.4, 1.5 + String(text).length * 0.052))
export const reason = (why = '') => (/pulled over/i.test(why) ? 'bust' : /boxed/i.test(why) ? 'boxed' : /time/i.test(why) ? 'time' : 'wreck')

// ok(line): whether a line is shown with the choices made (story lines carry { if }).
// frame(dt, s) returns a line when a new one starts, null when the last one ends, undefined for no change.
//   s: { time, step, leg (0..1 of this leg), progress (0..1 of it all), left, damage, heat, seen, near (metres to
//        the nearest hunter), lead (metres, sprints), units (police on the car), quiet (nobody else is speaking) }
// Told lines (open, legs, stops, at, stars, half, last) queue and are never lost. Answers to what happens are said
// only when nothing else is, at most one every GAP seconds and one of a kind every AGAIN, so nobody chatters.
// A voiced line's subtitle stays up a moment after its sound (soundstage.js): CALM is how long this waits for it.
export const GAP = 7, AGAIN = 22, CALM = 1.6
export function createDirector(beats, { ok = () => true, step = 0, delay = 2.5 } = {}) {
  const b = beats ?? {}
  const queue = [], done = new Set(), used = {}, last = {}
  let calm = CALM, current = null, left = 0, clock = 0, spoke = -GAP, before = null, knocks = 0, opened = false
  const tell = (key, lines) => {
    if (!lines?.length || done.has(key)) return
    done.add(key)
    queue.push(...lines.filter(ok))
  }
  const answer = (kind) => {
    if (current || queue.length || clock - spoke < GAP || clock - (last[kind] ?? -Infinity) < AGAIN) return
    const lines = (b[kind] ?? []).filter(ok)
    if (!lines.length) return
    const i = used[kind] ?? 0
    used[kind] = i + 1
    last[kind] = clock
    queue.push(lines[i % lines.length])
  }
  return {
    get knocks() { return knocks },
    get line() { return current },
    // Whether somebody with a recording has the floor, or has only just finished.
    get held() { return calm < CALM },
    get waiting() { return queue.length },
    // The stop's own lines. They go before anything still waiting from the road.
    arrive(i) {
      const lines = b.stops?.[i]?.lines
      if (!lines?.length || done.has('stop' + i)) return
      done.add('stop' + i)
      queue.unshift(...lines.filter(ok))
    },
    frame(dt, s) {
      clock += dt
      calm = s.quiet === false ? 0 : min(CALM, calm + dt)
      const p = before ?? s
      if (!opened && clock >= delay) { opened = true; tell('open', b.open) }
      if (opened) {
        if (b.legs && s.leg >= 0.35 && s.step >= step) tell('leg' + s.step, b.legs[s.step])
        for (const [at, lines] of b.at ?? []) if (s.time >= at) tell('at' + at, lines)
        if (s.heat < p.heat) for (const [n, lines] of Object.entries(b.stars ?? {})) if (s.heat <= +n && s.heat > 0) tell('stars' + n, lines)
        if (s.progress >= 0.5) tell('half', b.half)
        if (s.progress >= 0.86) tell('last', b.last)
        if (s.left <= 45) tell('late', b.late)
      }
      const knocked = s.damage - p.damage > 0.025 || (s.hit && !p.hit)
      if (knocked) knocks++
      if (opened) {
        if (knocked) answer('hurt')
        if (s.units > 0 && !(p.units > 0)) answer('police')
        if (s.lead > 2 && p.lead <= 2 && s.time > 5) answer('passing')
        if (s.lead < -2 && p.lead >= -2 && s.time > 5) answer('passed')
        if (s.heat > 0 && s.seen && !p.seen) answer('seen')
        if (s.heat > 0 && !s.seen && p.seen) answer('clear')
        if (s.near < 45) answer('close')
        if (s.time > 14 && s.lead > 60) answer('ahead')
        if (s.time > 14 && s.lead < -60) answer('behind')
      }
      before = { ...s }
      if (current) {
        // A line cut into by the sound stage keeps the time it has left.
        if (calm < CALM) return undefined
        if ((left -= dt) > 0) return undefined
        current = null
        spoke = clock
        if (!queue.length) return null
      }
      if (!queue.length || calm < CALM) return undefined
      current = queue.shift()
      left = readTime(current[1])
      return current
    },
  }
}

// ---- one run, and what it hands on --------------------------------------------------------------------------
// The story's state for the open world: the choices, the way Sbu talks, the voice rating. story.js sets it.
let state = { flags: {}, tone: null, rating: 'strong' }
export const setState = (s) => { state = { ...state, ...s } }
export function allowed(line) {
  const cond = line?.[2]?.if
  if (!cond) return true
  const [key, value] = cond.split(':')
  return key === 'tone' ? state.tone === value : state.flags?.[key] === value
}
export const wording = (line) => (state.rating === 'strong' && line[2]?.strong) || line[1]

// The last stop made in a story drive, for this session: { mission, step, name, time, x, z, h }.
// A drive lost after it can be taken up from there.
let point = null, resuming = false
export const checkpoint = (mission) => (point?.mission === mission ? point : null)
export const mark = (p) => { point = p }
export const resume = (on) => { resuming = on; if (!on) point = null }
// For world.js at the start of a drive: the checkpoint to start from, once, or null to start at the beginning.
// The clock never resumes with less than a fair share of the limit for the stops still to make.
export function takeUp(mission, limit, stops) {
  const p = resuming ? checkpoint(mission) : null
  resuming = false
  if (!p || !(p.step > 0) || p.step >= stops) { point = null; return null }
  return { ...p, time: min(p.time, limit * (1 - (0.9 * (stops - p.step)) / stops)) }
}

// How the last run ended, for the result card in story.js: { mission, won, line, bonus: { label, pay, kept } }.
let report = null
export const file = (r) => { report = r }
export function collect(mission) {
  const r = report?.mission === mission ? report : null
  report = null
  return r
}
export const kept = (bonus, r) => { try { return !!bonus?.keep(r) } catch { return false } }

// ---- on the screen ----------------------------------------------------------------------------------------------
export function createView(parent, { colours = {}, doc = document, goal = null } = {}) {
  if (!doc.getElementById('beats-style')) {
    const link = doc.createElement('link')
    link.id = 'beats-style'
    link.rel = 'stylesheet'
    link.href = new URL('./missionbeats.css', import.meta.url).pathname
    doc.head.append(link)
  }
  const make = (tag, cls, to) => { const n = doc.createElement(tag); n.className = cls; to?.append(n); return n }
  const root = make('div', 'mb-view', parent)
  const talk = make('div', 'mb-talk', root), who = make('strong', '', talk), text = make('p', '', talk)
  talk.setAttribute('aria-live', 'polite')
  talk.hidden = true
  const task = make('div', 'mb-task', root), label = make('span', '', task), bar = make('i', '', make('div', '', task))
  task.hidden = true
  const side = goal ? make('small', 'mb-side', goal) : null
  if (side) side.hidden = true
  let sideNow = ''
  return {
    root,
    say(line) {
      talk.hidden = !line
      if (!line) return
      const [name] = line
      who.textContent = name === 'gogo' ? 'Gogo' : name ?? ''
      who.hidden = !name
      talk.classList.toggle('mb-told', !name)
      talk.style.setProperty('--who', colours[name] ?? '#b9c4d2')
      text.textContent = wording(line)
      talk.classList.remove('mb-in')
      void talk.offsetWidth
      talk.classList.add('mb-in')
    },
    hush(on) { talk.classList.toggle('mb-hush', !!on) },
    task(name, part = 0) {
      task.hidden = !name
      if (!name) return
      if (label.textContent !== name) label.textContent = name
      bar.style.transform = 'scaleX(' + min(1, max(0, part)).toFixed(3) + ')'
    },
    bonus(b, stands) {
      if (!side) return
      const next = b ? (stands ? '★ ' : '✕ ') + b.label : ''
      if (next === sideNow) return
      sideNow = next
      side.hidden = !next
      side.textContent = next
      side.classList.toggle('mb-lost', !stands)
    },
    dispose() { root.remove(); side?.remove() },
  }
}
