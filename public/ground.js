// The real colour of the ground: Copernicus Sentinel-2 imagery at 10 m per pixel, cut into 5 km
// tiles in map/ground/ (see MAP.md). A window of it around the player is kept as one texture that
// the ground shader samples by position, and as pixels that roofs and tree planting read.
// Without the files everything falls back to the generated ground.
import * as THREE from './three.module.min.js'

const { floor, round, hypot, min, max } = Math
const PX = 1024 // window size in pixels

export async function openGround(base, { anisotropy = 4, stamp = '' } = {}) {
  let meta = null
  try {
    const r = await fetch(new URL('ground/index.json' + (stamp ? '?v=' + stamp : ''), base))
    if (r.status === 200) meta = await r.json()
  } catch {}
  const off = { on: false, meta: null, texture: null, box: new THREE.Vector4(0, 0, 0, 0), gain: 1, move: async () => {}, sample: () => false, dispose() {} }
  if (!meta?.tiles?.length || typeof createImageBitmap !== 'function') return off
  const size = meta.size_m ?? 5000, scale = meta.metres_per_px ?? 10, span = PX * scale
  const have = new Set(meta.tiles.map(([x, y]) => x + '_' + y))
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = PX
  const ink = canvas.getContext('2d', { willReadFrequently: true })
  const texture = new THREE.CanvasTexture(canvas)
  texture.flipY = false
  // Kept as stored bytes: the ground shader converts them to linear light itself.
  texture.colorSpace = THREE.NoColorSpace
  texture.generateMipmaps = true
  texture.minFilter = THREE.LinearMipmapLinearFilter
  texture.magFilter = THREE.LinearFilter
  texture.anisotropy = anisotropy
  const box = new THREE.Vector4(0, 0, 0, 0) // west edge x, north edge z, 1 / span, 1 when ready
  const version = '?v=' + (meta.bytes ?? 0)
  const picture = async (name) => {
    try {
      const r = await fetch(new URL('ground/' + name + version, base))
      return r.status === 200 ? await createImageBitmap(await r.blob()) : null
    } catch {
      return null
    }
  }
  const cache = new Map()
  const tile = (gx, gy) => {
    const key = gx + '_' + gy
    if (!have.has(key)) return null
    if (!cache.has(key)) cache.set(key, picture(`g_${key}.webp`))
    return cache.get(key)
  }
  const overview = meta.overview ? await picture(meta.overview.file) : null
  let pixels = null, wx = 0, wz = 0, centre = null, busy = null, closed = false
  async function compose(cx, cz) {
    const x0 = round(cx / scale) * scale - span / 2, z0 = round(cz / scale) * scale - span / 2
    const north1 = -z0, north0 = north1 - span
    const jobs = []
    for (let gx = floor(x0 / size); gx <= floor((x0 + span - 1) / size); gx++)
      for (let gy = floor(north0 / size); gy <= floor((north1 - 1) / size); gy++) {
        const p = tile(gx, gy)
        if (p) jobs.push(p.then((image) => ({ image, gx, gy })))
      }
    const parts = await Promise.all(jobs)
    if (closed) return
    ink.fillStyle = `rgb(${(meta.mean_rgb ?? [120, 115, 90]).map(round).join(',')})`
    ink.fillRect(0, 0, PX, PX)
    if (overview && meta.overview) {
      const o = meta.overview, m = o.metres_per_px
      ink.imageSmoothingEnabled = true
      ink.drawImage(overview, (x0 - o.x0) / m, (o.north1 - north1) / m, span / m, span / m, 0, 0, PX, PX)
    }
    ink.imageSmoothingEnabled = false
    for (const { image, gx, gy } of parts) if (image) ink.drawImage(image, (gx * size - x0) / scale, (north1 - (gy + 1) * size) / scale)
    pixels = ink.getImageData(0, 0, PX, PX).data
    wx = x0; wz = z0
    centre = { x: cx, z: cz }
    texture.needsUpdate = true
    box.set(x0, z0, 1 / span, 1)
    // Pictures far behind are dropped.
    for (const [key, p] of cache) {
      const [gx, gy] = key.split('_').map(Number)
      if (max(Math.abs((gx + 0.5) * size - cx), Math.abs((gy + 0.5) * size + cz)) > span * 1.6) { cache.delete(key); p.then((b) => b?.close?.()) }
    }
  }
  const mean = meta.mean_rgb ?? [110, 110, 90], linear = (v) => ((v / 255 + 0.055) / 1.055) ** 2.4
  return {
    on: true,
    meta,
    texture,
    box,
    // Average brightness of the picture, and the greenness above which a pixel counts as foliage.
    level: (mean[0] + mean[1] + mean[2]) / 3,
    green: 0.07,
    // Brings the average ground to the reflectance of grass and soil under the game's sun.
    gain: min(2.2, max(0.7, 0.115 / ((linear(mean[0]) + linear(mean[1]) + linear(mean[2])) / 3))),
    // Keep the window around (x, z). Resolves when the ground there is ready to be read.
    move(x, z) {
      if (closed) return Promise.resolve()
      if (busy) return busy
      if (centre && hypot(x - centre.x, z - centre.z) < 1500) return Promise.resolve()
      busy = compose(x, z).catch(() => {}).finally(() => (busy = null))
      return busy
    },
    // sRGB colour 0..255 of the ground at a point. False outside the window.
    sample(x, z, out) {
      if (!pixels) return false
      const i = floor((x - wx) / scale), j = floor((z - wz) / scale)
      if (i < 0 || j < 0 || i >= PX || j >= PX) return false
      const o = 4 * (j * PX + i)
      out[0] = pixels[o]; out[1] = pixels[o + 1]; out[2] = pixels[o + 2]
      return true
    },
    dispose() {
      closed = true
      texture.dispose()
      overview?.close?.()
      for (const p of cache.values()) p.then((b) => b?.close?.())
      cache.clear()
      pixels = null
    },
  }
}
