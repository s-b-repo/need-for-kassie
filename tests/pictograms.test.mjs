// Trade pictograms for painted shop signs (public/pictograms.js): one for every sign kind, drawn as
// intended. Each is rasterised here, its fill rule applied, and probed where it must be ink or bare.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PICTOGRAMS, drawPictogram } from '../public/pictograms.js'
import { SIGNS } from '../public/looks.js'

// Flatten absolute M L H V C Z path data into closed rings.
function rings(d) {
  const tok = d.match(/[MLHVCZ]|-?\d*\.?\d+(?:e-?\d+)?/g)
  const out = []
  let ring = null, x = 0, y = 0, i = 0, cmd = ''
  const num = () => +tok[i++]
  while (i < tok.length) {
    if (/[MLHVCZ]/.test(tok[i])) cmd = tok[i++]
    else assert.ok(cmd && cmd !== 'Z', 'a number with no command')
    if (cmd === 'M') { x = num(); y = num(); ring = [[x, y]]; out.push(ring); cmd = 'L' }
    else if (cmd === 'L') { x = num(); y = num(); ring.push([x, y]) }
    else if (cmd === 'H') { x = num(); ring.push([x, y]) }
    else if (cmd === 'V') { y = num(); ring.push([x, y]) }
    else if (cmd === 'C') {
      const [x1, y1, x2, y2, x3, y3] = [num(), num(), num(), num(), num(), num()]
      for (let k = 1; k <= 12; k++) {
        const t = k / 12, u = 1 - t
        ring.push([u * u * u * x + 3 * u * u * t * x1 + 3 * u * t * t * x2 + t * t * t * x3, u * u * u * y + 3 * u * u * t * y1 + 3 * u * t * t * y2 + t * t * t * y3])
      }
      x = x3; y = y3
    } else if (cmd === 'Z') { cmd = '' }
  }
  return out
}
// Whether (px, py) is ink, by the path's fill rule.
function inked(rs, rule, px, py) {
  let wind = 0, cross = 0
  for (const r of rs)
    for (let k = 0; k < r.length; k++) {
      const [ax, ay] = r[k], [bx, by] = r[(k + 1) % r.length]
      if ((ay <= py) !== (by <= py)) {
        const x = ax + ((py - ay) / (by - ay)) * (bx - ax)
        if (x > px) { cross++; wind += by > ay ? 1 : -1 }
      }
    }
  return rule === 'evenodd' ? cross % 2 === 1 : wind !== 0
}

// Points that must be ink (true) or bare (false): the holes and parts that a wrong winding loses.
const PROBES = {
  spaza: [[50, 50, true], [32, 66, false], [50, 66, false], [50, 22, true], [50, 30, false]],
  liquor: [[50, 50, true], [50, 70, false], [50, 3, true], [50, 20, true]],
  hair: [[28, 76, false], [72, 76, false], [16, 76, true], [50, 48, true], [50, 34, false], [77, 9, true], [23, 9, true]],
  butchery: [[40, 50, true], [17, 35, false], [85, 48, true]],
  auto: [[50, 50, false], [50, 42, true], [50, 30, false], [50, 15, true], [90, 50, false]],
  food: [[50, 80, true], [47, 25, true], [20, 15, false]],
  clothing: [[50, 60, true], [50, 12, false], [8, 40, true]],
  hardware: [[37, 32, true], [70, 70, true], [85, 20, false]],
  pharmacy: [[50, 50, true], [20, 20, false], [15, 50, true]],
  grocery: [[50, 60, true], [70, 13, true], [50, 20, true], [10, 10, false]],
  phones: [[50, 50, false], [30, 50, true], [50, 87, false], [50, 82, true]],
  furniture: [[50, 44, true], [14, 60, true], [50, 85, false]],
  carwash: [[40, 57, false], [60, 57, false], [50, 70, true], [50, 18, true], [28, 80, true], [50, 40, false]],
  church: [[50, 60, true], [30, 34, true], [30, 60, false]],
  school: [[20, 70, true], [30, 48, false], [70, 48, false], [80, 70, true], [50, 10, false]],
  clinic: [[25, 30, true], [75, 60, true], [25, 47, false], [48, 58, false], [50, 95, false]],
  shop: [[50, 60, true], [50, 17, true], [50, 26, false]],
}

test('pictograms: one for each sign kind, inside its box, a fair share inked, drawn as meant', () => {
  assert.equal(PICTOGRAMS.length, SIGNS.length)
  assert.equal(PICTOGRAMS[0], null)
  for (let s = 1; s < SIGNS.length; s++) {
    const name = SIGNS[s], p = PICTOGRAMS[s]
    assert.ok(p && typeof p.d === 'string' && ['nonzero', 'evenodd'].includes(p.rule), name)
    assert.ok(!/[a-z]/.test(p.d.replace(/e-?\d/g, '')), `${name}: absolute commands only`)
    const rs = rings(p.d)
    for (const r of rs) for (const [x, y] of r) assert.ok(x >= -0.5 && x <= 100.5 && y >= -0.5 && y <= 100.5, `${name}: ${x}, ${y} outside the box`)
    let ink = 0
    for (let i = 0; i < 100; i++) for (let j = 0; j < 100; j++) if (inked(rs, p.rule, i + 0.5, j + 0.5)) ink++
    assert.ok(ink > 1500 && ink < 7000, `${name}: ${ink} of 10000 inked`)
    assert.ok(PROBES[name], `${name} has probes`)
    for (const [x, y, want] of PROBES[name]) assert.equal(inked(rs, p.rule, x, y), want, `${name} at ${x}, ${y}`)
  }
})

test('drawPictogram fills on a canvas with the rule, and declines without one', () => {
  const calls = []
  globalThis.Path2D = class { constructor(d) { this.d = d } }
  const ctx = { save: () => calls.push('save'), restore: () => calls.push('restore'), translate: (x, y) => calls.push(['t', x, y]), scale: (a) => calls.push(['s', a]), fill: (p, rule) => calls.push(['fill', p.d.length > 10, rule]) }
  assert.ok(drawPictogram(ctx, SIGNS.indexOf('hair'), 10, 20, 50, '#fff'))
  assert.deepEqual(calls, ['save', ['t', 10, 20], ['s', 0.5], ['fill', true, 'nonzero'], 'restore'])
  assert.equal(ctx.fillStyle, '#fff')
  assert.equal(drawPictogram(ctx, 0, 0, 0, 10, '#000'), false)
  delete globalThis.Path2D
})
