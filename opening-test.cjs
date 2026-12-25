/** The opening: it plays once each time the player is started, lets itself be
    skipped, and is not in the way of anything. Its pictures are in test-output.
    node opening-test.cjs */
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')

fs.mkdirSync('test-output', { recursive: true })
const profile = fs.mkdtempSync(path.resolve('test-output/opening-'))

async function open(size, run) {
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--lang=zh-CN', '--user-data-dir=' + profile],
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(process.env.CI ? 60000 : 20000)
    const errors = []
    page.on('pageerror', (e) => errors.push(e.message))
    if (size)
      await app.evaluate(({ BrowserWindow }, [w, h]) => {
        const win = BrowserWindow.getAllWindows()[0]
        win.setMinimumSize(300, 300)
        win.setContentSize(w, h)
      }, size)
    await run(page)
    assert.deepEqual(errors, [])
  } finally {
    await app.close()
  }
}
const opening = '.opening'
/** Waits for a moment of it, in seconds of the opening itself, or for its end:
    a slow computer may take longer over a picture of the page. */
const until = (page, t) =>
  page.waitForFunction(
    (t) => {
      const it = document.querySelector('.opening')
      return it ? +it.dataset.t >= t : sessionStorage.getItem('opened')
    },
    t,
    { polling: 'raf' },
  )
const gone = (page) => page.waitForSelector(opening, { state: 'detached' })
/** Seconds from now until it is gone. */
async function rest(page) {
  const from = Date.now()
  await gone(page)
  return (Date.now() - from) / 1000
}
/** What a click in the middle of the console would land on. */
const under = (page) =>
  page.evaluate(
    () => document.elementFromPoint(innerWidth / 4, innerHeight / 2).className,
  )
const slack = process.env.CI ? 20 : 0

async function test() {
  // the whole of it
  await open(null, async (page) => {
    await until(page, 0.05)
    await page.evaluate(() => {
      const gaps = (window.gaps = [])
      let last = performance.now()
      requestAnimationFrame(function look(now) {
        gaps.push(now - last)
        last = now
        if (document.querySelector('.opening')) requestAnimationFrame(look)
      })
    })
    const from = Date.now()
    const pictures = process.argv.includes('pictures')
      ? [0.9, 4.6, 5.3, 6.5, 8.4, 8.95, 9.3, 9.9]
      : [4.6, 9.3]
    for (const t of pictures) {
      await until(page, t)
      if (t === 4.6) assert.equal(await under(page), 'opening')
      await page.screenshot({
        path: `test-output/opening-${t}.png`,
        scale: 'css',
      })
    }
    // the wipe is over: the player can be used, crosses or not
    await until(page, 9.8)
    assert.notEqual(await under(page), 'opening')
    await gone(page)
    const took = (Date.now() - from) / 1000
    const gaps = await page.evaluate(() => window.gaps.sort((a, b) => a - b))
    console.log(
      `full: ${took.toFixed(1)} s, ${gaps.length} pictures,`,
      `half of them within ${gaps[gaps.length >> 1].toFixed(1)} ms,`,
      `99 in 100 within ${gaps[Math.floor(gaps.length * 0.99)].toFixed(1)} ms`,
    )
    assert(took > 10 && took < 13 + slack, 'took ' + took)
    // what stands behind it the first time (welcome-test.cjs)
    await page.waitForSelector('.welcome[data-awake]')
    await page.keyboard.press('Escape')
    await page.waitForSelector('.welcome', { state: 'detached' })
    // not again when the page is loaded anew, as after a crash
    await page.reload()
    await page.waitForSelector('.rail')
    assert.equal(await page.locator(opening).count(), 0)
  })

  // a key goes on at once, and does nothing else
  await open([440, 900], async (page) => {
    await until(page, 4.4)
    await page.screenshot({
      path: 'test-output/opening-tall.png',
      scale: 'css',
    })
    await page.keyboard.press(',')
    const took = await rest(page)
    console.log(`a key: ${took.toFixed(1)} s more`)
    assert(took < 3 + slack, 'took ' + took)
    assert.equal(await page.locator('dialog[open]').count(), 0)
    await page.keyboard.press(',')
    await page.locator('dialog[open]').waitFor()
    await page.evaluate(() => localStorage.setItem('opening', 'short'))
  })

  // the short one, and two clicks
  await open([900, 560], async (page) => {
    await page.waitForSelector(opening)
    const took = await rest(page)
    console.log(`short: ${took.toFixed(1)} s`)
    assert(took < 5 + slack, 'took ' + took)
    await page.evaluate(() => localStorage.removeItem('opening'))
  })
  await open(null, async (page) => {
    await until(page, 1)
    await page.mouse.click(300, 300)
    await page.mouse.click(300, 300)
    const took = await rest(page)
    console.log(`two clicks: ${took.toFixed(1)} s more`)
    assert(took < 2 + slack, 'took ' + took)
    // chosen in the settings
    await page.keyboard.press(',')
    await page.getByRole('button', { name: '外观', exact: true }).click()
    const row = page.getByRole('combobox', { name: '开场动画' })
    await row.waitFor()
    await page.screenshot({
      path: 'test-output/opening-setting.png',
      scale: 'css',
    })
    await row.selectOption({ label: '不播放' })
    assert.equal(
      await page.evaluate(() => localStorage.getItem('opening')),
      'off',
    )
  })

  // switched off, by itself or with all effects
  for (const [name, value] of [
    ['opening', null],
    ['fx', 'off'],
  ])
    await open(null, async (page) => {
      await page.waitForSelector('.rail')
      await page.waitForTimeout(500)
      assert.equal(await page.locator(opening).count(), 0, name)
      await page.evaluate(
        ([value]) => {
          localStorage.removeItem('opening')
          localStorage.setItem('fx', value ?? 'off')
        },
        [value],
      )
    })
}

test().then(
  () => {
    fs.rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    })
    console.log('PASS: the opening')
  },
  (error) => {
    console.error(error)
    process.exit(1)
  },
)
