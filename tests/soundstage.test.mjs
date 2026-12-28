import assert from 'node:assert/strict'
import { readFileSync, existsSync } from 'node:fs'
import { test } from 'node:test'
import { createSoundstage, pickLine, EVENTS, RATINGS, SIRENS } from '../public/soundstage.js'
import { chapterOf } from '../public/saga.js'

const assets = new URL('../public/assets/', import.meta.url)
const manifest = JSON.parse(readFileSync(new URL('soundstage.json', assets), 'utf8'))

// A Web Audio double that records what was started and where every gain was sent.
function context() {
  const started = [], nodes = []
  const param = (value = 0) => ({ value, setTargetAtTime(v) { this.value = v } })
  const node = (kind, extra = {}) => {
    const n = { kind, to: [], connect(target) { this.to.push(target); return target }, disconnect() { this.to.length = 0 }, ...extra }
    nodes.push(n)
    return n
  }
  const ctx = {
    currentTime: 0,
    destination: { kind: 'destination' },
    createGain: () => node('gain', { gain: param(1) }),
    createBiquadFilter: () => node('filter', { frequency: param(350), type: 'lowpass' }),
    createWaveShaper: () => node('shaper', {}),
    createStereoPanner: () => node('panner', { pan: param(0) }),
    createBufferSource: () => node('source', {
      playbackRate: param(1),
      start() { started.push(this) },
      stop() { this.stopped = true },
    }),
    decodeAudioData: async (data) => ({ duration: 1.5, name: data.name }),
  }
  return { ctx, started, nodes }
}
const fetcher = async (url) => ({ ok: true, arrayBuffer: async () => ({ name: url.split('/').pop() }), json: async () => manifest })
const names = (started) => started.map((s) => s.buffer.name)

async function stage(options = {}) {
  const audio = context()
  let clock = 0
  const s = createSoundstage({ audio: audio.ctx, manifest, fetcher, random: () => 0, now: () => clock, ...options })
  await s.ready
  return { s, ...audio, tick: (seconds) => { clock += seconds } }
}

test('the installed manifest is complete and keeps the content rules', () => {
  assert.equal(manifest.sfx.length, 51) // 45, the five gun sounds, then the speed camera
  assert.ok(manifest.lines.length >= 60)
  for (const x of manifest.sfx) assert.ok(existsSync(new URL(x.file, assets)), x.file + ' is installed')
  for (const f of manifest.chase) assert.ok(existsSync(new URL(f, assets)), f + ' is installed')
  const ids = new Set()
  for (const l of manifest.lines) {
    assert.ok(!ids.has(l.id), 'unique id ' + l.id)
    ids.add(l.id)
    assert.ok(RATINGS.includes(l.rating), l.id)
    assert.ok(l.cues.length > 0 && l.text.length > 0, l.id)
    assert.match(l.file, /^voice-[\w-]+\.ogg$/)
    // A line marked as recorded must have its clip, and the server's path rule must serve it.
    assert.equal(existsSync(new URL(l.file, assets)), l.audio, l.id + ' audio flag matches the file')
    // The force is fictional: no real unit, company or gang is named.
    assert.doesNotMatch(l.text + ' ' + l.english, /\b(SAPS|JMPD|Hawks|Flying Squad|Metro Police|MTN|Vodacom)\b/i, l.id)
  }
  // Every cue the stage asks for has a line that the default rating may say.
  const cues = new Set([...Object.values(EVENTS).flatMap((e) => [e.cue, e.me]).filter(Boolean), 'police-chase', 'police-radio-chase', 'taxi-ride',
    'kss-star-2', 'kss-star-3', 'kss-star-4', 'kss-star-5', 'kss-star-6', 'military-stop', 'player-crash', 'player-heat',
    'protest-chant', 'protest-yell', 'protest-hit', 'robot-ask-asker', 'robot-ask-washer', 'robot-ask-vendor', 'grab-held', 'grab-lost'])
  for (const cue of cues) assert.ok(pickLine(manifest.lines, cue, 'mild'), cue + ' has a mild line')
})

test('the police radio counts the criminals Sbu finishes and holds a conversation about them', async () => {
  const { s, started, tick } = await stage({ scanner: false })
  const said = () => started.map((x) => x.buffer.name).filter((n) => n.startsWith('voice-kss-'))
  const run = async (seconds) => { for (let i = 0; i < seconds * 4; i++) { tick(0.25); s.frame({ dt: 0.1, heat: 0, on: true }); await new Promise((r) => setImmediate(r)) } }
  const first = (cue) => manifest.lines.find((l) => l.cues.includes(cue))
  s.event('crook-down')
  await run(1)
  s.event('crook-down')
  assert.deepEqual(said(), [], 'control waits to hear how many')
  await run(30)
  const talk = []
  for (let l = first('crook-down-2'); l; l = manifest.lines.find((q) => q.id === l.next)) if (l.audio) talk.push(l.file)
  assert.deepEqual(said(), talk, 'the case of two, every answer in order, without a scanner')
  s.dispose()
})

test('every conversation on the radio leads somewhere, and an answer is never ruder than the line that asked', () => {
  const by = new Map(manifest.lines.map((l) => [l.id, l]))
  for (const l of manifest.lines) if (l.next) {
    assert.ok(by.has(l.next), l.id + ' -> ' + l.next)
    assert.ok(RATINGS.indexOf(by.get(l.next).rating) <= RATINGS.indexOf(l.rating), l.next)
  }
  for (const cue of ['crook-down-1', 'crook-down-2', 'crook-down-3', 'police-drama']) assert.ok(pickLine(manifest.lines, cue, 'clean'), cue)
})

