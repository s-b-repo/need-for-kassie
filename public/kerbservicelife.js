// Live Drive-Up Kerb Service & Interactive Gauteng Bazaars — world glue (features.js).
// Pull up and hoot (2) — or accept the non-blocking 1/2/3 kerb prompt — at Kasi Car Washes, Chicken Dust /
// Magwinya / Mielies stalls, or Fordsburg/Marabastad/Laudium/Lenasia/Actonville Bazaar shops!
import * as THREE from './three.module.min.js'
import { createKerbService, menuFor, KERB_MENUS, BAZAAR_MENUS, STAMP_GOAL } from './kerbservice.js'
import { LOOKS } from './trade.js'

const { cos, floor, hypot, max, min, sin, PI } = Math
const KERB_KINDS = Object.keys(KERB_MENUS)
const BAZAAR_KINDS = Object.keys(BAZAAR_MENUS)
const CARD_ID = 'kerb-service'
const WASH_COLOUR = '#38d9ff'
const FOOD_COLOUR = '#ff9b3d'

function playKerbSfx(audio, soundOn, kind = 'spray') {
  if (!audio || !soundOn) return
  try {
    const t = audio.currentTime
    const dur = kind === 'sizzle' ? 0.55 : 0.42
    const sr = audio.sampleRate || 44100
    const len = Math.ceil(sr * dur)
    const buf = audio.createBuffer(1, len, sr)
    const ch = buf.getChannelData(0)
    let s = kind === 'sizzle' ? 9187 : 4242
    for (let i = 0; i < len; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0
      const u = i / len
      const env = Math.sin(PI * u) * (kind === 'sizzle' ? 0.5 + 0.5 * Math.sin(u * 40) : 1)
      ch[i] = ((s / 2147483648) - 1) * env * 0.3
    }
    const src = audio.createBufferSource()
    src.buffer = buf
    const filt = audio.createBiquadFilter()
    filt.type = kind === 'sizzle' ? 'highpass' : 'bandpass'
    filt.frequency.value = kind === 'sizzle' ? 2800 : 1900
    filt.Q.value = kind === 'sizzle' ? 0.8 : 1.8
    const out = audio.createGain()
    out.gain.value = kind === 'sizzle' ? 0.08 : 0.1
    src.connect(filt).connect(out).connect(audio.destination)
    src.start(t)
  } catch {}
}

