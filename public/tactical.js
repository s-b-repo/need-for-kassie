// Unique tactical car upgrades (radio jammer, EMP pulse, smoke screen, plate flipper, boost overcharge)
// plus shared HUD formatting for armour, glass, and spike-proof solid rubber tyres.
// Pure module with no DOM or Three.js dependencies so Node tests can import it directly.

export const TACTICAL_KEY = 'need-for-kassie:tactical:1'
export const SPIKE_IMMUNE_CASING = 2
export const MAX_TIER = 3
export const TIER_LABELS = ['', 'Mk1', 'Mk2', 'Mk3']
export const GADGET_SLOTS = {
  defensive: ['jammer', 'smoke', 'flipper'],
  offensive: ['emp', 'overdrive'],
}

export const GADGETS = [
  {
    id: 'none',
    slot: 'any',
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
    tiers: [{ tier: 1, duration: 0, cooldown: 0, upgradePrice: 0, desc: 'No countermeasure.' }],
  },
  {
    id: 'jammer',
    slot: 'defensive',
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
    tiers: [
      { tier: 1, duration: 12, cooldown: 32, upgradePrice: 0, alarmDelay: 0, netBlind: false, ringStall: false, desc: 'Mk1: 12 s KSS dispatch blackout.' },
      { tier: 2, duration: 15, cooldown: 28, upgradePrice: 16000, alarmDelay: 20, netBlind: true, ringStall: false, desc: 'Mk2: Blinds helicopter night-net and delays Kluis cash van alarm by 20 s.' },
      { tier: 3, duration: 18, cooldown: 24, upgradePrice: 28000, alarmDelay: 20, netBlind: true, ringStall: true, desc: 'Mk3: All Mk2 jamming plus stalls KSS search ring expansion.' },
    ],
  },
  {
    id: 'emp',
    slot: 'offensive',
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
    tiers: [
      { tier: 1, duration: 6, cooldown: 40, radius: 35, upgradePrice: 0, clearSpikes: false, wideArc: false, desc: 'Mk1: Stalls pursuit cars within 35 m.' },
      { tier: 2, duration: 7.5, cooldown: 35, radius: 45, upgradePrice: 22000, clearSpikes: true, wideArc: false, desc: 'Mk2: 45 m pulse and neutralizes ahead spike strips.' },
      { tier: 3, duration: 9, cooldown: 30, radius: 65, upgradePrice: 38000, clearSpikes: true, wideArc: true, desc: 'Mk3: 65 m wide-arc disrupt wave neutralizing spikes, escorts and air trackers.' },
    ],
  },
  {
    id: 'smoke',
    slot: 'defensive',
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
    tiers: [
      { tier: 1, duration: 7, cooldown: 26, upgradePrice: 0, spinChance: 0, spinRadius: 0, desc: 'Mk1: 7 s smoke veil cutting sight to 20 m.' },
      { tier: 2, duration: 9, cooldown: 22, upgradePrice: 14000, spinChance: 0.55, spinRadius: 28, desc: 'Mk2: Thick oil-smoke triggers blind-spin risk on close pursuers.' },
      { tier: 3, duration: 11, cooldown: 19, upgradePrice: 24000, spinChance: 0.85, spinRadius: 38, desc: 'Mk3: High-density cloud with 85% blind-spin risk out to 38 m.' },
    ],
  },
  {
    id: 'flipper',
    slot: 'defensive',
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
    tiers: [
      { tier: 1, duration: 10, cooldown: 55, upgradePrice: 0, syncManhunt: false, gantrySpoof: 0, desc: 'Mk1: Rotates plates and drops heat.' },
      { tier: 2, duration: 12, cooldown: 48, upgradePrice: 26000, syncManhunt: true, gantrySpoof: 0, desc: 'Mk2: Syncs directly with KSS manhunt plate/APB clearing and slows plate investigation.' },
      { tier: 3, duration: 14, cooldown: 42, upgradePrice: 42000, syncManhunt: true, gantrySpoof: 10, desc: 'Mk3: Full APB scrub plus 10 s camera and gantry spoof.' },
    ],
  },
  {
    id: 'overdrive',
    slot: 'offensive',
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
    tiers: [
      { tier: 1, duration: 8, cooldown: 38, upgradePrice: 0, surgePower: 1, defCdCut: 0, desc: 'Mk1: Full boost tank + 8 s surge.' },
      { tier: 2, duration: 10, cooldown: 33, upgradePrice: 18000, surgePower: 1.15, defCdCut: 4, desc: 'Mk2: +15% surge output and shaves 4 s off defensive tech cooldown.' },
      { tier: 3, duration: 12, cooldown: 28, upgradePrice: 32000, surgePower: 1.25, defCdCut: 6, desc: 'Mk3: +25% surge output, 6 s defensive cooldown cut and ram shield.' },
    ],
  },
]

