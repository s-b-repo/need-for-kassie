// The modules that draw or listen, run on a stand-in page (fakedom.mjs).
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { El, page } from './fakedom.mjs'
import { City } from '../public/roam.js'

const seeded = (seed = 7) => () => (seed = (seed * 16807) % 2147483647) / 2147483647
const on = (fn) => async () => { const p = page(); try { await fn(p) } finally { p.leave() } }
const solid = (o) => { let n = 0; o.traverse((m) => { if (!m.isMesh) return; n++; const a = m.geometry.attributes.position; for (let i = 0; i < a.array.length; i++) assert.ok(Number.isFinite(a.array[i]), m.name) }); return n }

test('corner people: each trade has its own things, moves, and gives its sign back', on(async () => {
  const { createCornerPerson } = await import('../public/corners.js')
  const poses = {}
  for (const [kind, extra] of [['asker', { sign: 'Not a scam just hungry please help' }], ['washer', {}], ['vendor', { item: 'oranges' }], ['vendor', { item: 'roses' }], ['vendor', { item: 'flags' }], ['vendor', { item: 'cold drink' }], ['vendor', { item: 'chargers' }], ['plain', {}]]) {
    const p = createCornerPerson({ kind, seed: 5, ...extra })
    assert.ok(solid(p) >= 8, kind)
    for (const state of ['kerb', 'walking', 'window', 'thanks', 'back']) {
      for (let t = 0; t < 2; t += 0.1) p.userData.update(t, state)
      p.traverse((o) => assert.ok([o.rotation.x, o.rotation.y, o.rotation.z, o.position.y].every(Number.isFinite), kind + ' ' + state))
      const pose = []; p.traverse((o) => pose.push(o.rotation.x.toFixed(2))); (poses[kind] ??= new Set()).add(pose.join())
    }
    p.userData.dispose()
  }
  for (const kind in poses) assert.ok(poses[kind].size > 1, kind + ' does something')
  const looks = new Set()
  for (let seed = 0; seed < 12; seed++) { const p = createCornerPerson({ kind: 'plain', seed }), c = []; p.traverse((m) => { if (m.isMesh) c.push(m.material.color.getHex()) }); looks.add(c.join()); p.userData.dispose() }
  assert.ok(looks.size > 5, 'they do not all look alike')
}))

test('the marshal: stop and go are different, the change is smooth, and the last one takes the kit home', on(async () => {
  const { createMarshal } = await import('../public/marshals.js')
  const a = createMarshal(), b = createMarshal()
  assert.ok(solid(a) >= 7)
  const arms = (m) => { const out = []; m.traverse((o) => { if (/shoulder|elbow/.test(o.name)) out.push(o.rotation.z) }); return out }
  a.userData.update(10, true)
  const stop = arms(a)
  let last = stop, most = 0
  for (let t = 10; t < 12; t += 1 / 60) { a.userData.update(t, false); const now = arms(a); most = Math.max(most, ...now.map((v, i) => Math.abs(v - last[i]))); last = now }
  assert.ok(most < 0.4, 'no arm jumps: ' + most)
  assert.ok(last.some((v, i) => Math.abs(v - stop[i]) > 0.3))
  let freed = 0
  a.children[0].geometry.addEventListener('dispose', () => freed++)
  a.userData.dispose(); a.userData.dispose()
  assert.equal(freed, 0, 'still in use by the other')
  b.userData.dispose()
  assert.equal(freed, 1)
  a.userData.update(20, true)
}))

test('junction details: lamps, names, warnings and paint follow the state of the robots', on(async () => {
  const { junctionDetails } = await import('../public/junctions.js')
  const { signal } = await import('../public/signals.js')
  const edge = (a, b, pts, name) => ({ a, b, pts, kind: 4, flags: 0, width: 7.4, len: 100, e: null, name })
  const node = { key: 'N', x: 0, z: 0, signal: true, edges: [edge('N', 'E', [0, 0, 100, 0], 'Rissik Street'), edge('N', 'W', [0, 0, -100, 0], 'Rissik Street'), edge('N', 'S', [0, 0, 0, 100], 'Jeppe Street'), edge('N', 'U', [0, 0, 0, -100], 'Jeppe Street')] }
  node.heads = [0, Math.PI / 2, Math.PI, -Math.PI / 2].map((arm) => ({ arm, x: 4 * Math.cos(arm), y: 0, z: 4 * Math.sin(arm), cross: 'Jeppe Street' }))
  const scene = new THREE.Scene(), d = junctionDetails(scene, () => 0, () => 0, false)
  const car = { x: 0, z: 40, h: 0 }, shown = () => d.boards.filter((b) => b.mesh.visible).map((b) => b.mesh.name)
  d.update([node], car, 1, { time: 3, signalMode: 1 }, false)
  assert.equal(d.lamp.count, 4)
  assert.ok(d.lines.geometry.drawRange.count > 100, 'stop lines and crossings')
  assert.deepEqual(shown(), ['Jeppe Street'], 'the name for the car driving that way')
  assert.ok(['red', 'green', 'amber'].includes(signal(node, 0, 3, 1)))
  d.update([node], car, 1, { time: 3, signalMode: 2 }, false)
  assert.equal(d.lamp.count, 0)
  assert.ok(shown().includes('4-WAY STOP'))
  d.update([node], car, 1, { time: 3, signalMode: 1 }, true)
  assert.equal(d.lamp.count, 0, 'load-shedding')
  node.heads[0].gone = true
  d.update([node], car, 1, { time: 3, signalMode: 1 }, false)
  assert.equal(d.lamp.count, 3, 'a robot that was knocked over is out')
  d.update([node], { x: 900, z: 900, h: 0 }, 2, { time: 3, signalMode: 1 }, false)
  assert.equal(d.lines.geometry.drawRange.count, 0, 'no paint for a junction far off')
  d.dispose()
  assert.equal(scene.children.length, 0)
}))

