// Two-Way Street Language — world glue (features.js).
// Connects hoot / double-hoot / brights / rev-pops to live pavement scenes (streetmoments.js),
// traffic minibus taxis (hoot-back salute!), nearby walkers, and orange-bib car guards (oddballs.js).
import { GUARD_TIP, createStreetVoice, findNearTaxi, reactToScene, revReaction } from './streetvoice.js'
import { FIGURES } from './walkers.js'

const { abs, atan2, floor, hypot, min } = Math
const ACT = { still: 0, phone: 1, talk: 2, fold: 3, film: 4, dance: 5, point: 6, shock: 7 }
const GUARD_CARD = 'car-guard-tip'
const SCENE_CARD = 'scene-react'

function playTaxiAnswer(audio, soundOn, pan = 0, gain = 0.075) {
  if (!audio || !soundOn) return
  try {
    const t = audio.currentTime
    const out = audio.createGain()
    out.gain.value = 0.001
    let dest = audio.destination
    if (typeof audio.createStereoPanner === 'function') {
      const p = audio.createStereoPanner()
      p.pan.value = pan
      p.connect(dest)
      dest = p
    }
    out.connect(dest)
    // Rhythmic twin-tap Jozi taxi horn: paarp-paarp!
    for (const [at, dur] of [[0, 0.14], [0.2, 0.2]]) {
      out.gain.setValueAtTime(0.001, t + at)
      out.gain.linearRampToValueAtTime(gain, t + at + 0.015)
      out.gain.setValueAtTime(gain, t + at + dur - 0.03)
      out.gain.exponentialRampToValueAtTime(0.001, t + at + dur)
      for (const freq of [415, 523]) {
        const o = audio.createOscillator()
        o.type = 'sawtooth'
        o.frequency.setValueAtTime(freq, t + at)
        o.connect(out)
        o.start(t + at)
        o.stop(t + at + dur + 0.02)
      }
    }
  } catch {}
}

