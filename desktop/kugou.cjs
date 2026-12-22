const { BrowserWindow, ipcMain, session } = require('electron')
const { createHash, randomInt } = require('node:crypto')
const sounds = require('./sound.cjs')

/** 酷狗TOP500. A chart has a number of its own, apart from the playlists'. */
const CHART = 8888
const API = 'https://mobileservice.kugou.com/api/v3/'
const PHONE =
  'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36'
const md5 = (text) => createHash('md5').update(text).digest('hex')
/** Pictures come in the sizes 150, 240, 400 and 480 (Cover in src/Cloud.tsx). */
const image = (url) =>
  url ? url.replace('{size}', '480').replace(/^http:/, 'https:') : undefined
/** A song is a file here, and its name is the sum of what is in it. */
const hashOK = (hash) =>
  typeof hash === 'string' && /^[a-fA-F0-9]{32}$/.test(hash)
const positive = (id) => Number.isSafeInteger(id) && id > 0
const named = (name) =>
  typeof name === 'string' && !!name.trim() && name.length <= 100
/** How the website signs what it asks for, and how it spells a video's number. */
function sign(params) {
  const salt = 'NVPh5oo715z5DIWAeQlhMDsWXXQV4hwt'
  const all = Object.keys(params).sort()
  return md5(salt + all.map((k) => k + '=' + params[k]).join('') + salt)
}
function code(id) {
  const short = Number(id).toString(36)
  return short + md5(short + 'kgmv').slice(-2)
}

function song(t) {
  const [, before, after] = /^(.*?) - (.*)$/s.exec(t.filename || '') || [
    ,
    '',
    t.filename || '',
  ]
  // only the charts give the numbers of the singers: elsewhere the name leads
  // to their page
  const artists = t.authors?.length
    ? t.authors.map((a) => ({
        id: a.author_id || a.author_name,
        name: a.author_name,
      }))
    : (t.singername || before)
        .split('、')
        .filter(Boolean)
        .map((name) => ({ id: name, name }))
  const album = Number(t.album_id)
  const hash = t.hash.toUpperCase()
  return {
    id: positive(t.album_audio_id)
      ? t.album_audio_id
      : parseInt(hash.slice(0, 12), 16) || 1,
    mid: hash,
    mediaMid: positive(album) ? String(album) : undefined,
    title: t.songname || after,
    artist: artists.map((a) => a.name).join(' / '),
    artists,
    album:
      positive(album) && t.album_name
        ? { id: album, name: t.album_name }
        : undefined,
    cover: image(t.trans_param?.union_cover || t.album_sizable_cover),
    duration: t.duration || 0,
    vip: [5, 10].includes(t.privilege),
    mv: String(t.mvdata?.[0]?.id || t.mvhash || '') || undefined,
  }
}
const songs = (rows) => (rows || []).filter((t) => hashOK(t.hash)).map(song)

