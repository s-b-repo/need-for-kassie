// Where the night out and the street meet the open world. Walk into taverns, pubs, clubs and cannabis
// lounges (venues.js, venueUI.js); buy at spaza shops, bottle stores and markets; tip the dance crews at
// the taxi ranks and take them on (dance.js, danceUI.js); get flagged down by a KSS officer (stops.js);
// and carry things and feel them (inventory.js, inventoryUI.js, trip.js, with venues.js blood alcohol).
// world.js creates one, calls frame() every frame and key() from its keydown handler, passes the steering
// through steer(), and applies `feel` to the screen and the camera.
//
//   const night = createNightlife({ root, storage, shops, venues, ranks, wallet, fine, filed, say, cue, voice,
//                                   hold, later, lose, seize, use, adult, random })
//     shops, venues  public/map/shops.json and venues.json (either may be null)
//     ranks          [[x, z]] mapped taxi ranks
//     wallet         career.js wallet: cash, spend(n, label), earn(n, label)
//     fine(n, label) a KSS fine (world.js fine)      filed(name, detail)  the docket (world.js filed)
//     say(text, s)   the HUD line   cue(name, detail)  soundstage event   voice(id)  a voice line by id
//     hold(on)       pause the world while a panel has Sbu (a venue, a shop, a stop, a dance-off)
//     later(minutes) the clock moves on (time spent inside)
//     lose(id)       reputation.js lose: a seized pistol can be bought again;  seize()  gunwork's gun.seize
//     use(event)     an item's event for the host: 'repair' | 'boost' | 'plates' | 'spikes' | 'slowmo-fill' |
//                    'wheel' | 'unlock' | 'jam' | 'bluelight' | 'draw' (inventory.js use())
//     took(effect, level)  something was smoked, eaten or drunk (visions.js): 'mellow' | 'trip' | 'drunk'
//     sells(kind, id, again)  rows for what the shop takes over the counter (tradeLife.js)
//     adult()        true to open strip clubs and massage parlours. Off until the player says so.
//   night.frame(dt, ctx)  ctx { car: { x, z, h, speed }, hour, day, date, heat, vehicle, busy, hidden, boost, broken, wheel,
//                         parked, tracked, blue, hint(id) }. hint: a line about an item as things stand. busy: a race, a story drive, a bust or a job: no stops, no walking
//                         in. boost: the tank 0..1; broken: car.damage; the rest true or false (inventory.js use()).
//   night.key(e)          true when it used the key: Digit4 (walk in, buy, tip the dancers), KeyI (the inventory)
//   night.steer(dir, dt)  the steering input after drink and drugs (trip.js steer, bias and lag)
//   night.feel            trip.js feel() this frame: filter, roll, fov, seen, cool, hustle, label
//   night.spots           walker spots for walkers.hold: the dance crews at the ranks near the car
//   night.marks           [{ x, z, colour }] open places near the car, for the minimap
//   night.search(thorough) a KSS search of the car (a bust 1, a roadblock about 0.35): charges, fine, seizure
//   night.open            true while one of its panels has the keys
//   night.inv, night.blood, night.dispose()
//
// The game's day of the week is the player's own (rhythm.js does the same for the traffic). One game hour
// is HOUR real seconds (world.js). Nothing here is graphic or explicit: venues.js and venueUI.js keep the
// adult kinds off-screen, and they are closed here unless adult() says otherwise.
import { createInventory, ITEMS, EFFECTS } from './inventory.js'
import { openInventory } from './inventoryUI.js'
import { feel as feelOf } from './trip.js'
import { KINDS, LAWS as VENUE_LAWS, HOUR, createBlood, drunkEffect, createVisit, createMembers, visible, isOpen } from './venues.js'
import { openVenue } from './venueUI.js'
import { createStops, startStop } from './stops.js'
import { createStreetCrew, createDanceOff, MOVES } from './dance.js'
import { openDanceOff } from './danceUI.js'
import { keeperAt, createCounter } from './keepers.js'
import { CANDLE } from './grid.js'
import { LAWS as ITEM_LAWS } from './inventory.js'
import { money } from './career.js'

