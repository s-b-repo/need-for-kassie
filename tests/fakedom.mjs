// Enough of a page to run the drawing modules under Node: elements that remember their children, classes and
// attributes, and canvases whose context accepts any call. Nothing is laid out or painted.
export class El extends EventTarget {
  constructor(tag = 'div') {
    super()
    this.tagName = String(tag).toUpperCase()
    this.children = []; this.attributes = {}; this.dataset = {}; this.parent = null
    this.id = ''; this.className = ''; this.hidden = false; this.disabled = false
    this.style = { setProperty(k, v) { this[k] = v } }
    this._text = ''
    const self = this, names = () => new Set(self.className.split(/\s+/).filter(Boolean)), put = (s) => { self.className = [...s].join(' ') }
    this.classList = {
      add: (...c) => put(new Set([...names(), ...c])), remove: (...c) => put(new Set([...names()].filter((x) => !c.includes(x)))),
      contains: (c) => names().has(c), toggle: (c, on = !names().has(c)) => { const s = names(); on ? s.add(c) : s.delete(c); put(s); return on },
    }
  }
  append(...list) { for (const c of list) { const e = typeof c === 'object' ? c : Object.assign(new El('#text'), { _text: String(c) }); e.remove?.(); e.parent = this; this.children.push(e) } }
  appendChild(c) { this.append(c); return c }
  replaceChildren(...list) { for (const c of [...this.children]) c.remove(); this._text = ''; this.append(...list) }
  remove() { if (this.parent) this.parent.children.splice(this.parent.children.indexOf(this), 1); this.parent = null }
  get parentElement() { return this.parent }
  get offsetParent() { return this.parent }
  get isConnected() { for (let e = this; e; e = e.parent) if (e === globalThis.document?.body) return true; return false }
  get textContent() { return this._text + this.children.map((c) => c.textContent).join('') }
  set textContent(v) { this.replaceChildren(); this._text = String(v) }
  setAttribute(k, v) { this.attributes[k] = String(v) }
  getAttribute(k) { return this.attributes[k] ?? null }
  removeAttribute(k) { delete this.attributes[k] }
  all(ok) { return this.children.flatMap((c) => [...(ok(c) ? [c] : []), ...c.all(ok)]) }
  matches(sel) {
    return sel.split(',').some((s) => {
      const m = /^([a-z][\w-]*)?((?:[.#][\w-]+)*)$/i.exec(s.trim())
      if (!m) return false
      return (!m[1] || this.tagName === m[1].toUpperCase()) && (m[2].match(/[.#][\w-]+/g) ?? []).every((p) => (p[0] === '#' ? this.id === p.slice(1) : this.classList.contains(p.slice(1))))
    })
  }
  querySelectorAll(sel) { return this.all((e) => e.matches(sel)) }
  querySelector(sel) { return this.querySelectorAll(sel)[0] ?? null }
  contains(e) { for (; e; e = e.parent) if (e === this) return true; return false }
  focus() { globalThis.document.activeElement = this }
  click() { this.onclick?.({ target: this }); this.dispatchEvent(new Event('click')) }
  getBoundingClientRect() { return this.rect ?? { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 } }
  // canvas
  getContext() {
    const canvas = this, calls = (this.calls ??= [])
    return (this.ink ??= new Proxy({ canvas }, {
      get: (o, k) => (k in o ? o[k]
        : k === 'measureText' ? (t) => ({ width: String(t).length * 12 })
        : k === 'getImageData' || k === 'createImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(4 * (w ?? x) * (h ?? y)), width: w ?? x, height: h ?? y })
        : /^create(Linear|Radial|Conic)Gradient$/.test(String(k)) ? () => ({ addColorStop() {} })
        : (...a) => { calls.push([k, ...a]) }),
      set: (o, k, v) => { o[k] = v; return true },
    }))
  }
}
// Puts a page in place and gives back how to take it away.
export function page() {
  const had = Object.getOwnPropertyDescriptor(globalThis, 'document'), body = new El('body')
  globalThis.document = { body, head: new El('head'), activeElement: body, createElement: (t) => new El(t), createElementNS: (_, t) => new El(t), getElementById: (id) => body.querySelector('#' + id), addEventListener() {}, removeEventListener() {} }
  return { body, leave() { if (had) Object.defineProperty(globalThis, 'document', had); else delete globalThis.document } }
}
