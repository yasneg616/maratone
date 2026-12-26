// The music folders of this computer. The page only ever names a folder or a song
// by its number: which folders there are is decided in the system's own dialog,
// and nothing in them is written, moved or deleted.
const { app, dialog, ipcMain, nativeImage } = require('electron')
const { createHash } = require('node:crypto')
const fs = require('node:fs/promises')
const path = require('node:path')
const { pathToFileURL } = require('node:url')
const { tags, guess, kinds } = require('./tags.cjs')

/** what this player cannot decode: counted, so that nobody looks for them */
const others = new Set(
  '.ape .wma .dsf .dff .tta .wv .tak .aif .aiff .mka .ncm .qmc0 .qmc3 .qmcflac .mflac .mgg .kgm .kwm'.split(
    ' ',
  ),
)
const fronts = /^(cover|folder|front|album|albumart)\.(jpe?g|png|webp)$/i
const MOST = 30000
/** changes when the tags are read in another way: then all are read once more */
const VERSION = 1

const digest = (data) => createHash('sha1').update(data).digest('hex')
const windows = process.platform === 'win32'
/** Below zero, so that no platform's song has the same number. */
const number = (file) =>
  -1 - parseInt(digest(windows ? file.toLowerCase() : file).slice(0, 12), 16)
const inside = (folder, file) => {
  const way = path.relative(folder, file)
  return !!way && !way.startsWith('..') && !path.isAbsolute(way)
}

