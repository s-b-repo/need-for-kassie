// The campaign in saga.js: scenes, choices, variants, the ending, the voice lines and the open-world drives.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { acts, cast, chapters, choices, missions, resolve, needs, shown, spoken, ending, flagKeys, court, scenes, courtCase, dealOutcome, rankScene, sceneOf } from '../public/saga.js'
import { SETS, plan, stage } from '../public/cutscene.js'
import { BLUE } from '../public/blueside.js'
import { pickLine } from '../public/soundstage.js'
import { projection } from '../public/geo.js'
import { City } from '../public/roam.js'
import { planLeg } from '../public/navigation.js'
import { manifest as pack, tile } from './tiles.mjs'
import { playMission } from './saga-drive.mjs'

const voice = JSON.parse(readFileSync(new URL('../public/assets/soundstage.json', import.meta.url), 'utf8'))
const index = (id) => chapters.findIndex((c) => c.id === id)
const values = (key) => choices[key].options.map((o) => o.value)
// Every flag combination a player can reach.
const paths = [{}]
for (const key of flagKeys) paths.splice(0, paths.length, ...paths.flatMap((p) => values(key).map((v) => ({ ...p, [key]: v }))))
// The drives in world.js itself; every other `roam` must be in saga.js missions.
const WORLD = ['rank-run', 'lose-tail']
const FIELDS = new Set(['roam', 'goal', 'result', 'heat', 'police', 'pace', 'story', 'vehicle'])
// The content rules agreed for this project: no real police unit, company or brand by name.
const BANNED = /\b(SAPS|JMPD|Hawks|Flying Squad|Metro Police|MTN|Vodacom|Shell|Engen|Sasol|LoJack|Tracker|Netstar|ADT|Fidelity|Chubb|G4S|Eskom|City Power)\b/i

function* lines(c) {
  yield* c.intro ?? []
  yield* c.outro ?? []
  if (c.choice) for (const o of choices[c.choice].options) yield* o.after
}

test('every chapter has an intro and an outro, spoken by the cast or told by the narrator', () => {
  for (const c of chapters) {
    assert.ok(c.intro?.length >= 2 && c.outro?.length >= 1, c.id)
    for (const line of lines(c)) {
      assert.ok(Array.isArray(line) && line.length >= 2 && line.length <= 3, c.id)
      const [who, text, opt] = line
      assert.ok(who === null || cast[who], `${c.id}: ${who} is in the cast`)
      assert.ok(typeof text === 'string' && text.length > 3 && text.length < 260, `${c.id}: ${text}`)
      if (opt) {
        assert.ok(Object.keys(opt).every((k) => k === 'if' || k === 'strong'), c.id)
        if (opt.if) {
          const [key, value] = opt.if.split(':')
          assert.ok(values(key)?.includes(value), `${c.id}: ${opt.if}`)
          // A line can only depend on a choice made before it is heard: the asking chapter's own
          // scenes play before the choice, so only later chapters may read it.
          assert.ok(index(c.id) > index(choices[key].chapter), `${c.id} reads ${key} too early`)
        }
      }
    }
    // Every path through the story has something to say in every scene.
    for (const flags of paths) {
      assert.ok(c.intro.filter((l) => shown(l, flags)).length >= 2, `${c.id} intro on ${JSON.stringify(flags)}`)
      assert.ok(c.outro.filter((l) => shown(l, flags)).length >= 1, `${c.id} outro on ${JSON.stringify(flags)}`)
    }
  }
  // Each act opens on its first chapter, and Sbu speaks in every act.
  for (const a of acts) assert.equal(chapters[a.from].act, a.n)
  for (const a of acts) assert.ok(chapters.filter((c) => c.act === a.n).some((c) => [...lines(c)].some((l) => l[0] === 'Sbu')))
})

