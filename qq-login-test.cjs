/** Signing in to QQ Music: the website's own window and its own page after a
    sign-in, with made-up answers in place of the server's. No account is used and
    nothing made up leaves this computer. */
const { _electron } = require('playwright-core')
const path = require('node:path')
const fs = require('node:fs')
const assert = require('node:assert/strict')
const chinese = require('./test-chinese.cjs')
const library = require('./test-library.cjs')

const accounts = {
  // 19 digits: as a JavaScript number it would be somebody else's
  wechat: {
    type: 2,
    id: '1152921500000000123',
    cookies: [
      'wxopenid=openid',
      'wxuin=1152921500000000123',
      'qm_keyst=W_X_made_up',
    ],
  },
  qq: {
    type: 1,
    id: 123456789,
    cookies: ['uin=o0123456789', 'qqmusic_key=Q_H_L_made_up'],
  },
}

async function test(kind) {
  const { type, id, cookies } = accounts[kind]
  const profile = fs.mkdtempSync(path.resolve('test-output/qq-login-'))
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + profile],
  })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(12000)
    const click = (name) => p.getByRole('button', { name, exact: true }).click()
    await p.waitForSelector('header')
    await p.evaluate(() => localStorage.setItem('source', 'qq'))
    await chinese(p)
    await p.reload()
    await p.waitForSelector('header')
    await app.evaluate(({ session }) => {
      const s = session.fromPartition('persist:qq-music')
      const original = s.fetch.bind(s)
      s.asked = []
      s.fetch = async (url, options) => {
        const { pathname, searchParams } = new URL(url)
        if (/fcg_user_created_diss/.test(pathname)) {
          s.asked.push(searchParams.get('hostuin'))
          return Response.json({ data: { disslist: [] } })
        }
        if (/fcg_get_profile_order_asset/.test(pathname)) {
          s.asked.push(searchParams.get('userid'))
          return Response.json({ data: { cdlist: [] } })
        }
        // the rest is asked for as a guest
        return original(url, { ...options, credentials: 'omit' })
      }
    })
    assert.equal(await p.evaluate(() => window.media.qq('account')), null)

    await p.locator('.rail button').nth(1).click()
    const opened = app.waitForEvent('window')
    await click('QQ 音乐官网登录')
    const popup = await opened
    await popup.waitForLoadState()
    // both ways in are there
    await popup.getByText('立即登录', { exact: true }).first().click()
    await popup.getByText('QQ登录', { exact: true }).first().waitFor()
    const way = kind === 'qq' ? 'graph.qq.com' : 'open.weixin.qq.com'
    if (kind === 'wechat')
      await popup.getByText('微信登录', { exact: true }).first().click()
    const form = await popup.waitForSelector(`iframe[src*="${way}"]`)
    const inside = await form.contentFrame()
    // where QQ itself is running, its page asks first which way it should be
    await inside.waitForFunction(
      () =>
        document.querySelector('iframe, canvas, svg, img[src*="qrcode"]') ||
        document.body.innerText.includes('扫码登录'),
    )
    await popup.waitForTimeout(1500)
    await popup.screenshot({ path: `test-output/qq-login-${kind}.png` })
    // a check of the account may open a window of its own, other sites may not
    const windows = () =>
      app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows().length)
    const before = await windows()
    const [check] = await Promise.all([
      app.waitForEvent('window'),
      popup.evaluate(() => void open('https://y.qq.com/favicon.ico')),
    ])
    await popup.evaluate(() => void open('https://example.com/'))
    assert.equal(await windows(), before + 1)
    await check.close()

    // what the page does behind that, with the server's answer made up
    const closed = popup.waitForEvent('close')
    let entries = 0
    await popup.context().route('**/*', (route) => {
      const request = route.request()
      const { hostname } = new URL(request.url())
      if (hostname === 'y.qq.com') return route.continue()
      if (!/LoginServer/.test(request.postData() || '')) return route.abort()
      entries++
      return route.fulfill({
        status: 200,
        headers: {
          'Content-Type': 'application/json',
          'Access-Control-Allow-Origin': 'https://y.qq.com',
          'Access-Control-Allow-Credentials': 'true',
          'Set-Cookie': cookies
            .map((c) => c + '; Domain=y.qq.com; Path=/; Max-Age=600; Secure')
            .join('\n'),
        },
        body: '{"code":0,"req":{"code":0,"data":{}}}',
      })
    })
    const back = encodeURIComponent('https://y.qq.com/n/ryqq/profile')
    await popup
      .goto(
        `https://y.qq.com/portal/wx_redirect.html?login_type=${type}&code=made-up&surl=${back}`,
      )
      .catch(() => {})
    await closed
    assert.equal(entries, 1)

    // the window is gone by itself, and the player knows who it is
    assert.equal((await p.evaluate(() => window.media.qq('account'))).id, id)
    await p.waitForSelector('.rail button.active:not([aria-label])')
    await p.locator('.rail button').nth(1).click()
    await p.getByText('QQ 音乐 · ' + String(id).slice(-4)).waitFor()
    const asked = await app.evaluate(
      ({ session }) => session.fromPartition('persist:qq-music').asked,
    )
    assert.ok(asked.length >= 2)
    assert.deepEqual([...new Set(asked)], [String(id)])
    await p.screenshot({ path: `test-output/qq-signed-in-${kind}.png` })
    await library(p).account('退出登录')
    await p
      .getByRole('button', { name: 'QQ 音乐官网登录', exact: true })
      .waitFor()
    assert.equal(await p.evaluate(() => window.media.qq('account')), null)
    console.log('PASS: signing in to QQ Music with', kind)
  } finally {
    await app.close()
  }
}
Promise.allSettled(Object.keys(accounts).map(test)).then((all) => {
  for (const { reason } of all)
    if (reason) {
      console.error(reason)
      process.exitCode = 1
    }
})
