// Live Drive-Up Kerb Service & Interactive Gauteng Bazaars — pure rules (zero DOM / Three.js).
//
// Upgrades roadside Kasi Car Washes & braai stalls into live in-world drive-up stops (no modal freeze!)
// and activates all 5 historic Gauteng Indian Bazaars (Fordsburg, Marabastad, Laudium, Lenasia, Actonville)
// built by traders.js (food, sweets, spice, attar, meat). Preserves tradeLife.js's [4] panel untouched.
//
//   WASH_SECONDS, SHINE_DURATION, OUDH_DURATION
//   KERB_MENUS, BAZAAR_MENUS, menuFor(spot, { taxi })
//   createKerbService({ random, now }) -> { startWash, order, frame, active, shine, oudh, dirtMultiplier, reset }

const { floor, hypot, max, min, round } = Math

export const WASH_SECONDS = 4.0
export const WASH_ABORT_DIST = 10.5
export const SHINE_DURATION = 900 // 15 minutes of Showroom Shine
export const OUDH_DURATION = 1200 // 20 minutes of Oudh Mirror Charm
export const CHARM_DURATION = 1800 // 30 minutes of Bazaar bling/garland/silk charm
export const POT_DURATION = 2400 // 40 minutes of heavy cast-iron pot spill shield
export const MOOD_DURATION = 900 // 15 minutes of lifted cabin mood
export const RADAR_DURATION = 45 // 45s patrol radar ping from kerb phone stand
export const ORDER_COOLDOWN = 15
export const STAMP_GOAL = 5 // every 5th wash or meal is free
export const OUDH_RAGE_COOL = 0.35 // 35% road-rage cooling while oudh burns
export const OUDH_TAXI_MOOD = 10 // +10% taxi cabin mood while oudh burns

export const STAMP_BANTER = [
  'Five stamps! Regular customer — this one is on the house, boss!',
  'Stamp card full! Your money stays in your pocket today, my bra.',
  'Number five! Even my gogo knows your exhaust note now — free of charge!',
  'Card punched five times! VIP kasi loyalty — mahala today!',
]

export const KERB_MENUS = {
  wash: {
    title: 'Kasi Car Wash',
    colour: '#38d9ff',
    greeting: 'Pull under the shade net, boss! Full foam wash or quick rinse?',
    options: [
      { id: 'wash-full', label: 'Full foam wash & wax', price: 60, taxi: 80, kind: 'wash', stampable: true, shine: SHINE_DURATION, mood: 6, note: '4s live wash · 15m shine' },
      { id: 'wash-rinse', label: 'Quick spray & tyre shine', price: 35, taxi: 45, kind: 'wash', stampable: true, shine: 420, mood: 4, note: '4s quick rinse · gleaming' },
    ],
    banter: [
      'Eish, where did you drive? Limpopo?',
      'Two buckets, one cloth, showroom finish!',
      'Waxing those rims until KSS needs sunglasses!',
      'Even the potholes will respect this gloss.',
    ],
  },
  chicken: {
    title: 'Chicken Dust',
    colour: '#ff9b3d',
    greeting: 'Fresh off the drum! Still smoking, boss.',
    options: [
      { id: 'chicken-half', label: 'Half chicken & pap', price: 45, stampable: true, boost: 0.35, sober: 0.35, heatCool: 1, mood: 5, line: 'Smoky, spicy, straight through the window. Nerves steady.' },
      { id: 'chicken-kota', label: 'Quarter kota + atchar', price: 35, stampable: true, boost: 0.25, slowmo: 0.25, mood: 4, line: 'Hot chips, polony, and atchar that wakes the turbo.' },
    ],
  },
  magwinya: {
    title: 'Hot Magwinya',
    colour: '#ffcf4d',
    greeting: 'Still sizzling from the pot! Four for eight rand.',
    options: [
      { id: 'mag-atchar', label: 'Four magwinya + atchar', price: 10, stampable: true, boost: 0.2, mood: 3, line: 'Warm dough, sharp atchar. Pocket rocket fuel.' },
      { id: 'mag-tea', label: 'Magwinya & sweet tea', price: 20, stampable: true, boost: 0.2, slowmo: 0.25, sober: 0.15, mood: 5, line: 'Ready for the M1 again.' },
    ],
  },
  mielies: {
    title: 'Braaied Mielies',
    colour: '#ffd21f',
    greeting: 'Charred right on the coals! Butter and salt, boss?',
    options: [
      { id: 'mielie-hot', label: 'Charred mielie (salted)', price: 15, stampable: true, boost: 0.22, slowmo: 0.15, mood: 3, line: 'Mind your fingers — hot off the drum!' },
    ],
  },
  salon: {
    title: 'Kasi Container Salon',
    colour: '#c77dff',
    greeting: 'Step to the mirror, boss — quick fade or clean disguise trim?',
    options: [
      { id: 'salon-trim', label: 'Quick fade & disguise trim', price: 50, disguise: true, outfitSwap: true, heatCool: 1, mood: 8, line: 'Fresh blade, new look. Whoever described the driver is describing your cousin.' },
      { id: 'salon-deluxe', label: 'Hot towel & sharp line-up', price: 85, disguise: true, outfitSwap: true, heatCool: 2, slowmo: 0.25, mood: 12, line: 'Cleanest cut in Gauteng. Even KSS blinks twice.' },
    ],
  },
  phones: {
    title: 'Fix Your Phone',
    colour: '#4ea8de',
    greeting: 'Screens, SIMs, and live WhatsApp traffic alerts — what do you need?',
    options: [
      { id: 'phones-ping', label: 'Live patrol radar ping (45s)', price: 45, radarPing: RADAR_DURATION, heatCool: 1, line: 'Kasi WhatsApp group lit up — every nearby patrol marked for 45 seconds.' },
      { id: 'phones-burner', label: 'Burner SIM + patrol ping', price: 140, radarPing: RADAR_DURATION, giveItem: 'burner', line: 'Clean SIM in the pocket and live patrol pins on your dash.' },
    ],
  },
  spaza: {
    title: 'Kasi Tuck Shop',
    colour: '#f45b69',
    greeting: 'Yes, there is change — no, not for a two hundred. Quick window grab?',
    options: [
      { id: 'spaza-kota', label: 'Window kota & cooldrink', price: 55, stampable: true, boost: 0.25, slowmo: 0.3, sober: 0.25, mood: 6, line: 'Cold fizz and hot chips right through the window.' },
      { id: 'spaza-gemmer', label: 'Home-made gemmer & vetkoek', price: 35, stampable: true, boost: 0.28, sober: 0.2, mood: 5, line: 'Ouma’s ginger beer wakes the whole engine bay.' },
    ],
  },
}

