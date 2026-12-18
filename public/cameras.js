// Fixed speed cameras and the licence's demerit points, after South Africa's AARTO demerit system. Pure logic:
// world.js feeds it the car and the road's limit, and shows and charges what it returns.
//
//   const cams = createCameras(rows)  rows: public/map/cameras.json `cameras` ([x, z, travel°|null, limit|null]):
//     the direction of travel the camera measures (tools/osm_cameras.py turns OpenStreetMap's lens direction round)
//   cams.frame(car, { limit, now })   car { x, z, h, speed }; limit: the road's limit in km/h; now: seconds.
//     Returns [] or [{ name: 'camera-flash', camera, kmh, limit }] the moment a car goes past a camera over the
//     tolerance. A camera with a facing measures cars travelling that way; one without measures both ways.
//   cams.near(x, z, reach)   cameras to draw (a grey box on a pole) and to warn of ("Speed camera ahead")
//
//   const licence = createLicence(storage)        storage: localStorage or null
//   licence.speeding(kmh, limit, now)  -> null under the tolerance, else
//       { fine, points, court, label }  fine in rand, points added; court: far over, a summons (the host adds
//       a docket offence, wanted.js) and six points
//   licence.owed(now)       the fines not paid yet, [{ fine, due, label }], `due` is the price now: half price
//                           inside DISCOUNT seconds of the offence, full after
//   licence.pay(wallet, now) pays every fine the wallet covers: { paid, count }
//   licence.points / licence.suspended(now) / licence.order(now)
//       suspended: more than THRESHOLD points; for SUSPEND s per point over. order: a fine unpaid ORDER s
//       after its discount ran out (an enforcement order): KSS units that see the car stop it (heat 1)
//   licence.tick(now)       points fall away, one every FORGIVE s with no new offence
//   `now` must be a clock that keeps counting between sessions (the saved total of play seconds, say): the
//   licence is saved with the times of its fines.
//
// The bands are the game's, taken from the speeding schedule published for AARTO: published sources disagree
// on the details (the tolerance, the point at which a summons replaces a fine, a threshold of 12 or 15
// points), and the game's clock runs far faster than the Act's months, so this is AARTO-shaped, not AARTO.
const { max, min, floor, abs, sin, cos, hypot, PI } = Math

export const STORAGE_KEY = 'need-for-kassie:licence:1'
export const TOLERANCE = 10 // km/h over the limit a camera lets go
// km/h over the limit (from 11): fine and points.
export const BANDS = [[15, 250, 0], [20, 500, 1], [25, 750, 2], [30, 1000, 3], [35, 1250, 4], [40, 1500, 5]]
export const COURT = 6 // points for a summons
export const THRESHOLD = 12
export const SUSPEND = 180 // game seconds of suspension per point over the threshold (the Act: three months)
export const FORGIVE = 600 // game seconds clean for a point to fall away (the Act: three months)
export const DISCOUNT = 1800 // game seconds to pay at half price
export const ORDER = 1200 // game seconds after the discount before an unpaid fine becomes an order
export const REACH = 22 // m from the camera at which it measures a passing car

export function band(kmh, limit) {
  const over = floor(kmh - limit)
  if (!(over > TOLERANCE)) return null
  // A summons: more than 30 over in a town limit of 60 or less, more than 40 over anywhere else.
  if (over > (limit <= 60 ? 30 : 40)) return { fine: 0, points: COURT, court: true, label: `${floor(kmh)} in a ${limit}: summons to court` }
  for (const [upTo, fine, points] of BANDS) if (over <= upTo) return { fine, points, court: false, label: `${floor(kmh)} in a ${limit}` }
  return { fine: BANDS.at(-1)[1], points: BANDS.at(-1)[2], court: false, label: `${floor(kmh)} in a ${limit}` }
}

export function createCameras(rows = []) {
  const list = rows.map(([x, z, facing, limit], id) => ({ id, x, z, facing: facing ?? null, limit: limit ?? null, last: -Infinity }))
  return {
    list,
    near(x, z, reach = 400) { return list.filter((c) => abs(c.x - x) < reach && abs(c.z - z) < reach && hypot(c.x - x, c.z - z) < reach) },
    frame(car, { limit = 60, now = 0 } = {}) {
      const news = []
      for (const c of list) {
        if (abs(c.x - car.x) > REACH || abs(c.z - car.z) > REACH || hypot(c.x - car.x, c.z - car.z) > REACH) continue
        if (now - c.last < 20) continue
        if (c.facing !== null) {
          const f = (c.facing * PI) / 180, turn = abs(Math.atan2(sin(car.h - f), cos(car.h - f)))
          if (turn > (70 * PI) / 180) continue
        }
        const posted = c.limit ?? limit, kmh = (car.speed ?? 0) * 3.6
        if (kmh - posted <= TOLERANCE) continue
        c.last = now
        news.push({ name: 'camera-flash', camera: c.id, kmh: floor(kmh), limit: posted })
      }
      return news
    },
  }
}

export function createLicence(storage = null) {
  let state = { points: 0, last: 0, suspendedUntil: -Infinity, fines: [] }
  try {
    const saved = JSON.parse(storage?.getItem?.(STORAGE_KEY) ?? 'null')
    if (saved && Array.isArray(saved.fines)) state = { ...state, ...saved }
  } catch {}
  const save = () => { try { storage?.setItem?.(STORAGE_KEY, JSON.stringify(state)) } catch {} }
  const price = (f, now) => (now - f.at <= DISCOUNT ? Math.round(f.fine / 2) : f.fine)
  const licence = {
    get points() { return state.points },
    suspended: (now) => now < state.suspendedUntil,
    speeding(kmh, limit, now = 0) {
      const b = band(kmh, limit)
      if (!b) return null
      const before = state.points
      state.points = min(99, state.points + b.points)
      state.last = now
      if (b.fine) state.fines.push({ fine: b.fine, at: now, label: b.label })
      // Every point over the threshold is time without a licence.
      if (state.points > THRESHOLD) state.suspendedUntil = max(state.suspendedUntil, now) + SUSPEND * (state.points - max(before, THRESHOLD))
      save()
      return b
    },
    owed: (now = 0) => state.fines.map((f) => ({ fine: f.fine, due: price(f, now), label: f.label })),
    pay(wallet, now = 0) {
      let paid = 0, count = 0
      const keep = []
      for (const f of state.fines) {
        const due = price(f, now)
        if (wallet?.spend?.(due, 'Traffic fine')) { paid += due; count++ } else keep.push(f)
      }
      state.fines = keep
      save()
      return { paid, count }
    },
    order: (now = 0) => state.fines.some((f) => now - f.at > DISCOUNT + ORDER),
    tick(now = 0) {
      if (state.points > 0 && now - state.last >= FORGIVE) {
        const steps = floor((now - state.last) / FORGIVE)
        state.points = max(0, state.points - steps)
        state.last += steps * FORGIVE
        save()
      }
    },
  }
  return licence
}
