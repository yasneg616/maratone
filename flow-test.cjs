// From song to song without a flicker, the way through the library and back to the same
// place, a search that goes on by itself, the volume by the wheel and the keys, the
// desktop lyrics in the size that somebody wants, and the window where it was left.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const chinese = require('./test-chinese.cjs')
const library = require('./test-library.cjs')

const box = path.resolve('test-output/flow')

/** An account with a long list, and a search that finds seventy songs. */
function account({ session }) {
  const song = (id) => ({
    id,
    name: '曲目' + id,
    ar: [{ id: 900 + (id % 5), name: '歌手' + (id % 5) }],
    al: { id: 800 + id, name: '一张名字很长很长很长的专辑' + id },
    dt: 60000,
  })
  const row = (from, n) => Array.from({ length: n }, (_, i) => song(from + i))
  const list = row(1, 80)
  const flow = (globalThis.flow = { late: 0, broken: false, list, song })
  const answers = {
    'account/get': () => ({
      code: 200,
      profile: { userId: 7, nickname: '测试' },
    }),
    'user/playlist': () => ({
      playlist: [
        {
          id: 42,
          name: '账号喜欢',
          creator: { userId: 7 },
          specialType: 5,
          trackCount: flow.list.length,
        },
      ],
    }),
    'playlist/detail': () => ({
      playlist: {
        trackIds: flow.list.map(({ id }) => ({ id })),
        tracks: flow.list,
      },
    }),
    'cloudsearch/pc': (asked) => {
      const from = Number(asked.get('offset'))
      // the third part does not come at first
      if (from === 60 && !flow.broken) {
        flow.broken = true
        throw Error('Broken')
      }
      return {
        code: 200,
        // more than it gives, as the real one does
        result: {
          songCount: 300,
          songs: row(1001 + from, Math.max(0, Math.min(30, 70 - from))),
        },
      }
    },
  }
  session.fromPartition('persist:netease-web').fetch = async (url, opts) => {
    const asked = new URLSearchParams(opts.body)
    if (url.endsWith('player/url/v1')) {
      await new Promise((done) => setTimeout(done, flow.late))
      const [id] = JSON.parse(asked.get('ids'))
      const address = `https://m10.music.126.net/${id}.wav`
      return Response.json({
        data: [{ code: 200, id, url: address, level: 'exhigh', br: 320000 }],
      })
    }
    if (/v1\/artist\/\d+$/.test(url))
      return Response.json({
        artist: { name: '歌手的页面' },
        hotSongs: row(2001, 40),
      })
    if (/artist\/albums\/\d+$/.test(url))
      return Response.json({
        hotAlbums: Array.from({ length: 12 }, (_, i) => ({
          id: 700 + i,
          name: '专辑' + i,
          size: 3,
          publishTime: Date.UTC(2026 - i, 5),
        })),
      })
    if (/v1\/album\/\d+$/.test(url))
      return Response.json({
        album: { name: '专辑的页面', artist: { name: '歌手' } },
        songs: row(3001, 3),
      })
    if (url.endsWith('album/sublist'))
      return Response.json({
        data: [
          { id: 600, name: '账号的专辑', size: 9, artists: [{ name: '甲' }] },
        ],
      })
    const name = Object.keys(answers).find((name) => url.endsWith(name))
    if (!name) throw Error('Not asked for here')
    return Response.json(answers[name](asked))
  }
}
/** Half a minute of nothing. */
function silence() {
  const wav = Buffer.alloc(44 + 30 * 8000 * 2)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(8000, 24)
  wav.writeUInt32LE(16000, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 44, 40)
  return wav
}

async function start() {
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + box],
  })
  const p = await app.firstWindow()
  p.setDefaultTimeout(process.env.CI ? 60000 : 12000)
  return { app, p }
}

