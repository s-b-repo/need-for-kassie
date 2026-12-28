// Getting to know a car, in the open city (mastery.js has the rules): what earns it, what it gives back while driving, and
// its page in the Papers. A borrowed car teaches nothing, and online everybody drives the car as it is.
import { createMastery, PERKS, LEVELS, ring } from './mastery.js'
import { vehicles } from './model.js'

const { round, max } = Math
const NEUTRAL = { grip: 1, duration: 1, harm: 1 }

export function createMasteryLife(h) {
  if (h.mission) return null
  const { car, knack } = h, mastery = createMastery(h.storage), id = () => h.build.vehicle
  const mine = () => !h.borrowed
  let far = 0, look = 0, was = '', stars = new Set(), starDay = null
  function gives() {
    const to = mine() && !h.netAt ? mastery.knack(id()) : NEUTRAL
    if (to.grip === knack.grip && to.duration === knack.duration && to.harm === knack.harm) return
    Object.assign(knack, to)
    h.fitCar()
  }
  function reached(levels) {
    for (const level of levels) {
      const perk = PERKS.find((p) => p.level === level), name = mastery.of(id()).name || vehicles[id()].name
      mastery.note(id(), h.day, 'Level ' + level)
      h.showCallout('Level ' + level, name + (perk ? '  ·  ' + perk.text : '  ·  you know it a little better'), 'gold', 3)
      if (level === 1) h.say('You are getting to know this car. Every kilometre, race and delivery counts for it: F10, My car', 7, { level: 'story' })
    }
    if (levels.length) gives()
  }
  const isRace = (job) => !!(job.racers || job.race || job.kind === 'dash')
  gives()
  return {
    rules: mastery,
    frame(dt) {
      // Standing, on the hook, or being put down somewhere else is not driving.
      if (mine() && car.speed > 2 && !(h.wreck > 0) && !h.travelling) far += car.speed * dt
      if ((look += dt) < 1) return
      look = 0
      const now = id() + (h.borrowed ? 'b' : '') + (h.netAt ? 'n' : '')
      if (now !== was) { was = now; gives() }
      if (!mine()) { far = 0; return }
      if (far > 0) { const m = far; far = 0; reached(mastery.drive(id(), m)) }
      if (!car.air && car.speed > 20) mastery.fast(id(), car.speed * 3.6)
      mastery.save()
    },
    heard(name, detail) {
      if (!mine()) return
      if (name === 'takedown') reached(mastery.takedown(id()))
      else if (name === 'zone' && detail?.stars) {
        // The stars of a strip count once a day.
        if (starDay !== h.day) { starDay = h.day; stars = new Set() }
        if (stars.has(detail.id)) return
        stars.add(detail.id)
        reached(mastery.star(id(), detail.stars))
      }
    },
    line(job) {
      if (!mine() || h.netAt || !(job.pay > 0) || !mastery.has(id(), 'purse')) return
      job.pay = round((job.pay * 1.1) / 10) * 10
      ;(job.rows ??= []).push([(mastery.of(id()).name || vehicles[id()].name) + ' knows you', '+10 %'])
    },
    ended({ job, won, why }) {
      if (!mine() || job.story || job.police) return
      if (!isRace(job)) { if (won) reached(mastery.delivery(id())); return }
      // A race left before the finish is no race.
      if (job.racers && job.place === undefined && !won) return
      if (/given up|quit|cancel/i.test(why ?? '')) return
      const first = won && (job.place === undefined ? !(job.medal > 0) : job.place === 1)
      reached(mastery.race(id(), first, h.day, first ? 'Won: ' + (job.name ?? 'a race') : ''))
    },
    save: () => mastery.save(true),
    dispose() { mastery.save(true); Object.assign(knack, NEUTRAL) },
    // Its part of the page My car (workshop.js).
    card() {
      const { el } = h, m = mastery.of(id()), box = el('div', 'ms-card'), words = el('div'), out = [box]
      box.innerHTML = ring(m, 72)
      const input = el('input')
      Object.assign(input, { value: m.name, maxLength: 14, placeholder: 'Give it a name', spellcheck: false, autocomplete: 'off' })
      input.setAttribute('aria-label', 'The name of this car')
      input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur() }
      input.onchange = () => { mastery.name(id(), input.value); input.value = mastery.of(id()).name }
      words.append(input, el('small', '', m.level < LEVELS ? 'Level ' + m.level + '  ·  ' + m.next + ' points to the next one' : 'Level ' + LEVELS + '. There is nothing about this car you do not know'))
      const facts = el('div', 'rw-status')
      facts.append(h.chip('Driven', m.km < 100 ? m.km.toFixed(1) + ' km' : round(m.km) + ' km'), h.chip('Races', m.races + (m.wins ? ', ' + m.wins + ' won' : '')), h.chip('Fastest', max(0, m.top) + ' km/h'))
      box.append(words)
      out.push(facts)
      for (const p of PERKS) { const row = el('div', 'rw-line' + (m.level >= p.level ? ' open' : '')); row.append(el('span', '', p.text), el('b', '', m.level >= p.level ? 'Yours' : 'Level ' + p.level)); out.push(row) }
      if (m.log.length) out.push(el('h3', 'rw-sec', 'Its days'), ...m.log.map((l) => { const row = el('div', 'rw-line'); row.append(el('span', '', l.text), el('b', '', 'Day ' + l.day)); return row }))
      return out
    },
  }
}
