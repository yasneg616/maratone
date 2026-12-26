// 动效: every one of them comes, leaves nothing behind, is never in the way of the
// hand, and none of them comes when somebody has turned them off.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const chinese = require('./test-chinese.cjs')

/** An account with one playlist of 140 songs, all with the same sound. */
function account({ session }) {
  const store = session.fromPartition('persist:netease-web')
  const ids = Array.from({ length: 140 }, (_, i) => i + 1)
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
            trackCount: ids.length,
          },
        ],
      })
    if (url.endsWith('playlist/detail'))
      return Response.json({
        playlist: {
          trackIds: ids.map((id) => ({ id })),
          tracks: ids.map(song),
        },
      })
    if (url.endsWith('player/url/v1'))
      return Response.json({
        data: [
          {
            code: 200,
            id: JSON.parse(body.get('ids'))[0],
            url: 'https://m10.music.126.net/mock.wav',
            level: 'standard',
          },
        ],
      })
    throw Error('Unexpected request')
  }
}

/** Notes what comes into the layers that belong to the movements. */
function watch() {
  window.came = new Set()
  const layers = '.act-layer, .pulled-layer, .over'
  new MutationObserver((all) => {
    for (const { target, addedNodes } of all)
      for (const node of addedNodes) {
        // the empty layers come with the player itself, and the strip that says
        // what was put where is a message, not a movement
        if (
          !(node instanceof Element) ||
          node.matches('.act-layer') ||
          node.closest('.queued-strip')
        )
          continue
        const layer = node.closest(layers) ?? target.closest(layers)
        if (layer) window.came.add(layer.className.split(' ').at(-1))
      }
  }).observe(document.body, { childList: true, subtree: true })
}

