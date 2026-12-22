// Unique tactical car upgrades (radio jammer, EMP pulse, smoke screen, plate flipper, boost overcharge)
// plus shared HUD formatting for armour, glass, and spike-proof solid rubber tyres.
// Pure module with no DOM or Three.js dependencies so Node tests can import it directly.

export const TACTICAL_KEY = 'need-for-kassie:tactical:1'
export const SPIKE_IMMUNE_CASING = 2

export const GADGETS = [
  {
    id: 'none',
    name: 'None',
    short: 'None',
    badge: 'NO TECH',
    comboTag: 'STOCK',
    callout: '',
    accent: '#9cb0c6',
    price: 0,
    duration: 0,
    cooldown: 0,
    desc: 'Standard setup with no active countermeasure.',
  },
  {
    id: 'jammer',
    name: 'Radio jammer',
    short: 'Jammer',
    badge: 'JAM',
    comboTag: 'BLACKOUT',
    callout: 'JAMMER BLACKOUT',
    accent: '#45ffd0',
    price: 12500,
    duration: 12,
    cooldown: 32,
    desc: 'Jams KSS dispatch for 12 s: freezes star climb, blocks reinforcements, roadblocks and air units, and doubles cool-down out of sight.',
  },
  {
    id: 'emp',
    name: 'EMP pulse',
    short: 'EMP',
    badge: 'EMP',
    comboTag: 'SYSTEM SHOCK',
    callout: 'EMP DISRUPTION',
    accent: '#3ba4ff',
    price: 28000,
    duration: 6,
    cooldown: 40,
    desc: 'Stalls pursuit cars within 35 m and scrambles KSS tracking sensors for 6 s.',
  },
  {
    id: 'smoke',
    name: 'Smoke screen',
    short: 'Smoke',
    badge: 'SMOKE',
    comboTag: 'GHOST VEIL',
    callout: 'SMOKE VEIL LIVE',
    accent: '#d6dce4',
    price: 16000,
    duration: 7,
    cooldown: 26,
    desc: 'Drops a dense smoke cloud behind the car for 7 s, cutting KSS sight range down to 20 m.',
  },
  {
    id: 'flipper',
    name: 'Plate flipper',
    short: 'Flipper',
    badge: 'FLIP',
    comboTag: 'CLEAN SLATE',
    callout: 'PLATES CLONED',
    accent: '#ffce38',
    price: 35000,
    duration: 10,
    cooldown: 55,
    desc: 'Rotates cloned plates on the fly: drops 1.5 stars out of sight (0.8 in sight) and clears the escalation meter.',
  },
  {
    id: 'overdrive',
    name: 'Boost overcharge',
    short: 'Surge',
    badge: 'SURGE',
    comboTag: 'APEX SURGE',
    callout: 'OVERDRIVE SURGE',
    accent: '#ff6b2b',
    price: 22000,
    duration: 8,
    cooldown: 38,
    desc: 'Instantly tops boost up to 100% and kicks in an 8 s power surge for hard getaways.',
  },
]

export const GADGET_IDS = GADGETS.map((g) => g.id)
const GADGET_MAP = new Map(GADGETS.map((g) => [g.id, g]))
export const gadgetById = (id) => GADGET_MAP.get(id) ?? GADGETS[0]

const memory = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

const spoofPlate = (prev = '') => {
  const letters = 'BCDFGHJKLMNPRSTVWXYZ'
  const pick = (s, n) => Array.from({ length: n }, () => s[Math.floor(Math.random() * s.length)]).join('')
  for (let i = 0; i < 4; i++) {
    const next = `${pick(letters, 2)}${String(Math.floor(10 + Math.random() * 90))}${pick(letters, 2)}`
    if (next !== prev) return next
  }
  return 'NFK77GP'
}

