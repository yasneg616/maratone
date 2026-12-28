const { _electron } = require('playwright-core')
const assert = require('node:assert/strict')
const { execFile } = require('node:child_process')
const path = require('node:path')
const chinese = require('./test-chinese.cjs')
const profile = path.resolve('test-output/web-test')

/** The programs of that name that belong to this test, and what is done to them. */
async function programs(name, action) {
  const { stdout } = await require('node:util').promisify(execFile)(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `[Console]::OutputEncoding=[Text.UTF8Encoding]::new($false); Get-CimInstance Win32_Process -Filter "Name='${name}'" | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($env:SIGNAL_TEST_PROFILE) } | ${action}`,
    ],
    {
      windowsHide: true,
      env: {
        ...process.env,
        SIGNAL_TEST_PROFILE: path.join(profile, 'embedded'),
      },
    },
  )
  return stdout.trim().split(/\r?\n/).filter(Boolean)
}
const players = () =>
  programs('MusicView.exe', 'ForEach-Object { $_.CommandLine }')
/** The process that shows the website falls over, as it does when a page freezes
    and Windows ends it. */
const crash = () =>
  programs(
    'msedgewebview2.exe',
    "Where-Object { $_.CommandLine.Contains('--type=renderer') } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force; $_.ProcessId }",
  )
