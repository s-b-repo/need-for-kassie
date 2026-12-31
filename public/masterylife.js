// Getting to know a car, in the open city (mastery.js has the rules): what earns it, what it gives back while driving,
// active car challenges, Lv10/Lv20 signature flair, compact HUD XP feedback, and its page in the Papers.
import { createMastery, PERKS, SIGNATURES, LEVELS, ring } from './mastery.js'
import { vehicles } from './model.js'

const { round, max, min } = Math
const NEUTRAL = { grip: 1, duration: 1, harm: 1 }
const HUD_LINGER = 3.8 // seconds the compact Mastery XP bar stays visible after an XP gain

export function createMasteryLife(h) {
  if (h.mission) return null
  const { car, knack } = h, mastery = createMastery(h.storage), id = () => h.build.vehicle
  const mine = () => !h.borrowed
  let far = 0, driftFar = 0, look = 0, was = '', stars = new Set(), starDay = null
  let prevGas = 0, crackleCd = 0

  // Compact HUD Mastery XP pop/bar (gracefully headless-safe when DOM elements are absent).
  let hudEl = null, hudLabel = null, hudFill = null, hudGain = null
  const hud = { visible: false, timer: 0, gained: 0, reason: '', car: id() }
  if (h.el && h.root && typeof h.root.append === 'function') {
    hudEl = h.el('div', 'ms-hud')
    hudEl.id = 'rw-mastery-xp'
    hudEl.hidden = true
    hudEl.style.cssText = 'position:fixed;right:18px;bottom:136px;z-index:22;pointer-events:none;background:rgba(10,16,28,0.82);border:1px solid rgba(255,182,46,0.45);border-radius:8px;padding:6px 10px;min-width:176px;color:#eef2f7;font:600 12px/1.3 Space,sans-serif'
    hudLabel = h.el('div', 'ms-hud-top')
    hudGain = h.el('small', 'ms-hud-gain')
    hudGain.style.cssText = 'display:block;color:#ffb62e;font-weight:700;margin:2px 0 4px'
    const bar = h.el('div', 'ms-hud-bar')
    bar.style.cssText = 'height:4px;background:rgba(255,255,255,0.14);border-radius:2px;overflow:hidden'
    hudFill = h.el('i')
    hudFill.style.cssText = 'display:block;height:100%;background:#ffb62e;width:0%;transition:width 0.25s ease'
    bar.append(hudFill)
    hudEl.append(hudLabel, hudGain, bar)
    h.root.append(hudEl)
  }
  function paintHud() {
    if (!hudEl) return
    hudEl.hidden = !hud.visible
    if (!hud.visible) return
    const m = mastery.of(hud.car)
    const carName = m.name || vehicles[hud.car]?.name || 'Car'
    const lvBadge = m.level >= 20 ? ' ★' : m.level >= 10 ? ' ◆' : ''
    hudLabel.textContent = `${carName} · Lv ${m.level}${lvBadge}`
    hudGain.textContent = `+${max(1, round(hud.gained))} XP · ${hud.reason}`
    hudFill.style.width = `${round(m.share * 100)}%`
  }
  function flashXp(carId, gained, reason) {
    if (!(gained > 0)) return
    hud.car = carId
    hud.gained = hud.visible && hud.car === carId ? hud.gained + gained : gained
    hud.reason = reason || 'Mastery'
    hud.timer = HUD_LINGER
    hud.visible = true
    paintHud()
  }

  function gives() {
    const to = mine() && !h.netAt ? mastery.knack(id()) : NEUTRAL
    if (to.grip === knack.grip && to.duration === knack.duration && to.harm === knack.harm) return
    Object.assign(knack, to)
    h.fitCar()
  }
  function flushEvents() {
    const evs = mastery.takeEvents()
    for (const ev of evs) {
      if (ev.type === 'challenge') {
        const name = mastery.of(ev.car).name || vehicles[ev.car]?.name || 'Car'
        mastery.note(ev.car, h.day, 'Challenge: ' + ev.challenge.title)
        h.showCallout('Challenge Complete', `${name}  ·  ${ev.challenge.title} (+${ev.challenge.xp} XP)`, 'gold', 3.5)
        flashXp(ev.car, ev.challenge.xp, ev.challenge.title)
      } else if (ev.type === 'signature') {
        const name = mastery.of(ev.car).name || vehicles[ev.car]?.name || 'Car'
        mastery.note(ev.car, h.day, ev.signature.title)
        h.showCallout(ev.signature.badge, `${name}  ·  ${ev.signature.title}`, 'gold', 4)
      } else if (ev.type === 'xp' && ev.xp >= 10) {
        flashXp(ev.car, ev.xp, ev.reason)
      }
    }
  }
  function reached(levels) {
    for (const level of levels) {
      const perk = PERKS.find((p) => p.level === level), sig = SIGNATURES.find((s) => s.level === level)
      const name = mastery.of(id()).name || vehicles[id()].name
      mastery.note(id(), h.day, 'Level ' + level)
      const detail = perk ? perk.text : sig ? sig.title : 'you know it a little better'
      h.showCallout('Level ' + level, name + '  ·  ' + detail, 'gold', 3)
      if (level === 1) h.say('You are getting to know this car. Every kilometre, drift, race and delivery counts for it: F10, My car', 7, { level: 'story' })
    }
    flushEvents()
    if (levels.length) gives()
  }
  const isRace = (job) => !!(job.racers || job.race || job.kind === 'dash')
  gives()
  return {
    rules: mastery,
    hudState() {
      const m = mastery.of(id())
      return {
        visible: hud.visible,
        car: hud.car,
        name: m.name || vehicles[id()]?.name || '',
        level: m.level,
        xp: m.xp,
        share: m.share,
        next: m.next,
        gained: round(hud.gained),
        reason: hud.reason,
        challenges: mastery.challenges(id()),
        signatures: mastery.signatures(id()),
        badges: mastery.badges(id()),
      }
    },
    frame(dt) {
      if (hud.visible) {
        hud.timer -= dt
        if (hud.timer <= 0) { hud.visible = false; hud.gained = 0; paintHud() }
      }
      // Lv10 Signature Exhaust Crackles on high-RPM throttle lift-off.
      crackleCd = max(0, crackleCd - dt)
      const gas = Number(car.gas) || 0
      if (mine() && prevGas > 0.55 && gas < 0.15 && (car.rpm ?? 0) > 0.65 && car.speed > 8 && crackleCd <= 0 && mastery.hasSignature(id(), 'crackles')) {
        crackleCd = 1.6
        h.backfire?.(0.65)
      }
      prevGas = gas

      // Standing, on the hook, or being put down somewhere else is not driving.
      if (mine() && car.speed > 2 && !(h.wreck > 0) && !h.travelling) {
        const dist = car.speed * dt
        far += dist
        if ((car.slip ?? 0) > 0.42 && car.speed > 6) driftFar += dist
      }
      if ((look += dt) < 1) return
      look = 0
      const now = id() + (h.borrowed ? 'b' : '') + (h.netAt ? 'n' : '')
      if (now !== was) { was = now; gives() }
      if (!mine()) { far = 0; driftFar = 0; return }
      if (far > 0) { const m = far; far = 0; reached(mastery.drive(id(), m)) }
      if (driftFar > 25) { const d = driftFar; driftFar = 0; reached(mastery.drift(id(), d)) }
      if (!car.air && car.speed > 20) reached(mastery.fast(id(), car.speed * 3.6))
      mastery.save()
    },
    heard(name, detail) {
      if (!mine()) return
      if (name === 'takedown') reached(mastery.takedown(id()))
      else if (name === 'taxi-fare') reached(mastery.fare(id()))
      else if (name === 'delivery') reached(mastery.delivery(id()))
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
    dispose() {
      mastery.save(true)
      Object.assign(knack, NEUTRAL)
      hudEl?.remove?.()
    },
    // Its part of the page My car (workshop.js).
    card() {
      const { el } = h, m = mastery.of(id()), box = el('div', 'ms-card'), words = el('div'), out = [box]
      box.innerHTML = ring(m, 72)
      const input = el('input')
      Object.assign(input, { value: m.name, maxLength: 14, placeholder: 'Give it a name', spellcheck: false, autocomplete: 'off' })
      input.setAttribute('aria-label', 'The name of this car')
      input.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Enter') input.blur() }
      input.onchange = () => { mastery.name(id(), input.value); input.value = mastery.of(id()).name }
      const badges = mastery.badges(id())
      const badgeLine = badges.length ? '  ·  ' + badges.map((b) => b.label).join(' · ') : ''
      words.append(input, el('small', '', (m.level < LEVELS ? 'Level ' + m.level + '  ·  ' + m.next + ' points to the next one' : 'Level ' + LEVELS + '. There is nothing about this car you do not know') + badgeLine))
      const facts = el('div', 'rw-status')
      facts.append(
        h.chip('Driven', m.km < 100 ? m.km.toFixed(1) + ' km' : round(m.km) + ' km'),
        h.chip('Races', m.races + (m.wins ? ', ' + m.wins + ' won' : '')),
        h.chip('Fastest', max(0, m.top) + ' km/h'),
        h.chip('Drift', m.drift >= 1000 ? (m.drift / 1000).toFixed(1) + ' km' : m.drift + ' m'),
      )
      box.append(words)
      out.push(facts)

      // 3 per-car mastery challenges.
      const chs = mastery.challenges(id())
      if (chs.length) {
        out.push(el('h3', 'rw-sec', 'Car challenges'))
        for (const ch of chs) {
          const row = el('div', 'rw-line' + (ch.done ? ' open' : ''))
          row.append(
            el('span', '', ch.title + ' — ' + ch.desc),
            el('b', '', ch.done ? 'Done' : `${min(ch.target, ch.current)} / ${ch.target} ${ch.unit}`),
            el('small', '', ch.done ? `+${ch.xp} XP earned` : `Reward: +${ch.xp} XP`),
          )
          out.push(row)
        }
      }

      // Lv10 & Lv20 signature perks/badges.
      out.push(el('h3', 'rw-sec', 'Signature unlocks'))
      for (const s of mastery.signatures(id())) {
        const row = el('div', 'rw-line' + (s.unlocked ? ' open' : ''))
        row.append(el('span', '', s.title), el('b', '', s.unlocked ? s.badge : 'Level ' + s.level), el('small', '', s.text))
        out.push(row)
      }

      for (const p of PERKS) { const row = el('div', 'rw-line' + (m.level >= p.level ? ' open' : '')); row.append(el('span', '', p.text), el('b', '', m.level >= p.level ? 'Yours' : 'Level ' + p.level)); out.push(row) }
      if (m.log.length) out.push(el('h3', 'rw-sec', 'Its days'), ...m.log.map((l) => { const row = el('div', 'rw-line'); row.append(el('span', '', l.text), el('b', '', 'Day ' + l.day)); return row }))
      return out
    },
  }
}
