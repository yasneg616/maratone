// The app on a phone whose web view nobody brought up to date: it opens and plays there,
// or says why it does not. Playwright cannot talk to one that old, so this does it itself.
//   node android/start-test.cjs      on the one device that adb sees, a debug build started
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const { lit } = require('./points.cjs')

const APP = 'local.maratone.player'
/** what shell/start.js asks for */
const OLDEST = 88
const home = process.env.ANDROID_HOME
const program = home ? path.join(home, 'platform-tools/adb') : 'adb'
const adb = (...args) =>
  execFileSync(program, args, { maxBuffer: 64 * 1024 * 1024 })
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
const shots = path.resolve('test-output')

async function open() {
  const pid = adb('shell', 'pidof', APP).toString().trim()
  assert.ok(pid, 'the app is not there')
  adb('forward', 'tcp:9333', 'localabstract:webview_devtools_remote_' + pid)
  const [page] = await (await fetch('http://127.0.0.1:9333/json')).json()
  const line = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((done, fail) => {
    line.onopen = done
    line.onerror = () => fail(Error('no way into the page'))
  })
  const asked = new Map()
  const errors = []
  let count = 0
  line.onmessage = ({ data }) => {
    const { id, method, params, result, error } = JSON.parse(data)
    if (method === 'Runtime.exceptionThrown') {
      const { exception, text } = params.exceptionDetails
      errors.push(exception?.description || text)
    }
    asked.get(id)?.(error ? { exceptionDetails: error } : result)
    asked.delete(id)
  }
  const send = (method, params = {}) =>
    new Promise((done) => {
      asked.set(++count, done)
      line.send(JSON.stringify({ id: count, method, params }))
    })
  await send('Runtime.enable')
  return {
    errors,
    async run(what) {
      const { result, exceptionDetails } = await send('Runtime.evaluate', {
        expression: `(${what})()`,
        awaitPromise: true,
        returnByValue: true,
        userGesture: true,
      })
      if (exceptionDetails) throw Error(JSON.stringify(exceptionDetails))
      return result.value
    },
    close: () => line.close(),
  }
}
/** Asks until the answer is yes. */
async function until(page, what, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(500))
    if (await page.run(what)) return
  throw Error('It never came to this: ' + what)
}

/** The notification and the words over other apps are the app's own, and look different
    from one Android to the next. No page is needed for them: it only says what to show. */
async function over(page, shot) {
  adb('shell', 'appops', 'set', APP, 'SYSTEM_ALERT_WINDOW', 'allow')
  await page.run(() => {
    const names = Object.fromEntries(
      'prev play pause next like unlike words hide unlock smaller larger lock close locked'
        .split(' ')
        .map((word) => [word, word]),
    )
    const look = { on: true, note: true, size: 1, sub: 1, align: 'center' }
    const lines = [
      { at: 0, text: 'We keep the channel open', sub: '我们让频道一直开着' },
    ]
    Native.look(JSON.stringify({ ...look, fx: true, names }))
    Native.words(JSON.stringify({ seed: 'a', lines }))
    Native.now(
      JSON.stringify({
        seed: 'a',
        title: 'Low Orbit',
        artist: 'Signal Research',
        album: 'Night Shift',
        cover: location.origin + '/2.jpg',
        playing: true,
        moving: true,
        liked: true,
        position: 40,
        duration: 200,
      }),
    )
  })
  await wait(1500)
  adb('shell', 'input', 'keyevent', 'KEYCODE_HOME')
  // a slow machine takes its time to bring its home screen
  const there = () =>
    adb('shell', 'dumpsys', 'window', 'windows')
      .toString()
      .includes('MARATONE words')
  for (let i = 0; i < 30 && !there(); i++) await wait(1000)
  assert.ok(there(), 'no words over the home screen')
  await wait(2000)
  shot('over')
  adb('shell', 'cmd', 'statusbar', 'expand-notifications')
  await wait(3000)
  shot('notification')
  adb('shell', 'cmd', 'statusbar', 'collapse')
  const session = adb('shell', 'dumpsys', 'media_session').toString()
  assert.match(session, /We keep the channel open/)
  console.log('The words stand over the home screen')
}

