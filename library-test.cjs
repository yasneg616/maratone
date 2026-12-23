// The music folders of this computer, random play, and 心动模式. The folder is one
// of the test's own; the platforms are stand-ins.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const failed = require('./test-failed.cjs')
const { tags, guess } = require('./desktop/tags.cjs')
const ts = require('typescript')
const chinese = require('./test-chinese.cjs')

fs.mkdirSync('test-output', { recursive: true })
const box = fs.mkdtempSync(path.resolve('test-output/library-'))
const music = path.join(box, '我的音乐')
const more = path.join(box, 'more')
const sound = fs.readFileSync('public/1.wav')
const cover = fs.readFileSync('public/1.jpg')
const u32 = (n, little) => {
  const b = Buffer.alloc(4)
  little ? b.writeUInt32LE(n) : b.writeUInt32BE(n)
  return b
}
const cat = (...parts) =>
  Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p) : p)))

/** An ID3 tag, version 2.3: the text in UTF-16, as Windows writes it. */
function id3(rows, picture) {
  const frame = (id, data) => cat(id, u32(data.length), Buffer.alloc(2), data)
  const body = cat(
    ...Object.entries(rows).map(([id, text]) =>
      frame(
        id,
        cat(Buffer.from([1, 0xff, 0xfe]), Buffer.from(text, 'utf16le')),
      ),
    ),
    ...(picture
      ? [frame('APIC', cat('\0image/jpeg\0', Buffer.from([3, 0]), picture))]
      : []),
    Buffer.alloc(20),
  )
  const n = body.length
  return cat(
    'ID3',
    Buffer.from([
      3,
      0,
      0,
      (n >> 21) & 127,
      (n >> 14) & 127,
      (n >> 7) & 127,
      n & 127,
    ]),
    body,
  )
}
/** A WAV file with one more chunk at its end. */
const wav = (tag) => {
  const out = cat(sound, 'id3 ', u32(tag.length, true), tag)
  out.writeUInt32LE(out.length - 8, 4)
  return out
}
const comments = (...rows) =>
  cat(
    u32(4, true),
    'test',
    u32(rows.length, true),
    ...rows.flatMap((r) => [u32(Buffer.byteLength(r), true), r]),
  )
const atom = (name, ...parts) => {
  const body = cat(...parts)
  return cat(u32(body.length + 8), Buffer.from(name, 'latin1'), body)
}

