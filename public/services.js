// The vehicles on show in the garage that the player cannot drive: the KSS's units, the private security
// firms and the ministers' motorcade. Each entry is what the open world puts on the road, so a change there
// belongs here too. Everything and everyone in this list is invented.
//
//   SERVICES                   [{ id, name, owner, about, units }]
//   unit                       { id, name, body, about, build, model? }
//     build                    what cars3d.js draws (and coupe.js, without WebGL)
//     model                    a units3d.js kind drawn in its place once those models have loaded
import { factory, stock, vehicles } from './model.js'
import { BUILDS, SALOON } from './bluelights.js'

const squad = (vehicle, about) => ({ id: 'car' + vehicle, name: vehicles[vehicle].name, body: vehicles[vehicle].body, about, build: factory[vehicle] })
// roam.js spawns the firms' bakkies as this build, in the firm's paint.
const bakkie = (paint) => ({ ...stock, vehicle: 3, paint, glow: 0 })

export const SERVICES = [
  {
    id: 'kss', name: 'KSS units', owner: 'Fictional KSS unit',
    about: 'The Kassie Street Squad is a fictional unit. The game drives its vehicles in police heat sprints and in free roam. They can’t be bought or raced.',
    units: [
      squad(5, 'On patrol, and in any chase from one star.'),
      squad(6, 'The quick patrol car. It also leads and closes a minister’s motorcade.'),
      squad(7, 'The Kestrels’ unmarked interceptor. From three stars it comes at you from the way you are heading.'),
      squad(8, 'The patrol bakkie, in any chase from one star.'),
      { id: 'unit-tactical', name: 'KSS Tactical', body: 'Heavy four-by-four', about: 'Joins at four stars, along with the roadblocks. It rams hard and is hard to shove.', build: factory[8], model: 'tactical' },
      { id: 'unit-rhino', name: 'KSS Rhino', body: 'Armoured truck', about: 'Mine-protected and very heavy. From six stars.', build: factory[8], model: 'rhino' },
      { id: 'unit-ndlovu', name: 'Ndlovu carrier', body: 'Six-wheeled army carrier', about: 'Task Force Ndlovu, the army unit lent to the KSS. Eight stars only.', build: factory[8], model: 'military' },
    ],
  },
  {
    id: 'security', name: 'Private security', owner: 'Fictional security firm',
    about: 'These private firms are invented. The game drives their vehicles in free roam. They can’t be bought or raced.',
    units: [
      { id: 'unit-recovery', name: 'Jackal Recovery', body: 'Recovery bakkie', about: 'Follows the tracker in a taken car, and joins the chase for it.', build: bakkie(1) },
      { id: 'unit-response', name: 'Ironhorn Response', body: 'Armed response bakkie', about: 'Joins a chase through residential streets from two stars, and anywhere from seven.', build: bakkie(7) },
      { id: 'unit-cashvan', name: 'Kluis Cash Carriers', body: 'Armoured cash van', about: 'Does its round with an escort car. Its alarm brings the KSS.', build: { ...factory[5], paint: 2 }, model: 'cashvan' },
    ],
  },
  {
    id: 'ministerial', name: 'Ministerial', owner: 'Fictional motorcade car',
    about: 'The ministers and their departments are invented. Their motorcades use the main roads in free roam, with a KSS escort. These cars can’t be bought or raced.',
    units: [
      { id: 'unit-minister', name: 'Minister’s Indlovu', body: 'Armoured 4×4 · 4 antennas', about: 'Carries the minister, a cabinet secretary or the president. Break it and stop beside it for the dossier.', build: BUILDS.principal },
      { id: 'unit-deputy', name: 'Deputy’s Inkosi', body: 'Official saloon · 4 antennas', about: 'The deputy minister’s car, in the smallest motorcade.', build: SALOON },
      { id: 'unit-protection', name: 'Protection Inyathi', body: 'Armoured 4×4 bakkie · 4 antennas', about: 'Close protection, beside the principal in the cabinet and presidential motorcades. Blue strobes behind the grille.', build: BUILDS.backup },
    ],
  },
]
export const serviceOf = (unit) => SERVICES.find((s) => s.units.includes(unit)) ?? null