export function createTacticalStore(storage = memory()) {
  const owned = new Set(['none'])
  try {
    const raw = JSON.parse(storage?.getItem?.(TACTICAL_KEY) ?? 'null')
    if (Array.isArray(raw?.owned)) {
      for (const id of raw.owned) if (GADGET_MAP.has(id)) owned.add(id)
    }
  } catch {}
  const save = () => {
    try {
      storage?.setItem?.(TACTICAL_KEY, JSON.stringify({ version: 1, owned: [...owned] }))
    } catch {}
  }
  const store = {
    owns: (id) => GADGET_MAP.has(id) && (id === 'none' || owned.has(id)),
    list: () => GADGETS.map((g) => ({ ...g, owned: store.owns(g.id) })),
    grant(id) {
      if (!GADGET_MAP.has(id) || owned.has(id)) return false
      owned.add(id)
      save()
      return true
    },
    buy(id, wallet) {
      const g = GADGET_MAP.get(id)
      if (!g) return { ok: false, reason: 'part' }
      if (store.owns(id)) return { ok: false, reason: 'owned' }
      if (!wallet?.spend?.(g.price, `Tech: ${g.name}`)) return { ok: false, reason: 'cash' }
      owned.add(id)
      save()
      return { ok: true, paid: g.price, gadget: g }
    },
    save,
  }
  return store
}

export function createTacticalRuntime(getGadgetId = () => 'none') {
  let activeId = 'none'
  let activeLeft = 0
  let cooldownLeft = 0
  const max = Math.max
  const min = Math.min
  const round = Math.round
  const hypot = Math.hypot

  return {
    reset() {
      activeId = 'none'
      activeLeft = 0
      cooldownLeft = 0
    },
    tick(dt) {
      if (!(dt > 0)) return
      if (activeLeft > 0) activeLeft = max(0, activeLeft - dt)
      if (activeLeft === 0) activeId = 'none'
      if (cooldownLeft > 0) cooldownLeft = max(0, cooldownLeft - dt)
    },
    // Shave seconds off active recharge on clean escapes, takedowns, blitz clears, or duels.
    reduceCooldown(sec) {
      const cut = Number(sec)
      if (!(cut > 0) || !Number.isFinite(cut) || cooldownLeft <= 0) {
        return { reduced: 0, cooldownLeft, ready: activeLeft === 0 && cooldownLeft === 0 }
      }
      const before = cooldownLeft
      cooldownLeft = max(0, cooldownLeft - cut)
      return {
        reduced: Number((before - cooldownLeft).toFixed(2)),
        cooldownLeft,
        ready: activeLeft === 0 && cooldownLeft === 0,
      }
    },
    activate({ chase = null, hunters = null, car = null, controls = null, radius = 35 } = {}) {
      const g = gadgetById(getGadgetId())
      if (g.id === 'none') return { ok: false, reason: 'none', id: 'none', name: g.name }
      if (activeLeft > 0) return { ok: false, reason: 'active', id: g.id, name: g.name, left: activeLeft }
      if (cooldownLeft > 0) return { ok: false, reason: 'cooldown', id: g.id, name: g.name, left: cooldownLeft }

      activeId = g.id
      activeLeft = g.duration
      cooldownLeft = g.cooldown
      let affected = 0
      let starsDropped = 0
      let escaped = false
      let plate = null
      let synergy = null

      if (g.id === 'jammer') {
        if (chase) chase.jammed = max(chase.jammed ?? 0, g.duration)
        if (hunters) hunters.jammed = max(hunters.jammed ?? 0, g.duration)
        if ((chase?.heat ?? 0) >= 4) synergy = 'HIGH-HEAT BLACKOUT'
      } else if (g.id === 'emp') {
        if (chase) chase.blind = max(chase.blind ?? 0, g.duration)
        if (hunters) hunters.blind = max(hunters.blind ?? 0, g.duration)
        for (const group of [chase, hunters]) {
          for (const u of group?.units ?? []) {
            if (!u?.car || !car || u.role === 3) continue
            if (Number.isFinite(u.car.y) && Number.isFinite(car.y) && Math.abs(u.car.y - car.y) > 3) continue
            if (hypot(u.car.x - car.x, u.car.z - car.z) <= radius) {
              u.car.vx *= 0.12
              u.car.vz *= 0.12
              u.car.speed *= 0.12
              u.stuck = 0
              u.backing = 0
              u.emp = max(u.emp ?? 0, g.duration)
              affected++
            }
          }
        }
        if (affected >= 2) synergy = 'MULTI-STALL'
      } else if (g.id === 'smoke') {
        if (chase) chase.blind = max(chase.blind ?? 0, g.duration)
        if (hunters) hunters.blind = max(hunters.blind ?? 0, g.duration)
        if (chase?.seen) synergy = 'LINE BROKEN'
      } else if (g.id === 'flipper') {
        if (chase && (chase.heat ?? 0) > 0) {
          const before = chase.heat
          const drop = before >= 7 ? 0.5 : chase.seen ? 0.8 : 1.5
          chase.heat = max(0, chase.heat - drop)
          chase.meter = 0
          starsDropped = Number((before - chase.heat).toFixed(2))
          escaped = before > 0 && chase.heat === 0
          if (escaped) synergy = 'GHOST ESCAPE'
        }
        plate = spoofPlate(controls?.plateText ?? '')
        if (controls) controls.plateText = plate
      } else if (g.id === 'overdrive') {
        if (car) {
          car.tank = 1
          car.surge = max(car.surge ?? 0, g.duration)
        }
        if ((chase?.heat ?? 0) >= 2) synergy = 'INTERCEPT BREAK'
      }

      return {
        ok: true,
        id: g.id,
        name: g.name,
        badge: g.badge,
        comboTag: g.comboTag,
        callout: g.callout,
        accent: g.accent,
        synergy,
        duration: g.duration,
        cooldown: g.cooldown,
        affected,
        starsDropped,
        escaped,
        plate,
      }
    },
    status() {
      if (activeLeft > 0) {
        const a = gadgetById(activeId)
        const pct = a.duration ? min(1, activeLeft / a.duration) : 0
        return {
          id: a.id, name: a.name, short: a.short, badge: a.badge,
          comboTag: a.comboTag, callout: a.callout, accent: a.accent,
          state: 'active', activeLeft, cooldownLeft,
          duration: a.duration, cooldown: a.cooldown,
          pct, progressPct: round(pct * 100), cooldownPct: 100,
        }
      }
      const g = gadgetById(getGadgetId())
      if (g.id === 'none') {
        return {
          id: 'none', name: g.name, short: g.short, badge: g.badge,
          comboTag: g.comboTag, callout: g.callout, accent: g.accent,
          state: 'off', activeLeft: 0, cooldownLeft: 0,
          duration: 0, cooldown: 0,
          pct: 0, progressPct: 0, cooldownPct: 0,
        }
      }
      if (cooldownLeft > 0) {
        const pct = g.cooldown ? max(0, min(1, 1 - cooldownLeft / g.cooldown)) : 0
        return {
          id: g.id, name: g.name, short: g.short, badge: g.badge,
          comboTag: g.comboTag, callout: g.callout, accent: g.accent,
          state: 'cooldown', activeLeft: 0, cooldownLeft,
          duration: g.duration, cooldown: g.cooldown,
          pct, progressPct: round(pct * 100), cooldownPct: round(pct * 100),
        }
      }
      return {
        id: g.id, name: g.name, short: g.short, badge: g.badge,
        comboTag: g.comboTag, callout: g.callout, accent: g.accent,
        state: 'ready', activeLeft: 0, cooldownLeft: 0,
        duration: g.duration, cooldown: g.cooldown,
        pct: 1, progressPct: 100, cooldownPct: 100,
      }
    },
  }
}