export const GADGET_IDS = GADGETS.map((g) => g.id)
const GADGET_MAP = new Map(GADGETS.map((g) => [g.id, g]))
export const gadgetById = (id) => GADGET_MAP.get(id) ?? GADGETS[0]
export const slotOf = (id) => gadgetById(id).slot ?? 'any'
export function gadgetSpec(id, tier = 1) {
  const base = gadgetById(id)
  if (base.id === 'none') return { ...base, tier: 0, tierLabel: '', radius: 0, upgradePrice: 0, nextTier: null }
  const t = Math.max(1, Math.min(MAX_TIER, Math.floor(+tier || 1)))
  const row = base.tiers?.[t - 1] ?? base.tiers?.[0] ?? {}
  const next = base.tiers?.[t] ?? null
  return {
    ...base,
    ...row,
    tier: t,
    tierLabel: TIER_LABELS[t],
    radius: row.radius ?? 35,
    nextTier: next ? { tier: t + 1, label: TIER_LABELS[t + 1], price: next.upgradePrice, desc: next.desc } : null,
  }
}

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
  const tiers = {}
  const slots = { defensive: 'none', offensive: 'none' }
  try {
    const raw = JSON.parse(storage?.getItem?.(TACTICAL_KEY) ?? 'null')
    if (Array.isArray(raw?.owned)) {
      for (const id of raw.owned) if (GADGET_MAP.has(id)) { owned.add(id); if (id !== 'none') tiers[id] = 1 }
    }
    if (raw?.tiers && typeof raw.tiers === 'object') {
      for (const [id, lv] of Object.entries(raw.tiers)) {
        if (GADGET_MAP.has(id) && id !== 'none' && owned.has(id)) {
          const n = Math.floor(+lv || 1)
          tiers[id] = Math.max(1, Math.min(MAX_TIER, n))
        }
      }
    }
    if (raw?.slots && typeof raw.slots === 'object') {
      for (const s of ['defensive', 'offensive']) {
        const id = raw.slots[s]
        if (id === 'none' || (GADGET_SLOTS[s].includes(id) && owned.has(id))) slots[s] = id
      }
    }
  } catch {}
  const save = () => {
    try {
      storage?.setItem?.(TACTICAL_KEY, JSON.stringify({ version: 2, owned: [...owned], tiers, slots }))
    } catch {}
  }
  const tierOf = (id) => (id !== 'none' && owned.has(id) ? Math.max(1, Math.min(MAX_TIER, tiers[id] ?? 1)) : 0)
  const store = {
    owns: (id) => GADGET_MAP.has(id) && (id === 'none' || owned.has(id)),
    tier: tierOf,
    get slots() { return { ...slots } },
    equipped: (slot = 'defensive') => slots[slot === 'offensive' ? 'offensive' : 'defensive'] ?? 'none',
    equip(slot, id) {
      const key = slot === 'offensive' ? 'offensive' : 'defensive'
      if (id !== 'none' && (!GADGET_SLOTS[key].includes(id) || !store.owns(id))) return { ok: false, reason: store.owns(id) ? 'slot' : 'unowned' }
      slots[key] = id
      save()
      return { ok: true, slot: key, id, tier: tierOf(id) }
    },
    upgradeCost(id) {
      const cur = tierOf(id)
      if (!cur || cur >= MAX_TIER) return 0
      return gadgetById(id).tiers?.[cur]?.upgradePrice ?? 0
    },
    list: () => GADGETS.map((g) => {
      const cur = tierOf(g.id), sp = gadgetSpec(g.id, cur || 1)
      return { ...g, owned: store.owns(g.id), tier: cur, maxTier: g.id === 'none' ? 0 : MAX_TIER, upgradeCost: store.upgradeCost(g.id), nextTier: cur ? sp.nextTier : null }
    }),
    grant(id, tier = 1) {
      if (!GADGET_MAP.has(id) || id === 'none') return false
      const had = owned.has(id)
      const targetTier = Math.max(1, Math.min(MAX_TIER, Math.floor(+tier || 1)))
      if (had && tierOf(id) >= targetTier) return false
      owned.add(id)
      tiers[id] = Math.max(tierOf(id), targetTier)
      save()
      return true
    },
    setTier(id, tier) {
      if (!GADGET_MAP.has(id) || id === 'none' || !owned.has(id)) return false
      tiers[id] = Math.max(1, Math.min(MAX_TIER, Math.floor(+tier || 1)))
      save()
      return true
    },
    buy(id, wallet) {
      const g = GADGET_MAP.get(id)
      if (!g) return { ok: false, reason: 'part' }
      if (store.owns(id)) return { ok: false, reason: 'owned' }
      if (!wallet?.spend?.(g.price, `Tech: ${g.name}`)) return { ok: false, reason: 'cash' }
      owned.add(id)
      tiers[id] = 1
      const s = slotOf(id)
      if ((s === 'defensive' || s === 'offensive') && slots[s] === 'none') slots[s] = id
      save()
      return { ok: true, paid: g.price, gadget: g, tier: 1 }
    },
    upgrade(id, wallet) {
      const g = GADGET_MAP.get(id)
      if (!g || g.id === 'none') return { ok: false, reason: 'part' }
      if (!store.owns(id)) return { ok: false, reason: 'unowned' }
      const cur = tierOf(id)
      if (cur >= MAX_TIER) return { ok: false, reason: 'max' }
      const cost = store.upgradeCost(id)
      if (!wallet?.spend?.(cost, `Tech upgrade: ${g.name} ${TIER_LABELS[cur + 1]}`)) return { ok: false, reason: 'cash' }
      tiers[id] = cur + 1
      save()
      return { ok: true, paid: cost, tier: tiers[id], label: TIER_LABELS[tiers[id]], gadget: gadgetSpec(id, tiers[id]) }
    },
    save,
  }
  return store
}

