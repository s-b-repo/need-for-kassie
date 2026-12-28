import { activeStorage } from './accounts.js'

// What Sbu carries: a few things in his pockets and whatever fits in the boot of the car he drives.
// Things to use on the road (dagga, mushrooms, a kota, tape, a nitrous bottle, cloned plates, a burner,
// a stinger), and cargo that crews pay to have moved (network runs). A KSS search at a bust, a
// roadblock or a speed trap may find what is carried; what it finds decides the fine, the docket and
// whether it goes to court.
//
// Game choices, not advice or law: the amounts, prices, fines and effects are numbers that make the
// game play, and the effects are written as what they do to the driving. Dagga is the one item with
// a personal amount (South Africa allows private use); over it, or anything else found, is a charge.
// Every product, front and person is invented.
//
//   import { createInventory, ITEMS, EFFECTS, LAWS, bootOf } from './inventory.js'
//   const inv = createInventory(localStorage)       // or no storage: kept in memory
//   inv.list()                    [{ id, n, item }] what is carried, in catalogue order
//   inv.count(id), inv.has(id, n = 1)
//   inv.space(vehicle)            { pocket, boot, used, usedBoot, free } in units (vehicle: model.js index)
//   inv.fits(id, n, vehicle)      true if n more of id fit
//   inv.add(id, n, vehicle)       -> number added (as many as fit; cargo only in the boot)
//   inv.remove(id, n)             -> number removed
//   inv.buy(id, n, wallet, { vehicle, price })   -> { ok, cost, reason }   wallet: { cash, spend(n, label) }
//   inv.sell(id, n, wallet, { price })           -> { ok, paid, reason }  wallet.earn(n, label)
//   inv.use(id, ctx)              -> { ok, text, effect?, event? }
//       drink: grams of alcohol, later + hours: an effect that starts that many game hours from now (the
//       host's blood model keeps both, venues.js createBlood)
//   inv.start(effectId)           -> { ok, text, effect?, level? } an effect with no item spent (a
//                                 venue's pre-roll or a late edible, venues.js), stacked as use()
//                                 stacks it. Only effects this inventory times: not 'drunk'.
//       ctx: { hidden, boost, broken, chase, wheel, parked, tracked, blue }
//       event (the host does it): 'repair' fix the worst broken part, 'boost' fill the tank, 'plates'
//       the car is new to KSS for half an hour (cleanplates.js), 'spikes' a stinger laid behind the car,
//       'slowmo-fill' a quarter of the slow-motion meter, 'wheel' a bent or flat wheel replaced,
//       'unlock' the parked car alongside is opened, 'jam' ten seconds without a KSS radio, and a recovery
//       firm loses the car for 60 s, 'dossier' what to do with a minister's papers (handylife.js),
//       'bluelight' traffic pulls over for 45 s (kss.js), 'jerry' ten litres into the tank (forecourt.js).
//       keep: using it does not use it up. closes: the panel shuts, because something else has his attention.
//       ctx.wheel: a wheel is bent or flat; parked: a parked car is alongside; tracked: somebody is after
//       him by radio or by a tracker; blue: Sbu drives for the KSS (blueside.js joined).
//   inv.frame(dt)                 -> news [{ type: 'effect-end', effect }]; effects run down
//   inv.effects()                 [{ id, level, left, age, seconds, effect }] what is in effect now
//                                 (trip.js feel() turns them into what the host does each frame)
//   inv.search({ random, thorough, blue }) -> { found, charges, fine, points, court, seized, text }
//       thorough 1 at a bust, about 0.35 at a roadblock or trap. Seized items are taken out.
//       blue: Sbu drives for the KSS, so KSS-issue things (`issued: 'blue'`) are no charge.
//   inv.cargo()                   the cargo carried: [{ id, n, item }]
//   inv.onchange                  called after every change
//
// Units: a pocket holds 6, a boot what bootOf(vehicle) says. Pocket items go in pockets first.
export const POCKET = 6
// Boot space by model.js vehicle: taxi, hatch, coupé, bakkie, rally hatch, the four KSS cars, saloon,
// hot hatch, muscle saloon, supercar.
// 13..16 are the won cars: a two-door's boot, a limousine's, a time-attack car's (the wing's
// mounts take most of it) and an armoured double cab's covered bed, shorter than the Veld's.
// 17..20: box-shape spinner, VIP armoured SUV, slammed double-cab, electric hyper-GT. 21: sports hatch.
export const BOOT = [24, 10, 6, 30, 8, 20, 10, 6, 28, 14, 9, 12, 3, 6, 16, 2, 26, 10, 28, 22, 4, 11]
export const bootOf = (vehicle) => BOOT[vehicle] ?? 10
// Most of any one item: four bankies of dagga is the personal amount (PERSONAL).
export const PERSONAL = 4

