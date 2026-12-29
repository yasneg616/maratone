// What native/controls.js and native/panels.js read on Apple's website and do
// there, on a page made for it at Apple's address: no request leaves the computer,
// and no account is needed. The page behaves as the real one was seen to behave.
// The words of Spotify are at the end, on a page built as its own program builds it.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const { chromium } = require('playwright-core')

const ORIGIN = 'https://music.apple.com'
const controls = fs.readFileSync('native/controls.js', 'utf8')
const panels = fs.readFileSync('native/panels.js', 'utf8')
const places = fs.readFileSync('native/places.json').toString('base64')

function website() {
  // what Apple's own player says, in full seconds; the tests change it
  window.kit = {
    isAuthorized: true,
    previewOnly: false,
    nowPlayingItem: null,
    currentPlaybackTime: 0,
    currentPlaybackDuration: 0,
    seekToTime: (time) => (window.sought = time),
  }
  window.MusicKit = { getInstance: () => window.kit }
  /** An element for sound that only says what it is told to say. */
  window.sound = (id, values) => {
    const el = document.getElementById(id) || document.createElement('audio')
    el.id = id
    el.told = { currentTime: 0, duration: 0, paused: false, ...values }
    for (const key of Object.keys(el.told))
      Object.defineProperty(el, key, {
        configurable: true,
        get: () => el.told[key],
        set: (value) => (el.told[key] = value),
      })
    document.body.append(el)
    return el
  }
}

