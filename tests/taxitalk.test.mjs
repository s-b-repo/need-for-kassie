// What is said in the taxi: plain and short, nobody is insulted, and what somebody recorded is what is written.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { LINES, OWN, STORIES, CHAIRS, createTongue } from '../public/taxitalk.js'
import { TYPES } from '../public/taxi.js'
import { ASSOCIATIONS } from '../public/taxiassoc.js'

const stage = JSON.parse(readFileSync(new URL('../public/assets/soundstage.json', import.meta.url)))
const FOUL = /\b(fok|kak|shit|fuck|poes|doos|moer|msunu|voetsek|bliksem|donner|bitch|bastard|kaffir|hotnot|coolie|makwerekwere|boer|gun|shoot|stab|blood|murder|kill)\b/i
const YOUNG = /\b(child|children|kid|kids|school|schoolboy|schoolgirl|teen|teenager|girl|baby)\b/i
const every = [...Object.values(LINES).flat(), ...Object.values(OWN).flatMap((o) => Object.values(o).flat()), ...STORIES.flat().map((t) => [t]), ...Object.values(CHAIRS).flatMap((c) => Object.values(c).flat()).map((t) => [t])]

test('every line is short enough to read at the wheel, clean, and about grown people', () => {
  assert.ok(every.length > 180, every.length + ' lines')
  for (const [text] of every) {
    assert.ok(text.length > 4 && text.length <= 112, text.length + ': ' + text); assert.doesNotMatch(text, FOUL, text); assert.doesNotMatch(text, YOUNG, text)
    assert.doesNotMatch(text, /['"]|\s{2}|—|\.\.\./, 'typed as the rest of the game is: ' + text); assert.match(text, /[.!?…”]$/, text)
  }
  const said = every.map(([t]) => t); assert.equal(new Set(said).size, said.length, 'none is written twice')
})

test('a recorded line is the one that is written', () => {
  const flat = (s) => s.toLowerCase().replace(/’/g, "'").replace(/[^a-z']+/g, ' ').trim()
  let clips = 0
  for (const [text, clip] of every) if (clip) { const l = stage.lines.find((x) => x.id === clip); assert.ok(l?.audio, clip); assert.equal(l.rating, 'clean'); assert.ok(flat(text).startsWith(flat(l.text)), text + ' / ' + l.text); clips++ }
  assert.ok(clips >= 7)
})

test('whoever speaks has a name, somebody for every kind of passenger, and nobody says the same twice running', () => {
  let seed = 1
  const tongue = createTongue(() => (seed = (seed * 16807) % 2147483647) / 2147483647)
  for (const type of Object.keys(TYPES)) assert.ok(tongue.name(type).length > 2)
  for (const kind of Object.keys(LINES)) { let last = null; for (let k = 0; k < 30; k++) { const l = tongue.line(kind, { to: 'Noord', n: 12 }); assert.doesNotMatch(l.text, /[{}]/, kind); if (LINES[kind].length > 1) assert.notEqual(l.text, last, kind); last = l.text } }
  for (const [type, own] of Object.entries(OWN)) { assert.ok(TYPES[type]); for (const kind of Object.keys(own)) assert.ok(tongue.line(kind, { type, to: 'Noord' })) }
  assert.equal(tongue.line('no such thing'), null)
  // The uncle finishes one story before the next.
  const told = []; for (let s; (s = tongue.story());) told.push(s); assert.ok(STORIES.some((x) => x.join() === told.join())); assert.ok(tongue.story())
  for (const id of Object.keys(ASSOCIATIONS)) { assert.notEqual(tongue.chair(id, 'open'), tongue.chair(id, 'open')); for (const what of ['pay', 'share', 'refuse']) assert.ok(tongue.chair(id, what)) }
})
