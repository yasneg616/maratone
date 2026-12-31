// What happens in the silence between two songs, over and over: node probe.cjs <minutes>
const { _electron } = require('playwright-core')
const fs = require('node:fs')
const path = require('node:path')
const chinese = require('./test-chinese.cjs')
const src = fs.readFileSync(path.join(__dirname, 'soon-test.cjs'), 'utf8').replace(/\r/g, '')
const cut = (name) => {
  const from = src.indexOf('function ' + name + '(')
  return src.slice(from, src.indexOf('\n}\n', from) + 2)
}
const { platform, fill, tone } = new Function(
  `${cut('platform')}\n${cut('fill')}\n${cut('tone')}\nreturn { platform, fill, tone }`,
)()
const until = Date.now() + (+process.argv[2] || 1) * 60000
const SLOW = 600
const all = []

async function round(k) {
  const box = path.resolve('test-output/probe')
  fs.rmSync(box, { recursive: true, force: true })
  const app = await _electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + box] })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(60000)
    await chinese(p)
    await app.evaluate(platform, [SLOW, tone(60).toString('base64')])
    await app.evaluate(() => {
      const net = globalThis.net
      net.refused = []
      net.log = []
      net.gaps = []
      const push = net.fetched.push
      net.fetched.push = function (name) {
        net.log.push([Date.now(), name])
        return push.call(this, name)
      }
      let was = Date.now()
      setInterval(() => {
        const now = Date.now()
        if (now - was > 120) net.gaps.push([was, now - was])
        was = now
      }, 20)
    })
    await p.evaluate(fill, [9, 60])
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
      window.log = []
      window.gaps = []
      const say = (what, more) => window.log.push([Date.now(), what, more])
      for (const what of ['ended', 'emptied', 'loadstart', 'loadedmetadata', 'loadeddata', 'canplay', 'canplaythrough', 'play', 'playing', 'waiting', 'stalled', 'suspend', 'error'])
        a.addEventListener(what, () => {
          const b = window.preloads.at(-1)
          say(what, [a.readyState, a.currentSrc.split('/').pop(), what === 'ended' ? b && [b.readyState, b.networkState, b.src.split('/').pop(), b.buffered.length && b.buffered.end(b.buffered.length - 1)] : undefined])
        }, true)
      let was = Date.now()
      setInterval(() => {
        const now = Date.now()
        if (now - was > 80) window.gaps.push([was, now - was])
        was = now
      }, 10)
      new PerformanceObserver((l) => {
        for (const e of l.getEntries()) window.gaps.push([Math.round(performance.timeOrigin + e.startTime), Math.round(e.duration), 'task'])
      }).observe({ entryTypes: ['longtask'] })
    })
    await p.locator('.deck').getByRole('button', { name: '播放', exact: true }).click()
    for (let n = 2; n < 9; n++) {
      await p.waitForFunction(() => {
        const a = document.querySelector('audio')
        return !a.paused && !a.error && a.currentTime > 0.2
      })
      await p.evaluate(() => { window.log = []; window.gaps = [] })
      await p.evaluate(() => {
        const a = document.querySelector('audio')
        a.currentTime = a.duration - 4.5
      })
      await p.waitForFunction((name) => document.querySelector('.bay h1').textContent === name, '曲目' + n)
      await p.waitForFunction(() => window.log.some(([, w]) => w === 'ended') && window.log.at(-1) && window.log.some(([t, w]) => w === 'playing' && t >= window.log.find(([, w]) => w === 'ended')[0]))
      const { log, gaps } = await p.evaluate(() => ({ log: window.log, gaps: window.gaps }))
      const main = await app.evaluate(() => ({ log: globalThis.net.log, gaps: globalThis.net.gaps }))
      const end = log.find(([, w]) => w === 'ended')[0]
      const begin = log.find(([t, w]) => w === 'playing' && t >= end)[0]
      const files = main.log.filter(([, name]) => name.startsWith(n + '-'))
      const near = (list) => list.filter(([t, d]) => t + d > end - 50 && t < begin + 50).map(([t, d, w]) => [t - end, d, w || ''].join(' '))
      const silence = begin - end
      all.push({ n, silence, files: files.length })
      if (files.length !== 1 || silence > 330)
        console.log(JSON.stringify({ round: k, n, silence, files: files.map(([t, name]) => [t - end, name]), page: log.map(([t, w, m]) => [t - end, w, m]), stops: near(gaps), mainStops: near(main.gaps) }))
    }
  } finally {
    await app.close()
  }
}
async function run() {
  for (let k = 0; Date.now() < until; k++)
    try { await round(k) } catch (e) { console.log('round', k, String(e).slice(0, 300)) }
  const sort = (l) => l.map((x) => x.silence).sort((a, b) => a - b)
  for (const [name, l] of [['first', all.filter((x) => x.n === 2)], ['later', all.filter((x) => x.n > 2)]]) {
    const s = sort(l)
    console.log(name, s.length, 'median', s[s.length >> 1], 'top', s.slice(-12).join(','), 'fetched twice', l.filter((x) => x.files !== 1).length)
  }
}
run()