export function armourHud(build = {}, specObj = {}, damage = 0, flat = 0) {
  const armourTier = Math.max(0, Math.min(2, build?.armour ?? 0))
  const glassTier = Math.max(0, Math.min(2, Math.max(specObj?.glass ?? 0, (specObj?.armour ?? 0) >= 0.5 ? 2 : 0)))
  const casingTier = Math.max(0, Math.min(2, build?.casing ?? 0))
  const flatLeft = Math.max(0, flat || 0)
  const spikeProof = casingTier >= SPIKE_IMMUNE_CASING
  return {
    tier: armourTier,
    barFill: [0, 0.5, 1][armourTier],
    bodyPct: Math.round(Math.max(0, 1 - Math.max(0, Math.min(1, damage || 0))) * 100),
    short: ['0%', '30%', '50%'][armourTier],
    label: ['No armour', 'Plated · 30%', 'Armoured · 50%'][armourTier],
    badge: ['NO ARM', 'PLATED 30%', 'ARMOUR 50%'][armourTier],
    glassLabel: ['STD', 'LAM', 'BP'][glassTier],
    casingLabel: flatLeft > 0 ? `FLAT ${Math.ceil(flatLeft)}s` : spikeProof ? 'SPIKE-PROOF' : casingTier === 1 ? 'RUN-FLAT' : 'AIR',
    spikeProof,
    flatLeft,
  }
}
