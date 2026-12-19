// The frame-rate keeper (public/look.js createKeeper): what it sheds, in what order, and how it comes back.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createKeeper } from '../public/look.js'

// Run frames of length dt for `seconds`, applying each step the keeper asks for; return the steps.
function run(keeper, state, dt, seconds, busy = false) {
  const steps = []
  for (let t = 0; t < seconds; t += dt) {
    const step = keeper.frame(dt, { ...state, busy })
    if (step) {
      Object.assign(state, step)
      steps.push({ ...step })
    }
  }
  return steps
}

test('long frames shed the full effects, then thin the cascades, then the rest', () => {
  const keeper = createKeeper(2)
  const state = { level: 2, thin: false, cascades: true }
  const steps = run(keeper, state, 0.05, 30)
  assert.deepEqual(steps, [{ level: 1, thin: false }, { level: 1, thin: true }, { level: 0, thin: true }])
  assert.equal(run(keeper, state, 0.05, 30).length, 0, 'nothing left to shed')
})

test('it waits about three seconds of long frames before shedding', () => {
  const keeper = createKeeper(2)
  const state = { level: 2, thin: false, cascades: true }
  assert.equal(run(keeper, state, 0.04, 2.9).length, 0)
  assert.equal(run(keeper, state, 0.04, 0.2).length, 1)
})

test('while streets are being built, long frames count for a quarter', () => {
  const keeper = createKeeper(2)
  const state = { level: 2, thin: false, cascades: true }
  assert.equal(run(keeper, state, 0.04, 6, true).length, 0)
  assert.equal(run(keeper, state, 0.04, 7, true).length, 1)
})

test('smooth running brings the stages back in reverse, each time more patiently', () => {
  const keeper = createKeeper(2)
  const state = { level: 2, thin: false, cascades: true }
  run(keeper, state, 0.05, 30)
  assert.deepEqual(state, { level: 0, thin: true, cascades: true })
  // Three sheds doubled the patience from 20 s to 160 s.
  assert.equal(keeper.patience, 160)
  assert.deepEqual(run(keeper, state, 0.016, 150), [])
  const back = run(keeper, state, 0.016, 400)
  assert.deepEqual(back, [{ level: 1, thin: true }, { level: 1, thin: false }, { level: 2, thin: false }])
})

test('without cascades it steps the effects alone; it never climbs past what the player chose', () => {
  const keeper = createKeeper(1)
  const state = { level: 1, thin: false, cascades: false }
  assert.deepEqual(run(keeper, state, 0.05, 10), [{ level: 0, thin: false }])
  assert.deepEqual(run(keeper, state, 0.016, 200), [{ level: 1, thin: false }])
  assert.deepEqual(run(keeper, state, 0.016, 400), [])
})

test('choosing a level resets the keeper', () => {
  const keeper = createKeeper(2)
  const state = { level: 2, thin: false, cascades: true }
  run(keeper, state, 0.05, 30)
  keeper.choose(1)
  state.level = 1
  assert.equal(keeper.wanted, 1)
  assert.equal(keeper.patience, 20)
  const back = run(keeper, state, 0.016, 30)
  assert.deepEqual(back, [{ level: 1, thin: false }])
  assert.deepEqual(run(keeper, state, 0.016, 100), [], 'stays at the chosen level')
})
