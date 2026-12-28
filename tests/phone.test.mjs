// phone.js: Sbu's texts. A small stand-in DOM: plain elements in a shadow root, worked by keys.
import test from 'node:test'
import assert from 'node:assert/strict'

class Node {
  constructor(tag) { Object.assign(this, { tag, children: [], style: {}, attrs: {}, className: '', _text: '', listeners: {}, parent: null, classList: { add() {} } }) }
  get textContent() { return this._text }
  set textContent(v) { this._text = v; for (const c of this.children) c.parent = null; this.children = [] }
  append(...nodes) { for (const n of nodes) { n.parent?.children && (n.parent.children = n.parent.children.filter((c) => c !== n)); n.parent = this; this.children.push(n) } }
  attachShadow() { return (this.shadow = new Node('#shadow')) }
  setAttribute(k, v) { this.attrs[k] = v }
  addEventListener(type, f) { (this.listeners[type] ??= []).push(f) }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null }
}
const listeners = {}
globalThis.document = { createElement: (t) => new Node(t), body: new Node('body') }
globalThis.addEventListener = (type, f) => (listeners[type] ??= new Set()).add(f)
globalThis.removeEventListener = (type, f) => listeners[type]?.delete(f)
const press = (code) => {
  let stopped = false
  for (const type of ['keydown', 'keyup'])
    for (const f of [...(listeners[type] ?? [])]) f({ code, type, repeat: false, preventDefault() {}, stopImmediatePropagation() { stopped = true } })
  return stopped
}
const text = (n) => [n.textContent, ...n.children.map(text), n.shadow ? text(n.shadow) : ''].join(' ')
const find = (n, f) => (f(n) ? n : n.children.map((c) => find(c, f)).find(Boolean) ?? (n.shadow ? find(n.shadow, f) : null))

const { createPhone } = await import('../public/phone.js')
const { createInvestigation } = await import('../public/investigation.js')

test('a text slides in and can be answered with a digit; plain texts leave the digits alone', () => {
  const root = new Node('hud')
  const box = [
    { id: 1, from: 'Lucky', text: 'some oke was asking about u', read: false },
  ]
  const replies = []
  const phone = createPhone({ root, inbox: () => box, onReply: (id, c) => replies.push([id, c]) })
  phone.notify(box[0])
  assert.match(text(root), /some oke was asking/)
  assert.equal(press('Digit1'), false, 'no answer wanted: the digit goes to the game')
  box.push({ id: 2, from: 'Zee Dube', text: 'Hey Sibusiso. Where are you sleeping?', weird: true, read: false,
    replies: [{ id: 'honest', text: 'At Auntie\u2019s.' }, { id: 'lie', text: 'Durban.' }, { id: 'ask', text: 'Since when Sibusiso?' }] })
  phone.notify(box[1])
  assert.match(text(root), /Durban/)
  assert.ok(!/weird|odd|suspicious/i.test(text(root)), 'nothing gives the game away')
  assert.equal(press('Digit2'), true)
  assert.deepEqual(replies, [[2, 'lie']])
  box[1].answered = 'lie'
  assert.equal(press('Digit3'), false, 'answered: digits are free again')
  phone.dispose()
  assert.equal(root.children.length, 0)
  assert.equal(press('KeyY'), false, 'disposed phones take no keys')
})

test('Y opens the latest texts, marks them read and shows what Sbu answered; disabled while a story has the keys', () => {
  const root = new Node('hud')
  let locked = false
  const inv = createInvestigation(undefined, { random: () => 0.3 })
  inv.note('shot-person'); inv.note('shot-unit')
  for (let t = 0; t < 3000; t += 1) inv.frame(1, { docket: 5 })
  assert.ok(inv.inbox.length > 2)
  const phone = createPhone({ root, inbox: () => inv.inbox, onReply: (id, c) => inv.reply(id, c), onRead: (id) => inv.read(id), enabled: () => !locked })
  locked = true
  assert.equal(press('KeyY'), false)
  assert.equal(phone.isOpen, false)
  locked = false
  assert.equal(press('KeyY'), true)
  assert.equal(phone.isOpen, true)
  assert.equal(inv.unread, 0, 'opening reads them')
  const last = inv.inbox.at(-1)
  assert.match(text(root), new RegExp(last.text.slice(0, 20).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  const waiting = [...inv.inbox].reverse().find((m) => m.replies && !m.answered)
  if (waiting) {
    press('Digit1')
    assert.equal(inv.inbox.find((m) => m.id === waiting.id).answered, 'honest')
    assert.match(text(root), new RegExp(waiting.replies[0].text.slice(0, 12).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')))
  }
  // A click on a reply works the same as its digit.
  const another = [...inv.inbox].reverse().find((m) => m.replies && !m.answered)
  if (another) {
    phone.refresh()
    const button = find(root, (n) => n.tag === 'button')
    button.listeners.click[0]()
    assert.ok(inv.inbox.find((m) => m.id === another.id).answered)
  }
  press('Escape')
  assert.equal(phone.isOpen, false)
  phone.dispose()
})

test('online, Y is the callout until something new is on the phone', () => {
  const root = new Node('hud'), box = [{ id: 1, from: 'Gogo', text: 'Eat.', read: true }]
  let online = true
  const phone = createPhone({ root, inbox: () => box, onRead: (id) => { box.find((m) => m.id === id).read = true }, spare: () => online })
  assert.equal(press('KeyY'), false, 'nothing new: the world has the key')
  box.push({ id: 2, from: 'Gogo', text: 'Did you eat?', read: false })
  assert.equal(press('KeyY'), true)
  assert.equal(phone.isOpen, true)
  assert.equal(press('KeyY'), true, 'and it closes again')
  assert.equal(phone.isOpen, false)
  online = false
  assert.equal(press('KeyY'), true, 'offline it is always the phone')
  phone.dispose()
})