/** What the tags say, in every kind of file; none of these would play. */
async function reading() {
  const file = async (name, data) => {
    const at = path.join(box, name)
    fs.writeFileSync(at, data)
    const out = await tags(at)
    fs.rmSync(at)
    if (out.picture) out.picture = out.picture.equals(cover)
    if (out.duration) out.duration = Math.round(out.duration)
    return JSON.parse(JSON.stringify(out))
  }
  // 128 kbit/s, and one second of it
  const frames = cat(Buffer.from([0xff, 0xfb, 0x90, 0]), Buffer.alloc(15996))
  assert.deepEqual(
    await file(
      'a.mp3',
      cat(
        id3(
          { TIT2: '夜航', TPE1: '测试 Band', TALB: 'Album', TRCK: '3/12' },
          cover,
        ),
        frames,
      ),
    ),
    {
      title: '夜航',
      artist: '测试 Band',
      album: 'Album',
      track: 3,
      picture: true,
      duration: 1,
    },
  )
  // no tags at all: the name says it
  assert.deepEqual(await file('07. 某人 - 某歌 - Live.mp3', frames), {
    title: '某歌 - Live',
    artist: '某人',
    duration: 1,
  })
  // the old tag at the end, in GBK
  const old = Buffer.alloc(128)
  old.write('TAG')
  Buffer.from([0xd2, 0xb9, 0xba, 0xbd]).copy(old, 3)
  assert.equal((await file('b.mp3', cat(frames, old))).title, '夜航')

  const info = Buffer.alloc(34)
  // 44100 a second, two channels, 88200 of them
  info.writeUInt32BE(0x0ac442f0, 10)
  info.writeUInt32BE(88200, 14)
  const block = (type, last, data) =>
    cat(
      Buffer.from([
        type | (last ? 128 : 0),
        0,
        data.length >> 8,
        data.length & 255,
      ]),
      data,
    )
  assert.deepEqual(
    await file(
      'c.flac',
      cat(
        'fLaC',
        block(0, false, info),
        block(
          4,
          true,
          comments(
            'Title=夜航',
            'ARTIST=甲',
            'ARTIST=乙',
            'TRACKNUMBER=2',
            'LYRICS=[00:01.00]词',
          ),
        ),
      ),
    ),
    {
      title: '夜航',
      artist: '甲 / 乙',
      track: 2,
      lyrics: '[00:01.00]词',
      duration: 2,
    },
  )

  const page = (count, data) => {
    const sizes = Buffer.from([
      ...Array((data.length / 255) | 0).fill(255),
      data.length % 255,
    ])
    const at = Buffer.alloc(8)
    at.writeBigInt64LE(BigInt(count))
    return cat(
      'OggS\0\0',
      at,
      Buffer.alloc(12),
      Buffer.from([sizes.length]),
      sizes,
      data,
    )
  }
  const head = Buffer.alloc(19)
  head.write('OpusHead')
  assert.deepEqual(
    await file(
      'd.opus',
      cat(
        page(0, head),
        page(
          0,
          cat(
            'OpusTags',
            comments('TITLE=' + '长'.repeat(200), 'ALBUMARTIST=乙'),
          ),
        ),
        page(48000 * 5, Buffer.alloc(10)),
      ),
    ),
    { title: '长'.repeat(200), artist: '乙', duration: 5 },
  )

  const data = (type, value) => atom('data', u32(type), u32(0), value)
  const mvhd = Buffer.alloc(100)
  mvhd.writeUInt32BE(1000, 12)
  mvhd.writeUInt32BE(7000, 16)
  assert.deepEqual(
    await file(
      'e.m4a',
      cat(
        atom('ftyp', 'M4A '),
        atom('mdat', Buffer.alloc(500)),
        atom(
          'moov',
          atom('mvhd', mvhd),
          atom(
            'udta',
            atom(
              'meta',
              u32(0),
              atom(
                'ilst',
                atom('\xa9nam', data(1, '夜航')),
                atom('\xa9ART', data(1, '甲')),
                atom('trkn', data(0, Buffer.from([0, 0, 0, 4, 0, 9, 0, 0]))),
                atom('covr', data(13, cover)),
              ),
            ),
          ),
        ),
      ),
    ),
    { title: '夜航', artist: '甲', track: 4, picture: true, duration: 7 },
  )
  // broken ones do not stop anything
  for (const name of ['x.mp3', 'x.flac', 'x.ogg', 'x.m4a', 'x.wav'])
    for (const junk of [
      Buffer.alloc(0),
      cat('ID3', Buffer.from([4, 0, 0x40, 127, 127, 127, 127, 9])),
      cat('fLaC', Buffer.from([4, 255, 255, 255, 1])),
      cat('OggS', Buffer.alloc(40, 255)),
      cat(u32(5000), 'moov', u32(9), 'udta', u32(1)),
      cat('RIFF', u32(0), 'WAVELIST', u32(-1 >>> 0), 'INFOINAM', u32(-1 >>> 0)),
    ])
      assert.equal((await file(name, junk)).title, 'x')
  assert.equal(
    guess(Buffer.from('Beyonc\xe9 Caf\xe9', 'latin1')),
    'Beyoncé Café',
  )
}

function folder() {
  fs.mkdirSync(path.join(music, 'CD 2'), { recursive: true })
  fs.mkdirSync(more)
  const put = (name, data) => fs.writeFileSync(path.join(music, name), data)
  put(
    'z.wav',
    wav(id3({ TIT2: '夜航', TPE1: '甲', TALB: '合集', TRCK: '1' }, cover)),
  )
  put(
    'a.wav',
    wav(id3({ TIT2: '晨光', TPE1: '乙', TALB: '合集', TRCK: '2' }, cover)),
  )
  put('CD 2/03 丙 - 深海 #1.wav', sound)
  put('CD 2/cover.jpg', cover)
  put('lossless.ape', 'x')
  put('notes.txt', 'x')
  // 夜航的歌词 and what it means, in GBK
  put(
    'z.lrc',
    cat(
      '[00:00.50]',
      Buffer.from([0xb5, 0xda, 0xd2, 0xbb, 0xbe, 0xe4]),
      '\r\n[00:00.50]the first line\r\n[00:09.00]',
      Buffer.from([0xb5, 0xda, 0xb6, 0xfe, 0xbe, 0xe4]),
    ),
  )
  fs.writeFileSync(path.join(more, 'last.wav'), sound)
}

/** Random play without the player (src/order.ts), so often that luck is no
    part of it: round after round every song once, and back the way it came. */
