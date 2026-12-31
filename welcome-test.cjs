// The first page (src/welcome.tsx): the chart, an account or a folder of one's own, by
// mouse and by keys, only for whoever is new here, and only once.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const box = path.resolve('test-output/welcome')
let count = 0

/** A visitor of NetEase: a chart whose first song is not for them. */
function visitor({ session }) {
  const song = (id) => ({
    id,
    name: '曲目' + id,
    ar: [{ id: 900, name: '歌手' }],
    dt: 60000,
    fee: id === 1 ? 1 : 0,
  })
  const tracks = [1, 2, 3].map(song)
  globalThis.asked = 0
  session.fromPartition('persist:netease-web').fetch = async (url, opts) => {
    const asked = new URLSearchParams(opts.body)
    if (globalThis.dead) throw Error('net::ERR_INTERNET_DISCONNECTED')
    if (url.endsWith('player/url/v1')) {
      const [id] = JSON.parse(asked.get('ids'))
      const address = `https://m10.music.126.net/${id}.wav`
      return Response.json({
        data: [{ code: 200, id, url: address, level: 'standard', br: 128000 }],
      })
    }
    if (url.endsWith('account/get'))
      return Response.json({ code: 200, profile: null })
    if (url.endsWith('playlist/detail')) {
      globalThis.asked++
      return Response.json({
        playlist: { trackIds: tracks.map(({ id }) => ({ id })), tracks },
      })
    }
    throw Error('Not asked for here')
  }
}

/** Somebody starts it, with what `before` leaves in a profile of their own. */
async function start(work, { opening = 'off', before = {}, size } = {}) {
  const profile = path.join(box, String(count++))
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--lang=zh-CN', '--user-data-dir=' + profile],
  })
  const errors = []
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(process.env.CI ? 60000 : 15000)
    page.on('pageerror', (e) => errors.push(String(e)))
    await app.evaluate(visitor)
    if (size)
      await app.evaluate(({ BrowserWindow }, size) => {
        BrowserWindow.getAllWindows()[0].setContentSize(...size)
      }, size)
    await page.waitForSelector('.rail', { state: 'attached' })
    // as if it were the first time, but without the opening
    await page.evaluate(
      ([opening, before]) => {
        localStorage.clear()
        sessionStorage.clear()
        localStorage.setItem('opening', opening)
        for (const [name, value] of Object.entries(before))
          localStorage.setItem(name, value)
      },
      [opening, before],
    )
    const silence = Buffer.alloc(44 + 16000 * 8)
    silence.write('RIFF')
    silence.writeUInt32LE(silence.length - 8, 4)
    silence.write('WAVEfmt ', 8)
    for (const [value, at] of [
      [16, 16],
      [8000, 24],
      [16000, 28],
      [silence.length - 44, 40],
    ])
      silence.writeUInt32LE(value, at)
    for (const [value, at] of [
      [1, 20],
      [1, 22],
      [2, 32],
      [16, 34],
    ])
      silence.writeUInt16LE(value, at)
    silence.write('data', 36)
    await page.route('https://m10.music.126.net/**', (r) =>
      r.fulfill({ contentType: 'audio/wav', body: silence }),
    )
    await page.reload()
    const slab = (n) => page.locator('.slab').nth(n - 1)
    const gone = () =>
      page.waitForSelector('.welcome, .over', { state: 'detached' })
    const kept = () => page.evaluate(() => localStorage.getItem('welcome'))
    await work({ app, page, slab, gone, kept })
    assert.deepEqual(errors, [])
  } catch (error) {
    console.log(errors)
    await app
      .firstWindow()
      .then((p) => p.screenshot({ path: 'test-output/welcome-failed.png' }))
      .catch(() => {})
    throw error
  } finally {
    await app.close()
  }
}
// The slab can be visible before the starting connection and modal focus
// are ready. A key then has intentionally not been accepted yet.
const ready = (page) =>
  page.waitForFunction(() => {
    const dialog = document.querySelector('dialog.welcome[data-awake]:modal')
    return dialog?.contains(document.activeElement) &&
      !!dialog.querySelector('.slab[data-way="chart"] button[aria-disabled="false"]')
  })
const plays = (page, name) =>
  page.waitForFunction((name) => {
    const a = document.querySelector('audio')
    const title = document.querySelector('.bay h1')?.textContent
    return title === name && !a.paused && a.currentTime > 0.2
  }, name)

