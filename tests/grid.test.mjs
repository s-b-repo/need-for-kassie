// The load-shedding table by block (grid.js): fair to every block, the same after a restart, and nobody is surprised.
import test from 'node:test'
import { trading } from '../public/grid.js'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { createGrid, scheduled, blockOf, period, drawStage, clock, BLOCKS, SLOTS, STAGES, GRID_KEY, LONGEST, SOON } from '../public/grid.js'

const places = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url))).places
const store = (seed = {}) => { const data = new Map(Object.entries(seed)); return { data, writes: 0, getItem: (k) => data.get(k) ?? null, setItem(k, v) { this.writes++; data.set(k, String(v)) } } }
const seeded = (s = 7) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296)
function make({ at = 17.85, mode = 'auto', storage = store(), random = seeded(), month = 11 } = {}) {
  const w = { t: at, mode, storage }
  w.open = () => (w.grid = createGrid(storage, { now: () => w.t, date: () => new Date(2026, month, 3 + Math.floor(w.t / 24)), mode: () => w.mode, places, random }))
  w.open()
  return w
}

test('a stage takes that many blocks in every slot, and every block that many slots a day', () => {
  for (const stage of STAGES) for (let day = 0; day < 30; day++) {
    for (let slot = 0; slot < SLOTS; slot++) assert.equal(Array.from({ length: BLOCKS }, (_, b) => scheduled(stage, slot, b, day)).filter(Boolean).length, stage)
    for (let b = 0; b < BLOCKS; b++) assert.equal(Array.from({ length: SLOTS }, (_, s) => scheduled(stage, s, b, day)).filter(Boolean).length, stage)
  }
})

test('the suburbs are dealt out evenly, and a suburb stays in its block', () => {
  const n = Array(BLOCKS).fill(0)
  for (const [name] of places) n[blockOf(name)]++
  const fair = places.length / BLOCKS
  for (const k of n) assert.ok(Math.abs(k - fair) <= fair * 0.1, k + ' of ' + fair)
  assert.equal(blockOf('Newtown'), 5)
  const { grid } = make()
  for (const [name, , x, y] of places.slice(0, 200)) if (grid.suburbAt(x, -y) === name) assert.equal(grid.blockAt(x, -y), blockOf(name))
  // Nearest means nearest, checked the slow way.
  const random = seeded(3)
  for (let i = 0; i < 300; i++) {
    const x = (random() - 0.5) * 90000, z = (random() - 0.5) * 90000
    let best = null, d = Infinity
    for (const p of places) { const e = Math.hypot(p[2] - x, -p[3] - z); if (e < d) { d = e; best = p } }
    const at = places.find((p) => p[0] === grid.suburbAt(x, z) && Math.abs(Math.hypot(p[2] - x, -p[3] - z) - d) < 1e-6)
    assert.ok(at, best[0] + ' at ' + x + ', ' + z)
  }
  assert.equal(createGrid(null).blockAt(5, 5), 0, 'a map without places')
})

test('the first evening: Newtown has two hours to get used to it, and is warned ten minutes ahead, once', () => {
  const w = make(), b = blockOf('Newtown'), said = []
  assert.equal(w.grid.off(b), false)
  const n = w.grid.next(b)
  assert.equal(clock(n.from), '20:00'); assert.equal(clock(n.to), '22:00')
  for (; w.t < 22.5; w.t += 1 / 60) for (const e of w.grid.tick(b)) said.push([e.name, w.t])
  assert.deepEqual(said.map(([k]) => k), ['soon', 'off', 'on'])
  assert.ok(20 - said[0][1] <= SOON + 1e-6 && 20 - said[0][1] > SOON - 0.03)
  assert.ok(Math.abs(said[1][1] - 20) < 0.03 && Math.abs(said[2][1] - 22) < 0.03)
})

test('the table of a day is what then happens, through every change of stage', () => {
  const w = make({ random: seeded(11), month: 6 })
  for (let day = 0; day < 40; day++) {
    for (let h = 0; h < 24; h += 0.25) {
      w.t = day * 24 + h
      w.grid.tick(0)
      for (const b of [0, 5, 11]) {
        const inTable = w.grid.table(b).some(([from, to]) => h + 1e-6 >= from && h < to - 1e-6)
        assert.equal(inTable, w.grid.off(b), 'day ' + day + ' hour ' + h + ' block ' + b)
        const o = w.grid.outage(b)
        if (o) assert.ok(o.from <= w.t + 1e-6 && o.to > w.t && !w.grid.off(b, o.to))
        const n = w.grid.next(b)
        if (n) assert.ok(n.from >= w.t && w.grid.off(b, n.from) && n.to > n.from)
      }
    }
  }
})

test('the stage turns at 05:00 and 16:00, is announced an hour ahead and then keeps its word', () => {
  assert.deepEqual(period(17.85), [16, 29]); assert.deepEqual(period(4), [-8, 5]); assert.deepEqual(period(24 + 5), [29, 40])
  const w = make({ random: seeded(5) })
  let promised = null, changes = 0
  for (; w.t < 24 * 60; w.t += 0.1) for (const e of w.grid.tick(3)) {
    if (e.name === 'coming') { promised = e; assert.ok(e.at - w.t <= 1 + 1e-6 && e.at - w.t > 0.85); assert.deepEqual(w.grid.coming, { stage: e.stage, at: e.at }) }
    if (e.name === 'stage') { changes++; assert.equal(e.stage, promised.stage); assert.ok(w.t - promised.at < 0.11); assert.ok([5, 16].includes(Math.round(promised.at % 24))) }
  }
  assert.ok(changes > 20)
})

