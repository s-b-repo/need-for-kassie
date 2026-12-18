// What each building in the map pack is likely to be: a shack, a township house, a suburban house, flats, a
// shop under a painted sign, a warehouse… The map pack's outlines mostly come without a type (OpenStreetMap
// says only building=yes, and the Microsoft and Google outlines say nothing), so data/audit/scripts/looks-build.mjs
// infers one from the outline, its height, its neighbours and OpenStreetMap's land use and businesses, and
// writes public/map/looks.pack. Pure logic here: the host fetches a tile's entry and asks this module.
//
// Files (public/map/):
//   looks.pack       one gzip member per tile, back to back
//   looks.idx.json   { "tx_ty": [byte offset, byte length] } into looks.pack, the same layout as tiles.pack
//   looks.json       { stamp, version, buildings, bytes, counts, signs }: stamp must equal index.json's stamp, or
//                    the looks belong to another map pack (rerun looks-build.mjs after a pack rebuild). version
//                    is a hash of looks.pack: it changes when the rules do, so use it to bust caches.
// A tile's member, gunzipped:
//   bytes 0..3       uint32 little-endian: the tile's building count (its `b` array length)
//   then 2 bytes a building, in the tile's `b` record order (the order of city tile.buildings):
//                    [look, sign]: indices into LOOKS and SIGNS below
//
// Codes:
//   look  0 keep (city.js decides)  1 shack (informal settlement)  2 backyard (shack behind a township house)
//         3 outbuilding (brick: garage, room, kiosk)  4 township (RDP or matchbox house)  5 house (suburban)
//         6 flats  7 office  8 tower (glass)  9 warehouse  10 shop (ground-floor shops)  11 mixed (shops with
//         floors over them)  12 mall (or big box)  13 school  14 church  15 clinic (or hospital)
//   sign  0 none  1 spaza  2 liquor (tavern, bottle store)  3 hair  4 butchery  5 auto (tyres, repairs)
//         6 food (takeaways)  7 clothing  8 hardware  9 pharmacy  10 grocery  11 phones (airtime)
//         12 furniture  13 carwash  14 church  15 school  16 clinic  17 shop (any other)
//   A sign is set on the building a mapped business stands in, or the nearest within 10 m; a mall keeps one.
//   Both lists are a file format: only ever append to them (looks.pack stores the indices), and give a new
//   sign kind a SIGN_WORDS entry and a pictogram in public/pictograms.js (tests/pictograms.test.mjs checks).
//
//   decode(bytes)       a tile's entry, gunzipped: { count, looks: Uint8Array, signs: Uint8Array }, or null.
//                        count must equal the tile's building count, or the entry belongs to another pack.
//   fetchLooks(tx, ty, count)  fetches /map/l_<tx>_<ty>.bin and decodes it; null when absent or not this pack's
//   LOOKS[i], SIGNS[i]   names: looks[k] and signs[k] are indices into these, in the tile's record order
//   style(look)          the facade style city.js draws now (0 house, 1 flats, 2 office, 3 industrial,
//                        4 shack / shed, 5 glass tower, 6 blank), or −1 to keep its own guess
//   height(look, h, { tagged, seed })  a believable height for the look: shacks 2.2 to 2.9 m, a matchbox
//                        house under 3.6 m, a house under 9 m. Mapped heights are kept unless absurd for the look.
//   shopfront(look)      whether the ground floor is shops (a sign and shutters on the street side)
//   SIGN_WORDS[sign]     the generic trade word a painted sign may carry. No business names.
//
// The looks are inferences for drawing, not a survey: a wrong one only changes a facade.
export const LOOKS = ['keep', 'shack', 'backyard', 'outbuilding', 'township', 'house', 'flats', 'office', 'tower', 'warehouse', 'shop', 'mixed', 'mall', 'school', 'church', 'clinic']
export const SIGNS = ['', 'spaza', 'liquor', 'hair', 'butchery', 'auto', 'food', 'clothing', 'hardware', 'pharmacy', 'grocery', 'phones', 'furniture', 'carwash', 'church', 'school', 'clinic', 'shop']
export const SIGN_WORDS = ['', 'SPAZA', 'LIQUOR', 'HAIR', 'BUTCHERY', 'TYRES', 'TAKEAWAYS', 'CLOTHING', 'HARDWARE', 'PHARMACY', 'FRESH PRODUCE', 'AIRTIME', 'FURNITURE', 'CAR WASH', 'CHURCH', 'SCHOOL', 'CLINIC', 'SHOP']

const STYLE = { keep: -1, shack: 4, backyard: 4, outbuilding: 0, township: 0, house: 0, flats: 1, office: 2, tower: 5, warehouse: 3, shop: 2, mixed: 1, mall: 3, school: 1, church: 0, clinic: 1 }
// [lowest, highest] believable height in metres; null: whatever the data says.
const RANGE = {
  shack: [2.2, 2.9], backyard: [2.2, 2.8], outbuilding: [2.4, 3.8], township: [2.6, 3.6], house: [3, 9],
  flats: [6, null], warehouse: [4.5, 16], shop: [3.2, 9], mixed: [6, null], mall: [6, 25], school: [3.2, 12], church: [4, 25], clinic: [3.2, 30],
}
// Looks whose mapped height above this is a mistake (a house tagged at 333 m), from the map audit.
const ABSURD = { shack: 6, backyard: 6, outbuilding: 8, township: 8, house: 20 }

export const style = (look) => STYLE[LOOKS[look]] ?? -1
export const shopfront = (look) => look === 10 || look === 11 || look === 12

export function height(look, h, { tagged = false, seed = 0.5 } = {}) {
  const name = LOOKS[look], r = RANGE[name]
  if (!r) return h
  const [lo, hi] = r
  if (tagged && !(ABSURD[name] && h > ABSURD[name])) return h
  if (h >= lo && (hi === null || h <= hi)) return h
  // Out of range: somewhere believable inside it, the same every time for the same building.
  if (hi === null) return lo
  if (h < lo) return lo + (hi - lo) * 0.15 * seed
  return lo + (hi - lo) * (0.55 + 0.4 * seed)
}

// A tile's looks from the launcher (/map/l_<tx>_<ty>.bin, served from looks.pack like the street tiles), checked
// against the tile's building count. Resolves to null when the server has none or they belong to another pack.
export async function fetchLooks(tx, ty, count, get = fetch) {
  try {
    const r = await get(`/map/l_${tx}_${ty}.bin`)
    if (r.status !== 200) return null
    const d = decode(new Uint8Array(await r.arrayBuffer()))
    return d && d.count === count ? d : null
  } catch {
    return null
  }
}

export function decode(bytes) {
  if (!bytes || bytes.length < 4) return null
  const b = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes)
  const count = b[0] | (b[1] << 8) | (b[2] << 16) | (b[3] << 24)
  if (b.length !== 4 + 2 * count) return null
  const looks = new Uint8Array(count), signs = new Uint8Array(count)
  for (let k = 0; k < count; k++) { looks[k] = b[4 + 2 * k]; signs[k] = b[5 + 2 * k] }
  return { count, looks, signs }
}
