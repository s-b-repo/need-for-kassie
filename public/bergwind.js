// Highveld Bergwind, dust devils and peri-urban veld-fire smoke: pure deterministic planner
// driven by the calendar date, hour and one seed. No DOM or Three.js dependencies.
//
// Gauteng's dry late-winter and spring afternoons (August to October) bring hot, gusty NW-W
// Bergwinds off the plateau, lifting ochre mine-dump & veld dust across highways and feeding
// grass-fire smoke plumes along the peri-urban ring (N14, R21, Midrand, Lenasia, Centurion).
// Pre-storm summer outflow fronts also kick up brief dust gusts ahead of Highveld thunderheads.
//
//   planBergwind(seed, date)                  -> { gust, devils, veldFire }
//   bergwindAt(seed, date, hour, opts)        -> { active, dust, gust, crosswind, windX, windZ,
//                                                  dirtRate, devil, smoke, fireName, heatHaze, warning }
//   createBergwind({ seed, now, date, proj }) -> { day(n), at(t, opts), zones }
import { seeded } from './climate.js'

const { floor, min, max, sin, cos, hypot, imul, PI } = Math

// Monthly chance of an afternoon Bergwind dust event (0 = Jan .. 11 = Dec; peaks Aug-Oct).
export const BERGWIND_MONTHS = [0.06, 0.05, 0.08, 0.14, 0.24, 0.34, 0.46, 0.68, 0.72, 0.56, 0.26, 0.1]
// Monthly chance of peri-urban veld-fire smoke on dry days (June-October fire season).
export const FIRE_MONTHS = [0.02, 0.02, 0.03, 0.06, 0.16, 0.34, 0.48, 0.58, 0.52, 0.32, 0.08, 0.02]

// Peri-urban Gauteng veld-fire smoke corridors (lat, lon, smoke drift radius in metres, fallback offset from CBD).
export const VELD_ZONES = [
  { id: 'n14', name: 'N14 Muldersdrift veld fire', lat: -26.035, lon: 27.865, radius: 7500, dx: -18000, dz: -18500 },
  { id: 'r21', name: 'R21 Olifantsfontein grass smoke', lat: -25.965, lon: 28.255, radius: 7200, dx: 21000, dz: -26500 },
  { id: 'midrand', name: 'Midrand peri-urban veld smoke', lat: -25.995, lon: 28.125, radius: 6400, dx: 8000, dz: -23000 },
  { id: 'south', name: 'Southern ridge veld fire', lat: -26.325, lon: 27.915, radius: 7000, dx: -13000, dz: 13500 },
  { id: 'centurion', name: 'Irene grassland smoke', lat: -25.885, lon: 28.215, radius: 6800, dx: 17000, dz: -35500 },
]

const clamp = (v, a, b) => max(a, min(b, v))
const swell = (t, from, to, edge) => (t <= from || t >= to ? 0 : min(1, (t - from) / edge, (to - t) / edge))

// Deterministic daily Bergwind, dust-devil and veld-fire plan for one calendar day.
export function planBergwind(seed, date) {
  const y = date.getFullYear(), m = date.getMonth(), d = date.getDate()
  const r = seeded((seed ^ 0x517cc1b7 ^ imul(y * 400 + m * 32 + d, 2246822519)) >>> 0)
  const hasGust = r() < BERGWIND_MONTHS[m]
  let gust = null
  if (hasGust) {
    const from = Math.round((10.5 + r() * 3.5) * 60) / 60
    const len = 2.2 + r() * 3.6
    const to = min(19.5, Math.round((from + len) * 60) / 60)
    const strength = 0.4 + r() * 0.6 // 0.4..1.0
    const bearing = 1.9 + (r() - 0.5) * 0.7 // NW to W Highveld blow (radians)
    gust = { from, to, strength, bearing }
  }
  // Dust devils spin up briefly on hot dry afternoons, especially during a Bergwind.
  const devils = []
  const devilCap = hasGust ? 3 : m >= 6 && m <= 9 ? 1 : 0
  for (let i = 0; i < devilCap; i++) {
    if (r() > (hasGust ? 0.68 : 0.25)) continue
    const base = gust ? gust.from + r() * max(0.3, gust.to - gust.from - 0.2) : 12 + r() * 4.5
    const len = 0.08 + r() * 0.16 // ~12-36 seconds of real play
    devils.push({ from: base, to: min(19.5, base + len), phase: r() * 6.283, strength: 0.5 + r() * 0.5 })
  }
  devils.sort((a, b) => a.from - b.from)
  let veldFire = null
  if (r() < FIRE_MONTHS[m]) {
    const zoneIndex = floor(r() * VELD_ZONES.length) % VELD_ZONES.length
    const z = VELD_ZONES[zoneIndex]
    const from = Math.round((10 + r() * 5) * 60) / 60
    const to = min(22, Math.round((from + 3.5 + r() * 5.5) * 60) / 60)
    const strength = 0.45 + r() * 0.55
    veldFire = { from, to, strength, zoneIndex, id: z.id, name: z.name, lat: z.lat, lon: z.lon, radius: z.radius }
  }
  return { gust, devils, veldFire }
}

