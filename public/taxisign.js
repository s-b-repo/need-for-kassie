// The signwriter, and the taxi as he leaves it (taxidress.js has what he sells and what each piece does): his counter at
// a big rank, the words on the taxi in the world, and what a wall of speakers brings at night.
//
//   const sign = createSignwriter(h, work)     work: what taxiwork.js lends it
//   sign.dress                                 taxidress.js
//   sign.mood()                                the mood the next load gets in with, mud on the doors and all
//   sign.others(mesh, id)                      somebody else's taxi: the colours of his association, a board and a slogan
//   sign.remark(tell)                          what they say about it once they sit, now and then
//   sign.row(row)                              his line on the job board
//   sign.frame(dt)
import { paints } from './model.js'
import { ASSOCIATIONS, CHAIR } from './taxiassoc.js'
import { BOARDS, FRONTS, SLOGANS, LEGEND_SLOGANS, GEAR, SOUND, COMFORT, PAINT, HAPPY, createDress } from './taxidress.js'

const { floor, hypot, round } = Math
// After ten at night a street of houses hears a big system: seconds until somebody phones, and until KSS writes it down.
const NIGHT = { from: 22, to: 5, step: 2, near: 130, call: 25, bill: 50, fine: 300 }
const FAST = 'Follows the way'
const upper = (text) => (text ?? '').toUpperCase()

