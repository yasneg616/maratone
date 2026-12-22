// Which quality a song is played in when the chosen one is not to be had
// (desktop/qq.cjs, desktop/netease.cjs), with stand-ins for both platforms.
const assert = require('node:assert/strict')
const qq = require('./desktop/qq.cjs')
const netease = require('./desktop/netease.cjs')

const gate = {
  life: new AbortController().signal,
  signal: () => AbortSignal.timeout(5000),
  run: (work) => work(),
}
const store = (fetch) => ({
  setPermissionRequestHandler() {},
  cookies: { get: async () => [] },
  fetch: async (url, options) => Response.json(fetch(String(url), options)),
})

/** QQ Music has these files of the song and lets this account have them. */
async function fromQQ(level, there, twist = (list) => list) {
  let asked = 0
  const { stream } = qq.connect(
    null,
    gate,
    store((url) => {
      asked++
      const { param } = JSON.parse(new URL(url).searchParams.get('data'))[
        'vkey.GetVkeyServer'
      ]
      assert.equal(param.songmid.length, param.filename.length)
      assert.equal(param.songtype.length, param.filename.length)
      const midurlinfo = param.filename.map((filename) => {
        const has = there.includes(filename.slice(0, 4))
        return {
          filename,
          purl: has ? filename + '?vkey=1' : '',
          result: has ? 0 : 104003,
        }
      })
      return {
        'vkey.GetVkeyServer': {
          code: 0,
          data: { sip: ['http://ws.qq.com/'], midurlinfo: twist(midurlinfo) },
        },
      }
    }),
  )
  const got = await stream(1, level, { mid: 'a1', mediaMid: 'b2' })
  assert.equal(asked, 1, 'one question is enough')
  return got
}

/** NetEase: what it answers for every quality. */
async function fromNetease(level, answers) {
  const asked = []
  const { stream } = netease.connect(
    null,
    gate,
    store((_, { body }) => {
      const level = new URLSearchParams(String(body)).get('level')
      asked.push(level)
      return { code: 200, data: [{ id: 1, code: 404, ...answers[level] }] }
    }),
  )
  return { got: await stream(1, level), asked }
}
const file = (level, more) => ({
  code: 200,
  url: 'http://m7.music.126.net/a.mp3',
  level,
  br: 128000,
  ...more,
})

async function test() {
  const all = ['F000', 'M800', 'M500']
  const plain = 'https://ws.qq.com/M500b2.mp3?vkey=1'
  // what was chosen, where it is there
  assert.equal((await fromQQ('lossless', all)).level, 'lossless')
  assert.equal((await fromQQ('exhigh', all)).level, 'exhigh')
  assert.equal((await fromQQ('standard', all)).level, 'standard')
  // or else the next one below, and never one above
  assert.equal((await fromQQ('lossless', ['M800', 'M500'])).level, 'exhigh')
  assert.deepEqual(await fromQQ('lossless', ['M500']), {
    url: plain,
    level: 'standard',
    br: 128000,
  })
  assert.ok((await fromQQ('exhigh', ['F000'])).error)
  assert.ok((await fromQQ('standard', ['F000', 'M800'])).error)
  assert.ok((await fromQQ('lossless', [])).error)
  // the answers may come in any order
  assert.equal(
    (await fromQQ('lossless', all, (list) => list.reverse())).level,
    'lossless',
  )

  // NetEase goes down by itself, and is asked once then
  let r = await fromNetease('lossless', { lossless: file('exhigh') })
  assert.deepEqual([r.got.level, r.asked], ['exhigh', ['lossless']])
  // where it sends nothing, the plain one may be there
  r = await fromNetease('lossless', { standard: file('standard') })
  assert.deepEqual(
    [r.got.level, r.asked],
    ['standard', ['lossless', 'standard']],
  )
  r = await fromNetease('hires', {})
  assert.ok(r.got.error)
  assert.equal(r.asked.length, 2)
  assert.equal((await fromNetease('standard', {})).asked.length, 1)
  // a part of a song is not the song
  const part = file('exhigh', { freeTrialInfo: { start: 0, end: 30 } })
  r = await fromNetease('exhigh', { exhigh: part, standard: part })
  assert.match(r.got.error, /试听/)
  r = await fromNetease('exhigh', { exhigh: part, standard: file('standard') })
  assert.equal(r.got.level, 'standard')
}

test().then(
  () => console.log('PASS: the best quality there is'),
  (error) => {
    console.error(error)
    process.exit(1)
  },
)
