// Auntie Palesa on the screen (rules: lessons.js): how things stand twice a second, the card where the first keys were,
// the switch in the menu, and the page with every key in the Papers (keymap.js).
import { createLessons, PAY, ALL_PAY, BAG } from './lessons.js'
import { capOf, keyGroups } from './keymap.js'

const { hypot, sin, cos, abs } = Math
const LOOK = 0.5, SAID = 2.6 // seconds between two looks; seconds the card stays when it is done
const RIGHT = ['There you go.', 'See? Not so hard.', 'Yes. Like that.', 'Eventually.', 'I have seen worse.']

export function createLessonsLife(h) {
  const { el, car, money } = h
  const keysPage = (tutor) => () => {
    const out = [], grid = el('div', 'rw-keys')
    if (tutor?.on) out.push(el('p', '', (tutor.all ? 'Auntie Palesa has nothing left to teach you. She did not say it that nicely.' : 'Lessons done: ' + tutor.count + ' of ' + tutor.total + '. Each pays ' + money(PAY) + '. They come by themselves; to stop them: menu, Services, Lessons.') + (tutor.stage2Count ? ' Stage-2 mid-game lessons: ' + tutor.stage2Count + ' of ' + tutor.stage2Total + '.' : '')))
    for (const g of keyGroups()) {
      const box = el('div')
      box.append(el('h3', '', g.name))
      for (const k of g.keys) { const r = el('p'), cap = el('kbd', '', k.cap); r.append(cap, el('span', '', k.does)); box.append(r) }
      grid.append(box)
    }
    out.push(grid)
    return out
  }
  if (h.mission) return { papers: () => [{ tab: 'Keys', at: 80, body: keysPage(null) }] }

  const tutor = createLessons(h.storage, { played: h.played }), card = h.$('hint')
  let look = 0, ready = false, said = 0, idle = 0, stuck = 0, hiding = -99, slid = 0
  const press = (...codes) => codes.some((c) => h.keys.has(c))
  // Is somebody standing in front of him who could move? Not for a red robot: that queue has a reason.
  function ahead() {
    const t = h.traffic, fx = sin(car.h), fz = -cos(car.h), red = h.robot && ['red', 'hold', 'amber'].includes(h.robot.code)
    let near = 99, still = false
    for (let i = 0; i < t.n; i++) {
      const dx = t.x[i] - car.x, dz = t.z[i] - car.z, f = dx * fx + dz * fz
      if (f > 2 && f < near && f < 60 && abs(dx * cos(car.h) + dz * sin(car.h)) < 2.4) { near = f; still = abs(t.v[i]) < 2 }
    }
    return { alone: near > 45, blocked: !red && near < 16 && still && car.speed < 5 }
  }
  const unread = () => !!h.cases.inbox?.some((m) => !m.read)
  const waiting = (taxi) => {
    const at = taxi.post?.kerb, r = at && hypot(at.x - car.x, at.z - car.z) < 30 ? null : taxi.ranks.find((x) => hypot(x.x - car.x, x.z - car.z) < 260)
    return r ? taxi.queueAt(r) : 0
  }
  function state() {
    const part = (id) => h.features.get(id), taxi = part('taxi'), kss = part('kss')?.side, night = h.nightOut
    const fleet = part('fleet'), spin = part('spinshow'), ws = part('workshop'), crime = h.crime
    const dynoOpen = !!(ws && ((h.build?.stage ?? 0) > 0 || (h.build?.turbo ?? 0) > 0 || (h.build?.gears ?? 0) > 0))
    const spinPitch = !!(spin?.near?.() ?? spin?.active)
    const corkboardOpen = (h.cases?.inv?.file ?? 0) > 0
    const tacticalOwned = !!(h.tactical?.owned?.length || h.tactical?.equipped)
    const fleetOpen = !!(fleet?.open && !(fleet.fleet?.taxis?.length))
    const contractsOpen = !!(crime && (crime.rank?.('syndicate') >= 5 || crime.rank?.('inkabi') >= 5) && !crime.contract)
    return {
      speed: car.speed, tank: car.tank, damage: h.wallet.cash >= h.fixCost() ? car.damage : 0, turning: press('KeyA', 'KeyD', 'ArrowLeft', 'ArrowRight'), stuck, idle, minutes: h.played / 60, heat: h.chase.heat, ...ahead(),
      asking: !!h.robots.asking && car.speed < 2, shop: car.speed < 3 && !!night?.marks.some((m) => hypot(m.x - car.x, m.z - car.z) < 26), scene: car.speed < 6 && h.moments.live.some((m) => !m.filmed && hypot(m.x - car.x, m.z - car.z) < 20),
      hideout: h.now - hiding < 12, dark: ['dark', 'flash'].includes(h.robot?.code) && h.robot.gap < 45, texts: unread(), radio: h.radio, slow: h.slowmo.state.meter, night: h.night > 0.65,
      // On the way there: at the rank itself the marshal is already asking where to.
      queue: taxi && !taxi.load && h.build.vehicle === 0 ? waiting(taxi) : 0, tasks: part('goals')?.left ?? 0, owed: h.licence.owed(h.played).length, carrying: !!night?.inv?.list().length,
      racer: !!part('streetracers')?.near?.some((n) => n.state === 'company'), kss: !!kss?.joined && !kss.summary().jobs,
      dynoOpen, spinPitch, corkboardOpen, tacticalOwned, fleetOpen, contractsOpen,
      busy: !!(h.job || h.bust || h.travelling || h.cutting || h.prompts.asking || h.will.call || h.will.active || h.free.active || h.ask || h.wreck || h.zones.state.active || h.nightOut?.open),
    }
  }
  function show(lesson) {
    const cap = el('kbd', '', lesson.cap ?? capOf(lesson.key))
    card.replaceChildren(el('strong', '', 'Auntie Palesa'), cap, el('span', '', lesson.text))
    card.className = 'lesson'
    card.hidden = false
    said = 0
  }
  function did(name) {
    if (!ready && name.startsWith('key:')) return
    for (const d of tutor.did(name)) {
      h.pay(d.pay, d.card ? 'Lesson learnt' : 'You knew that one already', 'other')
      if (d.card) {
        card.replaceChildren(el('strong', '', 'Auntie Palesa'), el('kbd', '', '✓'), el('span', '', RIGHT[tutor.count % RIGHT.length] + ' ' + money(d.pay)))
        card.className = 'lesson done'
        said = SAID
        h.playToneFX('chime', 0.6)
      }
      if (d.all) {
        // What does not fit any more he gets in money.
        const got = BAG.filter(([id]) => (h.nightOut?.inv?.add(id, 1, h.build.vehicle) ?? 0) > 0).map(([, name]) => name)
        h.pay(ALL_PAY, 'All lessons done', 'other')
        h.cards.honour('Not a tourist any more', money(ALL_PAY) + (got.length ? ' and a bag: ' + got.join(', ') : ''), 'mint', 6)
        h.say('Auntie Palesa: “You drive now. I did not say well.”', 7, { level: 'story' })
      }
    }
  }
  const onKey = (e) => { if (e.type === 'keydown' && !e.repeat) did('key:' + e.code) }
  globalThis.addEventListener?.('keydown', onKey, true)
  const stop = h.deeds.on((name) => did(name))

  return {
    tutor, state,
    heard(name) {
      // A hoot is no deed, and the phone keeps its key to itself: they are heard here.
      if (name === 'hoot') did('hoot')
      if (name === 'hideout-near') hiding = h.now
    },
    began(job) { if (job.from === 'taxi') did('taxi-load'); if (job.police) did('kss-began') },
    frame(dt) {
      // The first card, with the keys to drive, comes from world.js and goes once he is driving.
      if (!ready) { if (!card.hidden) return; ready = true }
      if (said > 0 && (said -= dt) <= 0) card.hidden = true
      stuck = press('KeyW', 'ArrowUp') && car.speed < 0.8 && !h.bust ? stuck + dt : 0
      if (abs(car.slip ?? 0) > 0.2 && car.speed > 9 && !car.air) { if ((slid += dt) > 0.5) did('drifted') } else slid = 0
      if ((look -= dt) > 0) return
      look = LOOK
      idle = h.job || h.gps || h.chase.heat > 0 ? 0 : h.quiet() ? idle + LOOK : idle
      if (!tutor.on || said > 0) return
      if (h.slowmo.state.on) did('slowmo-on')
      if (car.speed < 1 && h.robot && ['dark', 'flash'].includes(h.robot.code) && h.robot.gap < 30) did('stopped-at-dark')
      if (tutor.now?.id === 'phone' && !unread()) did('phone-read')
      if (said > 0) return
      const news = tutor.frame(LOOK, state())
      if (news?.type === 'show') show(news.lesson)
      else if (news) card.hidden = true
    },
    menu: ({ setting }) => [{ group: 'Services', rows: [setting('Lessons from Auntie Palesa', tutor.on ? (tutor.all ? 'all done' : 'on') : 'off', () => { tutor.on = !tutor.on; if (!tutor.on) card.hidden = true })] }],
    papers: () => [{ tab: 'Keys', at: 80, body: keysPage(tutor) }],
    dispose() { stop(); globalThis.removeEventListener?.('keydown', onKey, true) },
  }
}
