// A dance-off on screen (dance.js createDanceOff): four lanes, the steps fall to the line, and the arrow keys
// (or W A S D) hit them on the beat. Used by the club (venueUI.js) and, from world.js, by the street crews at
// the taxi ranks and by two players online who both asked for it. Its own shadow root.
//
//   openDanceOff({ root, off, title, rival, event, now, onDone })
//     off        createDanceOff({ seed, bpm, bars, skill })
//     title      the heading ('Dance-off at the club'); rival: who Sbu dances against ('The house champion')
//     event(name) soundstage.js stage.event: 'dance-start', then 'dance-win' or 'dance-lose'
//     onDone(result)  dance.js off.result(): { won, score, rival, best, prize }, or null if the player walked off
//   -> { close() }
import { KEYS } from './dance.js'

const ARROW = { left: '←', down: '↓', up: '↑', right: '→' }
const LANES = ['left', 'down', 'up', 'right']
const CODES = { ArrowLeft: 'left', ArrowDown: 'down', ArrowUp: 'up', ArrowRight: 'right', KeyA: 'left', KeyS: 'down', KeyW: 'up', KeyD: 'right' }
const AHEAD = 1.6 // seconds of steps on screen above the line

const CSS = `
:host { all: initial }
.wrap { position: fixed; inset: 0; z-index: 70; display: grid; place-items: center; background: rgba(6, 2, 12, .82);
  font: 15px/1.4 system-ui, sans-serif; color: #f4ecff }
.card { width: min(420px, 92vw); background: #12081d; border: 1px solid #3b2350; border-radius: 14px; padding: 18px 20px 20px }
h2 { margin: 0 0 2px; font-size: 18px; color: #ff4fd8; letter-spacing: .04em }
.who { color: #b9a6cc; font-size: 13px; margin-bottom: 12px }
.stage { position: relative; height: 340px; display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; overflow: hidden;
  border-radius: 10px; background: linear-gradient(#1b0c2b, #0c0514) }
.lane { position: relative; border-left: 1px solid #2a1840 }
.lane:first-child { border-left: 0 }
.line { position: absolute; left: 0; right: 0; bottom: 34px; height: 3px; background: #ffcf3a; box-shadow: 0 0 12px #ffcf3a }
.target { position: absolute; bottom: 18px; left: 50%; transform: translateX(-50%); font-size: 26px; color: #5d4677 }
.target.hit { color: #ffcf3a }
.step { position: absolute; left: 50%; transform: translate(-50%, 50%); font-size: 28px; color: #ff4fd8; text-shadow: 0 0 10px #ff4fd8 }
.bar { display: flex; justify-content: space-between; margin-top: 10px; font-size: 14px }
.grade { min-width: 6em; text-align: center; font-weight: 800; letter-spacing: .1em }
.grade.perfect { color: #ffcf3a } .grade.good { color: #7affc6 } .grade.miss { color: #ff6b6b }
.end { text-align: center; padding: 30px 0 }
.end b { display: block; font-size: 26px; margin-bottom: 6px }
.hint { color: #b9a6cc; font-size: 12px; margin-top: 10px; text-align: center }
`

export function openDanceOff({ root = document.body, off, title = 'Dance-off', rival = 'The other dancer', event = () => {}, now = () => performance.now(), onDone = () => {} } = {}) {
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.innerHTML = `<style>${CSS}</style><div class="wrap" role="dialog" aria-label="${title}"><div class="card">
    <h2></h2><div class="who"></div><div class="stage">${LANES.map((l) => `<div class="lane" data-lane="${l}"><div class="target">${ARROW[l]}</div></div>`).join('')}<div class="line"></div></div>
    <div class="bar"><span class="score">0</span><span class="grade" aria-live="polite"></span><span class="combo"></span></div>
    <div class="hint">Arrow keys or W A S D on the beat · Esc to walk off</div></div></div>`
  root.append(host)
  const $ = (s) => shadow.querySelector(s)
  $('h2').textContent = title
  $('.who').textContent = 'Against ' + rival
  const lanes = Object.fromEntries(LANES.map((l) => [l, shadow.querySelector(`[data-lane="${l}"]`)]))
  const els = off.chart.map((c) => {
    const d = document.createElement('div')
    d.className = 'step'; d.textContent = ARROW[c.key]
    lanes[c.key].append(d)
    return d
  })
  const t0 = now()
  const clock = () => (now() - t0) / 1000
  let closed = false, done = false, raf = 0
  event('dance-start')
  const show = (g) => {
    if (!g) return
    const el = $('.grade'); el.className = 'grade ' + g; el.textContent = g.toUpperCase()
  }
  function draw() {
    if (closed || done) return
    const t = clock(), h = $('.stage').clientHeight || 340
    for (const m of off.frame(t)) show('miss')
    off.chart.forEach((c, i) => {
      const ahead = c.t - t, el = els[i]
      if (c.played || ahead > AHEAD || ahead < -0.3) { el.style.display = 'none'; return }
      el.style.display = ''
      el.style.bottom = 34 + (ahead / AHEAD) * (h - 40) + 'px'
    })
    $('.score').textContent = off.score
    $('.combo').textContent = off.combo > 2 ? '×' + off.combo : ''
    const r = off.result(t)
    if (r) return finish(r)
    raf = requestAnimationFrame(draw)
  }
  function finish(r) {
    done = true
    event(r.won ? 'dance-win' : 'dance-lose')
    $('.stage').replaceChildren(Object.assign(document.createElement('div'), { className: 'end' }))
    $('.stage').style.display = 'block'
    const end = $('.end')
    end.innerHTML = '<b></b><span></span>'
    end.firstChild.textContent = r.won ? 'You win!' : 'They win'
    end.lastChild.textContent = `${r.score} to ${r.rival}` + (r.prize ? ` · R${r.prize}` : '') + ` · best run ${r.best}`
    $('.hint').textContent = 'Enter or Esc to go back'
    host.result = r
  }
  function close() {
    if (closed) return
    closed = true
    cancelAnimationFrame(raf)
    removeEventListener('keydown', key, true)
    host.remove()
    onDone(done ? host.result : null)
  }
  function key(e) {
    if (closed) return
    e.stopImmediatePropagation(); e.preventDefault()
    if (e.code === 'Escape' || (done && e.code === 'Enter')) return close()
    const k = CODES[e.code]
    if (!k || done || e.repeat) return
    show(off.press(k, clock()))
    const tg = lanes[k].querySelector('.target')
    tg.classList.add('hit'); setTimeout(() => tg.classList.remove('hit'), 90)
  }
  addEventListener('keydown', key, true)
  raf = requestAnimationFrame(draw)
  return { close }
}

export { KEYS }
