/** Signing in to NetEase on its own page: which windows may open, the way back
    over http, and what is known at the end. The website is a stand-in here, no
    account is used and nothing made up leaves this computer. `live` asks the real
    website for its page and for the way back. */
const { _electron } = require('playwright-core')
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const chinese = require('./test-chinese.cjs')
const library = require('./test-library.cjs')
const failed = require('./test-failed.cjs')

const live = process.argv.includes('live')
const HOME = 'https://music.163.com'

async function test() {
  const profile = fs.mkdtempSync(path.resolve('test-output/cloud-login-'))
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + profile],
  })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(process.env.CI ? 60000 : 15000)
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    await p.waitForSelector('h1')
    await chinese(p)
    await p.reload()
    await p.waitForSelector('h1')
    await app.evaluate(({ session }) => {
      const s = session.fromPartition('persist:netease-web')
      s.fetch = async (url) => {
        const { pathname } = new URL(url)
        const [mark] = await s.cookies.get({ name: 'MUSIC_U' })
        return Response.json(
          pathname === '/api/nuser/account/get'
            ? {
                code: 200,
                profile:
                  mark?.value === 'good'
                    ? { userId: 1, nickname: 'Tester' }
                    : null,
              }
            : pathname === '/api/user/playlist'
              ? { code: 200, playlist: [], more: false }
              : { code: 200, playlist: { tracks: [], trackIds: [] }, data: {} },
        )
      }
    })
    if (!live)
      await app.context().route(/^https?:/, (route) => {
        const { hostname, pathname } = new URL(route.request().url())
        if (pathname === '/back/weibo')
          return route.fulfill({
            status: 302,
            headers: { Location: 'http://music.163.com/back/sns?code=1' },
          })
        return route.fulfill({
          contentType: 'text/html',
          body: `<title>${hostname}</title>`,
        })
      })
    const lib = library(p)
    await lib.home()
    const opened = app.waitForEvent('window')
    await click('网易云官网登录')
    const popup = await opened
    await popup.waitForURL(HOME + '/#/login')
    if (live) await popup.waitForTimeout(3000)

    const windows = () =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
    const before = await windows()
    // somebody else's sign-in comes in a window of its own, and leads back
    const child = async (url) => {
      const [page] = await Promise.all([
        app.waitForEvent('window'),
        popup.evaluate((url) => void open(url), url),
      ])
      return page
    }
    for (const url of [
      'https://graph.qq.com/oauth2.0/show',
      'https://open.weixin.qq.com/connect/qrconnect',
      'https://api.weibo.com/oauth2/authorize',
    ]) {
      const page = await child(url)
      await page.waitForURL((at) => at.hostname !== '' && at.href !== '')
      assert.equal(await windows(), before + 1, url)
      await page.close()
    }
    // the website's own page closes itself
    await app.evaluate(({ app }) => {
      global.been = []
      app.on('web-contents-created', (_, contents) =>
        contents.on('did-navigate', (_, url) => global.been.push(url)),
      )
    })
    const back = await child(HOME + '/back/weibo')
    let been = ''
    for (let i = 0; i < 60 && !been.includes('/back/sns'); i++) {
      await p.waitForTimeout(250)
      been = (await app.evaluate(() => global.been)).join(' ')
    }
    assert.match(been, /^https:\/\/music\.163\.com\/back\/sns\?\S+$/)
    console.log('The way back from Weibo:', been)
    if (!live) {
      await back.evaluate(() => void (location.href = 'https://example.com/'))
      await back.waitForTimeout(500)
      assert.equal(new URL(back.url()).origin, HOME)
      await back.close()
    }
    await popup.evaluate(() => void open('https://example.com/'))
    await popup.evaluate(() => void open('http://music.163.com/'))
    await popup.waitForTimeout(500)
    assert.equal(await windows(), before)

    // an old cookie is no sign-in; the right one closes the window
    const cookie = (value) =>
      app.evaluate(
        ({ session }, [url, value]) =>
          session.fromPartition('persist:netease-web').cookies.set({
            url,
            name: 'MUSIC_U',
            value,
            domain: '.163.com',
            secure: true,
            httpOnly: true,
            expirationDate: Date.now() / 1000 + 600,
          }),
        [HOME, value],
      )
    await cookie('old')
    await popup.waitForTimeout(1600)
    assert.equal(await windows(), before)
    const closed = popup.waitForEvent('close')
    await cookie('good')
    await closed
    assert.equal(
      (await p.evaluate(() => window.media.cloud('account'))).name,
      'Tester',
    )
    await p.getByText('Tester', { exact: true }).waitFor()
    await lib.account('退出登录')
    await p.getByText('网易云官网登录').waitFor()
    assert.equal(await p.evaluate(() => window.media.cloud('account')), null)
    console.log('PASS: signing in to NetEase')
  } catch (error) {
    await failed(app, 'cloud-login', error)
  } finally {
    await app.close()
  }
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
