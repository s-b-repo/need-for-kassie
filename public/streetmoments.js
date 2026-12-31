// Things you see happen on a Gauteng pavement: a wife who has followed her husband to the wrong address,
// a couple whose argument has drawn a crowd, dancers filming a TikTok round a ring light, a prank reel
// that goes wrong, a proposal, a braai, a preacher with a loudspeaker. One is set out ahead of the car every
// so often. The people are walkers (walkers.hold, kind 'cast'), so they run from trouble and can be
// knocked down like anyone else, and a scene somebody has run from is over.
//
// Some are drunk friends outside a tavern, a pub or a club (bar: true): they shout, laugh and want to fight each other,
// and love each other very much. Those are heard as well as read; tools/bar_voices.py makes the voices.
//
// Stop beside one and press 3 to film it: hold still for FILM seconds and the clip pays by its views.
// Everyone is an invented adult and nothing explicit is shown or said.
//
//   const moments = createMoments({ scene, city, ground, random, walkers, layer, say, pay, cue, voice, clean })
//     voice(id, { distance, over })  plays a recorded line, gives its seconds, or 0 when somebody is talking (soundstage.js pavement)
//     clean()  true when the player wants no rude words
//     layer  the element that carries speech bubbles (world.js #rw-yells)
//   moments.frame(dt, { car, night, hour, wet, busy, bars })  ->  spots for walkers.hold. busy: no prompts, no filming
//   moments.after(camera, w, h)   once the walkers have moved: phones in hands, bubbles over heads
//   moments.key(e)                true when it used the key (3)
//   moments.spawn(id)             set out a scene now (tests, tools);  moments.live, moments.dispose()
import * as THREE from './three.module.min.js'
import { along } from './roam.js'

const { sin, cos, hypot, abs, min, max, floor, round, PI } = Math
export const FILM = 6 // seconds of filming for a clip
export const NEAR = 20 // metres from which a scene can be filmed
export const HEAR = 48 // metres from which it is heard
export const GONE = 240 // metres at which it is dropped
export const LIFE = 200 // seconds it goes on for
export const GAP = [22, 48] // seconds between scenes
export const MOST = 2 // scenes at once
export const BAR_GAP = [25, 60] // seconds between drunk friends, when there is a bar ahead
export const BAR_HOURS = [11, 4] // from late morning into the small hours
// walkers.js arm poses
export const ACT = { still: 0, phone: 1, talk: 2, fold: 3, film: 4, dance: 5, point: 6, shock: 7 }

const WOMEN = ['baddie', 'curvy', 'thick', 'lady', 'braids', 'woman', 'hoodgirl']
const MEN = ['man', 'strong', 'locs', 'heavy', 'hoodie', 'scrawny', 'youth']

