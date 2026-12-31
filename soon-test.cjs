// The next song is got ready while the one before it still plays: without a pause
// between them even when platform and network dawdle, the right one in every order,
// and never at the cost of the song that is on. An address that has died meanwhile
// is asked for once more, and nobody hears of it.
//
//   node soon-test.cjs [measure]    `measure` only tells how long the silence is
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const chinese = require('./test-chinese.cjs')

const measure = process.argv.includes('measure')
/** what the platform and the way to its files take, in ms */
const SLOW = 600
const LONG = 60

/** Eight songs; the platform refuses the fifth and the sixth. The files come from the
    program itself: Playwright's own answers are not kept for the next <audio>. */
function platform({ session }, [slow, file]) {
  const net = (globalThis.net = {
    asked: [],
    refused: [5, 6],
    /** addresses the files were fetched from, and those that are no good */
    fetched: [],
    dead: [],
  })
  const wait = () => new Promise((done) => setTimeout(done, slow))
  const wav = Buffer.from(file, 'base64')
  session.defaultSession.protocol.handle('https', async (request) => {
    const url = new URL(request.url)
    const name = url.pathname.slice(1) + url.search
    if (url.host !== 'm10.music.126.net')
      return new Response('', { status: 404 })
    net.fetched.push(name)
    await wait()
    if (net.dead.includes(name)) return new Response('', { status: 403 })
    const [, from] = /bytes=(\d+)/.exec(request.headers.get('range')) || []
    const at = +from || 0
    return new Response(wav.subarray(at), {
      status: 206,
      headers: {
        'content-type': 'audio/wav',
        'accept-ranges': 'bytes',
        'content-length': String(wav.length - at),
        'content-range': `bytes ${at}-${wav.length - 1}/${wav.length}`,
      },
    })
  })
  session.fromPartition('persist:netease-web').fetch = async (url, opts) => {
    if (!url.endsWith('player/url/v1')) throw Error('Not asked for here')
    const asked = new URLSearchParams(opts.body)
    const [id] = JSON.parse(asked.get('ids'))
    net.asked.push(id)
    await wait()
    const address = `https://m10.music.126.net/${id}-${net.asked.length}.wav`
    return Response.json({
      data: [
        net.refused.includes(id)
          ? { code: 404, id, url: null }
          : { code: 200, id, url: address, level: asked.get('level') },
      ],
    })
  }
}
function fill([many, long]) {
  const songs = Array.from({ length: many }, (_, i) => ({
    id: i + 1,
    title: '曲目' + (i + 1),
    artist: '歌手',
    artists: [{ id: 1, name: '歌手' }],
    duration: long,
    vip: false,
  }))
  const [song] = songs
  localStorage.setItem('cloud-queue', JSON.stringify(songs))
  localStorage.setItem(
    'cloud-recent',
    JSON.stringify([
      { title: song.title, artist: '歌手', song, position: 0, at: Date.now() },
    ]),
  )
}
/** A quiet tone. */
function tone(seconds) {
  const rate = 22050
  const wav = Buffer.alloc(44 + seconds * rate * 2)
  wav.write('RIFF')
  wav.writeUInt32LE(wav.length - 8, 4)
  wav.write('WAVEfmt ', 8)
  wav.writeUInt32LE(16, 16)
  wav.writeUInt16LE(1, 20)
  wav.writeUInt16LE(1, 22)
  wav.writeUInt32LE(rate, 24)
  wav.writeUInt32LE(rate * 2, 28)
  wav.writeUInt16LE(2, 32)
  wav.writeUInt16LE(16, 34)
  wav.write('data', 36)
  wav.writeUInt32LE(wav.length - 44, 40)
  for (let i = 0; i < seconds * rate; i++)
    wav.writeInt16LE(Math.round(900 * Math.sin(i / 12)), 44 + 2 * i)
  return wav
}

