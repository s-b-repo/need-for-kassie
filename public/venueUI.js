// The inside of a venue as a panel, until the walk-in sets exist (on foot: world.js; sets: the Blender
// session; the massage parlour will only ever be this panel). Keyboard: 1-9 order, T tip (strip), D dance-off
// (club, once a visit: danceUI.js), Esc leaves.
// Its own shadow root, so the game's styles do not reach it.
//
//   const v = createVisit(kind, { wallet, blood, rating, hour, day, members })   // venues.js
//   openVenue({ root, visit: v, suburb, blood, voice, onEffect, onCharge, onClose })
//     voice(id)        play a voice line by id (soundstage.js stage.scene); called with null to stop
//     onEffect(id)     an effect to start now, e.g. 'mellow': inventory.js inv.start(id)
//     onItem(id)       an item bought to take away (inventory.js id, e.g. 'quart'); return false if it does not fit
//     onCharge(law)    a KSS raid: venues.js LAWS id; the visit ends
//     event(name)      soundstage.js stage.event, for the dance-off's MC ('dance-start', 'dance-win', 'dance-lose')
//     onClose(result)  { minutes, spent, drinks } from visit.leave(): advance the clock by `minutes`. The panel
//                      has already stepped `blood` through that time (and started any edible that came due).
//   -> { close() }
import { KINDS, impair } from './venues.js'
import { createDanceOff } from './dance.js'
import { openDanceOff } from './danceUI.js'

const CSS = `
:host { all: initial }
.wrap { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; background: rgba(4, 6, 10, .72);
  font: 15px/1.45 system-ui, sans-serif; color: #e9eef5 }
.card { width: min(560px, 92vw); max-height: 88vh; overflow: auto; background: #10151d; border: 1px solid #2a3442;
  border-radius: 14px; padding: 22px 24px; box-shadow: 0 20px 60px rgba(0,0,0,.5) }
.sign { display: inline-block; padding: 4px 10px; border-radius: 4px; font-weight: 800; letter-spacing: .08em; font-size: 13px }
.where { color: #8b98aa; font-size: 12px; letter-spacing: .1em; text-transform: uppercase; margin-left: 10px }
.text { margin: 16px 0 14px; min-height: 2.9em }
.state { color: #8b98aa; font-size: 12px; margin-bottom: 12px }
.menu { display: grid; grid-template-columns: 1fr 1fr; gap: 8px }
button { all: unset; cursor: pointer; display: flex; justify-content: space-between; gap: 10px; padding: 9px 12px;
  border-radius: 8px; background: #1a222e; border: 1px solid #2a3442; font-size: 14px }
button:hover, button:focus-visible { border-color: #ffcf3a; outline: none }
button small { color: #ffcf3a; white-space: nowrap }
button[disabled] { opacity: .4; cursor: default }
.row { display: flex; gap: 8px; margin-top: 12px; flex-wrap: wrap }
.leave { background: #2a1820; border-color: #4a2a35 }
.fade { position: fixed; inset: 0; background: #000; display: grid; place-items: center; padding: 10vw; text-align: center;
  font-size: 18px; color: #d8dee8; opacity: 0; transition: opacity .8s }
.fade.on { opacity: 1 }
`

