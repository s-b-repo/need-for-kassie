// The start lines as places in the city. Every course begins somewhere, and over the road there hangs a chequered frame
// (racemarks.js) that one can drive up to: stop under it, and somebody asks whether you want to race. This says which
// start is near and when to ask; what is drawn and what is asked is raceday.js's.
//
//   const starts = createStarts()
//   starts.frame(dt, car, list, quiet)   → null, or what has happened: { type, start }
//     list    [{ id, x, z }] of every course           quiet   nothing else is going on: a question may be asked
//     type    'near'   a start has come within SHOW metres: put the frame up
//             'far'    it is behind: take the frame down
//             'ask'    the car stands under it
//   starts.near      the start whose frame is up, or null
//   starts.reset()   the frame is needed elsewhere (a race), or could not be put up: look again
export const SHOW = 420, HIDE = 480 // metres
export const UNDER = 16 // metres from the line that still count as standing under it
export const SLOW = 2, STILL = 0.8 // m/s and seconds: standing, and not stopping short for somebody
export const AGAIN = 600 // seconds before the same start asks again: a robot there must not make it a nuisance
const LOOK = 0.5, CLOSER = 40 // seconds between two looks at the list; metres another must be nearer to take over

export function createStarts() {
  const asked = new Map()
  let near = null, clock = 0, look = 0, still = 0
  const away = (car, s) => Math.hypot(car.x - s.x, car.z - s.z)
  return {
    get near() { return near },
    reset() { near = null; look = LOOK; still = 0 },
    frame(dt, car, list, quiet = true) {
      clock += dt
      if ((look -= dt) <= 0) {
        look = LOOK
        const had = near ? away(car, near) : Infinity
        let best = null, d = SHOW
        for (const s of list) { const m = away(car, s); if (m < d) { d = m; best = s } }
        if (best && best !== near && d < had - CLOSER) { near = best; still = 0; return { type: 'near', start: best } }
        if (near && had > HIDE) { const start = near; near = null; return { type: 'far', start } }
      }
      still = near && quiet && Math.abs(car.speed) < SLOW && away(car, near) < UNDER ? still + dt : 0
      if (still < STILL || clock - (asked.get(near.id) ?? -Infinity) < AGAIN) return null
      asked.set(near.id, clock)
      return { type: 'ask', start: near }
    },
  }
}
