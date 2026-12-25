// What is on the ring (src/land.ts), without drawing anything: nothing on it ever moves,
// each hit puts in the next piece, a full one begins anew, and it comes to rest. Then the
// ring itself on a computer without a graphics card (src/rings.tsx), and the cover on its
// way to the ring and back (src/burst.ts).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const { _electron } = require('playwright-core')
const chinese = require('./test-chinese.cjs')

const code = ts.transpileModule(fs.readFileSync('src/land.ts', 'utf8'), {
  compilerOptions: { module: 'CommonJS', target: 'ES2022' },
}).outputText
const own = { exports: {} }
new Function('module', 'exports', code)(own, own.exports)
const { Land, A, R, FAC, ACID } = own.exports

/** the same numbers every time */
const dice = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 32
}
const TICK = 1 / 24
const picture = (land) => {
  const out = new Uint8Array(A * R)
  const bare = new Uint8Array(A * R)
  land.paint(out, bare)
  return { out, bare }
}
const covered = ({ bare }) => bare.filter((t) => t > 0).length / (A * 48)

for (let seed = 1; seed < 40; seed++) {
  // it comes with its light: one picture of one colour, two with all lines, and then
  // only a few slabs
  let land = new Land(dice(seed))
  const light = []
  for (let i = 0; i < 3; i++) {
    light.push(picture(land))
    assert.ok(land.step(true, false, TICK))
  }
  assert.ok(light[0].out.every((t) => t === 0 || t === FAC))
  assert.ok(light[1].out.some((t) => t > 5) && light[2].out.some((t) => t > 5))
  const few = covered(picture(land))
  assert.ok(few > 0.02 && few < 0.75, seed + ': ' + few)
  // it builds by itself for a while, and then waits for the drums
  let n = 0
  while (land.step(true, false, TICK)) assert.ok(++n < 80)
  const waits = picture(land)
  assert.ok(covered(waits) > few)
  for (let i = 0; i < 50; i++) land.step(true, false, TICK)
  assert.equal(land.changed, false, 'nothing without a hit')
  // a piece for each hit, until it is full; whatever is there stays in its place
  let last = waits
  let hits = 0
  for (; !land.flash; hits++) {
    assert.ok(hits < 40)
    land.kick(0.5)
    if (land.flash) break
    if (!land.changed) continue
    const next = picture(land)
    const gone = last.bare.filter((t, i) => t && !next.bare[i]).length
    assert.ok(gone < A * 48 * 0.12, seed + ': ' + gone + ' cells are gone')
    last = next
  }
  assert.ok(hits > 6 && covered(last) > 0.6, hits + ' ' + covered(last))
  // and after its light it is another one
  while (land.flash) {
    picture(land)
    land.step(true, false, TICK)
  }
  assert.ok(covered(picture(land)) < 0.75)
  // splinters only fall on what is there, and leave the picture under them alone
  const before = picture(land)
  land.chip(0.9)
  const { out, bare } = picture(land)
  assert.deepEqual(bare, before.bare)
  out.forEach((t, i) => {
    if (t !== before.out[i]) assert.ok(before.bare[i] === FAC || before.bare[i] === ACID)
  })
  // whoever wants little of it gets less, and no light
  const pieces = (size) => {
    const land = new Land(dice(seed), true)
    const all = land.todo.length
    for (let i = 0; i < 6; i++) land.kick(0.5, size)
    return all - land.todo.length
  }
  assert.ok(pieces('s') < pieces('m') && pieces('m') < pieces('l'))
  // paused, it is filled up and stands still
  land = new Land(dice(seed))
  n = 0
  while (land.step(false, false, TICK)) assert.ok(++n < 200)
  assert.equal(land.todo.length, 0)
  picture(land)
  for (let i = 0; i < 50; i++) assert.equal(land.step(false, true, TICK), false)
  assert.equal(land.changed, false)
  // one still picture where nothing is to move
  land = new Land(dice(seed))
  land.settle()
  const still = picture(land)
  land.settle()
  assert.equal(land.changed, false)
  assert.ok(covered(still) > 0.6)
}
// where nothing can be heard it keeps a time of its own
const alone = new Land(dice(5))
let changes = 0
for (let i = 0; i < 24 * 40; i++) {
  alone.step(true, true, TICK)
  if (alone.changed) changes++
  picture(alone)
}
assert.ok(changes > 20 && changes < 24 * 20, changes + ' changes')
console.log('PASS: the land on the ring')

/** The processor draws what a graphics card is for. `known`: the name of the card
    says so; if not, the ring has to notice how slow it is by itself. */