test('the two choices are asked once each, before any chapter that depends on them', () => {
  assert.deepEqual(flagKeys.sort(), ['koos', 'trust'])
  for (const [key, c] of Object.entries(choices)) {
    const at = index(c.chapter)
    assert.ok(at >= 0, key)
    assert.equal(chapters[at].choice, key)
    assert.equal(chapters.filter((x) => x.choice === key).length, 1)
    assert.equal(c.options.length, 2)
    assert.equal(new Set(values(key)).size, 2)
    for (const o of c.options) assert.ok(o.label && o.hint && o.after.length, key)
    for (const ch of chapters) if (needs(ch).includes(key)) assert.ok(index(ch.id) > at, `${ch.id} needs ${key} after ${c.chapter}`)
  }
  // Koos is asked in Act II and pays off in Act III; the trust choice opens Act III.
  assert.equal(chapters[index('koos')].act, 2)
  assert.equal(chapters[index('blackout')].act, 3)
})

test('variants change only how a chapter plays and ends, never what kind of chapter it is', () => {
  for (const c of chapters) {
    for (const [key, by] of Object.entries(c.variants ?? {})) {
      assert.ok(choices[key], c.id + ' ' + key)
      assert.deepEqual(Object.keys(by).sort(), [...values(key)].sort(), `${c.id} covers every answer to ${key}`)
      for (const v of Object.values(by)) for (const f of Object.keys(v)) assert.ok(FIELDS.has(f), `${c.id}: ${f}`)
    }
    for (const flags of paths) {
      const r = resolve(c, flags)
      assert.equal(r.id, c.id)
      assert.equal(r.quote, c.quote, 'the voiced intro line is the same on every path')
      assert.equal([r.foe, r.roam, r.track !== undefined].filter(Boolean).length, 1, c.id)
      if (r.roam) assert.ok(WORLD.includes(r.roam) || missions[r.roam], `${c.id} -> ${r.roam}`)
    }
  }
  // Unchosen, a chapter plays as written; resolving a chapter without variants hands back the same object.
  assert.equal(resolve(chapters[0], { trust: 'kss' }), chapters[0])
  assert.equal(resolve(chapters[index('witness')], {}).roam, 'witness-kss')
  assert.equal(resolve(chapters[index('witness')], { trust: 'street' }).roam, 'witness-street')
  assert.equal(resolve(chapters[index('convoy')], { trust: 'street' }).heat, 4)
  assert.equal(resolve(chapters[index('tow')], { koos: 'left' }).roam, 'tow-hard')
  // Every mission is reached by some chapter on some path.
  const used = new Set(chapters.flatMap((c) => paths.map((f) => resolve(c, f).roam)).filter(Boolean))
  for (const id of Object.keys(missions)) assert.ok(used.has(id), id + ' is played')
})

test('lines follow the choices and the voice rating', () => {
  const line = ['Sbu', 'clean', { if: 'trust:kss', strong: 'loud' }]
  assert.equal(shown(line, { trust: 'kss' }), true)
  assert.equal(shown(line, { trust: 'street' }), false)
  assert.equal(shown(line, {}), false)
  assert.equal(shown(['Sbu', 'always'], {}), true)
  assert.equal(spoken(line, 'strong'), 'loud')
  assert.equal(spoken(line, 'mild'), 'clean')
  assert.equal(spoken(['Sbu', 'plain'], 'strong'), 'plain')
})

test('four endings, one for each pair of choices, all closing on the first forty rand', () => {
  const texts = new Set()
  for (const flags of paths) {
    const e = ending(flags)
    assert.ok(e.title && e.text && e.quote && e.speaker === 'Sbu')
    assert.equal(e.title, flags.trust === 'street' ? 'Kasi legend' : 'Clean hands')
    texts.add(e.text)
  }
  assert.equal(texts.size, 4)
  assert.equal(ending({}).title, 'Clean hands')
  assert.equal(pickLine(voice.lines, 'story-epilogue', 'clean').text, ending({}).quote.replace(/[“”]/g, '').replace(/’/g, "'"))
})