// cast: [role, along the pavement, away from the road (m), facing, pose, figure or list, { top, legs }].
// Facing: degrees, 0 along the street, 90 away from the road, −90 to the road; or a role's name, to look at them.
// lines: [role, what is said, what it means (when it is not English), 'angry' for a shout, more].
// more: { clip: a recorded line, laugh: 'bar-laugh-1' over it, pose: { role: pose }, clean: [text, meaning] instead }.
// props: [kind, along, away, facing].
export const SCENES = {
  'wrong-address': {
    title: 'Caught at the wrong address', views: 3,
    cast: [
      ['wife', 0, 0, 'husband', 'point', ['baddie', 'curvy'], { top: 0xc2185b, legs: 0x1b1b24 }],
      ['husband', 1.5, 0.1, 'wife', 'shock', ['heavy', 'man'], { top: 0xe8e6e0, legs: 0x2c3e5e }],
      ['other', 2.6, 0.6, 'wife', 'fold', ['curvy', 'braids', 'baddie'], { top: 0xd9b23a, legs: 0x3a1c4a }],
      ['fan', -1.9, 0.7, 'husband', 'film', WOMEN], ['neighbour', 4.2, 0.2, 'wife', 'film', MEN],
    ],
    lines: [
      ['wife', 'You said you were in Polokwane!', '', 'angry'], ['husband', 'Baby, the road was closed'],
      ['other', 'Wait. BABY?'], ['neighbour', 'Yoh yoh yoh, part one!'], ['wife', 'Your location is ON, Sipho!', '', 'angry'],
      ['other', 'He told me you are his cousin'], ['husband', 'Ngiyaxolisa!', 'I am sorry!'], ['fan', 'Hayibo, she drove here in slippers'],
      ['wife', 'Whose earrings are in my car?', '', 'angry'], ['husband', 'They are… load-shedding earrings'], ['other', 'Sies! Keep him, sisi'],
    ],
  },
  'madam-and-the-trainer': {
    title: 'She said it was gym', views: 3,
    cast: [
      ['husband', 0, 0, 'wife', 'point', ['man', 'elder'], { top: 0x2f4a7a, legs: 0x4a4238 }],
      ['wife', 1.6, 0, 'husband', 'talk', ['curvy', 'baddie'], { top: 0xff4f8b, legs: 0x15161b }],
      ['trainer', 2.7, 0.5, 'husband', 'shock', ['strong'], { top: 0x1d1f26, legs: 0x23262e }],
      ['fan', -1.8, 0.6, 'wife', 'film', MEN], ['aunty', 4.3, 0.3, 'husband', 'film', ['gogo', 'lady']],
    ],
    lines: [
      ['husband', 'Gym closed at SIX, Lerato!', '', 'angry'], ['wife', 'We were doing cool-downs'], ['trainer', 'Boss, I only do the meal plans'],
      ['husband', 'At a guest house?', '', 'angry'], ['wife', 'They have a very good breakfast'], ['aunty', 'Hayibo! On a weekday!'],
      ['trainer', 'So the contract is cancelled?'], ['husband', 'I PAID for that membership!', '', 'angry'], ['fan', 'Guys, like and follow for part two'],
      ['wife', 'You also have two phones, Themba'], ['husband', '…One is for work'],
    ],
  },
  'bags-on-the-lawn': {
    title: 'His clothes are outside', views: 2,
    cast: [
      ['her', 0, 0.4, 'him', 'fold', ['thick', 'lady'], { top: 0x6b2a8a, legs: 0x15161b }],
      ['him', 1.9, 0, 'her', 'talk', ['scrawny', 'locs'], { top: 0xc9c4b8, legs: 0x3a4a6a }],
      ['friend', -1.1, 0.7, 'him', 'point', ['braids', 'hoodgirl']], ['fan', 4.0, 0.4, 'her', 'film', MEN],
    ],
    props: [['suitcase', 1.1, 0.6, 20], ['clothes', 2.5, 0.7, 70], ['clothes', 0.7, -0.4, 200]],
    lines: [
      ['her', 'Your mother can iron for you now'], ['him', 'Just let me get the PlayStation'], ['friend', 'Hamba! Go!', '', 'angry'],
      ['her', 'The PlayStation stays. It chose me'], ['him', 'At least the charger?'], ['fan', 'Bhuti, she folded them first. She still loves you'],
      ['her', 'Thula wena!', 'You, be quiet!', 'angry'], ['him', 'Where must I sleep?'], ['friend', 'By Precious! Ask Precious!', '', 'angry'],
    ],
  },
  'amapiano-challenge': {
    title: 'TikTok dance challenge', views: 2,
    cast: [
      ['lead', 0, 0.2, -90, 'dance', ['baddie'], { top: 0xf2347a, legs: 0x7a0f3a }],
      ['left', -1.1, 0.7, -90, 'dance', ['curvy'], { top: 0xf5f1e8, legs: 0x2c4f8a }],
      ['right', 1.1, 0.7, -90, 'dance', ['braids', 'hoodgirl'], { top: 0x18a999, legs: 0x15161b }],
      ['camera', 0, -1.0, 90, 'film', ['youth', 'locs']],
    ],
    props: [['ring', 0.8, -1.0, 90], ['speaker', -1.7, -0.5, 60]],
    lines: [
      ['camera', 'And five, six, seven, go!'], ['lead', 'Do not cut my shoes out!'], ['left', 'I was off beat. Again!'],
      ['right', 'Hai, take number nineteen'], ['camera', 'The taxi is in the shot. Leave it, it is art'], ['lead', 'Hold the ending. HOLD it!'],
      ['left', 'My knees are on overtime'], ['camera', 'Four hundred likes already!'],
    ],
  },
  'fit-check': {
    title: 'Outfit reel', views: 1,
    cast: [
      ['model', 0, 0.3, -90, 'dance', ['baddie', 'curvy'], { top: 0xe0b64a, legs: 0x8a1020 }],
      ['friend', 1.3, 0.6, -90, 'fold', ['lady', 'braids'], { top: 0xf5f1e8, legs: 0x1b1b24 }],
      ['camera', -0.1, -1.0, 90, 'film', ['hoodgirl', 'woman']],
    ],
    props: [['ring', -0.9, -1.0, 90]],
    lines: [
      ['camera', 'Fit check! Where is the dress from?'], ['model', 'Small Street, my love. R180'], ['friend', 'Tell them the shoes are mine'],
      ['model', 'The shoes are from management'], ['camera', 'Spin! Slower. You are not a tumble dryer'], ['friend', 'Now do me before the sun goes'],
      ['model', 'Dankie, dankie, link in bio'],
    ],
  },
  'prank-reel': {
    title: 'A prank reel goes wrong', views: 2,
    cast: [
      ['prankster', 0, 0, 'victim', 'talk', ['youth', 'scrawny']], ['victim', 1.4, 0.1, 'prankster', 'point', ['heavy', 'strong'], { top: 0x8a2f2a, legs: 0x23262e }],
      ['camera', -1.5, 0.6, 'victim', 'film', ['hoodie', 'locs']],
    ],
    lines: [
      ['prankster', 'It is a prank, my bra! There is the camera!'], ['victim', 'Where is my LUNCH?', '', 'angry'], ['camera', 'Bro, abort. Abort'],
      ['prankster', 'It is for the content!'], ['victim', 'That was a full kota. With russian!', '', 'angry'], ['camera', 'I am still rolling though'],
      ['prankster', 'We will buy you two'], ['victim', '…And a cold drink'],
    ],
  },
  'proposal': {
    title: 'She said yes', views: 2,
    cast: [
      ['him', 0, 0, 'her', 'talk', ['strong', 'locs', 'man'], { top: 0xf5f1e8, legs: 0x1a1c20 }],
      ['her', 1.2, 0, 'him', 'shock', ['curvy', 'baddie', 'lady'], { top: 0xb01030, legs: 0x5e0a1c }],
      ['friend', 2.7, 0.6, 'him', 'film', WOMEN], ['bra', -1.5, 0.6, 'her', 'film', MEN],
    ],
    props: [['roses', 0.55, 0.7, 0], ['speaker', -0.8, 0.9, -60]],
    lines: [
      ['him', 'Will you marry me?'], ['her', 'Yoh! Here? By the robot?'], ['friend', 'Say yes, my battery is on 4%!'], ['her', 'YES!'],
      ['bra', 'Uncle, start preparing the cows!'], ['him', 'About the lobola…'], ['her', 'We take EFT'], ['friend', 'I am crying. I am live and I am crying'],
    ],
  },
  'pavement-braai': {
    title: 'Pavement braai', views: 1, from: 10, to: 23,
    cast: [
      ['chef', 0, 0.5, 'critic', 'talk', ['heavy', 'elder'], { top: 0x2f7a4a, legs: 0x4a4238 }],
      ['critic', 1.6, 0.4, 'chef', 'fold', ['man', 'strong']], ['guest', 1.0, -0.6, 'chef', 'dance', ['thick', 'curvy'], { top: 0xf08a24, legs: 0x23262e }],
      ['cousin', -1.4, 0.2, 'chef', 'phone', MEN],
    ],
    props: [['braai', 0.7, 0.2, 0], ['speaker', -0.9, 0.9, -80], ['cooler', 2.3, 0.8, 10]],
    lines: [
      ['critic', 'You are turning it too much'], ['chef', 'Who holds the tongs?'], ['critic', '…You hold the tongs'], ['guest', 'This is my song!'],
      ['cousin', 'Bring ice. No, ICE. For the cooler'], ['chef', 'Ten minutes'], ['guest', 'You said ten minutes at two o’clock'], ['critic', 'The boerewors is crying, my bra'],
    ],
  },
  'street-preacher': {
    title: 'The word on the corner', views: 1, from: 6, to: 20,
    cast: [
      ['preacher', 0, 0.4, -90, 'point', ['elder', 'man'], { top: 0x1d1f26, legs: 0x1a1c20 }],
      ['gogo', 1.5, 0.2, 'preacher', 'dance', ['gogo'], { top: 0xf5f1e8, legs: 0x1f5a37 }], ['heckler', -1.7, 0.1, 'preacher', 'fold', ['hoodie', 'youth']],
    ],
    props: [['speaker', 0.8, 0.9, -90]],
    lines: [
      ['preacher', 'You in that car! YES, you!', '', 'angry'], ['gogo', 'Amen!'], ['preacher', 'Do you indicate? Even when nobody is looking?'],
      ['heckler', 'Pastor, nobody in Joburg indicates'], ['gogo', 'Preach!'], ['preacher', 'The yellow lane is not a gift to you!', '', 'angry'], ['heckler', '…That one was for me'],
    ],
  },
  'bumper-kiss': {
    title: 'Whose fault was it?', views: 1,
    cast: [
      ['her', 0, 0, 'him', 'point', ['lady', 'baddie'], { top: 0x1f7a8a, legs: 0x15161b }], ['him', 1.5, 0, 'her', 'talk', ['man', 'heavy']],
      ['expert', 0.8, 1.0, -90, 'fold', ['elder', 'guard']], ['fan', -1.8, 0.6, 'him', 'film', MEN],
    ],
    lines: [
      ['her', 'You reversed INTO me!', '', 'angry'], ['him', 'You were in my blind spot'], ['her', 'I was in a PARKING!', '', 'angry'],
      ['expert', 'I saw everything. I saw nothing. R50'], ['him', 'Do you have insurance?'], ['her', 'I have brothers'], ['fan', 'Buff it with toothpaste, trust me'],
    ],
  },
  'gogo-and-the-water': {
    title: 'Day nine without water', views: 1, from: 6, to: 19,
    cast: [
      ['gogo', 0, 0, 'man', 'point', ['gogo'], { top: 0xc96a2a, legs: 0x2f4a7a }], ['man', 1.6, 0.1, 'gogo', 'fold', ['worker', 'guard'], { top: 0xf2b632, legs: 0x2c3e5e }],
      ['fan', -1.5, 0.7, 'man', 'film', WOMEN], ['son', 3.0, 0.7, 'gogo', 'phone', MEN],
    ],
    props: [['buckets', -0.6, 0.8, 0], ['buckets', 0.7, 0.9, 40]],
    lines: [
      ['gogo', 'Nine days! NINE!', '', 'angry'], ['man', 'Mama, I only read the meter'], ['gogo', 'Read it! What does it say? It says DUST', '', 'angry'],
      ['fan', 'Gogo, look here! Say it again'], ['gogo', 'I am older than that pipe'], ['man', 'The pipe is also from 1962, Mama'], ['son', 'She has been like this since breakfast'],
    ],
  },
  'live-stream': {
    title: 'Live from the pavement', views: 2, from: 9, to: 23,
    cast: [
      ['host', 0, 0.2, 'guest', 'film', ['baddie', 'hoodgirl'], { top: 0x7a5cff, legs: 0x15161b }],
      ['guest', 1.3, 0.2, 'host', 'talk', ['strong', 'locs', 'man'], { top: 0x15161b, legs: 0x4a4238 }], ['walkby', 2.6, 0.8, 'host', 'fold', ['gogo', 'elder']],
    ],
    props: [['ring', 0.6, -0.8, 90]],
    lines: [
      ['host', 'Street question! Loyalty or money?'], ['guest', 'Loyalty. If the money is loyal'], ['host', 'Have you ever checked her phone?'],
      ['guest', 'Next question'], ['walkby', 'In my day we wrote letters. And we checked those too'], ['host', 'Chat is going MAD'], ['guest', 'Is my wife in the chat?'],
    ],
  },
  // ---- people who remembered they have free will (impulse.js): free names the act Sbu can join in with ----
  'free-kerb': {
    title: 'The kerb is a tightrope', views: 2, free: 'kerb',
    cast: [['walker', 0, -0.5, 0, 'dance', ['man', 'lady', 'heavy'], { top: 0x3f7fd0, legs: 0x23262e }], ['friend', -1.8, 0.4, 'walker', 'film', WOMEN], ['aunty', 2.8, 0.7, 'walker', 'fold', ['gogo', 'lady']]],
    lines: [['walker', 'I am forty-one and I have free will'], ['friend', 'Do not look down, it is lava'], ['aunty', 'Who let this one out today?'], ['walker', 'I walked past this kerb for nine years. NINE'], ['friend', 'This one called in sick for this'], ['aunty', '…Move, I am next']],
  },
  'free-statue': {
    title: 'Standing still for no reason', views: 2, free: 'statue',
    cast: [['still', 0, 0.2, -90, 'still', ['strong', 'locs', 'man'], { top: 0xc9c4b8, legs: 0x4a4238 }], ['worried', 1.5, 0, 'still', 'talk', ['lady', 'woman']], ['fan', -1.7, 0.5, 'still', 'film', MEN]],
    lines: [['worried', 'Sir? Are you okay?'], ['fan', 'He is fine. He remembered he has free will'], ['worried', 'How long already?'], ['fan', 'Since the robots worked'], ['still', '…'], ['worried', 'He blinked! I saw it!']],
  },
  'free-highfive': {
    title: 'High fives for everybody', views: 2, free: 'highfive',
    cast: [['giver', 0, 0, 'late', 'point', ['youth', 'hoodgirl', 'baddie'], { top: 0xff7a5c, legs: 0x15161b }], ['late', 1.3, 0.1, 'giver', 'point', MEN], ['next', 2.6, 0.3, 'giver', 'talk', WOMEN], ['fan', -1.7, 0.6, 'late', 'film', MEN]],
    lines: [['giver', 'Up top! You are doing great!'], ['late', 'I do not know you, but thank you'], ['next', 'Me too! Me too!'], ['fan', 'Forty-six. Nobody has said no'], ['giver', 'Nobody can stop me. I checked'], ['late', 'Best part of my whole week']],
  },
  'free-famous': {
    title: 'Waving like a celebrity', views: 2, free: 'wave',
    cast: [['star', 0, 0.1, -90, 'point', ['gogo', 'curvy', 'baddie'], { top: 0xd9b23a, legs: 0x5e0a1c }], ['guard', -1.2, 0.5, -90, 'fold', ['strong'], { top: 0x15161b, legs: 0x15161b }], ['fan', 1.9, -0.2, 'star', 'film', WOMEN], ['lost', 3.0, 0.6, 'star', 'talk', MEN]],
    lines: [['star', 'Hello! Hello! No photos! …Okay, photos'], ['lost', 'Who is that?'], ['fan', 'I do not know, but I have eleven selfies'], ['guard', 'Give her space, please'], ['lost', 'Are you her bodyguard?'], ['guard', 'I was waiting for a taxi']],
  },
  'free-sky': {
    title: 'Everybody is looking up', views: 2, free: 'stare',
    cast: [['first', 0, 0, -90, 'point', ['scrawny', 'youth', 'woman'], { top: 0x18a999, legs: 0x2c3e5e }], ['second', 1.3, 0.3, -90, 'point', MEN], ['third', -1.4, 0.4, -90, 'shock', WOMEN], ['doubter', 2.7, 0.8, 'first', 'fold', ['elder', 'guard']]],
    lines: [['second', 'I see it'], ['third', 'Where? Oh. OH'], ['doubter', 'There is nothing there'], ['first', 'I only wanted to know if I could'], ['second', 'It is moving!'], ['doubter', '…Is it a bird?']],
  },
  'free-final': {
    title: 'Live commentary on a parked bakkie', views: 2, free: 'commentate',
    cast: [['voice', 0, 0, -90, 'talk', ['elder', 'man', 'locs'], { top: 0x2f7a4a, legs: 0x1a1c20 }], ['expert', 1.2, 0.1, -90, 'talk', ['heavy', 'worker']], ['fan', -1.8, 0.6, 'voice', 'film', WOMEN]],
    lines: [['voice', 'And the taxi goes LEFT! He did not indicate!', '', 'angry'], ['expert', 'A classic. We have seen it all season'], ['voice', 'Robot is orange. ORANGE! He goes!', '', 'angry'], ['fan', 'They do this instead of lunch'], ['expert', 'The bakkie remains parked. Very defensive'], ['voice', 'We have free will and one microphone. It is a tin']],
  },
  // ---- outside the bars: the best of friends, and very drunk ----
  'kom-ons-bliksem-mekaar': {
    title: 'The friendliest fight in Gauteng', views: 3, bar: true,
    cast: [
      ['boet', 0, 0.1, 'maat', 'talk', ['heavy', 'man'], { top: 0x2f6b3a, legs: 0x8a7a58, drunk: 0.9 }], ['maat', 1.35, 0.1, 'boet', 'talk', ['strong', 'scrawny'], { top: 0xd9a52a, legs: 0x2c3e5e, drunk: 0.8 }],
      ['ref', 0.7, 1.15, 'boet', 'fold', ['locs', 'youth'], { drunk: 0.5 }], ['lag', 2.6, 0.7, 'boet', 'talk', ['thick', 'curvy', 'braids'], { drunk: 0.4 }], ['fan', -1.5, 0.8, 'maat', 'film', MEN, { drunk: 0.3 }],
    ],
    props: [['crate', -0.7, 1.4, 25], ['bottles', 2.0, 1.4, 0]],
    lines: [
      ['boet', 'Kom ons bliksem mekaar!', 'Let’s beat each other up!', 'angry', { clip: 'bar-bliksem-1', pose: { boet: 'point', maat: 'shock' }, clean: ['Kom ons dans met mekaar!', 'Let’s dance with each other!'] }],
      ['lag', 'HAHAHA!', '', '', { laugh: 'bar-laugh-2', pose: { lag: 'dance', ref: 'dance' } }],
      ['maat', 'Stand still! Which one of you must I hit?', '', 'angry', { clip: 'bar-which', pose: { maat: 'point' } }],
      ['ref', 'Hahaha! There is only ONE of him, bra!', '', '', { laugh: 'bar-laugh-1', pose: { ref: 'dance' } }],
      ['boet', 'Ek gaan jou bliksem, jou dwankie!', 'I’m going to hit you, you little runt!', 'angry', { clip: 'ped-af-14', pose: { boet: 'point' }, clean: ['Ek gaan jou vang, jou dwankie!', 'I’m going to catch you, you little runt!'] }],
      ['maat', 'Hold my beer. No, wait. Hold ME', '', '', { clip: 'bar-hold', pose: { maat: 'dance' } }],
      ['ref', 'Round one! Nobody falls before the bell!'],
      ['maat', 'KOM ONS BLIKSEM MEKAAR!', 'LET’S BEAT EACH OTHER UP!', 'angry', { clip: 'bar-bliksem-all', pose: { boet: 'point', maat: 'point' }, clean: ['KOM ONS DANS MET MEKAAR!', 'LET’S DANCE WITH EACH OTHER!'] }],
      ['lag', 'HAHAHA! They have been fighting since four o’clock', '', '', { laugh: 'bar-laugh-3', pose: { lag: 'dance', fan: 'dance' } }],
      ['boet', 'I can’t. You are my best friend'],
      ['maat', 'I love you, my bra. I REALLY love you', '', '', { clip: 'bar-love', pose: { boet: 'shock' } }],
      ['fan', 'Nobody has hit anybody yet. Part six', '', '', { laugh: 'bar-laugh-2', pose: { lag: 'dance', boet: 'dance', maat: 'dance' } }],
    ],
  },
  'nobody-is-drunk': {
    title: 'Nobody here is drunk', views: 2, bar: true,
    cast: [
      ['oom', 0, 0.2, 'bra', 'talk', ['elder', 'heavy'], { top: 0xb9a27a, legs: 0x6a5a40, drunk: 1 }], ['bra', 1.3, 0.2, 'oom', 'fold', ['locs', 'man'], { drunk: 0.7 }],
      ['sis', 0.6, 1.2, -90, 'talk', ['lady', 'thick'], { drunk: 0.6 }], ['mfana', -1.3, 0.8, 'oom', 'phone', ['scrawny', 'youth'], { drunk: 0.8 }],
    ],
    props: [['bottles', 0.6, 0.5, 40], ['crate', 2.0, 1.2, -20]],
    lines: [
      ['oom', 'Ek’s nie dronk nie, die pad skuif!', 'I’m not drunk, the road is moving!', '', { clip: 'drunk-2' }], ['sis', 'HAHAHA!', '', '', { laugh: 'bar-laugh-3', pose: { sis: 'dance', bra: 'dance' } }],
      ['bra', 'My wife said ten o’clock. She did not say which day', '', '', { clip: 'bar-wife' }], ['mfana', 'Who moved my taxi? I came by taxi. Where is it?', '', '', { laugh: 'bar-laugh-1' }],
      ['oom', 'Ag nee, man. Weet jy waar ek bly?', 'Oh no, man. Do you know where I live?', '', { clip: 'drunk-5', pose: { oom: 'point' } }], ['sis', 'You live HERE, Oom. This is your tavern!', '', '', { laugh: 'bar-laugh-2', pose: { sis: 'point', mfana: 'dance' } }],
      ['oom', 'Kom ons bliksem mekaar!', 'Let’s beat each other up!', 'angry', { clip: 'bar-bliksem-2', pose: { oom: 'point', bra: 'shock' }, clean: ['Kom ons dans met mekaar!', 'Let’s dance with each other!'] }], ['bra', 'Oom, that is the pole. I am this side', '', '', { laugh: 'bar-laugh-3', pose: { bra: 'dance', sis: 'dance' } }],
    ],
  },
  'last-round': {
    title: 'The last last round', views: 2, bar: true,
    cast: [
      ['chommie', 0, 0.2, 'tjom', 'talk', ['man', 'strong'], { top: 0x1f5fae, legs: 0x23262e, drunk: 0.8 }], ['tjom', 1.25, 0.1, 'chommie', 'dance', ['heavy', 'hoodie'], { drunk: 0.9 }],
      ['mpho', 0.6, 1.1, 'tjom', 'dance', ['curvy', 'braids', 'hoodgirl'], { drunk: 0.6 }],
    ],
    props: [['speaker', -1.1, 1.1, -70], ['crate', 2.1, 0.9, 15], ['bottles', -0.5, 1.4, 0]],
    lines: [
      ['chommie', 'Last one! Last one! Just one more last one!', '', '', { clip: 'bar-last', pose: { chommie: 'point' } }], ['mpho', 'You said that on Friday. Today is Sunday!', '', '', { laugh: 'bar-laugh-1' }],
      ['tjom', 'Abuti! Tloo o nwe le rona!', 'Brother! Come and drink with us!', '', { clip: 'drunk-6', pose: { tjom: 'point' } }], ['chommie', 'Who are you talking to? That is a dustbin', '', '', { laugh: 'bar-laugh-2', pose: { mpho: 'dance', chommie: 'dance' } }],
      ['tjom', 'Kom ons bliksem mekaar!', 'Let’s beat each other up!', 'angry', { clip: 'bar-bliksem-1', pose: { tjom: 'point' }, clean: ['Kom ons dans met mekaar!', 'Let’s dance with each other!'] }], ['chommie', 'First a kota. Then we fight', '', '', { laugh: 'bar-laugh-3', pose: { mpho: 'dance' } }],
      ['tjom', 'I love you, my bra. I REALLY love you', '', '', { clip: 'bar-love', pose: { chommie: 'shock' } }],
    ],
  },
}

