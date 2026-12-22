const { BrowserWindow } = require('electron')

/** The window stays with the hosts of its platform, and so does what it opens: a
    check of the account, or a sign-in through somebody else (`through`), comes in
    a window of its own. */
function keep(window, own, through = []) {
  const inside = (hosts, url) => {
    const { protocol, hostname } = new URL(url)
    return (
      protocol === 'https:' &&
      hosts.some((host) => hostname === host || hostname.endsWith('.' + host))
    )
  }
  const hosts = [own, ...through]
  const { webContents } = window
  webContents.on('will-navigate', (event, url) => {
    if (!inside([own], url)) event.preventDefault()
  })
  // the frames inside, like a riddle to solve, go where they have to
  webContents.on('will-redirect', (event, url, _, main) => {
    if (main && !inside([own], url)) event.preventDefault()
  })
  webContents.setWindowOpenHandler(({ url }) =>
    inside(hosts, url)
      ? {
          action: 'allow',
          overrideBrowserWindowOptions: {
            parent: window,
            width: 900,
            height: 700,
            autoHideMenuBar: true,
          },
        }
      : { action: 'deny' },
  )
  webContents.on('did-create-window', (child) => {
    child.webContents.on('will-navigate', (event, url) => {
      if (!inside(hosts, url)) event.preventDefault()
    })
    child.webContents.on('will-redirect', (event, url, _, main) => {
      if (main && !inside(hosts, url)) event.preventDefault()
    })
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })
}

/**
 * A platform's own page to sign in, and back when its window is closed. `done` is
 * asked whenever a cookie changes, and closes the window.
 */
module.exports = async function website(
  win,
  store,
  { url, own, through, name, done },
) {
  const popup = new BrowserWindow({
    parent: win,
    modal: true,
    width: 1140,
    height: 790,
    autoHideMenuBar: true,
    webPreferences: {
      session: store,
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
    },
  })
  keep(popup, own, through)
  const closed = new Promise((resolve) => popup.once('closed', () => resolve()))
  void popup.loadURL(url).catch(() => {
    if (!popup.isDestroyed()) popup.setTitle(name + '加载失败，请关闭后重试')
  })
  let leaving
  const changed = async () => {
    if (leaving || !(await done?.())) return
    // the website writes some more of them right after
    leaving ||= setTimeout(() => popup.isDestroyed() || popup.close(), 1000)
  }
  store.cookies.on('changed', changed)
  await closed
  clearTimeout(leaving)
  store.cookies.off('changed', changed)
  await store.cookies.flushStore()
}
