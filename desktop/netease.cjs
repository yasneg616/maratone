const { ipcMain, session } = require('electron')
const links = require('./links.cjs')
const sounds = require('./sound.cjs')
const website = require('./website.cjs')

function connect(win, gate, partition) {
  const origin = 'https://music.163.com'
  partition.setPermissionRequestHandler((_, __, respond) => respond(false))
  async function post(path, data = {}) {
    const res = await partition.fetch(origin + '/api/' + path, {
      method: 'POST',
      credentials: 'include',
      useSessionCookies: true,
      redirect: 'error',
      headers: {
        Referer: origin + '/',
        'Content-Type': 'application/x-www-form-urlencoded',
      },
      body: new URLSearchParams(data).toString(),
      signal: gate.signal(),
    })
    if (!res.ok) throw Error('HTTP ' + res.status)
    return res.json()
  }
  const sound = sounds(
    (url, options) => partition.fetch(url, options),
    gate.life,
  )
  const shared = links(
    partition,
    gate,
    String.raw`music\.163\.com|163cn\.(?:tv|link)`,
    /\/(?:playlist|toplist)(?:\/|[^#]*?[?&]id=)(\d{1,15})/,
  )
  async function account() {
    const { code, profile } = await post('nuser/account/get')
    if (code !== 200) throw Error('NetEase response ' + code)
    return profile && { id: profile.userId, name: profile.nickname }
  }
  /** An old cookie may still lie there, so the server has the last word. */
  async function entered() {
    const [mark] = await partition.cookies.get({ url: origin, name: 'MUSIC_U' })
    return !!mark && !!(await account())
  }
  function songInfo(t, id = t.id) {
    const artists = (t?.ar || []).map(({ id, name }) => ({ id, name }))
    return {
      id,
      title: t?.name || '暂无歌曲信息',
      artist: artists.map((a) => a.name).join(' / ') || '网易云音乐',
      artists,
      album: t?.al && { id: t.al.id, name: t.al.name },
      cover: t?.al?.picUrl?.replace(/^http:/, 'https:'),
      duration: (t?.dt || 0) / 1000,
      vip: t?.fee === 1,
      mv: t?.mv || undefined,
    }
  }
  const albumInfo = (t, subtitle) => ({
    id: t.id,
    name: t.name,
    cover: t.picUrl?.replace(/^http:/, 'https:'),
    subtitle,
    count: t.size,
  })
  const actions = {
    account,
    async recommend() {
      const { code, data } = await post('v3/discovery/recommend/songs')
      if (code !== 200) throw Error('Daily recommendations')
      return {
        songs: (data?.dailySongs || [])
          .filter((t) => t.id && t.name)
          .map((t) => songInfo(t)),
        lists: [],
      }
    },
    /**
     * More songs, for as long as somebody listens. With an account and a list of
     * liked songs it is the platform's own 心动模式, which mixes them with songs
     * like the one that is on (`id`, one of the list); else its private radio,
     * which hands out a song or three at a time, to guests as well.
     */
    async radio(id, { list } = {}) {
      const user = await account().catch(() => null)
      const real = (n) => Number.isSafeInteger(n) && n > 0
      if (user && real(id) && real(list))
        try {
          const { code, data } = await post('playmode/intelligence/list', {
            songId: id,
            type: 'fromPlayOne',
            playlistId: list,
            startMusicId: id,
            count: 1,
          })
          const songs = (data || [])
            .map((row) => row.songInfo)
            .filter((t) => t?.id && t.name)
          if (code === 200 && songs.length)
            return { songs: songs.map((t) => songInfo(t)), kind: 'heart' }
        } catch {
          // the radio is there all the same
        }
      const found = new Map()
      const rounds = await Promise.allSettled(
        Array.from({ length: user ? 3 : 6 }, () => post('v1/radio/get')),
      )
      for (const { value } of rounds)
        for (const t of value?.data || [])
          if (t.id && t.name)
            found.set(
              t.id,
              songInfo({
                ...t,
                ar: t.artists,
                al: t.album,
                dt: t.duration,
                mv: t.mvid,
              }),
            )
      // no guest is ever let at these
      const songs = [...found.values()].filter((s) => user || !s.vip)
      if (!songs.length) throw Error('Radio unavailable')
      return { songs, kind: 'radio' }
    },
    login: () =>
      website(win, partition, {
        url: origin + '/#/login',
        own: '163.com',
        through: ['qq.com', 'weibo.com', 'sina.com.cn'],
        name: '网易云音乐',
        done: entered,
      }),
    async logout() {
      await partition.clearStorageData()
      await partition.cookies.flushStore()
    },
    async lists() {
      const user = await account()
      if (!user) return null
      const lists = []
      while (true) {
        const { playlist, more } = await post('user/playlist', {
          uid: user.id,
          limit: 100,
          offset: lists.length,
          includeVideo: true,
        })
        lists.push(
          ...playlist.map((p) => ({
            id: p.id,
            name: p.name,
            count: p.trackCount,
            cover: p.coverImgUrl?.replace(/^http:/, 'https:'),
            special: p.specialType === 5,
            own: p.creator.userId === user.id,
          })),
        )
        if (!more || !playlist.length) return lists
      }
    },
    async songs(id) {
      const { playlist } = await post('v6/playlist/detail', {
        id,
        n: 100,
        s: 0,
      })
      const ids = playlist.trackIds.map((t) => t.id)
      const songs = new Map(playlist.tracks.map((t) => [t.id, t]))
      const missing = ids.filter((id) => !songs.has(id))
      for (let i = 0; i < missing.length; i += 300) {
        const { songs: batch } = await post('v3/song/detail', {
          c: JSON.stringify(missing.slice(i, i + 300).map((id) => ({ id }))),
        })
        for (const song of batch) songs.set(song.id, song)
      }
      return ids.map((id) => songInfo(songs.get(id), id))
    },
    async lyrics(id) {
      const r = await post('song/lyric', { id, lv: -1, tv: -1 })
      return { original: r.lrc?.lyric || '', translated: r.tlyric?.lyric || '' }
    },
    async search(keyword, { kind, offset }) {
      const types = { song: 1, artist: 100, album: 10, playlist: 1000 }
      if (
        !Object.hasOwn(types, kind) ||
        typeof keyword !== 'string' ||
        !keyword.trim() ||
        // what the app shares is long
        keyword.length > (kind === 'playlist' ? 1000 : 100) ||
        !Number.isSafeInteger(offset) ||
        offset < 0
      )
        throw Error('Invalid search')
      const link = kind === 'playlist' && (await shared(keyword))
      if (link) {
        const { playlist: t } = link.id
          ? await post('v6/playlist/detail', { id: link.id, n: 1, s: 0 })
          : {}
        return {
          name: keyword,
          songs: [],
          total: t ? 1 : 0,
          items: t
            ? [
                {
                  id: t.id,
                  name: t.name,
                  cover: t.coverImgUrl?.replace(/^http:/, 'https:'),
                  subtitle: t.creator?.nickname,
                  count: t.trackCount,
                },
              ]
            : [],
          note: t ? undefined : links.NONE,
        }
      }
      const { code, result } = await post('cloudsearch/pc', {
        s: keyword.trim(),
        type: types[kind],
        limit: 30,
        offset,
        total: true,
      })
      if (code !== 200 || !result) throw Error('Search unavailable')
      const hits = result[kind + 's'] || []
      return {
        name: keyword,
        total: result[kind + 'Count'] ?? hits.length,
        songs: kind === 'song' ? hits.map((t) => songInfo(t)) : [],
        items:
          kind === 'song'
            ? []
            : hits.map((t) => ({
                id: t.id,
                name: t.name,
                cover: (t.coverImgUrl || t.picUrl)?.replace(/^http:/, 'https:'),
                subtitle:
                  t.artist?.name || t.creator?.nickname || t.alias?.join(' / '),
                count: t.trackCount ?? t.musicSize ?? t.size,
              })),
      }
    },
    async album(id) {
      const { album, songs } = await post('v1/album/' + id)
      return {
        name: album.name,
        cover: album.picUrl?.replace(/^http:/, 'https:'),
        description: [
          album.artist?.name,
          album.publishTime &&
            new Date(album.publishTime).toISOString().slice(0, 10),
          album.company,
          album.description,
        ]
          .filter(Boolean)
          .join(' · '),
        songs: songs.map((t) => songInfo(t)),
      }
    },
    /** the albums of an artist, the newest first */
    async albums(id) {
      const { hotAlbums } = await post('artist/albums/' + id, {
        limit: 100,
        offset: 0,
        total: true,
      })
      return (hotAlbums || []).map((t) =>
        albumInfo(
          t,
          t.publishTime > 0
            ? String(new Date(t.publishTime).getFullYear())
            : undefined,
        ),
      )
    },
    /** the albums that the account has collected */
    async shelf() {
      if (!(await account())) return []
      const found = []
      for (;;) {
        const { data, hasMore } = await post('album/sublist', {
          limit: 100,
          offset: found.length,
          total: true,
        })
        for (const t of data || [])
          found.push(albumInfo(t, t.artists?.map((a) => a.name).join(' / ')))
        if (!hasMore || !data?.length || found.length > 2000) return found
      }
    },
    async artist(id) {
      const { artist, hotSongs } = await post('v1/artist/' + id)
      return {
        name: artist.name,
        cover: artist.picUrl?.replace(/^http:/, 'https:'),
        description: artist.briefDesc || '热门歌曲',
        songs: hotSongs.map((t) => songInfo(t)),
      }
    },
    async edit(id, { op, name, track }) {
      if (!['create', 'rename', 'delete', 'add', 'del'].includes(op))
        throw Error('Invalid action')
      if (
        ['create', 'rename'].includes(op) &&
        (!name?.trim() || name.length > 40)
      )
        throw Error('Invalid name')
      const ids = Array.isArray(track) ? track : [track]
      if (
        ['add', 'del'].includes(op) &&
        (!ids.length ||
          !ids.every((n) => Number.isSafeInteger(n) && n > 0) ||
          (op === 'del' && ids.length !== 1))
      )
        throw Error('Invalid song')
      if (op === 'create') {
        if (!(await account())) return { error: '请先登录网易云音乐' }
      } else {
        const list = (await actions.lists())?.find((l) => l.id === id)
        if (!list?.own || (list.special && ['rename', 'delete'].includes(op)))
          return { error: '此歌单不可编辑' }
      }
      const [route, params] = {
        create: ['create', { name, privacy: 10, type: 'NORMAL' }],
        rename: ['update/name', { name, id }],
        delete: ['remove', { ids: JSON.stringify([id]) }],
        add: [
          'manipulate/tracks',
          {
            op,
            pid: id,
            trackIds: JSON.stringify([...new Set(ids)]),
            imme: true,
          },
        ],
        del: [
          'manipulate/tracks',
          {
            op,
            pid: id,
            trackIds: JSON.stringify([...new Set(ids)]),
            imme: true,
          },
        ],
      }[op]
      const csrf = (
        await partition.cookies.get({ url: origin, name: '__csrf' })
      )[0]?.value
      const result = await post('playlist/' + route, {
        ...params,
        csrf_token: csrf || '',
      })
      if (result.code !== 200)
        return {
          error:
            result.message || result.msg || '网易云未接受修改 · ' + result.code,
        }
      return { id: result.playlist?.id || result.id || id }
    },
    async stream(id, level = 'standard') {
      if (
        !['standard', 'higher', 'exhigh', 'lossless', 'hires'].includes(level)
      )
        throw Error('Invalid quality')
      const ask = async (level) => {
        const { data } = await post('song/enhance/player/url/v1', {
          ids: JSON.stringify([id]),
          level,
          encodeType: ['hires', 'lossless'].includes(level) ? 'flac' : 'mp3',
        })
        return data?.[0]
      }
      // it sends the best it has up to this one; where that is nothing, or only a
      // part of the song, the plain one may still be there as a whole
      const whole = (song) => song?.url && !song.freeTrialInfo
      let song = await ask(level)
      if (!whole(song) && level !== 'standard') {
        const plain = await ask('standard')
        if (whole(plain)) song = plain
      }
      if (song?.freeTrialInfo)
        return { error: '当前仅可试听，请确认会员权益或单曲购买状态' }
      if (!song?.url || song.code !== 200 || song.id !== id)
        return { error: '暂无完整播放权限，请检查登录、会员或版权状态' }
      const url = new URL(song.url)
      if (
        !url.hostname.endsWith('.music.126.net') ||
        !['http:', 'https:'].includes(url.protocol)
      )
        throw Error('Unexpected CDN')
      url.protocol = 'https:'
      return { url: url.href, level: song.level, br: song.br }
    },
    /** The music video as one file, no larger than `height` lines. */
    async mv(id, height = 1080) {
      if (![240, 480, 720, 1080].includes(height)) throw Error('Invalid size')
      const { data } = await post('song/enhance/play/mv/url', { id, r: height })
      if (!data?.url || data.code !== 200) return { error: '暂无 MV' }
      const url = new URL(data.url)
      if (!url.hostname.endsWith('.126.net')) throw Error('Unexpected CDN')
      url.protocol = 'https:'
      return { url: url.href, height: data.r }
    },
    sound(id, { mv, rest }) {
      if (!(Number.isSafeInteger(mv) && mv > 0)) throw Error('Invalid ID')
      return sound(id + ':' + mv, rest === true, async () => {
        const links = await Promise.all([
          actions.stream(id, 'standard'),
          actions.mv(mv, 240),
        ])
        return links.every((l) => l.url) ? links.map((l) => [l.url]) : null
      })
    },
  }
  return actions
}

module.exports = function registerCloud(win, gate) {
  const actions = connect(
    win,
    gate,
    session.fromPartition('persist:netease-web'),
  )
  ipcMain.handle('netease', (event, action, id, options) => {
    if (
      event.senderFrame !== win.webContents.mainFrame ||
      !Object.hasOwn(actions, action)
    )
      throw Error('Invalid action')
    if (
      [
        'songs',
        'lyrics',
        'album',
        'albums',
        'artist',
        'stream',
        'mv',
        'sound',
      ].includes(action) &&
      !(Number.isSafeInteger(id) && id > 0)
    )
      throw Error('Invalid ID')
    return gate.run(() => actions[action](id, options))
  })
}
module.exports.connect = connect
