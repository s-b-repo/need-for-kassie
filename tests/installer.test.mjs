// Tests for the 1-line instant installers (install.sh, install.ps1) and self-healing launchers (run.sh, run.bat).
// All network checks run strictly against local 127.0.0.1 mock servers — zero external internet traffic.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { chmodSync, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

const rootDir = fileURLToPath(new URL('../', import.meta.url))
const posix = { skip: process.platform === 'win32' && 'needs a POSIX shell' }
const temp = (t) => {
  const d = mkdtempSync(path.join(tmpdir(), 'nfk-inst-'))
  t.after(() => rmSync(d, { recursive: true, force: true }))
  return d
}
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

function runAsync(cmd, args, opts = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'], ...opts })
    let stdout = '', stderr = ''
    child.stdout.on('data', (c) => (stdout += c))
    child.stderr.on('data', (c) => (stderr += c))
    child.on('error', reject)
    child.on('close', (status) => resolve({ status, stdout, stderr }))
  })
}

function parseKv(text) {
  const out = {}
  for (const line of text.trim().split('\n')) {
    const idx = line.indexOf('=')
    if (idx > 0) out[line.slice(0, idx)] = line.slice(idx + 1)
  }
  return out
}

function makeTarGz(dir, folderName, outFile) {
  execFileSync('tar', ['-czf', outFile, '-C', dir, folderName])
  return readFileSync(outFile)
}

test('install.sh passes POSIX sh -n syntax check, is executable, and documents all flags via --help', posix, () => {
  const p = path.join(rootDir, 'install.sh')
  execFileSync('sh', ['-n', p])
  assert.ok((statSync(p).mode & 0o111) !== 0, 'install.sh must be executable')
  const help = execFileSync('sh', [p, '--help'], { encoding: 'utf8' })
  for (const flag of ['--dir', '--version', '--no-launch', '--portable', '--allow-unverified', '--dry-run', '--help']) {
    assert.ok(help.includes(flag), `help output must mention ${flag}`)
  }
})

