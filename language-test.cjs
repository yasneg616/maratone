const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')
const chinese = require('./test-chinese.cjs')

async function test() {
  const profile = fs.mkdtempSync(path.resolve('test-output/lang-'))
  const executablePath = process.argv[2]
  const app = await _electron.launch({
    executablePath,
    args: [...(executablePath ? [] : ['.']), '--mute-audio', '--user-data-dir=' + profile],
  })
  try {
    const p = await app.firstWindow()
    const errors = []
    p.on('pageerror', e => errors.push(e.message))
    p.setDefaultTimeout(9000)
    await chinese(p)
    await p.waitForSelector('h1')
    await p.waitForSelector('.handshake', { state: 'detached' })
    const lang = p.locator('.language select')
    const settings = async work => {
      await p.keyboard.press(',')
      await lang.waitFor()
      await work()
      await p.keyboard.press('Escape')
      await p.waitForSelector('dialog[open]', { state: 'detached' })
    }
    await settings(async () => assert.equal(await lang.inputValue(), 'zh-CN'))
    await p.locator('.play').first().click()
    await p.waitForFunction(() => document.querySelector('audio').currentTime > .2)
    await p.evaluate(() => window.testAudio = document.querySelector('audio'))
    for (const width of [1280, 960]) {
      await app.evaluate(({BrowserWindow}, w) => BrowserWindow.getAllWindows()[0].setContentSize(w,720), width)
      for (const [id, deck, history] of [
        ['zh-CN','播放台','最近播放'], ['zh-TW','播放台','最近播放'],
        ['ja','再生','履歴'], ['ko','플레이어','최근 재생'], ['en','Deck','Recent'],
      ]) {
        await settings(async () => {
          await lang.selectOption(id)
          await p.waitForFunction(id => document.documentElement.lang === id, id)
          assert.deepEqual(await p.evaluate(() => Array.from(document.querySelectorAll('.setting b,.setting small,.setting>i')).filter(e => e.scrollWidth > e.clientWidth + 2).map(e => e.textContent)), [])
          await p.screenshot({path:'test-output/settings-'+id+'-'+width+'.png'})
        })
        await p.waitForFunction(id => document.documentElement.lang === id, id)
        await p.waitForTimeout(170)
        assert.equal(await p.locator('.rail .item-label').first().innerText(), deck)
        const state = await p.evaluate(() => {
          const a = document.querySelector('audio')
          return [a === window.testAudio && !a.paused, ...Array.from(document.querySelectorAll('.item-label,.cmd-keys,.tally,.cmd-end,.cmd,.rail,.aux')).filter(e => e.scrollWidth > e.clientWidth + 2).map(e => [e.className, e.scrollWidth - e.clientWidth])]
        })
        console.log(width, id, JSON.stringify(state))
        assert.deepEqual(state, [true])
        await p.screenshot({path:'test-output/check-'+id+'-'+width+'.png'})
        await p.getByRole('button',{name:history,exact:true}).click()
        await p.locator('dialog[open]').waitFor()
        await p.keyboard.press('Escape')
        await p.waitForSelector('dialog[open]',{state:'detached'})
      }
    }
    await p.reload()
    await p.waitForSelector('h1')
    await settings(async () => assert.equal(await lang.inputValue(), 'en'))
    await p.getByRole('button',{name:'Add audio',exact:true}).click()
    await p.getByText('Choose audio files').waitFor()
    await p.keyboard.press('Escape')
    await p.getByRole('button',{name:'Queue',exact:true}).click()
    await p.getByText('Shuffle',{exact:true}).waitFor()
    assert.deepEqual(errors,[])
    console.log('PASS: five languages, live audio, history, reload, add audio and queue')
  } finally {
    await app.close()
  }
}
test().catch(e => { console.error(e); process.exitCode = 1 })
