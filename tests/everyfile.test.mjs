// Checks that hold for the whole of the code, including world.js and game.js, which no Node test can run.
import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const env = { ...process.env, NODE_V8_COVERAGE: '' } // reading a file to check it is not testing it
const at = (p) => new URL('../' + p, import.meta.url)
const names = readdirSync(at('public')).filter((f) => f.endsWith('.js'))
const code = Object.fromEntries(names.map((f) => [f, readFileSync(at('public/' + f), 'utf8')]))
const ours = Object.entries(code).filter(([f]) => !/^(vendor|three)/.test(f))
const world = code['world.js'], html = readFileSync(at('public/index.html'), 'utf8')

test('every module parses, and every import and imported name exists', () => {
  const r = spawnSync(process.execPath, ['--no-warnings', '--experimental-vm-modules', fileURLToPath(at('tests/link.mjs'))], { encoding: 'utf8', env })
  assert.equal(r.status, 0, r.stdout + r.stderr)
  assert.match(r.stdout, new RegExp(names.length + ' files'))
})

test('the link check itself notices a missing file, a missing name and a syntax error', () => {
  const r = spawnSync(process.execPath, ['--no-warnings', '--experimental-vm-modules', fileURLToPath(at('tests/link.mjs')), fileURLToPath(at('tests/broken'))], { encoding: 'utf8', env })
  assert.equal(r.status, 1)
  for (const f of ['file.js', 'name.js', 'syntax.js', 'later.js']) assert.ok(r.stdout.includes(f + ':'), f + ' in ' + r.stdout)
  assert.ok(!r.stdout.includes('good.js:'))
})

test('world.js: every element it looks up is in its page, once', () => {
  const made = [...world.matchAll(/id="(rw-[\w-]+)"/g)].map((m) => m[1])
  assert.deepEqual(made.filter((id, i) => made.indexOf(id) !== i), [], 'one element for each id')
  const asked = new Set([...world.matchAll(/(?<![\w.])\$\('([\w-]+)'\)/g)].map((m) => 'rw-' + m[1]))
  assert.ok(asked.size > 30)
  assert.deepEqual([...asked].filter((id) => !made.includes(id) && !world.includes("id = '" + id + "'")), [])
})

test('index.html: ids are unique and its own files are there', () => {
  const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1])
  assert.deepEqual(ids.filter((id, i) => ids.indexOf(id) !== i), [])
  for (const [, url] of html.matchAll(/(?:src|href)="\/?([\w./-]+\.(?:js|css|png|svg|webp|woff2|ico|json|webmanifest))[^"]*"/g)) assert.ok(existsSync(at('public/' + url)), url)
})

test('files named in the code are there', () => {
  const asked = new Set(ours.flatMap(([, s]) => [...s.matchAll(/['"`(](?:\.?\/)?(assets\/[\w./-]+\.(?:bin|json|ogg|webp|png|svg|jpg|woff2))(?=['"`)?])/g)].map((m) => m[1])))
  assert.ok(asked.size > 1, [...asked].join())
  // And those the lists of music and sounds name in turn.
  const json = (f) => JSON.parse(readFileSync(at('public/assets/' + f), 'utf8'))
  for (const t of json('music/tracks.json')) asked.add('assets/music/' + t.file)
  assert.deepEqual([...asked].filter((f) => !existsSync(at('public/' + f))), [])
})

test('every save is on the list of a profile, so none is left behind when one is moved or wiped', () => {
  const missing = new Set()
  for (const [f, s] of ours) if (f !== 'accounts.js') for (const [, k] of s.matchAll(/['"`](need-for-kassie:[\w-]+:\d+)['"`]/g)) if (!code['accounts.js'].includes("'" + k + "'")) missing.add(k + ' in ' + f)
  assert.deepEqual([...missing], [])
})

test('filming on the pavement is heard: the clips use a cue the sound stage knows', () => {
  assert.match(code['soundstage.js'], /^  photo: \{ sfx: '/m)
  assert.match(world, /cue\('photo'\)/)
})

test('nothing left in from debugging, and nothing the content policy forbids', () => {
  for (const [f, s] of ours) {
    assert.ok(!/\beval\(|new Function\(/.test(s), f + ' evaluates text')
    assert.ok(!/^\s*debugger\b/m.test(s), f + ' has a breakpoint')
    assert.ok(!/^<<<<<<< |^>>>>>>> /m.test(s), f + ' has a merge conflict')
  }
})
