// The inventory panel: what Sbu carries, how full the pockets and the boot are, and what each thing
// does. It does not stop the game; while it is open it takes the keys it uses.
//
//   import { openInventory } from './inventoryUI.js'
//   const panel = openInventory({ root, inv, vehicle, ctx, onUse, onClose })
//     root     the element to draw over (the game's own root)
//     inv      an inventory.js inventory;  vehicle: the model.js index of the car (boot space)
//     ctx()    the moment, for inv.use: { hidden, boost, broken, chase, blue }
//     shelf()    the sauces he has tasted: [{ name, colour, have }], or null
//     hint(id)   a line about the thing as it stands now, or ''
//     onUse(result, id)   after a use that worked: the host plays the effect or does the event
//     onClose()           once, when the panel shuts
//   panel.close(), panel.refresh(), panel.open (false once shut)
//   Keys: arrows move, Enter or U uses, X drops one, I or Esc shuts.
import { ITEMS, LAWS, EFFECTS } from './inventory.js'
import { itemIcon } from './itemicons.js'

const CSS = `
:host { all: initial; }
.wrap { position: fixed; right: 18px; top: 50%; transform: translateY(-50%); width: min(430px, calc(100vw - 36px)); max-height: calc(100vh - 60px);
  overflow: auto; background: rgba(12,14,20,0.9); color: #f1eee6; font: 14px/1.35 system-ui, sans-serif; border: 1px solid rgba(255,255,255,0.12);
  border-radius: 10px; box-shadow: 0 18px 50px rgba(0,0,0,0.5); padding: 14px 16px 12px; z-index: 40; }
h2 { margin: 0 0 2px; font-size: 17px; letter-spacing: 0.04em; text-transform: uppercase; }
.space { display: grid; grid-template-columns: auto 1fr auto; gap: 4px 10px; align-items: center; margin: 8px 0 12px; font-size: 12px; color: #c9c4b8; }
.bar { height: 7px; background: rgba(255,255,255,0.1); border-radius: 4px; overflow: hidden; }
.bar i { display: block; height: 100%; background: #f2b33d; }
.grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(76px, 1fr)); gap: 8px; }
button.item { all: unset; box-sizing: border-box; cursor: pointer; display: flex; flex-direction: column; align-items: center; gap: 2px; padding: 6px 4px 5px;
  border-radius: 8px; background: rgba(255,255,255,0.05); border: 1px solid transparent; position: relative; }
button.item:hover { background: rgba(255,255,255,0.1); }
button.item[aria-pressed="true"] { border-color: #f2b33d; background: rgba(242,179,61,0.13); }
button.item:focus-visible { outline: 2px solid #f2b33d; outline-offset: 1px; }
button.item img { width: 46px; height: 46px; }
button.item small { font-size: 11px; color: #ddd7ca; text-align: center; }
button.item b { position: absolute; top: 3px; right: 6px; font-size: 12px; color: #f2b33d; }
button.item.risk::after { content: ''; position: absolute; top: 6px; left: 6px; width: 7px; height: 7px; border-radius: 50%; background: #e8574a; }
.detail { margin-top: 12px; padding-top: 10px; border-top: 1px solid rgba(255,255,255,0.1); min-height: 70px; }
.detail p { margin: 4px 0; color: #ddd7ca; }
.detail .law { color: #ff8b7e; font-size: 12px; }
.detail .now { color: #9fe3b0; }
.row { display: flex; gap: 8px; margin-top: 8px; }
.row button { all: unset; cursor: pointer; padding: 6px 12px; border-radius: 6px; background: #f2b33d; color: #15161a; font-weight: 600; }
.row button.quiet { background: rgba(255,255,255,0.1); color: #f1eee6; }
.row button:disabled { opacity: 0.4; cursor: default; }
.row button:focus-visible { outline: 2px solid #fff; }
.shelf { display: flex; align-items: flex-end; gap: 7px; margin-top: 14px; padding: 0 4px 0; border-bottom: 4px solid #6b4a2c; }
.jar { position: relative; width: 15px; height: 25px; border-radius: 4px 4px 2px 2px; border: 1px solid rgba(255,255,255,0.35); box-sizing: border-box; }
.jar::before { content: ''; position: absolute; left: 3px; right: 3px; top: -6px; height: 5px; border-radius: 2px 2px 0 0; background: #d9b23a; }
.jar::after { content: ''; position: absolute; left: 1px; right: 1px; top: 8px; height: 8px; background: rgba(255,250,235,0.85); }
.jar.no { background: rgba(255,255,255,0.05); border-style: dashed; }
.jar.no::before, .jar.no::after { opacity: 0.12; }
.shelf small { margin: 0 0 6px auto; font-size: 11px; color: #ddd7ca; }
.empty { color: #a9a39a; padding: 18px 0; text-align: center; }
.keys { margin-top: 10px; font-size: 11px; color: #8f897f; }
.toast { min-height: 18px; margin-top: 6px; font-size: 12px; color: #9fe3b0; }
.toast.bad { color: #ff8b7e; }
`
export function openInventory({ root = document.body, inv, vehicle = 1, ctx = () => ({}), hint = () => '', shelf = () => null, onUse = () => {}, onClose = () => {} } = {}) {
  const host = document.createElement('div')
  host.dataset.panel = 'inventory'
  const shadow = host.attachShadow({ mode: 'open' })
  const style = document.createElement('style')
  style.textContent = CSS
  const wrap = document.createElement('div')
  wrap.className = 'wrap'
  wrap.setAttribute('role', 'dialog')
  wrap.setAttribute('aria-label', 'What you carry')
  shadow.append(style, wrap)
  root.append(host)
  let selected = inv.list()[0]?.id ?? null, message = '', bad = false, open = true
  // What a search would hold against him: not what the KSS itself has signed out to him.
  const charge = (item) => (item.issued === 'blue' && ctx().blue ? null : item.law)
  const el = (tag, cls, text) => {
    const e = document.createElement(tag)
    if (cls) e.className = cls
    if (text !== undefined) e.textContent = text
    return e
  }
  function say(text, wrong = false) {
    message = text
    bad = wrong
    draw()
  }
  function use(id) {
    const r = inv.use(id, ctx())
    if (!r.ok) return say(r.text, true)
    say(r.text)
    onUse(r, id)
  }
  function drop(id) {
    if (inv.remove(id, 1)) say('Dropped: ' + ITEMS[id].short)
  }
  function draw() {
    const list = inv.list()
    if (!list.some((e) => e.id === selected)) selected = list[0]?.id ?? null
    const s = inv.space(vehicle)
    wrap.replaceChildren()
    wrap.append(el('h2', '', 'What you carry'))
    const space = el('div', 'space')
    const pocketUsed = Math.min(s.pocket, list.filter((e) => e.item.pocket).reduce((a, e) => a + e.item.size * e.n, 0))
    for (const [label, used, all] of [['Pockets', pocketUsed, s.pocket], ['Boot', s.usedBoot, s.boot]]) {
      const bar = el('div', 'bar'), fillEl = el('i')
      fillEl.style.width = (all ? Math.min(100, (100 * used) / all) : 100) + '%'
      bar.append(fillEl)
      space.append(el('span', '', label), bar, el('span', '', `${used} / ${all}`))
    }
    wrap.append(space)
    if (!list.length) wrap.append(el('div', 'empty', 'Nothing on you. Fronts, the black market and the corner shops sell things.'))
    const grid = el('div', 'grid')
    for (const { id, n, item } of list) {
      const b = el('button', 'item' + (charge(item) && !LAWS[item.law]?.warn ? ' risk' : ''))
      b.type = 'button'
      b.setAttribute('aria-pressed', String(id === selected))
      b.setAttribute('aria-label', `${item.name}, ${n}`)
      const img = el('img')
      img.alt = ''
      img.src = itemIcon(id, 92)
      b.append(img, el('small', '', item.short), el('b', '', '×' + n))
      b.onclick = () => { selected = id; message = ''; draw() }
      b.ondblclick = () => use(id)
      grid.append(b)
    }
    wrap.append(grid)
    const jars = shelf()
    if (jars?.some((j) => j.have)) {
      const row = el('div', 'shelf')
      for (const j of jars) { const b = el('span', j.have ? 'jar' : 'jar no'); b.title = j.have ? j.name : 'Not tasted yet'; b.setAttribute('role', 'img'); b.setAttribute('aria-label', b.title); if (j.have) b.style.background = j.colour; row.append(b) }
      const n = jars.filter((j) => j.have).length
      row.append(el('small', '', n === jars.length ? 'Sauce Boss: every free sauce is half as strong again' : `Sauces tasted: ${n} of ${jars.length}`))
      wrap.append(row)
    }
    const it = ITEMS[selected]
    const detail = el('div', 'detail')
    if (it) {
      detail.append(el('strong', '', it.name))
      if (it.about) detail.append(el('p', '', it.about))
      if (hint(selected)) detail.append(el('p', 'now', hint(selected)))
      if (it.use?.effect) detail.append(el('p', '', `${EFFECTS[it.use.effect].name} for ${EFFECTS[it.use.effect].seconds} s.`))
      if (it.kind === 'cargo') detail.append(el('p', '', 'Cargo: a crew pays when it reaches the drop. If it is yours, a fence takes it: F10, Trade.'))
      if (it.law && !charge(it)) detail.append(el('p', '', 'Signed out in your name: a search does not mind it.'))
      else if (it.law) detail.append(el('p', 'law', LAWS[it.law].warn ? 'A search: four bankies or fewer is a warning; more is dealing.' : `If KSS finds it: ${LAWS[it.law].label}${LAWS[it.law].court ? ', and court' : ''}.`))
      const row = el('div', 'row')
      const u = el('button', '', 'Use')
      u.type = 'button'
      u.disabled = !it.use
      u.onclick = () => use(selected)
      const d = el('button', 'quiet', 'Drop one')
      d.type = 'button'
      // The pistol goes in a seizure, not here: the gun itself is gunplay.js's.
      d.disabled = it.kind === 'cargo' || selected === 'pistol'
      d.onclick = () => drop(selected)
      row.append(u, d)
      detail.append(row)
    }
    wrap.append(detail)
    const toast = el('div', 'toast' + (bad ? ' bad' : ''), message)
    toast.setAttribute('role', 'status')
    wrap.append(toast, el('div', 'keys', 'Arrows choose  ·  Enter uses  ·  X drops one  ·  I or Esc closes'))
  }
  function move(step) {
    const list = inv.list()
    if (!list.length) return
    const i = Math.max(0, list.findIndex((e) => e.id === selected))
    selected = list[(i + step + list.length) % list.length].id
    message = ''
    draw()
  }
  const KEYS = new Set(['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Enter', 'KeyU', 'KeyX', 'KeyI', 'Escape'])
  function key(e) {
    if (!KEYS.has(e.code)) return
    // Enter on a focused button inside the panel is the button's own.
    if (e.code === 'Enter' && shadow.activeElement?.tagName === 'BUTTON') return
    e.preventDefault()
    e.stopPropagation()
    if (e.code === 'Escape' || e.code === 'KeyI') return close()
    if (e.code === 'ArrowLeft' || e.code === 'ArrowUp') return move(-1)
    if (e.code === 'ArrowRight' || e.code === 'ArrowDown') return move(1)
    if (!selected) return
    if (e.code === 'Enter' || e.code === 'KeyU') return use(selected)
    if (e.code === 'KeyX' && ITEMS[selected].kind !== 'cargo' && selected !== 'pistol') return drop(selected)
  }
  // Key-downs only: a key the driver lets go while the panel is open still reaches the game, so no
  // throttle or steering is left held.
  window.addEventListener('keydown', key, true)
  const was = inv.onchange
  inv.onchange = () => { was?.(); if (open) draw() }
  function close() {
    if (!open) return
    open = false
    window.removeEventListener('keydown', key, true)
    inv.onchange = was
    host.remove()
    onClose()
  }
  draw()
  return { close, refresh: draw, get open() { return open } }
}
