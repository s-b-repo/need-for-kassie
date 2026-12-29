// Desktop window for Need for Kassie. The game logic, local transport and TLS peer link stay in
// play.mjs under the system Node runtime, whose OpenSSL build provides the hybrid key exchange.
const { app, BrowserWindow, Menu, session, shell } = require('electron')
const { spawn } = require('node:child_process')
const { existsSync } = require('node:fs')
const { writeFile } = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')

function resolveNode() {
  if (process.env.NFK_NODE && existsSync(process.env.NFK_NODE)) return process.env.NFK_NODE
  const home = os.homedir()
  const xdg = process.env.XDG_DATA_HOME || path.join(home, '.local', 'share')
  const candidates = process.platform === 'win32'
    ? [
        path.join(root, '.node', 'node.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Need for Kassie', '.node', 'node.exe'),
        path.join(process.env.ProgramFiles || 'C:\\Program Files', 'nodejs', 'node.exe'),
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'nodejs', 'node.exe'),
      ]
    : process.platform === 'darwin'
      ? [
          path.join(root, '.node', 'bin', 'node'),
          path.join(xdg, 'need-for-kassie', '.node', 'bin', 'node'),
          path.join(home, '.local', 'share', 'need-for-kassie', '.node', 'bin', 'node'),
          '/opt/homebrew/bin/node',
          '/usr/local/bin/node',
          '/usr/bin/node',
        ]
      : [
          path.join(root, '.node', 'bin', 'node'),
          path.join(xdg, 'need-for-kassie', '.node', 'bin', 'node'),
          path.join(home, '.local', 'share', 'need-for-kassie', '.node', 'bin', 'node'),
          '/usr/local/bin/node',
          '/usr/bin/node',
        ]
  for (const c of candidates) {
    if (c && existsSync(c)) return c
  }
  return 'node'
}

const root = path.join(__dirname, '..')
const flag = (name) => process.argv.find((a) => a === '--' + name || a.startsWith('--' + name + '='))
const value = (name) => flag(name)?.split('=').slice(1).join('=')
let backend, window, quitting

app.setName('Need for Kassie')
// Keep the simulation and peer snapshots running when the window is covered or unfocused.
app.commandLine.appendSwitch('disable-renderer-backgrounding')
app.commandLine.appendSwitch('disable-background-timer-throttling')
app.commandLine.appendSwitch('ozone-platform-hint', 'auto')
if (flag('software')) app.disableHardwareAcceleration()
if (flag('second') === undefined && !app.requestSingleInstanceLock()) app.quit()

function isAllowedOrigin(target, allowedOrigin) {
  if (typeof target !== 'string' || !target) return false
  try {
    const u = new URL(target)
    return u.protocol === 'http:' && u.origin === allowedOrigin
  } catch {
    return false
  }
}

function isSafeExternalUrl(target) {
  if (typeof target !== 'string' || !target || /[\x00-\x1f\x7f]/.test(target)) return false
  try {
    const u = new URL(target)
    return u.protocol === 'https:' && !u.username && !u.password && u.hostname.length > 0
  } catch {
    return false
  }
}