const parts = {
  /** The chart, from the first song that a visitor can hear. */
  async chart() {
    await start(async ({ page, slab, gone, kept }) => {
      await slab(1).waitFor()
      await ready(page)
      await page.waitForTimeout(900)
      await page.screenshot({ path: 'test-output/welcome.png' })
      // nothing under it answers: no key, and nothing that Tab comes to
      await page.keyboard.press('Space')
      await page.keyboard.press(',')
      assert.equal(await page.locator('dialog[open]').count(), 1)
      for (let i = 0; i < 12; i++) await page.keyboard.press('Tab')
      assert.ok(
        await page.evaluate(
          () =>
            document.activeElement === document.body ||
            !!document.activeElement.closest('.welcome'),
        ),
        'It keeps the focus',
      )
      assert.equal(
        await page.evaluate(() => document.querySelector('audio').paused),
        true,
      )
      assert.equal(await kept(), 'open')
      await slab(1).click({ position: { x: 50, y: 60 } })
      await gone()
      await plays(page, '曲目2')
      assert.equal(await kept(), 'done')
      const place = await page.locator('.tally-queue').innerText()
      assert.equal(place.replace(/\s/g, ''), '02/03')
      // not again
      await page.reload()
      await page.waitForSelector('.bay h1')
      assert.equal(await page.locator('.welcome').count(), 0)
    })
  },

  /** By keys, to the platform's own page; and another platform takes over. */
  async login() {
    for (const [id, site, keys] of [
      ['cloud', '163.com', ['2', 'Enter']],
      ['qq', 'qq.com', ['2', 'Tab', 'Enter']],
    ])
      await start(async ({ app, page, slab, gone, kept }) => {
        await slab(2).waitFor()
        await ready(page)
        await page.waitForTimeout(500)
        // these websites are far away from some computers, and nothing is told of a
        // window before its page begins to answer: here it does so at once
        await app.evaluate(({ session }) => {
          for (const name of ['persist:netease-web', 'persist:qq-music'])
            session
              .fromPartition(name)
              .protocol.handle('https', ({ headers }) =>
                /text\/html/.test(headers.get('accept'))
                  ? new Response('<title>Sign in</title>', {
                      headers: { 'content-type': 'text/html' },
                    })
                  : Response.error(),
              )
        })
        const opened = app.waitForEvent('window')
        for (const key of keys) await page.keyboard.press(key)
        const website = await opened
        await website.waitForURL((url) => url.hostname.endsWith(site), {
          waitUntil: 'commit',
        })
        await gone()
        assert.equal(await kept(), 'done')
        assert.equal(
          await page.evaluate(() => localStorage.getItem('source')),
          id,
        )
        await page.waitForSelector('.cloud')
        await website.close()
      })
  },

  /** A folder: nothing happens until one has been chosen. */
  async folder() {
    const music = path.join(box, 'music')
    fs.mkdirSync(music, { recursive: true })
    fs.copyFileSync('public/0.wav', path.join(music, '我的歌.wav'))
    await start(async ({ app, page, slab, gone, kept }) => {
      await slab(3).waitFor()
      await ready(page)
      const pick = (paths) =>
        app.evaluate(({ dialog }, paths) => {
          dialog.showOpenDialog = async () => ({
            canceled: !paths,
            filePaths: paths || [],
          })
        }, paths)
      await pick()
      await slab(3).click()
      await page.waitForTimeout(600)
      assert.equal(await slab(3).count(), 1)
      assert.equal(await kept(), 'open')
      await pick([music])
      await page.keyboard.press('3')
      await gone()
      await page.locator('.songrow').getByText('我的歌').waitFor()
      assert.equal(await kept(), 'done')
    })
  },

  /** Past it: with Escape, or without a network. */
  async skip() {
    await start(
      async ({ app, page, slab, gone, kept }) => {
        await slab(3).waitFor()
        await ready(page)
        await page.waitForTimeout(700)
        const cut = await page.evaluate(() =>
          [...document.querySelectorAll('.slab')].flatMap((slab) => {
            const all = slab.getBoundingClientRect()
            return [...slab.querySelectorAll('h2, p, button')].filter((el) => {
              const r = el.getBoundingClientRect()
              return r.bottom > all.bottom + 1 || r.right > all.right + 1
            })
          }),
        )
        assert.equal(cut.length, 0, 'All of it fits a narrow window')
        await page.screenshot({ path: 'test-output/welcome-tall.png' })
        await app.evaluate(() => (globalThis.dead = true))
        await page.keyboard.press('Escape')
        await gone()
        assert.equal(await kept(), 'done')
        await page.keyboard.press('Space')
        await plays(page, 'Drift')
      },
      { size: [420, 700] },
    )
    await start(async ({ app, page, slab, gone }) => {
      await slab(1).waitFor()
      await ready(page)
      await app.evaluate(() => (globalThis.dead = true))
      await page.keyboard.press('1')
      await gone()
      await page
        .locator('.deck output')
        .getByText('现在没有网络，只能播放本机的音乐。')
        .waitFor()
    })
  },

  /** Whoever has used the player before is not asked, also without motion. */
  async known() {
    await start(
      async ({ page, kept }) => {
        await page.waitForSelector('.bay h1')
        assert.equal(await page.locator('.welcome').count(), 0)
        assert.equal(await kept(), 'done')
      },
      { before: { source: 'cloud' } },
    )
    await start(
      async ({ page, slab, gone }) => {
        await slab(1).waitFor()
        await ready(page)
        await page.keyboard.press('1')
        await gone()
        await plays(page, '曲目2')
      },
      { before: { fx: 'off' } },
    )
  },

  /** The opening goes over to it. */
  async opening() {
    await start(
      async ({ page }) => {
        await page.waitForSelector('.opening')
        const awake = () => page.locator('.welcome[data-awake]').count()
        assert.equal(await awake(), 0)
        await page.waitForSelector('.welcome[data-awake]')
        await page.waitForSelector('.opening', { state: 'detached' })
        assert.ok(
          await page.evaluate(() =>
            document.querySelector('.welcome').matches(':modal'),
          ),
        )
      },
      { opening: 'short' },
    )
  },
}
async function test() {
  fs.rmSync(box, { recursive: true, force: true })
  fs.mkdirSync(box, { recursive: true })
  const only = process.argv.slice(2)
  for (const [name, part] of Object.entries(parts)) {
    if (only.length && !only.includes(name)) continue
    await part()
    console.log('PASS: the first page,', name)
  }
}
test().catch((error) => {
  console.error(error)
  process.exit(1)
})
