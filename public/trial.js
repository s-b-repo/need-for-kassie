// A test drive: a minute in a car out of the dealer's window, on real streets, and then back to the dealer. The car is lent
// (world.js trial), so nothing he does to it is kept or charged. A police fine is his own affair.
export function createTrial(h) {
  if (!h.trial) return null
  const { say } = h, name = h.FLEET[h.build.vehicle].name
  let left = h.trial, back = false, told = 0, shown = -1
  return {
    // No work, no race and no load: the minute is for driving.
    hold() { say('Not in the dealer’s car. Buy it first', 3); return true },
    frame(dt) {
      if (h.travelling || back) return
      left -= dt
      // The card is written again when the clock on it changes, not every frame.
      if (Math.ceil(left) !== shown) {
        shown = Math.ceil(left)
        h.goal({ title: 'Test drive', text: name, meta: left > 0 ? 'The dealer is looking at his watch' : 'Time is up', left: Math.max(0, shown), progress: 1 - Math.max(0, left) / h.trial })
      }
      if (!told) { told = 1; say('One minute, and whatever you do to it stays with the dealer. Esc brings it back sooner', 6, { level: 'story' }) }
      if (told === 1 && left < 10) { told = 2; say('Ten seconds. He wants it back', 3) }
      if (left > 0 && !(h.wreck > 0)) return
      back = true
      h.sayNow(h.wreck > 0 ? 'The dealer saw that. He says it was like that when you took it' : 'Time is up. Back to the dealer', 3)
      h.schedule(() => h.leave(), 2200)
    },
    dispose() { h.goal(null) },
  }
}