test('no real police unit, company or brand is named anywhere in the story', () => {
  const all = []
  for (const c of chapters) {
    all.push(c.title, c.story, c.quote, c.result, c.reward, c.goal ?? '', c.place, c.short)
    for (const l of lines(c)) all.push(l[1], l[2]?.strong ?? '')
    for (const by of Object.values(c.variants ?? {})) for (const v of Object.values(by)) all.push(...Object.values(v).map(String))
  }
  for (const c of Object.values(choices)) all.push(c.prompt, ...c.options.flatMap((o) => [o.label, o.hint]))
  for (const m of Object.values(missions)) all.push(m.title, m.brief, ...(m.stops ?? []).map((s) => s[0]))
  for (const f of paths) all.push(ending(f).text)
  for (const a of acts) all.push(a.title, a.tagline)
  for (const text of all) assert.ok(!BANNED.test(text), text)
})

test('every chapter has its voice lines, and each card quotes its intro line word for word', () => {
  for (const c of chapters) {
    // The intro is the card quote and is clean everywhere; a win or a loss may only have a ruder line (Fuse's in Act I).
    for (const kind of ['story-intro', 'story-won', 'story-lost']) assert.ok(pickLine(voice.lines, kind + '-' + c.id, 'strong'), kind + '-' + c.id)
    if (c.act > 1) for (const kind of ['story-won', 'story-lost']) assert.ok(pickLine(voice.lines, kind + '-' + c.id, 'clean'), kind + '-' + c.id + ' clean')
    const intro = pickLine(voice.lines, 'story-intro-' + c.id, 'clean')
    assert.equal(c.quote.replace(/[“”]/g, '').replace(/’/g, "'"), intro.text, c.id)
    assert.equal(intro.speaker, c.speaker, c.id)
    // The quote is said in the intro scene too.
    const said = c.intro.map((l) => l[1].replace(/’/g, "'"))
    assert.ok(said.some((t) => t.includes(intro.text)), c.id + ' says its quote in the intro scene')
  }
  for (const foe of ['fuse', 'chrome', 'koos', 'steel']) assert.ok(pickLine(voice.lines, 'foe-taunt-' + foe, 'mild'), foe)
})

test('every drive starts on a street and every leg plans with the game’s own route finder', async () => {
  const proj = projection(pack.projection)
  const [w, s, e, n] = pack.bounds
  const city = new City()
  const loaded = new Set()
  const near = (lat, lon) => {
    const [x, z] = proj.world(lat, lon)
    const tx = Math.floor(x / 500), ty = Math.floor(-z / 500)
    for (let i = tx - 1; i <= tx + 1; i++) for (let j = ty - 1; j <= ty + 1; j++) {
      if (loaded.has(i + '_' + j)) continue
      loaded.add(i + '_' + j)
      const t = tile(i, j)
      if (t) city.add(i, j, t)
    }
    return city.nearestRoad(x, z, 60, (r) => !r.dead && r.kind < 8)
  }
  const read = async (x, y) => tile(x, y)
  for (const [id, m] of Object.entries(missions)) {
    assert.ok(m.title && m.brief && m.limit >= 240 && m.limit <= 900, id)
    assert.ok(m.stops?.length || m.heat, id + ' is a route or a chase')
    if (m.heat) assert.ok(m.heat >= 1 && m.heat <= 8, id)
    for (const [lat, lon] of [m.start, ...(m.stops ?? []).map((p) => p.slice(1))]) {
      assert.ok(lon > w && lon < e && lat > s && lat < n, `${id}: ${lat},${lon} is in Gauteng`)
      const r = near(lat, lon)
      assert.ok(r && r.d < 22, `${id}: ${lat},${lon} is ${r ? Math.round(r.d) + ' m' : 'far'} from a street`)
    }
    let [x, z] = proj.world(m.start[0], m.start[1])
    let metres = 0
    for (const [name, lat, lon] of m.stops ?? []) {
      const [sx, sz] = proj.world(lat, lon)
      const leg = await planLeg({ x, z }, [name, sx, sz], read)
      assert.ok(leg, `${id}: no route to ${name}`)
      assert.ok(leg.metres < 6500, `${id}: ${name} is ${Math.round(leg.metres)} m away`)
      metres += leg.metres
      ;[, x, z] = leg.stop
    }
    // A route leaves time for traffic: at least 9 m/s over the whole of it, stops included.
    if (metres) assert.ok(m.limit >= metres / 15 && m.limit <= 60 + metres / 9, `${id}: ${Math.round(metres)} m in ${m.limit} s`)
  }
})

