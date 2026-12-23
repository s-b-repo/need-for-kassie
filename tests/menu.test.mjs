// Menus: arrow-key movement (menuNav.js), the tabbed pause menu, and the car strip.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { nextIn, isArrow } from '../public/menuNav.js'
const read = (f) => readFileSync(new URL('../public/' + f, import.meta.url), 'utf8')
const box = (x, y, w = 100, h = 30) => ({ left: x, top: y, right: x + w, bottom: y + h })

test('arrow keys go to the nearest button in that direction, and stop at the edge', () => {
  // A column on the left, two rows of a second column on the right.
  const all = [box(0, 0), box(0, 40), box(0, 80), box(300, 0), box(300, 40)]
  assert.equal(nextIn(all[0], all, 'ArrowDown'), 1)
  assert.equal(nextIn(all[2], all, 'ArrowUp'), 1)
  assert.equal(nextIn(all[1], all, 'ArrowRight'), 4)
  assert.equal(nextIn(all[4], all, 'ArrowLeft'), 1)
  assert.equal(nextIn(all[0], all, 'ArrowUp'), -1)
  assert.equal(nextIn(all[3], all, 'ArrowRight'), -1)
  assert.equal(nextIn(all[0], all, 'KeyW'), -1)
  assert.ok(isArrow('ArrowUp') && !isArrow('Enter'))
})
test('the pause menu shows one tab at a time and keeps it after a setting changes', () => {
  const world = read('world.js')
  for (const t of ['Driving', 'Car', 'World', 'Picture', 'Action', 'Services', 'Adverts']) assert.ok(world.includes(`group('${t}', [`), t)
  assert.match(world, /settingsCol\.append\(tabs, groups\.find\(/)
  assert.match(world, /let pauseTab = 'Driving'/)
})
test('the car strip is one scrolling row and the page draws dark scrollbars', () => {
  const css = read('style.css')
  assert.match(css, /color-scheme: dark/)
  assert.match(css, /\.fleet-rail \{[^}]*overflow-x: auto/)
})
test('every pause-menu entry opens its panel: none is handed the click, and all can reach chip()', () => {
  const world = read('world.js')
  // jobBoard(crew) once took the click event for a crew; empirePanel used a chip() only pauseMenu had.
  assert.doesNotMatch(world, /go\([^\n]*, (jobBoard|empirePanel|guildPanel|modPanel|bigMap|photoMode)[,)]/)
  assert.equal(world.match(/const chip = \(label/g).length, 1)
  assert.ok(world.indexOf('const chip = (label') < world.indexOf('function empirePanel()'))
})
test('the street mirror takes fewer pictures on a slow machine', async () => {
  const { pace } = await import('../public/reflect.js')
  assert.equal(pace(0.016), 1)
  assert.ok(pace(0.025) < pace(0.04) && pace(0.04) < pace(0.1))
})
