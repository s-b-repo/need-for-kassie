// Spontaneous Playable Jozi Street-Culture Micro-Encounters — world glue (features.js).
// Strictly gated by h.spotlight.take('encounters', 95) and h.quiet() so encounters never clash with
// jobs, races, chases, story drives, or protests. Disposes all actors & props on leave/landed.
import * as THREE from './three.module.min.js'
import { ENCOUNTERS, createEncounters } from './encounters.js'
import { along } from './roam.js'

const { cos, floor, hypot, sin, PI } = Math
const SPOTLIGHT_ID = 'encounters'
const CARD_ID = 'street-encounter'

function buildDiskiProps() {
  const g = new THREE.Group()
  const crateGeo = new THREE.BoxGeometry(0.46, 0.36, 0.34)
  const crateMat = new THREE.MeshStandardMaterial({ color: 0xc83a2b, roughness: 0.75 })
  const ballGeo = new THREE.SphereGeometry(0.14, 10, 8)
  const ballMat = new THREE.MeshStandardMaterial({ color: 0xf4f6f8, roughness: 0.45 })
  for (const [x, z] of [[-1.6, -2.2], [-1.6, 2.2], [1.6, -2.2], [1.6, 2.2]]) {
    const m = new THREE.Mesh(crateGeo, crateMat)
    m.position.set(x, 0.18, z)
    g.add(m)
  }
  const ball = new THREE.Mesh(ballGeo, ballMat)
  ball.position.set(0, 0.14, 0)
  g.add(ball)
  g.userData.ball = ball
  g.userData.dispose = () => { crateGeo.dispose(); crateMat.dispose(); ballGeo.dispose(); ballMat.dispose() }
  return g
}