async function slow(known) {
  fs.mkdirSync('test-output', { recursive: true })
  const profile = fs.mkdtempSync(path.resolve('test-output/ring-'))
  const app = await _electron.launch({
    args: [
      '.',
      '--mute-audio',
      '--use-angle=swiftshader',
      '--enable-unsafe-swiftshader',
      '--user-data-dir=' + profile,
    ],
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(process.env.CI ? 60000 : 30000)
    await chinese(page)
    if (!known)
      await page.addInitScript(() => {
        const { prototype } = WebGLRenderingContext
        const read = prototype.getParameter
        prototype.getParameter = function (what) {
          // 37446: UNMASKED_RENDERER_WEBGL
          return what === 37446 ? 'Some card' : read.call(this, what)
        }
        // and it is slow for certain, the more so the larger the picture is: some
        // processors are nearly as good as a card
        const draw = prototype.drawArrays
        prototype.drawArrays = function (...how) {
          const { className, width, height } = this.canvas
          const until = performance.now() + (width * height) / 9000
          if (className === 'plate-ring') while (performance.now() < until);
          return draw.apply(this, how)
        }
      })
    await page.reload()
    await page.waitForSelector('.rail')
    await page.waitForSelector('.opening', { state: 'detached' })
    const points = () =>
      page.evaluate(() => {
        const { width, height } = document.querySelector('.plate-ring')
        return width * height
      })
    // the key is not heard as long as the start page is being fetched
    while (await page.evaluate(() => document.querySelector('audio').paused)) {
      await page.keyboard.press('Space')
      await page.waitForTimeout(400)
    }
    await page.keyboard.press('o')
    await page.waitForSelector('html.ring-view:not(.ring-opening)')
    if (known) assert.ok((await points()) < 91e3, 'a small picture at once')
    else
      await page.waitForFunction(() => {
        const { width, height, clientWidth, clientHeight } =
          document.querySelector('.plate-ring')
        const all = clientWidth * clientHeight * devicePixelRatio ** 2
        return width && width * height < all * 0.7
      })
    // the window answers while the ring turns
    const start = Date.now()
    await page.keyboard.press('o')
    await page.waitForSelector('html:not(.ring-view)', { state: 'attached' })
    const took = Date.now() - start
    assert.ok(took < 4000, 'closes after ' + took)
    console.log(known ? 'Known' : 'Found out', '· closes after', took, 'ms')
  } finally {
    await app.close()
    fs.rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    })
  }
}
/** A card that needs more than half a second for the first picture of the ring. The
    plate still slides all the way, and does not only stand there afterwards. */
async function slides() {
  const profile = fs.mkdtempSync(path.resolve('test-output/ring-'))
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + profile],
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(process.env.CI ? 60000 : 30000)
    await chinese(page)
    await page.addInitScript(() => {
      const { prototype } = WebGLRenderingContext
      const draw = prototype.drawArrays
      prototype.drawArrays = function (...how) {
        if (this.canvas.className === 'plate-ring' && window.weak) {
          window.weak = false
          const until = performance.now() + 600
          while (performance.now() < until);
        }
        return draw.apply(this, how)
      }
    })
    await page.reload()
    await page.waitForSelector('.rail')
    /** Presses the key, and says where the edge of the plate was in every picture
        of the way, and when. */
    const way = (weak) =>
      page.evaluate(async (weak) => {
        const seen = []
        const html = document.documentElement
        window.weak = weak
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'KeyO', bubbles: true }),
        )
        await new Promise((done) => {
          const look = () => {
            if (!/ring-(opening|closing)/.test(html.className)) return done()
            const { clipPath } = getComputedStyle(
              document.querySelector('.plate'),
            )
            seen.push([performance.now(), clipPath])
            requestAnimationFrame(look)
          }
          look()
        })
        return seen
      }, weak)
    const open = await way(true)
    await page.waitForSelector('html.ring-view')
    // the long wait is over before it starts: nothing of the way was missed
    const gaps = open.map(([at], i) => (i ? at - open[i - 1][0] : 0))
    const after = gaps.indexOf(Math.max(...gaps))
    assert.ok(gaps[after] > 500, 'It waited ' + gaps[after])
    assert.equal(open[after][1], open[0][1])
    const places = (all) => new Set(all.map(([, place]) => place)).size
    await page.waitForTimeout(400)
    const shut = await way(false)
    await page.waitForSelector('html:not(.ring-view)', { state: 'attached' })
    console.log(
      'It slides through',
      places(open),
      'and',
      places(shut),
      'places',
    )
    // GitHub's machines have no graphics card at all
    if (!process.env.CI) assert.ok(places(open) > 5 && places(shut) > 5)
    // pressed again on the way, it turns round
    await page.keyboard.press('o')
    await page.waitForTimeout(80)
    await page.keyboard.press('o')
    await page.waitForFunction(() => !document.documentElement.className)
    console.log('PASS: the ring slides on a weak card')
  } finally {
    await app.close()
    fs.rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    })
  }
}
/** The cover becomes the ring's middle, and comes back out of it: by the key, by hand,
    let go half way, paused, turned round on the way, and in an upright window. Nothing
    of it may be left, and the disc is there in the end. */