// kind: 'drug' | 'food' | 'tool' | 'cargo'. size in units; pocket: fits in a pocket. buy and sell in
// rand (cargo is not bought: a crew hands it over, and pays for it delivered). law: what a search
// makes of it. hide: how hard it is to find (0 in plain sight .. 1 never). use: an effect or event.
export const ITEMS = {
  dagga: { name: 'Bankie of dagga', short: 'Dagga', kind: 'drug', size: 1, pocket: true, buy: 120, sell: 80, stack: 12, law: 'dagga', hide: 0.3, use: { effect: 'mellow' },
    about: 'Takes the edge off. Heat cools faster, but the steering goes slow and soft.' },
  shrooms: { name: 'Tub of magic mushrooms', short: 'Mushrooms', kind: 'drug', size: 1, pocket: true, buy: 300, sell: 200, stack: 6, law: 'possession', hide: 0.3, use: { effect: 'trip' },
    about: 'The city starts to breathe. Stunts pay more; the road will not keep still.' },
  kota: { name: 'Kota', short: 'Kota', kind: 'food', size: 1, pocket: true, buy: 45, stack: 4, use: { sober: 0.3 },
    about: 'A quarter loaf with everything in it. Brings you back down to earth.' },
  cooldrink: { name: 'Cold cooldrink', short: 'Cooldrink', kind: 'food', size: 1, pocket: true, buy: 25, stack: 6, use: { event: 'slowmo-fill' },
    about: 'Ice cold. A quarter of the slow-motion meter.' },
  // Drunk at the wheel (nightlife.js adds the grams of alcohol to the blood, or starts the effect later).
  umqombothi: { name: 'Carton of umqombothi', short: 'Umqombothi', kind: 'food', size: 1, pocket: true, buy: 30, stack: 6, use: { drink: 26 },
    about: 'Sorghum beer, thick and sour, shake before opening. Drinking and driving is a crime.' },
  muffin: { name: 'Muffin with something extra', short: 'Muffin', kind: 'drug', size: 1, pocket: true, buy: 90, stack: 4, law: 'dagga', hide: 0.6, use: { later: 'mellow', hours: 0.15 },
    about: 'Tastes like bran. Nothing happens. Nothing happens. Then it happens.' },
  bunny: { name: 'Bunny chow', short: 'Bunny', kind: 'food', size: 1, pocket: true, buy: 70, stack: 3, use: { sober: 0.15 },
    about: 'Half a loaf filled with curry. The strongest cure there is for a colourful evening.' },
  gemmer: { name: 'Bottle of home-made gemmer', short: 'Gemmer', kind: 'food', size: 1, pocket: true, buy: 30, stack: 4, use: { event: 'gemmer' },
    about: 'Ginger beer with raisins, from somebody’s ouma. A fifth of the boost tank.' },
  // Sealed and carried, not drunk at the wheel: no use, and no law against having it. stops.js's
  // thirsty officer asks has('quart') and takes one ({ take: 'quart' }).
  quart: { name: 'Quart of lager (cold)', short: 'Quart', kind: 'food', size: 1, pocket: true, buy: 35, stack: 6,
    about: 'A cold quart from the bottle store, still sealed. Somebody will want it.' },
  tape: { name: 'Duct tape and cable ties', short: 'Tape', kind: 'tool', size: 1, pocket: true, buy: 350, stack: 3, use: { event: 'repair', needs: 'broken' },
    about: 'Holds the worst broken part together until the next garage.' },
  nitro: { name: 'Nitrous bottle', short: 'Nitrous', kind: 'tool', size: 2, buy: 900, stack: 2, use: { event: 'boost', needs: 'boost' },
    about: 'Fills the boost tank.' },
  plates: { name: 'Cloned plates', short: 'Plates', kind: 'tool', size: 1, buy: 1500, sell: 600, stack: 2, law: 'false-plates', hide: 0.2, use: { event: 'plates', needs: 'hidden' },
    about: 'Swap them out of sight and KSS is looking for a different car. For half an hour no patrol, camera or gantry knows it; two offences, or a unit on your bumper, and it is over.' },
  burner: { name: 'Burner phone', short: 'Burner', kind: 'tool', size: 1, pocket: true, buy: 400, stack: 3, use: { effect: 'lookout' },
    about: 'A lookout on the line for thirty seconds: every unit near you on the map.' },
  spikes: { name: 'Stinger strip', short: 'Stinger', kind: 'tool', size: 3, buy: 2500, sell: 900, stack: 2, law: 'police-gear', hide: 0, use: { event: 'spikes', needs: 'chase' },
    about: 'Thrown out behind the car. Whatever follows over it has flat tyres.' },
  vetkoek: { name: 'Vetkoek and mince', short: 'Vetkoek', kind: 'food', size: 1, pocket: true, buy: 15, stack: 6, use: { sober: 0.6 },
    about: 'Hot from the stall. Takes a little of the edge off whatever you took.' },
  hoodie: { name: 'Hoodie and cap', short: 'Hoodie', kind: 'tool', size: 1, pocket: true, buy: 250, sell: 60, stack: 2, use: { effect: 'disguise', needs: 'hidden' },
    about: 'Changed out of sight, the driver the units are looking for is somebody else for two minutes.' },
  spare: { name: 'Spare wheel', short: 'Spare', kind: 'tool', size: 3, buy: 600, sell: 200, stack: 1, use: { event: 'wheel', needs: 'wheel' },
    about: 'Swaps a bent or flat wheel. Slow, so do it where nobody is chasing you.' },
  jerry: { name: 'Jerry can of petrol', short: 'Jerry can', kind: 'tool', size: 2, buy: 250, stack: 2, use: { event: 'jerry', keep: true, closes: true, says: '' },
    about: 'Ten litres in the boot, for the day the gauge was right. Bought at a pump, not here.' },
  slimjim: { name: 'Slim jim and a screwdriver', short: 'Slim jim', kind: 'tool', size: 1, pocket: true, buy: 450, sell: 150, stack: 2, law: 'break-in-tools', hide: 0.35, use: { event: 'unlock', needs: 'parked', keep: true, closes: true, says: '' },
    about: 'Stop beside a parked car with nobody in it: six seconds, and what is on the seat is yours. One in four has an alarm, and that costs you the tool. Mind who is looking.' },
  jammer: { name: 'Signal jammer', short: 'Jammer', kind: 'tool', size: 1, buy: 1800, sell: 700, stack: 2, law: 'jammer', hide: 0.25, use: { event: 'jam', needs: 'tracked', says: '' },
    about: 'Ten seconds in which the KSS radio is dead: nobody new comes, nobody closes a road. A recovery firm loses a taken car for a minute.' },
  bluelight: { name: 'KSS dash light', short: 'Blue light', kind: 'tool', size: 1, stack: 1, issued: 'blue', law: 'police-gear', hide: 0.2, use: { event: 'bluelight', needs: 'blue', keep: true },
    about: 'Issued to KSS drivers. Traffic pulls over for 45 seconds. Anyone else caught with one is in trouble.' },
  // From the people at the robots (robots.js), for the price of a window wash and a bit.
  oranges: { name: 'Bag of oranges', short: 'Oranges', kind: 'food', size: 1, pocket: true, buy: 50, stack: 3, use: { sober: 0.4 },
    about: 'Bought at a robot. Sticky steering wheel, clear head.' },
  peanuts: { name: 'Hot peanuts in a twist of paper', short: 'Peanuts', kind: 'food', size: 1, pocket: true, buy: 50, stack: 3, use: { event: 'gemmer' },
    about: 'Bought at a robot. Salt, heat and a fifth of the boost tank. Nobody knows why.' },
  // Off a motorcade that broke down (bluelights.js). What each one is worth is with handy.js createDossiers.
  dossier: { name: 'A minister’s dossier', short: 'Dossier', kind: 'tool', size: 1, pocket: true, buy: 12500, stack: 3, law: 'state-papers', hide: 0.55, use: { event: 'dossier', keep: true, closes: true, says: '' },
    about: 'Sealed, stamped and not yours. The papers buy it, a network pays more, and one phone call about it makes a docket thinner.' },
  // The gun (gunplay.js keeps its rounds and magazine; these are what a search finds). Sold on the black
  // market (reputation.js 'pistol', a box of rounds at gunplay BOX_PRICE). Firing it goes on the docket
  // (wanted.js); carrying it unlicensed is a charge of its own.
  pistol: { name: 'Pistol, serial filed off', short: 'Pistol', kind: 'tool', size: 1, pocket: true, buy: 6500, stack: 1, law: 'firearm', hide: 0.3, use: { event: 'draw' },
    about: 'An invented make with no serial. Ready from the car. Unlicensed, and a search will say so.' },
  rounds: { name: 'Box of rounds', short: 'Rounds', kind: 'tool', size: 1, pocket: true, buy: 450, stack: 3, law: 'ammunition', hide: 0.35,
    about: 'Thirty rounds for the pistol. As much trouble in a search as the gun.' },
  // Cargo: crews' goods on a run. Delivered, the crew pays; found, it is a charge.
  bale: { name: 'Bale of dagga', short: 'Bale', kind: 'cargo', size: 4, value: 6000, stack: 6, law: 'dealing', hide: 0 },
  crate: { name: 'Crate of mushrooms', short: 'Crate', kind: 'cargo', size: 3, value: 7500, stack: 6, law: 'dealing', hide: 0 },
  brick: { name: 'Brick of cocaine', short: 'Bricks', kind: 'cargo', size: 1, value: 4000, stack: 24, law: 'dealing', hide: 0.1,
    about: 'Taped tight, stamped with a mark nobody will explain.' },
  sweetbox: { name: 'Box of sweets (something under the sweets)', short: 'Sweets box', kind: 'cargo', size: 2, value: 5500, stack: 8, law: 'dealing', hide: 0.55,
    about: 'Lollipops on top, the rest underneath. A quick look finds sweets.' },
  smokes: { name: 'Untaxed cigarettes', short: 'Smokes', kind: 'cargo', size: 4, value: 4500, stack: 6, law: 'smuggling', hide: 0 },
  cable: { name: 'Stripped copper cable', short: 'Copper', kind: 'cargo', size: 6, value: 3800, stack: 4, law: 'cable-theft', hide: 0 },
  parcel: { name: 'Sealed parcel', short: 'Parcel', kind: 'cargo', size: 2, value: 5000, stack: 6, law: 'unknown-parcel', hide: 0.1,
    about: 'Taped shut. You were told not to ask.' },
  phones: { name: 'Bag of phones', short: 'Phones', kind: 'cargo', size: 2, value: 6500, stack: 6, law: 'stolen-goods', hide: 0.3,
    about: 'Forty phones with no boxes and no chargers. Ghost Plates knows a man.' },
  cats: { name: 'Catalytic converters', short: 'Cats', kind: 'cargo', size: 3, value: 7000, stack: 6, law: 'stolen-goods', hide: 0,
    about: 'Cut off parked cars across the south. The yard pays by the kilogram.' },
  cash: { name: 'Bag of cash', short: 'Cash bag', kind: 'cargo', size: 1, value: 10000, stack: 4, law: 'unexplained-cash', hide: 0.5,
    about: 'The Ledger counts it before you leave and after you arrive. The numbers had better match.' },
}
export const ORDER = Object.keys(ITEMS)

