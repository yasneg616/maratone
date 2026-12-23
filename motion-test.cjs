// 动效: every one of them comes, leaves nothing behind, is never in the way of the
// hand, and none of them comes when somebody has turned them off.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const chinese = require('./test-chinese.cjs')

/** An account with one playlist of forty songs, all with the same sound. */
function account({ session }) {
  const store = session.fromPartition('persist:netease-web')
  const ids = Array.from({ length: 40 }, (_, i) => i + 1)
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
  const layers = '.act-layer, .unroll-layer, .over'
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
            '.act-layer:not(.queued) > *, .queued-fx > *, .over, .unroll-layer, .act-gone',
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
      await p.locator('dialog.unroll').count(),
      fx === 'on' ? 1 : 0,
      'the settings unroll',
    )
    await p.waitForFunction(() => !document.querySelector('dialog.unroll'))
    await p.keyboard.press('Escape')
    assert.equal(await open.count(), 0, 'the settings are still open')
    await button('设置').click()
    assert.equal(await open.count(), 1)
    await p.locator('.setup nav').getByRole('button', { name: '外观' }).click()
    await p.keyboard.press('Escape')
    assert.equal(await open.count(), 0)
    await moved('the settings again')

    // the pointer takes the ground of the rows along
    await queue.click()
    await still()
    await came()
    for (const n of [3, 2]) {
      const row = await p.locator('.list > button').nth(n).boundingBox()
      await p.mouse.move(row.x + 40, row.y + row.height / 2)
      await p.waitForTimeout(80)
    }
    const slab = await p.evaluate(
      () => !!document.querySelector('.list[data-slab]'),
    )
    assert.equal(slab, fx === 'on', 'the ground under the pointer')
    await p.locator('.list > button').nth(2).click()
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
