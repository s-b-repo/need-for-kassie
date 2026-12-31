// The police in the open city, as people who have to find him: the search (search.js) hung on the chase, what they see by,
// the line under the stars, the ring on the maps, the car they are looking for, and cloned plates and a tin of paint as
// ways out of it. Story drives have the chase they always had.
import { createSearch, createDescription, sightScale, coldIn, DESCRIBED, POST, SIGHT } from './search.js'
import { escapeBonus } from './streetFun.js'
import { formatPlate } from './saFeatures.js'
import { vehicles } from './model.js'

const { max, min, hypot, sin, cos, ceil, floor, PI } = Math
export const COLOURS = ['Orange', 'Yellow', 'Lime', 'Turquoise', 'Blue', 'Purple', 'Pink', 'White']
export const GHOST = 0.5 // of the escape money, for being lost once and never seen again
export const RESPRAY = { price: 2500, seconds: 6 }
const GRIN = 4 // seconds that a clean getaway stays on the line
const VEIL = 4 // seconds until a unit he cannot see has gone from the map

export const clock = (s) => floor(ceil(s) / 60) + ':' + String(ceil(s) % 60).padStart(2, '0')

export function createManhunt(h) {
  if (h.mission) return null
  const { chase, car, el, money, plates, city } = h
  const search = (chase.search = createSearch({ random: h.random })), wanted = createDescription(h.storage)
  const hours = () => h.calendar.total
  const plate = () => plates.plate || formatPlate(h.controls.plateProv, h.controls.plateText, h.build.vehicle)
  const looks = { vehicle: 0, paint: 0, plate: '' }
  const first = (id, text, seconds = 7) => { if (h.deeds.count(id)) return false; h.deeds.add(id); h.say(text, seconds, { level: 'story' }); return true }

  // ---- the line and the card under the stars ------------------------------------------------------------------
  const line = el('div'), card = el('div'), parts = {}
  line.id = 'rw-hunt'
  card.id = 'rw-wanted'
  line.hidden = card.hidden = true
  for (const k of ['paint', 'vehicle', 'plate']) card.append((parts[k] = el('span')))
  h.$('heat').after(line, card)
  let grin = 0
  function draw() {
    const heat = chase.heat
    let text = '', tone = ''
    if (heat > 0 && search.state === 'hot') { text = 'Seen'; tone = 'seen' }
    else if (heat > 0 && search.state === 'search') { text = 'Searching  ' + clock(coldIn(chase)); tone = search.rate > 1 ? 'search out' : 'search' }
    else if (heat > 0 && search.state === 'cold') { text = 'Cold  ' + clock(coldIn(chase)); tone = 'cold' }
    else if (heat <= 0 && grin > 0) { text = 'Gone cold'; tone = 'cold' }
    else if (heat <= 0 && plates.on) { text = 'Clean plates  ' + clock(plates.left); tone = plates.strikes ? 'plates half' : 'plates' }
    h.setHidden('huntHidden', line, !text)
    if (text) { h.setText('hunt', line, text); h.setCls('huntCls', line, tone) }
    const about = heat > 0 && search.state === 'search' ? search.known : null
    h.setHidden('wantedHidden', card, !about)
    if (!about) return
    h.setText('wantedPaint', parts.paint, COLOURS[about.paint] ?? 'Some colour')
    h.setText('wantedCar', parts.vehicle, vehicles[about.vehicle]?.body ?? 'Car')
    h.setText('wantedPlate', parts.plate, about.plate)
    for (const k in parts) h.setCls('wanted-' + k, parts[k], search.same[k] ? '' : 'gone')
  }

  // ---- what they see by, and what they know ----------------------------------------------------------------------
  let lookIn = 0, read = 0, plain = false, was = 'none', mix = null, spoofLeft = 0
  const lit = () => (h.litAt ? h.litAt(car.x, car.z) : !h.blackout)
  function look(dt) {
    looks.vehicle = h.build.vehicle; looks.paint = h.build.paint ?? 0; looks.plate = plate()
    search.now = looks
    // Rain and mist: whichever hides him better (climatelife.js knows how far one can see), never both.
    const how = { night: h.night, lit: lit(), lights: !car.dark }, dry = sightScale(how)
    search.scale = min(sightScale({ ...how, weather: h.weather?.kind }), dry * (h.env?.sky?.sight ?? 1))
    // Out of everybody's sight and standing still: other plates or another shirt can go on.
    plain = car.speed < 1 && !h.bust && (chase.heat > 0 ? search.state === 'search' : !h.patrolNear(60))
    for (const u of chase.units) u.shown = !hiddenFrom(u)
    if (search.state !== was) {
      if (search.state === 'search' && search.losses) first('hunt-lost', 'They have lost you. The ring on the map is where they look: get out of it, or stop behind something and stay still', 8)
      was = search.state
    }
    if (search.state === 'search' && h.night > 0.6 && !car.dark && chase.heat >= 2) first('hunt-dark', 'Your headlights give you away in the dark. F3 or Esc, under Car, puts them out', 7)
    known(dt)
  }
  const hiddenFrom = (u) => { const d = hypot(u.car.x - car.x, u.car.z - car.z); return d > 60 && (d > 260 || city.blocked(u.car.x, u.car.z, car.x, car.z)) }
  // After a big chase every patrol has the description, for a day.
  function known(dt) {
    const near = chase.heat <= 0 && !h.job && !h.bust && !car.hidden && !plates.on && car.speed < 8 && wanted.fits(looks, hours()) && h.patrolNear(40)
    read = near ? read + dt : max(0, read - dt)
    if (read < DESCRIBED.read) return
    read = 0
    h.raiseChase(1)
    h.sayNow('A patrol knows this car from the last chase. Change two things about it: the colour, the plates or the car', 6)
  }

  // ---- paint in a hurry -------------------------------------------------------------------------------------------
  function respray(paint, done) {
    const no = h.borrowed ? 'Not with somebody else’s car' : search.state !== 'search' ? 'Not while they can see you' : car.speed > 1 ? 'Stand still for that' : h.wallet.cash < RESPRAY.price ? 'A respray in the street is ' + money(RESPRAY.price) : ''
    if (no) h.say(no, 3, { key: 'respray' })
    else if (!mix) mix = { done, left: RESPRAY.seconds, paint, vehicle: h.build.vehicle }
    return true
  }
  function mixing(dt) {
    if (!mix) return
    if (h.borrowed || h.build.vehicle !== mix.vehicle) { mix = null; return h.say('The paint is still in the tin: that is another car', 4, { key: 'respray' }) }
    if (chase.seen || car.speed > 1.5 || h.bust || h.wreck > 0) { mix = null; return h.say('The paint is still in the tin: they saw you, or you drove off', 4, { key: 'respray' }) }
    if ((mix.left -= dt) > 0) return h.say('Respraying  ·  ' + ceil(mix.left) + ' s. Stand still', 1.2, { key: 'respray' })
    const { done } = mix
    mix = null
    if (!h.charge(RESPRAY.price, 'Respray in the street', 'parts')) return
    done()
    const left = !search.known ? 0 : ['vehicle', 'plate'].filter((k) => search.same[k]).length
    h.say('Another colour  ·  −' + money(RESPRAY.price) + (left === 2 ? '. Change the plates as well, and they look for a car that is not there' : ''), 5, { key: 'respray' })
  }

  // ---- the maps ------------------------------------------------------------------------------------------------
  const RED = '#ff6a55'
  function radar(g, { scale }) {
    if (!(chase.heat > 0) || !search.hunting) return
    const { ring, last } = search, px = 1 / scale
    g.save()
    g.beginPath(); g.arc(ring.x, ring.z, ring.r, 0, 7)
    g.fillStyle = '#ffb02014'; g.fill()
    g.setLineDash([7 * px, 5 * px])
    g.lineWidth = 2.4 * px; g.strokeStyle = '#ffb020'; g.stroke()
    g.setLineDash([])
    // What each of them can see, as far as he can see them.
    const reach = SIGHT.reach * search.scale, half = (70 * PI) / 180
    for (const u of chase.units) if (u.role !== 3 && (u.veil ?? 0) < 0.9) {
      const a = u.car.h - PI / 2
      g.globalAlpha = 0.2 * (1 - (u.veil ?? 0))
      g.fillStyle = '#9fc6ff'
      g.beginPath(); g.moveTo(u.car.x, u.car.z); g.arc(u.car.x, u.car.z, reach, a - half, a + half); g.fill()
    }
    g.globalAlpha = 1
    // Where they saw him last.
    const r = 6 * px
    for (const [w, c] of [[5, '#071222'], [2.6, RED]]) {
      g.lineWidth = w * px; g.strokeStyle = c
      g.beginPath(); g.moveTo(last.x - r, last.z - r); g.lineTo(last.x + r, last.z + r); g.moveTo(last.x + r, last.z - r); g.lineTo(last.x - r, last.z + r); g.stroke()
    }
    g.restore()
  }
  // Units he has not seen for a while go from the map, unless he listens to their radio. Up to two stars they only fade.
  function veil(dt) {
    const hears = h.features.tune('scanner', h.fame.scanner), most = !search.hunting || hears ? 0 : chase.heat < POST.stars ? 0.6 : 1
    for (const u of chase.units) u.veil = u.role === 3 ? 0 : min(most, max(0, (u.veil ?? 0) + (u.shown === false ? dt / VEIL : -dt * 3)))
  }

  function escaped(peak) {
    grin = GRIN
    const how = search.over, extra = how?.ghost ? escapeBonus(peak, { mult: h.streetMult.mult }).cash * GHOST : 0
    if (extra > 0) {
      h.deeds.add('ghost-escape')
      h.pay(floor(extra), 'Never seen again', 'street')
      first('hunt-ghost', 'Lost once and never seen again: that is half as much on top of the escape', 6)
    }
    if (how?.known && peak >= DESCRIBED.stars) {
      wanted.put(how.known, hours())
      if (wanted.fits(looks, hours())) first('hunt-described', 'Every patrol has a description of this car now, for a day. Another colour, other plates or another car, any two of them, and it is worth nothing', 9)
    }
  }

  function onPlateFlip(nextPlate, { tier = 1, duration = 10 } = {}) {
    if (typeof nextPlate === 'string' && nextPlate) looks.plate = nextPlate
    const cooled = search.flipPlate(looks.plate, { seen: !!chase.seen })
    if (cooled && chase.heat > 0) chase.heat = min(chase.heat, 0.01)
    if (tier >= 2 && !chase.seen) {
      wanted.scrub(tier >= 3 ? 'full' : 'plate')
      h.cases?.inv?.look?.({ ...looks }, h.calendar?.day ?? 0)
    }
    if (tier >= 3) {
      spoofLeft = max(spoofLeft, 10)
      h.features?.get?.('gantry')?.office?.spoof?.(10)
    }
    return { plate: looks.plate, cooled, spoofing: spoofLeft > 0 }
  }
  function spoof(seconds = 10) {
    spoofLeft = max(spoofLeft, Number.isFinite(+seconds) ? max(0, +seconds) : 0)
    return spoofLeft
  }

  return {
    search, wanted, onPlateFlip, spoof,
    get spoofing() { return spoofLeft > 0 || (h.tactical?.gantrySpoofLeft ?? 0) > 0 },
    get spoofLeft() { return max(spoofLeft, h.tactical?.gantrySpoofLeft ?? 0) },
    // What every patrol was told, in words, or ''.
    get description() { const w = wanted.get(hours()); return w ? [(COLOURS[w.paint] ?? '').toLowerCase(), (vehicles[w.vehicle]?.body ?? 'car').toLowerCase(), w.plate].filter(Boolean).join(', ') : '' },
    // Whether something about the car is no longer as they described it.
    get changed() { return !!search.known && !(search.same.paint && search.same.vehicle) },
    // Whether plates, a hoodie and the like can go on here.
    get unwatched() { return plain },
    frame(dt) {
      if ((lookIn += dt) >= 0.25) { look(lookIn); lookIn = 0 }
      grin = max(0, grin - dt)
      if (spoofLeft > 0) spoofLeft = max(0, spoofLeft - dt)
      mixing(dt)
      veil(dt)
      draw()
    },
    radar, respray,
    tune(what, value) {
      if ((what === 'toll' || what === 'camera') && (spoofLeft > 0 || (h.tactical?.gantrySpoofLeft ?? 0) > 0)) return 0
    },
    map(g, { X, Y, k }) {
      if (!(chase.heat > 0) || !search.hunting) return
      const { ring } = search
      g.beginPath(); g.arc(X(ring.x), Y(-ring.z), max(9, ring.r * k), 0, 7)
      g.lineWidth = 3; g.strokeStyle = '#ffb020'; g.stroke()
    },
    menu: ({ setting }) => [{ group: 'Car', rows: [setting('Lights', car.dark ? 'Off: harder to see at night' : 'On', () => h.setDark(!car.dark))] }],
    heard(name, detail) {
      if (name === 'escaped') escaped(detail?.peak ?? 0)
    },
    noted(name) {
      if (name === 'busted') wanted.forget() // they have had him: that chase is paid for
    },
    dispose() { chase.search = null; line.remove(); card.remove() },
  }
}
