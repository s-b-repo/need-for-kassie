// How fast a car is, as one number and a letter: D, C, B, A or S. It is worked out in bench.js, which drives the car and
// takes the time: engine, tyres and tuning are counted in, so a small car with the right parts moves up a class. The best
// times of the race book are kept per class, and a cup says which classes may enter. This module is what the races and
// the cups ask.
import { CLASSES, indexOf, letterFor, letterOf } from './bench.js'
import { factory } from './model.js'

export { CLASSES, indexOf, letterFor, letterOf }
// How much faster than the speed freeway.js allows in a bend a car on good tyres still holds the road, as a share.
// Found by driving every car round the town courses: from nothing at a grip of 1 to an eighth on slicks.
export const spare = (grip) => Math.max(0, Math.min(0.12, 0.4 * (grip - 1)))
// allowed: the letters a cup takes, or null for any.
export const fits = (build, allowed) => !allowed || allowed.includes(letterOf(build))
// May this car enter that cup? Its class says so, or the cup names the car (cup.also): then it may come as it left the
// factory, or slower, but not tuned beyond that.
export const enters = (build, cup) => fits(build, cup.classes) || (!!cup.also?.includes(build.vehicle) && indexOf(build) <= indexOf(factory[build.vehicle]))