async function ways() {
  const profile = fs.mkdtempSync(path.resolve('test-output/ring-'))
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + profile],
  })
  const errors = []
  try {
    const page = await app.firstWindow()
    page.on('pageerror', (e) => errors.push(String(e)))
    page.setDefaultTimeout(process.env.CI ? 60000 : 30000)
    await chinese(page)
    await page.reload()
    await page.waitForSelector('.rail')
    await page.waitForSelector('.opening', { state: 'detached' })
    await page.waitForFunction(() => {
      const img = document.querySelector('.art img')
      return img?.complete && img.naturalWidth
    })
    const rest = async (open, what) => {
      await page.waitForFunction(
        (open) =>
          !document.querySelector('.ring-paint') &&
          document.documentElement.className.trim() ===
            (open ? 'ring-view' : ''),
        open,
      )
      const seen = await page.evaluate(() => {
        const disc = document.querySelector('.orbit-disc')
        const css = getComputedStyle(disc)
        return css.opacity === '1' && disc.getBoundingClientRect().width > 0
      })
      assert.equal(seen, open, what)
    }
    /** Presses the key, and tells how the cover was painted on the way. */
    const press = () =>
      page.evaluate(async () => {
        document.body.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'KeyO', bubbles: true }),
        )
        const sizes = []
        const end = performance.now() + 5000
        while (performance.now() < end) {
          const c = document.querySelector('.ring-paint')
          if (!c && sizes.length) break
          if (c) {
            // the middle row of it, as far as something is painted
            const x = c.getContext('2d')
            const row = x.getImageData(0, c.height >> 1, c.width, 1).data
            let n = 0
            for (let i = 3; i < row.length; i += 4) if (row[i]) n++
            sizes.push(n / c.width)
          }
          await new Promise(requestAnimationFrame)
        }
        return sizes
      })
    const open = await press()
    await rest(true, 'opened')
    // a computer without a card shows too few pictures of it to say anything
    const few = (all) => all.length < 9
    if (!few(open))
      assert.ok(open[0] > 0.95 && open.at(-1) < 0.7, 'it gathers: ' + open)
    const shut = await press()
    await rest(false, 'shut')
    if (!few(shut))
      assert.ok(Math.max(...shut) > 0.95, 'it fills its half: ' + shut)
    console.log('Pictures on the way:', open.length, 'and', shut.length)
    // by hand
    const block = async () => {
      const b = await page.locator('.seam').boundingBox()
      return [b.x + b.width / 2, b.y + b.height / 2]
    }
    let [x, y] = await block()
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 30, y, { steps: 4 })
    await page.waitForSelector('.ring-paint', { state: 'attached' })
    await page.mouse.up()
    await rest(false, 'let go too early')
    await page.mouse.move(x, y)
    await page.mouse.down()
    await page.mouse.move(x - 300, y, { steps: 12 })
    await page.mouse.up()
    await rest(true, 'pulled open')
    await page.keyboard.press('o')
    await rest(false, 'and back')
    // turned round on the way, again and again
    for (const wait of [40, 120, 260, 20, 300]) {
      await page.keyboard.press('o')
      await page.waitForTimeout(wait)
    }
    await rest(true, 'turned round')
    await page.keyboard.press('o')
    await rest(false, 'back again')
    // the two halves of a paused cover
    while (!(await page.locator('.plate.live').count())) {
      await page.keyboard.press('Space')
      await page.waitForTimeout(400)
    }
    await page.waitForTimeout(400)
    await page.keyboard.press('Space')
    await page.waitForSelector('.halves-apart')
    await page.keyboard.press('o')
    await rest(true, 'opened while it is paused')
    await page.keyboard.press('o')
    await rest(false, 'and shut')
    assert.ok(await page.locator('.halves-apart').isVisible())
    // upright
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].setSize(520, 900),
    )
    await page.waitForFunction(() => innerHeight > innerWidth)
    await page.keyboard.press('o')
    await rest(true, 'upright')
    await page.keyboard.press('o')
    await rest(false, 'upright, and back')
    assert.deepEqual(errors, [])
    console.log('PASS: between the cover and the ring')
  } finally {
    await app.close()
    fs.rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    })
  }
}
slow(true)
  .then(() => slow(false))
  .then(slides)
  .then(ways)
  .then(
    () => console.log('PASS: the ring without a graphics card'),
    (error) => {
      console.error(error)
      process.exit(1)
    },
  )