test('ratings gate the swearing and recent lines are not repeated', () => {
  const strong = manifest.lines.filter((l) => l.rating === 'strong')
  assert.ok(strong.length >= 3)
  for (const cue of new Set(manifest.lines.flatMap((l) => l.cues)))
    for (let r = 0; r < 1; r += 0.05) {
      assert.notEqual(pickLine(manifest.lines, cue, 'mild', [], () => r)?.rating, 'strong')
      assert.equal(pickLine(manifest.lines, cue, 'clean', [], () => r)?.rating ?? 'clean', 'clean')
    }
  assert.ok([...Array(20)].some((_, i) => pickLine(manifest.lines, 'ped-angry', 'strong', [], () => i / 20).rating === 'strong'))
  const first = pickLine(manifest.lines, 'police-stop', 'mild', [], () => 0)
  assert.notEqual(pickLine(manifest.lines, 'police-stop', 'mild', [first.id], () => 0).id, first.id)
  assert.equal(pickLine(manifest.lines, 'no-such-cue', 'strong'), null)
})

test('every call is safe without audio, before loading, and for unknown events', async () => {
  const bare = createSoundstage({ manifest, fetcher })
  bare.event('crash', { strength: 12 })
  bare.event('no-such-event')
  bare.event('toString')
  bare.frame({ on: true, heat: 3, speed: 20, near: true, dt: 0.016 })
  bare.frame()
  await bare.ready
  bare.event('busted')
  bare.frame({ heat: 5, dt: 0.016 })
  assert.equal(bare.chasing, false)
  bare.dispose()
  bare.event('busted')
  bare.frame({ heat: 1 })
  // A failing fetch leaves a silent stage, not a rejected promise.
  const broken = createSoundstage({ audio: context().ctx, fetcher: async () => { throw new Error('offline') } })
  assert.equal(await broken.ready, false)
  broken.event('crash', { strength: 9 })
  broken.frame({ heat: 2, dt: 0.016 })
  broken.dispose()
})

test('a chase starts once with its sting and the bed follows the heat', async () => {
  const { s, started, nodes, ctx } = await stage()
  s.frame({ on: true, heat: 0, speed: 10, dt: 0.016 })
  assert.deepEqual(names(started).filter((n) => n.startsWith('sfx-sting')), [])
  s.frame({ on: true, heat: 1, speed: 10, near: true, dt: 0.016 })
  s.frame({ on: true, heat: 1.4, speed: 10, near: true, dt: 0.016 })
  assert.deepEqual(names(started).filter((n) => n.startsWith('sfx-sting')), ['sfx-sting-chase.ogg'])
  const layer = (file) => started.find((x) => x.loop && x.buffer.name === file)
  const level = (file) => layer(file).to[0].gain.value
  const master = nodes.find((n) => n.kind === 'gain' && n.to[0] === ctx.destination)
  assert.equal(master.gain.value, 1)
  const low = level('sfx-tension-drone.ogg')
  assert.ok(low > 0)
  assert.equal(level('sfx-heartbeat.ogg'), 0)
  assert.equal(level('sfx-heli.ogg'), 0)
  s.frame({ on: true, heat: 4, speed: 30, near: true, air: true, slip: 0.8, dt: 0.016 })
  assert.ok(level('sfx-tension-drone.ogg') > low)
  assert.ok(level('sfx-heartbeat.ogg') > 0)
  assert.ok(level('sfx-heli.ogg') > 0)
  assert.ok(level('sfx-skid.ogg') > 0)
  s.frame({ on: true, heat: 0, speed: 30, dt: 0.016 })
  assert.equal(level('sfx-tension-drone.ogg'), 0)
  assert.equal(level('sfx-heartbeat.ogg'), 0)
  assert.equal(level('sfx-skid.ogg'), 0)
  // Each loop exists once however many frames run: skid, drone, heartbeat, the army's drums, both
  // rotors, the crowd and, with a scanner on, the radio bed under the chase.
  for (let i = 0; i < 50; i++) s.frame({ on: true, heat: 2, speed: 5, dt: 0.016 })
  assert.equal(started.filter((x) => x.loop).length, 8)
  assert.equal(started.filter((x) => x.loop && x.buffer.name === 'sfx-radio-bed.ogg').length, 1)
  s.dispose()
  assert.ok(started.filter((x) => x.loop).every((x) => x.stopped))
})

test('the whole stage is silent while sound is off or the game is paused', async () => {
  let on = true
  const { s, started, nodes, ctx } = await stage({ sound: () => on })
  const master = nodes.find((n) => n.kind === 'gain' && n.to[0] === ctx.destination)
  s.frame({ on: true, heat: 2, dt: 0.016 })
  assert.equal(master.gain.value, 1)
  s.frame({ on: false, heat: 2, dt: 0.016 })
  assert.equal(master.gain.value, 0)
  on = false
  s.frame({ on: true, heat: 2, dt: 0.016 })
  assert.equal(master.gain.value, 0)
  const before = started.length
  s.event('crash', { strength: 12 })
  s.event('busted')
  assert.equal(started.length, before)
})

