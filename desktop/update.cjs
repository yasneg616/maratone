// New versions, from the releases on GitHub. The page only sees where things
// stand and says "check", "load", "stop", "restart": which address is asked and
// which file is written is settled here.
//
// The portable exe can be replaced: the new one is loaded next to it and checked
// against the release's SHA256SUMS.txt. Until this program has ended its file is
// locked, so a small helper (native/Swap.cs) that outlives it changes the two.
// Every other build (a folder, Linux, macOS) only gets the way to the download
// page.
const { app, ipcMain, session, shell } = require('electron')
const { spawn } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const REPO = 'yasneg616/maratone'
const HOME = 'https://github.com/' + REPO
const FILE = 'MARATONE.exe'
const HELPER = path.join(__dirname, '../native/out/Swap.exe')
/** The helper could not do it, and has opened the old one again. */
const FAILED = '--update-failed'
const LIMIT = 500 * 1024 * 1024
/** no byte for so long: the connection is dead */
const PATIENCE = 30000

const parts = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number)
/** Whether version `a` came after `b`. */
function newer(a, b) {
  const [x, y] = [parts(a), parts(b)]
  if (!x || !y) return false
  const at = x.findIndex((n, i) => n !== y[i])
  return at >= 0 && x[at] > y[at]
}
/** The checksum that a SHA256SUMS.txt gives for a file. */
const sumOf = (text, file) =>
  text
    .split(/\r?\n/)
    .map((line) => /^([0-9a-f]{64}) [ *](.+)$/i.exec(line.trim()))
    .find((m) => m?.[2] === file)?.[1]
    .toLowerCase()