async function test() {
  fs.mkdirSync(shots, { recursive: true })
  const system = adb('shell', 'getprop', 'ro.build.version.release')
    .toString()
    .trim()
  const shot = (name) => {
    const png = adb('exec-out', 'screencap', '-p')
    fs.writeFileSync(path.join(shots, `android-${system}-${name}.png`), png)
    return png
  }
  const page = await open()
  const version = await page.run(() =>
    Number(/Chrome\/(\d+)/.exec(navigator.userAgent)[1]),
  )
  console.log('Android', system, 'with web view', version)
  try {
    if (version < OLDEST) {
      await until(page, () => !!document.getElementById('unopened'))
      const said = await page.run(
        () => document.getElementById('unopened').innerText,
      )
      console.log(said)
      assert.ok(said.includes(OLDEST) && said.includes(version))
      shot('outdated')
      return await over(page, shot)
    }
    await until(page, () => !!document.querySelector('h1'))
    assert.equal(
      await page.run(() => !!document.getElementById('unopened')),
      false,
    )
    await page.run(() => document.querySelector('.opening')?.click())
    await until(page, () => !document.querySelector('.opening'))
    await wait(1500)
    // the first page: three ways to begin, and the back key past them
    const slabs = await page.run(() =>
      [...document.querySelectorAll('.slab')].map((slab) => {
        const { width, height } = slab.getBoundingClientRect()
        return [Math.round(width), Math.round(height)]
      }),
    )
    console.log('To begin with:', slabs.join(' | '))
    assert.equal(slabs.length, 3)
    assert.ok(
      slabs.every(([w, h]) => w > 200 && h > 100),
      'too small',
    )
    shot('welcome')
    await page.run(() => shell.back())
    await until(page, () => !document.querySelector('.welcome'))
    await wait(2000)
    // what was missing there: the cover, the title and the size of its letters
    for (const part of ['.plate', '.title h1', '.seam', '.controls .play']) {
      const [w, h] = await page.run(
        `() => { const b = document.querySelector('${part}').getBoundingClientRect(); return [b.width, b.height] }`,
      )
      console.log(part, Math.round(w), 'x', Math.round(h))
      assert.ok(w > 30 && h > 20, part + ' cannot be seen')
    }
    shot('split')
    await page.run(() => document.querySelector('.controls .play').click())
    await until(page, () => document.querySelector('audio').currentTime > 0.5)
    await page.run(() => document.querySelector('.seam').click())
    await wait(4000)
    shot('ring')
    await page.run(() => shell.back())
    await wait(2000)
    await page.run(() =>
      [...document.querySelectorAll('button')]
        .find((key) => /沉浸|Immersive/.test(key.ariaLabel || ''))
        .click(),
    )
    await until(page, () => !!document.querySelector('.arc[data-phase="on"]'))
    await page.run(() => {
      document.querySelector('audio').loop = true
    })
    // through a change of its picture
    await wait(12000)
    // between the head and the song's name there is nothing but the wall
    const seen = lit(shot('wall'))
    console.log('The wall is lit at', seen, 'of 4000 points')
    assert.ok(seen >= 200, 'there is nothing on the wall')
    const at = await page.run(() => document.querySelector('audio').currentTime)
    await wait(1500)
    assert.notEqual(
      at,
      await page.run(() => document.querySelector('audio').currentTime),
    )
    await page.run(() => shell.back())
    await page.run(() => document.querySelector('audio').pause())
    await wait(1000)
    await over(page, shot)
    // where there is no network the page says so, and that is no fault of its own
    assert.deepEqual(page.errors, [])
  } catch (error) {
    shot('failed')
    console.error(page.errors)
    throw error
  } finally {
    page.close()
  }
}
test().then(
  () => console.log('PASS: a web view that is not new'),
  (error) => {
    console.error(error)
    process.exitCode = 1
  },
)
