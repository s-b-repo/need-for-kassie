// How the taxi is dressed: what the signwriter sells and what it does, and the words on the model of the taxi.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { BOARDS, FRONTS, SLOGANS, SOUND, COMFORT, CROWD, READ, HAPPY, DIRTY, boardFor, createDress } from '../public/taxidress.js'
import { MOOD, SEATS, flow, createTrip, createTaxi, cleanRanks, lineEnds, routesOf } from '../public/taxi.js'

const map = JSON.parse(readFileSync(new URL('../public/map/index.json', import.meta.url)))
const FOUL = /\b(fok|kak|shit|fuck|poes|doos|moer|msunu|voetsek|bliksem|donner|bitch|bastard|damn|kill|gun|blood|dead|die|god|jesus|allah|girl|boy|child|kid|teen)\b/i

test('forty slogans, twenty-four boards and six fronts: all different, all fit, and none is foul', () => {
  assert.equal(SLOGANS.length, 40); assert.equal(BOARDS.length, 24); assert.equal(FRONTS.length, 6)
  for (const list of [SLOGANS, BOARDS, FRONTS]) assert.equal(new Set(list).size, list.length)
  for (const s of SLOGANS) { assert.ok(s.length <= 28, s); assert.doesNotMatch(s, FOUL); assert.match(s, /^[A-Z][A-Za-z0-9 ’,?.]+$/, s) }
  for (const b of [...BOARDS, ...FRONTS]) assert.match(b, /^[A-Z ]{3,12}$/, b)
})

test('a place as the board has it: short, and the same for a line and for the rank at its end', () => {
  const said = { 'Noord rank': 'NOORD', 'Bree Street': 'BREE', 'Victory Park Shopping Centre': 'VICTORY PARK', 'Germiston South station': 'GERMISTON SOUTH', 'Alexandra': 'ALEXANDRA', 'Meadowlands East Zone 3': 'MEADOWLANDS EAST', 'Orange Farm': 'ORANGE FARM' }
  for (const [name, board] of Object.entries(said)) assert.equal(boardFor(name), name === 'Bree Street' ? 'BREE STREET' : board)
  const ranks = cleanRanks(map.pois, map.places), ends = lineEnds(ranks, map.pois, map.places)
  for (const r of ranks) for (const l of routesOf(r, ends)) { const b = boardFor(l.name); assert.ok(b.length >= 3 && b.length <= 19, l.name + ' = ' + b); assert.equal(b, b.toUpperCase()) }
  assert.equal(boardFor(''), ''); assert.equal(boardFor('station'), 'STATION')
})

test('the board follows the way until somebody wants another name on it, and whoever waits can read it', () => {
  let writes = 0
  const part = {}, d = createDress(part, { changed: () => writes++ })
  assert.equal(d.rear(), 'SOWETO'); d.drive('Noord rank'); assert.equal(d.rear(), 'NOORD'); assert.equal(writes, 1); d.drive('Noord'); assert.equal(writes, 1, 'nothing new, nothing written')
  assert.ok(d.reads('Faraday'), 'it follows'); d.setBoard('SANDTON'); assert.equal(d.rear(), 'SANDTON'); assert.equal(d.reads('Faraday'), false); assert.equal(d.reads('Sandton'), true); d.setBoard(null); assert.equal(d.rear(), 'NOORD')
  d.setBoard('NOWHERE'); assert.equal(d.board, null); d.setFront('KASI'); assert.equal(d.front, 'KASI'); d.setFront('LONDON'); assert.equal(d.front, 'KASI')
  assert.ok(READ.yes > READ.no && READ.yes < 0.75 && READ.no > 0.4)
})

test('the queue: a sound system in four steps, and never more than twelve in a hundred', () => {
  const part = {}, d = createDress(part), seen = [d.crowd]
  assert.deepEqual(SOUND.map((s) => s.price), [4000, 12000, 25000, 45000]); for (let k = 0; k < 6; k++) { d.build('sound'); seen.push(d.crowd) }
  assert.deepEqual(seen.map((x) => Math.round(100 * x)), [100, 103, 106, 109, 112, 112, 112]); assert.equal(d.next('sound'), null); assert.equal(d.build('sound'), null); assert.ok(d.crowd <= CROWD)
  assert.equal(d.boom, MOOD.music + 4)
  assert.ok(Math.abs(flow(1, 0.6, { hour: 12, boost: d.crowd }) / flow(1, 0.6, { hour: 12 }) - 1.12) < 1e-9)
})

