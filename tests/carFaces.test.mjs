import { test } from 'node:test'
import assert from 'node:assert/strict'
import { buildCar } from '../public/cars3d.js'
import { factory, stock, parts, partName, wingNames, spec, valid } from '../public/model.js'
import { PRICES } from '../public/upgrades.js'

const counts = (car, name) => {
  const o = car.getObjectByName(name)
  return o.geometry.attributes.position.count
}
// Sums the lamp mesh's points: two lamps of a different pattern do not add up to the same.
const face = (vehicle) => {
  const car = buildCar({ ...stock, vehicle })
  const key = counts(car, 'lamps') + '/' + counts(car, 'body')
  car.userData.dispose()
  return key
}

test('no two body styles share a face', () => {
  // One vehicle of each style: 0 to 3 and 9 to 21 (4 to 8 borrow a style).
  const styles = [0, 1, 2, 3, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21]
  assert.equal(new Set(styles.map(face)).size, styles.length)
})

test('every option of a part has a name and a price on every car', () => {
  for (const names of Object.values(wingNames)) assert.equal(names.length, parts.wing.length)
  for (const k of ['rims', 'wing', 'front', 'roof', 'kit', 'exhaust']) {
    if (Array.isArray(PRICES[k])) assert.equal(PRICES[k].length, parts[k].length, k)
    for (let v = 0; v < factory.length; v++)
      for (let i = 0; i < parts[k].length; i++) assert.ok(partName(v, k, i), `${k} ${i} on vehicle ${v}`)
  }
  assert.equal(partName(3, 'wing', 3), 'Canopy')
  assert.equal(partName(10, 'wing', 3), 'Ducktail')
})

test('every spoiler is a trade of its own: more grip always costs top speed', () => {
  const at = (wing) => { const b = { ...stock, wing }; assert.ok(valid(b)); const { top, grip } = spec(b); return { top, grip } }
  // From the one that costs least to the one that holds best: stock, ducktail, lip, GT wing, swan neck.
  const row = [0, 3, 1, 2, 4].map(at)
  for (let i = 1; i < row.length; i++) assert.ok(row[i].top < row[i - 1].top && row[i].grip > row[i - 1].grip, String(i))
  assert.ok(at(2).top < at(0).top && at(2).grip > at(0).grip)
})

test('new wheels and spoilers each change the car, and the police ignore spoilers', () => {
  const shape = (build, name) => {
    const car = buildCar(build), p = []
    car.traverse((o) => { if (o.isMesh && (!name || o.name === name)) { const a = o.geometry.attributes.position.array; let s = 0; for (let i = 0; i < a.length; i++) s += Math.abs(a[i]) * ((i % 7) + 1); p.push(a.length + ':' + s.toFixed(2)) } })
    car.userData.dispose()
    return p.join('|')
  }
  assert.equal(new Set(parts.rims.map((_, rims) => shape({ ...stock, rims }))).size, parts.rims.length)
  for (const vehicle of [0, 2, 3, 9, 10]) assert.equal(new Set(parts.wing.map((_, wing) => shape({ ...stock, vehicle, wing }, 'body'))).size, parts.wing.length, 'vehicle ' + vehicle)
  assert.equal(shape({ ...stock, vehicle: 5, wing: 3 }, 'body'), shape({ ...stock, vehicle: 5, wing: 0 }, 'body'))
})