test('events play their effects, respect their waits and scale a crash', async () => {
  const { s, started, tick } = await stage({ scanner: true })
  s.event('crash', { strength: 1 })
  assert.equal(started.length, 0)
  s.event('crash', { strength: 4 })
  s.event('crash', { strength: 4 })
  assert.deepEqual(names(started), ['sfx-crash-light.ogg'])
  tick(1)
  s.event('crash', { strength: 12 })
  assert.deepEqual(names(started).slice(1), ['sfx-crash-heavy.ogg', 'sfx-glass.ogg'])
  assert.ok(started[1].to[0].gain.value > started[0].to[0].gain.value)
  for (const n of ['spiked', 'escaped', 'busted', 'job-won', 'boost', 'boost'])
    s.event(n)
  const played = names(started).slice(3)
  assert.deepEqual(played.filter((n) => !n.includes('radio')), ['sfx-tyre-burst.ogg', 'sfx-sting-escape.ogg', 'sfx-sting-busted.ogg', 'sfx-cash.ogg', 'sfx-boost.ogg'])
  assert.ok(played.includes('sfx-radio-on.ogg'))
})

test('a recorded line plays through its own chain and nobody talks over an equal', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const { s, started, tick } = await stage({ manifest: spoken, scanner: true })
  const first = s.speak('police-busted', { rank: 3 })
  assert.ok(first)
  assert.equal(s.speak('ped-greet'), null)
  assert.equal(s.speak('police-busted', { rank: 3 }), null)
  // Being pulled over or getting away is always heard, even over the line that opened the chase.
  assert.ok(EVENTS.busted.rank > EVENTS.escaped.rank && EVENTS.escaped.rank > EVENTS['chase-start'].rank)
  await new Promise((r) => setImmediate(r))
  assert.ok(names(started).includes(first.file))
  tick(30)
  const radio = s.speak('police-radio-lost', { via: 'radio' })
  await new Promise((r) => setImmediate(r))
  const clip = started.find((x) => x.buffer.name === radio.file)
  assert.equal(clip.to[0].kind, 'filter') // the radio voice is band-limited
  assert.ok(names(started).includes('sfx-radio-on.ogg'))
  // The installed manifest ships with swearing on; the pause menu and the sound test turn it down.
  assert.equal(manifest.rating, 'strong')
  assert.equal(s.rating, 'strong')
  s.rating = 'mild'
  assert.equal(s.rating, 'mild')
  s.rating = 'strong'
  assert.equal(s.rating, 'strong')
  s.rating = 'filthy'
  assert.equal(s.rating, 'strong')
  // A particular line can be asked for by id (the sound test does), whatever the rating.
  s.rating = 'clean'
  assert.equal(s.speak('ped-angry', { rank: 9, id: 'ped-zu-05' }).id, 'ped-zu-05')
  s.dispose()
})

test('a cut line does not key its radio off over the line that interrupted it', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const { s, started } = await stage({ manifest: spoken, scanner: true })
  const first = s.speak('police-radio-lost', { via: 'radio' })
  await new Promise((r) => setImmediate(r))
  const clip = started.find((x) => x.buffer.name === first.file)
  assert.ok(clip)
  // A louder voice talks over this one. Stopping a source keys its radio off in a browser, so
  // the interrupted line's squelch must have been taken off it.
  const second = s.speak('police-radio-chase', { via: 'radio', rank: 4 })
  assert.notEqual(second.id, first.id)
  clip.onended?.()
  const on = names(started).lastIndexOf('sfx-radio-on.ogg')
  assert.ok(!names(started).slice(on).includes('sfx-radio-off.ogg'))
  s.dispose()
})

test('the scanner is what the radio traffic and the bed wait on', async () => {
  const bed = (started) => {
    const l = started.find((x) => x.loop && x.buffer.name === 'sfx-radio-bed.ogg')
    return l?.to[0].gain.value ?? null
  }
  const silent = await stage({ scanner: false })
  silent.s.frame({ on: true, heat: 3, speed: 20, dt: 0.016 })
  assert.equal(silent.s.scanner, false)
  assert.equal(silent.s.speak('scanner-search', { via: 'radio' }), null)
  assert.equal(bed(silent.started), 0)
  silent.s.dispose()
  // Nobody has a scanner until they buy one.
  const bare = await stage()
  assert.equal(bare.s.scanner, false)
  bare.s.dispose()
  const live = await stage({ scanner: true })
  assert.equal(live.s.scanner, true)
  live.s.frame({ on: true, heat: 2, speed: 20, dt: 0.016 })
  assert.ok(bed(live.started) > 0)
  assert.equal(live.s.speak('scanner-search', { via: 'radio' })?.cues[0], 'scanner-search')
  live.s.scanner = false
  assert.equal(live.s.speak('scanner-search', { via: 'radio' }), null)
  live.s.dispose()
})

