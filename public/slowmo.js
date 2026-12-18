// Slow motion on demand: a meter that fills with risky driving (hustle.js news) and empties while time runs
// slow. Press the key to slow time to SCALE, press again (or run dry) to speed back up; the change eases in
// and out so the camera and the sound do not jolt. Pure logic: the host multiplies its simulation dt by
// `scale` and keeps real time for the meter, the HUD and the sound.
//
//   const slowmo = createSlowmo()
//   slowmo.feed(news)            hustle.js news: tricks fill the meter, a bank tops it up
//   slowmo.gain(amount)          fill directly (0..1)
//   slowmo.press()  ->  { on, reason }   reason when refused: 'empty' (less than MIN) or 'locked'
//   slowmo.frame(realDt, { allowed })  ->  { scale, meter, on, changed: 'on' | 'off' | null }
//                                allowed false (a race, a story drive, a bust, a menu) switches it off
//   slowmo.state     { scale, meter, on }
//
// Sounds: soundstage 'slowmo-on' and 'slowmo-off' when `changed` says so.
export const SCALE = 0.35 // time runs at a third
export const EASE = 0.2 // s for the scale to settle
export const DRAIN = 1 / 5 // a full meter lasts five real seconds
export const MIN = 0.2 // the meter needed to start
export const FILL = 1 / 2500 // meter per hustle point

export function createSlowmo() {
  // lastOn: whether time was slowed at the last frame, so `changed` reports presses as well.
  let meter = 0, on = false, scale = 1, locked = false, lastOn = false
  const clamp = (v) => Math.max(0, Math.min(1, v))
  return {
    feed(news = []) {
      for (const n of news) {
        if (n.type === 'add') meter = clamp(meter + (n.points || 0) * FILL * (n.kind === 'thread' || n.kind === 'close-pass' ? 1.5 : 1))
        else if (n.type === 'bank') meter = clamp(meter + Math.min(0.25, (n.total || 0) / 20000))
      }
    },
    gain(amount) { meter = clamp(meter + (+amount || 0)) },
    press() {
      if (on) { on = false; return { on } }
      if (locked) return { on: false, reason: 'locked' }
      if (meter < MIN) return { on: false, reason: 'empty' }
      on = true
      return { on }
    },
    frame(dt, { allowed = true } = {}) {
      let changed = null
      locked = !allowed
      if (on && !allowed) on = false
      if (on) {
        meter = clamp(meter - DRAIN * Math.max(0, dt || 0))
        if (meter <= 0) on = false
      }
      if (on !== lastOn) changed = on ? 'on' : 'off'
      lastOn = on
      // Ease towards the target: about EASE seconds to settle.
      const target = on ? SCALE : 1
      const k = 1 - Math.exp(-Math.max(0, dt || 0) * (3 / EASE))
      scale += (target - scale) * k
      if (Math.abs(scale - target) < 0.002) scale = target
      return { scale, meter, on, changed }
    },
    get state() { return { scale, meter, on } },
  }
}
