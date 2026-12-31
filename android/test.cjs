// The Android app's page, two ways:
//   node android/test.cjs          in Chrome or Edge at a phone's size, with a
//                                  stand-in for MainActivity.java
//   node android/test.cjs device   in the app itself, on the phone or emulator
//                                  that adb sees (a debug build, already started)
// `player`, `folder`, `words`, `queue`, `wall`, `old`, `cloud`, `qq` and `kugou` behind that run only those
// parts; the last three ask the real servers of that platform.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const { chromium, _android } = require('playwright-core')
const chinese = require('../test-chinese.cjs')
const library = require('../test-library.cjs')
const { lit } = require('./points.cjs')
const { songs } = require('../test-music.cjs')

const APP = 'local.maratone.player'
const ORIGIN = 'https://appassets.androidplatform.net'
const device = process.argv.includes('device')
const shots = path.resolve('test-output')
const types = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.svg': 'image/svg+xml',
  '.jpg': 'image/jpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
}

// Somebody who came to QQ Music by WeChat. Nothing made up is sent to a server:
// what is asked in this name, or in that of NetEase's Tester, is answered here.
const MEMBER = '1152921500000000123'
const wanted = []

// A song that nobody sings, with everything a line of lyrics can be.
const SONG = {
  id: 7,
  title: 'The Longest Way Round Is the Shortest Way Home',
  artist: 'Somebody / Somebody Else',
  artists: [{ id: 1, name: 'Somebody' }],
  duration: 24,
  vip: false,
}
const LINES = [
  ['Oh', ''],
  [
    'How long do I go to keep you, to keep you',
    '为了挽留你，千山万水我终将越过',
  ],
  [
    'And every mile I run beside the river is a mile I never have to run again without you',
    '沿着河边跑过的每一里路，都是我再也不必独自一人重新跑过的路，直到天亮也不会停下来',
  ],
]
const lrc = (which) =>
  LINES.map((line, i) => `[00:0${i * 3}.00]${line[which]}`).join('\n')

let refusing = false

// A fixed QQ chart: the first song is not marked VIP but has no playable URL.
// The next song has only standard quality. All responses stay inside the browser.
const qqRows = Array.from({ length: 4 }, (_, i) => ({
  id: 700 + i,
  mid: 'Fixture' + i,
  file: { media_mid: 'Fixture' + i },
  title: 'QQ fixture ' + i,
  singer: [{ mid: 'FixtureArtist', name: 'Fixture artist' }],
  interval: 38,
  pay: { pay_play: 0 },
}))
function qqAnswer(url) {
  if (url.hostname !== 'u.y.qq.com') return
  const request = JSON.parse(url.searchParams.get('data') || '{}')
  const module = Object.keys(request).find((name) => name !== 'comm')
  const param = request[module]?.param
  const data = {
    'musicToplist.ToplistInfoServer': () => ({ songInfoList: qqRows }),
    'vkey.GetVkeyServer': () => ({
      sip: ['https://fixture.qq.com/'],
      midurlinfo: param.filename.map((filename) => ({
        filename,
        result: 0,
        purl: filename === 'M500Fixture1.mp3' ? filename : '',
      })),
    }),
    'music.musichallSong.PlayLyricInfo': () => ({ lyric: '', trans: '' }),
    'music.recommend.RecommendFeed': () => ({ v_shelf: [] }),
  }[module]?.()
  if (data) return { [module]: { code: 0, data } }
}
/** What MainActivity.net does, with a jar that starts empty. */
async function answer(route, offlineQQ = false) {
  const asked = route.request().headers()
  const ask = (name) => decodeURIComponent(asked[name] || '')
  const url = new URL(ask('x-url'))
  const { hostname, pathname, searchParams } = url
  if (hostname === 'api.github.com')
    return route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ tag_name: 'v99.0.1', body: '### 新增\n- 一样' }),
    })
  const netease = {
    '/api/nuser/account/get': (signed) => ({
      code: 200,
      profile: signed ? { userId: 1, nickname: 'Tester' } : null,
    }),
    '/api/user/playlist': () => ({ code: 200, playlist: [], more: false }),
    ...(/(^|\D)7(\D|$)/.test(ask('x-body')) && {
      '/api/song/lyric': () => ({
        lrc: { lyric: lrc(0) },
        tlyric: { lyric: lrc(1) },
      }),
      '/api/song/enhance/player/url/v1': () => ({
        data: [{ id: 7, code: 200, url: 'https://m7.music.126.net/7.wav' }],
      }),
    }),
  }[pathname]
  if (refusing && pathname.includes('/player/url'))
    return route.fulfill({ status: 403 })
  if (netease) {
    const signed = route.request().frame()
    return route.fulfill({
      contentType: 'application/octet-stream',
      body: JSON.stringify(
        netease(await signed.evaluate(() => !!told.netease)),
      ),
    })
  }
  if (/fcg_user_created_diss|fcg_get_profile_order_asset/.test(pathname)) {
    wanted.push(searchParams.get('hostuin') || searchParams.get('userid'))
    return route.fulfill({
      contentType: 'application/octet-stream',
      body: '{"data":{"disslist":[],"cdlist":[]}}',
    })
  }
  if (offlineQQ) {
    const data = qqAnswer(url)
    if (data) return route.fulfill({ json: data })
    return route.fulfill({ status: 502, headers: { 'x-failed': '1' } })
  }
  try {
    const res = await fetch(ask('x-url'), {
      method: ask('x-method'),
      headers: {
        ...JSON.parse(ask('x-headers')),
        'User-Agent': asked['user-agent'],
      },
      body: ask('x-body') || undefined,
      redirect: ask('x-follow') === '1' ? 'follow' : 'manual',
    })
    const next = res.headers.get('location')
    if (res.status >= 300 && res.status < 400)
      return await route.fulfill({
        status: 502,
        headers: { 'x-failed': '1', 'x-location': new URL(next, res.url).href },
      })
    await route.fulfill({
      status: res.status,
      contentType: 'application/octet-stream',
      body: Buffer.from(await res.arrayBuffer()),
    })
  } catch {
    await route.fulfill({ status: 502, headers: { 'x-failed': '1' } })
  }
}
/** What Files.java does, with a folder of this computer in place of the phone's. */
function files() {
  const box = fs.mkdtempSync(path.join(shots, 'phone-'))
  const at = (name) => path.join(box, name)
  const answers = {
    file: (route, name) => send(route, at(name)),
    list: (route, name) =>
      route.fulfill({
        json: fs
          .readdirSync(at(name), { withFileTypes: true })
          .map((entry) => [entry, fs.statSync(at(name + '/' + entry.name))])
          .map(([entry, { size, mtimeMs }]) => [
            entry.name,
            entry.isDirectory(),
            size,
            Math.floor(mtimeMs),
          ]),
      }),
    part(route, name) {
      const [, from, length, rest] = /^\/(\d+)-(\d+)(\/.*)/.exec(name)
      const body = fs.readFileSync(at(rest))
      return route.fulfill({ body: body.subarray(+from, +from + +length) })
    },
  }
  return {
    box,
    async answer(route, kind, name) {
      try {
        await answers[kind](route, name)
      } catch {
        await route.fulfill({ status: 502, headers: { 'x-failed': '1' } })
      }
    },
    native: {
      write(name, data, coded) {
        fs.mkdirSync(path.dirname(at(name)), { recursive: true })
        fs.writeFileSync(at(name), data, coded ? 'base64' : 'utf8')
      },
      has: (name) => fs.existsSync(at(name)),
      rename: (from, to) => fs.renameSync(at(from), at(to)),
      remove: (name) => fs.rmSync(at(name), { force: true }),
    },
  }
}
function send(route, file) {
  const body = fs.readFileSync(file)
  const start = /bytes=(\d+)-/.exec(route.request().headers().range)?.[1]
  return route.fulfill({
    status: start ? 206 : 200,
    contentType: types[path.extname(file)],
    headers: {
      'Accept-Ranges': 'bytes',
      ...(start && {
        'Content-Range': `bytes ${start}-${body.length - 1}/${body.length}`,
      }),
    },
    body: start ? body.subarray(Number(start)) : body,
  })
}
/** A new engine that says and has what one from early in 2021 did, as far as the
    player's page asks (android/shell/older.js). */