test('install.sh --dry-run selects the right OS/CPU asset and falls back to portable-all-os.zip', posix, async (t) => {
  const seenUrls = []
  let assetsMode = 'full'
  const server = http.createServer((req, res) => {
    seenUrls.push(req.url)
    const base = `http://127.0.0.1:${server.address().port}/dl`
    const fullAssets = [
      { name: 'Need-for-Kassie-v0.10.0-linux-x64.tar.gz', browser_download_url: `${base}/Need-for-Kassie-v0.10.0-linux-x64.tar.gz` },
      { name: 'Need-for-Kassie-v0.10.0-mac-arm64.zip', browser_download_url: `${base}/Need-for-Kassie-v0.10.0-mac-arm64.zip` },
      { name: 'Need-for-Kassie-v0.10.0-win-x64.zip', browser_download_url: `${base}/Need-for-Kassie-v0.10.0-win-x64.zip` },
      { name: 'Need-for-Kassie-v0.10.0-portable-all-os.zip', browser_download_url: `${base}/Need-for-Kassie-v0.10.0-portable-all-os.zip` },
      { name: 'SHA256SUMS-ci.txt', browser_download_url: `${base}/SHA256SUMS-ci.txt` },
    ]
    const assets = assetsMode === 'portable-only'
      ? fullAssets.filter((a) => a.name.includes('portable-all-os'))
      : fullAssets
    res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
    res.end(JSON.stringify({ tag_name: 'v0.10.0', assets }))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => { server.closeAllConnections(); server.close() })

  const apiBase = `http://127.0.0.1:${server.address().port}`
  const inst = path.join(rootDir, 'install.sh')
  const runDry = async (extraArgs, extraEnv) => {
    const r = await runAsync('sh', [inst, '--dry-run', ...extraArgs], {
      env: { ...process.env, NFK_API_BASE: apiBase, ...extraEnv },
    })
    assert.equal(r.status, 0, r.stderr)
    return parseKv(r.stdout)
  }

  const lin = await runDry([], { NFK_TEST_OS: 'Linux', NFK_TEST_ARCH: 'x86_64' })
  assert.equal(lin.asset, 'Need-for-Kassie-v0.10.0-linux-x64.tar.gz')
  assert.equal(lin.release, 'v0.10.0')

  const mac = await runDry([], { NFK_TEST_OS: 'Darwin', NFK_TEST_ARCH: 'arm64' })
  assert.equal(mac.asset, 'Need-for-Kassie-v0.10.0-mac-arm64.zip')

  const forced = await runDry(['--portable'], { NFK_TEST_OS: 'Linux', NFK_TEST_ARCH: 'x86_64' })
  assert.equal(forced.asset, 'Need-for-Kassie-v0.10.0-portable-all-os.zip')

  const armLin = await runDry([], { NFK_TEST_OS: 'Linux', NFK_TEST_ARCH: 'aarch64' })
  assert.equal(armLin.asset, 'Need-for-Kassie-v0.10.0-portable-all-os.zip')

  assetsMode = 'portable-only'
  const fallback = await runDry(['--version', '0.10.0'], { NFK_TEST_OS: 'Linux', NFK_TEST_ARCH: 'x86_64' })
  assert.equal(fallback.asset, 'Need-for-Kassie-v0.10.0-portable-all-os.zip')
  assert.equal(seenUrls.at(-1), '/releases/tags/v0.10.0')
})

test('install.sh verifies SHA-256, bootstraps portable Node 24, creates shortcuts, and preserves saves on update', posix, async (t) => {
  const dir = temp(t)
  const home = path.join(dir, 'home')
  const xdg = path.join(dir, 'xdg')
  const installDir = path.join(dir, 'game install')
  mkdirSync(home, { recursive: true })
  mkdirSync(xdg, { recursive: true })

  // Build a mock game tar.gz archive.
  const gameStage = path.join(dir, 'game-stage', 'Need-for-Kassie-v0.10.0-linux-x64')
  mkdirSync(path.join(gameStage, 'desktop'), { recursive: true })
  mkdirSync(path.join(gameStage, 'public', 'map'), { recursive: true })
  writeFileSync(path.join(gameStage, 'launch.mjs'), 'console.log("launched")\n')
  copyFileSync(path.join(rootDir, 'run.sh'), path.join(gameStage, 'run.sh'))
  writeFileSync(path.join(gameStage, 'desktop', 'icon.png'), Buffer.from('PNG'))
  writeFileSync(path.join(gameStage, 'public', 'map', 'index.json'), '{"stamp":"test"}')
  const gameTar = makeTarGz(path.join(dir, 'game-stage'), 'Need-for-Kassie-v0.10.0-linux-x64', path.join(dir, 'game.tar.gz'))
  const gameHash = sha256(gameTar)

  // Build a mock Node 24 tar.gz archive whose bin/node reports v24.99.0.
  const nodeStage = path.join(dir, 'node-stage', 'node-v24.99.0-linux-x64', 'bin')
  mkdirSync(nodeStage, { recursive: true })
  const fakeNode = path.join(nodeStage, 'node')
  writeFileSync(fakeNode, `#!/bin/sh\nif [ "$1" = "-v" ]; then echo "v24.99.0"; exit 0; fi\nexec "${process.execPath}" "$@"\n`)
  chmodSync(fakeNode, 0o755)
  const nodeTar = makeTarGz(path.join(dir, 'node-stage'), 'node-v24.99.0-linux-x64', path.join(dir, 'node.tar.gz'))
  const nodeHash = sha256(nodeTar)

  let corruptSum = true
  let nodeDistHits = 0
  const server = http.createServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`
    if (req.url === '/releases/latest') {
      res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
      return res.end(JSON.stringify({
        tag_name: 'v0.10.0',
        assets: [
          { name: 'Need-for-Kassie-v0.10.0-linux-x64.tar.gz', browser_download_url: `${base}/dl/Need-for-Kassie-v0.10.0-linux-x64.tar.gz` },
          { name: 'SHA256SUMS-ci.txt', browser_download_url: `${base}/dl/SHA256SUMS-ci.txt` },
        ],
      }))
    }
    if (req.url === '/dl/Need-for-Kassie-v0.10.0-linux-x64.tar.gz') return res.writeHead(200, { Connection: 'close' }).end(gameTar)
    if (req.url === '/dl/SHA256SUMS-ci.txt') {
      const sum = corruptSum ? '0'.repeat(64) : gameHash
      return res.writeHead(200, { Connection: 'close' }).end(`${sum}  Need-for-Kassie-v0.10.0-linux-x64.tar.gz\n`)
    }
    if (req.url === '/node-dist/SHASUMS256.txt') {
      nodeDistHits++
      return res.writeHead(200, { Connection: 'close' }).end(`${nodeHash}  node-v24.99.0-linux-x64.tar.gz\n`)
    }
    if (req.url === '/node-dist/node-v24.99.0-linux-x64.tar.gz') {
      nodeDistHits++
      return res.writeHead(200, { Connection: 'close' }).end(nodeTar)
    }
    res.writeHead(404, { Connection: 'close' }).end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => { server.closeAllConnections(); server.close() })

  const base = `http://127.0.0.1:${server.address().port}`
  const inst = path.join(rootDir, 'install.sh')
  const env = {
    ...process.env,
    HOME: home,
    XDG_DATA_HOME: xdg,
    NFK_API_BASE: base,
    NFK_NODE_DIST_URL: `${base}/node-dist`,
    NFK_TEST_OS: 'Linux',
    NFK_TEST_ARCH: 'x86_64',
    NFK_SKIP_SYSTEM_NODE: '1',
  }

  // 1. Bad SHA-256 must fail cleanly before touching installDir.
  const bad = await runAsync('sh', [inst, '--dir', installDir, '--no-launch'], { env })
  assert.notEqual(bad.status, 0)
  assert.match(bad.stderr, /SHA-256 checksum mismatch/)
  assert.ok(!existsSync(path.join(installDir, 'launch.mjs')))

  // 2. Pre-seed user saves & map pack to verify updates never wipe them.
  mkdirSync(path.join(installDir, 'window'), { recursive: true })
  mkdirSync(path.join(installDir, 'public', 'map'), { recursive: true })
  writeFileSync(path.join(installDir, 'window', 'garage.save'), 'vaya-16-save')
  writeFileSync(path.join(installDir, 'running.json'), '{"keep":true}')
  writeFileSync(path.join(installDir, 'public', 'map', 'tiles.pack'), 'saved-map-pack')

  // 3. Good checksum installs game, bootstraps portable Node 24, creates shortcuts, preserves saves.
  corruptSum = false
  const ok = await runAsync('sh', [inst, '--dir', installDir, '--no-launch'], { env })
  assert.equal(ok.status, 0, ok.stderr)
  assert.equal(readFileSync(path.join(installDir, 'window', 'garage.save'), 'utf8'), 'vaya-16-save')
  assert.equal(readFileSync(path.join(installDir, 'running.json'), 'utf8'), '{"keep":true}')
  assert.equal(readFileSync(path.join(installDir, 'public', 'map', 'tiles.pack'), 'utf8'), 'saved-map-pack')
  assert.ok(existsSync(path.join(installDir, '.node', 'bin', 'node')))
  assert.equal(execFileSync(path.join(installDir, '.node', 'bin', 'node'), ['-v'], { encoding: 'utf8' }).trim(), 'v24.99.0')

  const wrapper = path.join(home, '.local', 'bin', 'need-for-kassie')
  assert.ok(existsSync(wrapper) && (statSync(wrapper).mode & 0o111) !== 0)
  assert.ok(readFileSync(wrapper, 'utf8').includes(path.join(installDir, 'run.sh')))

  const desktop = path.join(xdg, 'applications', 'need-for-kassie.desktop')
  assert.ok(existsSync(desktop))
  const desktopTxt = readFileSync(desktop, 'utf8')
  assert.ok(desktopTxt.includes(`Exec="${path.join(installDir, 'run.sh')}" --pause`))
  assert.ok(desktopTxt.includes(`Icon=${path.join(installDir, 'desktop', 'icon.png')}`))

  // 4. Re-running installer reuses existing verified .node v24 runtime without re-downloading Node.
  const hitsBefore = nodeDistHits
  assert.ok(hitsBefore >= 2, 'first install fetched SHASUMS256.txt and Node tarball')
  const ok2 = await runAsync('sh', [inst, '--dir', installDir, '--no-launch'], { env })
  assert.equal(ok2.status, 0, ok2.stderr)
  assert.equal(nodeDistHits, hitsBefore, 'update must reuse existing .node runtime without re-downloading')
})

test('install.ps1 has valid structure, URLs, SHA-256 checks, Node 24 bootstrap, save preservation, and shortcuts', () => {
  const ps1 = readFileSync(path.join(rootDir, 'install.ps1'), 'utf8')
  // Structural brace balance check (ignoring single/double quoted strings and comments).
  let depth = 0
  let inSingle = false
  let inDouble = false
  for (let i = 0; i < ps1.length; i++) {
    const ch = ps1[i]
    const next = ps1[i + 1]
    if (!inSingle && !inDouble && ch === '#') {
      while (i < ps1.length && ps1[i] !== '\n') i++
      continue
    }
    if (!inDouble && ch === "'") {
      if (inSingle && next === "'") { i++; continue }
      inSingle = !inSingle
      continue
    }
    if (!inSingle && ch === '"') {
      if (inDouble && ps1[i - 1] === '`') continue
      inDouble = !inDouble
      continue
    }
    if (!inSingle && !inDouble) {
      if (ch === '{') depth++
      else if (ch === '}') depth--
      assert.ok(depth >= 0, 'unmatched closing brace in install.ps1')
    }
  }
  assert.equal(depth, 0, 'balanced braces in install.ps1')
  assert.equal(inSingle, false, 'balanced single quotes in install.ps1')
  assert.equal(inDouble, false, 'balanced double quotes in install.ps1')

  // Verify required URLs, env vars, security checks, and shortcut creation.
  for (const snippet of [
    's-b-repo/need-for-kassie',
    'https://api.github.com/repos/',
    'https://nodejs.org/dist/latest-v24.x',
    'SHASUMS256.txt',
    'SHA256SUMS*.txt',
    'Get-FileHash',
    'win-x64.zip',
    'portable-all-os.zip',
    'NFK_DIR',
    'NFK_VERSION',
    'NFK_NO_LAUNCH',
    'NFK_ALLOW_UNVERIFIED',
    'Assert-AllowedUrl',
    'Assert-SafeZipArchive',
    'https://github.com/s-b-repo/need-for-kassie/releases/download/',
    'https://objects.githubusercontent.com/',
    'https://nodejs.org/dist/',
    'TimeoutSec',
    'Need for Kassie',
    '.node',
    'Unblock-File',
    'WScript.Shell',
    'CreateShortcut',
    'Desktop',
    'Programs',
    'Need for Kassie.lnk',
    'tiles.pack',
    'Tls12',
  ]) {
    assert.ok(ps1.includes(snippet), `install.ps1 must include ${snippet}`)
  }
})

test('run.sh passes sh -n, prefers bundled ./.node/bin, respects --offline, and self-bootstraps Node 24', posix, async (t) => {
  const runSrc = path.join(rootDir, 'run.sh')
  execFileSync('sh', ['-n', runSrc])

  // 1. Precedence: bundled ./.node/bin/node wins over PATH node.
  const dir = temp(t)
  copyFileSync(runSrc, path.join(dir, 'run.sh'))
  chmodSync(path.join(dir, 'run.sh'), 0o755)
  writeFileSync(path.join(dir, 'launch.mjs'), 'console.log("unused")\n')
  mkdirSync(path.join(dir, '.node', 'bin'), { recursive: true })
  const bundled = path.join(dir, '.node', 'bin', 'node')
  writeFileSync(bundled, '#!/bin/sh\nif [ "$1" = "-v" ]; then echo "v24.5.0"; exit 0; fi\necho "FROM_BUNDLED_NODE:$*"\n')
  chmodSync(bundled, 0o755)
  const prec = await runAsync('sh', [path.join(dir, 'run.sh'), '--help'], {
    env: { ...process.env, HOME: dir, XDG_DATA_HOME: dir },
  })
  assert.equal(prec.status, 0, prec.stderr)
  assert.match(prec.stdout, /FROM_BUNDLED_NODE:launch\.mjs --help/)

  // 2. --offline when no usable Node exists prints nodejs.org message and exits 1 without hitting network.
  const offDir = temp(t)
  copyFileSync(runSrc, path.join(offDir, 'run.sh'))
  let hitCount = 0
  const server = http.createServer((req, res) => {
    hitCount++
    res.writeHead(500, { Connection: 'close' }).end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => { server.closeAllConnections(); server.close() })

  const offRes = await runAsync('sh', [path.join(offDir, 'run.sh'), '--offline'], {
    env: {
      PATH: '/usr/bin:/bin',
      HOME: offDir,
      XDG_DATA_HOME: offDir,
      NFK_SKIP_SYSTEM_NODE: '1',
      NFK_NODE_DIST_URL: `http://127.0.0.1:${server.address().port}`,
    },
  })
  assert.equal(offRes.status, 1)
  assert.match(offRes.stderr, /https:\/\/nodejs\.org\//)
  assert.equal(hitCount, 0, '--offline must not contact network')

  // 3. Auto-bootstrap portable Node 24 into ./.node when missing and online.
  const bootDir = temp(t)
  copyFileSync(runSrc, path.join(bootDir, 'run.sh'))
  writeFileSync(path.join(bootDir, 'launch.mjs'), 'console.log("BOOTSTRAPPED_OK")\n')

  const osMap = { linux: 'linux', darwin: 'darwin' }[process.platform]
  const archMap = { x64: 'x64', arm64: 'arm64' }[process.arch]
  if (osMap && archMap) {
    const fileName = `node-v24.88.0-${osMap}-${archMap}.tar.gz`
    const stageRoot = path.join(bootDir, 'stage')
    const stageBin = path.join(stageRoot, `node-v24.88.0-${osMap}-${archMap}`, 'bin')
    mkdirSync(stageBin, { recursive: true })
    writeFileSync(path.join(stageBin, 'node'), `#!/bin/sh\nif [ "$1" = "-v" ]; then echo "v24.88.0"; exit 0; fi\nexec "${process.execPath}" "$@"\n`)
    chmodSync(path.join(stageBin, 'node'), 0o755)
    const tarBuf = makeTarGz(stageRoot, `node-v24.88.0-${osMap}-${archMap}`, path.join(bootDir, fileName))
    const tarHash = sha256(tarBuf)

    const nodeSrv = http.createServer((req, res) => {
      if (req.url === '/SHASUMS256.txt') return res.writeHead(200, { Connection: 'close' }).end(`${tarHash}  ${fileName}\n`)
      if (req.url === `/${fileName}`) return res.writeHead(200, { Connection: 'close' }).end(tarBuf)
      res.writeHead(404, { Connection: 'close' }).end()
    })
    await new Promise((r) => nodeSrv.listen(0, '127.0.0.1', r))
    t.after(() => { nodeSrv.closeAllConnections(); nodeSrv.close() })

    const bootOut = await runAsync('sh', [path.join(bootDir, 'run.sh')], {
      env: {
        ...process.env,
        HOME: bootDir,
        XDG_DATA_HOME: bootDir,
        NFK_SKIP_SYSTEM_NODE: '1',
        NFK_NODE_DIST_URL: `http://127.0.0.1:${nodeSrv.address().port}`,
      },
    })
    assert.equal(bootOut.status, 0, bootOut.stderr)
    assert.match(bootOut.stdout, /BOOTSTRAPPED_OK/)
    assert.ok(existsSync(path.join(bootDir, '.node', 'bin', 'node')))
  }
})

test('run.bat preserves CRLF line endings, prefers .\\.node, respects --offline, and bootstraps Node 24', () => {
  const bat = readFileSync(path.join(rootDir, 'run.bat'), 'utf8')
  assert.ok(!/[^\r]\n/.test(bat), 'run.bat must use Windows CRLF line endings')
  assert.ok(bat.includes('node launch.mjs %*'), 'run.bat must invoke node launch.mjs %*')
  assert.ok(bat.includes('https://nodejs.org/'), 'run.bat must keep nodejs.org fallback message')

  const idxLocalNode = bat.indexOf('%~dp0.node\\node.exe')
  const idxUserNode = bat.indexOf('%LOCALAPPDATA%\\Need for Kassie\\.node\\node.exe')
  const idxWhere = bat.indexOf('where node')
  assert.ok(idxLocalNode > 0 && idxUserNode > idxLocalNode && idxWhere > idxUserNode, 'bundled .node must precede user .node and PATH lookup')

  for (const snippet of [
    '--offline',
    'KASSIE_OFFLINE',
    'https://nodejs.org/dist/latest-v24.x',
    'https://nodejs.org/dist/',
    'SHASUMS256.txt',
    'Get-FileHash',
    'ZipFile',
    'Expand-Archive',
    'Unblock-File',
    'Invoke-WebRequest',
  ]) {
    assert.ok(bat.includes(snippet), `run.bat must include ${snippet}`)
  }
})

test('install.sh extracts .zip archives and creates macOS ~/Applications shortcut; run.sh rejects tampered Node tarballs and Node < 20', posix, async (t) => {
  const dir = temp(t)
  const home = path.join(dir, 'home')
  const installDir = path.join(dir, 'mac-app')
  mkdirSync(home, { recursive: true })

  // Create a mock mac-arm64.zip archive via python3 zipfile (always available on Linux/macOS CI).
  const stage = path.join(dir, 'stage', 'Need-for-Kassie-v0.10.0-mac-arm64')
  mkdirSync(stage, { recursive: true })
  writeFileSync(path.join(stage, 'launch.mjs'), 'console.log("mac-ok")\n')
  copyFileSync(path.join(rootDir, 'run.sh'), path.join(stage, 'run.sh'))
  const zipPath = path.join(dir, 'mac.zip')
  execFileSync('zip', ['-r', '-q', zipPath, 'Need-for-Kassie-v0.10.0-mac-arm64'], { cwd: path.join(dir, 'stage') })
  const zipBuf = readFileSync(zipPath)
  const zipHash = sha256(zipBuf)

  const server = http.createServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`
    if (req.url === '/releases/latest') {
      res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
      return res.end(JSON.stringify({
        tag_name: 'v0.10.0',
        assets: [
          { name: 'Need-for-Kassie-v0.10.0-mac-arm64.zip', browser_download_url: `${base}/dl/Need-for-Kassie-v0.10.0-mac-arm64.zip` },
          { name: 'SHA256SUMS-ci.txt', browser_download_url: `${base}/dl/SHA256SUMS-ci.txt` },
        ],
      }))
    }
    if (req.url === '/dl/Need-for-Kassie-v0.10.0-mac-arm64.zip') return res.writeHead(200, { Connection: 'close' }).end(zipBuf)
    if (req.url === '/dl/SHA256SUMS-ci.txt') return res.writeHead(200, { Connection: 'close' }).end(`${zipHash}  Need-for-Kassie-v0.10.0-mac-arm64.zip\n`)
    if (req.url === '/bad-node/SHASUMS256.txt') {
      const osMap = { linux: 'linux', darwin: 'darwin' }[process.platform] || 'linux'
      const archMap = { x64: 'x64', arm64: 'arm64' }[process.arch] || 'x64'
      return res.writeHead(200, { Connection: 'close' }).end(`${'a'.repeat(64)}  node-v24.0.0-${osMap}-${archMap}.tar.gz\n`)
    }
    if (req.url.startsWith('/bad-node/node-v24.0.0-')) return res.writeHead(200, { Connection: 'close' }).end(Buffer.from('corrupt-bytes'))
    res.writeHead(404, { Connection: 'close' }).end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => { server.closeAllConnections(); server.close() })

  const base = `http://127.0.0.1:${server.address().port}`
  const r = await runAsync('sh', [path.join(rootDir, 'install.sh'), '--dir', installDir, '--no-launch'], {
    env: {
      ...process.env,
      HOME: home,
      NFK_API_BASE: base,
      NFK_TEST_OS: 'Darwin',
      NFK_TEST_ARCH: 'arm64',
    },
  })
  assert.equal(r.status, 0, r.stderr)
  assert.ok(existsSync(path.join(installDir, 'launch.mjs')))
  const macCmd = path.join(home, 'Applications', 'Need for Kassie.command')
  assert.ok(existsSync(macCmd) && (statSync(macCmd).mode & 0o111) !== 0)
  assert.ok(readFileSync(macCmd, 'utf8').includes(path.join(installDir, 'run.sh')))

  // Verify run.sh rejects a tampered Node tarball and falls back cleanly with nodejs.org guidance.
  const badDir = temp(t)
  copyFileSync(path.join(rootDir, 'run.sh'), path.join(badDir, 'run.sh'))
  const badRun = await runAsync('sh', [path.join(badDir, 'run.sh')], {
    env: {
      ...process.env,
      HOME: badDir,
      XDG_DATA_HOME: badDir,
      NFK_SKIP_SYSTEM_NODE: '1',
      NFK_NODE_DIST_URL: `${base}/bad-node`,
    },
  })
  assert.equal(badRun.status, 1)
  assert.match(badRun.stderr, /checksum verification failed/i)
  assert.match(badRun.stderr, /https:\/\/nodejs\.org\//)
  assert.ok(!existsSync(path.join(badDir, '.node')))

  // Verify run.sh ignores Node < 20 (even inside ./.node/bin) and exits cleanly when --offline.
  const oldNodeDir = path.join(badDir, '.node', 'bin')
  mkdirSync(oldNodeDir, { recursive: true })
  writeFileSync(path.join(oldNodeDir, 'node'), '#!/bin/sh\necho "v18.19.0"\n')
  chmodSync(path.join(oldNodeDir, 'node'), 0o755)
  const oldRun = await runAsync('sh', [path.join(badDir, 'run.sh'), '--offline'], {
    env: {
      PATH: '/usr/bin:/bin',
      HOME: badDir,
      XDG_DATA_HOME: badDir,
      NFK_SKIP_SYSTEM_NODE: '1',
    },
  })
  assert.equal(oldRun.status, 1)
  assert.match(oldRun.stderr, /https:\/\/nodejs\.org\//)
})

test('Need-for-Kassie.desktop and release bundler include all installers and launchers', () => {
  const desktop = readFileSync(path.join(rootDir, 'Need-for-Kassie.desktop'), 'utf8')
  assert.ok(desktop.includes('[Desktop Entry]') && desktop.includes('run.sh') && desktop.includes('--pause'))
  const bundler = readFileSync(path.join(rootDir, 'tools', 'build-release.mjs'), 'utf8')
  for (const f of ['install.sh', 'install.ps1', 'run.sh', 'run.bat', 'Need-for-Kassie.desktop', 'Launch-Linux.sh', 'Launch-macOS.command', 'Launch-Windows.bat', 'Play.sh']) {
    assert.ok(bundler.includes(`'${f}'`), `tools/build-release.mjs must package ${f}`)
  }
})

test('all key documentation files include both exact 1-command install lines', () => {
  const winCmd = 'irm https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.ps1 | iex'
  const unixCmd = 'curl -fsSL https://raw.githubusercontent.com/s-b-repo/need-for-kassie/main/install.sh | sh'
  for (const rel of [
    'README.md',
    'GUIDE.md',
    'NETWORK.md',
    'CHANGELOG.md',
    'tools/build-release.mjs',
    'releases/v0.10.0/RELEASE-NOTES.md',
  ]) {
    const txt = readFileSync(path.join(rootDir, rel), 'utf8')
    assert.ok(txt.includes(winCmd), `${rel} must include exact Windows 1-command install line`)
    assert.ok(txt.includes(unixCmd), `${rel} must include exact Linux/macOS 1-command install line`)
  }
})
