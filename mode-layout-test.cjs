// The real WebPlayer controls, without opening a remote site or signing in.
// #37: selected shuffle and neighboring repeat must not cover one another.
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const chinese = require('./test-chinese.cjs')

async function test() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'maratone-modes-'))
  const app = await _electron.launch({ args: ['.', '--mute-audio', '--user-data-dir=' + profile] })
  const page = await app.firstWindow()
  try {
    page.setDefaultTimeout(process.env.CI ? 30000 : 9000)
    await chinese(page)
    // The native bridge is replaced only in this test process. The renderer still
    // creates the actual React WebPlayer and receives its normal IPC responses.
    await app.evaluate(({ ipcMain, BrowserWindow }) => {
      let active = 'spotify'
      let media = {
        currentId: 1, canAddCurrent: false, home: false, editorial: false,
        canManage: false, canCreate: false, playlist: false, scanning: '',
        lines: [], translation: false, guest: false, signedIn: true,
        result: '', notice: '', entries: [], title: 'Fixture song',
        artist: 'Fixture artist', position: 0, duration: 248, volume: .65,
        playing: false, muted: false, previous: true, next: true, toggle: true,
        repeat: 'all', canRepeat: true, shuffle: false, canShuffle: true,
      }
      const win = BrowserWindow.getAllWindows()[0]
      const tell = () => win.webContents.send('connection-state', { active, media })
      win.modeFixture = { tell, reset: (s) => {
        active = s
        media = { ...media, shuffle: false, repeat: 'all' }
      }}
      ipcMain.removeHandler('connection')
      ipcMain.handle('connection', (_, action, key) => {
        if (action === 'select') active = key
        return { active, opened: true }
      })
      ipcMain.removeAllListeners('web-control')
      ipcMain.on('web-control', (_, key, action) => {
        if (key !== active) return
        if (action === 'shuffle') media = { ...media, shuffle: !media.shuffle }
        else if (action === 'repeat') media = { ...media, repeat: media.repeat === 'one' ? 'all' : 'one' }
        else return
        tell()
      })
    })
    const windowSize = async (w, h) => {
      await app.evaluate(({ BrowserWindow }, size) => {
        const win = BrowserWindow.getAllWindows()[0]
        win.setMinimumSize(300, 300)
        win.setContentSize(...size)
      }, [w, h])
      await page.waitForFunction(([w,h]) => Math.abs(innerWidth-w) <= 2 && Math.abs(innerHeight-h) <= 2, [w,h])
      await page.waitForTimeout(350)
    }
    const reset = async (source) => {
      await app.evaluate(({ BrowserWindow }, s) => BrowserWindow.getAllWindows()[0].modeFixture.reset(s), source)
      await page.evaluate((s) => {
        localStorage.setItem('source', s)
        localStorage.setItem('fx', 'off')
        localStorage.setItem('updates', 'off')
        localStorage.setItem('welcome', 'done')
        localStorage.setItem('opening', 'off')
        localStorage.removeItem('sizes')
        localStorage.removeItem('ring-view')
      }, source)
      await page.reload()
      await page.waitForSelector('.web-slot')
      await page.waitForSelector('.opening', { state: 'detached' })
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].modeFixture.tell())
      await page.locator('.deck .mix').waitFor()
    }
    const mix = page.locator('.deck .mix')
    const repeat = page.locator('.deck .mix + .mode')
    const results = []
    const geometry = (label) => page.evaluate((label) => {
      const deck = document.querySelector('.deck')
      const mix = deck.querySelector('.mix')
      const repeat = mix.nextElementSibling
      const aux = mix.parentElement
      const rect = (el) => {
        const r = el.getBoundingClientRect()
        return { left:r.left, right:r.right, top:r.top, bottom:r.bottom, width:r.width, height:r.height }
      }
      const details = [mix, repeat].map((button) => {
        const b = rect(button), icon = button.querySelector('svg'), i = rect(icon)
        const points = [i.left+1, (i.left+i.right)/2, i.right-1]
        const hits = points.every(x => document.elementFromPoint(x, (i.top+i.bottom)/2)?.closest('button') === button)
        return { button:b, icon:i, hits, inside: i.left >= b.left-.1 && i.right <= b.right+.1 && i.top >= b.top-.1 && i.bottom <= b.bottom+.1 }
      })
      const a = rect(aux), c = rect(deck.querySelector('.controls'))
      const shown = [...aux.children].filter(e => e.checkVisibility()).map(rect)
      const contained = shown.every(r => r.left >= a.left-.5 && r.right <= a.right+.5)
      const spaced = shown.every((r,n) => n === 0 || shown[n-1].right <= r.left+.5)
      const controlsFree = c.bottom <= a.top+.5 || a.bottom <= c.top+.5 || c.right <= a.left+.5
      const passed = details.every(d => d.inside && d.hits && d.icon.width >= 14.5) && contained && spaced && controlsFree
      return { label, passed, width:innerWidth, deck:rect(deck), aux:a, controls:c, details, shown, contained, spaced, controlsFree }
    }, label)
    fs.mkdirSync('test-output', { recursive: true })
    for (const source of ['spotify', 'apple']) {
      await windowSize(1240, 820)
      await reset(source)
      for (const [w,h] of [[1240,820],[1200,820],[1024,820],[1440,820],[1500,820],[1520,820],[1522,820],[1600,820],[1760,900],[1762,900],[1920,900],[2040,900],[420,780]]) {
        await windowSize(w,h)
        for (const selected of [false,true]) {
          const before = await mix.getAttribute('aria-pressed')
          if ((before === 'true') !== selected) {
            // A diagnostic for the old CSS can record geometry even if its hit box is broken.
            if (process.argv.includes('--probe')) await mix.evaluate(b => b.click())
            else await mix.click()
            await page.waitForFunction(s => document.querySelector('.deck .mix').getAttribute('aria-pressed') === String(s), selected)
          }
          const result = await geometry(source+' '+w+' '+selected)
          results.push(result)
          console.log(JSON.stringify(result))
        }
        if (w === 1240) await page.screenshot({ path: 'test-output/modes-'+source+(process.argv.includes('--probe')?'-before':'-after')+'.png' })
      }
      if (!process.argv.includes('--probe')) {
        await windowSize(1240,820)
        await repeat.click()
        await page.waitForFunction(() => document.querySelector('.deck .mix + .mode').textContent.includes('单曲循环'))
      }
    }
    const bad = results.filter(r => !r.passed)
    console.log('MODE_GEOMETRY failures:', bad.map(r=>r.label))
    if (!process.argv.includes('--probe')) assert.deepEqual(bad.map(r=>r.label), [])
    console.log('PASS: mode layout check completed')
  } finally {
    await app.close()
    fs.rmSync(profile, { recursive:true, force:true, maxRetries:5, retryDelay:100 })
  }
}
test().catch(e => { console.error(e); process.exitCode = 1 })
