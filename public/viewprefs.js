// What the player has set about what he sees: the layers of the Tab map, the traffic, the unrest and the picture.
// Pure. Only what he chose himself is kept, so a machine that sheds effects by itself (look.js) changes nothing here,
// and the low preset keeps its own numbers.
//
//   const view = createViewPrefs(storage, { low })
//   view.get(name, fallback)    traffic, unrest, effects or shadows: his choice, or the fallback
//   view.set(name, value)       kept from now on; returns the value
//   view.shows(layer)           is that layer of the map on
//   view.show(layer, on)        switch one; view.showAll(on) switches all
//   view.hidden                 how many are off
//   view.skip                   a Set of the features (featureList.js) whose drawing on the map is left out

export const VIEW_KEY = 'need-for-kassie:view:1'
// features: whose map and marks belong to the layer. What is not on this list is always drawn: the search ring of a
// chase, the stop of a job, and whatever waits for him.
export const LAYERS = [
  { id: 'taxi', name: 'Taxi ranks', features: ['taxi', 'fleet'] },
  { id: 'race', name: 'Racers', features: ['races', 'ladder', 'streetracers', 'drags', 'racecrowd'] },
  { id: 'law', name: 'Police and court', features: ['court', 'gantry', 'precincts', 'case', 'officers'] },
  { id: 'crews', name: 'Business and crews', features: ['empire', 'networks', 'trade', 'contracts'] },
  { id: 'shops', name: 'Petrol and shops', features: ['fuel', 'keepers', 'sugar', 'workshop'] },
  { id: 'homes', name: 'Homes and hideouts', features: ['property'] },
  { id: 'power', name: 'Power cuts', features: ['grid'] },
  { id: 'cars', name: 'Cars on the road', features: [] },
]
export const BUSY = ['power', 'cars']

const KINDS = {
  traffic: (v) => Number.isInteger(v) && v >= 500 && v <= 5000,
  unrest: (v) => typeof v === 'boolean',
  effects: (v) => Number.isInteger(v) && v >= 0 && v <= 3,
  shadows: (v) => typeof v === 'boolean',
}

export function createViewPrefs(storage, { low = false } = {}) {
  let raw = null
  try { raw = JSON.parse(storage?.getItem?.(VIEW_KEY) ?? 'null') } catch {}
  const s = { set: {}, off: [] }, name_ = (name) => (low ? 'low-' : '') + name
  for (const pre of ['', 'low-']) for (const k of Object.keys(KINDS)) if (KINDS[k](raw?.set?.[pre + k])) s.set[pre + k] = raw.set[pre + k]
  // A new map starts without the two that cover the most of it.
  s.off = BUSY.slice()
  if (Array.isArray(raw?.off)) s.off = LAYERS.map((l) => l.id).filter((id) => raw.off.includes(id))
  const save = () => { try { storage?.setItem?.(VIEW_KEY, JSON.stringify(s)) } catch {} }
  return {
    get: (name, fallback) => s.set[name_(name)] ?? fallback,
    set(name, value) { if (KINDS[name]?.(value)) { s.set[name_(name)] = value; save() } return value },
    shows: (id) => !s.off.includes(id),
    show(id, on) {
      if (!LAYERS.some((l) => l.id === id)) return
      s.off = s.off.filter((x) => x !== id).concat(on ? [] : id)
      save()
    },
    showAll(on) { s.off = on ? [] : LAYERS.map((l) => l.id); save() },
    get hidden() { return s.off.length },
    get skip() { return new Set(LAYERS.filter((l) => s.off.includes(l.id)).flatMap((l) => l.features)) },
  }
}
