// Security & performance hardening verification suite:
// - Fail-closed SHA-256 verification and --allow-unverified / NFK_ALLOW_UNVERIFIED opt-in
// - Strict HTTPS & URL origin allowlist rejection in install.sh, run.sh, install.ps1, run.bat
// - Zip-slip, tar path-traversal, and symlink escape archive rejection
// - play.mjs security headers, ETag/304 caching, gzip compression, symlink & traversal containment, WS bounds
// - desktop/main.cjs sandbox, navigation, permission, and external URL isolation
// - public/adnetwork.js, public/moderation.js, and net/*.mjs edge-case hardening
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { gunzipSync } from 'node:zlib'
import { execFileSync, spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'
import { WebSocket } from 'ws'
import { safeLocalBase, cleanConfig, loadAnzu, loadVendorNetwork, createMultiAdNetwork } from '../public/adnetwork.js'
import { createModeration } from '../public/moderation.js'
import { createDoh, decodeAnswer } from '../net/doh.mjs'
import { decode as bdecode } from '../net/bencode.mjs'
import { createIdentity } from '../net/identity.mjs'
import { makeRecord, checkRecord } from '../net/records.mjs'
import { clean as cleanState } from '../net/bridge.mjs'

const rootDir = fileURLToPath(new URL('../', import.meta.url))
const posix = { skip: process.platform === 'win32' && 'needs a POSIX shell' }
const sha256 = (buf) => createHash('sha256').update(buf).digest('hex')

const temp = (t) => {
  const d = mkdtempSync(path.join(tmpdir(), 'nfk-sec-'))
  t.after(() => rmSync(d, { recursive: true, force: true }))
  return d
}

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

function makeSafeGameTar(dir, outFile) {
  const stage = path.join(dir, 'stage-ok', 'Need-for-Kassie-v0.10.0-linux-x64')
  mkdirSync(path.join(stage, 'bin'), { recursive: true })
  mkdirSync(path.join(stage, 'lib'), { recursive: true })
  writeFileSync(path.join(stage, 'launch.mjs'), 'console.log("ok")\n')
  copyFileSync(path.join(rootDir, 'run.sh'), path.join(stage, 'run.sh'))
  writeFileSync(path.join(stage, 'lib', 'cli.js'), 'export default 1\n')
  // Valid internal relative symlink staying strictly inside archive root must be allowed.
  symlinkSync('../lib/cli.js', path.join(stage, 'bin', 'cli-link'))
  execFileSync('tar', ['-czf', outFile, '-C', path.join(dir, 'stage-ok'), 'Need-for-Kassie-v0.10.0-linux-x64'])
  return readFileSync(outFile)
}

function makeMaliciousTar(outFile, kind) {
  const py = `
import io, sys, tarfile
out, kind = sys.argv[1], sys.argv[2]
with tarfile.open(out, 'w:gz') as tf:
    ti = tarfile.TarInfo('Need-for-Kassie/launch.mjs')
    data = b'console.log(1)\\n'
    ti.size = len(data)
    tf.addfile(ti, io.BytesIO(data))
    if kind == 'traversal':
        bad = tarfile.TarInfo('Need-for-Kassie/../../pwned.txt')
        bad.size = 3
        tf.addfile(bad, io.BytesIO(b'bad'))
    elif kind == 'absolute':
        bad = tarfile.TarInfo('/tmp/nfk-abs-pwned.txt')
        bad.size = 3
        tf.addfile(bad, io.BytesIO(b'bad'))
    elif kind == 'symlink-escape':
        bad = tarfile.TarInfo('Need-for-Kassie/escape')
        bad.type = tarfile.SYMTYPE
        bad.linkname = '../../etc/passwd'
        tf.addfile(bad)
    elif kind == 'symlink-abs':
        bad = tarfile.TarInfo('Need-for-Kassie/abslink')
        bad.type = tarfile.SYMTYPE
        bad.linkname = '/etc/passwd'
        tf.addfile(bad)
    elif kind == 'symlink-write-through':
        lnk = tarfile.TarInfo('Need-for-Kassie/sub')
        lnk.type = tarfile.SYMTYPE
        lnk.linkname = '.'
        tf.addfile(lnk)
        f = tarfile.TarInfo('Need-for-Kassie/sub/inside.txt')
        f.size = 3
        tf.addfile(f, io.BytesIO(b'bad'))
`
  execFileSync('python3', ['-c', py, outFile, kind])
  return readFileSync(outFile)
}

function makeMaliciousZip(outFile, kind) {
  const py = `
import sys, zipfile
out, kind = sys.argv[1], sys.argv[2]
with zipfile.ZipFile(out, 'w') as zf:
    zf.writestr('Need-for-Kassie/launch.mjs', 'console.log(1)\\n')
    if kind == 'traversal':
        zf.writestr('Need-for-Kassie/../../zipslip.txt', 'bad')
    elif kind == 'drive':
        zf.writestr('C:/Windows/evil.txt', 'bad')
    elif kind == 'symlink-escape':
        zi = zipfile.ZipInfo('Need-for-Kassie/escape')
        zi.create_system = 3
        zi.external_attr = (0o120777 << 16)
        zf.writestr(zi, '../../etc/passwd')
`
  execFileSync('python3', ['-c', py, outFile, kind])
  return readFileSync(outFile)
}

test('install.sh enforces fail-closed SHA-256 verification and explicit --allow-unverified opt-in', posix, async (t) => {
  const dir = temp(t)
  const home = path.join(dir, 'home')
  const installDir = path.join(dir, 'inst')
  mkdirSync(home, { recursive: true })
  const gameTar = makeSafeGameTar(dir, path.join(dir, 'game.tar.gz'))
  const gameHash = sha256(gameTar)

  let mode = 'no-sums'
  const server = http.createServer((req, res) => {
    const base = `http://127.0.0.1:${server.address().port}`
    if (req.url === '/releases/latest') {
      const assets = [
        { name: 'Need-for-Kassie-v0.10.0-linux-x64.tar.gz', browser_download_url: `${base}/dl/Need-for-Kassie-v0.10.0-linux-x64.tar.gz` },
      ]
      if (mode !== 'no-sums') {
        assets.push({ name: 'SHA256SUMS-ci.txt', browser_download_url: `${base}/dl/SHA256SUMS-ci.txt` })
      }
      res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
      return res.end(JSON.stringify({ tag_name: 'v0.10.0', assets }))
    }
    if (req.url === '/dl/Need-for-Kassie-v0.10.0-linux-x64.tar.gz') return res.writeHead(200, { Connection: 'close' }).end(gameTar)
    if (req.url === '/dl/SHA256SUMS-ci.txt') {
      if (mode === 'missing-entry') return res.writeHead(200, { Connection: 'close' }).end(`${'a'.repeat(64)}  some-other-file.zip\n`)
      if (mode === 'mismatch') return res.writeHead(200, { Connection: 'close' }).end(`${'f'.repeat(64)}  Need-for-Kassie-v0.10.0-linux-x64.tar.gz\n`)
      return res.writeHead(200, { Connection: 'close' }).end(`${gameHash}  Need-for-Kassie-v0.10.0-linux-x64.tar.gz\n`)
    }
    res.writeHead(404, { Connection: 'close' }).end()
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => { server.closeAllConnections(); server.close() })

  const inst = path.join(rootDir, 'install.sh')
  const env = {
    ...process.env,
    HOME: home,
    XDG_DATA_HOME: path.join(dir, 'xdg'),
    NFK_API_BASE: `http://127.0.0.1:${server.address().port}`,
    NFK_TEST_OS: 'Linux',
    NFK_TEST_ARCH: 'x86_64',
  }

  // 1. Missing SHA256SUMS*.txt fails closed.
  mode = 'no-sums'
  const rNoSums = await runAsync('sh', [inst, '--dir', installDir, '--no-launch'], { env })
  assert.notEqual(rNoSums.status, 0)
  assert.match(rNoSums.stderr, /SHA-256 verification failed|Refusing unverified/)
  assert.ok(!existsSync(path.join(installDir, 'launch.mjs')))

  // 2. SHA256SUMS*.txt present but missing entry for the selected asset fails closed.
  mode = 'missing-entry'
  const rMissing = await runAsync('sh', [inst, '--dir', installDir, '--no-launch'], { env })
  assert.notEqual(rMissing.status, 0)
  assert.match(rMissing.stderr, /SHA-256 verification failed|Refusing unverified/)

  // 3. Checksum mismatch ALWAYS fails, even with --allow-unverified.
  mode = 'mismatch'
  const rMismatch = await runAsync('sh', [inst, '--dir', installDir, '--no-launch', '--allow-unverified'], { env })
  assert.notEqual(rMismatch.status, 0)
  assert.match(rMismatch.stderr, /SHA-256 checksum mismatch/)
  assert.ok(!existsSync(path.join(installDir, 'launch.mjs')))

  // 4. Missing checksum succeeds ONLY when --allow-unverified is explicitly passed.
  mode = 'no-sums'
  const rOptIn = await runAsync('sh', [inst, '--dir', installDir, '--no-launch', '--allow-unverified'], { env })
  assert.equal(rOptIn.status, 0, rOptIn.stderr)
  assert.match(rOptIn.stderr, /Warning: No SHA-256 checksum/)
  assert.ok(existsSync(path.join(installDir, 'launch.mjs')))

  // 5. Valid checksum + valid internal relative symlink installs cleanly.
  mode = 'valid'
  const installDir2 = path.join(dir, 'inst2')
  const rValid = await runAsync('sh', [inst, '--dir', installDir2, '--no-launch'], { env })
  assert.equal(rValid.status, 0, rValid.stderr)
  assert.ok(existsSync(path.join(installDir2, 'launch.mjs')))
  assert.ok(existsSync(path.join(installDir2, 'bin', 'cli-link')))
})

test('install.sh and run.sh reject non-HTTPS and non-allowlisted download URLs', posix, async (t) => {
  const dir = temp(t)
  const inst = path.join(rootDir, 'install.sh')
  const runSrc = path.join(rootDir, 'run.sh')

  // Direct API override to non-HTTPS or off-origin HTTPS must fail immediately before network.
  for (const badApi of [
    'http://api.github.com/repos/s-b-repo/need-for-kassie',
    'https://evil.example/repos/s-b-repo/need-for-kassie',
    'https://api.github.com/repos/attacker/other-repo',
    'file:///etc/passwd',
    'https://api.github.com/repos/s-b-repo/need-for-kassie/../../../evil',
  ]) {
    const r = await runAsync('sh', [inst, '--dry-run'], { env: { ...process.env, NFK_API_BASE: badApi } })
    assert.notEqual(r.status, 0, `expected ${badApi} rejected`)
    assert.match(r.stderr, /Refusing disallowed or non-HTTPS URL/)
  }

  // Malicious release.json pointing browser_download_url off-origin must be rejected even in --dry-run.
  for (const evilAssetUrl of [
    'https://evil.example/Need-for-Kassie-v0.10.0-linux-x64.tar.gz',
    'http://github.com/s-b-repo/need-for-kassie/releases/download/v0.10.0/Need-for-Kassie-v0.10.0-linux-x64.tar.gz',
    'https://github.com/attacker/fork/releases/download/v0.10.0/Need-for-Kassie-v0.10.0-linux-x64.tar.gz',
  ]) {
    const srv = http.createServer((req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
      res.end(JSON.stringify({
        tag_name: 'v0.10.0',
        assets: [{ name: 'Need-for-Kassie-v0.10.0-linux-x64.tar.gz', browser_download_url: evilAssetUrl }],
      }))
    })
    await new Promise((r) => srv.listen(0, '127.0.0.1', r))
    const r = await runAsync('sh', [inst, '--dry-run'], {
      env: { ...process.env, NFK_API_BASE: `http://127.0.0.1:${srv.address().port}`, NFK_TEST_OS: 'Linux', NFK_TEST_ARCH: 'x86_64' },
    })
    srv.closeAllConnections()
    srv.close()
    assert.notEqual(r.status, 0, `expected off-origin asset URL ${evilAssetUrl} rejected`)
    assert.match(r.stderr, /Refusing disallowed or non-HTTPS/)
  }

  // run.sh refuses non-HTTPS or non-nodejs.org NFK_NODE_DIST_URL.
  const runDir = path.join(dir, 'run')
  mkdirSync(runDir, { recursive: true })
  copyFileSync(runSrc, path.join(runDir, 'run.sh'))
  for (const badNodeUrl of ['http://nodejs.org/dist/latest-v24.x', 'https://evil.example/dist/latest-v24.x']) {
    const r = await runAsync('sh', [path.join(runDir, 'run.sh')], {
      env: {
        PATH: '/usr/bin:/bin',
        HOME: runDir,
        XDG_DATA_HOME: runDir,
        NFK_SKIP_SYSTEM_NODE: '1',
        NFK_NODE_DIST_URL: badNodeUrl,
      },
    })
    assert.equal(r.status, 1)
    assert.match(r.stderr, /Refusing disallowed or non-HTTPS Node\.js URL/)
  }

  // Verify hardened transport and temp-dir flags in install.sh & run.sh.
  for (const f of ['install.sh', 'run.sh']) {
    const src = readFileSync(path.join(rootDir, f), 'utf8')
    assert.ok(src.includes('--proto =https'), `${f} must enforce --proto =https`)
    assert.ok(src.includes('--tlsv1.2'), `${f} must enforce --tlsv1.2`)
    assert.ok(src.includes('--retry 3'), `${f} must enforce --retry 3`)
    assert.ok(src.includes('--connect-timeout 15'), `${f} must enforce --connect-timeout 15`)
    assert.ok(src.includes('umask 077'), `${f} must use umask 077`)
  }
})

test('install.sh rejects tar path traversal, absolute paths, symlink escapes, and zip-slip archives before extraction', posix, async (t) => {
  const dir = temp(t)
  const home = path.join(dir, 'home')
  mkdirSync(home, { recursive: true })
  const inst = path.join(rootDir, 'install.sh')

  const tarCases = ['traversal', 'absolute', 'symlink-escape', 'symlink-abs', 'symlink-write-through']
  for (const kind of tarCases) {
    const arc = makeMaliciousTar(path.join(dir, `bad-${kind}.tar.gz`), kind)
    const hash = sha256(arc)
    const srv = http.createServer((req, res) => {
      const base = `http://127.0.0.1:${srv.address().port}`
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
      if (req.url.endsWith('.tar.gz')) return res.writeHead(200, { Connection: 'close' }).end(arc)
      if (req.url.endsWith('SHA256SUMS-ci.txt')) return res.writeHead(200, { Connection: 'close' }).end(`${hash}  Need-for-Kassie-v0.10.0-linux-x64.tar.gz\n`)
      res.writeHead(404, { Connection: 'close' }).end()
    })
    await new Promise((r) => srv.listen(0, '127.0.0.1', r))
    const targetDir = path.join(dir, `target-tar-${kind}`)
    const r = await runAsync('sh', [inst, '--dir', targetDir, '--no-launch'], {
      env: { ...process.env, HOME: home, NFK_API_BASE: `http://127.0.0.1:${srv.address().port}`, NFK_TEST_OS: 'Linux', NFK_TEST_ARCH: 'x86_64' },
    })
    srv.closeAllConnections()
    srv.close()
    assert.notEqual(r.status, 0, `expected malicious tar (${kind}) rejected`)
    assert.match(r.stderr, /Refusing unsafe archive/)
    assert.ok(!existsSync(path.join(targetDir, 'launch.mjs')), `${kind} must not extract anything`)
  }

  const zipCases = ['traversal', 'drive', 'symlink-escape']
  for (const kind of zipCases) {
    const arc = makeMaliciousZip(path.join(dir, `bad-${kind}.zip`), kind)
    const hash = sha256(arc)
    const srv = http.createServer((req, res) => {
      const base = `http://127.0.0.1:${srv.address().port}`
      if (req.url === '/releases/latest') {
        res.writeHead(200, { 'Content-Type': 'application/json', Connection: 'close' })
        return res.end(JSON.stringify({
          tag_name: 'v0.10.0',
          assets: [
            { name: 'Need-for-Kassie-v0.10.0-portable-all-os.zip', browser_download_url: `${base}/dl/Need-for-Kassie-v0.10.0-portable-all-os.zip` },
            { name: 'SHA256SUMS-ci.txt', browser_download_url: `${base}/dl/SHA256SUMS-ci.txt` },
          ],
        }))
      }
      if (req.url.endsWith('.zip')) return res.writeHead(200, { Connection: 'close' }).end(arc)
      if (req.url.endsWith('SHA256SUMS-ci.txt')) return res.writeHead(200, { Connection: 'close' }).end(`${hash}  Need-for-Kassie-v0.10.0-portable-all-os.zip\n`)
      res.writeHead(404, { Connection: 'close' }).end()
    })
    await new Promise((r) => srv.listen(0, '127.0.0.1', r))
    const targetDir = path.join(dir, `target-zip-${kind}`)
    const r = await runAsync('sh', [inst, '--dir', targetDir, '--portable', '--no-launch'], {
      env: { ...process.env, HOME: home, NFK_API_BASE: `http://127.0.0.1:${srv.address().port}`, NFK_TEST_OS: 'Linux', NFK_TEST_ARCH: 'x86_64' },
    })
    srv.closeAllConnections()
    srv.close()
    assert.notEqual(r.status, 0, `expected malicious zip (${kind}) rejected`)
    assert.match(r.stderr, /Refusing unsafe archive/)
    assert.ok(!existsSync(path.join(targetDir, 'launch.mjs')), `${kind} must not extract anything`)
  }
})

test('play.mjs serves strict security headers, weak ETag/304, gzip, symlink/traversal blocks, and WS hardening', { timeout: 20000 }, async (t) => {
  const launcher = spawn(process.execPath, ['play.mjs', '--no-open', '--offline'], {
    cwd: rootDir,
    stdio: ['ignore', 'pipe', 'inherit'],
  })
  t.after(() => launcher.kill())
  const lines = createInterface({ input: launcher.stdout })[Symbol.asyncIterator]()
  await lines.next()
  const fullUrl = new URL((await lines.next()).value)
  const { host, origin } = fullUrl
  const ticket = fullUrl.hash.slice(1)
  const at = (p) => `http://${host}${p}`

  // 1. Security headers + ETag + Cache-Control + gzip on HTML and JS.
  const page = await fetch(at('/'))
  assert.equal(page.status, 200)
  assert.equal(page.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(page.headers.get('x-frame-options'), 'DENY')
  assert.equal(page.headers.get('referrer-policy'), 'no-referrer')
  assert.equal(page.headers.get('cross-origin-opener-policy'), 'same-origin')
  assert.equal(page.headers.get('cross-origin-resource-policy'), 'same-origin')
  assert.match(page.headers.get('permissions-policy') ?? '', /camera=\(\)/)
  assert.match(page.headers.get('content-security-policy') ?? '', /frame-ancestors 'none'/)
  assert.equal(page.headers.get('cache-control'), 'private, no-cache')
  const etag = page.headers.get('etag')
  assert.match(etag ?? '', /^W\/"[0-9a-f]+-[0-9a-f]+"$/)
  await page.arrayBuffer()

  // 2. If-None-Match returns instant 304 Not Modified with empty body & security headers.
  const cached = await fetch(at('/'), { headers: { 'If-None-Match': etag } })
  assert.equal(cached.status, 304)
  assert.equal(cached.headers.get('etag'), etag)
  assert.equal(cached.headers.get('x-frame-options'), 'DENY')
  assert.equal((await cached.arrayBuffer()).byteLength, 0)

  // 3. Raw HTTP check for gzip compression on JS file.
  const gzipRes = await new Promise((resolve, reject) => {
    http.get({ host: '127.0.0.1', port: Number(fullUrl.port), path: '/moderation.js', headers: { 'Accept-Encoding': 'gzip' } }, (res) => {
      const chunks = []
      res.on('data', (c) => chunks.push(c))
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks) }))
    }).on('error', reject)
  })
  assert.equal(gzipRes.status, 200)
  assert.equal(gzipRes.headers['content-encoding'], 'gzip')
  assert.ok(gunzipSync(gzipRes.body).toString('utf8').includes('createModeration'))

  // 4. Path traversal attempts (raw, encoded, backslash) all fail with 404 + security headers.
  for (const badPath of ['/../package.json', '/%2e%2e/package.json', '/map/../../package.json', '/assets/%2e%2e/%2e%2e/package.json', '/..\\package.json']) {
    const r = await new Promise((resolve, reject) => {
      http.get({ host: '127.0.0.1', port: Number(fullUrl.port), path: badPath }, (res) => {
        res.resume()
        res.on('end', () => resolve({ status: res.statusCode, headers: res.headers }))
      }).on('error', reject)
    })
    assert.equal(r.status, 404, `expected 404 for ${badPath}`)
    assert.equal(r.headers['x-content-type-options'], 'nosniff')
    assert.equal(r.headers['x-frame-options'], 'DENY')
  }

  // 5. Symlink inside public/ pointing outside public/ is blocked (404).
  const linkName = '_sec_test_escape.json'
  const linkPath = path.join(rootDir, 'public', linkName)
  symlinkSync(path.join(rootDir, 'package.json'), linkPath)
  t.after(() => rmSync(linkPath, { force: true }))
  const symRes = await fetch(at('/' + linkName))
  assert.equal(symRes.status, 404, 'symlink escaping public/ must be blocked')

  // 6. WebSocket hardening: reject bad Origin and bad ticket; accept valid Origin+ticket; reject __proto__ payload.
  const expectWsReject = (url, headers) => new Promise((resolve, reject) => {
    const w = new WebSocket(url, { headers })
    w.once('open', () => { w.terminate(); reject(new Error('unexpected WS open')) })
    w.once('error', () => resolve(true))
    w.once('unexpected-response', () => resolve(true))
  })
  await expectWsReject(`ws://${host}/${ticket}`, { Origin: 'http://evil.example' })
  await expectWsReject(`ws://${host}/wrongticket`, { Origin: origin })

  const wsGood = new WebSocket(`ws://${host}/${ticket}`, { headers: { Origin: origin } })
  const firstMsg = await new Promise((resolve, reject) => {
    wsGood.once('message', (d) => resolve(JSON.parse(d.toString())))
    wsGood.once('error', reject)
  })
  assert.equal(firstMsg.type, 'addresses')
  const closedOnProto = new Promise((resolve) => wsGood.once('close', () => resolve(true)))
  wsGood.send('{"type":"stop","__proto__":{"polluted":true}}')
  assert.equal(await closedOnProto, true, 'WS must terminate on prototype-pollution keys')
})

