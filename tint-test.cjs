// 配色: every ready set and every colour of one's own can be read, each part takes
// its own, all windows follow at once. And 桌面歌词: a line can be read when it is
// sung, not a quarter of a second later.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const chinese = require('./test-chinese.cjs')

fs.mkdirSync('test-output', { recursive: true })
async function launch(name) {
  const box = fs.mkdtempSync(path.resolve(`test-output/${name}-`))
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + path.join(box, 'profile')],
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(process.env.CI ? 60000 : 9000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await chinese(page)
  await page.waitForSelector('.opening', { state: 'detached' })
  /** the window with the desktop lyrics */
  const desk = async () => {
    await page.keyboard.press('l')
    for (let i = 0; app.windows().length < 2 && i < 100; i++)
      await page.waitForTimeout(100)
    const pane = app.windows().find((w) => w !== page)
    await pane.waitForSelector('.run-bar')
    return pane
  }
  return { app, page, desk, box, errors }
}
const light = (c) => {
  const [r, g, b] = c.map((v) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
const contrast = (a, b) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}

async function colours() {
  const one = await launch('tint')
  const { app, page, errors } = one
  const press = (name) =>
    page.getByRole('button', { name, exact: true }).click()
  const open = async () => {
    // the opening may still take a key in the moment it goes
    await press('设置')
    await page
      .locator('.setup nav')
      .getByRole('button', { name: '配色' })
      .click()
  }
  const close = async () => {
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog.settings', { state: 'detached' })
  }
  const set = (name) => page.getByRole('radio', { name, exact: true }).click()
  /** a colour variable where `at` stands, as red, green and blue */
  const inks = (at, ...names) =>
    page.evaluate(
      ([at, names]) =>
        names.map((name) => {
          const el = document.createElement('i')
          el.style.color = `var(${name})`
          document.querySelector(at).append(el)
          const c = getComputedStyle(el).color
          el.remove()
          return c
            .match(/[\d.]+/g)
            .slice(0, 3)
            .map(Number)
        }),
      [at, names],
    )
  const paper = async (at = '.rail') => (await inks(at, '--ink'))[0].join()
  const ACID = '196,239,28'
  try {
    // nothing is chosen: nothing is added
    assert.equal(
      await page.evaluate(() => document.adoptedStyleSheets.length),
      0,
    )
    assert.equal(await paper(), ACID)
    await open()
    const readable = async (name) => {
      const [ground, text, dim] = await inks(
        '.rail',
        '--ink',
        '--text',
        '--dim',
      )
      assert.ok(contrast(ground, text) >= 4.5, name + ': the text')
      assert.ok(contrast(ground, dim) >= 4.4, name + ': the small text')
      const [coal, accent] = await inks('.plate', '--panel', '--acid')
      assert.ok(contrast(coal, accent) >= 4.4, name + ': the accent')
      assert.ok(contrast(accent, [21, 21, 23]) >= 4.4, name + ': on the accent')
    }
    const sets = await page.getByRole('radio').allTextContents()
    assert.equal(sets.length, 8)
    const papers = new Set()
    for (const name of sets) {
      await set(name)
      assert.equal(
        await page
          .getByRole('radio', { name, exact: true })
          .getAttribute('aria-checked'),
        'true',
      )
      await readable(name)
      papers.add(await paper())
    }
    assert.equal(papers.size, 7)
    // any colour of one's own, for the console and for the accent
    for (const own of ['#000000', '#ffffff', '#808080', '#0000ff', '#5a7a00']) {
      await page.getByLabel('主界面', { exact: true }).fill(own)
      await page.getByLabel('封面侧与弹窗的强调色', { exact: true }).fill(own)
      await readable(own)
    }
    assert.equal(
      await page.locator('[role=radio][aria-checked=true]').count(),
      0,
    )
    // one part goes back alone
    await press('恢复原来颜色 · 封面侧与弹窗的强调色')
    assert.equal((await inks('.plate', '--acid'))[0].join(), ACID)
    assert.equal(await paper(), '90,122,0')

    // each page of the console in its own
    await set('按功能分色')
    await page.screenshot({ path: 'test-output/tint-settings.png' })
    await close()
    assert.equal(await paper(), ACID)
    await press('网易云音乐')
    await page.waitForSelector('.cloud')
    assert.equal(await paper(), '75,59,255')
    assert.equal(await paper('.deck'), '75,59,255')
    await press('播放台')
    await page.waitForSelector('.cloud', { state: 'detached' })
    await page.locator('.tally-queue:not(.act-layer *)').click()
    await page.waitForSelector('.bay.open')
    assert.equal(await paper(), '255,106,42')
    await page.locator('.tally-queue:not(.act-layer *)').click()

    // the desktop lyrics and the ring follow while they are open
    const pane = await one.desk()
    const bar = (colour) =>
      pane.waitForFunction(
        (colour) =>
          getComputedStyle(document.querySelector('.run-bar'))
            .backgroundColor === colour,
        colour,
      )
    await bar('rgb(196, 239, 28)')
    await page.keyboard.press('o')
    await page.waitForTimeout(600)
    /** how much of the ring is rather red than green or blue */
    const red = async () => {
      const shot = await page.screenshot({ scale: 'css' })
      return page.evaluate(async (data) => {
        const image = new Image()
        image.src = 'data:image/png;base64,' + data
        await image.decode()
        const c = document.createElement('canvas')
        c.width = image.width
        c.height = image.height
        const pen = c.getContext('2d')
        pen.drawImage(image, 0, 0)
        const { data: p } = pen.getImageData(0, 0, c.width, c.height)
        let n = 0
        for (let i = 0; i < p.length; i += 4)
          if (p[i] > 120 && p[i] > p[i + 1] * 2 && p[i] > p[i + 2] * 1.4) n++
        return n / (p.length / 4)
      }, shot.toString('base64'))
    }
    const before = await red()
    await page.evaluate(() => document.querySelector('.tune').click())
    await page
      .locator('.setup nav')
      .getByRole('button', { name: '配色' })
      .click()
    await set('品红')
    await close()
    await page.waitForTimeout(500)
    const after = await red()
    assert.ok(after > before + 0.02, `The ring: ${before} → ${after}`)
    await bar('rgb(255, 79, 134)')
    await page.screenshot({ path: 'test-output/tint-ring.png' })
    await page.keyboard.press('o')
    await page.waitForTimeout(500)

    // still there at the next start, and gone with all other settings
    await page.reload()
    await page.waitForSelector('.rail')
    assert.equal(await paper(), '255,79,134')
    await page.waitForSelector('.opening', { state: 'detached' })
    await page.keyboard.press(',')
    await press('恢复')
    await press('再点一次确认')
    assert.equal(await paper(), ACID)
    assert.deepEqual(errors, [])
    console.log('PASS: colours')
  } catch (error) {
    await failed(app, 'tint', error)
  } finally {
    await app.close()
  }
}

async function sung() {
  const one = await launch('sung')
  const { app, page, box } = one
  try {
    const music = path.join(box, 'music')
    fs.mkdirSync(music)
    fs.copyFileSync('public/1.wav', path.join(music, 'A - B.wav'))
    // nothing about these moments fits the four reports a second
    const at = [1.6, 2.73, 4.34, 5.21, 7.26, 8.63, 9.76, 11.37, 12.24]
    fs.writeFileSync(
      path.join(music, 'A - B.lrc'),
      at
        .map((s, i) => `[00:${s.toFixed(2).padStart(5, '0')}]line ${i}`)
        .join('\n'),
    )
    await app.evaluate(({ dialog }, dir) => {
      dialog.showOpenDialog = async () => ({
        canceled: false,
        filePaths: [dir],
      })
    }, music)
    const press = (name) =>
      page.getByRole('button', { name, exact: true }).click()
    await press('网易云音乐')
    await page
      .locator('.cloud nav')
      .getByRole('button', { name: '添加音乐文件夹' })
      .click()
    await page.locator('.songrow').first().waitFor()
    const pane = await one.desk()
    // when half of the ink of each line was there, by the clock of the system
    await pane.evaluate(() => {
      window.seen = {}
      const look = () => {
        requestAnimationFrame(look)
        const text = document.querySelector('.run:not(.out) .run-text')
        if (!text || seen[text.textContent]) return
        const pen = document.createElement('canvas').getContext('2d')
        pen.fillStyle = getComputedStyle(text).color
        pen.fillRect(0, 0, 1, 1)
        if (pen.getImageData(0, 0, 1, 1).data[3] > 100)
          seen[text.textContent] = performance.timeOrigin + performance.now()
      }
      look()
    })
    await press('播放全部')
    const starts = []
    while ((starts.at(-1)?.[1] ?? 0) < at.at(-1) + 0.5) {
      starts.push(
        await page.evaluate(() => {
          const now = performance.timeOrigin + performance.now()
          const { currentTime } = document.querySelector('audio')
          return [now - currentTime * 1000, currentTime]
        }),
      )
      await page.waitForTimeout(250)
    }
    const middle = (l) => l.sort((a, b) => a - b)[l.length >> 1]
    const start = middle(starts.filter(([, t]) => t > 1).map(([s]) => s))
    const seen = await pane.evaluate(() => window.seen)
    const late = at.map((s, i) =>
      Math.round(seen['//line ' + i] - start - s * 1000),
    )
    console.log('Lines can be read this many ms after they are sung:', ...late)
    // GitHub's computers draw without a graphics card
    const most = process.env.CI ? 300 : 90
    assert.ok(Math.abs(middle([...late])) < most, late.join())
    assert.ok(
      late.filter((ms) => Math.abs(ms) < most + 70).length >= 7,
      late.join(),
    )
    assert.deepEqual(one.errors, [])
    console.log('PASS: lyrics when they are sung')
  } catch (error) {
    await failed(app, 'sung', error)
  } finally {
    await app.close()
  }
}

Promise.allSettled([colours(), sung()]).then((all) => {
  for (const { reason } of all)
    if (reason) {
      console.error(reason)
      process.exitCode = 1
    }
})
