// Sbu's phone: texts from people he knows (investigation.js), as a small HUD in its own shadow root.
// A new text slides in at the edge of the screen and goes again; Y opens the phone on the latest few;
// a text that wants an answer is answered with 1, 2 or 3 while it is showing. Nothing marks a text as
// odd: noticing that is the player's job.
//
//   const phone = createPhone({ root, inbox, onReply, onRead, enabled, taken, side })
//     root      where to put it (the HUD root; document.body by default)
//     inbox     () => messages, oldest first: [{ id, from, text, weird, replies, answered, read }]
//               (investigation.js inv.inbox)
//     onReply   (id, choice) => void: the player answered (feed it to inv.reply and pass its news back)
//     onRead    (id) => void: a text was seen in the open phone (inv.read)
//     enabled   () => boolean: false while a story choice, cut scene or menu has the keys (story.js uses
//               the digits too); the phone then ignores keys but still shows texts
//     taken     () => boolean: true while a question on the HUD has the keys 1 to 3 (prompts.js, a street
//               call): a text that slid in leaves them alone, and can still be answered with the phone open
//     spare     () => boolean: true while Y does something else when there is nothing new on the phone (a
//               callout online): the phone then takes it only when it is open or a text waits
//     side      'right' (default) or 'left'
//   phone.notify(message)   a new text: slide it in (and keep it until answered, if it wants an answer)
//   phone.open() / close() / toggle() / refresh() / dispose()
//   phone.isOpen, phone.el, phone.asking (a text on the screen waits for 1, 2 or 3)
//
// Keys, taken only while the phone or a text with replies is showing, and only when enabled():
//   Y toggles the phone; 1-3 answer the newest unanswered text; Escape closes an open phone.
import { cast } from './saga.js'

export const SHOW = 7 // seconds a text stays when it needs no answer
export const HOLD = 16 // seconds a text that wants an answer stays
export const LATEST = 8 // texts in the open phone

const CSS = `
:host { all: initial; }
.ph { position: fixed; bottom: 14rem; z-index: 40; width: min(22rem, 86vw); font-family: Space, 'Space Grotesk', system-ui, sans-serif; color: #e9edf2; pointer-events: none; }
.ph.right { right: 1.1rem; } .ph.left { left: 1.1rem; }
.ph-toast, .ph-open { pointer-events: auto; background: #0d1118ee; border: 1px solid #ffffff22; border-radius: 0.9rem; box-shadow: 0 0.6rem 1.8rem #0008; }
.ph-toast { padding: 0.7rem 0.85rem; transform: translateY(1rem); opacity: 0; transition: transform 0.35s ease, opacity 0.35s ease; }
.ph-toast.in { transform: none; opacity: 1; }
.ph-head { display: flex; align-items: baseline; gap: 0.5rem; font-size: 0.72rem; letter-spacing: 0.08em; text-transform: uppercase; color: #8f9aa6; }
.ph-head b { font: 600 0.95rem Barlow, 'Barlow Condensed', sans-serif; letter-spacing: 0.04em; text-transform: none; }
.ph-text { margin: 0.3rem 0 0; font-size: 0.92rem; line-height: 1.4; }
.ph-replies { margin: 0.55rem 0 0; display: grid; gap: 0.3rem; }
.ph-replies button { all: unset; cursor: pointer; display: grid; grid-template-columns: 1.4rem 1fr; gap: 0.4rem; align-items: baseline; font-size: 0.85rem; line-height: 1.3; padding: 0.3rem 0.45rem; border-radius: 0.45rem; background: #ffffff0d; }
.ph-replies button:hover, .ph-replies button:focus-visible { background: #ffba2633; }
.ph-replies small { grid-column: 2; font-size: 0.72rem; color: #9fb0c4; }
.ph-replies kbd { font: 600 0.8rem Barlow, 'Barlow Condensed', sans-serif; color: #ffba26; }
.ph-open { padding: 0.8rem; max-height: 60vh; overflow: auto; display: grid; gap: 0.55rem; }
.ph-open h2 { margin: 0 0 0.2rem; font: 600 0.8rem Barlow, 'Barlow Condensed', sans-serif; letter-spacing: 0.16em; text-transform: uppercase; color: #8f9aa6; display: flex; justify-content: space-between; }
.ph-msg { justify-self: start; max-width: 88%; background: #1b2230; border-radius: 0.7rem 0.7rem 0.7rem 0.2rem; padding: 0.45rem 0.6rem; }
.ph-msg .ph-head b { font-size: 0.85rem; }
.ph-mine { justify-self: end; max-width: 80%; background: #2a4d7a; border-radius: 0.7rem 0.7rem 0.2rem 0.7rem; padding: 0.45rem 0.6rem; font-size: 0.88rem; line-height: 1.35; }
.ph-badge { pointer-events: auto; justify-self: end; margin-top: 0.4rem; font: 600 0.8rem Barlow, 'Barlow Condensed', sans-serif; letter-spacing: 0.06em; background: #ffba26; color: #0d1118; border-radius: 1rem; padding: 0.2rem 0.6rem; }
.ph-stack { display: grid; }
@media (prefers-reduced-motion: reduce) { .ph-toast { transition: none; } }
`

const el = (tag, cls, text) => {
  const e = document.createElement(tag)
  if (cls) e.className = cls
  if (text != null) e.textContent = text
  return e
}
const colourOf = (name) => cast[name]?.colour ?? '#e9edf2'