// Where a scene goes beside street e at distance s along it, on one side: the people and things with world
// positions and headings, or null where they do not fit. Pure apart from the city's queries.
export function stage(city, def, e, s, side, random = Math.random) {
  const a = along(e, s, {}), half = e.width / 2
  const lx = -cos(a.h) * side, lz = -sin(a.h) * side // away from the road
  const fx = sin(a.h), fz = -cos(a.h)
  const put = (u, v) => [a.x + fx * u + lx * (half + 1.45 + v), a.z + fz * u + lz * (half + 1.45 + v)]
  const mid = def.cast.reduce((t, c) => t + c[1], 0) / def.cast.length
  // Not in a wall, and not in another street that joins here.
  const clear = (x, z) => { const o = city.nearestRoad(x, z, 12, (r) => r !== e && !r.dead); return !city.inBuilding(x, z) && (!o || o.d > o.e.width / 2 + 0.3) }
  const spots = {}
  for (const [role, u, v] of def.cast) {
    const [x, z] = put(u - mid, v)
    if (!clear(x, z)) return null
    spots[role] = { x, z }
  }
  const turn = (d) => {
    const c = cos((d * PI) / 180), k = sin((d * PI) / 180), x = fx * c + lx * k, z = fz * c + lz * k
    return Math.atan2(x, -z)
  }
  const cast = def.cast.map(([role, , , face, act, figure, wear]) => {
    const p = spots[role], to = typeof face === 'string' ? spots[face] : null
    return { role, x: p.x, z: p.z, h: to ? Math.atan2(to.x - p.x, p.z - to.z) : turn(face), act: ACT[act], figure: Array.isArray(figure) ? figure[floor(random() * figure.length) % figure.length] : figure, ...wear }
  })
  const props = (def.props ?? []).map(([kind, u, v, d]) => { const [x, z] = put(u - mid, v); return { kind, x, z, h: turn(d) } }).filter((p) => clear(p.x, p.z))
  const [x, z] = put(0, 0)
  return { x, z, cast, props }
}

