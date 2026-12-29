// Kasi Spinning Ring & Car-Showoff Crowd Hype — world glue (features.js).
// Reacts to tight donuts / h.spinning, rev-pops, and offline car dances; gathers a safe 6-14 walker
// spectator ring, plays procedural Web Audio crowd cheers/whistles, awards rolling tips, and escalates
// KSS noise heat past Tier 3.
import { SPIN_PITCHES, createSpinShow, nearestPitch, ringSpots } from './spinshow.js'

const { abs, floor, hypot, max, min, PI } = Math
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
        const finalCash = Math.round(n.cash * mult)
        const meetLabel = coop?.count > 0 ? ` · Co-op Spin Meet ×${coop.count + 1}` : ''
        h.pay?.(finalCash, `Spin showoff · ${n.title}${meetLabel}`, 'stunts')
        h.deeds?.add('spin-showoff')
        h.deeds?.top('spin-best', n.hype)
        h.showCallout?.(
          coop?.count > 0 ? `SPIN MEET ×${coop.count + 1} BANKED!` : 'CROWD TIPS BANKED',
          `${n.title} · +${money(finalCash)}`,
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
    get active() { return show.state.active },
    get state() { return show.state },
    frame(dt) {
      const news = show.frame(dt, ctxNow(dt))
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
      if (name === 'knocked' && show.state.active) {
        handle(show.hitSpectator())
        return
      }
      if (name === 'revpop' || name === 'car-dance' || name === 'hoot') {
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
    landed() { show.reset(); ring = []; ringKey = ''; ringSize = 0 },
    dispose() { show.reset(); ring = []; ringKey = ''; ringSize = 0 },
  }
}
