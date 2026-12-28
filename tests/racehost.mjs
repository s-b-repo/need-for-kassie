// Free roam in miniature, for the tests of public/raceday.js and public/cupday.js: a course without traffic, a wallet, a
// clock and a panel (fakedom.mjs). A test presses the buttons a player presses and says when who comes past a gate;
// the line, the racers, the wrecks and the pay are the real ones.
import * as THREE from '../public/three.module.min.js'
import { El } from './fakedom.mjs'
import { join, at, Racer } from '../public/freeway.js'
import { createRaceWrecks } from '../public/racewrecks.js'
import { basePurse, racePay } from '../public/racepay.js'
import { rivals } from '../public/rivals.js'
import { ministers as ministerField } from '../public/ministers.js'
import { spec, stock, factory, vehicles } from '../public/model.js'
import { street } from '../public/handling.js'
import { createRaceday } from '../public/raceday.js'
import { createToasts } from '../public/toasts.js'
import { SOURCES, COSTS } from '../public/money.js'

export const store = () => { const m = new Map(); return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), get keys() { return [...m.keys()] } } }
const money = (n) => (n < 0 ? '−' : '') + 'R' + String(Math.abs(Math.round(n))).replace(/\B(?=(\d{3})+$)/g, ' ')

// The way of any course, as a line that has its length and its number of gates: straight on, with two square corners.
function lay(route) {
  const n = route.gates.length - 1, each = route.metres / n, legs = []
  let x = 0, z = 0, h = 0
  for (let i = 0; i < n; i++) {
    const points = [x, z]
    for (let s = 20; s <= each + 1; s += 20) points.push(x + Math.sin(h) * s, z - Math.cos(h) * s)
    x = points.at(-2); z = points.at(-1)
    legs.push({ stop: [i === n - 1 ? 'Finish' : 'Gate ' + (i + 1), x, z], points: Float64Array.from(points), metres: each })
    if (i === 0) h = Math.PI / 2
    if (i === 1) h = 0
  }
  return { legs, line: join(legs) }
}

export const FREEWAY = [
  { id: 'western-bypass', name: 'Western Bypass', road: 'N1', direction: 'north', from: 'Soweto', to: 'Sandton', metres: 13700, purse: 7000, fee: 700, par: 330 },
  { id: 'midrand-south', name: 'Midrand to Maraisburg', road: 'N1', direction: 'south', from: 'Midrand', to: 'Maraisburg', metres: 16200, purse: 7500, fee: 750, par: 370 },
  { id: 'lanseria-krugersdorp', name: 'Lanseria to Krugersdorp', road: 'N14', direction: 'south', from: 'Lanseria', to: 'Krugersdorp', metres: 9800, purse: 6000, fee: 600, par: 230 },
  { id: 'ben-schoeman', name: 'Ben Schoeman', road: 'N1', direction: 'north', from: 'Buccleuch', to: 'Pretoria', metres: 18600, purse: 9000, fee: 900, par: 420 },
].map((r) => ({ ...r, gates: Array.from({ length: Math.round(r.metres / 1000) + 1 }, (_, i) => [-26 + i * 0.009, 28]) }))

// How long a race takes here when nobody says otherwise.
export const PACE = 30

