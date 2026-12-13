const { app, BrowserWindow, dialog, ipcMain, Notification, screen } = require('electron')
const { join, dirname } = require('node:path')
const { existsSync } = require('node:fs')
const { spawn } = require('node:child_process')
const { pathToFileURL } = require('node:url')
const { randomBytes } = require('node:crypto')
const { writeFile, readFile } = require('node:fs/promises')
const { panelBounds, checkedPreferences, loadPreferences, savePreferences, visibleBounds } = require('./preferences.cjs')
const {
  applyRestore,
  exportBackup,
  stageRestore,
  createUpdateBackup
} = require('./saveFiles.cjs')

let origin = process.env.POKEMON_IDLE_UI_ORIGIN || 'http://127.0.0.1:5175'
let stopLocalServer
let token
let saveFile
let migrations
let stopping = false
let ready = false
let checkingUpdates = false
let updateLauncher = null

const definitions = {
  main: ['Pokémon Idle', 650, 220],
}

const windows = new Map()
let state
let file
let shuttingDown = false
let pollSave
let applyingBounds = false
let onboarding = false
let panelOpen = false

function signalLauncher(state) {
  const statusFile = process.env.POKEMON_IDLE_LAUNCH_STATUS
  if (!statusFile) return
  void writeFile(statusFile, state + '\n', 'utf8').catch(error => console.error('Unable to signal launcher:', error.message))
}

function queueSave() {
  clearTimeout(pollSave)
  pollSave = setTimeout(flush, 250)
}

function flush() {
  clearTimeout(pollSave)
  if (!state) return
  try {
    savePreferences(file, state)
  } catch (error) {
    console.error('Unable to save desktop preferences:', error.message)
  }
}

function layout(name, previous) {
  const [, width, height] = definitions[name]
  const main = name === 'main'
  const extended = main && state.settings.mode === 'extended'
  const defaults = { width: extended ? 980 : width, height: extended ? 450 : height }
  const minimum = main
    ? { width: extended ? 640 : 570, height: extended ? 360 : 220 }
    : { width: 370, height: 240 }
  const key = main ? state.settings.mode : name
  const position = previous && !state.bounds[key] ? { ...defaults, x: previous.x, y: previous.y } : defaults
  const bounds = visibleBounds(state.bounds[key] ?? (previous ? position : null), defaults, screen.getAllDisplays(), minimum)
  return { bounds, minimum, key }
}

function remember(name, win) {
  if (applyingBounds || (name === 'main' && (onboarding || panelOpen)) || win.isDestroyed() || win.isMinimized() || win.isMaximized()) return
  const key = name === 'main' ? state.settings.mode : name
  state.bounds[key] = win.getNormalBounds()
  queueSave()
}

function authorized(event, mainOnly = false) {
  const window = BrowserWindow.fromWebContents(event.sender)
  const top = event.senderFrame && event.senderFrame === event.sender.mainFrame
  return top && window && new URL(event.senderFrame.url).origin === new URL(origin).origin &&
    (mainOnly ? windows.get('main') === window : [...windows.values()].includes(window))
}

function openWindow() {
  const name = 'main'
  const existing = windows.get(name)
  if (existing && !existing.isDestroyed()) {
    if (existing.isMinimized()) existing.restore()
    existing.show()
    existing.focus()
    return
  }
  const { bounds, minimum } = layout(name)
  const win = new BrowserWindow({
    title: definitions[name][0],
    icon: join(__dirname, '..', 'assets', 'pokeball.ico'),
    ...bounds,
    minWidth: minimum.width,
    minHeight: minimum.height,
    show: false,
    maximizable: name !== 'main',
    autoHideMenuBar: true,
    alwaysOnTop: name === 'main' && state.settings.alwaysOnTop,
    backgroundColor: '#0a131b',
    webPreferences: {
      preload: join(__dirname, 'preload.cjs'),
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true,
      backgroundThrottling: false,
      autoplayPolicy: 'no-user-gesture-required',
      additionalArguments: token ? ['--idle-session=' + token] : [],
    },
  })
  windows.set(name, win)
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== new URL(origin).origin) event.preventDefault()
  })
  win.on('page-title-updated', event => event.preventDefault())
  win.once('ready-to-show', () => {
    win.show()
    if (name === 'main') signalLauncher('shown')
  })
  win.webContents.on('did-start-loading', () => {
    if (panelOpen) {
      const { bounds, minimum } = layout('main', win.getNormalBounds())
      applyBounds(win, bounds, minimum)
      panelOpen = false
    }
  })
  win.on('move', () => remember(name, win))
  win.on('resize', () => remember(name, win))
  win.on('close', () => remember(name, win))
  win.on('closed', () => {
    windows.delete(name)
    if (name === 'main' && !shuttingDown) app.quit()
  })
  void win.loadURL(origin).catch(error => console.error('Unable to load ' + name + ':', error.message))
}