function launch() {
  return new Promise((resolve, reject) => {
    backend = spawn(resolveNode(), [path.join(root, 'play.mjs'), '--no-open'], {
      cwd: root,
      stdio: ['ignore', 'pipe', 'inherit'],
      env: { ...process.env, ELECTRON_RUN_AS_NODE: undefined },
    })
    let text = ''
    backend.stdout.on('data', (data) => {
      text += data
      const url = text.match(/http:\/\/127\.0\.0\.1:\d+\/#[0-9a-f]+/)
      if (url) resolve(url[0])
    })
    backend.on('error', () => reject(Error('Node.js 24 with OpenSSL 3.5+ is required. Install it and start again.')))
    backend.on('exit', (code) => {
      reject(Error('The game service stopped (code ' + code + ').'))
      if (!quitting) app.quit()
    })
  })
}

async function open() {
  Menu.setApplicationMenu(null)
  let url
  try {
    url = await launch()
  } catch (error) {
    console.error(error.message)
    return app.quit()
  }
  const origin = new URL(url).origin
  // keyboardLock: in fullscreen, Esc reaches the game (pause) instead of only leaving fullscreen.
  const allowed = new Set(['fullscreen', 'pointerLock', 'keyboardLock', 'clipboard-sanitized-write'])
  session.defaultSession.setPermissionRequestHandler((contents, permission, done) =>
    done(allowed.has(permission) && isAllowedOrigin(contents?.getURL?.(), origin)),
  )
  session.defaultSession.setPermissionCheckHandler((contents, permission, requestingOrigin) =>
    allowed.has(permission) && isAllowedOrigin(requestingOrigin || contents?.getURL?.(), origin),
  )
  session.defaultSession.setDevicePermissionHandler?.(() => false)
  window = new BrowserWindow({
    width: 1600,
    height: 900,
    minWidth: 1024,
    minHeight: 576,
    show: false,
    // A self-test window never takes the keyboard: someone may be playing or typing at this machine.
    focusable: !flag('selftest'),
    title: 'Need for Kassie',
    backgroundColor: '#070c13',
    autoHideMenuBar: true,
    fullscreen: !!flag('fullscreen'),
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
      webviewTag: false,
      navigateOnDragDrop: false,
      safeDialogs: true,
      backgroundThrottling: false,
      spellcheck: false,
    },
  })
  // The window only ever shows the local game. Links such as the map licence open in the system browser.
  window.webContents.on('will-navigate', (event, target) => {
    if (!isAllowedOrigin(target, origin)) event.preventDefault()
  })
  window.webContents.on('will-redirect', (event, target) => {
    if (!isAllowedOrigin(target, origin)) event.preventDefault()
  })
  window.webContents.on('will-attach-webview', (event) => {
    event.preventDefault()
  })
  window.webContents.setWindowOpenHandler(({ url: target }) => {
    if (isSafeExternalUrl(target)) shell.openExternal(new URL(target).href)
    return { action: 'deny' }
  })
  window.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown') return
    if (input.key === 'F11') {
      window.setFullScreen(!window.isFullScreen())
      event.preventDefault()
    }
    if ((input.control || input.meta) && input.shift && input.key.toLowerCase() === 'i') window.webContents.toggleDevTools()
  })
  window.once('ready-to-show', () => {
    // A self-test window is shown without taking the keyboard, so it neither interrupts the person at the machine nor is driven by their typing.
    if (flag('selftest')) { if (flag('visible')) window.showInactive() } else window.show()
  })
  window.on('closed', () => (window = null))
  await window.loadURL(url)
  if (flag('selftest')) {
    // Scripted check: render, capture the frame and report the GPU path, then exit.
    const out = value('selftest') || 'desktop-selftest.png'
    const script = value('script')
    await new Promise((r) => setTimeout(r, 2500))
    let report = null
    if (script) report = await window.webContents.executeJavaScript(script, true).catch((e) => 'ERROR ' + e.message)
    const wait = Number(value('wait') || 0)
    if (wait) await new Promise((r) => setTimeout(r, wait))
    const image = await window.webContents.capturePage()
    await writeFile(out, image.toPNG())
    const gpu = await app.getGPUInfo('basic').catch(() => null)
    console.log(JSON.stringify({ title: window.getTitle(), report, gpu: gpu?.gpuDevice?.[0] ?? null, size: image.getSize() }))
    app.quit()
  }
}

// A failure after the backend spawned (a bad selftest path, a load error) would otherwise leave
// the game service running as an orphan. before-quit kills it.
app.whenReady().then(open).catch((error) => {
  console.error(error?.message ?? error)
  app.quit()
})
app.on('second-instance', () => {
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.focus()
})
app.on('window-all-closed', () => app.quit())
app.on('before-quit', () => {
  quitting = true
  backend?.kill()
})
