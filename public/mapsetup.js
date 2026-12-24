// The map of a fresh copy: play.mjs builds it in the background (tools/get-map.mjs) and answers /map-setup.json.
//
//   const map = createMapSetup({ root })            a bar in the garage while it is being built; none otherwise
//   await map.ready(step, cancelled)                before a drive: waits for the map, telling step(text, 0-1).
//                                                   Tries again after a failure; throws the reason if that fails too
const pause = (ms) => new Promise((r) => setTimeout(r, ms))
export const label = (s) => (s.state === 'building' ? (s.done >= 1 ? 'Checking your map' : `Building your map: ${Math.floor(s.done * 100)} %`) : 'Checking your map')
const waiting = (s) => s.state === 'building' || s.state === 'checking'

export function createMapSetup({ root = null, ask = null, wait = pause } = {}) {
  // A host without the answer (a web build brings its own map) counts as ready.
  ask ??= (again) => fetch('/map-setup.json', { method: again ? 'POST' : 'GET', cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((s) => s ?? { state: 'ready', done: 1 })
  let box = null
  function show(s) {
    if (!root) return
    if (s.state === 'ready') { box?.remove(); box = null; return }
    if (!box) {
      box = document.createElement('div')
      box.id = 'map-setup'
      box.setAttribute('role', 'status')
      box.append(document.createElement('b'), document.createElement('span'), document.createElement('div'), document.createElement('button'))
      box.children[2].append(document.createElement('i'))
      box.children[3].textContent = 'Try again'
      box.children[3].onclick = () => watch(true)
      root.append(box)
    }
    const [title, text, bar, again] = box.children, busy = waiting(s)
    const set = (el, t) => { if (el.textContent !== t) el.textContent = t }
    set(title, busy ? label(s) : 'The map is not ready')
    set(text, busy ? 'First start only, about 150 MB. Look around the garage meanwhile.' : s.error ?? '')
    bar.hidden = !busy
    bar.firstChild.style.transform = `scaleX(${s.done})`
    again.hidden = s.state !== 'failed'
  }
  let watching = false
  async function watch(again = false) {
    if (watching) return
    watching = true
    let s = await ask(again)
    while (waiting(s)) { show(s); await wait(700); s = await ask(false) }
    show(s)
    watching = false  }
  watch()
  return {
    async ready(step = () => {}, cancelled = () => false) {
      let s = await ask(false)
      if (s.state === 'failed') { s = await ask(true); watch() }
      while (waiting(s) && !cancelled()) { await step(s.state === 'building' && s.done < 1 ? 'Building your map (first start only)' : 'Checking your map', 0.9 * s.done * (s.state === 'building')); await wait(500); s = await ask(false) }
      if (s.state !== 'ready' && !cancelled()) throw Object.assign(Error(s.error ?? 'The map is not ready.'), { map: true })
    },
  }
}