module.exports = function updates(win) {
  // a store of its own, in memory: no account's cookies go to GitHub
  const store = session.fromPartition('update')
  store.setPermissionRequestHandler((_, __, reply) => reply(false))
  const exe =
    process.platform === 'win32' ? process.env.PORTABLE_EXECUTABLE_FILE : ''
  const place = exe && fs.existsSync(exe) ? exe : ''
  let state = {
    version: app.getVersion(),
    can: place ? 'replace' : 'page',
    phase: 'idle',
    ...(process.argv.includes(FAILED) && { phase: 'failed', error: 'folder' }),
  }
  let job
  /** the new exe, whole and checked, still under its own name */
  let ready = ''
  const helper = path.join(app.getPath('userData'), 'Swap.exe')

  function tell(next) {
    state = { ...state, error: undefined, ...next }
    if (!win.isDestroyed()) win.webContents.send('update-state', state)
    return state
  }
  const get = (url, headers, signal) =>
    store.fetch(url, {
      headers,
      credentials: 'omit',
      cache: 'no-store',
      signal: signal || AbortSignal.timeout(20000),
    })
  async function latest() {
    const res = await get(
      'https://api.github.com/repos/' + REPO + '/releases/latest',
      { Accept: 'application/vnd.github+json' },
    )
    if (res.ok) {
      const { tag_name: tag, body } = await res.json()
      return { tag, notes: typeof body === 'string' ? body : '' }
    }
    // GitHub counts the questions per address, and behind a proxy many people
    // share one; the feed is not counted
    const feed = await get(HOME + '/releases.atom')
    if (!feed.ok) throw Error('offline')
    const tag = (await feed.text()).match(/\/releases\/tag\/(v[\d.]+)"/)?.[1]
    return { tag, notes: '' }
  }

  async function check() {
    if (['checking', 'loading', 'ready'].includes(state.phase)) return state
    tell({ phase: 'checking' })
    try {
      const { tag, notes } = await latest()
      if (!parts(tag)) throw Error('offline')
      if (!newer(tag, state.version))
        return tell({ phase: 'latest', next: undefined, notes: undefined })
      return tell({
        phase: 'found',
        next: tag.replace(/^v/, ''),
        notes: notes.slice(0, 6000),
      })
    } catch {
      return tell({ phase: 'failed', error: 'offline' })
    }
  }

  // what the disk says, rather than the network
  const disk = {
    ENOSPC: 'space',
    EACCES: 'folder',
    EPERM: 'folder',
    EBUSY: 'folder',
    EROFS: 'folder',
    EISDIR: 'folder',
  }

  /** What a load that broke off has left is gone on with: the checksum at the
      end tells whether the two halves belong together. */
  async function fetchFile(url, file, signal) {
    let have = fs.existsSync(file) ? fs.statSync(file).size : 0
    const quiet = new AbortController()
    let alarm
    const listen = () => {
      clearTimeout(alarm)
      alarm = setTimeout(() => quiet.abort(), PATIENCE)
    }
    listen()
    let out
    try {
      const res = await get(
        url,
        have ? { Range: 'bytes=' + have + '-' } : {},
        AbortSignal.any([signal, quiet.signal]),
      )
      // nothing left to ask for
      if (res.status === 416) return
      if (!res.ok) throw Error('offline')
      if (res.status !== 206) have = 0
      const size = have + (Number(res.headers.get('content-length')) || 0)
      if (size > LIMIT) throw Error('damaged')
      const { bavail, bsize } = await fs.promises.statfs(path.dirname(file))
      if (bavail * bsize < size - have + 32 * 1024 * 1024) throw Error('space')
      out = await fs.promises.open(file, have ? 'a' : 'w')
      const reader = res.body.getReader()
      let told = 0
      for (;;) {
        const { done, value } = await reader.read()
        if (done) break
        listen()
        await out.write(value)
        have += value.length
        if (have > LIMIT) throw Error('damaged')
        if (Date.now() - told > 200) {
          told = Date.now()
          tell({ phase: 'loading', got: have, size })
        }
      }
      if (size && have < size) throw Error('offline')
    } finally {
      clearTimeout(alarm)
      await out?.close()
    }
  }
  async function sum(file) {
    const hash = createHash('sha256')
    for await (const chunk of fs.createReadStream(file)) hash.update(chunk)
    return hash.digest('hex')
  }

  async function load() {
    if (!place || !state.next || job || state.phase === 'ready') return state
    const from = HOME + '/releases/download/v' + state.next + '/'
    const file = place + '.' + state.next + '.part'
    const mine = (job = new AbortController())
    tell({ phase: 'loading', got: 0, size: 0 })
    try {
      // before anything is loaded: may this folder be written to at all?
      try {
        fs.closeSync(fs.openSync(file, 'a'))
      } catch {
        throw Error('folder')
      }
      const res = await get(from + 'SHA256SUMS.txt')
      const want = res.ok && sumOf(await res.text(), FILE)
      if (!want) throw Error('offline')
      await fetchFile(from + FILE, file, mine.signal)
      if ((await sum(file)) !== want) {
        fs.rmSync(file, { force: true })
        throw Error('damaged')
      }
      mine.signal.throwIfAborted()
      // this program's own folder is gone as soon as it has ended
      fs.copyFileSync(HELPER, helper)
      ready = file
      return tell({ phase: 'ready' })
    } catch (error) {
      if (mine.signal.aborted) return tell({ phase: 'found' })
      const known = ['folder', 'space', 'damaged'].includes(error?.message)
      return tell({
        phase: 'failed',
        error: known ? error.message : disk[error?.code] || 'offline',
      })
    } finally {
      job = undefined
    }
  }

  let again = false
  function restart() {
    if (!ready) return state
    again = true
    app.quit()
    return state
  }
  app.on('will-quit', () => {
    job?.abort()
    // the restart may have been left for later: this is later
    if (!ready) return
    const env = Object.fromEntries(
      Object.entries(process.env).filter(
        ([name]) => !name.startsWith('PORTABLE_EXECUTABLE'),
      ),
    )
    const args = process.argv.slice(1).filter((arg) => arg !== FAILED)
    spawn(helper, [ready, place, again ? '1' : '0', ...args], {
      cwd: path.dirname(place),
      detached: true,
      stdio: 'ignore',
      env,
    })
      .on('error', () => {})
      .unref()
  })

  /** What earlier updates left next to the exe. Only names made up here. */
  function sweep() {
    const dir = path.dirname(place)
    const name = path.basename(place)
    for (const file of fs.readdirSync(dir)) {
      if (!file.startsWith(name + '.')) continue
      const rest = file.slice(name.length + 1)
      const version = rest.endsWith('.part') && rest.slice(0, -5)
      if (rest === 'old' || (parts(version) && !newer(version, state.version)))
        fs.rmSync(path.join(dir, file), { force: true })
    }
  }
  if (place)
    setTimeout(() => {
      try {
        sweep()
      } catch {
        // the last one is still closing: next time
      }
    }, 12000).unref()

  const actions = {
    state: () => state,
    check,
    load: () => {
      void load()
      return state
    },
    stop: () => {
      job?.abort()
      return state
    },
    restart,
    page: () => {
      void shell.openExternal(
        HOME + '/releases/' + (state.next ? 'tag/v' + state.next : 'latest'),
      )
      return state
    },
  }
  ipcMain.handle('update', (event, action) => {
    if (
      event.senderFrame !== win.webContents.mainFrame ||
      !Object.hasOwn(actions, action)
    )
      throw Error('Invalid action')
    return actions[action]()
  })
}
module.exports.newer = newer
module.exports.sumOf = sumOf