async function test() {
  const box = path.resolve('test-output/soon')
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
    await app.evaluate(platform, [SLOW, tone(LONG).toString('base64')])
    await p.evaluate(fill, [8, LONG])
    // Observe the real preloading element, so a request being sent is not
    // mistaken for media that is ready on a slow runner.
    await p.addInitScript(() => {
      window.preloads = []
      window.Audio = new Proxy(window.Audio, {
        construct(make, args) {
          const audio = Reflect.construct(make, args)
          window.preloads.push(audio)
          return audio
        },
      })
    })
    await p.reload()
    await p.locator('.bay h1', { hasText: '曲目1' }).waitFor()
    await p.evaluate(() => {
      const a = document.querySelector('audio')
      window.silence = []
      let since = 0
      a.addEventListener('ended', () => (since = performance.now()))
      a.addEventListener('playing', () => {
        if (since) window.silence.push(Math.round(performance.now() - since))
        since = 0
      })
    })
    const button = (name) =>
      p.locator('.deck').getByRole('button', { name, exact: true })
    const title = () => p.textContent('.bay h1')
    const called = (n) =>
      p.waitForFunction(
        (name) => document.querySelector('.bay h1').textContent === name,
        '曲目' + n,
      )
    const plays = (from = 0) =>
      p.waitForFunction((from) => {
        const a = document.querySelector('audio')
        return !a.paused && !a.error && a.currentTime > from + 0.2
      }, from)
    /** so long before the end of the song */
    const near = (left) =>
      p.evaluate((left) => {
        const a = document.querySelector('audio')
        a.currentTime = a.duration - left
      }, left)
    /** the songs whose address was asked for */
    const net = () => app.evaluate(() => globalThis.net.asked)
    const fetched = () => app.evaluate(() => globalThis.net.fetched)
    const until = async (what, f) => {
      for (const end = Date.now() + (process.env.CI ? 60000 : 12000); ; ) {
        if (await f()) return
        assert(Date.now() < end, what)
        await p.waitForTimeout(50)
      }
    }
    /** the answer for the next song is there, and its beginning */
    const loaded = (n) =>
      p.waitForFunction(
        (n) => window.preloads.some((a) =>
          new URL(a.currentSrc || a.src || location.href).pathname.startsWith('/' + n + '-') &&
          a.readyState >= HTMLMediaElement.HAVE_FUTURE_DATA &&
          a.buffered.length > 0),
        n,
      )
    const last = () => p.evaluate(() => window.silence.at(-1))

    await button('播放').click()
    await called(1)
    await plays()
    if (measure) {
      for (let n = 2; n < 5; n++) {
        await near(5)
        await called(n)
        await plays()
      }
      console.log(
        `silence between songs, ${SLOW} ms for every answer:`,
        await p.evaluate(() => window.silence.join(', ')),
        'ms',
      )
      return
    }

    // not before it is time
    await p.waitForTimeout(1500)
    assert.deepEqual(await net(), [1])
    // near the end the next one is asked for, once, and its beginning is loaded
    await near(6)
    await loaded(2)
    assert.equal(await title(), '曲目1')
    assert.deepEqual(await net(), [1, 2])
    await called(2)
    await plays()
    const gap = await last()
    assert(gap < SLOW, 'no waiting between two songs: ' + gap)
    assert.deepEqual(await net(), [1, 2], 'and it is not asked for twice')
    assert.equal(
      (await fetched()).filter((name) => name.startsWith('2-')).length,
      1,
      'nor loaded twice',
    )

    // it has died meanwhile: a new address, and not a word
    await near(5)
    await loaded(3)
    const old = (await fetched()).at(-1)
    await app.evaluate((_, dead) => globalThis.net.dead.push(dead), old + '?dead')
    await p.evaluate(() => {
      window.said = []
      new MutationObserver(() => {
        const text = document.querySelector('.deck output')?.textContent
        if (text) window.said.push(text)
      }).observe(document.querySelector('.deck'), {
        childList: true,
        subtree: true,
        characterData: true,
      })
      // for the player the address is no good; what it loaded early would hide that
      const a = document.querySelector('audio')
      const { set } = Object.getOwnPropertyDescriptor(
        HTMLMediaElement.prototype,
        'src',
      )
      Object.defineProperty(a, 'src', {
        configurable: true,
        set(url) {
          delete a.src
          set.call(a, url + '?dead')
        },
      })
    })
    await called(3)
    await plays()
    assert.deepEqual(await net(), [1, 2, 3, 3])
    assert((await fetched()).includes(old + '?dead'), 'the dead one was tried')
    assert.deepEqual(
      (await p.evaluate(() => window.said)).filter((t) => !/正在/.test(t)),
      [],
    )

    // the queue is changed at the last moment: the song that comes now is played
    await near(12)
    await loaded(4)
    await p.click('.tally-queue')
    await p.locator('.list > .active + button').focus()
    await p.keyboard.press('Delete')
    await p.waitForFunction(
      () => document.querySelector('.tally-queue b').textContent === '03/07',
    )
    // 5 and 6 are refused, which is known before it is time: 7 follows at once
    await loaded(7)
    // Only the playable song should reset the main media element. The two
    // cached refusals must not stop and reload it before the next track.
    await p.evaluate(() => {
      const audio = document.querySelector('audio')
      const load = audio.load
      window.clears = 0
      audio.load = function () {
        if (!this.hasAttribute('src')) window.clears++
        return load.call(this)
      }
    })
    await called(7)
    await plays()
    assert.equal(await p.evaluate(() => window.clears), 1, 'one media reset')
    const over = await last()
    assert(over < SLOW, 'refused songs are passed over in time: ' + over)
    assert.deepEqual(await net(), [1, 2, 3, 3, 4, 5, 6, 7])

    // paused near the end: nothing is asked for
    await button('暂停').click()
    await near(5)
    await p.waitForTimeout(1000)
    assert.equal((await net()).length, 8)

    // in random order it is the one that comes
    const turn = p.locator('.mode')
    const way = async (name) => {
      while (!(await turn.innerText()).includes(name)) await turn.click()
    }
    // Paused this near the end, the song asks for the next one as soon as it goes on,
    // and a slow computer does that before random order is chosen: what was asked
    // for in order would be counted as this round's. So it starts where nothing is
    // asked for yet.
    await p.evaluate(() => (document.querySelector('audio').currentTime = 0))
    await way('随机播放')
    await button('播放').click()
    for (let i = 0; i < 3; i++) {
      const [before, n] = [await title(), (await net()).length]
      await near(6)
      await until('a song is got ready', async () => (await net()).length > n)
      await p.waitForFunction(
        (before) => document.querySelector('.bay h1').textContent !== before,
        before,
      )
      await plays()
      const all = (await net()).slice(n)
      assert.equal(await title(), '曲目' + all.at(-1), 'the one that was ready')
      assert.equal(new Set(all).size, all.length, all.join())
    }

    // the same song over and over needs no other
    await way('单曲循环')
    const count = (await net()).length
    await near(3)
    await p.waitForTimeout(1500)
    assert.equal((await net()).length, count)

    assert.deepEqual(errors, [])
    console.log(
      `PASS: the next song is ready in time (${gap} ms of silence, ${over} ms past refused songs)`,
    )
  } catch (e) {
    console.log(errors, await app.evaluate(() => globalThis.net?.asked))
    await failed(app, 'soon', e)
  } finally {
    await app.close()
  }
}

test().catch((e) => {
  console.error(e)
  process.exit(1)
})
