// The rhythm of Gauteng's roads: how much traffic there is and what kind, by the hour, the day of the week,
// the calendar and the season. Pure logic: the host asks it with a date and the game clock's hour.
//
//   traffic(date, hour, { freeway })  ->  { density, mix, impaired, slow, label }
//     density   how many cars, as a share of the host's full count (0.05 .. 1.25)
//     mix       weights for the traffic kinds of roam.js [saloon, hatch, bakkie, taxi, lorry], summing to 1
//     impaired  the share of drivers who have been drinking (drivers.js uses it)
//     slow      the share of dawdlers (drivers.js)
//     label     what the roads are like, for the HUD: 'Morning rush', 'Festive season: Joburg is empty' …
//   holiday(date)   the South African public holiday on that date, or null (Public Holidays Act 36 of 1994:
//                   one that falls on a Sunday moves to the Monday)
//   season(date)    'summer' | 'autumn' | 'winter' | 'spring' (southern hemisphere)
//   sun(date)       { rise, set } in hours, Johannesburg, to a few minutes
//   declination(date)  where the sun stands, for the sky of that day (weather.js)
//   storm(date, hour)  the chance of a Highveld thunderstorm that hour: summer afternoons, hardly ever in winter
//   school(date)    true in the (approximate) Gauteng public school holidays
//
// The numbers are game choices shaped on how Gauteng drives: two rush hours on weekdays, minibus taxis
// from before five, lorries at night on the freeways, a slow Sunday, the payday weekend at month-end, and
// December, when the city empties and the roads to the coast fill. The date is the host's: the game's
// calendar, or the player's own if the game keeps none.
const { max, min, cos, PI, floor } = Math

// Weekday traffic by hour, 0..23, as a share of the busiest hour.
const WEEKDAY = [0.12, 0.08, 0.06, 0.07, 0.16, 0.45, 0.9, 1, 0.86, 0.62, 0.55, 0.58, 0.62, 0.6, 0.62, 0.76, 0.93, 1, 0.84, 0.6, 0.45, 0.35, 0.25, 0.17]
const SATURDAY = [0.2, 0.15, 0.11, 0.08, 0.08, 0.15, 0.25, 0.38, 0.55, 0.68, 0.74, 0.76, 0.74, 0.7, 0.64, 0.6, 0.58, 0.55, 0.5, 0.46, 0.42, 0.38, 0.33, 0.26]
const SUNDAY = [0.22, 0.17, 0.12, 0.08, 0.06, 0.08, 0.13, 0.2, 0.3, 0.42, 0.5, 0.52, 0.5, 0.48, 0.46, 0.45, 0.46, 0.45, 0.4, 0.33, 0.26, 0.2, 0.15, 0.1]
// The kinds' shares on an ordinary weekday midday: town streets and freeways.
const TOWN = [0.36, 0.22, 0.16, 0.2, 0.06]
const FREEWAY = [0.42, 0.18, 0.18, 0.08, 0.14]

// The share of drivers who have been drinking, by hour.
const DRINK = [0.012, 0.01, 0.009, 0.007, 0.005, 0.003, 0.002, 0.002, 0.002, 0.002, 0.002, 0.002, 0.002, 0.003, 0.003, 0.004, 0.005, 0.007, 0.018, 0.024, 0.032, 0.034, 0.032, 0.022]

const day = (date) => new Date(date.getFullYear(), date.getMonth(), date.getDate())
const same = (a, m, d) => a.getMonth() === m && a.getDate() === d
const dayOfYear = (date) => floor((day(date) - new Date(date.getFullYear(), 0, 0)) / 864e5)

// Easter Sunday (Gregorian), for Good Friday and Family Day.
function easter(y) {
  const a = y % 19, b = floor(y / 100), c = y % 100, d = floor(b / 4), e = b % 4, f = floor((b + 8) / 25), g = floor((b - f + 1) / 3)
  const h = (19 * a + b - d - g + 15) % 30, i = floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7
  const m = floor((a + 11 * h + 22 * l) / 451), month = floor((h + l - 7 * m + 114) / 31), dd = ((h + l - 7 * m + 114) % 31) + 1
  return new Date(y, month - 1, dd)
}
const FIXED = [[0, 1, "New Year's Day"], [2, 21, 'Human Rights Day'], [3, 27, 'Freedom Day'], [4, 1, "Workers' Day"], [5, 16, 'Youth Day'],
  [7, 9, "National Women's Day"], [8, 24, 'Heritage Day'], [11, 16, 'Day of Reconciliation'], [11, 25, 'Christmas Day'], [11, 26, 'Day of Goodwill']]

