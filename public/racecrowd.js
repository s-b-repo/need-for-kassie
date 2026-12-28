// The people in a race: who stands on the grid, who is just ahead and just behind, who has been passed, who makes a
// mistake and who is out, by name. racefield.js and racewrecks.js decide what happens; this puts it into words, on
// the goal card, on the map and in job.rows for the results. Glue for world.js (features.js), no rules of its own.
import { colourOf, words } from './rivals.js'
import { vehicles as FLEET } from './model.js'
import { styleOf } from './hustle.js'

const { hypot, max, min, round, abs } = Math

export const WRECK_PAY = 800 // for a rival the player puts out, a quarter more with each step of the street name
export const wreckPay = (level = 0) => round((WRECK_PAY * (1 + 0.25 * max(0, level))) / 10) * 10
export const first = (rival) => rival.name.split(' "')[0]

const ERRS = { wide: 'runs wide', lockup: 'locks up', spin: 'spins', twitch: 'nearly loses it' }
const NEWS = 3.5 // seconds between two lines about the same thing
const SIGHT = 160 // metres in which somebody's mistake is worth a line

export function createRaceCrowd(h) {
  const { el, say, money } = h, card = h.$('goal-rivals')
  let race = null, grid = null, shown = ''

  // One line of the results panel (job.rows), changed in place as the race goes on.
  function row(job, label, value) {
    const rows = (job.rows ??= []), r = rows.find((x) => x[0] === label)
    if (r) r[1] = value
    else rows.push([label, value])
  }
  const dot = (rival) => { const i = el('i'); i.style.background = colourOf(rival); return i }

  // The grid: who they are, what they drive and how, while the lights count down.
  function introduce(job) {
    grid?.remove()
    grid = el('div', 'rw-field')
    // One of them has a word for him: somebody with a grudge first, else the one highest up.
    const speaker = job.racers.find((r) => r.rival.quote && r.rival.mood === 'angry') ?? job.racers.find((r) => r.rival.quote)
    for (const r of job.racers) {
      const rv = r.rival, p = el('p'), b = el('b', '', rv.rank ? '#' + rv.rank + '  ' + rv.name : rv.name)
      p.append(dot(rv), b, el('span', '', FLEET[rv.body].name + '  ·  ' + rv.crew), el('small', '', words(rv)))
      if (r === speaker) p.append(el('q', '', rv.quote))
      grid.append(p)
    }
    h.root.append(grid)
  }
  const share = (points) => '+' + styleOf(points) + ' %'
  const putAway = () => { grid?.remove(); grid = null }

  return {
    began(job) {
      race = null
      putAway()
      if (!job.racers?.length) return
      race = { job, said: -9, erred: -9, hooted: -9, leadAt: -9, wasFirst: false, stretchSaid: false, wrecked: 0, paid: 0, style: 0 }
      introduce(job)
    },
    race(n, job) {
      if (!race || race.job !== job) return
      // A combo banked in a race is style, a share of the purse: only a wreck loses it.
      if (n.type === 'style') {
        const was = styleOf(race.style)
        race.style += n.points
        if (styleOf(race.style) > was) say('Style ' + share(race.style) + ' on the purse', 1.8, { key: 'race-style' })
        return
      }
      const t = job.time, rv = n.racer.rival, c = n.racer.car, d = c ? hypot(c.x - h.car.x, c.z - h.car.z) : Infinity
      if (n.type === 'passed' || n.type === 'lost') {
        // The shuffle off the line is not news, and in a scrap one line covers it.
        if (t < 5 || t - race.said < NEWS) return
        race.said = t
        if (n.type === 'passed') {
          h.hustleOnly('overtake')
          // Taking 1st place mid-race gets a punchy lead-change callout.
          const aheadCount = job.racers.filter((r) => !r.done && !r.out && r.s > job.ps).length
          if (aheadCount === 0 && !race.wasFirst && t - race.leadAt > 8) {
            race.leadAt = t
            race.wasFirst = true
            h.showCallout?.('TAKEN THE LEAD!', 'Past ' + first(rv), 'gold', 1.8)
            h.punch?.(0.22, 0)
            h.playToneFX?.('drop')
          }
        }
        say(n.type === 'passed' ? 'You passed ' + first(rv) : first(rv) + ' got by', 1.8, { key: 'race-pass' })
      } else if (n.type === 'mistake') {
        if (d > SIGHT || t - race.erred < NEWS * 2) return
        race.erred = t
        say(first(rv) + ' ' + ERRS[n.kind], 1.8, { key: 'race-error' })
      } else if (n.type === 'hoot') {
        if (d > 130 || t - race.hooted < 1.4) return
        race.hooted = t
        h.playToneFX('hoot', 1 - d / 150)
      } else if (n.type === 'home') say(rv.name + ' crosses the line  ·  ' + h.clockText(n.racer.time), 2)
      else if (n.type === 'out') {
        if (n.by === 'player') {
          const pay = wreckPay(h.fame.level)
          race.wrecked++
          race.paid += pay
          h.pay(pay, 'Rival put out  ·  ' + first(rv), 'races')
          row(job, 'Rivals put out', race.wrecked + '  ·  +' + money(race.paid))
          h.showCallout?.('RIVAL WRECKED!', `${first(rv)} out · +${money(pay)}`, 'fire', 2.2)
          h.punch?.(0.5, 0.08)
          h.playToneFX?.('streak')
          say(rv.name + ' is out  ·  you put them there', 3)
        } else say(rv.name + ' is out  ·  ' + ({ traffic: 'met the traffic', rival: 'tangled with a rival' }[n.by] ?? 'crashed'), 3)
      }
    },
    // The nearest of them each way, on the goal card.
    frame() {
      if (!race) return
      const job = h.job
      if (job !== race.job) { race = null; putAway(); return }
      // Clear rival intro banners promptly at GO so they never block the car during launch.
      if (grid && job.time > 0.2) putAway()
      if (job.time > 5 && job.place > 1) race.wasFirst = false
      // The combo that is still open over the line counts too.
      const combo = h.hustle.state, points = race.style + (combo.live ? combo.total : 0)
      if (styleOf(points) || job.style) { job.style = styleOf(points); row(job, 'Style', share(points) + '  ·  ' + points.toLocaleString('en-ZA') + ' points') }
      if ((h.tick & 15) !== 0) return
      let up = null, down = null
      for (const r of job.racers) {
        if (r.done || r.out) continue
        const gap = r.s - job.ps
        if (gap > 0 ? !up || gap < up.gap : false) up = { r, gap }
        if (gap <= 0 && (!down || gap > down.gap)) down = { r, gap }
      }
      // Close battle in the final 15% of the course gets a one-time high-stakes callout.
      if (!race.stretchSaid && job.time > 8 && job.line?.len > 0 && job.ps > job.line.len * 0.85) {
        const close = up && up.gap <= 40 ? up : down && abs(down.gap) <= 40 ? down : null
        if (close) {
          race.stretchSaid = true
          const meters = max(1, round(abs(close.gap)))
          const sub = close === up ? `${first(close.r.rival)} ahead · ${meters} m` : `Hold off ${first(close.r.rival)} · ${meters} m`
          h.showCallout?.('FINAL STRETCH', sub, 'blue', 2.0)
        }
      }
      const text = (x) => (x ? first(x.r.rival) + '|' + (abs(x.gap) > 950 ? (abs(x.gap) / 1000).toFixed(1) + ' km' : round(abs(x.gap) / 5) * 5 + ' m') : '')
      const now = job.time < 0 ? '' : text(up) + '/' + text(down)
      if (now === shown) return
      shown = now
      card.hidden = !up && !down || job.time < 0
      if (card.hidden) return
      card.replaceChildren(...[['▲', up], ['▼', down]].filter(([, x]) => x).map(([arrow, x]) => {
        const s = el('span', '', arrow + ' '), b = el('b', '', first(x.r.rival))
        s.append(dot(x.r.rival), b, ' ' + text(x).split('|')[1])
        return s
      }))
    },
    marks() {
      if (!race) return null
      const job = race.job, ahead = job.racers.filter((r) => !r.done && !r.out && r.s > job.ps).sort((a, b) => a.s - b.s)[0]
      return job.racers.filter((r) => !r.done && !r.out).map((r) => {
        const p = r.car ?? r.at ?? null
        return p && { x: p.x, z: p.z, colour: colourOf(r.rival), r: 4.6, edge: r === ahead }
      })
    },
    ended() { race = null; shown = ''; card.hidden = true; putAway() },
    dispose: putAway,
  }
}