test('street trade: signs, stalls and people by day and night, and it clears up', on(async () => {
  const { createStreetTrade, KINDS } = await import('../public/streetTrade.js')
  const city = new City()
  city.add(0, 0, { n: ['Long Street'], r: [[6, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]], b: [] })
  const scene = new THREE.Scene()
  const places = KINDS.flatMap((_, k) => [0, 1, 2, 3].map((j) => [k, 130 + 32 * j + k * 4, -108]))
  const trade = createStreetTrade({ scene, city, ground: () => 0, shops: { places }, ranks: [[250, -92]], random: seeded() })
  const car = { x: 250, z: -98 }
  const day = trade.update(1, car, { night: 0, rain: 0 })
  assert.equal(trade.sites.length, places.length + 1)
  assert.ok(day.some((s) => s.kind === 'vendor'))
  assert.ok(!day.some((s) => s.kind === 'drunk'))
  assert.equal(trade.update(0.1, car, { night: 1 }), day, 'not worked out again every frame')
  const night = trade.update(1, car, { night: 1, rain: 0 })
  assert.ok(!night.some((s) => s.kind === 'vendor'), 'traders have packed up')
  assert.ok(night.filter((s) => s.kind === 'group').length > day.filter((s) => s.kind === 'group').length)
  assert.equal(new Set(night.map((s) => s.key)).size, night.length)
  assert.ok(!trade.update(1, car, { night: 0, rain: 0.9 }).some((s) => s.kind !== 'drunk'), 'nobody stands about in a downpour')
  assert.equal(trade.near(250, -92, 60)?.kind !== undefined, true)
  assert.equal(trade.near(9000, 9000), null)
  trade.update(1, { x: 5000, z: 5000 }, {})
  assert.equal(trade.sites.length, 0)
  trade.dispose()
  assert.equal(scene.children.length, 0)
}))

test('the loading screen: the bar never goes back, tips are shown, Back can be locked, and it goes', on(async ({ body }) => {
  globalThis.requestAnimationFrame = (f) => setTimeout(f, 1)
  try {
    const { loadingScreen, travelStrip, TIPS } = await import('../public/loading.js')
    let back = 0
    const l = loadingScreen(body, { place: 'Soweto', chased: true, onBack: () => back++ }), root = body.querySelector('#loader')
    const percent = () => root.querySelector('.ld-bar').getAttribute('aria-valuenow')
    await l.step('Streets', 0.5)
    await l.step('Shops', 0.2, 'Almost')
    assert.equal(percent(), '50')
    await l.step('More', NaN)
    await l.step('Done', 7)
    assert.equal(percent(), '100')
    assert.ok(root.textContent.includes('Soweto') && root.textContent.includes('Almost') && root.querySelector('.ld-blue'))
    assert.ok(TIPS.length > 10 && root.querySelector('.ld-tip').textContent.length > 5)
    root.querySelector('.ld-back').click()
    assert.equal(back, 1)
    l.lock()
    assert.equal(root.querySelector('.ld-back'), null)
    l.done(true)
    assert.equal(body.querySelector('#loader'), null)
    l.done(); assert.equal(l.step('late', 1), undefined)
    assert.ok(travelStrip('To Sandton').textContent.includes('To Sandton'))
  } finally { delete globalThis.requestAnimationFrame }
}))

test('menus: the arrows move the focus, skip what is off, and stop at the edge', on(async ({ body }) => {
  const { navigate } = await import('../public/menuNav.js')
  const make = (left, top, extra = {}) => { const b = Object.assign(new El('button'), extra); b.rect = { left, top, right: left + 100, bottom: top + 30 }; body.append(b); return b }
  const a = make(0, 0), off = make(0, 40, { disabled: true }), c = make(0, 80), side = make(200, 0, { className: 'active' })
  assert.equal(navigate(body, 'KeyA'), false)
  assert.equal(navigate(body, 'ArrowDown'), true)
  assert.equal(document.activeElement, side, 'starts on the marked one')
  navigate(body, 'ArrowLeft'); assert.equal(document.activeElement, a)
  navigate(body, 'ArrowDown'); assert.equal(document.activeElement, c)
  assert.notEqual(document.activeElement, off)
  assert.equal(navigate(body, 'ArrowDown'), false)
  assert.equal(navigate(new El('div'), 'ArrowDown'), false)
}))