async function checkPanels(page) {
  const fs = require('node:fs')
  const read = fs.readFileSync('native/controls.js', 'utf8')
  const panels = fs.readFileSync('native/panels.js', 'utf8')
  const places = fs.readFileSync('native/places.json').toString('base64')
  const result = await page.evaluate(`(()=>{
   const navigator={mediaSession:{metadata:{title:'测试曲'}}}
   const location={origin:'https://open.spotify.com',pathname:'/playlist/demo',search:''}
   const root=document.createElement('div')
   document.body.prepend(root)
   const run=(command='read',amount=0,query='')=>(${read})(command,amount,true,query,(${panels}),true,true,'${places}')
   try{
     root.innerHTML='<nav></nav><button data-testid="lyrics-button">歌词</button><div data-testid="lyrics-container"><button data-testid="lyrics-line" aria-current="true">测试行</button></div><button data-testid="lyrics-translate-button">翻译</button><section id="fixture"></section>'
     const nav=root.querySelector('nav')
     for(let i=0;i<110;i++){
       const a=document.createElement('a')
       a.href='https://open.spotify.com/playlist/'+i
       a.textContent='同名歌单'
       nav.append(a)
     }
     const row=i=>'<div role="row" aria-rowindex="'+i+'"><div data-testid="tracklist-row"><a href="/track/abc">重复曲目</a><button aria-label="播放"></button><button data-testid="more-button">更多</button></div></div>'
     const tracks=root.querySelector('#fixture')
     tracks.innerHTML=Array.from({length:104},(_,i)=>row(i)).join('')
     run('sync',0);run()
     const s=run()
     const songs=s.entries.filter(e=>e.kind==='song')
     let edits=0,translated=false
     root.querySelector('[data-testid=lyrics-translate-button]').onclick=()=>translated=true
     tracks.querySelector('[data-testid=more-button]').onclick=()=>{
       const menu=document.createElement('div')
       menu.setAttribute('role','menu')
       menu.innerHTML='<button role="menuitem">从歌单中移除</button><button>分享</button>'
       menu.firstChild.onclick=()=>edits++
       root.prepend(menu)
     }
     const options=run('more',songs[0].id).editor.choices
     run('choose',options[0].id+1)
     const before=edits
     run('choose',options[0].id)
     run('choose',options[0].id)
     const d=document.createElement('div')
     d.setAttribute('role','dialog')
     d.innerHTML='<label>歌单名称<input type="text"></label><button>保存</button>'
     root.prepend(d)
     let saved=''
     d.querySelector('button').onclick=()=>saved=d.querySelector('input').value
     const form=run('name',0,btoa('Test List')).editor
     if(saved||form.field!=='Test List')throw Error('Playlist name should remain a draft')
     run('choose',form.choices[0].id)
     if(saved!=='Test List')throw Error('Playlist save not forwarded')
     d.remove()
     run('dismiss')
     const l=run('lyrics',1)
     run('translate')
     const lines=[...root.querySelectorAll('[data-testid=lyrics-line]')]
     if(window.__signalMusic.sung()!==0)throw Error('The line that is sung')
     lines[0].removeAttribute('aria-current')
     lines[0].dataset.active='false'
     lines[0].className=''
     if(window.__signalMusic.sung()!==-1)throw Error('No line is sung')
     lines[0].dataset.active='true'
     const widget=document.createElement('div')
     widget.dataset.testid='now-playing-widget'
     widget.innerHTML='<button data-testid="control-button-heart" aria-pressed="false"></button><button data-testid="more-button"></button>'
     root.append(widget)
     const heart=widget.firstChild
     const account=document.createElement('div')
     account.dataset.testid='user-widget-avatar'
     root.append(account)
     let menus=0
     widget.lastChild.onclick=()=>menus++
     heart.onclick=()=>heart.setAttribute('aria-pressed',heart.getAttribute('aria-pressed')==='false'?'true':'false')
     const id=run().currentId
     run('like',id+1)
     if(run().liked!==false)throw Error('Wrong track liked')
     run('like',id)
     run('like',id)
     if(!run().liked)throw Error('Favorite did not stick')
     run('unlike',id)
     run('currentMore',id)
     if(run().liked||menus!==1)throw Error('Now playing actions')
     run('dismiss')
     widget.remove()
     account.remove()
     tracks.replaceChildren()
     const audio = document.createElement('audio')
     root.prepend(audio)
     // the player's own was found before it
     window.__signalMusic.sound=null
     Object.defineProperties(audio, {
       currentTime: {value:1.5, writable:true},
       duration: {value:30},
       paused: {value:false, writable:true},
     })
     audio.volume=0.8
     if(run().volume!==0.8 || audio.volume!==0.4) throw Error('Web intro gain')
     audio.currentTime=15
     audio.dispatchEvent(new Event('seeked'))
     if(audio.volume!==0.8) throw Error('Web volume did not recover')
     audio.currentTime=29.25
     audio.dispatchEvent(new Event('seeked'))
     if(audio.volume!==0.2 || run().volume!==0.8) throw Error('Web outro gain')
     audio.paused=true
     audio.dispatchEvent(new Event('seeked'))
     if(audio.volume!==0.8) throw Error('Web paused gain')
     run('sync',0)
     return [s.entries.length,songs.length,options.length,before,edits,l.lines[0].active,translated,run().entries.length]
   } finally {window.__signalMusic?.fade?.stop();root.remove();delete window.__signalMusic}
 })()`)
  assert.deepEqual(result, [214, 104, 1, 0, 1, true, true, 110])
}
async function test() {
  const app = await _electron.launch({
    args: ['.', '--mute-audio', '--user-data-dir=' + profile],
  })
  let closed = false
  app.once('close', () => {
    closed = true
  })
  try {
    const p = await app.firstWindow()
    p.setDefaultTimeout(32000)
    const choose = (key) => p.selectOption('select[aria-label=音乐平台]', key)
    await chinese(p)
    await p.evaluate(() => {
      localStorage.removeItem('apple-recent')
      localStorage.removeItem('spotify-recent')
      localStorage.removeItem('twin-allowed')
    })
    await checkPanels(p)
    await choose('cloud')
    await p.waitForSelector('audio', { state: 'attached' })
    await assert.rejects(
      p.evaluate(() => window.media.qq('account')),
      /Inactive platform/,
    )
    await assert.rejects(
      p.evaluate(() => window.media.connection('open')),
      /Invalid connection/,
    )
    await app.evaluate(({ session }) => {
      const s = session.fromPartition('persist:netease-web')
      s.fetch = (_, opts) =>
        new Promise((resolve, reject) => {
          s.testSignal = opts.signal
          opts.signal.addEventListener(
            'abort',
            () => reject(Error('cancelled')),
            { once: true },
          )
        })
    })
    const inflight = p.evaluate(() =>
      window.media.cloud('account').then(
        () => false,
        () => true,
      ),
    )
    await p.evaluate(() => {
      window.media.onConnection((state) => {
        if (state.media) window.lastPlayer = state
      })
    })
    for (const key of ['spotify', 'apple']) {
      await choose(key)
      await p.waitForFunction((k) => window.lastPlayer?.active === k, key)
      await p.waitForFunction(
        (k) => document.querySelector('select').value === k,
        key,
      )
      await assert.rejects(
        p.evaluate(() => window.media.cloud('account')),
        /Inactive platform/,
      )
      await assert.rejects(
        p.evaluate(() => window.media.qq('account')),
        /Inactive platform/,
      )
      await p.getByRole('button', { name: '静音切换' }).click()
      await p.waitForFunction(() => window.lastPlayer.media.muted)
      await p.waitForSelector('.web-slot main')
      await p.waitForSelector('.web-slot .list button:enabled')
      await p.getByRole('button', { name: '音乐库' }).click()
      await p.getByText('我的歌单', { exact: false }).first().waitFor()
      await p.getByRole('button', { name: '播放台', exact: true }).click()
      await p.getByRole('button', { name: '打开搜索' }).click()
      await p.getByLabel('全局搜索').fill('Adele')
      await p.getByLabel('全局搜索').press('Enter')
      await p
        .locator('.web-slot .list button')
        .filter({ hasText: /Rolling In the Deep|Someone Like You/i })
        .first()
        .waitFor()
      console.log(key, await p.locator('.web-slot .list button').count())
      await p.screenshot({
        scale: 'css',
        path: 'test-output/' + key + '-deck.png',
      })
      if (key === 'spotify') {
        await p.waitForFunction(() => window.lastPlayer.media.volume != null)
        await p.getByLabel('音量').fill('0.6')
        await p.waitForFunction(
          () => Math.abs(window.lastPlayer.media.volume - 0.6) < 0.01,
        )
      }
      if (key === 'apple') {
        const song = p
          .locator('.web-slot .list button:enabled')
          .filter({ hasText: /Rolling In the Deep|Someone Like You/i })
          .first()
        await song.click()
        await p.waitForFunction(() => window.lastPlayer.media.position > 0)
        // no song name leaves for another platform before this is answered
        const ask = p.getByRole('dialog', { name: '帮这里的歌找 MV？' })
        await ask.getByRole('button', { name: '不用' }).click()
        assert.equal(
          await p.evaluate(() => localStorage.getItem('twin-videos')),
          null,
        )
        const loop = p.locator('.deck .mode:not(.web-track, .mix)')
        for (const name of ['列表循环', '单曲循环', '不循环']) {
          await loop.click()
          await loop.filter({ hasText: name }).waitFor({ timeout: 4000 })
        }
        console.log('Preview', await p.locator('h1').innerText())
        await p.evaluate(() => window.media.webControl('apple', 'seek', 3500))
        await p.waitForFunction(() => window.lastPlayer.media.position > 9)
        await p
          .getByRole('button', { name: '喜欢 · 本机', exact: true })
          .click()
        await p.getByRole('button', { name: '音乐库', exact: true }).click()
        await p
          .locator('.saved-list summary')
          .filter({ hasText: '本机喜欢' })
          .click()
        await p.locator('.saved-list .web-more').first().click()
        await p.getByRole('button', { name: '加入歌单', exact: true }).click()
        // there is no list yet: it asks for a name at once
        await p.getByRole('textbox', { name: '歌单名' }).fill('试听收藏')
        await p.getByRole('button', { name: '新建并加入' }).click()
        await p
          .locator('.saved-list summary')
          .filter({ hasText: '试听收藏' })
          .click()
        await p.locator('.saved-list[open] .web-more').first().click()
        await p.getByRole('button', { name: '播放台', exact: true }).click()
        await p.waitForFunction(
          () => document.querySelector('.web-slot .art img')?.naturalWidth > 0,
        )
        console.log(
          'Covers',
          await p
            .locator('.web-slot .list img')
            .evaluateAll((images) =>
              images
                .slice(0, 3)
                .map((img) => [new URL(img.src).hostname, img.naturalWidth]),
            ),
        )
        await p.getByRole('button', { name: '歌词', exact: true }).click()
        await p.waitForSelector('.web-lyrics')
        await p.getByRole('button', { name: '播放台', exact: true }).click()
        await p.getByRole('button', { name: '暂停', exact: true }).click()
        await p.waitForFunction(() => !window.lastPlayer.media.playing)
        await p.screenshot({
          scale: 'css',
          path: 'test-output/apple-track.png',
        })
      }
      await p.getByRole('button', { name: '推荐', exact: true }).click()
      await p.waitForFunction(() => {
        const media = window.lastPlayer.media
        return (
          media.home &&
          !media.result &&
          document.querySelector('.caption')?.textContent.includes('推荐') &&
          document.querySelector('.web-slot .list button:enabled')
        )
      })
      console.log(
        key,
        'Home recommendations',
        await p.locator('.list:not(.act-layer *) button').count(),
      )
      const running = await players()
      console.log(key, running)
      assert.equal(running.length, 1)
      assert.match(running[0], key === 'spotify' ? /Spotify/i : /apple/i)
      assert.equal(await inflight, true)
      assert.equal(
        await app.evaluate(
          ({ session }) =>
            session.fromPartition('persist:netease-web').testSignal.aborted,
        ),
        true,
      )
    }
    await choose('qq')
    await p.waitForSelector('audio', { state: 'attached' })
    assert.deepEqual(await players(), [])
    const saved = await p.evaluate(
      () => JSON.parse(localStorage.getItem('apple-recent'))[0],
    )
    assert.ok(saved.position >= 9)
    await p.evaluate(() => {
      window.lastPlayer = null
    })
    await choose('apple')
    await p.waitForFunction(() => window.lastPlayer?.media.entries.length)
    // its page has the songs a little before it listens to the keys
    for (let i = 0; i < 12; i++) {
      if (await p.evaluate(() => window.lastPlayer.media.muted)) break
      await p.getByRole('button', { name: '静音切换' }).click()
      await p.waitForTimeout(2500)
    }
    assert.ok(await p.evaluate(() => window.lastPlayer.media.muted))
    assert.equal(await p.locator('h1').textContent(), saved.title)
    assert.equal(await p.evaluate(() => window.lastPlayer.media.playing), false)
    await p.locator('.deck .play').click()
    await p.waitForFunction((row) => {
      const m = window.lastPlayer.media
      return (
        m.playing &&
        m.title === row.title &&
        Math.abs(row.position - m.position) < 1.5
      )
    }, saved)
    console.log('Apple resumed preview at', saved.position)
    const ended = await crash()
    assert.ok(ended.length, 'No page to end')
    await p.evaluate(() => {
      window.lastPlayer = null
    })
    await p.waitForFunction(() => window.lastPlayer?.media?.entries.length)
    console.log('The page of Apple Music came back by itself')
    await assert.rejects(
      p.evaluate(() => window.media.cloud('account')),
      /Inactive platform/,
    )
    await choose('cloud')
    await p.waitForFunction(
      () => document.querySelector('select').value === 'cloud',
    )
    await choose('spotify')
    await p.waitForFunction(() => window.lastPlayer?.active === 'spotify')
    const exit = app.waitForEvent('close', { timeout: 20000 })
    await app.evaluate(({ BrowserWindow }) =>
      BrowserWindow.getAllWindows()[0].close(),
    )
    await exit
    assert.deepEqual(await players(), [])
    console.log(
      'PASS: exclusive platforms, cancelled requests, close, reopen and shutdown',
    )
  } finally {
    if (!closed) await app.close()
  }
}
test().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
