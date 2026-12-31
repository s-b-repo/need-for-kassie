// Hoot or whistle at somebody on the pavement and they react; keep at it and they react more. Everyone has a
// temper of their own (it goes with the person, not with how they look), and it climbs through five stages with
// every hoot: they notice, they answer, they have had enough, and at last they do something about it. Leave them
// alone and they cool down. The person hooted at is the funny one and wins every exchange. Children only wave,
// and nobody whistles at them.
//
//   const bother = createReactions({ walkers, bubbles, random })
//   bother.poke(car, 'hoot' | 'whistle', { night, wet, chase, fast })  -> null, or { p, n, stage, temper, text, act }
//        act: what they did at the end of their patience: 'dance' 'lecture' 'kick' 'flee' 'film' 'bill' 'bless' 'freeze'
//   bother.frame(dt, car)     walks them to the car and back; returns [{ kind: 'kick' | 'film' | 'bill' | 'dance' | 'lecture' | 'bless', p }]
//   createBubbles({ layer, city, random })   speech over heads: say(p, text, meaning, mood), frame(dt), after(camera, w, h), clear()
import * as THREE from './three.module.min.js'
import { FIGURES } from './walkers.js'

const { hypot, atan2, sin, cos, floor, abs, min } = Math
export const REACH = 24 // metres a hoot or a whistle picks somebody out at
export const KEEP = 34 // and the same person goes on being the one, up to here
export const COOL = 9 // seconds of peace that take one hoot off the count
export const FULL = 10 // the hoot that is one too many
export const REST = 45 // seconds they ignore you for after that
export const TEMPERS = ['chill', 'proud', 'hothead', 'shy', 'joker', 'busy', 'hustler', 'dreamer']
const ACT = { still: 0, phone: 1, talk: 2, fold: 3, film: 4, dance: 5, point: 6, shock: 7 }

