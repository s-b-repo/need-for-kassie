#!/usr/bin/env node
// Builds a self-contained static ZIP archive for Playgama (< 300 MB) without touching public/ or play.mjs.
//   node tools/build-playgama.mjs
// Output:
//   data/playgama/site/                     unpacked static site (index.html at root)
//   Need-for-Kassie-Playgama-v<ver>.zip     ready to upload to Playgama Developer Dashboard
//
// Omits strictly optional assets so the full 1:1 Gauteng map + all 1,039 voice clips stay under 300 MB:
//   - public/map/ground/   (49.8 MB optional satellite imagery; falls back to bare earth + procedural shade)
//   - public/assets/*.ktx2 (9.0 MB optional GPU-compressed textures; falls back to .webp)
//   - public/vendor/anzu/  (gitignored account SDK; only added once approved by Playgama/Anzu)
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync, readdirSync, statSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(fileURLToPath(new URL('..', import.meta.url)))
const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const pub = join(root, 'public')
const outDir = join(root, 'data', 'playgama', 'site')
const zipPath = join(root, `Need-for-Kassie-Playgama-v${pkg.version}.zip`)

rmSync(outDir, { recursive: true, force: true })
mkdirSync(outDir, { recursive: true })

cpSync(pub, outDir, {
  recursive: true,
  filter(src) {
    const rel = src.slice(pub.length).replace(/\\/g, '/')
    if (rel === '/map/ground' || rel.startsWith('/map/ground/')) return false
    if (rel === '/vendor' || rel.startsWith('/vendor/anzu') || rel.startsWith('/vendor/gadsme') || rel.startsWith('/vendor/adverty') || rel.startsWith('/vendor/frameplay')) return false
    if (rel.endsWith('.ktx2')) return false
    if (rel.endsWith('.part')) return false
    if (rel.includes('/__pycache__')) return false
    return true
  },
})

// 1. Add Playgama Bridge v2 SDK bootstrap + config beside index.html.
const bridgeConfig = {
  platforms: {
    playgama: {
      gameId: 'cmxxqs65e12llk10hfi0dvdc5',
    },
  },
}
writeFileSync(join(outDir, 'playgama-bridge-config.json'), JSON.stringify(bridgeConfig, null, 2) + '\n')

writeFileSync(
  join(outDir, 'playgama-boot.js'),
  `// Playgama Bridge v2 lifecycle bootstrap (static build only).
(async () => {
  try {
    if (globalThis.bridge?.initialize) {
      await globalThis.bridge.initialize()
      globalThis.bridge.setGameLoadingProgress?.(100)
      globalThis.bridge.platform?.sendMessage?.('game_ready')
    }
  } catch (e) {
    console.warn('playgama bridge:', e?.message ?? e)
  }
})()
`,
)

// 2. Rewrite root-relative paths so the build runs cleanly under any CDN subpath.
const patch = (file, fn) => {
  const p = join(outDir, file)
  writeFileSync(p, fn(readFileSync(p, 'utf8')))
}
patch('index.html', (s) =>
  s
    .replaceAll('"/mark.svg"', '"mark.svg"')
    .replace(
      '<meta name="viewport" content="width=device-width, initial-scale=1" />',
      '<meta name="viewport" content="width=device-width, initial-scale=1" />\n    <script src="https://bridge.playgama.com/v2/stable/playgama-bridge.js"></script>',
    )
    .replace('<script type="module" src="game.js"></script>', '<script type="module" src="playgama-boot.js"></script>\n    <script type="module" src="game.js"></script>'),
)
patch('radio.js', (s) => s.replaceAll("'/assets/music/", "'./assets/music/"))
patch('soundstage.js', (s) => s.replace("base = '/assets/',", "base = new URL('./assets/', import.meta.url).href,"))
patch('adnetwork.js', (s) =>
  s
    .replace("base = '/vendor/anzu/'", "base = new URL('./vendor/anzu/', import.meta.url).href")
    .replace("base = '/vendor/'", "base = new URL('./vendor/', import.meta.url).href"),
)
patch('adslots.js', (s) =>
  s.replace(
    "export const SOURCES = ['/ads/sponsors.json', new URL('./assets/sponsors.json', import.meta.url).href]",
    "export const SOURCES = [new URL('./assets/sponsors.json', import.meta.url).href]",
  ),
)
patch('game.js', (s) =>
  s.replace("fetch('/version.json', { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null))", "Promise.resolve(null)"),
)

// 3. Measure unpacked size and zip (level 1 for speed — pack/ogg/webp are already compressed).
let bytes = 0
const walk = (d) => {
  for (const name of readdirSync(d)) {
    const p = join(d, name)
    const st = statSync(p)
    if (st.isDirectory()) walk(p)
    else bytes += st.size
  }
}
walk(outDir)
console.log(`Staged ${outDir}: ${(bytes / 1048576).toFixed(1)} MB uncompressed`)

rmSync(zipPath, { force: true })
execFileSync('zip', ['-r', '-q', '-1', zipPath, '.'], { cwd: outDir, stdio: 'inherit' })
const zipBytes = statSync(zipPath).size
const zipMB = zipBytes / 1048576
console.log(`Built ${zipPath}: ${zipMB.toFixed(1)} MB`)
if (zipMB >= 300) {
  console.error(`ERROR: ZIP exceeds Playgama 300 MB limit (${zipMB.toFixed(1)} MB)`)
  process.exit(1)
}
