const { app, BrowserWindow, ipcMain } = require('electron')
const { execFile } = require('node:child_process')
const path = require('node:path')

ipcMain.handle('session', async (_, action) => {
  if (!['read', 'previous', 'toggle', 'next'].includes(action))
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

if (!app.requestSingleInstanceLock()) app.quit()
else
  app.whenReady().then(() => {
    const win = new BrowserWindow({
      width: 1240,
      height: 820,
      minWidth: 960,
      minHeight: 680,
      backgroundColor: '#151517',
      icon: path.join(__dirname, 'icon.ico'),
      autoHideMenuBar: true,
      // Marathon HUD runs to the top edge; the native caption buttons sit on its graphite corner.
      titleBarStyle: 'hidden',
      titleBarOverlay: { color: '#151517', symbolColor: '#E4E5E8', height: 48 },
      webPreferences: {
        preload: path.join(__dirname, 'preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    app.on('second-instance', () => {
      if (win.isMinimized()) win.restore()
      win.focus()
    })
    const gate = require('./connections.cjs')(win)
    require('./netease.cjs')(win, gate('cloud'))
    require('./qq.cjs')(win, gate('qq'))
    require('./twin.cjs')(win, gate('spotify', 'apple'))
    require('./lyrics.cjs')(win)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.loadFile(path.join(__dirname, '../dist/index.html'))
  })
app.on('window-all-closed', () => app.quit())
