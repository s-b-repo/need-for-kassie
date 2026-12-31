// The KSS stations and what each knows about him. 128 of them, one for each stretch of the city, with a commander and a
// memory: what he does on its ground draws its attention, and attention brings patrols, traps, roadblocks and in the end a
// chase that opens a star higher. It fades by itself, and there are ways to help it along. Pure logic: precinctlife.js puts
// it on the road and on the map.
//
//   const all = stationsOf(rows, suburbAt)    rows: map/shops.json police [name, x, z]; suburbAt(x, z) → [name] or null.
//                                             The name on the map is a real one and is not used: they are 'KSS <suburb>'
//   const precincts = createPrecincts(storage, all)
//   precincts.at(x, z)            the station whose ground this is: { id, name, suburb, x, z, commander, trait }
//   precincts.attention(id)       0 to 100       precincts.level(id)   0 to 4: over 25, 50, 75, 90
//   precincts.earn(points, x, z)  docket points earned there → the station when its level went up, else null
//   precincts.cool(id, n, why)    n less        precincts.tick(hours)   time fades it
//   precincts.braai(id, day)      he pays for the meat: false when they have eaten today
//   precincts.effects(id)         { patrols, grace, traps, block, roadblock, open, bribe, border }
//   precincts.hot()               the stations above 0, the hottest first
//   precincts.cell(id)            its ground as a polygon [x, z, ...], for the map
const { max, min, hypot, floor, round } = Math

export const PRECINCTS_KEY = 'need-for-kassie:precincts:1'
export const STEPS = [25, 50, 75, 90]
export const LOCKDOWN = 100
export const EARN = 0.5, NEXT = 0.25 // attention a docket point draws, and the share the stations next door hear of
export const FADE = 4 // an hour of the game
export const COOL = { crime: 6, job: 10, braai: 15, favour: 25, wipe: 55 }
export const BRAAI = 2000
export const WIPE_LOG = { cool: 55, duration: 12, reward: 2500, stars: 3, minAttention: 75 }
export const FAVOURS = {
  book: { id: 'book-escort', trait: 'book', title: 'Escort seized docket van', desc: 'Run a clean convoy drop for the commander’s paperwork.', cool: 25, neighbourCool: 8, pay: 1800, cooldownDays: 2 },
  hungry: { id: 'hungry-catering', trait: 'hungry', title: 'Night-shift kota delivery', desc: 'Fetch hot shift rations for the station before changeover.', cool: 25, neighbourCool: 8, pay: 1600, cooldownDays: 2 },
  lazy: { id: 'lazy-sweep', trait: 'lazy', title: 'Cover the quiet perimeter', desc: 'Cruise the precinct boundary so the commander stays at the desk.', cool: 25, neighbourCool: 8, pay: 1700, cooldownDays: 2 },
  hunter: { id: 'hunter-lead', trait: 'hunter', title: 'Trade a street lead', desc: 'Hand over a rival tip so your photo comes off the station wall.', cool: 25, neighbourCool: 8, pay: 2000, cooldownDays: 2 },
}
export const NEIGHBOURS = 5, FAR = 9000
export const TRAITS = {
  book: { name: 'By the book', text: 'Every form in triplicate. A cooldrink costs half as much again here, if it is taken at all.' },
  hungry: { name: 'Hungry', text: 'Lunch started at ten. A cooldrink costs half here.' },
  lazy: { name: 'Lazy', text: 'Up to three stars nobody follows you off this ground. It is a long way back for them.' },
  hunter: { name: 'Hunter', text: 'Has your photograph on the wall. Forgets at half the speed.' },
}
export const WORDS = ['Nobody there knows you', 'They have your number plate on a note', 'They read plates twice as fast, and set twice as many traps', 'A roadblock stands there every night', 'A chase on this ground opens a star higher']
const RANKS = ['Captain', 'Colonel', 'Major', 'Superintendent', 'Inspector']
const FIRST = ['Nomsa', 'Pieter', 'Lerato', 'Yusuf', 'Thabo', 'Marlene', 'Sipho', 'Anjali', 'Kagiso', 'Riaan', 'Busi', 'Desmond', 'Zodwa', 'Hennie', 'Palesa', 'Trevor', 'Fikile', 'Naledi', 'Werner', 'Ayanda', 'Rashid', 'Tshepo', 'Elmarie', 'Vusi']
const LAST = ['Nkabinde', 'van Rooyen', 'Moloi', 'Essop', 'Dube', 'Petersen', 'Khoza', 'Reddy', 'Mabuza', 'Swart', 'Tshabalala', 'Jacobs', 'Ndlovu', 'Louw', 'Phiri', 'Adams', 'Zwane', 'Mokwena', 'Steyn', 'Sibiya', 'Cassim', 'Modise', 'Kruger', 'Hlongwane', 'Fourie', 'Maluleka', 'Govender', 'Radebe', 'Visser']
// The same station has the same commander in every game: it goes by the name, not by how rich the suburb is.
const hash = (text, salt) => { let n = 2166136261 ^ salt; for (let i = 0; i < text.length; i++) n = Math.imul(n ^ text.charCodeAt(i), 16777619); n ^= n >>> 13; n = Math.imul(n, 1540483477); return (n ^ (n >>> 15)) >>> 0 }
const pick = (list, text, salt) => list[hash(text, salt) % list.length]
const num = (v) => (typeof v === 'number' && Number.isFinite(v) ? min(100, max(0, v)) : 0)

