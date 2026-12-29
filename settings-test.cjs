// The settings do what they say, and a new version comes in whole. GitHub is a
// stand-in here; the exe that is replaced is a small file of the test's own.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const { spawn } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const chinese = require('./test-chinese.cjs')
const { version } = require('./package.json')

const windows = process.platform === 'win32'
const box = fs.mkdtempSync(path.resolve('test-output/settings-'))
const exe = path.join(box, 'MARATONE.exe')
const program = Buffer.alloc(900000, 'a new version ')
// it is started at the end: a real program, that ends at once
if (windows) fs.readFileSync('native/out/Swap.exe').copy(program)
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
/** The helper is done with the two files. */
async function swapped() {
  for (let i = 0; i < 60; i++) {
    if (files().length === 1 && fs.readFileSync(exe).equals(program)) return
    await wait(250)
  }
  assert.fail('not in place: ' + files())
}
const files = () => fs.readdirSync(box).filter((f) => f.startsWith('MARATONE'))

async function launch(profile) {
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + path.join(box, profile)],
    env: { ...process.env, PORTABLE_EXECUTABLE_FILE: exe },
  })
  const page = await app.firstWindow()
  page.setDefaultTimeout(process.env.CI ? 40000 : 9000)
  await chinese(page)
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  const open = async (part) => {
    // a slow computer may not listen yet when the page is already there
    const settings = page.locator('dialog.settings')
    while (!(await settings.count())) {
      await page.keyboard.press(',')
      await settings.waitFor({ timeout: 3000 }).catch(() => {})
    }
    const at = () =>
      settings.evaluate((el) =>
        Math.round(
          el.querySelector('section:last-of-type').getBoundingClientRect().top,
        ),
      )
    const from = await at()
    await page.locator('.setup nav').getByRole('button', { name: part }).click()
    // The page is on its way there, or will be in a moment, and a click would come to
    // where it was. It may be there already, and then it does not move at all.
    for (let i = 0; i < 12 && (await at()) === from; i++)
      await page.waitForTimeout(30)
    await settings.evaluate(async (el) => {
      const at = () => {
        const { top } = el
          .querySelector('section:last-of-type')
          .getBoundingClientRect()
        return Math.round(top)
      }
      for (let was, same = 0; same < 8;) {
        const now = at()
        same = now === was ? same + 1 : 0
        was = now
        await new Promise((done) => setTimeout(done, 25))
      }
    })
  }
  const close = async () => {
    await page.keyboard.press('Escape')
    await page.waitForSelector('dialog[open]', { state: 'detached' })
  }
  /** The settings glide to where they are wanted, and a press that comes too early
      hits what is there just then. */
  const flip = async (name) => {
    const it = page.getByRole('switch', { name, exact: true })
    await it.evaluate(async (el) => {
      el.scrollIntoView({ block: 'center', behavior: 'instant' })
      for (let was, same = 0; same < 8;) {
        const { top } = el.getBoundingClientRect()
        same = top === was ? same + 1 : 0
        was = top
        await new Promise((done) => setTimeout(done, 25))
      }
    })
    await it.click()
  }
  const press = (name) =>
    page.getByRole('button', { name, exact: true }).click()
  const says = (words) =>
    page.locator('.version [role=status]').getByText(words).waitFor()
  return { app, page, errors, open, close, flip, press, says }
}

/** `mode`: what goes wrong at GitHub. */
const github = (app, version) =>
  app.evaluate(
    ({ session }, { version, sum, body }) => {
      const store = session.fromPartition('update')
      const data = Buffer.from(body, 'base64')
      store.asked = []
      store.mode = ''
      store.fetch = async (url, { headers }) => {
        store.asked.push([url.split('/').at(-1), headers?.Range])
        if (store.mode === 'down') throw TypeError('Failed to fetch')
        if (url.includes('api.github.com'))
          return store.mode === 'counted'
            ? new Response('', { status: 403 })
            : Response.json({
                tag_name: 'v' + version,
                body: '## New\n\n- **One** [thing](https://example.com)',
              })
        if (url.endsWith('releases.atom'))
          return new Response(
            '<link href="https://github.com/yasneg616/maratone/releases/tag/v' +
              version +
              '"/>',
          )
        if (!url.includes('/download/v' + version + '/'))
          return new Response('', { status: 404 })
        if (url.endsWith('.txt'))
          return new Response(
            (store.mode === 'wrong' ? '0'.repeat(64) : sum) +
              ' *MARATONE.exe\n',
          )
        const from = Number(/bytes=(\d+)-/.exec(headers?.Range || '')?.[1]) || 0
        const rest = data.subarray(from)
        const cut = store.mode === 'cut' ? 300000 : rest.length
        return new Response(
          new ReadableStream({
            // in two goes: an error throws away what was not fetched yet
            pull(c) {
              if (!this.sent) {
                this.sent = true
                c.enqueue(new Uint8Array(rest.subarray(0, cut)))
              } else if (cut < rest.length) c.error(Error('gone'))
              else c.close()
            },
          }),
          {
            status: from ? 206 : 200,
            headers: { 'content-length': String(rest.length) },
          },
        )
      }
    },
    {
      version,
      body: program.toString('base64'),
      sum: createHash('sha256').update(program).digest('hex'),
    },
  )
const mode = (app, value) =>
  app.evaluate(({ session }, value) => {
    const store = session.fromPartition('update')
    store.mode = value
    return store.asked.splice(0)
  }, value)

/** Locks the exe as the portable one does its own: it can be read, and neither
    written nor renamed. */
async function held() {
  const lock = spawn('powershell.exe', [
    '-NoProfile',
    '-Command',
    `$f = [IO.File]::Open('${exe}', 'Open', 'Read', 'Read'); 'held'; [Console]::In.ReadLine(); $f.Close()`,
  ])
  await new Promise((done) => lock.stdout.once('data', done))
  return lock
}

