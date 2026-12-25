// A queue of thousands of songs: only the rows that can be seen are there. It opens at
// once and at the song that is on, every song of it can be reached and played, and
// there is never a place without rows, in both views and in a narrow window.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const chinese = require('./test-chinese.cjs')

const MANY = 3000
const HERE = 1500
/** All with the same sound. */
function sound({ session }) {
  session.fromPartition('persist:netease-web').fetch = async (url, opts) => {
    if (!url.endsWith('player/url/v1')) throw Error('Not asked for here')
    const ids = JSON.parse(new URLSearchParams(opts.body).get('ids'))
    const address = 'https://m10.music.126.net/mock.wav'
    return Response.json({
      data: [{ code: 200, id: ids[0], url: address, level: 'standard' }],
    })
  }
}
function fill([many, here]) {
  const songs = Array.from({ length: many }, (_, i) => ({
    id: i + 1,
    title: '曲目' + (i + 1),
    artist: '歌手',
    artists: [{ id: 1, name: '歌手' }],
    duration: 30,
    vip: false,
  }))
  const song = songs[here - 1]
  localStorage.setItem('cloud-queue', JSON.stringify(songs))
  localStorage.setItem(
    'cloud-recent',
    JSON.stringify([
      { title: song.title, artist: '歌手', song, position: 0, at: Date.now() },
    ]),
  )
}

/** What can be seen of the list, and whether any of its place is bare. */
function look(q) {
  const list = document.querySelector(q)
  const box = list.getBoundingClientRect()
  const rows = [...list.querySelectorAll(':scope > button:not(.row-ghost)')]
  const places = rows.map((row) => row.getBoundingClientRect())
  const seen = rows.filter(
    (_, i) => places[i].bottom > box.y + 1 && places[i].y < box.bottom - 1,
  )
  const on = list.querySelector(':scope > .active')?.getBoundingClientRect()
  // at its end the list has a little room under the last row
  const end =
    list.scrollTop + list.clientHeight > list.scrollHeight - 20 ? 20 : 1
  return {
    there: rows.length,
    first: parseInt(seen[0]?.textContent),
    last: parseInt(seen.at(-1)?.textContent),
    bare:
      !(places[0]?.y <= box.y + 1) ||
      !(places.at(-1).bottom >= box.bottom - end),
    off: on ? Math.abs(on.y + on.height / 2 - box.y - box.height / 2) : null,
    high: +list.dataset.high,
    tall: list.scrollHeight,
  }
}
/** The longest time in which the page did nothing for anybody, in ms. */
async function longest(press) {
  let [worst, last] = [0, performance.now()]
  const start = last
  document.querySelector(press).click()
  while (last - start < 1200) {
    await new Promise((done) => setTimeout(done, 4))
    const now = performance.now()
    worst = Math.max(worst, now - last)
    last = now
  }
  return worst
}