export function stationsOf(rows = [], suburbAt = () => null) {
  const out = [], names = new Map()
  rows.forEach(([, x, z], id) => {
    const suburb = suburbAt(x, z)?.[0] ?? 'the veld', n = (names.get(suburb) ?? 0) + 1
    names.set(suburb, n)
    const place = n > 1 ? suburb + ' ' + n : suburb, key = place + '/' + id
    out.push({ id, x, z, suburb: place, name: 'KSS ' + place, commander: pick(RANKS, key, 1) + ' ' + pick(FIRST, key, 2) + ' ' + pick(LAST, key, 3), trait: pick(Object.keys(TRAITS), key, 4) })
  })
  return out
}

export function createPrecincts(storage, stations) {
  let level = new Map(), at = null, ate = {}, favours = {}, unsaved = 0
  const known = new Map(stations.map((s) => [s.id, s]))
  try {
    const v = JSON.parse(storage?.getItem(PRECINCTS_KEY) ?? 'null')
    for (const [id, n] of Object.entries(v?.hot ?? {})) if (known.has(+id) && num(n)) level.set(+id, num(n))
    if (typeof v?.at === 'number' && Number.isFinite(v.at)) at = v.at
    for (const [id, d] of Object.entries(v?.ate ?? {})) if (known.has(+id) && Number.isInteger(d)) ate[id] = d
    for (const [id, d] of Object.entries(v?.favours ?? {})) if (known.has(+id) && Number.isInteger(d)) favours[id] = d
  } catch {}
  const save = () => { unsaved = 0; try { storage?.setItem(PRECINCTS_KEY, JSON.stringify({ hot: Object.fromEntries([...level].map(([k, v]) => [k, round(v * 10) / 10])), at, ate, favours })) } catch {} }
  const near = new Map(), cells = new Map()
  const around = (id) => {
    if (!near.has(id)) { const s = known.get(id); near.set(id, stations.filter((q) => q !== s && hypot(q.x - s.x, q.z - s.z) < FAR).sort((a, b) => hypot(a.x - s.x, a.z - s.z) - hypot(b.x - s.x, b.z - s.z)).slice(0, NEIGHBOURS).map((q) => q.id)) }
    return near.get(id)
  }
  const of = (id) => level.get(id) ?? 0
  const step = (n) => STEPS.filter((s) => n >= s).length
  const put = (id, n) => { if (n > 0.05) level.set(id, min(100, n)); else level.delete(id) }
  let last = null
  const precincts = {
    stations,
    get: (id) => known.get(id) ?? null,
    at(x, z) {
      // Hardly ever another one than a moment ago, so that one is tried first.
      if (last && hypot(last.x - x, last.z - z) < last.d) return last.s
      let best = null, d = FAR, second = Infinity
      for (const s of stations) { const k = hypot(s.x - x, s.z - z); if (k < d) { second = d; d = k; best = s } else if (k < second) second = k }
      last = best ? { s: best, x, z, d: max(0, (second - d) / 2) } : null
      return best
    },
    attention: of,
    level: (id) => step(of(id)),
    earn(points, x, z) {
      const s = points > 0 ? precincts.at(x, z) : null
      if (!s) return null
      const was = step(of(s.id))
      put(s.id, of(s.id) + points * EARN)
      for (const id of around(s.id)) put(id, of(id) + points * EARN * NEXT)
      if (step(of(s.id)) > was) { save(); return s }
      if ((unsaved += points) > 10) save()
      return null
    },
    cool(id, n) { const was = of(id); put(id, was - n); save(); return round(was - of(id)) },
    tick(hours) {
      if (at === null || hours < at) { at = hours; return }
      const h = hours - at
      if (h < 0.05) return
      at = hours
      for (const [id, n] of [...level]) put(id, n - h * FADE * (known.get(id).trait === 'hunter' ? 0.5 : 1))
    },
    braai(id, day) {
      if (!known.has(id) || ate[id] === day) return false
      ate = Object.fromEntries(Object.entries(ate).filter(([, d]) => d === day))
      ate[id] = day
      precincts.cool(id, COOL.braai)
      return true
    },
    ate: (id, day) => ate[id] === day,
    locked: (id) => of(id) >= LOCKDOWN,
    lockdowns: () => [...level].filter(([, n]) => n >= LOCKDOWN).map(([id, n]) => ({ ...known.get(id), attention: n })),
    favourOf(id) {
      const s = known.get(id)
      return s ? (FAVOURS[s.trait] ?? FAVOURS.book) : null
    },
    canFavour(id, day = 0) {
      const f = precincts.favourOf(id)
      if (!f) return false
      const prev = favours[id]
      return prev === undefined || day < prev || day - prev >= f.cooldownDays
    },
    completeFavour(id, day = 0) {
      const f = precincts.favourOf(id)
      if (!f || !precincts.canFavour(id, day)) return { ok: false, reason: f ? 'cooldown' : 'unknown' }
      favours[id] = day
      const before = of(id)
      put(id, before - f.cool)
      for (const nid of around(id)) put(nid, of(nid) - f.neighbourCool)
      save()
      return { ok: true, favour: f, pay: f.pay, dropped: round(before - of(id)), attention: of(id) }
    },
    wipeLog(id) {
      if (!known.has(id)) return { ok: false, reason: 'unknown' }
      const before = of(id), wasLocked = before >= LOCKDOWN
      put(id, before - WIPE_LOG.cool)
      save()
      return { ok: true, before: round(before), after: round(of(id)), dropped: round(before - of(id)), brokeLockdown: wasLocked && of(id) < LOCKDOWN }
    },
    effects(id) {
      const n = of(id), l = step(n), t = known.get(id)?.trait
      return { patrols: l >= 1 ? 1 + (n - 15) / 60 : 1, grace: l >= 2 ? 0.5 : 1, traps: l >= 2 ? 2 : 1, block: l >= 2 ? 0.85 : 1, roadblock: l >= 3, open: l >= 4 ? 1 : 0, bribe: t === 'hungry' ? 0.5 : t === 'book' ? 1.5 : 1, border: t === 'lazy', lockdown: n >= LOCKDOWN }
    },
    hot: () => [...level].sort((a, b) => b[1] - a[1]).map(([id, n]) => ({ ...known.get(id), attention: n })),
    // Everything nearer to this station than to another: a square cut down by the line halfway to each of its neighbours.
    cell(id) {
      if (cells.has(id)) return cells.get(id)
      const s = known.get(id), R = 6500
      let p = [[s.x - R, s.z - R], [s.x + R, s.z - R], [s.x + R, s.z + R], [s.x - R, s.z + R]]
      for (const q of stations) {
        if (q === s || hypot(q.x - s.x, q.z - s.z) > 2 * R * 1.42) continue
        const nx = q.x - s.x, nz = q.z - s.z, c = (q.x * q.x + q.z * q.z - s.x * s.x - s.z * s.z) / 2, side = ([x, z]) => nx * x + nz * z - c, cut = []
        for (let i = 0; i < p.length; i++) {
          const a = p[i], b = p[(i + 1) % p.length], u = side(a), v = side(b)
          if (u <= 0) cut.push(a)
          if ((u < 0 && v > 0) || (u > 0 && v < 0)) { const t = u / (u - v); cut.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]) }
        }
        p = cut
        if (!p.length) break
      }
      cells.set(id, p.flat())
      return cells.get(id)
    },
    save,
  }
  return precincts
}
