import { build } from 'esbuild'
const three = {
  name: 'three-is-the-games',
  setup(b) {
    b.onResolve({ filter: /^three$/ }, () => ({ path: './three.module.min.js', external: true }))
    b.onResolve({ filter: /^three\/(webgpu|tsl|src\/nodes)/ }, (a) => ({ errors: [{ text: 'would bundle a second three: ' + a.path + ' from ' + a.importer }] }))
  },
}
const out = process.argv[2]
for (const [name, minify] of [['render', true], ['pathtracer', true], ['media', false], ['physics', true]]) {
  const r = await build({ entryPoints: [`src/${name}.js`], bundle: true, format: 'esm', target: 'es2022', minify, legalComments: 'inline', outfile: `${out}/vendor-${name}.js`, plugins: [three], metafile: true, logLevel: 'warning' })
  const size = Object.values(r.metafile.outputs)[0].bytes
  console.log(name, (size / 1024).toFixed(0) + ' KB')
}