// Timed effects. seconds at level 1; another dose while one runs raises the level (to 3) and adds time
// (to twice the seconds). steer: the steering's response; wobble: a slow drift in the steering, 0..1;
// cool: how much faster heat falls out of sight; hustle: the combo's multiplier gain; radar: units on
// the map. Each step of level makes steer and wobble worse; cool and hustle do not grow with it.
export const EFFECTS = {
  mellow: { name: 'Mellow', seconds: 90, steer: 0.85, wobble: 0, cool: 1.5, hustle: 1, look: 'haze', drug: true },
  trip: { name: 'Tripping', seconds: 75, steer: 0.93, wobble: 0.5, cool: 1, hustle: 1.5, look: 'trip', drug: true },
  lookout: { name: 'Lookout on the line', seconds: 30, steer: 1, wobble: 0, cool: 1, hustle: 1, radar: true, stack: false },
  // seen: how readily a unit recognises the car's driver (the host scales its spotting by it).
  disguise: { name: 'Somebody else', seconds: 120, steer: 1, wobble: 0, cool: 1.3, hustle: 1, seen: 0.6, stack: false },
  // Drink. Not kept by this inventory's timers: venues.js drunkEffect(blood) gives the entry (level 1..3
  // from blood alcohol) and the host adds it to the list trip.js reads. Not a drug, so sobering food
  // does nothing to it; only time does. lag: seconds the steering trails the hands, per level.
  drunk: { name: 'Drunk', seconds: 0, steer: 0.9, wobble: 0.6, cool: 1, hustle: 1, lag: 0.07, look: 'drunk', drug: false },
}