// Per temper: five stages of being hooted at.
export const HOOT = {
  chill: [
    ['Sharp sharp!', 'Heita!', 'Howzit, my bra', 'I hear you, I hear you'],
    ['Still here. Still fine', 'You okay in there?', 'It is a nice hooter, neh', 'Easy, the day is long'],
    ['Is it stuck? You can tell me', 'I had a cousin like this. We miss the quiet', 'Breathe in. Breathe out. Now don’t hoot', 'My peace is bigger than your battery'],
    ['Okay, now I am a little less chilled', 'You are hooting at a man who has nowhere to be', 'I have slept next to a shebeen. Try harder', 'This was a quiet street, you know'],
    ['Last one, my friend. I am asking nicely', 'Even the dogs have stopped looking', 'I am still calm. My eye is not', 'Somebody hug this driver'],
  ],
  proud: [
    ['Yes? You may speak', 'Do I know you?', 'I was told there would be respect', 'Greet first. Then hoot'],
    ['I do not answer to a hooter', 'I have a name, and it is not PAARP', 'Did your mother raise you in a taxi rank?', 'One hoot is a greeting. Two is a problem'],
    ['I have been hooted at by better cars', 'At my age, and in these shoes!', 'You will lower that hooter when you speak to me', 'I shook hands with a mayor once. This is beneath me'],
    ['Give me your full names and surname', 'I am writing down that number plate', 'This is going to the residents’ group. In capitals', 'I know your uncle. All of you have the same uncle'],
    ['Switch off that car and apologise to the street', 'I will be speaking to your manager', 'You have hooted yourself out of my good books', 'History will not be kind to you'],
  ],
  hothead: [
    ['WHAT?', 'What do you want?', 'Yes?! YES?!', 'Hoot at your own shadow!'],
    ['Do it again. Go on', 'You have a hooter, I have a VOICE', 'Must I come there?', 'Is this road yours? IS IT?'],
    ['I am counting. That is three', 'Get out and hoot with your mouth!', 'I will put that hooter in your cubbyhole!', 'My blood pressure has a number plate now!'],
    ['Hold my bag. Somebody hold my bag!', 'I was having a GOOD day!', 'You see this foot? It has a licence!', 'Keep going! I dare you! KEEP GOING!'],
    ['One more. ONE. MORE', 'Okay! I am taking off my jacket!', 'Everybody saw it! He started it!', 'I am warning your bumper!'],
  ],
  shy: [
    ['Me? No…', 'Oh! Sorry', 'Eish, everybody is looking', '…Hello?'],
    ['I think you want somebody else', 'Please, I am just walking', 'Am I in the way? I will move', 'I don’t have airtime, if that’s it'],
    ['I am going to pretend I am a pole', 'If I look at my phone you will stop, right?', 'This is why I stay home', 'My face is so hot right now'],
    ['Everyone is LOOKING. Please', 'I will be thinking about this for nine years', 'I practised being outside for this?', 'What did I do? Tell me what I did'],
    ['I am moving to another province', 'Okay. Okay. I am about to run', 'My heart cannot do another one', 'Tell my mother I went outside'],
  ],
  joker: [
    ['Taxi! Two to Bree Street!', 'Sorry, I only date trucks', 'Is that the ice cream?', 'Careful, it’s loaded'],
    ['Again! I almost know this song', 'That is a G. A bit flat', 'My goat sounds just like that', 'You called? I am out of office'],
    ['Knock knock. No? Just PAARP? Fine', 'Seven more and you win a kettle', 'I give it four out of ten. Weak finish', 'Even the hooter is tired of you'],
    ['Do you do weddings?', 'I will take the album AND the T-shirt', 'Load-shedding cannot come soon enough for that thing', 'Somewhere a goose is falling in love'],
    ['Encore! No, really, stop', 'We have reached the drum solo', 'Ladies and gentlemen, the man has ONE button', 'I would like to return this driver'],
  ],
  busy: [
    ['I am on a call!', 'Not now', 'Quick, what?', 'Can it be an email?'],
    ['No, not you. Some guy hooting. Yes. Still', 'I have a meeting in four minutes', 'Whatever it is, no', 'You are not on my calendar'],
    ['Hold on, I must deal with a hooter', 'I bill for this, you know', 'Put it in writing', 'I have eleven tabs open and you are all of them'],
    ['I am LATE. Because of YOU', 'Let us circle back to never', 'I am going to escalate this', 'My boss can hear you. My BOSS'],
    ['This is now an incident. I am logging it', 'As per my last look…', 'I have cleared my diary. For you. Congratulations', 'The next hoot goes on the invoice'],
  ],
  hustler: [
    ['You buying?', 'I’ve got chargers, belts, avocados', 'Boss! Boss! What do you need?', 'For you, half price'],
    ['Hooting is free. The second one is R5', 'You want me to watch the car? I am watching it', 'I can get you a quieter one. Cheap', 'I know a man who fixes that sound'],
    ['Ten hoots, one free airtime. Keep the card', 'I am selling earplugs from tomorrow', 'You are chasing my customers', 'That is noise tax. I collect it'],
    ['R20 and I pretend I never saw you', 'Okay, I am recording it and selling the ringtone', 'Final offer: you stop, I stop', 'You owe this corner a cooldrink'],
    ['The bill is coming, my boss', 'I take cash, card and apologies', 'With interest now!', 'I have added a sitting fee'],
  ],
  dreamer: [
    ['Is it… is it a sign?', 'Hm? Was I walking?', 'That sound was purple', 'Hello, big voice'],
    ['The universe is hooting', 'I asked for an answer. I did not expect a car', 'I had a thought. It is gone now', 'Somewhere a cloud heard that'],
    ['Three times. Like in the dream', 'Are you my grandfather?', 'I feel the hoot in my teeth', 'What if I am the car and you are the hoot?'],
    ['The hadedas will hear about this', 'You are hooting at yourself, really', 'I am listening. I am really listening now', 'Everything was so round before you came'],
    ['I understand it now. All of it', 'One more and I will float', 'The prophecy said: nine times', 'My feet have stopped believing in the ground'],
  ],
}
// Being whistled at: a look, an answer, and enough. They win it every time.
export const WHISTLE = {
  chill: [
    ['I am not a sheep, but hello', 'Nice tune', 'Heita, whistler', 'Yebo?'],
    ['You know the rest of that song?', 'Do people come when you do that?', 'My granny whistles better, and she has two teeth', 'Relax, I heard it'],
    ['Drink some water. Your lips are dry', 'You are going to run out of air before I run out of patience', 'Okay, kettle', 'There. Everybody looked. Happy?'],
  ],
  proud: [
    ['I beg your pardon?', 'Try “good afternoon”', 'That was not for me. I am sure of it', 'Whistle at your dog'],
    ['I have a name. You have not earned it', 'Stand up straight when you whistle at people', 'I have ironed this. Show some respect', 'Nobody has ever married a whistle'],
    ['We are done here, and so is your reputation', 'My whole church will hear about you', 'Consider yourself looked down upon', 'I am out of your league and out of your street'],
  ],
  hothead: [
    ['Who whistled? WHO?', 'I am not a dog!', 'Say it with WORDS!', 'You lost something?'],
    ['Whistle again and swallow it!', 'Come and whistle HERE!', 'You want attention? You have ALL of it now!', 'I bit a referee once!'],
    ['Lock your doors, whistler!', 'I have your face. I have your plate. I have TIME', 'Your teeth are making that sound? Enjoy them!', 'That is IT! Where is my shoe?'],
  ],
  shy: [
    ['Oh no. Oh no, is it me?', 'I am just… going that way', '*looks behind them* There is nobody there', 'Hi. Sorry. Bye'],
    ['Please find another person', 'I am going to walk faster now', 'I don’t know what the answer to a whistle is', 'My mother warned me about birds like you'],
    ['I am crossing the road. Please don’t clap', 'Goodbye forever', 'I am putting my hood up. I have no hood', 'This is going in the diary'],
  ],
  joker: [
    ['Kettle’s boiling!', 'Offside? Never!', 'Who let the referee out?', 'Is that you or the tyre?'],
    ['*whistles back, much better*', 'I also do weddings and lost dogs', 'Wrong key, right confidence', 'Your puncture is singing'],
    ['Full time! Go home, ref!', 'That is a yellow card for you', 'Budgie on the loose! Somebody bring a cloth!', 'I have heard better from a vuvuzela with a cold'],
  ],
  busy: [
    ['Do you have an appointment?', 'Walking. Talking. Busy', 'I only answer to emails', 'No thank you, no survey'],
    ['I charge from the second whistle', 'Unsubscribe', 'Sorry, there is a bird on the line', 'My time is money and you have none of it'],
    ['I have blocked you. In real life', 'Please hold… forever', 'That is going to HR. I AM HR', 'Your whistle is important to us. Goodbye'],
  ],
  hustler: [
    ['You want a taxi, a phone or advice?', 'Yes boss, what must I bring?', 'I sell whistles. Better ones', 'You rang?'],
    ['Whistling lessons: R30', 'For R10 I turn around', 'I can whistle you a discount', 'You break it, you buy it. That goes for the peace'],
    ['That was my last free look', 'I am sending you a statement', 'You could have bought two avocados with that breath', 'Shop closed!'],
  ],
  dreamer: [
    ['A bird! In a car!', 'Do it again, softer, for the trees', 'I knew that tune before I was born', 'Was that the wind being rude?'],
    ['The stars also whistle. They have manners', 'I am following it. Nobody stop me', 'My left shoe liked that', 'You sound like a door that is in love'],
    ['Now it is stuck in my head and there was so little room', 'The song is over. Go in peace', 'I have given your whistle to a pigeon', 'I am a tree. Trees do not turn around'],
  ],
}
// The hoot too many: what they do, and what they say while they do it.
export const LAST = {
  chill: ['dance', ['Fine. If you can’t beat the hooter, dance to it', 'It HAS a beat, hey', 'This is my song now']],
  proud: ['lecture', ['Now you will LISTEN', 'In my day a hooter was for cows', 'Sit up. This will take a while']],
  hothead: ['kick', ['That’s it! I’m coming there!', 'Say hello to my shoe!', 'HOOT NOW! HOOT NOW!']],
  shy: ['flee', ['AAAH!', 'I can’t! I can’t!', 'Leave me out of iiiiit!']],
  joker: ['dance', ['And a one, and a two!', 'Everybody! Hands up for the hooter!', 'You hoot, I dance, we split the money']],
  busy: ['film', ['Smile. You are going on the group', 'Guys, day one of being hooted at', 'This is evidence AND content']],
  hustler: ['bill', ['One listening fee, thank you', 'Here is your invoice', 'Twenty rand. I heard every note']],
  dreamer: ['bless', ['I forgive you, small loud car', 'Go. The road has chosen you', 'I bless this hooter and all who sit behind it']],
}
// Some people have something of their own to say, whatever their temper.
export const PEOPLE = {
  gogo: ['I raised seven like you. Two of them hoot as well', 'Hoot again and I tell your mother. I will find her', 'My child, I am deaf on that side. Try the other one', 'Come and carry this bag instead of making noise', 'I walked to school past lions. What is a hooter?', 'You are too thin to be so loud', 'Is that how you ask an old woman to cross?', 'I am praying for you. Loudly'],
  elder: ['In 1974 a car had a bell and we were happy', 'My knees don’t turn for hooters', 'I have been late since before you were born', 'Say it slowly, I am old', 'I had that same car. It also shouted', 'Sonny, the button is for emergencies', 'When I was young we whistled at trains', 'I am walking as fast as 1951 allows'],
  guard: ['Sign in at the gate, sir', 'I am watching you. It is literally my job', 'Hooting is not on the visitors’ list', 'Unit two, we have a noisy one', 'I can see you on four cameras', 'Twelve-hour shift, and now this', 'Parking is on the left. Silence is on the right', 'I have written it in the book. In pen'],
  worker: ['I work with an angle grinder. That is nothing', 'Come and hoot on site, we start at five', 'Is that thing SABS approved?', 'Tools down, everybody, he wants something', 'I will fix that hooter. With a hammer', 'Lunch is thirty minutes and you took four', 'You need a hard hat for this conversation', 'My boss also only has one tone'],
  jogger: ['Can’t stop! Heart rate!', 'You made me run a personal best', 'Is that for my form?', 'Kilometre eight! Leave me!', 'Hoot on the uphill, that’s when I need it', 'You drive, I’ll live longer', 'I paused my watch for THIS?', 'Race you to the robot!'],
  youth: ['Bro. Bro. Why?', 'That’s so last year, my guy', 'Okay but do it for the video', 'My data costs more than your car', 'Big car energy, small hooter', 'Not the uncle hoot!', 'I’m telling the whole grade', 'You’re trending. Not in a good way'],
  child: ['Again! Again!', 'Mama, the car said hello!', 'PAARP PAARP!', 'Do the truck one!', 'Bye car!', 'Hello! Hello! Hello!', 'I have a car too. It’s small', 'That’s the loudest one today!'],
}
// And the moment has its own.
export const MOMENT = {
  night: ['People are SLEEPING!', 'It is the middle of the night, my friend', 'Who hoots in the dark? Criminals and owls', 'You just woke up eleven dogs', 'The moon also heard you', 'Go to bed!'],
  wet: ['I am WET and you are HOOTING?', 'Hoot when you’re offering a lift!', 'Open the door or close the noise', 'Are you hooting at the rain? It won’t stop either', 'My shoes are soup and now this', 'If you splash me I will find you'],
  chase: ['The POLICE are behind you and you greet ME?', 'Drive! DRIVE! We can talk later!', 'Don’t look at me, I don’t know you!', 'Boss, you have bigger problems', 'Blue lights! Behind you! Yoh!', 'I saw nothing. Go, go, go!'],
  fast: ['Slow down, then hoot!', 'What was THAT?', 'Hoooot to you toooo!', 'Fast car, slow brain!', 'You dropped your manners back there!', 'I got half of that!'],
}
// Those standing by, when somebody is being bothered.
export const BYSTANDER = ['Hayi, leave them alone!', 'Is he still hooting?', 'It’s personal, I think', 'Take it outside. Oh. You are', 'I’m with the one on foot', 'Yoh, get a room', 'Some people have no hobbies', 'Who is winning?', 'I’ve been here since the third hoot', 'They were just walking!', 'Shame, he’s lonely', 'Somebody take his battery', 'I came out for bread and got a show', 'My money is on the pedestrian', 'It’s the same car as yesterday!', 'That’s not how you make friends', 'He hoots, she hoots, we all hoot', 'Hoot at me, I’m ready!', 'Can you two finish? The baby is asleep', 'Aow, let the person walk']

