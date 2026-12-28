// 界面大小: the sliders, the frames on the page, what is kept, and that every
// key can still be reached when all of it is as large as it gets.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const chinese = require('./test-chinese.cjs')

fs.mkdirSync('test-output', { recursive: true })
const box = fs.mkdtempSync(path.resolve('test-output/sizes-'))

async function run() {
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + path.join(box, 'data')],
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(8000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    const window = (w, h) =>
      app.evaluate(
        ({ BrowserWindow }, size) => {
          const win = BrowserWindow.getAllWindows()[0]
          win.setMinimumSize(300, 300)
          win.setContentSize(...size)
        },
        [w, h],
      )
    const ready = async () => {
      await page.waitForSelector('h1', { state: 'attached' })
      await page.waitForSelector('.opening', { state: 'detached' })
      await page.waitForTimeout(900)
    }
    await window(1280, 840)
    await chinese(page)
    await ready()
    const saved = () =>
      page.evaluate(() => JSON.parse(localStorage.getItem('sizes')))
    /** The title takes five steps to its new size. */
    const calm = () => page.waitForTimeout(350)
    /** Where everything on the page stands. */
    const places = async () => {
      await calm()
      return page.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.topbar button, h1, .stage > *, .rail > *, .deck > *, .deck button, .seam',
          ),
        ].map((e) => {
          const b = e.getBoundingClientRect()
          return [e.className, b.x, b.y, b.width, b.height].join(' ')
        }),
      )
    }
    const height = (at) =>
      page
        .locator(at)
        .first()
        .evaluate((e) => e.getBoundingClientRect().height)
    const inner = () => page.evaluate(() => innerWidth + '×' + innerHeight)
    const [own, first] = [await places(), await inner()]
    assert.equal(await page.locator('html[data-sized]').count(), 0)

    // all of it, from the settings
    const type = async () => {
      await calm()
      return page
        .locator('h1')
        .evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
    }
    const [title, nav] = [await type(), await height('.rail')]
    await page.keyboard.press(',')
    await page
      .locator('.setup nav')
      .getByRole('button', { name: '外观' })
      .click()
    await page.getByRole('slider', { name: '整体大小' }).fill('120')
    assert.deepEqual(await saved(), { all: 120 })
    assert.ok(Math.abs((await type()) / title - 1.2) < 0.02)
    assert.ok(Math.abs((await height('.rail')) / nav - 1.2) < 0.04)
    await page.getByRole('button', { name: '打开调整面板' }).click()
    const panel = page.getByRole('region', { name: '界面大小' })
    await panel.waitFor()
    assert.equal(await page.locator('dialog[open]').count(), 0)
    await panel.getByRole('button', { name: '标准', exact: true }).click()
    assert.equal(await saved(), null)
    assert.deepEqual(await places(), own)

    // one part, with its slider: nothing else gets larger
    const play = await height('.deck .play')
    await panel.getByRole('slider', { name: '播放按钮' }).fill('140')
    assert.ok(Math.abs((await height('.deck .play')) / play - 1.4) < 0.03)
    assert.equal(await type(), title)
    await panel.getByRole('slider', { name: '歌名', exact: true }).fill('80')
    assert.ok(Math.abs((await type()) / title - 0.8) < 0.02)
    await panel.getByRole('button', { name: '恢复原来大小 · 歌名' }).click()
    await panel.getByRole('button', { name: '恢复原来大小 · 播放按钮' }).click()
    assert.equal(await saved(), null)

    // the same on the page itself: the corner, the wheel, a double click
    const frame = (id) => page.locator(`.sizer-frame[data-part=${id}]`)
    // the frames follow what they stand for
    await calm()
    const grip = await frame('nav').locator('i').boundingBox()
    await page.mouse.move(grip.x + 4, grip.y + 4)
    await page.mouse.down()
    await page.mouse.move(grip.x + 34, grip.y + 24, { steps: 5 })
    await page.mouse.up()
    assert.deepEqual(await saved(), { nav: 120 })
    const tune = await frame('top').boundingBox()
    await page.mouse.move(tune.x + tune.width / 2, tune.y + tune.height / 2)
    for (let i = 0; i < 3; i++) await page.mouse.wheel(0, -100)
    await page.waitForFunction(
      () => JSON.parse(localStorage.getItem('sizes')).top === 115,
    )
    await frame('nav').dblclick()
    assert.deepEqual(await saved(), { top: 115 })

    // a part that is folded away comes out when its row is touched
    await panel.locator('[data-part=list]').click({ position: { x: 5, y: 5 } })
    await page.locator('.manifest').waitFor()

    // the ring has its own page of sliders
    await panel.getByRole('button', { name: '环盘', exact: true }).click()
    await page.waitForSelector('html.ring-view')
    await panel.getByRole('slider', { name: '环盘里的歌名' }).fill('140')
    await panel.getByRole('slider', { name: '圆环', exact: true }).fill('120')
    assert.deepEqual(await saved(), { top: 115, 'ring-title': 140, ring: 120 })
    await panel.getByRole('button', { name: '播放台', exact: true }).click()
    await page.waitForSelector('html:not(.ring-view)')

    // it is there again after a start, and Escape puts the panel away
    await page.keyboard.press('Escape')
    await panel.waitFor({ state: 'detached' })
    await page.evaluate(() => localStorage.removeItem('sheet'))
    await page.reload()
    await ready()
    assert.equal(await page.locator('html[data-sized]').count(), 1)
    assert.deepEqual(await saved(), { top: 115, 'ring-title': 140, ring: 120 })

    // as large as it gets, in windows of every kind: the keys can be reached
    for (const [w, h] of [
      [1280, 840],
      [960, 680],
      [420, 800],
      [1920, 1080],
    ]) {
      await window(w, h)
      for (const all of [70, 145, 180]) {
        await page.evaluate((n) => {
          localStorage.setItem('sizes', JSON.stringify({ all: n }))
          localStorage.setItem('sheet', 'queue')
        }, all)
        await page.reload()
        await ready()
        const lost = await page.evaluate(() =>
          [
            ...document.querySelectorAll(
              '.topbar button, .rail button, .deck button:not(.cmd *), .tally button',
            ),
          ]
            .filter(
              (e) =>
                e.checkVisibility({ visibilityProperty: true }) && !e.disabled,
            )
            .filter((e) => {
              e.scrollIntoView({ block: 'nearest' })
              const b = e.getBoundingClientRect()
              const x = b.x + b.width / 2
              const y = b.y + b.height / 2
              return !e.contains(document.elementFromPoint(x, y))
            })
            .map((e) => {
              const b = e.getBoundingClientRect()
              const name = e.getAttribute('aria-label') || e.textContent
              return `${name} ${Math.round(b.x)},${Math.round(b.y)}`
            }),
        )
        if (lost.length) {
          await page.screenshot({
            path: `test-output/sizes-${w}-${all}.png`,
            timeout: 20000,
          })
          errors.push(`${w}×${h} at ${all} %: ${lost.join(' | ')}`)
        }
      }
    }
    assert.deepEqual(errors, [])

    // the three sizes the lyrics had before v0.5.0 are carried over
    await window(1280, 840)
    await page.evaluate(() => {
      localStorage.removeItem('sizes')
      localStorage.removeItem('sheet')
      localStorage.setItem('lyric-size', 'l')
    })
    await page.reload()
    await ready()
    await page.keyboard.press(',')
    await page
      .locator('.setup nav')
      .getByRole('button', { name: '外观' })
      .click()
    await page.getByRole('button', { name: '打开调整面板' }).click()
    assert.equal(
      await panel
        .getByRole('slider', { name: '歌词', exact: true })
        .inputValue(),
      '180',
    )
    await panel.getByRole('button', { name: '全部恢复' }).click()
    assert.deepEqual(
      await page.evaluate(() => [
        localStorage.getItem('sizes'),
        localStorage.getItem('lyric-size'),
      ]),
      [null, null],
    )
    await page.keyboard.press('Escape')
    // everything is where it is without any sizes. On a small screen the window
    // may not be quite as high again as it was in the beginning
    const now = await places()
    await page.reload()
    await ready()
    assert.deepEqual(now, await places())
    if ((await inner()) === first) assert.deepEqual(now, own)
    assert.deepEqual(errors, [])
    console.log('PASS: sizes')
  } catch (error) {
    await failed(app, 'sizes', error)
  } finally {
    await app.close()
  }
}
run()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  .finally(() =>
    fs.rmSync(box, {
      recursive: true,
      force: true,
      maxRetries: 20,
      retryDelay: 200,
    }),
  )