function shuffle() {
  const own = { exports: {} }
  new Function(
    'module',
    'exports',
    ts.transpileModule(fs.readFileSync('src/order.ts', 'utf8'), {
      compilerOptions: { module: 'CommonJS', target: 'ES2022' },
    }).outputText,
  )(own, own.exports)
  for (let n = 2; n < 9; n++)
    for (let time = 0; time < 300; time++) {
      const order = new own.exports.Order()
      const all = Array.from({ length: n }, (_, i) => i + 1)
      const seen = [1 + (time % n)]
      while (seen.length < n * 4) seen.push(order.next(all, seen.at(-1)))
      for (let i = 0; i < seen.length; i += n)
        assert.equal(new Set(seen.slice(i, i + n)).size, n, seen.join())
      seen.forEach((uid, i) => assert.notEqual(uid, seen[i - 1], seen.join()))
      for (let i = seen.length - 1; i > 0; i--)
        assert.equal(order.back(all, seen[i]), seen[i - 1])
      assert.equal(order.back(all, seen[0]), undefined)
      // forward again it is the same way
      assert.equal(order.next(all, seen[0]), seen[1])
      // a song that comes into the queue has its turn in the round that is on
      const other = new own.exports.Order()
      const round = [1, other.next(all, 1)]
      while (round.length <= n)
        round.push(other.next([...all, 99], round.at(-1)))
      assert.equal(new Set(round).size, n + 1, round.join())
      assert.ok(round.includes(99))
    }
}

/** The platform, as far as it is asked here. */
async function platform(app) {
  await app.evaluate(({ session }) => {
    const store = session.fromPartition('persist:netease-web')
    store.asked = []
    // for the folders nobody has to be there
    store.down = true
    let id = 100
    const song = (id) => ({
      id,
      name: '曲目' + id,
      ar: [{ name: '歌手' }],
      dt: 30000,
      fee: id % 10 === 5 ? 1 : 8,
    })
    store.fetch = async (url, opts) => {
      const body = new URLSearchParams(opts.body)
      store.asked.push([url.split('/api/')[1], Object.fromEntries(body)])
      if (store.down) throw TypeError('Failed to fetch')
      if (url.endsWith('account/get'))
        return Response.json({
          code: 200,
          profile: store.user ? { userId: 7, nickname: '测试' } : null,
        })
      if (url.endsWith('user/playlist'))
        return Response.json({
          playlist: [
            {
              id: 42,
              name: '账号喜欢',
              creator: { userId: 7 },
              specialType: 5,
              trackCount: 2,
            },
          ],
        })
      if (url.endsWith('playlist/detail'))
        return Response.json({
          playlist: {
            trackIds: [{ id: 1 }, { id: 2 }],
            tracks: [1, 2].map(song),
          },
        })
      if (url.endsWith('intelligence/list'))
        return Response.json({
          code: 200,
          data: [201, 202, 203, 204, 205, 206].map((id) => ({
            id,
            songInfo: song(id),
          })),
        })
      if (url.endsWith('radio/get')) {
        const { ar, dt, ...rest } = song(++id)
        return Response.json({
          code: 200,
          data: [
            {
              ...rest,
              artists: ar,
              album: { id: 1, name: '专辑' },
              duration: dt,
            },
          ],
        })
      }
      if (url.endsWith('player/url/v1')) {
        const [id] = JSON.parse(body.get('ids'))
        return Response.json({
          data: [
            {
              code: 200,
              id,
              url: 'https://m10.music.126.net/mock.wav',
              level: 'standard',
            },
          ],
        })
      }
      return Response.json({ code: 200 })
    }
  })
}

