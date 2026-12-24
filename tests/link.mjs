// Links every module the page loads, the way a browser does before it runs any of them: each file must parse,
// each import must exist, and each imported name must be exported. Nothing is run, so files that need a page
// (world.js, game.js) are checked too. Prints one line per fault. everyfile.test.mjs runs it with
//   node --experimental-vm-modules tests/link.mjs [folder]
import vm from 'node:vm'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(process.argv[2] ?? join(dirname(fileURLToPath(import.meta.url)), '../public'))
const files = readdirSync(root).filter((f) => f.endsWith('.js')).map((f) => join(root, f))
const context = vm.createContext({}), made = new Map(), faults = []
const short = (f) => f.slice(root.length + 1)
function load(file) {
  if (made.has(file)) return made.get(file)
  const m = new vm.SourceTextModule(readFileSync(file, 'utf8'), { context, identifier: file, importModuleDynamically: () => { throw Error('nothing runs here') } })
  made.set(file, m)
  return m
}
function link(spec, from) {
  const file = spec.startsWith('/') ? join(root, spec) : resolve(dirname(from.identifier), spec)
  if (!/^[./]/.test(spec) || !existsSync(file)) throw Error('imports ' + spec + ', which is not there')
  return load(file)
}
for (const f of files) {
  try { const m = load(f); if (m.status === 'unlinked') await m.link(link) } catch (e) { faults.push(short(f) + ': ' + e.message) }
}
// Modules named only in import('./x.js') are asked for while playing, so a wrong name shows up late.
for (const f of files) for (const [, spec] of readFileSync(f, 'utf8').matchAll(/\bimport\(\s*['"]([./][^'"]+)['"]/g)) {
  const file = spec.startsWith('/') ? join(root, spec) : resolve(root, spec)
  if (!existsSync(file.replace(/\?.*$/, ''))) faults.push(short(f) + ': import(' + spec + '), which is not there')
}
console.log(faults.join('\n'))
console.log(files.length + ' files')
process.exitCode = faults.length ? 1 : 0
