// Kasi Spinning Ring & Car-Showoff Crowd Hype — world glue (features.js).
// Reacts to tight donuts / h.spinning, rev-pops, and offline car dances; gathers a safe 6-14 walker
// spectator ring, plays procedural Web Audio crowd cheers/whistles, awards rolling tips, and escalates
// KSS noise heat past Tier 3.
import {
  SPIN_PITCHES, createSpinShow, createSpinOff, nearestPitch, ringSpots,
  pitchRecords, recordPitchScore, isSpinKingAll, SPINOFF_TURN,
} from './spinshow.js'

const { abs, floor, hypot, max, min, round, PI } = Math
const ACT = { film: 4, dance: 5, point: 6 }
const PITCH_COLOUR = '#ff6b9d'
const FIGURES = ['youth', 'baddie', 'locs', 'man', 'curvy', 'hoodie', 'strong', 'braids', 'woman', 'heavy']

function playCrowdFx(audio, soundOn, kind = 'cheer') {
  if (!audio || !soundOn) return
  try {
    const t = audio.currentTime
    const out = audio.createGain()
    out.connect(audio.destination)
    if (kind === 'vuvuzela') {
      out.gain.setValueAtTime(0.001, t)
      out.gain.linearRampToValueAtTime(0.045, t + 0.04)
      out.gain.exponentialRampToValueAtTime(0.0008, t + 0.52)
      for (const f of [233, 466, 699]) {
        const o = audio.createOscillator()
        o.type = 'sawtooth'
        o.frequency.setValueAtTime(f, t)
        o.frequency.linearRampToValueAtTime(f * 1.02, t + 0.45)
        o.connect(out)
        o.start(t)
        o.stop(t + 0.54)
      }
      return
    }
    // Filtered noise burst for a short crowd cheer swell + bright whistle chirp.
    const len = Math.ceil((audio.sampleRate || 44100) * 0.45)
    const buf = audio.createBuffer(1, len, audio.sampleRate || 44100)
    const ch = buf.getChannelData(0)
    let s = 1337
    for (let i = 0; i < len; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0
      const env = Math.sin(PI * (i / len))
      ch[i] = ((s / 2147483648) - 1) * env * 0.35
    }
    const src = audio.createBufferSource()
    src.buffer = buf
    const bp = audio.createBiquadFilter()
    bp.type = 'bandpass'
    bp.frequency.value = kind === 'tier' ? 1150 : 920
    bp.Q.value = 1.4
    out.gain.setValueAtTime(kind === 'tier' ? 0.11 : 0.075, t)
    src.connect(bp).connect(out)
    src.start(t)
  } catch {}
}