// What a search makes of what it finds.
// (The LAWS below the original eight: break-in tools, jammer, stolen goods and unexplained cash.) points go on the docket (wanted.js events of the same id);
// court: the charge goes before a magistrate rather than being settled with a fine on the spot.
export const LAWS = {
  dagga: { label: 'Dagga: a personal amount', fine: 0, points: 0, warn: true },
  possession: { label: 'Possession of mushrooms', fine: 1500, points: 12, seize: true },
  dealing: { label: 'Dealing in drugs', fine: 8000, points: 60, seize: true, court: true },
  smuggling: { label: 'Untaxed goods', fine: 5000, points: 30, seize: true },
  'cable-theft': { label: 'Copper cable theft', fine: 6000, points: 50, seize: true, court: true },
  'false-plates': { label: 'False number plates', fine: 3000, points: 20, seize: true },
  'police-gear': { label: 'Possession of police equipment', fine: 4000, points: 25, seize: true },
  'unknown-parcel': { label: 'A parcel nobody will explain', fine: 2500, points: 15, seize: true },
  'break-in-tools': { label: 'Housebreaking implements', fine: 2000, points: 15, seize: true },
  jammer: { label: 'A signal jammer', fine: 5000, points: 25, seize: true },
  'stolen-goods': { label: 'Possession of stolen goods', fine: 6000, points: 40, seize: true, court: true },
  'unexplained-cash': { label: 'Cash nobody can explain', fine: 0, points: 20, seize: true },
  'state-papers': { label: 'Papers that belong to a minister', fine: 5000, points: 30, seize: true },
  // Firearms Control Act 60 of 2000: s3 (a firearm without a licence), s90 (ammunition without one).
  firearm: { label: 'Unlicensed firearm', fine: 15000, points: 90, seize: true, court: true },
  ammunition: { label: 'Unlicensed ammunition', fine: 3000, points: 20, seize: true },
}
// Points that send the whole lot to court even when no one charge does.
export const COURT_POINTS = 60

