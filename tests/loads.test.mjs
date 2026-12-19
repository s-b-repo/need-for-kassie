// Taxi loads (world.js LOADS): the user's "high risk, low effort" drug runs in a minibus taxi.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { LOADS } from '../public/world.js'
import { ITEMS, BOOT, LAWS } from '../public/inventory.js'
import { vehicles } from '../public/model.js'

test('pay rises from dagga to cocaine to mushrooms, as the user set it, and so do the risk and the stars', () => {
  assert.deepEqual(LOADS.map((L) => L.drug), ['Dagga', 'Cocaine', 'Mushrooms'])
  const pay = (L, km) => L.base + L.per * km
  for (const km of [1.4, 2.2, 3.2]) for (let i = 1; i < LOADS.length; i++) assert.ok(pay(LOADS[i], km) > pay(LOADS[i - 1], km))
  for (let i = 1; i < LOADS.length; i++) {
    assert.ok(LOADS[i].heat > LOADS[i - 1].heat)
    assert.ok(LOADS[i].chance * LOADS[i].checks > LOADS[i - 1].chance * LOADS[i - 1].checks)
  }
  // The best-paid courier run on the board pays R3,200 + R600 a km; every load pays more than that.
  for (const L of LOADS) assert.ok(pay(L, 1.4) > 3200 + 600 * 1.4, L.id)
})

test('each load is boot cargo that fits the taxi, and a search charges it as dealing', () => {
  assert.equal(vehicles[0].body, 'Minibus taxi')
  for (const L of LOADS) {
    const item = ITEMS[L.item]
    assert.ok(item, L.item)
    assert.equal(item.kind, 'cargo')
    assert.ok(L.n * item.size <= BOOT[0], `${L.id}: ${L.n * item.size} units in a ${BOOT[0]}-unit boot`)
    assert.ok(L.n <= item.stack)
    assert.equal(item.law, 'dealing')
    assert.ok(LAWS.dealing.seize && LAWS.dealing.court)
  }
})

test('the world wires the runs: the board, no cooldrink, the drop shut while KSS is behind, the boot cleared', async () => {
  const src = await readFile(new URL('../public/world.js', import.meta.url), 'utf8')
  assert.match(src, /loads\.dataset\.key = 'T'/)
  assert.match(src, /const o = job\?\.load \? \{ can: false/)
  assert.match(src, /const shut = job\.load && chase\.heat > 0/)
  assert.match(src, /if \(job\.load\) nightOut\?\.inv\?\.remove\(job\.load\.item, job\.load\.n\)/)
  assert.match(src, /if \(build\.vehicle !== 0 \|\| !inv \|\| !GOODS\[L\.item\]\) return/)
})
