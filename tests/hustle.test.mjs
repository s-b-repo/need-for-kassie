// The hustle meter (public/hustle.js) and the game's jokes (public/banter.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createHustle, WINDOW, MAX_MULT, POINTS, CASH } from '../public/hustle.js'
import { CAPTIONS, caption, tierOf, TIERS, TIPS, tip, frontPage, segment, RADIO_ADS, IDENTS, HONOURS, STATION } from '../public/banter.js'

const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), m } }
const seq = (...v) => { let i = 0; return () => v[i++ % v.length] }
const calm = (h, seconds, car = { speed: 20 }) => { const out = []; for (let t = 0; t < seconds; t += 0.1) out.push(...h.frame(0.1, car)); return out }
// Real police units, companies, brands, parties and media: none may appear in a joke.
const BANNED = /\b(SAPS|JMPD|Hawks|Flying Squad|Metro Police|MTN|Vodacom|Telkom|Cell C|Shell|Engen|Sasol|BP|Caltex|Total|Eskom|City Power|Gautrain|SAA|Home Affairs|ANC|DA|EFF|IFP|LoJack|Tracker|Netstar|ADT|Fidelity|Chubb|G4S|Outsurance|Discovery|Santam|Metro FM|Jacaranda|Highveld Stereo|947|5FM|Kaya FM|Daily Sun|Sowetan|The Star|The Citizen|Nando's|KFC|Uber|Bolt)\b/

test('a combo: tricks add up, the chain raises the multiplier, calm banks it as cash and a title', () => {
  const h = createHustle(store(), { rng: seq(0) })
  let news = h.event('close-pass')
  assert.equal(news[0].type, 'add')
  assert.equal(news[0].points, POINTS['close-pass'])
  assert.ok(news[0].caption.length > 0)
  h.event('thread'); h.event('red-light')
  news = h.event('pothole')
  assert.ok(news.some((n) => n.type === 'mult' && n.mult === 2), 'four tricks: ×2')
  const s = h.state
  assert.ok(s.live && s.mult === 2 && s.left === 1)
  const expected = Math.round((60 + 160 + 90 + 15) * 2)
  assert.equal(s.total, expected)
  // Calm: the window runs down, then the combo banks.
  const out = calm(h, WINDOW + 0.5)
  const bank = out.find((n) => n.type === 'bank')
  assert.equal(bank.total, expected)
  assert.equal(bank.cash, Math.round(expected * CASH))
  assert.equal(bank.title, tierOf(expected).title)
  assert.ok(bank.best)
  assert.equal(h.state.live, false)
  assert.equal(h.stats.bestHustle, expected)
})

test('variety pays: the same trick over and over is worth less each time', () => {
  const h = createHustle(store())
  const points = [1, 2, 3, 4, 5].map(() => h.event('close-pass')[0].points)
  assert.deepEqual(points, [60, 45, 30, 21, 21])
  assert.equal(h.event('thread')[0].points, 160, 'a new trick pays in full')
})

test('the multiplier tops out', () => {
  const h = createHustle(store())
  const kinds = ['close-pass', 'thread', 'scrape', 'red-light', 'pothole', 'rammed-unit']
  for (let i = 0; i < 60; i++) h.event(kinds[i % kinds.length])
  assert.equal(h.state.mult, MAX_MULT)
})

test('a real crash wrecks the combo, a scrape does not; a bust confiscates it', () => {
  const h = createHustle(store(), { rng: seq(0) })
  h.event('thread')
  assert.deepEqual(h.event('crash', { strength: 1.5 }), [], 'a tap is nothing')
  assert.equal(h.event('crash', { strength: 3 }).length, 0, 'a knock counts as a crash but keeps the combo')
  assert.ok(h.state.live)
  const [wreck] = h.event('crash', { strength: 6 })
  assert.equal(wreck.type, 'wreck')
  assert.equal(wreck.lost, 160)
  assert.equal(wreck.caption, CAPTIONS.wreck[0][0])
  assert.equal(h.state.live, false)
  assert.equal(h.stats.crashes, 2)
  h.event('close-pass')
  const [busted] = h.event('busted', { peak: 3 })
  assert.equal(busted.type, 'busted')
  assert.ok(h.stats.busted && h.stats.peakStars === 3)
  // Nothing banks after a loss.
  assert.ok(!calm(h, WINDOW + 1).some((n) => n.type === 'bank'))
})

test('knocking somebody down voids the combo and is never points', () => {
  const h = createHustle(store())
  h.event('thread'); h.event('close-pass')
  const news = h.event('knocked')
  assert.equal(news[0].type, 'void')
  assert.match(news[0].caption, /NOT POINTS/)
  assert.ok(!news.some((n) => n.type === 'add'))
  assert.equal(h.state.live, false)
  assert.equal(h.stats.knocked, 1)
})

test('lasting tricks: a drift, the wrong side and big air pay when they end', () => {
  const h = createHustle(store())
  // Two seconds sideways at 60 km/h, then straight.
  let out = calm(h, 2, { speed: 17, slip: 0.4 })
  assert.equal(out.length, 0, 'paid when it ends, not every frame')
  assert.ok(h.state.live, 'a drift opens a combo')
  assert.equal(h.state.score, 0)
  assert.ok(h.state.pending > 150 && h.state.doing === 'drift', 'the HUD can count the drift up while it lasts')
  out = calm(h, 0.6, { speed: 17, slip: 0 })
  const drift = out.find((n) => n.type === 'add' && n.kind === 'drift')
  assert.ok(drift && drift.points > 150 && drift.points < 300, JSON.stringify(drift))
  assert.ok(h.stats.driftMetres > 30)
  // Too slow to count as a drift: nothing.
  const slow = createHustle(store())
  assert.equal(calm(slow, 3, { speed: 5, slip: 0.6 }).length, 0)
  assert.equal(slow.state.live, false)
  // The wrong side.
  calm(h, 3, { speed: 20, oncoming: true })
  out = calm(h, 0.6, { speed: 20 })
  assert.ok(out.find((n) => n.kind === 'oncoming'))
  assert.ok(h.stats.oncomingMetres > 50)
  // 1.5 s in the air: big air, more than three times a half-second hop.
  out = calm(h, 1.5, { speed: 30, air: true })
  assert.equal(h.state.doing, 'big-air')
  out.push(...h.frame(0.1, { speed: 30 }))
  const big = out.find((n) => n.kind === 'big-air')
  assert.ok(big && big.points > 3 * 120, JSON.stringify(big))
  assert.ok(Math.abs(h.stats.airSeconds - 1.5) < 0.15)
})

test('the run statistics feed the front page; honours unlock once and are remembered', () => {
  const s = store()
  const h = createHustle(s)
  for (let i = 0; i < 25; i++) h.event('pothole')
  calm(h, WINDOW + 1)
  const news = [...h.event('stars', { stars: 8 }), ...h.event('escaped', { peak: 8 })]
  const ids = news.filter((n) => n.type === 'honour').map((n) => n.id)
  assert.ok(ids.includes('army-what-army') && ids.includes('national-security'), ids.join())
  assert.ok(h.lifetime.honours['pothole-sommelier'])
  // A second session on the same storage remembers the honours and the best.
  const again = createHustle(s)
  assert.ok(again.lifetime.honours['pothole-sommelier'])
  assert.equal(again.lifetime.totals.potholes, 25)
  assert.ok(again.lifetime.best > 0)
  for (let i = 0; i < 3; i++) assert.ok(!again.event('pothole').some((n) => n.type === 'honour' && n.id === 'pothole-sommelier'))
  // reset() starts a fresh run.
  h.reset()
  assert.equal(h.stats.potholes, 0)
  assert.equal(h.state.live, false)
  // Corrupt storage is ignored.
  const bad = store(); bad.setItem('need-for-kassie:hustle:1', '{nope')
  assert.equal(createHustle(bad).lifetime.best, 0)
})

test('captions: every kind has some, ratings hold, nothing real is named', () => {
  for (const kind of ['close-pass', 'thread', 'scrape', 'drift', 'air', 'big-air', 'oncoming', 'speed', 'red-light', 'camera-flash', 'escaped', 'rammed-unit', 'rammed-block', 'vip-obstructed', 'vip-rammed', 'pothole', 'wreck', 'busted', 'void'])
    assert.ok(caption(kind, { rating: 'clean' }), kind)
  for (let i = 0; i < 200; i++) {
    const c = caption('wreck', { rating: 'clean' })
    assert.ok(!/FOK|KAK/.test(c), c)
  }
  assert.equal(caption('nothing'), '')
  const all = [
    ...Object.values(CAPTIONS).flat().map((v) => v[0]), ...TIPS, ...TIERS.map((t) => t.title), ...IDENTS, STATION.name, STATION.slogan,
    ...RADIO_ADS.flatMap((a) => a.lines), ...HONOURS.flatMap((h) => [h.title, h.text]),
  ]
  for (const text of all) assert.doesNotMatch(text, BANNED)
  // Knocking somebody down is never a gag: one plain line, no variants.
  assert.equal(CAPTIONS.void.length, 1)
  assert.ok(tip(() => 0) === TIPS[0])
  assert.equal(new Set(HONOURS.map((h) => h.id)).size, HONOURS.length)
  assert.equal(new Set(RADIO_ADS.map((a) => a.id)).size, RADIO_ADS.length)
})

test('tiers climb with the total', () => {
  assert.equal(tierOf(0).title, 'Small hustle')
  assert.equal(tierOf(499).title, 'Small hustle')
  assert.equal(tierOf(8000).title, 'Tenderpreneur')
  assert.equal(tierOf(1e9).next, null)
  for (let i = 1; i < TIERS.length; i++) assert.ok(TIERS[i].at > TIERS[i - 1].at)
})

test('The Daily Gogga leads with the biggest story of the run', () => {
  let p = frontPage({ peakStars: 8, escapes: 1, topKmh: 240 }, { rng: () => 0, car: 'Kasi Turbo', place: 'Soweto' })
  assert.equal(p.paper, 'THE DAILY GOGGA')
  assert.equal(p.headline, 'ARMY LOSES ONE CAR')
  assert.ok(p.stories.some((s) => s.includes('240 KM/H')), p.stories.join(' | '))
  assert.match(p.photo, /Kasi Turbo near Soweto/)
  p = frontPage({ convoy: 2 }, { rng: () => 0 })
  assert.match(p.headline, /MINISTER LATE/)
  p = frontPage({ cameras: 4 }, { rng: () => 0 })
  assert.match(p.sub, /4 photos/)
  p = frontPage({}, { rng: () => 0 })
  assert.equal(p.headline, 'QUIET DAY IN JOZI')
  assert.deepEqual(p.stories, [])
  for (const page of [p, frontPage({ potholes: 30, crashes: 12, finesUnpaid: 5000, bestHustle: 9000 })]) {
    assert.ok(!/\{\w+\}/.test(page.headline + page.sub + page.stories.join('')), 'every blank filled')
    assert.doesNotMatch(page.headline + page.sub + page.quote.text + page.quote.by + page.ad, BANNED)
  }
})

test('Radio Gogga talks about you when there is something to say, and does not repeat ads', () => {
  const chase = segment({ car: 'Bhubesi SS', road: 'the N1', stars: 4, kmh: 190 }, { rng: () => 0 })
  assert.equal(chase.kind, 'traffic')
  assert.match(chase.lines[0], /Bhubesi SS/)
  assert.equal(segment({ stars: 8, place: 'Sandton' }, { rng: () => 0 }).id, 'traffic-army')
  assert.equal(segment({ dark: true }, { rng: () => 0 }).id, 'traffic-dark')
  const played = new Set()
  const ads = []
  for (let i = 0; i < RADIO_ADS.length; i++) ads.push(segment({}, { rng: seq(0.5, 0), played }).id)
  assert.equal(new Set(ads).size, RADIO_ADS.length, 'every ad once before any repeats')
  assert.equal(segment({}, { rng: () => 0.9 }).kind, 'ident')
  for (const s of [chase]) assert.ok(!/\{\w+\}/.test(s.lines.join(' ')))
})
