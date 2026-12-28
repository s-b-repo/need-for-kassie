// One queue for everybody who texts Sbu out of the blue: the people at his fronts, a network that wants a favour, a
// crew with a contract. Nobody reads three texts at once, so one waits for an answer at a time, the next one keeps
// its place until the street is calm, and what is no longer true when its turn comes is never sent.
//
//   const inbox = createInbox({ now, calm, busy, send, close })
//     now()    seconds of play        calm()  nothing is going on that a text would talk over
//     busy()   somebody else's text waits for an answer (a job offer, a hold-up)
//     send(from, text, replies, onAnswer) → id     close(id)   casework.js text() and close()
//   inbox.put({ key, from, text, replies, ttl, wait, urgent, ok, pass }) → true when it was taken on
//     key       one text a key, waiting or on the screen
//     text      the words, or a function that makes them when it is sent (a deadline moves on)
//     replies   [{ label, fn }], three at most; none: it is only told
//     ttl       seconds to answer (90)    wait   seconds it may wait for its turn (300)
//     urgent    goes to the front, and does not wait for the gap between two texts
//     ok()      still true when its turn comes?    pass()   no answer in time, or it never got its turn
//   inbox.drop(key)      it is over: no pass()     inbox.has(key), inbox.waiting (one is on the phone), inbox.length
//   inbox.frame(dt)      a few times a second is enough    inbox.clear()
export const GAP = 30, TTL = 90, WAIT = 300, MOST = 6

export function createInbox({ now = () => 0, calm = () => true, busy = () => false, send = () => 0, close = () => {} } = {}) {
  const queue = []
  let open = null, quiet = 0
  const run = (fn) => { try { return fn?.() } catch (e) { console.error('inbox', e) } }
  function post(m) {
    const text = typeof m.text === 'function' ? m.text() : m.text
    if (!m.replies.length) { send(m.from, text); quiet = now() + GAP; return }
    const mine = open = { ...m, until: now() + m.ttl, id: null }
    mine.id = send(m.from, text, m.replies.map((r, i) => ({ id: String(i), text: r.label })), (choice) => {
      if (open !== mine) return
      open = null
      quiet = now() + GAP
      run(m.replies[+choice]?.fn)
    })
  }
  return {
    put({ key, from = '', text = '', replies = [], ttl = TTL, wait = WAIT, urgent = false, ok = null, pass = null } = {}) {
      if (!key || !text || open?.key === key || queue.some((m) => m.key === key) || queue.length >= MOST) return false
      const m = { key, from, text, replies: replies.slice(0, 3), ttl, urgent, ok, pass, gone: now() + wait }
      if (urgent) queue.unshift(m)
      else queue.push(m)
      return true
    },
    drop(key) {
      const i = queue.findIndex((m) => m.key === key)
      if (i >= 0) queue.splice(i, 1)
      if (open?.key === key) { const { id } = open; open = null; quiet = now() + GAP; close(id) }
    },
    frame() {
      const t = now()
      if (open && t > open.until) { const m = open; open = null; quiet = t + GAP; close(m.id); run(m.pass) }
      for (let i = queue.length - 1; i >= 0; i--) if (t > queue[i].gone) run(queue.splice(i, 1)[0].pass)
      if (open || !queue.length || !calm() || busy()) return
      if (t < quiet && !queue[0].urgent) return
      const m = queue.shift()
      if (m.ok && !run(m.ok)) return
      post(m)
    },
    has: (key) => open?.key === key || queue.some((m) => m.key === key),
    get waiting() { return !!open },
    get length() { return queue.length },
    clear() { queue.length = 0; if (open) { close(open.id); open = null } },
  }
}
