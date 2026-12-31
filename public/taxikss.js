// KSS counts heads (taxiwork.js, on the road): on one trip in eight a patrol car stands beside the way, and an officer with
// his hand up wants to see how many people sit in the taxi, and its permit. What that costs is in taxi.js headcount.
// Nobody is caught who does not want to be: the taxis coming the other way flash their lights first. Then stop beside him
// and be counted, turn off and go round, or stand still before the bend and let the extra people walk. Past him without
// stopping is a star.
//
//   const kss = createHeadCount(h, { taxi, load, road, beside, tell, off, km })
//   kss.begin()          a trip starts: is there one today, and where     kss.expect(at)   there is one, at that place of it
//   kss.frame(dt, v)     while somebody rides                             kss.text()       { text, tone, bar } for the strip, or null
//   kss.clear(), kss.dispose()
import { CHECKED, SEATS, PERMIT, REACH, KSS_BRIBE, headcount } from './taxi.js'
import { createMarshal } from './marshals.js'

const { hypot, cos, sin, min, round } = Math
const AHEAD = 460 // metres before it that they are put there: out of sight
const COUNT = 2.4 // seconds he needs

export function createHeadCount(h, { taxi, load, road, beside, tell, off, km }) {
  const { car, scene, random, money } = h
  let c = null, officer = null, unit = null

  function put(p) {
    if (!officer) { officer = createMarshal(); scene.add(officer) }
    const at = p.on(-0.7), y = (x, z) => h.city.surface(x, z, h.ground(x, z) + 1).y
    officer.position.set(at.x, y(at.x, at.z) + 0.06, at.z)
    officer.rotation.set(0, -p.h, 0)
    officer.visible = true
    // The car stands a little further on, half on the verge.
    const side = p.on(-0.55), x = side.x + sin(p.h) * 8.5, z = side.z - cos(p.h) * 8.5
    unit = h.actors.add({ id: 'taxi-kss', name: 'KSS head count', build: { vehicle: 5, paint: 7, glow: 0 }, x, z, h: p.h + 0.05, siren: true, colour: '#4f9dff', edge: true })
    Object.assign(c, { x: at.x, z: at.z })
  }
  function clear() {
    c = null
    h.prompts?.close?.('taxi-kss-stop')
    if (officer) officer.visible = false
    unit?.remove()
    unit = null
  }
  // Collect vehicle roadworthiness state from carwear.js / wear parts if available.
  function wearOf() {
    const p = h.wear?.parts
    if (!p) return null
    return { wheels: p.wheels, engine: p.engine, suspension: p.suspension, windows: p.windows, lights: p.lights, tyres: p.tyres, brakes: p.brakes, pads: p.pads }
  }
  const hasBlueBadge = () => !!(h.features?.get?.('kss')?.side?.joined)
  // He has seen enough: the paper, roadworthiness, and those without a seat get out.
  function counted(l) {
    const t = l.trip, n = t.taken(), r = headcount({ taken: n, permit: taxi.permitLeft(h.played) > 0, warned: taxi.warned, wear: wearOf() })
    c.state = 'done'
    h.prompts?.close?.('taxi-kss-stop')
    if (r.fine) h.fine(r.fine, 'KSS head count')
    if (r.over) { off(t.unload().map((x) => x.type)); tell('over', { n, must: true, name: 'KSS officer' }) }
    else if (r.defects?.length) tell('roadworthy', { n, must: true, name: 'KSS officer' })
    else if (r.paper || r.warning) tell(r.warning ? 'warning' : 'permit', { must: true, name: 'KSS officer' })
    else tell('count', { n, must: true, name: 'KSS officer' })
    if (r.warning) taxi.warn()
    const why = [r.over ? n + ' people on ' + SEATS + ' seats' : '', r.paper ? 'no permit' : '', ...(r.defects ?? [])].filter(Boolean).join(', ')
    if (r.fine) { h.stage.play('scrape', 0.2, 1.6); h.say('Fined ' + money(r.fine) + '  ·  ' + why + (r.paper ? '. A permit is ' + money(PERMIT.price) + ': J, Taxi' : ''), 7, { level: 'story' }) }
    else if (r.warning) h.say('No permit: the first time is a warning. One costs ' + money(PERMIT.price) + ' for ' + PERMIT.minutes / 60 + ' hours of driving: J, Taxi', 8, { level: 'story' })
  }
  function askStop(l) {
    if (!h.prompts?.ask || h.prompts.asking || c.asked) return
    const t = l.trip, preview = headcount({ taken: t.taken(), permit: taxi.permitLeft(h.played) > 0, warned: taxi.warned, wear: wearOf() })
    const blue = hasBlueBadge()
    if (!preview.fine && !preview.warning && !blue) return
    c.asked = true
    const opts = [
      { label: 'Let him inspect', note: preview.fine ? 'Fine ' + money(preview.fine) : 'Clean check', side: 'heart', fn: () => { if (c && c.state === 'counting') counted(l) } },
      {
        label: 'Cooldrink money', note: money(KSS_BRIBE.price), side: 'chaos',
        can: () => (h.wallet?.cash ?? 0) >= KSS_BRIBE.price,
        fn: () => {
          if (!c || c.state === 'done') return
          if (!h.charge?.(KSS_BRIBE.price, 'KSS roadside cooldrink', 'fines')) return counted(l)
          if (random() < KSS_BRIBE.risk) {
            c.state = 'done'
            h.seenDoing?.(1)
            h.raiseChase?.(2, 3)
            h.say('Wrong officer for a cooldrink! KSS calls it in', 5, { level: 'alarm' })
          } else {
            c.state = 'done'
            h.stage.play('cash', 0.4, 1)
            tell('bribe', { must: true, name: 'KSS officer' })
            h.say('Cooldrink accepted. No fine, nobody unloaded', 4)
          }
        },
      },
    ]
    if (blue) {
      opts.push({
        label: 'Wave Blue-Side badge', note: 'Captain Mokoena’s desk', side: 'hustle',
        fn: () => {
          if (!c || c.state === 'done') return
          c.state = 'done'
          tell('badge', { must: true, name: 'KSS officer' })
          h.say('Blue-side pass cleared you straight through', 4)
        },
      })
    }
    const issues = [preview.over ? preview.over + ' extra aboard' : '', preview.paper ? 'no permit' : '', ...(preview.defects ?? [])].filter(Boolean).join(', ')
    h.prompts.ask({
      id: 'taxi-kss-stop', who: 'KSS officer', colour: '#4f9dff', seconds: 8, wait: 1,
      text: issues ? 'Step out, driver. I see ' + issues + '.' : 'Licence, permit and tyres, driver.',
      options: opts,
      pass: () => { if (c && c.state === 'counting') counted(l) },
    })
  }

  return {
    get state() { return c?.state ?? null },
    expect(at) { clear(); c = { at, state: 'due', near: Infinity, t: 0, rest: 0, tries: 0, told: false, way: null, x: 0, z: 0 } },
    begin() {
      clear()
      const t = load().trip
      if (taxi.trips >= 2 && t.metres > 1500 && random() < CHECKED) this.expect(t.metres * (0.35 + 0.3 * random()))
    },
    frame(dt, v) {
      const l = load(), t = l.trip
      if (!c) return
      // With a chase on they have other things to count.
      if (h.chase.heat > 0) return clear()
      if (c.state === 'due') {
        const to = road(c.at)
        if (to > AHEAD || l.laying) return
        const p = to > 130 ? beside(c.at) : null
        if (!p) { c.at += 60 * l.way.k; if (++c.tries > 6 || to <= 130) clear(); return }
        c.at = p.at
        c.way = l.way
        c.state = 'up'
        put(p)
      }
      const d = hypot(c.x - car.x, c.z - car.z)
      // A new way, planned after a turn off the old one: is he on it?
      if (c.way !== l.way) {
        c.way = l.way
        const f = l.way.rule.along(c.x, c.z)
        if (f.off < 25) c.at = l.way.base + f.at * l.way.k
        else if (c.state !== 'done') { c.state = 'done'; if (c.told) h.say('You went round them. Nobody counted anybody', 4) }
      }
      const to = road(c.at)
      c.near = min(c.near, d)
      officer.userData.update(h.now, c.state === 'up' || c.state === 'counting')
      if (c.state === 'up') {
        if (!c.told && to < 390) { c.told = true; tell('flash', { must: true }) }
        c.rest = v < 0.8 && to > 60 && t.taken() > SEATS ? c.rest + dt : 0
        if (c.rest > 1.5) {
          const was = t.fares, out = t.unload()
          c.rest = 0
          off(out.map((x) => x.type))
          h.say(out.length + (out.length === 1 ? ' gets' : ' get') + ' out and walk' + (out.length === 1 ? 's' : '') + ' past KSS  ·  ' + money(was - t.fares) + ' back', 4)
        }
        if (v < 0.8 && d < REACH) { c.state = 'counting'; c.t = 0; askStop(l) }
        else if (to < -34) {
          c.state = 'done'
          if (c.near < 32) { h.seenDoing(1); h.raiseChase(1, 2); h.say('You drove past a KSS head count', 4) }
        }
      } else if (c.state === 'counting') {
        if (v > 1.6) { c.state = 'up'; h.prompts?.close?.('taxi-kss-stop') }
        else if (!h.prompts?.asking && (c.t += dt) >= COUNT) counted(l)
      } else if (d > 170) clear()
    },
    text() {
      if (!c || c.state === 'due' || c.state === 'done' || !c.told) return null
      const over = load().trip.taken() - SEATS, to = road(c.at)
      if (c.state === 'counting') return { text: 'He counts. Stand still', tone: 'gold', bar: c.t / COUNT }
      if (over > 0 && to > 75) return { text: 'KSS in ' + km(to) + '. Stand still here and the ' + (over === 1 ? 'extra one walks' : over + ' extra walk'), tone: 'gold' }
      return { text: to > 0 ? 'KSS counts heads  ·  ' + km(to) + ', on the left' : 'Stop for the officer', tone: 'gold' }
    },
    clear,
    dispose() { clear(); if (officer) { scene.remove(officer); officer.userData.dispose?.() } },
  }
}
