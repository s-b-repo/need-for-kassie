// People on the pavements: how they move, what a car does to them, and the shader that poses them.
// Synthetic streets, no map pack and no browser needed.
import { test } from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { City } from '../public/roam.js'
import { createWalkers, walkerPose, walkerVertex, walkerDepthVertex, strideLength, HIT_SPEED } from '../public/walkers.js'
import { peopleVertex, peopleFragment } from '../public/peoplelook.js'

// Long Street runs east along 100 m north; Side Street crosses it at x = 150 m. Both are 6.5 m wide.
const suburb = {
  n: ['Long Street', 'Side Street'],
  r: [
    [6, 0, 0, 65, 2, 0, 60, [0, 1000, 1500, 1000]],
    [6, 0, 0, 65, 2, 0, 60, [1500, 1000, 3000, 1000]],
    [6, 1, 0, 65, 2, 0, 60, [1500, 0, 1500, 1000]],
    [6, 1, 0, 65, 2, 0, 60, [1500, 1000, 1500, 2500]],
  ],
  b: [[45, 0, 0, 1, -1, [500, 1150, 700, 1150, 700, 1300, 500, 1300]]],
}
const KERB = 3.25, DT = 0.016, PAVEMENT = -(100 + KERB + 1.9) // z of a line along Long Street's northern pavement
function town(seed = 7, capacity = 40) {
  const city = new City()
  city.scenery = false
  city.add(0, 0, suburb)
  const random = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296)
  const scene = new THREE.Scene()
  return { city, scene, walkers: createWalkers({ scene, city, ground: () => 0, random, capacity, shadows: false }) }
}
const parked = { x: 150, z: -300, h: 0, vx: 0, vz: 0 } // well away from every pavement
const wrap = (a) => a - 2 * Math.PI * Math.round(a / (2 * Math.PI))
// Is the person's centre inside the car's own outline (4.3 × 1.8 m about its heading)?
function inside(p, c, length = 4.3, width = 1.8) {
  const rx = p.x - c.x, rz = p.z - c.z
  const f = rx * Math.sin(c.h) - rz * Math.cos(c.h), l = rz * Math.sin(c.h) + rx * Math.cos(c.h)
  return Math.abs(f) < length / 2 && Math.abs(l) < width / 2
}
// One person made to stand at a spot and, unless `alert`, to notice nothing.
function plant(walkers, x, z, alert = false) {
  const p = walkers.people[0]
  walkers.people.length = 1
  Object.assign(p, { x, z, vx: 0, vz: 0, h: 0, wait: 1e6, face: 0, fear: 0, jog: false, act: 0 })
  if (!alert) p.reflex = 1e6
  return p
}

