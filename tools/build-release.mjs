#!/usr/bin/env node
// Cross-platform release bundler for Need for Kassie (Windows, Linux, macOS).
//   node tools/build-release.mjs --platform=all|linux|win|mac|portable [--include-map] [--include-electron] [--out=folder]
//
// Everything lands in releases/v<version>/, out of the way of the game (and out of git).
//
// Strictly excludes secrets, git metadata, data/ (raw extracts), vendor ad SDKs, and *.zip files.
// Always produces deterministic archive layouts with SHA256SUMS.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync, statSync, chmodSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createReadStream } from 'node:fs'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const args = process.argv.slice(2)
const flagVal = (k, def) => {
  const hit = args.find((a) => a.startsWith(`--${k}=`))
  return hit ? hit.slice(k.length + 3) : def
}
const platformArg = flagVal('platform', 'portable')
const includeMap = args.includes('--include-map')
const includeElectron = args.includes('--include-electron')
const outRoot = resolve(root, flagVal('out', `releases/v${pkg.version}`))

const BASE_MEMBERS = [
  'install.sh',
  'install.ps1',
  'run.sh',
  'run.bat',
  'Need-for-Kassie.desktop',
  'launch.mjs',
  'open.mjs',
  'Play.sh',
  'Launch-Linux.sh',
  'Launch-Windows.bat',
  'Launch-macOS.command',
  'play.mjs',
  'peer.mjs',
  'online.mjs',
  'package.json',
  'package-lock.json',
  'README.md',
  'GUIDE.md',
  'CHANGELOG.md',
  'MAP.md',
  'NETWORK.md',
  'NOTICE.md',
  'STORY.md',
  'PLAN.md',
  'ADVERTISING.md',
  'public',
  'net',
  'node_modules/ws',
  'desktop/main.cjs',
  'desktop/icon.png',
  'desktop/package.json',
  'desktop/package-lock.json',
  'tools/get-map.sh',
  'tools/get-map.mjs',
  'tools/ad-collector.mjs',
]

function shouldCopy(src) {
  const rel = src.slice(root.length).replace(/\\/g, '/')
  if (rel.includes('/__pycache__')) return false
  if (rel.endsWith('.part') || rel.endsWith('.pyc') || rel.endsWith('/.DS_Store')) return false
  if (rel === '/public/vendor' || rel.startsWith('/public/vendor/anzu') || rel.startsWith('/public/vendor/gadsme') || rel.startsWith('/public/vendor/adverty') || rel.startsWith('/public/vendor/frameplay')) return false
  if (!includeMap && rel === '/public/map/tiles.pack') return false
  if (rel.startsWith('/public/assets/sponsor-')) return false
  return true
}

function sha256File(file) {
  return new Promise((res, rej) => {
    const h = createHash('sha256')
    createReadStream(file).on('data', (c) => h.update(c)).on('end', () => res(h.digest('hex'))).on('error', rej)
  })
}

