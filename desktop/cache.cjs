// Where the temporary files are: covers and sound that were kept to save time. The
// system decides on a place, on Windows its first drive, and that may be a small one.
// Somebody can name another folder. Chromium cannot be told: it always looks beside
// the sign-ins. So what stands there is a link into that folder, made before anything
// opens it, and nothing but the temporary files moves.
const { app, dialog } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

/** Our own folder inside the one that was named: whatever else is in there is not
    ours to touch. */
const OURS = 'MARATONE Cache'
const PARTS = {
  player: 'Cache',
  netease: 'Partitions/netease-web/Cache',
  qq: 'Partitions/qq-music/Cache',
  kugou: 'Partitions/kugou-music/Cache',
}
/** The players that are pages of their own (MusicView.exe) are told. */
const PAGES = ['spotify', 'apple']

const home = () => app.getPath('userData')
const note = () => path.join(home(), 'cache-folder.json')
/** `folder` is the one that was named, `left` those that it was in before. */
let wish = { folder: '', left: [] }
/** Where they are while the program runs; empty: where the system wants them. */
let used = ''
/** the named folder was tried when the program started, and could not be used */
let missed = false

const kind = (file) => fs.lstatSync(file, { throwIfNoEntry: false })
function save() {
  fs.writeFileSync(note() + '.new', JSON.stringify(wish))
  fs.renameSync(note() + '.new', note())
}
/** Our folder in this one, if it can be written into. */
function room(folder) {
  const own = path.join(folder, OURS)
  fs.mkdirSync(own, { recursive: true })
  fs.accessSync(own, fs.constants.W_OK)
  const mark = path.join(own, '.maratone')
  fs.writeFileSync(mark, '')
  return own
}
/** Takes the link away, never what it leads to. */
function unlink(place) {
  if (kind(place)?.isSymbolicLink()) fs.unlinkSync(place)
}
function link(place, to) {
  fs.mkdirSync(to, { recursive: true })
  const there = kind(place)
  if (there?.isSymbolicLink()) {
    if (path.relative(fs.readlinkSync(place), to) === '') return
    fs.unlinkSync(place)
  } else if (there) {
    // out of the way at once, and gone in a while
    const old = place + '.old'
    fs.rmSync(old, { recursive: true, force: true })
    fs.renameSync(place, old)
    fs.rm(old, { recursive: true, force: true, maxRetries: 3 }, () => {})
  }
  fs.mkdirSync(path.dirname(place), { recursive: true })
  fs.symlinkSync(to, place, 'junction')
  // a drive of the network takes the link and then leads nowhere
  fs.readdirSync(place)
}
/** Only what we have put there ourselves. An error if the folder is not there now. */
function sweep(folder) {
  fs.readdirSync(folder)
  const own = path.join(folder, OURS)
  for (const name of [...Object.keys(PARTS), ...PAGES, '.maratone'])
    fs.rmSync(path.join(own, name), { recursive: true, force: true })
  if (kind(own)) fs.rmdirSync(own)
}

/** Before the first session is opened, and only by the one program that runs. */
exports.settle = function settle() {
  // On a Mac nothing arrived in the other folder when it was tried: most likely the
  // system lets the part of Chromium that keeps the cache write beside the sign-ins
  // only, wherever a link there leads. So the settings do not offer it.
  if (process.platform === 'darwin') return
  try {
    const saved = JSON.parse(fs.readFileSync(note(), 'utf8'))
    if (typeof saved.folder === 'string') wish.folder = saved.folder
    if (Array.isArray(saved.left))
      wish.left = saved.left.filter((f) => typeof f === 'string')
  } catch {}
  const places = Object.entries(PARTS).map(([name, place]) => [
    name,
    path.join(home(), place),
  ])
  try {
    if (wish.folder) {
      const own = room(wish.folder)
      for (const [name, place] of places) link(place, path.join(own, name))
      used = own
    }
  } catch {
    used = ''
    missed = true
  }
  if (!used)
    for (const [, place] of places)
      try {
        unlink(place)
      } catch {}
  // what lies in the folders before this one is of no use to anybody
  const left = wish.left.filter((folder) => {
    if (folder === wish.folder) return false
    try {
      sweep(folder)
      return false
    } catch {
      // not plugged in: another time
      return true
    }
  })
  if (left.length !== wish.left.length) {
    wish.left = left
    try {
      save()
    } catch {}
  }
}

/** What the program behind a page of its own has to be started with. */
exports.forPage = (name) =>
  used && {
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS: `--disk-cache-dir="${path.join(used, name)}"`,
  }

/** `at`: where they are now; `next`: where they will be the next time, if that is
    somewhere else; `lost`: the folder that was named cannot be used. */
const state = () => {
  const next = wish.folder && path.join(wish.folder, OURS)
  const moves = next !== used
  return {
    at: used || home(),
    own: !!wish.folder,
    next: moves && !missed ? next || home() : '',
    lost: moves && missed,
  }
}
function name(folder) {
  if (folder === wish.folder) return state()
  if (wish.folder && !wish.left.includes(wish.folder))
    wish.left.push(wish.folder)
  wish.folder = folder
  missed = false
  save()
  return state()
}
exports.actions = (win) => ({
  where: state,
  /** Asks in the system's dialog. A folder that cannot be written into is an error. */
  async move() {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, {
      properties: ['openDirectory', 'createDirectory'],
    })
    if (canceled || !filePaths[0]) return state()
    // our own folder was picked: the one around it is meant
    const [picked] = filePaths
    const folder =
      path.basename(picked) === OURS ? path.dirname(picked) : picked
    room(folder)
    return name(folder)
  },
  back: () => name(''),
})
