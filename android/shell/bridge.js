// What desktop/preload.cjs is to Electron, for the Android app: the page finds the
// same window.media, and the desktop's code for each platform runs unchanged on
// top of ./electron.js. MainActivity.java stands behind `Native`.
import './globals.js'
import { call, frame, picked, popups } from './electron.js'
import { onUpdate, update } from './update.js'
import registerCloud from '../../desktop/netease.cjs'
import registerQQ from '../../desktop/qq.cjs'
import registerKuGou from '../../desktop/kugou.cjs'
import registerLibrary from '../../desktop/library.cjs'

const platforms = ['cloud', 'qq', 'kugou']
let active
const lives = {}

/** Leaving a platform ends its requests; they stay ended until it is back. */
function select(next) {
  if (next === active) return
  lives[active]?.abort()
  popups.forEach((popup) => popup.close())
  active = next
  lives[next] = new AbortController()
}
function gate(source) {
  const life = () => lives[source].signal
  return {
    async run(fn) {
      if (source !== active) throw Error('Inactive platform')
      const signal = life()
      const result = await fn()
      signal.throwIfAborted()
      return result
    },
    signal: () => AbortSignal.any([life(), AbortSignal.timeout(15000)]),
    life,
  }
}
const readers = new Set()
const win = {
  isDestroyed: () => false,
  webContents: {
    mainFrame: frame,
    /** only one thing is ever sent: how far the reading of a folder is */
    send: (_, state) => readers.forEach((tell) => tell(state)),
  },
}
registerCloud(win, gate('cloud'))
registerQQ(win, gate('qq'))
registerKuGou(win, gate('kugou'))
registerLibrary(win)

// What became of the page before this one, if it did not end by itself
// (MainActivity.java). This one goes on at once, without the opening.
const gone = decodeURIComponent(location.hash.slice(1))
if (gone) {
  history.replaceState(null, '', location.pathname)
  sessionStorage.setItem('opened', '1')
}

const commands = new Set()
const never = () => () => {}
const none = async () => {
  throw Error('Not on Android')
}
window.media = {
  os: 'android',
  gone,
  async connection(action, next) {
    if (action === 'select' && platforms.includes(next)) select(next)
    else if (action !== 'status') throw Error('Invalid connection')
    return { active, opened: false }
  },
  webControl() {},
  onConnection: never,
  onSound: never,
  onLevel: never,
  twin: none,
  session: none,
  cloud: (action, id, options) => call('netease', action, id, options),
  qq: (action, id, options, info) =>
    call('qq-music', action, id, options, info),
  kugou: (action, id, options, info) =>
    call('kugou-music', action, id, options, info),
  async library(action, id) {
    const out = await call('library', action, id)
    // the right to read a folder goes back to the system with it
    if (action === 'remove')
      Native.keep(JSON.stringify(out.map((folder) => folder.path)))
    return out
  },
  onLibrary(callback) {
    readers.add(callback)
    return () => readers.delete(callback)
  },
  /** for the notification and the keys of a headset */
  now: (song) => Native.now(JSON.stringify(song)),
  /** whether the network is one that is paid for by what goes over it */
  metered: () => Native.metered(),
  update,
  onUpdate,
  /** a problem that was written down, for GitHub's page in the browser */
  report: async (url) => Native.report(url),
  lyrics: {
    open() {},
    line() {},
    state: async () => false,
    onState: never,
    onCommand(callback) {
      commands.add(callback)
      return () => commands.delete(callback)
    },
  },
}

// The whole screen is the activity's to give, not the page's.
let full = null
function screen(element) {
  full = element
  Native.immersive(!!element)
  document.dispatchEvent(new Event('fullscreenchange'))
}
Object.defineProperty(document, 'fullscreenElement', { get: () => full })
Element.prototype.requestFullscreen = async function () {
  screen(this)
}
document.exitFullscreen = async () => {
  if (full) screen(null)
}

/** Called by MainActivity. */
window.shell = {
  command: (word) => commands.forEach((run) => run(word)),
  closed: () => popups.forEach((popup) => popup.gone()),
  folder: picked,
  /** The back key: closes what lies on top. False when there is nothing left. */
  back() {
    const dialog = [...document.querySelectorAll('dialog[open]')].at(-1)
    if (dialog) {
      // what Escape does to it on a keyboard
      if (dialog.dispatchEvent(new Event('cancel', { cancelable: true })))
        dialog.close()
      return true
    }
    const search = document.querySelector('.global.open input')
    if (search) {
      search.blur()
      return true
    }
    const way =
      document.querySelector('.tail [data-back]') ||
      document.querySelector('.seam[data-back]') ||
      // page by page through the library, and then out of it
      document.querySelector('.cloud [data-back]') ||
      document.querySelector('[data-back]')
    way?.click()
    return !!way
  },
}
document.documentElement.dataset.os = 'android'
// a tablet can have one (see android-hover in android/vite.config.mjs)
for (const event of ['pointerover', 'pointerdown'])
  addEventListener(
    event,
    ({ pointerType }) =>
      document.documentElement.classList.toggle(
        'mouse',
        pointerType === 'mouse',
      ),
    true,
  )
