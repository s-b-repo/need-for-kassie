// What Sbu has done, counted once for everybody who wants to know: the goals and honours, the papers, the
// radio, the people who remember him. Nothing here knows what a deed is worth.
//
//   const deeds = createDeeds(storage, { day })
//     day()     the game's day (worldclock.js)
//   deeds.add(name, n = 1)      counts in every span: run, day, today, week, life
//   deeds.top(name, value)      the highest in every span     deeds.low(name, value)   the lowest (times)
//   deeds.count(name, span = 'life')   deeds.best(name, span)   deeds.least(name, span)   0, 0 and Infinity
//                               when there is nothing yet
//   deeds.tell(type, detail)    something worth telling: the last TOLD are kept, newest last, with the day
//   deeds.told                  [{ type, day, ... }]
//   deeds.on(fn) → stop()       fn(name, n) after each add
//   deeds.tick(dt)              saves now and then     deeds.save()
//
// The spans: run is since free roam was opened (never saved); day is the game's day; today and week are the
// player's own calendar, so a goal for the day is a real day; life is ever.

export const DEEDS_KEY = 'need-for-kassie:deeds:1'
export const SPANS = ['run', 'day', 'today', 'week', 'life']
export const TOLD = 40, NAMES = 600
const SAVE = 20 // seconds
const { max, min } = Math

const two = (n) => String(n).padStart(2, '0')
export const dateId = (d) => d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate())
// A week is named after its Monday.
export const weekId = (d) => dateId(new Date(d.getFullYear(), d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7)))

const plain = (o) => (o && typeof o === 'object' && !Array.isArray(o) ? o : {})
const numbers = (o) => Object.assign(Object.create(null), Object.fromEntries(Object.entries(plain(o)).filter(([, v]) => typeof v === 'number' && Number.isFinite(v)).slice(0, NAMES)))
const blank = (id) => ({ id, n: Object.create(null), top: Object.create(null), low: Object.create(null) })

export function createDeeds(storage, { day = () => 0, today = () => new Date() } = {}) {
  const spans = {}, told = [], ears = new Set()
  let dirty = false, since = 0
  const ids = () => { const d = today(); return { run: 'run', day: day(), today: dateId(d), week: weekId(d), life: 'life' } }
  let saved = {}
  try { saved = plain(JSON.parse(storage?.getItem(DEEDS_KEY) ?? 'null')) } catch {}
  for (const s of SPANS) {
    const o = s === 'run' ? {} : plain(plain(saved.spans)[s])
    spans[s] = { id: o.id ?? null, n: numbers(o.n), top: numbers(o.top), low: numbers(o.low) }
  }
  for (const t of Array.isArray(saved.told) ? saved.told.slice(-TOLD) : []) if (t && typeof t.type === 'string') told.push(t)
  // A new day, or a new week: that span starts again.
  function roll() {
    const now = ids()
    for (const s of SPANS) if (spans[s].id !== now[s]) spans[s] = blank(now[s])
  }
  roll()
  const put = (map, name, value) => { if (name in map || Object.keys(map).length < NAMES) map[name] = value }
  return {
    add(name, n = 1) {
      if (!name || !Number.isFinite(n) || n === 0) return
      roll()
      for (const s of SPANS) put(spans[s].n, name, (spans[s].n[name] ?? 0) + n)
      dirty = true
      for (const fn of ears) fn(name, n)
    },
    top(name, value) {
      if (!Number.isFinite(value)) return
      roll()
      for (const s of SPANS) if (value > (spans[s].top[name] ?? -Infinity)) { put(spans[s].top, name, value); dirty = true }
    },
    low(name, value) {
      if (!Number.isFinite(value)) return
      roll()
      for (const s of SPANS) if (value < (spans[s].low[name] ?? Infinity)) { put(spans[s].low, name, value); dirty = true }
    },
    count(name, span = 'life') { roll(); return spans[span]?.n[name] ?? 0 },
    best(name, span = 'life') { roll(); return spans[span]?.top[name] ?? 0 },
    least(name, span = 'life') { roll(); return spans[span]?.low[name] ?? Infinity },
    tell(type, detail = {}) {
      told.push({ ...detail, type, day: day() })
      if (told.length > TOLD) told.shift()
      dirty = true
    },
    get told() { return told.slice() },
    on(fn) { ears.add(fn); return () => ears.delete(fn) },
    tick(dt) { if ((since += dt) > SAVE) this.save() },
    save() {
      since = 0
      if (!dirty) return
      dirty = false
      const out = {}
      for (const s of SPANS) if (s !== 'run') out[s] = spans[s]
      try { storage?.setItem(DEEDS_KEY, JSON.stringify({ v: 1, spans: out, told })) } catch { dirty = true }
    },
  }
}