export function createStreetVoiceLife(h) {
  if (h.mission) return null
  const { car, money, prompts, say } = h
  const voice = createStreetVoice({ random: h.random })
  let guardAsked = null, scan = 0

  const carName = () => h.FLEET?.[h.build?.vehicle]?.name ?? 'car'

  function pickIntel() {
    const far = (x, z) => hypot(x - car.x, z - car.z)
    const trap = h.traps?.state === 'set' ? h.traps.unit : null
    if (trap && far(trap.x, trap.z) < 2500) {
      return { x: trap.x, z: trap.z, label: 'KSS speed trap ahead', tip: 'Watch the main road — KSS speed trap is set up nearby. Marked on your map.' }
    }
    const drop = h.cashDrops?.active
    if (drop && far(drop.x, drop.z) < 2500) {
      return { x: drop.x, z: drop.z, label: 'Stash drop', tip: 'Word on the corner: somebody left a stash nearby. Marked on your map.' }
    }
    const sr = h.features?.get?.('streetracers')
    const racer = sr?.where ? ['0', '1', '2'].map((id) => sr.where(id)).find((p) => p && far(p.x, p.z) < 2500) : null
    if (racer) {
      return { x: racer.x, z: racer.z, label: 'Street racer cruising', tip: 'A quick car from the Street Ladder just rolled past. Marked on your map.' }
    }
    return { x: car.x + 120, z: car.z - 80, label: 'Clear block', tip: 'Block is quiet right now — no KSS camera round the corner.' }
  }

  function doTipGuard(g) {
    if (!g) return false
    const intel = pickIntel()
    const r = voice.tipGuard({ x: g.x, z: g.z, cash: h.wallet?.cash ?? 0, intelTarget: intel })
    if (!r.ok) { say(r.why, 3); return false }
    if (!h.charge?.(r.cost, 'Car guard tip', 'people')) return false
    g.say(r.line)
    h.deeds?.add('car-guard-tip')
    h.showCallout?.('CAR GUARD ON DUTY', '5m anti-hijack & smash-grab shield · intel pinned', 'mint', 2.6)
    say(`Car guard: “${intel.tip}”`, 5, { key: 'guard-intel' })
    return true
  }

  function handleScene(how) {
    const sc = h.moments?.poke?.(car, how)
    if (!sc || !voice.canPokeScene(sc.id)) return false
    const r = reactToScene(sc, how, {
      carName: carName(),
      night: h.night ?? 0,
      underglow: (h.build?.glow ?? 0) > 0 && !car.dark,
      random: h.random,
    })
    if (!r) return false
    if (r.boostFilm) sc.boost?.(r.boostFilm)
    const lead = sc.cast?.[0]
    if (lead) {
      if (ACT[r.pose] !== undefined) lead.act = ACT[r.pose]
      h.streetTalk?.say?.(lead, r.line, '', '', 3.2, false)
    }
    if (r.bonusCash) h.pay?.(r.bonusCash, sc.title + ' · street cheer', 'street')
    if (r.callout) say(r.callout + '  ·  press 3 to film!', 3.5, { key: 'scene-boost' })
    if (r.offer && prompts && !prompts.has(SCENE_CARD) && abs(car.speed ?? 0) < 4) {
      if (r.offer.kind === 'braai-wors') {
        prompts.ask({
          id: SCENE_CARD, who: r.offer.who, colour: '#ff9b3d', text: r.offer.text, seconds: 10, wait: 3,
          options: [
            {
              label: 'Grab a wors roll', note: money(r.offer.cost), side: 'heart',
              can: () => (h.wallet?.cash ?? 0) >= r.offer.cost,
              fn() {
                if (!h.charge?.(r.offer.cost, 'Pavement braai wors roll', 'food')) return 'Not enough cash.'
                car.tank = min(1, (car.tank ?? 0) + r.offer.boost)
                h.nightOut?.blood?.sober?.(0.25)
                h.deeds?.add('braai-wors')
                return 'Hot boerewors straight from the tongs! Boost topped up.'
              },
            },
            { label: 'Maybe next braai', side: 'duty', fn: () => '“More wors for my cousin then!”' },
          ],
        })
      } else if (r.offer.kind === 'drama-heckle') {
        prompts.ask({
          id: SCENE_CARD, who: r.offer.who, colour: '#ff7ab6', text: r.offer.text, seconds: 9, wait: 3,
          options: [
            { label: 'Back them up ("Leave him!")', side: 'heart', fn: () => { h.pay?.(r.offer.reward, 'Backed them up on the pavement', 'street'); return '“THANK YOU, DRIVER! Finally somebody with sense!” (+R150)' } },
            { label: 'Stir the pot ("Check the second phone!")', side: 'chaos', fn: () => { h.pay?.(r.offer.reward, 'Stirred the street drama', 'street'); return '“HAIBO! HE HAS A SECOND PHONE?!” Crowd erupts (+R150)' } },
            { label: 'Roll up the window', side: 'duty', fn: () => {} },
          ],
        })
      }
    }
    return true
  }

  function handleRevWalkers() {
    if (!voice.canRevReact() || !h.walkers?.people?.length) return
    let reacted = 0
    for (const p of h.walkers.people) {
      if (reacted >= 3) break
      if (p.state !== 'up' || p.gone || p.pin || p.crime || p.fear > 0) continue
      const fig = FIGURES[p.kind]
      if (fig === 'child') continue
      const d = hypot(p.x - car.x, p.z - car.z)
      if (d > 22) continue
      p.face = atan2(car.x - p.x, car.z - p.z)
      p.wait = 3.2
      const r = revReaction(fig, { random: h.random })
      p.act = ACT[r.pose] ?? ACT.shock
      if (reacted === 0) h.streetTalk?.say?.(p, r.line, '', r.mood, 2.8, false)
      reacted++
    }
    if (reacted > 0) h.deeds?.add('street-rev')
  }

  return {
    voice,
    guarded: (x = car.x, z = car.z) => voice.guarded(x, z),
    get shield() { return voice.shield },
    get intel() { return voice.intel },

    frame(dt) {
      voice.frame(dt)
      if ((scan += dt) < 0.35) return
      scan = 0
      if (h.job || h.bust || h.wreck || h.travelling || (h.chase?.heat ?? 0) > 0) return
      if (abs(car.speed ?? 0) > 2 || h.robots?.asking) return
      const g = h.oddballs?.nearGuard?.(car, 15)
      if (!g) { guardAsked = null; return }
      if (g.o !== guardAsked && !voice.guarded(car.x, car.z) && prompts && !prompts.has(GUARD_CARD)) {
        guardAsked = g.o
        prompts.ask({
          id: GUARD_CARD, who: 'Car guard', colour: '#ff9b3d',
          text: '“Welcome to my office, boss! R20 and I watch the car + tell you where KSS is hiding.”',
          seconds: 10, wait: 3,
          options: [
            { label: 'Tip the car guard', note: money(GUARD_TIP), side: 'heart', can: () => (h.wallet?.cash ?? 0) >= GUARD_TIP, fn: () => (doTipGuard(g) ? 'Car guarded for 5 minutes · intel pinned!' : undefined) },
            { label: 'Next time, my bra', side: 'duty', fn: () => '“Sharp, boss — drive safe!”' },
          ],
        })
      }
    },

    heard(name) {
      if (name === 'hoot') {
        const hoot = voice.noteHoot()
        handleScene('hoot')
        if (hoot.canTaxiSalute) {
          const taxi = findNearTaxi(car, h.traffic, 28)
          if (taxi) {
            voice.recordTaxiSalute()
            h.deeds?.add('taxi-salute')
            const fire = () => {
              playTaxiAnswer(h.audio, h.sound?.(), taxi.pan, max(0.03, 0.085 * (1 - taxi.d / 35)))
              say('Taxi hoots back! “Paarp-paarp! Sharp sharp!”', 2.4, { key: 'taxi-salute' })
            }
            if (h.schedule) h.schedule(fire, 240)
            else fire()
          }
        }
      } else if (name === 'brights') {
        handleScene('brights')
      } else if (name === 'revpop') {
        handleScene('revpop')
        handleRevWalkers()
      }
    },

    key(e) {
      // Press G beside a car guard (only when no robot asker is at the window!) to tip R20 instantly.
      if (e.code === 'KeyG' && !h.robots?.asking && abs(car.speed ?? 0) < 3) {
        const g = h.oddballs?.nearGuard?.(car, 16)
        if (g && !voice.guarded(car.x, car.z)) return doTipGuard(g)
      }
      return false
    },

    marks() {
      const p = voice.intel
      return p ? [{ x: p.x, z: p.z, colour: '#ffcf3a', r: 4.5, edge: true }] : null
    },

    landed() { voice.reset(); guardAsked = null },
    dispose() { voice.reset(); guardAsked = null },
  }
}
const max = Math.max