test('police and private security at the scene are heard only while a unit is near, louder when closer', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const { s, started, tick } = await stage({ manifest: spoken })
  // No unit close: the chase starts with its sting, but no loudhailer, and a bust says nothing.
  s.frame({ on: true, heat: 2, speed: 20, near: false, distance: Infinity, dt: 0.016 })
  assert.ok(names(started).includes('sfx-sting-chase.ogg'))
  assert.equal(s.speak('police-chase', { via: 'hailer' }), null)
  s.event('busted')
  assert.ok(names(started).includes('sfx-sting-busted.ogg'))
  await new Promise((r) => setImmediate(r))
  assert.equal(started.filter((x) => x.buffer.name.startsWith('voice-')).length, 0)
  // Without a scanner nothing over the air is heard, near or not.
  for (const n of ['kestrel', 'block', 'air', 'escalate', 'recovery', 'armed-response']) s.event(n)
  await new Promise((r) => setImmediate(r))
  assert.equal(started.filter((x) => x.buffer.name.startsWith('voice-')).length, 0)
  // A unit 30 m away is loud; one 180 m away is quieter.
  const gainOf = async (distance) => {
    tick(60)
    s.frame({ on: true, heat: 2, speed: 20, near: true, distance, dt: 0.016 })
    const line = s.speak('police-chase', { via: 'hailer', rank: 9 })
    assert.ok(line, 'heard at ' + distance + ' m')
    await new Promise((r) => setImmediate(r))
    const clip = started.findLast((x) => x.buffer.name === line.file)
    let node = clip.to[0]
    while (node.kind !== 'gain') node = node.to[0]
    return node.gain.value
  }
  assert.ok((await gainOf(30)) > (await gainOf(180)))
  // A recovery or armed-response car close by speaks for its own firm.
  tick(60)
  s.frame({ on: true, heat: 2, speed: 20, near: true, distance: 40, firm: 'recovery', dt: 0.016 })
  const firmLine = s.speak('security-stop-recovery', { via: 'hailer', rank: 9 })
  assert.match(firmLine.speaker, /recovery/i)
  assert.ok(manifest.lines.filter((l) => l.cues.includes('security-stop-response')).every((l) => /response/i.test(l.speaker)))
  s.dispose()
})

test('the campaign, the races and a known car each have their lines', async () => {
  const { s, tick } = await stage({ rep: 4 })
  for (const id of ['fare', 'cut', 'rank', 'sponsor', 'tail', 'heat', 'boss', 'final'])
    for (const kind of ['story-intro', 'story-won', 'story-lost']) {
      tick(60)
      assert.ok(s.speak(kind + '-' + id, { rank: 9 }), kind + '-' + id)
    }
  for (const cue of ['foe-taunt-fuse', 'foe-taunt-chrome', 'race-ready', 'race-go', 'race-final', 'race-won', 'race-lost', 'new-best', 'story-epilogue',
    'rep-up', 'rep-down', 'market-bought', 'market-refused', 'ped-respect', 'ped-fear', 'police-known']) {
    tick(60)
    assert.ok(s.speak(cue, { rank: 9 }), cue)
  }
  // Story events pick their chapter from the detail and ignore anything else.
  tick(60)
  s.event('story-intro', { id: '../../etc' })
  s.event('foe-taunt', { foe: 'Nobody' })
  assert.equal(s.rep, 4)
  s.dispose()
})

test('each kind of unit has its own siren: nearer is louder, closing is higher, private security only whoops', async () => {
  const { s, started, tick } = await stage()
  const voice = (file) => started.find((x) => x.loop && x.buffer.name === file)
  const level = (file) => voice(file)?.to[0].gain.value ?? 0
  const at = (units, extra = {}) => s.frame({ on: true, heat: 3, speed: 20, units, dt: 0.016, ...extra })
  s.frame({ on: true, heat: 3, speed: 20, dt: 0.016 })
  assert.equal(voice('sfx-siren-wail.ogg'), undefined, 'no units, no sirens')
  at([{ kind: 'patrol', distance: 300, closing: 0, side: 0.5 }])
  const far = level('sfx-siren-wail.ogg')
  assert.ok(far > 0)
  assert.equal(level('sfx-siren-yelp.ogg'), 0)
  at([{ kind: 'patrol', distance: 150, closing: 0, side: 0.5 }])
  assert.ok(level('sfx-siren-wail.ogg') > far, 'nearer is louder')
  // Close and closing: the patrol car switches to the yelp, its pitch raised, panned to its side.
  at([{ kind: 'patrol', distance: 40, closing: 15, side: 1 }])
  assert.ok(level('sfx-siren-yelp.ogg') > 0)
  assert.equal(level('sfx-siren-wail.ogg'), 0)
  assert.ok(voice('sfx-siren-yelp.ogg').playbackRate.value > 1)
  assert.ok(voice('sfx-siren-yelp.ogg').to[0].to[0].to[0].pan.value > 0.5)
  // Kestrels and the army have their own sirens; armour rumbles. A kind that is not there is silent.
  at([{ kind: 'kestrel', distance: 100, closing: 0 }, { kind: 'military', distance: 60, closing: 3 }, { kind: 'block', distance: 20 }])
  assert.ok(level('sfx-siren-hilo.ogg') > 0)
  assert.ok(level('sfx-siren-military.ogg') > 0)
  assert.ok(level('sfx-armour.ogg') > 0)
  assert.equal(level('sfx-siren-yelp.ogg'), 0)
  assert.equal(level('sfx-siren-wail.ogg'), 0)
  // A recovery bakkie has no siren, only a whoop now and then.
  const whoops = () => names(started).filter((n) => n === 'sfx-whoop.ogg').length
  at([{ kind: 'recovery', distance: 50 }])
  at([{ kind: 'recovery', distance: 50 }])
  assert.equal(whoops(), 1)
  tick(12)
  at([{ kind: 'recovery', distance: 50 }])
  assert.equal(whoops(), 2)
  // Tactical blasts its air horn as it bears down on the car.
  at([{ kind: 'tactical', distance: 30, closing: 10 }])
  assert.ok(names(started).includes('sfx-airhorn.ogg'))
  // Paused, or with no units listed, every siren falls silent.
  at([{ kind: 'kestrel', distance: 50 }], { on: false })
  assert.equal(level('sfx-siren-hilo.ogg'), 0)
  at([{ kind: 'military', distance: 50 }])
  s.frame({ on: true, heat: 3, speed: 20, dt: 0.016 })
  assert.equal(level('sfx-siren-military.ogg'), 0)
  s.dispose()
  assert.ok(started.filter((x) => x.loop).every((x) => x.stopped))
})