function connect(win, gate, store) {
  store.setPermissionRequestHandler((_, __, reply) => reply(false))
  const origin = 'https://www.kugou.com'
  const guest = md5(String(Date.now()) + randomInt(1, 2 ** 40))
  const sound = sounds((url, options) => store.fetch(url, options), gate.life)
  async function read(url, params, headers) {
    const res = await store.fetch(
      url + (params ? '?' + new URLSearchParams(params) : ''),
      {
        headers: { Referer: origin + '/', ...headers },
        credentials: 'include',
        useSessionCookies: true,
        signal: gate.signal(),
      },
    )
    if (!res.ok) throw Error('KuGou HTTP ' + res.status)
    return res
  }
  const json = async (...request) => (await read(...request)).json()
  async function ask(path, params) {
    const r = await json(API + path, {
      plat: 0,
      version: 9108,
      area_code: 1,
      ...params,
    })
    if (r.status !== 1 || !r.data) throw Error('KuGou response ' + r.errcode)
    return r.data
  }
  /** Everything that comes in pages, up to a number that nobody scrolls past. */
  async function every(size, page) {
    const rows = []
    for (let n = 1; n <= 20; n++) {
      const { info, total } = await page(n, size)
      if (!info?.length) break
      rows.push(...info)
      if (rows.length >= total) break
    }
    return rows
  }
  async function cookie(name) {
    const [found] = await store.cookies.get({ name, url: origin })
    return found?.value || ''
  }
  /** What the website asks for on its own pages. */
  async function site(url, params, headers) {
    const mid = (await cookie('kg_mid')) || guest
    const all = {
      srcappid: 2919,
      clientver: 20000,
      clienttime: Date.now(),
      mid,
      uuid: mid,
      dfid: (await cookie('kg_dfid')) || '-',
      appid: 1014,
      ...params,
    }
    return json(url, { ...all, signature: sign(all) }, headers?.(all))
  }

  /** The website keeps the account in one cookie: KugooID=…&NickName=…&t=… */
  async function member() {
    let value = await cookie('KuGoo')
    if (value.includes('%3D')) value = decodeURIComponent(value)
    const part = (name) =>
      value
        .split('&')
        .find((p) => p.startsWith(name + '='))
        ?.slice(name.length + 1) || ''
    const id = Number(part('KugooID'))
    if (!positive(id)) return null
    const name = part('NickName').replace(/[%\\]u([0-9a-f]{4})/gi, (_, hex) =>
      String.fromCharCode(parseInt(hex, 16)),
    )
    return { id, name, token: part('t') }
  }
  async function account() {
    const user = await member()
    return (
      user && {
        id: user.id,
        name: user.name || '酷狗音乐 · ' + String(user.id).slice(-4),
      }
    )
  }
  /** `done` is asked whenever a cookie changes, and closes the window. */
  async function website(done) {
    const popup = new BrowserWindow({
      parent: win,
      modal: true,
      width: 1140,
      height: 790,
      autoHideMenuBar: true,
      webPreferences: {
        session: store,
        sandbox: true,
        contextIsolation: true,
        nodeIntegration: false,
      },
    })
    popup.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    function restrict(event, url) {
      const target = new URL(url)
      if (
        target.protocol !== 'https:' ||
        !target.hostname.endsWith('.kugou.com')
      )
        event.preventDefault()
    }
    popup.webContents.on('will-navigate', restrict)
    popup.webContents.on('will-redirect', restrict)
    const closed = new Promise((resolve) =>
      popup.once('closed', () => resolve()),
    )
    void popup.loadURL(origin + '/').catch(() => {
      if (!popup.isDestroyed()) popup.setTitle('酷狗音乐加载失败，请关闭后重试')
    })
    const changed = async () => {
      if ((await done?.()) && !popup.isDestroyed()) popup.close()
    }
    // a phone's jar does not tell
    store.cookies.on?.('changed', changed)
    await closed
    store.cookies.off?.('changed', changed)
    await store.cookies.flushStore()
  }

  /** Playlists that somebody made in the app are known by a word, not by a
      number: here they get one for as long as the player is open. */
  const words = new Map()
  function number(word) {
    const id = parseInt(md5(word).slice(0, 12), 16)
    words.set(id, word)
    return id
  }
  const shared = (path, params) =>
    site(
      'https://mobiles.kugou.com/api/v5/special/' + path,
      { appid: 1058, specialid: 0, plat: 0, version: 8000, ...params },
      ({ mid, dfid, clienttime }) => ({
        mid,
        dfid,
        clienttime: String(clienttime),
      }),
    ).then((r) => {
      if (r.status !== 1 || !r.data) throw Error('KuGou response ' + r.errcode)
      return r.data
    })
  function playlist(id, page, pagesize) {
    const word = words.get(id)
    return word
      ? shared('song_v2', { global_specialid: word, page, pagesize })
      : ask('special/song', { specialid: id, page, pagesize })
  }
  const card = (t, id = Number(t.specialid)) => ({
    id,
    name: t.specialname,
    count: t.songcount,
    cover: image(t.imgurl),
    subtitle: t.nickname,
  })
  /** The playlist that a link, or a text with one in it, leads to. */
  async function linked(text) {
    const link = /https?:\/\/[\w.-]*\bkugou\.com\/\S*/i.exec(text)?.[0]
    if (!link)
      return /^\d{5,12}$/.test(text)
        ? card(await ask('special/info', { specialid: text }))
        : undefined
    const look = (text) => ({
      word: /collection_\d+_\d+_\d+_\d+/.exec(text)?.[0],
      id: /(?:special\/single\/|\bspecialid["=:\s]+)([1-9]\d*)/i.exec(
        text,
      )?.[1],
      shown: /gcid_[a-z0-9]+/i.exec(text)?.[0],
    })
    let found = look(link)
    if (!found.word && !found.id) {
      // the page for phones has the playlist in it, the one for computers not
      const page = found.shown
        ? 'https://m.kugou.com/songlist/' + found.shown + '/'
        : link.replace(/^http:/i, 'https:')
      const html = await (
        await read(page, undefined, { 'User-Agent': PHONE })
      ).text()
      found = look(html.slice(Math.max(0, html.indexOf('"listinfo"'))))
    }
    if (found.word)
      return card(
        await shared('info_v2', { global_specialid: found.word }),
        number(found.word),
      )
    if (found.id)
      return card(await ask('special/info', { specialid: found.id }))
  }
  async function search(keyword, { kind, offset }) {
    if (
      !['song', 'artist', 'album', 'playlist'].includes(kind) ||
      typeof keyword !== 'string' ||
      !keyword.trim() ||
      // what the app shares is long
      keyword.length > (kind === 'playlist' ? 1000 : 100) ||
      !Number.isSafeInteger(offset) ||
      offset < 0
    )
      throw Error('Invalid search')
    const output = { name: keyword, songs: [], items: [], total: 0 }
    if (kind === 'playlist') {
      const hit = await linked(keyword.trim()).catch(() => undefined)
      if (hit?.name) return { ...output, items: [hit], total: 1 }
      if (/kugou\.com\//i.test(keyword))
        return { ...output, note: '这个链接里没有找到酷狗歌单。' }
    }
    const page = { keyword, page: 1 + offset / 30, pagesize: 30 }
    if (kind === 'artist') {
      const rows = await ask('search/singer', page)
      output.total = rows.length
      output.items = rows.slice(offset, offset + 30).map((t) => ({
        id: t.singerid,
        name: t.singername,
      }))
      return output
    }
    const path = { song: 'song', album: 'album', playlist: 'special' }[kind]
    const { info, total } = await ask('search/' + path, {
      ...page,
      showtype: 1,
    })
    output.total = total
    if (kind === 'song') output.songs = songs(info)
    else if (kind === 'playlist') output.items = info.map((t) => card(t))
    else
      output.items = info.map((t) => ({
        id: t.albumid,
        name: t.albumname,
        cover: image(t.imgurl),
        subtitle: t.singername,
      }))
    return output
  }
  async function singer(id) {
    if (positive(id)) return id
    const rows = await ask('search/singer', { keyword: id, page: 1 })
    const hit = rows.find((t) => t.singername === id)
    if (!hit) throw Error('No such singer')
    return hit.singerid
  }
  const shuffled = (rows) =>
    rows
      .map((row) => [randomInt(0, 2 ** 40), row])
      .sort(([a], [b]) => a - b)
      .map(([, row]) => row)

  const actions = {
    account,
    /** The website shows nobody their own playlists; links to them work. */
    async lists() {
      return (await member()) ? [] : null
    },
    async edit() {
      return { error: '酷狗音乐的歌单不能在这里修改，可另存到本机。' }
    },
    async recommend() {
      const { info } = await ask('category/special', {
        categoryid: 0,
        sort: 3,
        withsong: 0,
        pagesize: 30,
        // others every day
        page: 1 + (Math.floor(Date.now() / 864e5) % 10),
      })
      return {
        songs: [],
        lists: info
          .filter((t) => positive(t.specialid) && t.specialname)
          .map((t) => ({ id: t.specialid, name: t.specialname })),
      }
    },
    async recommendSongs(id) {
      return songs((await playlist(id, 1, 100)).info)
    },
    /**
     * More songs, for as long as somebody listens. KuGou's own radio is only in
     * its app. So this takes playlists that have the singer in their name, which
     * bring along what is heard together with them, and some more of the singer.
     */
    async radio(id, options) {
      let name = named(options?.artist) ? options.artist : ''
      if (!name) {
        const chart = await actions.songs(CHART)
        name = chart[randomInt(0, chart.length)].artists[0].name
      }
      const free = (await member()) ? () => true : (s) => !s.vip
      const fresh = (s) => s.id !== id && free(s)
      const [lists, own] = await Promise.allSettled([
        ask('search/special', { keyword: name, page: 1, pagesize: 12 }).then(
          async ({ info }) => {
            const some = shuffled(info.filter((t) => t.songcount >= 10))
            const all = await Promise.all(
              some.slice(0, 3).map((t) => playlist(t.specialid, 1, 100)),
            )
            return all.flatMap((list) => songs(list.info))
          },
        ),
        actions.artist(name).then((r) => r.songs),
      ])
      const found = new Map()
      const take = (from, count) =>
        shuffled((from.value || []).filter(fresh))
          .slice(0, count)
          .forEach((s) => found.set(s.id, s))
      take(lists, 14)
      take(own, 4)
      if (found.size)
        return { songs: shuffled([...found.values()]), kind: 'similar' }
      // of some singers nothing is free
      take({ value: await actions.songs(CHART) }, 14)
      if (!found.size) throw Error('Nothing to play')
      return { songs: [...found.values()], kind: 'chart' }
    },
    search,
    login: () => website(member),
    manage: () => website(),
    async logout() {
      await store.clearStorageData()
      await store.cookies.flushStore()
    },
    async songs(id) {
      if (id !== CHART)
        return songs(await every(300, (page, size) => playlist(id, page, size)))
      // in one piece it takes twice as long
      const pages = await Promise.all(
        [1, 2, 3, 4].map((page) =>
          ask('rank/song', { rankid: CHART, ranktype: 1, page, pagesize: 25 }),
        ),
      )
      const all = pages.flatMap(({ info }) => songs(info))
      return [...new Map(all.map((s) => [s.id, s])).values()]
    },
    async artist(id) {
      const singerid = await singer(id)
      const [info, list] = await Promise.all([
        ask('singer/info', { singerid }),
        ask('singer/song', { singerid, page: 1, pagesize: 50, sorttype: 2 }),
      ])
      return {
        name: info.singername,
        cover: image(info.imgurl),
        description: info.profile || undefined,
        songs: songs(list.info),
      }
    },
    async album(albumid) {
      const [info, rows] = await Promise.all([
        ask('album/info', { albumid }),
        every(300, (page, pagesize) =>
          ask('album/song', { albumid, page, pagesize }),
        ),
      ])
      const name = info.albumname
      return {
        name,
        cover: image(info.imgurl),
        description: info.singername,
        songs: songs(rows).map((s) => ({ ...s, album: { id: albumid, name } })),
      }
    },
    async lyrics(id, info) {
      if (!hashOK(info?.mid)) throw Error('Invalid track')
      const { candidates } = await json('https://krcs.kugou.com/search', {
        ver: 1,
        man: 'no',
        client: 'mobi',
        keyword: '',
        duration: '',
        hash: info.mid,
      })
      const best = candidates?.[0]
      if (!best) return { original: '', translated: '' }
      const { content } = await json('https://lyrics.kugou.com/download', {
        ver: 1,
        client: 'pc',
        id: best.id,
        accesskey: best.accesskey,
        fmt: 'lrc',
        charset: 'utf8',
      })
      return {
        original: Buffer.from(content || '', 'base64')
          .toString('utf8')
          .replace(/^\ufeff/, ''),
        translated: '',
      }
    },
    /** What is free plays for everybody, in one quality. The rest is asked for
        the way the website does it for the account that is signed in there. */
    async stream(id, level, info) {
      if (!hashOK(info?.mid)) throw Error('Invalid track')
      const given = (address, kbps) => {
        const url = new URL(address)
        if (!url.hostname.endsWith('.kugou.com'))
          throw Error('Unexpected audio')
        url.protocol = 'https:'
        return { url: url.href, level: 'standard', br: (kbps || 128) * 1000 }
      }
      const free = await json('https://m.kugou.com/app/i/getSongInfo.php', {
        cmd: 'playInfo',
        hash: info.mid,
      })
      if (free.status === 1 && free.url) return given(free.url, free.bitRate)
      const user = await member()
      if (!user)
        return { error: '这首歌在酷狗要付费。登录有会员的账号后再试。' }
      const paid = await site('https://wwwapi.kugou.com/play/songinfo', {
        platid: 4,
        hash: info.mid,
        album_id: info.mediaMid || '',
        album_audio_id: id,
        token: user.token,
        userid: user.id,
      })
      const file = paid.data || {}
      if (paid.status === 1 && file.play_url && !file.is_free_part)
        return given(file.play_url, file.bitrate)
      return {
        error:
          (paid.err_code || paid.error_code) === 30020
            ? '酷狗要先在官网验证。请点「官网管理」，在官网播放一次这首歌。'
            : '酷狗没有把完整歌曲交给这个账号，请检查会员状态。',
      }
    },
    /** The music video as one file, no larger than `height` lines. */
    async mv(id, height = 1080) {
      const video = hashOK(id)
        ? (
            await json('https://m.kugou.com/app/i/mv.php', {
              cmd: 100,
              hash: id,
              ismp3: 1,
              ext: 'mp4',
            })
          ).id
        : Number(id)
      if (!positive(video)) return { error: '暂无 MV' }
      const { data } = await site('https://wwwapi.kugou.com/play/mv', {
        id: code(video),
      })
      const sizes = { fhd: 1080, hd: 720, qhd: 540, sd: 432, ld: 270 }
      const files = Object.entries(sizes)
        .map(([name, lines]) => ({
          lines,
          file: data?.play?.[data.info?.h264?.[name + '_hash']],
        }))
        .filter(({ file }) => file?.downurl)
      const best = files.find(({ lines }) => lines <= height) || files.at(-1)
      if (!best) return { error: '暂无 MV' }
      const [url, spare] = [
        best.file.downurl,
        ...(best.file.backupdownurl || []),
      ].map((address) => {
        const url = new URL(address)
        if (!url.hostname.endsWith('.kugou.com')) throw Error('Unexpected CDN')
        url.protocol = 'https:'
        return url.href
      })
      return { url, spare, height: best.lines }
    },
    sound(id, { mv, rest, ...info }) {
      if (!/^\w{1,40}$/.test(mv)) throw Error('Invalid ID')
      return sound(id + ':' + mv, rest === true, async () => {
        const links = await Promise.all([
          actions.stream(id, 'standard', info),
          actions.mv(mv, 270),
        ])
        return links.every((l) => l.url)
          ? links.map((l) => [l.url, l.spare])
          : null
      })
    },
  }
  return actions
}

module.exports = function registerKuGou(win, gate) {
  const actions = connect(
    win,
    gate,
    session.fromPartition('persist:kugou-music'),
  )
  ipcMain.handle('kugou-music', (event, action, id, opts, info) => {
    if (
      event.senderFrame !== win.webContents.mainFrame ||
      !Object.hasOwn(actions, action)
    )
      throw Error('Invalid request')
    if (
      [
        'songs',
        'recommendSongs',
        'lyrics',
        'stream',
        'sound',
        'album',
      ].includes(action) &&
      !positive(id)
    )
      throw Error('Invalid ID')
    if (action === 'artist' && !positive(id) && !named(id))
      throw Error('Invalid singer')
    if (action === 'mv' && !(typeof id === 'string' && /^\w{1,40}$/.test(id)))
      throw Error('Invalid video')
    return gate.run(() => actions[action](id, opts, info))
  })
}
module.exports.connect = connect
