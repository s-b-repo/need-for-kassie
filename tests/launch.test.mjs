// Starting the game on Linux, macOS and Windows (run.sh, run.bat, launch.mjs, open.mjs, tools/get-map.mjs).
// No real browser is opened and nothing is fetched from the internet.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { browserCommand, dataDir, engines, openWindow, running } from '../open.mjs'
import { electronPath } from '../launch.mjs'
import { createMapSetup, getMap, mapWhole } from '../tools/get-map.mjs'
import { createMapSetup as createPageMap } from '../public/mapsetup.js'

const root = new URL('../', import.meta.url)
const posix = { skip: process.platform === 'win32' && 'needs a POSIX shell' }
const temp = (t) => { const d = mkdtempSync(path.join(tmpdir(), 'kassie run ')); t.after(() => rmSync(d, { recursive: true, force: true })); return d }
const until = async (f, ms = 8000) => { const end = Date.now() + ms; while (!f()) { if (Date.now() > end) throw Error('timed out'); await new Promise((r) => setTimeout(r, 30)) } }

test('each system gets its own save folder, browsers and way to open a link', () => {
  assert.equal(dataDir('linux', {}, '/home/k'), '/home/k/.local/share/need-for-kassie')
  assert.equal(dataDir('darwin', {}, '/Users/k'), '/Users/k/Library/Application Support/need-for-kassie')
  assert.equal(dataDir('win32', { LOCALAPPDATA: 'C:\\L' }, 'C:\\k'), 'C:\\L\\need-for-kassie')
  assert.ok(engines('win32', { ProgramFiles: 'C:\\P', 'ProgramFiles(x86)': 'C:\\P86' }).includes('C:\\P86\\Microsoft\\Edge\\Application\\msedge.exe'))
  assert.ok(engines('darwin', {}, '/Users/k').includes('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'))
  assert.deepEqual(['win32', 'darwin', 'linux'].map((p) => browserCommand('u', p)[0]), ['rundll32', 'open', 'xdg-open'])
  assert.match(electronPath('/g', 'win32'), /electron\.exe$/)
  assert.match(electronPath('/g', 'darwin'), /Electron\.app/)
})

test('a missing or crashing browser hands over to the next, and closing the window ends the game', posix, async (t) => {
  const dir = temp(t), log = path.join(dir, 'log')
  const fake = (name, code) => { const f = path.join(dir, name); writeFileSync(f, `#!/bin/sh\necho "${name} $*" >> "${log}"\nexit ${code}\n`); chmodSync(f, 0o755); return f }
  let closed = false
  openWindow('http://127.0.0.1:1/#a', { closed: () => (closed = true), flags: ['--fullscreen'], dir, quick: 0, list: [path.join(dir, 'missing'), 'kassie-no-such-browser', fake('crash', 3), fake('good', 0), fake('never', 0)] })
  await until(() => closed)
  const lines = readFileSync(log, 'utf8').trim().split('\n')
  assert.deepEqual(lines.map((l) => l.split(' ')[0]), ['crash', 'good'])
  assert.ok(lines[1].includes('--app=http://127.0.0.1:1/#a') && lines[1].includes('--start-fullscreen'))
})

test('starting the game twice opens the one that is running', posix, async (t) => {
  const dir = temp(t), log = path.join(dir, 'log'), opener = path.join(dir, 'xdg-open')
  writeFileSync(opener, `#!/bin/sh\necho "$1" >> "${log}"\n`); chmodSync(opener, 0o755)
  for (const n of ['open']) { writeFileSync(path.join(dir, n), readFileSync(opener)); chmodSync(path.join(dir, n), 0o755) }
  const env = { ...process.env, PATH: dir + ':' + path.dirname(process.execPath) + ':/usr/bin:/bin', XDG_DATA_HOME: dir, HOME: dir }
  const start = () => { const c = spawn('sh', ['run.sh', '--browser', '--offline'], { cwd: root, env, stdio: 'ignore' }); t.after(() => c.kill()); return c }
  const seen = () => (existsSync(log) ? readFileSync(log, 'utf8').trim().split('\n') : [])
  const first = start()
  await until(() => seen().length === 1)
  const second = start()
  let code = null
  second.on('exit', (c) => (code = c))
  await until(() => code !== null, 30000) // it opens the first and leaves; staying would mean a second game
  assert.equal(code, 0)
  await until(() => seen().length === 2)
  assert.equal(seen()[1], seen()[0])
  assert.ok((await fetch(seen()[0])).ok, 'the first game is still up')
  const gone = new Promise((r) => first.on('exit', r))
  first.kill()
  await gone
  assert.ok(!existsSync(path.join(dataDir(process.platform, env, dir), 'running.json')))
})

test('a running game that is slow to answer is still found, and a closed one is not waited for', async (t) => {
  const dir = temp(t)
  const server = http.createServer((q, r) => setTimeout(() => r.end('{"version":"1"}'), 2500))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  const url = 'http://127.0.0.1:' + server.address().port + '/#abc123'
  writeFileSync(path.join(dir, 'running.json'), JSON.stringify({ url, pid: process.pid, root: fileURLToPath(root) }))
  assert.equal(await running(dir), url)
  server.closeAllConnections()
  await new Promise((r) => server.close(r))
  const began = Date.now()
  assert.equal(await running(dir), null)
  assert.ok(Date.now() - began < 5000)
})

