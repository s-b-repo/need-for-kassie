// Where the empire, the court, the kasi and the property meet: who is asked first at an arrest, and one garage for all.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const read = (f) => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8')

test('at an arrest the hot money is counted before the court closes the matter', () => {
  const ids = [...read('featureList.js').matchAll(/^  \['(\w+)', create/gm)].map((m) => m[1]), at = (id) => ids.indexOf(id)
  assert.equal(new Set(ids).size, ids.length, 'every feature once')
  assert.ok(at('kss') >= 0 && at('kss') < at('property'), 'the KSS partner who lets him go comes first')
  assert.ok(at('property') < at('court'), 'court answers true for the big ones, and nobody after it is asked')
  assert.equal(ids.at(-1), 'goals')
})

test('a car in the pound does not stand at home, and there is one way to change cars', () => {
  const world = read('world.js')
  assert.match(world, /ownCars = \(\) => \(garage\?\.cars\(\) \?\? \[\]\)\.filter\(\(c\) => !features\.get\('court'\)\?\.court\.holds\(c\.vehicle\)\)/)
  assert.equal(world.match(/function changeCar\(/g).length, 1)
  assert.match(world, /function takeCar\(vehicle\) \{\n    const next = ownCars\(\)/)
})

test('nothing asks for his attention, and nobody at the window keeps him, while he waits to be booked', () => {
  assert.match(read('world.js'), /const quietNow = \(\) => [^\n]*!features\.get\('court'\)\?\.court\.booked/)
  assert.doesNotMatch(read('courtlife.js').match(/const free = [^\n]*/)[0], /h\.ask/)
})
