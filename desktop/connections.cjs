const { app, ipcMain } = require('electron')
const { spawn } = require('node:child_process')
const { join } = require('node:path')
const { createInterface } = require('node:readline')
const { AsyncLocalStorage } = require('node:async_hooks')
const { forPage } = require('./cache.cjs')
const { repairs } = require('./places.cjs')
const proxy = require('./proxy.cjs')

// Spotify and Apple Music play in WebView2, which only Windows has
const platforms =
  process.platform === 'win32'
    ? ['cloud', 'qq', 'kugou', 'spotify', 'apple']
    : ['cloud', 'qq', 'kugou']
module.exports = function connections(win) {
  let active
  let browser
  let controller = new AbortController()
  const context = new AsyncLocalStorage()
  let switching = false
  function notify(state) {
    if (!win.isDestroyed())
      win.webContents.send('connection-state', { active, ...state })
  }
  function closeWeb() {
    const child = browser
    if (!child) return
    browser = undefined
    return new Promise((resolve) => {
      const timer = setTimeout(() => child.kill(), 3500)
      child.once('close', () => {
        clearTimeout(timer)
        resolve()
      })
      child.stdin.end('close\n')
    })
  }
  function openWeb() {
    const hwnd = win.getNativeWindowHandle().readBigUInt64LE().toString()
    const exe = join(__dirname, '../native/out/MusicView.exe')
    const environment = { ...process.env, ...forPage(active) }
    const flags = proxy.webArguments()
    if (flags)
      environment.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS = [
        environment.WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS,
        flags,
      ]
        .filter(Boolean)
        .join(' ')
    const child = spawn(
      exe,
      [hwnd, active, join(app.getPath('userData'), 'embedded', active)],
      {
        windowsHide: true,
        env: environment,
      },
    )
    browser = child
    child.stdin.on('error', () => {})
    child.stderr.resume()
    const lines = createInterface({ input: child.stdout })
    lines.on('line', (line) => {
      if (child !== browser) return
      if (line.startsWith('{')) {
        try {
          notify({ media: JSON.parse(line) })
        } catch {}
      } else if (line.startsWith('sound ')) {
        const [, at, data] = line.split(' ')
        const bytes = Buffer.from(data, 'base64')
        if (!win.isDestroyed())
          win.webContents.send('web-sound', Number(at), new Uint8Array(bytes))
      } else if (line.startsWith('level ')) {
        if (!win.isDestroyed())
          win.webContents.send('web-level', Number(line.slice(6)) || 0)
      } else if (line.startsWith('auth ')) notify({ auth: line.slice(5, 260) })
      else notify({ event: line })
    })
    function stopped() {
      if (child === browser) {
        browser = undefined
        notify({ event: 'stopped' })
      }
    }
    child.once('error', stopped)
    child.once('close', stopped)
  }
  ipcMain.handle('connection', async (event, action, next) => {
    if (event.senderFrame !== win.webContents.mainFrame || switching)
      throw Error('Connection busy')
    switching = true
    try {
      if (action === 'select' && platforms.includes(next)) {
        if (next !== active) {
          await closeWeb()
          for (const child of win.getChildWindows()) child.destroy()
          controller.abort()
          controller = new AbortController()
          active = next
        }
        if (!browser && ['spotify', 'apple'].includes(active)) openWeb()
      } else if (action !== 'status') throw Error('Invalid connection')
      return { active, opened: !!browser }
    } finally {
      switching = false
    }
  })
  ipcMain.on('web-control', (event, key, command, values) => {
    if (
      event.senderFrame !== win.webContents.mainFrame ||
      key !== active ||
      !browser ||
      switching
    )
      return
    if (
      (command === 'search' || command === 'name') &&
      Array.isArray(values) &&
      values.length === 1 &&
      typeof values[0] === 'string'
    ) {
      const term = values[0].trim()
      if (term && term.length <= 100)
        browser.stdin.write(
          command + ' ' + Buffer.from(term).toString('base64') + '\n',
        )
      return
    }
    if (
      !Array.isArray(values) ||
      !values.every(
        (n) =>
          Number.isInteger(n) &&
          n >= 0 &&
          n <=
            ([
              'pick',
              'more',
              'choose',
              'like',
              'unlike',
              'currentMore',
            ].includes(command)
              ? 2147483647
              : 32768),
      )
    )
      return
    // wanted while somebody lets the player look for new versions
    if (command === 'places') {
      const child = browser
      void repairs(
        (text) =>
          child === browser && child.stdin.write('places ' + text + '\n'),
      )
      return
    }
    if (command === 'bounds') {
      if (values.length !== 4) return
      const [x, y, width, height] = values
      if (y < 40 || x > 100 || width > 20000 || height > 20000) return
    } else if (
      ![
        'login',
        'pick',
        'sync',
        'more',
        'manage',
        'create',
        'choose',
        'dismiss',
        'lyrics',
        'translate',
        'line',
        'previous',
        'toggle',
        'pause',
        'like',
        'unlike',
        'currentMore',
        'next',
        'volume',
        'seek',
        'home',
        'recommend',
        'back',
        'reload',
        'mute',
        'listen',
        'fade',
        'repeat',
        'shuffle',
      ].includes(command) ||
      values.length !== 1
    )
      return
    browser.stdin.write([command, ...values].join(' ') + '\n')
  })
  // WebView2 reads its proxy when it starts. A platform that is already open
  // gets a new browser with the same profile and the newly chosen proxy.
  function reproxy() {
    if (
      switching ||
      !browser ||
      !['spotify', 'apple'].includes(active) ||
      win.isDestroyed()
    )
      return
    switching = true
    void closeWeb().then(
      () => {
        switching = false
        if (
          !browser &&
          ['spotify', 'apple'].includes(active) &&
          !win.isDestroyed()
        )
          openWeb()
      },
      () => {
        switching = false
      },
    )
  }
  const stopProxy = proxy.watch(reproxy)
  win.on('closed', stopProxy)
  // Each async operation keeps the signal it started with, including pagination.
  function gate(...sources) {
    return {
      run: async (fn) => {
        if (!sources.includes(active) || switching)
          throw Error('Inactive platform')
        const signal = controller.signal
        const result = await context.run(signal, fn)
        signal.throwIfAborted()
        return result
      },
      signal: () =>
        AbortSignal.any([context.getStore(), AbortSignal.timeout(15000)]),
      /** for a long download: ends only when the platform is left */
      life: () => context.getStore(),
    }
  }
  win.on('close', (event) => {
    if (!browser || event.defaultPrevented) return
    event.preventDefault()
    switching = true
    closeWeb().then(() => win.destroy())
  })
  return gate
}