async function test(fx) {
  const box = path.resolve('test-output/motion-' + fx)
  fs.rmSync(box, { recursive: true, force: true })
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + box],
  })
  const errors = []
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(process.env.CI ? 60000 : 12000)
    p.on('pageerror', (e) => errors.push(String(e)))
    await chinese(p)
    await p.evaluate((fx) => localStorage.setItem('fx', fx), fx)
    await app.evaluate(account)
    const wav = fs.readFileSync('public/1.wav')
    await p.route('https://m10.music.126.net/mock.wav', (r) =>
      r.fulfill({ status: 200, body: wav, contentType: 'audio/wav' }),
    )
    await p.reload()
    await p.locator('.heart button:enabled').first().waitFor()
    await p.evaluate(watch)

    const button = (name) => p.getByRole('button', { name, exact: true })
    const called = (name) =>
      p.waitForFunction(
        (name) => document.querySelector('.bay h1').textContent === name,
        name,
      )
    /** Which movements came since this was last asked. */
    const came = () =>
      p.evaluate(() => {
        const all = [...window.came]
        window.came.clear()
        return all
      })
    /** Everything has arrived: nothing lies over the page, nothing is hidden. */
    const still = async () => {
      await p.waitForFunction(
        () =>
          !document.querySelector(
            '.act-layer:not(.queued) > *, .queued-fx > *, .over, .pulled-layer, .act-gone',
          ),
      )
      assert.deepEqual(
        await p.evaluate(() =>
          [...document.querySelectorAll('.bay, .bay *, .cloud, .cloud *')]
            .filter(
              (el) =>
                el.style.opacity === '0' ||
                el.style.borderColor === 'transparent',
            )
            .map((el) => el.className || el.tagName),
        ),
        [],
        'something stayed hidden',
      )
    }
    const moved = async (name) => {
      const seen = await came()
      if (fx === 'on') assert(seen.length, name + ' does not move')
      else assert.deepEqual(seen, [], name + ' moves although it is off')
      await still()
    }
    await still()
    await came()

    // another song, and several at once: the last one counts
    await called('曲目1')
    await button('下一首').click()
    await called('曲目2')
    await moved('another song')
    for (let i = 0; i < 4; i++) await button('下一首').click()
    await called('曲目6')
    await button('上一首').click()
    await called('曲目5')
    await moved('songs one after another')

    // the queue: pressed again while it still opens, it closes
    const queue = button('播放队列')
    await queue.click()
    assert.equal(await queue.getAttribute('aria-expanded'), 'true')
    assert.equal(await queue.count(), 1, 'a copy can be pressed')
    await moved('the queue')
    await queue.click()
    await queue.click()
    await queue.click()
    assert.equal(await queue.getAttribute('aria-expanded'), 'false')
    await moved('the queue three times')
    assert.equal(await p.locator('.list').count(), 0)

    // another page: its keys are there at once, each of them once
    await button('网易云音乐').click()
    for (const name of ['播放台', '网易云音乐', '音源通道'])
      assert.equal(await button(name).count(), 1, name)
    await button('播放台').click()
    await button('网易云音乐').click()
    await p.waitForSelector('.cloud')
    await moved('another page')

    // to the queue: it says so, and takes it back
    const total = () =>
      p.evaluate(
        () => JSON.parse(localStorage.getItem('cloud-queue') || '[]').length,
      )
    const before = await total()
    await p.locator('.cloud nav').getByText('账号喜欢').click()
    await button('下一首播放 曲目9').click()
    const strip = p.locator('.queued-strip')
    await strip.getByText('曲目9').waitFor()
    assert.equal(await strip.getAttribute('role'), 'status')
    // it is written from left to right, and what is not there yet cannot be pressed
    await p.waitForFunction(() => {
      const key = document.querySelector('.queued-strip button')
      const r = key.getBoundingClientRect()
      return document.elementFromPoint(r.right - 2, r.y + r.height / 2) === key
    })
    await strip.getByRole('button', { name: '撤销' }).click()
    await p.waitForFunction(
      () => !document.querySelector('.queued-strip').textContent,
    )
    assert.equal(await total(), before)
    await button('加入队尾 曲目9').click()
    await strip.getByText('曲目9').waitFor()
    // it waits for as long as the pointer is over it
    await p.mouse.move(5, 5)
    await moved('to the queue')
    await button('播放台').click()
    await p.waitForSelector('.cloud', { state: 'detached' })
    await still()
    await came()

    // a dialog has closed as soon as its key is pressed: the next one opens
    const open = p.locator('dialog[open]')
    await button('设置').click()
    await p.locator('.setup nav').waitFor()
    assert.equal(
      await p.locator('dialog.pulled').count(),
      fx === 'on' ? 1 : 0,
      'the settings are pulled out',
    )
    await p.waitForFunction(() => !document.querySelector('dialog.pulled'))
    await p.keyboard.press('Escape')
    assert.equal(await open.count(), 0, 'the settings are still open')
    await button('设置').click()
    assert.equal(await open.count(), 1)
    await p.locator('.setup nav').getByRole('button', { name: '外观' }).click()
    await p.keyboard.press('Escape')
    assert.equal(await open.count(), 0)
    await moved('the settings again')

    // taken by its spine: over a chapter too, which that does not turn to. A small
    // push lets it come back, a long one closes it; so does a press beside it
    await button('设置').click()
    await p.waitForFunction(() => !document.querySelector('dialog.pulled'))
    const spine = () =>
      open.evaluate((d) => {
        const box = (q) => d.querySelector(q).getBoundingClientRect()
        return {
          x: Math.round(d.getBoundingClientRect().x),
          shape: ['width', 'height'].map((k) => box('.drawer-name > b')[k]),
        }
      })
    const rest = await spine()
    const push = async (at, by, then) => {
      await p.mouse.move(at.x, at.y)
      await p.mouse.down()
      await p.mouse.move(at.x + by / 2, at.y)
      await p.mouse.move(at.x + by, at.y)
      await then?.()
      await p.waitForTimeout(120)
      await p.mouse.up()
    }
    const chapter = await p.locator('.setup nav button').last().boundingBox()
    const on = { x: chapter.x + 60, y: chapter.y + chapter.height / 2 }
    await push(on, 70, async () =>
      assert.deepEqual(await spine(), { ...rest, x: rest.x + 70 }),
    )
    await p.waitForTimeout(300)
    assert.deepEqual(await spine(), rest)
    assert.match(
      await p.locator('.setup nav [aria-current]').textContent(),
      /^01/,
    )
    await push({ x: rest.x + 60, y: 90 }, 240)
    assert.equal(await open.count(), 0, 'pushed back in')
    await still()
    await button('设置').click()
    await p.mouse.click(12, 400)
    assert.equal(await open.count(), 0, 'pressed beside it')
    await moved('the settings by hand')

    // the pointer takes the ground of the rows along
    await queue.click()
    await still()
    await came()
    // of a long queue only the rows that can be seen are there
    const song = async (n) => {
      await p.evaluate((n) => {
        const list = document.querySelector('.manifest > .list')
        list.scrollTop = (n - 2) * list.dataset.high
      }, n)
      return p.locator('.manifest > .list > button', {
        has: p.getByText('曲目' + n, { exact: true }),
      })
    }
    for (const n of [4, 3]) {
      const row = await (await song(n)).boundingBox()
      await p.mouse.move(row.x + 40, row.y + row.height / 2)
      await p.waitForTimeout(80)
    }
    const slab = await p.evaluate(
      () => !!document.querySelector('.list[data-slab]'),
    )
    assert.equal(slab, fx === 'on', 'the ground under the pointer')
    // far down in a long queue the ground goes from row to row as well, and what is
    // printed of the list for that lies on the list
    await p.evaluate(() => {
      window.apart = []
      const place = (list, n) => {
        const { y, height } = list.getBoundingClientRect()
        const row = [...list.querySelectorAll(':scope > button')].find((b) =>
          b.textContent.includes('曲目' + n),
        )
        return [y, height, row?.getBoundingClientRect().y]
      }
      const look = () => {
        requestAnimationFrame(look)
        const twin = document.querySelector('.act-layer .list.act-copy')
        if (!twin) return
        const list = place(
          document.querySelector('.manifest > .list:not(.act-copy)'),
          101,
        )
        const off = place(twin, 101).map((n, i) => Math.abs(n - list[i]))
        window.apart.push(Math.max(...off))
      }
      look()
    })
    for (const n of [101, 103]) {
      await (await song(n)).click()
      await called('曲目' + n)
      await still()
    }
    const apart = await p.evaluate(() => window.apart)
    if (fx === 'on') assert(apart.length, 'the ground of the rows was not seen')
    assert(!apart.some((n) => !(n < 1.5)), 'off the list by ' + apart)
    await came()

    await (await song(3)).click()
    await called('曲目3')
    await moved('a row')
    // it is remembered once it can be heard
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.5,
    )

    // another platform and back; the player can be used as soon as it is there
    const select = p.getByRole('combobox', { name: '音乐平台', exact: true })
    for (const key of ['kugou', 'cloud']) {
      await select.selectOption(key)
      await p.waitForFunction(
        (key) =>
          document.querySelector('.rail:not(.act-copy) select').value === key,
        key,
      )
      await moved('to ' + key)
    }
    await called('曲目3')
    // the queue is there again, and all of it
    assert.equal(before, 140)
    if (!(await p.locator('.manifest > .list').count())) await queue.click()
    await still()
    await song(141)
    await p.waitForFunction(() => {
      const rows = document.querySelectorAll('.manifest > .list > button')
      return parseInt(rows[rows.length - 1].textContent) === 141
    })

    // The ring has a switch of its own: it goes on where the movements of the page
    // are off, and stands still where both are.
    if (fx === 'off') {
      await p.evaluate(() => {
        window.drawn = 0
        const { prototype } = WebGLRenderingContext
        const draw = prototype.drawArrays
        prototype.drawArrays = function (...all) {
          window.drawn++
          return draw.apply(this, all)
        }
      })
      await button('播放').click()
      await p.keyboard.press('o')
      await p.waitForSelector('html.ring-view')
      const pictures = async (beat) => {
        await p.evaluate((beat) => {
          localStorage.setItem('beat', beat)
          window.dispatchEvent(new Event('storage'))
        }, beat)
        await p.waitForTimeout(800)
        await p.evaluate(() => (window.drawn = 0))
        await p.waitForTimeout(3000)
        return p.evaluate(() => window.drawn / 3)
      }
      const [going, resting] = [await pictures('on'), await pictures('off')]
      console.log('Pictures of the ring a second:', going, 'and', resting)
      // without a graphics card there are 10 where a computer with one makes 80; at rest
      // both draw no more than the clock on the ring needs
      assert(going > 1.6 * resting, 'the ring moves by its own switch')
    }
    assert.deepEqual(errors, [])
    console.log('PASS: movements ' + fx)
  } catch (e) {
    console.log(errors)
    await failed(app, 'motion-' + fx, e)
  } finally {
    await app.close()
  }
}

test('on')
  .then(() => test('off'))
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
