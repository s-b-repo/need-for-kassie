// The world interactivity side: public/worldevents.js, with a fake online hook (the same funnel
// as netplay: on() registers a listener that receives every mesh-* message) and a fake events
// table. No network: the messages are pushed straight into the registered listeners.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createWorldEvents, DEFAULT_EVENTS } from '../public/worldevents.js'

// A fake online hook: on() registers listeners, off() removes them.
function fakeOnline() {
  const fns = []
  return {
    online: {
      on: (fn) => fns.push(fn),
      off: (fn) => { const i = fns.indexOf(fn); if (i >= 0) fns.splice(i, 1) }
    },
    fns
  }
}
// Push a message to every registered listener.
const send = (fns, m) => { for (const fn of fns) fn(m) }

test('mesh-world records the map and calls onStart once with its start', () => {
  const { online, fns } = fakeOnline()
  let start = null, calls = 0
  const onStart = (s) => { start = s; calls++ }
  const we = createWorldEvents({ online, events: { note: () => {} }, onStart })
  send(fns, { type: 'mesh-world', map: 'm1', start: { x: 0, z: 0 }, world: 'w', members: [] })
  assert.equal(calls, 1)
  assert.deepEqual(start, { x: 0, z: 0 })
  // Later starts (another mesh-world, or the mesh-start notice) must not call onStart again.
  send(fns, { type: 'mesh-world', map: 'm1', start: { x: 9, z: 9 } })
  send(fns, { type: 'mesh-start', start: { x: 7, z: 7 } })
  assert.equal(calls, 1, 'onStart called once')
  assert.deepEqual(start, { x: 0, z: 0 })
  // A mesh-world without a start records the map but calls onStart nothing.
  send(fns, { type: 'mesh-world', map: 'm2' })
  assert.equal(calls, 1)
  we.dispose()
})

test('mesh-world-event with the matching map dispatches to the handler with (event, ctx)', () => {
  const { online, fns } = fakeOnline()
  const seen = []
  const events = { boom: (event, ctx) => seen.push({ event, ctx }) }
  const we = createWorldEvents({ online, events, onStart: () => {} })
  send(fns, { type: 'mesh-world', map: 'm1', start: { x: 0, z: 0 } })
  const ev = { type: 'boom', at: { x: 1, z: 2 } }
  send(fns, { type: 'mesh-world-event', map: 'm1', event: ev, from: 'p1' })
  assert.equal(seen.length, 1)
  assert.equal(seen[0].event, ev)
  assert.deepEqual(seen[0].ctx, { map: 'm1', from: 'p1', event: ev })
  we.dispose()
})

test('a mesh-world-event with the wrong map is ignored', () => {
  const { online, fns } = fakeOnline()
  let calls = 0
  const events = { boom: () => { calls++ } }
  const we = createWorldEvents({ online, events, onStart: () => {} })
  send(fns, { type: 'mesh-world', map: 'm1', start: { x: 0, z: 0 } })
  send(fns, { type: 'mesh-world-event', map: 'other', event: { type: 'boom' }, from: 'p1' })
  assert.equal(calls, 0)
  // Before any mesh-world, nothing is known, so nothing is handled either.
  send(fns, { type: 'mesh-world-event', map: undefined, event: { type: 'boom' }, from: 'p1' })
  assert.equal(calls, 0)
  we.dispose()
})

test('an unknown event type is ignored', () => {
  const { online, fns } = fakeOnline()
  let calls = 0
  const events = { boom: () => { calls++ } }
  const we = createWorldEvents({ online, events, onStart: () => {} })
  send(fns, { type: 'mesh-world', map: 'm1', start: { x: 0, z: 0 } })
  send(fns, { type: 'mesh-world-event', map: 'm1', event: { type: 'nope' }, from: 'p1' })
  assert.equal(calls, 0)
  we.dispose()
})

test('mesh-start also carries the start to onStart', () => {
  const { online, fns } = fakeOnline()
  let start = null
  const we = createWorldEvents({ online, events: {}, onStart: (s) => { start = s } })
  send(fns, { type: 'mesh-start', start: { x: 4, z: 5 } })
  assert.deepEqual(start, { x: 4, z: 5 })
  // A mesh-world start still wins when it arrives first: onStart is called once.
  const { online: online2, fns: fns2 } = fakeOnline()
  let start2 = null
  const we2 = createWorldEvents({ online: online2, events: {}, onStart: (s) => { start2 = s } })
  send(fns2, { type: 'mesh-world', map: 'm1', start: { x: 1, z: 1 } })
  send(fns2, { type: 'mesh-start', start: { x: 4, z: 5 } })
  assert.deepEqual(start2, { x: 1, z: 1 })
  we2.dispose()
  we.dispose()
})

test('the module ships at least one default event handler', () => {
  const keys = Object.keys(DEFAULT_EVENTS)
  assert.ok(keys.length >= 1, 'at least one handler')
  for (const k of keys) assert.equal(typeof DEFAULT_EVENTS[k], 'function', k + ' is a handler')
})

test('dispose removes the listener', () => {
  const { online, fns } = fakeOnline()
  let calls = 0
  const events = { boom: () => { calls++ } }
  const we = createWorldEvents({ online, events, onStart: () => {} })
  assert.equal(fns.length, 1)
  we.dispose()
  assert.equal(fns.length, 0)
  send(fns, { type: 'mesh-world', map: 'm1', start: { x: 0, z: 0 } })
  send(fns, { type: 'mesh-world-event', map: 'm1', event: { type: 'boom' }, from: 'p1' })
  assert.equal(calls, 0)
})
