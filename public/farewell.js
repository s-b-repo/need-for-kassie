// Leaving Gauteng: "You abandoned your Kassie", the run's numbers, then the credits roll, then the menu.
// world.js decides when (the car outside overview.json's province outline, after its warning and grace);
// this only shows it, in its own shadow root, over everything.
//
//   showFarewell(root, { onDone, stats }) -> { el, close }
//     root     where to put it (it covers the window whatever root is)
//     stats    optional: the run's numbers, as frontpage.js statRows takes them (topKmh, metres, escapes…)
//     onDone   called once, when the roll ends, or on Escape, or the button: go back to the menu
//   Enter or Space moves on: from the title to the roll, and from the roll to the menu.
//   CREDITS   the roll: [{ head, lines: [text | [name, what]] }]
//
// With prefers-reduced-motion the roll does not scroll: it is a still page with a button.
import { cast } from './saga.js'
import { statRows } from './frontpage.js'

export const TITLE = 'You abandoned your Kassie'
export const SUB = 'Gauteng is in the mirror now. The kasi keeps your name, not your car.'

// Speaking parts, from the saga's cast: the people, not the radios or the crowd.
const castLines = Object.entries(cast)
  .filter(([name]) => /^[A-Z]/.test(name) && !/radio|control|^Lieutenant /.test(name))
  .map(([name, { tag }]) => [name, tag])

export const CREDITS = [
  { head: 'Need for Kassie', lines: ['A driving game set on the streets of Gauteng, South Africa.'] },
  { head: 'Cast', lines: castLines },
  { head: 'Voices', lines: ['Spoken lines generated with ElevenLabs text-to-speech (Eleven v3, stock voices).'] },
  {
    head: 'Map data',
    lines: [
      ['© OpenStreetMap contributors', 'Open Database Licence 1.0'],
      ['Copernicus WorldDEM-30', '© DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018, provided under COPERNICUS by the European Union and ESA'],
      ['Contains modified Copernicus Sentinel data 2026', 'ground colour'],
      ['Building footprints © Microsoft', 'GlobalMLBuildingFootprints, CDLA-Permissive-2.0'],
      ['Google Open Buildings v3 and 2.5D Temporal', 'CC BY 4.0'],
      ['Carjacking figures', 'South African Police Service, Police Recorded Crime Statistics 2024-2025'],
    ],
  },
  {
    head: 'Made with',
    lines: [
      ['three.js', 'MIT licence'],
      ['ws', 'MIT licence'],
      ['Barlow Condensed and Space Grotesk', 'SIL Open Font Licence'],
      ['Blender, GDAL, osmium, Node.js and Python', 'to build the models, the map and the sound'],
    ],
  },
  {
    head: 'Everything else',
    lines: [
      'Models, music, sound and story are original to this game. No downloaded models, textures or photographs are used.',
      'Every business, brand, police unit, firm, gang, paper, station and politician in the game is invented.',
    ],
  },
  { head: 'Thanks for driving', lines: ['Sharp sharp.'] },
]

const CSS = `
:host { all: initial; }
.fw { position: fixed; inset: 0; z-index: 80; background: #040507; color: #e9edf2; overflow: hidden; font-family: Space, 'Space Grotesk', system-ui, sans-serif; }
.fw-title { position: absolute; inset: 0; display: grid; place-content: center; text-align: center; gap: 1.2rem; padding: 2rem; transition: opacity 1.2s ease; }
.fw-title h1 { margin: 0; font: italic 800 clamp(2.4rem, 7vw, 5.6rem)/1 Barlow, 'Barlow Condensed', sans-serif; letter-spacing: 0.01em; color: #ffba26; text-transform: uppercase; animation: fw-in 2.4s ease both; }
.fw-title p { margin: 0 auto; max-width: 34rem; font-size: 1.05rem; line-height: 1.5; color: #b9c2cc; animation: fw-in 2.4s 0.9s ease both; }
.fw-stats { display: grid; grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr)); gap: 0.6rem 1.4rem; max-width: 40rem; margin: 0.6rem auto 0; animation: fw-in 2s 1.8s ease both; }
.fw-stats div { display: grid; gap: 0.15rem; }
.fw-stats dt { font-size: 0.72rem; letter-spacing: 0.12em; text-transform: uppercase; color: #7f8a96; }
.fw-stats dd { margin: 0; font: 600 1.45rem Barlow, 'Barlow Condensed', sans-serif; }
.fw-roll { position: absolute; left: 0; right: 0; top: 0; text-align: center; padding: 0 1.5rem 6rem; opacity: 0; transition: opacity 1s ease; }
.fw-roll section { margin: 0 auto 3.2rem; max-width: 40rem; }
.fw-roll h2 { margin: 0 0 1rem; font: 600 1.2rem Barlow, 'Barlow Condensed', sans-serif; letter-spacing: 0.22em; text-transform: uppercase; color: #ffba26; }
.fw-roll p { margin: 0 0 0.6rem; line-height: 1.5; color: #cfd6de; }
.fw-roll .pair { display: grid; grid-template-columns: 1fr 1fr; gap: 1.2rem; text-align: left; margin: 0 0 0.45rem; }
.fw-roll .pair b { text-align: right; font-weight: bold; color: #e9edf2; }
.fw-roll .pair span { color: #8f9aa6; }
.fw.still .fw-roll { position: absolute; inset: 0; overflow: auto; padding-top: 3rem; }
.fw-go { position: absolute; right: 1.4rem; bottom: 1.2rem; z-index: 2; font: 600 1rem Barlow, 'Barlow Condensed', sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: #e9edf2; background: #ffffff14; border: 1px solid #ffffff33; border-radius: 0.4rem; padding: 0.55rem 1rem; cursor: pointer; }
.fw-go:hover, .fw-go:focus-visible { background: #ffba26; color: #040507; outline: none; }
@keyframes fw-in { from { opacity: 0; transform: translateY(0.6rem); } to { opacity: 1; transform: none; } }
@media (prefers-reduced-motion: reduce) { .fw-title h1, .fw-title p, .fw-stats { animation: none; } }
`

