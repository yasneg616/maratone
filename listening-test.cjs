const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const failed = require('./test-failed.cjs')
const path = require('node:path')
const chinese = require('./test-chinese.cjs')
const library = require('./test-library.cjs')

async function test() {
  const app = await _electron.launch({
    args: [
      '.',
      '--mute-audio',
      '--user-data-dir=' + path.resolve('test-output/listening'),
    ],
  })
  try {
    const p = await app.firstWindow()
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    p.setDefaultTimeout(process.env.CI ? 60000 : 12000)
    await p.waitForSelector('header')
    await p.evaluate(() => localStorage.clear())
    await chinese(p)
    await app.evaluate(({ session }) => {
      const store = session.fromPartition('persist:netease-web')
      const likes = [1, 2, 3]
      const song = (id) => ({
        id,
        name: '曲目' + id,
        ar: [{ name: '歌手' }],
        dt: 30000,
      })
      store.fetch = async (url, opts) => {
        const body = new URLSearchParams(opts.body)
        if (url.endsWith('account/get'))
          return Response.json({
            code: 200,
            profile: { userId: 7, nickname: '测试' },
          })
        if (url.endsWith('user/playlist'))
          return Response.json({
            playlist: [
              {
                id: 42,
                name: '账号喜欢',
                creator: { userId: 7 },
                specialType: 5,
                trackCount: likes.length,
              },
            ],
          })
        if (url.endsWith('playlist/detail'))
          return Response.json({
            playlist: {
              trackIds: likes.map((id) => ({ id })),
              tracks: likes.map(song),
            },
          })
        if (url.endsWith('playlist/manipulate/tracks')) {
          const [id] = JSON.parse(body.get('trackIds'))
          if (store.slow) {
            await new Promise((r) => setTimeout(r, 1500))
            if (store.slow === 'refuse') return Response.json({ code: 403 })
          }
          if (id === 4) return Response.json({ code: 403 })
          if (body.get('op') === 'add') likes.push(id)
          else likes.splice(likes.indexOf(id), 1)
          return Response.json({ code: 200 })
        }
        if (url.endsWith('recommend/songs'))
          return Response.json({
            code: 200,
            data: { dailySongs: [4, 5, 6].map(song) },
          })
        if (url.endsWith('player/url/v1')) {
          const [id] = JSON.parse(body.get('ids'))
          if (id === store.refused)
            return Response.json({ data: [{ code: 404, id, url: null }] })
          return Response.json({
            data: [
              {
                code: 200,
                id,
                url: 'https://m10.music.126.net/mock.wav',
                level: 'standard',
              },
            ],
          })
        }
        throw Error('Unexpected request')
      }
    })
    const wav = require('node:fs').readFileSync('public/1.wav')
    await p.route('https://m10.music.126.net/mock.wav', (r) => {
      const start = Number(
        r
          .request()
          .headers()
          .range?.match(/bytes=(\d+)/)?.[1] || 0,
      )
      return r.fulfill({
        status: 206,
        body: wav.subarray(start),
        headers: {
          'accept-ranges': 'bytes',
          'content-range':
            'bytes ' + start + '-' + (wav.length - 1) + '/' + wav.length,
        },
        contentType: 'audio/wav',
      })
    })
    await p.reload()
    // the title still grows, in steps, and moves the heart along
    await p.locator('.heart').waitFor()
    await p.waitForTimeout(600)
    await p.waitForFunction(
      () => !document.querySelector('.title').getAnimations().length,
    )
    // characters of another system's font reach below their line: whatever they
    // look like, the heart under them takes every press on it
    for (const font of ['', 'system-ui', 'serif'])
      assert.deepEqual(
        await p.evaluate((font) => {
          document.documentElement.style.setProperty('--ui', font)
          if (!font) document.documentElement.style.removeProperty('--ui')
          const { x, y, width, height } = document
            .querySelector('.heart button')
            .getBoundingClientRect()
          return [0.1, 0.5, 0.9]
            .map((k) =>
              document.elementFromPoint(x + width / 2, y + height * k),
            )
            .filter((e) => !e.closest('.heart'))
            .map((e) => e.outerHTML.slice(0, 80))
        }, font),
        [],
      )
    await p.evaluate(() =>
      document.documentElement.style.removeProperty('--ui'),
    )
    /** What the notice at the lower right says, once the platform has answered. */
    const told = (text) =>
      p.waitForFunction((text) => {
        const said = document.querySelector('.notice-head[aria-busy=false]')
        return said?.textContent === text
      }, text)
    await click('取消喜欢 · 网易云音乐')
    await told('红心剩下 2 首')
    await click('喜欢 · 网易云音乐')
    await p.locator('.heart button[aria-pressed=true]:enabled').waitFor()
    await told('红心达到 3 首！')
    await p.screenshot({ path: 'test-output/notice.png', scale: 'css' })
    await click('撤销')
    await p.locator('.heart button[aria-pressed=false]:enabled').waitFor()
    await told('红心剩下 2 首')
    // in an upright window it hangs from the top: the song can still be paused
    const size = (w, h) =>
      app.evaluate(
        ({ BrowserWindow }, [w, h]) => {
          const win = BrowserWindow.getAllWindows()[0]
          const was = win.getContentSize()
          win.setMinimumSize(300, 300)
          win.setContentSize(w, h)
          return was
        },
        [w, h],
      )
    const was = await size(390, 780)
    await p.waitForFunction(() => innerWidth < 420)
    await click('喜欢 · 网易云音乐')
    await p.locator('.heart button[aria-pressed=true]:enabled').waitFor()
    await told('红心达到 3 首！')
    const [low, key] = await p.evaluate(() => [
      document.querySelector('.notice-body').getBoundingClientRect().bottom,
      document.querySelector('.controls .play').getBoundingClientRect().top,
    ])
    assert.ok(low < key, 'The notice leaves the play key free')
    await size(...was)
    await p.waitForFunction(() => innerWidth > 420)
    // it goes away by itself, and nothing of it lies over the page
    await p.waitForFunction(() => !document.querySelector('.notice'))
    // while the platform thinks nothing is claimed; put away, only a refusal
    // brings it back
    const slow = (how) =>
      app.evaluate(({ session }, how) => {
        session.fromPartition('persist:netease-web').slow = how
      }, how)
    await slow('refuse')
    await click('取消喜欢 · 网易云音乐')
    await p.locator('.notice-head[aria-busy=true]').waitFor()
    await p.locator('.notice').click({ position: { x: 90, y: 20 } })
    await p.locator('.notice-aside').waitFor({ state: 'attached' })
    await told('红心没有取消')
    assert.equal(await p.locator('.notice-aside').count(), 0)
    await p.locator('.heart button[aria-pressed=true]:enabled').waitFor()
    await p.locator('.notice').click({ position: { x: 90, y: 20 } })
    await p.waitForFunction(() => !document.querySelector('.notice'))
    await slow('')
    await click('推荐')
    await p.locator('.list:not(.act-layer *)').getByText('曲目4').click()
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0,
    )
    // paused, the cover stands apart; playing shuts it
    await click('暂停')
    await p.locator('.halves-apart').waitFor({ state: 'attached' })
    await p.waitForTimeout(700)
    await p.screenshot({ path: 'test-output/paused.png', scale: 'css' })
    await click('播放')
    await p.locator('.halves').waitFor({ state: 'detached' })
    await click('喜欢 · 网易云音乐')
    await told('红心没有加上')
    await click('收藏到本机')
    await told('红心达到 1 首！')
    assert.equal(
      await p.locator('.heart button').first().getAttribute('aria-pressed'),
      'false',
    )
    await p.getByText('本机已收藏').waitFor()
    await p.screenshot({ path: 'test-output/heart-deck.png', scale: 'css' })
    const picker = p.getByRole('dialog', { name: '加到哪张歌单？' })
    const row = (name) => picker.getByRole('button', { name })
    const lists = () => p.evaluate(() => localStorage.getItem('playlists'))
    await click('加入歌单')
    await row(/账号喜欢/).waitFor()
    assert.equal(await row(/本机喜欢/).isDisabled(), true)
    await p.keyboard.press('Escape')
    await picker.waitFor({ state: 'detached' })
    // the song that the account refuses, and one that anything refuses
    await click('加入歌单')
    await row(/账号喜欢/).click()
    await told('没有加进「账号喜欢」')
    assert.equal(await p.locator('.notice-left').count(), 0)
    const before = await lists()
    for (const undo of [true, false]) {
      await click('加入歌单')
      await row(/新建歌单/).click()
      await picker.getByRole('textbox', { name: '歌单名' }).fill('夜航')
      await click('新建并加入')
      await told('「夜航」达到 1 首！')
      if (!undo) break
      await click('撤销')
      await told('「夜航」剩下 0 首')
      assert.equal(await lists(), before)
    }
    const lib = library(p)
    await lib.home()
    await p.locator('nav').getByText('夜航').waitFor()
    await lib.open('账号喜欢')
    await lib.song('曲目2', '下一首播放')
    // the next one is looked at with a key, and what is done with it is one as well
    await p.keyboard.press('ArrowDown')
    await lib.look.locator('h2').filter({ hasText: '曲目3' }).waitFor()
    await p.keyboard.press('q')
    await p.screenshot({ path: 'test-output/heart-library.png', scale: 'css' })
    await lib.leave()
    const titles = () =>
      p.locator('.list:not(.act-layer *) > button b').allTextContents()
    assert.deepEqual(await titles(), [
      '曲目4',
      '曲目2',
      '曲目5',
      '曲目6',
      '曲目3',
    ])
    await click('打乱队列')
    assert.equal((await titles())[0], '曲目4')
    assert.equal(await p.locator('audio').evaluate((a) => a.paused), false)
    await p.getByLabel('定时暂停').selectOption('15')
    await p.evaluate(() => {
      const now = Date.now()
      Date.now = () => now + 16 * 60000
    })
    await p.waitForFunction(() => document.querySelector('audio').paused)
    const queue = await titles()
    const audio = p.locator('audio')
    await audio.evaluate((a) => {
      a.currentTime = 12
    })
    await p.waitForFunction(
      () =>
        Math.abs(
          JSON.parse(localStorage.getItem('cloud-recent'))[0].position - 12,
        ) < 0.1,
    )
    await p.reload()
    await p.waitForSelector('h1')
    assert.equal(await p.locator('h1').textContent(), '曲目4')
    assert.equal(await p.locator('.deck [aria-label=进度]').inputValue(), '12')
    assert.equal(await audio.evaluate((a) => a.paused && !a.currentSrc), true)
    await click('播放')
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 12.1,
    )
    await click('暂停')
    if (
      (await p
        .locator('.tally-queue:not(.act-layer *)')
        .getAttribute('aria-expanded')) !== 'true'
    )
      await click('播放队列')
    assert.deepEqual(await titles(), queue)
    await click('下一首')
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.1,
    )
    await click('暂停')
    await click('最近播放')
    assert.deepEqual(await p.locator('.recent-tracks b').allTextContents(), [
      queue[1],
      '曲目4',
    ])
    await p.screenshot({ path: 'test-output/recent.png', scale: 'css' })
    await p.locator('.recent-tracks').getByText('曲目4').click()
    // it was left at 12.12: only past that it can be heard again
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 12.4,
    )
    await click('暂停')
    await click('最近播放')
    assert.deepEqual(await p.locator('.recent-tracks b').allTextContents(), [
      '曲目4',
      queue[1],
    ])
    await click('清空此平台记录')
    await click('关闭最近播放')
    await p.reload()
    await p.waitForSelector('h1')
    assert.equal(
      await p.evaluate(() => localStorage.getItem('cloud-recent')),
      null,
    )
    await lib.open('本机喜欢')
    await lib.row('曲目4').waitFor()

    // the next song may not be played: it is passed over, but one that was
    // clicked says why it stays silent
    await lib.leave()
    await click('推荐')
    await p
      .locator('.list:not(.act-layer *)')
      .getByText('曲目4')
      .first()
      .click()
    await p.waitForFunction(() => !document.querySelector('audio').paused)
    await app.evaluate(({ session }) => {
      session.fromPartition('persist:netease-web').refused = 5
    })
    await click('下一首')
    await p.waitForFunction(
      () =>
        document.querySelector('h1').textContent === '曲目6' &&
        !document.querySelector('audio').paused,
    )
    await p
      .locator('.list:not(.act-layer *)')
      .getByText('曲目5')
      .first()
      .click()
    await p.getByText('暂无完整播放权限', { exact: false }).first().waitFor()
    assert.equal(await p.locator('h1').textContent(), '曲目5')
    console.log(
      'PASS: verified cloud likes, explicit local fallback, playlist persistence, queue, songs passed over, sleep',
    )
  } catch (error) {
    await failed(app, 'listening', error)
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
