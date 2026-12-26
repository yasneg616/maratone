/** A computer whose graphics card is no help, or stops being one while a song is on:
    then the processor draws, and has to be spared. And a song in which nobody has
    written how long it is: the fade at its end must not start in the middle. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { _electron } = require('playwright-core')
const chinese = require('./test-chinese.cjs')
const failed = require('./test-failed.cjs')

/** Silence as MP3, at 44.1 kHz: 26 ms a frame, in as many bytes as its rate asks for.
    There is no list in front, so the first frames are taken for the measure of all. */
function mp3(...parts) {
  const RATES = { 64: 5, 320: 14 }
  return Buffer.concat(
    parts.flatMap(([kbps, seconds]) => {
      const frame = Buffer.alloc(Math.floor((144000 * kbps) / 44100))
      frame.set([0xff, 0xfb, RATES[kbps] << 4, 0])
      return Array(Math.round((seconds * 44100) / 1152)).fill(frame)
    }),
  )
}

async function open(...more) {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'maratone-plain-'))
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + data, ...more],
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(30000)
  const errors = []
  page.on('pageerror', (e) => errors.push(String(e)))
  await chinese(page)
  const key = page.locator('.deck').getByRole('button', {
    name: '播放',
    exact: true,
  })
  await key.click()
  const moved = (by) =>
    page.waitForFunction(
      (to) => document.querySelector('audio').currentTime > to,
      by,
    )
  await moved(0.5)
  return { app, page, errors, moved }
}
const look = (page) =>
  page.evaluate(() => ({
    plain: document.documentElement.hasAttribute('data-plain'),
    moving: ['.art img', '.plate-grain'].map(
      (one) => getComputedStyle(document.querySelector(one)).animationName,
    ),
  }))

async function without() {
  const { app, page, errors } = await open('--disable-gpu')
  try {
    assert.deepEqual(await look(page), {
      plain: true,
      moving: ['none', 'none'],
    })
    assert.deepEqual(errors, [])
    console.log('PASS: no graphics card, and little to draw')
  } catch (e) {
    await failed(app, 'plain', e)
  } finally {
    await app.close()
  }
}

async function lost() {
  const { app, page, errors, moved } = await open()
  try {
    const { plain, moving } = await look(page)
    if (plain) return console.log('SKIPPED: this computer has no graphics card')
    assert.deepEqual(moving, ['creep', 'grain'])
    const pid = await app.evaluate(
      ({ app }) => app.getAppMetrics().find((one) => one.type === 'GPU').pid,
    )
    process.kill(pid)
    await page.waitForFunction(() =>
      localStorage.getItem('steps').includes('the graphics card gave up'),
    )
    // the song has nothing to do with it
    const at = await page.evaluate(
      () => document.querySelector('audio').currentTime,
    )
    await moved(at + 1)
    assert.deepEqual(errors, [])
    console.log('PASS: it goes on without its graphics card')
  } catch (e) {
    await failed(app, 'plain-lost', e)
  } finally {
    await app.close()
  }
}

async function guessed() {
  const { app, page, errors } = await open()
  const file = path.join(os.tmpdir(), 'maratone-guessed.mp3')
  try {
    fs.writeFileSync(file, mp3([320, 6], [64, 60]))
    await page.evaluate(() => localStorage.setItem('fade', 'on'))
    await page.reload()
    await page.locator('input[type=file]').setInputFiles(file)
    const length = () =>
      page.evaluate(() => document.querySelector('audio').duration)
    await page.waitForFunction(
      () =>
        document.querySelector('h1').textContent.includes('guessed') &&
        document.querySelector('audio').currentTime > 0.3,
    )
    const first = await length()
    assert.ok(first < 40, 'its length was known: ' + first)
    await page.evaluate((to) => {
      const audio = document.querySelector('audio')
      audio.currentTime = to
      window.quiet = 0
    }, first - 5)
    await page.waitForFunction(
      (to) => document.querySelector('audio').currentTime > to + 1,
      first,
    )
    // as loud as it was set, and it stays that way
    const { volume, set } = await page.evaluate(async () => {
      const audio = document.querySelector('audio')
      const all = []
      for (let i = 0; i < 15; i++) {
        all.push(audio.volume)
        await new Promise((done) => setTimeout(done, 100))
      }
      return {
        volume: Math.min(...all),
        set: +(localStorage.getItem('volume') || 0.65),
      }
    })
    assert.ok(Math.abs(volume - set) < 0.01, `${volume} instead of ${set}`)
    assert.ok((await length()) > first)
    assert.deepEqual(errors, [])
    console.log('PASS: a song of unknown length is as loud at its end')
  } catch (e) {
    await failed(app, 'plain-guessed', e)
  } finally {
    fs.rmSync(file, { force: true })
    await app.close()
  }
}

;(async () => {
  await without()
  await lost()
  await guessed()
})().catch((e) => {
  console.error(e)
  process.exit(1)
})