module.exports = function library(win) {
  const home = app.getPath('userData')
  const covers = path.join(home, 'covers')
  const notes = path.join(home, 'music-folders.json')
  const index = path.join(home, 'music-index.json')
  const load = async (file, none) => {
    try {
      return JSON.parse(await fs.readFile(file, 'utf8'))
    } catch {
      return none
    }
  }
  /** Whole or not at all: the old one stays until the new one is written. */
  async function save(file, data) {
    await fs.writeFile(file + '.new', JSON.stringify(data))
    await fs.rename(file + '.new', file)
  }
  let folders = []
  /** path → what its tags say, and when that was read */
  let known = new Map()
  /** number → path */
  const paths = new Map()
  const ready = (async () => {
    const saved = await load(notes, [])
    folders = Array.isArray(saved)
      ? saved.filter((f) => typeof f === 'string')
      : []
    const old = await load(index, {})
    if (old.version === VERSION) known = new Map(Object.entries(old.files))
    for (const file of known.keys()) paths.set(number(file), file)
  })()
  const list = () =>
    folders.map((folder) => ({
      id: number(folder),
      name: path.basename(folder) || folder,
      path: folder,
      count: [...known.keys()].filter((file) => inside(folder, file)).length,
    }))

  /** All music under a folder. Links are not followed: they can go in circles. */
  async function find(folder) {
    const files = []
    const fronted = new Map()
    let refused = 0
    async function walk(dir, top) {
      let entries
      try {
        entries = await fs.readdir(dir, { withFileTypes: true })
      } catch (error) {
        if (top) throw error
        return
      }
      for (const entry of entries) {
        const at = path.join(dir, entry.name)
        if (entry.isDirectory()) {
          if (!/^[.$]/.test(entry.name)) await walk(at)
        } else if (entry.isFile() && !entry.name.startsWith('.')) {
          const ending = path.extname(entry.name).toLowerCase()
          if (Object.hasOwn(kinds, ending)) {
            if (files.length < MOST) files.push(at)
          } else if (others.has(ending)) refused++
          else if (fronts.test(entry.name)) fronted.set(dir, at)
        }
      }
    }
    await walk(folder, true)
    return { files, fronted, refused }
  }
  /** Songs of one album carry the same picture; it is kept once. */
  async function keep(picture) {
    // on a phone some of this takes its time (android/shell/electron.js)
    const name = (await digest(picture)) + '.jpg'
    const file = path.join(covers, name)
    try {
      await fs.access(file)
      return name
    } catch {}
    let data = picture
    const image = await nativeImage.createFromBuffer(Buffer.from(picture))
    if (image.isEmpty()) return
    // a plain picture is a small file and may still take a lot of room when it is shown
    const { width, height } = image.getSize()
    if (picture.length > 300000 || Math.min(width, height) > 1500) {
      const part = Math.min(1, 1000 / Math.min(width, height))
      data = await image.resize({ width: Math.round(width * part) }).toJPEG(88)
    }
    await fs.mkdir(covers, { recursive: true })
    await fs.writeFile(file, data)
    return name
  }
  async function look(file) {
    const { mtimeMs, size } = await fs.stat(file)
    const old = known.get(file)
    if (old?.mtime === mtimeMs && old.size === size) return
    const { picture, lyrics, ...rest } = await tags(file)
    const cover = picture?.length ? await keep(picture) : undefined
    known.set(file, { mtime: mtimeMs, size, ...rest, cover })
    paths.set(number(file), file)
    return true
  }
  /** Forgets what is in no folder any more, and the pictures of that. */
  async function tidy() {
    for (const file of known.keys())
      if (!folders.some((folder) => inside(folder, file))) known.delete(file)
    const used = new Set([...known.values()].map((song) => song.cover))
    for (const name of await fs.readdir(covers).catch(() => []))
      if (!used.has(name)) await fs.rm(path.join(covers, name), { force: true })
  }
  const store = () =>
    save(index, { version: VERSION, files: Object.fromEntries(known) })

  const names = new Intl.Collator('zh-CN', { numeric: true })
  function song(file, front) {
    const { title, artist, album, duration, cover } = known.get(file)
    return {
      id: number(file),
      file: pathToFileURL(file).href,
      title,
      artist: artist || '',
      artists: artist ? [{ id: 0, name: artist }] : [],
      album: album ? { id: 0, name: album } : undefined,
      cover: cover
        ? pathToFileURL(path.join(covers, cover)).href
        : front && pathToFileURL(front).href,
      duration: duration || 0,
      vip: false,
    }
  }
  const scans = new Map()
  async function scan(folder) {
    const id = number(folder)
    let found
    try {
      found = await find(folder)
    } catch {
      // the disk is not there just now: nothing about it is forgotten
      return { songs: [], refused: 0, missing: true }
    }
    const { files, fronted, refused } = found
    let done = 0
    let told = Date.now()
    let fresh = false
    const queue = files.slice()
    const work = async () => {
      for (let file = queue.shift(); file; file = queue.shift()) {
        try {
          if (await look(file)) fresh = true
        } catch {
          // gone since the folder was read
          known.delete(file)
        }
        done++
        if (Date.now() - told > 120 && !win.isDestroyed()) {
          told = Date.now()
          win.webContents.send('library-state', {
            id,
            done,
            total: files.length,
          })
        }
      }
    }
    await Promise.all(Array.from({ length: 6 }, work))
    const here = new Set(files)
    for (const file of known.keys())
      if (inside(folder, file) && !here.has(file)) {
        known.delete(file)
        fresh = true
      }
    if (fresh) {
      await tidy()
      await store()
    }
    const rows = files.filter((file) => known.has(file))
    const place = (file) => {
      const { disc = 1, track = 0 } = known.get(file)
      return disc * 10000 + track
    }
    rows.sort(
      (a, b) =>
        names.compare(path.dirname(a), path.dirname(b)) ||
        place(a) - place(b) ||
        names.compare(a, b),
    )
    return {
      songs: rows.map((file) => song(file, fronted.get(path.dirname(file)))),
      refused,
      missing: false,
    }
  }

  const actions = {
    folders: list,
    /** Asks in the system's dialog; says which folders there are then. */
    async add() {
      const { canceled, filePaths } = await dialog.showOpenDialog(win, {
        properties: ['openDirectory', 'multiSelections'],
      })
      if (canceled) return list()
      for (const folder of filePaths)
        if (!folders.some((f) => number(f) === number(folder)))
          folders.push(folder)
      await save(notes, folders)
      return list()
    },
    /** Takes a folder off the list. What is in it stays as it is. */
    async remove(id) {
      folders = folders.filter((folder) => number(folder) !== id)
      await save(notes, folders)
      await tidy()
      await store()
      return list()
    },
    scan(id) {
      const folder = folders.find((f) => number(f) === id)
      if (!folder) throw Error('Unknown folder')
      // asked for twice, it is read once
      if (!scans.has(id))
        scans.set(
          id,
          scan(folder).finally(() => scans.delete(id)),
        )
      return scans.get(id)
    },
    /** The .lrc beside the song, else the words in its tags. */
    async lyrics(id) {
      const file = paths.get(id)
      if (!file) return { original: '', translated: '' }
      const { dir, name } = path.parse(file)
      let words
      for (const ending of ['.lrc', '.LRC', '.Lrc'])
        try {
          words ??= guess(await fs.readFile(path.join(dir, name + ending)))
        } catch {}
      return split(words ?? (await tags(file)).lyrics ?? '')
    },
  }
  ipcMain.handle('library', async (event, action, id) => {
    if (
      event.senderFrame !== win.webContents.mainFrame ||
      !Object.hasOwn(actions, action) ||
      (id !== undefined && !Number.isSafeInteger(id))
    )
      throw Error('Invalid action')
    await ready
    return actions[action](id)
  })
}

/** Two lines at the same time are a line and what it means. */
function split(words) {
  const original = []
  const translated = []
  const seen = new Set()
  for (const line of words.replace(/\r\n?/g, '\n').split('\n')) {
    const at = line.match(/^(?:\[\d+:\d+(?:\.\d+)?\])+/)?.[0]
    if (at && line.length > at.length && seen.has(at)) translated.push(line)
    else original.push(line)
    if (at && line.length > at.length) seen.add(at)
  }
  return { original: original.join('\n'), translated: translated.join('\n') }
}
