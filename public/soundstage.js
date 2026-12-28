// The sound stage: effects, NPC and KSS voice lines with subtitles, and the tension bed under a chase.
// It owns its own gain nodes and subtitle element and never touches the radio or the live score.
//
//   const stage = createSoundstage({ audio, sound })
//   stage.frame({ on, heat, speed, near, distance, seen, skid, slip, air, scanner, firm, rep, units, crowd, scrape, leak, dt })   // every frame
//   stage.event('crash', { strength })                                  // when something happens
//   stage.scene(id, { rank }) -> seconds | undefined  // a line by voice id: a cut scene (story.js), a venue or a
//       stop (nightlife.js), Mavis (world.js). stage.scene(null) stops it. rank (default 9, a cut scene) is how
//       important it is: a line below 9 waits its turn (undefined while someone equal or more important talks)
//       and leaves room for anything more important. A line the rating does not allow plays its clean take
//       (`<id>-clean`) if one was recorded, otherwise nothing.
//   stage.hush(true | false)   // the host's pause menu: silence everything, hold the line being said
//   stage.dispose()
//
// hush(true) mutes the stage at once, stops the line being said and remembers where it got to, pauses the
// chase track and hides the subtitle; while hushed nothing new is said or played (frame, event, speak and a
// new scene are ignored). hush(false) brings the sound back and says the rest of the held line from where it
// stopped, with its subtitle. `stage.hushed` tells which; `busy` counts the held line's remaining seconds.
//
// Who is heard when: a unit's loudhailer and officers on foot only while a unit is `near`, quieter with
// `distance`. Radio traffic (KSS and the private firms that work with it) only through the black-market
// scanner, `scanner: true`. `firm` is the private firm of the nearest unit ('recovery' | 'response'), and
// `rep` the player's reputation level (0..5): from 3 up, the street and the units know the car.
//
// Sirens: `units` lists the chasing units as { kind, distance, closing, side }. kind is the unit's kind in
// roam.js ('patrol' | 'kestrel' | 'tactical' | 'rhino' | 'military' | 'recovery' | 'response'; others are
// silent), closing its speed towards the player in m/s, side where it is, -1 left to 1 right. Each kind has its
// own siren, sounding for the nearest unit of that kind. Without `units` the stage plays no sirens.
// Heat runs to eight stars: drums under the bed at eight, the army's helicopter instead of the KSS one.
// `crowd` is the distance in metres to the nearest protest crowd: its chanting rises as the car comes close.
// Sbu, the player, has his own voice: he reacts to the chase (EVENTS `me`) when nobody else is talking.
// The car itself (closecalls.js, carDamage.js): `scrape` 0..1 while it rubs along another car or a wall, `leak`
// 0..1 while a split boost tank or a smoking engine hisses; events 'close-pass' and 'thread' { side, streak } for
// a near miss and a gap threaded, 'part-damaged' / 'part-broken' { part } (carDamage.js part names).
// The hustle meter (hustle.js): 'hustle-mult' when its news says { type: 'mult' }, 'hustle-bank' for 'bank', and
// 'hustle-wreck' for 'wreck' or 'busted' (a sad trombone; never for 'void', which follows somebody knocked down).
// Arcade features: 'slowmo-on' / 'slowmo-off' (slowmo.js frame().changed), 'takedown' and 'bounty'
// (takedowns.js news), 'board' (boards.js), 'zone-start', 'zone-done' and 'zone-fail' (zones.js).
//
// A campaign drive in the open world: world.js sends stage.event('job-start', { id, mission }) with the saga
// mission id; the chapter's voiced intro opens it and job-won / job-lost close it with the chapter's won or lost
// line, as story-intro / story-won / story-lost do for an arcade chapter. `stage.busy` is how many seconds of
// the line being said are left, for a caller about to leave the world.
//
// Every call is safe with no audio context, with a suspended one, and before the manifest has loaded.
// Unknown event names are ignored.

import { chapterOf } from './saga.js'

const { min, max, floor } = Math
const clamp = (x, a, b) => min(b, max(a, x))

export const RATINGS = ['clean', 'mild', 'strong']
const allowed = (line, rating) => RATINGS.indexOf(line.rating) <= max(0, RATINGS.indexOf(rating))

// One line of a cue that the rating allows, avoiding the ones said most recently.
export function pickLine(lines, cue, rating = 'mild', recent = [], random = Math.random) {
  const pool = lines.filter((l) => l.cues.includes(cue) && allowed(l, rating))
  if (!pool.length) return null
  const fresh = pool.filter((l) => !recent.includes(l.id))
  const from = fresh.length ? fresh : pool
  return from[min(from.length - 1, floor(random() * from.length))]
}