export function holiday(date) {
  const d = day(date), y = d.getFullYear()
  for (const [m, dd, name] of FIXED) if (same(d, m, dd)) return name
  // A public holiday on a Sunday: the Monday after is a holiday too.
  for (const [m, dd, name] of FIXED) if (new Date(y, m, dd).getDay() === 0 && +d === +new Date(y, m, dd + 1)) return name + ' (observed)'
  const e = easter(y)
  if (+d === +new Date(y, e.getMonth(), e.getDate() - 2)) return 'Good Friday'
  if (+d === +new Date(y, e.getMonth(), e.getDate() + 1)) return 'Family Day'
  return null
}

export function season(date) {
  const m = date.getMonth()
  return m === 11 || m <= 1 ? 'summer' : m <= 4 ? 'autumn' : m <= 7 ? 'winter' : 'spring'
}

// Johannesburg (26.2° S): about 05:13 to 19:00 at the December solstice, 06:54 to 17:27 in June.
export function sun(date) {
  const k = cos((2 * PI * (dayOfYear(date) - 355)) / 365)
  return { rise: 6.05 - 0.85 * k, set: 18.22 + 0.78 * k }
}

// How far south the sun stands, in degrees, for weather.js: -23.4 at the December solstice, 23.4 in June.
export const declination = (date) => -23.4 * cos((2 * PI * (dayOfYear(date) - 355)) / 365)

// Highveld thunderstorms build on summer afternoons and break between two and seven; the winter is dry.
const STORM_MONTH = [0.32, 0.28, 0.22, 0.12, 0.04, 0.01, 0.01, 0.02, 0.05, 0.14, 0.24, 0.3]
export function storm(date, hour) {
  const h = ((hour % 24) + 24) % 24
  const shape = h >= 14 && h < 19 ? 1 : h >= 12 && h < 14 ? 0.35 : h >= 19 && h < 22 ? 0.4 : 0.08
  return STORM_MONTH[date.getMonth()] * shape
}

// Gauteng public school holidays, approximately (the dates move a little from year to year).
export function school(date) {
  const m = date.getMonth(), d = date.getDate()
  return (m === 11 && d >= 10) || (m === 0 && d <= 14) || (m === 2 && d >= 28) || (m === 3 && d <= 7) || (m === 5 && d >= 27) || (m === 6 && d <= 21) || (m === 9 && d >= 3 && d <= 12)
}

export const festive = (date) => (date.getMonth() === 11 && date.getDate() >= 15) || (date.getMonth() === 0 && date.getDate() <= 6)
export const monthEnd = (date) => date.getDate() >= 25 || date.getDate() === 1

// Tangible living-city modifiers for Gauteng's notable calendar days: Payday Friday, Public Holidays /
// Heritage Day, and the December Coast Exodus. Pure logic consumed by climatelife.js, traffic and unrest.
export function calendarDay(date, hour = 12, { freeway = false } = {}) {
  const h = ((floor(hour) % 24) + 24) % 24, wd = date.getDay(), off = holiday(date)
  if (festive(date)) {
    return {
      id: 'coast-exodus',
      name: freeway ? 'December Coast Exodus · Highway Rush' : 'December Coast Exodus · Quiet Suburbs',
      badge: 'FESTIVE',
      mood: 'festive',
      tipBonus: 1.1,
      hustleBonus: 1.05,
      taxiBuzz: 0.8,
      mallTraffic: 0.85,
      braaiSmoke: 0.2,
      calmDrivers: 0.2,
      freewayBoost: 1.22,
      suburbDrop: 0.65,
    }
  }
  if (off) {
    const heritage = /Heritage Day/i.test(off)
    return {
      id: heritage ? 'heritage-day' : 'public-holiday',
      name: heritage ? 'Heritage Day · Braai Day' : off,
      badge: heritage ? 'HERITAGE' : 'HOLIDAY',
      mood: 'chilled',
      tipBonus: heritage ? 1.12 : 1.06,
      hustleBonus: heritage ? 1.08 : 1.0,
      taxiBuzz: 0.78,
      mallTraffic: 0.82,
      braaiSmoke: heritage ? 0.45 : 0.24,
      calmDrivers: heritage ? 0.35 : 0.28,
      freewayBoost: 0.9,
      suburbDrop: 0.8,
    }
  }
  if (monthEnd(date) && (wd === 5 || (wd === 6 && h >= 10 && h <= 22))) {
    return {
      id: 'payday-friday',
      name: wd === 5 ? 'Payday Friday' : 'Payday Weekend',
      badge: 'PAYDAY',
      mood: 'buzzing',
      tipBonus: 1.15,
      hustleBonus: 1.15,
      taxiBuzz: 1.28,
      mallTraffic: 1.22,
      braaiSmoke: 0.12,
      calmDrivers: 0,
      freewayBoost: 1.1,
      suburbDrop: 1.12,
    }
  }
  return {
    id: 'ordinary',
    name: '',
    badge: '',
    mood: 'normal',
    tipBonus: 1,
    hustleBonus: 1,
    taxiBuzz: 1,
    mallTraffic: 1,
    braaiSmoke: 0,
    calmDrivers: 0,
    freewayBoost: 1,
    suburbDrop: 1,
  }
}
export const calendarModifiers = calendarDay