async function test() {
  const box = path.resolve('test-output/queue')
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
    await app.evaluate(sound)
    const wav = fs.readFileSync('public/1.wav')
    await p.route('https://m10.music.126.net/mock.wav', (r) =>
      r.fulfill({ status: 200, body: wav, contentType: 'audio/wav' }),
    )
    await p.evaluate(fill, [MANY, HERE])
    await p.reload()
    await p.evaluate(`window.look = ${look}`)
    const called = (n) =>
      p.waitForFunction(
        (name) => document.querySelector('.bay h1').textContent === name,
        '曲目' + n,
      )
    await called(HERE)
    await p.waitForTimeout(600)

    const queue = '.tally-queue'
    /** It is there, with the song that is on in its middle. */
    const at = async (q, n, what) => {
      await p.waitForFunction(
        ([q, n]) => {
          const list = document.querySelector(q)
          if (!list?.clientHeight) return
          const now = window.look(q)
          return !now.bare && now.first <= n && now.last >= n && now.off < 2
        },
        [q, n],
      )
      const now = await p.evaluate(look, q)
      assert(now.there < 120, what + ': ' + now.there + ' rows are there')
      return now
    }
    const everywhere = async (q, what) => {
      // while it opens, the song that is on is held in the middle, until a hand comes
      await p.locator(q).hover()
      await p.mouse.wheel(0, 200)
      await p.waitForTimeout(500)
      const { high, tall } = await p.evaluate(look, q)
      assert(Math.abs(tall - MANY * high) < 60, what + ' is as long as it is')
      for (const n of [1, 700, 2222, MANY - 30, MANY]) {
        const now = await p.evaluate(
          async ([q, n]) => {
            const list = document.querySelector(q)
            list.scrollTop = n === 1 ? 0 : (n - 2) * list.dataset.high
            await new Promise((done) =>
              requestAnimationFrame(() => requestAnimationFrame(done)),
            )
            return window.look(q)
          },
          [q, n],
        )
        assert(!now.bare, `${what}: bare at ${n} ${JSON.stringify(now)}`)
        assert(now.first <= n && now.last >= n, `${what}: ${n} is not there`)
      }
      // thrown as fast as it goes, every picture has rows
      const bare = await p.evaluate(async (q) => {
        const list = document.querySelector(q)
        let bare = 0
        list.scrollTop = 0
        for (let i = 0; i < 60; i++) {
          list.scrollTop += 300 + 40 * i
          await new Promise((done) =>
            requestAnimationFrame(() => requestAnimationFrame(done)),
          )
          if (window.look(q).bare) bare++
        }
        return bare
      }, q)
      assert.equal(bare, 0, what + ': pictures without rows')
    }
    const play = async (q, n) => {
      await p.evaluate(
        ([q, n]) => {
          const list = document.querySelector(q)
          list.scrollTop = (n - 2) * list.dataset.high
        },
        [q, n],
      )
      await p
        .locator(q + ' > button', {
          has: p.getByText('曲目' + n, { exact: true }),
        })
        .click()
      await called(n)
      await p.waitForFunction(
        ([q, n]) =>
          parseInt(document.querySelector(q + ' > .active')?.textContent) === n,
        [q, n],
      )
    }

    /** A hand on the rows (src/carry.ts), around the song that is on, number `n`. */
    const handle = async (q, n) => {
      const base = n - 1
      /** the titles from its place on, or from another */
      const names = (from = base, many = 5) =>
        p.evaluate(
          ([q, from, many]) =>
            [...document.querySelectorAll(q + ' > button:not(.row-ghost)')]
              .map((b) => [+b.style.getPropertyValue('--n'), b])
              .filter(([n]) => n >= from && n < from + many)
              .map(([, b]) => +b.querySelector('b').textContent.slice(2)),
          [q, from, many],
        )
      const saved = () =>
        p.evaluate(
          ([from, to]) =>
            JSON.parse(localStorage.getItem('cloud-queue'))
              .map((s) => s.id)
              .slice(from, to),
          [base, base + 5],
        )
      const place = async (i) => {
        const { x, y, width, height } = await p
          .locator(`${q} > button:not(.row-ghost)`, {
            has: p.getByText('曲目' + (await names(i, 1))[0], { exact: true }),
          })
          .boundingBox()
        return { x: x + 90, y: y + height / 2, end: x + width - 20, height }
      }
      const drag = async (from, by) => {
        const { x, y, height } = await place(from)
        await p.mouse.move(x, y)
        await p.mouse.down()
        await p.mouse.move(x, y + Math.sign(by) * 9)
        await p.mouse.move(x, y + by * height, { steps: 6 })
        await p.waitForFunction(
          (q) => document.querySelector(q).dataset.carry !== undefined,
          q,
        )
        await p.waitForTimeout(60)
      }
      const rest = () =>
        p.waitForFunction(
          (q) =>
            !document.querySelector(q + ' .row-ghost, ' + q + '[data-carry]'),
          q,
        )
      // with some rows over it and under it, or the list would go on under the hand
      await p.evaluate(
        ([q, n]) => {
          const list = document.querySelector(q)
          list.scrollTop = (n - 4) * list.dataset.high
        },
        [q, n],
      )
      await p.waitForTimeout(200)
      const all = [n, n + 1, n + 2, n + 3, n + 4]
      assert.deepEqual(await names(), all)

      // carried on by two, the others move up, and nothing was pressed by it
      await drag(base + 1, 2.1)
      await p.screenshot({ path: 'test-output/queue-carry.png' })
      await p.mouse.up()
      await rest()
      const other = [n, n + 2, n + 3, n + 1, n + 4]
      assert.deepEqual(await names(), other)
      await called(n)
      await p.waitForFunction(
        (id) =>
          JSON.parse(localStorage.getItem('cloud-queue'))[id.at]?.id === id.id,
        { at: base + 3, id: n + 1 },
      )
      assert.deepEqual(await saved(), other)
      // called off on the way back
      await drag(base + 3, -2)
      await p.keyboard.press('Escape')
      await rest()
      await p.mouse.up()
      assert.deepEqual(await names(), other)
      // the song that is on goes elsewhere and plays on
      await drag(base, 1)
      await p.mouse.up()
      await rest()
      assert.deepEqual(await names(base, 2), [n + 2, n])
      assert.equal(
        await p.locator(q + ' > .active b').textContent(),
        '曲目' + n,
      )
      await drag(base + 1, -1)
      await p.mouse.up()
      await rest()

      // the key at the end of a row takes it out, and the next one comes under it
      const { x, y, end } = await place(base + 1)
      await p.mouse.move(x, y)
      await p.mouse.move(end, y)
      const out = p.locator(q).getByRole('button', { name: '从队列移除' })
      await out.waitFor()
      await p.mouse.down()
      await p.mouse.up()
      await rest()
      assert.deepEqual(await names(), [n, n + 3, n + 1, n + 4, n + 5])
      await p.mouse.down()
      await p.mouse.up()
      await rest()
      assert.deepEqual(await names(base, 4), [n, n + 1, n + 4, n + 5])
      const back = p.locator(q).getByRole('button', { name: '撤销' })
      await back.click()
      assert.deepEqual(await names(base, 4), [n, n + 3, n + 1, n + 4])
      await called(n)
      // not the one that is on
      const now = await place(base)
      await p.mouse.move(now.x, now.y)
      assert.equal(await out.isVisible(), false)

      // with the keys
      const row = p.locator(q + ' > .active + button')
      await row.focus()
      await p.keyboard.press('Alt+ArrowDown')
      assert.deepEqual(await names(base, 4), [n, n + 1, n + 3, n + 4])
      assert.match(
        await p.evaluate(() => document.activeElement.textContent),
        new RegExp('曲目' + (n + 3)),
      )
      await p.keyboard.press('Delete')
      await rest()
      assert.deepEqual(await names(base, 4), [n, n + 1, n + 4, n + 5])
      await p.locator(q + ' > .active').focus()
      await p.keyboard.press('Delete')
      assert.deepEqual(await names(base, 2), [n, n + 1])

      // held at the foot of the list it goes on, with rows everywhere on the way
      const { x: left, y: top } = await place(base + 1)
      const box = await p.locator(q).boundingBox()
      await p.mouse.move(left, top)
      await p.mouse.down()
      await p.mouse.move(left, top + 9)
      await p.mouse.move(left, box.y + box.height + 20, { steps: 4 })
      await p.waitForFunction(
        ([q, n]) => {
          const list = document.querySelector(q)
          return list.scrollTop / list.dataset.high > n + 25
        },
        [q, n],
      )
      const gone = await p.evaluate(look, q)
      assert(gone.last > n + 25, 'it does not go on: ' + JSON.stringify(gone))
      await p.mouse.up()
      await rest()
      const at = await p.evaluate(
        (id) =>
          [...document.querySelectorAll('.list > button')]
            .find((b) => b.querySelector('b').textContent === '曲目' + id)
            ?.style.getPropertyValue('--n'),
        n + 1,
      )
      assert(+at > n + 20, 'it lies where it was let go: ' + at)
      await called(n)
    }

    const list = '.manifest > .list'
    const took = await p.evaluate(`(${longest})(${JSON.stringify(queue)})`)
    console.log('Longest stop while it opens:', Math.round(took), 'ms')
    // every row at once took 3000 ms on a fast computer
    assert(took < (process.env.CI ? 1500 : 700), 'it opens at once')
    await at(list, HERE, 'the queue')
    await p.screenshot({ path: 'test-output/queue-long.png' })
    // the song that is on is far away and has no row: another one can be played
    await everywhere(list, 'the queue')
    await play(list, 2718)
    await p.locator('.deck').getByRole('button', { name: '下一首' }).click()
    await called(2719)
    // with the keys one gets from row to row, and the rows come along
    await p.locator(list + ' > .active').focus()
    for (let i = 0; i < 40; i++) {
      await p.keyboard.press('Tab')
      await p.waitForTimeout(33)
    }
    assert.match(
      await p.evaluate(() => document.activeElement.textContent),
      /^2759/,
    )
    await p.evaluate((q) => document.querySelector(q).click(), queue)
    await p.locator(list).waitFor({ state: 'detached' })

    // beside the ring
    await p.keyboard.press('o')
    await p.waitForSelector('html.ring-view')
    await p.waitForTimeout(900)
    await p.keyboard.press('q')
    const tail = '.tail .list'
    await at(tail, 2719, 'beside the ring')
    await everywhere(tail, 'beside the ring')
    await play(tail, 42)
    await p.keyboard.press('Escape')
    await p.waitForSelector('.tail[data-stage="0"]', { state: 'attached' })
    await p.keyboard.press('o')
    await p.waitForSelector('html:not(.ring-view)')

    // upright, with little room for it: the cover gives way, and in the smallest
    // window that somebody can make there are still some songs to be seen
    await app.evaluate(({ BrowserWindow }) => {
      const win = BrowserWindow.getAllWindows()[0]
      win.setMinimumSize(300, 400)
      win.setContentSize(420, 820)
    })
    await p.waitForFunction(() => innerWidth < 500)
    await p.waitForTimeout(500)
    await p.evaluate((q) => document.querySelector(q).click(), queue)
    await at(list, 42, 'upright')
    await everywhere(list, 'upright')
    for (const [width, height] of [
      [420, 680],
      [800, 680],
    ]) {
      await app.evaluate(
        ({ BrowserWindow }, size) =>
          BrowserWindow.getAllWindows()[0].setContentSize(...size),
        [width, height],
      )
      await p.waitForFunction(
        ([w, h]) => Math.abs(innerWidth - w) < 20 && innerHeight < h + 20,
        [width, height],
      )
      await p.waitForTimeout(500)
      const { high, row } = await p.evaluate((q) => {
        const list = document.querySelector(q)
        return { high: list.clientHeight, row: +list.dataset.high || 47 }
      }, list)
      console.log(width + 'x' + height, (high / row).toFixed(1), 'songs')
      assert(high > 4 * row, 'no room for the queue')
      assert.equal(
        await p.evaluate(
          () => document.querySelector('.bay h1').getClientRects().length > 0,
        ),
        true,
      )
    }
    // wide again, and high enough to carry a song without the list going on; a Mac makes
    // no window that is higher than its screen, and GitHub's have low ones
    const room = await app.evaluate(({ BrowserWindow, screen }) => {
      BrowserWindow.getAllWindows()[0].setContentSize(1240, 1060)
      return (
        process.platform !== 'darwin' ||
        screen.getPrimaryDisplay().workArea.height > 1090
      )
    })
    if (room) {
      await p.waitForFunction(() => innerWidth > 1200 && innerHeight > 1000)
      await p.waitForTimeout(500)
      await play(list, 2718)
      await handle(list, 2718)
    } else console.log('The screen is too low to carry a song in the queue')
    assert.deepEqual(errors, [])
    console.log('PASS: a long queue')
  } catch (e) {
    console.log(errors)
    await failed(app, 'queue', e)
  } finally {
    await app.close()
  }
}

test().catch((e) => {
  console.error(e)
  process.exit(1)
})
