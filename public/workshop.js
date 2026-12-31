// Knocks, mechanical wear, specialist workshops, Shaya Shaya black-ops, and the tuning/dyno bench in the open city.
// Pure rules live in carwear.js, tunes.js, upgrades.js, handling.js, bench.js and tuneview.js; this connects them to the world.
//
//   shop.patch({ still })   the roadside patch, R120: true when it is on. still: the car stands on a grid or behind a page
//   shop.why({ still })     why not, in words, or '' when it can be done
//   shop.patched            it has one on: the next job needs a workshop
//   shop.near()             { name, id, specialty, back, ... } of the workshop, panel beater or hideout he stands at, or null
//   shop.show(place)        the page with what is broken, mechanical service, loyalty & Shaya Shaya black-ops
//   shop.tuneTab(box)       the Tune tab of F3 (world.js) with 6 fine-tuning sliders, live Dyno Pull & specialist perks
//   shop.service(ids, p)    mechanical oil/pads/tread servicing (synced with fuel.js)
//   shop.fatigue()          live fatigueEffects() for driving (brake fade, wet-grip drop, smoking hood, blowout risk)
//   shop.scrub(p)           Shaya Shaya Quick Respray + Plate Scrub hook (linked to manhunt.js)
//
// In a story drive the car is sound and nothing is written down. Somebody else's car is mended by its owner.
import {
  createWear, snapshot, restore, bill, serviceBill, mend, syncFuelService,
  fatigue as stepFatigue, fatigueEffects, patch as patched_, towCost, cutOf,
  BACK, BOTCH, SERVICE_ITEMS,
} from './carwear.js'
import { createTunes, cleanSliders, sameSliders, DEFAULT_SLIDERS } from './tunes.js'
import { figures, graph, dynoPanel, sliderRows, createDynoRunner, hint, shelf, badge, about, TUNE_ROWS, PART_LABELS, PART_ABOUT } from './tuneview.js'
import { letterOf } from './bench.js'
import { applyTune } from './handling.js'
import { parts as PARTS, paints, partName, vehicles } from './model.js'
import { crime } from './crime.js'
import { shopSign } from './shopsign.js'
import { cleanPlate, PROVINCES, PROVINCE_CODES } from './saFeatures.js'
import { WORKSHOP_SPECIALTIES, SALVAGE_SHARE } from './upgrades.js'

const { sin, cos, hypot, min, max, round, floor } = Math
const GOLD = '#ffb62e', STREET = '#ff9a5c'
// Workshops stand where the hideouts of that kind are (hideouts.js) and at the Masekos' own; the panel beaters are the
// other sort, in a side street of a suburb: [x, y] metres on the map.
export const SHOPS = [
  { id: 'maseko', name: 'Maseko Motor Works', at: [-26.23497, 27.92495], specialty: WORKSHOP_SPECIALTIES.maseko },
  { id: 'crown', name: 'Crown Mines Motors', at: [-26.21317, 27.9999], specialty: WORKSHOP_SPECIALTIES.crown },
  { id: 'meadowlands', name: 'Zone 6 Auto', at: [-26.21659, 27.87072], specialty: WORKSHOP_SPECIALTIES.meadowlands },
  { id: 'fairland', name: 'Fairland Gearbox Centre', at: [-26.14568, 27.95303], specialty: WORKSHOP_SPECIALTIES.fairland },
  { id: 'marlboro', name: 'Marlboro Motor City', at: [-26.09344, 28.08875], specialty: WORKSHOP_SPECIALTIES.marlboro },
  { id: 'mamelodi', name: 'Mamelodi Motors', at: [-25.7138, 28.37606], specialty: WORKSHOP_SPECIALTIES.mamelodi },
  { id: 'jeppe', name: 'Shaya Shaya Panel Beaters', back: true, in: 'Jeppestown', xy: [7080, -22406] },
  { id: 'alex', name: 'Shaya Shaya Panel Beaters', back: true, in: 'Alexandra', xy: [9892, -11575] },
  { id: 'germiston', name: 'Shaya Shaya Panel Beaters', back: true, in: 'Germiston', xy: [18042, -25433] },
  { id: 'vosloorus', name: 'Shaya Shaya Panel Beaters', back: true, in: 'Vosloorus', xy: [20794, -39501] },
  { id: 'soshanguve', name: 'Shaya Shaya Panel Beaters', back: true, in: 'Soshanguve', xy: [9996, 52465] },
]
const DOOR = 13, HINT = 90, SIGN = 700, SAVE = 20
const FIRST = 'workshop-first'
const PLATE_LETTERS = 'BCDFGHJKLMNPRSTVWXYZ'

