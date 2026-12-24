// Faces of their own (public/peoplelook.js LOOK, public/walkers.js wear): striking, ordinary and rough.
import test from 'node:test'
import assert from 'node:assert/strict'
import * as THREE from '../public/three.module.min.js'
import { City } from '../public/roam.js'
import { FIGURES, SHARES, createWalkers, walkerVertex } from '../public/walkers.js'
import { LOOK, peopleFragment, peopleVertex } from '../public/peoplelook.js'

const WOMEN = new Set(['woman', 'lady', 'gogo', 'braids', 'baddie', 'curvy', 'thick', 'hoodgirl'])

test('looks are shared out alike among men and women and every skin, and children keep their own face', () => {
  const city = new City()
  city.add(0, 0, { n: ['Long Street'], r: [[6, 0, 0, 74, 2, 0, 60, [0, 1000, 5000, 1000]]], b: [] })
  let seed = 5
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const walkers = createWalkers({ scene: new THREE.Scene(), city, ground: () => 0, random, capacity: 6000, shadows: false })
  const e = city.nearestRoad(250, -100, 60).e, count = {}
  const add = (key, look) => { const c = (count[key] ??= [0, 0, 0, 0]); c[look]++ }
  for (let i = 0; i < 5000; i++) {
    const p = walkers.send(e, [{ x: 0, z: 0 }], { figure: FIGURES[i % FIGURES.length] }), name = FIGURES[p.kind]
    assert.equal(Math.floor(p.skin[3] / 8), p.look, 'the shader is told')
    assert.ok(p.skin[3] % 8 < 7 && p.girth > 0.9 && p.girth < 1.1)
    if (name === 'child') { assert.equal(p.look, LOOK.built); assert.ok(p.skin[3] < 8); continue }
    add(WOMEN.has(name) ? 'women' : 'men', p.look)
    add(p.skin[0] < 0.17 ? 'dark' : 'light', p.look)
    if (['curvy', 'thick', 'heavy'].includes(name)) add('big', p.look)
  }
  for (const [key, c] of Object.entries(count)) {
    const n = c.reduce((a, b) => a + b)
    assert.equal(c[LOOK.built], 0, key)
    assert.ok(Math.abs(c[LOOK.model] / n - SHARES.model) < 0.06, key + ' models ' + c[LOOK.model] / n)
    assert.ok(Math.abs(c[LOOK.rough] / n - SHARES.rough) < 0.06, key + ' rough ' + c[LOOK.rough] / n)
  }
  assert.deepEqual(Object.keys(count).sort(), ['big', 'dark', 'light', 'men', 'women'])
  walkers.dispose()
})

test('the face is shaped before it is posed, and only where the figure is drawn close or far alike', () => {
  const v = peopleVertex(walkerVertex(THREE.ShaderLib.standard.vertexShader))
  const shaped = v.indexOf('ppShape(wkPosition, aSkin.w'), posed = v.indexOf('wkPose(wkPosition, objectNormal)')
  assert.ok(shaped > 0 && shaped < posed)
  assert.ok((v.match(/attribute /g) ?? []).length <= 11, 'sixteen attributes with three\'s own five')
  assert.ok(/float model =/.test(peopleFragment(THREE.ShaderLib.standard.fragmentShader)))
})
