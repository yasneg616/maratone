// The notification area icon, there while the setting asks for it. Closing the
// window then only hides it: the music, the desktop lyrics and the web players go
// on, and the icon's menu is the way out.
const { app, ipcMain, Menu, nativeImage, Tray } = require('electron')
const path = require('node:path')

const words = ['show', 'toggle', 'prev', 'next', 'quit']
const mac = process.platform === 'darwin'

module.exports = function tray(win) {
  let icon
  let quitting = false

  function show() {
    if (win.isDestroyed()) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }
  function picture() {
    if (process.platform === 'win32') return path.join(__dirname, 'icon.ico')
    // the menu bar of macOS colours the outline itself
    if (mac) return path.join(__dirname, 'trayTemplate.png')
    return nativeImage
      .createFromPath(path.join(__dirname, 'icon.png'))
      .resize({ width: 24, height: 24, quality: 'best' })
  }
  function menu(labels) {
    const send = (command) => () => {
      // the same three words as from the lyrics window
      if (!win.isDestroyed()) win.webContents.send('lyrics:command', command)
    }
    return Menu.buildFromTemplate([
      { label: labels.show, click: show },
      { type: 'separator' },
      { label: labels.toggle, click: send('toggle') },
      { label: labels.prev, click: send('prev') },
      { label: labels.next, click: send('next') },
      { type: 'separator' },
      { label: labels.quit, click: () => app.quit() },
    ])
  }

  ipcMain.on('tray', (event, state) => {
    if (event.senderFrame !== win.webContents.mainFrame) return
    const labels = state?.labels
    if (
      state?.on !== true ||
      !words.every((w) => typeof labels?.[w] === 'string' && labels[w])
    ) {
      icon?.destroy()
      icon = undefined
      // nothing would be left to bring it back with
      if (!win.isDestroyed() && !win.isVisible()) show()
      return
    }
    if (!icon) {
      try {
        icon = new Tray(picture())
      } catch {
        // a desktop without such an area: the close button closes
        return
      }
      icon.setToolTip('MARATONE')
      icon.on('click', () => !mac && show())
    }
    icon.setContextMenu(
      menu(Object.fromEntries(words.map((w) => [w, labels[w].slice(0, 60)]))),
    )
  })

  app.on('before-quit', () => (quitting = true))
  app.on('activate', show)
  win.on('close', (event) => {
    if (!icon || quitting) return
    event.preventDefault()
    // a hidden full screen would leave its empty space behind
    if (win.isFullScreen()) win.setFullScreen(false)
    win.hide()
  })
  win.on('closed', () => icon?.destroy())
  return { show }
}
