/** The library with a keyboard and a mouse: the numbers lead from page to page and Escape
    back again, a song or a list is looked at beside it with its keys, a picked song leaves
    it open, and a long column can be searched. And why the ring stands still, for those who
    have the movements of the page off as well. Nothing of it needs a network. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { _electron } = require('playwright-core')
const chinese = require('./test-chinese.cjs')
const failed = require('./test-failed.cjs')
const library = require('./test-library.cjs')

async function test() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'maratone-look-'))
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + data],
  })
  const p = await app.firstWindow()
  try {
    p.setDefaultTimeout(process.env.CI ? 60000 : 9000)
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    await chinese(p)
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setContentSize(1240, 820),
    )
    await p.evaluate(() => {
      const songs = (from, many) =>
        Array.from({ length: many }, (_, i) => ({
          id: from + i,
          title: '曲目' + (from + i),
          artist: '歌手' + (i % 5),
          artists: [{ id: 1 + (i % 5), name: '歌手' + (i % 5) }],
          album: { id: 1 + (i % 3), name: '专辑' + (i % 3) },
          duration: 200,
          cover: '',
        }))
      const lists = Array.from({ length: 11 }, (_, i) => ({
        id: -5 - i,
        name: i ? '歌单' + i : '夜航',
        count: 12,
        own: true,
        songs: songs(100 * (i + 1), 12),
      }))
      localStorage.setItem('playlists', JSON.stringify(lists))
      localStorage.setItem('source', 'cloud')
    })
    if (process.env.LOOK_DIAG_MOCK) {
      await app.evaluate(({ session }) => {
        const store = session.fromPartition('persist:netease-web')
        const accountReady = new Promise((done) => { store.lookRelease = done })
        store.fetch = async (url, opts) => {
          if (url.endsWith('nuser/account/get')) {
            await accountReady
            return Response.json({ code: 200, profile: null })
          }
          if (url.endsWith('player/url/v1')) {
            const ids = JSON.parse(new URLSearchParams(opts.body).get('ids'))
            return Response.json({ data: [{ code: 200, id: ids[0], url: 'https://m10.music.126.net/mock.wav', level: 'standard' }] })
          }
          throw Error('Unexpected offline look test request: ' + String(url).split('/api/').pop())
        }
      })
      const wav = fs.readFileSync('public/1.wav')
      await p.route('https://m10.music.126.net/mock.wav', (r) =>
        r.fulfill({ status: 200, body: wav, contentType: 'audio/wav' }),
      )
    }
    await p.reload()
    await p.waitForSelector('.opening', { state: 'detached' })
    await p.locator('.rail > button').first().waitFor()
    await p.waitForTimeout(700)
    const lib = library(p)
    const cloud = p.locator('.cloud')
    const page = (name) => p.waitForSelector(`.cloud[data-page=${name}]`)
    const key = (name) => p.keyboard.press(name)
    const looked = (text) =>
      lib.look.locator('h2').filter({ hasText: text }).waitFor()
    const settled = () => p.waitForTimeout(350)
    /** The strip at the top moves the window. What can be pressed there has to say that
        it is no part of that, or the system takes the press (issue 27); the clicks of a
        test never pass the system, so they would not notice. */
    async function pressable() {
      const [strips, lost] = await p.evaluate(() => {
        const region = (e) =>
          getComputedStyle(e).getPropertyValue('-webkit-app-region')
        const seen = (s) =>
          [...document.querySelectorAll(s)].filter((e) => e.checkVisibility())
        return [
          seen('header').filter((e) => region(e) === 'drag').length,
          seen('button, select, input, a[href]')
            .filter((e) => {
              while (e && !/drag/.test(region(e))) e = e.parentElement
              return e && region(e) === 'drag'
            })
            .map((e) => e.ariaLabel || e.className),
        ]
      })
      assert.ok(strips, 'nothing here moves the window')
      assert.deepEqual(lost, [], 'they only move the window')
    }
    await pressable()

    // ── the system has its animations off, and so has somebody those of the page: the
    // ring is still theirs ──
    const cdp = await p.context().newCDPSession(p)
    await cdp.send('Emulation.setEmulatedMedia', {
      features: [{ name: 'prefers-reduced-motion', value: 'reduce' }],
    })
    await p.evaluate(() => {
      localStorage.setItem('fx', 'off')
      localStorage.setItem('beat', 'on')
      window.dispatchEvent(new Event('storage'))
    })
    await p.waitForSelector('html[data-still]')
    await key('o')
    await p.waitForSelector('html.ring-view')
    await pressable()
    await p.evaluate(() => localStorage.removeItem('still-told'))
    const snapshot = () => p.evaluate(() => {
      const audio = document.querySelector('audio')
      return { disabled: document.querySelector('.deck .play')?.disabled,
        readyState: audio?.readyState, paused: audio?.paused, time: audio?.currentTime,
        still: document.documentElement.hasAttribute('data-still'),
        systemStill: matchMedia('(prefers-reduced-motion: reduce)').matches,
        active: document.activeElement?.tagName, focused: document.hasFocus() }
    })
    await p.evaluate(() => {
      window.lookEvents = []
      window.addEventListener('keydown', (e) => {
        if (e.code === 'Space') window.lookEvents.push({key: e.code, target: e.target?.tagName})
      }, true)
      const audio = document.querySelector('audio')
      for (const event of ['play', 'playing', 'pause', 'error'])
        audio.addEventListener(event, () => window.lookEvents.push({audio:event}))
    })
    console.log('Before playback', await snapshot())
    if (process.env.LOOK_DIAG_WAIT) {
      await app.evaluate(({ session }) => {
        setTimeout(session.fromPartition('persist:netease-web').lookRelease, 500)
      })
      await p.waitForFunction(() => {
        const audio = document.querySelector('audio')
        const play = document.querySelector('.deck .play')
        return play && !play.disabled && audio?.readyState >= 2 && audio.paused
      })
      console.log('After readiness', await snapshot())
    }
    await key('Space')
    await p.waitForTimeout(300)
    console.log('After Space', await snapshot(), await p.evaluate(() => window.lookEvents))
    if (process.env.LOOK_DIAG_PROBE) {
      if (process.env.LOOK_DIAG_MOCK) {
        assert.equal((await snapshot()).disabled, true, 'controlled slow startup remains pending')
        assert.equal((await snapshot()).paused, true, 'early playback key was dropped')
        await app.evaluate(({ session }) => session.fromPartition('persist:netease-web').lookRelease())
        await p.waitForFunction(() => !document.querySelector('.deck .play').disabled)
        console.log('After startup completes', await snapshot())
        assert.equal((await snapshot()).paused, true, 'the missed key is not replayed')
      }
      return
    }
    const why = p.locator('output', { hasText: '系统关掉了动画' })
    await why.first().waitFor()
    await key('o')
    await p.waitForSelector('html:not(.ring-view)')
    // whoever switches it on means it
    const flip = async () => {
      await key(',')
      await p
        .locator('.setup nav')
        .getByRole('button', { name: '外观' })
        .click()
      const beat = p.getByRole('switch', { name: '圆环跟着鼓点跳' }).first()
      await beat.click()
      await beat.click()
      assert.equal(await beat.getAttribute('aria-checked'), 'true')
      await key('Escape')
      // no key is heard before it is gone
      await p.waitForSelector('dialog.settings', { state: 'detached' })
    }
    await flip()
    assert.equal(
      await p.evaluate(() =>
        document.documentElement.hasAttribute('data-still'),
      ),
      false,
    )
    // and a report says how all of it stands
    await key(',')
    await p.getByRole('button', { name: '写反馈' }).click()
    await p
      .locator('dialog.fault pre')
      .getByText(
        /motion \/ fx off \/ beat on .*system off, not followed \/ music /,
      )
      .waitFor()
    // the report first, and then the settings under it
    await key('Escape')
    await p.waitForSelector('dialog.fault[open]', { state: 'detached' })
    await key('Escape')
    await p.waitForSelector('dialog[open]', { state: 'detached' })
    assert.equal(
      await why.count(),
      0,
      'It moves, and still says that it does not',
    )
    await cdp.send('Emulation.setEmulatedMedia', { features: [] })
    await p.evaluate(() => {
      localStorage.setItem('fx', 'on')
      window.dispatchEvent(new Event('storage'))
    })
    if (await p.evaluate(() => !document.querySelector('audio').paused))
      await key('Space')

    // ── from page to page ──
    await key('2')
    await page('home')
    await key('1')
    await cloud.waitFor({ state: 'detached' })
    for (const [number, title] of [
      ['3', '音源通道'],
      ['4', '添加音频'],
    ]) {
      await key(number)
      const dialog = p.locator('dialog[open]')
      await dialog.getByText(title).first().waitFor()
      await key('Escape')
      await dialog.waitFor({ state: 'detached' })
    }
    // The close event is queued, not dispatched by close() itself. Reopen the
    // same drawer before it arrives, as a quick 3, Escape, 4 can do.
    await key('3')
    const drawer = p.locator('dialog[open]')
    await drawer.getByText('音源通道').first().waitFor()
    await drawer.evaluate(async (d) => {
      const closed = new Promise((done) =>
        d.addEventListener('close', done, { once: true }),
      )
      d.close()
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'Digit4', key: '4' }))
      await closed
      await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)))
    })
    assert.equal(await drawer.getAttribute('aria-label'), '添加音频')
    await drawer.getByText('添加音频').first().waitFor()
    await key('Escape')
    await drawer.waitFor({ state: 'detached' })
    // it is where it was left; pressed again, the number leads to all lists
    await lib.open('夜航')
    await key('1')
    await cloud.waitFor({ state: 'detached' })
    await key('2')
    await page('list')
    await key('2')
    await page('home')
    // a number that is written somewhere is no key
    await lib.open('夜航')
    await cloud.getByRole('button', { name: '筛选', exact: true }).click()
    await p.keyboard.type('101')
    await p.waitForFunction(
      () => document.querySelectorAll('.songrow').length === 1,
    )
    await key('Escape')
    await p.waitForFunction(
      () => document.querySelectorAll('.songrow').length === 12,
    )

    // ── what somebody looks at ──
    await lib.song('曲目102')
    await looked('曲目102')
    assert.equal(await lib.look.locator('.look-place').textContent(), '03 / 12')
    await key('ArrowDown')
    await looked('曲目103')
    await key('ArrowUp')
    await key('ArrowUp')
    await looked('曲目101')
    assert.equal(await p.locator('.songrow.pin b').textContent(), '曲目101')
    // the right key of the mouse does the same
    await lib.row('曲目105').click({ button: 'right' })
    await looked('曲目105')
    // each key says what it does, and every one of them is on the keyboard
    const acts = await lib.look
      .locator('.look-acts button')
      .evaluateAll((all) => all.map((b) => b.dataset.code + ' ' + b.innerText))
    assert.deepEqual(
      acts.map((a) => a.replace(/\s+/g, ' ')),
      [
        'Enter ENTER 播放',
        'KeyN N 下一首播放',
        'KeyQ Q 加入队尾',
        'KeyA A 加入歌单',
        'KeyH H 喜欢',
        'Delete DEL 从歌单移除',
      ],
    )
    await key('q')
    await p.locator('.queued-strip').getByText('曲目105').waitFor()
    // Escape puts it back first, and only then leaves the list
    await key('Escape')
    await lib.look.waitFor({ state: 'detached' })
    await settled()
    await page('list')
    await key('Escape')
    await page('home')
    await key('Escape')
    await cloud.waitFor({ state: 'detached' })

    // a picked song plays, and the list stays where it is
    await lib.open('夜航')
    await lib.row('曲目104').locator('.plank').click()
    await p.locator('.songrow.on b').getByText('曲目104').waitFor()
    await page('list')
    await p.locator('.look.idle h2').getByText('曲目104').waitFor()

    // a list, from the column, without opening it
    const board = cloud.locator('nav .board', { hasText: '歌单3' })
    await board.click({ button: 'right' })
    await looked('歌单3')
    await lib.look.getByText('12 首').waitFor()
    assert.equal(
      await cloud.locator('.head h2').getAttribute('title'),
      '夜航',
      'The other list is still open',
    )
    await key('ArrowDown')
    await looked('歌单4')
    await key('Escape')

    // ── a long column ──
    await cloud
      .getByRole('button', { name: '筛选歌单', exact: true })
      .first()
      .click()
    await p.keyboard.type('歌单1')
    // 歌单1 and 歌单10
    await p.waitForFunction(
      () =>
        document.querySelectorAll('.cloud nav .board[data-key^=l]').length ===
        2,
    )
    await key('Escape')
    await p.waitForFunction(
      () =>
        document.querySelectorAll('.cloud nav .board[data-key^=l]').length > 10,
    )

    // ── nothing is cut off, in any language ──
    for (const lang of ['en', 'zh-TW', 'ja', 'ko', 'zh-CN']) {
      await p.evaluate((lang) => {
        localStorage.setItem('maratone-language', lang)
        window.dispatchEvent(new Event('maratone-language'))
      }, lang)
      await lib.row('曲目104').click({ button: 'right' })
      await settled()
      const cut = await p.evaluate(() =>
        [
          ...document.querySelectorAll(
            '.rail button, .cmd button, .look-acts b, .cloud nav h4, .cloud nav .plank b',
          ),
        ]
          .filter((e) => e.checkVisibility())
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => e.textContent),
      )
      assert.deepEqual(cut, [], lang)
      const [end, start] = await p.evaluate(() => [
        document.querySelector('.rail').lastElementChild.getBoundingClientRect()
          .right,
        document.querySelector('.cmd-end').getBoundingClientRect().left,
      ])
      assert.ok(end <= start, `${lang}: the foot, ${end} and ${start}`)
      await key('Escape')
    }

    assert.deepEqual(errors, [])
    console.log('PASS: the library with keys, and what is looked at')
  } catch (e) {
    await failed(app, 'look', e)
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exit(1)
})
