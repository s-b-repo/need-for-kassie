// The plays of plays.js in the open city: the warning with an arrow to where it comes from and what to do about it, the
// marks on the small map, and what beating one is worth.
import { createPlays, PAY, NET } from './plays.js'
import { FACES } from './kssfaces.js'

const { max, atan2, round, sin, cos, PI } = Math
const LIKES = Object.fromEntries(FACES.map((f) => [f.id, f.play]))
const side = (s) => (s > 0 ? 'right' : 'left')
export const WORDS = {
  box: { name: 'Box-in', warn: () => 'They are boxing you in', how: (s) => 'Brake late, or get out on the ' + side(-s), radio: 'All cars, box him in' },
  pit: { name: 'PIT', warn: (s) => 'Kestrel on your ' + side(s) + ' quarter', how: (s) => 'Brake, or steer ' + side(s) + ' into it', radio: 'Kestrel, turn him round' },
  rolling: { name: 'Rolling block', warn: () => 'Rolling block ahead', how: () => 'Go round it: the shoulder or the other lane', radio: 'Two abreast, slow him down' },
  funnel: { name: 'Funnel', warn: () => 'They are pushing you onto spikes', how: () => 'Turn off this road, or keep to the open end', radio: 'Strip is down. Push him to it' },
  net: { name: 'Night net', warn: () => 'Searchlight', how: () => 'Stay out of the light: brake hard, or turn off', radio: 'Air unit, light him up' },
  ram: { name: 'Rhino ram', warn: () => 'Rhino, head-on', how: () => 'Hold your line and swerve late', radio: 'Rhino, straight at him' },
}

export function createPlaycall(h) {
  if (h.mission) return null
  const { chase, car, el, money } = h, plays = (chase.plays = createPlays({ random: h.random }))
  const card = el('div'), arrow = el('i'), title = el('strong'), how = el('small'), bar = el('b')
  card.id = 'rw-play'
  card.hidden = true
  card.setAttribute('role', 'status')
  arrow.textContent = '▲'
  arrow.setAttribute('aria-hidden', 'true')
  const words = el('span')
  words.append(title, how)
  card.append(arrow, words, bar)
  h.$('callout').after(card)
  let shown = '', beaten = 0, turned = NaN

  // Where it comes from: the car that will do it, the light, or the strip.
  function from(p) {
    if (p.id === 'net') return chase.plays.beam
    if (p.id === 'funnel') return p.strip
    return p.units[0]?.car
  }
  function draw() {
    const p = plays.now, on = !!p && p.phase === 'on' && !h.bust && h.$('panel').hidden
    h.setHidden('playHidden', card, !on)
    if (!on) { shown = ''; return }
    if (shown !== p.id + p.side) {
      shown = p.id + p.side
      title.textContent = WORDS[p.id].warn(p.side)
      how.textContent = WORDS[p.id].how(p.side)
      card.className = p.id
    }
    const at = from(p)
    if (at) {
      const a = round(((atan2(at.x - car.x, -(at.z - car.z)) - car.h) * 180) / PI / 5) * 5
      if (a !== turned) { turned = a; arrow.style.transform = 'rotate(' + a + 'deg)' }
    }
    // How long the light has had him.
    h.setScaleX('playBar', bar, p.id === 'net' ? p.touch / NET.touch : 0)
  }
  function told(n) {
    const w = WORDS[n.id]
    if (n.type === 'radio') { if (h.features.tune('scanner', h.fame.scanner)) h.say('KSS radio: “' + w.radio + '”', 2.5, { key: 'radio' }); return }
    if (n.type === 'warn') { h.playToneFX('hoot', 0.7); return }
    if (n.type === 'landed') { h.say(n.id === 'net' ? 'The light has you. Every car knows where you are' : w.name + ': that one worked', 3, { key: 'play' }); return }
    if (n.type !== 'beaten') return
    beaten++
    const m = h.streetMult.hit('play', beaten <= PAY.full ? PAY.cash : PAY.after)
    h.tactical.reduceCooldown(PAY.cooldown)
    h.pay(m.scaledCash, w.name + ' beaten', 'street')
    h.takedowns.beat(n.id)
    h.deeds.add('play-' + n.id)
    h.showCallout(w.name.toUpperCase() + ' BEATEN', '+' + money(m.scaledCash) + ' · ×' + m.mult + ' · -' + PAY.cooldown + 's tech', 'mint', 2.4)
    h.punch(0.4, 0.07)
  }
  return {
    plays,
    frame() {
      if (chase.heat <= 0) beaten = 0
      plays.likes = LIKES[chase.units.find((u) => u.face)?.face] ?? ''
      while (plays.news.length) told(plays.news.shift())
      draw()
    },
    radar(g, { scale }) {
      const p = plays.now
      if (!p || p.phase !== 'on') return
      g.strokeStyle = '#ff6a55'; g.lineWidth = 2.6 / scale
      for (const u of p.units) { g.beginPath(); g.arc(u.car.x, u.car.z, 11 / scale, 0, 7); g.stroke() }
      if (p.strip) { const s = p.strip, c = cos(s.h), z = sin(s.h), r = max(s.half, 7 / scale); g.beginPath(); g.moveTo(s.x - c * r, s.z - z * r); g.lineTo(s.x + c * r, s.z + z * r); g.stroke() }
      if (plays.beam) { g.fillStyle = '#cfe2ff66'; g.beginPath(); g.arc(plays.beam.x, plays.beam.z, 8 / scale, 0, 7); g.fill() }
    },
    dispose() { chase.plays = null; card.remove() },
  }
}
