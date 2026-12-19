// Static texture atlases, GPU-compressed where the GPU can take it. For a name, assets/<name>.ktx2 is
// tried first: BC7 blocks with all their mipmaps, made once by tools/ktx2.sh. They go to the GPU as
// they are and stay compressed there, a quarter of the RGBA a .webp decodes to, with no mipmaps to
// build. Without BC7 (EXT_texture_compression_bptc, on every desktop GPU), without the file (play.mjs
// answers 204), or with no renderer (Node, tests), the .webp is loaded as before.
//
//   useRenderer(renderer)                 once, before the first load; dispose() when the world closes
//   const t = await loadAtlas(base, 'neon-signs', { query, colour: true })
//   readKTX2(arrayBuffer)                 -> { format, srgb, width, height, levels: [{ data, width, height }] }
//
// The files are read here rather than by three's KTX2Loader: that one sets up a Basis transcoder that
// evaluates strings as JavaScript, which the game's Content-Security-Policy forbids. Only plain KTX2
// (one 2D image, BC7, no supercompression) is accepted. The files are written bottom row first, so
// they need no flip and match the .webp's texture coordinates.
import * as THREE from './three.module.min.js'

const MAGIC = [0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]
export const BC7_UNORM = 145, BC7_SRGB = 146

export function readKTX2(buffer) {
  const bytes = new Uint8Array(buffer), view = new DataView(buffer)
  if (bytes.length < 80 || MAGIC.some((b, i) => bytes[i] !== b)) throw Error('not a KTX2 file')
  const u32 = (at) => view.getUint32(at, true)
  const u64 = (at) => Number(view.getBigUint64(at, true))
  const format = u32(12), width = u32(20), height = u32(24), depth = u32(28), layers = u32(32), faces = u32(36), count = u32(40), scheme = u32(44)
  if (format !== BC7_UNORM && format !== BC7_SRGB) throw Error('KTX2 format ' + format + ' is not BC7')
  if (depth > 0 || layers > 0 || faces !== 1 || scheme !== 0) throw Error('only a plain 2D KTX2 is read')
  const levels = []
  for (let i = 0; i < Math.max(1, count); i++) {
    const offset = u64(80 + 24 * i), length = u64(88 + 24 * i)
    const w = Math.max(1, width >> i), h = Math.max(1, height >> i)
    if (length !== Math.ceil(w / 4) * Math.ceil(h / 4) * 16 || offset + length > bytes.length) throw Error('KTX2 level ' + i + ' is the wrong size')
    levels.push({ data: new Uint8Array(buffer, offset, length), width: w, height: h })
  }
  return { format, srgb: format === BC7_SRGB, width, height, levels }
}

let bc7 = false
export function useRenderer(renderer) {
  bc7 = !!renderer?.extensions.has('EXT_texture_compression_bptc')
}

async function compressed(url) {
  if (!bc7) return null
  const reply = await fetch(url).catch(() => null)
  if (reply?.status !== 200) return null
  try {
    const ktx = readKTX2(await reply.arrayBuffer())
    const t = new THREE.CompressedTexture(ktx.levels, ktx.width, ktx.height, THREE.RGBA_BPTC_Format, THREE.UnsignedByteType)
    t.minFilter = ktx.levels.length > 1 ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter
    t.magFilter = THREE.LinearFilter
    t.generateMipmaps = false
    t.needsUpdate = true
    return t
  } catch (e) {
    console.warn('textures', url, e.message)
    return null
  }
}

const images = new THREE.TextureLoader()
export async function loadAtlas(base, name, { query = '', colour = true } = {}) {
  const t = (await compressed(new URL(name + '.ktx2' + query, base).href)) ?? (await images.loadAsync(new URL(name + '.webp' + query, base).href))
  t.colorSpace = colour ? THREE.SRGBColorSpace : THREE.NoColorSpace
  return t
}

export function dispose() {
  bc7 = false
}