export function createPhone({ root = null, inbox = () => [], onReply = null, onRead = null, enabled = () => true, taken = () => false, spare = () => false, side = 'right' } = {}) {
  const host = el('div', 'phone-host')
  const shadow = host.attachShadow({ mode: 'open' })
  const style = el('style')
  style.textContent = CSS
  const wrap = el('div', 'ph ' + (side === 'left' ? 'left' : 'right'))
  wrap.setAttribute('role', 'log')
  wrap.setAttribute('aria-live', 'polite')
  wrap.setAttribute('aria-label', 'Phone')
  const stack = el('div', 'ph-stack')
  const badge = el('div', 'ph-badge')
  badge.style.display = 'none'
  wrap.append(stack, badge)
  shadow.append(style, wrap)
  ;(root ?? document.body).append(host)

  let open = false, toast = null, toastFor = null, timer = null, alive = true, justAnswered = null
  const list = () => (typeof inbox === 'function' ? inbox() : []) ?? []
  // The newest text still waiting for an answer, if any.
  const pending = () => [...list()].reverse().find((m) => m.replies?.length && !m.answered) ?? null

  function replies(m) {
    const box = el('div', 'ph-replies')
    m.replies.slice(0, 3).forEach((r, i) => {
      const b = el('button')
      b.type = 'button'
      b.append(el('kbd', '', String(i + 1)), el('span', '', r.text))
      if (r.hint) b.append(el('small', '', r.hint))
      b.addEventListener('click', () => answer(m, i))
      box.append(b)
    })
    return box
  }
  function head(m) {
    const h = el('div', 'ph-head')
    const name = el('b', '', m.from)
    name.style.color = colourOf(m.from)
    h.append(name, el('span', '', 'text'))
    return h
  }
  function badgeNow() {
    const n = list().filter((m) => !m.read).length
    badge.textContent = n ? `${n} new · Y` : ''
    badge.style.display = n && !open && !toast ? '' : 'none'
  }
  function hideToast() {
    clearTimeout(timer)
    if (toast) toast.remove()
    toast = null
    toastFor = null
    badgeNow()
  }
  function notify(m) {
    if (!alive || !m) return
    if (open) return refresh()
    hideToast()
    toast = el('div', 'ph-toast')
    toastFor = m
    toast.append(head(m), el('p', 'ph-text', m.text))
    if (m.replies?.length && !m.answered) toast.append(replies(m))
    stack.append(toast)
    const t = toast
    ;(typeof requestAnimationFrame === 'function' ? requestAnimationFrame : (f) => f())(() => t.classList?.add('in'))
    timer = setTimeout(hideToast, (m.replies?.length && !m.answered ? HOLD : SHOW) * 1000)
    badgeNow()
  }
  function refresh() {
    if (!alive) return
    if (!open) return badgeNow()
    stack.textContent = ''
    const box = el('div', 'ph-open')
    const title = el('h2')
    title.append(el('span', '', 'Messages'), el('span', '', 'Y to close'))
    box.append(title)
    const waiting = pending()
    // The latest few, plus the text waiting for an answer and the one just answered, however old.
    const shown = list().filter((m, i, all) => i >= all.length - LATEST || m.id === waiting?.id || m.id === justAnswered)
    for (const m of shown) {
      const bubble = el('div', 'ph-msg')
      bubble.append(head(m), el('p', 'ph-text', m.text))
      if (waiting && m.id === waiting.id) bubble.append(replies(m))
      box.append(bubble)
      if (m.answered) {
        const said = m.replies?.find((r) => r.id === m.answered)
        if (said) box.append(el('div', 'ph-mine', said.text))
      }
    }
    // Opening the phone reads everything, older texts too, so the badge clears.
    for (const m of list()) if (!m.read) onRead?.(m.id)
    if (!shown.length) box.append(el('p', 'ph-text', 'No messages.'))
    stack.append(box)
    // Newest at the bottom, in view; a text waiting for an answer is brought into view instead.
    const ask = waiting && box.querySelector?.('.ph-replies')
    if (ask?.scrollIntoView) ask.scrollIntoView({ block: 'nearest' })
    else box.scrollTop = box.scrollHeight ?? 0
    badgeNow()
  }
  function answer(m, i) {
    const r = m?.replies?.[i]
    if (!r || m.answered) return
    justAnswered = m.id
    // The toast goes first: answering can bring a reply (a confession, a shrug) that shows as a new one.
    hideToast()
    onReply?.(m.id, r.id)
    refresh()
  }
  function setOpen(v) {
    open = !!v
    if (open) hideToast()
    else stack.textContent = ''
    refresh()
  }
  // The digits answer only a text on screen: the open phone's waiting one, or the toast's own.
  const asked = () => (open ? pending() : toastFor?.replies?.length && !toastFor.answered ? toastFor : null)
  const keys = (e) => {
    if (!alive || !enabled()) return
    const digit = ['Digit1', 'Digit2', 'Digit3', 'Numpad1', 'Numpad2', 'Numpad3'].indexOf(e.code)
    let mine = false
    if (e.code === 'KeyY') mine = open || !!toast || list().some((m) => !m.read) || !spare()
    else if (e.code === 'Escape' && open) mine = true
    if (digit >= 0 && asked() && (open || !taken())) mine = true
    if (!mine) return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (e.type !== 'keydown' || e.repeat) return
    if (e.code === 'KeyY') setOpen(!open)
    else if (e.code === 'Escape') setOpen(false)
    else answer(open ? pending() : toastFor, digit % 3)
  }
  addEventListener('keydown', keys, true)
  addEventListener('keyup', keys, true)
  badgeNow()

  return {
    el: host,
    get isOpen() { return open },
    get asking() { return !!asked() },
    notify,
    refresh,
    open: () => setOpen(true),
    close: () => setOpen(false),
    toggle: () => setOpen(!open),
    dispose() {
      alive = false
      clearTimeout(timer)
      removeEventListener('keydown', keys, true)
      removeEventListener('keyup', keys, true)
      host.remove()
    },
  }
}
