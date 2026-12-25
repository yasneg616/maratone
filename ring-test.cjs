// How the slabs of the ring move (src/fans.ts), without drawing anything: one is
// always missing, a line being sung is never torn, and everything comes to rest.
// Then the ring itself on a computer without a graphics card (src/rings.tsx).
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const ts = require('typescript')
const { _electron } = require('playwright-core')
const chinese = require('./test-chinese.cjs')

const code = ts.transpileModule(fs.readFileSync('src/fans.ts', 'utf8'), {
  compilerOptions: { module: 'CommonJS', target: 'ES2022' },
}).outputText
const own = { exports: {} }
new Function('module', 'exports', code)(own, own.exports)
const { Fans, TURN } = own.exports

const A = 720
/** the same numbers every time */
const dice = (seed) => () => {
  seed = (seed * 1664525 + 1013904223) >>> 0
  return seed / 2 ** 32
}
const slabs = Array.from({ length: 10 }, (_, i) => ({
  a: i * 72,
  w: 72,
  from: i === 4 ? 0.4 : 0,
}))
/** What the shader reads at a column: rows out and columns round, or nothing. */
const look = (map, column, late = 0) => {
  const i = (late * TURN + Math.floor(((column % A) / A) * TURN)) * 4
  const [a, b, c, d] = map.slice(i, i + 4)
  return a === 255
    ? undefined
    : { turn: (a * 256 + b) / 256 - 128, out: (c * 256 + d) / 256 - 96 }
}

for (const size of [0.45, 1, 1.6])
  for (let seed = 1; seed <= 4; seed++) {
    const fans = new Fans(dice(seed))
    fans.cut(slabs)
    fans.settle()
    const home = fans.write().slice()
    const gone = (map) =>
      slabs.filter((s) => !look(map, s.a + s.w / 2)).map((s) => s.a)
    assert.equal(gone(home).length, 1, 'one slab is missing at rest')
    assert.ok(look(home, 36), 'the slab with the title is there')
    for (let c = 0; c < A; c++)
      assert.ok(!look(home, c) || Math.abs(look(home, c).turn) < 0.01)

    // half a minute of drums, with a line being sung over two slabs
    const words = { a: 100, w: 90, r0: 10, r1: 24 }
    const under = [110, 180]
    const places = new Set()
    let furthest = 0
    let torn = 0
    for (let t = 0; t < 30; t += 1 / 60) {
      const step = Math.round(t * 60)
      if (step % 30 === 0) fans.kick(step % 60 ? 0.5 : 1, size, 0, words, 4)
      if (step % 60 === 20) fans.crack(0.8, size, words)
      fans.step(1 / 60, true, false, size, 0, words, 4)
      const map = fans.write()
      const { out, turn } = fans.lift[0]
      assert.ok(out <= 4.001, 'the line stays in the window')
      assert.ok(Math.abs(turn) <= 5.001)
      for (const c of under) {
        const at = look(map, c + turn)
        if (gone(home).some((a) => c >= a && c < a + 72)) continue
        // the slabs come to rest at places of their own, the hits are shared
        if (!at || at.out - out > 9 || at.out - out < -1) torn++
      }
      for (const s of slabs) {
        const at = look(map, s.a + s.w / 2)
        if (at) furthest = Math.max(furthest, at.out)
      }
      if (step % 60 === 59) places.add(gone(map).join())
    }
    assert.equal(torn, 0, 'the wall under the words stays, and moves with them')
    assert.ok(places.size > 2, 'the gap wanders')
    assert.ok(furthest > 12 * size, 'a hit is seen: ' + furthest)

    // paused, all of it comes to rest
    let rest = 0
    while (fans.step(1 / 60, false, false, size, 0) && rest < 600) rest++
    assert.ok(rest < 180, 'at rest after ' + rest)
    assert.ok(gone(fans.write()).length === 1)
  }
// where nothing can be heard it keeps a time of its own
const alone = new Fans(dice(5))
alone.cut(slabs)
let moved = 0
for (let i = 0; i < 1200; i++) {
  alone.step(1 / 60, true, true, 1, 0)
  if (alone.lift[0].out > 0.5 || look(alone.write(), 36)?.out > 9) moved++
}
assert.ok(moved > 20)
console.log('PASS: slabs of the ring')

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
      })
    await page.reload()
    await page.waitForSelector('.rail')
    await page.waitForSelector('.opening', { state: 'detached' })
    const points = () =>
      page.evaluate(() => {
        const { width, height } = document.querySelector('.plate-ring')
        return width * height
      })
    await page.keyboard.press('Space')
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
slow(true)
  .then(() => slow(false))
  .then(slides)
  .then(
    () => console.log('PASS: the ring without a graphics card'),
    (error) => {
      console.error(error)
      process.exit(1)
    },
  )