async function updates() {
  fs.writeFileSync(exe, 'the old version')
  const { newer, sumOf } = require('./desktop/update.cjs')
  assert.ok(newer('v0.10.0', '0.9.9') && newer('1.0.0', '0.99.99'))
  assert.ok(!newer('0.3.0', 'v0.3.0') && !newer('0.2.9', '0.3.0'))
  assert.ok(!newer('nonsense', '0.3.0') && !newer(undefined, '0.3.0'))
  const other = 'a'.repeat(64) + ' *MARATONE.exe.txt'
  assert.equal(sumOf(other, 'MARATONE.exe'), undefined)

  const one = await launch('updates')
  let hold, closed
  try {
    const { app, page, open, press, says, close } = one
    // The player asks by itself 9 s after it starts (src/update.tsx). On a slow
    // computer that falls in the middle of what follows, and its answer takes the
    // place of the key this test presses: it has asked today already.
    await page.evaluate(() =>
      localStorage.setItem('update-asked', String(Date.now())),
    )
    const version = require('./package.json').version
    await github(app, version)
    await open('关于与更新')
    await page.getByText('MARATONE v' + version, { exact: true }).waitFor()
    await press('检查更新')
    await says('已经是最新版本')
    assert.equal(await page.locator('.tune[data-new]').count(), 0)

    await github(app, '99.0.0')
    await mode(app, 'down')
    await press('检查更新')
    await says('连不上 GitHub')
    // asked too often from this address: the feed knows as well
    await mode(app, 'counted')
    await press('重试')
    await says('新版本 v99.0.0')
    assert.equal(await page.locator('.tune[data-new]').count(), 1)
    if (!windows) {
      // nothing can put itself in place there: only the way to the page
      await page.getByRole('button', { name: '下载页', exact: true }).waitFor()
      assert.equal(
        await page.getByRole('button', { name: '更新', exact: true }).count(),
        0,
      )
      return
    }
    await mode(app, 'wrong')
    await press('更新')
    await says('下载的文件不完整')
    assert.deepEqual(files(), ['MARATONE.exe'])
    // the line breaks: what was loaded stays, and is gone on with
    await mode(app, 'cut')
    await press('重试')
    await says('连不上 GitHub')
    const part = exe + '.99.0.0.part'
    assert.equal(fs.statSync(part).size, 300000)
    await mode(app, '')
    await press('重试')
    await says('已下载并核对')
    const asked = await mode(app, '')
    assert.deepEqual(asked.at(-1), ['MARATONE.exe', 'bytes=300000-'])
    assert.deepEqual(fs.readFileSync(part), program)
    // until the end the old one is what is there
    assert.equal(fs.readFileSync(exe, 'utf8'), 'the old version')
    await page.screenshot({ path: 'test-output/update.png', scale: 'css' })
    await close()
  } catch (error) {
    await failed(one.app, 'updates', error)
  } finally {
    if (windows) hold = await held().catch(() => {})
    // the helper holds on to the pipes to this test, so `close` ends after it
    const ended = new Promise((done) => one.app.process().once('exit', done))
    closed = one.app.close()
    await ended
  }
  if (!windows) return
  // quit without the restart. The portable exe keeps its file locked until all
  // that it unpacked has ended, and is only replaced after that.
  await wait(1500)
  assert.equal(fs.readFileSync(exe, 'utf8'), 'the old version')
  hold.stdin.end('\n')
  await swapped()
  await closed

  // a folder that nothing can be written to
  const two = await launch('updates')
  try {
    fs.mkdirSync(exe + '.99.0.0.part')
    await github(two.app, '99.0.0')
    await two.open('关于与更新')
    await two.press('检查更新')
    await two.press('更新')
    await two.says('没有权限修改')
    fs.rmdirSync(exe + '.99.0.0.part')
    await two.press('重试')
    await two.says('已下载并核对')
    // the restart: this one ends, and the other takes its place
    fs.writeFileSync(exe, 'the old version')
    const gone = new Promise((r) => two.app.once('close', r))
    await two.press('重启并更新').catch(() => {})
    await gone
    await swapped()
  } catch (error) {
    await failed(two.app, 'updates-two', error)
  } finally {
    await two.app.close().catch(() => {})
  }
}

/** Minimise and maximise answer the pointer. Windows is told that it is there,
    the real one stays where it is. */
async function caption({ app, page }) {
  const block = () =>
    page.evaluate(() => {
      const after = getComputedStyle(document.documentElement, '::after')
      return after.content !== 'none' && after.backgroundPosition
    })
  await page.evaluate(() => {
    window.over = []
    new MutationObserver((all) => {
      for (const { oldValue } of all) window.over.push(oldValue)
    }).observe(document.documentElement, {
      attributeFilter: ['data-caption'],
      attributeOldValue: true,
    })
  })
  const handle = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0]
      .getNativeWindowHandle()
      .readBigUInt64LE()
      .toString(),
  )
  // 8 and 9 are the two keys, 20 the one that closes, 0x2a2 the pointer gone
  const script = `Add-Type -Name User -Namespace Win -MemberDefinition '[DllImport("user32.dll")] public static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, IntPtr l);'
    foreach ($key in 8, 9, 20) { [void][Win.User]::SendMessage([IntPtr]${handle}, 0xa0, [IntPtr]$key, [IntPtr]0) }
    [void][Win.User]::SendMessage([IntPtr]${handle}, 0x2a2, [IntPtr]0, [IntPtr]0)`
  const done = spawn('powershell.exe', ['-NoProfile', '-Command', script])
  assert.equal(await new Promise((end) => done.on('close', end)), 0)
  await page.waitForFunction(
    () =>
      window.over.includes('min') &&
      window.over.includes('max') &&
      document.documentElement.dataset.caption === '',
  )
  assert.equal(await block(), false)
  const seen = []
  for (const key of ['min', 'max']) {
    await app.evaluate(
      ({ BrowserWindow }, key) =>
        BrowserWindow.getAllWindows()[0].webContents.send('caption', key),
      key,
    )
    await page.waitForSelector(`html[data-caption=${key}]`)
    seen.push(await block())
  }
  assert.ok(seen[0] && seen[1] && seen[0] !== seen[1], seen.join(' | '))
  await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.send('caption', ''),
  )
}

