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
  `// Playgama Bridge v2 lifecycle, cloud storage, and advertising integration (Playgama build only).
const SAVE_KEY = 'kassie_save'
const REWARD_AMOUNT = 5000
const rawSet = Storage.prototype.setItem
const rawRemove = Storage.prototype.removeItem
const rawClear = Storage.prototype.clear

const isGameKey = (k) => typeof k === 'string' && (k.startsWith('need-for-kassie:') || k.startsWith('kassie-') || k === 'needForKassie')
const snapshotStorage = () => {
  const out = {}
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i)
      if (isGameKey(k)) out[k] = localStorage.getItem(k)
    }
  } catch {}
  return JSON.stringify(out)
}

async function boot() {
  const bridge = globalThis.bridge
  let pendingReward = null
  let lastInterstitial = -Infinity
  let saveTimer = null
  let mutedByBridge = false

  const flushCloud = async () => {
    if (!bridge?.storage?.set) return
    clearTimeout(saveTimer)
    saveTimer = null
    try {
      await bridge.storage.set([SAVE_KEY], [snapshotStorage()])
    } catch (e) {
      console.warn('playgama storage.set:', e?.message ?? e)
    }
  }
  const scheduleCloud = () => {
    if (!bridge?.storage?.set || saveTimer) return
    saveTimer = setTimeout(flushCloud, 400)
  }

  const setAudioMuted = (muted) => {
    mutedByBridge = muted
    try {
      for (const el of document.querySelectorAll('audio, video')) el.muted = muted
    } catch {}
  }

  try {
    if (bridge?.initialize) {
      await bridge.initialize()
      document.documentElement.lang = bridge.platform.language || 'en'
      bridge.setGameLoadingProgress?.(15)

      // 1. Hydrate localStorage from Playgama cloud storage before game.js reads any key.
      if (bridge.storage?.get) {
        try {
          const data = await bridge.storage.get([SAVE_KEY])
          const raw = Array.isArray(data) ? data[0] : data
          if (typeof raw === 'string' && raw.startsWith('{')) {
            const parsed = JSON.parse(raw)
            for (const [k, v] of Object.entries(parsed)) {
              if (isGameKey(k) && typeof v === 'string') rawSet.call(localStorage, k, v)
            }
          }
        } catch (e) {
          console.warn('playgama storage.get:', e?.message ?? e)
        }
      }

      // Mirror subsequent game saves to bridge.storage (debounced, never per frame).
      Storage.prototype.setItem = function (k, v) {
        rawSet.call(this, k, v)
        if (this === localStorage && isGameKey(k)) scheduleCloud()
      }
      Storage.prototype.removeItem = function (k) {
        rawRemove.call(this, k)
        if (this === localStorage && isGameKey(k)) scheduleCloud()
      }
      Storage.prototype.clear = function () {
        rawClear.call(this)
        if (this === localStorage) scheduleCloud()
      }
      window.addEventListener('pagehide', flushCloud)
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') flushCloud()
      })

      // 2. Wire Playgama Interstitial & Rewarded ads plus global pause/audio events.
      const EV = bridge.EVENT_NAME ?? {}
      bridge.advertisement?.setMinimumDelayBetweenInterstitial?.(60)
      if (bridge.advertisement?.on) {
        if (EV.INTERSTITIAL_STATE_CHANGED) {
          bridge.advertisement.on(EV.INTERSTITIAL_STATE_CHANGED, (state) => {
            if (state === 'opened') setAudioMuted(true)
            else if (state === 'closed' || state === 'failed') setAudioMuted(false)
          })
        }
        if (EV.REWARDED_STATE_CHANGED) {
          bridge.advertisement.on(EV.REWARDED_STATE_CHANGED, (state) => {
            if (state === 'opened') setAudioMuted(true)
            else if (state === 'rewarded') {
              globalThis.__kassieReward?.(REWARD_AMOUNT, 'Rewarded ad bonus')
              flushCloud()
              pendingReward?.(true)
              pendingReward = null
            } else if (state === 'closed' || state === 'failed') {
              setAudioMuted(false)
              if (pendingReward) {
                pendingReward(false)
                pendingReward = null
              }
            }
          })
        }
      }
      if (bridge.platform?.on && EV.AUDIO_STATE_CHANGED) {
        bridge.platform.on(EV.AUDIO_STATE_CHANGED, (enabled) => setAudioMuted(!enabled))
      }
      if (bridge.platform?.on && EV.PAUSE_STATE_CHANGED) {
        bridge.platform.on(EV.PAUSE_STATE_CHANGED, (isPaused) => setAudioMuted(Boolean(isPaused)))
      }

      globalThis.__playgama = {
        hasAds: true,
        interstitial(placement = 'race_finish') {
          if (!bridge.advertisement?.showInterstitial) return false
          const now = Date.now()
          if (now - lastInterstitial < 60_000) return false
          lastInterstitial = now
          try {
            bridge.advertisement.showInterstitial(placement)
            return true
          } catch (e) {
            console.warn('playgama interstitial:', e?.message ?? e)
            return false
          }
        },
        rewarded(placement = 'bonus_cash', done = null) {
          if (!bridge.advertisement?.showRewarded) {
            done?.(false)
            return false
          }
          pendingReward = done
          try {
            bridge.advertisement.showRewarded(placement)
            return true
          } catch (e) {
            pendingReward = null
            done?.(false)
            console.warn('playgama rewarded:', e?.message ?? e)
            return false
          }
        },
      }
      bridge.setGameLoadingProgress?.(60)
    }
  } catch (e) {
    console.warn('playgama bridge init:', e?.message ?? e)
  }

  // 3. Boot game.js only after bridge.initialize() + bridge.storage.get() complete.
  await import('./game.js')

  // Expose a compact opt-in rewarded ad button inside the garage header.
  if (globalThis.__playgama?.rewarded) {
    const tools = document.querySelector('#garage .tools')
    if (tools && !document.getElementById('pg-reward-btn')) {
      const btn = document.createElement('button')
      btn.id = 'pg-reward-btn'
      btn.type = 'button'
      btn.textContent = '+R5k Ad'
      btn.title = 'Watch a rewarded ad for +R5 000'
      btn.style.cssText = 'width:auto;padding:0 10px;font-weight:700;font-size:12px;color:#ffd400;border:1px solid rgba(255,212,0,0.45);border-radius:999px;background:rgba(16,18,22,0.85);cursor:pointer;white-space:nowrap;'
      btn.onclick = () => {
        btn.disabled = true
        btn.textContent = 'Ad...'
        globalThis.__playgama.rewarded('bonus_cash', (ok) => {
          btn.textContent = ok ? '+R5 000!' : 'Try later'
          setTimeout(() => { btn.disabled = false; btn.textContent = '+R5k Ad' }, 2500)
        })
      }
      tools.prepend(btn)
    }
  }

  bridge?.setGameLoadingProgress?.(100)
  requestAnimationFrame(() => {
    if (bridge?.platform?.sendMessage) bridge.platform.sendMessage('game_ready')
  })
}

boot()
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
    .replace('<script type="module" src="game.js"></script>', '<script type="module" src="playgama-boot.js"></script>'),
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
