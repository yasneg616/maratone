const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const failed = require('./test-failed.cjs')
const path = require('node:path')
const chinese = require('./test-chinese.cjs')
const library = require('./test-library.cjs')

/** Half a minute of hits at random places, after `lead` seconds of silence. */
function beats(lead) {
  const rate = 8000
  const pcm = Buffer.alloc((32 + lead) * rate * 2)
  let seed = 7
  const random = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296
  for (let i = 0; i < 90; i++) {
    const start = Math.floor((lead + random() * 31) * rate)
    for (let j = 0; j < 1600; j++) {
      const at = (start + j) * 2
      const x = (random() - 0.5) * 24000 * Math.exp(-j / 300)
      if (at + 2 <= pcm.length)
        pcm.writeInt16LE(Math.round(pcm.readInt16LE(at) / 2 + x), at)
    }
  }
  const head = Buffer.alloc(44)
  head.write('RIFF', 0)
  head.writeUInt32LE(36 + pcm.length, 4)
  head.write('WAVEfmt ', 8)
  head.writeUInt32LE(16, 16)
  head.writeUInt16LE(1, 20)
  head.writeUInt16LE(1, 22)
  head.writeUInt32LE(rate, 24)
  head.writeUInt32LE(rate * 2, 28)
  head.writeUInt16LE(2, 32)
  head.writeUInt16LE(16, 34)
  head.write('data', 36)
  head.writeUInt32LE(pcm.length, 40)
  return Buffer.concat([head, pcm])
}

