// Drives soundstage.js by hand: every effect, every event, every line, and a chase you can dial up.
import { createSoundstage, EVENTS, RATINGS } from './soundstage.js'

const $ = (id) => document.getElementById(id)
const button = (text, click) => {
  const b = document.createElement('button')
  b.textContent = text
  b.onclick = click
  return b
}
let audio = null, stage = null, last = performance.now()
const VIA = { 'police-stop': 'hailer', 'police-chase': 'hailer' }

function build() {
  stage?.dispose()
  const mine = (stage = createSoundstage({ audio, host: document.body, chaseMusic: true, musicEnabled: () => $('chase-music').checked }))
  mine.ready.then((ok) => {
    if (stage !== mine) return
    $('scanner').checked = stage.scanner
    $('state').textContent = !ok ? 'could not load /assets/soundstage.json' : (audio ? 'sound on' : 'sound off (subtitles only)') + '  ·  ' +
      stage.sounds.length + ' effects, ' + stage.lines.length + ' lines, ' + stage.lines.filter((l) => l.audio).length + ' recorded'
    if (ok) fill()
  })
}
$('scanner').onchange = () => {
  if (stage) stage.scanner = $('scanner').checked
}

function fill() {
  $('effects').replaceChildren(...stage.sounds.map((name) => button(name, () => stage.play(name))))
  const extra = ['crash 4', 'crash 8', 'crash 12', 'pothole', 'job-start taxi']
  $('events').replaceChildren(
    ...extra.map((label) => button(label, () => {
      const [name, arg] = label.split(' ')
      stage.event(name, name === 'crash' ? { strength: +arg } : name === 'pothole' ? { depth: 0.3 } : { id: arg })
    })),
    ...Object.keys(EVENTS).map((name) => button(name, () => stage.event(name))),
  )
  $('ratings').replaceChildren(...RATINGS.map((r) => {
    const b = button(r, () => {
      stage.rating = r
      try { localStorage.setItem('kassie-voice-rating', r) } catch {}
      fill()
    })
    b.setAttribute('aria-pressed', stage.rating === r)
    return b
  }))
  const rows = stage.lines.map((l) => {
    const tr = document.createElement('tr')
    for (const [text, cls] of [[l.cues.join(', ')], [l.speaker + ' · ' + l.language], [l.text], [l.english], [l.rating, l.rating], [l.audio ? 'recorded' : 'subtitle only']]) {
      const td = document.createElement('td')
      td.textContent = text
      if (cls) td.className = cls
      tr.append(td)
    }
    tr.style.cursor = 'pointer'
    tr.onclick = () => {
      const cue = l.cues[0]
      // A line said over the air: KSS or private security radio, and the scanner's own traffic.
      const via = /radio$/.test(l.speaker) || cue.startsWith('scanner-') ? 'radio' : VIA[cue]
      stage.speak(cue, { via, rank: Infinity, id: l.id })
    }
    return tr
  })
  const head = document.createElement('tr')
  for (const h of ['When', 'Who', 'Line', 'Meaning', 'Rating', 'Audio']) { const th = document.createElement('th'); th.textContent = h; head.append(th) }
  $('lines').replaceChildren(head, ...rows)
}

$('start').onclick = () => {
  if (!audio && window.AudioContext) {
    audio = new AudioContext()
    build()
  }
  audio?.resume()
  $('start').textContent = 'Sound started'
}
for (const id of ['heat', 'speed']) $(id).oninput = () => { $(id + '-value').textContent = $(id).value }

function tick(t) {
  const dt = Math.min(0.1, (t - last) / 1000)
  last = t
  stage?.frame({ on: true, dt, heat: +$('heat').value, speed: +$('speed').value, slip: +$('slip').value, near: $('near').checked, seen: $('near').checked, air: $('air').checked, scanner: $('scanner').checked })
  requestAnimationFrame(tick)
}
build()
requestAnimationFrame(tick)
window.soundTest = { get stage() { return stage }, get audio() { return audio } }