export const REACH = 28 // metres from a place's mapped point to walk in
export const CREW_REACH = 24 // metres from a rank's dancers to tip them
const VENUE_KINDS = ['tavern', 'pub', 'club', 'cannabis', 'strip', 'parlour']
// What the street's shops sell (inventory.js ids). The market's night table is the black-market gear.
export const STOCK = {
  spaza: ['kota', 'vetkoek', 'bunny', 'cooldrink', 'gemmer', 'tape', 'burner'],
  liquor: ['quart', 'umqombothi', 'cooldrink'],
  market: ['vetkoek', 'hoodie', 'spare', 'tape', 'burner'],
  'market-night': ['shrooms', 'muffin', 'nitro', 'plates', 'spikes', 'slimjim', 'jammer'],
}
const SHOP_NAME = { spaza: 'Spaza shop', liquor: 'Bottle store', market: 'Market' }
const COLOUR = { tavern: '#ffd84a', pub: '#f2d29b', club: '#ff4fd8', cannabis: '#c6ff7a', strip: '#ff7ab6', parlour: '#ffd9a8', spaza: '#7ad7ff', liquor: '#ffb35c', market: '#b9a6ff' }
const { abs, hypot, min, max, floor, sin, cos } = Math
const lawOf = (id) => VENUE_LAWS[id] ?? ITEM_LAWS[id] ?? null

// Places by 500 m cell, for the nearest one to the car.
function index(places) {
  const cells = new Map(), key = (x, z) => floor(x / 500) + ',' + floor(z / 500)
  for (const p of places) { const k = key(p.x, p.z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p) }
  return {
    near(x, z, reach, ok = () => true) {
      let best = null, bd = reach
      const cx = floor(x / 500), cz = floor(z / 500)
      for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
        for (const p of cells.get(cx + i + ',' + (cz + j)) ?? []) { const d = hypot(p.x - x, p.z - z); if (d < bd && ok(p)) { bd = d; best = p } }
      return best ? { ...best, d: bd } : null
    },
    within(x, z, reach) {
      const out = [], n = Math.ceil(reach / 500), cx = floor(x / 500), cz = floor(z / 500)
      for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++)
        for (const p of cells.get(cx + i + ',' + (cz + j)) ?? []) if (hypot(p.x - x, p.z - z) < reach) out.push(p)
      return out
    },
  }
}

// The places from the two map files. shops.json rows [kind, x, z]; venues.json rows [kind, x, z, suburb].
export function placesOf(shops, venues) {
  const out = []
  const sk = shops?.kinds ?? []
  for (const [k, x, z] of shops?.places ?? []) {
    let kind = sk[k]
    if (kind === 'spaza_chain_or_forecourt') kind = 'spaza'
    if (VENUE_KINDS.includes(kind) || STOCK[kind]) out.push({ kind, x, z, suburb: '' })
  }
  const vk = venues?.kinds ?? [], subs = venues?.suburbs ?? []
  for (const [k, x, z, s] of venues?.places ?? []) if (VENUE_KINDS.includes(vk[k])) out.push({ kind: vk[k], x, z, suburb: subs[s] ?? '' })
  return out
}

const CSS = `
:host { all: initial }
.wrap { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(4, 6, 10, .6);
  font: 15px/1.45 system-ui, sans-serif; color: #e9eef5 }
.card { width: min(500px, 92vw); max-height: 94vh; overflow-y: auto; box-sizing: border-box; background: #10151d; border: 1px solid #2a3442; border-radius: 14px; padding: 20px 22px }
h2 { margin: 0 0 4px; font-size: 16px; letter-spacing: .06em; text-transform: uppercase; color: #ffcf3a }
.text { margin: 10px 0 14px; min-height: 2.6em }
.list { display: grid; gap: 8px }
button { all: unset; cursor: pointer; display: flex; justify-content: space-between; gap: 10px; padding: 9px 12px;
  border-radius: 8px; background: #1a222e; border: 1px solid #2a3442; font-size: 14px }
button:hover, button:focus-visible { border-color: #ffcf3a; outline: none }
button[disabled] { opacity: .45; cursor: default }
button small { color: #ffcf3a; white-space: nowrap }
button small s { color: #8b98aa; margin-right: 6px }
.sub { margin: 0; font-size: 13px; color: #ffb3c4 }
.sub:empty { display: none }
.foot { color: #8b98aa; font-size: 12px; margin-top: 12px }
`