export function createSpinShowLife(h) {
  if (h.mission) return null
  const { car, city, money, say } = h
  const rating = () => { try { return localStorage.getItem('kassie-voice-rating') || 'strong' } catch { return 'strong' } }
  const show = createSpinShow({ random: h.random, rating })

  // Project the 6 Gauteng Spin Pitches into world coordinates.
  const pitches = h.proj?.world
    ? SPIN_PITCHES.map((p) => { const [x, z] = h.proj.world(...p.at); return { ...p, x, z } })
    : []

  let ring = []
  let ringKey = ''
  let ringSize = 0
  let serial = 0
  let prevH = car.h ?? 0
  let revHeld = 0
  let lastCoopCount = 0
  let spinoff = null // active Head-to-Head AI Spin-Off instance

  function applyRearTyreWear(n) {
    h.onTyreWear?.({ delta: n.delta, total: n.total, wheels: [2, 3], hot: n.hot, critical: n.critical })
    const wheels = h.wear?.parts?.wheels
    if (Array.isArray(wheels) && wheels.length >= 4) {
      const add = n.delta * 0.28
      wheels[2] = min(0.95, (wheels[2] ?? 0) + add)
      wheels[3] = min(0.95, (wheels[3] ?? 0) + add)
    }
    if (n.critical) say('Rear tyres shredded from spinning! Visit a workshop soon', 4, { level: 'alarm', key: 'spin-tyres' })
    else if (n.hot) say('Rear rubber cooking hot — watch your tyre tread!', 3.2, { key: 'spin-tyres' })
  }

  function startSpinOff(pitchId = null, { stake = 1500, turnSec = SPINOFF_TURN, rounds = 1 } = {}) {
    if (spinoff || h.online?.active || h.job || h.mission) return null
    const target = pitchId
      ? pitches.find((p) => p.id === pitchId) ?? SPIN_PITCHES.find((p) => p.id === pitchId)
      : nearestPitch(pitches, car.x, car.z, 60) ?? SPIN_PITCHES[0]
    if (!target) return null
    if (stake > 0 && h.charge && !h.charge(stake, `Spin-Off stake · ${target.name}`, 'stakes')) {
      say(`Need ${money(stake)} for the Spin-Off stake`, 3)
      return null
    }
    show.reset()
    spinoff = createSpinOff({ pitch: target, rival: target.king, stake, turnSec, rounds, random: h.random })
    buildRing({ x: car.x, z: car.z }, 12)
    playCrowdFx(h.audio, h.sound?.(), 'vuvuzela')
    h.showCallout?.(`SPIN-OFF vs ${target.king.name.toUpperCase()}`, `${target.name} · ${money(stake)} each · ${turnSec}s turns`, 'gold', 3)
    say(`Head-to-Head Spin-Off! Alternating ${turnSec}s turns judged on Angle, Smoke & Variety.`, 4.5, { key: 'spinoff' })
    return spinoff
  }

  function handleSpinOff(news) {
    for (const n of news) {
      if (n.type === 'turn-start') {
        if (n.who === 'player') {
          h.showCallout?.('YOUR TURN TO SPIN!', `${n.left}s — Angle · Smoke · Variety`, 'mint', 2.4)
        } else {
          h.showCallout?.(`${spinoff?.state.rival.name.toUpperCase()}’S TURN`, `Watch the judges score their ${n.left}s run`, 'gold', 2.4)
        }
      } else if (n.type === 'turn-end') {
        const who = n.who === 'player' ? 'Your' : spinoff?.state.rival.name + '’s'
        say(`${who} turn scored ${n.score} pts (Angle ${n.breakdown.angle} · Smoke ${n.breakdown.smoke} · Variety ${n.breakdown.variety})`, 3.5, { key: 'spinoff' })
      } else if (n.type === 'spinoff-done') {
        ring = []; ringKey = ''; ringSize = 0
        spinoff = null
        h.goal?.(null)
        if (n.cash > 0) h.pay?.(n.cash, `Spin-Off · ${n.pitch.name}`, 'stunts')
        if (n.won) {
          h.deeds?.add?.('spinoff-won', 1)
          const rec = recordPitchScore(h.deeds, n.pitch.id, n.playerScore)
          playCrowdFx(h.audio, h.sound?.(), 'vuvuzela')
          h.showCallout?.(
            rec.newlyCrowned ? `NEW SPIN KING · ${n.pitch.suburb.toUpperCase()}!` : 'SPIN-OFF WON!',
            `${n.playerScore} vs ${n.rivalScore} · +${money(n.cash)}`,
            'gold',
            3.6,
          )
        } else if (n.tie) {
          h.showCallout?.('SPIN-OFF DRAW', `${n.playerScore} all · stake returned`, 'mint', 2.8)
        } else {
          h.showCallout?.(n.reason === 'spectator-dq' ? 'SPIN-OFF DISQUALIFIED!' : 'SPIN-OFF LOST', `${n.playerScore} vs ${n.rivalScore}`, 'fire', 3.0)
        }
      }
    }
  }

  function buildRing(anchor, count) {
    if (!anchor || count <= 0) { ring = []; ringKey = ''; ringSize = 0; return }
    const candidates = ringSpots(anchor, count + 4, { seed: (serial + 1) * 0.31 })
    const cast = []
    for (const c of candidates) {
      if (cast.length >= count) break
      if (city?.inBuilding?.(c.x, c.z) || city?.inWater?.(c.x, c.z)) continue
      cast.push({
        role: 'fan' + cast.length,
        x: c.x, z: c.z, h: c.h,
        act: ACT[c.act] ?? ACT.film,
        figure: FIGURES[(cast.length + serial) % FIGURES.length],
      })
    }
    if (cast.length < 3) return
    ringSize = cast.length
    ringKey = 'spinring' + ++serial
    ring = [{ key: ringKey, kind: 'cast', n: cast.length, x: anchor.x, z: anchor.z, cast }]
  }

  function shoutFromRing(text) {
    if (!text || !h.streetTalk || !h.walkers?.people?.length) return
    const fans = h.walkers.people.filter((p) => p.pin === ringKey && p.state === 'up' && !p.gone)
    if (!fans.length) return
    const p = fans[floor(h.random() * fans.length) % fans.length]
    h.streetTalk.say(p, text, '', '', 2.6, false)
  }

  function handle(news) {
    for (const n of news) {
      if (n.type === 'start') {
        buildRing(n.anchor, 6)
        if (n.pitch) say(`${n.pitch.name} · Crowd gathering! Keep spinning`, 3, { key: 'spinshow' })
      } else if (n.type === 'tier') {
        buildRing(show.state.anchor, n.crowd)
        playCrowdFx(h.audio, h.sound?.(), n.tier >= 3 ? 'vuvuzela' : 'tier')
        h.showCallout?.(`SPIN CROWD · ${n.title.toUpperCase()}`, `${n.crowd} watching · +${money(n.cash)} tips`, n.tier >= 3 ? 'fire' : 'gold', 2.2)
      } else if (n.type === 'donut') {
        if (n.flick) say('SWITCHBACK SPIN! Crowd goes wild', 2.2, { key: 'spinshow' })
        else if (n.spins >= 2) say(`GUSHESHE SPIN ×${n.spins}`, 2, { key: 'spinshow' })
      } else if (n.type === 'callout-start') {
        shoutFromRing(n.label)
        playCrowdFx(h.audio, h.sound?.(), 'tier')
        h.showCallout?.(`CROWD CALL-OUT · ${n.label}`, `${n.left}s · +${money(n.cash)} & ×${n.mult} tips`, 'gold', 2.4)
      } else if (n.type === 'callout-done') {
        playCrowdFx(h.audio, h.sound?.(), 'vuvuzela')
        h.showCallout?.(`CALL-OUT NAILED! ${n.label}`, `+${money(n.cash)} · tips ×${n.mult}`, 'mint', 2.6)
      } else if (n.type === 'callout-fail') {
        say(`Crowd call-out missed: ${n.label}`, 2.5, { key: 'spinshow' })
      } else if (n.type === 'tyre-wear') {
        applyRearTyreWear(n)
      } else if (n.type === 'cheer') {
        shoutFromRing(n.line)
        if (n.flash) h.cue?.('photo')
        playCrowdFx(h.audio, h.sound?.(), 'cheer')
      } else if (n.type === 'noise-warn') {
        shoutFromRing(n.line)
        say('Too loud! KSS noise complaint incoming — dip or face the heat', 4, { key: 'spin-noise' })
      } else if (n.type === 'noise-alert') {
        if ((h.chase?.heat ?? 0) < 2) h.raiseChase?.(1, 2)
        say('KSS called for street spinning! Dip out with your tips', 4, { level: 'alarm', key: 'spin-noise' })
      } else if (n.type === 'bank') {
        ring = []; ringKey = ''; ringSize = 0
        const coop = h.online?.active ? h.features?.get?.('mpsocial')?.spinBonus?.(car.x, car.z) : null
        const mult = coop?.count > 0 ? coop.mult : 1
        let finalCash = round(n.cash * mult)
        const cupBonus = h.features?.get?.('races')?.cups?.perk?.('spin-cup') ? 1.2 : 1
        finalCash = round(finalCash * cupBonus)
        const meetLabel = coop?.count > 0 ? ` · Co-op Spin Meet ×${coop.count + 1}` : ''
        let crownNote = ''
        if (n.pitch?.id) {
          const rec = recordPitchScore(h.deeds, n.pitch.id, n.score ?? n.hype)
          if (rec.newlyCrowned) {
            finalCash += 750
            crownNote = ` · NEW SPIN KING (+${money(750)})`
            playCrowdFx(h.audio, h.sound?.(), 'vuvuzela')
          } else if (rec.isRecord) {
            crownNote = ` · Pitch record ${rec.best}`
          }
        }
        h.pay?.(finalCash, `Spin showoff · ${n.title}${meetLabel}`, 'stunts')
        h.deeds?.add('spin-showoff')
        h.deeds?.top('spin-best', n.hype)
        h.showCallout?.(
          coop?.count > 0 ? `SPIN MEET ×${coop.count + 1} BANKED!` : 'CROWD TIPS BANKED',
          `${n.title} · +${money(finalCash)}${crownNote}`,
          coop?.count > 0 ? 'gold' : 'mint',
          2.6,
        )
        lastCoopCount = 0
      } else if (n.type === 'void') {
        ring = []; ringKey = ''; ringSize = 0
        lastCoopCount = 0
        h.walkers?.scare?.(car.x, car.z, 26)
        if (n.lost > 0) say('Crowd scattered · tips void (watch the spectators!)', 3.5, { key: 'spinshow' })
      }
    }
  }

  function ctxNow(dt) {
    const pitch = nearestPitch(pitches, car.x, car.z, 46)
    const dh = Math.atan2(Math.sin((car.h ?? 0) - prevH), Math.cos((car.h ?? 0) - prevH))
    prevH = car.h ?? 0
    const yawRate = Number.isFinite(car.w) ? car.w : dt > 0 ? dh / dt : 0
    const revving = !!car.handbrake && (car.rpm ?? 0) > 0.55 && abs(car.speed ?? 0) < 2.2
    revHeld = revving ? revHeld + dt : 0
    return {
      x: car.x, z: car.z,
      speed: car.speed ?? 0,
      yawRate,
      slip: car.slip ?? 0,
      handbrake: !!car.handbrake,
      revving: revHeld > 0.35,
      spinning: h.spinning ?? null,
      vehicle: h.build?.vehicle ?? 0,
      night: h.night ?? 0,
      underglow: (h.build?.glow ?? 0) > 0 && !car.dark,
      boombox: !!h.features?.get?.('boombox')?.active,
      shine: !!h.features?.get?.('kerbservice')?.shine,
      atPitch: pitch,
      nearHotspot: !!pitch || !!h.nightOut?.marks?.some((m) => hypot(m.x - car.x, m.z - car.z) < 42),
      heat: h.chase?.heat ?? 0,
      busy: !!(h.job || h.mission || h.bust || h.wreck || h.travelling || h.racing?.()),
    }
  }

  return {
    show,
    pitches,
    startSpinOff,
    records: () => pitchRecords(h.deeds),
    get spinKingAll() { return isSpinKingAll(h.deeds) },
    get spinoff() { return spinoff ? spinoff.state : null },
    get active() { return show.state.active || Boolean(spinoff && !spinoff.state.done) },
    get state() { return show.state },
    frame(dt) {
      const ctx = ctxNow(dt)
      if (spinoff && !spinoff.state.done) {
        if (ctx.busy) { spinoff.cancel(); spinoff = null; ring = []; ringKey = ''; ringSize = 0; h.goal?.(null); return }
        const evs = spinoff.frame(dt, ctx)
        if (evs.length) handleSpinOff(evs)
        if (spinoff && !spinoff.state.done) {
          const st = spinoff.state
          h.goal?.({
            title: `SPIN-OFF · ${st.phase === 'player' ? 'YOUR TURN' : st.rival.name.toUpperCase()} (${Math.ceil(st.left)}s)`,
            sub: `You ${st.player.total} (A:${st.player.angle} S:${st.player.smoke} V:${st.player.variety}) vs ${st.rival.name} ${st.ai.total}`,
            progress: 1 - st.left / SPINOFF_TURN,
          })
        }
        return
      }
      const news = show.frame(dt, ctx)
      if (news.length) handle(news)
      if (h.online?.active && show.state.active) {
        const social = h.features?.get?.('mpsocial')
        social?.onSpinTick?.({ active: true, x: car.x, z: car.z, hype: show.state.hype, tier: show.state.tier })
        const coop = social?.spinBonus?.(car.x, car.z)
        const cnt = coop?.count ?? 0
        if (cnt > lastCoopCount) {
          lastCoopCount = cnt
          const bonusPct = Math.round((coop.mult - 1) * 100)
          playCrowdFx(h.audio, h.sound?.(), 'vuvuzela')
          h.showCallout?.(`KASI SPIN MEET ×${cnt + 1}!`, `+${bonusPct}% crowd tips together!`, 'gold', 2.4)
        } else if (cnt === 0) {
          lastCoopCount = 0
        }
      } else if (!show.state.active) {
        lastCoopCount = 0
      }
      if (!show.state.active && ring.length) { ring = []; ringKey = ''; ringSize = 0 }
    },
    heard(name) {
      if (name === 'knocked') {
        if (spinoff && !spinoff.state.done) { handleSpinOff(spinoff.hitSpectator()); return }
        if (show.state.active) { handle(show.hitSpectator()); return }
      }
      if (name === 'revpop' || name === 'car-dance' || name === 'hoot') {
        if (spinoff && !spinoff.state.done) { spinoff.poke(name); return }
        handle(show.poke(name, ctxNow(0)))
      }
    },
    people: () => ring,
    marks() {
      return pitches.filter((p) => hypot(p.x - car.x, p.z - car.z) < 900).map((p) => ({ x: p.x, z: p.z, colour: PITCH_COLOUR, r: 4 }))
    },
    find(q) {
      if (!q || q.length < 3) return null
      const match = ['spin', 'pitch', 'donut', 'gusheshe'].some((w) => w.startsWith(q))
      return pitches
        .filter((p) => match || (p.name + ' ' + p.suburb).toLowerCase().includes(q))
        .map((p) => ({ name: p.name, note: `Spin pitch · ${p.suburb}`, x: p.x, z: p.z, d: hypot(p.x - car.x, p.z - car.z) }))
        .sort((a, b) => a.d - b.d)
        .slice(0, 4)
    },
    papers() {
      if (!h.el) return []
      return [{
        tab: 'Spin pitches',
        at: 23,
        body() {
          const list = pitchRecords(h.deeds)
          const crowns = list.filter((r) => r.crowned).length
          const box = h.el('div', 'rw-ladder')
          for (const r of list) {
            const row = h.el('div', 'rw-rung' + (r.crowned ? ' beaten' : ''))
            const dot = h.el('i')
            dot.style.background = r.crowned ? '#22c55e' : PITCH_COLOUR
            row.append(
              h.el('b', '', r.crowned ? '★' : '★'.repeat(r.stars) + '☆'.repeat(3 - r.stars)),
              dot,
              h.el('strong', '', r.name),
              h.el('span', '', r.best ? `Best ${r.best} / King ${r.king.target}` : `King ${r.king.target}`),
              h.el('small', '', `${r.suburb}  ·  Spin King: ${r.king.name} (${r.king.style})`),
            )
            box.append(row)
          }
          const near = nearestPitch(pitches, car.x, car.z, 65)
          const out = [
            h.el('p', '', `Spin King Pitch Records across all ${list.length} Gauteng spin pitches (${crowns} of ${list.length} crowns held). Perform Tier 2+ shows for timed Crowd Call-Out Challenges, or challenge a pitch’s Spin King to an alternating 30s Head-to-Head Spin-Off.`),
            box,
          ]
          if (near && h.button && !spinoff) {
            out.push(h.button(`Start Spin-Off vs ${near.king.name} (${money(1500)})`, () => { h.closePanel?.(); startSpinOff(near.id) }, 'rw-main'))
          }
          return out
        },
      }]
    },
    landed() { show.reset(); spinoff?.cancel?.(); spinoff = null; ring = []; ringKey = ''; ringSize = 0; h.goal?.(null) },
    dispose() { show.reset(); spinoff?.cancel?.(); spinoff = null; ring = []; ringKey = ''; ringSize = 0; h.goal?.(null) },
  }
}
