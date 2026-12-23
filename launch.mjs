#!/usr/bin/env node
// Starts Need for Kassie on Linux, macOS and Windows. run.sh and run.bat only find Node and call this.
// It fetches what a fresh copy lacks, then opens the best window this computer has.
import { spawn, spawnSync } from 'node:child_process'
import { existsSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const HELP = `Need for Kassie

  (nothing)      play in a window of its own
  --browser      play in your default browser
  --fullscreen   start in fullscreen
  --software     draw without the graphics card (slow)
  --offline      use no internet
  --no-open      start the game service only, and print its address
  --help         this list`

const root = fileURLToPath(new URL('./', import.meta.url))
const has = (f) => process.argv.includes('--' + f)
const say = (t) => console.error(t) // stdout carries the address, which tools read

export function electronPath(dir, platform = process.platform) {
  const dist = path.join(dir, 'desktop', 'node_modules', 'electron', 'dist')
  return path.join(dist, platform === 'win32' ? 'electron.exe' : platform === 'darwin' ? 'Electron.app/Contents/MacOS/Electron' : 'electron')
}
// The desktop runtime in this folder, else (not on Windows) one installed on the system.
function findElectron() {
  const places = [electronPath(root)]
  if (process.platform !== 'win32') for (const d of (process.env.PATH ?? '').split(path.delimiter)) if (d) places.push(path.join(d, 'electron'))
  return places.find((p) => existsSync(p))
}

async function main() {
  if (has('help') || process.argv.includes('-h')) return console.log(HELP)
  const major = Number(process.versions.node.split('.')[0])
  if (major < 20) throw Error(`Node.js ${process.versions.node} is too old. Install version 24 or newer from https://nodejs.org/`)
  if (major < 24) say(`Node.js ${process.versions.node} found. Version 24 or newer is recommended, and needed for encrypted online play.`)
  process.chdir(root)

  const offline = has('offline') || /^(1|true|yes|on)$/i.test(process.env.KASSIE_OFFLINE ?? '')
  if (!existsSync('node_modules/ws/package.json')) {
    if (offline) throw Error('A game part (ws) is missing. Start once without --offline to fetch it.')
    say('First start: fetching a missing game part…')
    const PATH = path.dirname(process.execPath) + path.delimiter + (process.env.PATH ?? process.env.Path ?? '')
    const env = { ...process.env }
    for (const k of Object.keys(env)) if (k.toUpperCase() === 'PATH') delete env[k]
    // npm is a .cmd file on Windows, which only a shell can start. Nothing in the command comes from outside.
    const r = spawnSync('npm ci --ignore-scripts --no-audit --no-fund', { shell: true, stdio: ['ignore', 2, 2], env: { ...env, PATH } })
    if (r.status !== 0) throw Error('That did not work. Check the internet connection and that npm is installed, then start again.')
  }
  const pack = 'public/map/tiles.pack'
  if (!existsSync(pack) || !statSync(pack).size) {
    if (offline) say('The map is missing, so free roam will be empty. Start once without --offline to fetch it.')
    else await (await import('./tools/get-map.mjs')).getMap({ say }).catch((e) => say(e.message + '\nStarting without the map: free roam will be empty.'))
  }

  if (!has('no-open') && !has('browser')) {
    const shell = findElectron()
    if (shell) {
      const args = ['desktop', ...process.argv.slice(2)]
      const env = { ...process.env, NFK_NODE: process.execPath, ...(offline ? { KASSIE_OFFLINE: '1' } : {}) }
      delete env.ELECTRON_RUN_AS_NODE
      const code = await new Promise((done) => {
        const child = spawn(shell, args, { stdio: 'inherit', env })
        child.on('error', () => done(1))
        child.on('exit', (c) => done(c ?? 0))
        for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.once(s, () => child.kill())
      })
      if (code === 0) return
      say('The desktop window did not start. Trying a browser window.')
    }
    process.argv.push('--window')
  }
  await import('./play.mjs')
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  main().catch((e) => { console.error('\n' + e.message); process.exit(1) })
