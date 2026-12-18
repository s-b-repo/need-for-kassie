// The Solo sprints in free roam (public/sprints.js): the arcade courses laid on real streets.
import test from 'node:test'
import assert from 'node:assert/strict'
import { sprints, ROADS, REACH, RIVALS, gateNames, idealTime, parFor } from '../public/sprints.js'
import { tracks } from '../public/model.js'
import { purse, purses, fees, heatBonus } from '../public/career.js'
import { plan, join, at as lineAt } from '../public/freeway.js'
import { projection } from '../public/geo.js'
import { manifest, tile } from './tiles.mjs'
import { playMission } from './saga-drive.mjs'

const proj = projection(manifest.projection)
const BANNED = /\b(SAPS|JMPD|Hawks|Flying Squad|Metro Police|MTN|Vodacom|Telkom|Shell|Engen|Sasol|BP|Caltex|Total|ANC|DA|EFF|IFP)\b/
const laid = new Map()
async function lay(course) {
  if (laid.has(course.id)) return laid.get(course.id)
  const names = gateNames(course), gates = course.gates.map(([la, lo], i) => [names[i], ...proj.world(la, lo)])
  const why = []
  const legs = await plan(gates, async (x, y) => tile(x, y), { roads: ROADS, reach: REACH, why })
  const out = { gates, legs, why, line: legs && join(legs) }
  laid.set(course.id, out)
  return out
}

test('one city course for each arcade course, in the same order, paying as Solo did', () => {
  const arcade = sprints.filter((c) => c.track !== null)
  assert.equal(arcade.length, tracks.length)
  assert.equal(new Set(sprints.map((c) => c.id)).size, sprints.length)
  assert.equal(new Set(sprints.map((c) => c.name)).size, sprints.length)
  for (const [i, c] of arcade.entries()) {
    assert.equal(c.track, i)
    assert.equal(c.name, tracks[i].name)
    assert.equal(c.city, tracks[i].city)
    assert.ok(c.gates.length >= 4 && c.gates.every(([la, lo]) => Number.isFinite(la) && Number.isFinite(lo)), c.id)
    assert.ok(Math.abs(c.metres - tracks[i].length) / tracks[i].length < 0.1, `${c.id}: ${c.metres} m against the arcade ${tracks[i].length} m`)
    assert.ok(c.text && !BANNED.test(c.text + ' ' + c.from + ' ' + c.to), c.id)
    // The same money as Solo: a purse for a win, a start fee for a loss, half as much again with police heat.
    assert.equal(purse(c.track, true, false), purses[i])
    assert.equal(purse(c.track, false, false), fees[i])
    assert.equal(purse(c.track, true, true), Math.round(purses[i] * heatBonus))
  }
  // The free-roam extras pay their own purse to the winner and a fee to the rest.
  const extra = sprints.filter((c) => c.track === null)
  assert.ok(extra.length >= 5)
  for (const c of extra) {
    assert.ok(Number.isInteger(c.purse) && c.purse >= 1000 && Number.isInteger(c.fee) && c.fee > 0 && c.fee < c.purse, c.id)
    assert.ok(c.gates.length >= 4 && c.text && !BANNED.test(c.text + ' ' + c.from + ' ' + c.to), c.id)
    assert.ok(c.metres >= 2000 && c.metres <= 6000, c.id)
  }
  assert.deepEqual(gateNames(sprints[0]), ['Start', 'Gate 1', 'Gate 2', 'Gate 3', 'Gate 4', 'Finish'])
  assert.ok(RIVALS >= 1 && RIVALS <= 5)
})

test('every course lays out on the map pack: every gate kept, its length and par as written, gates clear of the turns', async () => {
  for (const c of sprints) {
    const { gates, legs, why, line } = await lay(c)
    assert.ok(legs, `${c.id}: ${why.join('; ')}`)
    assert.equal(legs.first, 0, c.id + ' starts at its start gate')
    assert.equal(legs.length, gates.length - 1, c.id + ' passes every gate')
    for (const [i, l] of legs.entries()) assert.ok(Math.hypot(l.stop[1] - gates[i + 1][1], l.stop[2] - gates[i + 1][2]) < REACH, `${c.id} ${l.stop[0]} is on its street`)
    assert.ok(Math.abs(line.len - c.metres) < 30, `${c.id}: planned ${line.len.toFixed(0)} m, written ${c.metres} m`)
    assert.equal(parFor(line), c.par, c.id + ' par')
    assert.ok(c.par > idealTime(line), c.id + ' par is slower than an ideal run')
    // A gate a driver passes should not hide a sharp turn just past it: the next leg's gold line appears at
    // the gate. No bend tighter than a 30 m radius in the first 30 m after a gate.
    let s = 0
    for (const l of legs.slice(0, -1)) {
      s += l.metres
      for (let d = 0; d <= 30; d += 10) {
        const a = lineAt(line, s + d - 6), b = lineAt(line, s + d + 6)
        const turn = Math.abs(Math.atan2(Math.sin(b.h - a.h), Math.cos(b.h - a.h)))
        assert.ok(turn / 12 < 1 / 30, `${c.id}: a sharp turn ${d} m past ${l.stop[0]}`)
      }
    }
  }
})

test('every course can be driven inside par on empty streets, following the race line, without a scratch to speak of', async () => {
  for (const c of sprints) {
    const { legs, line } = await lay(c)
    const [la, lo] = proj.inverse(line.x[0], -line.z[0])
    const h = (Math.atan2(line.x[3] - line.x[0], -(line.z[3] - line.z[0])) * 180) / Math.PI
    const run = await playMission({ id: c.id, start: [la, lo, (h + 360) % 360], legs, limit: c.par * 2.5, vehicle: 2 }, { calm: true })
    assert.ok(run.won, `${c.id}: ${run.why}`)
    assert.ok(run.time < c.par, `${c.id}: ${run.time} s against par ${c.par}`)
    assert.ok(run.damage < 0.2, `${c.id}: damage ${run.damage}`)
  }
})