export function createSignwriter(h, work) {
  const { car, el, button, money, random } = h, { taxi, ranks } = work
  const dress = createDress(taxi.part('dress'), { changed: () => taxi.dirty() })
  const big = ranks.filter((r) => r.size > 1)

  // ---- on the taxi ------------------------------------------------------------------------------------------------
  let worn = null, words = '', lookIn = 0
  const text = () => { const l = work.load(); return l?.kind === 'mediator' || l?.kind === 'mini-mediator' ? 'PEACE' : l?.party ? 'CHARTER' : dress.rear() }
  function wear() {
    const signs = work.driving() ? h.mesh?.userData.signs : null
    if (!signs) { worn = null; return }
    const id = work.side(), rear = text(), now = [rear, dress.front, dress.slogan, id].join('|')
    if (h.mesh === worn && now === words) return
    worn = h.mesh
    words = now
    signs({ front: dress.front, rear, slogan: upper(dress.slogan), ...(id && { name: ASSOCIATIONS[id].name, colour: ASSOCIATIONS[id].colour }) })
  }
  const pick = (list) => list[floor(random() * list.length)]
  function others(mesh, id) {
    mesh.userData.signs?.({ rear: pick(BOARDS), slogan: upper(pick(SLOGANS)), name: ASSOCIATIONS[id].name, colour: ASSOCIATIONS[id].colour })
    return mesh
  }

  // ---- in the seats -----------------------------------------------------------------------------------------------
  const dirt = () => h.mesh?.userData.dirt?.() ?? 0
  const mood = () => dress.start(dirt()) + (h.features?.get('trade')?.washed ?? 0) // fresh from the car wash on the kerb
  function remark(tell) {
    if (dirt() > 0.6 && dress.seats < 1) return tell('dirty')
    const r = random()
    if (r < 0.22 && dress.seats) tell('seats')
    else if (r < 0.44 && dress.sound > 1 && h.radio) tell('loud')
    else if (r < 0.6 && dress.rack) tell('rack')
    else if (r < 0.74 && dress.bullbar) tell('bullbar')
    else if (r < 0.88 && dress.slogan) tell('slogan', { to: dress.slogan })
  }

  // ---- at night ---------------------------------------------------------------------------------------------------
  let still = null, billed = -1
  function noise(dt) {
    const late = h.hour >= NIGHT.from || h.hour < NIGHT.to, night = h.hour < NIGHT.to ? h.day - 1 : h.day
    if (!late || night === billed || dress.sound < NIGHT.step || !h.radio || !work.driving() || h.travelling || h.mission) { still = null; return }
    if (!still || hypot(still.x - car.x, still.z - car.z) > NIGHT.near) { const r = h.city.nearestRoad(car.x, car.z, 40, (e) => !e.dead); still = { x: car.x, z: car.z, t: 0, homes: r?.e.kind === 6 } }
    if (!still.homes) return
    const was = still.t
    still.t += dt
    if (was < NIGHT.call && still.t >= NIGHT.call) h.say('A light goes on: somebody phones KSS about your music. Drive on, or radio off: P', 7, { key: 'taxi-noise' })
    else if (was < NIGHT.bill && still.t >= NIGHT.bill) { billed = night; const paid = h.fine(NIGHT.fine, 'Music after ten'); h.say('Music after ten' + (paid ? '  ·  ' + money(paid) : '') + '. The whole street signed', 6, { key: 'taxi-noise' }) }
  }

  // ---- his counter ------------------------------------------------------------------------------------------------
  const has = (what, list) => (dress[what] ? dress[what] + ' of ' + list.length : 'None')
  function row(make) {
    const here = work.here(), at = here && big.includes(here)
    const near = big.map((r) => ({ r, d: hypot(r.x - car.x, r.z - car.z) })).sort((a, b) => a.d - b.d)[0]
    return near && make('The signwriter', at ? 'A name for the back window, a slogan, a sound system and seats. He works while you wait.' : 'He paints slogans and builds in sound and seats, at the big ranks: ' + big.map((r) => r.at).join(', ') + '.',
      at ? [['', 'Board: ' + (dress.board ?? 'the way')], ['', 'Sound: ' + has('sound', SOUND)], ['', 'Seats: ' + has('seats', COMFORT)]] : [['', near.r.name + ', ' + work.km(near.d)]], () => { if (at) counter(); else work.guide(near.r) })
  }
  function counter() {
    let slogan = dress.slogan
    const body = [], update = []
    const add = (title, about, ...more) => { body.push(el('h3', 'rw-sec', title), el('p', '', about), ...more) }
    // The back of the taxi, as it would stand in front of you at a robot.
    const pane = el('div', 'tx-show'), back = el('div', 'tx-back'), roof = el('span', 'roof'), glass = el('div', 'glass'), board = el('span'), plate = el('span', 'plate'), tail = el('div', 'tail'), said = el('strong'), id = work.side()
    back.style.setProperty('--paint', paints[h.build.paint] ?? '#ffffff')
    back.style.setProperty('--ink', h.build.paint === 5 || h.build.paint === 4 ? '#fdf3d8' : '#0d1526')
    back.setAttribute('aria-hidden', 'true')
    glass.append(board)
    tail.append(said)
    if (id) { plate.textContent = ASSOCIATIONS[id].name; plate.style.background = ASSOCIATIONS[id].colour } else plate.hidden = true
    back.append(roof, glass, plate, tail)
    pane.append(back)
    body.push(pane)
    update.push(() => { roof.textContent = [...dress.front].join(' '); board.textContent = dress.rear(); said.textContent = upper(slogan) })
    // A row of names, one of them chosen.
    const choice = (names, now, fn) => {
      const box = el('div', 'tx-picks')
      for (const name of names) {
        const b = button(name, () => { fn(name); show() }, 'tx-pick')
        update.push(() => b.setAttribute('aria-pressed', String(now() === name)))
        box.append(b)
      }
      return box
    }
    add('In the back window', 'As long as it says where you go, two out of three hands at the kerb are yours. With another name it is every second one.', choice([FAST, ...BOARDS], () => dress.board ?? FAST, (name) => dress.setBoard(name === FAST ? null : name)))
    add('On the roof', 'For whoever sees you coming.', choice(FRONTS, () => dress.front, (name) => dress.setFront(name)))
    const legendOpen = taxi.step >= 5 || (work.assocStanding?.() ?? 0) >= CHAIR
    const paint = button('', () => {
      if (!h.charge(PAINT, 'Signwriter: a slogan', 'people')) return
      dress.paint(slogan, { legend: legendOpen })
      taxi.save()
      h.stage.play('cash', 0.5, 1)
      show()
    })
    update.push(() => {
      const done = slogan === dress.slogan, broke = h.wallet.cash < PAINT
      paint.disabled = done || broke
      paint.textContent = done ? (slogan ? 'That is on it' : 'Choose one') : broke ? money(PAINT) + '  ·  Not enough money' : 'Paint it  ·  ' + money(PAINT)
    })
    add('A slogan', 'They get in with a smile: mood +' + HAPPY + ' from the start.', choice(SLOGANS, () => slogan, (name) => { slogan = name }), paint)
    if (legendOpen) add('Legend slogans', 'Earned as a Line legend or Vice-chair: mood +' + (HAPPY + 2) + ' from the start.', choice(LEGEND_SLOGANS, () => slogan, (name) => { slogan = name }))
    else add('Legend slogans', 'Reach Line legend (2 000 carried) or Vice-chair (90 standing) to unlock prestige slogans.')
    // Functional Signwriter gear: Roof Rack & Heavy Bullbar.
    const gearBtn = (g) => {
      const b = button('', () => {
        if (dress[g.id] || !h.charge(g.price, 'Signwriter: ' + g.name.toLowerCase(), 'people')) return
        dress.fit(g.id)
        taxi.save()
        h.stage.play('cash', 0.5, 1)
        h.thump?.(0.5)
        show()
      }), name = el('strong'), about = el('small'), facts = el('div')
      b.append(name, about, facts)
      update.push(() => {
        const owned = !!dress[g.id], broke = !owned && h.wallet.cash < g.price
        b.disabled = owned || broke
        name.textContent = g.name
        about.textContent = g.text
        facts.replaceChildren(h.tags([owned ? ['', 'Fitted'] : ['pay', money(g.price)], broke && ['risk', 'Not enough money']].filter(Boolean)))
      })
      return b
    }
    body.push(el('h3', 'rw-sec', 'Functional gear'), gearBtn(GEAR.rack), gearBtn(GEAR.bullbar))
    // The two that are built in, a step at a time.
    const steps = (what, list, does) => {
      const b = button('', () => {
        const next = dress.next(what)
        if (!next || !h.charge(next.price, 'Signwriter: ' + next.name.toLowerCase(), 'people')) return
        dress.build(what)
        taxi.save()
        h.stage.play('cash', 0.5, 1)
        h.thump?.(0.5)
        show()
      }), name = el('strong'), about = el('small'), facts = el('div')
      b.append(name, about, facts)
      update.push(() => {
        const n = dress[what], next = dress.next(what), broke = next && h.wallet.cash < next.price
        b.disabled = !next || broke
        name.textContent = next ? next.name : list.at(-1).name
        about.textContent = (n ? 'In it now: ' + list[n - 1].name.toLowerCase() + '. ' : '') + (next ? does(n + 1) : 'There is nothing above it.')
        facts.replaceChildren(h.tags([next && ['pay', money(next.price)], ['', n + ' of ' + list.length], broke && ['risk', 'Not enough money']].filter(Boolean)))
      })
      return b
    }
    body.push(el('h3', 'rw-sec', 'Built in'),
      steps('sound', SOUND, (n) => 'A queue fills ' + 3 * n + ' % faster, and the radio lifts the mood by up to ' + (8 + n) + '.' + (n >= NIGHT.step ? ' After ten at night the houses hear it too.' : '')),
      steps('seats', COMFORT, (n) => 'Every load starts at a mood of ' + COMFORT[n - 1].start + ' or better, mud or no mud.'))
    body.push(button('Back to the board', () => { taxi.save(); h.jobBoard() }), button('Close', () => { taxi.save(); h.closePanel() }, 'rw-main'))
    const show = () => { for (const fn of update) fn(); wear() }
    h.panel('The signwriter', body)
    h.board = 'signwriter'
    h.$('panel').scrollTop = 0
    show()
  }

  return {
    dress, mood, others, remark, row, counter,
    // He stands at this rank, and has not been asked for anything yet.
    news: (r) => big.includes(r) && !dress.slogan && !dress.sound && !dress.seats,
    frame(dt) {
      if ((lookIn -= dt) <= 0) { lookIn = 0.3; wear() }
      noise(dt)
    },
  }
}