test('stars past five, the army at eight, and the protest crowds', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const { s, started, tick } = await stage({ manifest: spoken, scanner: true })
  const voices = () => started.filter((x) => x.buffer.name.startsWith('voice-')).map((x) => manifest.lines.find((l) => l.file === x.buffer.name))
  const said = async (cue) => { await new Promise((r) => setImmediate(r)); return voices().some((l) => l.cues.includes(cue)) }
  s.frame({ on: true, heat: 4, speed: 20, dt: 0.016 })
  tick(60)
  s.event('star', { level: 4 })
  assert.ok(await said('kss-star-4'), 'control calls the fourth star')
  // Seven and eight have events of their own.
  tick(60)
  s.event('closure')
  assert.ok(names(started).includes('sfx-riser.ogg'))
  assert.ok(await said('police-radio-closure'))
  tick(60)
  s.event('military')
  assert.ok(names(started).includes('sfx-sting-military.ogg'))
  assert.ok(await said('military-radio'))
  // The bed at eight stars: drums, and the army's helicopter instead of the KSS one.
  const level = (file) => started.find((x) => x.loop && x.buffer.name === file)?.to[0].gain.value ?? 0
  s.frame({ on: true, heat: 8, speed: 30, air: true, dt: 0.016 })
  assert.ok(level('sfx-military-drums.ogg') > 0)
  assert.ok(level('sfx-military-rotor.ogg') > 0)
  assert.equal(level('sfx-heli.ogg'), 0)
  // Close to a soldier, the loudhailer is the army's.
  tick(60)
  for (let i = 0; i < 300; i++) s.frame({ on: true, heat: 8, speed: 30, near: true, distance: 30, units: [{ kind: 'military', distance: 30 }], dt: 0.1 })
  assert.ok(await said('military-stop'))
  // A protest crowd chants louder as the car comes close, shouts at it, and screams when someone goes down.
  s.frame({ on: true, heat: 0, speed: 10, crowd: 40, dt: 0.016 })
  assert.ok(level('sfx-crowd-chant.ogg') > 0)
  s.frame({ on: true, heat: 0, speed: 10, crowd: 400, dt: 0.016 })
  assert.equal(level('sfx-crowd-chant.ogg'), 0)
  tick(60)
  s.event('protest-hit', { distance: 20 })
  assert.ok(names(started).includes('sfx-crowd-scream.ogg'))
  assert.ok(await said('protest-hit'))
  const before = started.length
  tick(60)
  s.event('protest-yell', { distance: 400 })
  assert.equal(started.length, before, 'too far away to hear')
  s.dispose()
})

test('Sbu answers the chase in his own voice once nobody else is talking', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const { s, started, tick } = await stage({ manifest: spoken, scanner: true })
  const sbu = () => started.filter((x) => x.buffer.name.startsWith('voice-sbu-'))
  s.frame({ on: true, heat: 3, speed: 20, dt: 0.016 })
  tick(60)
  s.event('spiked')
  await new Promise((r) => setImmediate(r))
  assert.ok(names(started).includes('sfx-tyre-burst.ogg'))
  // The radio is still talking: Sbu waits.
  tick(0.5)
  s.frame({ on: true, heat: 3, speed: 20, dt: 0.016 })
  await new Promise((r) => setImmediate(r))
  assert.equal(sbu().length, 0)
  tick(2)
  s.frame({ on: true, heat: 3, speed: 20, dt: 0.016 })
  await new Promise((r) => setImmediate(r))
  assert.equal(sbu().length, 1)
  const line = manifest.lines.find((l) => l.file === sbu()[0].buffer.name)
  assert.ok(line.cues.includes('player-spiked') && line.speaker === 'Sbu')
  // His voice goes straight to the voice bus: no radio filter, no loudhailer.
  assert.equal(sbu()[0].to[0].kind, 'gain')
  s.dispose()
})

test('a freeway race calls the place: a win, a podium, and the back of the field', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const cues = (file) => manifest.lines.find((l) => l.file === file)?.cues ?? []
  const heard = async (detail, name) => {
    const { s, started, tick } = await stage({ manifest: spoken })
    tick(60)
    s.event(name, detail)
    await new Promise((r) => setImmediate(r))
    const voices = started.map((x) => x.buffer.name).filter((n) => n.startsWith('voice-'))
    s.dispose()
    assert.equal(voices.length, 1, JSON.stringify(detail))
    return cues(voices[0])
  }
  assert.ok((await heard({ place: 1 }, 'race-won')).includes('race-won'))
  assert.ok((await heard({ place: 2 }, 'race-lost')).includes('race-second'))
  assert.ok((await heard({ place: 3 }, 'race-lost')).includes('race-third'))
  for (const place of [4, 5, 6]) assert.ok((await heard({ place }, 'race-lost')).includes('race-back'), String(place))
  // An arcade sprint sends no place: second of two is the plain race-lost line.
  assert.ok((await heard({}, 'race-lost')).includes('race-lost'))
  // Nobody tells sixth place it came second.
  for (const l of manifest.lines.filter((x) => x.cues.includes('race-back'))) assert.ok(!/second|tweede/i.test(l.text), l.id)
})

