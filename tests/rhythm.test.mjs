// The rhythm of Gauteng's roads (public/rhythm.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { traffic, holiday, season, sun, storm, school } from '../public/rhythm.js'

const on = (y, m, d) => new Date(y, m - 1, d)

test('South African public holidays, Easter and the Sunday rule', () => {
  assert.equal(holiday(on(2026, 4, 27)), 'Freedom Day')
  assert.equal(holiday(on(2026, 6, 16)), 'Youth Day')
  assert.equal(holiday(on(2026, 12, 16)), 'Day of Reconciliation')
  // Easter 2026 is 5 April: Good Friday the 3rd, Family Day the 6th.
  assert.equal(holiday(on(2026, 4, 3)), 'Good Friday')
  assert.equal(holiday(on(2026, 4, 6)), 'Family Day')
  // Heritage Day 2028 is a Sunday: the Monday is a holiday too.
  assert.equal(on(2028, 9, 24).getDay(), 0)
  assert.equal(holiday(on(2028, 9, 25)), 'Heritage Day (observed)')
  // Christmas 2022 was a Sunday: the 26th is still the Day of Goodwill.
  assert.equal(holiday(on(2022, 12, 26)), 'Day of Goodwill')
  assert.equal(holiday(on(2026, 12, 18)), null)
})

test('the seasons are southern, and the sun keeps Johannesburg hours', () => {
  assert.equal(season(on(2026, 12, 18)), 'summer')
  assert.equal(season(on(2026, 7, 1)), 'winter')
  const dec = sun(on(2026, 12, 21)), jun = sun(on(2026, 6, 21))
  assert.ok(Math.abs(dec.rise - 5.2) < 0.15 && Math.abs(dec.set - 19) < 0.15, JSON.stringify(dec))
  assert.ok(Math.abs(jun.rise - 6.9) < 0.15 && Math.abs(jun.set - 17.45) < 0.15, JSON.stringify(jun))
  // Afternoon storms in summer, hardly any in winter or in the morning.
  assert.ok(storm(on(2026, 1, 15), 16) > 0.25)
  assert.ok(storm(on(2026, 7, 15), 16) < 0.02)
  assert.ok(storm(on(2026, 1, 15), 8) < storm(on(2026, 1, 15), 16) / 3)
  assert.equal(school(on(2026, 12, 18)), true)
  assert.equal(school(on(2026, 5, 12)), false)
})

test('two rush hours on a weekday, a slow Sunday, taxis early and lorries at night', () => {
  const tue = on(2026, 5, 12), sun0 = on(2026, 5, 17)
  assert.equal(tue.getDay(), 2)
  const am = traffic(tue, 7), noon = traffic(tue, 12), night = traffic(tue, 3)
  assert.equal(am.label, 'Morning rush')
  assert.equal(traffic(tue, 17).label, 'Evening rush')
  assert.ok(am.density > noon.density && noon.density > night.density)
  assert.ok(traffic(sun0, 7).density < am.density / 2, 'no rush on a Sunday')
  assert.ok(traffic(tue, 5).mix[3] > noon.mix[3], 'taxis carry the early commute')
  assert.ok(traffic(tue, 2, { freeway: true }).mix[4] > traffic(tue, 12, { freeway: true }).mix[4], 'lorries at night')
  for (const h of [0, 7, 12, 18, 23]) assert.ok(Math.abs(traffic(tue, h).mix.reduce((a, b) => a + b) - 1) < 1e-9)
  // Drink-driving: a Saturday night, not a Tuesday morning.
  assert.ok(traffic(on(2026, 5, 16), 23).impaired > 10 * traffic(tue, 9).impaired)
})

test('December empties Joburg and fills the roads to the coast; month-end and holidays have their own feel', () => {
  const dec = on(2026, 12, 18), may = on(2026, 5, 15)
  assert.equal(dec.getDay(), may.getDay())
  assert.match(traffic(dec, 10).label, /Joburg is empty/)
  assert.ok(traffic(dec, 10).density < traffic(may, 10).density * 0.8)
  assert.match(traffic(dec, 10, { freeway: true }).label, /coast/)
  assert.ok(traffic(on(2026, 5, 29), 18).density > traffic(on(2026, 5, 15), 18).density, 'the payday Friday is busier')
  assert.equal(traffic(on(2026, 6, 16), 8).label, 'Youth Day')
  assert.ok(traffic(on(2026, 6, 16), 8).density < traffic(on(2026, 6, 15), 8).density / 2)
})