// A bot drives every route in saga.js with the game's own car physics, route planner and stop rules
// (tests/saga-drive.mjs), with the police and the hit squads left out so that the result does not hang on a
// chase. Each start faces the way its route leaves (the third start coordinate). A drive must be finished
// with room to spare for traffic and the chase: in under 70 % of its limit, the car in one piece.
test('every story route can be driven in time, starting the right way round', async () => {
  for (const [id, m] of Object.entries(missions)) {
    if (!m.stops) continue
    assert.ok(Number.isFinite(m.start[2]), id + ' says which way the car faces at the start')
    const r = await playMission(id, { calm: true })
    assert.ok(r.won, `${id}: ${r.why}`)
    assert.ok(r.time < 0.7 * m.limit, `${id}: ${r.time} s of ${m.limit}`)
    assert.ok(r.damage < 0.5, `${id}: damage ${r.damage}`)
    assert.ok(r.recovers <= 2, `${id}: put back on the road ${r.recovers} times`)
  }
})

// ---- the court branch and the blue side (cut scenes) ----
test('court: every scene is on a real set, with real shots and marks, spoken by the cast', () => {
  const all = []
  for (const [id, sc] of Object.entries(scenes)) {
    const S = SETS[sc.set]
    assert.ok(S, `${id}: set ${sc.set}`)
    assert.ok(sc.lines.length >= 3, id)
    if (sc.title) assert.ok(sc.title.title && sc.title.sub, id)
    for (const [who, mark] of Object.entries(sc.cast ?? {})) {
      assert.ok(cast[who], `${id}: ${who} is in the cast`)
      assert.ok(S.marks[mark], `${id}: mark ${mark}`)
    }
    for (const [who, text, opt = {}] of sc.lines) {
      assert.ok(who === null || cast[who], `${id}: ${who} is in the cast`)
      assert.ok(typeof text === 'string' && text.length > 3 && text.length < 260, `${id}: ${text}`)
      assert.ok(Object.keys(opt).every((k) => ['shot', 'pose', 'wait', 'strong'].includes(k)), id)
      if (opt.shot) assert.ok(S.shots[opt.shot], `${id}: shot ${opt.shot}`)
      if (opt.pose) assert.ok(['talk', 'fold', 'phone', 'still'].includes(opt.pose), id)
      all.push(text, opt.strong ?? '')
    }
    // Everyone who speaks has a mark of their own, and the set's own people never stand on the same one.
    for (const captain of [false, true]) {
      const r = sceneOf(id, { captain })
      const steps = plan(r.set, r.lines, r.cast)
      for (const st of steps) if (st.speaker) assert.ok(st.mark, `${id}: ${st.speaker} has no mark`)
      const on = stage(r.set, r.lines, r.cast)
      assert.equal(new Set(on.map((f) => f.mark)).size, on.length, `${id}: two people on one mark`)
      const named = on.map((f) => f.who).filter((w) => cast[w])
      assert.equal(new Set(named).size, named.length, `${id}: someone stands in two places`)
    }
    all.push(sc.title?.title ?? '', sc.title?.sub ?? '')
  }
  all.push(court.deal.prompt, ...court.deal.options.flatMap((o) => [o.label, o.hint]), ...Object.values(court.result))
  for (const text of all) assert.ok(!BANNED.test(text), text)
})

