// The work in the dark on the real streets (gridlife.js, gridwork.js): what the board offers, the drums, the watch, the
// harvest, and a stolen cable.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { page } from './fakedom.mjs'
import { openStreet } from './streetworld.mjs'
import { manifest } from './tiles.mjs'
import { createGrid } from '../public/grid.js'
import { createGridLife } from '../public/gridlife.js'
import { WORK, dieselPay } from '../public/gridwork.js'

const lines = JSON.parse(readFileSync(new URL('../public/map/power.json', import.meta.url), 'utf8'))
const { hypot, floor } = Math
async function town(over = {}) {
  const leave = page(), p = manifest.places.find((q) => q[0] === 'Newtown'), w = await openStreet({ x: p[2], z: -p[3] }), { h } = w
  w.total = 20.1
  w.shed = 'auto'
  const mains = createGrid(h.storage, { now: () => w.total, date: () => new Date(2026, 6, 3), mode: () => w.shed, places: manifest.places, random: h.random })
  w.move(p[2], -p[3])
  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined) n.textContent = text; return n }
  Object.assign(h, {
    mains, el, blockAt: mains.blockAt, calendar: { get total() { return w.total } }, controls: { get loadShed() { return w.shed } }, grid: { label: 'x  ·  y' }, syncGrid() { w.synced = (w.synced ?? 0) + 1 }, cue() {},
    barriers: { powerLines: lines, blocks: () => [] }, chase: { heat: 0, units: [], raise(n) { this.heat = n } }, closePanel() {}, racing: () => false, cases: { text: (...a) => (w.texts ??= []).push(a) }, clockText: (s) => floor(s) + ' s',
    nightOut: { within: (x, z, r) => [{ kind: 'club', x: p[2] + 1500, z: -p[3] }, { kind: 'club', x: p[2] + 300, z: -p[3] }, { kind: 'spaza', x: p[2] + 1200, z: -p[3] }].filter((q) => hypot(q.x - x, q.z - z) < r) }, ...over,
  })
  w.life = createGridLife(h)
  w.over = () => w.life.ended()
  // Everything is dark: a cut holds every block, so that a test does not hang on one name's block.
  for (let b = 0; b < 12; b++) mains.cut(b, 6)
  w.button = (text, fn) => { const b = el('button', '', text); b.onclick = fn; return b }
  w.cards = () => w.life.jobs({ tags: () => el('span'), button: w.button }).flatMap((s) => s.rows)
  w.run = async (seconds, stop) => { for (let t = 0; t < seconds && !stop?.(); t += 0.1) { w.total += 0.1 / 150; w.tick(0.1); w.life.frame(0.1); if ((t * 10 | 0) % 50 === 0) await new Promise((r) => setTimeout(r, 0)) } }
  w.at = () => { const s = h.job.stops[h.job.step]; w.move(s[1], s[2]) }
  w.leave = () => leave.leave()
  return w
}

test('the board: three jobs while blocks are dark, none in the light, and nothing when it is switched off', async () => {
  const w = await town()
  try {
    assert.deepEqual(w.cards().map((b) => !!b.disabled), [false, false, false])
    w.shed = '4' // a stage held in the menu makes no true outage
    assert.ok(w.cards().every((b) => b.disabled))
    w.shed = 'off'
    assert.equal(w.life.jobs({ tags: () => null, button: w.button }), null)
  } finally { w.leave() }
})

test('diesel: a crash costs a drum, the club runs on it afterwards, and does not ask twice', async () => {
  const w = await town(), { h } = w
  try {
    w.cards()[0].onclick()
    assert.equal(h.job.id, WORK.diesel.id)
    await w.planning
    assert.equal(h.job.pay, dieselPay(1.95))
    w.tick(0.1)
    h.car.damage += 0.1
    w.tick(0.1)
    w.at()
    w.tick(0.1)
    assert.deepEqual([w.result?.won, w.result?.job.pay], [true, Math.round(dieselPay(1.95) * 0.08) * 10])
    const p = manifest.places.find((q) => q[0] === 'Newtown')
    w.move(p[2], -p[3])
    assert.ok(w.cards()[0].disabled)
  } finally { w.leave() }
})

test('the watch: nobody stops them and the cable goes; ram them and the block has power early', async () => {
  for (const good of [false, true]) {
    const w = await town(), { h } = w
    try {
      w.cards()[1].onclick()
      await w.planning
      const b = h.blockAt(h.job.stops[0][1], h.job.stops[0][2])
      w.at()
      await w.run(400, () => { if (good) for (const a of h.actors.list) if (h.job && a.name === 'Copper Kings') a.onHit(20, a); return !!w.result })
      assert.equal(w.result?.won, good, w.said.join(' / '))
      assert.equal(h.mains.off(b), !good)
      assert.ok(w.said.some((s) => /bakkie without lights/.test(s)))
    } finally { w.leave() }
  }
})

test('the harvest: thirty seconds at the fence, three stars, and the block stays dark longer', async () => {
  const w = await town(), { h } = w
  try {
    w.cards()[2].onclick()
    await w.planning
    const b = h.blockAt(h.job.stops[0][1], h.job.stops[0][2])
    h.mains.restore(b); h.mains.cut(b, 2)
    const until = h.mains.outage(b).to
    w.at()
    await w.run(60, () => h.chase.heat > 0)
    assert.equal(h.chase.heat, 3)
    assert.ok(h.mains.outage(b).to >= until + 1.9)
    await w.planning
    w.at()
    await w.run(2, () => !!w.result)
    assert.deepEqual([w.result?.won, w.result?.job.pay], [true, 9000])
    assert.ok(w.cards()[2].disabled, 'once a day')
  } finally { w.leave() }
})

test('cable thieves on the pavement: let them go and the block is dark, stop them and it is not', async () => {
  const w = await town(), { h } = w, [x, z] = [h.car.x, h.car.z], b = h.blockAt(x, z)
  try {
    h.mains.restore(b)
    w.life.heard('crime-over', { id: 'bag', good: false, x, z })
    w.life.heard('crime-over', { id: 'cable', good: true, x, z })
    assert.equal(h.mains.off(b), false)
    w.life.heard('crime-over', { id: 'cable', good: false, x, z })
    assert.equal(h.mains.outage(b).why, 'cable')
  } finally { w.leave() }
})