test('the walk in the shader plants each foot: no sliding, no sinking, knees that bend', () => {
  // The part of the shader between the core marks is scalar GLSL. Read as JavaScript it is the same
  // arithmetic, so the gait can be measured here without a graphics card.
  const k = core(walkerPose)
  const { WK_HIP, WK_LT, WK_LS, WK_ANK, WK_BALL, WK_HEEL } = k
  for (const [g, seed] of [[0.6, 0.2], [1, 0], [1, 0.5], [1, 1], [1.5, 0.5], [2, 0], [2, 1]]) {
    const stride = k.wkStride(g, seed), duty = k.wkDuty(g)
    assert.ok(Math.abs(stride - strideLength(g, seed)) < 1e-9, 'the game and the shader agree on the length of a stride')
    let swing = 0, low = 9, high = 0, was = null, lowest = 9
    for (let i = 0; i <= 500; i++) {
      const ph = i / 500, hipY = k.wkHipY(ph, g, seed), foot = k.wkFoot(ph, g, seed), leg = k.wkLeg(foot, hipY)
      // Where the solved leg really puts the ankle, heel and ball of the foot, relative to the hip's x.
      const shin = leg.x - leg.y, pitch = shin + leg.z
      const az = WK_LT * Math.sin(leg.x) + WK_LS * Math.sin(shin), ay = hipY - WK_LT * Math.cos(leg.x) - WK_LS * Math.cos(shin)
      const heel = [az - WK_HEEL * Math.cos(pitch) + WK_ANK * Math.sin(pitch), ay - WK_HEEL * Math.sin(pitch) - WK_ANK * Math.cos(pitch)]
      const ball = [az + WK_BALL * Math.cos(pitch) + WK_ANK * Math.sin(pitch), ay + WK_BALL * Math.sin(pitch) - WK_ANK * Math.cos(pitch)]
      assert.ok(Math.abs(pitch - foot.z) < 1e-9)
      lowest = Math.min(lowest, heel[1], ball[1])
      low = Math.min(low, hipY); high = Math.max(high, hipY)
      if (ph < duty) {
        // On the ground the leg reaches its mark, and the part of the foot bearing the weight (heel,
        // then the whole sole, then the ball) stays put on the road while the body moves on by ph × stride.
        assert.ok(Math.hypot(az - foot.x, ay - foot.y) < 0.002, `gait ${g}: the foot is ${Math.hypot(az - foot.x, ay - foot.y)} m off its mark`)
        const s = ph / duty, part = s < 0.16 ? 0 : s > 0.55 ? 2 : 1
        const at = (part === 0 ? heel[0] : part === 2 ? ball[0] : az) + ph * stride, height = part === 0 ? heel[1] : part === 2 ? ball[1] : ay - WK_ANK
        if (was && was.part === part) assert.ok(Math.abs(at - was.at) < 0.002, `gait ${g}: a planted foot slid ${at - was.at} m`)
        assert.ok(Math.abs(height) < 0.003, `gait ${g}: a planted foot is ${height} m off the ground`)
        was = { part, at }
      } else swing = Math.max(swing, leg.y)
      assert.ok(leg.y > 0 && leg.y < 2.4, 'knees bend one way only')
    }
    assert.ok(lowest > -0.003, `gait ${g}: a foot went ${-lowest} m into the ground`)
    assert.ok(swing > (g > 1.2 ? 1.4 : 0.8), `gait ${g}: the swinging knee bends (${swing})`)
    assert.ok(high - low > 0.008 && high - low < 0.1 && high < WK_HIP, `gait ${g}: bob ${high - low}`)
  }
  // Standing: both feet under the hips, legs all but straight, no bob.
  for (const ph of [0, 0.3, 0.77]) {
    const hipY = k.wkHipY(ph, 0, 0.4), foot = k.wkFoot(ph, 0, 0.4), leg = k.wkLeg(foot, hipY)
    assert.ok(Math.abs(hipY - WK_HIP) < 0.004 && Math.abs(foot.x) < 1e-9 && Math.abs(foot.y - WK_ANK) < 1e-9 && leg.y < 0.15)
  }
  // Running takes longer strides than walking, and each foot spends less of them on the ground.
  assert.ok(k.wkStride(2, 0.5) > 1.6 * k.wkStride(1, 0.5) && k.wkDuty(2) < 0.5 && k.wkDuty(1) > 0.55)
})