test('court: a bust at the first race goes to court, and only every unit on Sbu earns the deal', () => {
  assert.equal(court.from, chapters[0].id)
  assert.equal(courtCase({ chapter: 'fare', busted: false, stars: 2, top: 2 }), null)
  assert.equal(courtCase({ chapter: 'cut', busted: true, stars: 2, top: 2 }), null)
  const deal = courtCase({ chapter: 'fare', busted: true, stars: court.raid, top: court.raid })
  assert.equal(deal.verdict, 'deal')
  assert.ok(deal.deal && deal.fine === 0)
  assert.deepEqual(deal.scenes, ['court-cell', 'court-hearing', 'court-recess', 'court-offer'])
  const fine = courtCase({ chapter: 'fare', busted: true, stars: 1, top: court.raid })
  assert.equal(fine.verdict, 'fine')
  assert.ok(!fine.deal && fine.fine === court.fine && fine.scenes.at(-1) === 'court-fine')
  assert.equal(courtCase({ chapter: 'fare', busted: true, stars: 0, top: 0 }).verdict, 'fine')
  // In the open world the arrest at the car comes first.
  assert.equal(courtCase({ chapter: 'fare', busted: true, stars: 8, top: 8, world: true }).scenes[0], 'court-arrest')
  // A second case: the lieutenant again, with a bigger fine, or nothing to pay on the blue side.
  assert.equal(courtCase({ chapter: 'fare', busted: true, stars: 2, top: 2, record: { cases: 1 } }).fine, court.again)
  const blue = courtCase({ chapter: 'fare', busted: true, stars: 2, top: 2, record: { cases: 1, joined: true } })
  assert.deepEqual([blue.verdict, blue.fine, blue.scenes], ['blue', 0, ['court-again-blue']])
  for (const o of court.deal.options) assert.ok(scenes[o.scene], o.scene)
  assert.deepEqual(dealOutcome('taken'), { scene: 'court-taken', join: true, fine: 0, result: court.result.deal })
  assert.equal(dealOutcome('refused').fine, court.refused)
  assert.equal(dealOutcome('maybe'), null)
  for (const c of [deal, fine]) for (const id of c.scenes) assert.ok(scenes[id], id)
  // The amounts said in the scenes are the amounts taken.
  const said = (id) => scenes[id].lines.map((l) => l[1]).join(' ')
  const rand = (n) => 'R' + n.toLocaleString('en-US')
  assert.ok(said('court-fine').includes(rand(court.fine)))
  assert.ok(said('court-refused').includes(rand(court.refused)))
  assert.ok(said('court-again').includes(rand(court.again)))
  assert.ok(said('blue-ended').includes(rand(court.ended)))
  assert.ok(court.result.fine.includes(rand(court.fine)) && court.result.refused.includes(rand(court.refused)) && court.result.again.includes(rand(court.again)))
})

test('court: every blue-side rank has its scene, and Mokoena is a captain from Kestrel on', () => {
  for (let r = 1; r < BLUE.ranks.length; r++) {
    const id = rankScene(r)
    assert.ok(id, `rank ${r}`)
    assert.ok(scenes[id].title.title === BLUE.ranks[r].title, id)
    const officer = scenes[id].lines.map((l) => l[0]).filter((w) => w && w !== 'Sbu')
    const kestrel = BLUE.ranks.findIndex((k) => k.title === 'Kestrel')
    for (const w of officer) assert.equal(w, r >= kestrel ? 'Captain Thandi Mokoena' : 'Lieutenant Thandi Mokoena', id)
  }
  assert.equal(rankScene(0), null)
  assert.equal(rankScene(BLUE.ranks.length), null)
  // The lines come out at the voice rating, with the lieutenant promoted on request.
  const raid = sceneOf('sweets-raid', { captain: true })
  assert.ok(raid.lines.some((l) => l[0] === 'Captain Thandi Mokoena') && !raid.lines.some((l) => l[0] === 'Lieutenant Thandi Mokoena'))
  assert.equal(raid.cast['Captain Thandi Mokoena'], 'buyer')
  assert.equal(sceneOf('nothing'), null)
  // Every spoken line has a voice id; narration has none.
  const hearing = sceneOf('court-hearing')
  assert.equal(hearing.lines[2][2].id, 'court-hearing-3')
  assert.equal(hearing.lines[7][0], null)
  assert.equal(hearing.lines[7][2].id, undefined)
  const ids = Object.keys(scenes).flatMap((id) => sceneOf(id).lines.map((l) => l[2].id).filter(Boolean))
  assert.equal(new Set(ids).size, ids.length)
})
