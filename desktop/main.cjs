const { app, BrowserWindow, ipcMain } = require('electron')
const { execFile } = require('node:child_process')
const path = require('node:path')
// before anything is handled
require('./where.cjs')
const place = require('./place.cjs')
const proxy = require('./proxy.cjs')

ipcMain.handle('session', async (_, action) => {
  if (
    process.platform !== 'win32' ||
    !['read', 'previous', 'toggle', 'next'].includes(action)
  )
    throw Error('Invalid action')
  return new Promise((resolve, reject) => {
    execFile(
      'powershell.exe',
      [
        '-NoProfile',
        '-NonInteractive',
        '-File',
        path.join(__dirname, 'session.ps1'),
        action,
      ],
      { windowsHide: true, timeout: 10000 },
      (error, output) => {
        if (error) return reject(error)
        try {
          resolve(JSON.parse(output))
        } catch (e) {
          reject(e)
        }
      },
    )
  })
})

/** Windows answers a pointer over minimise and maximise with a grey that cannot be
    seen on graphite. The page puts a block of its own under the one that is meant;
    what it is told here is which one that is. */
function caption(win) {
  const keys = { 8: 'min', 9: 'max' }
  let over = ''
  const tell = (key) => {
    if (key === over || win.isDestroyed()) return
    over = key
    win.webContents.send('caption', key)
  }
  // the pointer moves over the window's frame, and leaves it
  win.hookWindowMessage(0xa0, (place) => tell(keys[place.readUInt32LE()] || ''))
  win.hookWindowMessage(0x2a2, () => tell(''))
  win.on('minimize', () => tell(''))
}

const windows = process.platform === 'win32'
if (!app.requestSingleInstanceLock()) app.quit()
else {
  require('./cache.cjs').settle()
  app.whenReady().then(async () => {
    await proxy.start()
    const at = place.last()
    const win = new BrowserWindow({
      ...at,
      backgroundColor: '#151517',
      icon: path.join(__dirname, windows ? 'icon.ico' : 'icon.png'),
      autoHideMenuBar: true,
      // Marathon HUD runs to the top edge; the native caption buttons sit on its graphite corner.
      titleBarStyle: 'hidden',
      trafficLightPosition: { x: 16, y: 17 },
      titleBarOverlay: {
        color: windows ? '#00000000' : '#151517',
        symbolColor: '#E4E5E8',
        height: 48,
      },
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    place.follow(win, at)
    // first of those that may keep the close button from closing
    const { show } = require('./tray.cjs')(win)
    if (windows) caption(win)
    app.on('second-instance', show)
    const gate = require('./connections.cjs')(win)
    require('./netease.cjs')(win, gate('cloud'))
    require('./qq.cjs')(win, gate('qq'))
    require('./kugou.cjs')(win, gate('kugou'))
    require('./twin.cjs')(win, gate('spotify', 'apple'))
    require('./lyrics.cjs')(win)
    require('./library.cjs')(win)
    require('./system.cjs')(win)
    require('./update.cjs')(win)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    // nowhere else, but the page may start again after it broke down
    win.webContents.on('will-navigate', (e) => {
      if (e.url !== win.webContents.getURL()) e.preventDefault()
    })
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  })
}
app.on('window-all-closed', () => app.quit())
