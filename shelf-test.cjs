/** A playlist of three thousand songs in the library: only the rows that can be seen are
    there, but wherever somebody goes there are some, the right ones, and whoever leaves
    comes back to the same one. Nothing of it needs a network. */
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { _electron } = require('playwright-core')
const chinese = require('./test-chinese.cjs')
const failed = require('./test-failed.cjs')

const MANY = 3000

async function test() {
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'maratone-shelf-'))
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + data],
  })
  const p = await app.firstWindow()
  try {
    p.setDefaultTimeout(30000)
    const errors = []
    p.on('pageerror', (e) => errors.push(String(e)))
    await chinese(p)
    const size = (width, height) =>
      app.evaluate(
        ({ BrowserWindow }, [width, height]) => {
          const [win] = BrowserWindow.getAllWindows()
          win.setMinimumSize(1, 1)
          win.setContentSize(width, height)
        },
        [width, height],
      )
    await p.evaluate((many) => {
      const songs = Array.from({ length: many }, (_, i) => ({
        id: i + 1,
        title: '曲目' + i,
        artist: '歌手' + (i % 50),
        artists: [{ id: 1 + (i % 50), name: '歌手' + (i % 50) }],
        album: { id: 1 + (i % 99), name: '专辑' + (i % 99) },
        duration: 200,
        cover: '',
      }))
      const list = { id: -5, name: '很长的歌单', count: many, own: true, songs }
      localStorage.setItem('playlists', JSON.stringify([list]))
      localStorage.setItem('source', 'cloud')
    }, MANY)
    await start(p)

    for (const [name, width, height, type] of [
      ['wide', 1240, 820, 100],
      ['upright', 420, 860, 100],
      ['with large type', 1240, 820, 160],
    ]) {
      await size(width, height)
      await p.evaluate(
        (library) => localStorage.setItem('sizes', JSON.stringify({ library })),
        type,
      )
      await start(p)
      await rail(p, 1)
      await p.locator('.cloud').getByText('很长的歌单').first().click()
      const rows = p.locator('.library > [data-n]')
      await rows.first().waitFor()
      // a row can be higher than the others
      await p.addStyleTag({
        content: '.songrow[data-n$="4"] { min-height: 74px !important }',
      })
      await p.waitForTimeout(900)
      for (const part of [0.9, 0.1, 0.5, 1, 0, 0.63]) {
        const { gap, count, wrong } = await p.evaluate(jump, part)
        assert.ok(gap < 2, `${name}: ${gap} px without rows at ${part}`)
        assert.ok(count < 110, `${name}: ${count} rows at once`)
        assert.deepEqual(wrong, [], name)
      }
      const place = await p.evaluate(seen)
      assert.ok(place.n > 1500 && place.n < 2200, `${name}: at ${place.n}`)
      for (let i = 0; i < 2; i++) {
        await rail(p, 0)
        await p.waitForSelector('.cloud', { state: 'detached' })
        await rail(p, 1)
        await rows.first().waitFor()
        await p.waitForTimeout(900)
        const now = await p.evaluate(seen)
        assert.equal(now.n, place.n, name)
        assert.ok(Math.abs(now.top - place.top) < 2, `${name}: ${now.top}`)
      }
      // nothing is left of a place that the filter has taken away
      await p
        .locator('.cloud .big')
        .getByRole('button', { name: '筛选', exact: true })
        .click()
      const filter = p.getByRole('textbox', { name: '筛选', exact: true })
      await filter.fill('曲目2999')
      await p.waitForFunction(
        () => document.querySelectorAll('.songrow').length === 1,
      )
      await filter.fill('')
      await p.waitForFunction(
        (many) => +document.querySelector('.library').dataset.count === many,
        MANY,
      )
      assert.ok((await p.evaluate(jump, 0.4)).gap < 2, name)
    }

    // what is pressed is what is meant
    const row = p.locator('.library > [data-n]').nth(20)
    const n = await row.getAttribute('data-n')
    await row.locator('button').first().click()
    await p.waitForFunction(
      (title) => document.querySelector('.look.idle h2')?.textContent === title,
      '曲目' + n,
    )
    assert.deepEqual(errors, [])
    console.log('PASS: three thousand songs, and room for them')
  } catch (e) {
    await failed(app, 'shelf', e)
  } finally {
    await app.close()
  }
}
/** From the beginning, with what was kept. */
async function start(p) {
  await p.reload()
  await p.waitForSelector('.opening', { state: 'detached' })
  await p.locator('.rail > button').first().waitFor()
  await p.waitForTimeout(700)
}
const rail = (p, n) =>
  p.evaluate(
    (n) =>
      document.querySelectorAll('.rail:not(.act-copy) > button')[n].click(),
    n,
  )

/** In the page: goes to this part of it, and looks what is there two pictures later. */
async function jump(part) {
  const box = ['.cloud > article', '.cloud']
    .map((q) => document.querySelector(q))
    .find((el) => getComputedStyle(el).overflowY !== 'visible')
  box.scrollTop = box.scrollHeight * part
  for (let i = 0; i < 2; i++)
    await new Promise((done) => requestAnimationFrame(done))
  const all = [...document.querySelectorAll('.library > [data-n]')]
  const place = (el) => el.getBoundingClientRect()
  const list = place(document.querySelector('.library'))
  const from = Math.max(place(box).top, list.top)
  const to = Math.min(place(box).bottom, list.bottom)
  return {
    count: all.length,
    gap: Math.round(
      Math.max(0, place(all[0]).top - from) +
        Math.max(0, to - place(all.at(-1)).bottom),
    ),
    wrong: all
      .filter(
        (el) => el.querySelector('b').textContent !== '曲目' + el.dataset.n,
      )
      .map((el) => el.dataset.n),
  }
}
/** In the page: the first row that is seen, and where it begins. */
function seen() {
  const box = ['.cloud > article', '.cloud']
    .map((q) => document.querySelector(q))
    .find((el) => getComputedStyle(el).overflowY !== 'visible')
  const edge = box.getBoundingClientRect().top
  const row = [...document.querySelectorAll('.library > [data-n]')].find(
    (el) => el.getBoundingClientRect().bottom > edge + 1,
  )
  return {
    n: +row.dataset.n,
    top: row.getBoundingClientRect().top - edge,
  }
}

test().catch((e) => {
  console.error(e)
  process.exit(1)
})
