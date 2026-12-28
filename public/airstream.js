// The player's slipstream (slipstream.js has the rules): who is ahead, the bar next to the boost, the air that rushes
// past, and the slingshot. Glue for world.js (features.js), which reads car.draft for the top speed.
import { createSlipstream, fillBy, KICK, TOW } from './slipstream.js'
import { HL, HW } from './racefield.js'

const { min, max, abs, round } = Math
const LOOK = 0.1, REACH = 48 // seconds between two looks; metres
const TOLD = 'slipstream-told'

export function createAirstream(h) {
  const { car, traffic } = h, air = createSlipstream(), list = [], spare = []
  const row = [h.$('draft-label'), h.$('draft-box')], bar = h.$('draft'), rush = h.$('air')
  let wait = 0, seen = 0, behind = 0, slings = 0

  function put(key, x, z, heading, speed, hw, hl, tow = 1) {
    const o = (spare[list.length] ??= {})
    o.key = key; o.x = x; o.z = z; o.h = heading; o.speed = speed; o.hw = hw; o.hl = hl; o.tow = tow
    list.push(o)
  }
  const near = (x, z) => abs(x - car.x) < REACH && abs(z - car.z) < REACH
  const add = (c, tow) => { if (c && c !== car && near(c.x, c.z)) put(c, c.x, c.z, c.h, c.speed ?? c.v ?? 0, c.hw ?? 0.92, c.hl ?? 2.25, tow) }
  function around() {
    list.length = 0
    for (let i = 0; i < traffic.n; i++) if (near(traffic.x[i], traffic.z[i]) && !traffic.state[i]) put(i, traffic.x[i], traffic.z[i], traffic.h[i], traffic.v[i], HW[traffic.kind[i]], HL[traffic.kind[i]])
    for (const r of h.job?.racers ?? []) add(r.car, r.rival.mood === 'friend' ? TOW : 1)
    for (const a of h.actors.list) if (!a.hidden) add(a.car, a.tow ?? 1)
    for (const c of h.vip.cars) add(c)
    for (const u of h.chase.units) add(u.car)
    return list
  }
  const racing = () => !!h.job?.racers && h.job.time > 0

  return {
    step(dt) {
      if (car.draft > 0) car.tank = min(1, car.tank + fillBy(car.draft) * dt)
      if ((wait -= dt) > 0) return
      wait = LOOK
      if (car.speed < 20 || h.bust) { if (car.draft) air.reset(); car.draft = 0; return }
      const news = air.step(LOOK, car, around())
      car.draft = air.strength
      if (!news) return
      car.tank = min(1, car.tank + KICK)
      slings++
      h.hustleOnly('slingshot')
      h.punch(0.3, 0)
      if (!racing()) return
      h.showCallout('Slingshot', '+' + round(KICK * 100) + ' % boost', 'blue', 1.3)
    },
    frame(dt) {
      const s = car.draft ?? 0
      behind = s > 0.3 ? behind + dt : 0
      if (behind > 0.6 && !h.deeds.count(TOLD)) {
        h.deeds.add(TOLD)
        h.say('Slipstream: close behind somebody you go faster and the boost fills. Pull out and get by for a slingshot', 6, { level: 'story' })
      }
      // In a race the bar is always there; on the road it comes and goes with the draft.
      seen = s > 0.05 ? 1.5 : max(0, seen - dt)
      const hidden = !racing() && !seen
      for (const [i, el] of row.entries()) h.setHidden('draftHidden' + i, el, hidden)
      if (!hidden) h.setScaleX('draft', bar, s)
      const blow = round(s * 20) / 20
      if (rush && blow !== rush.blow) { rush.blow = blow; rush.hidden = !blow; rush.style.opacity = blow * 0.8 }
      const job = h.job
      if (racing() && (air.metres > 100 || slings)) {
        const rows = (job.rows ??= []), r = rows.find((x) => x[0] === 'Slipstream') ?? rows[rows.push(['Slipstream', '']) - 1]
        r[1] = (air.metres / 1000).toFixed(1) + ' km' + (slings ? '  ·  ' + slings + (slings === 1 ? ' slingshot' : ' slingshots') : '')
      }
    },
    began() { air.reset(); slings = 0; car.draft = 0 },
    ended() { air.reset(); slings = 0 },
    landed() { air.reset(); car.draft = 0 },
    dispose() { car.draft = 0 },
  }
}
