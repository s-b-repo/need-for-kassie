// The Street Ladder: sixteen street racers of Gauteng, and Sbu under them. Pure rules: who stands where, who may be
// passed and how, what they think of him, and the car and the habits each brings to a race. ladderlife.js is the
// glue; freeway.js Racer does the driving, rivals.js the crews.
//
//   const ladder = createLadder(storage, { day, played, random })
//     ladder.rank                  1 at the top to LAST (17), where he starts
//     ladder.list()                everybody from the top: [{ id, rank, you, person, won, lost, grudge, mood, beaten }]
//     ladder.above, ladder.below   the people next to him, or null
//     ladder.wall                  the captain right above him who has to be beaten one to one first, or null
//     ladder.field(n, how)         who turns up for a race: always the one right above, the rest from his part of the
//                                  ladder. how: { seed, town, night, wet, dark }; the same seed, the same field
//     ladder.rival(id, how)        one of them as freeway.js and rivals.js take a rival
//     ladder.raced({ met, most })  a race is over. met: [{ id, beaten, wrecked, close, clean }]; most: places it may
//                                  win (PLACES, a duel 1) → { from, to, passed: [person], wall, moods: [{ person, by }] }
//     ladder.duel(id, won, more)   one to one → the same. more.kind: 'captain' for the stake, 'place' or 'grudge' for a
//                                  call, 'street' or 'slip' for a duel in the traffic
//     ladder.street(id)            his street duels with one of them (duels.js): { won, lost }; ladder.form: the last
//                                  three, true where he won
//     ladder.slip(id)              the race for the logbooks they want after SLIPS of those: { stake, vehicle } or null.
//                                  vehicle: the car he wins, null where it is money: he has one, or it is not for sale
//     ladder.say(id, kind)         what they say: hello, dare, win, lose, wreck, friend, angry. A dare, a win and a
//                                  defeat sound different the next time
//     ladder.greeting(id)          what they say on the grid: at the first meeting, to a friend, with a grudge; else null
//     ladder.stake(id)             what a captain wants on the bonnet
//     ladder.call(now)             somebody wants a race: { person, kind: 'place' | 'grudge', stake, until } or null.
//                                  A call from right below that is turned down, or left lying, costs the place
//     ladder.open                  that call while it stands; ladder.drop() turns it down → person or null
//     ladder.hold(id, stake)       money on the bonnet while a race runs: ladder.held after a reload pays it back
//     ladder.perk(name)            what beaten captains gave him: 'hoot', 'verge', 'parts', 'night', 'paint', 'crown'
//     ladder.told                  the last things that happened, newest first: [{ day, text }]
//   perks(storage)                 the same perks for the garage, read only
//
// Races only move him up, by PLACES at most, to the place of the best he left behind, and never past a captain he has
// not beaten. A grudge runs from -5 to 5: a wreck adds two, a defeat one; a close, clean race takes one off. From
// ANGRY on they shut every door and call him out, from FRIEND down they let him sit in their slipstream.
//
// All of them are invented, and so are the crews. Their lines are text, never spoken.
import { crewOf, colourOf } from './rivals.js'
import { stock, whole, vehicles } from './model.js'
import { prices } from './career.js'

export const LADDER_KEY = 'need-for-kassie:rivals:1'
export const YOU = 'you', LAST = 17, PLACES = 3, ANGRY = 3, FRIEND = -3, TOLD = 12
export const CALL_EVERY = 25 * 60, CALL_STANDS = 30 * 60 // seconds played between two calls, and that one stands
export const SLIPS = 3, LOGBOOK = 250000 // duels won before somebody puts the car itself up, and the dearest that is ever put up
export const HIGH_SLIP_RANK = 3, HIGH_SLIP_STREAK = 3 // Rank #3+ with 3-win street streak unlocks High-Stakes Pink Slips past R250k
export const DEFENCE_DAYS = 30 // monthly challenger cycle once #1 on the Street Ladder

const { min, max, round, floor, abs } = Math
const clamp = (v, a, b) => min(b, max(a, v))

