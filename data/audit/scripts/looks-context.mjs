// OpenStreetMap context for the building looks (looks-build.mjs): land use areas, informal settlements, schools,
// churches and clinics, and shops and other businesses by kind (never by name), in game metres.
//
//   node looks-context.mjs <ctx.geojsonseq> <out.json>
//
// The input is an osmium export of the Gauteng extract filtered to landuse, residential, shop, amenity, craft and
// office (see the commands in data/audit/README.md). Everything read is OpenStreetMap, ODbL 1.0.
import { readFileSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { createReadStream } from 'node:fs'

const game = new URL('../../../', import.meta.url)
const { projection } = await import(new URL('public/geo.js', game))
const manifest = JSON.parse(readFileSync(new URL('public/map/index.json', game)))
const proj = projection(manifest.projection)

// Sign kinds come from public/looks.js, so the two cannot drift apart.
const { SIGNS } = await import(new URL('public/looks.js', game))
const SHOP = {
  convenience: 'spaza', general: 'spaza', kiosk: 'spaza', variety_store: 'spaza', newsagent: 'spaza', tobacco: 'spaza',
  alcohol: 'liquor', beverages: 'liquor', wine: 'liquor',
  hairdresser: 'hair', beauty: 'hair', cosmetics: 'hair', nails: 'hair', barber: 'hair', hairdresser_supply: 'hair',
  butcher: 'butchery', seafood: 'butchery',
  tyres: 'auto', car_repair: 'auto', car_parts: 'auto', car: 'auto', motorcycle: 'auto', auto_parts: 'auto',
  bakery: 'food', pastry: 'food', deli: 'food', confectionery: 'food',
  clothes: 'clothing', shoes: 'clothing', fashion: 'clothing', boutique: 'clothing', tailor: 'clothing', fabric: 'clothing', bag: 'clothing',
  hardware: 'hardware', doityourself: 'hardware', trade: 'hardware', paint: 'hardware', building_materials: 'hardware', glaziery: 'hardware',
  chemist: 'pharmacy', medical_supply: 'pharmacy',
  supermarket: 'grocery', greengrocer: 'grocery', farm: 'grocery', frozen_food: 'grocery',
  mobile_phone: 'phones', electronics: 'phones', computer: 'phones',
  furniture: 'furniture', appliance: 'furniture', bed: 'furniture', kitchen: 'furniture',
  car_wash: 'carwash',
}
const AMENITY = {
  bar: 'liquor', pub: 'liquor', biergarten: 'liquor', nightclub: 'liquor',
  fast_food: 'food', restaurant: 'food', cafe: 'food',
  pharmacy: 'pharmacy', clinic: 'clinic', doctors: 'clinic', hospital: 'clinic',
  place_of_worship: 'church', school: 'school', college: 'school', kindergarten: 'school', university: 'school',
  car_wash: 'carwash', marketplace: 'spaza',
}
// Area classes: what a building inside one is likely to be.
const AREAS = ['informal', 'residential', 'industrial', 'commercial', 'retail', 'school', 'church', 'clinic', 'mall', 'flats', 'suburb']

function areaClass(p) {
  const r = p.residential
  if (r === 'irregular_settlement' || r === 'informal' || p.informal === 'yes') return 'informal'
  if (p.shop === 'mall' || p.shop === 'department_store') return 'mall'
  if (['school', 'college', 'university', 'kindergarten'].includes(p.amenity) || p.landuse === 'education') return 'school'
  if (p.amenity === 'place_of_worship' || p.landuse === 'religious') return 'church'
  if (['hospital', 'clinic'].includes(p.amenity)) return 'clinic'
  if (p.landuse === 'residential') return r === 'apartments' ? 'flats' : r === 'gated' || r === 'single_family' || r === 'detached' ? 'suburb' : 'residential'
  if (['industrial', 'commercial', 'retail'].includes(p.landuse)) return p.landuse
  return null
}
function signOf(p) {
  if (p.shop) return SHOP[p.shop] ?? (p.shop === 'mall' || p.shop === 'department_store' ? null : 'shop')
  if (p.amenity) return AMENITY[p.amenity] ?? null
  if (p.craft === 'car_repair' || p.craft === 'tyres') return 'auto'
  if (p.craft) return 'shop'
  return null
}
const ring = (coords) => coords.flatMap(([lon, lat]) => { const [x, z] = proj.world(lat, lon); return [Math.round(x * 10) / 10, Math.round(z * 10) / 10] })

const areas = [], points = []
const rl = createInterface({ input: createReadStream(process.argv[2]), crlfDelay: Infinity })
for await (let line of rl) {
  line = line.replace(/^\x1e/, '').trim()
  if (!line) continue
  const f = JSON.parse(line), p = f.properties, g = f.geometry
  if (!g) continue
  if (g.type === 'Polygon' || g.type === 'MultiPolygon') {
    const cls = areaClass(p)
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates
    if (cls) for (const poly of polys) areas.push([AREAS.indexOf(cls), ...[poly.map(ring)]])
    // A shop or amenity drawn as an outline still names what is inside it: keep its middle as a point too.
    const s = signOf(p)
    if (s && !cls) {
      const outer = polys[0][0]
      let sx = 0, sy = 0
      for (const [lon, lat] of outer) { sx += lon; sy += lat }
      const [x, z] = proj.world(sy / outer.length, sx / outer.length)
      points.push([SIGNS.indexOf(s), Math.round(x * 10) / 10, Math.round(z * 10) / 10])
    }
  } else if (g.type === 'Point') {
    const s = signOf(p)
    if (s) { const [x, z] = proj.world(g.coordinates[1], g.coordinates[0]); points.push([SIGNS.indexOf(s), Math.round(x * 10) / 10, Math.round(z * 10) / 10]) }
  }
}
writeFileSync(process.argv[3], JSON.stringify({ note: 'OpenStreetMap context for building looks, game metres (x east, z south). OpenStreetMap contributors, ODbL 1.0.', areaClasses: AREAS, signs: SIGNS, areas, points }))
console.log(`${areas.length} areas, ${points.length} points ->`, process.argv[3])
const by = {}
for (const [c] of areas) by[AREAS[c]] = (by[AREAS[c]] ?? 0) + 1
console.log(JSON.stringify(by))
const bs = {}
for (const [s] of points) bs[SIGNS[s]] = (bs[SIGNS[s]] ?? 0) + 1
console.log(JSON.stringify(bs))
