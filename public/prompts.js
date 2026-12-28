// One question at a time. A passenger, an officer at the window, a rival at the robots: whoever wants an
// answer from Sbu asks here. The card shows the question with up to three answers on the keys 1, 2 and 3,
// and the next question waits for it. Driving on is an answer too: a question nobody answers in time takes
// its pass().
//
//   const prompts = createPrompts({ now, taken })
//     now()     seconds on the session's clock
//     taken()   true while somebody else has the answer keys: a street call (freewill.js) or a text that
//               wants a reply (phone.js). Nothing new is shown until they are free
//   prompts.ask({ id, who, text, options, seconds, wait, urgent, colour, pass }) → true when it was taken on
//     id        an id already showing or waiting is not asked twice
//     options   [{ label, note, side, can, fn }], three at most
//                 note   small text on the right (a price); side  its colour: heart, hustle, chaos, duty
//                 can()  false: greyed out, the key does nothing   fn()  what the answer does; a string it
//                 returns is what came of it, shown in the card for SAID seconds
//     seconds   to answer in (14)     wait  seconds it may wait to be asked (20)
//     urgent    goes to the front of those waiting     colour  of the name
//     pass()    nobody answered, or it never got its turn; may return a string as fn() does
//   prompts.answer(i)     0 to 2; true when something was answered
//   prompts.close(id)     that question is over (they drove off): no pass()
//   prompts.clear()       all of them, without pass(): a race starts, the world closes
//   prompts.frame(dt, held)   held: time stands still for the question on the card
//   prompts.current, prompts.left (0 to 1), prompts.said, prompts.asking (the keys 1 to 3 are taken)
//
//   const card = createPromptCard(box, prompts, { el, button })   draws it into box, once a frame: card.frame()

const { max, min } = Math

export const SECONDS = 14, WAIT = 20, SAID = 4.5, QUEUE = 4

export function createPrompts({ now = () => 0, taken = () => false } = {}) {
  let current = null, said = null
  const queue = []
  const tell = (q, text) => { said = typeof text === 'string' && text ? { who: q.who, text, colour: q.colour, side: q.chose ?? '', until: now() + SAID } : null }
  const over = (q) => { let text; try { text = q.pass?.() } catch (e) { console.error('prompt', q.id, e) } return text }
  function next() {
    while (queue.length && !current && !taken()) {
      const q = queue.shift()
      if (now() - q.at > q.wait) { over(q); continue }
      current = q
      q.left = q.seconds
      said = null
    }
  }
  return {
    ask({ id, who = '', text = '', options = [], seconds = SECONDS, wait = WAIT, urgent = false, colour = '', pass = null } = {}) {
      if (!id || !text || !options.length) return false
      if (current?.id === id || queue.some((q) => q.id === id) || queue.length >= QUEUE) return false
      const q = { id, who, text, options: options.slice(0, 3), seconds: max(1, seconds), wait, colour, pass, at: now(), left: seconds }
      if (urgent) queue.unshift(q)
      else queue.push(q)
      next()
      return true
    },
    answer(i) {
      const q = current, o = q?.options[i]
      if (!o || (o.can && !o.can())) return false
      current = null
      q.chose = o.side ?? ''
      let text
      try { text = o.fn?.() } catch (e) { console.error('prompt', q.id, e) }
      tell(q, text)
      return true
    },
    close(id) {
      const i = queue.findIndex((q) => q.id === id)
      if (i >= 0) queue.splice(i, 1)
      if (current?.id === id) current = null
    },
    clear() { queue.length = 0; current = said = null },
    frame(dt, held = false) {
      if (said && now() > said.until) said = null
      if (current) {
        if (held || (current.left -= dt) > 0) return
        const q = current
        current = null
        tell(q, over(q))
        return
      }
      for (let i = queue.length - 1; i >= 0; i--) if (now() - queue[i].at > queue[i].wait) over(queue.splice(i, 1)[0])
      // What came of the last answer is read before the next question covers it.
      if (!said) next()
    },
    has: (id) => current?.id === id || queue.some((q) => q.id === id),
    get current() { return current },
    get said() { return said },
    get left() { return current ? min(1, max(0, current.left / current.seconds)) : 0 },
    get asking() { return !!current },
    get waiting() { return queue.length },
  }
}

// The card on the HUD. It is drawn again only when the question, its answers or what came of it change.
export function createPromptCard(box, prompts, { el, button }) {
  let shown = null, bar = null, able = ''
  const open = (q) => q.options.map((o) => (o.can && !o.can() ? '0' : '1')).join('')
  return {
    frame() {
      const q = prompts.current, s = prompts.said, now = q ?? s
      const can = q ? open(q) : ''
      if (now === shown && can === able) { if (q && bar) bar.style.transform = 'scaleX(' + prompts.left + ')'; return }
      shown = now
      able = can
      bar = null
      box.hidden = !now
      if (!now) return
      const name = el('small', '', now.who)
      if (now.colour) name.style.color = now.colour
      if (!q) return box.replaceChildren(name, el('p', 'said ' + s.side, s.text))
      bar = el('i')
      box.replaceChildren(name, el('p', '', q.text), ...q.options.map((o, i) => {
        const b = button('', () => prompts.answer(i), o.side ?? 'hustle')
        b.disabled = can[i] === '0'
        b.append(el('kbd', '', String(i + 1)), el('span', '', o.label), el('em', '', o.note ?? ''))
        return b
      }), bar)
    },
  }
}