export const LINES = [HOOT, WHISTLE].flatMap((t) => Object.values(t).flat(2)).concat(Object.values(LAST).flatMap(([, l]) => l), Object.values(PEOPLE).flat(), Object.values(MOMENT).flat(), BYSTANDER)
// The recording of a line (tools/street_voices.mjs): public/assets/talk/<voiceId>-m.ogg and -f.ogg, then -m2, -m3, -f2 and -f3.
export const voiceId = (text) => { let h = 2166136261; for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619); return (h >>> 0).toString(36) }
const HERS = new Set(['woman', 'lady', 'gogo', 'braids', 'baddie', 'curvy', 'thick', 'hoodgirl'])
// Who speaks: a man's or a woman's recording, and how high this one's voice is. It stays theirs.
export const VOICES = 3 // people for each line and sex
export function voiceOf(p) {
  const f = FIGURES[p.kind], hers = HERS.has(f) || (f === 'child' && p.seed > 0.5)
  return { sex: hers ? 'f' : 'm', take: Math.floor(p.seed * 7919) % VOICES, rate: (f === 'heavy' || f === 'strong' ? 0.93 : f === 'scrawny' || f === 'youth' ? 1.06 : 1) * (0.88 + 0.26 * ((p.seed * 613) % 1)) }
}
export const clipOf = (text, p) => { const { sex, take } = voiceOf(p); return voiceId(text) + '-' + sex + (take ? take + 1 : '') + '.ogg' }
export const temper = (p) => TEMPERS[floor((p.seed * 997) % TEMPERS.length)]
// How far gone somebody is after n hoots: 0..4.
export const stageOf = (n) => (n <= 1 ? 0 : n <= 3 ? 1 : n <= 5 ? 2 : n <= 7 ? 3 : 4)
const POSE = ['talk', 'talk', 'fold', 'point', 'point']