export function createWorkshop(h) {
  const { car, wear, money, el, button, city, chase } = h
  const story = !!h.mission, book = createWear(h.storage), tunes = createTunes(h.storage)
  let taped = false, lentTape = false, owed = false
  let salvageMode = false
  let dynoRunner = null, dynoRaf = 0, dynoLastMs = 0, dynoHost = null
  h.plateUp()
  const mine = () => !story && !h.borrowed
  const now = () => snapshot(car.damage, wear.parts, h.borrowed ? lentTape : taped)
  function put(state) {
    car.damage = restore(state, wear.parts)
    if (h.borrowed) lentTape = state.patched
    else taped = state.patched
    // The dents go with the bodywork.
    if (car.damage <= 0) car.dents = null
  }
  const keep = () => { if (mine()) book.keep(h.build.vehicle, now()) }
  function syncBuildTune() {
    if (!mine()) return
    const v = h.build.vehicle
    const sl = tunes.sliders(v)
    h.build.sliders = sl
    const ob = !!h.shop?.hasOverboost?.(v)
    const pk = h.shop?.perkOf?.(v)?.id ?? ''
    if (ob) h.build.overboost = true
    else delete h.build.overboost
    if (pk) h.build.perk = pk
    else delete h.build.perk
    if (h.spec_) {
      const base = h.street && h.spec ? h.street(h.spec(h.build)) : h.spec_
      const tuned = applyTune(base, { sliders: sl, overboost: ob, perk: pk })
      Object.assign(h.spec_, tuned)
    }
  }
  if (mine()) {
    const s = book.of(h.build.vehicle)
    // Left as a wreck: the truck came for it all the same.
    owed = s.damage >= 0.95 || s.engine >= 1
    put(owed ? eased(s) : s)
    syncBuildTune()
  }
  function eased(s, most = 0.35) {
    const down = (v) => min(v, most)
    return { ...s, damage: down(s.damage), engine: down(s.engine), tank: down(s.tank), suspension: down(s.suspension), wheels: s.wheels.map(down), doors: { left: down(s.doors.left), right: down(s.doors.right) } }
  }
  const cut = (place = null) => {
    const base = h.repairCut()
    const loy = place?.id && !place.back ? (h.shop?.loyalty?.(place.id)?.cut ?? 0) : 0
    return cutOf(base + loy)
  }
  function recordVisit(place) {
    if (!place?.id || place.hide || !h.shop?.visit) return null
    const r = h.shop.visit(place.id)
    if (r?.promoted) h.showCallout(place.name, `Loyalty Tier ${r.tier}: ${r.label} (−${round(r.cut * 100)}%)`, 'gold', 3.5)
    return r
  }

  // ---- the patch at the roadside ----------------------------------------------------------------------------
  function why({ still = false } = {}) {
    if (!bill(now(), 0).length) return 'Nothing to patch'
    if (h.job?.racers || h.job?.race || h.job?.kind === 'dash') return 'Not in a race'
    if (chase.heat > 0) return 'Not with KSS behind you'
    if (!still && car.speed > 1) return 'Stand still first'
    if (now().patched) return 'Patched already. The rest is for a workshop'
    return ''
  }
  function patch(how) {
    const no = why(how), cost = h.fixCost()
    if (no) { h.say(no, 3); return false }
    if (!h.charge(cost, 'Back-street fix', 'repairs')) { h.say('Need ' + money(cost) + ' for a patch', 3); return false }
    const was = car.damage
    put(patched_(now(), h.mendBy()))
    h.cue('pitstop-patch')
    keep()
    h.say((was - car.damage > 0.01 ? round((was - car.damage) * 100) + '% off the damage. ' : '') + 'It is tape and wire: the next knock is for a workshop', 4)
    return true
  }

  // Stopped at a filling station with something broken (world.js).
  function forecourt() {
    const no = why()
    if (no) return void (now().patched && h.say('“That tape is holding, boss. The rest is for a workshop.”', 4))
    h.prompts.ask({ id: 'forecourt', who: 'The man with the toolbox', text: 'I saw you come in, my friend. I can tape that up so long.', seconds: 12, options: [
      { label: 'Patch it', note: money(h.fixCost()), side: 'hustle', fn: () => { patch() } },
      { label: 'It still drives', side: 'duty', fn: () => {} },
    ] })
  }

  // ---- mechanical servicing (oil, brake pads, tyre tread) synced with fuel.js ------------------------------
  function service(ids = SERVICE_ITEMS, place = near()) {
    if (!mine()) return { ok: false, reason: 'not-mine' }
    const list = serviceBill(now(), h.build.vehicle, { cut: cut(place), share: place?.back ? BACK : 1, all: true })
      .filter((j) => ids.includes(j.id))
    if (!list.length) return { ok: false, reason: 'none' }
    const sum = list.reduce((n, j) => n + j.price, 0)
    const label = (place?.name ?? 'Workshop') + ': mechanical service'
    if (!h.charge(sum, label, 'repairs')) {
      h.say('Need ' + money(sum) + ' for that service', 3)
      return { ok: false, reason: 'cash', price: sum }
    }
    const fuel = h.features?.get?.('fuel')?.fuel ?? null
    const next = syncFuelService(now(), fuel, h.build.vehicle, list.map((j) => j.id))
    put(next)
    keep()
    recordVisit(place)
    h.cue?.('repair')
    h.say('Serviced: ' + list.map((j) => j.label).join(', ') + '  ·  ' + money(sum), 4)
    return { ok: true, paid: sum, items: list.map((j) => j.id), state: next }
  }

  // ---- Shaya Shaya Black-Ops: Quick Respray + Plate Scrub linked to manhunt.js -----------------------------
  function randomPlate(rand = h.random ?? Math.random) {
    const pick = (str) => str[floor(rand() * str.length) % str.length]
    const digits = String(10 + floor(rand() * 89))
    return cleanPlate(`${pick(PLATE_LETTERS)}${pick(PLATE_LETTERS)} ${digits} ${pick(PLATE_LETTERS)}${pick(PLATE_LETTERS)}`)
  }
  function scrub(place = near()) {
    if (!mine()) return { ok: false, reason: 'not-mine' }
    const cost = h.shop?.scrubPrice?.(place?.id) ?? 1800
    if (!h.charge(cost, 'Shaya Shaya: quick respray & plate scrub', 'parts')) {
      h.say('Need ' + money(cost) + ' for a quick respray and plates', 3)
      return { ok: false, reason: 'cash', price: cost }
    }
    const rand = h.random ?? Math.random
    const curPaint = h.build.paint ?? 0
    const nextPaint = (curPaint + 1 + floor(rand() * max(1, paints.length - 1))) % paints.length
    h.build.paint = nextPaint
    const nextProv = PROVINCE_CODES[floor(rand() * PROVINCE_CODES.length) % PROVINCE_CODES.length]
    const nextPlate = randomPlate(rand)
    if (h.controls) {
      h.controls.plateProv = nextProv
      h.controls.plateText = nextPlate
      h.persistControls?.()
    }
    h.plateUp?.()
    h.rebuildPlayerCar?.()
    // Sync with clean plates & active manhunt description so KSS patrols lose the old car.
    h.plates?.fit?.()
    const hunt = h.features?.get?.('manhunt')
    if (hunt?.search) {
      hunt.search.now = { vehicle: h.build.vehicle, paint: nextPaint, plate: nextPlate }
    }
    if (chase && chase.heat > 0 && chase.search && !chase.seen) {
      chase.search.now = { vehicle: h.build.vehicle, paint: nextPaint, plate: nextPlate }
    }
    recordVisit(place)
    h.cue?.('repair')
    h.showCallout('Shaya Shaya', `Fresh coat & scrubbed plates (${nextPlate} ${nextProv})`, 'gold', 3.5)
    return { ok: true, paid: cost, paint: nextPaint, prov: nextProv, plate: nextPlate }
  }

  // ---- the tow truck ----------------------------------------------------------------------------------------
  function towed() {
    const cost = towCost(h.build.vehicle, h.wallet.cash)
    if (cost > 0 && h.charge(cost, 'Towed and straightened', 'repairs')) h.say('The tow truck took ' + money(cost) + '. It drives, but it is not mended', 5)
    else h.say('The tow truck man looked at you and drove off without his money', 5)
    keep()
  }

  // ---- the places -------------------------------------------------------------------------------------------
  const places = story ? [] : SHOPS.map((s) => { const [x, z] = s.at ? h.proj.world(...s.at) : [s.xy[0], -s.xy[1]]; return { ...s, x, z, h: 0, set: false } })
  const boards = { full: null, back: null }
  if (!story && typeof document !== 'undefined' && h.scene) {
    boards.full = shopSign('Workshop', { line: 'Repairs  •  Tuning  •  Dyno  •  Service', foot: 'Stop at the sign' })
    boards.back = shopSign('Shaya Shaya', { line: 'Panel beaters  •  Salvage  •  Respray', foot: 'Half price. No questions', board: '#e8dcc0', trim: '#5a2f16', ink: '#1f5a2c' })
    for (const m of Object.values(boards)) {
      m.visible = false
      h.scene.add(m)
      // Its shader with the rest, not on the way there.
      try { h.renderer.compile?.(m, h.camera, h.scene) } catch {}
    }
  }
  const from = (p) => hypot(p.x - car.x, p.z - car.z)
  // Once its street is there: the door at the kerb, the board beside it, square to the road.
  function setDoor(p) {
    const r = city.nearestRoad(p.x, p.z, 160, (e) => !e.dead && e.kind >= 3 && e.kind <= 8 && !e.lift && !(e.flags & (h.F.bridge | h.F.tunnel)))
    if (!r) return
    const off = r.e.width / 2, lx = -cos(r.h), lz = -sin(r.h), sx = r.x + lx * (off + 3.1), sz = r.z + lz * (off + 3.1)
    Object.assign(p, { x: r.x + lx * (off - 1.4), z: r.z + lz * (off - 1.4), h: r.h, set: true, sign: { x: sx, z: sz } })
  }
  function stand(p) {
    const m = boards[p.back ? 'back' : 'full']
    if (!m || m.userData.at === p.id) return
    // The Masekos have a board of their own once the lease is won (legacylife.js).
    if (p.id === 'maseko' && h.features.get('legacy')?.rules?.has?.('lease')) { m.visible = false; m.userData.at = p.id; return }
    m.position.set(p.sign.x, city.surface(p.sign.x, p.sign.z, h.ground(p.sign.x, p.sign.z) + 1).y, p.sign.z)
    m.rotation.y = -p.h
    m.visible = true
    m.userData.at = p.id
  }
  const nearest = (back = null) => places.reduce((a, p) => ((back === null || !!p.back === back) && (!a || from(p) < from(a)) ? p : a), null)
  function near() {
    const p = nearest()
    if (p?.set && from(p) < 30) return p
    const s = h.hide?.spots?.find((q) => hypot(q.x - car.x, q.z - car.z) < 40)
    return s ? { name: s.name, hide: true } : null
  }
  const where = (p) => p.name + (p.in ? ', ' + p.in : '')
  let look = 0, at = 0, asked = null, hinted = null, since = 0, wrecking = false, was = null, held = null, lent = false
  let lastWheelSum = 0
  function around(dt) {
    let close = null
    for (const back of [false, true]) {
      const p = nearest(back)
      if (!p) continue
      const d = from(p)
      if (d < SIGN && !p.set) setDoor(p)
      if (p.set && d < SIGN) stand(p)
      if (!close || d < from(close)) close = p
    }
    if (!close?.set) return
    const d = from(close), hurt = bill(now(), 0).length > 0, svcNeed = serviceBill(now(), 0).length > 0
    if (d > 45 && asked === close.id) asked = null
    if (d > 200 && hinted === close.id) hinted = null
    if (d < HINT && hinted !== close.id && (hurt || svcNeed) && h.quiet()) {
      hinted = close.id
      h.say(close.name + '  ·  stop at the sign', 4, { key: 'workshop' })
    }
    at = d < DOOR && car.speed < 1 && !h.borrowed && h.quiet() ? at + dt : 0
    if (at < 1 || asked === close.id) return
    asked = close.id
    const list = bill(now(), h.build.vehicle, { cut: cut(close), share: close.back ? BACK : 1 }), sum = list.reduce((n, j) => n + j.price, 0)
    const svc = serviceBill(now(), h.build.vehicle, { cut: cut(close), share: close.back ? BACK : 1 }), svcSum = svc.reduce((n, j) => n + j.price, 0)
    const sp = close.specialty, loy = h.shop?.loyalty?.(close.id)
    const greet = close.back
      ? 'Bring it in, my friend. Half-price repairs, salvaged parts, overboost flash or a quick respray and plates.'
      : (sp ? `${sp.mechanic} here (${sp.label}, −15% specialty${loy?.tier ? `, ${loy.label} −${round(loy.cut * 100)}%` : ''}). ` : '') +
        (hurt ? `Shall we look at the ${list[0].label.toLowerCase()}?` : svcNeed ? `Your ${svc[0].label.toLowerCase()} needs service.` : 'Nothing broken. Want the dyno or a tune?')
    h.prompts.ask({ id: 'workshop', who: close.name, colour: close.back ? STREET : GOLD, text: greet, seconds: 16,
      options: [
        ...(hurt || svcNeed || close.back ? [{ label: close.back ? 'Repairs & Black-Ops' : hurt ? 'Repairs & Service' : 'Mechanical Service', note: money(sum + svcSum), side: 'hustle', fn: () => { show(close) } }] : []),
        { label: 'Tune & Dyno', side: 'heart', fn: () => { h.openCustomizer('tune') } },
        { label: 'Not today', side: 'duty', fn: () => {} },
      ] })
  }

  // ---- the page with what is broken, mechanical service, specialist perks & Shaya Shaya Black-Ops -----------
  function show(p, picked = null) {
    const v = h.build.vehicle, off = cut(p), share = p.back ? BACK : 1
    const list = bill(now(), v, { cut: off, share }), on = picked ?? new Set(list.map((j) => j.id)), rows = el('div', 'ws-jobs')
    const sum = list.reduce((n, j) => n + (on.has(j.id) ? j.price : 0), 0), short = sum - h.wallet.cash
    const svcList = serviceBill(now(), v, { cut: off, share }), svcAll = serviceBill(now(), v, { cut: off, share, all: true })
    const svcSum = svcList.reduce((n, j) => n + j.price, 0)
    const loy = h.shop?.loyalty?.(p.id), sp = p.specialty

    const intro = p.back
      ? 'A little over half of what a workshop asks. Once in eight times one job comes back half done. Also on the side: Salvaged Parts (45% cost, 2× wear), Overboost Flash (+8% power) and Quick Respray + Plate Scrub.'
      : `${sp ? `${sp.mechanic} — Specialty: ${sp.label} (−15% on specialty parts). ` : ''}Loyalty: ${loy ? `${loy.label} (Tier ${loy.tier}${loy.cut ? `, −${round(loy.cut * 100)}%` : ''}${loy.nextAt ? `, ${loy.visits}/${loy.nextAt} visits` : ''})` : 'Walk-in'}.`

    for (const j of list) {
      const b = button('', () => { if (on.has(j.id)) on.delete(j.id); else on.add(j.id); show(p, on); h.$('panel').querySelector('[data-job="' + j.id + '"]')?.focus({ preventScroll: true }) }, 'ws-job' + (on.has(j.id) ? ' on' : ''))
      b.dataset.job = j.id
      b.setAttribute('aria-pressed', String(on.has(j.id)))
      const bar = el('i')
      bar.style.width = round(j.level * 100) + '%'
      b.append(el('u', '', on.has(j.id) ? '✓' : ''), el('strong', '', j.label), el('small', '', j.state), el('b', '', money(j.price)), bar)
      rows.append(b)
    }

    const svcBox = el('div', 'ws-service')
    svcBox.append(el('h3', 'rw-sec', 'Mechanical Service (Oil, Pads & Tyre Tread)'))
    for (const s of svcAll) {
      const line = el('div', 'rw-line')
      const pct = round(s.health * 100) + '%'
      line.append(el('span', '', `${s.label} (${pct})`), el('b', '', s.health < 0.92 ? money(s.price) : 'Fresh'), el('small', '', s.state))
      svcBox.append(line)
    }
    const fullSvcBtn = button(svcList.length ? 'Full Service  ·  ' + money(svcSum) : 'Service up to date', () => {
      if (service(svcList.map((s) => s.id), p).ok) show(p, on)
    }, 'rw-main')
    fullSvcBtn.disabled = !svcList.length || svcSum > h.wallet.cash
    svcBox.append(fullSvcBtn)

    // Specialist Stage-3+ perk OR Shaya Shaya Black-Ops section.
    const extraBox = el('div', 'ws-extra')
    if (p.back) {
      extraBox.append(el('h3', 'rw-sec', 'Shaya Shaya Black-Ops'))
      const obOn = !!h.shop?.hasOverboost?.(v)
      const obCost = h.shop?.overboostCost?.(v, p.id) ?? 2200
      const obBtn = button(obOn ? 'Overboost Flash Active (+8% power, hot wear)' : 'Overboost Flash (+8% power)  ·  ' + money(obCost), () => {
        const res = h.shop?.flashOverboost?.(v, h.wallet, p.id)
        if (res?.ok) { syncBuildTune(); recordVisit(p); h.cue?.('repair'); h.showCallout('Overboost Flash', '+8% power mapped — watch engine heat & oil!', 'gold', 3.5); show(p, on) }
        else h.say('Need ' + money(obCost) + ' for Overboost Flash', 3)
      })
      obBtn.disabled = obOn || obCost > h.wallet.cash
      const scCost = h.shop?.scrubPrice?.(p.id) ?? 1800
      const scBtn = button('Quick Respray + Plate Scrub  ·  ' + money(scCost), () => {
        if (scrub(p).ok) { h.closePanel() }
      })
      scBtn.disabled = scCost > h.wallet.cash
      extraBox.append(obBtn, scBtn)
    } else if (sp) {
      extraBox.append(el('h3', 'rw-sec', 'Specialist Stage-3+ Perk'))
      const curPerk = h.shop?.perkOf?.(v)
      const hasThis = curPerk?.id === sp.perk.id
      const perkCost = h.shop?.perkCost?.(v, p.id) ?? 4500
      const perkBtn = button(
        hasThis ? `Fitted: ${sp.perk.name}` : (h.build.stage ?? 0) < 3 ? `Needs Stage 3 Engine: ${sp.perk.name}` : `Fit ${sp.perk.name}${perkCost ? '  ·  ' + money(perkCost) : '  ·  Free (Family)'}`,
        () => {
          const res = h.shop?.fitPerk?.(v, p.id, h.build, h.wallet)
          if (res?.ok) { syncBuildTune(); recordVisit(p); h.cue?.('repair'); h.showCallout(p.name, sp.perk.name + ' fitted!', 'gold', 3.5); show(p, on) }
        },
      )
      perkBtn.disabled = hasThis || (h.build.stage ?? 0) < 3 || perkCost > h.wallet.cash
      extraBox.append(el('p', 'rw-none', sp.perk.desc), perkBtn)
      if (h.shop?.hasOverboost?.(v)) {
        extraBox.append(button('Remove Shaya Shaya Overboost Flash (Free)', () => {
          h.shop.clearOverboost(v)
          syncBuildTune()
          h.say('Overboost flash cleared back to safe map', 3)
          show(p, on)
        }))
      }
    }

    const actions = el('div', 'rw-actions'), work = button(!list.length ? 'Nothing broken' : !on.size ? 'Tick what must be done' : 'Do the work  ·  ' + money(sum), () => { doWork(p, list.filter((j) => on.has(j.id)), sum) }, 'rw-main')
    work.disabled = !on.size || !list.length || short > 0
    actions.append(work, button('Tune & Dyno', () => { h.closePanel(); h.openCustomizer('tune') }), button('Drive on', h.closePanel))
    h.panel(where(p), [
      el('p', '', intro),
      ...(list.length ? [rows] : [el('p', 'rw-none', 'Bodywork and running gear look straight.')]),
      ...(short > 0 && on.size ? [el('p', 'rw-none', 'You are ' + money(short) + ' short. Leave something for next time.')] : []),
      svcBox,
      extraBox,
      actions,
    ])
    h.board = 'workshop'
  }
  function doWork(p, jobs, sum) {
    if (!jobs.length || !h.charge(sum, p.name + ': repairs', 'repairs')) return
    const botched = p.back && h.random() < BOTCH ? jobs[floor(h.random() * jobs.length)] : null, half = botched && !botched.id.startsWith('window') ? botched : null
    put(mend(now(), jobs.map((j) => j.id), { half: half?.id }))
    keep()
    recordVisit(p)
    h.cue('repair')
    h.closePanel()
    const left = bill(now(), 0).length
    h.showCallout(p.name, half ? 'The ' + half.label.toLowerCase() + (/s$/.test(half.label) ? ' are' : ' is') + ' only half done' : left ? 'Done, as far as it was paid for' : 'Good as new', half ? 'red' : 'gold', 3)
    if (half) h.say('“It is fine, my friend. It will settle.”', 4)
  }

  // ---- interactive Dyno Pull loop ---------------------------------------------------------------------------
  function stopDyno() {
    if (dynoRaf && typeof cancelAnimationFrame === 'function') cancelAnimationFrame(dynoRaf)
    dynoRaf = 0
    dynoRunner?.stop?.()
  }
  function renderDynoHost(fromBuild, toBuild) {
    if (!dynoHost) return
    dynoHost.innerHTML = dynoPanel(fromBuild, toBuild, dynoRunner?.snapshot?.() ?? null)
    const btn = dynoHost.querySelector('[data-dyno]')
    if (btn) btn.onclick = () => startDyno(toBuild, fromBuild)
  }
  function startDyno(toBuild, fromBuild = toBuild) {
    stopDyno()
    dynoRunner = createDynoRunner(toBuild, fromBuild)
    const snap = dynoRunner.start()
    renderDynoHost(fromBuild, toBuild)
    h.cue?.('repair')
    if (typeof requestAnimationFrame === 'function') {
      dynoLastMs = 0
      const step = (ms) => {
        dynoRaf = 0
        if (!dynoRunner) return
        const dt = dynoLastMs ? min(0.08, (ms - dynoLastMs) / 1000) : 1 / 60
        dynoLastMs = ms
        const cur = dynoRunner.step(dt)
        renderDynoHost(fromBuild, toBuild)
        if (cur.active) dynoRaf = requestAnimationFrame(step)
        else if (cur.done) h.backfire?.(0.55)
      }
      dynoRaf = requestAnimationFrame(step)
    }
    return snap
  }

  // ---- the Tune tab of F3 -----------------------------------------------------------------------------------
  let trying = null, touched = ''
  const html = (cls, text) => { const d = el('div', cls); d.innerHTML = text; return d }
  function tuneTab(box) {
    const b = h.build, place = near(), able = !!place && !h.job && !h.bust && chase.heat <= 0 && !(h.wreck > 0) && car.speed < 1, shop = h.shop
    const isBack = !!place?.back
    if (!isBack) salvageMode = false
    const priceOpts = place && !place.hide ? { shopId: place.id, salvaged: isBack && salvageMode } : null
    const redraw = () => { const n = h.$('customizer').querySelector('.rw-cust-body')?.scrollTop ?? 0; h.renderCustomizer(); const to = h.$('customizer').querySelector('.rw-cust-body'); if (to) to.scrollTop = n }
    if (trying?.vehicle !== b.vehicle) { trying = null; stopDyno() }
    const baseSliders = cleanSliders(b.sliders ?? tunes.sliders(b.vehicle))
    const baseView = { ...b, sliders: baseSliders }
    const t = trying ? { ...trying, sliders: cleanSliders(trying.sliders ?? baseSliders) } : { ...baseView, sliders: { ...baseSliders } }

    const sp = place?.specialty, loy = place?.id && !place.hide ? shop.loyalty?.(place.id) : null
    const headerNote = able
      ? `${place.name}${sp ? ` · ${sp.label} (−15%)` : ''}${loy?.tier ? ` · ${loy.label} (−${round(loy.cut * 100)}%)` : ''}${isBack ? ' · Back-street bench' : ''}`
      : 'Tuning is done standing still at a workshop, a panel beater or a hideout. Here you can only look.'
    box.append(el('p', 'ws-note', headerNote))

    if (able && isBack) {
      const salvBtn = button(salvageMode ? `Salvaged Parts ON (${round(SALVAGE_SHARE * 100)}% cost, 2× wear)` : 'Use Salvaged Parts (45% cost, 2× wear)', () => {
        salvageMode = !salvageMode
        redraw()
      }, salvageMode ? 'rw-cust-fire' : '')
      box.append(salvBtn)
    }

    const sets = html('', shelf(tunes, 'setup', baseView))
    sets.onclick = (e) => {
      const x = e.target.closest('button')
      if (x?.dataset.keep) { tunes.keep('setup', b.vehicle, +x.dataset.keep, baseView, { sliders: baseSliders }); redraw() }
      else if (x?.dataset.fit) {
        if (!able) return h.say('At a workshop or a hideout, standing still', 3)
        fitted(tunes.fit('setup', b.vehicle, +x.dataset.fit, baseView, { owns: (k, l) => shop.owns(b.vehicle, k, l) }))
        trying = null
        redraw()
      }
    }
    sets.onchange = (e) => { if (e.target.dataset.name !== undefined) { tunes.name('setup', b.vehicle, +e.target.dataset.name, e.target.value); redraw() } }
    // Typing a name must not steer the car or open a page.
    sets.onkeydown = sets.onkeyup = (e) => e.stopPropagation()
    box.append(sets)

    const changed = TUNE_ROWS.filter((k) => (t[k] ?? 0) !== (b[k] ?? 0))
    const slidersChanged = !sameSliders(t.sliders, baseSliders)
    const cost = changed.reduce((n, k) => n + shop.price(b.vehicle, k, t[k] ?? 0, priceOpts), 0)
    for (const k of TUNE_ROWS) {
      const row = el('div', 'rw-cust-row'), ctrl = el('div', 'rw-cust-ctrl'), level = t[k] ?? 0, price = shop.price(b.vehicle, k, level, priceOpts)
      const isSpecPart = !!sp?.parts?.includes(k)
      const label = el('span', '', PART_LABELS[k] + (isSpecPart ? ' ★' : ''))
      const turn = (dir) => () => {
        const n = PARTS[k].length
        for (let d = 1; d <= n; d++) { const i = (level + dir * d + n * d) % n; if (crime.unlocked(k, i)) { trying = { ...t, [k]: i }; touched = k; stopDyno(); break } }
        redraw()
      }
      ctrl.append(button('‹', turn(-1)), el('b', changed.includes(k) ? 'new' : '', (partName(b.vehicle, k, level) ?? level) + (price > 0 ? '  ·  ' + money(price) : '')), button('›', turn(1)))
      const lock = k === 'stage' && crime.lock(k, 3)
      if (lock) label.append(el('small', '', ' Stage 3: five jobs for a crew, or a captain beaten'))
      row.append(label, ctrl)
      box.append(row)
      if (k === touched && PART_ABOUT[k]) box.append(el('p', 'ws-note', PART_ABOUT[k][level]))
    }

    // 6 Fine-Tuning Sliders.
    box.append(el('h3', 'rw-sec', 'Fine-Tuning Sliders'))
    const slBox = html('', sliderRows(t.sliders, baseSliders))
    slBox.oninput = (e) => {
      const id = e.target?.dataset?.slider
      if (!id) return
      const nextSl = cleanSliders({ ...t.sliders, [id]: Number(e.target.value) })
      trying = { ...t, sliders: nextSl }
      stopDyno()
      redraw()
    }
    slBox.onclick = (e) => {
      if (e.target?.closest?.('[data-slider-reset]')) {
        trying = { ...t, sliders: { ...DEFAULT_SLIDERS } }
        stopDyno()
        redraw()
      }
    }
    slBox.onkeydown = slBox.onkeyup = (e) => e.stopPropagation()
    box.append(slBox)

    // Performance readout + interactive Dyno Pull & before/after ghost curve overlay.
    box.append(html('', figures(baseView, t)))
    dynoHost = el('div', 'ws-dyno-host')
    renderDynoHost(baseView, t)
    box.append(dynoHost)
    if (hint(t)) box.append(el('p', 'ws-note', hint(t)))

    if (!changed.length && !slidersChanged) return
    const foot = el('div', 'ws-foot'), fit = button(cost ? 'Fit it  ·  ' + money(cost) : 'Apply tune', () => {
      const stillPlace = near()
      const stillAble = !!stillPlace && !h.job && !h.bust && chase.heat <= 0 && !(h.wreck > 0) && car.speed < 1
      if (!stillAble) return h.say('At a workshop or a hideout, standing still', 3)
      const opts = !stillPlace.hide ? { shopId: stillPlace.id, salvaged: !!stillPlace.back && salvageMode } : null
      const total = changed.reduce((n, k) => n + shop.price(b.vehicle, k, t[k], opts), 0)
      if (total > h.wallet.cash) return h.say('Need ' + money(total) + ' for that', 3)
      for (const k of changed) if (shop.price(b.vehicle, k, t[k], opts) > 0 && !shop.buy(b.vehicle, k, t[k], h.wallet, opts).ok) return h.say('Need ' + money(total) + ' for that', 3)
      if (slidersChanged) tunes.setSliders(b.vehicle, t.sliders)
      recordVisit(stillPlace)
      trying = null
      stopDyno()
      fitted({ build: t, changed: true, missing: [] }, slidersChanged && !changed.length ? 'Fine-tune applied' : 'Fitted')
      redraw()
    }, 'rw-cust-fire')
    fit.disabled = !able || cost > h.wallet.cash
    foot.append(fit, button('Put it back', () => { trying = null; stopDyno(); redraw() }, 'ws-back'))
    box.append(foot)
  }
  // The top of the Look tab of F3: three looks for this car, and its number plate.
  function lookTab(box) {
    const b = h.build, c = h.controls, extra = () => ({ glowMode: c.glowMode, prov: c.plateProv, text: c.plateText })
    const sets = html('', shelf(tunes, 'look', b))
    sets.onclick = (e) => {
      const x = e.target.closest('button')
      if (x?.dataset.keep) tunes.keep('look', b.vehicle, +x.dataset.keep, b, { extra: extra() })
      else if (x?.dataset.fit) {
        const r = tunes.fit('look', b.vehicle, +x.dataset.fit, b, { owns: (k, l) => h.shop.owns(b.vehicle, k, l) })
        if (!r) return
        if (r.extra) { Object.assign(c, { glowMode: r.extra.glowMode, plateProv: r.extra.prov, plateText: r.extra.text }); h.persistControls() }
        fitted({ ...r, changed: true }, 'Looks')
      } else return
      h.renderCustomizer()
    }
    sets.onchange = (e) => { if (e.target.dataset.name !== undefined) { tunes.name('look', b.vehicle, +e.target.dataset.name, e.target.value); h.renderCustomizer() } }
    sets.onkeydown = sets.onkeyup = (e) => e.stopPropagation()
    const row = el('div', 'rw-cust-row'), ctrl = el('div', 'rw-cust-ctrl'), turn = (d) => () => { c.plateProv = PROVINCE_CODES[(PROVINCE_CODES.indexOf(c.plateProv) + d + PROVINCE_CODES.length) % PROVINCE_CODES.length]; h.persistControls(); h.plateUp(); h.renderCustomizer() }
    ctrl.append(button('‹', turn(-1)), el('b', '', PROVINCES[c.plateProv]), button('›', turn(1)))
    row.append(el('span', '', 'Plate'), ctrl)
    const name = html('tv-name', 'Number'), input = el('input')
    Object.assign(input, { value: c.plateText, maxLength: 8, placeholder: 'KX 24 FT', spellcheck: false, autocomplete: 'off' })
    input.setAttribute('aria-label', 'Number plate, eight letters or figures at most')
    input.onkeydown = input.onkeyup = (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur() }
    input.onchange = () => { c.plateText = cleanPlate(input.value); input.value = c.plateText; h.persistControls(); h.plateUp() }
    name.append(input)
    box.append(sets, row, name)
  }
  function fitted(r, what = 'Fitted') {
    if (!r) return
    if (r.changed) {
      const was = letterOf(h.build)
      Object.assign(h.build, r.build)
      if (r.build?.sliders) tunes.setSliders(h.build.vehicle, r.build.sliders)
      syncBuildTune()
      h.rebuildPlayerCar()
      h.cue('repair')
      const is = letterOf(h.build)
      h.say(is !== was ? 'Class ' + was + ' to class ' + is : what === 'Looks' ? 'A new face' : what, 3)
    }
    if (r.missing.length) h.say('Not on: ' + r.missing.map((m) => PART_LABELS[m.part] + ' ' + (partName(h.build.vehicle, m.part, m.level) ?? '')).join(', ') + '. You do not own it for this car', 5)
  }

  // ---- the hooks --------------------------------------------------------------------------------------------
  function tickFatigue(dt) {
    if (!mine() || h.travelling || h.wreck > 0) return
    const v = h.build.vehicle
    const wheelSum = wear.parts.wheels.reduce((n, w) => n + w, 0)
    const potholeHit = max(0, wheelSum - lastWheelSum)
    lastWheelSum = wheelSum
    const sliders = cleanSliders(h.build.sliders)
    const res = stepFatigue(now(), dt, {
      rpm: car.rpm ?? 0,
      speed: car.speed ?? 0,
      gas: car.gas ?? 0,
      brake: car.brake ? 1 : 0,
      boost: !!car.fire,
      slip: car.slip ?? 0,
      handbrake: !!car.handbrake,
      spinning: !!h.spinning,
      pothole: potholeHit,
      overboost: !!h.shop?.hasOverboost?.(v),
      boostTrim: sliders.boostTrim,
      salvaged: (h.shop?.wearRate?.(v, h.build) ?? 1) > 1,
      perk: h.shop?.perkOf?.(v)?.id ?? '',
      rand: h.random ? h.random() : 1,
    })
    wear.parts.oil = res.state.oil
    wear.parts.pads = res.state.pads
    wear.parts.tread = res.state.tread
    if (res.blowout) {
      wear.parts.wheels = res.state.wheels
      car.flat = max(car.flat ?? 0, 26)
      h.showCallout('Tyre Blowout!', 'Rear tread shredded — limp to a workshop for fresh tyres', 'red', 4)
      h.cue?.('part-broken')
    } else if (res.warnings.length) {
      const msg = {
        'oil-low': 'Engine oil running low — book a workshop service soon',
        'hood-smoke': 'Bonnet smoking! Engine oil is spent — service immediately',
        'pads-fade': 'Brake pads glazed — expect brake fade until serviced',
        'tread-bald': 'Tyres bald — wet grip is shot and blowout risk is rising',
      }[res.warnings[0]]
      if (msg) h.say?.(msg, 4, { key: 'fatigue' })
    }
  }
  function frame(dt) {
    if (h.wreck > 0) wrecking = true
    else if (wrecking) { wrecking = false; if (mine()) { if (h.chaseWrecked) keep(); else towed() } }
    if (story) return
    if (owed) { owed = false; towed() }
    if (lent !== h.borrowed) { lent = h.borrowed; lentTape = false }
    tickFatigue(dt)
    if ((since += dt) > SAVE) { since = 0; if (h.wreck <= 0 || h.wreck === null) keep() }
    if ((look += dt) < 0.4) return
    if (!h.job && !h.borrowed) was = now()
    around(look)
    look = 0
  }
  const marks = places.map((p) => ({ x: p.x, z: p.z, colour: p.back ? STREET : GOLD, r: 4.2, edge: false }))
  function page() {
    const out = [], v = h.build.vehicle, list = bill(now(), v, { cut: cut() }), svcList = serviceBill(now(), v, { cut: cut(), all: true }), head = el('div', 'ws-car')
    const { drive, line } = about(v)
    head.innerHTML = badge(letterOf(h.build))
    const words = el('div')
    words.append(el('strong', '', vehicles[v].name), el('small', '', drive + '. ' + line))
    head.append(words)
    out.push(head)
    out.push(...(h.features.get('mastery')?.card?.() ?? []))
    out.push(el('h3', 'rw-sec', 'Mechanical Health'))
    for (const s of svcList) {
      const row = el('div', 'rw-line')
      row.append(el('span', '', s.label), el('b', '', round(s.health * 100) + '%'), el('small', '', s.state + (s.health < 0.92 ? '  ·  ' + money(s.price) + ' at a workshop' : '')))
      out.push(row)
    }
    const perk = h.shop?.perkOf?.(v)
    if (perk) {
      const row = el('div', 'rw-line open')
      row.append(el('span', '', 'Specialist Perk: ' + perk.name), el('b', '', 'Fitted'), el('small', '', perk.desc))
      out.push(row)
    }
    if (h.shop?.hasOverboost?.(v)) {
      const row = el('div', 'rw-line')
      row.append(el('span', '', 'Shaya Shaya Overboost Flash'), el('b', '', '+8%'), el('small', '', 'Higher engine heat and oil wear'))
      out.push(row)
    }
    if ((h.shop?.wearRate?.(v, h.build) ?? 1) > 1) {
      const row = el('div', 'rw-line')
      row.append(el('span', '', 'Salvaged Parts Fitted'), el('b', '', '2× wear'), el('small', '', 'Replace with genuine parts at a legit workshop'))
      out.push(row)
    }
    out.push(el('h3', 'rw-sec', 'What is broken'))
    if (!list.length) out.push(el('p', 'rw-none', 'Nothing. Not a scratch worth paying for.'))
    for (const j of list) { const row = el('div', 'rw-line'); row.append(el('span', '', j.label), el('b', '', money(j.price)), el('small', '', j.state + ', at workshop prices')); out.push(row) }
    if (list.length) {
      const no = why({ still: car.speed < 1 }), b = button('Patch it here  ·  ' + money(h.fixCost()), () => { patch({ still: true }); h.features.get('papers').redraw() })
      b.disabled = !!no
      out.push(b, el('p', 'rw-none', no || 'Tape and wire: 35% off the damage, once, until a real repair.'))
    }
    out.push(el('h3', 'rw-sec', 'Specialist Workshops & Panel Beaters'))
    for (const p of [...places].sort((a, b) => from(a) - from(b)).slice(0, 6)) {
      const b = button('', () => { h.setGps(where(p), p.x, p.z); h.closePanel() }, 'ws-place')
      const loy = h.shop?.loyalty?.(p.id)
      const sub = p.back
        ? 'Half-price repairs, Salvaged Parts, Overboost & Respray/Plate Scrub'
        : `${p.specialty?.label ?? 'Full workshop'} (−15%)${loy?.tier ? ` · ${loy.label} −${round(loy.cut * 100)}%` : ''}`
      b.append(el('strong', '', where(p)), el('small', '', sub), el('b', '', (from(p) / 1000).toFixed(1) + ' km'))
      out.push(b)
    }
    return out
  }
  const api = {
    // The set-ups he has kept for this car, for a start panel; use(i) puts one on.
    sets: () => (h.borrowed ? [] : tunes.list('setup', h.build.vehicle).map((s, i) => s && { i, name: s.name, on: tunes.now('setup', h.build.vehicle, h.build) === i }).filter(Boolean)),
    use: (i) => fitted(tunes.fit('setup', h.build.vehicle, i, h.build, { owns: (k, l) => h.shop.owns(h.build.vehicle, k, l) })),
    patch, why, near, show, forecourt, tuneTab, lookTab, tunes, page, service, scrub,
    fatigue: () => fatigueEffects(now(), { wet: h.wet ?? 0 }),
    fitSliders(sliders) {
      if (!mine()) return null
      const clean = tunes.setSliders(h.build.vehicle, sliders)
      syncBuildTune()
      return clean
    },
    dynoStart: (toBuild = h.build, fromBuild = h.build) => startDyno(toBuild, fromBuild),
    dynoStep: (dt) => dynoRunner?.step?.(dt) ?? null,
    get patched() { return now().patched },
    // He sits in another car of his own now (world.js changeCar): it has the knocks he left it with.
    changed() {
      if (!mine()) return
      const s = book.of(h.build.vehicle)
      put(s.damage >= 0.95 || s.engine >= 1 ? eased(s) : s)
      syncBuildTune()
    },
    get state() { return now() },
    put,
    frame,
    began(job) {
      // Some starts put a fresh car on the line (the dash): what was broken is still broken afterwards.
      if (was && mine() && car.damage < was.damage - 0.01) held = was
    },
    ended() {
      if (!held || h.borrowed) return
      const a = held, b = now(), m = (x, y) => max(x, y), lo = (x, y) => min(x, y)
      held = null
      put({
        ...a,
        damage: m(a.damage, b.damage), engine: m(a.engine, b.engine), tank: m(a.tank, b.tank), suspension: m(a.suspension, b.suspension),
        wheels: a.wheels.map((w, i) => m(w, b.wheels[i])),
        doors: { left: m(a.doors.left, b.doors.left), right: m(a.doors.right, b.doors.right) },
        windows: { left: a.windows.left || b.windows.left, right: a.windows.right || b.windows.right },
        oil: lo(a.oil, b.oil), pads: lo(a.pads, b.pads), tread: lo(a.tread, b.tread),
      })
    },
    heard(name) {
      if (story || (name !== 'part-damaged' && name !== 'part-broken') || h.deeds.count(FIRST)) return
      h.deeds.add(FIRST)
      h.say('What breaks now stays broken, on this car, until somebody mends it. Workshops are the yellow dots on the map, panel beaters the orange ones. F10, My car', 9, { level: 'story' })
    },
    save: keep,
    dispose() {
      stopDyno()
      keep()
      for (const m of Object.values(boards)) if (m) { h.scene.remove(m); m.geometry.dispose(); m.material.map.dispose(); m.material.dispose() }
    },
  }
  if (story) return api
  return Object.assign(api, {
    // He sits in another of his own cars: what is broken on that one (world.js takeCar).
    swapped() {
      const s = book.of(h.build.vehicle)
      put(s.damage >= 0.95 || s.engine >= 1 ? eased(s) : s)
      syncBuildTune()
    },
    marks() {
      places.forEach((p, i) => { marks[i].x = p.x; marks[i].z = p.z })
      return marks
    },
    map(g, { X, Y }) {
      g.font = '700 12px Space, sans-serif'
      g.lineWidth = 4
      g.strokeStyle = '#061020'
      // Every one has its dot; only the nearest of each kind its name, or Johannesburg would be one word on top of another.
      for (const p of [nearest(false), nearest(true)]) {
        if (p.id === 'maseko' && h.features.get('legacy')?.rules?.has?.('lease')) continue
        const text = p.back ? 'Shaya Shaya' : p.name
        g.fillStyle = p.back ? STREET : GOLD
        g.strokeText(text, X(p.x) + 9, Y(-p.z) + 4)
        g.fillText(text, X(p.x) + 9, Y(-p.z) + 4)
      }
    },
    menu({ setting, action }) {
      const p = nearest(), no = why()
      return [{ group: 'Services', first: true, rows: [
        setting('Roadside patch', no ? (no === 'Nothing to patch' ? 'No need' : no.split('.')[0]) : money(h.fixCost()), () => { patch() }),
        action('Nearest workshop', p.name + '  ·  ' + (from(p) / 1000).toFixed(1) + ' km', () => { h.setGps(where(p), p.x, p.z); h.closePanel() }),
        action('My car', letterOf(h.build), () => { h.features.get('papers').open('My car') }),
      ] }]
    },
    papers: () => [{ tab: 'My car', at: 12, body: page }],
  })
}
