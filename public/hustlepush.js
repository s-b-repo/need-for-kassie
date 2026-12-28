// Active Push-Your-Luck Hustle Overclock & Manual Exhaust Flame Purge / Anti-Lag Pop toy.
// Pure logic (no DOM, no Three.js) layered cleanly beside hustle.js without changing baseline payouts.
//
//   const push = createHustlePush()
//   push.triggerPurge({ car, hustleLive, hustleTotal, allowed, electric })
//     - Anytime: fires a 3-pop exhaust flame burst (or electric arc pulse on Igoli Hyper) and emits
//       heardEvent: 'revpop' so street crowds & voices react.
//     - Mid-combo (hustleLive): spends 10% boost to stack Overclock (+35% / +75% / +125%), extends the
//       hustle decay timer by +2.5s, and escalates KSS alert risk at stacks 2 and 3.
//   push.step(dt)                           drains scheduled triple-pop timings
//   push.canEarlyBank({ hustleLive, speed, seen })  safe 85% early cash-out when pulled over unseen
//   push.onBank(baseCash, { early })        computes boosted payout and clears stacks
//   push.onLose(why)                        clears stacks when combo breaks

const { max, round } = Math

export const PURGE_COOLDOWN = 1.6 // s between flame purges
export const OVERCLOCK_COST = 0.10 // boost tank fraction per overclock stack
export const MAX_STACKS = 3
export const STACK_BONUSES = [0, 0.35, 0.75, 1.25] // stacks 0..3 -> 1.0x, 1.35x, 1.75x, 2.25x
export const TIMER_EXTEND = 2.5 // s added to hustle decay window on overclock
export const POP_OFFSETS = [0, 0.09, 0.19] // s schedule for triple exhaust pop
export const EARLY_BANK_MAX_SPEED = 4.5 // m/s max speed for clean early cash-out
export const EARLY_BANK_MULT = 0.85 // 85% payout on safe early bank (100% if ridden out)

const CALLOUTS = [
  '',
  'PUSH LUCK ×1 (+35%)',
  'OVERCLOCK ×2 (+75%) — KSS ALERT!',
  'ALL-IN ×3 (+125%) — MAX HEAT!',
]

export function createHustlePush() {
  let stacks = 0
  let cooldown = 0
  let popTimers = []

  function reset() {
    stacks = 0
    cooldown = 0
    popTimers = []
  }

  function schedulePops() {
    popTimers = POP_OFFSETS.slice()
  }

  function triggerPurge({ car = null, hustleLive = false, hustleTotal = 0, allowed = true, electric = false } = {}) {
    if (!allowed) return { ok: false, reason: 'disallowed' }
    if (cooldown > 0) return { ok: false, reason: 'cooldown', cooldown }

    cooldown = PURGE_COOLDOWN
    schedulePops()
    const sound = electric ? 'arc-pulse' : 'anti-lag'
    const baseCallout = electric ? 'ARC PURGE!' : 'FLAME PURGE!'

    if (!hustleLive || !(hustleTotal > 0)) {
      return {
        ok: true,
        mode: 'toy',
        stacks,
        mult: 1 + STACK_BONUSES[stacks],
        bonusFrac: STACK_BONUSES[stacks],
        tankCost: 0,
        timerExtend: 0,
        kssRisk: 0,
        heatAlert: false,
        instantHeat: false,
        callout: baseCallout,
        heardEvent: 'revpop',
        sound,
        pops: POP_OFFSETS.length,
      }
    }

    if (stacks >= MAX_STACKS) {
      return {
        ok: true,
        mode: 'maxed',
        stacks,
        mult: 1 + STACK_BONUSES[stacks],
        bonusFrac: STACK_BONUSES[stacks],
        tankCost: 0,
        timerExtend: 0,
        kssRisk: 1.0,
        heatAlert: true,
        instantHeat: false,
        callout: 'MAX OVERCLOCK ×3!',
        heardEvent: 'revpop',
        sound,
        pops: POP_OFFSETS.length,
      }
    }

    if ((car?.tank ?? 0) < OVERCLOCK_COST) {
      return {
        ok: true,
        mode: 'toy-low-boost',
        stacks,
        mult: 1 + STACK_BONUSES[stacks],
        bonusFrac: STACK_BONUSES[stacks],
        tankCost: 0,
        timerExtend: 0,
        kssRisk: 0,
        heatAlert: false,
        instantHeat: false,
        callout: baseCallout,
        heardEvent: 'revpop',
        sound,
        pops: POP_OFFSETS.length,
      }
    }

    stacks++
    const bonusFrac = STACK_BONUSES[stacks]
    const mult = 1 + bonusFrac
    const kssRisk = stacks === 1 ? 0 : stacks === 2 ? 0.5 : 1.0

    return {
      ok: true,
      mode: 'overclock',
      stacks,
      mult,
      bonusFrac,
      tankCost: OVERCLOCK_COST,
      timerExtend: TIMER_EXTEND,
      kssRisk,
      heatAlert: stacks >= 2,
      instantHeat: stacks >= 3,
      callout: CALLOUTS[stacks],
      heardEvent: 'revpop',
      sound,
      pops: POP_OFFSETS.length,
    }
  }

  function step(dt) {
    if (!(dt > 0)) return { pops: 0, flame: false }
    cooldown = max(0, cooldown - dt)
    let pops = 0
    const next = []
    for (const t of popTimers) {
      const rem = t - dt
      if (rem <= 0) pops++
      else next.push(rem)
    }
    popTimers = next
    return { pops, flame: pops > 0 }
  }

  function canEarlyBank({ hustleLive = false, speed = 0, seen = false } = {}) {
    return Boolean(hustleLive && stacks > 0 && speed <= EARLY_BANK_MAX_SPEED && !seen)
  }

  function onBank(baseCash = 0, { early = false } = {}) {
    const cleanBase = max(0, round(baseCash))
    const stacksUsed = stacks
    const mult = 1 + STACK_BONUSES[stacksUsed]
    const boosted = round(cleanBase * mult)
    const total = early && stacksUsed > 0 ? round(boosted * EARLY_BANK_MULT) : boosted
    const bonusCash = total - cleanBase
    stacks = 0
    return { total, baseCash: cleanBase, bonusCash, mult, early: Boolean(early && stacksUsed > 0), stacksUsed }
  }

  function onLose(why = 'crash') {
    const lostStacks = stacks
    stacks = 0
    return { lostStacks, why }
  }

  return {
    triggerPurge,
    step,
    canEarlyBank,
    onBank,
    onLose,
    reset,
    get state() {
      return {
        stacks,
        mult: 1 + STACK_BONUSES[stacks],
        bonusPct: round(STACK_BONUSES[stacks] * 100),
        cooldown,
        pendingPops: popTimers.length,
        maxStacks: MAX_STACKS,
      }
    },
  }
}