// Clean handler metadata for every pedestrian endgame emitted by bother.frame() — including the
// 3 previously dropped endgames ('dance', 'lecture', 'bless') so world.js can wire all 7 cleanly.
const LECTURE_TOASTS = [
  'Gauteng auntie gave you a full lecture on patience and indicators.',
  '“In my day we greeted people, we did not PAARP at them!”',
  'The whole pavement nodded while you got scolded for your hooter.',
]
export const ENDGAME_HANDLERS = {
  dance: {
    kind: 'dance',
    pose: 'dance',
    duration: 6,
    hustleEvent: 'street-dance',
    hustlePts: 250,
    cash: 60,
    callout: 'PAVEMENT JAM!',
    tone: 'purple',
    toast: 'They turned your hooter into an Amapiano groove! (+250 Hustle · +R60)',
  },
  lecture: {
    kind: 'lecture',
    pose: 'point',
    duration: 5,
    mood: 'angry',
    mavisEvent: 'lecture',
    callout: 'STREET LECTURE!',
    tone: 'gold',
    toast: LECTURE_TOASTS[0],
  },
  bless: {
    kind: 'bless',
    pose: 'shock',
    duration: 5,
    repair: 0.08,
    boostAdd: 0.15,
    luckSeconds: 120,
    callout: 'HAMBA KAHLE!',
    tone: 'mint',
    toast: '“Hamba kahle, my child.” Street blessing (+8% patch · +15% boost)',
  },
  kick: {
    kind: 'kick',
    pose: 'point',
    bump: 3,
    sfx: 'body-thud',
    toast: 'They kicked your car. Fair enough',
  },
  bill: {
    kind: 'bill',
    pose: 'talk',
    cost: 20,
    toast: 'Listening fee: R20',
  },
  film: {
    kind: 'film',
    pose: 'film',
    cash: 40,
    toast: 'You are in their video (+R40)',
  },
  flee: {
    kind: 'flee',
    pose: 'none',
    toast: 'They had enough and bolted down the block.',
  },
}