export function roam({ storage = store(), cash = 50000, hour = 21, day = 9000, level = 0.5, fame = 2, vehicle = 0, ready = true } = {}) {
  const el = (tag, cls = '', text = '') => { const n = new El(tag); n.className = cls; if (text !== '') n.textContent = text; return n }
  const box = new El('section'), parts = {}, calls = { cue: [], say: [], noted: [], pay: [], asked: [], passed: 0, honour: [], grid: 0 }
  box.hidden = true
  let race = null, seed = 7
  const h = {
    el, money, storage, FLEET: vehicles, stock, low: false,
    button(label, fn, cls = '') { const b = el('button', cls, label); b.onclick = () => (b.disabled ? null : fn()); return b },
    tags(list) { const t = el('span', 'rw-tags'); for (const x of list.filter(Boolean)) t.append(el('span', x[0], x[1])); return t },
    panel(title, body) { box.dataset = {}; box.replaceChildren(el('h2', '', title), ...body); box.hidden = false },
    closePanel() { box.hidden = true; box.replaceChildren() },
    $: (id) => (id === 'panel' ? box : (parts[id] ??= new El('div'))),
    get board() { return box.dataset.board ?? '' }, set board(id) { box.dataset.board = id },
    jobBoard() { h.panel('Jobs', []); h.board = 'all' },
    car: { x: 0, z: 0, h: 0, vx: 0, vz: 0, speed: 20, damage: 0 }, build: { ...stock, vehicle, ...factory[vehicle] }, env: { grip: 1 },
    scene: new THREE.Scene(), renderer: { compile() {}, initTexture() {} }, camera: new THREE.PerspectiveCamera(), beacon: { visible: true },
    buildCar: () => { const g = new THREE.Group(); g.add(new THREE.Mesh(new THREE.BoxGeometry(2, 1, 4), new THREE.MeshLambertMaterial())); return g },
    city: { roadAlong: (x, z, a) => ({ x, z, h: a, y: 0, e: { width: 9 } }) }, ground: () => 0, proj: { world: (lat, lon) => [(lon - 28) * 99000, (-26.2 - lat) * -111000] }, quiet: () => !h.job && !h.mission && box.hidden,
    calendar: { day }, hour, played: 0, now: 0, night: hour > 19 || hour < 5 ? 1 : 0, wet: 0, fame: { level: fame }, raceLevel: () => level, random: () => (seed = (seed * 16807) % 2147483647) / 2147483647,
    hud: { goal: el('div') }, audio: null, sound: () => false, chase: { heat: 0 }, zones: { list: [] }, suburbAt: () => ['Newtown'],
    job: null, mission: null, travelling: false, bust: null, wreck: null, cutting: false, ask: null, paused: false,
    wallet: { cash, spend(n) { if (n > this.cash) return false; this.cash -= n; return true } },
    toasts: createToasts({ now: () => h.now, money }),
    // The money book knows where it came from and where it went, or it guesses from the label.
    pay(n, label, from) { if (!SOURCES[from]) throw new Error('paid from ' + from + ': ' + label); h.wallet.cash += n; calls.pay.push([label, n]); h.toasts.paid(label, n) },
    charge(n, label, from) { if (!COSTS[from]) throw new Error('charged for ' + from + ': ' + label); if (!h.wallet.spend(n)) return false; calls.pay.push([label, -n]); return true },
    cue: (id) => calls.cue.push(id), say: (t) => { if (t) calls.say.push(t); h.toasts.say(t) }, noted: (id, d) => calls.noted.push([id, d]), cards: { honour: (...a) => calls.honour.push(a) }, prompts: { ask: (q) => (calls.asked.push(q), true) },
    passTime(n) { h.hour = (h.hour + n) % 24; calls.passed += n }, syncGrid: () => calls.grid++, wear: { repair() {} }, fixCost: () => 120,
    // features of other slices, by name; the workshop as far as a start panel needs it: one patch (workshop.js)
    others: { workshop: { patched: false, why() { return this.patched ? 'Patched already' : '' }, patch() { if (this.why() || !h.wallet.spend(120)) return false; h.car.damage = Math.max(0, h.car.damage - 0.35); this.patched = true; return true } } },
    features: { get: (id) => (id === 'papers' ? { open: (tab) => h.panel(tab, h.races.papers()[0].body()) } : h.others[id] ?? null) },
    freewayRoutes: async () => FREEWAY, purseOf: basePurse, layRace: async (route) => lay(route),
    async freewayRace(route, { city: town = false, heat = false, ministers = false, more = {}, field = null, level: strength = level, tough = {} } = {}) {
      const { legs, line } = lay(route), n = field?.length ?? (town ? 3 : 5), list = field ?? (ministers ? ministerField(n, 5, { level: strength }) : rivals(n, 5, { level: strength }))
      const racers = list.map((rv, k) => new Racer(rv, line, 40 - k * 5, 0, street(spec(rv.build)), { pace: 0.9 + (tough.pace ?? 0), corner: Math.min(1, (town ? 0.72 + 0.28 * strength : 1) + (tough.corner ?? 0)) }))
      h.closePanel()
      const start = at(line, 45)
      Object.assign(h.car, { x: start.x, z: start.z, h: start.h, speed: 0 })
      h.job = {
        id: town ? 'sprint-' + route.id : 'freeway', name: route.name, race: true, kind: 'run', stops: legs.map((l) => l.stop), legs, line, racers, course: route, ps: 45, time: -3.5, step: 0,
        sprint: town || heat ? { heat } : null, wrecks: createRaceWrecks({ level: 1, random: () => 1 }), ministers, terms: more.terms, pay: racePay(more.terms, 1, { field: n + 1 }).total, ...more,
      }
      h.races.began(h.job)
      return true
    },
    // Over the line, as world.js raceFinish() and end() do it.
    finishRace() {
      const { job } = h, n = job.racers.length + 1, place = job.placed ?? 1 + job.racers.filter((r) => r.done).length
      const got = racePay(job.terms, place, { field: n, glass: job.glass, gates: job.placed ? job.step : job.stops.length })
      Object.assign(job, { place, pay: got.total, sums: got.lines, title: job.name })
      h.races.line(job)
      h.end(true)
    },
    end(won, why) {
      const { job } = h
      if (won) h.ending?.(job) // another feature may still put something on top
      const paid = won ? job.pay : 0
      h.wallet.cash += paid
      if (paid) h.toasts.paid(job.title, paid)
      h.job = null
      h.races.ended({ job, won, why, paid })
    },
  }
  h.races = createRaceday(h)

  // ---- what a test does -----------------------------------------------------------------------------
  const buttons = () => box.querySelectorAll('button')
  const find = (what) => buttons().find((b) => (typeof what === 'string' && what.length === 1 ? b.dataset.key === what : what instanceof RegExp ? what.test(b.textContent) : b.dataset.choice === what))
  const t = {
    h, calls, box, buttons, find,
    get text() { return box.textContent },
    get title() { return box.querySelector('h2')?.textContent ?? '' },
    // Presses the button with that key, that choice, or whose words match, and waits for what follows.
    async press(what) {
      const b = find(what)
      if (!b) throw new Error('no button ' + what + ' on "' + t.title + '": ' + buttons().map((x) => x.textContent).join(' | '))
      if (b.disabled) throw new Error('button ' + what + ' is off: ' + b.textContent)
      b.onclick()
      await t.settle()
    },
    async settle() { for (let i = 0; i < 6; i++) await new Promise((r) => setTimeout(r)) },
    // Drives the race that is on. me: seconds to the finish. rivals: seconds of each, in the order of the grid; Infinity
    // never comes. until: metres after which the test takes over. gate(k): called at every gate.
    drive({ me = null, rivals: others = null, until = Infinity, gate = null, each = 0.5 } = {}) {
      race = h.job
      const { line } = race, stops = h.races.run.stops, L = line.len, mine = me ?? L / PACE
      const times = race.racers.map((_, i) => others?.[i] ?? mine * (1.05 + i * 0.05))
      while (h.job === race) {
        const last = race.time
        race.time = Math.min(race.time + each, race.time < 0 ? 0.01 : Infinity)
        h.now += race.time - last
        h.played += race.time - last
        const s = Math.min(L, 45 + ((L - 45) * Math.max(0, race.time)) / mine)
        const p = at(line, s)
        Object.assign(h.car, { x: p.x, z: p.z, h: p.h, speed: race.time > 0 ? L / mine : 0 })
        race.ps = s
        race.racers.forEach((r, i) => {
          if (r.done || race.wrecks.out(r)) return
          r.s = Math.min(L, 40 - i * 5 + (L * Math.max(0, race.time)) / times[i])
          r.v = L / times[i]
          if (race.time >= times[i]) { r.done = true; r.time = times[i]; r.s = L }
        })
        race.place = 1 + race.racers.filter((r) => r.s > s).length
        h.races.frame(race.time - last)
        if (h.job !== race || s >= until) return race
        while (race.step < stops.length && s >= stops[race.step] - (race.step === stops.length - 1 ? 0 : 5)) {
          race.step++
          if (race.step === stops.length) { h.finishRace(); return race }
          h.races.gate(race.step, race)
          gate?.(race.step, race)
          if (h.job !== race) return race
        }
      }
      return race
    },
    // Waits, with nothing on.
    wait(s = 4) { for (let i = 0; i < s * 10; i++) { h.now += 0.1; h.races.frame(0.1) } },
  }
  return t
}