// A small panel of numbered choices (a roadside stop, a shop). Keys 1-9 choose, Esc closes when allowed.
function choicePanel({ root, title, onKey }) {
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.innerHTML = `<style>${CSS}</style><div class="wrap" role="dialog"><div class="card"><h2></h2><p class="sub"></p><p class="text" aria-live="polite"></p><div class="list"></div><div class="foot"></div></div></div>`
  root.append(host)
  const $ = (s) => shadow.querySelector(s)
  $('h2').textContent = title
  let items = [], closed = false
  const key = (e) => {
    if (closed) return
    e.stopImmediatePropagation()
    const n = /^(?:Digit|Numpad)([1-9])$/.exec(e.code)
    if (n && items[+n[1] - 1] && !items[+n[1] - 1].disabled) { e.preventDefault(); items[+n[1] - 1].pick() }
    else onKey?.(e)
  }
  addEventListener('keydown', key, true)
  return {
    // was: a price that no longer counts, struck through in front of the note. sub: a line under the title.
    show(text, list, foot = '', sub = '') {
      $('.text').textContent = text ?? ''
      $('.sub').textContent = sub
      $('.foot').textContent = foot
      const tell = (c) => () => { if (c.about) $('.foot').textContent = c.about }
      items = list
      $('.list').replaceChildren(...list.map((c, i) => {
        const b = document.createElement('button')
        b.innerHTML = '<span></span><small></small>'
        b.firstChild.textContent = `${i + 1}  ${c.label}`
        b.lastChild.textContent = c.note ?? ''
        if (c.was) { const s = document.createElement('s'); s.textContent = c.was; b.lastChild.prepend(s) }
        b.disabled = !!c.disabled
        b.onpointerenter = b.onfocus = tell(c)
        b.onclick = () => !c.disabled && c.pick()
        return b
      }))
    },
    close() { if (closed) return; closed = true; removeEventListener('keydown', key, true); host.remove() },
  }
}

