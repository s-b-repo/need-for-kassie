// The line under the street name, and the card in the middle of the screen. About three hundred places in
// the game say something. They used to write over each other, so a new rank was gone the moment a fine came
// in. Here a line stays long enough to be read, the others wait their turn, money that comes in together
// goes on one line, and the last forty are kept for the Log page of the menu.
//
//   const toasts = createToasts({ show, now, money, stamp })
//     show(text, more, cut)   puts a line on the screen ('' clears it); more is how many are waiting, cut that
//                        it answers a click in a menu (see say)
//     now()              seconds on the session's clock (it stands still while the game is paused)
//     money(n)           how an amount is written
//     stamp()            what the log keeps with a line: the game's day and time
//   toasts.say(text, seconds = 4, { key, level, cut })
//     key      lines with one key replace each other where they stand (countdowns, a clock ticking down)
//     level    'info' may be dropped when too many wait; 'story' never is; 'alarm' cuts in at once
//     cut      shows at once whatever is there, another alarm too: the answer to a click in a menu, where
//              the clock stands still and nothing would ever get its turn
//   toasts.paid(label, amount)   a money line; those within MERGE seconds of each other become one
//   toasts.frame()               once a frame: ends the line and brings on the next
//   toasts.log                   [{ text, level, at, stamp }], the oldest first
//
//   const cards = createCards({ show, hide, now })
//   cards.hit(title, sub, tone, seconds)      an arcade hit: the newest shows at once
//   cards.honour(title, sub, tone, seconds)   a rank, an honour, a first time: each has its turn, and no
//                                             hit covers it

const { max, min } = Math

export const MERGE = 1.2 // seconds within which money lines join up
export const KEEP = 40 // lines in the log
export const WAITING = 3 // lines that may wait before the oldest ordinary one is dropped
export const STALE = 9 // seconds after which an ordinary line that never got its turn is old news
export const HONOURS = 4 // cards that may wait
const PARTS = 3 // payments named on one line; the rest are counted

// How long a line has to itself before the next may take its place: about as long as it takes to read.
export const reading = (text) => min(5, max(1.4, String(text).length * 0.045))

export function createToasts({ show = () => {}, now = () => 0, money = (n) => 'R' + n, stamp = () => null } = {}) {
  let line = null // { text, level, key, seconds, at, since, until, sums, kept }
  const queue = [], log = []
  const write = () => show(line ? line.text : '', queue.length, !!line?.cut)
  function put(next) {
    line = next
    line.since = now()
    line.until = line.since + max(line.seconds, reading(line.text))
    write()
  }
  function keep(l) {
    l.kept = { text: l.text, level: l.level, at: l.at, stamp: stamp() }
    log.push(l.kept)
    if (log.length > KEEP) log.shift()
  }
  // The same line over again, or the next tick of a countdown, changes where it stands.
  function again(l, text, seconds) {
    l.text = l.kept.text = text
    l.seconds = seconds
    l.sums = null
    if (l !== line) return
    l.until = now() + seconds
    write()
  }
  function wait(l) {
    queue.push(l)
    while (queue.length > WAITING) {
      const i = queue.findIndex((q) => q.level === 'info')
      if (i < 0) break
      queue.splice(i, 1)
    }
    write()
  }
  // Works out when a line shows. Nothing on the screen, or what is there has been read: now.
  function enter(l) {
    const t = now()
    if (!line) return put(l)
    if (l.level === 'alarm' || l.cut) {
      // What it cuts off comes back afterwards, unless there was time to read it.
      if (!l.cut && line.level === 'alarm' && t - line.since < 1) return void queue.unshift(l)
      if (t - line.since < reading(line.text) && line.level !== 'alarm' && !line.cut) queue.unshift(line)
      return put(l)
    }
    if (!queue.length && t - line.since >= reading(line.text)) return put(l)
    wait(l)
  }
  function next() {
    const t = now()
    while (queue.length) {
      const l = queue.shift()
      if (l.level === 'info' && t - l.at > STALE) continue
      return put(l)
    }
    line = null
    write()
  }
  const joined = (sums) => {
    const by = new Map()
    for (const [label, n] of sums) { const b = by.get(label); if (b) { b.n += n; b.times++ } else by.set(label, { n, times: 1 }) }
    const parts = [...by].map(([label, b]) => label + (b.times > 1 ? ' ×' + b.times : '') + '  +' + money(b.n))
    const rest = parts.length - PARTS
    return parts.slice(0, PARTS).join('  ·  ') + (rest > 0 ? '  ·  and ' + rest + ' more' : '')
  }
  return {
    say(text, seconds = 4, { key = null, level = 'info', cut = false } = {}) {
      text = String(text ?? '')
      const t = now()
      if (!text) { if (line) next(); return }
      const same = (l) => (key !== null ? l.key === key : l.key === null && l.text === text)
      const old = line && same(line) ? line : queue.find(same)
      if (old && !(cut && old !== line)) return again(old, text, seconds)
      const l = { text, seconds, level, key, cut, at: t, sums: null }
      // Said in the same breath as the money it names: the line that tells the story is enough.
      const named = (m) => m.sums && t - m.paidAt < 0.25 && m.sums.every(([, n]) => text.includes(money(n)))
      if (line && named(line)) { keep(l); l.level = line.level === 'alarm' ? 'alarm' : level; return put(l) }
      const q = queue.findIndex(named)
      if (q >= 0) { keep(l); queue[q] = l; return }
      keep(l)
      enter(l)
    },
    paid(label, amount) {
      const t = now(), near = (l) => l.sums && t - l.paidAt <= MERGE
      const m = line && near(line) ? line : queue.find(near)
      if (m) {
        m.sums.push([label, amount])
        m.paidAt = t
        m.text = m.kept.text = joined(m.sums)
        if (m === line) { m.until = t + 4; write() }
        return
      }
      const l = { sums: [[label, amount]], paidAt: t, text: '', seconds: 4, level: 'info', key: null, at: t }
      l.text = joined(l.sums)
      keep(l)
      enter(l)
    },
    frame() {
      if (!line) return
      const t = now()
      if (queue.length ? t - line.since >= reading(line.text) : t > line.until) next()
    },
    clear() { queue.length = 0; line = null; write() },
    get text() { return line?.text ?? '' },
    get waiting() { return queue.length },
    get log() { return log.slice() },
  }
}

export function createCards({ show = () => {}, hide = () => {}, now = () => 0 } = {}) {
  let card = null
  const queue = []
  const put = (c) => { card = c; c.until = now() + c.seconds; show(c) }
  const honoured = () => card?.honour && now() < card.until
  return {
    hit(title, sub = '', tone = 'gold', seconds = 2.1) {
      if (!title || honoured()) return false
      put({ title, sub, tone, seconds, honour: false })
      return true
    },
    honour(title, sub = '', tone = 'gold', seconds = 3.4) {
      if (!title) return
      const c = { title, sub, tone, seconds, honour: true }
      if (!honoured()) return put(c)
      queue.push(c)
      if (queue.length > HONOURS) queue.shift()
    },
    frame() {
      if (!card || now() <= card.until) return
      card = null
      if (queue.length) put(queue.shift())
      else hide()
    },
    get card() { return card },
    get waiting() { return queue.length },
    clear() { queue.length = 0; if (card) { card = null; hide() } },
  }
}