async function buildOne(target) {
  // The Electron on this computer only runs on this kind of system: never pack it for another one.
  const runtime = includeElectron && { linux: 'linux', win: 'win32', mac: 'darwin' }[target] === process.platform
  const label = target === 'linux' ? 'linux-x64'
    : target === 'win' ? 'win-x64'
    : target === 'mac' ? (runtime ? `mac-${process.arch}` : 'mac')
    : 'portable-all-os'
  const bundleName = `Need-for-Kassie-v${pkg.version}-${label}`
  const stageDir = join(outRoot, 'stage', bundleName)
  rmSync(stageDir, { recursive: true, force: true })
  mkdirSync(stageDir, { recursive: true })

  for (const rel of BASE_MEMBERS) {
    const src = join(root, rel)
    if (!existsSync(src)) continue
    cpSync(src, join(stageDir, rel), { recursive: true, filter: shouldCopy })
  }
  for (const sh of ['install.sh', 'run.sh', 'Need-for-Kassie.desktop', 'Play.sh', 'Launch-Linux.sh', 'Launch-macOS.command', 'tools/get-map.sh']) {
    const p = join(stageDir, sh)
    if (existsSync(p)) try { chmodSync(p, 0o755) } catch {}
  }

  if (includeElectron && !runtime) console.warn(`${label}: no desktop runtime inside, it plays in a browser window. Build on that system to add it.`)
  if (runtime) {
    const eDist = join(root, 'desktop/node_modules/electron/dist')
    if (existsSync(eDist)) {
      cpSync(eDist, join(stageDir, 'desktop/node_modules/electron/dist'), { recursive: true, verbatimSymlinks: true }) // the macOS app is full of links
    } else {
      throw new Error(`No Electron at ${eDist}. Run: cd desktop && npm ci && node node_modules/electron/install.js`)
    }
  }

  // Write concise platform note inside bundle.
  writeFileSync(
    join(stageDir, 'QUICKSTART.txt'),
    [
      `Need for Kassie v${pkg.version} (${label})`,
      '100% fictional Gauteng street-racing & syndicate game.',
      '',
      'Requirements: Zero manual setup! If Node.js 20+ is not installed, run.sh / run.bat automatically downloads',
      '              portable Node.js 24 LTS into ./.node (verified via SHASUMS256.txt, no admin/sudo needed).',
      'Map pack: if it is not included, the first start builds it by itself (about 150 MB download, shown in the game).',
      '',
      'Launch:',
      '  Windows : double-click run.bat',
      '  Linux   : double-click Need-for-Kassie.desktop, or run: sh run.sh',
      '  macOS   : double-click Launch-macOS.command (if Gatekeeper warns, run: xattr -dr com.apple.quarantine .)',
      '',
      'Instant install / update (keeps saves safe; fail-closed SHA-256 & HTTPS allowlist verified):',
      '  Windows (PowerShell)     : irm https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.ps1 | iex',
      '  Linux / macOS (Terminal) : curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh',
      '',
      'Notes: Unsigned builds show OS warnings on first launch (Windows SmartScreen / macOS Gatekeeper).',
      'Ads: In-world billboards and posters only. No full-screen pop-up ads.',
      'I2P: Optional loopback-only SAM v3 peer discovery port (zero gameplay traffic over I2P).',
      '',
    ].join('\n'),
  )

  mkdirSync(outRoot, { recursive: true })
  const isTar = target === 'linux'
  const archive = join(outRoot, `${bundleName}.${isTar ? 'tar.gz' : 'zip'}`)
  rmSync(archive, { force: true })

  if (isTar) {
    execFileSync('tar', ['-czf', archive, '-C', join(outRoot, 'stage'), bundleName], { stdio: 'inherit' })
  } else if (process.platform === 'win32') {
    execFileSync('powershell', ['-NoProfile', '-Command', `Compress-Archive -Path '${stageDir}' -DestinationPath '${archive}' -Force`], { stdio: 'inherit' })
  } else {
    execFileSync('zip', ['-r', '-y', '-q', '-5', archive, bundleName], { cwd: join(outRoot, 'stage'), stdio: 'inherit' })
  }

  rmSync(stageDir, { recursive: true, force: true })
  const sizeMB = (statSync(archive).size / 1048576).toFixed(1)
  const hash = await sha256File(archive)
  console.log(`Built ${archive} (${sizeMB} MB) sha256=${hash}`)
  return { name: `${bundleName}.${isTar ? 'tar.gz' : 'zip'}`, hash }
}

const targets = platformArg === 'all' ? ['portable', 'linux', 'win', 'mac'] : [platformArg]
const results = []
for (const t of targets) results.push(await buildOne(t))
rmSync(join(outRoot, 'stage'), { recursive: true, force: true })
// Packages built one at a time share the list: this run's lines replace their older ones.
const sums = join(outRoot, `SHA256SUMS-v${pkg.version}.txt`), made = new Set(results.map((r) => r.name))
const kept = existsSync(sums) ? readFileSync(sums, 'utf8').split('\n').filter((l) => l && !made.has(l.slice(66)) && existsSync(join(outRoot, l.slice(66)))) : []
writeFileSync(sums, [...kept, ...results.map((r) => `${r.hash}  ${r.name}`)].join('\n') + '\n')
