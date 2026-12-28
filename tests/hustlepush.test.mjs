import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createHustlePush,
  PURGE_COOLDOWN,
  OVERCLOCK_COST,
  MAX_STACKS,
  STACK_BONUSES,
  TIMER_EXTEND,
  EARLY_BANK_MULT,
} from '../public/hustlepush.js'

test('flame purge works anytime as a street toy with 3 timed exhaust pops and revpop broadcast', () => {
  const push = createHustlePush()
  const res = push.triggerPurge({ car: { tank: 0 }, hustleLive: false, allowed: true, electric: false })
  assert.equal(res.ok, true)
  assert.equal(res.mode, 'toy')
  assert.equal(res.tankCost, 0)
  assert.equal(res.heardEvent, 'revpop')
  assert.equal(res.sound, 'anti-lag')

  // Drain all 3 scheduled pops across 0.25s
  let totalPops = 0
  for (let i = 0; i < 25; i++) totalPops += push.step(0.01).pops
  assert.equal(totalPops, 3)

  // Respects cooldown
  assert.equal(push.triggerPurge({ allowed: true }).reason, 'cooldown')

  // Electric vehicle uses Arc Purge audio/label
  push.step(PURGE_COOLDOWN)
  const ev = push.triggerPurge({ allowed: true, electric: true })
  assert.equal(ev.callout, 'ARC PURGE!')
  assert.equal(ev.sound, 'arc-pulse')
})

test('mid-combo Overclock stacks 1..3 escalate bonus, timer extension, and KSS heat risk', () => {
  const push = createHustlePush()
  const car = { tank: 0.9 }

  const s1 = push.triggerPurge({ car, hustleLive: true, hustleTotal: 1000, allowed: true })
  assert.equal(s1.mode, 'overclock')
  assert.equal(s1.stacks, 1)
  assert.equal(s1.mult, 1 + STACK_BONUSES[1])
  assert.equal(s1.tankCost, OVERCLOCK_COST)
  assert.equal(s1.timerExtend, TIMER_EXTEND)
  assert.equal(s1.heatAlert, false)

  push.step(PURGE_COOLDOWN + 0.1)
  const s2 = push.triggerPurge({ car, hustleLive: true, hustleTotal: 1000, allowed: true })
  assert.equal(s2.stacks, 2)
  assert.equal(s2.mult, 1 + STACK_BONUSES[2])
  assert.equal(s2.heatAlert, true)
  assert.equal(s2.instantHeat, false)

  push.step(PURGE_COOLDOWN + 0.1)
  const s3 = push.triggerPurge({ car, hustleLive: true, hustleTotal: 1000, allowed: true })
  assert.equal(s3.stacks, MAX_STACKS)
  assert.equal(s3.mult, 1 + STACK_BONUSES[3])
  assert.equal(s3.instantHeat, true)

  // At max stacks, extra purge still fires flair without adding stacks or consuming boost
  push.step(PURGE_COOLDOWN + 0.1)
  const s4 = push.triggerPurge({ car, hustleLive: true, hustleTotal: 1000, allowed: true })
  assert.equal(s4.mode, 'maxed')
  assert.equal(s4.tankCost, 0)
  assert.equal(push.state.stacks, MAX_STACKS)

  // Riding out the timer pays full 2.25x and clears stacks
  const banked = push.onBank(1000, { early: false })
  assert.equal(banked.total, 2250)
  assert.equal(banked.bonusCash, 1250)
  assert.equal(push.state.stacks, 0)
})

test('early cash-out requires low speed & unseen, pays 85% of boosted pot; crash clears stacks', () => {
  const push = createHustlePush()
  push.triggerPurge({ car: { tank: 0.5 }, hustleLive: true, hustleTotal: 1000, allowed: true })

  assert.equal(push.canEarlyBank({ hustleLive: true, speed: 2, seen: false }), true)
  assert.equal(push.canEarlyBank({ hustleLive: true, speed: 12, seen: false }), false)
  assert.equal(push.canEarlyBank({ hustleLive: true, speed: 2, seen: true }), false)

  const early = push.onBank(1000, { early: true })
  assert.equal(early.early, true)
  assert.equal(early.total, Math.round(1000 * (1 + STACK_BONUSES[1]) * EARLY_BANK_MULT))
  assert.equal(push.state.stacks, 0)

  // Crash loses stacks cleanly
  push.step(PURGE_COOLDOWN + 0.1)
  push.triggerPurge({ car: { tank: 0.5 }, hustleLive: true, hustleTotal: 1000, allowed: true })
  const lost = push.onLose('crash')
  assert.equal(lost.lostStacks, 1)
  assert.equal(push.state.stacks, 0)
})
