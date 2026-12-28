// Contextual "What's Happening Nearby" action cue priority resolver tests.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CUE_PRIORITY, resolveActionCue, createCueController } from '../public/actioncues.js'

test('actioncues: legal/robot prompts ALWAYS outrank street cues verbatim', () => {
  const bustLine = 'Pulled over  ·  [Z] Fine R400  ·  [X] Cooldrink R200  ·  8'
  const res = resolveActionCue({
    legalText: bustLine,
    busy: true,
    speed: 0,
    heat: 3,
    racer: { name: 'Kabelo' },
    scene: { title: 'Caught at the wrong address' },
    venue: { name: 'Spaza shop' },
  })
  assert.equal(res.id, 'legal')
  assert.equal(res.text, bustLine)
  assert.equal(res.clickable, false)
})

test('actioncues: priority order surfaces one contextual cue at a time and yields when busy/chased', () => {
  assert.equal(CUE_PRIORITY[0], 'legal')

  // Busy clears non-legal cues.
  assert.equal(resolveActionCue({ busy: true, racer: { name: 'Thabo' }, scene: { title: 'Reel' } }), null)

  // Racer > Scene > Venue > Guard > Workshop > Fines > Strip > Spin > Phone.
  const r1 = resolveActionCue({ speed: 2, racer: { name: 'Sipho' }, scene: { title: 'Braai' }, venue: { name: 'Tavern' } })
  assert.equal(r1.id, 'racer')
  assert.equal(r1.action, 'hoot')
  assert.match(r1.text, /Sipho/)

  const r2 = resolveActionCue({ speed: 2, scene: { title: 'TikTok dance' }, venue: { name: 'Tavern' } })
  assert.equal(r2.id, 'scene')
  assert.equal(r2.action, 'film')

  // Scene hidden when driving too fast.
  assert.equal(resolveActionCue({ speed: 12, scene: { title: 'TikTok dance' } }), null)

  const r3 = resolveActionCue({ speed: 1, venue: { name: 'the dancers', crew: true } })
  assert.equal(r3.id, 'venue')
  assert.match(r3.text, /\[4\] Tip the dancers/)

  const r4 = resolveActionCue({ speed: 0.5, guard: true, workshop: { name: 'Maseko' }, damaged: true })
  assert.equal(r4.id, 'guard')
  assert.equal(r4.action, 'tip-guard')

  const r5 = resolveActionCue({ speed: 4, workshop: { name: 'Maseko Motor Works' }, damaged: true })
  assert.equal(r5.id, 'workshop')

  // Undamaged car doesn't nag for workshop.
  assert.equal(resolveActionCue({ speed: 4, workshop: { name: 'Maseko Motor Works' }, damaged: false }), null)

  const r6 = resolveActionCue({ speed: 0, finesText: 'Traffic fines R300  ·  [Z] Pay', unreadTexts: true })
  assert.equal(r6.id, 'fines')
  assert.equal(r6.text, 'Traffic fines R300  ·  [Z] Pay')

  const r7 = resolveActionCue({ speed: 22, strip: { kind: 'drift', name: 'Newtown Hairpin' } })
  assert.equal(r7.id, 'strip')

  const r8 = resolveActionCue({ speed: 2, spinPitch: { name: 'Soweto Pitch' } })
  assert.equal(r8.id, 'spin')

  const r9 = resolveActionCue({ speed: 0, unreadTexts: true })
  assert.equal(r9.id, 'phone')

  // Active police chase suppresses casual street cues.
  assert.equal(resolveActionCue({ speed: 2, heat: 2, racer: { name: 'Sipho' }, scene: { title: 'Braai' } }), null)
})

test('createCueController: prevents boundary flicker while preempting immediately for legal/higher-priority cues', () => {
  const ctl = createCueController({ minHold: 0.5 })
  const c1 = ctl.update(0.1, { speed: 1, venue: { name: 'Spaza' } })
  assert.equal(c1.id, 'venue')

  // Brief dropout for 0.1s holds venue cue cleanly.
  const c2 = ctl.update(0.1, { speed: 1 })
  assert.equal(c2.id, 'venue')

  // Higher-priority racer cue preempts immediately.
  const c3 = ctl.update(0.05, { speed: 1, racer: { name: 'Lerato' } })
  assert.equal(c3.id, 'racer')

  // Legal bust prompt preempts immediately even during hold window.
  const c4 = ctl.update(0.02, { legalText: 'Pulled over · [Z] Fine R400' })
  assert.equal(c4.id, 'legal')

  // Once hold window passes across frames with nothing nearby, clears to null.
  ctl.clear()
  assert.equal(ctl.current, null)
  ctl.update(0.1, { speed: 0, unreadTexts: true })
  ctl.update(0.2, { speed: 0 })
  ctl.update(0.2, { speed: 0 })
  assert.equal(ctl.update(0.2, { speed: 0 }), null)
})

test('world.js & world.css wire createCueController into offerLine() and click-to-GPS on #rw-fun-nav', () => {
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../public/world.css', import.meta.url), 'utf8')
  for (const needle of [
    'const actionCue = createCueController',
    'actionCue.update(dt,',
    "$('offer').onclick =",
    "$('fun-nav').onclick =",
    'setGps(lastFunTarget.label, lastFunTarget.x, lastFunTarget.z)',
  ]) assert.ok(world.includes(needle), `world.js missing ${needle}`)
  assert.match(css, /#rw-offer\.clickable\s*\{/)
  assert.match(css, /#rw-fun-nav\s*\{[^}]*cursor:\s*pointer/)
})
