// 桌面歌词: a transparent, frameless, always-on-top window that shows the
// line being sung. The player window feeds it lines; the lyrics window can
// only report where the mouse is (so it can pass clicks through), have itself
// dragged, and close.
const { app, BrowserWindow, ipcMain, screen } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const W = 1040
// room for both lines at their largest; the words stand at its foot
const H = 290
// what it was up to v0.8.5
const LOW = 230
/** top, middle or bottom, and left, centre or right */
const SPOT = /^[tmb][lcr]$/
const windows = process.platform === 'win32'
const colour = (v, fallback) =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback
const text = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '')

function clean(line) {
  if (!line || typeof line !== 'object') return
  return {
    key: text(line.key, 400),
    text: text(line.text, 300),
    sub: text(line.sub, 300),
    title: text(line.title, 200),
    artist: text(line.artist, 200),
    node: text(line.node, 8),
    code: text(line.code, 4),
    color: colour(line.color, '#c4ef1c'),
    on: colour(line.on, '#151517'),
    playing: line.playing === true,
    quick: line.quick === true,
    can: {
      prev: line.can?.prev === true,
      toggle: line.can?.toggle === true,
      next: line.can?.next === true,
    },
  }
}

module.exports = function lyrics(win) {
  const file = path.join(app.getPath('userData'), 'lyrics-window.json')
  let pane = null
  let last = null

  /** The edge or corner it was put at: the words keep to that side of the window. */
  let spot = ''
  /** About where the words are in a window at this place. */
  const words = ({ x, y }) => ({
    x: Math.round(x + ({ l: 200, r: W - 200 }[spot[1]] ?? W / 2)),
    y: Math.round(y + ({ t: 60, b: H - 60 }[spot[0]] ?? H / 2)),
  })
  function there(display) {
    const { x, y, width, height } = display.workArea
    return {
      x: Math.round(x + (width - W) * { l: 0, c: 0.5, r: 1 }[spot[1]]),
      y: Math.round(y + (height - H) * { t: 0, m: 0.5, b: 1 }[spot[0]]),
    }
  }
  function left() {
    try {
      const at = JSON.parse(fs.readFileSync(file, 'utf8'))
      const { x, y: top, h = LOW } = at
      const y = top + h - H
      spot = SPOT.test(at.spot) ? at.spot : ''
      if (Number.isInteger(x) && Number.isInteger(y)) return { x, y }
    } catch {}
  }
  // Where it was left, if that is still on a screen; else where it was put, or bottom
  // centre.
  function place() {
    const at = left()
    if (at) {
      const { x, y } = words(at)
      const area = screen.getDisplayNearestPoint({ x, y }).workArea
      if (
        x > area.x &&
        x < area.x + area.width &&
        y >= area.y &&
        y < area.y + area.height
      )
        return at
    }
    if (spot) return there(screen.getPrimaryDisplay())
    const area = screen.getPrimaryDisplay().workArea
    return {
      x: Math.round(area.x + (area.width - W) / 2),
      y: area.y + area.height - H - 24,
    }
  }
  // Clicks fall through to what is under the words. Linux cannot tell where the
  // mouse is then, so the keys would never be reached: there the window takes them.
  function through(on) {
    if (process.platform === 'linux') return
    pane.setIgnoreMouseEvents(on, { forward: !windows })
    clearInterval(watch)
    seen = undefined
    if (windows && on) watch = setInterval(look, 50)
  }
  // Windows would tell the page of the mouse as well (`forward`), but by messages in
  // the queue that every window of the player is moved by: a window that was being
  // dragged took a place in the lyrics for one on the screen, and jumped there and
  // back for as long as the mouse was over them. So the page is told from here.
  let watch
  let seen
  function look() {
    const { x, y } = screen.getCursorScreenPoint()
    const at = pane.getBounds()
    const on = [x - at.x, y - at.y]
    const over =
      on[0] >= 0 && on[1] >= 0 && on[0] < at.width && on[1] < at.height
    const now = over ? on : null
    if (String(now) === seen) return
    seen = String(now)
    pane.webContents.send('lyrics:mouse', now)
  }
  function save(own) {
    const [x, y] = own.getPosition()
    keep({ x, y })
  }
  const keep = ({ x, y }) =>
    fs.writeFile(file, JSON.stringify({ x, y, h: H, spot }), () => {})
  function tell() {
    if (!win.isDestroyed()) win.webContents.send('lyrics:state', !!pane)
  }
  function open() {
    if (pane) return
    pane = new BrowserWindow({
      ...place(),
      width: W,
      height: H,
      frame: false,
      transparent: true,
      backgroundColor: '#00000000',
      hasShadow: false,
      resizable: false,
      maximizable: false,
      minimizable: false,
      fullscreenable: false,
      skipTaskbar: true,
      focusable: false,
      alwaysOnTop: true,
      show: false,
      title: 'MARATONE 桌面歌词',
      webPreferences: {
        preload: path.join(__dirname, 'lyrics-preload.cjs'),
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    const own = pane
    own.setAlwaysOnTop(true, 'screen-saver')
    // over full screen films too, without a second icon in the Dock
    if (process.platform === 'darwin')
      own.setVisibleOnAllWorkspaces(true, {
        visibleOnFullScreen: true,
        skipTransformProcessType: true,
      })
    through(true)
    own.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    own.webContents.on('will-navigate', (e) => e.preventDefault())
    own.once('ready-to-show', () => own.showInactive())
    own.on('moved', () => save(own))
    own.on('closed', () => {
      if (pane === own) pane = null
      clearInterval(watch)
      grip = undefined
      tell()
    })
    own.loadFile(path.join(__dirname, '../dist/index.html'), {
      hash: 'lyrics',
    })
    tell()
  }

  const fromPlayer = (e) => e.senderFrame === win.webContents.mainFrame
  // On the screen where the words are now, or would be.
  ipcMain.on('lyrics:place', (e, to) => {
    if (!fromPlayer(e) || !SPOT.test(to)) return
    const [x, y] = pane ? pane.getPosition() : []
    const now = pane ? { x, y } : left()
    const display = now
      ? screen.getDisplayNearestPoint(words(now))
      : screen.getPrimaryDisplay()
    spot = to
    const at = there(display)
    pane?.setBounds({ ...at, width: W, height: H })
    keep(at)
  })
  const fromPane = (e) => !!pane && e.senderFrame === pane.webContents.mainFrame
  ipcMain.handle('lyrics:state', (e) => fromPlayer(e) && !!pane)
  ipcMain.on('lyrics:open', (e, on) => {
    if (on === true && fromPlayer(e)) open()
    else if (on === false && (fromPlayer(e) || fromPane(e))) pane?.close()
  })
  ipcMain.on('lyrics:line', (e, line) => {
    if (!fromPlayer(e)) return
    const next = clean(line)
    if (!next) return
    last = next
    pane?.webContents.send('lyrics:line', next)
  })
  // the page asks once it listens; until then a line would be lost
  ipcMain.on('lyrics:ready', (e) => {
    if (fromPane(e) && last) pane.webContents.send('lyrics:line', last)
  })
  // transport keys: only these three words reach the player window
  ipcMain.on('lyrics:command', (e, command) => {
    if (
      fromPane(e) &&
      ['prev', 'toggle', 'next'].includes(command) &&
      !win.isDestroyed()
    )
      win.webContents.send('lyrics:command', command)
  })
  ipcMain.on('lyrics:hit', (e, on) => {
    if (fromPane(e)) through(on !== true)
  })
  // The page asks to follow the mouse while it is held. Were the words a title bar
  // instead, the mouse would belong to the system there and be gone for the page:
  // it would let the clicks fall through, find the mouse again, and so on.
  let grip
  ipcMain.on('lyrics:drag', (e, on) => {
    if (!fromPane(e)) return
    const at = screen.getCursorScreenPoint()
    if (on !== true) {
      if (grip) save(pane)
      grip = undefined
    } else if (!grip) {
      const [x, y] = pane.getPosition()
      grip = { x: x - at.x, y: y - at.y }
    } else
      pane.setBounds({
        x: at.x + grip.x,
        y: at.y + grip.y,
        // said again: between screens of two scales it would grow
        width: W,
        height: H,
      })
  })
  win.on('closed', () => {
    if (pane && !pane.isDestroyed()) pane.destroy()
  })
}