async function settings() {
  const one = await launch('settings')
  const { app, page, errors, open, close, flip, press } = one
  try {
    // what goes to the loudspeaker, wherever it comes from
    await page.addInitScript(() => {
      const connect = AudioNode.prototype.connect
      AudioNode.prototype.connect = function (to, ...rest) {
        if (
          to instanceof AudioDestinationNode &&
          this instanceof BiquadFilterNode
        ) {
          window.out = this.context.createAnalyser()
          connect.call(this, window.out)
        }
        return connect.call(this, to, ...rest)
      }
    })
    await page.reload()
    const audio = (f, value) => page.locator('audio').evaluate(f, value)
    await page.locator('.deck .play').click()
    await page.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.3,
    )

    if (windows) await caption(one)

    // no filter until one is asked for
    assert.equal(await page.evaluate(() => !!window.out), false)
    await open('声音')
    await page.waitForTimeout(400)
    const id = await page
      .locator('select[aria-label=输出设备] option')
      .evaluateAll((all) => all[1]?.value)
    if (id) {
      await page.selectOption('select[aria-label=输出设备]', id)
      await page.waitForFunction(
        (id) => document.querySelector('audio').sinkId === id,
        id,
      )
    }
    await page.selectOption('select[aria-label=均衡器]', 'bass')
    await page.waitForFunction(() => {
      const d = new Float32Array(2048)
      window.out?.getFloatTimeDomainData(d)
      return d.some((v) => Math.abs(v) > 0.01)
    })
    assert.equal(
      await page.getByLabel('31 Hz').getAttribute('aria-valuetext'),
      '8 dB',
    )
    // one column moved: the rest of the shape comes along
    await page.getByLabel('16K Hz').fill('-6')
    assert.equal(
      await page.locator('select[aria-label=均衡器]').inputValue(),
      'own',
    )
    assert.equal(
      await page.evaluate(() => localStorage.getItem('eq-own')),
      '8,6,6,4,2,0,0,0,0,-6',
    )
    await page.screenshot({ path: 'test-output/equaliser.png', scale: 'css' })
    // the ring still hears the song, and the scratching with it
    assert.equal(
      await audio((a) => a.captureStream().getAudioTracks().length),
      1,
    )
    if (id) {
      // through the filters it is their way out that counts
      await page.waitForFunction((id) => window.out.context.sinkId === id, id)
      await page.selectOption('select[aria-label=输出设备]', '')
      await page.waitForFunction(() => window.out.context.sinkId === '')
      console.log('Another loudspeaker was chosen, with and without filters')
    }
    assert.equal(await audio((a) => a.paused), false)

    // the system's part of it
    await open('系统')
    const keys = () =>
      app.evaluate(({ globalShortcut }) =>
        globalShortcut.isRegistered('CommandOrControl+Alt+P'),
      )
    assert.equal(await keys(), false)
    await flip('全局快捷键')
    if (windows) {
      // another program may have them already
      for (let i = 0; i < 20 && !(await keys()); i++)
        await page.waitForTimeout(100)
      console.log('Global keys:', await keys())
      await flip('窗口置顶')
      const top = () =>
        app.evaluate(({ BrowserWindow }) =>
          BrowserWindow.getAllWindows()[0].isAlwaysOnTop(),
        )
      // the other parts open their windows at the same time (see system.cjs)
      for (let i = 0; i < 20 && !(await top()); i++)
        await page.waitForTimeout(100)
      assert.equal(await top(), true)
    }
    await flip('全局快捷键')
    // a busy computer takes its time for them, going as well as coming
    for (let i = 0; i < 40 && (await keys()); i++)
      await page.waitForTimeout(100)
    assert.equal(await keys(), false)
    await open('隐私与存储')
    await page.getByText(/^\d+ MB$/).waitFor()

    // volume and repeat are there again, and the song goes on
    await open('歌词')
    await flip('启动时打开桌面歌词')
    await page
      .getByRole('slider', { name: '桌面歌词', exact: true })
      .fill('135')
    assert.equal(app.windows().length, 1)
    await open('播放')
    await flip('启动后接着播放')
    await close()
    await page.getByLabel('音量', { exact: true }).fill('0.3')
    await press('列表循环')
    await page.waitForFunction(
      () => document.querySelector('audio').currentTime > 2,
    )
    await page.reload()
    await page.waitForFunction(() => {
      const a = document.querySelector('audio')
      return a && !a.paused && a.currentTime > 1.5 && a.volume === 0.3 && a.loop
    })
    // the lyrics on the desktop came by themselves, in their size, and are
    // locked from here
    for (let i = 0; app.windows().length < 2 && i < 50; i++)
      await page.waitForTimeout(100)
    const desk = app.windows().find((w) => w !== page)
    await desk.waitForFunction(
      () =>
        parseFloat(
          document
            .querySelector('[style*="--size"]')
            ?.style.getPropertyValue('--size'),
        ) > 36,
    )
    // the other window hears of it a moment later
    const locked = (on) =>
      desk.waitForFunction(
        (on) =>
          localStorage.getItem('desk-lock') === (on ? 'on' : 'off') &&
          document.querySelector('.desk').classList.contains('locked') === on,
        on,
      )
    await open('歌词')
    await flip('锁定桌面歌词')
    await locked(true)
    await desk.screenshot({ path: 'test-output/desk-large.png' })
    await flip('锁定桌面歌词')
    await locked(false)
    await close()
    // Where the mouse is while clicks fall through comes from the player, and not
    // through the system: its messages would throw a window about that is dragged.
    if (windows) {
      const put = (dx, dy) =>
        app.evaluate(
          ({ BrowserWindow, screen }, [dx, dy]) => {
            const pane = BrowserWindow.getAllWindows().find((w) =>
              w.webContents.getURL().endsWith('#lyrics'),
            )
            if (!global.told) {
              global.told = []
              const set = pane.setIgnoreMouseEvents
              pane.setIgnoreMouseEvents = (on, how) => {
                global.told.push([on, !!how?.forward])
                set.call(pane, on, how)
              }
            }
            const { x, y } = pane.getBounds()
            screen.getCursorScreenPoint = () => ({ x: x + dx, y: y + dy })
          },
          [Math.round(dx), Math.round(dy)],
        )
      const zone = await desk.locator('.desk-zone').boundingBox()
      await put(zone.x + 20, zone.y + zone.height / 2)
      await desk.waitForSelector('.desk.hover')
      // now the window has the mouse itself, and says when it goes
      await desk.evaluate(() =>
        document.documentElement.dispatchEvent(new MouseEvent('mouseleave')),
      )
      await put(-50, -50)
      await desk.waitForSelector('.desk:not(.hover)')
      assert.deepEqual(await app.evaluate(() => global.told), [
        [false, false],
        [true, false],
      ])
    }
    // The page moves the lyrics itself. Over a title bar the mouse would be the
    // system's: the page would take it for gone, and show and hide the keys in turn.
    const bar = await desk.locator('.run-bar').last().boundingBox()
    const [x, y] = [bar.x + bar.width / 2, bar.y + bar.height / 2]
    await desk.mouse.move(x, y)
    await desk.waitForSelector('.desk.hover')
    const region = await desk
      .locator('.desk-zone')
      .evaluate((e) => getComputedStyle(e).getPropertyValue('app-region'))
    assert.equal(region, process.platform === 'linux' ? 'drag' : 'none')
    if (process.platform !== 'linux') {
      const mouse = (x, y) =>
        app.evaluate(
          ({ BrowserWindow, screen }, [x, y]) => {
            screen.getCursorScreenPoint = () => ({ x, y })
            if (global.went) return
            global.went = []
            const pane = BrowserWindow.getAllWindows().find((w) =>
              w.webContents.getURL().endsWith('#lyrics'),
            )
            pane.getPosition = () => [100, 200]
            pane.setBounds = ({ x, y }) => global.went.push([x, y])
          },
          [x, y],
        )
      await mouse(500, 500)
      await desk.mouse.down()
      for (const [dx, dy] of [
        [10, 5],
        [900, -400],
      ]) {
        await mouse(500 + dx, 500 + dy)
        await desk.mouse.move(x + dx, y + dy)
        await desk.waitForTimeout(80)
      }
      assert.equal(await desk.locator('.desk.hover').count(), 1)
      await desk.mouse.up()
      await desk.mouse.move(x, y)
      await desk.waitForTimeout(80)
      assert.deepEqual(await app.evaluate(() => global.went), [
        [110, 205],
        [1000, -200],
      ])
    }
    // silence is not kept
    await press('静音切换')
    await page.reload()
    await page.waitForFunction(
      () => document.querySelector('audio')?.volume === 0.3,
    )
    // nothing is written down any more
    await open('隐私与存储')
    await flip('记录最近播放')
    const before = await page.evaluate(() =>
      localStorage.getItem('cloud-recent'),
    )
    await page.waitForTimeout(1500)
    assert.equal(
      await page.evaluate(() => localStorage.getItem('cloud-recent')),
      before,
    )
    // two presses take it all back, and not the language
    await press('恢复')
    await press('再点一次确认')
    await open('播放')
    assert.equal(
      await page
        .getByRole('switch', { name: '启动后接着播放' })
        .getAttribute('aria-checked'),
      'false',
    )
    await open('声音')
    assert.equal(
      await page.locator('select[aria-label=均衡器]').inputValue(),
      'flat',
    )
    await close()
    assert.deepEqual(errors, [])
  } catch (error) {
    await failed(app, 'settings', error)
  } finally {
    await app.close()
  }
}