async function test() {
  await reading()
  shuffle()
  folder()
  const launch = async () => {
    const app = await _electron.launch({
      args: [
        '.',
        '--mute-audio',
        '--user-data-dir=' + path.join(box, 'profile'),
      ],
    })
    // now and then Electron loses the answer to what it is asked this early
    await platform(app).catch((error) => {
      if (!/garbage collected/.test(error)) throw error
      return platform(app)
    })
    const p = await app.firstWindow()
    p.setDefaultTimeout(process.env.CI ? 60000 : 7000)
    await chinese(p)
    p.on('pageerror', (e) => assert.fail(e))
    await p.waitForSelector('.opening', { state: 'detached' })
    return { app, p }
  }
  let { app, p } = await launch()
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const choose = (paths) =>
    app.evaluate(({ dialog }, filePaths) => {
      dialog.showOpenDialog = async () => ({
        canceled: !filePaths.length,
        filePaths,
      })
    }, paths)
  const nav = p.locator('.cloud nav')
  const title = (page = p) => page.locator('.title').getAttribute('aria-label')
  const row = () =>
    p.locator('.list:not(.act-layer *) button.active b').textContent()
  const names = (selector) => p.locator(selector).allTextContents()
  try {
    await click('网易云音乐')
    // the dialog is left again: nothing has changed
    await choose([])
    await nav.getByRole('button', { name: '添加音乐文件夹' }).click()
    assert.equal(await nav.locator('.folders button').count(), 1)
    await choose([music])
    await nav.getByRole('button', { name: '添加音乐文件夹' }).click()
    await p.locator('.songrow').first().waitFor()
    // by number, not by file name; the folder in it comes after
    assert.deepEqual(await names('.songrow > button:first-child b'), [
      '夜航',
      '晨光',
      '深海 #1',
    ])
    assert.match(await p.locator('.cloud [role=note]').textContent(), /1$/)
    assert.equal(
      await nav.locator('.folders button.active small').textContent(),
      '3',
    )
    await p.waitForFunction(() =>
      [...document.querySelectorAll('.songrow img')].every(
        (i) => i.complete && i.naturalWidth > 100,
      ),
    )
    await p.screenshot({ path: 'test-output/library.png', scale: 'css' })
    // the same picture twice, kept once
    assert.equal(fs.readdirSync(path.join(box, 'profile/covers')).length, 1)
    // only a list of this computer takes a file of this computer
    await click('添加 深海 #1')
    assert.deepEqual(await names('dialog[open] [name=target] option'), [
      '＋ 新建本机歌单并加入',
    ])
    await click('取消')
    await click('播放全部')
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.6,
    )
    await click('播放队列')
    assert.equal(await p.locator('.list:not(.act-layer *) button').count(), 3)
    assert.equal(await row(), '夜航')
    await click('歌词')
    await p.locator('.lyrics').getByText('第一句').waitFor()
    await p.locator('.lyrics').getByText('the first line').waitFor()
    await click('播放队列')
    await click('喜欢 · 本机')
    await p.screenshot({ path: 'test-output/library-play.png', scale: 'css' })

    // random: every song once before any comes twice, and back the same way
    await click('列表循环')
    await click('单曲循环')
    await p.getByRole('button', { name: '随机播放', exact: true }).waitFor()
    const seen = [await row()]
    for (let i = 0; i < 5; i++) {
      await click('下一首')
      await p.waitForFunction(
        (last) =>
          document.querySelector('.list:not(.act-layer *) button.active b')
            .textContent !== last,
        seen.at(-1),
      )
      seen.push(await row())
    }
    assert.equal(new Set(seen.slice(0, 3)).size, 3)
    assert.equal(new Set(seen.slice(3)).size, 3)
    for (let i = 4; i >= 0; i--) {
      await click('上一首')
      await p.waitForFunction(
        (want) =>
          document.querySelector('.list:not(.act-layer *) button.active b')
            .textContent === want,
        seen[i],
      )
    }
    // the queue on the page has not moved
    assert.deepEqual(await names('.list:not(.act-layer *) button b'), [
      '夜航',
      '晨光',
      '深海 #1',
    ])
    await p.waitForTimeout(700)
    await app.close()

    // started again: the folder, the queue and the way of playing are still there
    ;({ app, p } = await launch())
    await p.locator('.list:not(.act-layer *) button').nth(2).waitFor()
    await p.getByRole('button', { name: '随机播放', exact: true }).waitFor()
    await p.locator('.play').click()
    await p.waitForFunction(
      () => document.querySelector('audio').currentTime > 0.3,
    )
    await p.keyboard.press(',')
    await p
      .locator('.setup nav')
      .getByRole('button', { name: '本机音乐' })
      .click()
    await p.locator('.setup').getByText('我的音乐', { exact: true }).waitFor()
    await choose([more, music])
    await p
      .locator('.setup')
      .getByRole('button', { name: '添加文件夹' })
      .click()
    await p.locator('.setup').getByText('more', { exact: true }).waitFor()
    await p.screenshot({ path: 'test-output/library-setup.png', scale: 'css' })
    await p.keyboard.press('Escape')
    await p.waitForSelector('dialog[open]', { state: 'detached' })
    await p.getByRole('button', { name: '网易云音乐', exact: true }).click()
    const side = p.locator('.cloud nav')
    await side.getByRole('button', { name: /全部本机音乐/ }).click()
    await p.locator('.songrow').nth(3).waitFor()
    // a file that has gone is gone here too
    fs.rmSync(path.join(music, 'a.wav'))
    await p.getByRole('button', { name: '重新扫描' }).click()
    await p.locator('.songrow').nth(3).waitFor({ state: 'detached' })
    await side.getByRole('button', { name: /^我的音乐/ }).click()
    await p.getByRole('button', { name: '移除文件夹' }).click()
    await side.getByText('我的音乐').waitFor({ state: 'detached' })
    assert.ok(fs.existsSync(path.join(music, 'z.wav')))
    await p.getByRole('button', { name: '关闭', exact: true }).click()

    await heart(app, p)
  } catch (error) {
    await failed(app, 'library', error)
  } finally {
    await app.close()
  }
}