export const BAZAAR_MENUS = {
  food: {
    title: 'Bazaar Take-Away',
    colour: '#ff7043',
    greeting: 'Mint Road special! Hot or "call-your-mother" hot?',
    options: [
      { id: 'bazaar-bunny', label: 'Quarter mutton bunny chow', price: 55, stampable: true, boost: 0.45, sober: 0.35, mood: 6, line: 'Hollowed loaf, rich gravy — do not drop chutney on the seats!' },
      { id: 'bazaar-samoosa', label: 'Samoosas & chilli bites', price: 35, stampable: true, boost: 0.2, slowmo: 0.45, mood: 5, line: 'Crisp samoosas and fiery chilli bites. Reflexes sharpened!' },
    ],
  },
  sweets: {
    title: 'Mithai & Sweetmeats',
    colour: '#ff7ab6',
    greeting: 'Fresh burfee and warm jalebi, straight from the tray!',
    options: [
      { id: 'bazaar-mithai', label: 'Box of jalebi & burfee', price: 45, stampable: true, boost: 0.3, slowmo: 0.25, mood: 8, line: 'Sweet box on the passenger seat. Everybody in the kasi loves you.' },
    ],
  },
  spice: {
    title: 'Spice Merchant',
    colour: '#f2b632',
    greeting: 'Cardamom, masala, and atchar strong enough to run a generator.',
    options: [
      { id: 'bazaar-atchar', label: 'Jar of homemade mango atchar', price: 40, stampable: true, boost: 0.4, mood: 4, line: 'One spoon and the boost gauge sits up straight.' },
    ],
  },
  attar: {
    title: 'Oudh & Attar',
    colour: '#5ad0c4',
    greeting: 'Real oudh for the mirror — makes even a taxi feel five-star.',
    options: [
      { id: 'bazaar-oudh', label: 'Oudh mirror charm', price: 40, oudh: OUDH_DURATION, mood: 10, heatCool: 1, line: 'Sandalwood and oudh in the cabin. Road rage cools off and taxi passengers grin.' },
    ],
  },
  meat: {
    title: 'Halaal Butchery',
    colour: '#ef5350',
    greeting: 'Fresh kebabs and wors off the grill, boss!',
    options: [
      { id: 'bazaar-kebab', label: 'Spiced kebab & wors roll', price: 50, stampable: true, boost: 0.4, sober: 0.3, mood: 6, line: 'Proper charcoal grill. Full power for the road.' },
    ],
  },
  gold: {
    title: 'Sona Jewellers',
    colour: '#f1c75b',
    greeting: '22-carat shine, boss! Flash it at a Spin Pitch or Dance-Off for bigger tips.',
    options: [
      { id: 'bazaar-gold-chain', label: '22ct gold chain & bangle', price: 350, bling: CHARM_DURATION, mood: 12, line: 'Gold catching the streetlights. Spin Show & Dance-Off tips jump +15%!' },
      { id: 'bazaar-gold-watch', label: 'Bazaar gold-plated watch', price: 180, bling: 900, mood: 8, line: 'Wrist gleaming on the steering wheel. Crowd tips +15% for 15 minutes.' },
    ],
  },
  sari: {
    title: 'Resham Saris',
    colour: '#e05297',
    greeting: 'Finest silk & festive trim on the street — dress the cabin or swap your look!',
    options: [
      { id: 'bazaar-sari-trim', label: 'Festive silk cabin trim', price: 160, silkTrim: CHARM_DURATION, mood: 14, line: 'Crimson and gold silk over the dash — five-star cabin mood!' },
      { id: 'bazaar-sari-outfit', label: 'Festive outfit swap', price: 200, outfitSwap: true, disguise: true, heatCool: 1, mood: 10, line: 'Fresh threads — patrols look straight past you.' },
    ],
  },
  cloth: {
    title: 'Chaar Yards',
    colour: '#5a9be8',
    greeting: 'Bolts of velvet, denim, and seat cloth — tailor-made for your ride!',
    options: [
      { id: 'bazaar-cloth-trim', label: 'Velvet seat & dash drape', price: 130, silkTrim: CHARM_DURATION, mood: 10, line: 'Soft plush upholstery — every rider settles right in.' },
      { id: 'bazaar-cloth-swap', label: 'Quick jacket & cap swap', price: 110, outfitSwap: true, disguise: true, heatCool: 1, line: 'Swapped the silhouette in thirty seconds flat.' },
    ],
  },
  prayer: {
    title: 'Diya Prayer Goods',
    colour: '#ff9e2c',
    greeting: 'Fresh marigold garlands and brass lamps — travel safe through Jozi traffic.',
    options: [
      { id: 'bazaar-prayer-garland', label: 'Marigold dashboard garland', price: 60, garland: CHARM_DURATION, mood: 8, heatCool: 1, line: 'Bright marigolds on the dash. Lucky crash-damage dampener active!' },
    ],
  },
  veg: {
    title: 'Dhania & Co',
    colour: '#4fb848',
    greeting: 'Fresh bird’s-eye chillies, ginger, and crates straight from the market!',
    options: [
      { id: 'bazaar-veg-chilli', label: 'Fresh chilli & ginger crate', price: 65, stampable: true, boost: 0.25, sober: 0.45, produce: true, mood: 6, line: 'One bite of bird’s-eye chilli clears the head and fires the turbo.' },
    ],
  },
  pots: {
    title: 'Deg & Dhol',
    colour: '#adb5bd',
    greeting: 'Heavy cast-iron pots and breyani degs — built so not a drop ever spills!',
    options: [
      { id: 'bazaar-cast-pot', label: 'Heavy cast-iron breyani pot', price: 220, potShield: POT_DURATION, mood: 6, line: 'Cast-iron ballast in the boot — +40% sauce-run spill tolerance!' },
    ],
  },
}