test("the pose is patched into three's own shaders, for the sun's shadow pass as well", () => {
  const lambert = walkerVertex(THREE.ShaderLib.lambert.vertexShader), depth = walkerDepthVertex(THREE.ShaderLib.depth.vertexShader)
  for (const s of [lambert, depth]) {
    assert.equal(s.split('void wkPose(').length, 2)
    // The pose is declared before main and used inside it.
    assert.ok(s.indexOf('void wkPose(') < s.indexOf('void main()') && s.indexOf('wkPose(', s.indexOf('void main()')) > 0)
    for (const name of ['aLimb', 'aGait', 'aPose', 'uTime']) assert.ok(s.includes(name))
  }
  // Normals are turned before three uses them, and the position three starts from is the posed one.
  const order = ['#include <beginnormal_vertex>', 'wkPose(wkPosition, objectNormal);', '#include <defaultnormal_vertex>', '#include <begin_vertex>', 'transformed = wkPosition;', '#include <project_vertex>']
  assert.deepEqual(order.map((t) => lambert.indexOf(t)), order.map((t) => lambert.indexOf(t)).sort((a, b) => a - b))
  assert.ok(order.every((t) => lambert.includes(t)))
  assert.ok(depth.indexOf('wkPose(transformed, wkNormal);') > depth.indexOf('#include <begin_vertex>'))
  assert.ok(depth.indexOf('wkPose(transformed, wkNormal);') < depth.indexOf('#include <project_vertex>'))
  // three declares these itself or not at all; the patch must not use a name twice.
  for (const chunk of Object.values(THREE.ShaderChunk)) assert.ok(!/\bwk[A-Z]\w*|\bWK_|\buTime\b|\baGait\b|\baPose\b|\baLimb\b/.test(chunk))
  assert.throws(() => walkerVertex('void main() {}'), /no #include <common>/)
  // GLSL ES has no implicit conversions: every number in the pose is written as a float.
  const code = walkerPose.replace(/\/\/.*$/gm, '')
  assert.equal(code.match(/(?<![\w.])\d+(?![\w.])/g), null)

  const { scene, walkers } = town()
  const mesh = scene.children[0]
  assert.equal(scene.children.length, 1)
  assert.ok(mesh.isInstancedMesh && mesh.customDepthMaterial.isMeshDepthMaterial)
  assert.equal(mesh.customDepthMaterial.depthPacking, THREE.RGBADepthPacking)
  const a = { uniforms: {}, vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader }, b = { uniforms: {}, vertexShader: THREE.ShaderLib.depth.vertexShader }
  mesh.material.onBeforeCompile(a)
  mesh.customDepthMaterial.onBeforeCompile(b)
  assert.equal(a.vertexShader, peopleVertex(walkerVertex(THREE.ShaderLib.standard.vertexShader)))
  // WebGL 2 promises sixteen attributes and counts every one declared: three's position, normal and uv, four
  // for the instance matrix, and ours. One more and the program does not link on many GPUs.
  assert.equal(mesh.material.vertexColors, false)
  assert.ok(7 + a.vertexShader.match(/^attribute /gm).length <= 16)
  assert.ok(!a.vertexShader.includes('vColor.rgb'))
  // The painting of skin, eyes, hair and cloth is in, once, and three's own names are left alone.
  assert.equal(a.fragmentShader.split('float ppNoise(').length, 2)
  for (const chunk of Object.values(THREE.ShaderChunk)) assert.ok(!/\bpp[A-Z]\w*|\bvRest\b|\bvLook\b|\bvWho\b/.test(chunk))
  assert.throws(() => peopleFragment('void main() {}'), /no #include <common>/)
  assert.equal(b.vertexShader, depth)
  assert.equal(a.uniforms.uTime, b.uniforms.uTime)
  walkers.update(0.5, parked)
  assert.equal(a.uniforms.uTime.value, 0.1) // a long frame is taken as a tenth of a second
  // The plain figure has a ring of corners at each knee and elbow to bend at.
  const g = mesh.geometry.attributes
  for (const [limb, y] of [[1, 0.47], [2, 0.47], [3, 1.1], [4, 1.1]]) {
    let ring = 0, above = 0, below = 0
    for (let i = 0; i < g.position.count; i++) {
      if (g.aLimb.getX(i) !== limb) continue
      const dy = g.position.getY(i) - y
      if (Math.abs(dy) < 1e-6) ring++
      else if (dy > 0.2) above++
      else if (dy < -0.2) below++
    }
    assert.ok(ring >= 8 && above >= 4 && below >= 4, `limb ${limb}: ${ring} corners at the joint`)
  }
  for (const name of ['aGait', 'aPose']) assert.equal(g[name].itemSize, 4)
  walkers.dispose()
  assert.equal(scene.children.length, 0)
})

test('people walk at their own pace, stand about, turn smoothly, and do not walk through each other', () => {
  const { walkers } = town(7, 60)
  const seen = new Map()
  let closest = 9, turn = 0, acts = new Set(), standing = 0, jogging = 0
  for (let step = 0; step < 2500; step++) {
    walkers.update(DT, parked, [parked])
    const all = walkers.people
    for (let i = 0; i < all.length; i++) {
      const p = all[i], was = seen.get(p)
      assert.equal(p.state, 'up')
      if (was) {
        turn = Math.max(turn, Math.abs(wrap(p.h - was.h)))
        // The stride is paid out by the ground covered.
        const stepped = (((p.phase - was.phase) % 1) + 1) % 1
        assert.ok(Math.abs(stepped * p.size * strideLength(p.gait, p.seed) - Math.hypot(p.vx, p.vz) * DT) < 1e-9)
        assert.ok(Math.hypot(p.x - was.x, p.z - was.z) < 0.15, 'nobody jumps from place to place')
      }
      seen.set(p, { h: p.h, x: p.x, z: p.z, phase: p.phase })
      // Away from the junction, where they cross, everybody stays off the carriageway.
      if (Math.hypot(p.x - 150, p.z + 100) > 12) assert.ok(Math.min(Math.abs(-p.z - 100), Math.abs(p.x - 150)) > KERB + 0.3, `in the road at ${p.x}, ${p.z}`)
      for (let j = i + 1; j < all.length; j++) closest = Math.min(closest, Math.hypot(p.x - all[j].x, p.z - all[j].z))
      if (step === 1200) {
        acts.add(p.act)
        const v = Math.hypot(p.vx, p.vz)
        if (v < 0.05 && p.gait < 0.05) standing++
        if (v > 2.2 && p.gait > 1.3) jogging++
      }
    }
  }
  assert.ok(turn > 0.01 && turn <= 7 * DT + 1e-9, `fastest turn in a frame: ${turn} rad`)
  assert.ok(closest > 0.15, `two people came within ${closest} m of each other's centres`)
  assert.ok(standing >= 2 && jogging >= 1, `${standing} standing, ${jogging} jogging`)
  assert.ok(acts.has(1) && (acts.has(2) || acts.has(3)), 'someone on the phone, someone talking or with folded arms')
  const paces = walkers.people.filter((p) => !p.jog && p.wait <= 0).map((p) => Math.hypot(p.vx, p.vz))
  assert.ok(Math.max(...paces) - Math.min(...paces.filter((v) => v > 0.8)) > 0.3, 'walking speeds differ')
  assert.equal(walkers.down, 0)
  assert.equal(walkers.knocked, 0)
  walkers.dispose()
})

test('a car at speed along the pavement knocks someone down, who gets up and walks off again', () => {
  const { walkers } = town()
  const car = { x: 20, z: PAVEMENT, h: Math.PI / 2, vx: 15, vz: 0 }
  let hit = null, who = null
  for (let step = 0; step < 1500 && !hit; step++) {
    car.x += car.vx * DT
    if (car.x > 290) car.x = 10
    walkers.update(DT, car, [car])
    if (walkers.hits.length) {
      hit = { ...walkers.hits[0] }
      who = walkers.people.filter((p) => p.state === 'thrown')
    }
    // Nobody still on their feet is ever left inside the car.
    for (const p of walkers.people) assert.ok(p.state !== 'up' || !inside(p, car))
  }
  assert.ok(hit, 'the car reached somebody')
  assert.equal(who.length, 1)
  const p = who[0]
  assert.deepEqual(Object.keys(hit).sort(), ['by', 'p', 'speed', 'x', 'y', 'z'])
  assert.equal(hit.by, 0)
  assert.ok(Math.abs(hit.speed - 15) < 1e-9)
  assert.ok(Math.abs(hit.x - car.x) < 2.6 && Math.abs(hit.z - car.z) < 1.3 && hit.y > 0.5 && hit.y < 1.2)
  assert.equal(walkers.down, 1)
  assert.equal(walkers.knocked, 1)
  // The car stops. The report is for that one frame only.
  car.vx = 0
  walkers.update(DT, car, [car])
  assert.equal(walkers.hits.length, 0)
  let seconds = DT, landed = null, up = null, walking = null, highest = 0, tumble = 0
  while (seconds < 20 && !walking) {
    walkers.update(DT, car, [car])
    seconds += DT
    highest = Math.max(highest, p.lift)
    tumble = Math.max(tumble, Math.abs(p.tilt))
    if (p.state === 'down' && !landed) {
      landed = { x: p.x, z: p.z, seconds }
      // Thrown the way the car was going, and lying flat.
      assert.ok(p.x - hit.x > 3 && p.x - hit.x < 9.5 && Math.abs(p.z - hit.z) < 2.5, `thrown ${p.x - hit.x} m on`)
      assert.ok(Math.abs(Math.abs(p.tilt) - Math.PI / 2) < 1e-9 && p.limp === 1 && p.lift === 0)
    }
    if (p.state === 'down') assert.deepEqual([p.x, p.z], [landed.x, landed.z])
    if (p.state !== 'up') assert.equal(walkers.down, 1)
    if (p.state === 'up' && !up) up = seconds
    if (up && Math.hypot(p.vx, p.vz) > 0.5 && p.gait > 0.3) walking = seconds
  }
  assert.ok(highest > 0.5 && highest <= 1.3 && tumble > Math.PI, `flew ${highest} m high, turned ${tumble} rad`)
  assert.ok(landed && landed.seconds < 1.2)
  assert.ok(up > landed.seconds + 3 && walking && walking < 20, `up after ${up} s, walking after ${walking} s`)
  assert.equal(walkers.down, 0)
  assert.equal(p.tilt, 0)
  assert.ok(walkers.people.includes(p))
  walkers.dispose()
})

test('who a car knocks down: its real outline, its speed, and whether they saw it coming', () => {
  const run = (cars, seconds, each) => {
    const { walkers } = town()
    walkers.update(DT, parked, [])
    const p = plant(walkers, 100, -140, cars.alert)
    const hits = []
    for (let t = 0; t < seconds; t += DT) {
      for (const c of cars) { c.x += (c.vx ?? 0) * DT; c.z += (c.vz ?? 0) * DT }
      walkers.update(DT, cars[0], cars, 1 / 40) // nobody new arrives
      hits.push(...walkers.hits)
      each?.(p, walkers)
    }
    return { p, hits, walkers }
  }
  // Heading north (−z) at 15 m/s, straight at someone who has not noticed: thrown on ahead.
  let r = run([{ x: 100, z: -110, h: 0, vx: 0, vz: -15 }], 4)
  assert.equal(r.hits.length, 1)
  assert.ok(r.p.state !== 'up' && r.p.z < -143 && r.p.z > -146 && Math.abs(r.p.x - 100) < 2.5)
  const far15 = -140 - r.p.z, down15 = r.p.downFor
  // Twice as fast: thrown further, but no further than nine metres, and down for longer.
  r = run([{ x: 100, z: -80, h: 0, vx: 0, vz: -30 }], 4)
  assert.equal(r.hits.length, 1)
  assert.equal(r.hits[0].speed, 30)
  assert.ok(-140 - r.p.z > far15 + 1 && -140 - r.p.z <= 9 && r.p.downFor > down15 + 1)
  // Lying there, they are not struck again by the next car, and stay down while it is over them.
  r = run([{ x: 100, z: -110, h: 0, vx: 0, vz: -15 }, { x: 100, z: -95, h: 0, vx: 0, vz: -15 }], 4)
  assert.deepEqual(r.hits.map((h) => h.by), [0])
  const still = { x: r.p.x, z: r.p.z, h: 0, vx: 0, vz: 0 }
  for (let t = 0; t < 15; t += DT) r.walkers.update(DT, still, [still], 1 / 40)
  assert.equal(r.p.state, 'down')
  assert.equal(r.walkers.hits.length, 0)
  // The second car in the list is reported as car 1.
  r = run([{ ...parked }, { x: 100, z: -110, h: 0, vx: 0, vz: -15 }], 3)
  assert.deepEqual(r.hits.map((h) => h.by), [1])
  // Passing 1.3 m to one side misses with a car 1.8 m wide, whichever way it faces along its path...
  for (const h of [0, Math.PI]) assert.equal(run([{ x: 101.3, z: -110, h, vx: 0, vz: -15 }], 3).hits.length, 0)
  // ...hits when the car is sideways across it, or wider, or known only as a circle of 1.6 m.
  assert.equal(run([{ x: 101.3, z: -110, h: Math.PI / 2, vx: 0, vz: -15 }], 3).hits.length, 1)
  assert.equal(run([{ x: 101.3, z: -110, h: 0, vx: 0, vz: -15, width: 2.6 }], 3).hits.length, 1)
  assert.equal(run([{ x: 101.3, z: -110, vx: 0, vz: -15, r: 1.6 }], 3).hits.length, 1)
  assert.equal(run([{ x: 102.2, z: -110, vx: 0, vz: -15, r: 1.6 }], 3).hits.length, 0)
  // A long vehicle reaches them sooner than a short one would.
  r = run([{ x: 100, z: -125, h: 0, vx: 0, vz: -15, length: 12 }], 0.7)
  assert.equal(r.hits.length, 1)
  assert.equal(run([{ x: 100, z: -125, h: 0, vx: 0, vz: -15 }], 0.7).hits.length, 0)
  // Too fast to see in one frame at a low frame rate: still struck.
  r = (() => {
    const { walkers } = town()
    walkers.update(DT, parked, [])
    const p = plant(walkers, 100, -140), c = { x: 100, z: -110, h: 0, vx: 0, vz: -70 }, hits = []
    for (let n = 0; n < 12; n++) { c.z -= 7; walkers.update(0.1, c, [c], 1 / 40); hits.push(...walkers.hits) }
    return { p, hits }
  })()
  assert.equal(r.hits.length, 1)
  // Slower than the limit, the same car only shoulders them aside: never inside it, never down.
  const slow = { x: 100, z: -136, h: 0, vx: 0, vz: -(HIT_SPEED - 0.5) }
  r = run([slow], 6, (p) => assert.ok(p.state === 'up' && !inside(p, slow)))
  assert.equal(r.hits.length, 0)
  assert.ok(Math.abs(r.p.x - 100) > 0.9, 'moved out sideways')
  // Somebody who sees a car coming at 12 m/s gets out of its way in time.
  r = run(Object.assign([{ x: 100, z: -80, h: 0, vx: 0, vz: -12 }], { alert: true }), 8)
  assert.equal(r.hits.length, 0)
  assert.equal(r.p.state, 'up')
  assert.ok(Math.abs(r.p.x - 100) > 1.15)
  // A car with no speed or heading given at all (only a place) is something to stand clear of.
  r = run([{ x: 100.2, z: -140 }], 1)
  assert.equal(r.hits.length, 0)
  assert.ok(Math.hypot(r.p.x - 100.2, r.p.z + 140) >= 1.6 + 0.25)
})

test('scare sends the people nearby running from the spot, and nobody further off', () => {
  const { walkers } = town(7, 60)
  for (let i = 0; i < 200; i++) walkers.update(DT, parked, [parked])
  const spot = { x: 100, z: -105 }, from = (p) => Math.hypot(p.x - spot.x, p.z - spot.z)
  const near = walkers.people.filter((p) => from(p) < 60), far = walkers.people.filter((p) => from(p) >= 60)
  assert.ok(near.length >= 3 && far.length >= 3)
  assert.equal(walkers.scare(spot.x, spot.z, 60, 6), near.length)
  assert.ok(far.every((p) => p.fear === 0))
  for (let t = 0; t < 1; t += DT) walkers.update(DT, parked, [parked])
  assert.equal(walkers.fleeing, near.length)
  const start = new Map(near.map((p) => [p, from(p)]))
  for (let t = 0; t < 2; t += DT) walkers.update(DT, parked, [parked])
  for (const p of near) {
    const pace = (from(p) - start.get(p)) / 2
    assert.ok(pace > 2.2 && pace > p.pace * 1.4, `away at ${pace} m/s, walks at ${p.pace}`)
    assert.ok(p.gait > 1.5, 'running')
  }
  assert.ok(far.every((p) => p.fear === 0 && Math.hypot(p.vx, p.vz) < 4))
  // It wears off, and they go back to walking the pavements.
  for (let t = 0; t < 14; t += DT) walkers.update(DT, parked, [parked])
  assert.equal(walkers.fleeing, 0)
  for (const p of near) if (walkers.people.includes(p)) assert.ok(p.fear <= 0 && Math.hypot(p.vx, p.vz) < p.run * 0.85)
  assert.equal(walkers.knocked, 0)
  walkers.dispose()
})

test('what each person looks like and how they are posed follows them when others leave', () => {
  const { walkers, scene } = town(7, 50)
  const mesh = scene.children[0], a = mesh.geometry.attributes
  const car = { x: 20, z: PAVEMENT, h: Math.PI / 2, vx: 15, vz: 0 }
  let left = 0, poses = new Set()
  for (let step = 0; step < 1500; step++) {
    car.x += car.vx * DT
    if (car.x > 290) car.x = 10
    const before = new Set(walkers.people)
    // The street empties and fills again, so people leave from the middle of the list.
    walkers.update(DT, car, [car], step % 300 < 150 ? 1 : 0.5)
    for (const p of before) if (!walkers.people.includes(p)) left++
    assert.equal(mesh.count, walkers.count)
    assert.equal(walkers.down, walkers.people.filter((p) => p.state !== 'up').length)
    for (let i = 0; i < walkers.count; i++) {
      const p = walkers.people[i]
      for (const [name, value] of [['aTop', p.top], ['aLegs', p.legs], ['aSkin', p.skin]]) for (let c = 0; c < value.length; c++) assert.equal(a[name].array[value.length * i + c], Math.fround(value[c]))
      assert.deepEqual([...a.aGait.array.subarray(4 * i, 4 * i + 4)], [p.phase, p.gait, p.tilt, p.seed].map(Math.fround))
      assert.deepEqual([...a.aPose.array.subarray(4 * i, 4 * i + 4)], [(p.act === 3 && p.round ? 8 : p.act) + 0.27, -p.head, p.limp, p.bend].map(Math.fround))
      assert.ok(p.phase >= 0 && p.phase < 1 && p.gait >= 0 && p.gait <= 2 && p.limp >= 0 && p.limp <= 1 && Math.abs(p.bend) <= 1 && Math.abs(p.head) <= 1.2)
      mesh.getMatrixAt(i, M)
      M.decompose(at, turn, size)
      assert.ok(Math.abs(at.x - p.x) < 1e-3 && Math.abs(at.z - p.z) < 1e-3 && Math.abs(at.y - p.lift) < 1e-5 && Math.abs(size.x - p.scale * p.girth) < 1e-5 && Math.abs(size.y - p.scale) < 1e-5)
      poses.add(p.state)
    }
  }
  assert.ok(left > 8, `${left} people left`)
  assert.ok(poses.has('thrown') && poses.has('down') && poses.has('rising'), [...poses].join() + ' ' + walkers.knocked)
  walkers.clear()
  assert.deepEqual([walkers.count, walkers.down, walkers.fleeing, walkers.hits.length, mesh.count], [0, 0, 0, 0, 0])
  walkers.update(DT, car, [car])
  assert.ok(walkers.count > 5)
  walkers.dispose()
})
const M = new THREE.Matrix4(), at = new THREE.Vector3(), turn = new THREE.Quaternion(), size = new THREE.Vector3()

// Turns the scalar core of the walkers' shader into JavaScript: float and vec3 declarations become
// `let`, functions lose their types, and the GLSL built-ins it uses are supplied.
function core(glsl) {
  let src = glsl.slice(glsl.indexOf('// core>'), glsl.indexOf('// <core'))
  assert.ok(src.length > 1000)
  const consts = [...glsl.matchAll(/const float (\w+) = ([^;]+);/g)].map((m) => `const ${m[1]} = ${m[2]};`).join('\n')
  src = src.replace(/\b(?:float|vec3)\s+(\w+)\s*\(([^)]*)\)\s*\{/g, (_, name, args) => `function ${name}(${args.replace(/\b(?:float|vec3)\s+/g, '')}) {`)
  src = src.replace(/\b(?:float|vec3)\s+(\w+)\s*=/g, 'let $1 =')
  assert.ok(!/\b(?:float|vec[234]|inout|out)\s/.test(src.replace(/\/\/.*$/gm, '')), 'the core is scalar GLSL this reader understands')
  const lib = `const { sin, cos, sqrt, min, max, abs, acos, pow } = Math
const atan = Math.atan2, vec3 = (x, y, z) => ({ x, y, z }), fract = (x) => x - Math.floor(x)
const clamp = (x, a, b) => min(max(x, a), b), mix = (a, b, t) => a + (b - a) * t
const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
`
  return new Function(lib + consts + '\n' + src + '\nreturn { wkDuty, wkStride, wkFoot, wkHipY, wkLeg, WK_HIP, WK_LT, WK_LS, WK_ANK, WK_BALL, WK_HEEL }')()
}

test('fell puts the nearest person down for good, away from the shot, and is not a car knock-down', () => {
  const { walkers } = town(7, 60)
  for (let i = 0; i < 200; i++) walkers.update(DT, parked, [parked])
  const p0 = walkers.people[0], shooter = { x: p0.x - 8, z: p0.z }
  assert.equal(walkers.fell(p0.x + 40, p0.z + 40, 1, shooter), -1, 'nobody there')
  const i = walkers.fell(p0.x + 0.2, p0.z, 2, shooter)
  const p = walkers.people[i]
  assert.ok(i >= 0 && Math.hypot(p.x - p0.x - 0.2, p.z - p0.z) <= 2)
  const x0 = p.x
  for (let t = 0; t < 1.5; t += DT) walkers.update(DT, parked, [parked])
  assert.equal(p.state, 'down')
  assert.ok(p.x > x0 + 0.5, 'fell away from the shooter, to the east')
  // Still down long after a car's knock-down would have them back up.
  for (let t = 0; t < 30; t += DT) walkers.update(DT, parked, [parked])
  assert.equal(p.state, 'down')
  assert.equal(walkers.down, 1)
  assert.equal(walkers.knocked, 0)
  assert.equal(walkers.hits.length, 0)
  // Somebody already down is not felled again.
  assert.notEqual(walkers.fell(p.x, p.z, 0.5, shooter), i)
  walkers.dispose()
})

test('soft-tissue motion is in the body branch of the pose, and the pack loader reads its weights', async () => {
  const { readFile } = await import('node:fs/promises')
  assert.match(walkerPose, /attribute vec2 aSoft;/)
  assert.match(walkerPose, /vec3 wkSoft\(vec3 p, vec2 soft, float ph, float g\)/)
  // Only the body moves (the limbs are 0 in the packs anyway), on the rest pose before it leans and turns.
  const body = walkerPose.slice(walkerPose.indexOf('  } else {\n    // Soft tissue'))
  assert.ok(body.indexOf('p += wkSoft(p, aSoft, ph, g);') < body.indexOf('p.xz = wkTurn(p.xz, turn);'))
  assert.equal(walkerPose.match(/wkSoft\(p, aSoft/g).length, 1)
  const loader = await readFile(new URL('../public/streetPack.js', import.meta.url), 'utf8')
  assert.match(loader, /setAttribute\('aSoft', attr\(Uint8Array, 'soft', 2, true\)\)/)
  // people3 carries the weights the loader reads: two bytes a vertex.
  const pack = JSON.parse(await readFile(new URL('../public/assets/people3.json', import.meta.url), 'utf8'))
  for (const f of pack.figures) assert.equal(f.soft[1], 2 * f.vertices, f.name)
})
