const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const failed = require('./test-failed.cjs')
const fs = require('node:fs')

async function test() {
  const app = await _electron.launch({
    args: [
      '.',
      '--mute-audio',
      '--user-data-dir=' + require('node:path').resolve('test-output/profile'),
    ],
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(process.env.CI ? 60000 : 6000)
    const click = (name) =>
      page.getByRole('button', { name, exact: true }).click()
    await page.waitForSelector('h1', { state: 'attached' })
    // a run before this one may have left the queue or the ring open
    await page.evaluate(() => {
      localStorage.removeItem('sheet')
      localStorage.removeItem('ring-view')
      localStorage.removeItem('cloud-recent')
      localStorage.removeItem('fade')
      localStorage.removeItem('tray')
    })
    await page.reload()
    await page.waitForSelector('h1')
    // folded: no list, no search field, our own logo on the seam
    assert.equal(await page.locator('.list').count(), 0)
    assert.equal(await page.locator('.global input').isVisible(), false)
    assert.equal(await page.locator('.seam svg[data-platform]').count(), 0)
    await page.screenshot({ path: 'test-output/player.png' })
    await click('打开搜索')
    await page.waitForFunction(
      () => document.activeElement?.ariaLabel === '全局搜索',
    )
    await page.keyboard.press('Escape')
    await page.locator('.global input').waitFor({ state: 'hidden' })
    await page.keyboard.press('/')
    await page.locator('.global input').waitFor()
    await page.keyboard.press('Enter')
    await page.locator('.global input').waitFor({ state: 'hidden' })
    await click('播放队列')
    await page.waitForSelector('.list button')
    await click('播放')
    await page.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.15,
    )
    const gain = () => page.locator('audio').evaluate((a) => a.volume)
    // no fade unless it is switched on: full volume from the first beat
    assert.equal(await gain(), 0.65)
    const flip = async (name) => {
      await page.keyboard.press(',')
      await page.getByRole('switch', { name, exact: true }).click()
      await page.keyboard.press('Escape')
      await page.locator('dialog[open]').waitFor({ state: 'detached' })
    }
    await flip('淡入淡出')
    await page.locator('audio').evaluate((a) => {
      a.currentTime = 0.5
    })
    await page.waitForFunction(() => {
      const a = document.querySelector('audio')
      return a.volume > 0 && a.volume < 0.4
    })
    const intro = await gain()
    await page.locator('audio').evaluate((a) => {
      a.currentTime = 10
    })
    await page.waitForFunction(
      () => document.querySelector('audio').volume === 0.65,
    )
    await page.locator('audio').evaluate((a) => {
      a.currentTime = a.duration - 1.5
    })
    await page.waitForFunction(() => {
      const a = document.querySelector('audio')
      return a.volume > 0 && a.volume <= 0.33
    })
    console.log('Gain at intro, middle, outro', intro, 0.65, await gain())
    await click('暂停')
    await click('下一首')
    assert.equal(await page.textContent('h1'), 'Afterburn')
    await click('上一首')
    await page.waitForFunction(
      () =>
        document.querySelector('audio').currentTime > 0.1 &&
        document.querySelector('audio').duration === 38.4,
    )
    await page
      .locator('audio')
      .evaluate((a) => (a.currentTime = a.duration - 0.15))
    await page.waitForFunction(
      () => document.querySelector('h1').textContent === 'Afterburn',
    )
    await click('添加音频')
    await page.locator('input[type=file]').setInputFiles('public/2.wav')
    await page.waitForFunction(
      () =>
        document.querySelector('audio').currentSrc.startsWith('blob:') &&
        document.querySelector('audio').currentTime > 0.1,
    )
    await click('添加音频')
    await page.fill('input[name=url]', 'file:///wrong')
    await click('加入并播放')
    assert.equal(await page.locator('.list button').count(), 4)
    // a long queue scrolls in its own place and stays off the rail
    const fit = await page.evaluate(() => {
      const list = document.querySelector('.list')
      const row = list.lastElementChild
      const extra = Array.from({ length: 60 }, () => row.cloneNode(true))
      list.append(...extra)
      const over =
        list.getBoundingClientRect().bottom -
        document.querySelector('.rail').getBoundingClientRect().top
      const scrolls = list.scrollHeight > list.clientHeight + 100
      extra.forEach((el) => el.remove())
      return { over: Math.round(over), scrolls }
    })
    assert.ok(fit.over <= 1 && fit.scrolls, JSON.stringify(fit))
    await page.route('https://example.test/test.wav', (r) =>
      r.fulfill({
        body: fs.readFileSync('public/1.wav'),
        contentType: 'audio/wav',
      }),
    )
    await page.fill('input[name=url]', 'https://example.test/test.wav')
    await click('加入并播放')
    await page.waitForFunction(
      () =>
        document.querySelector('audio').currentSrc.startsWith('https:') &&
        document.querySelector('audio').currentTime > 0.1,
    )
    await click('暂停')
    if (process.env.SIGNAL_TEST_URL) {
      await click('添加音频')
      await page.fill('input[name=url]', process.env.SIGNAL_TEST_URL)
      await click('加入并播放')
      await page.waitForFunction(
        () =>
          document.querySelector('audio').currentTime > 1 &&
          !document.querySelector('audio').paused,
        null,
        { timeout: 18000 },
      )
      await click('暂停')
      console.log('Live HTTPS playback passed')
    }
    // 环盘视图: the deck is gone, and the cover is the one big control
    await click('环盘视图')
    await page.waitForFunction(
      () => document.documentElement.className === 'ring-view',
    )
    await page.locator('.deck .play').waitFor({ state: 'hidden' })
    const audio = () =>
      page.evaluate(() => {
        const a = document.querySelector('audio')
        return { paused: a.paused, at: a.currentTime / a.duration }
      })
    const song = () =>
      page.evaluate(() => document.querySelector('h1').textContent)
    // the title and artist stand in the ring's slot; of the block only the mark
    const credit = await page.evaluate(() => ({
      title: [...document.querySelectorAll('.credit b i')]
        .map((i) => i.dataset.t)
        .join(''),
      real: document.querySelector('h1').textContent,
      artist: document.querySelector('.credit small').dataset.t,
    }))
    assert.equal(credit.title, credit.real)
    assert.ok(credit.artist)
    const block = (size) =>
      page.waitForFunction(
        (size) =>
          getComputedStyle(document.querySelector('.seam')).backgroundSize ===
          size,
        size,
      )
    await block('0% 100%')
    const cover = await page.locator('.orbit-press').boundingBox()
    const x = cover.x + cover.width / 2
    const y = cover.y + cover.height / 2
    const slide = async (by) => {
      await page.mouse.move(x, y)
      await page.mouse.down()
      for (let i = 1; i <= 8; i++)
        await page.mouse.move(x + (by * cover.width * i) / 8, y)
      await page.waitForTimeout(150)
      await page.mouse.up()
    }
    await page.mouse.click(x, y)
    await page.getByRole('button', { name: '暂停', exact: true }).waitFor()
    assert.equal((await audio()).paused, false)
    await page.mouse.click(x, y)
    await page.getByRole('button', { name: '播放', exact: true }).waitFor()
    assert.equal((await audio()).paused, true)
    // a short slide is let go: the same track, and no press either
    const before = await song()
    await slide(-0.1)
    await page.waitForTimeout(300)
    assert.equal(await song(), before)
    assert.equal((await audio()).paused, true)
    await slide(-0.5)
    await page.waitForFunction(
      (was) => document.querySelector('h1').textContent !== was,
      before,
    )
    // six o'clock on the green line is the middle of the track
    await page.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.1,
    )
    await page.mouse.click(x, y + cover.height * 0.535)
    await page.waitForFunction(() => {
      const a = document.querySelector('audio')
      return Math.abs(a.currentTime / a.duration - 0.5) < 0.05
    })
    // the ring is a record: an eighth of a turn takes the song along by as much,
    // it stands still under the hand, and then plays on
    const record = () =>
      page.evaluate(() => {
        const a = document.querySelector('audio')
        return { at: a.currentTime / a.duration, rate: a.playbackRate }
      })
    const round = (turn) => [
      x + Math.cos(turn * 2 * Math.PI) * cover.width * 0.72,
      y + Math.sin(turn * 2 * Math.PI) * cover.width * 0.72,
    ]
    const taken = await record()
    await page.mouse.move(...round(0.55))
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) await page.mouse.move(...round(0.55 + i / 80))
    await page.locator('.orbit-time').waitFor()
    assert.equal((await record()).rate, 0)
    await page.mouse.up()
    await page.waitForFunction(
      () => document.querySelector('audio').playbackRate === 1,
    )
    const gone = (await record()).at - taken.at
    assert.ok(gone > 0.1 && gone < 0.3, 'turned by ' + gone)
    assert.equal((await audio()).paused, false)
    // a slow machine must not reach the end of the song during the slide
    // nor of the one it brings before anybody has looked: every title is noted
    await page.evaluate(() => {
      window.titles = []
      new MutationObserver(() =>
        titles.push(document.querySelector('h1')?.textContent),
      ).observe(document.body, {
        subtree: true,
        childList: true,
        characterData: true,
      })
      document.querySelector('audio').currentTime = 0.1
    })
    await slide(0.5)
    await page.waitForFunction((was) => titles.includes(was), before)
    await page.waitForFunction(
      () => document.querySelector('.orbit-disc').style.translate === '',
    )
    await click('列表循环')
    assert.equal(await page.locator('audio').evaluate((a) => a.loop), true)
    await click('单曲循环')
    await click('静音切换')
    assert.equal(await page.locator('audio').evaluate((a) => a.volume), 0)
    await click('静音切换')
    await click('环盘视图')
    await block('100% 100%')
    await page.waitForFunction(() => document.documentElement.className === '')
    await page.locator('.deck .play').waitFor()
    // the close button leaves the player in the tray, and the tray's menu ends it
    const shown = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].isVisible(),
      )
    await flip('关闭时留在托盘')
    if ((await audio()).paused) await click('播放')
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].close(),
    )
    assert.equal(await shown(), false)
    const at = (await audio()).at
    await page.waitForTimeout(700)
    assert.ok((await audio()).at !== at, 'plays on while hidden')
    await page.evaluate(() => {
      const bridge = window.media.tray
      bridge({ on: false })
    })
    await page.waitForTimeout(200)
    assert.equal(await shown(), true)
    await flip('关闭时留在托盘')
    await click('暂停')
    await click('音源通道')
    if (process.platform === 'win32') {
      await page.waitForSelector('.remote button:enabled', { timeout: 13000 })
      assert.ok(!(await page.textContent('dialog p')).startsWith('无法'))
    } else {
      // no Windows session to steer, and no web players
      assert.equal(await page.locator('.remote').count(), 0)
      assert.equal(await page.locator('dialog .platform').count(), 2)
    }
    console.log(
      'PASS: playback, queue, auto advance, local file, URL validation, intercepted HTTPS audio, ring view, session read',
    )
  } catch (error) {
    await failed(app, 'player', error)
  } finally {
    await app.close()
  }
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
