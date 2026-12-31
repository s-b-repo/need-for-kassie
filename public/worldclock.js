// The day and the hour in Jozi, kept between sessions. An hour of the game is HOUR seconds of play. Whatever
// moves the time goes through here (the drive itself, the T key, a night laid low, a night in the cells),
// so passing midnight always turns the day: load-shedding, court dates, rent and what the shops have in
// stock can count on it.
//
//   const time = createWorldClock(storage, { hour })
//     hour       a story drive brings its own hour: it moves as any other, and is never saved
//   time.day     0 on the first day ever     time.hour   0 to 24     time.total  hours since day 0
//   time.tick(seconds)   the drive     time.move(hours)   T, sleeping, waiting; also backwards
//   time.set(hour)       on to the next time the clock says so
//   time.until(hour)     hours from now to then
//   time.date    the calendar the city lives by (rhythm.js: rush hours, Sundays, pay day, holidays): the
//                player's own date, moved on by the days that went by in this session
//   time.weekday 0 Sunday to 6     time.label  'Fri, day 3'     time.save()

export const CLOCK_KEY = 'need-for-kassie:worldclock:1'
export const HOUR = 150 // seconds of play in an hour
export const FIRST = { day: 0, hour: 17.85 } // the first drive ever starts at nine minutes to six
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const SAVE = 15 // seconds of play between saves
const { floor } = Math

export function createWorldClock(storage, { hour: own = null, today = () => new Date() } = {}) {
  let { day, hour } = FIRST, unsaved = 0
  try {
    const s = JSON.parse(storage?.getItem(CLOCK_KEY) ?? 'null')
    if (Number.isInteger(s?.day) && s.day >= 0 && s.day < 1e6 && Number.isFinite(s.hour) && s.hour >= 0 && s.hour < 24) ({ day, hour } = s)
  } catch {}
  const mine = Number.isFinite(own)
  if (mine) hour = ((own % 24) + 24) % 24
  const started = day
  function save() {
    unsaved = 0
    if (mine) return
    let d = day, h = Math.round(hour * 1000) / 1000
    if (h >= 24) { if (d + 1 < 1e6) { h = 0; d++ } else h = 23.999 }
    try { storage?.setItem(CLOCK_KEY, JSON.stringify({ day: d, hour: h })) } catch {}
  }
  function move(hours) {
    if (!Number.isFinite(hours)) return
    const t = Math.max(0, day * 24 + hour + hours)
    day = floor(t / 24)
    hour = t - day * 24
    // Rounding can leave 24 where it means midnight.
    if (hour >= 24) { hour = 0; day++ }
  }
  const time = {
    get day() { return day },
    get hour() { return hour },
    get total() { return day * 24 + hour },
    get date() { const d = today(); d.setDate(d.getDate() + day - started); return d },
    get weekday() { return time.date.getDay() },
    get isWeekend() { const wd = time.weekday; return wd === 0 || wd === 6 },
    get isPayday() { const d = time.date; return d.getDate() >= 25 || d.getDate() === 1 },
    get clockText() { return String(floor(hour)).padStart(2, '0') + ':' + String(floor((hour % 1) * 60)).padStart(2, '0') },
    get dayStamp() { const d = time.date; return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0') },
    get label() { return DAYS[time.weekday] + ', day ' + (day + 1) },
    until: (h) => (((h - hour) % 24) + 24) % 24,
    tick(seconds) {
      move(seconds / HOUR)
      if ((unsaved += seconds) > SAVE) save()
    },
    move(hours) { move(hours); save() },
    set(h) { move(time.until(h)); save() },
    save,
  }
  return time
}