export function createKerbServiceLife(h) {
  if (h.mission) return null
  const { car, money, prompts, say } = h
  const svc = createKerbService({ random: h.random, saved: h.features?.get?.('trade')?.trade?.kerb ?? null })
  let synced = !!h.features?.get?.('trade')?.trade?.kerb
  function syncFromTrade() {
    if (synced) return
    const saved = h.features?.get?.('trade')?.trade?.kerb
    if (saved) { svc.loadState(saved); synced = true }
  }
  function persistKerb() {
    synced = true
    h.features?.get?.('trade')?.trade?.setKerb?.(svc.exportState())
  }

  // Pooled translucent water/foam puffs for the live 4s car wash (zero per-frame allocations, disposed in dispose()).
  const puffs = []
  let puffGeo = null, puffMat = null
  if (h.scene) {
    puffGeo = new THREE.SphereGeometry(0.28, 7, 6)
    puffMat = new THREE.MeshBasicMaterial({ color: 0xe6f8ff, transparent: true, opacity: 0.72, depthWrite: false })
    for (let i = 0; i < 10; i++) {
      const m = new THREE.Mesh(puffGeo, puffMat)
      m.visible = false
      h.scene.add(m)
      puffs.push({ mesh: m, vx: 0, vy: 0, vz: 0, life: 0, maxLife: 0.65 })
    }
  }
  let puffIdx = 0
  function spawnSpray(colour = 0xe6f8ff) {
    if (!puffs.length) return
    puffMat.color.setHex(colour)
    for (let k = 0; k < 3; k++) {
      const p = puffs[puffIdx++ % puffs.length]
      const ang = h.random() * PI * 2
      const r = 0.8 + h.random() * 1.1
      p.mesh.position.set(car.x + sin(ang) * r, (car.y ?? 0) + 0.55 + h.random() * 0.65, car.z - cos(ang) * r)
      p.vx = sin(ang) * (0.9 + h.random() * 1.1)
      p.vy = 1.2 + h.random() * 0.9
      p.vz = -cos(ang) * (0.9 + h.random() * 1.1)
      p.life = p.maxLife
      p.mesh.scale.setScalar(0.55)
      p.mesh.visible = true
    }
  }
  function stepPuffs(dt) {
    for (const p of puffs) {
      if (p.life <= 0) continue
      p.life -= dt
      if (p.life <= 0) { p.mesh.visible = false; continue }
      p.mesh.position.x += p.vx * dt
      p.mesh.position.y += p.vy * dt
      p.mesh.position.z += p.vz * dt
      p.vy -= 2.4 * dt
      const u = 1 - p.life / p.maxLife
      p.mesh.scale.setScalar(0.55 + u * 1.2)
    }
  }

  let washCrew = []
  let crewKey = ''
  let crewSeq = 0
  function setWashCrew(on) {
    if (!on) { washCrew = []; crewKey = ''; return }
    const rx = cos(car.h ?? 0), rz = sin(car.h ?? 0)
    const lx = car.x - rx * 1.85, lz = car.z - rz * 1.85
    const rrx = car.x + rx * 1.85, rrz = car.z + rz * 1.85
    crewKey = 'washcrew' + ++crewSeq
    washCrew = [{
      key: crewKey, kind: 'cast', n: 2, x: car.x, z: car.z,
      cast: [
        { role: 'left', x: lx, z: lz, h: Math.atan2(car.x - lx, car.z - lz), act: 2, figure: 'worker', top: 0x1a8fb3, legs: 0x1c2433 },
        { role: 'right', x: rrx, z: rrz, h: Math.atan2(car.x - rrx, car.z - rrz), act: 2, figure: 'youth', top: 0x1a8fb3, legs: 0x20242c },
      ],
    }]
  }

  function shoutWash(text) {
    if (!text || !h.streetTalk || !h.walkers?.people?.length) return
    const crew = h.walkers.people.filter((p) => p.pin === crewKey && p.state === 'up')
    if (crew.length) h.streetTalk.say(crew[floor(h.random() * crew.length)], text, '', '', 2.4, false)
  }

  const isTaxi = () => (h.FLEET?.[h.build?.vehicle]?.taxi) || (h.build?.vehicle === 0)
  const setDirt = (v) => { if (h.setCarDirty) h.setCarDirty(v); else h.mesh?.userData?.dirt?.(v) }
  const getDirt = () => h.mesh?.userData?.dirt?.() ?? 0.45

  function nearbySpot() {
    if (!h.traders) return null
    const stand = h.traders.near?.(car.x, car.z, 13, KERB_KINDS)
    const shop = h.traders.nearShop?.(car.x, car.z, 15, BAZAAR_KINDS)
    if (stand && (!shop || hypot(stand.x - car.x, stand.z - car.z) <= shop.d)) {
      return { ...stand, source: 'stand' }
    }
    if (shop) return { ...shop, source: 'shop' }
    return null
  }

  function applyEffects(fx, spot) {
    if (!fx) return
    if (fx.boost > 0) car.tank = min(1, (car.tank ?? 0) + fx.boost)
    if (fx.slowmo > 0 && h.slowmo?.add) h.slowmo.add(fx.slowmo)
    if (fx.sober > 0) {
      h.nightOut?.blood?.sober?.(fx.sober)
      h.nightOut?.inv?.settle?.(max(0.2, 1 - fx.sober))
    }
    if (fx.heatCool > 0) {
      if (h.chase && h.chase.heat > 0) h.chase.heat = max(0, h.chase.heat - 0.15 * fx.heatCool)
      if (h.chase?.cool) h.chase.cool(fx.heatCool)
      if (h.docket?.cool) h.docket.cool(fx.heatCool)
    }
    if (fx.mood > 0) {
      // Lift active taxi cabin mood if driving a taxi run, and expose via taxiMoodBonus getter.
      const taxiWork = h.features?.get?.('taxi')
      if (taxiWork?.boostMood) taxiWork.boostMood(fx.mood)
    }
    if (fx.oudh > 0) {
      h.deeds?.add('bazaar-oudh')
      h.showCallout?.('OUDH CHARM', 'Cabin calm · Road rage -35% · Taxi mood +10%', 'mint', 2.6)
    }
    if (fx.bling > 0) {
      h.deeds?.add('bazaar-charm')
      h.showCallout?.('SONA BLING', 'Spin Show & Dance-Off tips +15%', 'gold', 2.4)
    }
    if (fx.garland > 0) {
      h.deeds?.add('bazaar-charm')
      h.showCallout?.('MARIGOLD GARLAND', 'Lucky dashboard charm · -12% crash damage', 'gold', 2.4)
    }
    if (fx.potShield > 0) {
      h.deeds?.add('bazaar-charm')
      h.showCallout?.('CAST-IRON BALLAST', '+40% sauce-run spill tolerance', 'mint', 2.4)
    }
    if (fx.silkTrim > 0) {
      h.deeds?.add('bazaar-charm')
      h.showCallout?.('FESTIVE SILK TRIM', 'Cabin comfort & mood lifted', 'purple', 2.4)
    }
    if (fx.disguise) h.nightOut?.inv?.start?.('disguise')
    if (fx.outfitSwap) {
      const tr = h.features?.get?.('trade')?.trade
      if (tr) { tr.look = ((tr.look ?? 0) + 1) % LOOKS.length; tr.save?.() }
    }
    if (fx.radarPing > 0) {
      h.nightOut?.inv?.start?.('lookout')
      h.showCallout?.('PATROL RADAR PING', 'Nearby KSS units marked on map', 'mint', 2.2)
    }
    if (fx.giveItem) h.nightOut?.inv?.add?.(fx.giveItem, 1, h.build?.vehicle ?? 0)
    if (spot?.source === 'shop') h.deeds?.add('bazaar-stop')
    else h.deeds?.add('kerb-food')
  }

  function offerSpot(spot) {
    if (!spot || svc.active || !prompts || prompts.has(CARD_ID)) return false
    syncFromTrade()
    const card = svc.stampCard
    const m = menuFor(spot, { taxi: isTaxi(), freeNext: card.nextFree })
    if (!m) return false
    const district = spot.source === 'shop' ? h.traders?.bazaarName?.(spot.x, spot.z) : ''
    const whoTitle = district ? `${m.title} · ${district}` : m.title
    const stampHint = card.nextFree
      ? ` [Stamp ${STAMP_GOAL}/${STAMP_GOAL} — FREE WASH/MEAL!]`
      : ` [Stamps ${card.stamps}/${STAMP_GOAL}]`
    const options = m.options.slice(0, 2).map((o) => ({
      label: o.label,
      note: o.free ? 'FREE (Stamp 5!)' : money(o.cost),
      side: o.kind === 'wash' ? 'heart' : 'hustle',
      can: () => (h.wallet?.cash ?? 0) >= o.cost,
      fn() {
        const res = svc.order(spot, o.id, { taxi: isTaxi(), cash: h.wallet?.cash ?? 0 })
        if (!res.ok) return res.why
        if (res.cost > 0 && !h.charge?.(res.cost, res.label, res.kind === 'wash' ? 'parts' : 'food')) return 'Not enough cash.'
        if (res.free) h.deeds?.add('kerb-stamp')
        persistKerb()
        if (res.kind === 'wash') {
          const w = svc.startWash({ x: car.x, z: car.z, dirt: getDirt(), shineFor: res.shine })
          if (w.ok) {
            setWashCrew(true)
            spawnSpray(0xe6f8ff)
            playKerbSfx(h.audio, h.sound?.(), 'spray')
            h.cue?.('pitstop-wash')
            h.deeds?.add('kerb-wash')
            return `${res.regularLine ? res.regularLine + ' ' : ''}Washing live — hold still 4s! “${w.line}”`
          }
          return w.why
        }
        applyEffects(res.effects, spot)
        spawnSpray(0xfff1cc)
        playKerbSfx(h.audio, h.sound?.(), 'sizzle')
        h.cue?.('pitstop-kota')
        return res.line
      },
    }))
    options.push({ label: 'Just passing', side: 'duty', fn: () => {} })
    return prompts.ask({
      id: CARD_ID,
      who: whoTitle,
      colour: m.colour,
      text: m.greeting + stampHint,
      seconds: 12,
      wait: 4,
      options,
    })
  }

  let scan = 0, still = 0, lastAuto = ''
  function isCalm() {
    return !h.job && !h.mission && !h.bust && !h.wreck && !h.travelling && !h.racing?.() && (h.chase?.heat ?? 0) <= 0
  }

  return {
    svc,
    get active() { return svc.active },
    get shine() { return svc.shine },
    get oudh() { return svc.oudh },
    get oudhEffects() { return svc.oudhEffects },
    get rageCool() { return svc.rageCool },
    get taxiMoodBonus() { return svc.moodBonus },
    get tipMultiplier() { return svc.tipMultiplier },
    get crashMultiplier() { return svc.crashMultiplier },
    get spillMultiplier() { return svc.spillMultiplier },
    get dirtMultiplier() { return svc.dirtMultiplier },
    get stampCard() { return svc.stampCard },
    frame(dt) {
      syncFromTrade()
      stepPuffs(dt)
      const news = svc.frame(dt, car)
      for (const n of news) {
        if (n.type === 'wash-spray') {
          setDirt(n.dirt)
          spawnSpray(0xe6f8ff)
          playKerbSfx(h.audio, h.sound?.(), 'spray')
        } else if (n.type === 'wash-banter') {
          shoutWash(n.line)
        } else if (n.type === 'wash-done') {
          setDirt(0)
          setWashCrew(false)
          persistKerb()
          h.showCallout?.('SHOWROOM SHINE!', 'Gleaming coat · 15m dust shield & +15% spin hype', 'mint', 2.6)
        } else if (n.type === 'wash-left') {
          setDirt(n.dirt)
          setWashCrew(false)
          say('Drove off half-soaped! The cloth went flying', 3, { key: 'kerb' })
        }
      }
      if ((scan += dt) < 0.3) return
      const step = scan
      scan = 0
      if (!isCalm() || svc.active) { still = 0; return }
      const spot = nearbySpot()
      if (!spot) { still = 0; lastAuto = ''; return }
      if (Math.abs(car.speed ?? 0) < 1.8) {
        still += step
        const id = `${spot.source}:${spot.kind}:${Math.round(spot.x)}:${Math.round(spot.z)}`
        if (still >= 1.5 && id !== lastAuto) {
          lastAuto = id
          offerSpot(spot)
        }
      } else {
        still = 0
      }
    },
    heard(name) {
      if (name !== 'hoot' || !isCalm() || svc.active) return
      if (Math.abs(car.speed ?? 0) > 4.5) return
      const spot = nearbySpot()
      if (spot) offerSpot(spot)
    },
    people: () => washCrew,
    marks() {
      if (!h.traders?.live) return null
      const out = []
      for (const t of h.traders.live.values()) {
        for (const s of t.stands ?? []) {
          if (!KERB_KINDS.includes(s.kind)) continue
          if (hypot(s.x - car.x, s.z - car.z) < 220) {
            out.push({ x: s.x, z: s.z, colour: s.kind === 'wash' ? WASH_COLOUR : FOOD_COLOUR, r: 3.1 })
          }
        }
        for (const s of t.shops ?? []) {
          if (!BAZAAR_KINDS.includes(s.kind)) continue
          if (hypot(s.x - car.x, s.z - car.z) < 220) {
            out.push({ x: s.x, z: s.z, colour: FOOD_COLOUR, r: 2.8 })
          }
        }
      }
      return out.slice(0, 18)
    },
    landed() { svc.reset(); setWashCrew(false) },
    dispose() {
      persistKerb()
      svc.reset()
      setWashCrew(false)
      for (const p of puffs) { p.mesh.removeFromParent() }
      puffGeo?.dispose()
      puffMat?.dispose()
    },
  }
}