export function traffic(date, hour, { freeway = false } = {}) {
  const h = ((floor(hour) % 24) + 24) % 24, wd = date.getDay(), off = holiday(date)
  const weekend = wd === 0 || wd === 6
  let profile = off || wd === 0 ? SUNDAY : wd === 6 ? SATURDAY : WEEKDAY
  let density = profile[h], label = ''
  const rush = profile === WEEKDAY && ((h >= 6 && h <= 8) || (h >= 16 && h <= 18))
  if (rush) label = h < 12 ? 'Morning rush' : 'Evening rush'
  // No school run in the holidays: the rush is lighter.
  if (rush && school(date)) density *= 0.85
  // The payday weekend: the malls and the roads to them fill, and Friday evening runs late.
  if (monthEnd(date)) {
    density *= weekend || wd === 5 ? 1.15 : 1.06
    if (!label) label = 'Month-end'
  }
  if (wd === 5 && h >= 15 && h <= 20) { density *= 1.1; if (!rush) label = 'Friday evening' }
  // December: Joburg empties for the coast. The city is quiet; the freeways out are not, and the lorries rest.
  if (festive(date)) {
    density *= freeway ? 1.05 : 0.62
    label = freeway ? 'Festive season: everyone is heading to the coast' : 'Festive season: Joburg is empty'
  }
  if (off) label = off
  if (!label) label = h >= 22 || h < 5 ? 'Night' : weekend ? (wd === 0 ? 'Sunday' : 'Saturday') : 'Ordinary traffic'
  // What is on the road: taxis carry the rush hours and start before five; lorries run the freeways at night.
  const mix = (freeway ? FREEWAY : TOWN).slice()
  const commute = profile === WEEKDAY && ((h >= 5 && h <= 8) || (h >= 16 && h <= 19))
  if (commute) mix[3] *= 1.6
  if (h >= 4 && h < 6) mix[3] *= 1.8
  if (h >= 22 || h < 5) { mix[4] *= freeway ? 2.4 : 1.3; mix[3] *= 0.6 }
  if (weekend || off) { mix[4] *= 0.5; mix[2] *= 1.15 }
  if (festive(date)) { mix[4] *= 0.6; mix[3] *= 0.8 }
  const sum = mix.reduce((a, b) => a + b, 0)
  // Drinking and driving. Of 26 578 JMPD arrests in 2023 to 2025, 80 to 86 % were between 18:00 and midnight, most of
  // them from 20:00 to 23:00 (Sunday World, 5 October 2026). Weekends carry most of the country's road deaths (RTMC),
  // so Friday and Saturday nights count for more, with the payday weekend and the festive season. The shares are ours.
  let impaired = DRINK[h]
  const late = h >= 18 || h < 5
  if (late && (h >= 18 ? wd === 5 || wd === 6 : wd === 6 || wd === 0)) impaired *= 2.5
  if (late && (monthEnd(date) || festive(date) || off)) impaired *= 1.6
  const mods = calendarDay(date, hour, { freeway })
  return {
    density: max(0.05, min(1.25, density)),
    mix: mix.map((x) => x / sum),
    impaired: min(0.12, impaired),
    slow: weekend || off ? 0.1 : 0.07,
    label,
    mods,
  }
}