test('the sound stage carries the saga epilogue and the two seasons line (chapter lines: tests/saga.test.mjs)', () => {
  assert.equal(pickLine(manifest.lines, 'story-epilogue', 'clean').text, "That first forty rand? Best money I ever spent.")
  assert.ok(pickLine(manifest.lines, 'season-epilogue', 'clean'))
})

test('street life: who is at the window decides the line, glass decides the smash-and-grab, and a convoy has its own siren', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const cues = (file) => manifest.lines.find((l) => l.file === file)?.cues ?? []
  const heard = async (name, detail = {}, wait = 0) => {
    const { s, started, tick } = await stage({ manifest: spoken })
    tick(60)
    s.event(name, detail)
    // Sbu's own lines wait for a gap, then come on the next frame.
    if (wait) { tick(wait); s.frame({ on: true, dt: 0.016 }) }
    await new Promise((r) => setImmediate(r))
    const out = started.map((x) => x.buffer.name)
    s.dispose()
    return { voices: out.filter((n) => n.startsWith('voice-')).flatMap(cues), sfx: out.filter((n) => n.startsWith('sfx-')) }
  }
  for (const kind of ['asker', 'washer', 'vendor']) assert.ok((await heard('robot-ask', { kind })).voices.includes('robot-ask-' + kind), kind)
  assert.ok((await heard('robot-ask', { kind: 'nonsense' })).voices.includes('robot-ask-asker'))
  const held = await heard('robot-grab', { held: true }, 1)
  assert.ok(held.voices.includes('grab-held') && !held.sfx.includes('sfx-glass.ogg'), JSON.stringify(held))
  const lost = await heard('robot-grab', { held: false }, 1)
  assert.ok(lost.voices.includes('grab-lost') && lost.sfx.includes('sfx-glass.ogg'), JSON.stringify(lost))
  assert.ok((await heard('bribe-sting')).voices.includes('bribe-sting'))
  assert.ok((await heard('trap-stopped')).voices.includes('trap-stopped'))
  assert.ok(SIRENS.vip && SIRENS.vip.far && SIRENS.vip.near && SIRENS.vip.horn)
  // The people at the robots are everyday people: no line about them or from them is rated strong.
  for (const l of manifest.lines.filter((x) => x.cues.some((c) => c.startsWith('robot-')))) assert.notEqual(l.rating, 'strong', l.id)
})

test('the convoy escort and a speed-trap officer are heard on their loudhailers with no KSS unit about', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const cues = (file) => manifest.lines.find((l) => l.file === file)?.cues ?? []
  const heard = async (name) => {
    const { s, started, tick } = await stage({ manifest: spoken })
    tick(60)
    // No units near: stage.frame says so.
    s.frame({ on: true, near: false, distance: Infinity, dt: 0.016 })
    s.event(name)
    await new Promise((r) => setImmediate(r))
    const out = started.map((x) => x.buffer.name).filter((n) => n.startsWith('voice-')).flatMap(cues)
    s.dispose()
    return out
  }
  for (const [name, cue] of [['vip-coming', 'vip-hailer'], ['vip-obstructed', 'vip-obstructed'], ['vip-shoved', 'vip-shove'], ['trap-flagged', 'trap-flagged'], ['trap-evaded', 'police-stop']])
    assert.ok((await heard(name)).includes(cue), name)
  // A KSS loudhailer still waits for a unit to be near.
  assert.equal((await heard('chase-start')).length, 0)
})

test('a campaign drive in the open world opens and closes with its chapter lines', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const said = (started) => started.map((x) => x.buffer.name).filter((n) => n.startsWith('voice-')).flatMap((n) => manifest.lines.find((l) => l.file === n)?.cues ?? [])
  const run = async (mission, won) => {
    const { s, started, tick } = await stage({ manifest: spoken })
    tick(60)
    s.event('job-start', { id: undefined, mission })
    await new Promise((r) => setImmediate(r))
    assert.ok(s.busy > 0, 'the intro is being said')
    tick(60)
    s.event(won ? 'job-won' : 'job-lost')
    await new Promise((r) => setImmediate(r))
    const out = said(started)
    s.dispose()
    return out
  }
  // Every open-world drive and every variant of one, Act I to Act III.
  for (const [mission, chapter] of [['rank-run', 'rank'], ['lose-tail', 'tail'], ['repo', 'repo'], ['closure', 'closure'], ['ndlovu', 'ndlovu'],
    ['blackout', 'blackout'], ['witness-kss', 'witness'], ['witness-street', 'witness'], ['ashes', 'ashes'], ['ashes-hot', 'ashes'],
    ['tow', 'tow'], ['tow-hard', 'tow'], ['convoy', 'convoy'], ['convoy-hot', 'convoy']]) {
    assert.equal(chapterOf(mission), chapter, mission)
    assert.deepEqual((await run(mission, true)).filter((c) => c.startsWith('story-')), ['story-intro-' + chapter, 'story-won-' + chapter], mission)
    assert.ok((await run(mission, false)).includes('story-lost-' + chapter), mission)
  }
  // A board job is not a chapter, even with an id that is also a mission's: no story line, and the taxi keeps its own.
  const { s, started, tick } = await stage({ manifest: spoken })
  tick(60)
  s.event('job-start', { id: 'repo' })
  tick(60)
  s.event('job-won')
  tick(60)
  s.event('job-start', { id: 'taxi' })
  await new Promise((r) => setImmediate(r))
  assert.deepEqual(said(started), ['taxi-ride'])
  s.dispose()
})