// What a clip pays: its views, and a rand for every so many of them, up to R1 500.
export function clip(def, random = Math.random) {
  const views = round((4000 + 90000 * random() ** 2) * def.views ** 1.5 / 100) * 100
  return { views, cash: min(1500, round((60 + views / 280) / 10) * 10) }
}

// ---- things that stand about -------------------------------------------------------------------
function build(parts) {
  const position = [], normal = [], colour = [], c = new THREE.Color()
  for (const [g, hex] of parts) {
    const f = g.index ? g.toNonIndexed() : g
    c.setHex(hex)
    position.push(...f.attributes.position.array); normal.push(...f.attributes.normal.array)
    for (let i = 0; i < f.attributes.position.count; i++) colour.push(c.r, c.g, c.b)
    if (f !== g) f.dispose()
    g.dispose()
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3))
  return g
}
const T = THREE
const slab = (w, h, d, x, y, z) => new T.BoxGeometry(w, h, d).translate(x, y, z)
const tube = (r0, r1, h, x, y, z, n = 16) => new T.CylinderGeometry(r0, r1, h, n).translate(x, y, z)
const ball = (r, x, y, z, sx = 1, sy = 1, sz = 1) => new T.SphereGeometry(r, 16, 10).scale(sx, sy, sz).translate(x, y, z)
const leg = (a, len, y) => new T.CylinderGeometry(0.011, 0.011, len, 8).translate(0, -len / 2, 0).rotateX(0.42).rotateY(a).translate(0, y, 0)
const bottle = (x, y, z, hex) => [[tube(0.038, 0.038, 0.19, x, y + 0.095, z, 12), hex], [tube(0.014, 0.037, 0.06, x, y + 0.22, z, 12), hex], [tube(0.014, 0.014, 0.06, x, y + 0.28, z, 10), hex]]
// Each faces +z. The second list glows.
const PROPS = {
  phone: () => [[[slab(0.078, 0.158, 0.009, 0, 0, 0), 0x101114], [slab(0.022, 0.022, 0.004, -0.02, 0.055, 0.006), 0x2b2d33]], [[slab(0.07, 0.148, 0.001, 0, 0, -0.0052), 0x9fc4ff]]],
  ring: () => [
    [[leg(0, 0.62, 0.56), 0x17181b], [leg(2.1, 0.62, 0.56), 0x17181b], [leg(4.2, 0.62, 0.56), 0x17181b], [tube(0.012, 0.014, 0.95, 0, 1.0, 0), 0x202226], [new T.TorusGeometry(0.2, 0.03, 12, 40).translate(0, 1.66, -0.012), 0xe9e9ea], [slab(0.078, 0.158, 0.01, 0, 1.66, 0), 0x101114]],
    [[new T.TorusGeometry(0.2, 0.022, 12, 40).translate(0, 1.66, 0.012), 0xfff2dc]],
  ],
  speaker: () => [[[slab(0.34, 0.62, 0.3, 0, 0.31, 0), 0x16171a], [new T.CylinderGeometry(0.12, 0.12, 0.02, 28).rotateX(PI / 2).translate(0, 0.2, 0.152), 0x2c2e33], [new T.CylinderGeometry(0.08, 0.08, 0.02, 24).rotateX(PI / 2).translate(0, 0.46, 0.152), 0x2c2e33], [slab(0.2, 0.03, 0.03, 0, 0.66, 0), 0x2a2c30]], [[new T.TorusGeometry(0.125, 0.007, 8, 36).translate(0, 0.2, 0.164), 0x2fd4ff]]],
  suitcase: () => [[[slab(0.62, 0.42, 0.24, 0, 0.25, 0), 0x7a1f2c], [slab(0.64, 0.025, 0.25, 0, 0.25, 0), 0x2b2b2e], [slab(0.2, 0.03, 0.04, 0, 0.49, 0), 0x1b1c1f], [tube(0.03, 0.03, 0.05, -0.26, 0.025, 0.08, 12), 0x141416], [tube(0.03, 0.03, 0.05, 0.26, 0.025, 0.08, 12), 0x141416]], []],
  clothes: () => [[[ball(0.3, 0, 0.05, 0, 1.2, 0.3, 0.9), 0x35506f], [ball(0.24, 0.26, 0.07, 0.12, 1, 0.35, 1.1), 0xd9d4c8], [ball(0.2, -0.22, 0.08, 0.14, 1.2, 0.35, 0.9), 0x8a2f2a], [ball(0.09, 0.1, 0.05, 0.42, 1.7, 0.6, 0.8), 0xf0f0ee]], []],
  roses: () => [[[tube(0.05, 0.11, 0.26, 0, 0.13, 0), 0xe8ded0], ...Array.from({ length: 14 }, (_, i) => [ball(0.045, sin(i * 2.4) * 0.1 * Math.sqrt(i / 14), 0.3 + 0.03 * cos(i * 1.7), cos(i * 2.4) * 0.1 * Math.sqrt(i / 14)), i % 4 ? 0xb3122e : 0xd8324c])], []],
  braai: () => [
    [[new T.CylinderGeometry(0.28, 0.28, 0.85, 28, 1, false, PI, PI).rotateZ(PI / 2).translate(0, 0.8, 0), 0x2a2624], ...[[-0.34, -0.16], [0.34, -0.16], [-0.34, 0.16], [0.34, 0.16]].map(([x, z]) => [tube(0.016, 0.016, 0.62, x, 0.31, z, 8), 0x3a3634]), ...Array.from({ length: 11 }, (_, i) => [slab(0.008, 0.008, 0.52, -0.38 + i * 0.076, 0.8, 0), 0x8a8d90]), [new T.TorusGeometry(0.12, 0.018, 8, 28, 5.2).rotateX(PI / 2).translate(-0.18, 0.825, 0), 0x6b2a1a], [ball(0.07, 0.14, 0.825, 0.05, 1.5, 0.3, 1), 0x5a2a18], [ball(0.07, 0.28, 0.825, -0.1, 1.2, 0.3, 1), 0x6b331d]],
    [[slab(0.74, 0.004, 0.4, 0, 0.765, 0), 0xff5a14]],
  ],
  cooler: () => [[[slab(0.56, 0.32, 0.34, 0, 0.17, 0), 0x1f5fae], [slab(0.58, 0.06, 0.36, 0, 0.36, 0), 0xeef0f0]], []],
  // A crate of empties, and quarts standing where they were put down. No label on any of them.
  crate: () => [[[slab(0.42, 0.03, 0.32, 0, 0.03, 0), 0x8f1f1c], ...[[0, 0.15, 0.42, 0.02], [0, -0.15, 0.42, 0.02]].map(([x, z, w, d]) => [slab(w, 0.24, d, x, 0.14, z), 0xa82a24]), ...[-0.2, 0.2].map((x) => [slab(0.02, 0.24, 0.3, x, 0.14, 0), 0xa82a24]),
    ...Array.from({ length: 9 }, (_, i) => bottle(-0.13 + (i % 4) * 0.087, 0.05, -0.08 + floor(i / 4) * 0.09, i % 3 ? 0x4a2a12 : 0x1f5a2c)).flat()], []],
  bottles: () => [[...bottle(0, 0, 0, 0x4a2a12), ...bottle(0.13, 0, 0.06, 0x4a2a12), ...bottle(-0.1, 0, 0.12, 0x1f5a2c), [new T.CylinderGeometry(0.038, 0.038, 0.2, 12).rotateZ(PI / 2).translate(0.32, 0.038, -0.05), 0x4a2a12], [new T.CylinderGeometry(0.014, 0.034, 0.1, 10).rotateZ(-PI / 2).translate(0.47, 0.038, -0.05), 0x4a2a12]], []],
  buckets: () => [[[tube(0.15, 0.115, 0.3, 0, 0.15, 0, 24), 0xeceae4], [tube(0.152, 0.15, 0.02, 0, 0.3, 0, 24), 0xc9c7c0], [tube(0.15, 0.115, 0.3, 0.34, 0.15, 0.08, 24), 0x2f6fb5], [tube(0.152, 0.15, 0.02, 0.34, 0.3, 0.08, 24), 0x24598f]], []],
}
export const PROP_KINDS = Object.keys(PROPS)

