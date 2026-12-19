// The side careers' cut scenes (public/streetscenes.js): the two crews, the KSS office and its
// briefings, and the scenes where the two lives meet.
import test from 'node:test'
import assert from 'node:assert/strict'
import { CAPTAIN_FROM, cast, crossing, people, sceneFor, streetScene, streetScenes } from '../public/streetscenes.js'
import { scenes as storyScenes, sceneOf } from '../public/saga.js'
import { SETS, plan, stage } from '../public/cutscene.js'
import { BLUE, BLUE_JOBS } from '../public/blueside.js'
import { paths } from '../public/crime.js'

const BANNED = /\b(SAPS|JMPD|Hawks|Flying Squad|Metro Police|MTN|Vodacom|Shell|Engen|Sasol|LoJack|Tracker|Netstar|ADT|Fidelity|Chubb|G4S|Eskom|City Power|Castle|Carling|Hansa|Black Label)\b/i
// The Ledger's work is never shown or named: no weapons, no deaths.
const GRAPHIC = /\b(kill|killed|killing|shoot|shot|shooting|gun|guns|dead|death|body|bodies|murder|blood)\b/i

test('every scene is on a real set, with real shots and marks, spoken by the cast', () => {
  for (const [id, sc] of Object.entries(streetScenes)) {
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
      assert.notEqual(who, 'Quiet', `${id}: Quiet never speaks`)
      assert.ok(typeof text === 'string' && text.length > 1 && text.length < 260, `${id}: ${text}`)
      assert.ok(Object.keys(opt).every((k) => ['shot', 'pose', 'wait', 'strong'].includes(k)), id)
      if (opt.shot) assert.ok(S.shots[opt.shot], `${id}: shot ${opt.shot}`)
      if (opt.pose) assert.ok(['talk', 'fold', 'phone', 'still'].includes(opt.pose), id)
      for (const t of [text, opt.strong ?? '']) {
        assert.ok(!BANNED.test(t), `${id}: ${t}`)
        if (sc.set === 'tavern') assert.ok(!GRAPHIC.test(t), `${id}: ${t}`)
      }
    }
    for (const captain of [false, true]) {
      const r = streetScene(id, { captain })
      for (const st of plan(r.set, r.lines, r.cast)) if (st.speaker) assert.ok(st.mark, `${id}: ${st.speaker} has no mark`)
      const on = stage(r.set, r.lines, r.cast)
      assert.equal(new Set(on.map((f) => f.mark)).size, on.length, `${id}: two people on one mark`)
      const named = on.map((f) => f.who).filter((w) => cast[w])
      assert.equal(new Set(named).size, named.length, `${id}: someone stands in two places`)
    }
  }
  for (const name of Object.keys(people)) assert.ok(!cast[name] || people[name] === cast[name], name)
})

test('every crew rank, every KSS job and every crossing has its scene', () => {
  for (const path of Object.keys(paths)) {
    assert.ok(sceneFor('crime-first', { path }), path)
    for (let r = 1; r < paths[path].ranks.length; r++) {
      const id = sceneFor('crime-rank', { path, rank: r })
      assert.ok(id, `${path} ${r}`)
      assert.equal(streetScenes[id].title.title, paths[path].ranks[r].title, id)
    }
    assert.equal(sceneFor('crime-rank', { path, rank: 0 }), null)
    assert.equal(sceneFor('crime-rank', { path, rank: paths[path].ranks.length }), null)
  }
  assert.equal(sceneFor('crime-first', { path: 'nobody' }), null)
  const gate = new Map()
  BLUE.ranks.forEach((r, i) => { for (const j of r.offers ?? []) gate.set(j, i) })
  for (const j of BLUE_JOBS) {
    const id = sceneFor('blue-brief', { job: j.id })
    assert.ok(id, j.id)
    assert.equal(streetScenes[id].title.title, j.name, id)
    // From Kestrel on Mokoena is a captain: those briefings are hers as captain.
    const speakers = streetScenes[id].lines.map((l) => l[0]).filter((w) => w && w !== 'Sbu')
    for (const w of speakers) assert.equal(w, gate.get(j.id) >= CAPTAIN_FROM ? 'Captain Thandi Mokoena' : 'Lieutenant Thandi Mokoena', id)
  }
  // A KSS job against a crew: its scene only if Sbu has standing there, and what it costs him.
  const hurt = BLUE_JOBS.filter((j) => ['ghost', 'ledger'].includes(j.against))
  assert.ok(hurt.length >= 3)
  for (const j of hurt) {
    const c = crossing(j.id)
    assert.ok(c && streetScenes[c.scene] && paths[c.path] && c.cost > 0, j.id)
    assert.equal(sceneFor('blue-cross', { job: j.id, crime: { [c.path]: 0 } }), null)
    assert.equal(sceneFor('blue-cross', { job: j.id, crime: { [c.path]: 2 } }), c.scene)
    assert.equal(sceneFor('blue-cross', { job: j.id, crime: [{ path: c.path, rank: 1 }] }), c.scene)
  }
  assert.equal(crossing('kss-blood'), null)
  for (const e of ['blue-first', 'blue-crime', 'blue-top']) assert.ok(streetScenes[sceneFor(e)], e)
  assert.equal(sceneFor('nothing'), null)
})

test('voice ids are unique across the story and these scenes, and Mokoena is promoted on request', () => {
  for (const id of Object.keys(streetScenes)) assert.ok(!storyScenes[id], `${id} is also a story scene`)
  const ids = [...Object.keys(streetScenes).flatMap((id) => streetScene(id).lines), ...Object.keys(storyScenes).flatMap((id) => sceneOf(id).lines)].map((l) => l[2].id).filter(Boolean)
  assert.equal(new Set(ids).size, ids.length)
  const monday = streetScene('blue-monday', { captain: true })
  assert.ok(monday.lines.some((l) => l[0] === 'Captain Thandi Mokoena') && !monday.lines.some((l) => l[0] === 'Lieutenant Thandi Mokoena'))
  assert.equal(monday.cast['Captain Thandi Mokoena'], 'desk-up')
  assert.equal(streetScene('plates-meet').lines[1][2].id, 'plates-meet-2')
  assert.equal(streetScene('nope'), null)
})