test('people on the pavement groan when a unit pulls up beside a crawling car', async () => {
  const cues = (file) => manifest.lines.find((l) => l.file === file)?.cues ?? []
  const { s, started, tick } = await stage()
  tick(60)
  // frame() takes at most 0.1 s a call: a minute of standing still.
  for (let i = 0; i < 600; i++) { tick(0.1); s.frame({ on: true, people: 6, speed: 1, near: true, distance: 25, dt: 0.1 }) }
  await new Promise((r) => setImmediate(r))
  const said = started.map((x) => x.buffer.name).filter((n) => n.startsWith('voice-')).flatMap(cues)
  assert.ok(said.includes('ped-police'), said.join(' '))
  assert.ok(!said.includes('ped-greet'))
  s.dispose()
})

test('the car scrapes while it rubs, hisses while it leaks, and parts make their own noise', async () => {
  const { s, started, tick } = await stage()
  tick(60)
  s.frame({ on: true, speed: 20, scrape: 1, leak: 1, dt: 0.016 })
  await new Promise((r) => setImmediate(r))
  const names = () => started.map((x) => x.buffer.name)
  assert.ok(names().includes('sfx-scrape.ogg') && names().includes('sfx-hiss.ogg'), names().join(' '))
  for (const [part, sound] of [['window-left', 'sfx-glass.ogg'], ['wheel-fr', 'sfx-tyre-burst.ogg'], ['engine', 'sfx-crash-heavy.ogg']]) {
    tick(5)
    s.event('part-broken', { part })
    await new Promise((r) => setImmediate(r))
    assert.ok(names().includes(sound), part)
  }
  tick(5)
  s.event('close-pass', { side: 'right', streak: 1 })
  await new Promise((r) => setImmediate(r))
  assert.ok(names().includes('sfx-whoosh.ogg'))
  s.dispose()
})

test('the hustle meter: a chime as the multiplier climbs, the till when it banks, the trombone when it is wrecked', async () => {
  const { s, started, tick } = await stage()
  const names = () => started.map((x) => x.buffer.name)
  for (const [event, sound] of [['hustle-mult', 'sfx-combo-up.ogg'], ['hustle-bank', 'sfx-kaching.ogg'], ['hustle-wreck', 'sfx-trombone.ogg']]) {
    tick(10)
    s.event(event)
    await new Promise((r) => setImmediate(r))
    assert.ok(names().includes(sound), event + ': ' + names().join(' '))
  }
  // The trombone does not repeat on every crash of a bad minute.
  const before = names().filter((n) => n === 'sfx-trombone.ogg').length
  tick(1)
  s.event('hustle-wreck')
  await new Promise((r) => setImmediate(r))
  assert.equal(names().filter((n) => n === 'sfx-trombone.ogg').length, before)
  s.dispose()
})

test('arcade features: slow motion bends in and out, takedowns boom, boards splinter, zones rise and pay', async () => {
  const { s, started, tick } = await stage()
  const names = () => started.map((x) => x.buffer.name)
  for (const [event, sound] of [['slowmo-on', 'sfx-slowmo-in.ogg'], ['slowmo-off', 'sfx-slowmo-out.ogg'], ['takedown', 'sfx-takedown.ogg'], ['bounty', 'sfx-kaching.ogg'], ['board', 'sfx-board.ogg'], ['zone-start', 'sfx-riser.ogg'], ['zone-done', 'sfx-cash.ogg']]) {
    tick(10)
    s.event(event)
    await new Promise((r) => setImmediate(r))
    assert.ok(names().includes(sound), event + ': ' + names().join(' '))
  }
  s.dispose()
})

test('a line by id below a scene waits its turn, and the rating still holds', async () => {
  const { s, tick } = await stage()
  const gps = manifest.lines.find((l) => l.id.startsWith('gps-') && l.audio && l.rating !== 'strong')
  const court = manifest.lines.find((l) => l.id === 'court-hearing-2')
  assert.ok(gps && court)
  assert.equal(s.scene('court-hearing-2'), court.seconds)
  assert.equal(s.scene(gps.id, { rank: 1 }), undefined, 'Mavis does not cut a scene line short')
  tick(court.seconds + 0.1)
  assert.equal(s.scene(gps.id, { rank: 1 }), gps.seconds, 'she speaks once it is done')
  assert.equal(s.scene('court-hearing-2'), court.seconds, 'a scene line still comes in over her')
  const strong = manifest.lines.find((l) => l.rating === 'strong' && l.audio && !manifest.lines.some((m) => m.id === l.id + '-clean'))
  tick(30)
  s.rating = 'clean'
  assert.equal(s.scene(strong.id), undefined, 'a strong line by id is not played at clean')
  s.rating = 'strong'
  assert.equal(s.scene(strong.id), strong.seconds)
})

