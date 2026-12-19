// farewell.js: leaving Gauteng, the credits and the way back to the menu. A small stand-in DOM is enough:
// the page is plain elements in a shadow root, moved on by keys.
import test from 'node:test'
import assert from 'node:assert/strict'

class Node {
  constructor(tag) { Object.assign(this, { tag, children: [], style: {}, attrs: {}, className: '', textContent: '', listeners: {}, parent: null }) }
  append(...nodes) { for (const n of nodes) { n.parent = this; this.children.push(n) } }
  attachShadow() { return (this.shadow = new Node('#shadow')) }
  setAttribute(k, v) { this.attrs[k] = v }
  addEventListener(type, f) { (this.listeners[type] ??= []).push(f) }
  remove() { if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this); this.parent = null }
  focus() {}
  get scrollHeight() { return 2400 }
}
const listeners = {}
globalThis.document = { createElement: (t) => new Node(t), body: new Node('body') }
globalThis.addEventListener = (type, f) => (listeners[type] ??= new Set()).add(f)
globalThis.removeEventListener = (type, f) => listeners[type]?.delete(f)
globalThis.innerHeight = 800
const press = (key) => {
  let stopped = false
  for (const type of ['keydown', 'keyup'])
    for (const f of [...(listeners[type] ?? [])]) f({ key, type, repeat: false, preventDefault() {}, stopImmediatePropagation() { stopped = true } })
  return stopped
}
const text = (n) => [n.textContent, ...n.children.map(text), n.shadow ? text(n.shadow) : ''].join(' ')

const { showFarewell, CREDITS, TITLE } = await import('../public/farewell.js')

test('the credits name the open data, the voices, the libraries and the cast, and nothing real is in the cast', () => {
  const all = CREDITS.flatMap((s) => [s.head, ...s.lines.flat()]).join('\n')
  for (const must of ['OpenStreetMap', 'Open Database Licence', 'Copernicus', 'Sentinel', 'Microsoft', 'Open Buildings', 'ElevenLabs', 'three.js', 'SIL Open Font', 'invented'])
    assert.ok(all.includes(must), must)
  const cast = CREDITS.find((s) => s.head === 'Cast').lines
  assert.ok(cast.some(([name]) => name === 'Sbu') && cast.some(([name]) => name === 'Captain Thandi Mokoena'))
  assert.ok(cast.every(([name, what]) => name && what && !/radio|control/i.test(name)))
  assert.ok(!cast.some(([name]) => name.startsWith('Lieutenant')), 'one Mokoena')
})

test('Escape goes straight back to the menu, once, and lets go of the keys', () => {
  let done = 0
  const view = showFarewell(document.body, { onDone: () => done++, stats: { metres: 42000, escapes: 3 } })
  const shown = text(document.body)
  assert.ok(shown.includes(TITLE) && shown.includes('42.0 km') && shown.includes('OpenStreetMap'))
  assert.equal(press('w'), false, 'driving keys are not taken')
  assert.equal(press('Escape'), true, 'the key stops here')
  assert.equal(done, 1)
  assert.equal(document.body.children.length, 0)
  press('Escape')
  view.close()
  assert.equal(done, 1)
  assert.equal(listeners.keydown.size + listeners.keyup.size, 0)
})

test('Enter moves from the title to the roll, and from the roll to the menu', () => {
  let done = 0
  showFarewell(null, { onDone: () => done++ })
  const wrap = document.body.children[0].shadow.children[1]
  const [title, roll] = wrap.children
  press('Enter')
  assert.equal(done, 0)
  assert.equal(title.style.opacity, '0')
  assert.equal(roll.style.opacity, '1')
  press(' ')
  assert.equal(done, 1)
  assert.equal(document.body.children.length, 0)
})

test('the button goes back to the menu too', () => {
  let done = 0
  showFarewell(document.body, { onDone: () => done++ })
  const wrap = document.body.children[0].shadow.children[1]
  const button = wrap.children.find((n) => n.tag === 'button')
  assert.match(button.textContent, /menu/)
  button.listeners.click[0]()
  assert.equal(done, 1)
})