export function resolveEndgame(kind, { random = Math.random } = {}) {
  const base = ENDGAME_HANDLERS[kind]
  if (!base) return null
  if (kind === 'lecture') {
    const toast = LECTURE_TOASTS[floor(random() * LECTURE_TOASTS.length) % LECTURE_TOASTS.length]
    return { ...base, toast }
  }
  return { ...base }
}

// One-call host helper so world.js:5681 handles dance, lecture, and bless in 1 line.
export function applyEndgame(event, h = {}) {
  const meta = event?.meta ?? resolveEndgame(event?.kind)
  if (!meta) return null
  if (meta.kind === 'dance') {
    h.hustleOnly?.(meta.hustleEvent, { pts: meta.hustlePts })
    if (meta.cash) h.pay?.(meta.cash, 'Pavement hooter jam', 'street')
    h.showCallout?.(meta.callout, '+250 Hustle · Street groove', meta.tone, 2.2)
    h.say?.(meta.toast, 3.5)
    h.deeds?.add?.('ped-dance')
  } else if (meta.kind === 'lecture') {
    h.showCallout?.(meta.callout, 'Manners on the street!', meta.tone, 2.2)
    h.say?.(meta.toast, 4)
    if (h.satnav && h.gpsSay) h.gpsSay(h.satnav.event('lecture'))
    h.deeds?.add?.('ped-lecture')
  } else if (meta.kind === 'bless') {
    if (h.car) {
      if (meta.repair) h.car.damage = Math.max(0, (h.car.damage ?? 0) - meta.repair)
      if (meta.boostAdd) h.car.tank = Math.min(1, (h.car.tank ?? 0) + meta.boostAdd)
    }
    h.wear?.repair?.(meta.repair)
    h.showCallout?.(meta.callout, 'Road luck · +8% patch & boost', meta.tone, 2.4)
    h.say?.(meta.toast, 4)
    h.deeds?.add?.('ped-bless')
  } else if (meta.kind === 'kick') {
    h.stage?.play?.(meta.sfx, 1)
    h.bump?.(meta.bump)
    h.say?.(meta.toast, 3)
  } else if (meta.kind === 'bill') {
    const r = h.wallet?.spend?.(meta.cost, 'Listening fee')
    h.say?.(r === false || r?.ok === false ? 'They want R20 for listening. You don’t have it' : meta.toast, 3)
  } else if (meta.kind === 'film') {
    h.pay?.(meta.cash, 'You are in their video')
  }
  return meta
}

