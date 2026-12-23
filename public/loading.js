// The loading screen: the player's own car driving through Joburg at night while the map loads, with
// how far the load is, what it is doing and a tip.
//
//   loadingScreen(host, { place, title, path, paint, chased, onBack }) -> { step, lock, done }
//     path, paint   the car's outline (game.js icon(), 52 x 28, wheels at 11 and 40) and its colour
//     chased        blue lights behind the car
//     onBack        the Back button, until lock()
//     step(text, part, title)   part is 0 to 1; the bar never goes backwards. Resolves once drawn
//     done(now)     fades out, or goes at once
//   travelStrip()   the small version, for a panel inside the open world
//
// Loading keeps the page's main thread busy, so everything that moves is a CSS transform (loading.css):
// the browser runs those off the main thread and the car keeps driving.
import { TIPS as JOKES } from './banter.js'
export const TIPS = [
  'Press W just as GO appears for a quick launch.',
  'Shift boosts. Space pulls the handbrake.',
  'L slows time down. Save it for the gap you should not have tried.',
  'Tab opens the map. Pick a place to travel there.',
  'Stuck? R puts the car back on the road.',
  'P turns the car radio on or off. O skips to the next track.',
  'Stopped at a robot? G gives to the person at your window.',
  'C changes the camera. V opens photo mode.',
  'Stop beside a street scene and press 3 to film it. Views pay.',
  'Rain and snow take grip away. Brake sooner.',
  'J opens the jobs board.',
  'Buy something to eat and the shopkeeper may add a special sauce. Do not ask what is in it. They will tell you.',
  'Tannie Marlene wants her Tupperware back. This is not a game tip.',
  'There are two sides to the jollof debate, and Mama Blessing owns the shop.',
  'Oom Kobus says it is the tyre pressure. It is always the tyre pressure.',
  'F8 is free will. Whether you chose to press it is another question.',
  'Two walls and a lamp post are cheaper than one KSS roadblock.',
]
const HATCH = 'M2 22V13L6 4H31L41 13L49 16V22H46A6 6 0 0 0 34 22H17A6 6 0 0 0 5 22ZM9 7L7 13H20V7ZM23 7V13H36L30 7Z'
const el = (cls, tag = 'div', text = '') => {
  const e = document.createElement(tag)
  e.className = cls
  if (text) e.textContent = text
  return e
}
function carOf(path, paint) {
  const car = el('ld-car'), svg = 'http://www.w3.org/2000/svg'
  const body = document.createElementNS(svg, 'svg'), shape = document.createElementNS(svg, 'path')
  body.setAttribute('viewBox', '0 0 52 28')
  shape.setAttribute('d', path)
  shape.setAttribute('fill', paint)
  shape.setAttribute('fill-rule', 'evenodd')
  body.append(shape)
  car.append(el('ld-beam'), el('ld-glass'), body, el('ld-tail'), el('ld-wheel'), el('ld-wheel front'))
  return car
}

export function loadingScreen(host, { place = 'Gauteng', title = 'Free roam', path = HATCH, paint = '#ffce38', chased = false, onBack = null } = {}) {
  const root = el('ld')
  root.id = 'loader'
  const road = el('ld-road')
  road.append(el('ld-dashes'))
  const scene = el('ld-scene')
  scene.append(el('ld-far'), el('ld-near'), road, el('ld-lamps'))
  if (chased) scene.append(el('ld-blue'))
  scene.append(carOf(path, paint))
  const text = el('ld-text'), name = el('', 'strong', title), what = el('', 'span', 'Starting up'), part = el('', 'b', '0%')
  const track = el('ld-bar'), fill = el('', 'i'), tip = el('ld-tip', 'p')
  track.setAttribute('role', 'progressbar')
  track.setAttribute('aria-label', 'Loading')
  track.append(fill)
  const line = el('ld-line')
  line.append(what, part)
  text.append(el('', 'label', place), name, track, line, tip)
  root.append(scene, text)
  const leave = el('ld-back', 'button', '‹ Back')
  if (onBack) { leave.type = 'button'; leave.onclick = onBack; root.append(leave) }
  let at = 0, n = Math.floor(Math.random() * TIPS.length * JOKES.length), gone = false
  // A tip, then a joke.
  const show = () => { const list = n % 2 ? JOKES : TIPS; tip.textContent = list[(n++ >> 1) % list.length] }
  show()
  const timer = setInterval(show, 5000)
  function step(label, to = at, heading = '') {
    if (gone) return
    if (Number.isFinite(to)) at = Math.max(at, Math.min(1, to))
    if (label) what.textContent = label
    if (heading) name.textContent = heading
    part.textContent = Math.round(at * 100) + '%'
    track.setAttribute('aria-valuenow', String(Math.round(at * 100)))
    fill.style.transform = 'scaleX(' + at + ')'
    // Awaited before heavy work, so the new step is on screen first. A hidden tab draws no frames.
    return new Promise((r) => { requestAnimationFrame(() => setTimeout(r)); setTimeout(r, 60) })
  }
  step('', 0.03)
  host.append(root)
  return {
    step,
    lock: () => leave.remove(),
    done(now = false) {
      if (gone) return
      step('Go', 1)
      gone = true
      clearInterval(timer)
      if (now) return root.remove()
      root.classList.add('out')
      setTimeout(() => root.remove(), 600)
    },
  }
}

export function travelStrip(label = 'Loading streets…') {
  const strip = el('ld-strip'), road = el('ld-road')
  road.append(el('ld-dashes'))
  strip.append(el('ld-near'), road, carOf(HATCH, '#ffce38'), el('', 'p', label))
  return strip
}
