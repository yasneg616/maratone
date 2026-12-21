const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const failed = require('./test-failed.cjs')
const path = require('node:path')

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
        ;(store.asked ||= []).push(
          url.split('/').slice(-2).join('/') + ' ' + (body.get('op') || ''),
        )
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
    // every press of the heart and all it shows, for when it gets stuck
    await p.evaluate(() => {
      window.trail = []
      const note = (...what) =>
        trail.push([Math.round(performance.now()), ...what].join(' '))
      for (const type of ['mousedown', 'mouseup', 'click'])
        window.addEventListener(
          type,
          (e) => note(type, e.target.tagName, e.clientX, e.clientY),
          true,
        )
      new MutationObserver(() => {
        const heart = document.querySelector('.heart')
        const b = heart?.querySelector('button')
        const at = b?.getBoundingClientRect()
        const now = b
          ? [b.ariaPressed, b.disabled, at.x, at.y, heart.textContent].join(' ')
          : 'none'
        if (now !== window.shown) note('heart', (window.shown = now))
      }).observe(document.body, {
        subtree: true,
        childList: true,
        attributes: true,
      })
    })
    await click('取消喜欢 · 网易云音乐')
    await click('喜欢 · 网易云音乐')
    await p.locator('.heart button[aria-pressed=true]:enabled').waitFor()
    await click('推荐')
    await p.locator('.list').getByText('曲目4').click()
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0,
    )
    await click('喜欢 · 网易云音乐')
    await click('收藏到本机')
    assert.equal(
      await p.locator('.heart button').first().getAttribute('aria-pressed'),
      'false',
    )
    await p.getByText('本机已收藏').waitFor()
    await p.screenshot({ path: 'test-output/heart-deck.png', scale: 'css' })
    await click('加入歌单')
    const target = p.getByLabel('目标歌单')
    await p.waitForFunction(
      () => document.querySelector('[name=target]')?.value === '42',
    )
    await target.selectOption('new')
    await p.fill('dialog[open] input', '夜航')
    await click('确认加入歌单')
    await p.locator('nav').getByText('夜航').waitFor()
    await p.locator('nav').getByText('账号喜欢').click()
    await click('下一首播放 曲目2')
    await click('加入队尾 曲目3')
    await p.screenshot({ path: 'test-output/heart-library.png', scale: 'css' })
    await click('关闭')
    const titles = () => p.locator('.list button b').allTextContents()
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
      (await p.locator('.tally-queue').getAttribute('aria-expanded')) !== 'true'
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
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 12.1,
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
    await click('网易云音乐')
    await p.locator('nav').getByText('本机喜欢').click()
    await p.locator('.songrow').getByText('曲目4').waitFor()

    // the next song may not be played: it is passed over, but one that was
    // clicked says why it stays silent
    await click('关闭')
    await click('推荐')
    await p.locator('.list').getByText('曲目4').first().click()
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
    await p.locator('.list').getByText('曲目5').first().click()
    await p.getByText('暂无完整播放权限', { exact: false }).first().waitFor()
    assert.equal(await p.locator('h1').textContent(), '曲目5')
    console.log(
      'PASS: verified cloud likes, explicit local fallback, playlist persistence, queue, songs passed over, sleep',
    )
  } catch (error) {
    console.log(
      await app.evaluate(({ session }) =>
        session.fromPartition('persist:netease-web').asked?.slice(-30),
      ),
    )
    console.log(await (await app.firstWindow()).evaluate(() => window.trail))
    await failed(app, 'listening', error)
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
