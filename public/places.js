// Names on the map are as the mapper typed them: 'Taxi Rank ER011', 'Parktown (T1, C4, C5)', 'Bus to Maseru
// directly (R390, as of Sept 2026)'. What somebody in the taxi would say is another thing. spoken() turns one
// into the other, and leaves out the names of real companies; a name with nothing left in it becomes the
// rank, the station or the mall 'in' the suburb it stands in.
//
//   spoken(name, kind, suburb) → 'Rosebank taxi rank', 'Dube station', 'the rank in Lenasia', or null when
//                                it is no place to send anybody
//   kind: a point's kind in map/index.json ('rank', 'station', 'mall', 'hospital' …), or a town's

const FIRMS = /\b(gautrain|putco|autopax|rea vaya|metrobus|shoprite|checkers|spar|pick n pay|sign-a-rama|cape storm|adams|build it|q store|price n pride|fair price)\b/gi
const CODES = /\s*(\([^)]*\)|-\s*[a-z]{1,3}\d+.*$|\b[a-z]{2}\d{2,}\b|\bext\.? ?\d+\b)/gi
const NOTHING = /^(the )?(minibus |bus |taxi |train |long distance )*(taxi|rank|station|terminus|depot|terminal|stop|mall|centre|center|shops?|retail|discount)?$/i
const MALL = /\b(mall|centre|center|square|corner|junction|village|park|gate|city|grove|plaza|crossing|boulders|campus)\b/i
const WORD = { rank: 'rank', station: 'station', mall: 'mall', hospital: 'hospital', fuel: 'garage', stadium: 'stadium', university: 'campus', airport: 'airfield', police: 'police station' }

export function spoken(name, kind = '', suburb = '') {
  const what = WORD[kind], fallback = what && suburb ? 'the ' + what + ' in ' + suburb : null
  let s = String(name ?? '')
  // A line somebody runs, or one that ends elsewhere, is no place.
  if (/^(taxi|bus|train)s? to\b/i.test(s)) return fallback
  s = s.replace(CODES, '').replace(FIRMS, '').replace(/\s+\d+$/, '').replace(/\bSq\b/, 'Square').replace(/\s{2,}/g, ' ').replace(/^[\s,·-]+|[\s,·-]+$/g, '')
  if (!what) return s.length > 1 ? s : null
  if (s.length < 4 || NOTHING.test(s)) return fallback
  if (kind === 'rank') {
    if (/\b(rank|station|terminus|terminal|depot|stop|campus)$/i.test(s)) return s.replace(/\bTaxi Rank$/i, 'taxi rank').replace(/\bBus (Station|Terminus|Depot|Stop)$/i, (m) => m.toLowerCase())
    return s.replace(/\s*\btaxi$/i, '') + ' rank'
  }
  if (kind === 'station') return /station$/i.test(s) ? s.replace(/station$/i, 'station') : s + ' station'
  if (kind === 'mall') return MALL.test(s) ? s : fallback
  return s
}