const key = 'need-for-kassie:inventory:1'
function memory() {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }
}
const whole = (n) => (Number.isFinite(+n) ? Math.max(0, Math.floor(+n)) : 0)

export function createInventory(storage = memory()) {
  const items = new Map() // id -> count
  const active = new Map() // effect id -> { level, left }
  // Start an effect, or deepen one already running: a level up (to 3) and more time (to twice its length).
  function begin(e) {
    const fx = EFFECTS[e], a = active.get(e)
    if (a && fx.stack !== false) {
      a.level = Math.min(3, a.level + 1)
      a.left = Math.min(fx.seconds * 2, a.left + fx.seconds * 0.6)
    } else active.set(e, { level: 1, left: fx.seconds, age: 0 })
    return { ok: true, effect: e, text: fx.name, level: active.get(e).level }
  }
  try {
    const s = JSON.parse(storage?.getItem(key) ?? 'null')
    // Own keys only: a save naming 'constructor' or '__proto__' must not count as an item.
    for (const [id, n] of Object.entries(s?.items ?? {})) if (Object.hasOwn(ITEMS, id)) items.set(id, Math.min(whole(n), ITEMS[id].stack))
  } catch {}
  function save() {
    try {
      storage?.setItem(key, JSON.stringify({ v: 1, items: Object.fromEntries([...items].filter(([, n]) => n > 0)) }))
    } catch {}
    inv.onchange?.()
  }
  const count = (id) => items.get(id) ?? 0
  function space(vehicle) {
    let pocketUsed = 0, usedBoot = 0
    for (const [id, n] of items) {
      const it = ITEMS[id], size = it.size * n
      if (it.pocket) pocketUsed += size
      else usedBoot += size
    }
    const boot = bootOf(vehicle)
    // Pocket things overflow into the boot.
    const spill = Math.max(0, pocketUsed - POCKET)
    usedBoot += spill
    return { pocket: POCKET, boot, used: pocketUsed + usedBoot - spill, usedBoot, free: Math.max(0, POCKET - Math.min(pocketUsed, POCKET)) + Math.max(0, boot - usedBoot) }
  }
  function fits(id, n = 1, vehicle) {
    const it = Object.hasOwn(ITEMS, id) ? ITEMS[id] : null
    if (!it || !(n >= 1) || count(id) + n > it.stack) return false
    const s = space(vehicle), need = it.size * n
    if (it.pocket) return need <= s.free
    return need <= s.boot - s.usedBoot
  }
  function add(id, n = 1, vehicle) {
    let k = 0
    while (k < whole(n) && fits(id, 1, vehicle)) {
      items.set(id, count(id) + 1)
      k++
    }
    if (k) save()
    return k
  }
  function remove(id, n = 1) {
    const k = Math.min(count(id), whole(n))
    if (!k) return 0
    items.set(id, count(id) - k)
    if (!items.get(id)) items.delete(id)
    save()
    return k
  }
  const inv = {
    onchange: null,
    list: () => ORDER.filter((id) => count(id) > 0).map((id) => ({ id, n: count(id), item: ITEMS[id] })),
    cargo: () => inv.list().filter((e) => e.item.kind === 'cargo'),
    count,
    has: (id, n = 1) => count(id) >= n,
    space,
    fits,
    add,
    remove,
    buy(id, n = 1, wallet, { vehicle, price } = {}) {
      const it = ITEMS[id]
      if (!it || !it.buy) return { ok: false, cost: 0, reason: 'Not for sale' }
      n = whole(n)
      if (!fits(id, n, vehicle)) return { ok: false, cost: 0, reason: count(id) + n > it.stack ? 'You have enough of those' : 'No room for it' }
      const cost = Math.round((price ?? it.buy) * n)
      if (!wallet || wallet.cash < cost || !wallet.spend(cost, it.name)) return { ok: false, cost, reason: 'Not enough cash' }
      add(id, n, vehicle)
      return { ok: true, cost }
    },
    sell(id, n = 1, wallet, { price } = {}) {
      const it = ITEMS[id]
      const each = price ?? it?.sell ?? it?.value
      if (!it || !each) return { ok: false, paid: 0, reason: 'Nobody here buys that' }
      const k = remove(id, n)
      if (!k) return { ok: false, paid: 0, reason: 'You have none' }
      const paid = Math.round(each * k)
      wallet?.earn?.(paid, it.name)
      return { ok: true, paid }
    },
    use(id, ctx = {}) {
      const it = ITEMS[id], u = it?.use
      if (!u) return { ok: false, text: it ? 'That is not for using' : 'Nothing like that' }
      if (!count(id)) return { ok: false, text: 'You have none' }
      if (u.needs === 'hidden' && !ctx.hidden) return { ok: false, text: 'Not while they can see you' }
      if (u.needs === 'boost' && !(ctx.boost < 0.98)) return { ok: false, text: 'The tank is full' }
      if (u.needs === 'broken' && !(ctx.broken > 0)) return { ok: false, text: 'Nothing is broken' }
      if (u.needs === 'chase' && !(ctx.chase > 0)) return { ok: false, text: 'Nobody behind you to stop' }
      if (u.needs === 'wheel' && !ctx.wheel) return { ok: false, text: 'All four wheels are fine' }
      if (u.needs === 'parked' && !ctx.parked) return { ok: false, text: 'No parked car alongside' }
      if (u.needs === 'tracked' && !ctx.tracked) return { ok: false, text: 'Nobody is following a signal' }
      if (u.needs === 'blue' && !ctx.blue) return { ok: false, text: 'Only KSS drivers may use it' }
      if (!u.keep) remove(id, 1)
      if (u.sober) {
        let any = false
        for (const [e, a] of active) if (EFFECTS[e].drug) { a.left *= u.sober; any = true }
        return { ok: true, text: any ? 'Back down to earth' : 'Lekker', sober: true }
      }
      if (u.drink) return { ok: true, drink: u.drink, text: it.short + ', down the hatch' }
      if (u.later) return { ok: true, later: u.later, hours: u.hours, text: it.short + ' eaten. You feel nothing yet' }
      if (u.effect) return begin(u.effect)
      return { ok: true, event: u.event, text: u.says ?? it.short }
    },
    // Something eaten at a stall: what he took wears off that much sooner (use.sober without an item).
    settle(share) { for (const [e, a] of active) if (EFFECTS[e].drug) a.left *= share },
    start(effectId) {
      if (!Object.hasOwn(EFFECTS, effectId) || !(EFFECTS[effectId].seconds > 0)) return { ok: false, text: 'No such effect' }
      return begin(effectId)
    },
    frame(dt) {
      const news = []
      for (const [id, a] of active) {
        a.left -= dt
        a.age += dt
        if (a.left <= 0) {
          active.delete(id)
          news.push({ type: 'effect-end', effect: id })
        }
      }
      return news
    },
    effects: () => [...active].map(([id, a]) => ({ id, level: a.level, left: a.left, age: a.age, seconds: EFFECTS[id].seconds, effect: EFFECTS[id] })),
    clearEffects() {
      active.clear()
    },
    // A KSS search. Each kind of thing carried is found or missed on its own roll.
    search({ random = Math.random, thorough = 1, blue = false } = {}) {
      const found = [], charges = [], seized = []
      for (const { id, n, item } of inv.list()) {
        if (!item.law || (blue && item.issued === 'blue')) continue
        if (random() >= thorough * (1 - (item.hide ?? 0))) continue
        found.push({ id, n })
      }
      // Dagga: a personal amount is a warning; over it, it is dealing.
      const dagga = found.find((f) => f.id === 'dagga')
      const lawOf = (f) => (f.id === 'dagga' && f.n > PERSONAL ? 'dealing' : ITEMS[f.id].law)
      const seen = new Set()
      for (const f of found) {
        const law = lawOf(f), l = LAWS[law]
        if (l.seize) seized.push(f)
        if (seen.has(law)) continue
        seen.add(law)
        charges.push({ law, label: l.label, fine: l.fine, points: l.points, court: !!l.court, warn: !!l.warn })
      }
      for (const f of seized) remove(f.id, f.n)
      const fine = charges.reduce((s, c) => s + c.fine, 0), points = charges.reduce((s, c) => s + c.points, 0)
      const court = charges.some((c) => c.court) || points >= COURT_POINTS
      const text = !found.length ? 'Searched: nothing found' : charges.every((c) => c.warn) ? 'Searched: a personal amount, a warning' : `Found: ${charges.filter((c) => !c.warn).map((c) => c.label).join(', ')}`
      return { found, charges, fine, points, court, seized, text, personal: !!dagga && dagga.n <= PERSONAL }
    },
    reset() {
      items.clear()
      active.clear()
      save()
    },
  }
  return inv
}

// The player's own inventory belongs to the active local profile (accounts.js); switching reloads.
let local
try {
  local = activeStorage(globalThis.localStorage ?? undefined)
} catch {
  local = undefined
}
// The player's own, kept in the browser.
export const inventory = createInventory(local ?? memory())
