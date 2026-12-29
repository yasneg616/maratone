// The network goes and comes back: the start page is fetched by itself, a song that
// broke off goes on where it was, and nothing plays that somebody has paused since.
// After a long pause the song's address is fetched anew before it goes on.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const chinese = require('./test-chinese.cjs')

/** An account with one playlist, for as long as there is a network. */
function account({ session }) {
  const ids = [1, 2, 3, 4]
  const song = (id) => ({
    id,
    name: '曲目' + id,
    ar: [{ name: '歌手' }],
    dt: 60000,
  })
  const answers = {
    'account/get': { code: 200, profile: { userId: 7, nickname: '测试' } },
    'user/playlist': {
      playlist: [
        {
          id: 42,
          name: '账号喜欢',
          creator: { userId: 7 },
          specialType: 5,
          trackCount: ids.length,
        },
      ],
    },
    'playlist/detail': {
      playlist: {
        trackIds: ids.map((id) => ({ id })),
        tracks: ids.map(song),
      },
    },
  }
  const net = (globalThis.net = { up: false, songs: 0, asked: 0 })
  session.fromPartition('persist:netease-web').fetch = async (url, opts) => {
    net.asked++
    if (!net.up) throw Error('net::ERR_INTERNET_DISCONNECTED')
    if (url.endsWith('player/url/v1')) {
      net.songs++
      const asked = new URLSearchParams(opts.body)
      const [id] = JSON.parse(asked.get('ids'))
      const level = asked.get('level')
      // a new address every time, as the platforms give them
      const address = `https://m10.music.126.net/${id}-${net.songs}.wav`
      return Response.json({
        data: [{ code: 200, id, url: address, level, br: 999000 }],
      })
    }
    const name = Object.keys(answers).find((name) => url.endsWith(name))
    if (!name) throw Error('Not asked for here')
    return Response.json(answers[name])
  }
}

/** A minute of a quiet tone. */
function minute() {
  const rate = 22050
  const wav = Buffer.alloc(44 + 60 * rate * 2)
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
  for (let i = 0; i < 60 * rate; i++)
    wav.writeInt16LE(Math.round(900 * Math.sin(i / 12)), 44 + 2 * i)
  return wav
}

