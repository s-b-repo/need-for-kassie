import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  GADGETS,
  GADGET_IDS,
  SPIKE_IMMUNE_CASING,
  createTacticalStore,
  createTacticalRuntime,
  armourHud,
} from '../public/tactical.js'
import { loadControls, saveControls, CONTROL_DEFAULTS, sanitiseControls } from '../public/saFeatures.js'
import { factory, spec } from '../public/model.js'
import { City, Pursuit, makeCar, street, TILE } from '../public/roam.js'
import { projection } from '../public/geo.js'
import { manifest, load } from './tiles.mjs'

const mem = () => {
  const m = new Map()
  return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }
}

const makeCityAt = () => {
  const proj = projection(manifest.projection)
  const [x, z] = proj.world(-26.2044, 28.0456)
  const city = new City()
  city.scenery = false
  load(city, Math.floor(x / TILE), Math.floor(-z / TILE), 1)
  const r = city.nearestRoad(x, z, 200, (e) => e.kind < 8)
  return { city, r }
}

test('tactical store owns none by default, buys with wallet, persists across reloads', () => {
  const s = mem()
  const store = createTacticalStore(s)
  assert.ok(GADGET_IDS.includes('jammer') && GADGET_IDS.includes('emp') && GADGET_IDS.includes('smoke') && GADGET_IDS.includes('flipper') && GADGET_IDS.includes('overdrive'))
  assert.equal(store.owns('none'), true)
  assert.equal(store.owns('jammer'), false)

  const poor = { cash: 100, spend: () => false }
  assert.equal(store.buy('jammer', poor).reason, 'cash')
  assert.equal(store.owns('jammer'), false)

  const rich = {
    cash: 50000,
    spend(n) {
      if (n > this.cash) return false
      this.cash -= n
      return true
    },
  }
  const bought = store.buy('jammer', rich)
  assert.equal(bought.ok, true)
  assert.equal(store.buy('jammer', rich).reason, 'owned')

  const reloaded = createTacticalStore(s)
  assert.equal(reloaded.owns('jammer'), true)
  assert.equal(reloaded.owns('emp'), false)
  assert.equal(reloaded.buy('nonexistent', rich).reason, 'part')
})

test('saFeatures persists and validates tactical gadget preference', () => {
  const s = mem()
  assert.equal(CONTROL_DEFAULTS.gadget, 'none')
  assert.equal(sanitiseControls({ gadget: 'bogus' }).gadget, 'none')
  assert.equal(sanitiseControls({ gadget: 'jammer' }).gadget, 'jammer')
  saveControls(s, { ...CONTROL_DEFAULTS, gadget: 'emp' })
  assert.equal(loadControls(s).gadget, 'emp')
})

test('radio jammer freezes star climb, blocks reinforcements/air unit, and speeds cool-down', () => {
  const { city, r } = makeCityAt()
  const chase = new Pursuit(city, 7)
  chase.heat = 5.2
  chase.meter = 0.5
  chase.blockIn = 0.01
  chase.stingIn = 0.01
  chase.air.rest = 0
  const player = makeCar(r.x, r.z, r.h)
  player.y = r.y
  player.speed = 24
  const rt = createTacticalRuntime(() => 'jammer')
  const res = rt.activate({ chase, car: player })
  assert.equal(res.ok, true)
  assert.equal(res.id, 'jammer')
  assert.equal(chase.jammed, 12)
  assert.equal(rt.activate({ chase, car: player }).reason, 'active')

  const env = { dt: 0.25, grip: 1 }
  const s = street(spec({ ...factory[2] }))
  for (let i = 0; i < 8; i++) chase.update(env.dt, player, s, env)
  assert.equal(chase.units.length, 0, 'no reinforcements spawn while jammed')
  assert.equal(chase.air.on, false, 'air unit stays grounded while jammed')
  assert.equal(chase.block, null, 'no roadblock deploys while jammed')
  assert.ok(chase.meter < 0.5, 'star escalation meter drains while jammed')
  assert.ok(chase.jammed < 12 && chase.jammed > 9)

  // Confirm cooldown blocks reactivation after active expires.
  rt.tick(12.1)
  assert.equal(rt.status().state, 'cooldown')
  assert.equal(rt.activate({ chase, car: player }).reason, 'cooldown')
  rt.tick(25)
  assert.equal(rt.status().state, 'ready')
})