const parts = {
  /** A subscriber from the US on the Chinese page, which has samples for them. */
  async region({ open, read, went }) {
    let page = await open('/cn/home', { own: 'us', previewOnly: true })
    assert.equal(await read(page), null)
    await page.waitForURL(ORIGIN + '/us/home')
    await page.evaluate(() => (kit.previewOnly = false))
    assert.equal((await read(page)).away, undefined)
    assert.deepEqual(went(), ['/cn/home', '/us/home'])

    // sent back by Apple: it is said, and not tried for ever
    page = await open('/cn/home', { own: 'jp', previewOnly: true, back: true })
    assert.equal(await read(page), null)
    await page.waitForURL(ORIGIN + '/cn/home?back')
    for (let i = 0; i < 3; i++) assert.equal((await read(page)).away, 'jp')
    assert.deepEqual(went(), ['/cn/home', '/jp/home', '/cn/home?back'])

    // whoever hears whole songs, or is not signed in, stays where they are
    for (const state of [
      { own: 'us', previewOnly: false },
      { own: 'us', previewOnly: true, isAuthorized: false },
      { own: 'cn', previewOnly: true },
    ]) {
      page = await open('/cn/home', state)
      assert.equal((await read(page)).away, undefined)
      assert.deepEqual(went(), ['/cn/home'])
    }
  },

  /** Whole songs lie one behind the other in one element. */
  async clock({ open, read }) {
    const page = await open('/cn/home')
    await page.evaluate(() => {
      sound('apple-music-player', { currentTime: 300.4, duration: 510.9 })
      window.mseBuffer = { currentTimestampOffset: 271 }
      kit.nowPlayingItem = { playbackDuration: 243667 }
      kit.currentPlaybackTime = 29
      kit.currentPlaybackDuration = 243
    })
    let now = await read(page)
    assert.ok(Math.abs(now.position - 29.4) < 0.01, now.position)
    assert.equal(now.duration, 243.667)
    // the part that is not there yet is fetched by Apple's player only
    await read(page, 'seek', 6000)
    assert.ok(Math.abs((await page.evaluate(() => sought)) - 146.2) < 0.01)
    assert.equal(
      await page.evaluate(
        () => document.getElementById('apple-music-player').currentTime,
      ),
      300.4,
    )
    // the page does not have to say where the song begins
    await page.evaluate(() => delete window.mseBuffer)
    assert.equal((await read(page)).position, 29)
    await page.evaluate(() => {
      document.getElementById('apple-music-player').currentTime = 301.2
    })
    now = await read(page)
    assert.ok(Math.abs(now.position - 29.8) < 0.01, now.position)

    // a sample is a file of its own
    await page.evaluate(() => {
      sound('apple-music-player', { currentTime: 4.5, duration: 30 })
      kit.nowPlayingItem = { playbackType: 1, playbackDuration: 200000 }
      kit.currentPlaybackTime = 4
      kit.currentPlaybackDuration = 30
    })
    now = await read(page)
    assert.deepEqual([now.position, now.duration, now.sample], [4.5, 30, true])

    // a station has no end
    await page.evaluate(() => {
      sound('apple-music-player', { currentTime: 900, duration: Infinity })
      kit.nowPlayingItem = { playbackType: 3 }
      kit.currentPlaybackTime = 900
      kit.currentPlaybackDuration = 0
    })
    now = await read(page)
    assert.deepEqual([now.position, now.duration], [900, 0])
    assert.ok(!now.sample)

    // nothing chosen yet
    await page.evaluate(() => {
      document.getElementById('apple-music-player').remove()
      kit.nowPlayingItem = null
    })
    now = await read(page)
    assert.deepEqual([now.position, now.duration, now.playing], [0, 0, false])
  },

  /** Videos and stations have an element beside the one for songs. */
  async elements({ open, read }) {
    const page = await open('/cn/home')
    const playing = (id) =>
      page.evaluate((id) => {
        for (const el of document.querySelectorAll('audio'))
          el.paused = el.id !== id
      }, id)
    await page.evaluate(() => {
      sound('other', { currentTime: 1, duration: 9 })
      sound('apple-music-player', { currentTime: 10, duration: 100 })
      sound('apple-music-video', { currentTime: 20, duration: 200 })
    })
    await playing('apple-music-video')
    assert.equal((await read(page)).duration, 200)
    // paused, it is still the one that is meant
    await playing()
    assert.equal((await read(page)).duration, 200)
    await playing('apple-music-player')
    assert.equal((await read(page)).duration, 100)
  },

  async lyrics({ open, read }) {
    const page = await open('/cn/home')
    await page.evaluate(() => {
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'Song' })
      const inside = (tag, parent) => {
        const el = parent.appendChild(document.createElement(tag))
        return el.attachShadow({ mode: 'open' })
      }
      const button = document.body.appendChild(document.createElement('button'))
      button.dataset.testid = 'lyrics-button'
      button.ariaPressed = 'false'
      button.textContent = '歌词'
      button.onclick = () => {
        button.ariaPressed = 'true'
        const all = inside(
          'amp-lyrics-display-time-synced',
          inside('amp-lyrics', document.body),
        )
        for (const text of ['One', 'Two', '', 'Four']) {
          const line = inside('amp-lyrics-display-synced-line', all)
          line.innerHTML =
            '<button class="line"><span class="primary-vocals"></span><i>x</i></button>'
          line.querySelector('span').textContent = text
          line.firstChild.lastChild.textContent = text && 'x'
          line.firstChild.onclick = () => (window.pressed = text)
          line.host.toggleAttribute('is-current', text === 'Two')
        }
      }
      const full = document.body.appendChild(document.createElement('button'))
      full.dataset.testid = 'lyrics-fullscreen-button'
      full.ariaLabel = '歌词'
      full.onclick = () => (window.full = true)
    })
    await read(page, 'lyrics', 1)
    const { lines } = await read(page)
    assert.deepEqual(
      lines.map((l) => [l.text, l.active, l.seek]),
      [
        ['One', false, true],
        ['Two', true, true],
        // the third one has no words yet
        ['Four', false, true],
      ],
    )
    // the short question between two readings
    const sung = () => page.evaluate(() => window.__signalMusic.sung())
    assert.equal(await sung(), 1)
    await page.evaluate(() => {
      const [now] = document
        .querySelector('amp-lyrics')
        .shadowRoot.querySelector('amp-lyrics-display-time-synced')
        .shadowRoot.querySelectorAll('[is-current]')
      now.removeAttribute('is-current')
    })
    assert.equal(await sung(), -1)
    await read(page, 'line', 2)
    assert.equal(await page.evaluate(() => pressed), 'Four')
    assert.equal(await page.evaluate(() => window.full), undefined)
  },

  /** Spotify names what it draws anew with every version, and says nowhere which line
      is sung: only that one looks like no other. */
  async spotify({ open, read }) {
    const page = await open('/', { at: 'https://open.spotify.com' })
    await page.evaluate(() => {
      window.song = (title) =>
        (navigator.mediaSession.metadata = new MediaMetadata({ title }))
      song('Song')
      document.body.innerHTML =
        '<button data-testid="lyrics-button" aria-pressed="false" aria-label="Lyrics" disabled></button>' +
        '<aside id="card"></aside><main></main>'
      const button = document.querySelector('button')
      const line = (text, kind) =>
        `<div dir="auto" class="MFEBmMwU ${kind}${text ? '' : ' JraMqx9Z'}" data-testid="lyrics-line"><div class="tUO1">${text}</div></div>`
      const words = ['', '', 'One', 'Two', '♪', 'Two', '', 'End']
      /** beside the song: a few lines that do not move */
      document.querySelector('#card').innerHTML = words
        .slice(2, 5)
        .map((text) => line(text, 'D1vLEbYv wPtOEa61'))
        .join('')
      window.sing = (now) =>
        (document.querySelector('main').innerHTML =
          '<div>' +
          words
            .map((text, i) =>
              line(
                text,
                now === undefined
                  ? 'D1vLEbYv'
                  : i < now
                    ? 'NToFVceZ'
                    : i === now
                      ? 'xp5WpqjB'
                      : 'tixQoLB1',
              ),
            )
            .join('') +
          '<div class="OO5v">Lyrics provided by nobody</div></div>')
      window.presses = 0
      button.onclick = () => {
        presses++
        const on = button.ariaPressed !== 'true'
        button.ariaPressed = String(on)
        if (on) sing(3)
        else document.querySelector('main').innerHTML = ''
      }
    })
    const active = async () => {
      const { lines } = await read(page)
      const at = lines.findIndex((l) => l.active)
      const { sung } = await page.evaluate(() => ({
        sung: window.__signalMusic.sung?.(),
      }))
      if (sung !== undefined) assert.equal(sung, at)
      return at
    }
    // the button cannot be pressed yet; as soon as it can, the words come
    await read(page, 'lyrics', 1)
    assert.equal(await active(), -1)
    await page.evaluate(
      () => void (document.querySelector('button').disabled = false),
    )
    await read(page)
    assert.equal(await page.evaluate(() => presses), 1)
    assert.equal(await active(), 3)
    assert.equal((await read(page)).lines.length, 8)
    // wherever it is, on a line without words and at both ends as well
    for (const at of [0, 1, 2, 4, 5, 6, 7]) {
      await page.evaluate((at) => sing(at), at)
      assert.equal(await active(), at, 'line ' + at)
    }
    // before the first one, and where nobody knows the time
    for (const at of [-1, undefined]) {
      await page.evaluate((at) => sing(at), at)
      assert.equal(await active(), -1)
    }
    // Shut by something else, it is opened again: a moment later, and three times
    // for a song at most.
    const shut = () =>
      page.evaluate(() => {
        document.querySelector('button').ariaPressed = 'false'
        document.querySelector('main').innerHTML = ''
      })
    const later = () =>
      page.evaluate(() => void (window.__signalMusic.asked.at = 0))
    await shut()
    await read(page)
    assert.equal(await page.evaluate(() => presses), 1)
    for (let i = 0; i < 4; i++) {
      await later()
      await read(page)
      await shut()
    }
    assert.equal(await page.evaluate(() => presses), 3)
    await page.evaluate(() => song('Another'))
    await read(page)
    assert.equal(await page.evaluate(() => presses), 4)
    // not wanted any more: shut once, and it stays so
    await read(page, 'lyrics', 0)
    await later()
    await read(page)
    assert.equal(await page.evaluate(() => presses), 5)
    assert.deepEqual((await read(page)).lines, [])
    // for the desktop's line: not while something else is looked for on the page
    await page.evaluate(() => (window.__signalMusic.scan = 'songs'))
    await read(page, 'lyrics', 2)
    assert.equal(await page.evaluate(() => presses), 5)
  },

  /** An account's playlists at Spotify, in every view that the sidebar has: only the
      one with the covers has links. Built as its own program builds them. */
  async playlists({ open, read }) {
    const page = await open('/', { at: 'https://open.spotify.com' })
    await page.evaluate(() => {
      document.body.innerHTML =
        '<div id="Desktop_LeftSidebar_Id"><nav><div class="box" style="height:300px;overflow-y:auto"><div class="all" style="position:relative"></div></div></nav></div>' +
        '<main><div role="group" aria-labelledby="listrow-title-spotify:playlist:shown"><p id="listrow-title-spotify:playlist:shown">Not mine</p></div></main>'
      window.opened = []
      const uri = (kind, id) => `spotify:${kind}:${id}`
      /** one row of the list; `key`: what a press goes to */
      window.row = ({ id, name, kind = 'playlist', key = 'button', art }) => {
        const is = `listrow-title-${uri(kind, id)}`
        const row = document.createElement('div')
        row.setAttribute('role', 'listitem')
        row.innerHTML =
          `<div role="group" aria-labelledby="${is}" data-encore-id="listRow">` +
          (key === 'button'
            ? `<div role="button" tabindex="0" aria-labelledby="${is} listrow-subtitle-${uri(kind, id)}"></div>`
            : '<div data-testid="mouse-only-link"></div>') +
          `<img src="https://i.scdn.co/image/${id}"${art ? ` alt="${art}"` : ''}>` +
          (name
            ? `<p id="${is}">${name}</p><p id="listrow-subtitle-${uri(kind, id)}">Playlist · me</p>`
            : '') +
          '</div>'
        row.querySelector('[role=button],[data-testid]').onclick = () =>
          opened.push(id)
        return row
      }
      window.card = ({ id, name }) => {
        const row = document.createElement('div')
        row.setAttribute('role', 'listitem')
        row.innerHTML = `<a href="/playlist/${id}"><img src="https://i.scdn.co/image/${id}"><span>${name}</span></a>`
        row.querySelector('a').onclick = (e) => {
          e.preventDefault()
          opened.push('card ' + id)
        }
        return row
      }
      window.fill = (rows) =>
        document.querySelector('.all').replaceChildren(...rows)
      fill([
        row({ id: 'one1', name: '跑步 ⚡' }),
        row({ id: 'alb', name: 'An album', kind: 'album' }),
        row({ id: 'two2', name: 'Two', key: 'mouse' }),
        row({ id: 'bare' }),
        row({ id: 'art4', art: 'By its cover' }),
      ])
    })
    const lists = async (...how) =>
      (await read(page, ...how)).entries.filter((e) => e.kind === 'library')
    const first = await lists()
    assert.deepEqual(
      first.map((e) => [e.title, e.image, e.disabled]),
      [
        ['跑步 ⚡', 'https://i.scdn.co/image/one1', false],
        ['Two', 'https://i.scdn.co/image/two2', false],
        ['By its cover', 'https://i.scdn.co/image/art4', false],
      ],
    )
    for (const { id } of first) await read(page, 'pick', id)
    assert.deepEqual(await page.evaluate(() => opened.splice(0)), [
      'one1',
      'two2',
      'art4',
    ])
    // the covers' view: the same playlists, and the same numbers here
    await page.evaluate(() =>
      fill([
        card({ id: 'one1', name: '跑步 ⚡' }),
        card({ id: 'two2', name: 'Two' }),
      ]),
    )
    const cards = await lists('sync', 1)
    assert.deepEqual(
      cards.map((e) => [e.id, e.title]),
      first.slice(0, 2).map((e) => [e.id, e.title]),
    )
    await read(page, 'pick', cards[1].id)
    assert.deepEqual(await page.evaluate(() => opened.splice(0)), ['card two2'])
    // of a long list only the rows in sight are there
    await page.evaluate(() => {
      const box = document.querySelector('.box')
      const all = document.querySelector('.all')
      all.style.height = 150 * 50 + 'px'
      const draw = () => {
        const from = Math.floor(box.scrollTop / 50)
        fill(
          Array.from({ length: Math.min(8, 150 - from) }, (_, k) => {
            const el = row({ id: 'n' + (from + k), name: 'List ' + (from + k) })
            el.style.cssText = `position:absolute;top:${(from + k) * 50}px;height:50px`
            return el
          }),
        )
      }
      box.addEventListener('scroll', draw)
      draw()
    })
    let long = await lists('sync', 1)
    for (let i = 0; long.length < 150 && i < 80; i++) {
      await page.waitForTimeout(30)
      long = await lists()
    }
    assert.equal(long.length, 150)
    const far = long.find((e) => e.title === 'List 3')
    await read(page, 'pick', far.id)
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(30)
      await read(page)
    }
    assert.deepEqual(await page.evaluate(() => opened), ['n3'])
  },

  /** What is repaired without a new version: only selectors, only for what is known. */
  async repairs({ open, read }) {
    const { clean } = require('./desktop/places.cjs')
    const page = await open('/', { at: 'https://open.spotify.com' })
    await page.evaluate(() => {
      window.presses = 0
      document.body.innerHTML =
        '<button data-testid="skip-it">Next</button><button data-testid="control-button-playpause" aria-label="Play"></button>'
      document.querySelector('button').onclick = () => presses++
    })
    const send = (spotify, format = 1) => {
      const all = clean(JSON.stringify({ format, spotify }))
      return all ? Buffer.from(JSON.stringify(all)).toString('base64') : ''
    }
    assert.equal((await read(page)).next, false)
    const good = send({ next: ['[data-testid=skip-it]'] })
    assert.equal((await read(page, 'next', 0, good)).next, true)
    assert.equal(await page.evaluate(() => presses), 1)
    // what is no selector, and what is not known, changes nothing
    const odd = send({
      next: ['[data-testid=skip-it]', 'alert(1)//'],
      toggle: ['<img onerror=x>'],
      command: ['body'],
      constructor: ['body'],
    })
    const now = await read(page, 'read', 0, odd)
    assert.deepEqual([now.next, now.toggle], [false, true])
    for (const text of ['x', '{}', '{"format":2,"spotify":{}}', '[]', 7])
      assert.equal(clean(text), undefined)
    assert.equal(clean('x'.repeat(50000)), undefined)
    assert.deepEqual(
      clean('{"format":1,"spotify":{"a":["b"],"c":"d","e":[1],"f g":["h"]}}'),
      { spotify: { a: ['b'] }, apple: {} },
    )
    // the daily look at the website (native/look.cjs)
    const { marks, programs, gone } = require('./native/look.cjs')
    const some = {
      next: ['[data-testid=a-b]', 'nav [data-testid=c]'],
      x: ['nav', '#old'],
    }
    assert.deepEqual(marks(some), { next: [['a-b'], ['c']] })
    assert.deepEqual(gone(some, ['"data-testid":"c"']), [])
    assert.deepEqual(gone(some, ['nothing']), ['next: a-b, c'])
    const many = (value) =>
      '{' +
      Array.from({ length: 30 }, (_, i) => i + ':"' + value(i) + '"') +
      '}'
    const files = programs(
      '<script src="https://x/web-player/web-player.0123abcd.js">',
      many((i) => 'part-' + i) +
        many((i) => String(i).padStart(8, '0')) +
        many((i) => 'css-' + i),
    )
    assert.equal(files.length, 31)
    assert.equal(files[0], 'web-player.0123abcd.js')
    assert.equal(files[8], 'part-7.00000007.js')
    // and the file itself is one that is taken
    const own = JSON.parse(fs.readFileSync('native/places.json', 'utf8'))
    const kept = clean(fs.readFileSync('native/places.json', 'utf8'))
    assert.deepEqual(kept, { spotify: own.spotify, apple: own.apple })
    // what another version fetched stands in the way of nothing: it is asked for anew,
    // and once this version has it, it is taken at once and not asked for that day (#26)
    const { repairs } = require('./desktop/places.cjs')
    const where = require('node:path')
    const temp = require('node:os').tmpdir()
    const made = (name) =>
      JSON.stringify({ format: 1, spotify: { song: [name] } })
    const asked = []
    const given = []
    const take = (text) =>
      given.push(JSON.parse(Buffer.from(text, 'base64')).spotify.song[0])
    const ways = (folder) => ({
      folder,
      version: '0.8.13',
      fetch: async (url) => {
        asked.push(url)
        return new Response(made('.new'))
      },
    })
    const folders = []
    try {
      // as the versions before this one left it, and as one of them leaves it now
      for (const before of [undefined, '0.8.12']) {
        const folder = fs.mkdtempSync(where.join(temp, 'places-'))
        folders.push(folder)
        const file = where.join(folder, 'places.json')
        fs.writeFileSync(file, made('.old'))
        if (before) fs.writeFileSync(file + '.version', before)
        given.length = asked.length = 0
        await repairs(take, ways(folder))
        assert.deepEqual(given, ['.new'])
        assert.equal(asked.length, 1)
        assert.equal(fs.readFileSync(file + '.version', 'utf8'), '0.8.13')
      }
      given.length = asked.length = 0
      await repairs(take, ways(folders[1]))
      assert.deepEqual(given, ['.new'])
      assert.equal(asked.length, 0)
    } finally {
      for (const f of folders) fs.rmSync(f, { recursive: true, force: true })
    }
  },

  async page({ open, read }) {
    const page = await open('/cn/home')
    await page.evaluate(() => {
      navigator.mediaSession.metadata = new MediaMetadata({ title: 'Song' })
      document.body.innerHTML =
        '<a href="/cn/library/songs">Library</a>' +
        '<div data-testid="player-lcd"><button data-testid="favorite-button" aria-label="喜爱"></button></div>' +
        '<iframe src="/includes/commerce/terms" width="10" height="10"></iframe>' +
        '<dialog class="error"><p>Something went wrong</p><p>Try again.</p><button>Close</button></dialog>'
      const heart = document.querySelector('[data-testid=favorite-button]')
      heart.onclick = () => heart.classList.toggle('is-favorited')
      const refusal = document.querySelector('dialog')
      refusal.querySelector('button').onclick = () => refusal.close()
    })
    // the heart
    const { currentId, liked, asking } = await read(page)
    assert.deepEqual([liked, asking], [false, false])
    await read(page, 'like', currentId + 1)
    assert.equal((await read(page)).liked, false)
    await read(page, 'like', currentId)
    await read(page, 'like', currentId)
    assert.equal((await read(page)).liked, true)
    await read(page, 'unlike', currentId)
    assert.equal((await read(page)).liked, false)
    // a page of Apple's that wants an answer, like new terms
    await page.evaluate(() => {
      Object.assign(document.querySelector('iframe'), {
        width: 500,
        height: 500,
      })
    })
    assert.equal((await read(page)).asking, true)
    await page.evaluate(() => {
      document.querySelector('iframe').style.visibility = 'hidden'
    })
    assert.equal((await read(page)).asking, false)
    // what Apple's page could not play is said here, and does not stay in its way
    await page.evaluate(() => document.querySelector('dialog').showModal())
    assert.equal((await read(page)).notice, 'Something went wrong · Try again.')
    assert.equal((await read(page)).notice, '')
    assert.equal(
      await page.evaluate(() => document.querySelector('dialog').open),
      false,
    )
  },

  /** A playlist of one's own comes a hundred songs at a time: the next ones are
      asked for when a sign at the end comes into view, and can take their time. */
  async long({ open, read }) {
    const page = await open('/cn/library/playlist/p.made-up')
    await page.evaluate(() => {
      document.body.innerHTML =
        '<div id="scrollable-page" style="height:600px;overflow-y:auto">' +
        '<div class="rows"></div>' +
        '<div data-testid="infinite-scroll-spinner" style="height:52px"></div>' +
        '<footer style="height:120px"></footer></div>'
      const rows = document.querySelector('.rows')
      const sign = document.querySelector('[data-testid]')
      const more = () => {
        const from = rows.children.length
        for (let i = from; i < Math.min(from + 100, 230); i++) {
          const row = rows.appendChild(document.createElement('div'))
          row.className = 'songs-list-row'
          row.dataset.row = i
          row.style.height = '50px'
          row.innerHTML =
            '<picture><source srcset="https://a.mzstatic.com/40.webp 40w,https://a.mzstatic.com/80.webp 80w">' +
            '<img loading="lazy" src="https://music.apple.com/assets/artwork/1x1.gif"></picture>' +
            '<button class="play-button"></button><span class="songs-list-row__song-name"></span>'
          row.querySelector('span').textContent = 'Song ' + i
          row.querySelector('button').onclick = () => (window.played = i)
        }
        if (rows.children.length === 230) sign.remove()
      }
      more()
      window.asks = []
      new IntersectionObserver(
        async ([{ isIntersecting }]) => {
          if (!isIntersecting) return
          asks.push(rows.children.length)
          // slower than the end of a list is waited for, and once not at all
          await new Promise((done) => setTimeout(done, 400))
          if (asks.length !== 2) more()
        },
        { threshold: 0.6 },
      ).observe(sign)
    })
    const songs = async (command, amount) => {
      const { entries, scanning } = await read(page, command, amount)
      return [entries.filter((e) => e.kind === 'song'), scanning]
    }
    let [list, scanning] = await songs()
    assert.equal(list.length, 100)
    assert.ok(list.every((s) => s.image === 'https://a.mzstatic.com/80.webp'))
    // a song that is chosen meanwhile does not end it
    await songs('pick', list[7].id)
    assert.equal(await page.evaluate(() => window.played), 7)
    for (let i = 0; scanning && i < 120; i++) {
      await page.waitForTimeout(60)
      ;[list, scanning] = await songs()
    }
    assert.equal(list.length, 230)
    assert.deepEqual(await page.evaluate(() => asks), [100, 200, 200])
    assert.equal(scanning, '')

    // what never comes is not waited for without an end
    await page.evaluate(() => {
      const sign = document.createElement('div')
      sign.dataset.testid = 'infinite-scroll-spinner'
      document.querySelector('.rows').after(sign)
    })
    await songs('sync', 0)
    for (let i = 0; i < 100; i++) [, scanning] = await songs()
    assert.equal(scanning, '')
  },

  /** Apple keeps the loudness for the next visit: never one out of a fade. */
  async loudness({ open, read }) {
    const page = await open('/cn/home')
    await page.evaluate(() => {
      const el = sound('apple-music-player', { currentTime: 1.5, duration: 30 })
      el.volume = 0.8
    })
    assert.equal((await read(page)).volume, 0.8)
    const kept = await page.evaluate(() => {
      const { volume } = document.getElementById('apple-music-player')
      localStorage.setItem('music-app-pref:volume', String(volume))
      localStorage.setItem('other', String(volume))
      return [volume, localStorage['music-app-pref:volume'], localStorage.other]
    })
    assert.deepEqual(kept, [0.4, '0.8', '0.4'])
  },

  /** Spotify's field: it searches while one types, or, for some accounts, only once
      its form is sent (issue 26). Its addresses leave a % as it is. */
  async search({ open, read }) {
    for (const waits of [false, true]) {
      const page = await open('/', { at: 'https://open.spotify.com' })
      await page.evaluate((waits) => {
        document.body.innerHTML =
          '<form><input type="search" data-testid="search-input"></form>'
        const form = document.querySelector('form')
        window.sent = 0
        const search = () => {
          const words = encodeURIComponent(form[0].value).replace(/%25/g, '%')
          if (words) history.pushState(null, '', '/search/' + words)
        }
        form.oninput = () => waits || setTimeout(search, 200)
        form.onsubmit = (e) => {
          e.preventDefault()
          window.sent++
          search()
        }
      }, waits)
      const all = ['Lost in L.A.', '五月天', 'AC/DC 100%']
      for (const text of all) {
        await read(page, 'search', 0, '', Buffer.from(text).toString('base64'))
        await page.waitForTimeout(900)
        assert.equal((await read(page)).result, text)
      }
      assert.equal(await page.evaluate(() => sent), waits ? all.length : 0)
    }
  },

  /** What Spotify has found: shelves of cards under a few songs, or, for some accounts,
      one list of everything with a single shelf in it (issue 26). The names of the keys
      are in the listener's language. */
  async found({ open, read }) {
    for (const [plays, menu] of [
      ['播放', '更多选项'],
      ['を再生', 'その他のオプション'],
      ['재생하기', '추가 옵션'],
    ])
      for (const list of [false, true]) {
        const page = await open('/search/x', { at: 'https://open.spotify.com' })
        await page.evaluate(
          ([plays, menu, list]) => {
            window.pressed = []
            window.press = (what) => pressed.push(what)
            const art = '<img src="https://i.scdn.co/image/1">'
            const by = '<a href="/artist/9">Somebody</a>'
            const keys = `<button aria-label="＋" aria-checked="false"></button><button data-testid="more-button" aria-haspopup="menu" aria-label="${menu}"></button>`
            const key = (name, more = '') =>
              `<button ${more} aria-label="${name} ${plays}" onclick="press('${name}')"></button>`
            /** a row of the list of everything */
            const row = (kind, name, played = true) =>
              `<div role="row"><div data-encore-id="listRow" role="group"><div data-testid="media">${art}${played ? key(name) : ''}</div>` +
              `<div data-testid="title"><a href="/${kind}/1${name}" onclick="press('open ${name}');return false"><p>${name}</p></a></div>` +
              `<div data-testid="subtitle">${/track|album/.test(kind) ? by : ''}</div>${keys}</div></div>`
            const song = (name, played = true) =>
              `<div data-testid="tracklist-row"><div aria-colindex="1">${art}${played ? key(name) : ''}</div><a href="/track/1${name}">${name}</a>${by}${keys}</div>`
            const card = (kind, name) =>
              `<div data-encore-id="card">${art}<a href="/${kind}/1${name}">${name}</a>${key(name, 'data-testid="play-button"')}</div>`
            // a heading is a row too, and leads to all of its kind
            const head = (name) =>
              `<div data-encore-id="listRow"><a href="/search/x/${name}">${name}</a></div>`
            document.body.innerHTML =
              // the listener's own lists beside it are none of what was found
              '<nav><div data-encore-id="listRow"><div data-testid="media"></div><a href="/album/7">Mine</a></div></nav><main>' +
              (list
                ? row('artist', 'Band') +
                  card('playlist', 'Shelf') +
                  row('show', 'Talk') +
                  row('user', 'Person', false) +
                  row('playlist', 'List') +
                  row('track', 'One') +
                  row('album', 'Record') +
                  row('track', 'Two') +
                  row('track', 'Gone', false)
                : head('tracks') +
                  song('One') +
                  song('Two') +
                  song('Gone', false) +
                  head('playlists') +
                  card('playlist', 'Shelf')) +
              '</main>'
          },
          [plays, menu, list],
        )
        const { entries } = await read(page)
        assert.deepEqual(
          entries
            .filter((e) => e.kind !== 'library')
            .map((e) => [e.kind, e.title, e.artist || ''].join(' ').trim()),
          [
            'song One Somebody',
            'song Two Somebody',
            ...(list
              ? [
                  'artist Band',
                  'playlist Shelf',
                  'open Talk',
                  'open Person',
                  'playlist List',
                  'album Record Somebody',
                ]
              : ['playlist Shelf']),
          ],
          plays,
        )
        const pick = async (title) => {
          const { id } = entries.find((e) => e.title === title)
          await read(page, 'pick', id)
          return page.evaluate(() => pressed.splice(0))
        }
        assert.deepEqual(await pick('Two'), ['Two'])
        if (list) {
          assert.deepEqual(await pick('Record'), ['Record'])
          assert.deepEqual(await pick('List'), ['open List'])
          assert.deepEqual(await pick('Talk'), ['open Talk'])
        }
      }
  },
}