test('desktop/main.cjs enforces strict Electron sandbox, navigation, redirect, webview, and permission isolation', () => {
  const src = readFileSync(path.join(rootDir, 'desktop', 'main.cjs'), 'utf8')
  for (const snippet of [
    'contextIsolation: true',
    'nodeIntegration: false',
    'sandbox: true',
    'webSecurity: true',
    'allowRunningInsecureContent: false',
    'webviewTag: false',
    'navigateOnDragDrop: false',
    'safeDialogs: true',
    "on('will-navigate'",
    "on('will-redirect'",
    "on('will-attach-webview'",
    'setWindowOpenHandler',
    "action: 'deny'",
    'setPermissionRequestHandler',
    'setPermissionCheckHandler',
    'setDevicePermissionHandler',
    'isAllowedOrigin',
    'isSafeExternalUrl',
  ]) {
    assert.ok(src.includes(snippet), `desktop/main.cjs must include ${snippet}`)
  }
})

test('adnetwork.js, moderation.js, and net/*.mjs block unsafe URL schemes, malformed DoH, and prototype pollution', async () => {
  // adnetwork.js: reject javascript:/data:/external/traversal base paths and prototype pollution.
  for (const badBase of ['javascript:alert(1)//', 'data:text/javascript,1', 'https://evil.example/v/', '//evil.example/', '/vendor/../secret/', 'vendor/']) {
    assert.equal(safeLocalBase(badBase), null, `expected ${badBase} rejected`)
  }
  assert.equal(safeLocalBase('/vendor/anzu/'), '/vendor/anzu/')
  const storeOn = { getItem: () => 'on' }
  assert.equal(await loadAnzu({ base: 'javascript:alert(1)//', storage: storeOn, doc: {} }), null)
  assert.equal(await loadVendorNetwork('evil', { storage: storeOn, doc: {} }), null)
  assert.equal(await loadVendorNetwork('gadsme', { base: 'https://evil.example/', storage: storeOn, doc: {} }), null)
  assert.equal(cleanConfig(JSON.parse('{"appKey":"abc123-XYZ","__proto__":{"pwn":1}}')), null)
  const multi = createMultiAdNetwork([
    { creatives: [{ id: 'ok-1', places: ['billboard'], wide: true }], draw: () => true, stats: () => JSON.parse('{"__proto__":{"x":1},"ok-1":{"v":1}}') },
    { creatives: [{ id: '__proto__', places: ['billboard'], wide: true }], draw: () => true, stats: () => ({}) },
  ])
  assert.deepEqual(multi.creatives.map((c) => c.id), ['ok-1'])
  assert.equal(Object.prototype.hasOwnProperty.call(multi.stats(), '__proto__'), false)

  // moderation.js: neutralize javascript:/data:/vbscript: schemes and bidi overrides, reject array proto keys.
  const mod = createModeration(null)
  const rep = mod.report('peer-sec', 'javascript:alert(1)', 'see data:text/html,<script> \u202eevil')
  assert.equal(rep.ok, true)
  assert.ok(!/javascript:/i.test(rep.report.reason))
  assert.ok(!/data:/i.test(rep.report.note))
  assert.ok(!rep.report.note.includes('\u202e'))

  // net/doh.mjs: enforce HTTPS resolver URL, reject malformed TXT truncation, reject non-IPv4 A answers.
  await assert.rejects(
    createDoh({ resolvers: [{ name: 'bad', url: 'http://dns.google/resolve' }], quorum: 1, fetch: async () => ({ ok: true, text: async () => '{}' }) }).resolve('example.org'),
    /only 0 of 1/,
  )
  // Truncated TXT record (claims 50 bytes, rd has 3 bytes).
  const badTxtPkt = Buffer.from([
    0, 0, 0x81, 0x80, 0, 0, 0, 1, 0, 0, 0, 0,
    0, 0, 16, 0, 1, 0, 0, 0, 60, 0, 3, 50, 0x41, 0x42,
  ])
  assert.throws(() => decodeAnswer(badTxtPkt), /truncated/)
  // Invalid IPv4 A record filtered out before quorum.
  const badIpFetch = async () => ({
    ok: true,
    text: async () => JSON.stringify({ Status: 0, AD: false, Answer: [{ type: 1, TTL: 60, data: 'javascript:alert(1)' }] }),
  })
  const badIpRes = await createDoh({ fetch: badIpFetch, resolvers: [{ name: 'a', url: 'https://a.test/r' }, { name: 'b', url: 'https://b.test/r' }] }).resolve('example.org')
  assert.deepEqual(badIpRes.addresses, [])

  // net/bencode.mjs, net/records.mjs, net/bridge.mjs prototype-key & empty-input guards.
  assert.throws(() => bdecode(Buffer.alloc(0)), /empty/)
  assert.throws(() => bdecode('not-a-buffer'), /empty/)
  const id = createIdentity({ difficulty: 8 })
  const rec = makeRecord(id, { addrs: ['45.33.32.156:4000'], compat: 'test:1' })
  const poisonedRec = JSON.parse(JSON.stringify(rec).replace('"s":', '"__proto__":{"p":1},"s":'))
  assert.equal(checkRecord(poisonedRec, { compat: 'test:1', difficulty: 8 }), null)
  assert.equal(cleanState(JSON.parse('{"x":0,"y":0,"z":0,"h":0,"vx":0,"vz":0,"__proto__":{"p":1}}'), 1, 1000), null)
})