async function test() {
  fs.rmSync(box, { recursive: true, force: true })
  fs.mkdirSync('test-output', { recursive: true })
  let { app, p } = await start()
  const errors = []
  p.on('pageerror', (e) => errors.push(String(e)))
  try {
    await chinese(p)
    await app.evaluate(account)
    // as on a busy computer: what has come into sight is told late, and with it what
    // was told before
    await p.addInitScript(() => {
      const Real = window.IntersectionObserver
      window.IntersectionObserver = class extends Real {
        constructor(tell, how) {
          let all = []
          super((entries, me) => {
            if (!all.length) setTimeout(() => tell(all.splice(0), me), 400)
            all.push(...entries)
          }, how)
        }
      }
    })
    const wav = silence()
    await p.route('https://m10.music.126.net/**', (r) =>
      r.fulfill({
        contentType: 'audio/wav',
        headers: { 'accept-ranges': 'bytes' },
        body: wav,
      }),
    )
    await p.reload()
    await p.waitForSelector('.bay h1')
    const plays = (name) =>
      p.waitForFunction((name) => {
        const a = document.querySelector('audio')
        return (
          document.querySelector('.bay h1')?.textContent === name &&
          !a.paused &&
          a.currentTime > 0.2
        )
      }, name)
    const key = (name) =>
      p.locator('.deck').getByRole('button', { name, exact: true })
    const late = (ms) =>
      app.evaluate((_, ms) => (globalThis.flow.late = ms), ms)
    await p.waitForFunction(
      () => document.querySelector('.bay h1')?.textContent === '曲目1',
    )

    // ── from song to song ──
    /** Everything that can be seen of it, frame by frame. */
    const watch = () =>
      p.evaluate(() => {
        window.seen = []
        const look = () => {
          const now = [
            document.querySelector('.controls .play').ariaLabel,
            document.querySelector('.status').className,
            document.querySelector('.deck output')?.textContent || '',
            document.querySelector('.halves-apart') ? 'apart' : '',
          ].join('|')
          if (window.seen.at(-1) !== now) window.seen.push(now)
          window.eye = requestAnimationFrame(look)
        }
        look()
      })
    const seen = () =>
      p.evaluate(() => {
        cancelAnimationFrame(window.eye)
        return window.seen
      })
    await key('播放').click()
    await plays('曲目1')
    await p.waitForSelector('.halves-apart', { state: 'detached' })
    await late(400)
    await watch()
    await key('下一首').click()
    await plays('曲目2')
    assert.deepEqual(await seen(), ['暂停|status on||'], 'Nothing flickers')
    // one that takes long says so, and that is no fault
    await late(1800)
    await key('下一首').click()
    const note = p.locator('.deck output.note')
    await note.getByText('正在获取网易云音乐音源…').waitFor()
    assert.equal(await key('暂停').count(), 1, 'It still means to play')
    await p.screenshot({ path: 'test-output/flow-late.png' })
    await plays('曲目3')
    assert.equal(await p.locator('.deck output').count(), 0)
    // the key stops it on its way, and nothing comes after all
    await late(500)
    await key('下一首').click()
    await key('暂停').click()
    await key('播放').waitFor()
    await p.waitForTimeout(900)
    assert.equal(
      await p.evaluate(() => document.querySelector('audio').paused),
      true,
    )
    await late(0)
    await key('播放').click()
    await plays('曲目4')

    // ── through the library ──
    const rail = (n) => p.locator('.rail > button').nth(n)
    const top = () =>
      p.evaluate(() => document.querySelector('.cloud > article').scrollTop)
    const scroll = (to) =>
      p.evaluate(
        (to) => (document.querySelector('.cloud > article').scrollTop = to),
        to,
      )
    const title = (text) =>
      p.locator('.head h2').filter({ hasText: text }).waitFor()
    /** Only the rows that can be seen are there: goes down to where this one is. */
    const toRow = async (n) => {
      const row = p.locator(`.songrow[data-n="${n}"]`)
      for (let i = 0; i < 90 && !(await row.count()); i++) {
        await scroll((await top()) + 300)
        await p.waitForTimeout(30)
      }
      await row.scrollIntoViewIfNeeded()
      return row
    }
    await rail(1).click()
    await p.locator('.tiles').getByText('账号喜欢').click()
    await title('账号喜欢')
    assert.equal(
      await p.locator('.songrow[aria-current] b').textContent(),
      '曲目4',
      'The song that is on has its mark',
    )
    await toRow(60)
    const row = p.locator('.songrow > .plank').getByText('曲目61')
    const place = await top()
    assert.ok(place > 1000)
    await row.evaluate((e) => e.click())
    // the list stays where it is, and the song is seen beside it
    await p.locator('.look.idle h2').getByText('曲目61').waitFor()
    assert.ok(Math.abs((await top()) - place) < 4)
    await rail(0).click()
    await p.waitForSelector('.cloud', { state: 'detached' })
    await plays('曲目61')
    // another song is on the list meanwhile
    await app.evaluate(() => {
      const { flow } = globalThis
      flow.list = [...flow.list, flow.song(500)]
    })
    await rail(1).click()
    await title('账号喜欢')
    await p.waitForTimeout(700)
    const now = await top()
    assert.ok(Math.abs(now - place) < 4, `${place}, and then ${now}`)
    assert.equal(
      await p.locator('.songrow[aria-current] b').textContent(),
      '曲目61',
    )
    await p.waitForFunction(
      () => document.querySelector('.library').dataset.count === '81',
    )
    await p.screenshot({ path: 'test-output/flow-list.png' })
    // to an artist and back
    const lib = library(p)
    /** Who sings it, or what it is on, stands beside its cover. */
    const facts = lib.look.locator('.look-facts button')
    await p.locator('.songrow > .plank').getByText('歌手2').last().click({
      button: 'right',
    })
    await facts.first().click()
    await title('歌手的页面')
    assert.equal(await top(), 0)
    const back = p.getByRole('button', { name: '返回', exact: true })
    const press = (name) =>
      p.locator('.cloud').getByRole('button', { name, exact: true }).click()
    // their albums stand in one row, or all of them do
    const covers = p.locator('.albums .tiles > button')
    await covers.nth(8).waitFor({ state: 'attached' })
    assert.equal(await covers.count(), 9)
    await press('查看全部')
    assert.equal(await covers.count(), 12)
    await covers.nth(11).click()
    await title('专辑的页面')
    const side = p.locator('.cloud nav')
    const shelf = side.locator('.plank', { hasText: '专辑的页面' })
    assert.equal(await shelf.count(), 0)
    await lib.list('收藏专辑')
    await shelf.waitFor()
    await side.getByText('账号的专辑').waitFor()
    await back.click()
    await title('歌手的页面')
    assert.equal(await covers.count(), 12, 'As it was left')
    await shelf.click()
    await title('专辑的页面')
    await lib.list('取消收藏')
    await shelf.waitFor({ state: 'detached' })
    await back.click()
    await p.waitForSelector('.overview')
    await side.getByText('账号喜欢').click()
    await title('账号喜欢')
    const far = await toRow(70)
    await far.hover()
    await far.locator('.tab').click()
    await facts.first().click()
    await title('歌手的页面')
    await back.click()
    await title('账号喜欢')
    await p.waitForTimeout(100)
    assert.ok((await top()) > 1000, 'Back at the row')
    // pressed once more, the tab leads to all of them
    await rail(1).click()
    await p.waitForSelector('.overview')
    await rail(0).click()
    // the album of the song that is on
    await p.locator('.meta').getByText('的专辑61').click()
    await title('专辑的页面')
    await rail(0).click()

    // ── a search ──
    await p.keyboard.press('/')
    await p.fill('.global input', '找歌')
    await p.keyboard.press('Enter')
    await p.locator('.songrow').first().waitFor()
    const count = (n) =>
      p.waitForFunction(
        (n) => +document.querySelector('.library')?.dataset.count === n,
        n,
      )
    /** the head of the list is one line, and every artist can be read */
    const cut = await p.evaluate(() => ({
      head: document.querySelector('.kinds').offsetHeight,
      names: [...document.querySelectorAll('.songrow > .plank > b')].filter(
        (e) => e.scrollWidth > e.clientWidth + 1,
      ).length,
    }))
    assert.ok(cut.head < 60, 'One line: ' + cut.head)
    assert.equal(cut.names, 0)
    await scroll(1e6)
    await count(60)
    await scroll(1e6)
    await p.getByRole('button', { name: '重新加载', exact: true }).click()
    await count(70)
    await scroll(1e6)
    // the platform counts three hundred, and there are no more
    await p.waitForSelector('.more', { state: 'detached' })
    await p.screenshot({ path: 'test-output/flow-search.png' })
    await p.locator('.songrow > .plank').getByText('曲目1066').click()
    await rail(0).click()
    await plays('曲目1066')
    await rail(1).click()
    await title('找歌')
    await count(70)
    assert.ok((await top()) > 1000, 'The search is still there')
    await rail(0).click()

    // ── the volume ──
    const level = (n) =>
      p.waitForFunction(
        (n) =>
          document.querySelector('.deck .level')?.textContent === n &&
          Math.abs(document.querySelector('audio').volume - n / 100) < 0.001,
        n,
      )
    await level('065')
    await p.keyboard.press('ArrowUp')
    await level('070')
    await p.keyboard.press('ArrowDown')
    await p.keyboard.press('ArrowDown')
    await level('060')
    // the console comes home from the library
    await p.waitForTimeout(900)
    const dial = await p.locator('.deck .volume').boundingBox()
    await p.mouse.move(dial.x + dial.width / 2, dial.y + dial.height / 2)
    await p.mouse.wheel(0, -200)
    await level('070')
    await p.mouse.wheel(0, 100)
    await level('065')
    // the long line comes out for as long as the pointer is there
    const long = p.locator('.volume-more')
    await long.waitFor({ state: 'visible' })
    const reach = await p.locator('.volume-more input').boundingBox()
    assert.ok(reach.width > 180, 'A long line: ' + reach.width)
    await p.mouse.move(reach.x + 60, reach.y + 20, { steps: 6 })
    await p.screenshot({ path: 'test-output/flow-volume.png' })
    await p.mouse.click(reach.x + 9 + (reach.width - 18) / 2, reach.y + 20)
    await p.waitForFunction(
      () => Math.abs(document.querySelector('audio').volume - 0.5) < 0.02,
    )
    await p.mouse.move(5, 300)
    await p.waitForSelector('.volume-more', { state: 'hidden' })
    const left = Math.round(
      (await p.evaluate(() => document.querySelector('audio').volume)) * 100,
    )
    for (let i = left; i < 65; i += 5) await p.keyboard.press('ArrowUp')
    const near65 = await p.locator('.deck .level').textContent()
    assert.ok(Math.abs(near65 - 65) < 5, near65)
    // a press on the line of the song leaves the keys what they are
    const line = await p.locator('.deck .seek').boundingBox()
    await p.mouse.click(line.x + line.width / 2, line.y + line.height / 2)
    await p.keyboard.press('ArrowUp')
    const next = String(+near65 + 5).padStart(3, '0')
    await level(next)
    await p.keyboard.press('/')
    await p.waitForSelector('.global.open')
    await p.keyboard.press('ArrowUp')
    await p.keyboard.press('Escape')
    await level(next)

    // ── the lyrics on the desktop ──
    const opened = app.waitForEvent('window')
    await p.keyboard.press('l')
    const desk = await opened
    await desk.waitForSelector('.desk')
    const say = (text = 'Look at the stars') =>
      app.evaluate(
        ({ BrowserWindow }, text) =>
          BrowserWindow.getAllWindows()
            .find((w) => w.webContents.getURL().endsWith('#lyrics'))
            .webContents.send('lyrics:line', {
              key: String(Math.random()),
              text,
              sub: '抬头仰望繁星点点',
              title: '',
              artist: '',
              node: '',
              code: '',
              color: '#c4ef1c',
              on: '#151517',
              playing: true,
              can: {},
            }),
        text,
      )
    const words = () =>
      desk.evaluate(() => {
        const size = (q) =>
          parseFloat(getComputedStyle(document.querySelector(q)).fontSize)
        const { textAlign } = getComputedStyle(
          document.querySelector('.run-bar'),
        )
        return [size('.run-text'), size('.run-sub'), textAlign]
      })
    await say()
    await desk.waitForSelector('.run-sub')
    assert.deepEqual(await words(), [32, 15.36, 'start'])
    await p.keyboard.press(',')
    const set = async (name, value) => {
      const slider = p.getByRole('slider', { name, exact: true }).first()
      await slider.evaluate((e, value) => {
        const { set } = Object.getOwnPropertyDescriptor(
          HTMLInputElement.prototype,
          'value',
        )
        set.call(e, value)
        e.dispatchEvent(new Event('input', { bubbles: true }))
      }, String(value))
    }
    await p
      .getByRole('tab', { name: '歌词' })
      .or(
        p
          .locator('dialog[open]')
          .getByRole('button', { name: '歌词', exact: true }),
      )
      .first()
      .click()
    await set('桌面歌词', 75)
    await set('桌面歌词的译文', 165)
    await p.getByLabel('桌面歌词对齐').selectOption('center')
    await p.screenshot({ path: 'test-output/flow-desk-settings.png' })
    await desk.waitForFunction(
      () => document.querySelector('.desk').dataset.align === 'center',
    )
    await say()
    await desk.waitForTimeout(400)
    const [main, sub, align] = await words()
    assert.equal(main, 24)
    assert.ok(Math.abs(sub - 24 * 0.48 * 1.65) < 0.1, 'Translation: ' + sub)
    assert.equal(align, 'center')
    await desk.screenshot({ path: 'test-output/flow-desk.png' })
    // put at one of nine places: the window goes there, and the words keep to that side
    // of it, however long they are
    // on the screen where they are, whichever that is
    const areas = await app.evaluate(({ screen }) =>
      screen.getAllDisplays().map((display) => display.workArea),
    )
    const kept = path.join(
      await app.evaluate(({ app }) => app.getPath('userData')),
      'lyrics-window.json',
    )
    await app.evaluate(({ BrowserWindow }) => {
      const pane = BrowserWindow.getAllWindows().find((w) =>
        w.webContents.getURL().endsWith('#lyrics'),
      )
      const { setBounds } = pane
      pane.setBounds = (at) => {
        globalThis.put = at
        setBounds.call(pane, at)
      }
    })
    const gaps = () =>
      desk.evaluate(() => {
        const bar = document.querySelector('.run-bar').getBoundingClientRect()
        const { innerWidth: w, innerHeight: h } = window
        return [bar.left, w - bar.right, bar.top, h - bar.bottom].map(
          Math.round,
        )
      })
    for (const [name, spot, side, a, b] of [
      ['右下', 'br', 1, 1, 1],
      ['左上', 'tl', 0, 0, 0],
      ['右上', 'tr', 1, 1, 0],
      ['正中间', 'mc', 0, 0.5, 0.5],
      ['左下', 'bl', 0, 0, 1],
    ]) {
      await p.getByRole('button', { name, exact: true }).click()
      await desk.waitForFunction(
        ([v, h]) => {
          const { dataset } = document.querySelector('.desk')
          return dataset.v === v && dataset.h === h
        },
        [...spot],
      )
      const seen = []
      for (const long of [true, false]) {
        await say(long ? 'Look at the stars, look how they shine' : 'Yellow')
        await desk.waitForTimeout(500)
        seen.push(await gaps())
      }
      const [far, near] = seen
      if (spot[1] === 'c') assert.ok(Math.abs(near[0] - near[1]) < 3, name)
      else {
        assert.ok(Math.abs(far[side] - near[side]) < 2, name + ': ' + seen)
        assert.ok(
          near[side] < 60 && near[1 - side] > far[1 - side],
          name + ': ' + seen.join(' | '),
        )
      }
      if (spot[0] !== 'm')
        assert.ok(near[spot[0] === 't' ? 2 : 3] < 60, name + ': ' + near)
      assert.equal(JSON.parse(fs.readFileSync(kept, 'utf8')).spot, spot)
      const at = await app.evaluate(() => globalThis.put)
      assert.ok(
        areas.some(
          ({ x, y, width, height }) =>
            Math.abs(at.x - (x + (width - 1040) * a)) < 2 &&
            Math.abs(at.y - (y + (height - 290) * b)) < 2,
        ),
        name + JSON.stringify([at, areas]),
      )
    }
    assert.equal(await p.getByLabel('桌面歌词对齐').inputValue(), 'left')
    assert.equal(
      await p
        .getByRole('button', { name: '左下', exact: true })
        .getAttribute('aria-pressed'),
      'true',
    )
    await p.keyboard.press('Escape')
    await p.keyboard.press('l')

    // ── a system that has its animations off ──
    const cdp = await p.context().newCDPSession(p)
    const less = (value) =>
      cdp.send('Emulation.setEmulatedMedia', {
        features: [{ name: 'prefers-reduced-motion', value }],
      })
    const stands = () =>
      p.evaluate(() => document.documentElement.hasAttribute('data-still'))
    assert.equal(await stands(), false)
    await less('reduce')
    await p.waitForSelector('html[data-still]')
    const play = p.locator('.deck .play')
    if (!(await p.evaluate(() => document.querySelector('audio').paused)))
      await play.click()
    await play.click()
    const why = p.locator('.deck output', { hasText: '系统关掉了动画' })
    await why.waitFor()
    await p.waitForTimeout(700)
    await p.screenshot({ path: 'test-output/flow-still.png' })
    await why.getByRole('button', { name: '让播放器动起来' }).click()
    await why.waitFor({ state: 'detached' })
    assert.equal(await stands(), false)
    await p.keyboard.press(',')
    const anyway = p.getByRole('switch', {
      name: '系统关掉了动画，这里仍然播放',
    })
    assert.equal(await anyway.getAttribute('aria-checked'), 'true')
    await anyway.click()
    assert.equal(await stands(), true)
    await p.keyboard.press('Escape')
    // it is said once
    await play.click()
    await play.click()
    await p.waitForTimeout(500)
    assert.equal(await why.count(), 0)
    // to and fro, while somebody reads it all the time (as the ring does)
    await p.evaluate(() => {
      const list = matchMedia('(prefers-reduced-motion: reduce)')
      const read = () => list.matches + setTimeout(read)
      read()
    })
    for (const want of ['no-preference', 'reduce', 'no-preference', 'reduce']) {
      await less(want)
      await p.waitForFunction(
        (still) =>
          document.documentElement.hasAttribute('data-still') === still,
        want === 'reduce',
      )
    }
    await less('no-preference')
    await p.waitForFunction(
      () => !document.documentElement.hasAttribute('data-still'),
    )

    // ── what a report holds of a slow computer ──
    // paused: a song that ends meanwhile would write a line between the stops
    if (!(await p.evaluate(() => document.querySelector('audio').paused)))
      await play.click()
    await p.waitForFunction(() => document.querySelector('audio').paused)
    const steps = await p.evaluate(async () => {
      const wait = (ms) => new Promise((done) => setTimeout(done, ms))
      const last = () => JSON.parse(localStorage.getItem('steps')).steps
      for (let i = 0; i < 3; i++) {
        const until = performance.now() + 800
        while (performance.now() < until);
        await wait(120)
      }
      // it is told of them a little later
      await wait(500)
      const stops = last()
      for (let i = 0; i < 20; i++)
        window.dispatchEvent(new Event(i % 2 ? 'online' : 'offline'))
      return [stops, last()]
    })
    // one line for all of them, with every one in it
    assert.match(steps[0].at(-1), /^\S+ stood still( \d+\.\d){2,} s$/)
    assert.equal(steps[1].length, 14)
    assert.match(steps[1][0], /^\S+ window \d+x\d+$/)

    // ── the window ──
    const size = () =>
      app.evaluate(({ BrowserWindow }) =>
        BrowserWindow.getAllWindows()[0].getBounds(),
      )
    const near = (a, b) =>
      assert.ok(
        Math.abs(a.width - b.width) <= 2 && Math.abs(a.height - b.height) <= 2,
        JSON.stringify([a, b]),
      )
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(1010, 700),
    )
    await p.waitForTimeout(200)
    const was = await size()
    await app.close()
    // twice, for what rounding might add
    for (let i = 0; i < 2; i++) {
      ;({ app, p } = await start())
      await p.waitForSelector('header', { state: 'attached' })
      near(await size(), was)
      if (!i) await app.close()
    }
    const last = (saved) =>
      app.evaluate(
        ({ app, screen }, [saved, place]) => {
          const load = process.mainModule.require
          const file = load('node:path').join(
            app.getPath('userData'),
            'window.json',
          )
          load('node:fs').writeFileSync(file, JSON.stringify(saved))
          const { workArea } = screen.getPrimaryDisplay()
          const { last } = load(place)
          return { area: workArea, at: last() }
        },
        [saved, path.resolve('desktop/place.cjs')],
      )
    // a screen that is not there any more
    const gone = await last({ x: 90000, y: 90000, width: 1000, height: 700 })
    assert.equal(gone.at.x, undefined)
    assert.equal(gone.at.width, 1000)
    const { x, y } = gone.area
    const here = await last({ x: x + 9, y: y + 9, width: 9e4, height: 9e4 })
    assert.deepEqual(
      [here.at.x, here.at.y, here.at.width, here.at.height],
      [
        x + 9,
        y + 9,
        Math.max(420, here.area.width),
        Math.max(680, here.area.height),
      ],
    )
    assert.equal((await last('nonsense')).at.width, 1240)
    assert.deepEqual(errors, [])
    console.log('PASS: from song to song, and back to where it was')
  } catch (e) {
    console.log(errors)
    await failed(app, 'flow', e)
  } finally {
    await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exit(1)
})