// From the bottom up. from: where they live; at: the place on the map where the name there is another one. car: what is
// not stock on it. skill 0..1 is how close to the limit they drive (racefield.js
// lineUp); traits 0..1 are what they do more or less of than others: corner, brake (late), boost, block, nerve (into
// the oncoming lane), start (off the line), wet, night. nerves: how much somebody in the mirrors tells on them.
export const PEOPLE = [
  {
    id: 'karabo', rank: 16, first: 'Karabo', nick: 'Kick-down', crew: 'Kasi Torque', from: 'Katlehong', home: 'hillbrow',
    car: { vehicle: 9, paint: 1, glow: 0, graphics: 2, front: 1, exhaust: 2, rims: 6, tyres: 0 },
    skill: 0.16, traits: { corner: 0.3, brake: 0.05, boost: 0.25, block: 0.15, nerve: 0.35, start: 1, wet: 0.3, night: 0.4 }, nerves: 2,
    line: 'off the line like a shot, on the brakes by lunchtime',
    about: 'Wins every robot and loses every corner. The saloon belongs to an uncle who thinks it is at the panel beater.',
    says: {
      hello: 'New face! The bottom of the ladder is this way. I kept your seat warm',
      dare: 'To the next robot and back to being friends. You in?',
      win: 'It is all in the first two hundred metres. The rest is just traffic',
      lose: 'Eish. My uncle must never hear about this',
      wreck: 'That was my uncle’s door! His DOOR!',
      friend: 'Tuck in behind me, boet. This thing makes a big hole in the wind',
      angry: 'I have been practising corners. Both of them. You and me',
    },
    again: { dare: 'I washed the car for this. Do not make me look silly', win: 'Told you. The corners come later, and by then I am gone', lose: 'I was leading! For a whole block!' },
  },
  {
    id: 'jaco', rank: 15, first: 'Jaco', nick: 'Gearbox', crew: 'Dust Devils', from: 'Krugersdorp', home: 'pimville',
    car: { vehicle: 3, paint: 0, glow: 0, graphics: 0, stance: 2, front: 2, roof: 2, kit: 2, coat: 2, tyres: 0, wing: 0 },
    skill: 0.24, traits: { corner: 0.35, brake: 0.4, boost: 0.2, block: 0.95, nerve: 0.4, start: 0.4, wet: 0.7, night: 0.4 }, nerves: 1.4,
    line: 'parks a bakkie across the road at a hundred and fifty',
    about: 'Drives the widest bakkie on the West Rand and uses all of it. Passing him is a job for two people.',
    says: {
      hello: 'Howzit. You see this back bumper? Learn to like it',
      dare: 'Try get past me. My cousin tried, he is still behind me',
      win: 'Ja no, there was a gap. It was just not yours',
      lose: 'You went round the OUTSIDE? Who goes round the outside?',
      wreck: 'Lekker. Now the tailgate opens by itself',
      friend: 'Come stand behind the bakkie, there is no wind there. Jislaaik, there is no view either',
      angry: 'There is still some of your paint on my bumper. Come fetch it',
    },
    again: { dare: 'I fixed the tailgate. Come and look at it for an hour', win: 'You can hoot, hey. The bakkie is deaf', lose: 'Ag no man, I only looked away to see who was braaiing' },
  },
  {
    id: 'tumi', rank: 14, first: 'Tumi', nick: 'Heel-Toe', crew: 'Reef Runners', from: 'Germiston', home: 'church-square',
    car: { vehicle: 1, paint: 1, glow: 2, graphics: 1, stance: 1, front: 1, kit: 1, exhaust: 1, calipers: 2, wing: 1, tyres: 0 },
    skill: 0.3, traits: { corner: 0.85, brake: 0.7, boost: 0.2, block: 0.2, nerve: 0.35, start: 0.35, wet: 0.6, night: 0.45 }, nerves: 1.6,
    line: 'dances through the bends, naps on the straights',
    about: 'Learnt to drive on an empty mine road with a very good instructor: the ditch. Quick wherever the road bends.',
    says: {
      hello: 'Oh good, somebody to follow my line. Do try to keep up in the twisty bits',
      dare: 'Somewhere with corners, please. Straights are for trains',
      win: 'See, the brake is a suggestion and the corner is a promise',
      lose: 'All that power and no manners. Well driven, though',
      wreck: 'I had ONE straight panel left',
      friend: 'Follow my wheels through here. Not that one, that one is a pavement',
      angry: 'You owe me a door. I will take it out of your lap time',
    },
    again: { dare: 'I found a road with nine bends in it. I thought of you', win: 'You drive as if the road is straight. Ask the road, it is not', lose: 'Fine. On my mine road I would have had you' },
  },
  {
    id: 'musa', rank: 13, first: 'Musa', nick: 'Overrun', crew: 'Kasi Torque', from: 'Tembisa', at: 'Thembisa', home: 'soweto-rush',
    car: { vehicle: 0, paint: 7, glow: 4, graphics: 7, front: 2, roof: 1, exhaust: 2, tint: 1, tyres: 0, boost: 1 },
    skill: 0.34, traits: { corner: 0.4, brake: 0.5, boost: 1, block: 0.35, nerve: 0.7, start: 0.75, wet: 0.35, night: 0.5 }, nerves: 1.8,
    line: 'has emptied the bottle before the first gate',
    about: 'Presses the boost the way other people press the hooter. Stay close: by the second gate there is nothing left in it.',
    says: {
      hello: 'Sho! You hear that whistle? That is my bottle. It cannot wait',
      dare: 'I have a full bottle and no patience. Let us go',
      win: 'One press! One! Fine, eleven presses',
      lose: 'It ran out. It always runs out! Who designs these things?',
      wreck: 'My passengers are complaining, and there are no passengers',
      friend: 'Go ahead of me, I am saving it. Joking. I have never saved it',
      angry: 'New bottle, same plan. Only this time you are in it',
    },
    again: { dare: 'They filled two bottles by mistake. That is a sign', win: 'Did you hear a whistle go past? That was me', lose: 'I pressed it and it said pfff. PFFF!' },
  },
  {
    id: 'bongani', rank: 12, first: 'Bongani', nick: 'Rank Master', crew: 'Kasi Torque', from: 'Orlando West', home: 'soweto-rush', captain: true, stake: 5000, perk: 'hoot',
    car: { vehicle: 0, paint: 1, glow: 2, graphics: 2, front: 1, roof: 1, kit: 1, exhaust: 2, coat: 1, tint: 1, tyres: 0, engine: 1, wing: 0 },
    skill: 0.52, traits: { corner: 0.6, brake: 0.5, boost: 0.6, block: 0.45, nerve: 0.95, start: 0.6, wet: 0.5, night: 0.5 }, nerves: 1.2,
    line: 'takes any lane that is open, whoever it belongs to',
    about: 'Captain of Kasi Torque. Has run a rank for twenty years and has never once waited for an oncoming lane to be his.',
    says: {
      hello: 'Young one. Up the ladder goes past my rank, and my rank has a queue',
      dare: 'Five thousand on the bonnet, once round Orlando West. Then we talk',
      win: 'Back of the queue. There is a kiosk there, the vetkoek is good',
      lose: 'Hawu. Fine. When my drivers hear your hooter, they will move',
      wreck: 'You pay for that with money or with manners',
      friend: 'Behind me, my child. They all move when they see this grille',
      angry: 'My drivers saw what you did. Now they will see this',
    },
    again: { dare: 'The rank is quiet. Come and lose some money properly', win: 'Twenty years, and that corner still says good morning to me' },
  },
  {
    id: 'naledi', rank: 11, first: 'Naledi', nick: 'Two-Step', crew: 'Highveld Static', from: 'Mamelodi', home: 'jacaranda-run',
    car: { vehicle: 2, paint: 5, glow: 6, graphics: 3, coat: 3, tint: 2, stance: 1, kit: 2, exhaust: 2, calipers: 1, tyres: 0, wing: 1 },
    skill: 0.53, traits: { corner: 0.5, brake: 0.5, boost: 0.7, block: 0.3, nerve: 0.5, start: 0.85, wet: 0.4, night: 1 }, nerves: 1.6,
    line: 'half asleep by day, on fire after dark',
    about: 'Works nights, races nights. Beat her in daylight if you can: after eight the same car is a different animal.',
    says: {
      hello: 'It is bright out here. Come and find me when the streetlights are on. If they are on',
      dare: 'Now? With the sun looking? Fine, now',
      win: 'And that was me yawning',
      lose: 'Good. Same again tonight, when I am awake',
      wreck: 'That paint has four layers. You found all four',
      friend: 'Stay on my lights. I know which robots sleep',
      angry: 'I have not slept, and it is your fault. Race me',
    },
    again: { dare: 'My shift is over and yours is just beginning', win: 'Wake me when you are in front', lose: 'That does not count, there was a streetlight in my eyes' },
  },
  {
    id: 'ruan', rank: 10, first: 'Ruan', nick: 'Late Brake', crew: 'Dust Devils', from: 'Boksburg', home: 'centurion',
    car: { vehicle: 19, paint: 2, glow: 3, graphics: 7, coat: 2, front: 2, kit: 2, exhaust: 2, calipers: 4, tyres: 0, engine: 1, wing: 0 },
    skill: 0.56, traits: { corner: 0.5, brake: 1, boost: 0.5, block: 0.4, nerve: 0.7, start: 0.5, wet: 0.3, night: 0.45 }, nerves: 4,
    line: 'brakes last, and forgets how with you in the mirrors',
    about: 'Nobody brakes later. Nobody runs wider either: sit on his bumper for a few seconds and watch him think about it.',
    says: {
      hello: 'Do not look at me while I am driving. No, really, do not',
      dare: 'You and me. And stay out of my mirrors, please',
      win: 'I did not look back once! Twice. I looked twice',
      lose: 'You were RIGHT there. In all three mirrors!',
      wreck: 'I knew it. I KNEW you would do that',
      friend: 'You can sit there. As long as I know it is you',
      angry: 'I took one mirror off. Now I only have to see you twice',
    },
    again: { dare: 'I have a plan. The plan is not to look behind me', win: 'I braked at the last shop. Nobody brakes at the last shop!', lose: 'I braked late. The corner was early' },
  },
  {
    id: 'lindiwe', rank: 9, first: 'Lindiwe', nick: 'Slipstream', crew: 'Dust Devils', from: 'Centurion', home: 'centurion', captain: true, stake: 10000, perk: 'verge',
    car: { vehicle: 21, paint: 3, glow: 4, graphics: 8, coat: 1, stance: 1, front: 1, kit: 2, exhaust: 1, calipers: 5, tyres: 0, engine: 1, wing: 2 },
    skill: 0.62, traits: { corner: 0.65, brake: 0.6, boost: 0.6, block: 0.35, nerve: 0.75, start: 0.45, wet: 0.75, night: 0.5 }, nerves: 1.1,
    line: 'lives in your slipstream until the last kilometre',
    about: 'Captain of the Dust Devils. You will not see her for most of the race. She is behind you, saving fuel.',
    says: {
      hello: 'Go on, lead. I like a windbreak with ambition',
      dare: 'Ten thousand, round Centurion. You pull, I pass',
      win: 'Thank you for the lift. I would have paid petrol',
      lose: 'So you know what a verge is for. Keep two wheels on it, I will show you how',
      wreck: 'A scratch is a story. This is a whole book',
      friend: 'Close up, closer. There. Feel that? Free speed',
      angry: 'This time I am not hiding behind you',
    },
    again: { dare: 'I need a windbreak and you need a lesson. Shall we?', win: 'You did all the work and I took the last hundred metres. Teamwork' },
  },
  {
    id: 'priya', rank: 8, first: 'Priya', nick: 'Clutch', crew: 'Reef Runners', from: 'Lenasia', home: 'pimville',
    car: { vehicle: 10, paint: 0, glow: 0, graphics: 3, coat: 0, stance: 1, front: 1, kit: 1, exhaust: 1, calipers: 1, tyres: 0, engine: 1, wing: 2 },
    skill: 0.7, traits: { corner: 0.65, brake: 0.5, boost: 0.55, block: 0.4, nerve: 0.45, start: 0.6, wet: 0.8, night: 0.5 }, nerves: 0.6,
    line: 'has not made a mistake since matric',
    about: 'An accountant by day. Same line every lap, to the centimetre. She will not beat herself; you will have to do it.',
    says: {
      hello: 'I have read your lap times. Would you like my notes?',
      dare: 'I have budgeted eleven minutes for this. Shall we?',
      win: 'As forecast',
      lose: 'That was not in the spreadsheet. Congratulations',
      wreck: 'I will be sending you an invoice. In triplicate',
      friend: 'I have costed it: we both save if you sit behind me',
      angry: 'Your account is overdue. I charge interest',
    },
    again: { dare: 'Your place is an asset, and I am auditing it', win: 'Within half a per cent of the plan. I was a little early', lose: 'I will book that under unforeseen expenses' },
  },
  {
    id: 'sipho', rank: 7, first: 'Sipho', nick: 'Launch', crew: 'Highveld Static', from: 'Alexandra', home: 'sandton',
    car: { vehicle: 2, paint: 7, glow: 5, graphics: 6, coat: 4, tint: 3, stance: 1, kit: 3, exhaust: 3, calipers: 3, tyres: 0, engine: 1, wing: 1 },
    skill: 0.72, traits: { corner: 0.45, brake: 0.55, boost: 0.8, block: 0.45, nerve: 0.6, start: 1, wet: 0.35, night: 0.7 }, nerves: 1.6,
    line: 'has won the race by the second robot, or not at all',
    about: 'King of the drag night. If he is still next to you after five hundred metres, he is starting to worry.',
    says: {
      hello: 'You felt that? That was only my engine saying hello',
      dare: 'Red robot, green robot, goodbye. Simple race',
      win: 'It was over when it was green, my friend',
      lose: 'It was too long, this race. Who needs more than four hundred metres?',
      wreck: 'It was polished this MORNING! By hand! By my mother!',
      friend: 'Come stand next to me on Friday night. I will show you the tree',
      angry: 'Everybody at the drags has seen the video. Come and fix it',
    },
    again: { dare: 'I will give you a head start. Half a robot', win: 'That was the back bumper. It is polished too, did you see?', lose: 'I won the first robot. Write that down: the FIRST robot' },
  },
  {
    id: 'chantelle', rank: 6, first: 'Chantelle', nick: 'Redline', crew: 'Reef Runners', from: 'Newtown', home: 'jozi-gold', captain: true, stake: 20000, perk: 'parts',
    car: { vehicle: 4, paint: 1, glow: 1, graphics: 5, coat: 1, stance: 1, front: 3, kit: 2, exhaust: 4, calipers: 2, tyres: 0, engine: 1, wing: 4, headlight: 3 },
    skill: 0.86, traits: { corner: 0.8, brake: 0.7, boost: 0.7, block: 0.55, nerve: 0.65, start: 0.7, wet: 0.65, night: 0.55 }, nerves: 1.1,
    line: 'never changes up before the needle begs',
    about: 'Captain of the Reef Runners. Has a workshop in Newtown, and the parts counter in it is where the ladder gets fast.',
    says: {
      hello: 'I can hear three things wrong with that car from here. Pull in some time',
      dare: 'Twenty thousand, round my own block. Bring a tow rope',
      win: 'Second gear is not a lifestyle. Come past the shop, I will explain',
      lose: 'Right. You get crew price at my counter. Do not tell the others',
      wreck: 'I can fix that. I can also hold a grudge while I fix it',
      friend: 'Behind me, and keep it in the red. It likes it there',
      angry: 'I rebuilt the whole front end because of you. Come and see how it works',
    },
    again: { dare: 'The needle wants to go out tonight. Come along', win: 'Something rattles in your car. I think it is the driver' },
  },
  {
    id: 'themba', rank: 5, first: 'Themba', nick: 'Blackout', crew: 'Night Toll', from: 'Diepkloof', home: 'pimville',
    car: { vehicle: 11, paint: 4, glow: 1, graphics: 9, coat: 2, tint: 2, stance: 1, front: 1, exhaust: 2, calipers: 1, tyres: 0, engine: 1, wing: 1, headlight: 2 },
    skill: 0.88, traits: { corner: 0.7, brake: 0.65, boost: 0.75, block: 0.7, nerve: 0.8, start: 0.6, wet: 0.5, night: 0.9, dark: 1 }, nerves: 1.2,
    line: 'drives with the lights off when the whole street is off',
    about: 'Waits for load-shedding like others wait for payday. When a whole suburb goes dark, he goes faster.',
    says: {
      hello: 'What stage are we on? Pity. I am better from Stage 4',
      dare: 'Next time the robots die, or right now. Choose badly',
      win: 'You did not see me coming? That is the whole idea',
      lose: 'Too much light. I could see everything. Terrible conditions',
      wreck: 'I felt that. I did not see it, but I felt it',
      friend: 'Follow the two red dots. If they go out, still follow',
      angry: 'I know this road with the lights out. You do not',
    },
    again: { dare: 'The schedule says lights out at eight. I say now', win: 'I was the dark bit that went past you', lose: 'Somebody left the power on. That is cheating' },
  },
  {
    id: 'kagiso', rank: 4, first: 'Kagiso', nick: 'Tollgate', crew: 'Night Toll', from: 'Pretoria', home: 'church-square', captain: true, stake: 35000, perk: 'night', after: 20,
    car: { vehicle: 11, paint: 7, glow: 6, graphics: 0, coat: 7, tint: 2, stance: 1, front: 1, kit: 2, exhaust: 4, calipers: 6, tyres: 0, engine: 1, wing: 3, headlight: 5 },
    skill: 0.91, traits: { corner: 0.7, brake: 0.7, boost: 0.75, block: 1, nerve: 0.7, start: 0.65, wet: 0.55, night: 0.85 }, nerves: 1,
    line: 'shuts every door, and charges you to knock',
    about: 'Captain of Night Toll. Races round Church Square after eight in the evening, and nowhere does the road feel narrower.',
    says: {
      hello: 'This road has a toll. It is not payable in coins',
      dare: 'Thirty-five thousand. Church Square, after eight. Bring your own gap',
      win: 'The boom stays down. Try again when you have found the button',
      lose: 'You have paid the toll. At night the purses know your name now',
      wreck: 'Damage to toll property. That goes on your account',
      friend: 'The boom is up for you. Do not tell the others, they will want it too',
      angry: 'You jumped my boom. There is a fine for that',
    },
    again: { dare: 'The toll went up. You are welcome to complain in person', win: 'No change given. Drive safely' },
  },
  {
    id: 'zanele', rank: 3, first: 'Zanele', nick: 'Apex', crew: 'Reef Runners', from: 'Bryanston', home: 'sandton',
    car: { vehicle: 12, paint: 2, glow: 3, graphics: 8, coat: 6, stance: 1, front: 3, kit: 3, exhaust: 4, calipers: 5, tyres: 0, engine: 1, wing: 4, headlight: 1 },
    skill: 0.93, traits: { corner: 1, brake: 0.85, boost: 0.75, block: 0.4, nerve: 0.7, start: 0.65, wet: 0.85, night: 0.6 }, nerves: 0.8,
    line: 'the shortest way through a bend was named after her',
    about: 'Touches every kerb exactly once. If you are looking for the fast line, it is the one with her tyre marks on it.',
    says: {
      hello: 'You are using about two thirds of the road. Interesting',
      dare: 'Your place or mine? The one with more corners',
      win: 'You were quick everywhere it did not matter',
      lose: 'You found the apex. All of them. I am almost proud',
      wreck: 'That was a corner, not an invitation',
      friend: 'On my line, half a metre back. Breathe when I breathe',
      angry: 'You took my line. Nobody takes my line twice',
    },
    again: { dare: 'I have drawn you the line in chalk. Come and smudge it', win: 'Seven bends, seven lessons. The first one was free', lose: 'That line was mine, and you drew it better. Once' },
  },
  {
    id: 'mpho', rank: 2, first: 'Mpho', nick: 'Pearl', crew: 'Highveld Static', from: 'Sandton', home: 'sandton', captain: true, stake: 60000, perk: 'paint',
    car: { vehicle: 12, paint: 7, glow: 10, graphics: 0, coat: 3, tint: 4, stance: 1, front: 3, kit: 3, exhaust: 3, calipers: 7, finish: 5, tyres: 0, engine: 1, wing: 4, headlight: 2 },
    skill: 0.96, traits: { corner: 0.8, brake: 0.8, boost: 1, block: 0.6, nerve: 0.8, start: 0.85, wet: 0.6, night: 0.8 }, nerves: 0.9,
    line: 'polished to a mirror, and you will only see the back of it',
    about: 'Captain of Highveld Static. Has the car washed before a race, after a race, and once during one.',
    says: {
      hello: 'Mind the paint. Mind it from further away',
      dare: 'Sixty thousand, round my towers. Wipe your feet first',
      win: 'Darling, you were lovely in my mirrors',
      lose: 'Well. My painter is your painter now. Pearl or chrome, he will not take your money',
      wreck: 'Do you know what that shade is called? It is called LAWSUIT',
      friend: 'Behind me, sweetie. But not close enough to see your bonnet in it',
      angry: 'The dent is gone. The memory of it is in mint condition',
    },
    again: { dare: 'The car has just been washed. Let us show it to somebody', win: 'Not a drop of mud on it. That is what winning is' },
  },
  {
    id: 'ayesha', rank: 1, first: 'Ayesha', nick: 'Last Robot', crew: null, from: 'the Western Bypass', at: 'Randpark Ridge', home: 'western-bypass', captain: true, stake: 150000, perk: 'crown', colour: '#ffd34d',
    car: { vehicle: 20, paint: 5, glow: 11, graphics: 6, coat: 7, tint: 3, stance: 1, front: 3, kit: 3, exhaust: 4, calipers: 4, finish: 4, tyres: 0, engine: 2, wing: 4, headlight: 1 },
    skill: 1, traits: { corner: 0.9, brake: 0.9, boost: 1, block: 0.75, nerve: 0.9, start: 0.95, wet: 0.8, night: 0.8 }, nerves: 0.5,
    line: 'was gone before the last robot, and has never been caught',
    about: 'Rides for no crew. Number one for four years, on the longest open road in Joburg. Nobody has seen the front of the car at speed.',
    says: {
      hello: 'So you are the one they text me about',
      dare: 'The Bypass, end to end. A hundred and fifty thousand, and my place if you can carry it',
      win: 'You were closer than most. Most are still at the first gate',
      lose: 'Four years. It is heavier than it looks, that number. Look after it',
      wreck: 'I have had worse. Not from somebody I respected, though',
      friend: 'Come. Two cars, one hole in the wind. Let us see what the road does',
      angry: 'I kept the parking spot. I would like the place back too',
    },
    again: { dare: 'Same road, same money. You know where it starts', win: 'Better. You lost sight of me a whole kilometre later' },
  },
]
const byId = new Map(PEOPLE.map((p) => [p.id, p]))
export const person = (id) => byId.get(id) ?? null
export const nameOf = (p) => p.first + ' "' + p.nick + '"'
export const captains = PEOPLE.filter((p) => p.captain)
const TOP_DOWN = PEOPLE.map((p) => p.id).reverse()

