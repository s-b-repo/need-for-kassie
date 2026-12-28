// The testing yard in the open city: a driving course between cones on open ground, with a man with a clipboard. The judging
// is in yard.js; gantrylife.js decides who may take it and what a pass is worth.
//
//   const yard = createYardLife(h)
//   yard.start(place, { practice, done(passed) })   place: { x, z, h } where the course begins; begins a job of its own
//   yard.frame(), yard.step(dt), yard.ended(result), yard.dispose()
import * as THREE from './three.module.min.js'
import { createTest, TASKS } from './yard.js'

const { sin, cos, max, min, round, PI } = Math
const MOST = 90 // cones at most, whatever he drives

export function createYardLife(h) {
  const { car, scene, el, city } = h
  // Everything there is made once and only shown when it is wanted.
  const parts = [[0.44, 0.05, 0.44, 0x2a2622]], tone = new THREE.Color()
  const shape = (() => {
    const p = [], n = [], c = []
    const add = (g, colour) => { const q = g.toNonIndexed(); p.push(...q.attributes.position.array); n.push(...q.attributes.normal.array); tone.setHex(colour); for (let i = 0; i < q.attributes.position.count; i++) c.push(tone.r, tone.g, tone.b); g.dispose(); q.dispose() }
    for (const [w, y, d, colour] of parts) add(new THREE.BoxGeometry(w, y, d).translate(0, y / 2, 0), colour)
    add(new THREE.CylinderGeometry(0.13, 0.19, 0.3, 10, 1, true).translate(0, 0.2, 0), 0xe8541c)
    add(new THREE.CylinderGeometry(0.08, 0.13, 0.16, 10, 1, true).translate(0, 0.43, 0), 0xf4f1ea)
    add(new THREE.CylinderGeometry(0.03, 0.08, 0.2, 10).translate(0, 0.61, 0), 0xe8541c)
    const g = new THREE.BufferGeometry()
    for (const [name, list] of [['position', p], ['normal', n], ['color', c]]) g.setAttribute(name, new THREE.Float32BufferAttribute(list, 3))
    return g
  })()
  const cones = new THREE.InstancedMesh(shape, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }), MOST)
  Object.assign(cones, { visible: false, frustumCulled: false, castShadow: !h.low })
  // A painted line, stretched to every side of the boxes; and the plate.
  const paint = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 0.03, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), 12)
  Object.assign(paint, { visible: false, frustumCulled: false })
  paint.setColorAt(0, tone.set('#ffffff'))
  const plate = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.06, 8), new THREE.MeshStandardMaterial({ color: 0x77808a, metalness: 0.6, roughness: 0.45 }))
  plate.visible = false
  scene.add(cones, paint, plate)
  for (const m of [cones, paint, plate]) try { h.renderer.compile?.(m, h.camera, scene) } catch {}

  const hud = el('div'), cells = {}, tilt = el('i'), bar = el('div', 'tilt')
  hud.id = 'rw-yard'
  hud.hidden = true
  for (const [id, name] of TASKS) { const b = el('span', '', name); cells[id] = b; hud.append(b) }
  bar.append(el('small', '', 'Roll-back'), tilt)
  hud.append(bar)
  h.root.append(hud)

  let run = null
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), P = new THREE.Vector3(), S = new THREE.Vector3(1, 1, 1), E = new THREE.Euler()
  const out = (x, z) => ({ x: run.at.x + x * cos(run.at.h) + z * sin(run.at.h), z: run.at.z + x * sin(run.at.h) - z * cos(run.at.h) })
  const floor = (p) => city.surface(p.x, p.z, h.ground(p.x, p.z) + 1).y
  function place(i) {
    const c = run.test.cones[i], p = out(c.x, c.z)
    E.set(c.down ? PI / 2 : 0, -run.at.h + (c.down ? i : 0), 0, 'YXZ')
    M.compose(P.set(p.x, floor(p) + (c.down ? 0.18 : 0), p.z), Q.setFromEuler(E), S)
    cones.setMatrixAt(i, M)
    cones.instanceMatrix.needsUpdate = true
  }
  function lines() {
    let n = 0
    const now = run.test.task
    for (const id of ['dock', 'park', 'plate']) {
      const [x0, x1, z0, z1] = run.test.boxes[id], on = now === id || (now === 'hill' && id === 'plate')
      for (const [x, z, w, d] of [[(x0 + x1) / 2, z0, x1 - x0, 0.14], [(x0 + x1) / 2, z1, x1 - x0, 0.14], [x0, (z0 + z1) / 2, 0.14, z1 - z0], [x1, (z0 + z1) / 2, 0.14, z1 - z0]]) {
        const p = out(x, z)
        M.compose(P.set(p.x, floor(p) + 0.05, p.z), Q.setFromEuler(E.set(0, -run.at.h, 0)), S.set(w, 1, d))
        paint.setMatrixAt(n, M)
        paint.setColorAt(n++, tone.set(on ? '#ffce38' : '#8d9399'))
      }
    }
    S.set(1, 1, 1)
    paint.count = n
    paint.instanceMatrix.needsUpdate = paint.instanceColor.needsUpdate = true
  }
  const local = () => { const x = car.x - run.at.x, z = car.z - run.at.z, a = run.at.h; return { x: x * cos(a) + z * sin(a), z: x * sin(a) - z * cos(a), h: car.h - a, speed: car.speed } }
  function away() {
    cones.visible = paint.visible = plate.visible = false
    hud.hidden = true
    run = null
  }
  function set(x, z, a) {
    Object.assign(car, { x, z, h: a, vx: 0, vz: 0, w: 0, speed: 0 })
    car.y = floor(car)
    h.features.run('landed', x, z)
  }
  const SAID = { dock: 'In. He looks surprised', park: 'Parked. He measures it with his shoe', hill: 'Up and away. The motor under the plate sighs' }

  return {
    get on() { return !!run },
    start(at, { practice = false, done }) {
      if (h.job || run) return false
      const back = { x: car.x, z: car.z, h: car.h }
      run = { at, test: createTest({ hw: h.body.width / 2, hl: h.body.length / 2 }), back, done }
      cones.count = min(MOST, run.test.cones.length)
      for (let i = 0; i < cones.count; i++) place(i)
      lines()
      const p = out(0, 49)
      plate.position.set(p.x, floor(p) + 0.02, p.z)
      plate.rotation.y = -at.h
      cones.visible = paint.visible = plate.visible = true
      set(at.x, at.z, at.h)
      hud.hidden = false
      h.begin({ id: 'driving-test', name: practice ? 'Practice round' : 'Driving test', text: '', kind: 'test' }, {
        pay: 0,
        run(dt) {
          if (!run) return null
          const t = run.test, c = local(), task = TASKS.find(([id]) => id === t.task)
          for (const n of t.step(dt, c)) {
            if (n.type === 'cone') { place(n.n); h.cue('crash', { strength: 1 }); h.say('A cone. He writes it down', 2, { key: 'yard' }) }
            else if (n.type === 'roll') h.say('It rolled back ' + n.by.toFixed(1) + ' m. Again, from standing still', 3, { key: 'yard' })
            else if (n.type === 'out') h.say('Out of the yard. He waves the clipboard', 3, { key: 'yard' })
            else if (n.type === 'done') { lines(); h.playToneFX('streak'); h.say(SAID[n.task], 2.5, { key: 'yard' }) }
            else if (n.type === 'over') { h.end(n.passed, n.why); return null }
          }
          if (!run) return null
          return { text: task ? task[1] : 'Drive out at the far end', meta: (task ? task[2] : 'Slowly. He is still looking') + (t.faults ? '  ·  ' + t.faults + (t.faults === 1 ? ' fault' : ' faults') : ''), left: t.left, progress: t.held }
        },
      })
      return true
    },
    // He is on the plate: it pulls him back like a hill does.
    step(dt) {
      if (!run) return
      const pull = run.test.pull(local())
      if (!pull) return
      // The hand brake or the foot on the pedal holds him, as on a real one.
      if ((h.hand || car.brake) && car.speed < 0.6) { car.vx = car.vz = 0; return }
      car.vx -= sin(run.at.h) * pull * dt
      car.vz += cos(run.at.h) * pull * dt
    },
    frame() {
      if (!run) return
      const t = run.test, c = local(), v = -(car.vx * sin(run.at.h) - car.vz * cos(run.at.h))
      for (const [id] of TASKS) h.setCls('yard-' + id, cells[id], t.grade[id] === true ? 'ok' : t.grade[id] === false ? 'no' : t.task === id ? 'now' : '')
      const rolling = t.task === 'hill' && t.pull(c) ? max(0, min(1, v * 0.6)) : 0
      h.setScaleX('yard-tilt', tilt, round(rolling * 50) / 50)
      setHidden(bar, t.task !== 'hill')
    },
    ended({ job, won, why }) {
      if (job.id !== 'driving-test' || !run) return
      const { back, done } = run
      away()
      set(back.x, back.z, back.h)
      done?.(won, why)
    },
    dispose() {
      for (const m of [cones, paint, plate]) { scene.remove(m); m.geometry.dispose(); m.material.dispose() }
      cones.dispose()
      paint.dispose()
      hud.remove()
    },
  }
}
const setHidden = (node, off) => { if (node.hidden !== off) node.hidden = off }
