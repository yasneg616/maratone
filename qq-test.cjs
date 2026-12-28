const { _electron } = require('playwright-core')
const path = require('node:path')
const assert = require('node:assert/strict')
const chinese = require('./test-chinese.cjs')
async function test() {
  const app = await _electron.launch({
    args: [
      '.',
      '--mute-audio',
      '--user-data-dir=' + path.resolve('test-output/qq-live'),
    ],
  })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(25000)
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    await p.waitForSelector('header')
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('source', 'cloud')
      // a guest gets no song in this quality, but has to hear it all the same
      localStorage.setItem('qq-quality', 'lossless')
    })
    await chinese(p)
    await p.reload()
    await click('播放')
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0,
    )
    await p.locator('audio').evaluate((a) => {
      a.currentTime = 9
    })
    await click('暂停')
    await p.selectOption('select[aria-label=音乐平台]', 'qq')
    await click('播放队列')
    await p.waitForSelector('.list:not(.act-layer *) > button')
    console.log('Chart songs', await p.locator('.list:not(.act-layer *) > button').count())
    const sample = await p.evaluate(async () => {
      const api = window.media.qq
      const tracks = await api('songs', 26)
      const t = tracks.find(
        (t) => !t.vip && t.mid && t.album?.id && t.artists[0]?.id,
      )
      if (!t) throw Error('No free song')
      const [album, artist, lyrics] = await Promise.all([
        api('album', t.album.id),
        api('artist', t.artists[0].id),
        api('lyrics', t.id),
      ])
      return {
        title: t.title,
        index: tracks.indexOf(t),
        album: album.songs.length,
        artist: artist.songs.length,
        lyric: lyrics.original.length,
      }
    })
    console.log(sample)
    assert.ok(sample.album && sample.artist && sample.lyric)
    await p.locator('.list:not(.act-layer *) > button').nth(sample.index).click()
    await p.waitForFunction(
      () =>
        document.querySelector('audio').currentTime > 1 ||
        document.querySelector('output')?.textContent.includes('失败'),
    )
    assert.ok(await p.locator('audio').evaluate((a) => a.currentTime > 0))
    assert.equal(
      await p.locator('select[aria-label=音质]').inputValue(),
      'lossless',
    )
    const actual = await p.locator('.quality small').textContent()
    assert.match(actual, /^实际 (标准 · 128|极高 · 320) kbps$/)
    console.log('Lossless was chosen,', actual)
    await click('歌词')
    await p.waitForSelector('.lyrics button')
    await p.waitForFunction(
      () =>
        document.querySelector('.art img').naturalWidth > 0 &&
        document.querySelector('.art img').src.startsWith('https:'),
    )
    await p.screenshot({ path: 'test-output/qq-now.png' })
    await click('暂停')
    await p.locator('audio').evaluate((a) => {
      a.currentTime = 15
    })
    await p.waitForFunction(
      () => JSON.parse(localStorage.getItem('qq-recent'))[0].position >= 14.9,
    )
    await p.selectOption('select[aria-label=音乐平台]', 'cloud')
    await p.locator('h1').filter({ hasText: 'Drift' }).waitFor()
    assert.ok(
      Math.abs(+(await p.locator('.deck [aria-label=进度]').inputValue()) - 9) <
        1,
    )
    await click('最近播放')
    assert.deepEqual(await p.locator('.recent-tracks b').allTextContents(), [
      'Drift',
    ])
    await click('清空此平台记录')
    await click('关闭最近播放')
    await p.selectOption('select[aria-label=音乐平台]', 'qq')
    await p.locator('h1').filter({ hasText: sample.title }).waitFor()
    assert.equal(
      await p.locator('audio').evaluate((a) => a.paused && !a.currentSrc),
      true,
    )
    assert.equal(await p.locator('.deck [aria-label=进度]').inputValue(), '15')
    await click('播放')
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 15.1,
    )
    await click('暂停')
    console.log('Separate QQ and NetEase histories, QQ resumed after switching')
    console.log('Live audio, cover, lyrics OK')
    await click('打开搜索')
    await p.fill('.global input', '周杰伦')
    await click('搜索QQ音乐')
    await p.waitForSelector('.songrow[data-id]')
    console.log('Songs', await p.locator('.songrow').count())
    for (const tab of ['歌手', '专辑']) {
      await p.getByRole('tab', { name: tab }).click()
      await p.waitForSelector('.hits .songrow')
      console.log(tab, await p.locator('.hits .songrow').count())
    }
    await click('打开搜索')
    await p.fill('.global input', '7032190530')
    await click('搜索QQ音乐')
    await p.getByRole('tab', { name: '歌单' }).click()
    await p.locator('.hits .songrow b').first().click()
    await p.waitForSelector('.songrow[data-id]')
    console.log('Playlist songs', await p.locator('.songrow').count())
    const opened = app.waitForEvent('window')
    await click('QQ 音乐官网登录')
    const popup = await opened
    await popup
      .getByText(/QQ登录|登录/)
      .first()
      .waitFor()
    await popup.getByText('立即登录', { exact: true }).first().click()
    await popup.getByText('QQ登录', { exact: true }).first().waitFor()
    await popup.getByText('微信登录', { exact: true }).first().waitFor()
    console.log(
      'QQ and WeChat login controls visible',
      new URL(popup.url()).origin,
    )
    await popup.close()
    await p.getByText(/尚未检测到登录/).waitFor()
    await app.evaluate(async ({ session }) => {
      const s = session.fromPartition('persist:qq-music')
      const original = s.fetch.bind(s)
      s.fetch = async (url, options) => {
        if (options.method === 'POST') {
          s.lastWrite = JSON.parse(options.body).req_0
          return Response.json({ req_0: { code: 0, data: { retCode: 0 } } })
        }
        const module = 'music.recommend.RecommendFeed'
        if (url.includes(module))
          return Response.json({
            [module]: {
              code: 0,
              data: {
                v_shelf: [
                  {
                    v_niche: [
                      {
                        v_card: [
                          { id: '11', type: 500, title: '精选' },
                          { id: '12', type: 300, title: '视频' },
                          {
                            id: '13',
                            type: 500,
                            subtype: 510,
                            title: '每日30首',
                          },
                          { id: '11', type: 500, title: '重复' },
                        ],
                      },
                    ],
                  },
                ],
              },
            },
          })
        if (url.includes('fcg_user_created_diss'))
          return Response.json({
            data: {
              disslist: [
                {
                  tid: 12345678,
                  diss_name: '模拟自建',
                  song_cnt: 10,
                  dirid: 201,
                },
              ],
            },
          })
        if (url.includes('fcg_get_profile_order_asset'))
          return Response.json({
            data: {
              cdlist: [{ dissid: 12345679, dissname: '模拟收藏', songnum: 10 }],
            },
          })
        return original(url, options)
      }
      await s.cookies.set({
        url: 'https://y.qq.com/',
        name: 'uin',
        value: 'o12345678',
      })
    })
    try {
      const feed = await p.evaluate(() => window.media.qq('recommend'))
      assert.deepEqual(feed.lists, [
        { id: 13, name: '每日30首' },
        { id: 11, name: '精选' },
      ])
      await assert.rejects(
        p.evaluate(() => window.media.qq('recommendSongs', -1)),
        /Invalid ID/,
      )
      const lists = await p.evaluate(() => window.media.qq('lists'))
      const add = (id) =>
        p.evaluate(
          (id) => window.media.qq('edit', id, { op: 'add', track: [33, 33] }),
          id,
        )
      assert.ok((await add(12345679)).error)
      assert.equal((await add(12345678)).id, 12345678)
      const write = await app.evaluate(
        ({ session }) => session.fromPartition('persist:qq-music').lastWrite,
      )
      assert.equal(write.method, 'AddSonglist')
      assert.deepEqual(write.param, {
        dirId: 201,
        v_songInfo: [{ songId: 33, songType: 13 }],
      })
      assert.deepEqual(
        lists.map((l) => [l.name, l.own]),
        [
          ['模拟自建', true],
          ['模拟收藏', false],
        ],
      )
      await assert.rejects(
        p.evaluate(() => window.media.cloud('account')),
        /Inactive platform/,
      )
      await assert.rejects(
        p.evaluate(() => window.media.qq('edit', 12345678, { op: 'delete' })),
      )
    } finally {
      await p.evaluate(() => window.media.qq('logout'))
    }
    assert.equal(await p.evaluate(() => window.media.qq('account')), null)
    await p.selectOption('select[aria-label=音乐平台]', 'cloud')
    await p.waitForSelector('h1')
    console.log('PASS: switch back')
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
