// The Highveld's weather (climate.js): a thousand Decembers and Julys, the forecast against what follows, and the road.
import test from 'node:test'
import assert from 'node:assert/strict'
import { createClimate, planDay, CLIMATE_KEY, DRY, OIL, RANK } from '../public/climate.js'
import { storm, sun, declination } from '../public/rhythm.js'
import { sunVector } from '../public/weather.js'

const store = (o = {}) => { const m = new Map(Object.entries(o)); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) } }
const days = (month, n) => Array.from({ length: n }, (_, i) => ({ date: new Date(2026, month, 1 + (i % 31)), plan: planDay(1 + i * 7919, new Date(2026, month, 1 + (i % 31))) }))
const kindAt = (p, h) => p.spells.find((s) => h >= s.from && h < s.to)?.kind ?? 'clear'
const share = (list, a, b, kind) => { let n = 0, all = 0; for (const { plan } of list) for (let h = a; h < b; h += 0.25) { all++; if (kindAt(plan, h) === kind) n++ } return n / all }

test('a thousand December days: the storms come when the table says, and it never snows', () => {
  const list = days(11, 1000), want = (h) => storm(new Date(2026, 11, 10), h)
  assert.ok(Math.abs(share(list, 14, 19, 'storm') - want(15)) < 0.05, String(share(list, 14, 19, 'storm')))
  assert.ok(Math.abs(share(list, 19, 22, 'storm') - want(20)) < 0.05, String(share(list, 19, 22, 'storm')))
  assert.ok(Math.abs(share(list, 0, 12, 'storm') - want(6)) < 0.03, String(share(list, 0, 12, 'storm')))
  assert.equal(share(list, 0, 24, 'snow'), 0)
  assert.ok(list.every(({ plan }) => !plan.ice && !plan.haze))
})

test('a thousand July days: dry, smoky and cold, with snow once in a very long while', () => {
  const list = days(6, 1000)
  assert.ok(share(list, 0, 24, 'storm') < 0.01 && share(list, 0, 24, 'rain') < 0.02)
  const snow = list.filter(({ plan }) => plan.spells.some((s) => s.kind === 'snow')).length
  assert.ok(snow >= 1 && snow < 20, String(snow))
  for (const key of ['mist', 'haze', 'ice']) { const n = list.filter(({ plan }) => plan[key]).length; assert.ok(n > 250 && n < 850, key + ' ' + n) }
  assert.ok(list.every(({ plan }) => !plan.ice || plan.ice[1] <= 7))
})

test('hail only in a storm, sixty to ninety seconds of it, never in winter; spells do not overlap', () => {
  let hail = 0
  for (const month of [0, 3, 6, 9, 11]) for (const { plan } of days(month, 400)) {
    let end = 0
    for (const s of plan.spells) {
      assert.ok(s.from >= end - 1e-9 && s.to > s.from && s.to <= 24)
      end = s.to
      if (!s.hail) continue
      hail++
      assert.ok(s.kind === 'storm' && month !== 6 && s.hail[0] >= s.from && s.hail[1] <= s.to)
      const seconds = (s.hail[1] - s.hail[0]) * 150
      assert.ok(seconds >= 59.9 && seconds <= 90.1, String(seconds))
    }
  }
  assert.ok(hail > 100, String(hail))
})

test('the forecast is what then happens, over midnight and after a restart', () => {
  const s = store()
  let t = 17.85, date = new Date(2026, 11, 28)
  const mk = () => createClimate(s, { now: () => t, date: () => { const d = new Date(date); d.setDate(d.getDate() + Math.floor(t / 24)); return d } })
  let sky = mk()
  for (let k = 0; k < 60; k++) {
    const said = sky.forecast(t, 12), from = t
    assert.equal(said.length, 12)
    sky = mk()
    const worst = said.map(() => 'clear'), stones = said.map(() => false)
    for (t = from; t < Math.floor(from) + 12; t += 1 / 120) { const x = t + 1e-6, i = Math.floor(x) - Math.floor(from), now = sky.at(x); if (i > 11) break; if (RANK[now.kind] > RANK[worst[i]]) worst[i] = now.kind; if (now.hail > 0) stones[i] = true }
    t = Math.floor(from) + 12.37
    assert.deepEqual(said.map((f) => f.kind), worst)
    for (let i = 0; i < 12; i++) if (stones[i]) assert.ok(said[i].hail)
  }
  assert.match(s.getItem(CLIMATE_KEY), /seed/)
  assert.doesNotThrow(() => createClimate(store({ [CLIMATE_KEY]: '{"seed":"x"' })).at(5))
})

test('rain: a storm is seen coming, the first after a dry day is greasy, and the dips stay full for an hour', () => {
  let oil = 0, plain = 0, brewed = 0
  const sky = createClimate(store({ [CLIMATE_KEY]: '{"seed":77}' }), { now: () => 0, date: () => new Date(2026, 9, 1) })
  let lastWet = -99, start = -99, was = false, dry = false
  for (let t = 40; t < 24 * 80; t += 0.05) {
    const s = sky.at(t), wet = s.kind === 'rain' || s.kind === 'storm'
    if (wet && !was) { dry = t - lastWet >= DRY + 0.06; start = t; if (lastWet < 0) dry = null }
    if (wet && dry !== null) {
      if (dry && t - start < OIL - 0.4) { assert.ok(s.oil > 0.9, String(t)); oil++ }
      if (!dry && t - lastWet > 0 && start - lastWet < DRY - 0.06) { assert.equal(s.oil, 0); plain++ }
    }
    if (!wet) assert.equal(s.oil, 0)
    if (wet) lastWet = t
    was = wet
    if (s.brew > 0) { brewed++; assert.equal(sky.at(t + (1 - s.brew) / 3 + 0.01).kind, 'storm') }
  }
  assert.ok(oil > 20 && plain > 20 && brewed > 50, [oil, plain, brewed].join())
  const x = sky.next(24, 24 * 60, (s) => s.kind === 'storm' && s.to - s.from > 0.8 && !sky.next(s.to, 2, (q) => q.kind === 'storm'))
  assert.deepEqual([sky.at(x.from + 0.75).flood, sky.at(x.to + 0.5).flood, sky.at(x.to + 1.01).flood], [1, 1, 0])
})

test('sunrise and sunset by the date: the sky and the almanac agree to twenty minutes', () => {
  for (const month of [0, 2, 5, 8, 11]) {
    const d = new Date(2026, month, 21), { rise, set } = sun(d)
    let up = 0, down = 0
    for (let h = 3; h < 21; h += 0.01) { const a = sunVector(h, undefined, declination(d)).y, b = sunVector(h + 0.01, undefined, declination(d)).y; if (a < 0 && b >= 0) up = h; if (a >= 0 && b < 0) down = h }
    assert.ok(Math.abs(up - rise) < 0.34 && Math.abs(down - set) < 0.34, [month, up, rise, down, set].join(' '))
  }
})