const el = (tag, cls, text) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}

// How long the title holds before the roll starts, and how fast the roll climbs.
export const HOLD = 6500, SPEED = 48 // ms, px a second

export function showFarewell(root, { onDone = null, stats = null } = {}) {
  const still = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
  const host = el('div', 'farewell-host')
  const shadow = host.attachShadow({ mode: 'open' })
  const style = el('style')
  style.textContent = CSS
  const wrap = el('div', 'fw' + (still ? ' still' : ''))
  wrap.setAttribute('role', 'dialog')
  wrap.setAttribute('aria-modal', 'true')
  wrap.setAttribute('aria-label', TITLE)
  // The title, and the run's numbers under it.
  const title = el('div', 'fw-title')
  title.append(el('h1', '', TITLE), el('p', '', SUB))
  const rows = statRows(stats)
  if (rows.length) {
    const dl = el('dl', 'fw-stats')
    for (const [label, value] of rows) {
      const row = el('div')
      row.append(el('dt', '', label), el('dd', '', value))
      dl.append(row)
    }
    title.append(dl)
  }
  // The roll.
  const roll = el('div', 'fw-roll')
  for (const { head, lines } of CREDITS) {
    const sec = el('section')
    sec.append(el('h2', '', head))
    for (const line of lines) {
      if (Array.isArray(line)) {
        const pair = el('div', 'pair')
        pair.append(el('b', '', line[0]), el('span', '', line[1]))
        sec.append(pair)
      } else sec.append(el('p', '', line))
    }
    roll.append(sec)
  }
  const go = el('button', 'fw-go', 'Back to the menu ›')
  go.type = 'button'
  wrap.append(title, roll, go)
  shadow.append(style, wrap)
  ;(root ?? document.body).append(host)

  let open = true, stage = 'title', timer = null, motion = null
  function rollNow() {
    if (!open || stage !== 'title') return
    stage = 'roll'
    clearTimeout(timer)
    title.style.opacity = '0'
    roll.style.opacity = '1'
    if (still || typeof roll.animate !== 'function') {
      roll.style.top = '0'
      go.focus({ preventScroll: true })
      return
    }
    // From just below the window to just above it, at a steady speed.
    const from = innerHeight, to = -roll.scrollHeight, ms = ((from - to) / SPEED) * 1000
    motion = roll.animate([{ transform: `translateY(${from}px)` }, { transform: `translateY(${to}px)` }], { duration: ms, easing: 'linear', fill: 'forwards' })
    motion.finished.then(() => setTimeout(shut, 800), () => {})
  }
  function shut() {
    if (!open) return
    open = false
    clearTimeout(timer)
    motion?.cancel()
    removeEventListener('keydown', keys, true)
    removeEventListener('keyup', keys, true)
    host.remove()
    onDone?.()
  }
  // The keys stop here, so the car (and the pause menu) do not take them too.
  const keys = (e) => {
    if (!open || !['Enter', 'Escape', ' ', 'Spacebar'].includes(e.key)) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type !== 'keydown' || e.repeat) return
    if (e.key === 'Escape' || stage === 'roll') shut()
    else rollNow()
  }
  addEventListener('keydown', keys, true)
  addEventListener('keyup', keys, true)
  go.addEventListener('click', shut)
  timer = setTimeout(rollNow, HOLD)
  return { el: host, close: shut }
}
