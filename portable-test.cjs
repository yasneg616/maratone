// The packaged MARATONE.exe on Windows: it unpacks itself once and starts from there
// (desktop/portable.nsi), makes good what is missing, gets along with a second start
// at the same moment and with a folder it may not write to, and changes places with
// a newer one.
//
//   npm run dist && node portable-test.cjs [program] [an older program]
const { chromium } = require('playwright-core')
const { spawn } = require('node:child_process')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const http = require('node:http')
const path = require('node:path')

const program = path.resolve(process.argv[2] || 'release/MARATONE.exe')
const older = process.argv[3] && path.resolve(process.argv[3])
const box = path.resolve('test-output/portable')
const home = path.join(box, '解压 here')
const profile = path.join(box, 'profile')
const env = { ...process.env, MARATONE_UNPACK: home }
const wait = (ms) => new Promise((done) => setTimeout(done, ms))
async function until(what, f, ms = 60000) {
  for (const end = Date.now() + ms; ; await wait(25)) {
    const got = await f()
    if (got) return got
    assert(Date.now() < end, what)
  }
}
const answers = (port) =>
  new Promise((done) =>
    http
      .get({ host: '127.0.0.1', port, path: '/json/version' }, (res) => {
        res.resume()
        done(true)
      })
      .on('error', () => done(false)),
  )
/** The file is locked for as long as its program runs. */
function free(file) {
  try {
    fs.closeSync(fs.openSync(file, 'r+'))
    return true
  } catch {
    return false
  }
}
const folders = () => (fs.existsSync(home) ? fs.readdirSync(home) : [])

let port = 9510
const args = (port) => [
  '--mute-audio',
  '--remote-debugging-port=' + port,
  '--user-data-dir=' + profile,
]
async function open(exe, more = {}) {
  const mine = ++port
  const since = Date.now()
  spawn(exe, args(mine), { env: { ...env, ...more } })
  return meet(mine, since)
}
async function meet(port, since) {
  await until('the program answers', () => answers(port))
  const browser = await chromium.connectOverCDP('http://127.0.0.1:' + port)
  const page = await until('its page', () =>
    browser
      .contexts()[0]
      .pages()
      .find((page) => page.url().includes('/dist/index.html')),
  )
  await page.waitForSelector('.rail', { state: 'attached' })
  const took = Date.now() - since
  const from = decodeURIComponent(new URL(page.url()).pathname)
    .slice(1)
    .replace(/\/resources\/app\/dist\/index\.html$/, '')
  return {
    page,
    took,
    from: path.normalize(from),
    async quit(exe) {
      const session = await browser.newBrowserCDPSession()
      await session.send('Browser.close').catch(() => {})
      await until('it ends', async () => !(await answers(port)))
      if (exe) await until('its file is let go', () => free(exe))
    },
  }
}

async function test() {
  fs.rmSync(box, { recursive: true, force: true })
  fs.mkdirSync(box, { recursive: true })
  const exe = path.join(box, 'MARATONE.exe')
  fs.copyFileSync(program, exe)

  // the first time: unpacked under its own name, and nothing else is left
  let app = await open(exe)
  const first = app.took
  const [name, ...others] = folders()
  assert.match(name, /^\d+\.\d+\.\d+-[0-9a-f]{8}$/)
  assert.deepEqual(others, [])
  const own = path.join(home, name)
  assert.equal(app.from, own)
  assert.equal(
    (await app.page.evaluate(() => window.media.update('state'))).can,
    'replace',
    'it knows which file was double-clicked',
  )
  assert.equal(free(exe), false, 'its file stays locked while it runs')
  await app.quit(exe)
  assert.deepEqual(folders(), [name], 'it stays unpacked')

  // from then on it only starts
  const { mtimeMs } = fs.statSync(path.join(own, 'icudtl.dat'))
  const { ino } = fs.statSync(own)
  app = await open(exe)
  const second = app.took
  assert.equal(app.from, own)
  assert.equal(fs.statSync(own).ino, ino, 'the same folder')
  await app.quit(exe)

  // something is missing, something was cut off: made good before it starts
  const page = path.join(own, 'resources/app/dist/index.html')
  fs.rmSync(page)
  app = await open(exe)
  assert.equal(app.from, own)
  assert(fs.existsSync(page))
  await app.quit(exe)
  fs.truncateSync(path.join(own, 'icudtl.dat'), 1000)
  app = await open(exe)
  assert.equal(fs.statSync(path.join(own, 'icudtl.dat')).mtimeMs, mtimeMs)

  // what earlier versions have left goes, but not what is in use or somebody else's
  const make = (name) => {
    fs.mkdirSync(path.join(home, name, 'resources'), { recursive: true })
    fs.writeFileSync(path.join(home, name, 'resources/file'), 'x')
  }
  const used = '0.1.1-0123abcd'
  const left = ['0.1.0-0123abcd', name + '.4711', '0.1.0-0123abcd.77.old']
  for (const name of [used, ...left, 'my music']) make(name)
  const held = spawn('cmd.exe', ['/c', 'pause'], {
    cwd: path.join(home, used, 'resources'),
  })
  await app.quit(exe)
  app = await open(exe)
  await until('the old ones are taken away', () =>
    left.every((name) => !folders().includes(name)),
  )
  await wait(1000)
  assert.deepEqual(folders().sort(), [used, name, 'my music'].sort())
  assert(fs.existsSync(path.join(home, used, 'resources/file')))
  held.kill()
  await until('nobody is in it', () => held.exitCode !== null || held.killed)
  await app.quit(exe)

  // double-clicked twice, with nothing there yet
  fs.rmSync(home, { recursive: true, force: true })
  const since = Date.now()
  const both = [++port, ++port]
  for (const port of both) spawn(exe, args(port), { env })
  const winner = await until('one of them', async () => {
    for (const port of both) if (await answers(port)) return port
  })
  app = await meet(winner, since)
  await until('one folder', () => folders().length === 1)
  assert.deepEqual(folders(), [name])
  await app.quit(exe)

  // no folder can be made there: for this start only, and cleared away after it
  const blocked = path.join(box, 'blocked')
  fs.writeFileSync(blocked, '')
  app = await open(exe, { MARATONE_UNPACK: blocked })
  assert.notEqual(path.dirname(app.from), home)
  await app.quit(exe)
  await until('nothing is left', () => !fs.existsSync(app.from))

  // an update: the older program ends, and the new one stands in its place
  if (older) {
    const place = path.join(box, 'update/MARATONE.exe')
    fs.mkdirSync(path.dirname(place))
    fs.copyFileSync(older, place)
    const fresh = place + '.9.9.9.part'
    fs.copyFileSync(program, fresh)
    const helper = path.join(box, 'Swap.exe')
    fs.copyFileSync(path.join(own, 'resources/app/native/out/Swap.exe'), helper)
    app = await open(place)
    const was = app.from
    const next = ++port
    const swap = spawn(helper, [fresh, place, '1', ...args(next)], { env })
    await wait(1500)
    assert(fs.existsSync(fresh), 'not while the old one runs')
    const at = Date.now()
    await app.quit()
    await until('they have changed places', () => swap.exitCode !== null)
    assert.equal(swap.exitCode, 0)
    assert(fs.readFileSync(place).equals(fs.readFileSync(program)))
    app = await meet(next, at)
    assert.equal(app.from, own)
    assert.notEqual(app.from, was)
    await app.quit(place)
  }
  console.log(
    `PASS: unpacked once (first start ${first} ms, then ${second} ms)`,
  )
}

test().then(
  () => process.exit(0),
  (e) => {
    console.error(e, folders())
    process.exit(1)
  },
)
