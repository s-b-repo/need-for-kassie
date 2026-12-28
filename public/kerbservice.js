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
export const ORDER_COOLDOWN = 15

export const KERB_MENUS = {
  wash: {
    title: 'Kasi Car Wash',
    colour: '#38d9ff',
    greeting: 'Pull under the shade net, boss! Full foam wash or quick rinse?',
    options: [
      { id: 'wash-full', label: 'Full foam wash & wax', price: 60, taxi: 80, kind: 'wash', shine: SHINE_DURATION, note: '4s live wash · 15m shine' },
      { id: 'wash-rinse', label: 'Quick spray & tyre shine', price: 35, taxi: 45, kind: 'wash', shine: 420, note: '4s quick rinse · gleaming' },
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
      { id: 'chicken-half', label: 'Half chicken & pap', price: 45, boost: 0.35, sober: 0.35, heatCool: 1, line: 'Smoky, spicy, straight through the window. Nerves steady.' },
      { id: 'chicken-kota', label: 'Quarter kota + atchar', price: 35, boost: 0.25, slowmo: 0.25, line: 'Hot chips, polony, and atchar that wakes the turbo.' },
    ],
  },
  magwinya: {
    title: 'Hot Magwinya',
    colour: '#ffcf4d',
    greeting: 'Still sizzling from the pot! Four for eight rand.',
    options: [
      { id: 'mag-atchar', label: 'Four magwinya + atchar', price: 10, boost: 0.2, line: 'Warm dough, sharp atchar. Pocket rocket fuel.' },
      { id: 'mag-tea', label: 'Magwinya & sweet tea', price: 20, boost: 0.2, slowmo: 0.25, sober: 0.15, line: 'Ready for the M1 again.' },
    ],
  },
  mielies: {
    title: 'Braaied Mielies',
    colour: '#ffd21f',
    greeting: 'Charred right on the coals! Butter and salt, boss?',
    options: [
      { id: 'mielie-hot', label: 'Charred mielie (salted)', price: 15, boost: 0.22, slowmo: 0.15, line: 'Mind your fingers — hot off the drum!' },
    ],
  },
}

export const BAZAAR_MENUS = {
  food: {
    title: 'Bazaar Take-Away',
    colour: '#ff7043',
    greeting: 'Mint Road special! Hot or "call-your-mother" hot?',
    options: [
      { id: 'bazaar-bunny', label: 'Quarter mutton bunny chow', price: 55, boost: 0.45, sober: 0.35, line: 'Hollowed loaf, rich gravy — do not drop chutney on the seats!' },
      { id: 'bazaar-samoosa', label: 'Samoosas & chilli bites', price: 35, boost: 0.2, slowmo: 0.45, line: 'Crisp samoosas and fiery chilli bites. Reflexes sharpened!' },
    ],
  },
  sweets: {
    title: 'Mithai & Sweetmeats',
    colour: '#ff7ab6',
    greeting: 'Fresh burfee and warm jalebi, straight from the tray!',
    options: [
      { id: 'bazaar-mithai', label: 'Box of jalebi & burfee', price: 45, boost: 0.3, slowmo: 0.25, mood: 8, line: 'Sweet box on the passenger seat. Everybody in the kasi loves you.' },
    ],
  },
  spice: {
    title: 'Spice Merchant',
    colour: '#f2b632',
    greeting: 'Cardamom, masala, and atchar strong enough to run a generator.',
    options: [
      { id: 'bazaar-atchar', label: 'Jar of homemade mango atchar', price: 40, boost: 0.4, line: 'One spoon and the boost gauge sits up straight.' },
    ],
  },
  attar: {
    title: 'Oudh & Attar',
    colour: '#5ad0c4',
    greeting: 'Real oudh for the mirror — makes even a taxi feel five-star.',
    options: [
      { id: 'bazaar-oudh', label: 'Oudh mirror charm', price: 40, oudh: OUDH_DURATION, mood: 10, line: 'Sandalwood and oudh in the cabin. Even road rage cools off.' },
    ],
  },
  meat: {
    title: 'Halaal Butchery',
    colour: '#ef5350',
    greeting: 'Fresh kebabs and wors off the grill, boss!',
    options: [
      { id: 'bazaar-kebab', label: 'Spiced kebab & wors roll', price: 50, boost: 0.4, sober: 0.3, line: 'Proper charcoal grill. Full power for the road.' },
    ],
  },
}

export function menuFor(spot, { taxi = false } = {}) {
  if (!spot) return null
  const table = spot.source === 'shop' ? BAZAAR_MENUS : KERB_MENUS
  const def = table[spot.kind]
  if (!def) return null
  return {
    ...def,
    title: spot.name || def.title,
    options: def.options.map((o) => ({ ...o, cost: taxi && o.taxi ? o.taxi : o.price })),
  }
}

export function createKerbService({ random = Math.random } = {}) {
  let clock = 0
  let wash = null // { x, z, t, startDirt, shineFor, said1, said2, nextSpray }
  let shineUntil = -1
  let oudhUntil = -1
  let lastOrderAt = -99
  let washes = 0
  let orders = 0

  const pick = (list) => list[min(list.length - 1, floor(random() * list.length))]

  return {
    get active() { return wash ? { ...wash, progress: min(1, wash.t / WASH_SECONDS) } : null },
    get shine() { return clock < shineUntil ? min(1, (shineUntil - clock) / SHINE_DURATION) : 0 },
    get oudh() { return clock < oudhUntil ? min(1, (oudhUntil - clock) / OUDH_DURATION) : 0 },
    get dirtMultiplier() { return clock < shineUntil ? 0.35 : 1 },
    get stats() { return { washes, orders } },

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
      const m = menuFor(spot, { taxi })
      const opt = m?.options.find((o) => o.id === optionId)
      if (!opt) return { ok: false, why: 'Nothing on the counter' }
      if (opt.kind !== 'wash' && clock - lastOrderAt < ORDER_COOLDOWN) {
        return { ok: false, why: 'You just ate — give the bonnet a minute.' }
      }
      if (cash < opt.cost) return { ok: false, why: `Need R${opt.cost}` }
      if (opt.kind === 'wash') {
        return { ok: true, kind: 'wash', cost: opt.cost, label: opt.label, shine: opt.shine }
      }
      lastOrderAt = clock
      orders++
      if (opt.oudh) oudhUntil = max(oudhUntil, clock + opt.oudh)
      return {
        ok: true,
        kind: 'food',
        cost: opt.cost,
        label: opt.label,
        line: opt.line,
        effects: {
          boost: opt.boost ?? 0,
          slowmo: opt.slowmo ?? 0,
          sober: opt.sober ?? 0,
          heatCool: opt.heatCool ?? 0,
          mood: opt.mood ?? 0,
          oudh: opt.oudh ?? 0,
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

    reset() { wash = null; shineUntil = -1; oudhUntil = -1; lastOrderAt = -99 },
  }
}