test('the map download is checked, and a bad one leaves nothing behind', async (t) => {
  const dir = temp(t), good = Buffer.alloc(300000, 'kassie')
  let body = Buffer.from('wrong')
  const server = http.createServer((q, r) => (q.url === '/map-s1/tiles.pack' ? r.end(body) : r.writeHead(404).end()))
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  writeFileSync(path.join(dir, 'index.json'), '{"stamp":"s1"}')
  writeFileSync(path.join(dir, 'tiles.pack.sha256'), createHash('sha256').update(good).digest('hex') + '  tiles.pack\n')
  const get = () => getMap({ dir, base: 'http://127.0.0.1:' + server.address().port, say() {} })
  await assert.rejects(get(), /does not match/)
  assert.ok(!readdirSync(dir).some((f) => f.startsWith('tiles.pack') && !f.endsWith('sha256')))
  body = good
  await get()
  assert.ok(readFileSync(path.join(dir, 'tiles.pack')).equals(good))
})

test('a dropped map download goes on where it stopped, and gives up with a reason', async (t) => {
  const dir = temp(t), good = Buffer.from(Array.from({ length: 300000 }, (_, i) => (i * 7) & 255)), asked = []
  let mode = 'cut'
  const server = http.createServer((q, r) => {
    asked.push(q.headers.range ?? null)
    if (mode === 'down') return r.writeHead(503).end()
    if (mode === 'gone') return r.writeHead(404).end()
    const from = Number(q.headers.range?.match(/\d+/)?.[0] ?? 0), rest = good.subarray(from)
    r.writeHead(from ? 206 : 200, { 'Content-Length': rest.length, ...(from ? { 'Content-Range': `bytes ${from}-${good.length - 1}/${good.length}` } : {}) })
    if (from) r.end(rest)
    else r.write(rest.subarray(0, 100000), () => setTimeout(() => r.destroy(), 50))
  })
  await new Promise((r) => server.listen(0, '127.0.0.1', r))
  t.after(() => server.close())
  writeFileSync(path.join(dir, 'index.json'), '{"stamp":"s1"}')
  writeFileSync(path.join(dir, 'tiles.idx.json'), '{"0_0":[0,100000],"0_1":[100000,200000]}')
  writeFileSync(path.join(dir, 'tiles.pack.sha256'), createHash('sha256').update(good).digest('hex') + '  tiles.pack\n')
  const seen = [], get = () => getMap({ dir, base: 'http://127.0.0.1:' + server.address().port, say() {}, wait: async () => {}, onProgress: (f) => seen.push(f) })
  mode = 'down'
  await assert.rejects(get(), /503/)
  assert.equal(asked.length, 5, 'a busy server is asked again')
  mode = 'gone'
  await assert.rejects(get(), /404/)
  assert.equal(asked.length, 6, 'a missing map is not')
  mode = 'cut'
  assert.equal(await mapWhole(dir), false)
  await get()
  assert.match(asked.at(-1), /^bytes=[1-9]\d*-$/)
  assert.ok(readFileSync(path.join(dir, 'tiles.pack')).equals(good))
  assert.ok(seen.every((f, i) => !i || f >= seen[i - 1]) && seen.at(-1) === 1)
  assert.equal(await mapWhole(dir), true)
  writeFileSync(path.join(dir, 'tiles.pack'), good.subarray(0, 5000))
  assert.equal(await mapWhole(dir), false, 'half a map is built again')
})

test('the game says how the map is coming along, and a failure can be tried again', async () => {
  let fail = true, runs = 0
  const make = (more) => createMapSetup({ dir: '/none', whole: async () => false, say() {}, get: async ({ onProgress }) => { runs++; onProgress(0.5); await null; if (fail) throw Error('No line.') }, ...more })
  const off = make({ online: false })
  await off.start()
  assert.equal(off.status.state, 'offline')
  assert.equal(runs, 0, 'nothing is fetched with --offline')
  const m = make()
  await Promise.all([m.start(), m.start()])
  assert.equal(runs, 1, 'one download at a time')
  assert.deepEqual([m.status.state, m.status.error], ['failed', 'No line.'])
  // The page: a drive after a failure starts the work again and waits for it.
  const told = [], page = createPageMap({ wait: () => new Promise((r) => setImmediate(r)), ask: async (again) => { if (again) m.start(); await null; return { ...m.status } } })
  await assert.rejects(page.ready((s) => told.push(s)), (e) => e.map && e.message === 'No line.')
  fail = false
  await page.ready((s) => told.push(s))
  assert.equal(m.status.state, 'ready')
  assert.ok(told.length > 0)
  const had = make({ whole: async () => true })
  await had.start()
  assert.equal(had.status.state, 'ready')
})

test('run.sh works from any folder and finds Node without a terminal PATH', posix, (t) => {
  const home = temp(t)
  execFileSync('mkdir', ['-p', path.join(home, '.local/bin')])
  execFileSync('ln', ['-s', process.execPath, path.join(home, '.local/bin/node')])
  const run = new URL('run.sh', root).pathname
  const out = execFileSync('/bin/sh', [decodeURIComponent(run), '--help'], { cwd: '/', env: { HOME: home, PATH: '/usr/bin:/bin' }, encoding: 'utf8' })
  assert.match(out, /--browser/)
})

test('run.bat has Windows line ends', () => {
  for (const f of ['run.bat', 'Launch-Windows.bat']) assert.ok(!/[^\r]\n/.test(readFileSync(new URL(f, root), 'utf8')), f)
})