// What a beaten captain leaves him, in words for the list and the news.
export const PERKS = {
  hoot: 'Your hooter clears the road 30 % further',
  verge: 'Two wheels on the verge cost you half as much',
  parts: 'Parts cost 10 % less',
  night: 'Race purses at night pay 15 % more',
  paint: 'Pearl and chrome paint cost nothing',
  crown: 'Number one: every race purse pays 10 % more',
}
export const PERK_HOOT = 1.3, PERK_VERGE = 0.5, PERK_PARTS = 0.9, PERK_NIGHT = 1.15, PERK_CROWN = 1.1

const mixed = (seed) => {
  let a = (seed >>> 0) || 1
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// High-stakes monthly #1 Title Defence Gauntlet challengers (outside elites stepping up once you hold #1).
export const GAUNTLET_CHALLENGERS = [
  {
    id: 'nathi-coast', first: 'Nathi', nick: 'Coastline', crew: null, from: 'Durban', home: 'western-bypass', colour: '#38bdf8',
    stake: 90000, bonusPurse: 45000, skill: 0.98, nerves: 0.5,
    car: { vehicle: 12, paint: 4, glow: 5, graphics: 6, coat: 3, stance: 1, kit: 3, exhaust: 4, wing: 4, engine: 2, tyres: 1, stage: 3, turbo: 2, brakes: 2 },
    traits: { corner: 0.9, brake: 0.88, boost: 0.95, block: 0.65, nerve: 0.85, start: 0.92, wet: 0.8, night: 0.8 },
    line: 'drove up the N3 overnight to test Joburg’s number one',
    says: { dare: 'Ninety thousand on the Bypass. Show Durban why you hold the crown', win: 'The coast still runs faster than the Highveld', lose: 'Respect. The number one plate stays in Jozi' },
  },
  {
    id: 'annelize-pass', first: 'Annelize', nick: 'Pass Runner', crew: null, from: 'Franschhoek', home: 'sandton', colour: '#f472b6',
    stake: 110000, bonusPurse: 55000, skill: 0.99, nerves: 0.45,
    car: { vehicle: 4, paint: 1, glow: 2, graphics: 8, coat: 1, stance: 1, kit: 3, exhaust: 4, wing: 4, engine: 2, tyres: 1, stage: 3, turbo: 2, brakes: 2 },
    traits: { corner: 1, brake: 0.95, boost: 0.9, block: 0.55, nerve: 0.8, start: 0.9, wet: 0.9, night: 0.75 },
    line: 'carves city corners like a mountain pass',
    says: { dare: 'A hundred and ten thousand round Sandton. Let us see your braking points', win: 'Cleanest corners in the country — mine', lose: 'You held every apex. Well defended' },
  },
  {
    id: 'bheki-redshift', first: 'Bheki', nick: 'Redshift', crew: null, from: 'Vereeniging', home: 'pimville', colour: '#fb923c',
    stake: 130000, bonusPurse: 65000, skill: 0.99, nerves: 0.5,
    car: { vehicle: 11, paint: 0, glow: 1, graphics: 5, coat: 7, stance: 1, kit: 3, exhaust: 4, wing: 3, engine: 2, tyres: 1, stage: 3, turbo: 2, brakes: 2 },
    traits: { corner: 0.85, brake: 0.9, boost: 1, block: 0.75, nerve: 0.9, start: 0.95, wet: 0.75, night: 0.85 },
    line: 'brings twin-turbo V8 thunder straight out of the Vaal',
    says: { dare: 'One hundred and thirty thousand down Chris Hani Road. Keep the bottle open', win: 'Vaal horsepower takes the belt', lose: 'Hectic run! Number one is earned, not borrowed' },
  },
  {
    id: 'rohan-volt', first: 'Rohan', nick: 'Volt', crew: null, from: 'Umhlanga', home: 'western-bypass', colour: '#facc15',
    stake: 180000, bonusPurse: 90000, skill: 1, nerves: 0.4,
    car: { vehicle: 20, paint: 3, glow: 10, graphics: 6, coat: 4, stance: 1, kit: 3, exhaust: 4, wing: 4, engine: 2, tyres: 1, stage: 3, turbo: 2, brakes: 2 },
    traits: { corner: 0.95, brake: 0.95, boost: 1, block: 0.7, nerve: 0.92, start: 1, wet: 0.85, night: 0.9 },
    line: 'built an electric hyper-GT specifically to dethrone number one',
    says: { dare: 'One eighty thousand, full Bypass. Zero lag, zero mercy', win: 'The future just lapped the crown', lose: 'Unreal pace. Gauteng’s crown is untouchable' },
  },
]

// Crew Relay / Turf Meets for the 5 ladder crews, each granting a permanent respect perk.
export const CREW_MEETS = [
  {
    id: 'kasi-torque', crew: 'Kasi Torque', name: 'Soweto Torque Relay', home: 'soweto-rush', stake: 4000, purse: 14000,
    perk: { id: 'torque-respect', name: 'Rank Respect', text: 'City sprint purses pay 8% more' },
  },
  {
    id: 'dust-devils', crew: 'Dust Devils', name: 'West Rand Dust Meet', home: 'centurion', stake: 6000, purse: 19000,
    perk: { id: 'dust-respect', name: 'Gravel Tough', text: '20% less impact damage during street races' },
  },
  {
    id: 'reef-runners', crew: 'Reef Runners', name: 'Reef Apex Relay', home: 'jozi-gold', stake: 8000, purse: 24000,
    perk: { id: 'reef-respect', name: 'Clean Apex', text: '+10% bonus on clean-run race purses' },
  },
  {
    id: 'highveld-static', crew: 'Highveld Static', name: 'Sandton Static Relay', home: 'sandton', stake: 12000, purse: 32000,
    perk: { id: 'static-respect', name: 'Highveld Boost', text: '+10% purse on freeway races' },
  },
  {
    id: 'night-toll', crew: 'Night Toll', name: 'Pretoria Midnight Turf Meet', home: 'church-square', stake: 15000, purse: 40000, night: true,
    perk: { id: 'toll-respect', name: 'Tollgate Pass', text: '+10% night duel & grudge stake payouts' },
  },
]
export const CREW_PERKS = Object.fromEntries(CREW_MEETS.map((m) => [m.perk.id, m.perk]))

// The nearer the top, the more has been done to the engine (upgrades.js stages).
const workOf = (rank) => (rank > 9 ? 0 : rank > 5 ? 1 : rank > 2 ? 2 : 3)
export const buildOf = (p, town = true) => whole({ ...stock, armour: 0, stage: workOf(p.rank), ...p.car, ...(town || !(p.car.engine > 0) ? {} : { engine: 2 }) })
// Upgraded Captain rematch build for #1 Title Defence Gauntlet.
export const rematchBuildOf = (p, town = true) => whole({ ...stock, armour: 0, ...p.car, stage: 3, turbo: 2, brakes: 2, tyres: 1, engine: town ? 1 : 2 })

// How one of them drives today: the traits against the hour, the rain and the dark. A grudge shuts the doors and a
// friend leaves them open.
export function drivesAs(p, { town = true, night = 0, wet = 0, dark = false, grudge = 0 } = {}) {
  const t = p.traits, more = (v, by) => (v - 0.5) * by
  const hour = more(t.night, 0.05) * clamp(night, 0, 1) - (t.night >= 1 ? 0.02 * (1 - clamp(night, 0, 1)) : 0) + (dark && t.dark ? 0.03 : 0)
  return {
    pace: hour, corner: more(t.corner, 0.1) + more(t.wet, 0.12) * clamp(wet, 0, 1) + hour,
    late: 6.5 + more(t.brake, 3), boost: t.boost, nerve: t.nerve,
    block: grudge <= FRIEND ? 0 : clamp(t.block + (grudge >= ANGRY ? 0.35 : 0), 0, 1),
    start: t.start,
  }
}

const fresh = () => ({
  order: [...TOP_DOWN, YOU], rec: {}, street: {}, form: '', beaten: {}, open: null, held: null, best: LAST, told: [], called: 0,
  defences: { count: 0, streak: 0, bestStreak: 0, lastDay: -999, rematched: {} },
  turf: {},
})
const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
const whole0 = (v, most = 9999) => (Number.isFinite(+v) ? clamp(round(+v), 0, most) : 0)
const meetById = new Map(CREW_MEETS.map((m) => [m.id, m]))
function read(storage) {
  const s = fresh()
  let o = null
  try { o = plain(JSON.parse(storage?.getItem(LADDER_KEY) ?? 'null')) } catch { return s }
  // An order with somebody missing, or in it twice, is no order.
  if (Array.isArray(o.order) && o.order.length === LAST && new Set(o.order).size === LAST && o.order.every((id) => id === YOU || byId.has(id))) s.order = [...o.order]
  for (const [id, r] of Object.entries(plain(o.rec))) if (byId.has(id) && Array.isArray(r)) s.rec[id] = [whole0(r[0]), whole0(r[1]), clamp(round(+r[2]) || 0, -5, 5)]
  for (const [id, r] of Object.entries(plain(o.street))) if (byId.has(id) && Array.isArray(r)) s.street[id] = [whole0(r[0]), whole0(r[1]), r[2] ? 1 : 0]
  if (typeof o.form === 'string' && /^[01]{0,3}$/.test(o.form)) s.form = o.form
  for (const p of captains) if (plain(o.beaten)[p.id] !== undefined) s.beaten[p.id] = whole0(o.beaten[p.id], 1e6)
  // Nobody stands above a captain he has not beaten.
  const at = () => s.order.indexOf(YOU)
  for (const p of captains) if (s.beaten[p.id] === undefined && s.order.indexOf(p.id) > at()) { s.order.splice(at(), 1); s.order.splice(s.order.indexOf(p.id) + 1, 0, YOU) }
  s.best = clamp(whole0(o.best) || LAST, 1, at() + 1)
  const open = plain(o.open), held = plain(o.held)
  if (byId.has(open.id) && ['place', 'grudge'].includes(open.kind) && Number.isFinite(open.until)) s.open = { id: open.id, kind: open.kind, stake: whole0(open.stake, 1e6), until: open.until }
  if (byId.has(held.id) && whole0(held.stake, 1e6)) s.held = { id: held.id, stake: whole0(held.stake, 1e6) }
  s.told = (Array.isArray(o.told) ? o.told : []).filter((t) => typeof t?.text === 'string').slice(0, TOLD).map((t) => ({ day: whole0(t.day, 1e6), text: t.text.slice(0, 160) }))
  s.called = Number.isFinite(o.called) ? o.called : 0
  const def = plain(o.defences)
  s.defences = {
    count: whole0(def.count, 1e5),
    streak: whole0(def.streak, 1e5),
    bestStreak: whole0(def.bestStreak, 1e5),
    lastDay: Number.isFinite(+def.lastDay) ? round(+def.lastDay) : -999,
    rematched: {},
  }
  for (const p of captains) if (whole0(plain(def.rematched)[p.id], 1e4)) s.defences.rematched[p.id] = whole0(def.rematched[p.id], 1e4)
  for (const [cid, t] of Object.entries(plain(o.turf))) {
    if (!meetById.has(cid)) continue
    const obj = plain(t)
    s.turf[cid] = { respect: clamp(whole0(obj.respect, 100), 0, 100), relaysWon: whole0(obj.relaysWon, 1e4), perk: Boolean(obj.perk) || whole0(obj.respect, 100) >= 100 || whole0(obj.relaysWon, 1e4) >= 2 }
  }
  return s
}

export function perks(storage) {
  const { beaten } = read(storage)
  return new Set(captains.filter((p) => beaten[p.id] !== undefined).map((p) => p.perk))
}

export function createLadder(storage, { day = () => 0, played = () => 0, random = Math.random } = {}) {
  let s = read(storage)
  const save = () => { try { storage?.setItem(LADDER_KEY, JSON.stringify(s)) } catch {} }
  const at = () => s.order.indexOf(YOU)
  const rec = (id) => (s.rec[id] ??= [0, 0, 0])
  const wall = () => { const p = byId.get(s.order[at() - 1]); return p?.captain && s.beaten[p.id] === undefined ? p : null }
  const tell = (text) => { s.told = [{ day: day(), text }, ...s.told].slice(0, TOLD) }
  const to = (k) => { s.order.splice(at(), 1); s.order.splice(k, 0, YOU); s.best = min(s.best, k + 1) }
  function feel(id, by) {
    const r = rec(id), was = r[2]
    r[2] = clamp(was + by, -5, 5)
    return r[2] - was
  }
  // What a race did to how somebody feels: a wreck is a wreck, whoever won.
  function moodAfter({ id, beaten, wrecked, close, clean }) {
    if (wrecked) return feel(id, 2)
    if (close && clean) return feel(id, -1)
    if (beaten) return feel(id, 1)
    return rec(id)[2] > 0 ? feel(id, -1) : 0
  }
  const entry = (id, k) => {
    if (id === YOU) return { id, rank: k + 1, you: true, person: null, won: 0, lost: 0, grudge: 0, mood: null, beaten: false }
    const [won, lost, grudge] = s.rec[id] ?? [0, 0, 0], p = byId.get(id)
    return { id, rank: k + 1, you: false, person: p, won, lost, grudge, mood: grudge >= ANGRY ? 'angry' : grudge <= FRIEND ? 'friend' : null, beaten: s.beaten[id] !== undefined }
  }

  const ladder = {
    get rank() { return at() + 1 },
    get best() { return s.best },
    get above() { return byId.get(s.order[at() - 1]) ?? null },
    get below() { return byId.get(s.order[at() + 1]) ?? null },
    get wall() { return wall() },
    get told() { return s.told },
    list: () => s.order.map(entry),
    entry: (id) => entry(id, s.order.indexOf(id)),
    rankOf: (id) => s.order.indexOf(id) + 1,
    perk: (name) => captains.some((p) => p.perk === name && s.beaten[p.id] !== undefined),
    stake: (id) => byId.get(id)?.stake ?? 0,
    street(id) { const [won, lost] = s.street[id] ?? [0, 0]; return { won, lost } },
    get form() { return [...s.form].map((c) => c === '1') },
    get highSlipReady() { return at() + 1 <= HIGH_SLIP_RANK && s.form === '1'.repeat(HIGH_SLIP_STREAK) },
    slip(id, owns = () => false) {
      const [won, , done] = s.street[id] ?? [0, 0, 0], v = byId.get(id)?.car.vehicle
      if (v === undefined || won < SLIPS || done) return null
      const price = prices[v] ?? 0
      // High-Stakes Pink Slips past R250k unlock once Rank #3+ with an active 3-win street streak (+ higher cash ante).
      if (price > LOGBOOK && ladder.highSlipReady) {
        const highStake = clamp(floor((price * 0.25) / 500) * 500, 75000, 200000)
        return { stake: highStake, vehicle: !owns(v) ? v : null, highStakes: true }
      }
      const stake = price ? clamp(floor(price / 1000) * 500, 1500, 60000) : 10000
      return { stake, vehicle: price > 0 && price <= LOGBOOK && !owns(v) ? v : null }
    },
    // ---- #1 Title Defence Gauntlet (monthly challengers + upgraded Captain rematches) ----
    get defences() { return { ...s.defences, rematched: { ...s.defences.rematched } } },
    defenceDue(today = day()) {
      return at() === 0 && (s.defences.count === 0 || today - s.defences.lastDay >= DEFENCE_DAYS)
    },
    challenger(how = {}) {
      if (at() !== 0) return null
      const defenceNo = s.defences.count + 1
      const useCaptain = defenceNo % 2 === 1
      if (useCaptain) {
        // Rotate through the 6 Captains with upgraded Stage-3 builds & doubled stakes
        const cap = captains[(floor(defenceNo / 2)) % captains.length]
        const build = rematchBuildOf(cap, how.town ?? true)
        const habits = drivesAs(cap, { ...how, grudge: 2 })
        const stake = cap.stake * 2
        const bonusPurse = round(cap.stake * 0.6)
        const rival = {
          id: cap.id, name: nameOf(cap) + ' (Rematch)', crew: cap.crew ?? 'No crew', body: build.vehicle, build,
          rank: s.order.indexOf(cap.id) + 1, skill: min(1, cap.skill + 0.08), habits, nerves: max(0.4, cap.nerves * 0.7),
          line: cap.line, quote: cap.again?.dare ?? cap.says.dare, colour: cap.colour ?? colourOf({ crew: cap.crew }),
          mood: 'angry', from: cap.from, react: 0.12 + 0.45 * (1 - habits.start), rematch: true,
        }
        return { id: cap.id, person: cap, rival, stake, bonusPurse, home: cap.home, isCaptainRematch: true, defenceNo }
      }
      const g = GAUNTLET_CHALLENGERS[(floor(defenceNo / 2) - 1) % GAUNTLET_CHALLENGERS.length]
      const build = whole({ ...stock, armour: 0, ...g.car })
      const habits = drivesAs(g, { ...how, grudge: 1 })
      const rival = {
        id: g.id, name: nameOf(g), crew: 'Challenger', body: build.vehicle, build, rank: 0, skill: g.skill,
        habits, nerves: g.nerves, line: g.line, quote: g.says.dare, colour: g.colour, mood: null, from: g.from,
        react: 0.1 + 0.4 * (1 - habits.start), gauntlet: true,
      }
      return { id: g.id, person: g, rival, stake: g.stake, bonusPurse: g.bonusPurse, home: g.home, isCaptainRematch: false, defenceNo }
    },
    defend(challengerId, won, { wrecked = false, close = false, clean = true } = {}) {
      const cap = captains.find((c) => c.id === challengerId) ?? null
      const ext = GAUNTLET_CHALLENGERS.find((g) => g.id === challengerId) ?? null
      const who = cap ?? ext
      const bonusPurse = won ? (cap ? round(cap.stake * 0.6) : (ext?.bonusPurse ?? 40000)) : 0
      s.defences.lastDay = day()
      let lostCrown = false
      if (won) {
        s.defences.count++
        s.defences.streak++
        s.defences.bestStreak = max(s.defences.bestStreak, s.defences.streak)
        if (cap) s.defences.rematched[cap.id] = (s.defences.rematched[cap.id] ?? 0) + 1
        tell('Title defence #' + s.defences.count + ' won against ' + (who?.first ?? challengerId))
      } else {
        s.defences.streak = 0
        if (cap && at() === 0 && s.order[1] === cap.id) {
          to(1)
          lostCrown = true
          tell(cap.first + ' reclaimed #1 in a rematch')
        } else {
          tell('Title defence lost to ' + (who?.first ?? challengerId))
        }
      }
      if (cap) moodAfter({ id: cap.id, beaten: won, wrecked, close, clean })
      save()
      return { defended: won, count: s.defences.count, streak: s.defences.streak, bestStreak: s.defences.bestStreak, bonusPurse, lostCrown, rank: at() + 1 }
    },
    // ---- Crew Relay / Turf Meets (5 ladder crews granting respect perks) ----
    turfStatus() {
      return CREW_MEETS.map((m) => {
        const t = s.turf[m.id] ?? { respect: 0, relaysWon: 0, perk: false }
        const members = PEOPLE.filter((p) => p.crew === m.crew)
        return { ...m, respect: t.respect, relaysWon: t.relaysWon, perkUnlocked: t.perk, members }
      })
    },
    crewMeet(crewId, how = {}) {
      const m = meetById.get(crewId)
      if (!m) return null
      const t = s.turf[m.id] ?? { respect: 0, relaysWon: 0, perk: false }
      const members = PEOPLE.filter((p) => p.crew === m.crew)
      return {
        ...m,
        respect: t.respect,
        relaysWon: t.relaysWon,
        perkUnlocked: t.perk,
        field: members.map((p) => ladder.rival(p.id, how)),
      }
    },
    recordTurfMeet(crewId, won, { legsWon = 0 } = {}) {
      const m = meetById.get(crewId)
      if (!m) return null
      const t = (s.turf[m.id] ??= { respect: 0, relaysWon: 0, perk: false })
      const hadPerk = t.perk
      const gain = won ? 50 : min(25, max(0, round(legsWon)) * 10)
      t.respect = clamp(t.respect + gain, 0, 100)
      if (won) t.relaysWon++
      if (t.respect >= 100 || t.relaysWon >= 2) t.perk = true
      const newlyUnlocked = !hadPerk && t.perk
      if (newlyUnlocked) tell(m.crew + ' respect earned: ' + m.perk.text.toLowerCase())
      else if (won) tell('Won ' + m.name + ' (' + t.respect + '/100 respect)')
      save()
      return { crewId: m.id, crew: m.crew, respect: t.respect, relaysWon: t.relaysWon, perkUnlocked: t.perk, newlyUnlocked, perk: m.perk, purse: won ? m.purse : 0 }
    },
    crewPerk(perkId) {
      return CREW_MEETS.some((m) => m.perk.id === perkId && Boolean(s.turf[m.id]?.perk))
    },
    // The second time round they put it another way.
    say(id, kind) {
      const p = byId.get(id), [won, lost] = s.rec[id] ?? [0, 0], turn = (won + lost + (kind === 'dare' ? 0 : 1)) % 2
      return (turn && p?.again[kind]) || (p?.says[kind] ?? '')
    },
    greeting(id) {
      const e = entry(id, 0), kind = e.mood ?? (e.won + e.lost ? null : 'hello')
      return kind && ladder.say(id, kind)
    },

    rival(id, how = {}) {
      const p = byId.get(id)
      if (!p) return null
      const e = entry(id, s.order.indexOf(id)), habits = drivesAs(p, { ...how, grudge: e.grudge }), build = buildOf(p, how.town ?? true)
      return {
        id, name: nameOf(p), crew: p.crew ?? 'No crew', body: build.vehicle, build, rank: e.rank, skill: p.skill, habits, nerves: p.nerves,
        line: p.line, quote: ladder.greeting(id), colour: p.colour ?? colourOf({ crew: p.crew }), mood: e.mood, from: p.from,
        react: 0.12 + 0.6 * (1 - habits.start),
      }
    },
    field(n, { seed = 1, ...how } = {}) {
      const k = at(), r = mixed(Math.imul(seed | 0, 2654435761) ^ (k + 1)), near = []
      // His part of the ladder, five up and three down, then whoever is next to that.
      for (let d = 1; d < LAST; d++) for (const j of [k - d, k + d]) if (s.order[j] && j !== k) near.push([j, d <= (j < k ? 5 : 3) ? 0 : d])
      const pool = near.filter(([, d]) => !d).map(([j]) => j), rest = near.filter(([, d]) => d).map(([j]) => j), out = [k > 0 ? k - 1 : k + 1]
      const left = pool.filter((j) => j !== out[0])
      while (out.length < n && left.length) out.push(left.splice(floor(r() * left.length), 1)[0])
      while (out.length < n && rest.length) out.push(rest.shift())
      return out.sort((a, b) => a - b).map((j) => ladder.rival(s.order[j], how))
    },

    raced({ met, most = PLACES, tellAll = true }) {
      const from = at(), moods = []
      let best = from
      for (const m of met) {
        if (!byId.has(m.id)) continue
        const r = rec(m.id), by = moodAfter(m)
        r[m.beaten ? 0 : 1]++
        if (by) moods.push({ person: byId.get(m.id), by, grudge: r[2] })
        if (m.beaten) best = min(best, s.order.indexOf(m.id))
      }
      // Up to the place of the best he left behind, a step at a time: a captain stops him.
      const passed = []
      let k = from
      while (k > best && from - k < most && !wall()) {
        passed.push(byId.get(s.order[k - 1]))
        to(--k)
      }
      const stopped = k > best && from - k < most ? wall() : null
      if (passed.length && tellAll) tell('Up to ' + (k + 1) + ', past ' + passed.map((p) => p.first).join(' and '))
      save()
      return { from: from + 1, to: k + 1, passed, wall: stopped, moods }
    },
    // One to one. A captain right above him gives up the place and the perk, somebody from right below takes the
    // place when he wins it.
    duel(id, won, { wrecked = false, close = false, clean = true, kind = 'duel' } = {}) {
      const p = byId.get(id), from = at(), opened = won && kind === 'captain' && wall() === p
      if (opened) {
        s.beaten[id] = day()
        tell(p.first + ' beaten, one to one: ' + PERKS[p.perk].toLowerCase())
      }
      const lostPlace = !won && kind === 'place' && s.order[from + 1] === id
      if (kind === 'street' || kind === 'slip') {
        const r = (s.street[id] ??= [0, 0, 0])
        r[won ? 0 : 1]++
        if (won && kind === 'slip') r[2] = 1
        s.form = (s.form + (won ? '1' : '0')).slice(-3)
      }
      const out = ladder.raced({ met: [{ id, beaten: won, wrecked, close, clean }], most: 1, tellAll: !opened })
      if (lostPlace) {
        to(at() + 1)
        tell(p.first + ' took your place: you are ' + (at() + 1))
      }
      if (s.open?.id === id) s.open = null
      save()
      return { ...out, to: at() + 1, opened: opened ? p : null, lostPlace }
    },

    // Somebody wants a race. Now and then the one right below, for the place; sooner somebody with a grudge.
    call(now = played()) {
      if (s.open || now - s.called < CALL_EVERY) return null
      const k = at(), angry = s.order.filter((id, j) => id !== YOU && abs(j - k) <= 5 && (s.rec[id]?.[2] ?? 0) >= ANGRY && !(byId.get(id).captain && s.beaten[id] === undefined))
      const below = s.order[k + 1]
      const id = angry.length ? angry[floor(random() * angry.length)] : below
      if (!id) return null
      const kind = id === below ? 'place' : 'grudge'
      s.called = now
      s.open = { id, kind, stake: stakeAt(ladder.rankOf(id)), until: now + CALL_STANDS }
      save()
      return ladder.open
    },
    get open() { return s.open ? { ...s.open, person: byId.get(s.open.id) } : null },
    // Turned down, or left lying until it was too late.
    drop() {
      const o = s.open
      if (!o) return null
      s.open = null
      const p = byId.get(o.id)
      let lost = false
      if (o.kind === 'place' && s.order[at() + 1] === o.id) {
        to(at() + 1)
        lost = true
        tell('No show: ' + p.first + ' has your place')
      }
      save()
      return { person: p, lost, rank: at() + 1 }
    },
    late: (now = played()) => !!s.open && now > s.open.until,

    hold(id, stake) { s.held = { id, stake }; save() },
    release() { const h = s.held; s.held = null; if (h) save(); return h },
    get held() { return s.held },
    feel(id, by) { const d = feel(id, by); if (d) save(); return d },
    save,
  }
  return ladder
}

// What a race with one of them is worth without a captain's stake: R1 000 at the bottom to R10 000 at the top.
export const stakeAt = (rank) => clamp(round((LAST + 1 - rank) * 0.6), 1, 10) * 1000
export const carOf = (p) => vehicles[p.car.vehicle].name
export const crewLine = (p) => (p.crew ? (p.captain ? 'Captain of ' + p.crew : crewOf(p).name) : 'Rides for no crew')
