// The start lines as places (public/racestarts.js): the frame goes up when one is near and comes down behind the car, and
// the question comes to somebody who stands under it, once.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createStarts, SHOW, HIDE, UNDER, AGAIN } from '../public/racestarts.js'

const list = [{ id: 'gold', x: 0, z: 0 }, { id: 'climb', x: 0, z: -900 }, { id: 'far', x: 9000, z: 0 }]
const car = (x, z, speed = 15) => ({ x, z, speed })
// The first thing that happens within s seconds of standing or driving there.
const during = (starts, s, c, quiet) => { for (let t = 0; t < s; t += 0.1) { const e = starts.frame(0.1, c, list, quiet); if (e) return e } return null }

test('the frame goes up when a start is near, and comes down when it is behind', () => {
  const s = createStarts()
  assert.equal(during(s, 3, car(SHOW + 60, 0)), null)
  assert.deepEqual(during(s, 1, car(SHOW - 20, 0)), { type: 'near', start: list[0] })
  assert.equal(during(s, 3, car(SHOW + 20, 0)), null, 'not up and down at the edge')
  assert.deepEqual(during(s, 1, car(HIDE + 5, 0)), { type: 'far', start: list[0] })
  assert.equal(s.near, null)
})

test('between two starts the nearer one has the frame, and not turn and turn about', () => {
  const s = createStarts()
  assert.equal(during(s, 1, car(0, -400)).start.id, 'gold')
  assert.equal(during(s, 2, car(0, -460)), null)
  assert.equal(during(s, 1, car(0, -600)).start.id, 'climb')
})

test('standing under it is asked about once, not while something else is on, and again another time', () => {
  const s = createStarts(), stand = car(UNDER - 4, 0, 0)
  during(s, 1, stand)
  assert.equal(during(s, 0.5, stand), null, 'not at once')
  assert.equal(during(s, 5, stand, false), null)
  assert.equal(during(s, 5, car(UNDER - 4, 0, 6)), null, 'not driving through')
  assert.equal(during(s, 5, car(UNDER + 4, 0, 0)), null, 'not down the road')
  assert.equal(during(s, 2, stand).type, 'ask')
  assert.equal(during(s, 30, stand), null)
  assert.equal(during(s, AGAIN, stand).type, 'ask')
})

test('after a race the frame goes up once more', () => {
  const s = createStarts()
  during(s, 1, car(50, 0))
  s.reset()
  assert.equal(s.near, null)
  assert.equal(during(s, 1, car(50, 0)).type, 'near')
})