test('the seats and the mud: where a load starts', () => {
  const d = createDress({}), clean = d.start(0)
  assert.equal(clean, MOOD.start); assert.equal(d.start(1), MOOD.start - DIRTY); assert.equal(d.start(9), d.start(1)); assert.equal(d.start(-1), clean)
  d.paint('Ask my mother'); assert.equal(d.start(0), clean + HAPPY); d.paint('Vote for me'); assert.equal(d.slogan, null)
  for (const s of COMFORT) { assert.equal(d.next('seats'), s); d.build('seats'); assert.equal(d.start(1), s.start, 'mud or no mud') }
  assert.deepEqual(COMFORT.map((s) => s.start), [75, 80, 85]); assert.ok(COMFORT.every((s) => s.price >= 8000 && s.price <= 30000))
  // The radio lifts them further with speakers, and the mood they start with is the mood of the trip.
  const t = createTrip({ metres: 4000, random: () => 0.5, start: d.start(0), boom: 12 }); t.board('plain'); t.leave(); assert.equal(t.mood, 85)
  for (let k = 0; k < 900; k++) t.drive(0.1, { done: 10, v: 12, music: true }); assert.ok(Math.abs(t.mood - 97) < 0.3, t.mood)
})

test('it is saved with the driver, and a damaged save is a plain taxi', () => {
  const data = new Map(), storage = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, String(v)) }, taxi = createTaxi(storage), d = createDress(taxi.part('dress'), { changed: () => taxi.dirty() })
  d.setBoard('BARA'); d.paint(SLOGANS[3]); d.build('sound'); d.build('seats'); taxi.save()
  const again = createDress(createTaxi(storage).part('dress')); assert.equal(again.board, 'BARA'); assert.equal(again.slogan, SLOGANS[3]); assert.equal(again.sound, 1); assert.equal(again.seats, 1)
  for (const bad of [{ board: 7, front: null, slogan: 'x', sound: 99, seats: -3, last: {} }, { board: 'soweto', sound: 'loud', seats: NaN }]) {
    const x = createDress(bad); assert.equal(x.board, null); assert.equal(x.front, 'JOZI'); assert.equal(x.slogan, null); assert.equal(x.rear(), 'SOWETO'); assert.equal(x.seats, 0); assert.ok(x.sound >= 0 && x.sound <= SOUND.length); assert.ok(x.crowd <= CROWD)
  }
})

test('the words on the model: the old ones until somebody changes them, and nobody else’s car has any', async () => {
  const wrote = [], g = new Proxy({}, { get: (o, k) => (k in o ? o[k] : k === 'measureText' ? (t) => ({ width: t.length * 21 }) : k === 'fillText' ? (t) => wrote.push(t) : () => {}), set: (o, k, v) => { o[k] = v; return true } })
  const had = globalThis.document
  globalThis.document = { createElement: () => ({ getContext: () => g, width: 0, height: 0 }) }
  try {
    const { buildCar } = await import('../public/cars3d.js')
    for (const opts of [{ detail: 1 }, { detail: 2 }, { hero: true }]) {
      wrote.length = 0
      const taxi = buildCar({ vehicle: 0, paint: 7 }, opts), decals = taxi.getObjectByName('decals'), map = decals.material.map, was = map.version
      assert.deepEqual(wrote, ['KX 24 FT GP', 'J O Z I', 'SOWETO'], 'as it always was')
      assert.ok([...decals.geometry.attributes.position.array].every(Number.isFinite))
      wrote.length = 0
      taxi.userData.signs({ front: 'KASI', rear: 'NOORD', slogan: 'WHAT DID THE ROBOT SAY?', name: 'Reef Riders', colour: '#7fd0ff' })
      assert.deepEqual(wrote, ['K A S I', 'NOORD', 'WHAT DID THE', 'ROBOT SAY?', 'REEF RIDERS']); assert.ok(map.version > was, 'and the picture goes to the card again'); assert.equal(decals.material.map, map, 'the same one: nothing to compile')
      taxi.userData.dispose()
    }
    for (const vehicle of [1, 3, 5]) { const c = buildCar({ vehicle, paint: 2 }, { detail: 1 }); assert.equal(c.userData.signs, null); c.userData.dispose() }
  } finally { if (had === undefined) delete globalThis.document; else globalThis.document = had }
})
