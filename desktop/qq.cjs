const { ipcMain, session } = require('electron')
const { randomInt } = require('node:crypto')
const links = require('./links.cjs')
const sounds = require('./sound.cjs')
const website = require('./website.cjs')

const image = (kind, mid) =>
  mid
    ? 'https://y.gtimg.cn/music/photo_new/T00' +
      kind +
      'R500x500M000' +
      mid +
      '.jpg'
    : undefined
const secure = (url) => url?.replace(/^http:/, 'https:')
const midOK = (mid) =>
  typeof mid === 'string' && /^[a-zA-Z0-9]{1,40}$/.test(mid)
function song(t) {
  const artists = (t.singer || []).map((a) => ({ id: a.mid, name: a.name }))
  return {
    id: t.id,
    mid: t.mid,
    mediaMid: t.file?.media_mid || t.mid,
    title: t.title || t.name,
    artist: artists.map((a) => a.name).join(' / '),
    artists,
    album: t.album?.mid ? { id: t.album.mid, name: t.album.name } : undefined,
    cover: image(2, t.album?.mid),
    duration: t.interval || 0,
    vip: !!t.pay?.pay_play,
    mv: t.mv?.vid || undefined,
  }
}

function connect(win, gate, store) {
  store.setPermissionRequestHandler((_, __, reply) => reply(false))
  const origin = 'https://y.qq.com'
  const shared = links(
    store,
    gate,
    String.raw`y\.qq\.com`,
    /(?:\/(?:playlist|playsquare)\/|(?:taoge|playlist)\.html\?(?:[^#]*?&)?(?:id|disstid)=)(\d{5,15})/i,
  )
  const guid = String(randomInt(1000000000, 9999999999))
  const sound = sounds((url, options) => store.fetch(url, options), gate.life)
  async function json(url, params) {
    const res = await store.fetch(url + '?' + new URLSearchParams(params), {
      headers: { Referer: origin + '/' },
      credentials: 'include',
      useSessionCookies: true,
      signal: gate.signal(),
      redirect: 'error',
    })
    if (!res.ok) throw Error('QQ Music HTTP ' + res.status)
    return res.json()
  }
  async function rpc(module, method, param, comm) {
    const response = await json('https://u.y.qq.com/cgi-bin/musicu.fcg', {
      data: JSON.stringify({
        ...(comm && { comm }),
        [module]: { module, method, param },
      }),
    })
    const result = response[module]
    if (result?.code !== 0 || !result.data)
      throw Error('QQ Music response ' + (result?.code ?? response.code))
    return result.data
  }
  async function cookie(name) {
    const all = await store.cookies.get({ name, url: origin })
    return all.map(({ value }) => value).find(Boolean) || ''
  }
  /** Goes by the same cookies as the website does. The number of somebody who came
      by WeChat has 19 digits, more than a JavaScript number keeps apart from its
      neighbours: like there, it stays a text. */
  async function account() {
    const wechat =
      (await cookie('wxopenid')) || (await cookie('login_type')) === '2'
    const names = ['uin', 'p_uin', 'qqmusic_uin']
    for (const name of wechat ? ['wxuin', ...names] : [...names, 'wxuin']) {
      const digits = (await cookie(name)).replace(/^o?0*/, '')
      if (/^\d{5,20}$/.test(digits))
        return {
          id: digits.length < 14 ? Number(digits) : digits,
          name: 'QQ 音乐 · ' + digits.slice(-4),
        }
    }
    return null
  }
  const profile = {
    url: origin + '/n/ryqq/profile',
    own: 'qq.com',
    name: 'QQ 音乐',
  }
  /** The number alone can be there before the website has let anybody in. */
  const entered = async () =>
    !!((await cookie('qm_keyst')) || (await cookie('qqmusic_key'))) &&
    !!(await account())
  async function lists() {
    const user = await account()
    if (!user) return null
    const [created, saved] = await Promise.allSettled([
      json('https://c.y.qq.com/rsc/fcgi-bin/fcg_user_created_diss', {
        hostuin: user.id,
        sin: 0,
        size: 200,
        format: 'json',
      }),
      json('https://c.y.qq.com/fav/fcgi-bin/fcg_get_profile_order_asset.fcg', {
        ct: 20,
        cid: 205360956,
        userid: user.id,
        reqtype: 3,
        sin: 0,
        ein: 200,
        format: 'json',
      }),
    ])
    const own = created.value?.data?.disslist
    const favorites = saved.value?.data?.cdlist
    if (!own && !favorites) throw Error('QQ playlists unavailable')
    return [
      ...(own || []).map((t) => ({
        id: Number(t.tid),
        name: t.diss_name,
        count: t.song_cnt,
        cover: secure(t.diss_cover || t.logo),
        special: Number(t.dirid) === 201,
        dirId: Number(t.dirid),
        own: true,
      })),
      ...(favorites || []).map((t) => ({
        id: Number(t.dissid || t.tid),
        name: t.dissname || t.diss_name,
        count: t.songnum || t.song_cnt,
        cover: secure(t.logo),
        own: false,
      })),
    ].filter((t) => t.id > 0 && t.name)
  }
  async function search(keyword, { kind, offset }) {
    const types = { song: 0, artist: 1, album: 2, playlist: 3 }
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
    const key = {
      song: 'song',
      artist: 'singer',
      album: 'album',
      playlist: 'songlist',
    }[kind]
    const output = { name: keyword, songs: [], items: [], total: 0 }
    if (kind === 'playlist') {
      const [number] = /^\d{5,15}$/.exec(keyword.trim()) || []
      const link = number ? { id: Number(number) } : await shared(keyword)
      if (link) {
        const { id } = link
        const { dirinfo, total_song_num } = id ? await playlist(id, 0, 1) : {}
        if (dirinfo?.title)
          output.items = [
            {
              id,
              name: dirinfo.title,
              count: total_song_num,
              cover: secure(dirinfo.picurl),
            },
          ]
        else if (!number) output.note = links.NONE
        output.total = output.items.length
        return output
      }
    }
    const data = await rpc(
      'music.search.SearchCgiService',
      'DoSearchForQQMusicDesktop',
      {
        search_type: types[kind],
        query: keyword,
        page_num: 1 + offset / 30,
        num_per_page: 30,
      },
    ).catch(() => null)
    const hits = data?.body?.[key]?.list || []
    if (hits.length) {
      output.total = data.meta?.sum || hits.length
      if (kind === 'song') output.songs = hits.map(song)
      else
        output.items = hits.map((t) => ({
          id: kind === 'playlist' ? Number(t.dissid) : t.mid,
          name: t.name || t.dissname,
          cover:
            secure(t.imgurl || t.pic) || image(kind === 'album' ? 2 : 1, t.mid),
          subtitle: t.creator?.name || t.singer?.[0]?.name,
        }))
      return output
    }
    if (kind === 'playlist') {
      output.note = 'QQ 音乐未返回歌单。可在搜索框粘贴歌单编号或分享链接。'
      return output
    }
    const hints = await json(
      'https://c.y.qq.com/splcloud/fcgi-bin/smartbox_new.fcg',
      { format: 'json', key: keyword },
    )
    const suggestions = hints.data[key]?.itemlist || []
    output.note = 'QQ 音乐未返回完整搜索结果，当前显示官方搜索建议。'
    if (kind === 'song') {
      output.songs = await Promise.all(
        suggestions.map(async (t) => {
          const r = await rpc(
            'music.pf_song_detail_svr',
            'get_song_detail_yqq',
            { song_mid: t.mid },
          )
          return song(r.track_info)
        }),
      )
    } else
      output.items = suggestions.map((t) => ({
        id: t.mid,
        name: t.name,
        cover: secure(t.pic),
        subtitle: t.singer,
      }))
    output.total = suggestions.length
    return output
  }
  function playlist(id, begin, num) {
    return rpc('music.srfDissInfo.aiDissInfo', 'uniform_get_Dissinfo', {
      disstid: id,
      onlysonglist: 0,
      song_begin: begin,
      song_num: num,
    })
  }
  const actions = {
    account,
    async edit(id, { op, track }) {
      const ids = [...new Set(Array.isArray(track) ? track : [track])]
      if (
        !['add', 'del'].includes(op) ||
        !ids.length ||
        ids.some((n) => !Number.isSafeInteger(n) || n <= 0) ||
        (op === 'del' && ids.length !== 1)
      )
        throw Error('Invalid QQ playlist operation')
      if (ids.length > 50)
        return { error: 'QQ 音乐一次最多添加 50 首，可另存到本机。' }
      const list = (await lists())?.find((item) => item.own && item.id === id)
      if (!Number.isSafeInteger(list?.dirId) || list.dirId <= 0)
        return { error: '无法确认 QQ 音乐歌单的编辑权限' }
      const module = 'music.musicasset.PlaylistDetailWrite'
      const res = await store.fetch('https://u.y.qq.com/cgi-bin/musicu.fcg', {
        method: 'POST',
        headers: { Referer: origin + '/', 'Content-Type': 'application/json' },
        credentials: 'include',
        useSessionCookies: true,
        signal: gate.signal(),
        redirect: 'error',
        body: JSON.stringify({
          req_0: {
            module,
            method: op === 'add' ? 'AddSonglist' : 'DelSonglist',
            param: {
              dirId: list.dirId,
              v_songInfo: ids.map((songId) => ({ songId, songType: 13 })),
            },
          },
        }),
      })
      const result = res.ok && (await res.json()).req_0
      if (result?.code !== 0 || result.data?.retCode !== 0)
        return { error: 'QQ 音乐未确认修改，请检查账号或选择本机歌单。' }
      return { id }
    },
    async recommend() {
      const { v_shelf } = await rpc(
        'music.recommend.RecommendFeed',
        'get_recommend_feed',
        {},
      )
      const cards = (v_shelf || [])
        .flatMap((s) => s.v_niche || [])
        .flatMap((n) => n.v_card || [])
      const lists = []
      for (const card of cards) {
        const id = Number(card.id)
        if (
          card.type !== 500 ||
          !card.title ||
          !Number.isSafeInteger(id) ||
          id <= 0
        )
          continue
        if (lists.some((list) => list.id === id)) continue
        const list = { id, name: card.title }
        if (card.subtype === 510) lists.unshift(list)
        else lists.push(list)
      }
      return { songs: [], lists }
    },
    async recommendSongs(id) {
      const data = await rpc('music.srfDissInfo.DissInfo', 'CgiGetDiss', {
        disstid: id,
        dirid: 0,
        tag: 1,
        song_begin: 0,
        song_num: 100,
      })
      return (data.songlist || []).filter((t) => midOK(t.mid) && t.id).map(song)
    },
    /**
     * More songs, for as long as somebody listens: with an account its own radio
     * (猜你喜欢), else what the platform finds like the song that is on.
     */
    async radio(id) {
      if (await account())
        try {
          const { tracks } = await rpc(
            'music.radioProxy.MbTrackRadioSvr',
            'get_radio_track',
            {
              id: 99,
              num: 10,
              from: 0,
              scene: 0,
              song_ids: [],
              ext: { bluetooth: '' },
              should_count_down: 1,
            },
          )
          const songs = (tracks || []).filter((t) => t.id && midOK(t.mid))
          if (songs.length) return { songs: songs.map(song), kind: 'radio' }
        } catch {
          // there is another way
        }
      let seed = Number.isSafeInteger(id) && id > 0 ? id : undefined
      if (!seed) {
        const chart = await actions.songs(26)
        seed = chart[randomInt(0, chart.length)].id
      }
      const found = new Map()
      // some songs have only two that are like them: then on from the last one
      for (let i = 0; i < 3 && found.size < 8; i++) {
        const { vecSong } = await rpc(
          'music.recommend.TrackRelationServer',
          'GetSimilarSongs',
          { songid: seed },
        )
        const rows = (vecSong || [])
          .map((row) => row.track)
          .filter((t) => t?.id && midOK(t.mid) && t.id !== id)
        if (!rows.length) break
        for (const t of rows) found.set(t.id, song(t))
        seed = rows.at(-1).id
      }
      if (!found.size) throw Error('Nothing alike')
      return { songs: [...found.values()], kind: 'similar' }
    },
    lists,
    search,
    login: () => website(win, store, { ...profile, done: entered }),
    manage: () => website(win, store, profile),
    async logout() {
      await store.clearStorageData()
      await store.cookies.flushStore()
    },
    async songs(id) {
      if (id === 26) {
        const data = await rpc('musicToplist.ToplistInfoServer', 'GetDetail', {
          topid: 26,
          offset: 0,
          num: 100,
        })
        return data.songInfoList.map(song)
      }
      const songs = []
      const seen = new Set()
      for (;;) {
        const page = await playlist(id, songs.length, 100)
        if (!page.songlist?.length || seen.has(page.songlist[0].mid)) break
        seen.add(page.songlist[0].mid)
        songs.push(...page.songlist.map(song))
        if (!(songs.length < page.total_song_num)) break
      }
      return songs
    },
    async artist(id) {
      const r = await rpc(
        'music.web_singer_info_svr',
        'get_singer_detail_info',
        { sort: 5, singermid: id, sin: 0, num: 50 },
      )
      return {
        name: r.singer_info.name,
        cover: image(1, id),
        description: r.singer_brief,
        songs: r.songlist.map(song),
      }
    },
    /** the albums of an artist, the newest first */
    async albums(id) {
      const { albumList } = await rpc(
        'music.musichallAlbum.AlbumListServer',
        'GetAlbumList',
        { singerMid: id, order: 0, begin: 0, num: 80 },
      )
      return (albumList || []).map((t) => ({
        id: t.albumMid,
        name: t.albumName,
        cover: image(2, t.albumMid),
        subtitle: t.publishDate?.slice(0, 4),
        count: t.totalNum,
      }))
    },
    async album(id) {
      const r = await rpc(
        'music.musichallAlbum.AlbumSongList',
        'GetAlbumSongList',
        { albumMid: id, begin: 0, num: 100, order: 2 },
      )
      const songs = r.songList.map((t) => song(t.songInfo))
      return {
        name: songs[0]?.album?.name || '专辑',
        cover: image(2, id),
        description: songs[0]?.artist,
        songs,
      }
    },
    async lyrics(id) {
      const r = await rpc(
        'music.musichallSong.PlayLyricInfo',
        'GetPlayLyricInfo',
        { songID: id, trans: 1, roma: 1, qrc: 0, crypt: 0 },
      )
      const decode = (text) =>
        Buffer.from(text || '', 'base64').toString('utf8')
      return { original: decode(r.lyric), translated: decode(r.trans) }
    },
    /** Every quality is a file of its own here, and many songs do not have, or do
        not give, all of them. So the lower ones are asked for in the same breath,
        and the best one that is there is played. */
    async stream(id, level, info) {
      const formats = {
        lossless: ['F000', 'flac'],
        exhigh: ['M800', 'mp3', 320000],
        standard: ['M500', 'mp3', 128000],
      }
      if (
        !Object.hasOwn(formats, level) ||
        !midOK(info?.mid) ||
        !midOK(info.mediaMid)
      )
        throw Error('Invalid track')
      const all = Object.keys(formats)
      const files = all.slice(all.indexOf(level)).map((level) => {
        const [prefix, ext, br] = formats[level]
        return { level, br, name: prefix + info.mediaMid + '.' + ext }
      })
      const user = await account()
      const r = await rpc('vkey.GetVkeyServer', 'CgiGetVkey', {
        guid,
        songmid: files.map(() => info.mid),
        filename: files.map((f) => f.name),
        songtype: files.map(() => 0),
        uin: String(user?.id || 0),
        loginflag: user ? 1 : 0,
        platform: '20',
      })
      const given = (file) =>
        r.midurlinfo?.find(
          (i) => i.filename === file.name && i.purl && i.result === 0,
        )
      const best = files.find(given)
      if (!best) return { error: 'QQ 音乐未授权这首歌，请检查登录或会员状态' }
      const url = new URL(given(best).purl, r.sip[0])
      if (
        !url.hostname.endsWith('.qq.com') ||
        !url.pathname.includes(best.name.slice(0, 4))
      )
        throw Error('Unexpected audio')
      url.protocol = 'https:'
      return { url: url.href, level: best.level, br: best.br }
    },
    /** The music video as one file, no larger than `height` lines. */
    async mv(id, height = 1080) {
      // 1080 is only handed out to some accounts
      const sizes = { 10: 360, 20: 480, 30: 720, 40: 1080 }
      const user = await account()
      const r = await rpc(
        'music.stream.MvUrlProxy',
        'GetMvUrls',
        { vids: [id], request_type: 10003, guid, videoformat: 1, format: 264 },
        // what the website's own player says about itself
        { ct: 24, cv: 4747474, uin: user?.id || 0, format: 'json' },
      )
      const file = (r[id]?.mp4 || [])
        .filter((f) => f.freeflow_url?.length && sizes[f.filetype])
        .sort((a, b) => b.filetype - a.filetype)
        .find(
          (f, i, all) => sizes[f.filetype] <= height || i === all.length - 1,
        )
      if (!file) return { error: '暂无 MV' }
      // two hosts carry the same file; the mv6 one is several times as fast,
      // the other one steps in where it cannot be reached
      const urls = file.freeflow_url
        .map((u) => new URL(u))
        .sort(
          (a, b) => b.hostname.startsWith('mv6') - a.hostname.startsWith('mv6'),
        )
      if (urls.some((u) => !u.hostname.endsWith('.qq.com')))
        throw Error('Unexpected CDN')
      for (const u of urls) u.protocol = 'https:'
      const [url, spare] = new Set(urls.map((u) => u.href))
      return { url, spare, height: sizes[file.filetype] }
    },
    sound(id, { mv, rest, ...info }) {
      if (!midOK(mv)) throw Error('Invalid ID')
      return sound(id + ':' + mv, rest === true, async () => {
        const links = await Promise.all([
          actions.stream(id, 'standard', info),
          actions.mv(mv, 360),
        ])
        return links.every((l) => l.url)
          ? links.map((l) => [l.url, l.spare])
          : null
      })
    },
  }
  return actions
}

module.exports = function registerQQ(win, gate) {
  const actions = connect(win, gate, session.fromPartition('persist:qq-music'))
  ipcMain.handle('qq-music', (event, action, id, opts, info) => {
    if (
      event.senderFrame !== win.webContents.mainFrame ||
      !Object.hasOwn(actions, action)
    )
      throw Error('Invalid request')
    if (
      ['songs', 'recommendSongs', 'lyrics', 'stream', 'sound', 'edit'].includes(
        action,
      ) &&
      (!Number.isSafeInteger(id) || id <= 0)
    )
      throw Error('Invalid ID')
    if (['album', 'albums', 'artist', 'mv'].includes(action) && !midOK(id))
      throw Error('Invalid MID')
    return gate.run(() => actions[action](id, opts, info))
  })
}
module.exports.connect = connect