export function createTacticalRuntime(getGadgetId = () => 'none', opts = {}) {
  const isObj = typeof getGadgetId === 'object' && getGadgetId !== null
  const cfg = isObj ? getGadgetId : opts
  const store = cfg.store ?? null
  const rnd = cfg.random ?? Math.random
  const getPrimaryId = isObj ? (cfg.getDefensive ?? (() => store?.equipped('defensive') ?? 'none')) : getGadgetId
  const getOffensiveId = cfg.getOffensive ?? (() => store?.equipped('offensive') ?? 'none')
  const getTier = cfg.getTier ?? ((id) => (store ? store.tier(id) || 1 : 1))
  const makeSlot = () => ({ activeId: 'none', activeTier: 1, activeLeft: 0, cooldownLeft: 0, cooldownTotal: 0 })
  const slots = { defensive: makeSlot(), offensive: makeSlot() }
  let gantrySpoofLeft = 0, alarmJamLeft = 0
  const max = Math.max
  const min = Math.min
  const round = Math.round
  const hypot = Math.hypot
  const slotKey = (s) => (s === 'offensive' ? 'offensive' : 'defensive')
  const idForSlot = (s) => (s === 'offensive' ? getOffensiveId() : getPrimaryId())

  function statusFor(slot) {
    const k = slotKey(slot), st = slots[k]
    if (st.activeLeft > 0) {
      const a = gadgetSpec(st.activeId, st.activeTier)
      const pct = a.duration ? min(1, st.activeLeft / a.duration) : 0
      return {
        slot: k, id: a.id, name: a.name, short: a.short, badge: a.badge, tier: a.tier, tierLabel: a.tierLabel,
        comboTag: a.comboTag, callout: a.callout, accent: a.accent,
        state: 'active', activeLeft: st.activeLeft, cooldownLeft: st.cooldownLeft,
        duration: a.duration, cooldown: a.cooldown,
        pct, progressPct: round(pct * 100), cooldownPct: 100,
      }
    }
    const id = idForSlot(k)
    const g = gadgetSpec(id, getTier(id))
    if (g.id === 'none') {
      return {
        slot: k, id: 'none', name: g.name, short: g.short, badge: g.badge, tier: 0, tierLabel: '',
        comboTag: g.comboTag, callout: g.callout, accent: g.accent,
        state: 'off', activeLeft: 0, cooldownLeft: 0,
        duration: 0, cooldown: 0,
        pct: 0, progressPct: 0, cooldownPct: 0,
      }
    }
    if (st.cooldownLeft > 0) {
      const cd = st.cooldownTotal || g.cooldown
      const pct = cd ? max(0, min(1, 1 - st.cooldownLeft / cd)) : 0
      return {
        slot: k, id: g.id, name: g.name, short: g.short, badge: g.badge, tier: g.tier, tierLabel: g.tierLabel,
        comboTag: g.comboTag, callout: g.callout, accent: g.accent,
        state: 'cooldown', activeLeft: 0, cooldownLeft: st.cooldownLeft,
        duration: g.duration, cooldown: cd,
        pct, progressPct: round(pct * 100), cooldownPct: round(pct * 100),
      }
    }
    return {
      slot: k, id: g.id, name: g.name, short: g.short, badge: g.badge, tier: g.tier, tierLabel: g.tierLabel,
      comboTag: g.comboTag, callout: g.callout, accent: g.accent,
      state: 'ready', activeLeft: 0, cooldownLeft: 0,
      duration: g.duration, cooldown: g.cooldown,
      pct: 1, progressPct: 100, cooldownPct: 100,
    }
  }

  function activateSlot(slot = 'defensive', ctx = {}) {
    const k = slotKey(slot), st = slots[k]
    const { chase = null, hunters = null, car = null, controls = null, radius = null, holdup = null, manhunt = null, search = null, wanted = null, investigation = null, gantry = null, convoy = null, day = 0, random = rnd } = ctx
    const rawId = ctx.id ?? idForSlot(k)
    const tier = ctx.tier ?? getTier(rawId)
    const g = gadgetSpec(rawId, tier)
    if (g.id === 'none') return { ok: false, reason: 'none', slot: k, id: 'none', name: g.name }
    if (st.activeLeft > 0) return { ok: false, reason: 'active', slot: k, id: g.id, name: g.name, tier: g.tier, left: st.activeLeft }
    if (st.cooldownLeft > 0) return { ok: false, reason: 'cooldown', slot: k, id: g.id, name: g.name, tier: g.tier, left: st.cooldownLeft }

    st.activeId = g.id
    st.activeTier = g.tier
    st.activeLeft = g.duration
    st.cooldownLeft = g.cooldown
    st.cooldownTotal = g.cooldown
    let affected = 0
    let starsDropped = 0
    let escaped = false
    let plate = null
    let synergy = null
    let spikesCleared = 0
    let spunUnits = 0
    let netBlinded = false
    let alarmDelayed = 0
    let ringStalled = 0
    let gantrySpoof = 0
    let manhuntSynced = false

    const activeSearch = search ?? chase?.search ?? manhunt?.search ?? null

    if (g.id === 'jammer') {
      if (chase) chase.jammed = max(chase.jammed ?? 0, g.duration)
      if (hunters) hunters.jammed = max(hunters.jammed ?? 0, g.duration)
      if (g.netBlind) {
        netBlinded = true
        if (chase) {
          chase.netBlinded = max(chase.netBlinded ?? 0, g.duration)
          if (chase.air) chase.air.sees = false
          if (chase.plays?.now?.id === 'net') chase.plays.reset?.()
        }
      }
      if (g.alarmDelay > 0) {
        alarmDelayed = g.alarmDelay
        alarmJamLeft = max(alarmJamLeft, g.alarmDelay)
        holdup?.jamAlarm?.(g.alarmDelay)
      }
      if (g.ringStall) {
        ringStalled = g.duration
        if (chase) chase.ringStalled = max(chase.ringStalled ?? 0, g.duration)
        activeSearch?.stallRing?.(g.duration)
      }
      if (g.tier >= 3) synergy = 'FULL SPECTRUM BLACKOUT'
      else if (g.tier === 2 && (netBlinded || alarmDelayed)) synergy = 'NET & ALARM JAMMED'
      else if ((chase?.heat ?? 0) >= 4) synergy = 'HIGH-HEAT BLACKOUT'
    } else if (g.id === 'emp') {
      const effRadius = radius != null ? max(radius, g.radius) : g.radius
      if (chase) chase.blind = max(chase.blind ?? 0, g.duration)
      if (hunters) hunters.blind = max(hunters.blind ?? 0, g.duration)
      for (const group of [chase, hunters]) {
        for (const u of group?.units ?? []) {
          if (!u?.car || !car || u.role === 3) continue
          if (Number.isFinite(u.car.y) && Number.isFinite(car.y) && Math.abs(u.car.y - car.y) > 3) continue
          if (hypot(u.car.x - car.x, u.car.z - car.z) <= effRadius) {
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
      if (g.clearSpikes && chase) {
        const spikeReach = max(90, effRadius * 2)
        if (chase.stinger && !chase.stinger.hit && (!car || hypot(chase.stinger.x - car.x, chase.stinger.z - car.z) <= spikeReach)) {
          chase.stinger.hit = true
          chase.stinger = null
          spikesCleared++
        }
        if (chase.block && !chase.block.hit && (!car || hypot((chase.block.x ?? chase.block.cx ?? car.x) - car.x, (chase.block.z ?? chase.block.cz ?? car.z) - car.z) <= spikeReach)) {
          chase.block.hit = true
          spikesCleared++
        }
      }
      if (g.wideArc) {
        if (chase?.air?.on && (!car || hypot(chase.air.x - car.x, chase.air.z - car.z) <= 160)) {
          chase.air.sees = false
          chase.air.rest = max(chase.air.rest ?? 0, 8)
        }
        for (const v of convoy?.vehicles ?? []) {
          if (v && car && hypot(v.x - car.x, v.z - car.z) <= effRadius) { v.v *= 0.15; v.emp = max(v.emp ?? 0, g.duration); affected++ }
        }
      }
      if (spikesCleared > 0 && affected > 0) synergy = 'SPIKES & UNITS FRIED'
      else if (spikesCleared > 0) synergy = 'SPIKES NEUTRALIZED'
      else if (g.wideArc && affected >= 2) synergy = 'WIDE-ARC SHOCKWAVE'
      else if (affected >= 2) synergy = 'MULTI-STALL'
    } else if (g.id === 'smoke') {
      if (chase) chase.blind = max(chase.blind ?? 0, g.duration)
      if (hunters) hunters.blind = max(hunters.blind ?? 0, g.duration)
      if (g.spinChance > 0 && car) {
        for (const group of [chase, hunters]) {
          for (const u of group?.units ?? []) {
            if (!u?.car || u.role === 3) continue
            if (hypot(u.car.x - car.x, u.car.z - car.z) <= g.spinRadius && random() < g.spinChance) {
              u.car.vx *= 0.45
              u.car.vz *= 0.45
              u.car.speed *= 0.45
              u.car.w = (random() < 0.5 ? -1 : 1) * 3.2
              u.blindSpin = max(u.blindSpin ?? 0, 2.4)
              u.smokeSpun = true
              spunUnits++
            }
          }
        }
      }
      if (spunUnits > 0) synergy = 'BLIND SPIN'
      else if (chase?.seen) synergy = 'LINE BROKEN'
    } else if (g.id === 'flipper') {
      if (chase && (chase.heat ?? 0) > 0) {
        const before = chase.heat
        const drop = before >= 7 ? 0.5 : chase.seen ? 0.8 : 1.5
        chase.heat = max(0, chase.heat - drop)
        chase.meter = 0
        starsDropped = Number((before - chase.heat).toFixed(2))
        escaped = before > 0 && chase.heat === 0
      }
      plate = spoofPlate(controls?.plateText ?? '')
      if (controls) controls.plateText = plate
      if (g.syncManhunt) {
        manhuntSynced = true
        if (manhunt?.onPlateFlip) manhunt.onPlateFlip(plate, { tier: g.tier, duration: g.duration })
        else {
          activeSearch?.flipPlate?.(plate, { seen: !!chase?.seen })
          if (!chase?.seen) wanted?.scrub?.(g.tier >= 3 ? 'full' : 'plate')
          if (investigation?.look) investigation.look({ vehicle: car?.vehicle ?? 0, paint: car?.paint ?? 0, plate }, day)
        }
      }
      if (g.gantrySpoof > 0) {
        gantrySpoof = g.gantrySpoof
        gantrySpoofLeft = max(gantrySpoofLeft, g.gantrySpoof)
        gantry?.spoof?.(g.gantrySpoof)
        manhunt?.spoof?.(g.gantrySpoof)
      }
      if (escaped) synergy = 'GHOST ESCAPE'
      else if (gantrySpoof > 0) synergy = 'PHANTOM PLATES'
      else if (manhuntSynced) synergy = 'APB SCRUBBED'
    } else if (g.id === 'overdrive') {
      if (car) {
        car.tank = 1
        car.surge = max(car.surge ?? 0, g.duration)
        if (g.surgePower > 1) car.surgePower = g.surgePower
        if (g.tier >= 3) car.surgeArmour = max(car.surgeArmour ?? 0, g.duration)
      }
      if (g.defCdCut > 0 && slots.defensive.cooldownLeft > 0) {
        slots.defensive.cooldownLeft = max(0, slots.defensive.cooldownLeft - g.defCdCut)
      }
      if ((chase?.heat ?? 0) >= 2) synergy = 'INTERCEPT BREAK'
    }

    return {
      ok: true,
      slot: k,
      id: g.id,
      tier: g.tier,
      tierLabel: g.tierLabel,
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
      spikesCleared,
      spunUnits,
      netBlinded,
      alarmDelayed,
      ringStalled,
      gantrySpoof,
      manhuntSynced,
    }
  }

  return {
    get gantrySpoofLeft() { return gantrySpoofLeft },
    get alarmJamLeft() { return alarmJamLeft },
    reset() {
      for (const s of [slots.defensive, slots.offensive]) Object.assign(s, { activeId: 'none', activeTier: 1, activeLeft: 0, cooldownLeft: 0, cooldownTotal: 0 })
      gantrySpoofLeft = 0
      alarmJamLeft = 0
    },
    tick(dt) {
      if (!(dt > 0)) return
      for (const s of [slots.defensive, slots.offensive]) {
        if (s.activeLeft > 0) s.activeLeft = max(0, s.activeLeft - dt)
        if (s.activeLeft === 0) s.activeId = 'none'
        if (s.cooldownLeft > 0) s.cooldownLeft = max(0, s.cooldownLeft - dt)
      }
      if (gantrySpoofLeft > 0) gantrySpoofLeft = max(0, gantrySpoofLeft - dt)
      if (alarmJamLeft > 0) alarmJamLeft = max(0, alarmJamLeft - dt)
    },
    // Shave seconds off active recharge on clean escapes, takedowns, blitz clears, or duels.
    reduceCooldown(sec, slot = null) {
      const cut = Number(sec)
      const list = slot ? [slots[slotKey(slot)]] : [slots.defensive, slots.offensive]
      const primary = slot ? slots[slotKey(slot)] : slots.defensive
      if (!(cut > 0) || !Number.isFinite(cut)) {
        return { reduced: 0, cooldownLeft: primary.cooldownLeft, ready: primary.activeLeft === 0 && primary.cooldownLeft === 0 }
      }
      const before = primary.cooldownLeft
      for (const s of list) if (s.cooldownLeft > 0) s.cooldownLeft = max(0, s.cooldownLeft - cut)
      return {
        reduced: Number((before - primary.cooldownLeft).toFixed(2)),
        cooldownLeft: primary.cooldownLeft,
        ready: primary.activeLeft === 0 && primary.cooldownLeft === 0,
      }
    },
    activate(ctx = {}) { return activateSlot(ctx.slot ?? 'defensive', ctx) },
    activateSlot,
    status(slot = 'defensive') { return statusFor(slot) },
    statusOf: statusFor,
    statuses: () => ({ defensive: statusFor('defensive'), offensive: statusFor('offensive') }),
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
