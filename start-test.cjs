/** What somebody sees who starts MARATONE for the first time, on computers that
    speak different languages: node start-test.cjs [packaged program] [offline]
    Linux tells a program its language by LC_ALL and LANG, the others by --lang
    here. `offline` is for a computer without a network (see build.yml): the
    AppImage catalog looks at new programs like that, and without any language. */
const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const path = require('node:path')
const fs = require('node:fs')

const offline = process.argv.includes('offline')
const executablePath = process.argv.slice(2).find((a) => a !== 'offline')
const linux = process.platform === 'linux'

async function start(system, id, deck) {
  fs.mkdirSync('test-output', { recursive: true })
  const profile = fs.mkdtempSync(path.resolve('test-output/start-'))
  const env = { ...process.env }
  for (const name of ['LANGUAGE', 'LC_ALL', 'LC_MESSAGES', 'LANG'])
    delete env[name]
  if (system) env.LC_ALL = system
  const app = await _electron.launch({
    executablePath: executablePath && path.resolve(executablePath),
    env,
    args: [
      ...(executablePath ? [] : ['.']),
      '--mute-audio',
      '--user-data-dir=' + profile,
      ...(linux
        ? []
        : ['--lang=' + (/^(C|)$/.test(system) ? 'en-US' : system)]),
    ],
  })
  try {
    const page = await app.firstWindow()
    page.setDefaultTimeout(process.env.CI ? 60000 : 9000)
    await page.waitForSelector('.rail')
    await page.keyboard.press('Escape') // on with the opening
    await page.waitForSelector('.opening', { state: 'detached' })
    if (offline)
      await page.locator('output').first().waitFor({ state: 'attached' })
    // the three ways to begin, in the same language
    const signs = page.locator('.slab-sign')
    await signs.first().waitFor()
    assert.equal(await signs.count(), 3)
    assert.equal(
      (await signs.first().innerText()).trim(),
      { en: 'PLAY', ja: '聴', ko: '듣기', 'zh-TW': '聽', 'zh-CN': '听' }[id],
    )
    const seen = await page.evaluate(() => ({
      says: navigator.language,
      id: document.documentElement.lang,
      deck: document.querySelector('.rail .item-label').textContent,
      chosen: localStorage.getItem('maratone-language'),
      message: document.querySelector('output')?.textContent,
      text: document.body.innerText,
    }))
    console.log(
      system || '(none)',
      '→',
      seen.says,
      '|',
      seen.id,
      '|',
      seen.message,
    )
    await page.screenshot({
      path: `test-output/start-${system || 'none'}.png`,
      scale: 'css',
    })
    assert.equal(seen.id, id)
    assert.equal(seen.deck, deck)
    assert.equal(seen.chosen, null)
    if (id === 'en') {
      assert.doesNotMatch(
        seen.text,
        /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/,
      )
      if (offline) assert.match(seen.message, /^You are offline\./)
    }
  } finally {
    await app.close()
    fs.rmSync(profile, {
      recursive: true,
      force: true,
      maxRetries: 10,
      retryDelay: 200,
    })
  }
}

async function test() {
  const of = (tag) => (linux ? tag.replace('-', '_') + '.UTF-8' : tag)
  await start('', 'en', 'Deck')
  await start('C', 'en', 'Deck')
  await start(of('fr-FR'), 'en', 'Deck')
  await start(of('ja-JP'), 'ja', '再生')
  await start(of('ko-KR'), 'ko', '플레이어')
  await start(of('zh-TW'), 'zh-TW', '播放台')
  await start(of('zh-CN'), 'zh-CN', '播放台')
}

test().then(
  () => console.log('PASS: the first start in every language'),
  (error) => {
    console.error(error)
    process.exit(1)
  },
)