// Compute lateral crosswind steering push (-1..1 scale) from gust strength, turbulence phase, and elevation deck lift.
export function crosswindForce(gust, hour, bearing = 2.1, lift = 0) {
  if (!(gust > 0.02)) return 0
  const t = hour * 150 // game seconds
  const wave = 0.55 + 0.3 * sin(t * 0.43 + bearing) + 0.15 * sin(t * 1.37 + bearing * 2.1)
  const deckBoost = lift > 1.5 ? 1.6 : 1 + max(0, lift) * 0.25
  const sign = cos(bearing) >= 0 ? 1 : -1
  return clamp(sign * gust * wave * 0.18 * deckBoost, -0.45, 0.45)
}

export function bergwindAt(seed, date, hour, opts = {}) {
  const { stormBrew = 0, stormActive = false, rain = 0, x = 0, z = 0, lift = 0, plan: given = null, zones = null, out = null } = opts
  const h = ((hour % 24) + 24) % 24
  const plan = given ?? planBergwind(seed, date)
  const wetDamp = clamp(1 - rain * 1.6, 0, 1)

  let gust = 0, bearing = 2.1
  if (plan.gust) {
    const g = swell(h, plan.gust.from, plan.gust.to, 0.45) * plan.gust.strength
    if (g > gust) { gust = g; bearing = plan.gust.bearing }
  }
  // Pre-storm Highveld outflow gusts pick up dust ahead of the rain wall.
  const outflow = stormActive ? 0.35 * wetDamp : clamp(stormBrew, 0, 1) * 0.65 * wetDamp
  if (outflow > gust) gust = max(gust, outflow)

  let devil = 0
  if (wetDamp > 0.25) {
    for (let i = 0; i < plan.devils.length; i++) {
      const dv = plan.devils[i]
      if (h >= dv.from && h <= dv.to) {
        devil = max(devil, swell(h, dv.from, dv.to, 0.025) * dv.strength * wetDamp)
      }
    }
  }

  const dust = clamp((gust * 0.78 + devil * 0.45) * wetDamp, 0, 1)

  // Peri-urban veld-fire smoke plume: fades smoothly with distance from the active corridor.
  let smoke = 0, fireName = ''
  if (plan.veldFire && wetDamp > 0.2) {
    const vf = plan.veldFire
    const env = swell(h, vf.from, vf.to, 0.6) * vf.strength * wetDamp
    if (env > 0.01) {
      const zn = zones?.[vf.zoneIndex]
      const fx = zn ? zn.x : VELD_ZONES[vf.zoneIndex].dx
      const fz = zn ? zn.z : VELD_ZONES[vf.zoneIndex].dz
      const rad = zn ? zn.radius : vf.radius
      const dist = hypot(x - fx, z - fz)
      // Regional drift leaves a light veil further out and thick smoke inside the peri-urban belt.
      const near = dist < rad ? 1 - (dist / rad) * 0.55 : max(0, 1 - (dist - rad) / (rad * 1.4)) * 0.45
      smoke = clamp(env * near, 0, 1)
      if (smoke > 0.15) fireName = vf.name
    }
  }

  const totalGust = clamp(gust + devil * 0.5, 0, 1.2)
  const crosswind = crosswindForce(totalGust, h, bearing, lift)
  const speedMs = totalGust * 14 // up to ~17 m/s Bergwind / outflow gust
  const windX = sin(bearing) * speedMs
  const windZ = -cos(bearing) * speedMs
  const dirtRate = (dust * 0.0028 + devil * 0.0022 + smoke * 0.0008) * wetDamp
  const heatHaze = clamp(dust * 0.6 + smoke * 0.75, 0, 1)
  const active = dust > 0.15 || devil > 0.2 || smoke > 0.2
  const warning = smoke > 0.3 ? 'VELD SMOKE' : devil > 0.35 ? 'DUST DEVIL' : dust > 0.28 ? 'BERG WIND' : ''

  const res = out ?? {}
  res.active = active
  res.dust = dust
  res.gust = totalGust
  res.crosswind = crosswind
  res.windX = windX
  res.windZ = windZ
  res.dirtRate = dirtRate
  res.devil = devil
  res.smoke = smoke
  res.fireName = fireName
  res.heatHaze = heatHaze
  res.warning = warning
  res.bearing = bearing
  return res
}

export function createBergwind({ seed = 1, now = () => 0, date = () => new Date(), proj = null } = {}) {
  const plans = new Map()
  const zones = VELD_ZONES.map((z) => {
    if (proj?.world) {
      const [x, zz] = proj.world(z.lat, z.lon)
      return { ...z, x, z: zz }
    }
    return { ...z, x: z.dx, z: z.dz }
  })
  const sampleBuf = {}

  function day(n) {
    const d = new Date(date()), today = floor(now() / 24)
    d.setHours(12, 0, 0, 0)
    d.setDate(d.getDate() + n - today)
    const key = d.getFullYear() * 400 + d.getMonth() * 32 + d.getDate()
    if (!plans.has(key)) {
      if (plans.size > 12) plans.clear()
      plans.set(key, { date: d, plan: planBergwind(seed, d) })
    }
    return plans.get(key)
  }

  function at(t = now(), opts = {}) {
    const n = floor(t / 24), h = t - n * 24
    const entry = day(n)
    return bergwindAt(seed, entry.date, h, {
      ...opts,
      plan: entry.plan,
      zones,
      out: opts.reuse ? sampleBuf : null,
    })
  }

  return { day: (n) => day(n).plan, at, zones, get seed() { return seed } }
}