export function createReactions({ walkers, bubbles, random = Math.random } = {}) {
  const minds = new Map(), told = [], news = []
  let last = null
  const heading = (p, t) => atan2(t.x - p.x, p.z - t.z)
  const free = (p) => p.state === 'up' && !p.gone && !p.odd && !p.crime && !(p.fear > 0) && !(p.dodge > 0) && (!p.path || minds.get(p)?.going)
  // A line not heard lately, or else one of the two heard longest ago.
  function pick(list) {
    const fresh = list.filter((l) => !told.includes(l)), from = fresh.length ? fresh : [...list].sort((a, b) => told.lastIndexOf(a) - told.lastIndexOf(b)).slice(0, 2)
    const line = from[floor(random() * from.length) % from.length]
    told.push(line)
    if (told.length > 160) told.shift()
    return line
  }
  // Whoever it was last time, while they are near; otherwise the nearest, those ahead of the car first.
  function target(car, whistle) {
    const ok = (p) => free(p) && !(whistle && FIGURES[p.kind] === 'child')
    if (last && ok(last) && walkers.people.includes(last) && hypot(last.x - car.x, last.z - car.z) < KEEP) return last
    let best = null, bd = REACH
    for (const p of walkers.people) {
      if (!ok(p)) continue
      const dx = p.x - car.x, dz = p.z - car.z, d = hypot(dx, dz), behind = dx * sin(car.h ?? 0) - dz * cos(car.h ?? 0) < 0
      if (d < REACH && d * (behind ? 1.8 : 1) < bd) { bd = d * (behind ? 1.8 : 1); best = p }
    }
    return best
  }
  function stop(p, car, act, seconds) {
    // Those in a scene or at a stall keep their place and only turn; the others stop for it.
    if (!p.pin) { p.wait = seconds; p.act = ACT[act] ?? 0 }
    p.face = heading(p, car)
  }
  function send(p, to) { p.path = [{ x: p.x, z: p.z }, { x: to.x, z: to.z, pace: 1.5 }]; p.leg = 1; p.wait = 0; p.act = ACT.point }
  function release(p, m) {
    m.going = null
    if (!p.path) return
    p.path = null; p.act = 0; p.face = null
    if (p.state === 'up' && !(p.fear > 0)) { p.fear = 0.01; p.delay = 0; p.think = 0 } // back to the pavement (walkers.js)
  }
  return {
    minds,
    get target() { return last },
    poke(car, how = 'hoot', ctx = {}) {
      const p = target(car, how === 'whistle')
      if (!p) return null
      last = p
      const m = minds.get(p) ?? { n: 0, calm: 0, rest: 0, going: null }
      minds.set(p, m)
      m.calm = 0
      if (m.going) return { p, n: m.n, stage: 4, temper: temper(p), text: '', act: null }
      const kid = FIGURES[p.kind] === 'child', mood = temper(p)
      if (kid) {
        const text = pick(PEOPLE.child)
        stop(p, car, 'dance', 1.8)
        bubbles?.say(p, text)
        return { p, n: 0, stage: 0, temper: 'child', text, act: null }
      }
      if (m.rest > 0) {
        if (!p.pin) p.face = heading(p, car) + Math.PI
        return { p, n: m.n, stage: 4, temper: mood, text: '', act: null }
      }
      m.n++
      const stage = stageOf(m.n)
      if (m.n >= FULL) {
        const [act, lines] = LAST[mood], text = pick(lines)
        m.n = 0; m.rest = REST
        bubbles?.say(p, text, '', act === 'kick' || act === 'lecture' ? 'angry' : '')
        if (act === 'flee') { p.wait = 0; p.fear = 7; p.delay = 0; p.think = 0; p.fx = car.x; p.fz = car.z; p.act = 0 }
        // Only a car that has stopped gets walked up to.
        else if ((act === 'kick' || act === 'bill' || act === 'lecture') && !p.pin && hypot(car.vx ?? 0, car.vz ?? 0) < 2) { m.going = { act, t: 0, there: false }; approach(p, m, car) }
        else { const kind = act === 'kick' || act === 'bill' ? 'lecture' : act; stop(p, car, act === 'film' ? 'film' : act === 'dance' ? 'dance' : act === 'bless' ? 'shock' : 'point', 6); news.push({ kind, p, meta: resolveEndgame(kind, { random }) }) }
        return { p, n: FULL, stage: 4, temper: mood, text, act }
      }
      // Now and then who they are, or what is going on, speaks instead of the temper.
      const own = PEOPLE[FIGURES[p.kind]], now = ctx.chase ? MOMENT.chase : ctx.fast ? MOMENT.fast : ctx.wet ? MOMENT.wet : ctx.night ? MOMENT.night : null
      const dice = random()
      const text = pick(now && dice < 0.3 ? now : own && how === 'hoot' && dice > 0.62 ? own : how === 'whistle' ? WHISTLE[mood][min(2, floor(stage / 1.5))] : HOOT[mood][stage])
      stop(p, car, mood === 'busy' && stage < 2 ? 'phone' : mood === 'shy' && stage > 1 ? 'shock' : mood === 'joker' && stage > 2 ? 'dance' : POSE[stage], 2.2 + 0.5 * stage)
      bubbles?.say(p, text, '', mood === 'hothead' && stage > 0 || stage > 3 && mood !== 'chill' && mood !== 'shy' ? 'angry' : '')
      // The street takes an interest.
      if (stage >= 2 && random() < 0.4) {
        const q = walkers.people.find((o) => o !== p && free(o) && !o.path && FIGURES[o.kind] !== 'child' && hypot(o.x - p.x, o.z - p.z) < 14)
        if (q) { stop(q, p, random() < 0.5 ? 'film' : 'fold', 4); bubbles?.say(q, pick(BYSTANDER)) }
      }
      return { p, n: m.n, stage, temper: mood, text, act: null }
    },
    frame(dt, car) {
      const out = news.splice(0)
      for (const [p, m] of minds) {
        if (p.gone || p.state !== 'up') { minds.delete(p); if (last === p) last = null; if (p.path && m.going) p.path = null; continue }
        if (m.rest > 0) m.rest -= dt
        if ((m.calm += dt) > COOL && m.n > 0) { m.n--; m.calm = 0 }
        const g = m.going
        if (g) {
          g.t += dt
          const near = abs(hypot(p.x - g.x, p.z - g.z)) < 0.6
          if (p.fear > 0 || g.t > 14 || hypot(car.vx ?? 0, car.vz ?? 0) > 3) { release(p, m); continue }
          if (!g.there && near) {
            g.there = true; g.left = 2.6
            p.path = [{ x: p.x, z: p.z, go: () => false }]; p.leg = 0; p.act = ACT[g.act === 'bill' ? 'talk' : 'point']
            out.push({ kind: g.act, p, meta: resolveEndgame(g.act, { random }) })
          }
          if (g.there) { p.face = heading(p, car); if ((g.left -= dt) <= 0) release(p, m) }
        } else if (m.n === 0 && m.rest <= 0 && m.calm > COOL) minds.delete(p)
      }
      return out
    },
    clear() { for (const [p, m] of minds) if (m.going) release(p, m); minds.clear(); last = null; news.length = 0 },
  }
  // To the side of the car they are on, an arm's length from the bodywork.
  function approach(p, m, car) {
    const fx = sin(car.h), fz = -cos(car.h), side = (p.x - car.x) * -fz + (p.z - car.z) * fx >= 0 ? 1 : -1, off = (car.width ?? 1.8) / 2 + 0.75
    m.going.x = car.x - fz * side * off + fx * 0.6; m.going.z = car.z + fx * side * off + fz * 0.6
    send(p, m.going)
  }
}