test('emp stalls nearby pursuit cars, smoke blinds, flipper drops heat, overdrive surges', () => {
  const chase = {
    heat: 4,
    meter: 0.8,
    seen: false,
    blind: 0,
    units: [
      { role: 0, car: { x: 10, z: 0, vx: 20, vz: 0, speed: 20 } },
      { role: 0, car: { x: 120, z: 0, vx: 20, vz: 0, speed: 20 } },
    ],
  }
  const car = { x: 0, z: 0, tank: 0.2, surge: 0 }
  const emp = createTacticalRuntime(() => 'emp')
  const er = emp.activate({ chase, car })
  assert.equal(er.ok, true)
  assert.equal(er.affected, 1)
  assert.ok(chase.units[0].car.speed < 3)
  assert.ok(chase.units[0].emp > 0)
  assert.equal(chase.units[1].car.speed, 20)
  assert.ok(chase.blind >= 6)

  const smoke = createTacticalRuntime(() => 'smoke')
  smoke.activate({ chase: { blind: 0 } })
  const smokeTarget = { blind: 0 }
  assert.equal(smoke.activate({ chase: smokeTarget }).reason, 'active')

  const controls = { plateText: 'OLD11' }
  const flipper = createTacticalRuntime(() => 'flipper')
  const fr = flipper.activate({ chase, controls })
  assert.equal(fr.ok, true)
  assert.equal(fr.starsDropped, 1.5)
  assert.equal(chase.heat, 2.5)
  assert.equal(chase.meter, 0)
  assert.notEqual(controls.plateText, 'OLD11')

  const od = createTacticalRuntime(() => 'overdrive')
  od.activate({ car })
  assert.equal(car.tank, 1)
  assert.ok(car.surge >= 8)
})

test('armourHud reports armour %, glass rating, spike-proof solid rubber, and flat timer', () => {
  const bare = armourHud({ armour: 0, glass: 0, casing: 0 }, spec({ ...factory[2] }), 0.2, 0)
  assert.equal(bare.barFill, 0)
  assert.equal(bare.badge, 'NO ARM')
  assert.equal(bare.bodyPct, 80)
  assert.equal(bare.glassLabel, 'STD')
  assert.equal(bare.casingLabel, 'AIR')
  assert.equal(bare.spikeProof, false)

  const maxBuild = { armour: 2, glass: 1, casing: SPIKE_IMMUNE_CASING }
  const maxed = armourHud(maxBuild, spec({ ...factory[2], ...maxBuild }), 0, 0)
  assert.equal(maxed.barFill, 1)
  assert.equal(maxed.badge, 'ARMOUR 50%')
  assert.equal(maxed.glassLabel, 'BP', 'full armour upgrades glass readout to bulletproof')
  assert.equal(maxed.casingLabel, 'SPIKE-PROOF')
  assert.equal(maxed.spikeProof, true)

  const spiked = armourHud({ armour: 1, glass: 1, casing: 1 }, spec({ ...factory[2], armour: 1, glass: 1, casing: 1 }), 0, 7.2)
  assert.equal(spiked.casingLabel, 'FLAT 8s')
})

test('main menu lights tab, in-game live editor, armour HUD, and clean bottom viewport wiring', () => {
  const html = readFileSync(new URL('../public/index.html', import.meta.url), 'utf8')
  const game = readFileSync(new URL('../public/game.js', import.meta.url), 'utf8')
  const world = readFileSync(new URL('../public/world.js', import.meta.url), 'utf8')
  const css = readFileSync(new URL('../public/world.css', import.meta.url), 'utf8')

  assert.match(html, /id="lights">Lights<\/button>/)
  assert.match(html, /id="tune">Tech &amp; Tune<\/button>/)
  assert.match(game, /tab === 1\s*\?\s*\['glowZone', 'headlight', 'tint', 'coat', 'finish', 'calipers'\]/)
  assert.match(game, /data-gadget="1"/)
  assert.match(game, /onBuildChange\(nextBuild\)/)

  assert.match(world, /id="rw-armour"/)
  assert.match(world, /id="rw-def-badges"/)
  assert.match(world, /id="rw-gadget"/)
  assert.match(world, /id="rw-customizer"/)
  assert.match(world, /id="rw-hint" hidden/)
  assert.match(world, /go\('Car and lights', 'F3'/)
  assert.match(world, /go\('Boot and carry', 'I'/)
  assert.match(world, /Radio \/ Next track  ·  O/)
  assert.match(world, /Online world  ·  U/)
  assert.match(world, /Controls, keys & map credits/)
  // The key card is for a new player's first minute only, and never under a panel.
  assert.match(css, /#rw-hint\[hidden\],\n#roam-world:has\(#rw-panel:not\(\[hidden\]\)\) #rw-hint \{\s*display: none;/)
  assert.match(world, /let newcomer = played < 60/)
  assert.match(world, /newcomer = drivenFor < 12/)
  assert.match(css, /#rw-bars #rw-armour/)
  assert.match(css, /#rw-customizer/)
})