async function test() {
  const channel =
    process.platform === 'win32' || !fs.existsSync('/usr/bin/google-chrome')
      ? 'msedge'
      : 'chrome'
  const app = await chromium.launch({ channel })
  const run = async ([name, part]) => {
    const made = []
    let went = []
    const tools = {
      went: () => went.splice(0),
      /** `own`: the country of the account; `back`: Apple keeps to its own page */
      async open(path, { own = 'cn', back, at = ORIGIN, ...kit } = {}) {
        const context = await app.newContext()
        made.push(context)
        went = []
        await context.addCookies([{ name: 'itua', value: own, url: ORIGIN }])
        await context.addInitScript(website)
        await context.addInitScript(
          (kit) => window.kit && Object.assign(window.kit, kit),
          kit,
        )
        await context.route('**/*', (route) => {
          const { pathname, search } = new URL(route.request().url())
          if (
            route.request().isNavigationRequest() &&
            !/includes/.test(pathname)
          )
            went.push(pathname + search)
          return back && !pathname.startsWith('/cn/')
            ? route.fulfill({
                contentType: 'text/html',
                body: '<script>location.replace("/cn/home?back")</script>',
              })
            : route.fulfill({
                contentType: 'text/html',
                body: '<!doctype html><title>Apple Music</title><body>',
              })
        })
        const page = await context.newPage()
        await page.goto(at + path)
        return page
      },
      read: (page, command = 'read', amount = 0, repairs = '', query = '') =>
        page.evaluate(
          `(${controls})(${JSON.stringify(command)},${amount},true,'${query}',(${panels}),true,true,'${places}','${repairs}')`,
        ),
    }
    await part(tools)
    for (const context of made) await context.close()
    console.log('PASS: the websites,', name)
  }
  try {
    const all = await Promise.allSettled(Object.entries(parts).map(run))
    for (const { reason } of all) if (reason) throw reason
  } finally {
    await app.close()
  }
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