function applyBounds(win, bounds, minimum) {
  applyingBounds = true
  try {
    win.setMinimumSize(minimum.width, minimum.height)
    win.setBounds(bounds)
  } finally {
    applyingBounds = false
  }
}

function isNewerVersion(latest, current) {
  const parse = value => {
    if (typeof value !== 'string' || !/^v?\d+\.\d+\.\d+$/.test(value)) {
      throw new Error('Invalid release version.')
    }
    const parts = value.replace(/^v/, '').split('.').map(Number)
    if (!parts.every(Number.isSafeInteger)) throw new Error('Invalid release version.')
    return parts
  }
  const a = parse(latest)
  const b = parse(current)
  for (let i = 0; i < 3; i++) {
    if (a[i] !== b[i]) return a[i] > b[i]
  }
  return false
}

async function getLatestRelease() {
  const response = await fetch('https://api.github.com/repos/josephmoraes/pokemon-idle/releases/latest', {
    headers: { Accept: 'application/vnd.github+json', 'User-Agent': 'PokemonIdle' },
    signal: AbortSignal.timeout(10000)
  })
  if (response.status === 404) return null
  if (!response.ok) throw new Error('GitHub returned HTTP ' + response.status)
  return await response.json()
}

function registerIpc() {

  ipcMain.handle('idle:version:get', event => {
    if (!authorized(event)) return null
    return app.getVersion()
  })


  ipcMain.handle('idle:update:check', async event => {
    if (!authorized(event) || checkingUpdates || shuttingDown || !app.isPackaged) return false
    if (BrowserWindow.fromWebContents(event.sender) !== windows.get('main')) return false
    checkingUpdates = true
    try {
      const owner = BrowserWindow.fromWebContents(event.sender)
      const release = await getLatestRelease()
      const current = app.getVersion()
      if (!release || !isNewerVersion(release.tag_name, current)) {
        await dialog.showMessageBox(owner, {
          type: 'info', title: 'Check for Updates',
          message: release ? 'Pokemon Idle is up to date.' : 'No published release found.',
          detail: 'Current version: v' + current
        })
        return false
      }
      const launcher = join(dirname(dirname(process.execPath)), 'PokemonIdleLauncher.exe')
      if (!existsSync(launcher)) throw new Error('Update launcher not found.')
      const result = await dialog.showMessageBox(owner, {
        type: 'info', title: 'Update Available',
        message: 'A new version is available!',
        detail: 'Current version: v' + current + '\nNew version: ' + release.tag_name + '\n\n' + String(release.body || '').slice(0, 1500),
        buttons: ['Update now', 'Later'], defaultId: 1, cancelId: 1
      })
      if (result.response !== 0 || shuttingDown) return false
      updateLauncher = { path: launcher, tag: release.tag_name }
      app.quit()
      return true
    } finally {
      checkingUpdates = false
    }
  })

  ipcMain.handle('idle:onboarding', (event, enabled) => {
    if (!authorized(event, true) || typeof enabled !== 'boolean' || onboarding === enabled) return
    const main = windows.get('main')
    if (enabled) {
      remember('main', main)
      onboarding = true
      const area = screen.getDisplayMatching(main.getBounds()).workArea
      const width = Math.min(820, area.width)
      const height = Math.min(520, area.height)
      applyBounds(main, {
        width, height, x: area.x + Math.round((area.width - width) / 2),
        y: area.y + Math.round((area.height - height) / 2)
      }, { width: Math.min(480, width), height: Math.min(375, height) })
    } else {
      const { bounds, minimum } = layout('main', main.getNormalBounds())
      applyBounds(main, bounds, minimum)
      onboarding = false
    }
  })
  ipcMain.handle('idle:preferences:get', event => authorized(event) ? state.settings : null)
  ipcMain.handle('idle:preferences:set', (event, change) => {
    if (!authorized(event)) return null
    const previous = state.settings
    const main = windows.get('main')
    if (main) remember('main', main)
    state.settings = checkedPreferences(change, previous)
    if (main) {
      if (!onboarding && !panelOpen && previous.mode !== state.settings.mode) {
        const old = main.getNormalBounds()
        const { bounds, minimum } = layout('main', old)
        applyBounds(main, bounds, minimum)
      }
      if (previous.alwaysOnTop !== state.settings.alwaysOnTop) main.setAlwaysOnTop(state.settings.alwaysOnTop)
    }
    flush()
    for (const win of windows.values()) win.webContents.send('idle:preferences:changed', state.settings)
    return state.settings
  })
  ipcMain.handle('idle:panel:expand', (event, enabled) => {
    if (!authorized(event, true) || onboarding || typeof enabled !== 'boolean' || enabled === panelOpen) return
    const main = windows.get('main')
    const old = main.getNormalBounds()
    if (enabled) {
      remember('main', main)
      panelOpen = true
      const area = screen.getDisplayMatching(old).workArea
      const bounds = panelBounds(old, area, state.settings.mode)
      const { width, height } = bounds
      applyBounds(main, bounds, { width: Math.min(width, 570), height: Math.min(height, 380) })
    } else {
      const { bounds, minimum } = layout('main', old)
      applyBounds(main, bounds, minimum)
      panelOpen = false
    }
  })
  ipcMain.handle('idle:notify', (event, title, body) => {
    if (!authorized(event, true) || !state.settings.notifications || !Notification.isSupported() ||
      typeof title !== 'string' || typeof body !== 'string') return
    new Notification({ title: title.slice(0, 80), body: body.slice(0, 180), silent: true }).show()
  })
  ipcMain.handle('idle:backup:export', async event => {
    if (!authorized(event)) return false
    const owner = BrowserWindow.fromWebContents(event.sender)
    const selected = await dialog.showSaveDialog(owner, {
      title: 'Export Pokémon Idle save',
      defaultPath: 'pokemon-idle-backup.db',
      filters: [{ name: 'SQLite save', extensions: ['db', 'sqlite'] }],
    })
    if (selected.canceled || !selected.filePath) return false
    try {
      await exportBackup(saveFile, selected.filePath)
      return true
    } catch (error) {
      dialog.showErrorBox('Backup could not be exported', error.message)
      return false
    }
  })
  ipcMain.handle('idle:backup:restore', async event => {
    if (!authorized(event) || !app.isPackaged) return false
    const owner = BrowserWindow.fromWebContents(event.sender)
    const selected = await dialog.showOpenDialog(owner, {
      title: 'Choose a Pokémon Idle save',
      properties: ['openFile'],
      filters: [{ name: 'SQLite save', extensions: ['db', 'sqlite'] }],
    })
    if (selected.canceled || !selected.filePaths[0]) return false
    const decision = await dialog.showMessageBox(owner, {
      type: 'warning', title: 'Restore save', buttons: ['Cancel', 'Restore and restart'],
      defaultId: 0, cancelId: 0, message: 'Replace the current save with the selected backup?',
      detail: 'The game will restart and keep a backup of the current save.',
    })
    if (decision.response !== 1) return false
    try {
      await stageRestore(selected.filePaths[0], saveFile, migrations)
      app.relaunch()
      app.quit()
      return true
    } catch (error) {
      dialog.showErrorBox('Save could not be restored', error.message)
      return false
    }
  })
}