export function createNightlife({ root = globalThis.document?.body, storage = null, shops = null, venues = null, ranks = [], wallet, fine = () => 0,
  filed = () => {}, say = () => {}, cue = () => {}, voice = () => {}, hold = () => {}, later = () => {}, lose = () => {}, seize = () => {},
  use = () => {}, took = () => {}, folk = () => null, adult = () => false, tips = () => 1, sells = () => [], random = Math.random } = {}) {
  const inv = createInventory(storage ?? undefined)
  const counter = createCounter({ random, now: () => t })
  const blood = createBlood()
  const members = createMembers(storage ?? undefined)
  const stops = createStops({ random })
  const places = index(placesOf(shops, venues))
  const crews = new Map() // rank index -> createStreetCrew()
  let t = 0, open = null, pausing = false, ctxNow = {}, near = null, told = null, checkIn = 0, marksIn = 0, prevDir = 0, tipsy = 0
  const lagged = [] // [time, dir] for the drink's late steering
  const rating = () => { try { return localStorage.getItem('kassie-voice-rating') || 'strong' } catch { return 'strong' } }
  const day = () => (Number.isInteger(ctxNow.day) && ctxNow.day >= 0 && ctxNow.day <= 6 ? ctxNow.day : new Date().getDay())
  const date = () => (Number.isInteger(ctxNow.date) && ctxNow.date >= 1 && ctxNow.date <= 31 ? ctxNow.date : new Date().getDate())
  const allowed = (kind) => (KINDS[kind]?.adult ? !!adult() && visible(kind, rating()) : true)
  const spend = (n, label) => !!wallet && wallet.cash >= n && wallet.spend(n, label)
  // How a place gets by in load-shedding: 'mains', 'generator', 'candle' or 'shut' (grid.js trading).
  const powered = (p) => (p.crew ? 'mains' : ctxNow.power?.(p.kind, p.x, p.z) ?? 'mains')
  const label = (p) => p.kind in KINDS ? KINDS[p.kind].name.toLowerCase() : SHOP_NAME[p.kind].toLowerCase()
  const night = {
    within: places.within, // every shop and venue on the map near a point: [{ kind, x, z, suburb }]
    inv, blood,
    // The hours go by for him as well (a night at home): what he drank wears off.
    pass: advance,
    get open() { return !!open },
    feel: feelOf([], 0),
    shops: placesOf(shops, null).filter((p) => STOCK[p.kind]), // the ones with a counter
    spots: [],
    marks: [],
    steer(dir, dt) {
      const f = night.feel
      // Late steering: the input from `lag` seconds ago. Then a slower response and a drift.
      let d = dir
      if (f.lag > 0) {
        lagged.push([t, dir])
        while (lagged.length > 2 && lagged[1][0] <= t - f.lag) lagged.shift()
        d = lagged[0][1]
      } else lagged.length = 0
      // Sober (or only drifting), the wheel answers at once: the handling model has its own response, and a
      // second smoothing here made every car feel slow to steer. Only drink and drugs (f.steer < 1) slow it.
      if ((f.steer ?? 1) >= 1) prevDir = d
      else prevDir += (d - prevDir) * min(1, dt * 9 * f.steer)
      return max(-1, min(1, prevDir + (f.bias ?? 0)))
    },
    frame(dt, ctx = {}) {
      ctxNow = ctx
      t += dt
      for (const n of inv.frame(dt)) if (n.type === 'effect-end') say(EFFECTS[n.effect]?.name ? EFFECTS[n.effect].name + ' wears off' : 'It wears off', 3)
      // The blood clears in game time; an edible that comes due starts now.
      for (const e of blood.step(dt / HOUR)) { const r = inv.start(e); took(e, r.level ?? 1) }
      // Each step up from sober is announced once.
      if (blood.level > tipsy && blood.level >= 2) took('drunk', blood.level)
      tipsy = blood.level
      const drunk = drunkEffect(blood, EFFECTS.drunk)
      night.feel = feelOf(drunk ? [...inv.effects(), drunk] : inv.effects(), t)
      if (pausing) return
      const car = ctx.car
      if (!car) return
      if ((checkIn -= dt) <= 0) {
        checkIn = 0.25
        near = null
        if (!ctx.busy && abs(car.speed ?? 0) < 2) {
          // The nearest place Sbu may walk into (an adult venue is skipped while they are off).
          near = places.near(car.x, car.z, REACH, (p) => !(p.kind in KINDS) || allowed(p.kind))
          const r = crewNear(car)
          if (r && (!near || r.d < near.d)) near = r
        }
        const id = near ? near.kind + ':' + floor(near.x) + ':' + floor(near.z) : null
        const how = near ? powered(near) : ''
        if (id && id !== told) say(how === 'shut' ? `The ${label(near)} is shut: no power, and no generator` : `4  ${near.crew ? 'tip the dancers' : near.kind in KINDS ? 'walk into the ' + label(near) : 'buy at ' + (keeperAt(near.kind, near.x, near.z)?.shop ?? 'the ' + label(near))}${how === 'candle' ? ', by candlelight' : how === 'generator' ? '. The generator is running' : ''}`, 3)
        told = id
      }
      // The dance crews at the ranks near the car, in the day (walkers hold them in a group).
      const hour = ctx.hour ?? 12
      night.spots = []
      ranks.forEach(([x, z], i) => {
        if (abs(x - car.x) > 220 || abs(z - car.z) > 220) return
        if (!crews.has(i)) crews.set(i, createStreetCrew({ random }))
        if (crews.get(i).dancing(hour, day())) night.spots.push({ key: 'dance' + i, kind: 'group', n: 4, drunk: 0, dance: true, x: x + 5, z: z + 5, h: 0 })
      })
      // A KSS officer flags the car down now and then (stops.js keeps the odds and the gaps).
      const k = stops.frame(dt, { speed: abs(car.speed ?? 0), hour, day: day(), date: date(), heat: ctx.heat ?? 0, busy: !!ctx.busy,
        has: (id) => inv.has(id), stoned: inv.effects().some((e) => e.id === 'mellow') ? 1 : 0 })
      if (k) stop(k)
      if ((marksIn -= dt) <= 0) {
        marksIn = 1
        night.marks = places.within(car.x, car.z, 700).filter((p) => !(p.kind in KINDS) || (allowed(p.kind) && isOpen(p.kind, hour, day()))).filter((p) => powered(p) !== 'shut')
          .map((p) => ({ x: p.x, z: p.z, colour: COLOUR[p.kind] ?? '#fff' }))
      }
    },
    key(e) {
      if (pausing) return false
      if (e.code === 'KeyI') { inventory(); return true }
      if (e.code === 'Digit4' && near) { interact(near); return true }
      return false
    },
    search(thorough = 1) {
      const r = inv.search({ random, thorough, blue: !!ctxNow.blue })
      for (const c of r.charges) if (!c.warn) filed('charge', { law: c.law })
      if (r.fine > 0) fine(r.fine, 'KSS fine')
      if (r.seized.some((f) => f.id === 'pistol')) { seize(); lose('pistol') }
      if (r.text) say(r.text, 5)
      return r
    },
    dispose() { open?.close?.(); open = null; pausing = false },
  }
  function crewNear(car) {
    let best = null
    ranks.forEach(([x, z], i) => {
      const c = crews.get(i), d = hypot(x + 5 - car.x, z + 5 - car.z)
      if (c && d < CREW_REACH && c.dancing(ctxNow.hour ?? 12, day()) && (!best || d < best.d)) best = { crew: c, kind: 'crew', x: x + 5, z: z + 5, d }
    })
    return best
  }
  function advance(minutes) {
    if (minutes > 0) for (const e of blood.step(minutes / 60)) inv.start(e)
    later(minutes)
  }
  function hold1(o) { if (open && !pausing) open.close?.(); open = o; pausing = true; hold(true) }
  function release() { open = null; pausing = false; hold(false) }
  function interact(p) {
    if (p.crew) return tip(p.crew)
    if (powered(p) === 'shut') return say(`Nobody opens. The ${label(p)} waits for the lights to come back`, 4)
    if (p.kind in KINDS) return venue(p)
    return shop(p)
  }
  function venue(p) {
    const visit = createVisit(p.kind, { wallet, blood, rating: rating(), hour: floor(ctxNow.hour ?? 21), day: day(), members, random })
    hold1({ close: () => v.close() })
    const v = openVenue({
      root, visit, suburb: p.suburb, blood, voice, event: cue,
      onEffect: (id) => { const r = inv.start(id); took(id, r.level ?? 1); return r },
      onItem: (id) => inv.add(id, 1, ctxNow.vehicle ?? 0) > 0,
      onCharge: (law) => { filed('charge', { law }); const l = lawOf(law); if (l?.fine) fine(l.fine, 'KSS fine') },
      // venueUI.js already calls blood.step() for every order/action/dance inside the venue.
      onClose: (r) => { later(r?.minutes ?? 0); release() },
    })
  }
  function shop(p) {
    const nightTable = p.kind === 'market' && ((ctxNow.hour ?? 12) >= 20 || (ctxNow.hour ?? 12) < 4)
    // By candle there is half of it, and what there is costs a fifth more: ice is not free.
    const candle = powered(p) === 'candle', full = (id) => Math.round(ITEMS[id].buy * (candle ? 1 + CANDLE.dearer : 1))
    const ids = [...STOCK[p.kind], ...(nightTable ? STOCK['market-night'] : [])].filter((id) => ITEMS[id]).filter((_, i, all) => !candle || all.length < 3 || i % Math.round(1 / CANDLE.stock) === 0)
    // Who is behind the counter (keepers.js): the jokes, and a free sauce with something to eat.
    const who = keeperAt(p.kind, p.x, p.z), own = who ? folk() : null // own: what they remember of him (keeperlife.js)
    const cost = (id) => Math.round(full(id) * (1 - (own?.off(who.id) ?? 0)))
    const panel = choicePanel({ root, title: who ? who.shop + '  ·  ' + SHOP_NAME[p.kind] : SHOP_NAME[p.kind], onKey: (e) => { if (e.code === 'Escape' || e.code === 'Digit4') done() } })
    const done = () => { panel.close(); release() }
    hold1(panel)
    // The recorded hello (soundstage 'shop') is a gogo's; the others are read.
    if (who?.voice) cue('shop')
    const list = (text) => panel.show(text, ids.map((id) => ({
      label: ITEMS[id].name, note: money(cost(id)) + (own?.credit(who.id, cost(id)) ? ', on the book' : ''), was: cost(id) < full(id) ? money(full(id)) : '', about: ITEMS[id].about, disabled: !who && (wallet?.cash ?? 0) < cost(id), // a keeper says no in person
      pick() {
        const tab = own?.credit(who.id, cost(id)), r = inv.buy(id, 1, tab ?? wallet, { vehicle: ctxNow.vehicle ?? 0, price: cost(id) })
        const said = !who ? null : r.ok ? counter.sold(who, ITEMS[id].kind === 'food') : { text: counter.refuse(who) }
        if (said?.sauce) use(said.sauce.event, own?.much ?? 1)
        const more = r.ok ? own?.bought(who, { sauce: said?.sauce, tab }) : ''
        list((r.ok ? `${ITEMS[id].name}: ${money(r.cost)}${tab ? ' on the book' : ''}. In the ${ITEMS[id].pocket ? 'pocket' : 'boot'}.` : (r.reason ?? 'No') + '.') + (said ? ' ' + said.text : '')
          + (said?.sauce ? ` Free: ${said.sauce.name}, ${said.sauce.event === 'boost' ? 'boost up' : 'slow motion up'}.` : '') + (more ? ' ' + more : ''))
        if (r.ok) cue(STOCK['market-night'].includes(id) ? 'market-bought' : 'shop-bought') // the dealer's voice is for under the table
      },
    })).concat(own?.rows(who, p, { list, done }) ?? [], sells(nightTable ? 'market-night' : p.kind, p.kind + p.x, list), [{ label: 'Back to the car', note: 'Esc', pick: done }]), nightTable ? 'A man at the back has a bag of other things after dark.' : '', own?.sub(who.id) ?? '')
    list((who ? `${who.name}, from ${who.from}. ${own?.hello(who, p) ?? counter.hello(who)}` : 'Cash only.') + (nightTable ? ' Open late. Ask for what is under the table.' : '') + (candle ? ' No power: half the shelves by candlelight, and everything a fifth dearer.' : ''))
  }
  function tip(crew) {
    const r = crew.tip(50, wallet, tips())
    if (!r.ok) return say(r.text ?? 'Not enough cash', 3)
    if (r.line) voice(r.line)
    say(`R${r.cost} for the ${MOVES[floor(random() * MOVES.length)]}`, 3)
    if (!r.challenge) return
    cue('dance-challenge')
    hold1({ close: () => d.close() })
    const d = openDanceOff({
      root, title: 'Dance-off at the rank', rival: 'The crew', event: cue,
      off: createDanceOff({ seed: floor(random() * 2 ** 31), skill: 0.55 }),
      onDone: (res) => { if (res?.won && res.prize) wallet?.earn?.(res.prize, 'Dance-off at the rank'); release() },
    })
  }
  // The inventory does not stop the game (inventoryUI.js); it only has the keys it uses while open.
  function inventory() {
    const panel = openInventory({
      root, inv, vehicle: ctxNow.vehicle ?? 0,
      hint: (id) => ctxNow.hint?.(id) ?? '', shelf: () => folk()?.shelf() ?? null,
      ctx: () => ({ hidden: !!ctxNow.hidden, boost: ctxNow.boost ?? 1, broken: ctxNow.broken ?? 0, chase: ctxNow.heat ?? 0, wheel: !!ctxNow.wheel, parked: !!ctxNow.parked, tracked: !!ctxNow.tracked, blue: !!ctxNow.blue }),
      onUse: (res, id) => {
        if (ITEMS[id]?.use.closes) panel.close()
        if (res.drink) blood.drink(res.drink)
        if (res.later) blood.later(res.later, res.hours ?? 0.15)
        if (res.effect) took(res.effect, res.level ?? 1)
        if (res.event) use(res.event); if (res.text) say(res.text, 3) },
      onClose: () => { if (open === panel) { open = null; pausing = false } },
    })
    open = panel
    pausing = false
  }
  function stop(kind) {
    const has = (id) => inv.has(id)
    const s = startStop(kind, { bac: blood.bac, stoned: inv.effects().some((e) => e.id === 'mellow' || e.id === 'trip'), professional: false, has, level: 0, random })
    const panel = choicePanel({ root, title: 'KSS roadside stop' })
    hold1(panel)
    const show = (o) => {
      if (o.line) voice(o.line)
      panel.show(o.text, (o.choices ?? []).map((c) => ({
        label: c.label, note: c.cost ? money(c.cost) : '', disabled: c.cost > 0 && (wallet?.cash ?? 0) < c.cost,
        pick: () => act(s.choose(c.id)),
      })))
    }
    const act = (r) => {
      if (r.pay > 0) fine(r.pay, 'KSS')
      if (r.take) inv.remove(r.take, 1)
      for (const name of r.docket ?? []) filed(name)
      for (const law of r.laws ?? []) { filed('charge', { law }); const l = lawOf(law); if (l?.fine) fine(l.fine, 'KSS fine') }
      if (r.search) night.search(0.6)
      if (!r.done) return show(r)
      if (r.line) voice(r.line)
      const words = r.text ?? ''
      panel.show(words + (r.go === false ? ' Charged, and out on bail by the morning.' : ''), [{ label: 'Drive on', pick: () => { panel.close(); if (s.player) voice(s.player); advance(r.go === false ? 8 * 60 : 5); release() } }])
    }
    show(s.open)
  }
  return night
}
