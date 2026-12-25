const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const failed = require('./test-failed.cjs')
const fs = require('node:fs')
const chinese = require('./test-chinese.cjs')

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
    await chinese(page)
    await page.reload()
    await page.waitForSelector('h1')
    // folded: no list, no search field, our own logo on the seam
    assert.equal(await page.locator('.list:not(.act-layer *)').count(), 0)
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
    await page.waitForSelector('.list:not(.act-layer *) > button')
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
    // the system is told which song it is, and shows its picture
    await page.waitForFunction(() => {
      const { title, artist, artwork } = navigator.mediaSession.metadata
      return (
        title === 'Afterburn' &&
        artist === 'Signal Research' &&
        artwork[0]?.src.startsWith('data:image/jpeg')
      )
    })
    // Space plays and pauses, whatever the mouse pressed last; only what Tab has
    // led to is pressed by it
    const plays = (on) =>
      page.waitForFunction(
        (on) => document.querySelector('audio').paused !== on,
        on,
      )
    await plays(true)
    await page.keyboard.press('Space')
    await plays(false)
    await page.locator('.deck input[aria-label=音量]').click()
    await page.keyboard.press('Space')
    await plays(true)
    await page.waitForTimeout(200)
    assert.equal(await page.textContent('h1'), 'Afterburn')
    await page.getByRole('button', { name: '播放队列', exact: true }).focus()
    await page.keyboard.press('Tab')
    await page.keyboard.press('Shift+Tab')
    await page.keyboard.press('Space')
    await page.locator('.list:not(.act-layer *)').waitFor({ state: 'detached' })
    await plays(true)
    await page.keyboard.press('Space')
    await page.locator('.list:not(.act-layer *)').waitFor()
    await page.evaluate(() => {
      document.querySelector('.deck input[aria-label=音量]').focus()
      document.activeElement.blur()
    })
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
    assert.equal(
      await page.locator('.list:not(.act-layer *) > button').count(),
      4,
    )
    // a long queue scrolls in its own place and stays off the rail
    const fit = await page.evaluate(() => {
      const list = document.querySelector('.list')
      const row = list.querySelector(':scope > button')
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
    const printed = await page.evaluate(() => {
      const { x, y, width } = document
        .querySelector('h1')
        .getBoundingClientRect()
      return [x, y, width]
    })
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
    // the title and the artist are where the console has them, in green, and not on
    // the ring; of the block only the mark is left
    const name = await page.evaluate(() => {
      const letters = [...document.querySelectorAll('.ring-title i')]
      const box = document.querySelector('.ring-name-in')
      const { x, y } = letters[0].getBoundingClientRect()
      return {
        title: letters.map((i) => i.dataset.t).join(''),
        real: document.querySelector('h1').textContent,
        artist: document.querySelector('.ring-by i').dataset.t,
        ink: getComputedStyle(letters[0]).color,
        lines: letters[0].getClientRects().length,
        fit: +getComputedStyle(box).scale || 1,
        at: [x, y],
      }
    })
    assert.equal(name.title, name.real)
    assert.ok(name.artist)
    assert.equal(name.ink, 'rgb(196, 239, 28)')
    assert.ok(Math.abs(name.at[0] - printed[0]) < 2, JSON.stringify(name))
    assert.equal(await page.locator('.orbit-tag').count(), 0)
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
    // the ring is a record: the cover turns along with the hand, the song stands
    // still under it, and then plays on (how far it gets: android/test.cjs)
    const round = (turn) => [
      x + Math.cos(turn * 2 * Math.PI) * cover.width * 0.72,
      y + Math.sin(turn * 2 * Math.PI) * cover.width * 0.72,
    ]
    const rate = (n) =>
      page.waitForFunction(
        (n) => document.querySelector('audio').playbackRate === n,
        n,
      )
    await page.mouse.move(...round(0.55))
    await page.mouse.down()
    for (let i = 1; i <= 10; i++) await page.mouse.move(...round(0.55 + i / 80))
    await page.locator('.orbit-time').waitFor()
    await page.waitForFunction(() => {
      const { rotate } = document.querySelector('.orbit-turn').style
      return Math.abs(parseFloat(rotate) - 0.125) < 0.01
    })
    await rate(0)
    assert.equal((await audio()).paused, false)
    await page.mouse.up()
    await rate(1)
    assert.equal((await audio()).paused, false)
    // round and round: a slow machine must not come to the end of a song and go
    // on by itself, so that only the slide can bring the one before
    const loop = (on) =>
      page.evaluate((on) => {
        document.querySelector('audio').loop = on
      }, on)
    await loop(true)
    await slide(0.5)
    await page.waitForFunction(
      (was) => document.querySelector('h1').textContent === was,
      before,
    )
    await loop(false)
    await page.waitForFunction(
      () => document.querySelector('.orbit-disc').style.translate === '',
    )
    // 播放序列: a second pull draws a strip out at the right. On its way it is the
    // name, as wide as the strip; out, it is the queue
    const tail = page.locator('.tail')
    const bar = page.getByRole('button', { name: '播放序列', exact: true })
    const pull = async (by, half) => {
      const b = await bar.boundingBox()
      const from = [b.x + b.width - 6, b.y + b.height / 2]
      await page.mouse.move(...from)
      await page.mouse.down()
      for (let i = 1; i <= 8; i++)
        await page.mouse.move(from[0] + (by * i) / 8, from[1])
      await page.waitForTimeout(150)
      await half?.()
      await page.mouse.up()
    }
    const stage = (n) =>
      page.waitForFunction(
        (n) => document.querySelector('.tail').dataset.stage === n,
        n,
      )
    await pull(-50)
    await stage('0')
    assert.equal(await tail.locator('.list').count(), 0)
    // how much of the strip is out, and how the name stands on it
    const print = () =>
      tail.evaluate((e) => {
        const [strip, word] = ['.tail-band', '.tail-band > b'].map((q) =>
          e.querySelector(q).getBoundingClientRect(),
        )
        return {
          out: innerWidth - strip.x,
          shape: [word.width, word.height, word.x - strip.x].map(Math.round),
        }
      })
    let half
    await pull(-200, async () => {
      await stage('1')
      assert.equal(await tail.locator('.list').count(), 0)
      half = await print()
      assert.ok(Math.abs(half.out - 200) < 1, JSON.stringify(half))
      await page.screenshot({ path: 'test-output/ring-name.png' })
    })
    await stage('2')
    // it is drawn out with the strip, and never changes its shape
    const whole = await print()
    assert.ok(whole.out > 300, JSON.stringify(whole))
    assert.deepEqual(half.shape, whole.shape)
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.tail-band b > i')].every((letter) =>
        /100%/.test(getComputedStyle(letter).clipPath),
      ),
    )
    const rows = tail.locator('.list > button')
    const all = await rows.count()
    assert.ok(all > 1)
    // the cover is in the middle of what is left
    await page.waitForFunction(() => {
      const middle = (q) => {
        const r = document.querySelector(q).getBoundingClientRect()
        return [r.left, r.left + r.width / 2]
      }
      return Math.abs(middle('.orbit-press')[1] - middle('.tail')[0] / 2) < 1.5
    })
    // no part of the title lies on the cover, or under the sheet
    await page.waitForTimeout(400)
    const clear = (print) =>
      page.evaluate((print) => {
        const c = document.querySelector('.orbit-press').getBoundingClientRect()
        const sheet = document.querySelector('.tail').getBoundingClientRect()
        const x = c.left + c.width / 2
        const y = c.top + c.height / 2
        const all = [...document.querySelectorAll(print)]
        return (
          all.length > 1 &&
          all
            .flatMap((i) => [...i.getClientRects()])
            .every((r) => {
              const dx = Math.max(r.left - x, 0, x - r.right)
              const dy = Math.max(r.top - y, 0, y - r.bottom)
              return Math.hypot(dx, dy) > c.width / 2 && r.right < sheet.left
            })
        )
      }, print)
    assert.ok(await clear('.ring-title i, .ring-by > *'))
    await page.screenshot({ path: 'test-output/ring-queue.png' })
    // or the title lies on the ring's wall, to the right of the cover
    const style = async (value) => {
      await page.keyboard.press(',')
      await page.selectOption('select[aria-label=环盘里歌名的样式]', value)
      await page.keyboard.press('Escape')
      await page.waitForSelector('dialog.settings', { state: 'detached' })
      await page.waitForTimeout(600)
    }
    await style('arm')
    assert.equal(await page.locator('.ring-name').count(), 0)
    assert.ok(await clear('.arm i, .arm small'))
    await page.screenshot({ path: 'test-output/ring-arm.png' })
    await style('corner')
    assert.equal(await page.locator('.arm').count(), 0)
    assert.ok(await clear('.ring-title i, .ring-by > *'))
    const active = () =>
      rows.evaluateAll((all) =>
        all.findIndex((row) => row.className === 'active'),
      )
    const other = ((await active()) + 1) % all
    await rows.nth(other).click()
    await page.waitForFunction(
      (n) =>
        document.querySelectorAll('.tail .list > button')[n].className ===
        'active',
      other,
    )
    const way = (name) => tail.getByRole('radio', { name, exact: true })
    await way('单曲循环').click()
    assert.equal(await page.locator('audio').evaluate((a) => a.loop), true)
    await way('列表循环').click()
    assert.equal(await page.locator('audio').evaluate((a) => a.loop), false)
    // Space is not taken by what the mouse pressed here either
    await page.waitForFunction(() => !document.querySelector('audio').paused)
    await page.keyboard.press('Space')
    await page.waitForFunction(() => document.querySelector('audio').paused)
    await page.keyboard.press('Escape')
    await stage('0')
    await page.keyboard.press('q')
    await stage('2')
    // the bar is gone while the queue is out; pushed back by one of its rows it is
    // the name again, and no song is chosen by that
    await bar.waitFor({ state: 'hidden' })
    const same = await page.textContent('h1')
    const row = await rows.nth(((await active()) + 1) % all).boundingBox()
    await page.mouse.move(row.x + 40, row.y + 9)
    await page.mouse.down()
    await page.mouse.move(row.x + 90, row.y + 9)
    await page.mouse.move(row.x + 220, row.y + 9)
    await stage('1')
    await rows.first().waitFor({ state: 'hidden' })
    await page.mouse.up()
    await stage('0')
    assert.equal(await page.textContent('h1'), same)
    await bar.click()
    await stage('2')
    await tail
      .getByRole('button', { name: '收起播放序列', exact: true })
      .click()
    await stage('0')
    await bar.waitFor()
    await click('列表循环')
    assert.equal(await page.locator('audio').evaluate((a) => a.loop), true)
    await click('单曲循环')
    assert.equal(await page.locator('audio').evaluate((a) => a.loop), false)
    await click('随机播放')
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
      assert.equal(await page.locator('dialog .platform').count(), 3)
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