async function embeddedServer() {
  token = randomBytes(24).toString('hex')
  const root = app.getAppPath()
  Object.assign(process.env, {
    POKEMON_IDLE_DATABASE: saveFile,
    POKEMON_IDLE_PORT: '0',
    POKEMON_IDLE_SESSION_TOKEN: token,
    POKEMON_IDLE_CATALOG: join(root, 'data', 'kanto-catalog.json'),
    POKEMON_IDLE_MUSIC: join(dirname(process.execPath), '..', 'Pokefy'),
    POKEMON_IDLE_FRONTEND: join(root, 'frontend', 'dist'),
  })
  const server = await import(pathToFileURL(join(root, 'backend', 'dist', 'server.mjs')).href)
  stopLocalServer = server.stopServer
  origin = 'http://127.0.0.1:' + await server.serverReady
}

if (process.env.POKEMON_IDLE_USER_DATA) {
  app.setPath('userData', process.env.POKEMON_IDLE_USER_DATA)
}

if (!app.requestSingleInstanceLock()) {
  if (process.argv.includes('--backup-before-update') || process.argv.includes('--restore-update-backup')) app.exit(1)
  else app.quit()
}
else {
  app.on('second-instance', () => {
    if (ready) openWindow()
  })
  app.on('before-quit', event => {
    shuttingDown = true
    for (const [name, win] of windows) remember(name, win)
    flush()
    if (stopLocalServer) {
      event.preventDefault()
      if (stopping) return
      stopping = true
      void stopLocalServer().catch(error => {
        console.error('Unable to close the save:', error)
        if (updateLauncher) {
          updateLauncher = null
          dialog.showErrorBox('Update cancelled', 'Unable to close the save safely.')
        }
      }).finally(() => {
        stopLocalServer = undefined
        app.quit()
      })
    }
  })
  app.on('will-quit', event => {
    if (!updateLauncher) return
    event.preventDefault()
    const target = updateLauncher
    updateLauncher = null
    try {
      const child = spawn(target.path, ['--wait-pid', String(process.pid), '--approved-tag', target.tag], {
        cwd: dirname(target.path), detached: true, stdio: 'ignore', windowsHide: true
      })
      child.once('spawn', () => {
        child.unref()
        app.quit()
      })
      child.once('error', error => {
        dialog.showErrorBox('Unable to start updater', error.message)
        app.quit()
      })
    } catch (error) {
      dialog.showErrorBox('Unable to start updater', error.message)
      app.quit()
    }
  })

  app.whenReady().then(async () => {
    if (process.platform === 'win32' && !app.isPackaged) app.setAppUserModelId(process.execPath)
    file = join(app.getPath('userData'), 'idle-desktop.json')
    state = loadPreferences(file)
    migrations = app.isPackaged
      ? join(app.getAppPath(), 'backend', 'src', 'migrations')
      : join(__dirname, '..', '..', 'backend', 'src', 'migrations')
    saveFile = app.isPackaged
      ? join(app.getPath('userData'), 'saves', 'pokemon-idle.db')
      : process.env.POKEMON_IDLE_DATABASE || join(__dirname, '..', '..', 'database', 'pokemon-idle.db')
    if (app.isPackaged) {
      if (process.argv.includes('--backup-before-update')) {
        const snapshot = await createUpdateBackup(saveFile, migrations)
        const receipt = process.env.POKEMON_IDLE_BACKUP_RECEIPT
        if (receipt) await writeFile(receipt, JSON.stringify({ snapshot }), { flag: 'wx' })
        app.exit(0)
        return
      }

      if (process.argv.includes('--restore-update-backup')) {
        const receipt = process.env.POKEMON_IDLE_BACKUP_RECEIPT
        if (!receipt) throw new Error('Missing update backup receipt.')
        const { snapshot } = JSON.parse(await readFile(receipt, 'utf8'))
        if (typeof snapshot !== 'string') throw new Error('No previous save to restore.')
        await stageRestore(snapshot, saveFile, migrations)
        await applyRestore(saveFile, migrations)
        app.exit(0)
        return
      }

      await applyRestore(saveFile, migrations)
     await embeddedServer()

      if (
        process.env.POKEMON_IDLE_USER_DATA &&
        process.env.POKEMON_IDLE_SIMULATE_UPDATE_FAILURE === '1' &&
        process.env.POKEMON_IDLE_LAUNCH_STATUS
      ) {
        throw new Error('Simulated update startup failure.')
      }
    }
    registerIpc()
    ready = true
    openWindow()
  }).catch(async error => {
    if (process.argv.includes('--backup-before-update') || process.argv.includes('--restore-update-backup')) {
      console.error('Update backup failed:', error.message)
      app.exit(1)
      return
    }
    if (process.env.POKEMON_IDLE_UPDATE_PROBE === '1') {
      const statusFile = process.env.POKEMON_IDLE_LAUNCH_STATUS
      if (statusFile) await writeFile(statusFile, 'error:' + error.message).catch(() => {})
      app.exit(1)
      return
    }
    signalLauncher('error:' + error.message)
    dialog.showErrorBox('Pokémon Idle could not open', error.message)
    app.quit()
  })
}
