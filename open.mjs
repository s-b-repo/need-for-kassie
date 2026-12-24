// Opens the running game for the player, on Linux, macOS and Windows, and remembers which game is running
// so that starting it twice shows the same game (and the same garage save) again.
import { spawn } from 'node:child_process'
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const here = fileURLToPath(new URL('./', import.meta.url))

// Where the app window keeps its own browser profile, and with it the garage save.
export function dataDir(platform = process.platform, env = process.env, home = homedir()) {
  const p = platform === 'win32' ? path.win32 : path.posix
  if (platform === 'win32') return p.join(env.LOCALAPPDATA || p.join(home, 'AppData', 'Local'), 'need-for-kassie')
  if (platform === 'darwin') return p.join(home, 'Library', 'Application Support', 'need-for-kassie')
  return p.join(env.XDG_DATA_HOME || p.join(home, '.local', 'share'), 'need-for-kassie')
}

// Browsers that can show a page as a plain app window, best first.
export function engines(platform = process.platform, env = process.env, home = homedir()) {
  if (platform === 'win32') {
    const roots = [env.ProgramFiles, env['ProgramFiles(x86)'], env.LOCALAPPDATA].filter(Boolean)
    const apps = ['Google\\Chrome\\Application\\chrome.exe', 'Microsoft\\Edge\\Application\\msedge.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe', 'Chromium\\Application\\chrome.exe']
    return apps.flatMap((a) => roots.map((r) => path.win32.join(r, a)))
  }
  if (platform === 'darwin')
    return ['Google Chrome', 'Chromium', 'Microsoft Edge', 'Brave Browser'].flatMap((a) =>
      ['/Applications', path.posix.join(home, 'Applications')].map((r) => `${r}/${a}.app/Contents/MacOS/${a}`))
  return ['chromium', 'chromium-browser', 'google-chrome', 'google-chrome-stable', 'microsoft-edge', 'microsoft-edge-stable', 'brave-browser']
}

// The command that opens a link in the player's own browser.
export function browserCommand(url, platform = process.platform) {
  if (platform === 'win32') return ['rundll32', ['url.dll,FileProtocolHandler', url]]
  return [platform === 'darwin' ? 'open' : 'xdg-open', [url]]
}

export function openBrowser(url) {
  const [cmd, args] = browserCommand(url)
  const failed = () => console.error('No browser could be opened. Open this address yourself:\n' + url)
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', failed).on('exit', (code) => { if (code) failed() }).unref()
}

// An app window with its own profile. closed() runs when the player shuts it. A browser that is missing or
// crashes hands over to the next one, and the last to the default browser.
export function openWindow(url, { closed = null, flags = process.argv, list = engines(), dir = dataDir(), quick = 4000 } = {}) {
  const args = ['--app=' + url, '--user-data-dir=' + path.join(dir, 'window'), '--no-first-run', '--no-default-browser-check',
    '--autoplay-policy=no-user-gesture-required'] // the menu music starts without a click
  if (flags.includes('--fullscreen')) args.push('--start-fullscreen')
  if (flags.includes('--software')) args.push('--disable-gpu', '--enable-unsafe-swiftshader')
  const start = (i) => {
    if (i >= list.length) return openBrowser(url)
    if (path.isAbsolute(list[i]) && !existsSync(list[i])) return start(i + 1)
    const began = Date.now()
    let moved = false
    const next = () => { if (!moved) { moved = true; start(i + 1) } }
    const child = spawn(list[i], args, { stdio: 'ignore' })
    child.on('error', next)
    child.on('exit', (code) => {
      if (code !== 0) return next()
      // Gone at once without an error: a browser already open took the page over, so the game must stay up.
      if (!closed) return
      if (Date.now() - began < quick) return console.log('The game opened in a browser window that was already running. Press Ctrl+C here when you are done.')
      closed()
    })
  }
  start(0)
}

// ---- one game at a time ------------------------------------------------------------------------
const note = (dir) => path.join(dir, 'running.json')
export function remember(url, dir = dataDir()) {
  try {
    mkdirSync(dir, { recursive: true })
    writeFileSync(note(dir), JSON.stringify({ url, pid: process.pid, root: here }), { mode: 0o600 })
  } catch { return }
  process.on('exit', () => {
    try { if (JSON.parse(readFileSync(note(dir), 'utf8')).pid === process.pid) rmSync(note(dir)) } catch {}
  })
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => process.exit(0))
}
// The address of this same game if it is already running, else null.
export async function running(dir = dataDir()) {
  try {
    const { url, pid, root } = JSON.parse(readFileSync(note(dir), 'utf8'))
    if (root !== here || !/^http:\/\/127\.0\.0\.1:\d+\/#[0-9a-f]+$/.test(url)) return null
    process.kill(pid, 0)
    // A closed game refuses at once. A busy computer can take seconds to answer, and giving up on it early
    // would start a second game on another address, where the garage looks empty.
    const r = await fetch(new URL('/version.json', url), { signal: AbortSignal.timeout(15000) })
    return r.ok && (await r.json()).version ? url : null
  } catch { return null }
}