export function createMoments({ scene, city, ground, random = Math.random, walkers, layer = null, say = () => {}, pay = () => {}, cue = () => {}, voice = () => undefined, clean = () => false }) {
  const solid = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05, side: THREE.DoubleSide })
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false })
  const shapes = {}
  const thing = (kind) => {
    const s = (shapes[kind] ??= PROPS[kind]().map((parts) => (parts.length ? build(parts) : null)))
    const g = new THREE.Group()
    s.forEach((geo, i) => { if (geo) { const m = new THREE.Mesh(geo, i ? glow : solid); m.castShadow = !i && kind !== 'phone'; m.receiveShadow = !i; g.add(m) } })
    return g
  }
  const live = [], spots = [], phones = [], bag = []
  let barWait = 4, lastBar = null, bars = [], wait = 10, serial = 0, prompted = null, filming = null, hour = 12, busy = false, car = null
  const fits = (e) => e && !e.dead && e.kind >= 3 && e.kind <= 7 && !e.lift && !(e.flags & (4 | 8 | 16 | 64)) && e.len > 26
  const open = (def) => !def.bar && (def.from === undefined || (hour >= def.from && hour < def.to))
  const barBag = [], poor = new Set() // bars with no room outside
  // Drunk friends outside a bar that lies ahead: not the one they were at last, if there is another.
  function drinkers() {
    if (hour < BAR_HOURS[0] && hour >= BAR_HOURS[1]) return null
    const far = (b) => hypot(b.at.wx - car.x, b.at.wz - car.z)
    const near = bars.filter((b) => b.at && (b.kind === 'tavern' || b.kind === 'pub' || b.kind === 'club') && !poor.has(b.i) && far(b) > 28 && far(b) < 170 && !live.some((m) => hypot(m.x - b.at.wx, m.z - b.at.wz) < 20))
    const list = near.length > 1 ? near.filter((b) => b.i !== lastBar) : near
    if (!list.length) return null
    const b = list[floor(random() * list.length) % list.length]
    if (!barBag.length) { const all = Object.keys(SCENES).filter((id) => SCENES[id].bar); while (all.length) barBag.push(all.splice(floor(random() * all.length) % all.length, 1)[0]) }
    // Beside the usual crowd at the door, not in it.
    for (const off of random() < 0.5 ? [7, -7, 11, -11] : [-7, 7, -11, 11]) {
      const m = setOut(barBag[0], b.at.wx + cos(b.at.road ?? 0) * off, b.at.wz + sin(b.at.road ?? 0) * off)
      if (m && hypot(m.x - b.at.wx, m.z - b.at.wz) > 26) strike(m) // the nearest street is round the corner
      else if (m) { barBag.shift(); lastBar = b.i; return m }
    }
    poor.add(b.i)
    return null
  }

  function next() {
    // Every scene comes round once before any comes twice.
    for (let pass = 0; pass < 2; pass++) {
      const i = bag.findIndex((id) => open(SCENES[id]) && !live.some((m) => m.id === id))
      if (i >= 0) return bag.splice(i, 1)[0]
      const all = Object.keys(SCENES)
      while (all.length) bag.push(all.splice(floor(random() * all.length) % all.length, 1)[0])
    }
    return null
  }
  function setOut(id, x, z) {
    const def = SCENES[id], hit = city.nearestRoad(x, z, 60, fits)
    if (!def || !hit || !fits(hit.e)) return null
    const e = hit.e, s = max(10, min(e.len - 10, hit.s))
    // Beside houses or shops, not out in the veld.
    const at = along(e, s, {})
    if (!city.cell(floor(at.x / 25), floor(at.z / 25))?.walls.length) return null
    const first = random() < 0.5 ? 1 : -1, set = stage(city, def, e, s, first, random) ?? stage(city, def, e, s, -first, random)
    if (!set) return null
    const key = 'moment' + ++serial
    const m = { id, def, key, pose: Object.fromEntries(set.cast.map((c) => [c.role, c.act])), x: set.x, z: set.z, age: 0, line: 0, talkAt: 0, said: null, filmed: false, props: [], spot: { key, kind: 'cast', x: set.x, z: set.z, n: set.cast.length, cast: set.cast } }
    for (const p of set.props) {
      const g = thing(p.kind)
      g.position.set(p.x, ground(p.x, p.z) + 0.05, p.z)
      g.rotation.y = PI - p.h
      scene.add(g)
      m.props.push(g)
    }
    live.push(m)
    return m
  }
  function hush(m) { m.said?.el?.remove(); m.said = null }
  function strike(m) {
    hush(m)
    for (const g of m.props) scene.remove(g)
    live.splice(live.indexOf(m), 1)
    if (filming?.m === m) filming = null
    if (prompted === m) prompted = null
  }
  const actors = (m) => walkers.people.filter((p) => p.pin === m.key && p.state === 'up' && p.wait > 0)
  const dist = (m) => hypot(m.x - car.x, m.z - car.z)

  function speak(m) {
    let [role, text, meaning, mood, more = {}] = m.def.lines[m.line++ % m.def.lines.length]
    const cast = actors(m), who = cast.find((p) => p.role === role)
    if (m.def.bar && !who && m.age < 6) { m.line--; m.talkAt = m.age + 0.3; return } // they are still turning up
    // Rude words go when the player has asked for none, and their recording with them.
    const polite = more.clean && clean()
    if (polite) [text, meaning] = more.clean
    const heard = who && { distance: dist(m) }
    const spoken = heard && more.clip && !polite ? voice(more.clip, heard) : undefined
    // Somebody else is talking: a line with a voice waits its turn, for a while.
    if (spoken === 0 && (m.held = (m.held ?? 0) + 1) < 16) { m.line--; m.talkAt = m.age + 0.4; if (m.said && m.age > m.said.until) hush(m); return }
    m.held = 0
    hush(m)
    if (m.def.bar) for (const p of cast) p.act = ACT[more.pose?.[p.role]] ?? m.pose[p.role]
    const long = max(spoken || 0, (heard && more.laugh && voice(more.laugh, { ...heard, over: true })) || 0)
    m.talkAt = m.age + max(1.5 + text.length * 0.055, long + 0.2) + 0.5 * random()
    if (!who || !layer) return
    const el = document.createElement('div'), b = document.createElement('b')
    el.className = 'yell' + (mood === 'angry' ? ' angry' : '')
    b.textContent = text
    el.append(b)
    if (meaning) { const s = document.createElement('small'); s.textContent = meaning; el.append(s) }
    layer.append(el)
    m.said = { el, who, until: m.talkAt - 0.25 }
  }
  return {
    live, spots,
    // Drunk friends near enough to be heard: the other drunks leave the talking to them.
    get bar() { return live.some((m) => m.def.bar && dist(m) < HEAR) },
    get filming() { return filming },
    spawn(id, x = car?.x, z = car?.z) { return x === undefined ? null : setOut(id, x, z) },
    frame(dt, ctx) {
      car = ctx.car; hour = ctx.hour ?? hour; busy = !!ctx.busy; bars = ctx.bars ?? bars
      const speed = hypot(car.vx ?? 0, car.vz ?? 0)
      wait -= dt
      if ((barWait -= dt) <= 0) {
        barWait = 1.5
        if (bars.length && !live.some((m) => m.def.bar) && (ctx.wet ?? 0) < 0.6 && drinkers()) barWait = BAR_GAP[0] + (BAR_GAP[1] - BAR_GAP[0]) * random()
      }
      if (wait <= 0 && live.filter((m) => !m.def.bar).length < MOST && (ctx.wet ?? 0) < 0.6) {
        // Somewhere ahead: far enough not to appear beside the car, near enough to be driven past.
        const a = car.h + (random() - 0.5) * 1.5, d = 85 + random() * 90
        const id = next()
        const made = id && !live.some((m) => hypot(m.x - car.x - sin(a) * d, m.z - car.z + cos(a) * d) < 60) && setOut(id, car.x + sin(a) * d, car.z - cos(a) * d)
        // Nowhere to put it: it goes back to the front of the queue, and another spot is tried shortly.
        if (id && !made) bag.unshift(id)
        wait = made ? GAP[0] + (GAP[1] - GAP[0]) * random() : 1
      }
      for (let i = live.length - 1; i >= 0; i--) {
        const m = live[i], d = dist(m)
        m.age += dt
        // Over when it is far behind, has gone on long enough, or its people have run.
        if (d > GONE || (m.age > LIFE && d > 90) || (m.age > 2 && d < 130 && actors(m).length < 2)) { strike(m); continue }
        if (d < HEAR && !ctx.quiet) { if (m.age >= m.talkAt) speak(m) } else if (m.said) hush(m)
        if (m.said && m.age > m.said.until) hush(m)
      }
      const near = busy ? null : live.find((m) => !m.filmed && dist(m) < NEAR)
      if (near && speed < 9 && prompted !== near && !filming) { prompted = near; say(near.def.title + '  ·  stop and press 3 to film it' + (near.def.free ? ', or . to join in' : ''), 4) }
      else if (!near) prompted = null
      if (filming) {
        const { m } = filming
        if (busy || speed > 2.5 || dist(m) > NEAR + 4) { filming = null; say('You lost the shot', 2) }
        else if ((filming.t += dt) >= FILM) {
          m.filmed = true; filming = null
          const got = clip(m.def, random), mult = m.bonus ?? 1
          const views = round(got.views * mult), cash = round(got.cash * mult)
          cue('photo')
          pay(cash, m.def.title + '  ·  ' + views.toLocaleString('en-ZA').replace(/,/g, ' ') + ' views')
        }
      }
      spots.length = 0
      for (const m of live) spots.push(m.spot)
      return spots
    },
    after(camera, w, h) {
      // A phone in the hand of everyone who is filming, scene or passer-by.
      let n = 0
      for (const p of walkers.people) {
        if (p.act !== ACT.film || p.state !== 'up' || p.gait > 0.3 || p._d2 > 6400 || n >= 16) continue
        const g = phones[n] ?? (phones.push(thing('phone')), scene.add(phones[n]), phones[n])
        g.visible = true
        g.position.set(p.x + sin(p.h) * 0.5 * p.size, p._y + p.lift + 1.43 * p.size, p.z - cos(p.h) * 0.5 * p.size)
        g.rotation.y = PI - p.h
        n++
      }
      for (let i = n; i < phones.length; i++) phones[i].visible = false
      for (const m of live) {
        if (!m.said) continue
        const p = m.said.who, el = m.said.el
        if (p.pin !== m.key || p.state !== 'up') { hush(m); continue }
        at.set(p.x, p._y + 2.02 * p.size, p.z).project(camera)
        el.hidden = at.z > 1 || abs(at.x) > 1.05 || abs(at.y) > 1.05 || city.blocked(camera.position.x, camera.position.z, p.x, p.z, 2.2, false)
        if (!el.hidden) el.style.transform = `translate(${(((at.x + 1) / 2) * w).toFixed(1)}px, ${(((1 - at.y) / 2) * h).toFixed(1)}px) translate(-50%, -100%)`
      }
    },
    key(e) {
      if (e.code !== 'Digit3' || busy || !car) return false
      const m = live.find((x) => !x.filmed && dist(x) < NEAR)
      if (!m || filming) return !!filming
      if (hypot(car.vx ?? 0, car.vz ?? 0) > 2.5) { say('Stop the car to film', 2); return true }
      filming = { m, t: 0 }
      say('Filming  ·  hold still', FILM)
      return true
    },
    // React to the player's hoot, rev or brights beside a live pavement scene (streetvoicelife.js).
    poke(from = car, how = 'hoot') {
      if (!from) return null
      let best = null, bd = NEAR + 2
      for (const m of live) {
        const d = hypot(m.x - from.x, m.z - from.z)
        if (d < bd && actors(m).length > 0) { bd = d; best = m }
      }
      if (!best) return null
      const cast = actors(best)
      for (const p of cast) p.face = Math.atan2(from.x - p.x, from.z - p.z)
      return {
        id: best.id,
        title: best.def.title,
        kind: best.def.bar ? 'bar' : best.def.free ? 'free' : best.id,
        x: best.x, z: best.z, d: bd, how,
        filmed: best.filmed,
        cast,
        boost(mult = 2) { best.bonus = max(best.bonus ?? 1, +mult || 1) },
      }
    },
    // Nearest live #freewill duet scene for actioncues.js & impulse.js (Press . to join in).
    nearFreewill(from = car, reach = NEAR) {
      if (!from) return null
      let best = null, bd = reach
      for (const m of live) {
        if (!m.def.free || actors(m).length === 0) continue
        const d = hypot(m.x - from.x, m.z - from.z)
        if (d < bd) { bd = d; best = m }
      }
      if (!best) return null
      return { id: best.id, free: best.def.free, title: best.def.title, x: best.x, z: best.z, d: bd }
    },
    clear() { while (live.length) strike(live[0]); spots.length = 0; wait = 6; barWait = 3 },
    dispose() {
      while (live.length) strike(live[0])
      for (const g of phones) scene.remove(g)
      for (const s of Object.values(shapes)) for (const g of s) g?.dispose()
      solid.dispose(); glow.dispose()
    },
  }
}
const at = new THREE.Vector3()
