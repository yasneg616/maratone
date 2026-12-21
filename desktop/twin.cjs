// Spotify and Apple Music hand out no music videos. The same song usually has one
// on NetEase or QQ Music: this looks it up there by title, artist and length, and
// only after the listener has agreed to it (src/twin.tsx). It asks as a visitor, in
// a session of its own that is never written to disk, so that nothing of it meets
// an account that is signed in here.
const { ipcMain, session } = require('electron')
const { open } = require('./sound.cjs')

/** Other takes of a song are other songs. */
const TAKES =
  /\b(live|remix|mix|acoustic|unplugged|instrumental|karaoke|a ?capp?ella|shuffle|rework|bootleg|mixed|cover|demo|sped up|slowed|nightcore|8d)\b|现场|現場|演唱会|演唱會|混音|伴奏|翻唱|翻自|纯音乐|純音樂|加速|慢速|钢琴版|鋼琴版|\bdj/gi
const HAN =
  /\p{Script=Han}|\p{Script=Hiragana}|\p{Script=Katakana}|\p{Script=Hangul}/u
const plain = (text) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '')
const takes = (title) =>
  [...new Set((title.match(TAKES) || []).map((x) => x.toLowerCase()))]
    .sort()
    .join()
/** A title without who else sings on it and which pressing it is from. */
function bare(title) {
  return title
    .normalize('NFKC')
    .replace(/[([]\s*(feat|ft|with|prod)\b[^)\]]*[)\]]/gi, '')
    .replace(/\s(feat|ft)\.?\s.*$/i, '')
    .replace(/[([][^)\]]*\b(remaster(ed)?|deluxe)\b[^)\]]*[)\]]/gi, '')
    .replace(
      /[([]\s*(album|single|original|radio|explicit|clean)\s*(version|edit)?\s*[)\]]/gi,
      '',
    )
    .replace(
      /\s-\s([^-]*\b(remaster(ed)?|deluxe)\b[^-]*|(album|single|original|radio|explicit|clean)( version| edit)?)$/i,
      '',
    )
}
/** How many of the characters two names share, 0 to 1. */
function shared(a, b) {
  if (!a || !b) return 0
  const left = [...b]
  let n = 0
  for (const c of a) {
    const i = left.indexOf(c)
    if (i < 0) continue
    left.splice(i, 1)
    n++
  }
  return (2 * n) / ([...a].length + [...b].length)
}
/** 1: the same. 0: another song. 0.5: the same if the length is too. */
function sameTitle(a, b) {
  if (takes(a) !== takes(b)) return 0
  const [x, y] = [bare(a), bare(b)]
  if (plain(x) === plain(y) && plain(x)) return 1
  // something more in brackets: a second name, or another take. The length tells
  const heads = [x, y].map((t) => plain(t.replace(/[([].*$/, '')))
  if (heads[0] && heads[0] === heads[1]) return 0.5
  // traditional and simplified characters: most are the same
  const alike = HAN.test(x) && HAN.test(y) && shared(plain(x), plain(y))
  return alike >= 0.5 && [...plain(x)].length === [...plain(y)].length ? 0.5 : 0
}
/** 1: shares an artist. 0: somebody else. undefined: written in other letters. */
function sameArtist(a, b) {
  const split = (text) =>
    text
      .split(/\s*(?:[/,、;&·]|\bfeat\.?|\bft\.?|\bx\b|\band\b)\s*/i)
      .map(plain)
      .filter(Boolean)
  const [p, q] = [split(a), split(b)]
  for (const x of p)
    for (const y of q) {
      if (x === y) return 1
      if (Math.min(x.length, y.length) > 2 && (x.includes(y) || y.includes(x)))
        return 1
      if (HAN.test(x) && HAN.test(y) && x.length === y.length)
        if (shared(x, y) > 0.3) return 1
    }
  return HAN.test(a) === HAN.test(b) ? 0 : undefined
}
/**
 * The song among `hits` that is `want` ({ title, artist, duration? }) and has a
 * video, or undefined. Without a length the names have to be the very same.
 */
function pick(hits, want) {
  return hits.find((hit, rank) => {
    if (!hit.mv) return false
    const title = sameTitle(want.title, hit.title)
    const artist = sameArtist(want.artist, hit.artist)
    if (!title || artist === 0) return false
    const off = want.duration ? Math.abs(hit.duration - want.duration) : NaN
    if (off > 3.5) return false
    if (artist === 1) return title === 1 || off < 2.5
    // 周杰伦 may be Jay Chou: then the platform's own order and the length speak
    return title === 1 && (off < 2.5 ? rank < 8 : !want.duration && rank < 1)
  })
}

module.exports = function registerTwin(win, gate) {
  const visitor = session.fromPartition('twin')
  const platforms = {
    cloud: require('./netease.cjs').connect(win, gate, visitor),
    qq: require('./qq.cjs').connect(win, gate, visitor),
  }
  const text = (x) => typeof x === 'string' && x.length < 400
  const actions = {
    async find({ title, artist, duration }) {
      if (!text(title) || !text(artist) || !title.trim())
        throw Error('Invalid song')
      const want = {
        title,
        artist,
        duration: duration > 0 ? Number(duration) : undefined,
      }
      const name = bare(title).trim().slice(0, 100)
      const term = (name + ' ' + artist.split(/[,/、;]/)[0]).slice(0, 100)
      const search = async (source, term) =>
        (await platforms[source].search(term, { kind: 'song', offset: 0 }))
          .songs
      let failed
      for (const source of ['cloud', 'qq'])
        try {
          let songs = await search(source, term)
          // QQ gives visitors only suggestions, and those know 晴天 but not
          // 晴天 with "Jay Chou" behind it
          if (!songs.length && HAN.test(name))
            songs = await search(source, name)
          const hit = pick(songs, want)
          if (hit) return { source, mv: hit.mv }
        } catch (error) {
          failed = error
        }
      // "none" is remembered, so both have to have said so
      if (failed) throw failed
      return null
    },
    mv: ({ source, mv, height }) =>
      platforms[source].mv(mv, [480, 720].includes(height) ? height : 1080),
    /** The smallest copy of the video, whole, for its sound. */
    async sound({ source, mv }) {
      const { url, spare } = await platforms[source].mv(
        mv,
        source === 'qq' ? 360 : 240,
      )
      if (!url) return null
      const get = (url, options) => visitor.fetch(url, options)
      return open(get, [url, spare], gate.life())(true)
    },
  }
  ipcMain.handle('twin', (event, action, what) => {
    if (
      event.senderFrame !== win.webContents.mainFrame ||
      !Object.hasOwn(actions, action) ||
      !what ||
      typeof what !== 'object'
    )
      throw Error('Invalid action')
    if (
      action !== 'find' &&
      !(what.source === 'cloud'
        ? Number.isSafeInteger(what.mv) && what.mv > 0
        : what.source === 'qq' && /^[a-zA-Z0-9]{1,40}$/.test(what.mv))
    )
      throw Error('Invalid ID')
    return gate.run(() => actions[action](what))
  })
}
module.exports.pick = pick
