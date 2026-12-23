// Starting the game on Linux, macOS and Windows (run.sh, run.bat, launch.mjs, open.mjs, tools/get-map.mjs).
// No real browser is opened and nothing is fetched from the internet.
import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import path from 'node:path'
import { createHash } from 'node:crypto'
import { execFileSync, spawn } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync, chmodSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { browserCommand, dataDir, engines, openWindow } from '../open.mjs'
import { electronPath } from '../launch.mjs'
import { getMap } from '../tools/get-map.mjs'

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
  const code = await new Promise((r) => second.on('exit', r))
  assert.equal(code, 0)
  await until(() => seen().length === 2)
  assert.equal(seen()[1], seen()[0])
  assert.ok((await fetch(seen()[0])).ok, 'the first game is still up')
  const gone = new Promise((r) => first.on('exit', r))
  first.kill()
  await gone
  assert.ok(!existsSync(path.join(dataDir(process.platform, env, dir), 'running.json')))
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
  assert.ok(!existsSync(path.join(dir, 'tiles.pack')) && !existsSync(path.join(dir, 'tiles.pack.part')))
  body = good
  await get()
  assert.ok(readFileSync(path.join(dir, 'tiles.pack')).equals(good))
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
