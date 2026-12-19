// The BC7 texture atlases (tools/ktx2.sh) and their reader (public/textures.js).
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { readKTX2, BC7_SRGB, BC7_UNORM } from '../public/textures.js'

const assets = new URL('../public/assets/', import.meta.url)
// name, size of the .webp it is made from, colour (sRGB) or data
const ATLASES = [
  ['facade-bays', 2048, 640, true],
  ['facade-glow', 2048, 640, true],
  ['neon-signs', 2048, 1024, true],
  ['neon-glow', 2048, 1024, true],
  ['neon-tar', 512, 512, false],
]
const buffer = async (name) => { const b = await readFile(new URL(name, assets)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) }

test('every atlas has a BC7 copy the size of its .webp, with its whole mip chain', async () => {
  for (const [name, width, height, colour] of ATLASES) {
    const ktx = readKTX2(await buffer(name + '.ktx2'))
    assert.equal(ktx.format, colour ? BC7_SRGB : BC7_UNORM, name)
    assert.deepEqual([ktx.width, ktx.height], [width, height], name)
    assert.equal(ktx.levels.length, Math.floor(Math.log2(Math.max(width, height))) + 1, name + ' levels')
    assert.deepEqual([ktx.levels.at(-1).width, ktx.levels.at(-1).height], [1, 1], name)
    assert.equal(ktx.levels[0].data.length, width * height, name + ': BC7 is a byte a pixel')
  }
})

test('anything but a plain BC7 KTX2 is refused', async () => {
  assert.throws(() => readKTX2(new ArrayBuffer(100)), /not a KTX2/)
  const good = await buffer('neon-tar.ktx2')
  const other = good.slice(0)
  new DataView(other).setUint32(12, 37, true) // R8G8B8A8_UNORM
  assert.throws(() => readKTX2(other), /not BC7/)
  const short = good.slice(0)
  new DataView(short).setBigUint64(88, 1000n, true) // level 0's length
  assert.throws(() => readKTX2(short), /wrong size/)
  const packed = good.slice(0)
  new DataView(packed).setUint32(44, 2, true) // Zstandard
  assert.throws(() => readKTX2(packed), /plain 2D/)
})