/** A playlist by its link, as the apps and the websites share it. */
async function links(app, p, click) {
  await app.evaluate(({ session }) => {
    // where the short ones lead to
    const ways = {
      '/short': 'https://music.163.com/m/playlist?app_version=9&id=77&userid=5',
      '/song': 'https://y.music.163.com/m/song?id=33894312&userid=5',
    }
    session
      .fromPartition('persist:netease-web')
      .protocol.handle('https', ({ url }) => {
        const location = ways[new URL(url).pathname]
        return new Response('', {
          status: location ? 302 : 404,
          headers: location ? { location } : {},
        })
      })
    session.fromPartition('persist:qq-music').fetch = async (url) =>
      Response.json(
        decodeURIComponent(url).includes('"disstid":7256912512')
          ? {
              'music.srfDissInfo.aiDissInfo': {
                code: 0,
                data: {
                  dirinfo: { title: 'QQ 的歌单' },
                  total_song_num: 3,
                  songlist: [],
                },
              },
            }
          : {},
      )
  })
  const find = async (text) => {
    await click('打开搜索')
    await p.fill('.global input', text)
    await p.press('.global input', 'Enter')
  }
  const hit = p.locator('.hits .songrow')
  const long = '&uct2=' + 'x'.repeat(120)
  for (const [text, id] of [
    ['https://music.163.com/#/playlist?id=71', 71],
    ['https://music.163.com/#/discover/toplist?id=72', 72],
    ['music.163.com/playlist?id=73&userid=5', 73],
    ['https://y.music.163.com/m/playlist?userid=5&id=74&creatorId=6', 74],
    [
      `分享歌单: 静 http://music.163.com/playlist/75/?userid=5${long} (@网易)`,
      75,
    ],
    ['分享歌单: 静 https://163cn.tv/short(来自@网易云音乐)', 77],
  ]) {
    const { items, total } = await p.evaluate(
      (text) =>
        window.media.cloud('search', text, { kind: 'playlist', offset: 0 }),
      text,
    )
    assert.deepEqual([total, items[0].id, items[0].count], [1, id, 2], text)
    await find(text)
    await hit.getByText('分享的歌单').waitFor()
    // one playlist: nothing to turn over, and no songs to look among
    assert.equal(await p.locator('.kinds button').count(), 1)
    await hit.locator('button').first().click()
    await p.locator('.head h2').getByText('分享的歌单').waitFor()
    // its name is there before its songs are
    await p.locator('.library .songrow').nth(1).waitFor()
    assert.equal(await p.locator('.library .songrow').count(), 2)
  }
  for (const text of [
    'https://163cn.tv/song',
    'https://163cn.tv/gone',
    'https://music.163.com/#/playlist?id=404',
  ]) {
    await find(text)
    await p
      .getByRole('note')
      .getByText(/这个链接里没有找到歌单/)
      .waitFor()
    await library(p).leave()
  }
  // a file of music is played, whoever keeps it
  await click('添加音频')
  await p.fill('input[name=url]', 'https://music.163.com/song/media/a.mp3')
  await click('加入并播放')
  await p.locator('h1').getByText('a.mp3').waitFor()
  // where songs are added a playlist is opened as well
  await click('添加音频')
  await p.fill('input[name=url]', 'https://music.163.com/#/playlist?id=71')
  await click('加入并播放')
  await hit.getByText('分享的歌单').waitFor()
  assert.equal(await p.locator('dialog[open]').count(), 0)
  // one from elsewhere says so, and leads there
  await find(
    'https://i.y.qq.com/n2/m/share/details/taoge.html?ADTAG=a&id=7256912512',
  )
  await p.getByText('这是另一个平台的链接，切换过去就能打开。').waitFor()
  assert.equal(await p.evaluate(() => localStorage.getItem('source')), 'cloud')
  await click('切换并打开 · QQ 音乐')
  await hit.getByText('QQ 的歌单').waitFor()
  assert.equal(await p.evaluate(() => localStorage.getItem('source')), 'qq')
  for (const text of [
    'https://y.qq.com/n/ryqq/playlist/7256912512',
    'https://y.qq.com/n/ryqq_v2/playlist/7256912512?ADTAG=h5',
    'https://y.qq.com/n/yqq/playsquare/7256912512.html',
    'https://i2.y.qq.com/n3/other/pages/details/playlist.html?id=7256912512&x=1',
    '7256912512',
  ])
    assert.equal(
      await p.evaluate(
        async (text) =>
          (
            await window.media.qq('search', text, {
              kind: 'playlist',
              offset: 0,
            })
          ).items[0].id,
        text,
      ),
      7256912512,
      text,
    )
  console.log('PASS: playlists by their links')
}
async function test() {
  const app = await _electron.launch({
    args: [
      '.',
      '--mute-audio',
      '--user-data-dir=' + path.resolve('test-output/cloud-test'),
    ],
  })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(process.env.CI ? 60000 : 20000)
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    const lib = library(p)
    /** The song goes into this one of the lists that are held out for it. */
    const keep = async (name) => {
      const lists = p.getByRole('dialog', { name: '加到哪张歌单？' })
      await lists.getByRole('button', { name }).click()
      await lists.waitFor({ state: 'detached' })
      await p.getByText(new RegExp(`「${name}」达到`)).waitFor()
    }
    await p.waitForSelector('h1')
    await p.evaluate(() => localStorage.clear())
    await chinese(p)
    // or what a broken run left behind is still in the page
    await p.reload()
    await p.waitForSelector('h1')
    if (process.env.NETEASE_LIVE) {
      await lib.home()
      const waiting = app.waitForEvent('window')
      await click('网易云官网登录')
      const web = await waiting
      await web
        .frameLocator('#g_iframe')
        .first()
        .getByText('扫码登录', { exact: true })
        .first()
        .waitFor({ timeout: 15000 })
      console.log('Official login loaded')
      await web.close()
      await p.getByText(/尚未检测到登录/).waitFor()
      await lib.open('热歌榜')
      await p.waitForSelector('.songrow small')
      await p.waitForFunction(
        () => document.querySelector('.songrow img').naturalWidth > 0,
      )
      await p.screenshot({ path: 'test-output/library.png' })
      const real = await p.evaluate(async () => {
        const c = window.media.cloud
        const [lyrics, album, artist] = await Promise.all([
          c('lyrics', 33894312),
          c('album', 3263929),
          c('artist', 122455),
        ])
        return [lyrics.original.length, album.songs.length, artist.songs.length]
      })
      assert.ok(real.every((n) => n > 0))
      console.log('Public playlist:', await p.locator('.songrow small').count())
      await click('关闭')
      assert.ok(
        await p.evaluate(
          async () => !!(await window.media.cloud('stream', 347230)).error,
        ),
      )
      console.log('Anonymous access denied for VIP song')
      await click('打开搜索')
      await p.fill('.global input', 'Adele')
      await click('搜索网易云')
      await p.waitForSelector('.songrow .credits')
      await p.waitForFunction(() =>
        [...document.querySelectorAll('.songrow img')]
          .slice(0, 6)
          .every((i) => i.naturalWidth > 0),
      )
      await p.screenshot({ path: 'test-output/search.png' })
      // more of them come as somebody gets there
      await p
        .locator('.songrow')
        .last()
        .evaluate((e) => e.scrollIntoView())
      await p.locator('.songrow').nth(45).waitFor({ state: 'attached' })
      for (const tab of ['歌手', '专辑', '歌单']) {
        await click(tab)
        await p.locator('.hits .songrow b').first().waitFor()
        await p.locator('.hits .songrow button').last().waitFor()
        if (tab === '专辑') {
          await p
            .locator('.hits .songrow')
            .first()
            .locator('button')
            .last()
            .click()
          await p.locator('dialog[open] p').first().waitFor()
          await click('取消')
        }
        await p.locator('.hits .songrow b').first().click()
        await p.waitForSelector('.summary')
        await click('返回')
        await p.waitForSelector('.hits')
        assert.equal(
          await p.locator('.results button.active').textContent(),
          tab,
        )
      }
      await click('歌曲')
      await p.waitForSelector('.songrow .credits')
      await p.locator('.songrow button').first().click()
      await p.waitForSelector('.lyrics small')
      console.log('Live searches, drill-down and bilingual lyrics passed')
    }
    const sounds = {
      'test.mp3': beats(0).toString('base64'),
      'test.mp4': beats(2).toString('base64'),
    }
    await app.evaluate(
      ({ session }, [live, sounds]) => {
        const s = session.fromPartition('persist:netease-web')
        const fetch = s.fetch.bind(s)
        const logged = true
        s.edits = []
        s.fetch = async (url, opts) => {
          const sound = sounds[url.split('/').at(-1)]
          if (sound) {
            const bytes = Buffer.from(sound, 'base64')
            return new Response(bytes, {
              headers: { 'content-length': String(bytes.length) },
            })
          }
          const args = new URLSearchParams(opts.body)
          const body = (data) => Response.json(data)
          if (
            /playlist\/(create|update\/name|remove|manipulate\/tracks)$/.test(
              url,
            )
          ) {
            s.edits.push([new URL(url).pathname, Object.fromEntries(args)])
            return body(
              args.get('name') === '拒绝'
                ? { code: 403, message: '无编辑权限' }
                : { code: 200 },
            )
          }
          if (url.endsWith('v3/discovery/recommend/songs'))
            return body({
              code: 200,
              data: {
                dailySongs: [
                  { id: 33894312, name: '推荐一', ar: [{ name: 'A' }] },
                  { id: 347230, name: '推荐二', ar: [{ name: 'B' }] },
                ],
              },
            })
          if (url.endsWith('cloudsearch/pc'))
            return body({
              code: 200,
              result: {
                songCount: 1,
                songs: [
                  {
                    id: 347230,
                    name: '搜索测试',
                    ar: [{ id: 10, name: 'B' }],
                    al: { id: 11, name: '测试专辑' },
                    dt: 100000,
                  },
                ],
              },
            })
          if (url.endsWith('account/get'))
            return body({
              code: 200,
              profile: logged ? { userId: 10, nickname: '测试账号' } : null,
            })
          if (url.endsWith('user/playlist')) {
            const offset = Number(args.get('offset'))
            return body({
              more: !offset,
              playlist: [
                {
                  id: 1 + offset,
                  name: offset ? '收藏测试' : '我的测试',
                  trackCount: 2,
                  creator: { userId: offset ? 12 : 10 },
                },
              ],
            })
          }
          if (
            live &&
            url.endsWith('playlist/detail') &&
            args.get('id') === '1'
          ) {
            const res = await fetch(
              'https://music.163.com/api/v3/song/detail',
              {
                ...opts,
                body: 'c=' + encodeURIComponent('[{"id":33894312}]'),
              },
            )
            const { songs } = await res.json()
            return body({
              playlist: {
                trackIds: [{ id: 33894312 }, { id: 347230 }],
                tracks: songs,
              },
            })
          }
          if (url.endsWith('playlist/detail') && args.get('id') === '404')
            return body({ code: 404 })
          if (url.endsWith('playlist/detail'))
            return body({
              playlist: {
                id: Number(args.get('id')),
                name: '分享的歌单',
                trackCount: 2,
                trackIds: [{ id: 33894312 }, { id: 347230 }],
                tracks: [
                  {
                    id: 33894312,
                    name: '测试曲',
                    ar: [{ name: 'A' }],
                    dt: 100000,
                    fee: 0,
                  },
                ],
              },
            })
          if (url.endsWith('song/detail'))
            return body({
              songs: [
                {
                  id: 347230,
                  name: '会员测试',
                  ar: [{ id: 10, name: 'B' }],
                  al: { id: 11, name: '测试专辑' },
                  dt: 100000,
                  fee: 1,
                  mv: 5056,
                },
              ],
            })
          if (
            live &&
            url.endsWith('song/lyric') &&
            args.get('id') === '33894312'
          )
            return fetch(url, opts)
          if (url.endsWith('song/lyric'))
            return body({
              lrc: { lyric: '[00:00.00]第一行\n[00:05.00]第二行' },
            })
          if (url.includes('/v1/album/'))
            return body({
              album: { name: '专辑详情', company: '厂牌' },
              songs: [],
            })
          if (url.includes('/v1/artist/'))
            return body({
              artist: { name: '歌手详情', briefDesc: '简介' },
              hotSongs: [
                {
                  id: 347230,
                  name: '会员测试',
                  ar: [{ id: 9, name: 'B' }],
                  al: { id: 11, name: '测试专辑' },
                  dt: 100000,
                },
              ],
            })
          if (url.endsWith('play/mv/url'))
            return body({
              data: {
                code: 200,
                r: Number(args.get('r')),
                url: 'http://vodkgeyttp8.vod.126.net/test.mp4',
              },
            })
          const id = JSON.parse(args.get('ids'))[0]
          if (live && id === 33894312) return fetch(url, opts)
          return body({
            data: [
              {
                id,
                code: 200,
                level: args.get('level'),
                br: 320000,
                url: 'http://m10.music.126.net/test.mp3',
                freeTrialInfo: id === 33894312 ? { end: 30 } : null,
              },
            ],
          })
        }
      },
      [!!process.env.NETEASE_LIVE, sounds],
    )
    const serve = (url, file, contentType) => {
      const bytes = require('node:fs').readFileSync(file)
      return p.route(url, (r) => {
        const range = r.request().headers().range
        const start = Number(range?.match(/bytes=(\d+)/)?.[1] || 0)
        return r.fulfill({
          status: range ? 206 : 200,
          body: bytes.subarray(start),
          contentType,
          headers: {
            'accept-ranges': 'bytes',
            'access-control-allow-origin': '*',
            ...(range
              ? {
                  'content-range': `bytes ${start}-${bytes.length - 1}/${bytes.length}`,
                }
              : {}),
          },
        })
      })
    }
    await serve(
      'https://m10.music.126.net/test.mp3',
      'public/1.wav',
      'audio/wav',
    )
    await serve(
      'https://vodkgeyttp8.vod.126.net/test.mp4',
      'test-mv.webm',
      'video/webm',
    )
    await lib.home()
    await p.locator('nav').getByText('我的测试').waitFor()
    await lib.account('同步歌单')
    await lib.open('我的测试')
    await lib.list('重命名')
    await p.fill('dialog[open] input', '拒绝')
    await click('确认重命名')
    await p.getByText('无编辑权限').waitFor()
    await click('取消')
    await lib.song('会员测试', '加入歌单')
    await keep('我的测试')
    const edits = await app.evaluate(
      ({ session }) => session.fromPartition('persist:netease-web').edits,
    )
    assert.equal(edits[1][1].op, 'add')
    assert.equal(edits[1][1].pid, '1')
    assert.equal(edits[1][1].trackIds, '[347230]')
    const blocked = await p.evaluate(async () => {
      const edit = (id, data) => window.media.cloud('edit', id, data)
      await edit(0, { op: 'create', name: '云端测试' })
      await edit(1, { op: 'rename', name: '改名测试' })
      await edit(1, { op: 'del', track: 347230 })
      await edit(1, { op: 'delete' })
      return (await edit(2, { op: 'delete' })).error
    })
    assert.equal(blocked, '此歌单不可编辑')
    const writes = await app.evaluate(({ session }) =>
      session.fromPartition('persist:netease-web').edits.slice(2),
    )
    assert.deepEqual(
      writes.map(([route]) => route),
      [
        '/api/playlist/create',
        '/api/playlist/update/name',
        '/api/playlist/manipulate/tracks',
        '/api/playlist/remove',
      ],
    )
    assert.equal(writes[0][1].privacy, '10')
    assert.equal(writes[2][1].op, 'del')
    assert.equal(writes[3][1].ids, '[1]')
    await lib.home()
    await click('新建歌单')
    await p.fill('dialog[open] input', '测试本机')
    await click('确认新建歌单')
    await p.locator('nav').getByText('测试本机').waitFor()
    await p.reload()
    await p.waitForSelector('h1')
    await click('播放队列')
    await p.waitForSelector('.list:not(.act-layer *) > button')
    assert.equal(await p.locator('.list:not(.act-layer *) > button').count(), 2)
    await p.waitForSelector('.seam svg[data-platform=cloud]')
    assert.equal(await p.locator('audio').evaluate((a) => a.paused), true)
    const beforeRecommendations = await p.locator('h1').textContent()
    await click('推荐')
    await p.locator('.list:not(.act-layer *)').getByText('推荐二').waitFor()
    assert.equal(await p.locator('h1').textContent(), beforeRecommendations)
    assert.equal(await p.locator('audio').evaluate((a) => a.paused), true)
    await click('刷新')
    await p.locator('.list:not(.act-layer *)').getByText('推荐二').click()
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.1,
    )
    assert.equal(await p.locator('h1').textContent(), '推荐二')
    assert.equal(
      await p
        .locator('.list:not(.act-layer *) > button.active b')
        .textContent(),
      '推荐二',
    )
    await click('暂停')
    await click('打开搜索')
    await p.fill('.global input', '测试')
    await p.press('.global input', 'Enter')
    // the panel opens in steps, and between two of them it seems to stand still
    await lib.row('搜索测试').waitFor()
    await p.waitForFunction(() =>
      document
        .getAnimations()
        .every(
          (a) =>
            a.playState !== 'running' ||
            a.effect.getTiming().iterations === Infinity,
        ),
    )
    await lib.song('搜索测试', '加入歌单')
    await keep('测试本机')
    await lib.row('搜索测试').locator('.plank').click()
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.1,
    )
    // the search has a song that is in the queue already: it plays there
    await lib.leave()
    assert.equal(
      await p.locator('.tally-queue:not(.act-layer *) b').textContent(),
      '02/02',
    )
    await click('暂停')
    await lib.open('测试本机')
    await lib.list('重命名')
    await p.fill('dialog[open] input', '已改名')
    await click('确认重命名')
    await p.locator('nav').getByText('已改名').waitFor()
    await lib.list('删除歌单')
    await click('确认删除歌单')
    await p.locator('nav').getByText('已改名').waitFor({ state: 'detached' })
    await lib.open('收藏测试')
    // a song with a video is marked in the list, then in the strip on the cover
    await lib.row('会员测试').getByText('MV', { exact: true }).waitFor()
    await lib.row('会员测试').locator('.plank').click()
    await p.getByRole('button', { name: '看 MV', exact: true }).waitFor()
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.1,
    )
    // a song picked in a list leaves it open, and brings the whole of it along
    await lib.row('会员测试').waitFor()
    await lib.leave()
    assert.equal(
      await p.locator('.tally-queue:not(.act-layer *) b').textContent(),
      '02/02',
    )
    await click('歌词')
    await click('第二行')
    await click('暂停')
    assert.ok(await p.locator('audio').evaluate((a) => a.currentTime >= 5))
    await p.selectOption('select[aria-label=音质]', 'exhigh')
    await p.getByText(/实际 极高/).waitFor()
    await p.waitForFunction(() => {
      let a = document.querySelector('audio')
      return a.paused && a.currentTime >= 5
    })
    // the ring shows the line being sung
    await click('环盘视图')
    await p.waitForSelector('.plate-ring[data-line=第二行]', {
      state: 'attached',
    })
    await click('环盘视图')
    await p.locator('.deck .play').waitFor()
    // the song's video on the arch: it begins 2 s before the song does, which
    // is found by its sound; the line in the middle drags both
    await p.evaluate(() => {
      const make = document.createElement.bind(document)
      document.createElement = (name, options) => {
        const el = make(name, options)
        if (name === 'video') window.film = el
        return el
      }
    })
    const mv = (text) =>
      p.waitForFunction(
        (text) =>
          document.querySelector('.arc-top')?.textContent.endsWith(text),
        text,
      )
    await click('沉浸模式')
    await mv('MV 1080P · SYNC')
    await p.waitForFunction(() => !document.querySelector('.arc.intro'))
    // it reaches the edges, with nothing of the browser's own round it
    assert.deepEqual(
      await p.evaluate(() => {
        const wall = document.querySelector('.arc-wall').getBoundingClientRect()
        return [
          wall.left,
          wall.top,
          Math.round(wall.width - innerWidth),
          Math.round(wall.height - innerHeight),
        ]
      }),
      [0, 0, 0, 0],
    )
    // on a slow machine the controls have gone by now: the mouse brings them back
    await p.mouse.move(600, 300)
    await p.mouse.move(620, 310)
    const wire = p.locator('.arc').getByRole('slider', { name: '进度' })
    const line = await wire.boundingBox()
    const y = line.y + line.height / 2
    const times = () =>
      p.evaluate(() => [
        document.querySelector('audio').currentTime,
        window.film.currentTime,
      ])
    const [before] = await times()
    await p.mouse.move(line.x + 4, y)
    await p.mouse.down()
    await p.mouse.move(line.x + line.width / 2, y, { steps: 4 })
    await p.waitForFunction(() => Math.abs(window.film.currentTime - 18) < 0.3)
    assert.equal((await times())[0], before)
    await p.mouse.up()
    await p.waitForFunction(
      () => Math.abs(document.querySelector('audio').currentTime - 16) < 0.2,
    )
    await p.keyboard.press('Space')
    await p.waitForTimeout(1200)
    const [song, film] = await times()
    assert.ok(song > 16.5 && Math.abs(film - song - 2) < 0.2, `${song} ${film}`)
    await p.keyboard.press('Space')
    await p.keyboard.press('v')
    await mv('MV ---')
    await p.keyboard.press('v')
    await mv('SYNC')
    await p.keyboard.press('Escape')
    await p.waitForSelector('dialog.arc', { state: 'detached' })
    assert.equal(await p.evaluate(() => window.film.hasAttribute('src')), false)
    // the album of the song stands behind who sings it
    await p.locator('.meta').getByText('测试专辑', { exact: true }).waitFor()
    await lib.open('收藏测试')
    await lib.song('会员测试', '测试专辑')
    await p.waitForSelector('.cloud[data-page=album]')
    await lib.leave()
    await click('B')
    await p.waitForSelector('.cloud[data-page=artist]')
    await lib.row('会员测试').waitFor()
    // an artist's songs can be kept as a list of this device
    await lib.list('另存到本机')
    const copy = p.locator('dialog[open] input')
    assert.ok(await copy.inputValue(), 'It has the name of the artist')
    await copy.fill('歌手的歌')
    await click('确认另存到本机')
    await p.locator('.head h2').getByText('歌手的歌').waitFor()
    await lib.list('删除歌单')
    await click('确认删除歌单')
    await p.locator('nav').getByText('歌手的歌').waitFor({ state: 'detached' })
    await lib.open('我的测试')
    await p.locator('.songrow button').first().click()
    if (process.env.NETEASE_LIVE) {
      await p.waitForFunction(
        () =>
          document.querySelector('audio').currentTime > 1 &&
          !document.querySelector('audio').currentSrc.endsWith('test.mp3'),
      )
      await p.locator('.lyrics button').first().waitFor()
      await p.waitForFunction(
        () =>
          document.querySelector('.art img').naturalWidth > 100 &&
          document.querySelector('.art img').src.startsWith('https://'),
      )
      await p.selectOption('select[aria-label=音质]', 'lossless')
      await p.waitForFunction(
        () =>
          !document.querySelector('output') &&
          document.querySelector('audio').currentTime > 2,
      )
      console.log('Actual:', await p.locator('.quality small').textContent())
      await p.screenshot({ path: 'test-output/now.png' })
      console.log('NetEase live free stream OK')
    } else await p.getByText(/当前仅可试听/).waitFor()
    await lib.account('退出登录')
    await p.getByText('网易云官网登录').waitFor()
    await lib.leave()
    if (!(await p.locator('.list:not(.act-layer *)').count()))
      await click('播放队列')
    assert.equal(await p.locator('.list:not(.act-layer *) > button').count(), 3)
    assert.equal(await p.locator('.seam svg[data-platform]').count(), 0)
    await links(app, p, click)
    console.log(
      'PASS: simulated login, playlist pagination, track details, entitlement, logout',
    )
  } catch (error) {
    await failed(app, 'cloud', error)
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