test('ground pictures: without files, or with a broken list, the game goes on with none', on(async () => {
  const { openGround } = await import('../public/ground.js'), had = globalThis.fetch
  try {
    for (const answer of [() => { throw Error('offline') }, () => ({ status: 404 }), () => ({ status: 200, json: async () => ({ tiles: [] }) }), () => ({ status: 200, json: async () => { throw Error('not json') } })]) {
      globalThis.fetch = async () => answer()
      const g = await openGround('http://127.0.0.1/map/')
      assert.equal(g.on, false)
      await g.move(0, 0)
      assert.equal(g.sample(0, 0, []), false)
      g.dispose()
    }
    // One 5 km picture around the middle: read inside the window, refused outside it.
    globalThis.fetch = async (u) => ({ status: 200, json: async () => ({ size_m: 5000, metres_per_px: 10, tiles: [[0, 0]], mean_rgb: [120, 110, 90] }), blob: async () => String(u) })
    globalThis.createImageBitmap = async () => ({ close() {} })
    const g = await openGround('http://127.0.0.1/map/'), out = []
    assert.equal(g.on, true)
    assert.equal(g.sample(0, 0, out), false, 'not before it is there')
    await g.move(2500, -2500)
    assert.equal(g.sample(2500, -2500, out), true)
    assert.equal(out.length, 3)
    assert.equal(g.sample(90000, 0, out), false)
    assert.ok(g.gain >= 0.7 && g.gain <= 2.2)
    g.dispose()
    assert.equal(g.sample(2500, -2500, out), false)
  } finally { globalThis.fetch = had; delete globalThis.createImageBitmap }
}))

test('the drawn car: every body with every part, with no gap in the drawing', async () => {
  const { coupe } = await import('../public/coupe.js')
  const { factory, parts } = await import('../public/model.js')
  const drawings = new Set()
  for (const b of factory) {
    const svg = coupe(b)
    assert.ok(svg.includes('<svg') && svg.trimEnd().endsWith('>') && !/undefined|NaN|\[object/.test(svg), 'car ' + b.vehicle)
    drawings.add(svg)
  }
  assert.ok(drawings.size > 10)
  for (const k in parts) for (let i = 0; i < parts[k].length; i++) assert.ok(!/undefined|NaN/.test(coupe({ ...factory[0], [k]: i })), k + ' ' + i)
})

test('the car radio: stations go round, are remembered, and a song that will not play gives way to the live score', async () => {
  const had = { fetch: globalThis.fetch, Audio: globalThis.Audio }, param = () => ({ value: 0, setTargetAtTime() {}, setValueAtTime() {}, cancelScheduledValues() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {}, cancelAndHoldAtTime() {} })
  const node = () => { const n = { gain: param(), pan: param(), Q: param(), frequency: param(), playbackRate: param(), connect: (to) => to, disconnect() {}, start() {}, stop() {} }; return n }
  const context = { currentTime: 0, sampleRate: 800, destination: {}, createGain: node, createBiquadFilter: node, createStereoPanner: node, createBufferSource: node, createBuffer: (_, n) => ({ getChannelData: () => new Float32Array(n) }) }
  let fail = null, player
  globalThis.Audio = class { constructor() { player = this; this.paused = true } play() { if (fail) return Promise.reject(Object.assign(Error('no'), { name: fail })); this.paused = false; return Promise.resolve() } pause() { this.paused = true } }
  globalThis.fetch = async () => ({ ok: true, json: async () => [{ file: 'a.ogg', title: 'A', bpm: 100 }, { file: '../../evil.ogg', title: 'B', bpm: 1 }, { file: 'c.ogg', title: 'C', bpm: 120 }] })
  let play
  try {
    const { radio, stationCount } = await import('../public/radio.js?test')
    assert.equal(stationCount, 3, 'a file name with a path in it is left out')
    const said = [], kept = []
    play = radio(context, 99, (t) => said.push(t), (n) => kept.push(n))
    assert.match(play.describe(), /Live/)
    play(true)
    for (let i = 0; i < 3; i++) play.next()
    assert.deepEqual(kept, [1, 2, 0])
    assert.ok(said[0].startsWith('A') && said[1].startsWith('C') && said[2].startsWith('Live'))
    play.next()
    assert.equal(player.paused, false)
    play(false); assert.equal(player.paused, true)
    play(true); player.onended()
    assert.equal(kept.at(-1), 2, 'the next song follows')
    fail = 'NotAllowedError'
    play(false); play(true); await new Promise((r) => setImmediate(r))
    assert.equal(kept.at(-1), 2, 'waiting for a click is not a broken song')
    fail = 'NotSupportedError'
    play(true); await new Promise((r) => setImmediate(r))
    assert.equal(kept.at(-1), 0)
  } finally { play?.(false); Object.assign(globalThis, had); if (!had.Audio) delete globalThis.Audio }
})
