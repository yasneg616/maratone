// What desktop/preload.cjs is to Electron, for the Android app: the page finds the
// same window.media, and the desktop's code for each platform runs unchanged on
// top of ./electron.js. MainActivity.java stands behind `Native`.
import './globals.js'
import { call, frame, picked, popups } from './electron.js'
import { onUpdate, update } from './update.js'
import { tr } from '../../src/language'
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
// The lyrics over other apps (Words.java). They stay as they were left, from start to
// start, unless the system's permission for it was taken back.
const FLOATS = 'phone-words'
const states = new Set()
const floats = () => localStorage.getItem(FLOATS) === 'on' && Native.mayFloat()
function float(on) {
  localStorage.setItem(FLOATS, on ? 'on' : 'off')
  states.forEach((tell) => tell(floats()))
  // while the player is in front there is nothing to be seen of them
  if (on && !document.hidden)
    Native.say(tr('桌面歌词已打开，离开播放器后会显示在其他应用上面。'))
}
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
  phone: {
    words: (sheet) => Native.words(sheet),
    look: (look) => Native.look(look),
  },
  /** whether the network is one that is paid for by what goes over it */
  metered: () => Native.metered(),
  update,
  onUpdate,
  /** a problem that was written down, for GitHub's page in the browser */
  report: async (url) => Native.report(url),
  lyrics: {
    open(on) {
      if (on && !Native.mayFloat())
        Native.askFloat(tr('请找到 MARATONE，允许它显示在其他应用的上层。'))
      else float(on)
    },
    line() {},
    state: async () => floats(),
    onState(callback) {
      states.add(callback)
      return () => states.delete(callback)
    },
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
  command: (word, value) => commands.forEach((run) => run(word, value)),
  /** back from the system's page about apps that stand over others */
  floating(may) {
    if (may) float(true)
    else Native.say(tr('没有得到允许，桌面歌词没有打开。'))
  },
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
    // the last one goes page by page through the library, and then out of it
    let way
    for (const at of [
      '.notice-pick [data-back]',
      '.tail [data-back]',
      '.seam[data-back]',
      '.look-dim[data-back]',
      '.look [data-back]',
      '[data-back]',
    ])
      way ||= document.querySelector(at)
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
