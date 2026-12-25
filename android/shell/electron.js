// The part of Electron that the desktop's code for the platforms uses.
const handlers = {}
export const frame = {}
export const ipcMain = {
  handle: (channel, handler) => (handlers[channel] = handler),
}
export const call = async (channel, ...args) =>
  handlers[channel]({ senderFrame: frame }, ...args)

/** Where files.js keeps what is the player's own. */
export const app = { getPath: () => '/home' }
let asked
export const dialog = {
  showOpenDialog: () =>
    new Promise((done) => {
      picked('')
      asked = done
      Native.pick()
    }),
}
/** What was chosen in the system's dialog, or nothing. */
export function picked(folder) {
  asked?.({ canceled: !folder, filePaths: [folder] })
  asked = undefined
}
/** A page reads pictures in its own time, so all of this comes later. */
export const nativeImage = {
  async createFromBuffer(bytes) {
    const file = new Blob([bytes])
    const read = async (size) => {
      const image = await createImageBitmap(file, size)
      const { width, height } = image
      return { image, width, height }
    }
    const { image, width, height } = await read().catch(() => ({}))
    // it would lie in the memory until somebody tidies up
    image?.close()
    return {
      isEmpty: () => !image,
      getSize: () => ({ width, height }),
      resize: ({ width }) => ({
        async toJPEG(quality) {
          const small = await read({
            resizeWidth: width,
            resizeQuality: 'high',
          })
          const paper = document.createElement('canvas')
          paper.width = small.width
          paper.height = small.height
          paper.getContext('2d').drawImage(small.image, 0, 0)
          small.image.close()
          const out = await new Promise((done) =>
            paper.toBlob(done, 'image/jpeg', quality / 100),
          )
          return new Uint8Array(await out.arrayBuffer())
        },
      }),
    }
  },
}

let count = 0
/** A page may not set a Referer or read another site's answer, so MainActivity
    makes the request and streams the answer back under the page's own address. */
const ask = (url, options = {}) =>
  fetch('/net/' + ++count, {
    signal: options.signal,
    cache: 'no-store',
    headers: {
      'x-url': encodeURIComponent(url),
      'x-method': options.method || 'GET',
      'x-headers': encodeURIComponent(JSON.stringify(options.headers || {})),
      'x-body': encodeURIComponent(options.body || ''),
      'x-cookies': options.credentials === 'include' ? '1' : '0',
      'x-follow': options.redirect === 'error' ? '0' : '1',
    },
  })
export async function reach(url, options) {
  const res = await ask(url, options)
  if (res.headers.has('x-failed')) throw TypeError('Failed to fetch')
  return res
}
export const net = {
  /** Only what desktop/links.cjs wants to know: does an address lead on to
      another one, and to which? */
  request({ url }) {
    const told = {}
    const stopped = new AbortController()
    return {
      on: (event, callback) => (told[event] = callback),
      abort: () => stopped.abort(),
      end: () =>
        ask(url, { redirect: 'error', signal: stopped.signal }).then((res) => {
          const to = res.headers.get('x-location')
          if (to) told.redirect(302, 'GET', to)
          else if (res.headers.has('x-failed'))
            told.error(TypeError('Failed to fetch'))
          else told.response(res)
        }, told.error),
    }
  },
}
const watched = new Map()
/** One jar for the whole app; no two platforms share a domain. */
export const session = {
  fromPartition(name) {
    const site = name.includes('netease')
      ? '163.com'
      : name.includes('kugou')
        ? 'kugou.com'
        : 'qq.com'
    return {
      site,
      setPermissionRequestHandler() {},
      fetch: reach,
      async clearStorageData() {
        Native.forget(site)
      },
      cookies: {
        async get({ name, url }) {
          return Native.cookies(url)
            .split('; ')
            .map((pair) => {
              const at = pair.indexOf('=')
              return { name: pair.slice(0, at), value: pair.slice(at + 1) }
            })
            .filter((cookie) => cookie.name === name)
        },
        async flushStore() {
          Native.flush()
        },
        // the phone's jar does not tell of a change: it is looked into again
        on(_, callback) {
          watched.set(callback, setInterval(callback, 1000))
        },
        off(_, callback) {
          clearInterval(watched.get(callback))
          watched.delete(callback)
        },
      },
    }
  },
}

export const popups = new Set()
/** A platform's own sign-in page, in a web view that cannot reach `Native`. */
export class BrowserWindow {
  webContents = { setWindowOpenHandler() {}, on() {} }
  #site
  #ended
  #open = true
  constructor({ webPreferences }) {
    this.#site = webPreferences.session.site
    popups.add(this)
  }
  once(event, callback) {
    if (event === 'closed') this.#ended = callback
  }
  async loadURL(url) {
    // what a phone gets at these addresses has no way to sign in, or only a code
    // to scan, which it cannot do to itself; NetEase would first ask the phone
    // company who this is, and only goes on to a text message when that fails
    const phone = {
      '163.com': 'https://music.163.com/m/login?forceCaptchaLogin=1',
      'kugou.com':
        'https://login-user.kugou.com/login/?appid=1014&ref=https://www.kugou.com/reg/web/&redirect_uri=https://staticssl.kugou.com/common/html/login/regok.htm',
      // now and then the old address shows a phone nothing but a key that opens the QQ
      // app, which cannot bring anybody back here; this one has a code and a password
      'qq.com': 'https://y.qq.com/n/ryqq_v2/profile',
    }
    // where the sign-in may lead to. NetEase's by QQ is left out: on a phone it
    // needs the QQ app, and its cookies would pass for an account of QQ Music.
    const through = { '163.com': ['weibo.com', 'weibo.cn', 'sina.com.cn'] }
    Native.open(
      phone[this.#site] || url,
      [this.#site, ...(through[this.#site] || [])].join(' '),
    )
  }
  setTitle() {}
  isDestroyed() {
    return !this.#open
  }
  close() {
    if (this.#open) Native.shut()
  }
  gone() {
    this.#open = false
    popups.delete(this)
    this.#ended?.()
  }
}
