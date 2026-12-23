// Ministers who race each other after dark, with the blue lights off. Every office is invented and nobody in it is
// real. Two ways to meet them: they come past on the main roads at night (bluelights.js, the 'night' tier), and
// the job board has a race against them (world.js ministerRace).
//
//   dark(hour)          is it late enough for a minister to race
//   ministers(n, seed, { level })  the field, in the shape of rivals.js rivals(): [{ name, crew, body, build, paint, glow }]
import { stock, whole, valid } from './model.js'

export const FROM = 20, UNTIL = 5 // hours of the game's clock
export const dark = (hour) => hour >= FROM || hour < UNTIL
export const PURSE = 24000, FEE = 1500
export const CREW = 'The Cabinet'
// Vehicles: the official saloon and the two 4x4s of the motorcades (bluelights.js BUILDS).
export const FIELD = [
  { name: 'Minister of Blue Lights', body: 18 },
  { name: 'Deputy Minister of Gantries', body: 14 },
  { name: 'Minister of Potholes', body: 16 },
  { name: 'Minister of Late Arrivals', body: 14 },
  { name: 'Minister Without Brakes', body: 18 },
]
export function ministers(n, seed = 1, { level = 0.5 } = {}) {
  const from = (seed >>> 0) % FIELD.length
  return Array.from({ length: n }, (_, i) => {
    const m = FIELD[(from + i) % FIELD.length]
    const build = whole({ ...stock, vehicle: m.body, paint: 7, glow: 0, graphics: 0, wing: 0, rims: 1, finish: 1, engine: level > 0.5 ? 2 : 1, tyres: 1, boost: 1, tint: 2 })
    if (!valid(build)) throw Error('ministers: built an invalid car for the ' + m.name)
    // official (cars3d.js) is only for the drawing: black, smoked glass, hidden strobes, four antennas.
    return { name: m.name, crew: CREW, body: m.body, build: { ...build, official: true }, paint: '#15171a', glow: null }
  })
}
