// The original reactive score is station zero. The six recorded tracks run
// through a single local media element, independent of physics and peer timing.
import { rhythm } from './beat.js'

const tracks = await fetch('/assets/music/tracks.json')
  .then(r => r.ok ? r.json() : [])
  .catch(() => [])
const playlist = tracks.filter(t => /^[\w-]+\.ogg$/.test(t.file) && typeof t.title === 'string')
export const stationCount = 1 + playlist.length

export function radio(context, initial, announce, saveStation) {
  const live = rhythm(context)
  const player = new Audio()
  player.preload = 'none'
  player.volume = .48
  // A station that is not there (the track list failed to load) is the live score, station zero.
  const track = (n) => playlist[n - 1] ?? null
  let station = initial, enabled = false, drive = 0, playing = false, generation = 0
  function describe() {
    const song = track(station)
    return song ? song.title + '  ·  ' + song.bpm + ' BPM' : 'Live Gqom  ·  ' + live.names[live.current]
  }
  function select(number) {
    generation++
    if (playing) player.pause()
    playing = false
    station = track(number) ? number : 0
    if (station) player.src = '/assets/music/' + track(station).file
    saveStation(station)
    play(enabled, drive)
    if (enabled) announce(describe())
  }
  function play(on, intensity = 0) {
    const changed = enabled !== on
    enabled = on
    drive = intensity
    if (!station || changed) live(on && !station, intensity)
    if (playing === Boolean(on && station)) return
    const token = ++generation
    playing = !playing
    if (!playing) return player.pause()
    player.play().catch((error) => {
      // The browser wants a click or a key first: the next play() tries again.
      if (error?.name === 'NotAllowedError') {
        if (token === generation) playing = false
        return
      }
      // A media format unavailable on this platform must not silence the score.
      if (token === generation) select(0)
    })
  }
  player.onended = () => { if (station && enabled && playlist.length) select((station + 1) % stationCount) }
  play.next = () => {
    live(false)
    select((station + 1) % stationCount)
  }
  let quiet
  play.duck = (seconds) => {
    live.duck(seconds)
    player.volume = .15
    clearTimeout(quiet)
    quiet = setTimeout(() => player.volume = .48, seconds * 1000)
  }
  play.describe = describe
  play.track = live.track
  if (track(station)) player.src = '/assets/music/' + track(station).file
  return play
}