// How a line is voiced: over the KSS radio, through a loudhailer, or by someone in the street.
const RADIO = 'radio', HAILER = 'hailer', CROWD = 'crowd', SELF = 'self'
// name → what plays. sfx: effect (an array picks one), gain: its level, cue: a voice line, via: how it is
// voiced, rank: a higher rank may talk over a lower one, wait: seconds before the same event may repeat,
// chance / say: probability of the effect / of the line. me / meSay: what Sbu says about it, and how often.
// here: the speaker is beside the car whenever the event fires (the convoy's escort, the officer at a speed
// trap), so a loudhailer line does not wait for a KSS unit to be near, as other loudhailer lines do.
export const EVENTS = {
  'chase-start': { sfx: 'sting-chase', cue: 'police-stop', known: 'police-known', via: HAILER, rank: 2, wait: 8, me: 'player-chase', meSay: 0.7 },
  recovery: { cue: 'security-radio', via: RADIO, rank: 1 },
  'armed-response': { cue: 'security-radio', via: RADIO, rank: 1 },
  escalate: { sfx: 'riser', gain: 0.7, cue: 'police-radio-chase', via: RADIO, rank: 1 },
  kestrel: { cue: 'police-radio-kestrel', via: RADIO, rank: 1 },
  tactical: { cue: 'police-radio-tactical', via: RADIO, rank: 1 },
  block: { cue: 'police-radio-block', via: RADIO, rank: 1, me: 'player-block', meSay: 0.5 },
  spiked: { sfx: 'tyre-burst', cue: 'police-radio-spiked', via: RADIO, rank: 1, me: 'player-spiked', meSay: 0.8 },
  air: { cue: 'police-radio-air', via: RADIO, rank: 1, me: 'player-air', meSay: 0.5 },
  'air-off': { cue: 'police-radio-air-off', via: RADIO },
  'rammed-block': { sfx: 'crash-heavy', cue: 'police-radio-rammed', via: RADIO, rank: 1, me: 'player-through', meSay: 0.8 },
  // Past five stars: Rhinos, stingers, the roads closed at seven and Task Force Ndlovu at eight.
  rhino: { sfx: 'airhorn', gain: 0.5, cue: 'police-radio-rhino', via: RADIO, rank: 1 },
  stinger: { cue: 'police-radio-stinger', via: RADIO, rank: 1 },
  closure: { sfx: 'riser', gain: 0.8, cue: 'police-radio-closure', via: RADIO, rank: 2, me: 'player-heat', meSay: 0.5 },
  military: { sfx: 'sting-military', cue: 'military-radio', via: RADIO, rank: 3, me: 'player-military', meSay: 1 },
  'military-air': { cue: 'military-air', via: RADIO, rank: 1, me: 'player-air', meSay: 0.5 },
  // The player drove into a unit.
  'rammed-unit': { me: 'player-rammed', meSay: 0.5, wait: 6 },
  busted: { sfx: 'sting-busted', cue: 'police-busted', rank: 4, me: 'player-busted', meSay: 0.9 },
  escaped: { sfx: 'sting-escape', cue: 'police-radio-lost', via: RADIO, rank: 3, me: 'player-escaped', meSay: 0.8 },
  offence: { sfx: ['horn-car', 'horn-taxi', 'horn-truck'], gain: 0.5, chance: 0.5, cue: 'traffic-angry', say: 0.3, wait: 5 },
  knocked: { sfx: 'body-thud', cue: 'ped-angry', rank: 1, wait: 0.4 },
  'near-miss': { sfx: 'whoosh', gain: 0.6, cue: 'ped-near', known: 'ped-fear', say: 0.6, wait: 4 }, // ped-near: the angry pool plus Sepedi knife threats
  // A car passed with a hand of air to spare (closecalls.js), and a gap threaded between two.
  'close-pass': { sfx: 'whoosh', gain: 0.75, wait: 0.3 },
  thread: { sfx: 'whoosh', gain: 1 },
  // The hustle meter (hustle.js news): the multiplier climbing, a combo banked, a combo wrecked or confiscated.
  'hustle-mult': { sfx: 'combo-up', gain: 0.7, wait: 0.15 },
  'hustle-bank': { sfx: 'kaching', gain: 0.85, wait: 0.3 },
  'hustle-wreck': { sfx: 'trombone', gain: 0.6, wait: 5 },
  // Arcade features: slow motion (slowmo.js), takedowns and their bounty (takedowns.js), ad boards (boards.js),
  // drift and speed zones (zones.js).
  'slowmo-on': { sfx: 'slowmo-in', gain: 0.8, wait: 0.2 },
  'slowmo-off': { sfx: 'slowmo-out', gain: 0.6, wait: 0.2 },
  takedown: { sfx: 'takedown', gain: 0.95, wait: 0.3 },
  // A speed camera fires (world.js cameraRules): the flash, never a voice.
  'camera-flash': { sfx: 'speedcam', gain: 0.7, wait: 1.5 },
  photo: { sfx: 'speedcam', gain: 0.45, wait: 0.3 }, // a clip filmed on the pavement (streetmoments.js, impulse.js)
  // Guns (gunplay.js): Sbu's shots, enemy fire (gun-far { distance }), a round that bulletproof glass or
  // armour turned away, and KSS control on the scanner when shots are fired.
  'gun-fire': { sfx: 'gunshot', gain: 0.9, wait: 0.05 },
  'gun-far': { sfx: 'gunshot-far', gain: 0.7, wait: 0.08 },
  'gun-incoming': { me: 'sbu-gun-incoming', meSay: 0.5, wait: 8 },
  'gun-held': { sfx: 'ricochet', gain: 0.8, wait: 0.1, me: 'sbu-gun-held', meSay: 0.3 },
  'gun-empty': { sfx: 'dry-fire', gain: 0.8, wait: 0.3, me: 'sbu-gun-empty', meSay: 0.6 },
  'gun-reload': { sfx: 'reload', gain: 0.8, wait: 0.5, me: 'sbu-gun-reload', meSay: 0.25 },
  'gun-flat': { sfx: 'tyre-burst', gain: 0.8, wait: 0.5, me: 'sbu-gun-flat', meSay: 0.6 },
  'gun-bailed': { me: 'sbu-gun-bailed', meSay: 0.7, wait: 4 },
  'gun-down': { sfx: 'crowd-scream', gain: 0.7, wait: 2 },
  'shots-fired': { cue: 'kss-shots', via: RADIO, rank: 2, wait: 20 },
  // 'crook-down': a criminal (crimes.js) stopped for good by Sbu. The air talks about it, and counts: see event().
  // Hold-ups (holdups.js): the crew or the guards beside the car, and the cash firm's control on the scanner.
  'holdup-taunt': { cue: 'holdup-crew-taunt', rank: 1, wait: 10 },
  'holdup-crew-giveup': { cue: 'holdup-crew-giveup', rank: 2 },
  'holdup-guard-giveup': { cue: 'holdup-guard-giveup', rank: 2 },
  'holdup-alarm': { sfx: 'riser', gain: 0.6, cue: 'holdup-radio-alarm', via: RADIO, rank: 2 },
  'holdup-grab': { me: 'sbu-holdup-grab', meSay: 0.8, wait: 10 },
  'holdup-done': { sfx: 'kaching', gain: 0.9, me: 'sbu-holdup-done', meSay: 0.9 },
  'holdup-lost': { me: 'sbu-holdup-lost', meSay: 0.8 },
  // Dancing (dance.js): the street crews and the dance-off MC.
  'dance-thanks': { cue: 'dance-crew-thanks', rank: 1, wait: 3 },
  'dance-challenge': { cue: 'dance-crew-challenge', rank: 2 },
  'dance-start': { sfx: 'airhorn', gain: 0.4, cue: 'dance-mc-start', rank: 2 },
  'dance-win': { sfx: 'kaching', gain: 0.7, cue: 'dance-mc-win', rank: 3, me: 'sbu-dance-win', meSay: 0.7 },
  'dance-lose': { sfx: 'trombone', gain: 0.4, cue: 'dance-mc-lose', rank: 3, me: 'sbu-dance-lose', meSay: 0.7 },
  bounty: { sfx: 'kaching', gain: 0.9, wait: 0.5 },
  board: { sfx: 'board', gain: 1, wait: 0.15 },
  'zone-start': { sfx: 'riser', gain: 0.5, wait: 2 },
  'zone-done': { sfx: 'cash', gain: 0.8, wait: 0.5 },
  'zone-fail': { sfx: 'body-thud', gain: 0.4, wait: 1 },
  'job-won': { sfx: 'cash' },
  'job-lost': {},
  boost: { sfx: 'boost', gain: 0.7, wait: 1.5 },
  horn: { sfx: 'horn-car', wait: 0.3 },
  greet: { cue: 'ped-greet', known: 'ped-respect', wait: 6 },
  // The same people, when a unit has pulled up beside the crawling car: "Not again."
  'ped-police': { cue: 'ped-police', wait: 30 },
  rank: { sfx: 'horn-taxi', gain: 0.5, cue: 'taxi-rank', wait: 10 },
  'race-ready': { cue: 'race-ready', rank: 1 },
  'race-go': { cue: 'race-go', rank: 2 },
  'race-start': { cue: 'rival-start', rank: 1 },
  'race-final': { cue: 'race-final', rank: 1, wait: 20 },
  'race-won': { cue: 'race-won', rank: 3 },
  'race-lost': { cue: 'race-lost', rank: 3 },
  'new-best': { cue: 'new-best', rank: 2 },
  'rival-ahead': { cue: 'rival-ahead', wait: 12 },
  'rival-beaten': { cue: 'rival-beaten', rank: 1 },
  'story-epilogue': { cue: 'story-epilogue', rank: 3 },
  'season-epilogue': { cue: 'season-epilogue', rank: 3 },
  'rep-up': { sfx: 'cash', gain: 0.6, cue: 'rep-up', rank: 2 },
  'rep-down': { cue: 'rep-down', rank: 1 },
  'market-bought': { sfx: 'cash', cue: 'market-bought', rank: 2 },
  'shop-bought': { sfx: 'cash' }, // over an ordinary counter: the till only
  'market-refused': { cue: 'market-refused', rank: 1 },
  'scanner-on': { sfx: 'radio-on' },
  'scanner-off': { sfx: 'radio-off' },
  repair: { cue: 'mechanic' },
  fuel: { cue: 'petrol' },
  shop: { cue: 'spaza' },
  marshal: { cue: 'marshal', wait: 8 },
  // The people at the robots (robots.js). 'robot-ask' { kind } and 'robot-grab' { held } are handled below.
  'robot-thanks': { cue: 'robot-thanks', rank: 1 },
  'robot-ignored': { cue: 'robot-ignored', say: 0.6 },
  'robot-grabbed': { sfx: 'glass', gain: 0.9 },
  'robot-grab-escaped': { sfx: 'skid', gain: 0.6, me: 'player-chase', meSay: 0.3 },
  // A minister's convoy (bluelights.js).
  'vip-coming': { cue: 'vip-hailer', via: HAILER, here: true, rank: 2, wait: 20, me: 'player-vip', meSay: 0.6 },
  // Ministers racing at night: no escort and no loudhailer, only the engines coming.
  'minister-race': { sfx: 'riser', gain: 0.6, wait: 20 },
  'vip-hoot': { sfx: 'airhorn', gain: 0.6, wait: 2 },
  'vip-obstructed': { cue: 'vip-obstructed', via: HAILER, here: true, rank: 2, wait: 10 },
  'vip-rammed': { sfx: 'crash-heavy', cue: 'vip-rammed', via: RADIO, rank: 2, me: 'player-vip-rammed', meSay: 0.9 },
  'vip-broken': { sfx: 'crash-heavy', cue: 'vip-broken', via: RADIO, rank: 3, wait: 10 },
  'vip-dossier': { sfx: 'kaching', gain: 0.9, me: 'player-vip-dossier', meSay: 1, wait: 5 },
  'vip-cabinet': { cue: 'vip-cabinet-radio', via: RADIO, rank: 2, wait: 25 },
  'vip-deputy': { cue: 'vip-deputy-hailer', via: HAILER, here: true, rank: 2, wait: 25 },
  'vip-state': { sfx: 'sting-military', cue: 'vip-state-radio', via: RADIO, rank: 3, wait: 30 },
  'street-duel': { sfx: 'kaching', gain: 0.7, me: 'street-duel', meSay: 0.9, wait: 15 },
  'vip-draft': { me: 'player-draft', meSay: 0.8 },
  // Load-shedding, e-tolls, SA pitstops, and potholes.
  'loadshed-dark': { sfx: 'riser', gain: 0.45, me: 'loadshed-dark', meSay: 1, wait: 40 },
  hail: { sfx: 'crash-light', gain: 0.09, wait: 0.1 }, // one stone among many (climatelife.js)
  'loadshed-on': { me: 'loadshed-on', meSay: 1, wait: 40 },
  'toll-dodged': { sfx: 'whoosh', gain: 0.7, me: 'toll-dodged', meSay: 0.85, wait: 12 },
  'toll-exempt': { me: 'toll-exempt', meSay: 0.7, wait: 20 },
  'pitstop-wash': { sfx: 'cash', gain: 0.5, cue: 'pitstop-wash', rank: 1, wait: 4 },
  'pitstop-kota': { sfx: 'cash', gain: 0.5, cue: 'pitstop-kota', rank: 1, wait: 4 },
  'pitstop-patch': { sfx: 'cash', gain: 0.5, cue: 'pitstop-patch', rank: 1, wait: 4 },
  pothole: { sfx: 'crash-light', gain: 0.45, me: 'sbu-pothole', meSay: 0.4, wait: 12 },
  // The convoy ran the player off the road: a bump, the escort's loudhailer, and Sbu's opinion of it.
  'vip-shoved': { sfx: 'crash-light', cue: 'vip-shove', via: HAILER, here: true, rank: 2, wait: 3, me: 'player-vip-shoved', meSay: 0.9 },
  // Speed traps and bribes (corruption.js): the officer is at the window, so no loudhailer once stopped.
  'trap-flagged': { sfx: 'whoop', cue: 'trap-flagged', via: HAILER, here: true, rank: 2 },
  'trap-stopped': { cue: 'trap-stopped', rank: 3 },
  'trap-paid': { sfx: 'cash', gain: 0.6, cue: 'trap-paid', rank: 2 },
  'trap-bribed': { sfx: 'cash', gain: 0.6, cue: 'bribe-taken', rank: 3, me: 'player-bribed', meSay: 0.6 },
  'trap-refused': { cue: 'bribe-refused', rank: 3, me: 'player-bribe-refused', meSay: 0.7 },
  'trap-evaded': { sfx: 'sting-chase', cue: 'police-stop', via: HAILER, here: true, rank: 2, me: 'player-chase', meSay: 0.6 },
  'bribe-accepted': { sfx: 'cash', gain: 0.6, cue: 'bribe-taken', rank: 4, me: 'player-bribed', meSay: 0.6 },
  'bribe-refused': { cue: 'bribe-refused', rank: 4, me: 'player-bribe-refused', meSay: 0.7 },
  'bribe-sting': { sfx: 'sting-busted', cue: 'bribe-sting', rank: 4, me: 'player-sting', meSay: 0.9 },
  dispatcher: { sfx: 'radio-on', cue: 'dispatcher', rank: 3 },
  clerk: { sfx: 'cash', gain: 0.5, cue: 'clerk', rank: 3 },
  // Hideouts (hideouts.js) and the docket (wanted.js).
  'hideout-near': { me: 'player-hideout-near', meSay: 0.4, wait: 60 },
  'hideout-in': { me: 'player-hideout', meSay: 0.8, wait: 20 },
  'hideout-burnt': { cue: 'police-radio-hideout', via: RADIO, rank: 2, me: 'player-hideout-burnt', meSay: 0.9 },
  'hideout-clear': { sfx: 'sting-escape', cue: 'police-radio-lost', via: RADIO, rank: 3, me: 'player-escaped', meSay: 0.8 },
  'wanted-up': { sfx: 'riser', gain: 0.6, cue: 'kss-wanted', via: RADIO, rank: 2, me: 'player-wanted', meSay: 0.6 },
  // A hijacking at a stop (hijack.js): Sbu's own reactions, nobody else's voice.
  'hijack-start': { sfx: 'heartbeat', gain: 0.8, me: 'player-hijack-start', meSay: 1, wait: 10 },
  'hijack-escaped': { sfx: 'sting-escape', gain: 0.7, me: 'player-hijack-escaped', meSay: 0.9 },
  'hijack-held': { sfx: 'crash-light', gain: 0.6, me: 'player-hijack-held', meSay: 0.9 },
  hijacked: { sfx: 'sting-busted', me: 'player-hijacked', meSay: 1 },
  // A drunk passer-by outside a tavern (streetTrade.js), heard when the car is near: detail.distance.
  drunk: { cue: 'drunk', wait: 8 },
  // Solid rubber tyres ride over a spike strip (model.js casing 2).
  'spikes-held': { cue: 'police-radio-spikes-held', via: RADIO, rank: 1, me: 'player-spikes-held', meSay: 0.9 },
}
// The voice a job opens with, by job id.
const JOB_CUES = {
  taxi: 'taxi-ride',
  parts: 'job-parts',
  cable: 'job-cable',
  van: 'job-van',
  dash: 'job-dash',
  inkabi: 'job-inkabi',
  wheel: 'job-wheel',
  witness: 'job-witness',
  boost: 'job-boost',
  plates: 'job-plates',
  rival: 'job-rival',
  border: 'job-border',
  tracker: 'job-tracker',
  drop: 'job-drop',
  mark: 'job-mark',
  guard: 'job-guard',
  silence: 'job-silence',
  boss: 'job-boss',
  sprint: 'job-sprint',
  'convoy-hit': 'job-convoy-hit',
  'cabinet-raid': 'job-cabinet-raid',
  'blue-decoy': 'job-blue-decoy',
  'hush-money': 'job-hush-money',
  'toll-dash': 'job-toll-dash',
  'blackout-run': 'job-blackout-run',
  'copper-convoy': 'job-copper-convoy',
  'spaza-drop': 'job-spaza-drop',
  'deputy-hit': 'job-deputy-hit',
  'senate-hit': 'job-senate-hit',
  'president-hit': 'job-president-hit',
}
// The marshal's call for a freeway race finished off the top step, by place; fourth and below are 'race-back'.
const PLACES = { 2: 'race-second', 3: 'race-third' }
// Events whose line depends on their detail: a campaign chapter's id, or the rival in a showdown.
const DETAILED = { 'story-intro': 'id', 'story-won': 'id', 'story-lost': 'id', 'foe-taunt': 'foe' }
// From this reputation level the street and the units know the car.
export const KNOWN = 3
// A protest crowd (unrest.js): its chants, its shouts at a car, and its screams when someone is knocked down.
// detail.distance says how far away it is; past REACH it is not heard. wait: seconds between lines.
const PROTEST = { 'protest-chant': { wait: 9, rank: 0 }, 'protest-yell': { wait: 2.5, rank: 1 }, 'protest-hit': { wait: 0.8, rank: 2, sfx: 'crowd-scream' } }
const REACH = 140
// Siren by kind of unit: `far` while it is some way off, `near` once it is within `switch` metres and closing.
// The siren loops are dense (about -6 dB RMS), hence the low levels. horn: a blast as it bears down on the car. rumble: the engine of an armoured vehicle. whoop: a private
// security bakkie, which has no siren, only a short whoop now and then.
export const SIRENS = {
  patrol: { far: 'siren-wail', near: 'siren-yelp', switch: 90, level: 0.12 },
  kestrel: { far: 'siren-hilo', near: 'siren-phaser', switch: 70, level: 0.12 },
  tactical: { far: 'siren-yelp', near: 'siren-yelp', switch: 0, level: 0.13, horn: 'airhorn' },
  rhino: { far: 'siren-rhino', near: 'siren-rhino', switch: 0, level: 0.15, horn: 'airhorn', rumble: 'armour' },
  military: { far: 'siren-military', near: 'siren-military', switch: 0, level: 0.14, rumble: 'armour' },
  recovery: { whoop: true, level: 0.25 },
  response: { whoop: true, level: 0.25 },
  // A minister's convoy (bluelights.js): the escorts' phaser at a distance, a yelp close, and the air horn.
  vip: { far: 'siren-phaser', near: 'siren-yelp', switch: 120, level: 0.12, horn: 'airhorn' },
}
// The criminals finished within CROOKS seconds are one case; control calls it in CALLED seconds after the last.
const CROOKS = 45, CALLED = 2.5
const DRAMA = [70, 130] // seconds between the station's own quarrels, overheard from a unit that is near, or on a scanner
const HEARD = 420 // metres at which a siren fades out