/** Lyrics of a platform that is only pretended, for how they are shown. */
async function words() {
  const one = await launch('words')
  const { app, page, open, close, flip } = one
  try {
    await app.evaluate(({ session }) => {
      const store = session.fromPartition('persist:netease-web')
      store.levels = []
      store.fetch = async (url, { body }) => {
        const song = {
          id: 1,
          name: 'Song',
          ar: [{ name: 'A' }],
          dt: 60000,
          mv: 5,
        }
        if (url.endsWith('account/get'))
          return Response.json({
            code: 200,
            profile: { userId: 7, nickname: 'A' },
          })
        if (url.endsWith('user/playlist'))
          return Response.json({
            playlist: [
              {
                id: 42,
                name: 'A',
                creator: { userId: 7 },
                specialType: 5,
                trackCount: 1,
              },
            ],
          })
        if (url.endsWith('playlist/detail'))
          return Response.json({
            playlist: { trackIds: [{ id: 1 }], tracks: [song] },
          })
        if (url.endsWith('song/lyric'))
          return Response.json({
            lrc: { lyric: '[00:00.00]zero\n[00:10.00]ten\n[00:20.00]twenty' },
            tlyric: { lyric: '[00:10.00]十' },
          })
        if (url.endsWith('player/url/v1')) {
          store.levels.push(new URLSearchParams(body).get('level'))
          return Response.json({
            data: [
              {
                code: 200,
                id: 1,
                url: 'http://m7.music.126.net/a.wav',
                level: 'standard',
              },
            ],
          })
        }
        if (url.endsWith('play/mv/url')) {
          store.levels.push(new URLSearchParams(body).get('r'))
          return Response.json({ data: { code: 404 } })
        }
        return Response.json({ code: 404 })
      }
    })
    const wav = Buffer.alloc(44 + 8000 * 60, 128)
    wav.write('RIFF', 0)
    wav.writeUInt32LE(wav.length - 8, 4)
    wav.write('WAVEfmt ', 8)
    wav.writeUInt32LE(16, 16)
    wav.writeUInt16LE(1, 20)
    wav.writeUInt16LE(1, 22)
    wav.writeUInt32LE(8000, 24)
    wav.writeUInt32LE(8000, 28)
    wav.writeUInt16LE(1, 32)
    wav.writeUInt16LE(8, 34)
    wav.write('data', 36)
    wav.writeUInt32LE(wav.length - 44, 40)
    await page.route('https://m7.music.126.net/**', (r) => {
      const from = Number(
        r
          .request()
          .headers()
          .range?.match(/bytes=(\d+)/)?.[1] || 0,
      )
      return r.fulfill({
        status: 206,
        body: wav.subarray(from),
        headers: {
          'accept-ranges': 'bytes',
          'content-range': `bytes ${from}-${wav.length - 1}/${wav.length}`,
        },
        contentType: 'audio/wav',
      })
    })
    await page.evaluate(() => localStorage.setItem('sheet', 'lyrics'))
    await page.reload()
    const now = page.locator('.lyrics .active')
    await page.locator('.deck .play').click()
    await page.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.1,
    )
    await page.locator('audio').evaluate((a) => {
      a.pause()
      a.currentTime = 9.75
    })
    await now.getByText('zero').waitFor()
    await open('歌词')
    for (let i = 0; i < 3; i++)
      await page.getByRole('button', { name: '歌词提前' }).click()
    await page.getByText('提前 0.3 s').waitFor()
    assert.equal(await now.textContent(), 'ten十')
    await flip('显示翻译')
    assert.equal(await now.textContent(), 'ten')
    await flip('显示翻译')
    const size = () =>
      now.evaluate((e) => parseFloat(getComputedStyle(e).fontSize))
    const small = await size()
    await page.getByRole('slider', { name: '歌词', exact: true }).fill('180')
    assert.ok((await size()) > small * 1.5)
    // the quality of the settings is the one under the title, at once
    await open('播放')
    await page.selectOption('select[aria-label=网易云音质]', 'lossless')
    await page.waitForTimeout(600)
    await open('沉浸模式')
    await page.selectOption('select[aria-label="MV 最高清晰度"]', '480')
    await close()
    assert.equal(
      await page.locator('select[aria-label=音质]').inputValue(),
      'lossless',
    )
    await page.keyboard.press('f')
    await page.waitForSelector('.arc[open]')
    await page.waitForTimeout(700)
    assert.deepEqual(
      await app.evaluate(
        ({ session }) => session.fromPartition('persist:netease-web').levels,
      ),
      ['standard', 'lossless', '480'],
    )
    // on the wall the translation can be read like the line above it
    const meaning = page.locator('.arc-line small')
    await meaning.waitFor({ state: 'attached' })
    const [ground, share] = await meaning.evaluate((e) => {
      const [own, line] = [e, e.parentElement].map((e) => getComputedStyle(e))
      return [
        own.backgroundColor,
        parseFloat(own.fontSize) / parseFloat(line.fontSize),
      ]
    })
    assert.equal(ground, 'rgba(5, 4, 9, 0.82)')
    assert.ok(share > 0.8, 'translation at ' + share)
  } catch (error) {
    await failed(app, 'words', error)
  } finally {
    await app.close()
  }
}