const at = new THREE.Vector3()
// speak(p, text): the same words out loud (world.js, soundstage.js street).
export function createBubbles({ layer = null, city = null, speak = null } = {}) {
  const list = []
  const remove = (i) => list.splice(i, 1)[0].el?.remove()
  return {
    list,
    // recorded: false for a line nobody has spoken into assets/talk (taxiwork.js), so that the page does not ask for it.
    say(p, text, meaning = '', mood = '', seconds = 0, recorded = true) {
      if (!text) return
      const old = list.findIndex((b) => b.p === p)
      if (old >= 0) remove(old)
      let el = null
      if (layer) {
        el = document.createElement('div'); el.className = 'yell' + (mood === 'angry' ? ' angry' : '')
        const b = document.createElement('b'); b.textContent = text; el.append(b)
        if (meaning) { const s = document.createElement('small'); s.textContent = meaning; el.append(s) }
        el.hidden = true
        layer.append(el)
      }
      if (recorded) speak?.(p, text)
      list.push({ p, el, text, left: seconds || 1.7 + text.length * 0.05 })
      if (list.length > 7) remove(0)
    },
    frame(dt) { for (let i = list.length - 1; i >= 0; i--) if ((list[i].left -= dt) <= 0 || list[i].p.gone) remove(i) },
    after(camera, w, h) {
      for (const { p, el } of list) {
        if (!el) continue
        at.set(p.x, (p._y ?? 0) + (p.state === 'up' ? 2.02 : 0.9) * p.size, p.z).project(camera)
        el.hidden = at.z > 1 || abs(at.x) > 1.05 || abs(at.y) > 1.05 || !!city?.blocked(camera.position.x, camera.position.z, p.x, p.z, 2.2, false)
        if (!el.hidden) el.style.transform = 'translate(' + (((at.x + 1) / 2) * w).toFixed(1) + 'px, ' + (((1 - at.y) / 2) * h).toFixed(1) + 'px) translate(-50%, -100%)'
      }
    },
    clear() { while (list.length) remove(0) },
  }
}