const label = (line, via) =>
  via === RADIO ? 'Scanner  ·  ' + ((line.speaker.startsWith('security') || line.speaker.startsWith('Kluis')) ? 'private security' : line.speaker.startsWith('army') ? 'Task Force Ndlovu' : /^(Constable|Sergeant|Captain) /.test(line.speaker) ? line.speaker : 'KSS')
    : line.speaker === 'police' ? 'KSS' : line.speaker === 'soldier' ? 'Task Force Ndlovu' : line.speaker.replace(/ \d+$/, '')

export function createSoundstage({
  audio = null,
  sound = () => true,
  base = '/assets/',
  rating,
  host,
  manifest,
  scanner,
  rep: standing = 0,
  chaseMusic = false,
  musicEnabled = () => true,
  random = Math.random,
  now = () => performance.now() / 1000,
  fetcher = (url) => fetch(url),
} = {}) {
  let lines = [], sounds = new Map(), chaseTracks = [], gone = false, loaded = false
  const buffers = new Map(), loading = new Map(), loops = new Map(), lastEvent = new Map(), recent = [], recentByCue = new Map(), earlyQueue = []
  let chaseCallPending = false
  // The rating: the one passed in or set on the stage, else the player's setting as it is now, so a change
  // made anywhere (the pause menu, the garage) reaches every stage.
  let level = rating ?? readSetting() ?? 'mild', pinned = !!rating
  const rated = () => (pinned ? level : readSetting() ?? level)
  let prevHeat = 0, chatter = 9, greetIn = 14, idleIn = 20, prevFleeing = 0, live = false
  // What the last frame said about the units: is one near, how far, whose it is, and is the scanner on.
  let near = false, distance = undefined, firm = null, rep = +standing || 0
  let drive = null // the campaign chapter of the open-world drive under way
  // The scanner is a black-market buy (reputation.js): off unless the host says the player owns one and
  // has it switched on. Without one, no radio traffic is heard at all, only units close enough to hear.
  let tuned = !!scanner
  let talkingUntil = 0, talkingRank = -1, talkSource = null, squelch = 0, subtitleTimer = 0, subtitle = null
  // The line being said ({ line, via, level, buffer, at, scene }), and the one hush() is holding (plus offset).
  let talk = null, held = null, hushed = false
  let chaseEl = null, chasing = false, chaseVolume = 0
  // What Sbu wants to say, once nobody else is talking: { cue, from, until }.
  let mine = null
  // Sirens: one voice per kind and loop, the nearest unit's kind, and when each whoop or horn may sound again.
  const sirens = new Map(), sirenNext = new Map()
  let nearestKind = null

  function readSetting() {
    try { return RATINGS.find((r) => r === globalThis.localStorage?.getItem('kassie-voice-rating')) } catch { return undefined }
  }

  // ---- the mix: effects, voices and the tension bed each have a level, under one master -------
  let master = null, bus = null
  if (audio) {
    const gain = (value, to) => { const g = audio.createGain(); g.gain.value = value; g.connect(to); return g }
    master = gain(0, audio.destination)
    bus = { sfx: gain(0.9, master), voice: gain(1, master), bed: gain(1, master) }
    bus.tone = audio.createBiquadFilter()
    bus.tone.type = 'lowpass'
    bus.tone.frequency.value = 400
    bus.tone.connect(bus.bed)
  }
  const ramp = (param, value, time = 0.12) => param.setTargetAtTime(value, audio.currentTime, time)

  function load(key, file) {
    if (!audio || gone) return Promise.resolve(null)
    if (!loading.has(key))
      loading.set(key, Promise.resolve()
        .then(() => fetcher(base + file))
        .then((r) => {
          if (r.ok) return r.arrayBuffer()
          const err = new Error(file + ' ' + r.status)
          err.permanent = r.status === 404 || r.status === 410
          return Promise.reject(err)
        })
        .then((data) => audio.decodeAudioData(data))
        .then((buffer) => { buffers.set(key, buffer); return buffer })
        .catch((err) => {
          // Only cache permanent misses (404/410); transient network or suspended-context errors can retry.
          if (!err?.permanent) loading.delete(key)
          return null
        }))
    return loading.get(key)
  }

  function play(name, level = 1, rate = 1, pan = 0) {
    const buffer = buffers.get(name)
    if (!buffer || !audio || !sound() || gone) return null
    const src = audio.createBufferSource(), g = audio.createGain()
    src.buffer = buffer
    src.playbackRate.value = rate
    g.gain.value = level
    src.connect(g)
    const panned = pan && audio.createStereoPanner ? audio.createStereoPanner() : null
    if (panned) {
      panned.pan.value = clamp(pan, -0.85, 0.85)
      g.connect(panned)
      panned.connect(bus.sfx)
    } else {
      g.connect(bus.sfx)
    }
    src.onended = () => { src.disconnect?.(); g.disconnect?.(); panned?.disconnect?.() }
    src.start()
    return src
  }

  // A looping layer that stays silent until frame() raises it. Created once its buffer has decoded.
  function loop(name, into) {
    if (loops.has(name)) return loops.get(name)
    const buffer = buffers.get(name)
    if (!buffer || !audio) return null
    const src = audio.createBufferSource(), g = audio.createGain()
    src.buffer = buffer
    src.loop = true
    g.gain.value = 0
    src.connect(g)
    g.connect(into)
    src.start()
    const layer = { src, g }
    loops.set(name, layer)
    return layer
  }
  // Every layer is made once, when its buffer has decoded, and stays silent until frame() wants it.
  function layer(name, into, level, rate) {
    const l = loop(name, into)
    if (!l) return
    ramp(l.g.gain, level, 0.25)
    if (rate) ramp(l.src.playbackRate, rate, 0.4)
  }

  // ---- subtitles ---------------------------------------------------------------------------------
  function caption(line, via, seconds) {
    const doc = globalThis.document
    const parent = host ?? doc?.querySelector?.('#roam-world') ?? doc?.querySelector?.('main') ?? doc?.body
    if (!doc || !parent) return
    if (!subtitle) {
      subtitle = doc.createElement('div')
      subtitle.id = 'stage-line'
      subtitle.setAttribute('aria-live', 'polite')
      // Bottom centre: above the key hints, below the toast, clear of the dials on the right.
      subtitle.style.cssText = 'position:absolute;left:50%;bottom:3.6rem;transform:translateX(-50%);max-width:38rem;width:max-content;' +
        'padding:.45rem .9rem;background:#0b1625d9;color:#fff;text-align:center;font-size:1.02rem;line-height:1.35;pointer-events:none;z-index:5'
    }
    if (subtitle.parentNode !== parent) parent.append(subtitle)
    subtitle.textContent = ''
    const who = doc.createElement('small'), said = doc.createElement('strong'), meaning = doc.createElement('div')
    who.textContent = label(line, via) + '  ·  ' + line.language
    who.style.cssText = 'display:block;opacity:.7;font-size:.78em;letter-spacing:.06em;text-transform:uppercase'
    said.textContent = line.text
    said.style.cssText = 'display:block;font-weight:600'
    meaning.textContent = line.english
    meaning.style.cssText = 'opacity:.85;font-size:.9em;font-style:italic'
    subtitle.append(who, said)
    if (line.english) subtitle.append(meaning)
    subtitle.hidden = false
    clearTimeout(subtitleTimer)
    subtitleTimer = setTimeout(() => { if (subtitle) subtitle.hidden = true }, seconds * 1000)
    subtitleTimer.unref?.()
  }

  // ---- voices -------------------------------------------------------------------------------------
  function voiceChain(via, level = 1) {
    if (via !== RADIO && via !== HAILER) {
      const g = audio.createGain()
      g.gain.value = level
      g.connect(bus.voice)
      return { input: g, nodes: [g] }
    }
    const hp = audio.createBiquadFilter(), lp = audio.createBiquadFilter(), bite = audio.createWaveShaper(), out = audio.createGain()
    hp.type = 'highpass'
    hp.frequency.value = via === RADIO ? 480 : 620
    lp.type = 'lowpass'
    lp.frequency.value = via === RADIO ? 2700 : 3900
    const curve = new Float32Array(257), drive = via === RADIO ? 3 : 5
    for (let i = 0; i < 257; i++) curve[i] = Math.tanh(((i - 128) / 128) * drive) / Math.tanh(drive)
    bite.curve = curve
    out.gain.value = (via === RADIO ? 0.8 : 0.9) * level
    hp.connect(lp)
    lp.connect(bite)
    bite.connect(out)
    out.connect(bus.voice)
    return { input: hp, nodes: [hp, lp, bite, out] }
  }

  // Say a line of this cue. `id` asks for one particular line, whatever the rating (the sound test uses it).
  // `close` marks someone speaking at the scene (a loudhailer, an officer at the window): heard only
  // while a unit is near. Radio traffic is heard only through the scanner.
  // open: radio traffic heard without a scanner. A line with a next is a conversation: frame() says the answer.
  let follow = null
  function speak(cue, { via, rank = 0, id, close = via === HAILER, at, open = false } = {}) {
    if (gone || hushed) return null
    if (!id && ((via === RADIO && !tuned && !open) || (close && !near))) return null
    const t = now()
    if (t < talkingUntil && rank <= talkingRank) return null // nobody talks over an equal
    const cueRecent = recentByCue.get(cue) ?? []
    const avoid = cueRecent.length ? cueRecent : recent
    const line = id ? lines.find((l) => l.id === id) : pickLine(lines, cue, rated(), avoid, random)
    if (!line) return null
    recent.push(line.id)
    if (recent.length > 6) recent.shift()
    const cr = recentByCue.get(cue) ?? []
    cr.push(line.id)
    if (cr.length > 2) cr.shift()
    recentByCue.set(cue, cr)
    // Cut the line that was being said. Its own radio-off squelch must not fire over this one,
    // so the source being stopped and the queued squelch are both cleared first.
    silence()
    clearTimeout(squelch)
    squelch = 0
    const guess = 1.5 + line.text.length * 0.065
    const answer = follow = line.next ? { id: line.next, via, rank, at: t + guess + 0.2 } : null
    talkingUntil = t + guess
    talkingRank = rank
    caption(line, via, guess + 1.2)
    if (!audio || !sound()) return line
    if (via === RADIO) play('radio-on', 0.6)
    if (!line.audio) {
      // No recording yet: the subtitle carries the line, and the radio still keys off.
      if (via === RADIO) squelch = setTimeout(() => { if (!gone) play('radio-off', 0.5) }, 900)
      squelch.unref?.()
      return line
    }
    load('voice:' + line.id, line.file).then((buffer) => {
      if (!buffer || gone || hushed || !sound() || recent.at(-1) !== line.id) return
      // A loudhailer carries about 200 m; nearer is louder.
      const level = Number.isFinite(at) ? clamp(1.1 - at / 120, 0.12, 1) : close && Number.isFinite(distance) ? clamp(1.15 - distance / 200, 0.2, 1) : 1
      utter({ line, via, level, buffer }, 0, via === RADIO ? 0.16 : 0)
      talkingUntil = now() + buffer.duration + 0.3
      if (answer) answer.at = talkingUntil + 0.05
      caption(line, via, buffer.duration + 1.4)
    }).catch(() => {}) // an audio context closed mid-load: the caption is skipped, never an error in the game
    return line
  }

  // Start a line's clip on the voice bus, `offset` seconds in (a line held by hush() goes on where it stopped).
  let talkNodes = []
  function utter(what, offset = 0, delay = 0) {
    const src = audio.createBufferSource()
    src.buffer = what.buffer
    const chain = voiceChain(what.via, what.level)
    src.connect(chain.input)
    src.start(audio.currentTime + delay, offset)
    talkSource = src
    talkNodes = chain.nodes
    talk = { ...what, at: audio.currentTime + delay - offset }
    src.onended = () => {
      src.disconnect?.()
      for (const n of chain.nodes) n.disconnect?.()
      if (talkSource === src) { talkSource = null; talkNodes = [] }
      if (what.via === RADIO && !gone) play('radio-off', 0.5)
    }
  }
  // Stop the line being said without its radio-off squelch.
  function silence() {
    const cut = talkSource, nodes = talkNodes
    talkSource = null
    talkNodes = []
    talk = null
    try { cut?.stop?.() } catch {}
    if (cut) { cut.onended = null; cut.disconnect?.() }
    for (const n of nodes) n.disconnect?.()
  }

  // The host's pause menu. See the header.
  function hush(on) {
    on = !!on
    if (gone || on === hushed) return
    hushed = on
    if (on) {
      if (talk && talkSource && audio) {
        const offset = max(0, audio.currentTime - talk.at)
        if (offset < talk.buffer.duration - 0.25) held = { ...talk, offset }
      }
      silence()
      clearTimeout(squelch)
      squelch = 0
      chaseEl?.pause?.()
      if (subtitle) subtitle.style.visibility = 'hidden'
      if (master) ramp(master.gain, 0, 0.02)
      return
    }
    if (subtitle) subtitle.style.visibility = ''
    if (master) ramp(master.gain, live ? 1 : 0, 0.06)
    if (chasing && chaseEl?.paused) chaseEl.play?.()?.catch?.(() => {})
    const h = held
    held = null
    if (!h || !audio || !sound()) return
    utter(h, h.offset)
    const left = h.buffer.duration - h.offset
    talkingUntil = now() + left + 0.3
    if (!h.scene) caption(h.line, h.via, left + 1.4)
  }

  // A cut-scene line (story.js hands cutscene.js onLine here): the clip with this id, straight to the
  // voice bus, with no caption, since the scene shows its own subtitles. Returns the clip's length in
  // seconds (soundstage.json `seconds`) so the scene can hold the line that long, or undefined when the
  // line has no recording. scene(null) stops it: the scene ended or was skipped.
  function scene(id, { rank = 9 } = {}) {
    const stop = () => { silence(); held = null }
    if (gone || !id) { stop(); talkingUntil = 0; return undefined }
    if (hushed) return undefined
    let line = lines.find((l) => l.id === id)
    if (line && !allowed(line, rated())) {
      const clean = lines.find((l) => l.id === id + '-clean')
      line = clean && allowed(clean, rated()) ? clean : null
    }
    if (!line?.audio) return undefined
    // Below a cut scene's rank a line waits its turn: nobody talks over an equal or a more important line.
    if (rank < 9 && now() < talkingUntil && rank <= talkingRank) return undefined
    stop()
    recent.push(line.id)
    if (recent.length > 6) recent.shift()
    const seconds = Number.isFinite(line.seconds) && line.seconds > 0 ? line.seconds : undefined
    talkingUntil = now() + (seconds ?? 3)
    talkingRank = rank // 9: nothing in the world talks over a scene
    follow = null
    if (audio && sound()) load('voice:' + line.id, line.file).then((buffer) => {
      if (!buffer || gone || hushed || !sound() || recent.at(-1) !== line.id) return
      utter({ line, via: SELF, level: 1, buffer, scene: true })
    }).catch(() => {})
    return seconds
  }

  // Banter on the pavement (streetmoments.js bar scenes): a recorded line by id, quieter with distance, with no
  // subtitle, because it hangs over the speaker's head. laughter goes over whoever is talking. Returns its seconds, or
  // 0 when somebody is talking already, or undefined when it cannot be said: not recorded, or too rude for the rating.
  function pavement(id, { distance: d = 0, over = false } = {}) {
    if (gone || hushed || !audio || !sound()) return undefined
    const line = lines.find((l) => l.id === id)
    if (!line?.audio || !allowed(line, rated())) return undefined
    if (!over && now() < talkingUntil) return 0
    const level = clamp(1.1 - d / 50, 0.08, 1)
    if (!over) { talkingUntil = now() + line.seconds; talkingRank = -1 } // anybody else may cut in
    load('voice:' + id, line.file).then((buffer) => {
      if (!buffer || gone || hushed || !sound()) return
      const src = audio.createBufferSource(), g = audio.createGain()
      src.buffer = buffer
      g.gain.value = level
      src.connect(g); g.connect(bus.voice)
      src.onended = () => { src.disconnect?.(); g.disconnect?.() }
      src.start()
    }).catch(() => {})
    return line.seconds
  }

  // Somebody on the pavement answering back (reactions.js, crimes.js): one of the short clips in assets/talk, at
  // the pitch of whoever says it. Only the last few are kept decoded; the story's own voices go first.
  const street_ = new Map()
  function street(file, { distance: d = 0, rate = 1, pan = 0 } = {}) {
    if (gone || hushed || !audio || !sound() || (now() < talkingUntil && talkingRank >= 2)) return
    const level = clamp(1.05 - d / 48, 0, 1)
    if (level < 0.05) return
    const key = 'talk/' + file
    let got = street_.get(key)
    street_.delete(key)
    if (!got) got = Promise.resolve().then(() => fetcher(base + key)).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(key)))).then((b) => audio.decodeAudioData(b)).catch(() => null)
    street_.set(key, got)
    if (street_.size > 24) street_.delete(street_.keys().next().value)
    got.then((buffer) => {
      if (!buffer || gone || hushed || !sound()) return
      const src = audio.createBufferSource(), g = audio.createGain(), side = audio.createStereoPanner?.()
      src.buffer = buffer
      src.playbackRate.value = rate
      g.gain.value = 0.9 * level
      src.connect(g)
      if (side) { side.pan.value = clamp(pan, -0.8, 0.8); g.connect(side); side.connect(bus.voice) } else g.connect(bus.voice)
      src.onended = () => { src.disconnect?.(); g.disconnect?.(); side?.disconnect?.() }
      src.start()
    })
  }

  // A line on the police radio that is not in soundstage.json (openmic.js): spoken, with its caption, by a file in
  // assets/talk. False when somebody else is talking: the host tries again.
  function broadcast({ who, text, file }) {
    if (gone || hushed || now() < talkingUntil) return false
    const line = { id: 'mic', speaker: who, language: 'open channel', text, english: '' }, guess = 1.2 + text.length * 0.06
    talkingUntil = now() + guess + 0.3; talkingRank = 1
    if (!audio || !sound() || !file) { caption(line, RADIO, guess + 1); return true }
    fetcher(base + 'talk/' + file).then((r) => (r.ok ? r.arrayBuffer() : Promise.reject(new Error(file)))).then((b) => audio.decodeAudioData(b)).then((buffer) => {
      if (gone || hushed || !sound()) return
      silence()
      talkingUntil = now() + buffer.duration + 0.4
      caption(line, RADIO, buffer.duration + 1.2)
      play('radio-on', 0.35)
      utter({ line, via: RADIO, level: 1, buffer }, 0, 0.12)
    }).catch(() => { if (!gone) caption(line, RADIO, guess + 1) })
    return true
  }

  // ---- events -------------------------------------------------------------------------------------
  function event(name, detail = {}) {
    if (gone || hushed) return
    if (!loaded && audio && sound() && (name === 'job-start' || name === 'story-intro' || name === 'foe-taunt' || name === 'race-ready' || name === 'race-go' || name === 'race-start')) {
      if (earlyQueue.length < 4) earlyQueue.push([name, detail])
      return
    }
    const t = now()
    if (name === 'crook-down') {
      crooks = crooks.filter((c) => t - c < CROOKS)
      crooks.push(t)
      return
    }
    if (name === 'crash' || name === 'pothole') {
      const s = name === 'crash' ? +detail.strength || 0 : 2.5 + 8 * (+detail.depth || 0)
      if (s < 2 || t - (lastEvent.get('crash') ?? -9) < 0.12) return
      lastEvent.set('crash', t)
      play(s > 7 ? 'crash-heavy' : 'crash-light', clamp(0.25 + s * 0.07, 0.25, 1), 0.94 + random() * 0.12)
      if (s > 9) play('glass', 0.5, 0.9 + random() * 0.2)
      if (s > 9 && name === 'crash' && t - (lastEvent.get('my-crash') ?? -1e9) > 8 && random() < 0.35) {
        lastEvent.set('my-crash', t)
        say('player-crash')
      }
      return
    }
    // A star gained once the chase is on: KSS control calls it (seven and eight have their own events).
    if (name === 'star') {
      const n = floor(+detail.level || 0)
      if (n >= 2 && n <= 6) speak('kss-star-' + n, { via: RADIO, rank: 1 })
      if (n >= 5 && n <= 6 && random() < 0.4) say('player-heat')
      return
    }
    if (Object.hasOwn(PROTEST, name)) {
      const p = PROTEST[name], at = Number.isFinite(+detail.distance) && detail.distance !== null ? +detail.distance : 30
      if (at > REACH || t - (lastEvent.get(name) ?? -1e9) < p.wait) return
      lastEvent.set(name, t)
      if (p.sfx) play(p.sfx, clamp(1.1 - at / 120, 0.15, 1), 0.95 + random() * 0.1)
      speak(name, { via: CROWD, rank: p.rank, at })
      return
    }
    // Someone at the window: the line depends on who it is. A smash-and-grab: glass that holds, or doesn't.
    if (name === 'robot-ask') {
      const kind = ['asker', 'washer', 'vendor'].includes(detail.kind) ? detail.kind : 'asker'
      if (t - (lastEvent.get(name) ?? -1e9) < 4) return
      lastEvent.set(name, t)
      speak('robot-ask-' + kind, { rank: 2 })
      return
    }
    if (name === 'robot-grab') {
      play(detail.held ? 'crash-light' : 'glass', detail.held ? 0.7 : 1)
      say(detail.held ? 'grab-held' : 'grab-lost')
      return
    }
    // A part giving way (carDamage.js): glass for a window, a burst for a wheel, a bang for the engine.
    if (name === 'part-damaged' || name === 'part-broken') {
      const part = String(detail.part ?? '')
      if (t - (lastEvent.get('part') ?? -9) < 0.5) return
      lastEvent.set('part', t)
      if (part.startsWith('window-')) play('glass', 0.8)
      else if (part.startsWith('wheel-')) play(name === 'part-broken' ? 'tyre-burst' : 'body-thud', 0.7)
      else if (part === 'engine') play(name === 'part-broken' ? 'crash-heavy' : 'body-thud', 0.6, 0.7)
      else play('body-thud', 0.5)
      if (name === 'part-broken' && random() < 0.6) say('player-crash')
      return
    }
    if (name === 'drunk' && Number.isFinite(+detail.distance) && detail.distance !== null && +detail.distance > 45) return
    if (name === 'job-start') {
      // Only the saga mission id names a chapter: a board job's id never does.
      drive = chapterOf(detail.mission)
      if (drive) speak('story-intro-' + drive, { rank: 3 })
      else if (JOB_CUES[detail.id]) speak(JOB_CUES[detail.id])
      return
    }
    if ((name === 'job-won' || name === 'job-lost') && drive) {
      speak((name === 'job-won' ? 'story-won-' : 'story-lost-') + drive, { rank: 3 })
      drive = null
      // On to the job's own sound below.
    }
    // A freeway race has a field of up to six (world.js sends { place }). Second and third are a podium, and
    // further back the marshal sends you home. A win, or a race-lost with no place (an arcade sprint is two
    // cars, so lost is second), takes the plain line below. The pay sting comes with the job-won that follows.
    if (name === 'race-lost' && detail.place != null && +detail.place > 1) {
      speak(PLACES[floor(+detail.place)] ?? 'race-back', { rank: 3 })
      return
    }
    if (Object.hasOwn(DETAILED, name)) {
      const part = String(detail[DETAILED[name]] ?? '').toLowerCase()
      if (/^[a-z0-9-]+$/.test(part)) speak(name + '-' + part, { rank: 3 })
      return
    }
    const e = Object.hasOwn(EVENTS, name) ? EVENTS[name] : null
    if (!e) return
    if (e.wait && t - (lastEvent.get(name) ?? -1e9) < e.wait) return
    lastEvent.set(name, t)
    if (e.sfx && (e.chance === undefined || random() < e.chance)) {
      const which = Array.isArray(e.sfx) ? e.sfx[min(e.sfx.length - 1, floor(random() * e.sfx.length))] : e.sfx
      // Something that says how far away it is (a shot from a car down the road) is quieter further off.
      const far = Number.isFinite(+detail?.distance) && detail.distance !== null ? clamp(1.15 - +detail.distance / 90, 0.2, 1) : 1
      let rate = 1, pan = 0
      if (name === 'close-pass') {
        pan = detail?.side === 'right' ? 0.65 : detail?.side === 'left' ? -0.65 : 0
        rate = clamp(1 + min(max(1, +detail?.streak || 1) - 1, 6) * 0.06, 1, 1.38)
      } else if (name === 'thread') {
        rate = clamp(1.06 + min(max(1, +detail?.streak || 1) - 1, 6) * 0.06, 1.06, 1.44)
      } else if (name === 'hustle-mult') {
        rate = clamp(0.95 + min(max(1, +detail?.mult || 1) - 1, 7) * 0.055, 0.95, 1.35)
      }
      play(which, (e.gain ?? 1) * far, rate, pan)
    }
    if (e.cue && (e.say === undefined || random() < e.say)) {
      // A known car gets its own greeting, from the street and from the units, about half the time.
      const cue = e.known && rep >= KNOWN && random() < 0.55 ? e.known : e.cue
      const close = !e.here && (e.via === HAILER || name === 'busted')
      const spoken = speak(cue, { via: e.via, rank: e.rank ?? 0, close })
      // If a chase opens before any unit is close enough to hail, retry once one closes in.
      if (name === 'chase-start' && close && !near && !spoken) chaseCallPending = true
      else if (name === 'chase-start' && spoken) chaseCallPending = false
    }
    if (e.me && random() < (e.meSay ?? 1)) say(e.me)
  }
  // The police radio's gossip: the answers of a conversation, the criminals Sbu has finished, and the quarrels.
  let crooks = [], called = 0, dramaIn = 40
  function gossip(dt, heat) {
    const t = now()
    if (follow && t >= follow.at) {
      const f = follow
      follow = null
      if (t < f.at + 4) { talkingUntil = min(talkingUntil, t); speak(null, f) }
      return
    }
    const last = crooks.at(-1)
    if (last > called && t - last > CALLED) {
      // Control waits for a gap on the air, but not for ever: old news is no news.
      if (speak('crook-down-' + min(3, crooks.filter((c) => last - c < CROOKS).length), { via: RADIO, rank: 2, open: true }) || t - last > 15) called = last
      return
    }
    if (heat > 0 || !live || !(tuned || (near && distance < 60)) || (dramaIn -= dt) > 0) return
    if (t < talkingUntil + 2) return
    dramaIn = DRAMA[0] + random() * (DRAMA[1] - DRAMA[0])
    speak('police-drama', { via: RADIO, open: true })
  }
  // Sbu's own line waits until whoever is talking has finished, and is dropped if that takes too long.
  function say(cue) {
    const t = now()
    mine = { cue, from: t + 0.4, until: t + 6 }
  }
  function sayMine() {
    if (!mine) return
    const t = now()
    if (t > mine.until) mine = null
    else if (t >= mine.from && t >= talkingUntil) {
      const { cue } = mine
      mine = null
      speak(cue, { via: SELF, rank: 2 })
    }
  }

  // ---- sirens ------------------------------------------------------------------------------------------
  // One looping voice per kind and siren, made once its buffer has decoded: gain, a low-pass that closes
  // with distance, and a stereo pan where the context has one.
  function sirenVoice(key, name) {
    if (sirens.has(key)) return sirens.get(key)
    const buffer = buffers.get(name)
    if (!buffer || !audio) return null
    const src = audio.createBufferSource(), g = audio.createGain(), tone = audio.createBiquadFilter()
    const pan = audio.createStereoPanner?.() ?? null
    src.buffer = buffer
    src.loop = true
    g.gain.value = 0
    tone.type = 'lowpass'
    tone.frequency.value = 2000
    src.connect(g)
    g.connect(tone)
    if (pan) { tone.connect(pan); pan.connect(bus.sfx) } else tone.connect(bus.sfx)
    src.start()
    const v = { src, g, tone, pan }
    sirens.set(key, v)
    return v
  }
  function sirenFrame(units, dt) {
    const nearest = {}
    nearestKind = null
    let best = Infinity
    for (const u of units) {
      const d = +u?.distance
      if (!(d >= 0)) continue
      if (d < best) { best = d; nearestKind = u.kind }
      if (Object.hasOwn(SIRENS, u.kind) && !(nearest[u.kind]?.distance <= d)) nearest[u.kind] = u
    }
    const t = now()
    for (const kind in SIRENS) {
      const spec = SIRENS[kind], u = nearest[kind]
      const d = u ? +u.distance : Infinity, closing = clamp(+u?.closing || 0, -60, 60), fall = clamp(1 - d / HEARD, 0, 1)
      if (spec.whoop) {
        if (live && d < 120 && t >= (sirenNext.get(kind) ?? 0)) {
          play('whoop', spec.level * (0.4 + 0.6 * fall))
          sirenNext.set(kind, t + 6 + random() * 5)
        }
        continue
      }
      const loud = live && u ? spec.level * fall ** 1.5 : 0
      const close = u && d < spec.switch && closing > -2 ? 1 : 0
      const side = clamp(+u?.side || 0, -1, 1) * 0.8
      for (const [name, share] of spec.far === spec.near ? [[spec.far, 1]] : [[spec.far, 1 - close], [spec.near, close]]) {
        // A voice is made the first time a unit of its kind turns up, and kept for the next one.
        const v = u ? sirenVoice(kind + ':' + name, name) : sirens.get(kind + ':' + name)
        if (!v) continue
        ramp(v.g.gain, loud * share, 0.2)
        if (!u) continue
        ramp(v.tone.frequency, 700 + 11000 * fall * fall, 0.2)
        ramp(v.src.playbackRate, clamp(1 + closing / 340, 0.92, 1.08), 0.15)
        if (v.pan) ramp(v.pan.pan, side, 0.1)
      }
      if (spec.rumble) {
        const v = u ? sirenVoice(kind + ':rumble', spec.rumble) : sirens.get(kind + ':rumble')
        if (v) {
          ramp(v.g.gain, live && d < 160 ? 0.35 * (1 - d / 160) : 0, 0.3)
          if (u && v.pan) ramp(v.pan.pan, side, 0.1)
        }
      }
      if (spec.horn && live && d < 45 && closing > 4 && t >= (sirenNext.get(kind) ?? 0)) {
        play(spec.horn, 0.6)
        sirenNext.set(kind, t + 5 + random() * 4)
      }
    }
  }

  // ---- every frame ---------------------------------------------------------------------------------
  function frame(s = {}) {
    if (gone || hushed) return // a paused world: hush(false) brings it back
    const dt = clamp(+s.dt || 0, 0, 0.1), heat = max(0, +s.heat || 0), speed = Math.abs(+s.speed || 0)
    live = s.on !== false && !!sound()
    near = !!s.near
    distance = s.distance === undefined ? undefined : +s.distance
    firm = s.firm === 'recovery' || s.firm === 'response' ? s.firm : null
    if (s.rep !== undefined) rep = +s.rep || 0
    if (s.scanner !== undefined && !!s.scanner !== tuned) { tuned = !!s.scanner; event(tuned ? 'scanner-on' : 'scanner-off') }
    if (heat > 0 && prevHeat <= 0) event('chase-start')
    prevHeat = heat
    gossip(dt, heat)

    if (heat > 0) {
      if (chaseCallPending && near) {
        if (heat >= 8 || nearestKind === 'military') chaseCallPending = false
        else {
          const hail = rep >= KNOWN && random() < 0.55 ? 'police-known' : 'police-stop'
          if (speak(hail, { via: HAILER, rank: EVENTS['chase-start'].rank, close: true })) chaseCallPending = false
        }
      }
      // A unit that is close keeps shouting through its loudhailer. Everything said over the air reaches
      // only a scanner: where they are looking while they cannot see the car, what they call once they can.
      chatter -= dt
      if (chatter <= 0) {
        chatter = (tuned ? 8 : 12) + random() * (tuned ? 6 : 9)
        const who = nearestKind === 'recovery' || nearestKind === 'response' ? 'security-stop-' + nearestKind
          : nearestKind === 'military' ? 'military-stop' : firm && !nearestKind ? 'security-stop-' + firm : 'police-chase'
        if (near && random() < (tuned ? 0.35 : 1)) speak(who, { via: HAILER })
        else if (tuned) {
          const r = random()
          speak(heat >= 8 && r > 0.6 ? 'military-radio' : firm && r < 0.3 ? 'security-radio' : rep >= KNOWN && r > 0.8 ? 'scanner-known' : s.seen ? 'scanner-pursuit' : 'scanner-search', { via: RADIO })
        }
      }
    } else {
      chaseCallPending = false
      chatter = 9
      // With the scanner on and nobody after you, the channel carries the shift's ordinary traffic.
      if (tuned && live) {
        idleIn -= dt
        if (idleIn <= 0) { idleIn = 35 + random() * 25; speak('scanner-idle', { via: RADIO }) }
      }
      // Optional: `people` (pedestrians about) lets the street greet a car that is crawling past.
      if (s.people > 0 && speed < 3) {
        greetIn -= dt
        if (greetIn <= 0) { greetIn = 22 + random() * 20; event(near && distance < 40 ? 'ped-police' : random() < 0.2 ? 'rank' : 'greet') }
      }
    }
    // Optional: `fleeing` (pedestrians jumping clear) turns a near miss into a shout.
    const fleeing = +s.fleeing || 0
    if (fleeing > prevFleeing && speed > 6) event('near-miss')
    prevFleeing = fleeing
    sayMine()

    if (audio) {
      ramp(master.gain, live ? 1 : 0, 0.06)
      const h = clamp(heat / 5, 0, 1), slip = s.slip !== undefined ? clamp(+s.slip || 0, 0, 1) : clamp((Math.abs(+s.skid || 0) - 3) / 8, 0, 1)
      layer('skid', bus.sfx, speed > 4 ? slip * 0.4 : 0, 0.85 + slip * 0.35)
      const rub = clamp(+s.scrape || 0, 0, 1), leak = clamp(+s.leak || 0, 0, 1)
      if (rub > 0 || loops.has('scrape')) layer('scrape', bus.sfx, rub * 0.55, 0.8 + 0.4 * clamp(speed / 30, 0, 1))
      if (leak > 0 || loops.has('hiss')) layer('hiss', bus.sfx, leak * 0.3)
      // The bed: a drone that opens up with the heat, a heartbeat once it is serious, rotors under the air unit.
      layer('tension-drone', bus.tone, heat > 0 ? 0.16 + 0.34 * h : s.near && s.seen ? 0.07 : 0)
      ramp(bus.tone.frequency, 320 + 2600 * h * h, 0.5)
      layer('heartbeat', bus.bed, heat >= 3 || (heat > 0 && s.near && speed < 6) ? 0.3 + 0.3 * h : 0, 1 + 0.16 * min(heat, 5))
      // At eight stars the army's drums under the bed, and its helicopter instead of the KSS one.
      layer('military-drums', bus.bed, heat >= 8 ? 0.3 : 0)
      layer('heli', bus.bed, s.air && heat < 8 ? 0.22 : 0)
      layer('military-rotor', bus.bed, s.air && heat >= 8 ? 0.3 : 0)
      layer('radio-bed', bus.bed, tuned && heat > 0 ? 0.05 : 0)
      const crowd = s.crowd === undefined || s.crowd === null ? Infinity : +s.crowd
      layer('crowd-chant', bus.sfx, crowd < 160 ? 0.55 * (1 - crowd / 160) ** 2 : 0)
      if (Array.isArray(s.units)) sirenFrame(s.units, dt)
      else if (sirens.size) for (const v of sirens.values()) ramp(v.g.gain, 0, 0.2)
    }

    // Optional chase track. The host mutes its own music while `chasing` is true.
    if (chaseMusic && chaseTracks.length && typeof globalThis.Audio === 'function') {
      const want = live && heat >= 1 && !!musicEnabled()
      if (want && !chaseEl) {
        chaseEl = new globalThis.Audio(base + chaseTracks[min(chaseTracks.length - 1, floor(random() * chaseTracks.length))])
        chaseEl.loop = true
        chaseEl.volume = 0
      }
      if (chaseEl) {
        chaseVolume = clamp(chaseVolume + (want ? dt / 0.8 : -dt / 1.5), 0, 1)
        chaseEl.volume = 0.5 * chaseVolume
        if (want && chaseEl.paused) chaseEl.play().catch(() => {})
        if (!want && chaseVolume === 0) { chaseEl.pause(); chaseEl = null }
        chasing = chaseVolume > 0
      }
    }
  }

  // ---- loading -------------------------------------------------------------------------------------
  const ready = Promise.resolve(manifest ?? Promise.resolve().then(() => fetcher(base + 'soundstage.json')).then((r) => (r.ok ? r.json() : null)).catch(() => null))
    .then((m) => {
      if (!m || gone) return false
      lines = (m.lines ?? []).filter((l) => typeof l.id === 'string' && Array.isArray(l.cues) && typeof l.text === 'string' && RATINGS.includes(l.rating))
      sounds = new Map((m.sfx ?? []).filter((x) => /^[\w-]+\.ogg$/.test(x.file)).map((x) => [x.name, x]))
      chaseTracks = (m.chase ?? []).filter((f) => /^[\w-]+\.ogg$/.test(f))
      if (!rating && !readSetting() && RATINGS.includes(m.rating)) level = m.rating
      return Promise.all([...sounds.values()].map((x) => load(x.name, x.file))).then(() => {
        loaded = true
        while (earlyQueue.length && !gone && !hushed) {
          const [n, d] = earlyQueue.shift()
          event(n, d)
        }
        return true
      })
    })

  return {
    ready,
    frame,
    event,
    speak,
    scene,
    pavement,
    street,
    broadcast,
    hush,
    play,
    get lines() { return lines },
    get sounds() { return [...sounds.keys()] },
    get chasing() { return chasing },
    get scanner() { return tuned },
    set scanner(value) {
      const next = !!value
      if (next !== tuned) {
        tuned = next
        if (loaded && !gone && !hushed) event(next ? 'scanner-on' : 'scanner-off')
      }
    },
    get rep() { return rep },
    get busy() { return hushed ? (held ? held.buffer.duration - held.offset : 0) : max(0, talkingUntil - now()) },
    get hushed() { return hushed },
    set rep(value) { rep = +value || 0 },
    get rating() { return rated() },
    set rating(value) { if (RATINGS.includes(value)) { level = value; pinned = true } },
    dispose() {
      gone = true
      held = null
      talk = null
      clearTimeout(subtitleTimer)
      clearTimeout(squelch)
      subtitle?.remove?.()
      subtitle = null
      try { talkSource?.stop?.() } catch {}
      talkSource = null
      for (const { src, g } of [...loops.values(), ...sirens.values()]) { try { src.stop() } catch {} src.disconnect?.(); g.disconnect?.() }
      loops.clear()
      sirens.clear()
      mine = null
      chaseEl?.pause?.()
      chaseEl = null
      chasing = false
      if (bus) for (const node of [bus.sfx, bus.voice, bus.tone, bus.bed, master]) node.disconnect?.()
    },
  }
}
