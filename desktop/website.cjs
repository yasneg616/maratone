const { BrowserWindow } = require('electron')

/** The window stays with the hosts of its platform, and so does what it opens: a
    check of the account, or a sign-in through somebody else (`through`), comes in
    a window of its own. A platform that names its own page by http, as NetEase does
    on the way back from Weibo, gets it by https. */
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
  const hold = (contents, hosts) => {
    const check = (event, url, _, main) => {
      // the frames inside, like a riddle to solve, go where they have to
      if (!main || inside(hosts, url)) return
      event.preventDefault()
      const safe = url.replace(/^http:/, 'https:')
      if (safe === url || !inside([own], safe)) return
      setImmediate(() => {
        if (!contents.isDestroyed()) void contents.loadURL(safe).catch(() => {})
      })
    }
    contents.on('will-navigate', check)
    contents.on('will-redirect', check)
  }
  hold(webContents, [own])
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
    hold(child.webContents, hosts)
    child.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  })
}

/**
 * A platform's own page to sign in, and back when its window is closed. `done` is
 * asked after a cookie changed, again when that fails, and closes the window.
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
  let fresh = false
  const changed = () => (fresh = true)
  store.cookies.on('changed', changed)
  // The timer belongs to the request that opened the window, and so does what it
  // asks for (connections.cjs); an event of Electron's belongs to nobody.
  let busy
  let leaving
  const timer = setInterval(async () => {
    if (!fresh || busy || leaving) return
    busy = true
    fresh = false
    try {
      // the website writes some more of them right after
      if (await done?.())
        leaving = setTimeout(() => popup.isDestroyed() || popup.close(), 1000)
    } catch {
      fresh = true
      await new Promise((later) => setTimeout(later, 3000))
    } finally {
      busy = false
    }
  }, 500)
  await closed
  clearInterval(timer)
  clearTimeout(leaving)
  store.cookies.off('changed', changed)
  await store.cookies.flushStore()
}