test('winter is darker than summer, and every stage comes round', () => {
  const mean = (month) => { const random = seeded(9), seen = new Set(); let s = 2, sum = 0; for (let i = 0; i < 4000; i++) { s = drawStage(s, new Date(2026, month, 10), i % 2 === 0, random); seen.add(s); sum += s } assert.equal(seen.size, 4); return sum / 4000 }
  const summer = mean(0), winter = mean(6)
  assert.ok(winter > summer + 0.8, summer + ' ' + winter)
  assert.ok(summer > 0.8 && winter < 4.5)
})

test('cuts run out, stretch an outage, and a repair ends it early', () => {
  const w = make({ at: 18.5 }), b = 5
  w.grid.cut(b, 1)
  assert.equal(w.grid.off(b), true); assert.equal(w.grid.outage(b).why, 'cable'); assert.ok(Math.abs(w.grid.outage(b).to - 19.5) < 1e-6)
  w.t = 19.6; assert.equal(w.grid.off(b), false)
  w.t = 20.5; assert.equal(w.grid.outage(b).why, 'schedule')
  w.grid.stretch(b); assert.ok(Math.abs(w.grid.outage(b).to - 24) < 1e-6, 'one slot longer')
  assert.equal(w.grid.restore(b), true); assert.equal(w.grid.off(b), false)
  assert.equal(w.grid.restore(b), false, 'there is nothing left to give back')
  w.t = 24.2; for (let i = 0; i < 9; i++) w.grid.cut(b, 5)
  assert.ok(w.grid.outage(b).to <= w.t + LONGEST + 1e-6)
})

test('the switch wins over the table and over a cut, and only a true outage is real', () => {
  const w = make({ at: 20.5 })
  w.grid.cut(5, 3)
  w.mode = 'off'
  for (let b = 0; b < BLOCKS; b++) assert.equal(w.grid.off(b), false)
  assert.equal(w.grid.next(5), null); assert.equal(w.grid.stage, 0); assert.deepEqual(w.grid.table(5), [])
  w.mode = '6'
  assert.equal(w.grid.stage, 6); assert.equal(Array.from({ length: BLOCKS }, (_, b) => w.grid.off(b)).filter(Boolean).length >= 6, true)
  assert.equal(w.grid.real(5), false, 'a stage somebody set himself')
  w.mode = 'auto'
  assert.equal(w.grid.real(5), true)
})

test('it is the same after a restart, a jump in time and a clock put back; a damaged save starts afresh', () => {
  const w = make({ random: seeded(21) })
  for (; w.t < 90; w.t += 0.2) w.grid.tick(2)
  w.grid.cut(7, 2)
  const before = [w.grid.stage, w.grid.off(7), JSON.stringify(w.grid.table(4))]
  w.open()
  assert.deepEqual([w.grid.stage, w.grid.off(7), JSON.stringify(w.grid.table(4))], before)
  w.t += 200; w.grid.tick(2); assert.ok(w.grid.until > w.t && w.grid.until - w.t <= 13)
  w.t -= 150; w.grid.tick(2); assert.ok(w.grid.until > w.t && w.grid.until - w.t <= 13)
  const writes = w.storage.writes
  for (let i = 0; i < 100; i++) w.grid.tick(2)
  assert.equal(w.storage.writes, writes, 'nothing is written when nothing changes')
  for (const bad of ['{', '7', '[]', '{"stage":3,"until":"x","cuts":{"5":1e9,"99":20,"x":3},"saved":[1]}', '{"stage":4,"until":1e9}']) {
    const d = make({ storage: store({ [GRID_KEY]: bad }) })
    d.grid.tick(1)
    assert.ok(STAGES.includes(d.grid.stage)); assert.ok(d.grid.until - d.t <= 13)
    assert.ok(!d.grid.outage(5) || d.grid.outage(5).to < d.t + 13)
  }
})

test('a cut and a repair change the day from then on, not the hours that are over', () => {
  let t = 24 * 3 + 13.1
  const s = store(), mk = () => createGrid(s, { now: () => t, date: () => new Date(2026, 5, 1), mode: () => 'auto', places: [], random: () => 0.5 })
  let grid = mk()
  const b = Array.from({ length: 12 }, (_, i) => i).find((i) => !grid.off(i) && grid.next(i).from > t + 3 && grid.table(i).some((r) => r[1] < 13)), before = grid.table(b)
  grid.cut(b, 1)
  t += 0.5
  grid = mk()
  assert.deepEqual(grid.table(b).filter((r) => r[1] < 13), before.filter((r) => r[1] < 13))
  assert.ok(grid.table(b).some(([x, y]) => Math.abs(x - 13.1) < 0.01 && Math.abs(y - 14.1) < 0.01), JSON.stringify(grid.table(b)))
  grid.restore(b)
  t += 0.1
  assert.equal(grid.off(b), false)
  assert.ok(grid.table(b).some(([x, y]) => Math.abs(x - 13.1) < 0.01 && Math.abs(y - 13.6) < 0.01), JSON.stringify(grid.table(b)))
})

test('without power: four spazas in ten and seven clubs in ten have a generator, the same ones every night', () => {
  const share = (kind, how) => { let n = 0; for (let i = 0; i < 4000; i++) if (trading(kind, i * 37.5 - 60000, i * -91.2 + 9000, false) === how) n++; return n / 4000 }
  assert.ok(Math.abs(share('spaza', 'generator') - 0.4) < 0.04 && Math.abs(share('spaza', 'candle') - 0.6) < 0.04)
  assert.ok(Math.abs(share('club', 'generator') - 0.7) < 0.04 && Math.abs(share('club', 'shut') - 0.3) < 0.04)
  assert.equal(trading('spaza', 10, 20, true), 'mains')
  assert.equal(trading('spaza', 10, 20, false), trading('spaza', 10, 20, false))
})
