// The settings that are the system's to keep, not the page's: starting with
// Windows, staying on top, keys that work everywhere, and the temporary files.
const { app, globalShortcut, ipcMain, session, shell } = require('electron')

const HOME = 'https://github.com/yasneg616/maratone'
const pages = { home: HOME, issues: HOME + '/issues' }
const keys = {
  'CommandOrControl+Alt+P': 'toggle',
  'CommandOrControl+Alt+Left': 'prev',
  'CommandOrControl+Alt+Right': 'next',
}

module.exports = function system(win) {
  // the portable exe unpacks itself anew every time: what starts with Windows
  // has to be the file that was double-clicked
  const exe =
    process.env.PORTABLE_EXECUTABLE_FILE ||
    (app.isPackaged ? process.execPath : '')
  const starts = process.platform === 'win32' && !!exe
  const entry = { path: exe, args: [] }
  const stores = () => [
    session.defaultSession,
    ...[
      'persist:netease-web',
      'persist:qq-music',
      'persist:kugou-music',
      'twin',
    ].map((name) => session.fromPartition(name)),
  ]
  const cache = async () =>
    (await Promise.all(stores().map((s) => s.getCacheSize()))).reduce(
      (sum, n) => sum + n,
      0,
    )

  let onTop = false
  const actions = {
    /** null where it cannot be had */
    login(on) {
      if (!starts) return null
      if (typeof on === 'boolean')
        app.setLoginItemSettings({ openAtLogin: on, ...entry })
      return app.getLoginItemSettings(entry).openAtLogin
    },
    /** Windows does not hear this while another window is just coming up, so it
        is said again until it has been heard. */
    top(on) {
      onTop = on === true
      const put = (left) => {
        if (win.isDestroyed()) return
        win.setAlwaysOnTop(onTop)
        if (left && win.isAlwaysOnTop() !== onTop)
          setTimeout(put, 150, left - 1)
      }
      put(10)
      return win.isAlwaysOnTop()
    },
    /** How many of the keys another program has already taken. */
    keys(on) {
      let taken = 0
      for (const [key, command] of Object.entries(keys)) {
        if (globalShortcut.isRegistered(key)) globalShortcut.unregister(key)
        if (on !== true) continue
        const mine = globalShortcut.register(key, () => {
          // the same three words as from the lyrics window
          if (!win.isDestroyed())
            win.webContents.send('lyrics:command', command)
        })
        if (!mine) taken++
      }
      return taken
    },
    cache,
    /** Covers and sound that were kept to save time. No sign-in is in there. */
    async clear() {
      await Promise.all(stores().map((s) => s.clearCache()))
      return cache()
    },
    page(name) {
      if (Object.hasOwn(pages, name)) void shell.openExternal(pages[name])
    },
  }
  ipcMain.handle('system', (event, action, value) => {
    if (
      event.senderFrame !== win.webContents.mainFrame ||
      !Object.hasOwn(actions, action)
    )
      throw Error('Invalid action')
    return actions[action](value)
  })
  app.on('will-quit', () => globalShortcut.unregisterAll())
}
