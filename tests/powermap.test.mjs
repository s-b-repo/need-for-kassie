// The picture of where the lights are on (powermap.js): right near the car, wherever it goes, and cheap when nothing changes.
import test from 'node:test'
import assert from 'node:assert/strict'
import { power, lampPower, DOT, DOTS, POWER_VERTEX } from '../public/powermap.js'

// Squares of a kilometre, dealt out over the twelve blocks.
const block = (x, z) => (((Math.floor(x / 1000) * 5 + Math.floor(z / 1000) * 7) % 12) + 12) % 12
const settle = (x, z, off) => { for (let n = 0; n < 60; n++) power.look(x, z, off) }

test('it shows what is on and off for two kilometres round the car, also after a long drive and a flip', () => {
  power.begin(block)
  let dark = new Set([3, 7])
  const off = (b) => dark.has(b)
  assert.equal(power.at(5, 5), 1, 'every light is on until somebody has looked')
  for (const [x, z] of [[120, -80], [900, 400], [90000, -61000], [-7300, 22544]]) {
    settle(x, z, off)
    assert.ok(power.settled)
    for (let i = -2000; i <= 2000; i += 230) for (let j = -2000; j <= 2000; j += 230) {
      const px = (Math.floor((x + i) / DOT) + 0.5) * DOT, pz = (Math.floor((z + j) / DOT) + 0.5) * DOT
      assert.equal(power.at(px, pz), dark.has(block(px, pz)) ? 0 : 1, px + ', ' + pz)
    }
  }
  const at = [-7300 + 31.25, 22544]
  dark = new Set([block(...at)]); power.look(-7300, 22544, off)
  assert.equal(power.at(...at), 0, 'one look is enough for a flip')
  dark = new Set(); power.look(-7300, 22544, off); assert.equal(power.at(...at), 1)
})

test('nothing is sent to the graphics card while nothing changes, and one frame never does it all', () => {
  let asked = 0
  power.begin((x, z) => (asked++, block(x, z)))
  power.look(0, 0, () => false)
  assert.ok(asked <= 384 && asked > 0)
  settle(0, 0, () => false)
  assert.equal(asked, DOTS * DOTS)
  const v = power.texture.version
  for (let i = 0; i < 50; i++) power.look(i, 0, () => false)
  assert.equal(power.texture.version, v); assert.equal(asked, DOTS * DOTS)
})

test('a lamp material keeps its own shader and only adds the look-up', () => {
  const m = lampPower({}), s = { uniforms: {}, vertexShader: '#include <common>\nvoid main(){\n#include <color_vertex>\n}' }
  m.onBeforeCompile(s)
  assert.equal(s.uniforms.uPower, power.uniforms.uPower)
  assert.ok(s.vertexShader.includes('powerAt((modelMatrix') && s.vertexShader.includes(POWER_VERTEX.trim()))
  assert.ok(!s.vertexShader.includes('light'), 'no light is made for it')
})