export function createEncountersLife(h) {
  if (h.mission) return null
  const { car, city, money, prompts, say } = h
  const enc = createEncounters({ random: h.random })

  let actors = []
  let castSpots = []
  let propGroup = null
  let serial = 0

  function cleanup() {
    for (const a of actors) a.remove?.()
    actors = []
    castSpots = []
    if (propGroup) {
      propGroup.removeFromParent()
      propGroup.userData.dispose?.()
      propGroup = null
    }
    prompts?.close?.(CARD_ID)
    h.spotlight?.give?.(SPOTLIGHT_ID)
  }

  function findAheadRoad(distMin = 95, distMax = 155, kindRange = [3, 6]) {
    if (!city?.nearestRoad) return null
    const d = distMin + h.random() * (distMax - distMin)
    const tx = car.x + sin(car.h ?? 0) * d
    const tz = car.z - cos(car.h ?? 0) * d
    const r = city.nearestRoad(tx, tz, 65, (e) => !e.dead && e.kind >= kindRange[0] && e.kind <= kindRange[1] && !e.lift && e.len > 45)
    if (!r) return null
    const pt = along(r.e, Math.max(15, Math.min(r.e.len - 15, r.s)), {})
    return { x: pt.x, z: pt.z, h: pt.h, e: r.e }
  }

  function findDest(from, minD = 480, maxD = 780) {
    if (!city?.nearestRoad) return { name: 'Main road', x: from.x + 550, z: from.z }
    for (let k = 0; k < 6; k++) {
      const a = (car.h ?? 0) + (h.random() - 0.5) * 1.4
      const d = minD + h.random() * (maxD - minD)
      const r = city.nearestRoad(from.x + sin(a) * d, from.z - cos(a) * d, 90, (e) => !e.dead && e.kind >= 1 && e.kind <= 5 && !e.lift)
      if (r) {
        const sub = h.suburbAt?.(r.x, r.z)?.[0]
        return { name: r.e.name || sub || 'Main road', x: r.x, z: r.z }
      }
    }
    return { name: 'Nearest rank', x: from.x + sin(car.h ?? 0) * 600, z: from.z - cos(car.h ?? 0) * 600 }
  }

  async function spawnKind(kind) {
    if (enc.active || !h.spotlight?.take?.(SPOTLIGHT_ID, 95)) return false
    const spot = findAheadRoad(kind === 'diski' ? 75 : 95, kind === 'diski' ? 125 : 155, kind === 'diski' ? [5, 7] : [2, 6])
    if (!spot) { h.spotlight?.give?.(SPOTLIGHT_ID); return false }
    const dest = (kind === 'stranded' || kind === 'tourist') ? findDest(spot, kind === 'tourist' ? 420 : 560, kind === 'tourist' ? 620 : 780) : null
    const started = enc.spawn(kind, spot, dest)
    if (!started) { h.spotlight?.give?.(SPOTLIGHT_ID); return false }

    const key = 'enc' + ++serial
    if (kind === 'wedding' && h.actors) {
      const target = findDest(spot, 650, 950)
      const line = await h.actors.line?.({ x: spot.x, z: spot.z }, target).catch(() => null)
      if (!enc.active || enc.active.id !== 'wedding') return false
      const paints = [7, 1, 6]
      for (let i = 0; i < 3; i++) {
        const back = i * 8.5
        const ax = spot.x - sin(spot.h) * back, az = spot.z + cos(spot.h) * back
        const a = h.actors.add({
          id: `${key}-wed-${i}`, name: i === 0 ? 'Bridal Car' : 'Wedding Convoy',
          vehicle: i === 0 ? 14 : 9, build: { ...h.stock, vehicle: i === 0 ? 14 : 9, paint: paints[i] },
          x: ax, z: az, h: spot.h, speed: 9, hazard: true, lights: true, colour: ENCOUNTERS.wedding.colour,
        })
        if (line && a?.follow) a.follow(line, { s: Math.max(0, 20 - back), pace: 0.48, corner: 0.7 })
        if (a) actors.push(a)
      }
      say('Weekend lobola convoy ahead! Pull behind & match their hoot (2) three times!', 5, { key: 'enc' })
    } else if (kind === 'stranded' && h.actors) {
      const vx = spot.x - cos(spot.h) * 2.1, vz = spot.z - sin(spot.h) * 2.1
      const a = h.actors.add({
        id: `${key}-taxi`, name: 'Stranded Vaya 16', vehicle: 0,
        build: { ...h.stock, vehicle: 0, paint: 7 }, x: vx, z: vz, h: spot.h,
        hazard: true, blocks: true, colour: ENCOUNTERS.stranded.colour,
      })
      if (a) actors.push(a)
      castSpots = [{
        key: key + '-cast', kind: 'cast', n: 2, x: vx, z: vz,
        cast: [
          { role: 'driver', x: vx - cos(spot.h) * 1.6, z: vz - sin(spot.h) * 1.6, h: spot.h + PI / 2, act: 6, figure: 'man' },
          { role: 'gogo', x: vx - cos(spot.h) * 2.4 - sin(spot.h) * 1.1, z: vz - sin(spot.h) * 2.4 + cos(spot.h) * 1.1, h: spot.h + PI / 2, act: 2, figure: 'gogo' },
        ],
      }]
      say('Stranded taxi ahead with hazards on — stop beside them to help!', 4, { key: 'enc' })
    } else if (kind === 'diski') {
      if (h.scene) {
        propGroup = buildDiskiProps()
        const y = h.ground ? h.ground(spot.x, spot.z) : 0
        propGroup.position.set(spot.x, y, spot.z)
        propGroup.rotation.y = -spot.h
        h.scene.add(propGroup)
      }
      castSpots = [{
        key: key + '-diski', kind: 'cast', n: 4, x: spot.x, z: spot.z,
        cast: [
          { role: 'p1', x: spot.x - 1.2, z: spot.z - 1.0, h: 0.7, act: 5, figure: 'youth' },
          { role: 'p2', x: spot.x + 1.2, z: spot.z + 1.0, h: -2.3, act: 5, figure: 'youth' },
          { role: 'p3', x: spot.x - 1.4, z: spot.z + 1.4, h: 2.2, act: 6, figure: 'locs' },
          { role: 'p4', x: spot.x + 1.4, z: spot.z - 1.4, h: -0.9, act: 5, figure: 'scrawny' },
        ],
      }]
      say('Street diski game on the road ahead — slow down & give a polite hoot (2)!', 4, { key: 'enc' })
    } else if (kind === 'tourist' && h.actors) {
      const vx = spot.x - cos(spot.h) * 1.8, vz = spot.z - sin(spot.h) * 1.8
      const a = h.actors.add({
        id: `${key}-suv`, name: 'Lost Rental SUV', vehicle: 18,
        build: { ...h.stock, vehicle: 18, paint: 7 }, x: vx, z: vz, h: spot.h,
        hazard: true, blocks: true, colour: ENCOUNTERS.tourist.colour,
      })
      if (a) actors.push(a)
      say('Lost rental SUV with hazards on ahead — pull up to help!', 4, { key: 'enc' })
    }
    return true
  }

  function showPrompt(id) {
    if (!prompts || prompts.has(CARD_ID)) return
    const cur = enc.active
    if (!cur) return
    if (id === 'stranded') {
      prompts.ask({
        id: CARD_ID, who: 'Stranded taxi driver', colour: cur.colour,
        text: `“My alternator died and Gogo must reach ${cur.dest?.name || 'the rank'}! Smooth lift for ${money(ENCOUNTERS.stranded.paySmooth)}?”`,
        seconds: 12, wait: 4,
        options: [
          { label: 'Hop in, Gogo! (Relay)', note: money(ENCOUNTERS.stranded.paySmooth), side: 'heart', fn: () => { handle(enc.choose('relay')); return `Drive smoothly to ${cur.dest?.name || 'the rank'} — follow the gold pin!` } },
          { label: 'Sorry, in a rush', side: 'duty', fn: () => { handle(enc.choose('decline')); return '“All good, my bra!”' } },
        ],
      })
    } else if (id === 'tourist') {
      prompts.ask({
        id: CARD_ID, who: 'Lost rental driver', colour: cur.colour,
        text: '“Hi! Our phone GPS died and we need the main road — can you help?”',
        seconds: 12, wait: 4,
        options: [
          { label: 'Follow me! (Escort)', note: money(ENCOUNTERS.tourist.payEscort), side: 'heart', fn: () => { handle(enc.choose('escort')); return `Lead them to ${cur.dest?.name || 'the main road'}!` } },
          { label: 'Quick directions', note: money(ENCOUNTERS.tourist.payDirections), side: 'hustle', fn: () => { handle(enc.choose('directions')); return 'Clear directions given (+R400)!' } },
          { label: '“Scenic route” (Chaos)', note: money(ENCOUNTERS.tourist.payScenic), side: 'chaos', fn: () => { handle(enc.choose('scenic')); return 'Sent them past the chicken dust alley (+R250)!' } },
        ],
      })
    }
  }

  function handle(news) {
    for (const n of news) {
      if (n.type === 'want-spawn') {
        spawnKind(n.kind).catch(() => {})
      } else if (n.type === 'prompt') {
        showPrompt(n.id)
      } else if (n.type === 'started') {
        if (n.dest) h.setGps?.(n.dest.name, n.dest.x, n.dest.z)
        h.showCallout?.(n.id === 'stranded' ? 'GOGO RELAY!' : 'ESCORT MISSION!', `Reach ${n.dest?.name || 'target'} in ${n.limit}s`, 'gold', 2.4)
      } else if (n.type === 'cheer') {
        say(n.line, 2.8, { key: 'enc-cheer' })
        h.playToneFX?.('hoot', 0.55)
      } else if (n.type === 'warn') {
        say(n.line, 2.5, { key: 'enc' })
      } else if (n.type === 'end') {
        if (n.won && n.cash > 0) {
          h.pay?.(n.cash, n.title, 'street')
          h.deeds?.add('encounter-won')
          if (n.goodwill) h.features?.get?.('precincts')?.cool?.(car.x, car.z, n.goodwill)
          h.showCallout?.(n.title.toUpperCase(), `+${money(n.cash)}`, n.style === 'chaos' ? 'purple' : 'mint', 2.8)
        }
        if (n.line) say(n.line, 4.5, { key: 'enc-end' })
        if (enc.active === null && h.gps && n.id && (n.id === 'stranded' || n.id === 'tourist')) h.clearGps?.()
        cleanup()
      }
    }
  }

  return {
    enc,
    spawnKind,
    get active() { return enc.active },
    frame(dt) {
      const cur = enc.active
      if (cur?.id === 'wedding' && actors[0]?.car) {
        enc.updateAnchor(actors[0].car.x, actors[0].car.z)
      }
      if (propGroup?.userData.ball) {
        propGroup.userData.ball.position.x = Math.sin((h.now ?? 0) * 4.2) * 0.9
      }
      const abort = !!(h.job || h.bust || h.wreck || h.travelling || h.racing?.() || (h.chase?.heat ?? 0) >= 2)
      const quiet = !abort && (h.quiet ? h.quiet() : true) && (h.spotlight ? h.spotlight.free : true)
      const news = enc.frame(dt, {
        car,
        hour: h.hour ?? 12,
        day: h.calendar?.date?.getDay?.() ?? 3,
        quiet,
        abort,
      })
      if (news.length) handle(news)
    },
    heard(name, detail) {
      if (name === 'hoot') handle(enc.hoot(car))
      else if (name === 'crash' && (+detail?.strength || 0) >= 4) {
        const s = enc.jolt()
        if (s) say(`Gogo: “${s.line}”`, 3, { key: 'enc-scold' })
      }
    },
    people: () => castSpots,
    marks() {
      const cur = enc.active
      if (!cur) return null
      if (cur.phase === 'running' && cur.dest) {
        return [{ x: cur.dest.x, z: cur.dest.z, colour: '#ffcf3a', r: 5.5, edge: true }]
      }
      return [{ x: cur.x, z: cur.z, colour: cur.colour, r: 5, edge: true }]
    },
    landed() { handle(enc.cancel()); cleanup() },
    dispose() { enc.cancel(); cleanup() },
  }
}