test('cut scenes: scene(id) plays that clip and returns its length; scene(null) stops it', async () => {
  const { s, started } = await stage()
  const line = manifest.lines.find((l) => l.id === 'court-hearing-2')
  assert.ok(line?.audio && line.seconds > 1, 'the court scene lines are recorded, with their lengths')
  assert.equal(s.scene('court-hearing-2'), line.seconds)
  await new Promise((r) => setTimeout(r, 0))
  assert.deepEqual(names(started), ['voice-court-hearing-2.ogg'])
  const playing = started[0]
  assert.equal(s.scene(null), undefined)
  assert.equal(playing.stopped, true)
  assert.equal(s.scene('no-such-line'), undefined)
  // Every spoken line of every cut scene has its clip.
  const { scenes, sceneOf } = await import('../public/saga.js')
  for (const id of Object.keys(scenes)) for (const l of sceneOf(id).lines) if (l[0]) assert.ok(manifest.lines.find((m) => m.id === l[2].id)?.audio, l[2].id)
})

test('hush: the pause menu silences the stage and the held line goes on where it stopped', async () => {
  const spoken = { ...manifest, lines: manifest.lines.map((l) => ({ ...l, audio: true })) }
  const { s, ctx, started, nodes, tick } = await stage({ manifest: spoken, scanner: true })
  const master = nodes.find((n) => n.kind === 'gain' && n.to[0] === ctx.destination)
  // Record where each clip was started from.
  const make = ctx.createBufferSource
  ctx.createBufferSource = () => { const n = make(); const go = n.start; n.start = function (when, offset = 0) { this.offset = offset; go.call(this) }; return n }
  s.frame({ on: true, dt: 0.016 })
  assert.equal(master.gain.value, 1)
  const line = s.speak('police-busted', { rank: 3 })
  await new Promise((r) => setImmediate(r))
  const clip = started.find((x) => x.buffer.name === line.file)
  assert.ok(clip)
  ctx.currentTime = 0.6
  s.hush(true)
  assert.equal(s.hushed, true)
  assert.equal(master.gain.value, 0, 'muted at once')
  assert.ok(clip.stopped, 'the line stops')
  assert.ok(Math.abs(s.busy - 0.9) < 1e-9, 'busy counts what is left of the held line')
  // Nothing new while paused: no lines, no events, no frames.
  const before = started.length
  assert.equal(s.speak('police-busted', { rank: 9 }), null)
  s.event('crash', { strength: 12 })
  s.frame({ on: true, heat: 5, dt: 0.016 })
  assert.equal(s.scene('fare-intro-1'), undefined)
  await new Promise((r) => setImmediate(r))
  assert.equal(started.length, before)
  assert.equal(master.gain.value, 0)
  s.hush(true) // twice is once
  tick(120)
  s.hush(false)
  assert.equal(s.hushed, false)
  assert.equal(master.gain.value, 1)
  const again = started.at(-1)
  assert.equal(again.buffer, clip.buffer, 'the same clip again')
  assert.ok(Math.abs(again.offset - 0.6) < 1e-9, 'from where it stopped')
  assert.ok(Math.abs(s.busy - 1.2) < 1e-9, 'the rest of the line, then a breath')
  // A line that had all but finished is not said again.
  ctx.currentTime = 10
  s.hush(true)
  s.hush(false)
  assert.equal(started.at(-1), again)
  // scene(null) while hushed drops the held line.
  s.speak('police-radio-lost', { via: 'radio', rank: 9 })
  await new Promise((r) => setImmediate(r))
  ctx.currentTime = 10.2
  s.hush(true)
  assert.ok(s.busy > 0)
  s.scene(null)
  assert.equal(s.busy, 0)
  const count = started.length
  s.hush(false)
  assert.equal(started.length, count)
  s.dispose()
})

test('close-pass, thread, and hustle-mult scale playback pitch with streak/multiplier and stereo-pan near misses', async () => {
  const { s, started, tick } = await stage()
  tick(10)
  s.event('close-pass', { side: 'left', streak: 1 })
  const leftPass = started.at(-1)
  assert.equal(leftPass.buffer.name, 'sfx-whoosh.ogg')
  assert.ok(leftPass.to[0].to[0].pan.value < -0.5, 'left near-miss pans left')
  const rate1 = leftPass.playbackRate.value

  tick(1)
  s.event('close-pass', { side: 'right', streak: 5 })
  const rightPass = started.at(-1)
  assert.ok(rightPass.to[0].to[0].pan.value > 0.5, 'right near-miss pans right')
  assert.ok(rightPass.playbackRate.value > rate1 + 0.18, 'higher close-pass streak raises pitch')

  tick(1)
  s.event('thread', { streak: 4 })
  const thr = started.at(-1)
  assert.equal(thr.buffer.name, 'sfx-whoosh.ogg')
  assert.ok(thr.playbackRate.value > rate1 + 0.18)

  tick(1)
  s.event('hustle-mult', { mult: 2 })
  const m2 = started.at(-1)
  tick(1)
  s.event('hustle-mult', { mult: 7 })
  const m7 = started.at(-1)
  assert.equal(m7.buffer.name, 'sfx-combo-up.ogg')
  assert.ok(m7.playbackRate.value > m2.playbackRate.value + 0.2, 'higher combo multiplier raises chime pitch')
  s.dispose()
})