/** 心动模式, first for a guest and then with an account. */
async function heart(app, p) {
  const click = (name) => p.getByRole('button', { name, exact: true }).click()
  const count = (n) =>
    p.waitForFunction(
      (n) =>
        document.querySelectorAll('.list:not(.act-layer *) button').length >= n,
      n,
    )
  await app.evaluate(({ session }) => {
    session.fromPartition('persist:netease-web').down = false
  })
  await p.route('https://m10.music.126.net/mock.wav', (r) =>
    r.fulfill({ body: sound, contentType: 'audio/wav' }),
  )
  if (!(await p.locator('.list:not(.act-layer *)').count()))
    await click('播放队列')
  const before = await p
    .locator('.list:not(.act-layer *) button b')
    .allTextContents()
  const now = await p
    .locator('.list:not(.act-layer *) button.active b')
    .textContent()
  await click('心动模式')
  await p.locator('.tally-pulse[aria-pressed=true]').waitFor()
  await count(5)
  // the song that was on goes on, and what follows is new
  const row = p.locator('.list:not(.act-layer *) button b')
  assert.equal(await row.first().textContent(), now)
  assert.equal(
    await p.locator('.list:not(.act-layer *) button.active b').textContent(),
    now,
  )
  await p.getByText('心动模式 · 私人推荐').waitFor()
  // no guest may hear 105
  assert.ok(!(await row.allTextContents()).includes('曲目105'))
  const had = await row.count()
  await p
    .locator('.list:not(.act-layer *) button')
    .nth(had - 2)
    .click()
  await count(had + 3)
  await p.screenshot({ path: 'test-output/heart-mode.png', scale: 'css' })
  // off: the old queue is back, with the song that is on in it
  await p.locator('.tally-pulse').click()
  await p.waitForFunction(
    (n) =>
      document.querySelectorAll('.list:not(.act-layer *) button').length === n,
    before.length + 1,
  )
  assert.deepEqual(
    (await row.allTextContents()).filter((n) => !/^曲目/.test(n)),
    before,
  )
  // nothing to be had: it says so, and all stays as it is
  await app.evaluate(({ session }) => {
    session.fromPartition('persist:netease-web').down = true
  })
  await click('心动模式')
  await p.getByText('暂时没有找到推荐，请稍后再试').waitFor()
  assert.equal(await row.count(), before.length + 1)
  await app.evaluate(({ session }) => {
    const store = session.fromPartition('persist:netease-web')
    store.down = false
    store.user = true
  })
  await p.reload()
  await p.locator('.heart').waitFor()
  await p.waitForSelector('.opening', { state: 'detached' })
  await p.getByRole('button', { name: /喜欢 · 网易云音乐/ }).waitFor()
  await click('心动模式')
  await p.getByText('心动模式 · 喜欢的歌和相似推荐').waitFor()
  const [, sent] = await app.evaluate(({ session }) =>
    session
      .fromPartition('persist:netease-web')
      .asked.find(([url]) => url.includes('intelligence')),
  )
  assert.equal(sent.playlistId, '42')
  assert.ok(['1', '2'].includes(sent.songId))
  assert.equal(sent.startMusicId, sent.songId)
  // another list ends it
  await click('网易云音乐')
  await p.locator('.cloud nav').getByText('账号喜欢').click()
  await click('播放全部')
  await p.locator('.tally-pulse[aria-pressed=false]').waitFor()
  await p.waitForFunction(
    () =>
      document.querySelectorAll('.list:not(.act-layer *) button').length === 2,
  )
}

test().then(
  () => {
    fs.rmSync(box, { recursive: true, force: true })
    console.log('Library checks passed')
  },
  (error) => {
    console.error(error)
    process.exit(1)
  },
)