function aged() {
  const supports = CSS.supports.bind(CSS)
  CSS.supports = (...asked) =>
    !/:has|cq|translate|clip/.test(asked.join()) && supports(...asked)
  delete Array.prototype.at
  delete Array.prototype.findLast
  delete String.prototype.at
  delete Object.getPrototypeOf(Uint8Array.prototype).at
  delete Object.hasOwn
  delete AbortSignal.timeout
  delete AbortSignal.prototype.throwIfAborted
  delete Element.prototype.checkVisibility
}
async function browser(offlineQQ = false) {
  const channel = fs.existsSync('/usr/bin/google-chrome')
    ? 'chrome'
    : process.platform === 'win32'
      ? 'msedge'
      : 'chrome'
  const app = await chromium.launch({ channel, args: ['--mute-audio'] })
  const phone = await app.newContext({
    viewport: { width: 412, height: 840 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
    userAgent:
      'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36',
  })
  await phone.addInitScript(() => {
    // as in a web view that was not brought up to date
    delete AbortSignal.any
    window.told = {}
    window.Native = {
      cookies: (url) =>
        (/qq\.com/.test(url) ? told.member : /163/.test(url) && told.netease) ||
        '',
      flush() {},
      forget: (domain) => {
        told.forget = domain
        told.member = told.netease = ''
      },
      open: (url, hosts) => (told.open = [url, hosts]),
      shut: () => shell.closed(),
      immersive: (on) => (told.immersive = on),
      now: (song) => {
        told.now = JSON.parse(song)
        told.all?.push(told.now.playing)
      },
      words: (sheet) => (told.words = JSON.parse(sheet)),
      look: (look) => (told.look = JSON.parse(look)),
      say: (words) => (told.said = words),
      // the system's own switch, which stays from start to start
      mayFloat: () => localStorage.getItem('test-may') === 'on',
      askFloat: (words) => (told.asked = words),
      metered: () => !!told.metered,
      report: (url) => !!(told.report = url),
      release: (url) => !!(told.release = url),
      pick: () => setTimeout(() => shell.folder(told.folder || ''), 300),
      keep: (folders) => (told.kept = JSON.parse(folders)),
      write: (...all) => disk('write', ...all),
      has: (...all) => disk('has', ...all),
      rename: (...all) => disk('rename', ...all),
      remove: (...all) => disk('remove', ...all),
    }
  })
  const own = files()
  await phone.exposeFunction('disk', (what, ...all) => own.native[what](...all))
  // The fixture must not accidentally hit any real music service.
  if (offlineQQ) {
    await phone.route('**/*', (route) => route.fulfill({ status: 404 }))
    await phone.route('https://fixture.qq.com/**', (route) =>
      route.fulfill({
        contentType: 'audio/wav',
        headers: { 'Access-Control-Allow-Origin': '*' },
        body: fs.readFileSync(path.join(__dirname, 'app/src/main/assets/0.wav')),
      }),
    )
  }
  await phone.route(ORIGIN + '/**', (route) => {
    const { pathname } = new URL(route.request().url())
    if (pathname.startsWith('/net/')) return answer(route, offlineQQ)
    const [, kind, name] = /^\/(file|list|part)(\/.*)/.exec(pathname) || []
    if (kind) return own.answer(route, kind, decodeURIComponent(name))
    return send(route, path.join(__dirname, 'app/src/main/assets', pathname))
  })
  await phone.route('https://m7.music.126.net/7.wav', (route) =>
    route.fulfill({
      contentType: 'audio/wav',
      headers: { 'Access-Control-Allow-Origin': '*' },
      body: fs.readFileSync(path.join(__dirname, 'app/src/main/assets/0.wav')),
    }),
  )
  const page = await phone.newPage()
  await page.goto(ORIGIN + '/index.html')
  return { page, box: own.box, close: () => app.close() }
}
async function phone() {
  const [it] = await _android.devices()
  assert.ok(it, 'no device')
  const view = await it.webView({ pkg: APP })
  const page = await view.page()
  return {
    page,
    // it counts letters where the phone counts bytes, and the end would be missing
    shell: async (line) =>
      (
        await it.shell(line + ' '.repeat(Buffer.byteLength(line) - line.length))
      ).toString(),
    push: (file, to) => it.push(file, to),
    screen: () => it.screenshot(),
    close: () => it.close(),
  }
}

async function test(part) {
  let { page, box, shell, push, screen, close } = await (device
    ? phone()
    : browser(part === 'qq-local'))
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  page.setDefaultTimeout(process.env.CI ? 60000 : device ? 30000 : 8000)
  // in the app itself it may be long over, or have been seen before
  if (!device && part === 'player') {
    const opening = page.locator('.opening')
    await page.waitForFunction(
      () => +document.querySelector('.opening')?.dataset.t > 4.4,
    )
    await page.screenshot({ path: path.join(shots, 'page-opening.png') })
    await opening.tap()
    await opening.waitFor({ state: 'detached' })
    // the first page: Spotify and Apple Music are not to be had here
    await page.locator('.slab').nth(2).waitFor()
    assert.equal(await page.locator('.slab-marks > button').count(), 3)
    await page.waitForTimeout(700)
    await page.screenshot({ path: path.join(shots, 'page-welcome.png') })
    // an account: the marks are shown, and nothing is chosen yet
    await page
      .locator('.slab')
      .nth(1)
      .tap({ position: { x: 300, y: 40 } })
    assert.equal(await page.locator('.slab').count(), 3)
    // the back key goes past it, and does not leave the app
    assert.equal(await page.evaluate(() => shell.back()), true)
    await page.waitForSelector('.welcome', { state: 'detached' })
  }
  await chinese(page)
  const shot = async (name) => {
    const file = path.join(
      shots,
      (device ? 'android-' : 'page-') + name + '.png',
    )
    if (screen) fs.writeFileSync(file, await screen())
    else await page.screenshot({ path: file })
  }
  // a page reached through adb is not known to have a touch screen
  const tap = (what) => (device ? what.click() : what.tap())
  /** One of the rows behind 更多, where a phone keeps what is needed now and then. */
  const more = async (name) => {
    const rail = page.locator('.rail')
    await tap(rail.getByRole('button', { name: '更多', exact: true }))
    await page.waitForTimeout(500)
    return page.locator('.more-sheet .board', { hasText: name })
  }
  const narrow = () => (page.viewportSize()?.width ?? 400) < 700
  const press = async (name) =>
    ['设置', '添加音频', '音源通道'].includes(name) && narrow()
      ? tap((await more(name)).locator('.plank'))
      : tap(page.getByRole('button', { name, exact: true }).first())
  const title = () => page.textContent('h1')
  const sound = () =>
    page.evaluate(() => {
      const { currentTime, paused } = document.querySelector('audio')
      return { currentTime, paused }
    })
  const fits = async () =>
    assert.ok(
      await page.evaluate(() => document.body.scrollWidth <= innerWidth),
      'wider than the screen',
    )
  const moving = () =>
    page.waitForFunction(
      () => {
        const a = document.querySelector('audio')
        return !a.paused && a.currentTime > 0.3
      },
      null,
      { timeout: 30000 },
    )
  // a finger, with the size of one: what it misses, the page looks for near it
  const touch = await page.context().newCDPSession(page)
  const put = (type, x, y) =>
    touch.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: x == null ? [] : [{ x, y, radiusX: 12, radiusY: 12 }],
    })
  const poke = async (x, y) => {
    await put('touchStart', x, y)
    await page.waitForTimeout(40)
    await put('touchEnd')
  }
  /** Takes the ring at three o'clock and turns it; `held` runs before it lets go. */
  async function twist(turns, held) {
    const b = await page.locator('.orbit-press').boundingBox()
    const at = (turn) => [
      b.x + b.width / 2 + Math.cos(turn * 2 * Math.PI) * b.width * 0.82,
      b.y + b.height / 2 + Math.sin(turn * 2 * Math.PI) * b.width * 0.82,
    ]
    await put('touchStart', ...at(0))
    for (let i = 1; i <= 12; i++) {
      await put('touchMove', ...at((turns * i) / 12))
      await page.waitForTimeout(12)
    }
    await held?.()
    await put('touchEnd')
  }
  const state = () =>
    page.evaluate(() => {
      const a = document.querySelector('audio')
      return {
        at: a.currentTime / a.duration,
        rate: a.playbackRate,
        paused: a.paused,
      }
    })
  /** The rows of the queue under a finger: it scrolls them, takes one after a moment,
      and pushes one out. */
  async function rows() {
    await tap(page.locator('.tally button').first())
    const list = '.manifest > .list'
    await page
      .locator(list + ' > button')
      .nth(2)
      .waitFor()
    await page.waitForTimeout(1200)
    const names = () => page.locator(list + ' > button b').allTextContents()
    const place = (i) =>
      page
        .locator(list + ' > button')
        .nth(i)
        .boundingBox()
    const all = await names()
    assert.equal(all.length, 3)
    const on = await page.evaluate(
      (list) =>
        [...document.querySelectorAll(list + ' > button')].findIndex((b) =>
          b.matches('.active'),
        ),
      list,
    )
    const i = on ? 0 : 1
    const go = async (i, dx, dy, wait) => {
      const { x, y, width, height } = await place(i)
      const [a, b] = [x + width * 0.6, y + height / 2]
      await put('touchStart', a, b)
      await page.waitForTimeout(wait)
      for (let k = 1; k <= 8; k++) {
        await put('touchMove', a + (dx * k) / 8, b + (dy * height * k) / 8)
        await page.waitForTimeout(30)
      }
      await page.waitForTimeout(120)
    }
    const calm = async () => {
      await put('touchEnd')
      await page.waitForFunction(
        (list) =>
          !document.querySelector(
            `${list}[data-carry], ${list} > :is(.row-ghost, .row-out)`,
          ),
        list,
      )
    }
    // a little way to the left is taken back
    await go(i, -40, 0, 0)
    await calm()
    assert.deepEqual(await names(), all)
    await go(i, -190, 0, 0)
    await shot('row-out')
    await calm()
    assert.deepEqual(
      await names(),
      all.filter((_, k) => k !== i),
    )
    await tap(page.locator(list).getByRole('button', { name: '撤销' }))
    assert.deepEqual(await names(), all)
    // rested upon, it goes along
    const to = i ? 2 : 1
    await go(i, 0, to - i, 480)
    await shot('row-carried')
    await calm()
    const other = all.slice()
    other.splice(to, 0, ...other.splice(i, 1))
    assert.deepEqual(await names(), other)
    await go(to, 0, i - to, 480)
    await calm()
    assert.deepEqual(await names(), all)
    await tap(page.locator('.tally button').first())
    await page.locator(list).waitFor({ state: 'detached' })
    console.log('Pushed a song out, put it back, and carried it')
  }
  async function ring() {
    // Paused, the song is where the page says it is, however slow the machine:
    // a part of a turn is that part of the song.
    async function by(turns) {
      await page.evaluate(() => {
        const a = document.querySelector('audio')
        a.currentTime = 12
        a.onseeking = () => (window.sought = a.currentTime / a.duration)
      })
      const line = page.locator('.orbit-track circle')
      const from = (await state()).at
      const shows = (at) =>
        page.waitForFunction((at) => {
          const now = document
            .querySelector('.orbit-track circle')
            .getAttribute('aria-valuenow')
          const { duration } = document.querySelector('audio')
          return Math.abs(now / duration - at) < 0.035
        }, at)
      await shows(from)
      await twist(turns, () => shows(from + turns))
      await page.waitForFunction(
        (at) => Math.abs(window.sought - at) < 0.035,
        from + turns,
      )
      assert.equal((await state()).paused, true)
      await page.locator('.orbit-time').waitFor({ state: 'detached' })
      return line.getAttribute('aria-valuetext')
    }
    const name = await title()
    const turned = [await by(0.25), await by(-0.2)]
    // playing, it stands still under the hand, and nobody is told of a pause
    await press('播放')
    await moving()
    await page.evaluate(() => {
      document.querySelector('audio').loop = true
    })
    await twist(0.2, async () => {
      const a = await state()
      await shot('ring-held')
      assert.deepEqual(await state(), { at: a.at, rate: 0, paused: false })
      assert.equal(await page.locator('.orbit-time').count(), 1)
    })
    await page.waitForFunction(
      () => document.querySelector('audio').playbackRate === 1,
    )
    assert.equal((await state()).paused, false)
    // nothing on the ring but the cover pauses
    const print = await page.locator('.ring-title').boundingBox()
    await poke(print.x + print.width / 3, print.y + print.height * 0.8)
    await page.waitForTimeout(400)
    assert.equal((await state()).paused, false)
    const cover = await page.locator('.orbit-press').boundingBox()
    await poke(cover.x + cover.width / 2, cover.y + cover.height / 2)
    await page.waitForFunction(() => document.querySelector('audio').paused)
    assert.equal(await title(), name)
    await page.evaluate(() => {
      document.querySelector('audio').loop = false
    })
    // the bar at the edge uncovers the queue, over all of the screen; the back key
    // closes that first and the ring after it
    const stage = (n) =>
      page.waitForFunction(
        (n) => document.querySelector('.tail').dataset.stage === n,
        n,
      )
    const bar = await page.locator('.tail-grip').boundingBox()
    await poke(bar.x + bar.width - 5, bar.y + bar.height / 2)
    await stage('2')
    await page.waitForTimeout(700)
    await shot('ring-queue')
    const sheet = await page.locator('.tail').boundingBox()
    assert.ok(
      Math.abs(sheet.x) < 1 &&
        sheet.width >= (await page.evaluate(() => innerWidth)) - 1,
      JSON.stringify(sheet),
    )
    assert.equal(await page.evaluate(() => shell.back()), true)
    await stage('0')
    assert.equal(await page.locator('html.ring-view').count(), 1)
    console.log('Turned from 0:12 to', turned.join(' and to '))
  }
  async function player() {
    assert.equal(
      await page.evaluate(() => document.documentElement.dataset.os),
      'android',
    )
    // only what can be played here is offered
    const swap = await more('切换平台')
    assert.equal(await swap.locator('option').count(), 3)
    assert.equal(await page.locator('.more-sheet .board').count(), 5)
    await shot('more')
    await page.evaluate(() => shell.back())
    await page.waitForSelector('.more-sheet', { state: 'detached' })
    await fits()
    await page.waitForTimeout(2500)
    await shot('main')

    // the block between the cover and the title makes room for the search
    await press('搜索')
    await page.waitForTimeout(900)
    const [field, block] = await page.evaluate(() =>
      ['.global input', '.seam'].map((one) => {
        const { top, bottom } = document
          .querySelector(one)
          .getBoundingClientRect()
        return { top, bottom }
      }),
    )
    assert.ok(
      block.bottom <= field.top + 1 || block.top >= field.bottom - 1,
      'The block lies on the search: ' + JSON.stringify([field, block]),
    )
    await shot('search')
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('.global.open'))
    // over an open list it hides what is under it, and the title stays
    await press('播放队列')
    await press('搜索')
    await page.waitForTimeout(500)
    assert.deepEqual(
      await page.evaluate(() => [
        getComputedStyle(document.querySelector('.topbar')).backgroundColor,
        document.querySelector('.title').checkVisibility(),
      ]),
      ['rgb(21, 21, 23)', true],
      'The search over an open list',
    )
    await page.keyboard.press('Escape')
    await page.waitForFunction(() => !document.querySelector('.global.open'))
    await press('播放队列')

    // the built-in songs, the notification's keys and the seek bar
    const first = await title()
    await press('播放')
    await moving()
    if (!device)
      assert.deepEqual(
        await page.evaluate(() => [
          told.now.title,
          told.now.playing,
          told.now.cover,
        ]),
        [first, true, ORIGIN + '/0.jpg'],
      )
    await page.evaluate(() => shell.command('next'))
    await page.waitForFunction(
      (old) => document.querySelector('h1').textContent !== old,
      first,
    )
    await moving()
    const bar = await page.locator('input[aria-label=进度]').boundingBox()
    await page[device ? 'mouse' : 'touchscreen'][device ? 'click' : 'tap'](
      bar.x + bar.width / 2,
      bar.y + bar.height / 2,
    )
    await page.waitForFunction(() => {
      const a = document.querySelector('audio')
      return Math.abs(a.currentTime / a.duration - 0.5) < 0.15
    })
    if (device) {
      const seen = await shell('dumpsys media_session')
      assert.match(seen, new RegExp(APP))
      assert.match(seen, /state=(PLAYING|3)|PLAYING\(3\)/)
      await shell('input keyevent KEYCODE_MEDIA_PAUSE')
    } else await page.evaluate(() => shell.command('toggle'))
    await page.waitForFunction(() => document.querySelector('audio').paused)
    console.log('Played', first, 'then', await title(), await sound())
    await rows()

    // the back key closes what lies on top, and then leaves the app
    async function back() {
      if (!device) return page.evaluate(() => shell.back())
      await shell('input keyevent KEYCODE_BACK')
      await page.waitForTimeout(3000)
      // whether the app is still the one in front
      const seen = await shell('dumpsys activity activities')
      return /topResumedActivity.*/.exec(seen)[0].includes(APP)
    }
    const reopen = () =>
      shell(`am start -W -n ${APP}/.MainActivity`).then(() =>
        page.waitForTimeout(1500),
      )
    await press('设置')
    await page.waitForSelector('dialog[open]')
    assert.equal(await page.getByRole('switch').count(), 12)
    // its rows come in one after the other
    await page.waitForTimeout(800)
    await shot('settings')
    // a new version is told of, and the phone's browser fetches it
    const row = page.locator('.version')
    if (device) await row.getByText('MARATONE v').waitFor()
    else {
      const check = row.getByRole('button', { name: '检查更新' })
      if (await check.count()) await check.click()
      await row.getByText('新版本 v99.0.1').waitFor()
      await page.locator('.notes').getByText('· 一样').waitFor()
      await shot('update')
      const got = async (name) => {
        await row.getByRole('button', { name, exact: true }).click()
        return page.evaluate(() => told.release)
      }
      const at = 'https://github.com/yasneg616/maratone/releases/'
      assert.equal(await got('版本说明'), at + 'tag/v99.0.1')
      assert.equal(
        await got('下载'),
        at + 'download/v99.0.1/MARATONE-android.apk',
      )
    }
    // a problem is written down here as well, and the back key leaves it alone
    await press('写反馈')
    const fault = page.locator('dialog.fault')
    await fault.locator('pre').getByText('MARATONE').waitFor()
    assert.match(await fault.locator('pre').textContent(), /\nAndroid \d+; /)
    await fault.locator('textarea').fill('没有声音')
    await page.waitForTimeout(700)
    await fits()
    await shot('report')
    if (!device) {
      await press('发送到 GitHub')
      await fault.getByText(/已在浏览器里打开/).waitFor()
      const sent = new URL(await page.evaluate(() => told.report))
      assert.equal(sent.pathname, '/yasneg616/maratone/issues/new')
      assert.equal(sent.searchParams.get('title'), '[播放] 没有声音')
    }
    assert.equal(await back(), true)
    // on a phone the first time only takes its keyboard away
    const gone = () => fault.waitFor({ state: 'detached', timeout: 1500 })
    await gone().catch(async () => {
      assert.equal(await back(), true)
      await gone()
    })
    assert.equal(await page.locator('dialog.settings[open]').count(), 1)
    assert.equal(await back(), true)
    assert.equal(await page.locator('dialog[open]').count(), 0)
    await press('环盘视图')
    await page.waitForSelector('.ring-view')
    await page.waitForTimeout(900)
    await fits()
    // of the codes in the strip each is there as a whole or not at all
    assert.deepEqual(
      await page.evaluate(() => {
        const strip = document.querySelector('.plate-head .codes')
        const { left, right, bottom } = strip.getBoundingClientRect()
        return [...strip.children]
          .map((code) => [code, code.getBoundingClientRect()])
          .filter(([, r]) => r.top < bottom - 1)
          .filter(([, r]) => r.left < left - 1 || r.right > right + 1)
          .map(([code]) => code.outerHTML)
      }),
      [],
    )
    await shot('ring')
    await ring()
    assert.equal(await back(), true)
    await page.waitForSelector('html:not(.ring-view)', { state: 'attached' })
    if (device) {
      // it goes on playing out of sight, and into the next song; not yet while it is
      // looked at, however long all this has taken
      await page.evaluate(() => {
        document.querySelector('audio').currentTime = 1
      })
      await press('播放')
      await moving()
    }
    assert.equal(await back(), false)
    if (device) {
      const from = await sound()
      await page.waitForTimeout(4000)
      const to = await sound()
      assert.ok(!to.paused && to.currentTime > from.currentTime + 2, 'stopped')
      const name = await title()
      await page.evaluate(() => {
        const a = document.querySelector('audio')
        a.currentTime = a.duration - 1
      })
      await page.waitForTimeout(6000)
      assert.notEqual(await title(), name)
      assert.equal((await sound()).paused, false)
      console.log('Out of sight:', name, 'went on to', await title())
      await reopen()
      await press('暂停')
    }

    // the whole screen
    await page.waitForTimeout(700)
    await press('沉浸模式')
    await page.waitForSelector('.arc[open]')
    await page.waitForTimeout(3500)
    if (!device) assert.equal(await page.evaluate(() => told.immersive), true)
    await shot('immersive')
    // it reaches the edges, with nothing of the browser's own round it
    assert.deepEqual(
      await page.evaluate(() => {
        const wall = document.querySelector('.arc-wall').getBoundingClientRect()
        return [
          wall.left,
          wall.top,
          Math.round(wall.width - innerWidth),
          Math.round(wall.height - innerHeight),
        ]
      }),
      [0, 0, 0, 0],
    )
    // every corner is square, here and in the rest
    assert.deepEqual(
      await page.evaluate(() =>
        [...document.querySelectorAll('button, output, .arc *')]
          .filter((e) => /^(?!0px|50%)/.test(getComputedStyle(e).borderRadius))
          .map((e) => e.className || e.textContent),
      ),
      [],
    )
    assert.equal(await back(), true)
    await page.waitForFunction(
      () =>
        !document.querySelector('.arc[open]') && !document.fullscreenElement,
    )
    if (!device) assert.equal(await page.evaluate(() => told.immersive), false)

    // A page that has stopped is ended from outside, and the next one says so. In the
    // app this one stops for good, and a touch is what the system waits for. It does
    // not call a page stopped that a debugger holds on to: nobody is connected then.
    if (device) {
      await page.evaluate(
        () =>
          void setTimeout(() => {
            for (;;);
          }, 6000),
      )
      await close()
      const [it] = await _android.devices()
      const pages = async () =>
        (await it.shell('ps -A -o PID,NAME'))
          .toString()
          .split('\n')
          .filter((line) => line.includes('webview:sandboxed'))
          .map((line) => parseInt(line))
      const wait = (ms) => new Promise((done) => setTimeout(done, ms))
      await wait(7000)
      const old = await pages()
      const from = Date.now()
      let fresh = false
      for (let i = 0; !fresh && Date.now() - from < 60000; i++) {
        if (i < 3) await it.shell('input tap 500 900')
        await wait(1000)
        fresh = (await pages()).some((pid) => !old.includes(pid))
      }
      await it.close()
      assert.ok(fresh, 'a page that has stopped was left as it was')
      console.log('Ended after', Date.now() - from, 'ms')
      await wait(5000)
      ;({ page, shell, screen, close } = await phone())
      page.on('pageerror', (e) => errors.push(e.message))
      page.setDefaultTimeout(60000)
    } else {
      // of this page alone: the other parts run at the same time
      await page.route(ORIGIN + '/net/**', (route) =>
        route.fulfill({ status: 502, headers: { 'x-failed': '1' } }),
      )
      await page.evaluate(() => sessionStorage.clear())
      await page.goto('about:blank')
      await page.goto(ORIGIN + '/index.html#stuck%20in%20immersive%20mode')
    }
    const said = page.locator('output .said')
    await said.getByText('BLACKOUT-04').waitFor()
    // it is not talked over by a home page that cannot be fetched
    await page.waitForTimeout(2500)
    assert.match((await said.allTextContents()).join(), /BLACKOUT-04/)
    if (!device) await page.unroute(ORIGIN + '/net/**')
    assert.equal(await page.locator('.opening').count(), 0)
    assert.equal(await page.evaluate(() => location.hash), '')
    await page.waitForTimeout(700)
    await said.click()
    const log = page.locator('dialog.fault pre')
    await log.getByText('The page stuck').waitFor()
    // and what led up to it, as the page before had noted it
    const [, then] = (await log.textContent()).split('- before the restart of ')
    console.log(then.trim())
    assert.match(then, /\d track \d+\/\d+[\s\S]+still going\n- steps\n/)
    // the next part begins without the report over it
    await page.evaluate(() => shell.back())
    await page.waitForSelector('dialog.fault', { state: 'detached' })
    console.log('Came back after it had stopped')
  }
  /** A key that was touched does not stay dark, though the page still takes it for the
      one that is pointed at (#12). */
  async function keys() {
    const key = page.locator('.controls > button').nth(2)
    const colour = () =>
      key.evaluate((e) => getComputedStyle(e).backgroundColor)
    const before = await colour()
    await tap(key)
    await page.waitForTimeout(700)
    assert.ok(await key.evaluate((e) => e.matches(':hover')))
    assert.equal(await colour(), before)
  }
  /** The immersive wall while its picture changes. Once it took thousands of copies from
      one canvas into another for each frame, and a phone that needs 5 ms for one stood
      still for a minute (#11). The cover comes from another site here, as those of the
      platforms do: such a picture may be drawn, but neither read nor given to a shader. */
  async function wall() {
    await keys()
    const cover = 'https://p1.music.126.net/7.jpg'
    await page.route('https://p1.music.126.net/**', (route) =>
      route.fulfill({
        contentType: 'image/jpeg',
        body: fs.readFileSync(
          path.join(__dirname, 'app/src/main/assets/1.jpg'),
        ),
      }),
    )
    // before every start: what was on until then is written down when the page goes
    await page.addInitScript(
      (song) => {
        const { title, artist, duration } = song
        localStorage.setItem(
          'cloud-recent',
          JSON.stringify([{ title, artist, duration, position: 0, song }]),
        )
      },
      { ...SONG, cover },
    )
    await page.addInitScript(() => {
      const draw = CanvasRenderingContext2D.prototype.drawImage
      window.pictures = []
      let copies = 0
      let took = 0
      CanvasRenderingContext2D.prototype.drawImage = function (from, ...rest) {
        const wall =
          from instanceof HTMLCanvasElement && document.querySelector('.arc')
        const began = performance.now()
        if (wall) copies++
        // as on the phone of the report
        while (wall && window.slow && performance.now() - began < 5);
        draw.call(this, from, ...rest)
        if (wall) took += performance.now() - began
      }
      const count = () => {
        if (copies) pictures.push({ copies, took, at: performance.now() })
        copies = took = 0
        requestAnimationFrame(count)
      }
      requestAnimationFrame(count)
    })
    for (const slow of [false, true]) {
      await page.reload()
      await page.waitForSelector('h1', { state: 'attached' })
      await page.waitForTimeout(1500)
      await page.evaluate((slow) => (window.slow = slow), slow)
      await press('播放')
      await moving()
      await press('沉浸模式')
      await page.waitForSelector('.arc[data-phase="on"]')
      // two changes, and what follows them
      await page.waitForTimeout(18000)
      const all = await page.evaluate(() => pictures)
      const most = Math.max(...all.map((p) => p.copies))
      const long = Math.max(...all.map((p) => p.took))
      const later = Math.max(
        ...all.filter((p) => p.at > all[0].at + 4000).map((p) => p.took),
      )
      console.log(
        `${all.length} pictures${slow ? ' where a copy takes 5 ms' : ''}, at most ${most} copies and ${Math.round(long)} ms each, later ${Math.round(later)} ms`,
      )
      // the bend takes one for every two pixels of the wall, and a change three more
      // (two of its pictures can fall between two frames; what this is for were over
      // a thousand)
      const columns = await page.evaluate(
        () => Math.ceil((innerWidth * devicePixelRatio) / 3 / 2) + 1,
      )
      assert.ok(most <= 2 * columns + 8, 'too many copies')
      if (slow) assert.ok(long < 1600 && later < 300, 'it stands still')
      else assert.ok(all.length > 100, 'the wall stands still')
      assert.equal(
        await page.evaluate(() => document.querySelector('.arc-sub').innerText),
        SONG.artist + ' · 网易云音乐',
      )
      await shot(slow ? 'wall-slow' : 'wall')
      const seen = lit(await page.screenshot())
      console.log('The wall is lit at', seen, 'of 4000 points')
      assert.ok(seen >= 200, 'there is nothing on the wall')
    }
  }
  /** Phones that nobody brought up to date: the page looks there as it does in a new
      web view, and where that is too old it says so. It used to stay black. */
  async function old() {
    await page.route(ORIGIN + '/net/**', (route) =>
      route.fulfill({ status: 502, headers: { 'x-failed': '1' } }),
    )
    const places = () =>
      page.evaluate(() =>
        [...document.querySelectorAll('#root [class], dialog[open] [class]')]
          .filter((e) => e.getClientRects().length && !e.closest('output, svg'))
          .map((e) => {
            const { x, y, width, height } = e.getBoundingClientRect()
            const name = e.tagName + '.' + e.getAttribute('class')
            return [name, x, y, width, height]
          }),
      )
    const states = {
      split: () => {},
      queue: () => press('播放队列'),
      ring: () => press('环盘视图'),
      settings: () => press('设置'),
      // the first page of all
      welcome: () => {},
    }
    async function look() {
      const seen = {}
      for (const [name, go] of Object.entries(states)) {
        // each from the start: what was open is remembered
        await page.evaluate((name) => {
          for (const key of Object.keys(localStorage))
            if (key !== 'maratone-language') localStorage.removeItem(key)
          if (name !== 'welcome') localStorage.setItem('welcome', 'done')
        }, name)
        await page.goto('about:blank')
        await page.goto(ORIGIN + '/index.html')
        await page.waitForSelector('h1', { state: 'attached' })
        await page.waitForSelector('.opening', { state: 'detached' })
        await page.waitForTimeout(1200)
        await go()
        await page.waitForTimeout(1800)
        seen[name] = await places()
      }
      return seen
    }
    const now = await look()
    await page.addInitScript(aged)
    const then = await look()
    assert.ok(
      await page.evaluate(
        () => !document.querySelector('link[rel=stylesheet]'),
      ),
    )
    for (const name of Object.keys(states)) {
      assert.ok(now[name].length > 40, name)
      const off = now[name]
        .map((one, i) => [one, then[name][i] || []])
        .filter(
          ([a, b]) =>
            a[0] !== b[0] ||
            a.some((n, side) => side && Math.abs(n - b[side]) >= 3),
        )
      assert.deepEqual(off, [], name)
      assert.equal(then[name].length, now[name].length, name)
    }
    // and it plays
    await page.evaluate(() => shell.back())
    await page.waitForTimeout(600)
    await press('播放')
    await moving()
    await shot('old')
    // one that has not even the words for the rest
    await touch.send('Emulation.setUserAgentOverride', {
      userAgent:
        'Mozilla/5.0 (Linux; Android 10; K; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/74.0.3729.185 Mobile Safari/537.36',
      acceptLanguage: 'zh-CN',
    })
    await page.reload()
    await page.getByText('手机的网页组件太旧').waitFor()
    assert.match(await page.locator('#unopened').innerText(), /88 [\s\S]*74。/)
    assert.equal(await page.locator('#root > *').count(), 0)
    await shot('outdated')
    // the player stops there on purpose
    assert.deepEqual(errors.splice(0), ['This web view is too old'])
  }
  /** A folder with music on the phone: chosen in the system's own dialog, read like
      on a computer, played, still there after a new start, and taken off again. */
  async function folder() {
    const music = '/storage/emulated/0/Music/MARATONE 测试'
    const made = fs.mkdtempSync(path.join(shots, 'music-'))
    songs(made)
    const every = fs
      .readdirSync(made, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => path.join(entry.parentPath, entry.name))
    for (const file of every) {
      const to = music + '/' + path.relative(made, file).replaceAll('\\', '/')
      if (device) {
        await shell(`mkdir -p '${path.posix.dirname(to)}'`)
        await push(file, to)
      } else {
        fs.mkdirSync(path.dirname(path.join(box, to)), { recursive: true })
        fs.copyFileSync(file, path.join(box, to))
      }
    }
    /** What the system shows, which is no page: it is read and pressed by its text. */
    const system = async (words, optional) => {
      for (let i = 0; i < (optional ? 4 : 20); i++) {
        await shell('uiautomator dump /sdcard/window.xml')
        const window = await shell('cat /sdcard/window.xml')
        for (const [node] of window.matchAll(/<node [^>]*>/g)) {
          const text = /text="([^"]*)"/.exec(node)[1]
          if (!words.test(text)) continue
          const [x, y, right, bottom] = /bounds="\[(\d+),(\d+)\]\[(\d+),(\d+)/
            .exec(node)
            .slice(1)
            .map(Number)
          await shell(`input tap ${(x + right) >> 1} ${(y + bottom) >> 1}`)
          await page.waitForTimeout(900)
          return true
        }
        await page.waitForTimeout(700)
      }
      if (!optional) throw Error('The system does not show ' + words)
    }
    // the page is another one after the app has been started again
    const lib = () => library(page)
    const add = page.getByRole('button', { name: '添加音乐文件夹' })
    const folders = () => page.locator('.cloud nav [data-key^=f]')
    const open = async () => {
      await tap(page.locator('.rail button').nth(1))
      await add.waitFor()
      await page.waitForTimeout(600)
    }
    await open()
    // left without a choice, nothing has changed
    await tap(add)
    if (device) {
      await page.waitForTimeout(2500)
      await shot('folder-system')
      // the key first leads out of the folder that it was opened in
      const front = () => shell('dumpsys activity activities | grep Resumed')
      for (let i = 0; i < 6 && !(await front()).includes(APP); i++) {
        await shell('input keyevent BACK')
        await page.waitForTimeout(900)
      }
    }
    await page.waitForTimeout(900)
    assert.equal(await folders().count(), 0)
    assert.ok(await add.isEnabled(), 'it waits for a folder that never comes')

    if (!device) await page.evaluate((to) => (told.folder = to), music)
    await tap(add)
    if (device) {
      // it opens in the folder for music where the system lets it
      if (!(await system(/^MARATONE 测试$/, true))) {
        await system(/^(Music|音乐)$/)
        await system(/^MARATONE 测试$/)
      }
      await system(/^(use this folder|使用此文件夹|選取這個資料夾)$/i)
      await system(/^(allow|允许|允許)$/i)
    }
    const row = page.locator('.songrow')
    await row.nth(2).waitFor({ timeout: 30000 })
    // by number, not by file name; the folder in it comes after
    const read = () =>
      page
        .locator('.songrow b')
        .allTextContents()
        .then((all) => all.join())
    assert.equal(await read(), '夜航,晨光,深海 #1')
    await page.getByText(/有些文件的格式无法播放/).waitFor()
    // out of sight a picture is not fetched, and nobody says when it comes
    await row.last().scrollIntoViewIfNeeded()
    await page.waitForFunction(() =>
      [...document.querySelectorAll('.songrow img')].every(
        (img) => img.complete && img.naturalWidth,
      ),
    )
    const pictures = await row
      .locator('img')
      .evaluateAll((all) => all.map((img) => img.src))
    // the same picture twice, kept once; the third lies beside its song
    assert.match(pictures[0], /\/file\/home\/covers\/\w+\.jpg$/)
    assert.equal(pictures[1], pictures[0])
    assert.match(pictures[2], /\/CD%202\/cover\.jpg$/)
    // the name of a song and who sings it stand under each other
    for (const one of await row.all()) {
      const [name, who] = await one.evaluate((row) =>
        ['b', '.plank > span'].map((part) => {
          const words = document.createRange()
          words.selectNodeContents(row.querySelector(part))
          const { top, bottom } = words.getBoundingClientRect()
          return { top, bottom }
        }),
      )
      assert.ok(
        name.bottom <= who.top + 1,
        'A name lies on another: ' + JSON.stringify([name, who]),
      )
    }
    await fits()
    await shot('folder')

    // a finger that stays on a song brings up what can be done with it, and the back
    // key takes that away before it goes anywhere else
    const at = await row.nth(1).boundingBox()
    await page.evaluate(
      ([x, y]) => {
        const row = document.elementFromPoint(x, y)
        const say = (type) =>
          row.dispatchEvent(
            new PointerEvent(type, {
              bubbles: true,
              pointerType: 'touch',
              clientX: x,
              clientY: y,
            }),
          )
        say('pointerdown')
        setTimeout(() => say('pointerup'), 600)
      },
      [at.x + 120, at.y + 20],
    )
    await lib().look.locator('h2').filter({ hasText: '晨光' }).waitFor()
    await page.waitForTimeout(800)
    await fits()
    await shot('folder-song')
    assert.equal(await page.evaluate(() => shell.back()), true)
    await lib().look.waitFor({ state: 'detached' })
    assert.equal(await row.count(), 3, 'the list is still there')

    await tap(row.first().locator('button').first())
    await moving()
    await tap(page.locator('.rail button').first())
    assert.equal(await title(), '夜航')
    // any part of it can be gone to
    await page.evaluate(
      () => (document.querySelector('audio').currentTime = 20),
    )
    await page.waitForFunction(
      () => document.querySelector('audio').currentTime > 20.3,
    )
    await tap(page.getByRole('button', { name: '歌词', exact: true }).first())
    await page.getByText('第二句').first().waitFor()
    await shot('folder-words')
    console.log('The sound of a file can be heard by the ring:', await heard())
    await page.evaluate(() => shell.command('next'))
    await page.waitForFunction(
      () => document.querySelector('h1').textContent === '晨光',
    )
    await moving()
    if (device) {
      // the notification has the song and its picture
      const session = await shell('dumpsys media_session')
      assert.match(session, /晨光/)
      await page.evaluate(() => shell.command('toggle'))
      await close()
      const [it] = await _android.devices()
      // as it is ended in life: out of sight first, and some time later
      await it.shell('input keyevent KEYCODE_HOME')
      await new Promise((done) => setTimeout(done, 8000))
      await it.shell(`am force-stop ${APP}`)
      await it.shell(`am start -W -n ${APP}/.MainActivity`)
      await new Promise((done) => setTimeout(done, 9000))
      await it.close()
      ;({ page, shell, push, screen, close } = await phone())
      page.on('pageerror', (e) => errors.push(e.message))
      page.setDefaultTimeout(60000)
    } else await page.reload()
    const opening = page.locator('.opening')
    if (await opening.count()) await opening.click().catch(() => {})
    await opening.waitFor({ state: 'detached' })

    // started again: the song goes on, and the folder is still open to it
    await page.waitForFunction(
      () => document.querySelector('h1').textContent === '晨光',
    )
    await press('播放')
    await moving()
    await page.evaluate(() => shell.command('toggle'))
    await tap(page.locator('.rail button').nth(1))
    await tap(folders().locator('.plank', { hasText: 'MARATONE 测试' }))
    await page.locator('.songrow').nth(2).waitFor()
    assert.equal(await read(), '夜航,晨光,深海 #1')

    // a file that has gone is gone here too, and the rest stays
    if (device) await shell(`rm '${music}/a.wav'`)
    else fs.rmSync(path.join(box, music, 'a.wav'))
    await lib().list('重新扫描')
    await page.waitForFunction(
      () => document.querySelectorAll('.songrow').length === 2,
    )
    assert.equal(await read(), '夜航,深海 #1')
    // taken away as a whole, it says so
    if (device) await shell(`mv '${music}' '${music} weg'`)
    else fs.renameSync(path.join(box, music), path.join(box, music + ' weg'))
    await lib().list('重新扫描')
    await page.getByText(/找不到这个文件夹/).waitFor()
    await shot('folder-gone')
    if (device) await shell(`mv '${music} weg' '${music}'`)
    else fs.renameSync(path.join(box, music + ' weg'), path.join(box, music))
    await lib().list('重新扫描')
    await page.locator('.songrow').nth(1).waitFor()
    await lib().list('移除文件夹')
    await folders().waitFor({ state: 'detached' })
    if (device) {
      // and the system knows that it is not read any more
      const rights = await shell('dumpsys activity permissions')
      assert.doesNotMatch(rights, /tree\/primary%3AMusic%2FMARATONE/)
      await shell(`rm -r '${music}'`)
    } else {
      assert.deepEqual(await page.evaluate(() => told.kept), [])
      assert.ok(fs.existsSync(path.join(box, music, 'z.wav')))
    }
    // the next part begins at the player
    await tap(page.locator('.rail button').first())
  }
  /** Whether the page gets a copy of the sound, as the ring needs one. */
  const heard = () =>
    page.evaluate(() => {
      try {
        return document.querySelector('audio').captureStream().active
      } catch (error) {
        return error.name
      }
    })
  /** The chart of a platform, straight from its servers, and its sign-in page. */
  async function platform(name) {
    // the part before this one may have ended in the ring
    if (await page.locator('html.ring-view').count()) {
      await page.evaluate(() => shell.back())
      await page.waitForTimeout(800)
    }
    await (await more('切换平台')).locator('select').selectOption(name)
    await page.waitForTimeout(600)
    // it was this one already: nothing has changed, and the sheet is still there
    if (await page.locator('.more-sheet').count())
      await page.evaluate(() => shell.back())
    await page.waitForSelector('.more-sheet', { state: 'detached' })
    await tap(page.locator('.rail button').nth(1))
    // the halves move in steps, and between two of them they look like at rest
    await page.waitForTimeout(500)
    await chart()
    await fits()
    await page.waitForTimeout(1200)
    await shot(name)
    if (name === 'cloud') {
      // where an address leads on to, which is all that a short link is asked
      const url = 'https://music.163.com/m/playlist?id=3778678'
      const [to, found] = await page.evaluate(async (url) => {
        const headers = {
          'x-url': encodeURIComponent(url),
          'x-method': 'GET',
          'x-headers': '%7B%7D',
          'x-body': '',
          'x-cookies': '0',
          'x-follow': '0',
        }
        const res = await fetch('/net/link', { headers, cache: 'no-store' })
        return [
          res.headers.get('x-location'),
          await window.media.cloud('search', 'Hot: ' + url + ' (@NetEase)', {
            kind: 'playlist',
            offset: 0,
          }),
        ]
      }, url)
      assert.match(to, /^https:\/\/y\.music\.163\.com\/.*\bid=3778678/)
      assert.equal(found.items[0].id, 3778678)
    }
    if (!device) {
      await signIn(name)
      await chart()
    } else if (name === 'cloud') await wayBack()
    // a song of the chart plays, and the rest of the chart comes after it
    const free = page.locator('.songrow').filter({ hasNotText: 'VIP' })
    const filmed = free.filter({ hasText: 'MV' })
    const video = name === 'cloud' && (await filmed.count()) > 0
    const row = (video ? filmed : free).first()
    await tap(row.locator('button').first())
    try {
      await moving()
    } catch (error) {
      // A live platform may refuse a guest or the runner's region. Keep only
      // useful playback state, never the signed stream URL or cookies.
      console.log(
        name,
        'live audio did not start:',
        await page.evaluate(() => {
          const audio = document.querySelector('audio')
          return {
            title: document.querySelector('h1')?.textContent,
            paused: audio?.paused,
            readyState: audio?.readyState,
            networkState: audio?.networkState,
            mediaError: audio?.error?.code,
            sourceHost: audio?.currentSrc ? new URL(audio.currentSrc).hostname : '',
            message: document.querySelector('output')?.textContent,
          }
        }),
      )
      throw error
    }
    await tap(page.locator('.rail button').first())
    const queue = await page.locator('.tally, .bay').first().textContent()
    const src = await page.evaluate(
      () => new URL(document.querySelector('audio').src).hostname,
    )
    console.log(
      name,
      'plays',
      await title(),
      'from',
      src,
      queue.match(/\d+\s*\/\s*\d+/)?.[0],
    )
    assert.match(queue, /\/\s*(100|200)/)
    // without its sound the scratching makes up its own (src/scratch.ts)
    console.log(
      name,
      'can be overheard:',
      await page.evaluate(() => {
        try {
          return document.querySelector('audio').captureStream().active
        } catch (error) {
          return error.name
        }
      }),
    )
    // the block is put away while the lyrics of the part before are open
    const words = page.getByRole('button', { name: '歌词', exact: true })
    if (await page.locator('.bay.open').count()) await tap(words.first())
    // the artist over the ring leads to their page, and the song plays on
    await press('环盘视图')
    await page.waitForTimeout(1200)
    const artist = page.locator('.ring-by button').first()
    const line = await artist.boundingBox()
    await shot(name + '-ring')
    await poke(line.x + Math.min(30, line.width / 2), line.y + line.height / 2)
    await page.waitForSelector('.cloud')
    await page.waitForSelector('html:not(.ring-view)', { state: 'attached' })
    await page.locator('.songrow').first().waitFor({ timeout: 30000 })
    assert.equal((await state()).paused, false)
    await shot(name + '-artist')
    await page.evaluate(() => shell.command('toggle'))
    if (video) await data()
  }
  // Run with `node android/test.cjs qq-local` (the browser, not a live phone).
  async function qqLocal() {
    await page.evaluate(() => localStorage.setItem('qq-quality', 'lossless'))
    await (await more('切换平台')).locator('select').selectOption('qq')
    await page.waitForSelector('.more-sheet', { state: 'detached' })
    await tap(page.locator('.rail button').nth(1))
    await chart()
    const rows = page.locator('.songrow')
    assert.equal(await rows.count(), qqRows.length)
    // A refusal is useful feedback, and must not masquerade as playing.
    await tap(rows.filter({ hasText: 'QQ fixture 0' }).locator('button').first())
    await tap(page.locator('.rail button').first())
    await page.getByText(/QQ 音乐未授权这首歌/).first().waitFor()
    assert.equal((await sound()).paused, true)
    await tap(page.locator('.rail button').nth(1))
    await rows.filter({ hasText: 'QQ fixture 1' }).waitFor()
    await tap(rows.filter({ hasText: 'QQ fixture 1' }).locator('button').first())
    await moving()
    await tap(page.locator('.rail button').first())
    assert.match(await title(), /QQ fixture 1/)
    assert.equal(
      await page.locator('select[aria-label=音质]').inputValue(),
      'lossless',
    )
    assert.match(
      await page.locator('.quality small').textContent(),
      /实际 标准 · 128 kbps/,
    )
    assert.equal(
      await page.locator('audio').evaluate((a) => a.src),
      'https://fixture.qq.com/M500Fixture1.mp3',
    )
    assert.equal((await sound()).paused, false)
    await fits()
  }
  /** Over mobile data no video is fetched before that was agreed to. */
  async function data() {
    // some emulators are reached over their own Wi-Fi, and would be gone without it
    if (device && process.env.KEEP_WIFI)
      return console.log('Not tried: a video over mobile data')
    await tap(page.locator('.rail button').first())
    await page.waitForTimeout(400)
    const asked = page.locator('.arc-ask')
    if (device) {
      // the emulator's Wi-Fi off: what is left is its mobile network
      await shell('svc wifi disable')
      await page.waitForFunction(() => Native.metered(), null, {
        timeout: 20000,
      })
    } else await page.evaluate(() => (told.metered = true))
    await press('沉浸模式')
    await asked.waitFor()
    await page.waitForTimeout(700)
    await shot('data')
    await tap(asked.getByRole('button', { name: '不播放 MV' }))
    await asked.waitFor({ state: 'detached' })
    await page.waitForTimeout(1500)
    assert.match(await page.locator('.arc-top').textContent(), /MV ---/)
    await page.evaluate(() => shell.back())
    await page.waitForSelector('.arc', { state: 'detached' })
    await press('沉浸模式')
    await tap(asked.getByRole('button', { name: '播放 MV', exact: true }))
    await page.waitForFunction(() =>
      /MV (LOAD|\d+P)/.test(document.querySelector('.arc-top').textContent),
    )
    await page.evaluate(() => shell.back())
    await page.waitForSelector('.arc', { state: 'detached' })
    // answered for good in the settings: neither asked nor played
    await press('设置')
    const pick = page.locator('select[aria-label="使用流量时播放 MV"]')
    await pick.scrollIntoViewIfNeeded()
    await shot('settings')
    // what only a computer has is not offered
    for (const label of ['均衡器', '全局快捷键', '启动时打开桌面歌词'])
      assert.equal(await page.getByText(label, { exact: true }).count(), 0)
    await pick.selectOption('never')
    await page.evaluate(() => shell.back())
    await page.waitForSelector('dialog.settings', { state: 'detached' })
    await press('沉浸模式')
    await page.waitForTimeout(1500)
    assert.equal(await asked.count(), 0)
    assert.match(await page.locator('.arc-top').textContent(), /MV ---/)
    await page.evaluate(() => shell.back())
    await page.waitForSelector('.arc', { state: 'detached' })
    await page.evaluate(() => localStorage.removeItem('mv-data'))
    if (device) await shell('svc wifi enable')
    console.log('Asked before a video over mobile data')
  }
  /** The real web view: the way back from Weibo is written with http, which it
      may not go, and it does not go to a host that was not named. */
  async function wayBack() {
    const site = () =>
      page
        .context()
        .pages()
        .find((other) => other !== page)
    await page.evaluate(() =>
      Native.open('https://music.163.com/back/weibo', '163.com weibo.com'),
    )
    let at = ''
    for (let i = 0; i < 40 && !at.includes('/back/sns'); i++) {
      await page.waitForTimeout(500)
      at = site()?.url() || ''
    }
    console.log('The way back from Weibo:', at)
    assert.match(at, /^https:\/\/music\.163\.com\/back\/sns\?/)
    await site().evaluate(() => void (location.href = 'https://example.com/'))
    await page.waitForTimeout(1500)
    await shot('refused')
    assert.match(site().url(), /^https:\/\/music\.163\.com\//)
    await page.evaluate(() => Native.shut())
    await page.waitForTimeout(500)
  }
  const chart = async () => {
    await tap(page.locator('.cloud nav .plank', { hasText: /热歌榜|排行榜/ }))
    await page.locator('.songrow').nth(3).waitFor({ timeout: 30000 })
  }
  async function signIn(name) {
    await library(page).home()
    await page
      .getByRole('button', { name: /官网登录/ })
      .first()
      .tap()
    await page.waitForFunction(() => told.open)
    const [url, hosts] = await page.evaluate(() => told.open)
    const [own, ...through] = hosts.split(' ')
    assert.ok(new URL(url).hostname.endsWith(own), url)
    // a cookie of qq.com would pass for an account of QQ Music
    assert.ok(!through.includes('qq.com'))
    console.log(name, 'signs in at', url, 'through', through.join(', ') || '-')
    if (name === 'cloud') assert.ok(through.includes('weibo.com'))
    // the older address leaves some phones without a code and without a password
    if (name === 'qq') assert.match(url, /\/ryqq_v2\//)
    if (name === 'kugou') return page.evaluate(() => shell.closed())
    // the page over the player closes by itself, and the player knows who it is
    await page.evaluate(
      (id) => {
        if (id) told.member = `wxopenid=openid; wxuin=${id}; qm_keyst=made-up`
        else told.netease = 'MUSIC_U=made-up'
      },
      name === 'qq' && MEMBER,
    )
    await page.waitForSelector('.rail button.active:not([aria-label])')
    if (name === 'qq') {
      const user = await page.evaluate(() => window.media.qq('account'))
      assert.equal(user.id, MEMBER)
      assert.ok(wanted.length >= 2)
      assert.deepEqual([...new Set(wanted)], [MEMBER])
    }
    await tap(page.locator('.rail button').nth(1))
    await page
      .getByText(name === 'qq' ? 'QQ 音乐 · ' + MEMBER.slice(-4) : 'Tester')
      .first()
      .waitFor()
    await page.waitForTimeout(500)
    await fits()
    await shot(name + '-signed-in')
    await library(page).account('退出登录')
    await page
      .getByRole('button', { name: /官网登录/ })
      .first()
      .waitFor()
    assert.equal(
      await page.evaluate(() => told.forget),
      name === 'qq' ? 'qq.com' : '163.com',
    )
  }
  /** From one song to the next the phone is never told that it is paused: it would let
      go of what keeps it awake, and with the screen off the next song never came
      (#14). The platform takes its time here. */
  async function awake() {
    await page.evaluate((song) => {
      const { title, artist, duration } = song
      localStorage.setItem(
        'cloud-recent',
        JSON.stringify([{ title, artist, duration, position: 0, song }]),
      )
    }, SONG)
    await page.route(ORIGIN + '/net/**', async (route) => {
      await new Promise((done) => setTimeout(done, 1500))
      return answer(route)
    })
    await page.reload()
    await page.waitForSelector('h1', { state: 'attached' })
    await page.waitForTimeout(1500)
    await press('播放')
    await moving()
    // the queue has only this one, so it comes again, and is asked for anew
    await page.evaluate(() => {
      const audio = document.querySelector('audio')
      told.all = []
      told.was = audio.currentSrc
      audio.addEventListener('ended', () => (told.ended = true))
      audio.addEventListener('emptied', () => (told.emptied = true))
      // on to its end: what is served here cannot be wound
      audio.playbackRate = 16
    })
    await page.waitForFunction(() => told.ended && told.emptied)
    await moving()
    await page.waitForTimeout(300)
    const { all, now } = await page.evaluate(() => told)
    assert.ok(!all.includes(false), 'It said that it was paused: ' + all)
    assert.equal(now.playing, true)
    // but a pause is one
    await press('暂停')
    await page.waitForFunction(() => told.now.playing === false)
  }
  /** The lyrics over other apps, and what the notification is told besides. The page
      only hands it over; what is made of it is seen in the app itself. */
  async function over() {
    const { title: name, artist, duration } = SONG
    await page.evaluate(
      (kept) => localStorage.setItem('cloud-recent', JSON.stringify([kept])),
      { title: name, artist, duration, position: 0, song: SONG },
    )
    await page.reload()
    await page.waitForSelector('h1', { state: 'attached' })
    await page.waitForTimeout(1500)
    const it = (what) => page.evaluate(what)
    const until = (what) => page.waitForFunction(what)
    const key = {
      tap: async () => tap((await more('桌面歌词')).locator('.plank')),
    }
    const pressed = async () => {
      const row = (await more('桌面歌词')).locator('.plank')
      const is = await row.getAttribute('aria-pressed')
      await page.evaluate(() => shell.back())
      await page.waitForSelector('.more-sheet', { state: 'detached' })
      return is
    }
    const command = (word, value) =>
      page.evaluate(
        ([word, value]) => shell.command(word, value),
        [word, value],
      )
    await press('播放')
    await moving()
    // nobody wants the words yet, so they were not asked for
    await until(() => told.now.moving && told.now.duration > 20)
    assert.deepEqual(await it(() => told.words.lines), [])
    assert.equal(await it(() => told.look.on), false)

    // the system has to allow it first
    await tap(key)
    assert.match(await it(() => told.asked), /MARATONE/)
    assert.equal(await pressed(), 'false')
    await it(() => shell.floating(false))
    assert.match(await it(() => told.said), /没有得到允许/)
    assert.equal(await it(() => told.look.on), false)
    await tap(key)
    await it(() => {
      localStorage.setItem('test-may', 'on')
      shell.floating(true)
    })
    await until(() => told.look.on)
    assert.equal(await pressed(), 'true')
    assert.match(await it(() => told.said), /离开播放器/)
    await until(() => told.words.lines.length === 3)
    assert.deepEqual(await it(() => told.words.lines[1]), {
      at: 3,
      text: LINES[1][0],
      sub: LINES[1][1],
    })
    assert.equal(await it(() => told.words.seed === told.now.seed), true)
    await fits()
    await shot('over')

    // the keys on the words and in the notification
    const was = await it(() => told.look.size)
    await command('larger')
    await until(() => told.look.size > 1)
    await command('smaller')
    assert.equal(await it(() => told.look.size), was)
    await command('lock')
    await until(() => told.look.lock)
    // the first press lets them loose, the second one takes them away
    await command('words')
    await until(() => !told.look.lock)
    assert.equal(await it(() => told.look.on), true)
    await command('words')
    await until(() => !told.look.on)
    await until(() => !told.words.lines.length)
    await command('words')
    await until(() => told.look.on && told.words.lines.length === 3)
    await command('close')
    await until(() => !told.look.on)
    // no account is signed in: the heart is one of this phone
    assert.equal(await it(() => told.now.liked), false)
    await command('like')
    await until(() => told.now.liked)
    await page.getByRole('button', { name: /^取消喜欢 · 本机/ }).waitFor()
    await command('like')
    await until(() => !told.now.liked)

    // the notification alone wants them as well
    await press('设置')
    await page.getByRole('switch', { name: '通知栏显示歌词' }).click()
    await until(() => told.look.note && told.words.lines.length === 3)
    await page.waitForTimeout(800)
    await fits()
    await page
      .getByText('锁定桌面歌词', { exact: true })
      .scrollIntoViewIfNeeded()
    await shot('over-settings')
    await it(() => shell.back())
    await page.waitForSelector('dialog.settings', { state: 'detached' })
    await press('暂停')
    await until(() => !told.now.moving && !told.now.playing)

    // left open, they are there again at the next start; not without the permission
    await tap(key)
    await until(() => told.look.on)
    await page.reload()
    await until(() => window.told?.look?.on)
    await it(() => localStorage.removeItem('test-may'))
    await page.reload()
    await until(() => window.told?.look)
    await page.waitForTimeout(1000)
    assert.equal(await it(() => told.look.on), false)

    // a song that can be wound: the phone is told where it is, and not all the time
    await it(() => {
      localStorage.removeItem('cloud-recent')
      localStorage.removeItem('note-words')
    })
    await page.reload()
    await page.waitForSelector('h1', { state: 'attached' })
    await page.waitForTimeout(1500)
    await press('播放')
    await moving()
    await until(() => told.now.moving)
    assert.equal(
      await it(() => 'liked' in told.now),
      !!(await it(() => document.querySelector('.meta .like, .meta .keep'))),
    )
    await it(() => (told.all = []))
    await page.waitForTimeout(2500)
    assert.deepEqual(await it(() => told.all), [])
    await command('seek', 20)
    await until(() => told.now.position >= 20 && told.now.position < 21)
    await until(() => document.querySelector('audio').currentTime >= 20)
  }
  /** The same in the app: over the home screen, and in what the system shows. */
  async function overApps() {
    await shell(`appops set ${APP} SYSTEM_ALERT_WINDOW allow`)
    await page.evaluate(() => {
      localStorage.setItem('note-words', 'on')
      localStorage.setItem('phone-words', 'on')
    })
    await page.reload()
    await page.waitForSelector('h1', { state: 'attached' })
    await page.waitForTimeout(3000)
    await press('播放')
    await moving()
    // the built-in songs have no words, so they are given some
    const give = (lines) =>
      page.evaluate((lines) => {
        const seed = told.seed
        Native.words(JSON.stringify({ seed, lines }))
      }, lines)
    await page.evaluate(() => {
      const { now } = window.media
      window.told = {}
      window.media.now = (song) => {
        told.seed = song.seed
        now(song)
      }
      const a = document.querySelector('audio')
      a.currentTime = 1
    })
    await page.waitForFunction(() => told.seed)
    await give([
      { at: 0, text: '信号穿过午夜的城市', sub: 'A signal through the city' },
      { at: 30, text: LINES[2][0], sub: LINES[2][1] },
    ])
    const frame = async () => {
      const all = await shell('dumpsys window windows')
      const own = all.split(/Window #\d+/).find((w) => /MARATONE words/.test(w))
      if (!own) return
      const [, x, y, right, bottom] =
        /[ (]m?[fF]rame=\[(-?\d+),(-?\d+)\]\[(-?\d+),(-?\d+)\]/
          .exec(own)
          .map(Number)
      return { x, y, right, bottom, loose: !/NOT_TOUCHABLE/.test(own) }
    }
    const waitFrame = async (wanted, message) => {
      const end = Date.now() + 10000
      let seen
      do {
        seen = await frame()
        if (seen && wanted(seen)) return seen
        await new Promise((done) => setTimeout(done, 150))
      } while (Date.now() < end)
      assert.fail(message + ': ' + JSON.stringify(seen))
    }
    const centre = ({ x, y, right, bottom }) =>
      [Math.round((x + right) / 2), Math.round((y + bottom) / 2)]
    assert.equal(await frame(), undefined, 'over the player itself')
    await shell('input keyevent KEYCODE_HOME')
    const short = await waitFrame(
      (f) => f.loose && f.bottom > f.y,
      'no words over the home screen',
    )
    await shot('over-short')
    // A pull moves them to the finger's endpoint; a touch brings out their keys.
    const [x, y] = centre(short)
    await shell(`input swipe ${x} ${y} ${x} ${y + 300} 600`)
    const down = await waitFrame(
      (f) => Math.abs(f.y - short.y - 300) < 60,
      'expected a 300px pull from ' + JSON.stringify(short),
    )
    console.log('words pull:', short, down)
    await shell('input tap ' + centre(down).join(' '))
    await waitFrame(
      (f) => f.bottom - f.y > down.bottom - down.y + 60,
      'no keys',
    )
    await shot('over-keys')
    // to the next line, which is long
    await page.evaluate(() => shell.command('seek', 29))
    await page.waitForTimeout(2500)
    await shot('over-long')
    await shell('cmd statusbar expand-notifications')
    await page.waitForTimeout(2500)
    await shot('notification')
    await shell('cmd statusbar collapse')
    const session = await shell('dumpsys media_session')
    assert.match(session, new RegExp(LINES[2][0].slice(0, 30)))
    assert.match(session, /桌面歌词/)
    // locked, every touch goes through to what is under them, and it is said for a
    // moment how to undo it
    const dp = +/\d+/.exec(await shell('wm density'))[0] / 160
    // or the song ends just now, and the next one takes the keys to another place
    await page.evaluate(() => shell.command('seek', 1))
    // the keys have gone by themselves
    await page.waitForTimeout(5000)
    const shut = await waitFrame(
      (f) => f.bottom - f.y <= down.bottom - down.y + 60,
      'keys did not close',
    )
    await shell('input tap ' + centre(shut).join(' '))
    const { x: left, bottom } = await waitFrame(
      (f) => f.bottom - f.y > shut.bottom - shut.y + 60,
      'no keys to lock',
    )
    await shell(
      `input tap ${Math.round(left + 265 * dp)} ${Math.round(bottom - 22 * dp)}`,
    )
    await page.waitForTimeout(1200)
    assert.equal((await frame()).loose, false)
    await shot('over-hint')
    await page.waitForTimeout(5000)
    await shot('over-locked')
    await page.evaluate(() => shell.command('words'))
    await page.waitForTimeout(1000)
    assert.equal((await frame()).loose, true)
    await shell(`am start -W -n ${APP}/.MainActivity`)
    await page.waitForTimeout(2000)
    assert.equal(await frame(), undefined, 'over the player itself')
    await page.evaluate(() => shell.command('close'))
    await press('暂停')
  }
  // A long queue's counter and arrow must stay inside their own key (#31).
  async function queueKeys() {
    const key = page.locator('.stage > .tally > .tally-queue')
    for (const [width, height, total, at, size = 100] of [
      [363, 735, 200, 134],
      [363, 735, 3000, 1500],
      [320, 640, 3000, 1500],
      [600, 900, 200, 134],
      [363, 735, 3000, 1500, 130],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate(
        ([total, at, sample, size]) => {
          const songs = Array.from({ length: total }, (_, i) => ({
            ...sample,
            id: i + 1,
          }))
          const song = songs[at - 1]
          localStorage.setItem('cloud-queue', JSON.stringify(songs))
          localStorage.setItem(
            'cloud-recent',
            JSON.stringify([{ ...song, song, position: 0 }]),
          )
          localStorage.removeItem('sheet')
          localStorage.setItem('source', 'cloud')
          if (size === 100) localStorage.removeItem('sizes')
          else localStorage.setItem('sizes', JSON.stringify({ tally: size }))
        },
        [total, at, SONG, size],
      )
      await page.reload()
      await page.waitForFunction(
        (count) =>
          document.querySelector('.stage > .tally > .tally-queue b')
            ?.textContent === count,
        at + '/' + total,
      )
      await page.evaluate(() => document.fonts.ready)
      for (const open of [false, true]) {
        await page.waitForTimeout(600)
        const outside = await key.evaluate((e) => {
          const box = e.getBoundingClientRect()
          return [...e.children]
            .filter((child) => child.getClientRects().length)
            .filter((child) => {
              const b = child.getBoundingClientRect()
              return b.left < box.left - 1 || b.right > box.right + 1
            })
            .map((child) => child.tagName)
        })
        assert.deepEqual(
          outside,
          [],
          `${width}px, ${at}/${total} at ${size}%${open ? ', open' : ', closed'}`,
        )
        if (width === 600)
          assert.equal(await key.locator('svg').isVisible(), true)
        assert.equal(await key.getAttribute('aria-expanded'), String(open))
        await tap(key)
      }
    }
  }

  /** On the wall the words keep clear of the keys, however long they are and
      however large somebody has set both. */
  async function words() {
    await page.evaluate((song) => {
      const { title, artist, duration } = song
      localStorage.setItem(
        'cloud-recent',
        JSON.stringify([{ title, artist, duration, position: 0, song }]),
      )
    }, SONG)
    const boxes = () =>
      page.evaluate(() => {
        const box = (at) => {
          const { x, y, right, bottom } = document
            .querySelector(at)
            .getBoundingClientRect()
          return { at, x, y, right, bottom }
        }
        return [
          '.arc-top',
          '.arc-line',
          '.arc-link',
          '.arc-state',
          '.arc-title',
          '.arc-sub',
          '.arc-pads',
        ].map(box)
      })
    for (const [width, height, size] of [
      [424, 924, 100],
      [360, 640, 100],
      [412, 840, 100],
      [800, 1280, 100],
      // a tablet may be held either way
      [1280, 800, 100],
      [424, 924, 150],
      [360, 640, 150],
      [424, 924, 180],
      [360, 640, 180],
    ]) {
      await page.setViewportSize({ width, height })
      await page.evaluate((size) => {
        const own = { 'arc-text': size, 'arc-keys': size }
        localStorage.setItem('sizes', JSON.stringify(size === 100 ? {} : own))
      }, size)
      await page.reload()
      await page.waitForSelector('h1', { state: 'attached' })
      await page.waitForTimeout(1500)
      await press('播放')
      await moving()
      await press('沉浸模式')
      await page.waitForSelector('.arc[data-phase="on"]')
      const still = new Set()
      for (let i = 0; i < LINES.length; i++) {
        await page.evaluate(
          (to) => {
            document.querySelector('audio').currentTime = to
          },
          i * 3 + 0.5,
        )
        await page.waitForFunction(
          (text) =>
            document.querySelector('.arc-line')?.innerText.startsWith(text),
          LINES[i][0],
        )
        await page.waitForTimeout(500)
        const name = `words-${width}x${height}-${size}-${i}`
        await shot(name)
        const all = await boxes()
        for (const a of all) {
          assert.ok(
            a.x >= 0 && a.y >= 0 && a.right <= width && a.bottom <= height,
            `${name}: ${a.at} leaves the screen ${JSON.stringify(a)}`,
          )
          for (const b of all)
            assert.ok(
              a === b || a.y >= b.bottom || b.y >= a.bottom,
              `${name}: ${a.at} lies on ${b.at} ${JSON.stringify([a, b])}`,
            )
        }
        still.add(Math.round(all[2].y))
        // set as large as it goes, the longest one may lose its end
        if (size < 150 || (size < 180 && height > 900))
          assert.ok(
            await page.locator('.arc-line').evaluate((e) => {
              // the dark behind the last line may stand out a little
              const more = parseFloat(getComputedStyle(e).fontSize) * 0.2
              return e.scrollHeight <= e.clientHeight + 1 + more
            }),
            name + ' is cut off',
          )
      }
      // the progress line can be dragged: it does not jump from line to line
      assert.equal(still.size, 1)
    }
    // what goes wrong names the file and the line here too, though the whole
    // program is one page
    await page.setViewportSize({ width: 412, height: 840 })
    await page.evaluate(() => localStorage.removeItem('sizes'))
    await page.reload()
    await page.waitForTimeout(1500)
    refusing = true
    await press('播放')
    const said = page.locator('output .said')
    await said.getByText(/^TEMPO-403 · desktop\/netease\.cjs:\d+$/).waitFor()
    const row = (await said.textContent()).split(':')[1]
    const program = fs.readFileSync('desktop/netease.cjs', 'utf8').split('\n')
    assert.match(program[row - 1], /throw Error\('HTTP '/)
    await fits()
    await shot('code')
    await tap(said)
    await page.locator('.fault-code').getByText('TEMPO-403').waitFor()
    await page.waitForTimeout(700)
    await shot('code-report')
    refusing = false
  }
  try {
    if (device) {
      // what the part before this one has left, if it broke off
      await shell('svc wifi enable')
      await shell(`am start -W -n ${APP}/.MainActivity`)
    }
    // the library may still be open
    await page.waitForSelector('h1, .cloud', { state: 'attached' })
    if (await page.locator('.cloud').count()) await library(page).leave()
    await page.waitForSelector('h1', { state: 'attached' })
    const own = {
      player,
      folder,
      words,
      queue: queueKeys,
      wall,
      awake,
      over: device ? overApps : over,
      old,
      'qq-local': qqLocal,
    }[part]
    await (own ? own() : platform(part))
    assert.deepEqual(errors, [])
    console.log('PASS:', part, device ? 'in the app' : 'at a phone’s size')
  } catch (error) {
    await shot('failed-' + part).catch(() => {})
    throw error
  } finally {
    await close()
  }
}
async function all() {
  fs.mkdirSync(shots, { recursive: true })
  // the made-up song is only on the stand-in's server
  const every = [
    'player',
    'folder',
    'over',
    ...(device ? [] : ['words', 'queue', 'wall', 'awake', 'old']),
    ...['cloud', 'qq', 'kugou'],
    ...(device ? [] : ['qq-local']),
  ]
  const named = every.filter((part) => process.argv.includes(part))
  const parts = named.length ? named : every
  // one platform that turns this computer away says nothing about the others
  const failed = []
  const run = (part) =>
    test(part).catch((error) => {
      console.error('FAILED:', part, error)
      failed.push(part)
    })
  if (device) for (const part of parts) await run(part)
  else await Promise.all(parts.map(run))
  assert.deepEqual(failed, [])
}
all()
  .catch((error) => {
    console.error(error)
    process.exitCode = 1
  })
  // the sign-in page that was open on the phone would keep it waiting
  .finally(() => device && process.exit())
