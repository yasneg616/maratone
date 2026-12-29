// Spotify and Apple change their websites now and then, and then the player no longer
// finds the playlists, the words or a key there. Where to look is written down in
// native/places.json. This fetches the newest one from the player's own project on
// GitHub, so that such a repair does not need a new version. It is only ever data:
// native/controls.js takes from it what it knows by name and what is a selector.
const { app, session } = require('electron')
const fs = require('node:fs')
const path = require('node:path')

const FORMAT = 1
const DAY = 864e5
const MOST = 40000
const SOURCES = [
  'https://raw.githubusercontent.com/yasneg616/maratone/main/native/places.json',
  // where that address cannot be reached
  'https://api.github.com/repos/yasneg616/maratone/contents/native/places.json?ref=main',
]

/** Lists of short texts by name, for the two websites, and nothing else of it. */
function clean(text) {
  if (typeof text !== 'string' || text.length > MOST) return
  let all
  try {
    all = JSON.parse(text)
  } catch {
    return
  }
  if (all?.format !== FORMAT) return
  const out = {}
  for (const site of ['spotify', 'apple']) {
    out[site] = {}
    for (const [name, places] of Object.entries(all[site] || {}))
      if (
        /^[a-z]{1,20}$/i.test(name) &&
        Array.isArray(places) &&
        places.length < 20 &&
        places.every((s) => typeof s === 'string' && s && s.length <= 400)
      )
        out[site][name] = places
  }
  return out
}

/** when the file in each folder was last asked for, in ms */
const looked = new Map()
/** The repairs, for the program that shows the website: at once what the last look has
    brought, and again if there is something newer. What another version of the
    player has fetched is not taken: a repair for its own places can stand in the way
    of what this one came with, which may well be newer (#26). It is asked for anew.
    `ways` is for the test. */
async function repairs(give, ways = {}) {
  const {
    folder = app.getPath('userData'),
    version = app.getVersion(),
    // a store of its own, in memory: no account's cookies go to GitHub
    fetch = (url, options) =>
      session.fromPartition('update').fetch(url, options),
  } = ways
  const file = path.join(folder, 'places.json')
  // the version that fetched it
  const by = file + '.version'
  let have = ''
  const hand = (text) => {
    const all = clean(text)
    if (all) give(Buffer.from(JSON.stringify(all)).toString('base64'))
    return !!all
  }
  try {
    if ((await fs.promises.readFile(by, 'utf8')) === version) {
      have = await fs.promises.readFile(file, 'utf8')
      if (!looked.has(folder))
        looked.set(folder, (await fs.promises.stat(file)).mtimeMs)
      hand(have)
    }
  } catch {}
  const since = Date.now() - (looked.get(folder) || 0)
  if (since >= 0 && since < DAY) return
  looked.set(folder, Date.now())
  for (const url of SOURCES) {
    try {
      const res = await fetch(url, {
        headers: { Accept: 'application/vnd.github.raw+json' },
        credentials: 'omit',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      })
      if (!res.ok) continue
      const text = await res.text()
      if (!clean(text)) continue
      if (text !== have) hand(text)
      await fs.promises.writeFile(file, text)
      await fs.promises.writeFile(by, version)
      return
    } catch {}
  }
}

module.exports = { clean, repairs }