async function test() {
  const box = path.resolve('test-output/network')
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
    await app.evaluate(account)
    const wav = minute()
    let sound = true
    await p.route('https://m10.music.126.net/**', (r) => {
      if (!sound) return r.abort('internetdisconnected')
      const [, from] = /bytes=(\d+)/.exec(r.request().headers().range) || []
      const at = +from || 0
      r.fulfill({
        status: 206,
        contentType: 'audio/wav',
        headers: {
          'accept-ranges': 'bytes',
          'content-range': `bytes ${at}-${wav.length - 1}/${wav.length}`,
        },
        body: wav.subarray(at),
      })
    })
    const button = (name) =>
      p.locator('.deck').getByRole('button', { name, exact: true })
    const said = (text) =>
      p.waitForFunction(
        (text) =>
          text
            ? document.querySelector('.deck output')?.textContent.includes(text)
            : !document.querySelector('.deck output'),
        text,
      )
    const called = (name) =>
      p.waitForFunction(
        (name) => document.querySelector('.bay h1').textContent === name,
        name,
      )
    const net = (up) =>
      app.evaluate((_, up) => void (globalThis.net.up = up), up)
    const back = async () => {
      sound = true
      await net(true)
      await p.evaluate(() => window.dispatchEvent(new Event('online')))
    }
    const heard = () =>
      p.evaluate(() => {
        const { currentTime, paused, error } = document.querySelector('audio')
        return { at: currentTime, on: !paused && !error }
      })
    const plays = (from) =>
      p.waitForFunction((from) => {
        const a = document.querySelector('audio')
        return !a.paused && !a.error && a.currentTime > from + 0.3
      }, from)
    /** What the browser does itself after half a minute without an answer. */
    const breaks = async () => {
      sound = false
      await net(false)
      await p.evaluate(() => {
        const a = document.querySelector('audio')
        const at = a.currentTime
        const error = Object.create(MediaError.prototype, {
          code: { value: 2 },
          message: { value: 'net::ERR_INTERNET_DISCONNECTED' },
        })
        for (const [name, value] of Object.entries({ error, currentTime: at }))
          Object.defineProperty(a, name, { configurable: true, value })
        // with the next address it is as good as new
        const { set } = Object.getOwnPropertyDescriptor(
          HTMLMediaElement.prototype,
          'src',
        )
        const remove = a.removeAttribute
        const mend = () => {
          delete a.error
          delete a.currentTime
          delete a.src
          delete a.removeAttribute
        }
        Object.defineProperty(a, 'src', {
          configurable: true,
          set(url) {
            mend()
            set.call(a, url)
          },
        })
        a.removeAttribute = (name) => {
          mend()
          remove.call(a, name)
        }
        a.dispatchEvent(new Event('error'))
      })
    }

    // started without a network: what is on this computer, and then the start page
    await p.reload()
    await said('现在没有网络，只能播放本机的音乐。')
    assert.notEqual(await p.textContent('.bay h1'), '曲目1')
    await back()
    await called('曲目1')
    await said('')
    // the account is known as well
    await p.locator('.heart button:enabled').first().waitFor()
    await p.waitForFunction(
      () => document.querySelector('.tally-queue b').textContent === '01/04',
    )

    // in the middle of a song
    await button('播放').click()
    await plays(1)
    await breaks()
    await said('网络不通，恢复后会自动接着播放。')
    const { at } = await heard()
    // it is no pause, and nothing moves on the screen
    await button('暂停').waitFor()
    assert.equal(await p.locator('.deck.live').count(), 0)
    await p.screenshot({ path: 'test-output/network-gone.png' })
    // it tries by itself while the network is still away, and says the same
    const asked = () => app.evaluate(() => globalThis.net.asked)
    const before = await asked()
    while ((await asked()) === before) await p.waitForTimeout(100)
    await said('网络不通，恢复后会自动接着播放。')
    await button('暂停').waitFor()
    await back()
    await plays(at)
    assert((await heard()).at < at + 4, 'it goes on where it was')
    await said('')
    await called('曲目1')

    // the next song, asked for without a network
    await net(false)
    await button('下一首').click()
    await called('曲目2')
    await said('网络不通，恢复后会自动接着播放。')
    await back()
    await plays(0)
    await said('')

    // paused while the network is away: it stays paused, and goes on by the key
    await plays(1)
    await breaks()
    await said('网络不通，恢复后会自动接着播放。')
    const stood = (await heard()).at
    await button('暂停').click()
    await button('播放').waitFor()
    await said('')
    await back()
    await p.waitForTimeout(3500)
    assert.equal((await heard()).on, false, 'it was paused')
    await button('播放').click()
    await plays(stood)
    assert((await heard()).at < stood + 4, 'by the key it goes on there too')

    // another song is chosen meanwhile: only that one is heard
    await breaks()
    await said('网络不通，恢复后会自动接着播放。')
    await net(true)
    sound = true
    await button('下一首').click()
    await called('曲目3')
    await plays(0)
    await p.evaluate(() => window.dispatchEvent(new Event('online')))
    await p.waitForTimeout(1500)
    await called('曲目3')
    await plays(1)

    // paused for long: the address is asked for anew before it goes on, so the sound
    // does not break off once what was loaded before is heard (#28)
    const songs = () => app.evaluate(() => globalThis.net.songs)
    await button('暂停').click()
    await button('播放').waitFor()
    const rested = (await heard()).at
    let had = await songs()
    await button('播放').click()
    await plays(rested)
    assert.equal(await songs(), had, 'a short pause keeps the address')
    await button('暂停').click()
    await button('播放').waitFor()
    const later = (await heard()).at
    had = await songs()
    // the clock goes on four minutes for as long as the key is pressed
    await p.evaluate(() => {
      const now = (window.realNow = Date.now)
      Date.now = () => now() + 4 * 60000
    })
    await button('播放').click()
    await p.evaluate(() => void (Date.now = window.realNow))
    await plays(later)
    assert((await songs()) > had, 'after a long pause it is asked for anew')
    assert((await heard()).at < later + 4, 'it goes on where it was')
    await said('')
    await called('曲目3')

    // the song arrives too slowly for 无损: after some stops it is said, and a lower one
    // goes on at the same place
    await p.selectOption('select[aria-label=音质]', 'lossless')
    await p.waitForTimeout(400)
    await plays((await heard()).at + 1.6)
    const stops = async (n) => {
      for (let i = 0; i < n; i++)
        await p.evaluate(async () => {
          const a = document.querySelector('audio')
          a.dispatchEvent(new Event('waiting'))
          await new Promise((done) => setTimeout(done, 320))
          a.dispatchEvent(new Event('playing'))
        })
    }
    await stops(2)
    assert.equal(await p.locator('.deck output').count(), 0)
    await stops(1)
    await said('歌曲传得太慢')
    await p.screenshot({ path: 'test-output/network-slow.png' })
    const place = (await heard()).at
    await p.getByRole('button', { name: '改用：极高' }).click()
    await said('')
    await p.waitForFunction(() =>
      document.querySelector('.quality').textContent.includes('实际 极高'),
    )
    await plays(place)
    assert((await heard()).at < place + 5, 'it goes on where it was')
    assert.match(
      await p.evaluate(() => localStorage.getItem('steps')),
      /sound broke off 3 times, 1\.\d s, lossless 999 kbps/,
    )
    // whoever does not want to know is not told again
    await plays((await heard()).at + 1.6)
    await stops(3)
    await said('歌曲传得太慢')
    await p
      .locator('.deck output')
      .getByRole('button', { name: '关闭' })
      .click()
    await stops(3)
    await said('')

    // what the platform refuses is no matter of the network
    await app.evaluate(({ session }) => {
      session.fromPartition('persist:netease-web').fetch = async () =>
        Response.json({ code: 400 }, { status: 400 })
    })
    await button('下一首').click()
    await said('音源失败，请重试')
    await button('播放').waitFor()
    assert.deepEqual(errors, [])
    console.log('PASS: the network goes and comes')
  } catch (e) {
    console.log(errors)
    await failed(app, 'network', e)
  } finally {
    await app.close()
  }
}

test().catch((e) => {
  console.error(e)
  process.exit(1)
})
