const { app, screen } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

/* Where the window stood and how large it was, for the next start. */

const file = () => path.join(app.getPath('userData'), 'window.json')
const FIRST = { width: 1240, height: 820 }
// narrow or upright, the two halves lie one over the other
const least = { minWidth: 420, minHeight: 680 }
const same = (a, b) =>
  ['x', 'y', 'width', 'height'].every((k) => Math.abs(a[k] - b[k]) <= 2)

/** What BrowserWindow is to be opened with: as it was left, as long as it can still
    be seen and taken hold of there. */
function last() {
  let was
  try {
    was = JSON.parse(fs.readFileSync(file(), 'utf8'))
  } catch {}
  const { x, y, width, height, full } = was || {}
  if (![x, y, width, height].every(Number.isInteger))
    return { ...FIRST, ...least }
  const area = screen.getDisplayMatching({ x, y, width, height }).workArea
  const size = {
    width: Math.max(least.minWidth, Math.min(width, area.width)),
    height: Math.max(least.minHeight, Math.min(height, area.height)),
  }
  // the screen may be gone: its upper edge is what a window is moved by
  const there =
    x + size.width > area.x + 160 &&
    x < area.x + area.width - 160 &&
    y > area.y - 12 &&
    y < area.y + area.height - 80
  return { ...(there && { x, y }), ...size, ...least, show: !full }
}

/** Follows the window that was opened like this. */
function follow(win, { x, y, width, height, show }) {
  // it comes out a little larger than asked for, and in quite another size on a screen
  // of another scale
  win.setBounds({ ...(x !== undefined && { x, y }), width, height })
  // the system rounds: written down every time, it would grow with every start
  const given = win.getNormalBounds()
  let full = show === false
  if (full) win.maximize()
  let written = ''
  function keep() {
    clearTimeout(timer)
    if (win.isDestroyed() || win.isMinimized()) return
    if (!win.isFullScreen()) full = win.isMaximized()
    const now = win.getNormalBounds()
    const as = same(now, given) ? { ...now, width, height } : now
    const text = JSON.stringify({ ...as, full })
    if (text === written) return
    written = text
    try {
      fs.writeFileSync(file(), text)
    } catch {}
  }
  let timer
  const soon = () => {
    clearTimeout(timer)
    timer = setTimeout(keep, 600)
  }
  for (const event of ['resize', 'move', 'maximize', 'unmaximize'])
    win.on(event, soon)
  win.on('close', keep)
  win.on('closed', () => clearTimeout(timer))
}

module.exports = { last, follow }