export function menuFor(spot, { taxi = false, freeNext = false } = {}) {
  if (!spot) return null
  const table = spot.source === 'shop' ? BAZAAR_MENUS : KERB_MENUS
  const def = table[spot.kind]
  if (!def) return null
  return {
    ...def,
    title: spot.name || def.title,
    options: def.options.map((o) => {
      const normal = taxi && o.taxi ? o.taxi : o.price
      const free = !!freeNext && !!o.stampable
      return { ...o, cost: free ? 0 : normal, normalCost: normal, free }
    }),
  }
}

export function createKerbService({ random = Math.random, saved = null } = {}) {
  let clock = 0
  let wash = null // { x, z, t, startDirt, shineFor, said1, said2, nextSpray }
  let shineUntil = -1
  let oudhUntil = -1
  let blingUntil = -1
  let garlandUntil = -1
  let potUntil = -1
  let silkUntil = -1
  let moodUntil = -1
  let moodValue = 0
  let radarUntil = -1
  let lastOrderAt = -99
  let washes = 0
  let orders = 0
  let stamps = 0 // 0..(STAMP_GOAL - 1); when STAMP_GOAL - 1, next stampable wash/meal is free!
  let totalStops = 0
  let freebies = 0

  function loadState(raw) {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return
    if (Number.isFinite(raw.stamps)) stamps = max(0, min(STAMP_GOAL - 1, floor(raw.stamps)))
    if (Number.isFinite(raw.totalStops)) totalStops = max(0, floor(raw.totalStops))
    if (Number.isFinite(raw.freebies)) freebies = max(0, floor(raw.freebies))
    if (Number.isFinite(raw.washes)) washes = max(0, floor(raw.washes))
    if (Number.isFinite(raw.orders)) orders = max(0, floor(raw.orders))
  }
  if (saved) loadState(saved)

  const pick = (list) => list[min(list.length - 1, floor(random() * list.length))]
  const frac = (until, dur) => (clock < until ? min(1, (until - clock) / dur) : 0)

  function punchStamp(stampable) {
    if (!stampable) return { free: false, stamps, regularLine: '' }
    totalStops++
    if (stamps >= STAMP_GOAL - 1) {
      stamps = 0
      freebies++
      return { free: true, stamps, regularLine: pick(STAMP_BANTER) }
    }
    stamps++
    return { free: false, stamps, regularLine: '' }
  }

  return {
    get active() { return wash ? { ...wash, progress: min(1, wash.t / WASH_SECONDS) } : null },
    get shine() { return frac(shineUntil, SHINE_DURATION) },
    get oudh() { return frac(oudhUntil, OUDH_DURATION) },
    get oudhEffects() {
      const on = clock < oudhUntil
      return { active: on, strength: frac(oudhUntil, OUDH_DURATION), rageCool: on ? OUDH_RAGE_COOL : 0, taxiMoodBonus: on ? OUDH_TAXI_MOOD : 0 }
    },
    get bling() { return frac(blingUntil, CHARM_DURATION) },
    get garland() { return frac(garlandUntil, CHARM_DURATION) },
    get potShield() { return frac(potUntil, POT_DURATION) },
    get silkTrim() { return frac(silkUntil, CHARM_DURATION) },
    get radarPing() { return max(0, radarUntil - clock) },
    get moodBonus() {
      const m = clock < moodUntil ? moodValue : 0
      return m + (clock < oudhUntil ? OUDH_TAXI_MOOD : 0) + (clock < silkUntil ? 6 : 0)
    },
    get rageCool() { return clock < oudhUntil ? OUDH_RAGE_COOL : 0 },
    get tipMultiplier() { return clock < blingUntil ? 1.15 : 1 },
    get crashMultiplier() { return clock < garlandUntil ? 0.88 : 1 },
    get spillMultiplier() { return clock < potUntil ? 1.4 : 1 },
    get dirtMultiplier() { return clock < shineUntil ? 0.35 : 1 },
    get stampCard() { return { stamps, goal: STAMP_GOAL, nextFree: stamps >= STAMP_GOAL - 1, totalStops, freebies } },
    get stats() { return { washes, orders, stamps, totalStops, freebies } },
    exportState: () => ({ stamps, totalStops, freebies, washes, orders }),
    loadState,

    startWash({ x, z, dirt = 0.5, shineFor = SHINE_DURATION } = {}) {
      if (wash) return { ok: false, why: 'Already washing' }
      wash = {
        x: Number(x) || 0,
        z: Number(z) || 0,
        t: 0,
        startDirt: max(0, min(1, Number(dirt) || 0)),
        shineFor: max(60, Number(shineFor) || SHINE_DURATION),
        said1: false,
        said2: false,
        nextSpray: 0,
      }
      return { ok: true, line: pick(KERB_MENUS.wash.banter) }
    },

    order(spot, optionId, { taxi = false, cash = 0 } = {}) {
      const freeNext = stamps >= STAMP_GOAL - 1
      const m = menuFor(spot, { taxi, freeNext })
      const opt = m?.options.find((o) => o.id === optionId)
      if (!opt) return { ok: false, why: 'Nothing on the counter' }
      if (opt.kind !== 'wash' && clock - lastOrderAt < ORDER_COOLDOWN) {
        return { ok: false, why: 'You just stopped — give the bonnet a minute.' }
      }
      if (cash < opt.cost) return { ok: false, why: `Need R${opt.cost}` }
      const punched = punchStamp(!!opt.stampable)
      if (opt.kind === 'wash') {
        if (opt.mood) { moodUntil = max(moodUntil, clock + MOOD_DURATION); moodValue = max(moodValue, opt.mood) }
        return {
          ok: true,
          kind: 'wash',
          cost: opt.cost,
          free: punched.free,
          stamps: punched.stamps,
          regularLine: punched.regularLine,
          label: opt.label,
          shine: opt.shine,
          effects: { mood: opt.mood ?? 0, heatCool: 0, boost: 0, slowmo: 0, sober: 0, oudh: 0 },
        }
      }
      lastOrderAt = clock
      orders++
      if (opt.oudh) oudhUntil = max(oudhUntil, clock + opt.oudh)
      if (opt.bling) blingUntil = max(blingUntil, clock + opt.bling)
      if (opt.garland) garlandUntil = max(garlandUntil, clock + opt.garland)
      if (opt.potShield) potUntil = max(potUntil, clock + opt.potShield)
      if (opt.silkTrim) silkUntil = max(silkUntil, clock + opt.silkTrim)
      if (opt.radarPing) radarUntil = max(radarUntil, clock + opt.radarPing)
      if (opt.mood) { moodUntil = max(moodUntil, clock + MOOD_DURATION); moodValue = max(moodValue, opt.mood) }
      return {
        ok: true,
        kind: 'food',
        cost: opt.cost,
        free: punched.free,
        stamps: punched.stamps,
        regularLine: punched.regularLine,
        label: opt.label,
        line: punched.regularLine ? `${punched.regularLine} ${opt.line}` : opt.line,
        effects: {
          boost: opt.boost ?? 0,
          slowmo: opt.slowmo ?? 0,
          sober: opt.sober ?? 0,
          heatCool: opt.heatCool ?? 0,
          mood: opt.mood ?? 0,
          oudh: opt.oudh ?? 0,
          bling: opt.bling ?? 0,
          garland: opt.garland ?? 0,
          potShield: opt.potShield ?? 0,
          silkTrim: opt.silkTrim ?? 0,
          disguise: !!opt.disguise,
          outfitSwap: !!opt.outfitSwap,
          radarPing: opt.radarPing ?? 0,
          giveItem: opt.giveItem ?? null,
          produce: !!opt.produce,
        },
      }
    },

    frame(dt, car = null) {
      const news = []
      dt = max(0, min(0.25, Number(dt) || 0))
      if (!dt) return news
      clock += dt
      if (!wash) return news

      const moved = car ? hypot((car.x ?? 0) - wash.x, (car.z ?? 0) - wash.z) : 0
      if (moved > WASH_ABORT_DIST) {
        const leftDirt = round(wash.startDirt * max(0, 1 - wash.t / WASH_SECONDS) * 100) / 100
        wash = null
        news.push({ type: 'wash-left', dirt: leftDirt })
        return news
      }

      wash.t += dt
      const progress = min(1, wash.t / WASH_SECONDS)
      const dirt = round(wash.startDirt * (1 - progress) * 1000) / 1000
      if (wash.t >= wash.nextSpray) {
        wash.nextSpray = wash.t + 0.35
        news.push({ type: 'wash-spray', progress, dirt })
      }
      if (!wash.said1 && wash.t >= 0.5) {
        wash.said1 = true
        news.push({ type: 'wash-banter', line: pick(KERB_MENUS.wash.banter) })
      } else if (!wash.said2 && wash.t >= 2.2) {
        wash.said2 = true
        news.push({ type: 'wash-banter', line: pick(KERB_MENUS.wash.banter) })
      }
      if (wash.t >= WASH_SECONDS) {
        shineUntil = max(shineUntil, clock + wash.shineFor)
        washes++
        const shineSeconds = wash.shineFor
        wash = null
        news.push({ type: 'wash-done', dirt: 0, shineSeconds })
      }
      return news
    },

    reset() {
      wash = null
      shineUntil = oudhUntil = blingUntil = garlandUntil = potUntil = silkUntil = moodUntil = radarUntil = -1
      moodValue = 0
      lastOrderAt = -99
    },
  }
}
