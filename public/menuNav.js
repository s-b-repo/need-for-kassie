// Moving through a menu with the arrow keys or a controller's d-pad: focus goes to the nearest
// button in the direction pressed, wherever the layout has put it.
const DIRS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }
export const isArrow = (code) => code in DIRS

// The index in `rects` to go to from `from` (each {left, top, right, bottom}), or -1 at the edge.
export function nextIn(from, rects, code) {
  const d = DIRS[code]
  if (!d || !from) return -1
  const mid = (r) => [(r.left + r.right) / 2, (r.top + r.bottom) / 2]
  const [fx, fy] = mid(from)
  let best = -1, least = Infinity
  rects.forEach((r, i) => {
    const [x, y] = mid(r)
    const along = (x - fx) * d[0] + (y - fy) * d[1]
    if (along < 2) return
    // How far the two miss each other sideways: nothing while they overlap.
    const off = d[0]
      ? Math.max(0, r.top - from.bottom, from.top - r.bottom)
      : Math.max(0, r.left - from.right, from.left - r.right)
    const lean = d[0] ? Math.abs(y - fy) : Math.abs(x - fx)
    const cost = along + off * 4 + lean * 0.3
    if (cost < least) { least = cost; best = i }
  })
  return best
}

// Moves the focus inside `root`. True when it moved.
export function navigate(root, code) {
  if (!isArrow(code)) return false
  const items = [...root.querySelectorAll('button, select, summary')].filter((e) => !e.disabled && e.offsetParent !== null)
  if (!items.length) return false
  const here = document.activeElement
  if (!root.contains(here) || !items.includes(here)) {
    const first = items.find((e) => e.matches('.rw-main, .action, .chosen, .active')) ?? items[0]
    first.focus({ focusVisible: true })
    return true
  }
  const i = nextIn(here.getBoundingClientRect(), items.map((e) => e.getBoundingClientRect()), code)
  if (i < 0) return false
  items[i].focus({ focusVisible: true })
  return true
}