/** A problem is written down, and GitHub's own form gets it. Nothing is sent here:
    the browser is a stand-in, and so is the clipboard. */
/** What goes wrong has a code and the very line it went wrong in, and a page that
    cannot be drawn any more leaves something to press. */
async function codes() {
  const { app, page, errors } = await launch('codes')
  // "desktop/netease.cjs:21" as it stands in the program
  const written = (place) => {
    const [file, row] = place.split(':')
    return fs.readFileSync(file, 'utf8').split('\n')[row - 1]
  }
  try {
    await app.evaluate(({ session, shell }) => {
      shell.openExternal = async (url) => (global.opened = url)
      session.fromPartition('persist:netease-web').fetch = async () =>
        new Response('', { status: 403 })
    })
    await page.evaluate(() => {
      const song = { id: 7, title: 'T', artist: 'A', artists: [], vip: false }
      const row = { title: 'T', artist: 'A', duration: 20, position: 0, song }
      localStorage.setItem('cloud-recent', JSON.stringify([row]))
    })
    await page.reload()
    const said = page.locator('output .said')
    const play = page.getByRole('button', { name: '播放', exact: true }).first()
    await page.waitForTimeout(1500)
    await play.click()
    await said.getByText(/^TEMPO-403 · desktop\/netease\.cjs:\d+$/).waitFor()
    assert.match(
      written((await said.textContent()).split(' · ')[1]),
      /throw Error\('HTTP '/,
    )
    await page.screenshot({ path: 'test-output/code.png' })
    // the code leads to the page, and there is the whole way it took
    await said.click()
    const sheet = page.locator('dialog.fault')
    await sheet.locator('.fault-code').getByText('TEMPO-403').waitFor()
    const row = (await sheet.locator('pre').textContent())
      .split('\n')
      .find((line) => line.includes('TEMPO'))
    const way = row.split(' @ ')[1].split(' < ')
    assert.equal(way.length, 3, row)
    assert.match(written(way[1]), /await post\(/)
    assert.match(way[2], /^src\/main\.tsx:/)
    assert.match(written(way[2]), /await api\('stream'|fault\('TEMPO'/)
    await sheet.getByRole('textbox').fill('放不出来')
    await sheet.getByRole('button', { name: '发送到 GitHub' }).click()
    await sheet.getByText(/已在浏览器里打开/).waitFor()
    const { searchParams } = new URL(await app.evaluate(() => global.opened))
    assert.ok(
      searchParams
        .get('body')
        .includes(
          `TEMPO-403 → https://github.com/yasneg616/maratone/blob/v${version}/${way[0].replace(':', '#L')}\n`,
        ),
    )
    await page.keyboard.press('Escape')
    // no way out to the network, in the words of the browser itself
    await app.evaluate(({ session }) => {
      const partition = session.fromPartition('persist:netease-web')
      delete partition.fetch
      return partition.setProxy({ proxyRules: '127.0.0.1:9' })
    })
    await play.click()
    await said.getByText(/^TEMPO-03 · .*netease/).waitFor()
    console.log('No network:', await said.textContent())

    // an answer nobody thought of
    await app.evaluate(({ ipcMain }) => {
      ipcMain.removeHandler('netease')
      ipcMain.handle('netease', (_, action) =>
        action === 'account' ? { id: 1, name: 'X' } : [null],
      )
    })
    await page.reload()
    await page.locator('.rail button').nth(1).click()
    await sheet.locator('.fault-code').getByText('BLACKOUT-09').waitFor()
    const place = await sheet.locator('.fault-code span').textContent()
    assert.match(place, /^src\/Cloud\.tsx:\d+$/)
    assert.match(written(place), /\.own\b/)
    await page.waitForTimeout(700)
    await page.screenshot({ path: 'test-output/blackout.png' })
    // there is nothing under it to go back to
    await page.keyboard.press('Escape')
    assert.equal(await sheet.count(), 1)
    await sheet.getByRole('button', { name: '重新启动' }).click()
    await sheet.waitFor({ state: 'detached' })
    await page.waitForSelector('h1')
    // and the page goes nowhere else
    await page.evaluate(() => void (location.href = 'https://example.com/'))
    await page.waitForTimeout(500)
    assert.match(page.url(), /^file:/)
    assert.deepEqual(errors, [])
  } catch (error) {
    await failed(app, 'codes', error)
  } finally {
    await app.close()
  }
}
async function report() {
  const { app, page, errors, open, press } = await launch('report')
  try {
    await app.evaluate(({ shell }) => {
      global.opened = []
      shell.openExternal = async (url) => {
        if (global.none) throw Error('No browser')
        global.opened.push(url)
      }
    })
    await page.evaluate(() => {
      navigator.clipboard.writeText = async (text) => (window.copied = text)
      const fail = (reason) => void Promise.reject(Error(reason))
      fail('Failed https://m701.music.126.net/a/b.mp3?vkey=SECRET twice')
      fail('No such file C:\\Users\\Some Body\\Music\\song.mp3')
      fail('No such file /home/somebody/song.mp3')
    })
    await open('关于与更新')
    await press('写反馈')
    const sheet = page.locator('dialog.fault')
    const box = sheet.getByRole('textbox', { name: '哪里不对' })
    const log = sheet.locator('pre')
    await log.getByText('MARATONE').waitFor()
    const along = await log.textContent()
    // whoever takes a picture instead is asked for all of it
    await sheet.getByText(/截图时请截完全/).waitFor()
    assert.match(along, /https:\/\/m701\.music\.126\.net twice/)
    assert.doesNotMatch(along, /SECRET|vkey|body|song/i)
    if (windows) assert.match(along, /\nWindows 10\./)
    assert.ok(await box.evaluate((e) => e === document.activeElement))
    const send = sheet.getByRole('button', { name: '发送到 GitHub' })
    assert.equal(await send.isDisabled(), true)

    const last = async () => {
      const at = await app.evaluate(() => global.opened.at(-1))
      if (at.startsWith('https:')) return at
      // too long for Windows: a page of our own hands it over, and only to
      // whoever knows where it is
      assert.match(at, /^http:\/\/127\.0\.0\.1:\d+\/[\w-]{36}$/)
      assert.equal((await fetch(new URL('/', at))).status, 404)
      const { status, headers } = await fetch(at, { redirect: 'manual' })
      assert.equal(status, 302)
      return headers.get('location')
    }
    const read = (url) => {
      const { origin, pathname, searchParams } = new URL(url)
      assert.equal(
        origin + pathname,
        'https://github.com/yasneg616/maratone/issues/new',
      )
      return [searchParams.get('title'), searchParams.get('body')]
    }
    // the colour of the band is the fault's own, and it reaches both edges
    await page.waitForTimeout(700)
    await page.screenshot({ path: 'test-output/report.png' })
    const band = await sheet.locator('.fault-band').boundingBox()
    assert.equal(band.x, 0)
    // a Mac without a trackpad keeps its scroll bar beside the page
    // (which is rounded where the screen is not at 100%)
    const wide = await sheet.evaluate((e) => e.clientWidth)
    assert.ok(Math.abs(band.width - wide) < 1, `${band.width} of ${wide}`)

    await box.fill('没有声音')
    await sheet.getByText('歌词', { exact: true }).click()
    await sheet.getByRole('switch', { name: '附上这些信息' }).click()
    await send.click()
    await sheet.getByText(/已在浏览器里打开/).waitFor()
    assert.deepEqual(read(await last()), ['[歌词] 没有声音', '没有声音'])
    await sheet.getByRole('switch', { name: '附上这些信息' }).click()
    await sheet.getByRole('button', { name: '复制内容' }).click()
    await sheet.getByText(/已复制/).waitFor()
    assert.equal(
      await page.evaluate(() => window.copied),
      '[歌词] 没有声音\n\n没有声音\n\n```text\n' + along + '\n```',
    )

    // the longest there is still gets through GitHub's sign-in
    const long = '错'.repeat(300)
    await box.fill(long)
    await send.click()
    await sheet.getByText(/已在浏览器里打开/).waitFor()
    const url = await last()
    assert.ok(url.length > 2081 && url.length <= 4000, String(url.length))
    const [title, body] = read(url)
    assert.equal(title, '[歌词] ' + '错'.repeat(40) + '…')
    assert.ok(body.startsWith(long + '\n\n```text\nMARATONE '))
    // of what was done here before, the newest is what is left
    const done = along.split('- steps\n')[1].split('\n')
    assert.match(done.join(), /\d\d:\d\d:\d\d window \d+x\d+/)
    assert.equal(body.split('\n').at(-2), done.at(-1))
    await app.evaluate(() => (global.none = true))
    await box.fill('没有声音')
    await send.click()
    await sheet.getByText(/没能打开浏览器/).waitFor()
    await assert.rejects(
      page.evaluate(() => window.media.report('https://example.com/')),
    )

    // closed by accident, it is still there, and the settings lie under it
    await page.keyboard.press('Escape')
    await sheet.waitFor({ state: 'detached' })
    assert.equal(await page.locator('dialog.settings[open]').count(), 1)
    await press('写反馈')
    assert.equal(await box.inputValue(), '没有声音')
    await box.fill('')
    await page.keyboard.press('Escape')

    // every word of it in each language, and nothing cut off
    for (const id of ['en', 'zh-TW', 'ja', 'ko']) {
      await page.evaluate((id) => {
        localStorage.setItem('maratone-language', id)
        window.dispatchEvent(new Event('maratone-language'))
      }, id)
      await page.locator('.setup-body .act.main').last().click()
      await sheet.waitFor()
      await page.waitForTimeout(700)
      await page.screenshot({ path: `test-output/report-${id}.png` })
      if (['en', 'ko'].includes(id))
        assert.doesNotMatch(
          await sheet.locator('.fault-band').textContent(),
          /[\u4e00-\u9fff]/,
        )
      assert.equal(
        await sheet.evaluate((d) =>
          [...d.querySelectorAll('button, label, p')].some(
            (e) => e.scrollWidth > e.clientWidth + 1,
          ),
        ),
        false,
        id,
      )
      await page.keyboard.press('Escape')
      await sheet.waitFor({ state: 'detached' })
    }
    // the made-up faults, and no others
    assert.equal(errors.filter((e) => !/^(Failed|No such)/.test(e)).length, 0)
  } catch (error) {
    await failed(app, 'report', error)
  } finally {
    await app.close()
  }
}

/** What a new player speaks: the computer's language, or else English. */
async function language() {
  const { app, page, errors } = await launch('language')
  try {
    await page.addInitScript(() =>
      Object.defineProperty(navigator, 'language', {
        get: () => sessionStorage.getItem('system'),
      }),
    )
    const start = (system) =>
      page.evaluate((s) => sessionStorage.setItem('system', s), system)
    const speaks = async (id, deck) => {
      await page.reload()
      await page.waitForSelector('.rail')
      assert.deepEqual(
        await page.evaluate(() => [
          document.documentElement.lang,
          document.querySelector('.rail .item-label').textContent,
        ]),
        [id, deck],
      )
    }
    const forget = () =>
      page.evaluate(() => localStorage.removeItem('maratone-language'))
    await forget()
    for (const [system, id, deck] of [
      ['zh-CN', 'zh-CN', '播放台'],
      ['zh', 'zh-CN', '播放台'],
      ['zh-Hans-HK', 'zh-CN', '播放台'],
      ['zh-TW', 'zh-TW', '播放台'],
      ['zh-HK', 'zh-TW', '播放台'],
      ['zh-Hant', 'zh-TW', '播放台'],
      ['ja-JP', 'ja', '再生'],
      ['ko', 'ko', '플레이어'],
      ['en-US', 'en', 'Deck'],
      ['de-DE', 'en', 'Deck'],
      ['jam', 'en', 'Deck'],
    ]) {
      await start(system)
      await speaks(id, deck)
    }
    // a first start without a network says so, and that is not a fault
    await app.evaluate(({ session }) => {
      session.fromPartition('persist:netease-web').fetch = async () => {
        throw Error('net::ERR_INTERNET_DISCONNECTED')
      }
    })
    await start('en-US')
    await speaks('en', 'Deck')
    await page
      .locator('output')
      .getByText('You are offline. Only music on this device can be played.')
      .waitFor()
    // following the system is not a choice, so it is not written down
    const chosen = () =>
      page.evaluate(() => localStorage.getItem('maratone-language'))
    assert.equal(await chosen(), null)
    // the system changes its language while the player is open
    await page.evaluate(() => {
      sessionStorage.setItem('system', 'ja')
      window.dispatchEvent(new Event('languagechange'))
    })
    await page.waitForSelector('html[lang=ja]')
    // what somebody has chosen stays, whatever the system says
    await page.keyboard.press(',')
    await page.locator('.language select').selectOption('ko')
    assert.equal(await chosen(), 'ko')
    await start('en-US')
    await speaks('ko', '플레이어')
    assert.deepEqual(errors, [])
  } catch (error) {
    await failed(app, 'language', error)
  } finally {
    await app.close()
  }
}

/** The temporary files go where somebody wants them, and nothing else does. */
async function folder() {
  const home = path.join(box, 'folder')
  const mine = path.join(box, 'Another drive')
  const ours = path.join(mine, 'MARATONE Cache')
  fs.mkdirSync(mine)
  fs.writeFileSync(path.join(mine, 'my own.txt'), 'stays')
  const server = require('node:http').createServer((_, answer) =>
    answer
      .writeHead(200, { 'Cache-Control': 'max-age=9999' })
      .end(Buffer.alloc(3e6, 'sound')),
  )
  await new Promise((done) => server.listen(0, '127.0.0.1', done))
  const from = `http://127.0.0.1:${server.address().port}/`
  /** how many bytes lie in a folder */
  const weight = (at) =>
    fs.existsSync(at)
      ? fs
          .readdirSync(at, { recursive: true })
          .map((f) => fs.statSync(path.join(at, f)))
          .reduce((sum, f) => sum + (f.isFile() ? f.size : 0), 0)
      : 0
  const kept = path.join(home, 'Cache')
  const linked = () => fs.lstatSync(kept).isSymbolicLink()
  /** One start of the player, in which something is played and `act` is done. */
  async function run(act) {
    const it = await launch('folder')
    const { app, page } = it
    try {
      await app.evaluate(async ({ session }, from) => {
        for (const name of ['', 'persist:netease-web']) {
          const store = name
            ? session.fromPartition(name)
            : session.defaultSession
          await (await store.fetch(from + 'song' + name)).arrayBuffer()
        }
      }, from)
      const pick = (folder) =>
        app.evaluate(({ dialog }, folder) => {
          dialog.showOpenDialog = async () => ({
            canceled: !folder,
            filePaths: folder ? [folder] : [],
          })
        }, folder)
      await it.open('隐私与存储')
      const row = page.locator('.setting', { hasText: '缓存目录' })
      const reads = async (place, words) => {
        await row.locator('.path').getByText(place, { exact: true }).waitFor()
        await row.getByText(words).waitFor()
      }
      await act({ ...it, pick, row, reads })
      assert.deepEqual(it.errors, [])
    } catch (error) {
      await failed(app, 'folder', error)
    } finally {
      await app.close()
    }
  }
  const later = /退出后重新打开/
  // it does not work there, and so it is not offered (desktop/cache.cjs)
  if (process.platform === 'darwin') {
    server.close()
    const it = await launch('folder')
    try {
      await it.open('隐私与存储')
      await it.page.getByText('临时文件', { exact: true }).waitFor()
      assert.equal(await it.page.getByText('缓存目录').count(), 0)
    } finally {
      await it.app.close()
    }
    return
  }
  try {
    await run(async ({ app, press, pick, reads }) => {
      await app.evaluate(({ session }) =>
        session.defaultSession.cookies.set({
          url: 'https://example.com',
          name: 'signed',
          value: 'in',
          expirationDate: Date.now() / 1000 + 9999,
        }),
      )
      await reads(home, '只移动缓存')
      await pick()
      await press('更改')
      await reads(home, '只移动缓存')
      // a place that is none
      await pick(path.join(mine, 'my own.txt'))
      await press('更改')
      await reads(home, '不能写入')
      await pick(mine)
      await press('更改')
      await reads(ours, later)
    })
    assert.equal(linked(), false)
    assert.ok(weight(kept) > 2e6)
    await run(async ({ app, page, press, pick, reads }) => {
      await reads(ours, '只移动缓存')
      await page.screenshot({ path: 'test-output/settings-folder.png' })
      assert.equal(linked(), true)
      assert.ok(weight(path.join(ours, 'player')) > 2e6)
      assert.ok(weight(path.join(ours, 'netease')) > 2e6)
      // the sign-ins have not gone along
      const signs = await app.evaluate(({ session }) =>
        session.defaultSession.cookies.get({ name: 'signed' }),
      )
      assert.equal(signs.length, 1)
      const size = page.getByText(/^\d+ MB$/)
      assert.ok(parseInt(await size.textContent()) >= 5)
      await press('清除')
      await page.getByText(/^[01] MB$/).waitFor()
      // our own folder is picked: it is the same place
      await pick(ours)
      await press('更改')
      await reads(ours, '只移动缓存')
      await press('恢复默认')
      await reads(home, later)
    })
    await run(async ({ reads }) => {
      await reads(home, '只移动缓存')
      assert.equal(linked(), false)
      assert.ok(weight(kept) > 2e6)
      assert.deepEqual(fs.readdirSync(mine), ['my own.txt'])
    })
    // a drive is not plugged in: what was left on it is not forgotten
    const note = path.join(home, 'cache-folder.json')
    const gone = path.join(box, 'Not plugged in')
    fs.writeFileSync(
      note,
      JSON.stringify({ folder: path.join(mine, 'my own.txt'), left: [gone] }),
    )
    await run(async ({ press, reads }) => {
      await reads(home, '现在用不了')
      await press('恢复默认')
      await reads(home, '只移动缓存')
    })
    assert.ok(JSON.parse(fs.readFileSync(note, 'utf8')).left.includes(gone))
  } finally {
    server.close()
  }
}

const parts = { updates, settings, words, report, codes, language, folder }
const chosen = process.argv[2] ? [process.argv[2]] : Object.keys(parts)
Promise.allSettled(chosen.map((name) => parts[name]())).then((all) => {
  all.forEach(({ reason }, i) => {
    console.log(reason ? 'FAIL: ' + chosen[i] : 'PASS: ' + chosen[i])
    if (!reason) return
    console.error(reason)
    process.exitCode = 1
  })
  // the last little program may still be closing in there
  fs.rmSync(box, {
    recursive: true,
    force: true,
    maxRetries: 20,
    retryDelay: 200,
  })
})
