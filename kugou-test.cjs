// KuGou Music against its real servers, as a visitor; then a made-up account,
// for which the answers of the website are made up too.
const { _electron } = require('playwright-core')
const path = require('node:path')
const assert = require('node:assert/strict')
const chinese = require('./test-chinese.cjs')

/** 24℃温情民谣, whose number is 621086, as the app shares it */
const LINK = 'https://m.kugou.com/songlist/gcid_1zoow63qzeh0bz0e1/'

async function test() {
  const app = await _electron.launch({
    args: [
      '.',
      '--mute-audio',
      '--user-data-dir=' + path.resolve('test-output/kugou-live'),
    ],
  })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(25000)
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    const ask = (...request) =>
      p.evaluate((request) => window.media.kugou(...request), request)
    const find = async (text) => {
      await click('打开搜索')
      await p.fill('.global input', text)
      await click('搜索酷狗音乐')
    }
    await p.waitForSelector('header')
    await p.evaluate(() => {
      localStorage.clear()
      localStorage.setItem('source', 'cloud')
    })
    await chinese(p)
    await p.reload()
    await p.selectOption('select[aria-label=音乐平台]', 'kugou')
    await click('播放队列')
    await p.waitForSelector('.list:not(.act-layer *) > button')
    const chart = await ask('songs', 8888)
    // of the queue only the rows that can be seen are there; its count stands above
    await p.waitForFunction(
      (n) =>
        document
          .querySelector('.tally')
          .innerText.replace(/\s/g, '')
          .includes(n),
      '/' + chart.length,
    )
    assert.ok(chart.length > 90, 'Chart')
    assert.equal(new Set(chart.map((s) => s.id)).size, chart.length)
    const paid = chart.findIndex((s) => s.vip)
    // the first free one behind it plays by itself, so the test picks the next
    const [, free] = chart.flatMap((s, i) => (i > paid && !s.vip ? i : []))
    assert.ok(paid >= 0 && free > 0)

    // a song that has to be paid for says so; going on finds one that plays
    const pick = async (n) => {
      const list = p.locator('.list:not(.act-layer *)')
      const row = list.locator(`> button[style*="--n: ${n};"]`)
      await list.evaluate((e) => (e.scrollTop = 0))
      for (let i = 0; i < 90 && !(await row.count()); i++) {
        await list.evaluate((e) => (e.scrollTop += 150))
        await p.waitForTimeout(40)
      }
      await row.click()
    }
    await pick(paid)
    await p.getByText('这首歌在酷狗要付费。登录有会员的账号后再试。').waitFor()
    await click('下一首')
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.5,
    )
    await pick(free)
    await p.locator('h1').filter({ hasText: chart[free].title }).waitFor()
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 1,
    )
    const length = await p.locator('audio').evaluate((a) => a.duration)
    assert.ok(Math.abs(length - chart[free].duration) < 3, 'A whole song')
    assert.deepEqual(
      await p.locator('select[aria-label=音质] option').allTextContents(),
      ['标准'],
    )
    assert.equal(
      await p.locator('.quality small').textContent(),
      '实际 标准 · 128 kbps',
    )
    await p.waitForFunction(() => {
      const cover = document.querySelector('.art img')
      return cover.naturalWidth > 0 && cover.src.startsWith('https:')
    })
    await click('歌词')
    await p.waitForSelector('.lyrics button')
    await p.screenshot({ path: 'test-output/kugou-now.png' })
    console.log('Plays', chart[free].title, '-', Math.round(length) + ' s')

    // more like it, all of them free
    const more = await ask('radio', chart[free].id, {
      artist: chart[free].artists[0].name,
    })
    assert.ok(more.songs.length && more.songs.every((s) => !s.vip))
    assert.ok(['similar', 'chart'].includes(more.kind))
    const feed = await ask('recommend')
    assert.ok(feed.lists.length > 10)
    await click('暂停')

    await find('周杰伦')
    await p.locator('.songrow[data-id]').first().click({ button: 'right' })
    await p.locator('.look-facts button').first().click()
    await p.locator('.head h2').filter({ hasText: '周杰伦' }).waitFor()
    assert.ok((await p.locator('.songrow').count()) > 20, 'Songs of a singer')
    await click('返回')
    for (const tab of ['歌手', '专辑', '歌单']) {
      await p.getByRole('tab', { name: tab }).click()
      await p.waitForSelector('.hits .songrow')
      console.log(tab, await p.locator('.hits .songrow').count())
    }
    await p.getByRole('tab', { name: '专辑' }).click()
    await p.locator('.hits .songrow b').first().click()
    await p.waitForSelector('.songrow[data-id]')
    // the text that the app copies, with a link in it, goes to the playlist
    await find('分享歌单《24℃温情民谣》 ' + LINK + ' （来自酷狗音乐）')
    await p.locator('.hits .songrow b').first().click()
    await p.waitForSelector('.songrow[data-id]')
    assert.ok((await p.locator('.songrow').count()) > 20, 'Shared playlist')
    await p.screenshot({ path: 'test-output/kugou-list.png' })

    const opened = app.waitForEvent('window')
    await click('酷狗音乐官网登录')
    const popup = await opened
    const box = popup.locator('iframe[src*="login-user.kugou.com"]')
    // the page needs a moment before its button does something
    for (let i = 0; i < 20 && !(await box.count()); i++) {
      await popup.locator('._login').first().click()
      await popup.waitForTimeout(500)
    }
    await box.contentFrame().getByText('手机扫码，安全登录酷狗').waitFor()
    await popup.close()
    await p.getByText(/尚未检测到登录/).waitFor()

    const film = await ask('mv', '117613', 1080)
    assert.equal(film.height, 1080)
    assert.equal((await ask('mv', '117613', 480)).height, 432)
    for (const [request, reason] of [
      [['mv', '../x'], /Invalid video/],
      [['songs', -1], /Invalid ID/],
      [['artist', { a: 1 }], /Invalid singer/],
      [['stream', 1, 'standard', { mid: 'x' }], /Invalid track/],
      [['sound', 1, { mv: '../x' }], /Invalid ID/],
    ])
      await assert.rejects(ask(...request), reason)

    // the account: how the website asks, and what comes of each answer
    await app.evaluate(async ({ session }) => {
      const s = session.fromPartition('persist:kugou-music')
      const original = s.fetch.bind(s)
      s.fetch = (url, options) => {
        if (!url.includes('/play/songinfo')) return original(url, options)
        s.asked = Object.fromEntries(new URL(url).searchParams)
        return Promise.resolve(Response.json(s.answer))
      }
    })
    // signed in on the page, the window goes and the player knows the account
    const again = app.waitForEvent('window')
    await click('酷狗音乐官网登录')
    const gone = (await again).waitForEvent('close')
    await app.evaluate(({ session }) =>
      session.fromPartition('persist:kugou-music').cookies.set({
        url: 'https://www.kugou.com/',
        domain: '.kugou.com',
        name: 'KuGoo',
        value: 'KugooID=12345678&NickName=%u8BD5%u542C&t=made-up&a_id=1014',
      }),
    )
    await gone
    await p.waitForSelector('.logo[data-platform=kugou]')
    assert.deepEqual(await ask('account'), { id: 12345678, name: '试听' })
    assert.deepEqual(await ask('lists'), [])
    const song = chart[paid]
    const stream = async (answer) => {
      await app.evaluate(({ session }, answer) => {
        session.fromPartition('persist:kugou-music').answer = answer
      }, answer)
      return ask('stream', song.id, 'standard', song)
    }
    const file = 'http://sharefs.kugou.com/made/up.mp3'
    const given = await stream({
      status: 1,
      data: { play_url: file, bitrate: 128 },
    })
    assert.equal(given.url, file.replace('http:', 'https:'))
    const asked = await app.evaluate(
      ({ session }) => session.fromPartition('persist:kugou-music').asked,
    )
    assert.equal(asked.userid, '12345678')
    assert.equal(asked.token, 'made-up')
    assert.equal(asked.hash, song.mid)
    assert.match(asked.signature, /^[a-f0-9]{32}$/)
    const part = { play_url: file, is_free_part: 1 }
    assert.match((await stream({ status: 1, data: part })).error, /会员状态/)
    assert.match((await stream({ status: 0, err_code: 30020 })).error, /验证/)
    const foreign = { play_url: 'https://example.com/a.mp3' }
    await assert.rejects(stream({ status: 1, data: foreign }), /Unexpected/)
    await ask('logout')
    assert.equal(await ask('account'), null)
    assert.equal(await ask('lists'), null)
    console.log('The account asks as the website does, and signs out')

    await p.selectOption('select[aria-label=音乐平台]', 'cloud')
    await p.waitForSelector('h1')
    await assert.rejects(ask('account'), /Inactive platform/)
    // as somebody does it who has seen the other platform come
    await p.waitForTimeout(3000)
    await p.selectOption('select[aria-label=音乐平台]', 'kugou')
    await p.locator('h1').filter({ hasText: chart[free].title }).waitFor()
    console.log('PASS: KuGou Music')
  } catch (e) {
    const [p] = app.windows()
    await p.screenshot({ path: 'test-output/failed-kugou.png' }).catch(() => {})
    throw e
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