export function openVenue({ root = document.body, visit, suburb = '', blood = null, voice = () => {}, onEffect = () => {}, onItem = () => true, onCharge = () => {}, event = () => {}, onClose = () => {} } = {}) {
  const k = KINDS[visit.kind]
  const host = document.createElement('div')
  const shadow = host.attachShadow({ mode: 'open' })
  shadow.innerHTML = `<style>${CSS}</style><div class="wrap" role="dialog" aria-label="${k.name}"><div class="card">
    <span class="sign"></span><span class="where"></span><p class="text" aria-live="polite"></p><div class="state"></div>
    <div class="menu"></div><div class="row"></div></div></div>`
  root.append(host)
  const $ = (s) => shadow.querySelector(s)
  const colours = { tavern: ['#1f4d2b', '#ffd84a'], pub: ['#2b2118', '#f2d29b'], club: ['#14071f', '#ff4fd8'], cannabis: ['#0f3d1e', '#c6ff7a'], strip: ['#2a0a1a', '#ff7ab6'], parlour: ['#2b1d12', '#ffd9a8'] }[visit.kind] ?? ['#222', '#fff']
  Object.assign($('.sign').style, { background: colours[0], color: colours[1] })
  $('.sign').textContent = k.sign
  $('.where').textContent = suburb
  let closed = false, busy = false, raided = false, danceOff = null, fadeTimer = null
  const say = (r) => { $('.text').textContent = r.text ?? ''; if (r.line) voice(r.line) }
  const state = () => {
    const im = blood ? impair(blood.bac) : null
    $('.state').textContent = (visit.spent ? `Spent R${visit.spent}` : '') + (im?.level ? `${visit.spent ? ' · ' : ''}You feel: ${im.label.toLowerCase()}` : '')
  }
  function close() {
    if (closed) return
    closed = true
    if (fadeTimer) { clearTimeout(fadeTimer); fadeTimer = null }
    const activeDance = danceOff
    danceOff = null
    activeDance?.close?.()
    removeEventListener('keydown', key, true)
    host.remove()
    const r = visit.leave()
    voice(r.line)
    onClose(r)
  }
  function fade(text) {
    busy = true
    const f = document.createElement('div')
    f.className = 'fade'; f.textContent = text
    shadow.append(f)
    requestAnimationFrame(() => f.classList.add('on'))
    return new Promise((done) => {
      fadeTimer = setTimeout(() => {
        if (closed) return done()
        f.classList.remove('on')
        fadeTimer = setTimeout(() => {
          fadeTimer = null
          f.remove()
          busy = false
          done()
        }, 800)
      }, 3200)
    })
  }
  function leaveOnly(label = 'Back to the car') {
    $('.menu').replaceChildren()
    const b = document.createElement('button'); b.className = 'leave'; b.textContent = label; b.onclick = close
    $('.row').replaceChildren(b)
    b.focus()
  }
  async function order(id) {
    if (busy || closed || raided) return
    const r = visit.order(id)
    if (r.ok && blood) for (const e of blood.step((r.minutes ?? 0) / 60)) onEffect(e)
    if (r.fade) { voice(r.line); await fade(r.text); if (closed) return; $('.text').textContent = '' } else say(r)
    if (r.effect) onEffect(r.effect)
    if (r.give && onItem(r.give) === false) $('.text').textContent = 'No room in the car for it. They keep your money anyway.'
    if (r.raid) { raided = true; onCharge(r.law); leaveOnly('Go with them'); return }
    state()
  }
  function tip(n) {
    if (busy || closed || raided) return
    const r = visit.tip(n)
    if (r?.ok && blood) for (const e of blood.step((r.minutes ?? 2) / 60)) onEffect(e)
    say(r); state()
  }
  function inside() {
    const items = visit.menu()
    $('.menu').replaceChildren(...items.map((m, i) => {
      const b = document.createElement('button')
      b.innerHTML = `<span></span><small></small>`
      b.firstChild.textContent = (i < 9 ? i + 1 + '  ' : '') + m.name
      b.lastChild.textContent = 'R' + m.price
      b.onclick = () => order(m.id)
      return b
    }))
    const row = []
    if (visit.kind === 'strip') for (const n of [20, 50, 200]) {
      const b = document.createElement('button'); b.innerHTML = `<span>Tip the stage</span><small>R${n}</small>`; b.onclick = () => tip(n); row.push(b)
    }
    if (visit.kind === 'club' && !dancedOnce) {
      const b = document.createElement('button'); b.innerHTML = '<span>Dance-off  (D)</span><small>win cash</small>'; b.onclick = dance; row.push(b)
    }
    const out = document.createElement('button'); out.className = 'leave'; out.textContent = 'Leave  (Esc)'; out.onclick = close
    row.push(out)
    $('.row').replaceChildren(...row)
    state()
  }
  let dancedOnce = false
  function dance() {
    if (busy || closed || raided || dancedOnce) return
    const d = visit.dance()
    if (!d) return
    // Six minutes on the floor: the drinks keep working (venues.js dance() adds them to the visit).
    if (blood) for (const e of blood.step((d.minutes ?? 6) / 60)) onEffect(e)
    dancedOnce = busy = true
    const handle = openDanceOff({
      root, title: 'Dance-off at the club', rival: d.rival, event,
      off: createDanceOff({ seed: d.seed, skill: d.skill }),
      onDone(r) {
        danceOff = null
        busy = false
        if (closed) return
        const paid = visit.danced(r)
        $('.text').textContent = !r ? 'You walk off the floor. Nobody saw. Everybody saw.'
          : paid.ok ? `The floor is yours. R${paid.prize} from the MC.` : 'Not tonight. The crowd claps you off anyway.'
        inside(); state()
      },
    })
    if (busy && !closed) danceOff = handle
  }
  function key(e) {
    if (closed || danceOff) return
    e.stopImmediatePropagation()
    if (busy) return
    if (e.code === 'Escape') { e.preventDefault(); close(); return }
    if (!visit.inside || raided) return
    const n = /^Digit([1-9])$/.exec(e.code)
    if (n) { const m = visit.menu()[+n[1] - 1]; if (m) { e.preventDefault(); order(m.id) } }
    if (e.code === 'KeyT' && visit.kind === 'strip') tip(50)
    if (e.code === 'KeyD' && visit.kind === 'club') { e.preventDefault(); dance() }
  }
  addEventListener('keydown', key, true)
  const door = visit.enter()
  say(door)
  if (door.ok) inside()
  else leaveOnly()
  return { close }
}
