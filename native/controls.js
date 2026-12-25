function readPlayer(
  command,
  amount,
  muted,
  query,
  panels,
  armed = true,
  fading = true,
) {
  const spotify = location.origin === 'https://open.spotify.com'
  if (!spotify && location.origin !== 'https://music.apple.com') return null
  const find = (s) => document.querySelector(s)
  const test = (id) => find('[data-testid="' + id + '"]')
  const state = (window.__signalMusic ||= {
    sequence: 0,
    shift: 0,
    lists: new Map(),
    songs: new Map(),
  })
  // Apple's own player. Its account can belong to another country than the page, and
  // then even a subscriber hears samples only: their own page is opened instead.
  const kit = spotify ? undefined : window.MusicKit?.getInstance?.()
  const own = document.cookie
    .match(/(?:^|; )itua=([a-z]{2})/i)?.[1]
    .toLowerCase()
  let away
  if (kit?.isAuthorized && own) {
    const here = location.pathname.split('/')[1].toLowerCase()
    if (here === own) sessionStorage.removeItem('maratone-region')
    else if (kit.previewOnly) {
      // Apple can send it back here, going by the network. Then that is how it is.
      if (sessionStorage.getItem('maratone-region') === own) away = own
      else {
        sessionStorage.setItem('maratone-region', own)
        location.assign('/' + own + '/home')
        return null
      }
    }
  }
  // Songs, stations and videos each have an element of their own there.
  const sounds = spotify
    ? []
    : [...document.querySelectorAll('[id^=apple-music]')].filter(
        (el) => el instanceof HTMLMediaElement,
      )
  const audio =
    sounds.find((el) => !el.paused) ||
    (state.sound?.isConnected && state.sound) ||
    sounds[0] ||
    find('audio')
  state.sound = audio
  const bar = test('playback-progressbar')?.querySelector('input[type=range]')
  const volume = test('volume-bar')?.querySelector('input[type=range]')
  const skips = document.querySelectorAll('.skip__button')
  const buttons = spotify
    ? {
        previous: test('control-button-skip-back'),
        toggle: test('control-button-playpause'),
        next: test('control-button-skip-forward'),
      }
    : {
        previous: skips[0],
        next: skips[1],
        toggle: find(
          '.playback-play__pause:not([aria-hidden=true]),.playback-play__play:not([aria-hidden=true]),.playback-play__stop:not([aria-hidden=true])',
        ),
      }
  const loop = spotify
    ? test('control-button-repeat')
    : find('amp-playback-controls-repeat')?.shadowRoot?.querySelector('button')
  const mix = spotify
    ? test('control-button-shuffle')
    : find('amp-playback-controls-shuffle')?.shadowRoot?.querySelector('button')
  const enabled = (b) =>
    !!b && !b.disabled && b.getAttribute('aria-disabled') !== 'true'
  function setRange(el, fraction) {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      'value',
    ).set.call(el, String(fraction * Number(el.max)))
    for (const event of ['input', 'change'])
      el.dispatchEvent(new Event(event, { bubbles: true }))
  }
  const session = navigator.mediaSession
  const meta = session?.metadata
  // Whole songs go into one element, one behind the other, so its time runs on and
  // its length grows. Apple's player knows better but only in full seconds: the
  // element's finer number is taken where the two agree.
  function clock() {
    const raw = audio?.currentTime || 0
    const item = kit?.nowPlayingItem
    let at = raw
    let length = Number(audio?.duration) || 0
    if (item) {
      const near = (whole, all) => all.find((n) => Math.abs(n - whole) < 1)
      const whole = kit.currentPlaybackTime
      const begun = window.mseBuffer?.currentTimestampOffset || 0
      at = near(whole, [raw - begun, raw - state.shift, raw])
      if (at === undefined) {
        state.shift = raw - whole
        at = whole
      }
      const full = kit.currentPlaybackDuration
      length = near(full, [length, item.playbackDuration / 1000]) ?? full
    }
    return [Math.max(0, at), Number.isFinite(length) ? length : 0]
  }
  const [at, duration] =
    enabled(bar) && bar.max > 0
      ? [Number(bar.value) / 1000, Number(bar.max) / 1000]
      : clock()
  const playing = spotify
    ? session?.playbackState === 'playing' ||
      (/pause|暂停|暫停/i.test(buttons.toggle?.ariaLabel) && duration > 0)
    : !!(audio && !audio.paused) ||
      buttons.toggle?.classList.contains('playback-play__pause')
  const fraction = Math.max(0, Math.min(1, amount / 10000))
  if (enabled(buttons[command])) buttons[command].click()
  // off, the whole list, one song: each press goes one step on
  if (command === 'repeat' && enabled(loop)) loop.click()
  if (command === 'shuffle' && enabled(mix)) mix.click()
  const checked = loop?.getAttribute('aria-checked')
  const repeat = !loop
    ? undefined
    : /mode--1/.test(loop.className) || checked === 'mixed'
      ? 'one'
      : /mode--2/.test(loop.className) || checked === 'true'
        ? 'all'
        : 'off'
  if (command === 'pause' && playing && enabled(buttons.toggle))
    buttons.toggle.click()
  if (command === 'seek') {
    if (enabled(bar)) setRange(bar, fraction)
    // only Apple's player fetches the part of a whole song that is not there yet
    else if (kit?.nowPlayingItem)
      Promise.resolve(kit.seekToTime(duration * fraction)).catch(() => {})
    else if (audio && Number.isFinite(audio.duration))
      audio.currentTime = audio.duration * fraction
  }
  const signIn = test(spotify ? 'login-button' : 'sign-in-button')
  const account =
    test('user-widget-link') ||
    test('user-widget-avatar') ||
    test('account-menu') ||
    find('a[href*="/library/"]')
  // Apple fetches a picture once its row is seen, and says before where it lies.
  function cover(img) {
    const parts = img?.closest('picture')?.querySelector('source')?.srcset
    return (
      img?.currentSrc ||
      parts?.split(',').at(-1).trim().split(' ')[0] ||
      img?.src
    )
  }
  const playlist = /\/playlist(s)?\//.test(location.pathname)
  const home = spotify
    ? /^\/(?:intl-[a-z-]+\/?)?$/.test(location.pathname)
    : /^\/(?:[a-z]{2}\/)?(?:home|listen-now|new|browse)?\/?$/.test(
        location.pathname,
      )
  // Apple writes down every loudness it sees for the next visit: not those of a fade.
  if (!spotify && !state.keeps) {
    state.keeps = true
    const write = Storage.prototype.setItem
    Storage.prototype.setItem = function (key, value) {
      const loud = /^music-app-pref:volume/.test(key) && state.fade
      write.call(this, key, loud ? state.fade.base : value)
    }
  }
  // Fade only the local media element. The site slider can control another device.
  if (state.fade && state.fade.audio !== audio) {
    state.fade.stop()
    state.fade = null
  }
  state.fading = fading
  if (audio && !state.fade) {
    let applied = audio.volume
    const fade = { audio, base: applied, clock }
    function tick() {
      if (audio.volume !== applied) fade.base = audio.volume
      const [now, whole] = fade.clock()
      const length = whole || Infinity
      const edge = Math.min(now, length - now)
      const gain =
        audio.paused || !state.fading
          ? 1
          : Math.min(1, Math.max(0, edge) / Math.min(3, length / 2))
      applied = fade.base * gain
      if (audio.volume !== applied) audio.volume = applied
    }
    const timer = setInterval(tick, 40)
    audio.addEventListener('play', tick)
    audio.addEventListener('seeked', tick)
    fade.stop = () => {
      clearInterval(timer)
      audio.removeEventListener('play', tick)
      audio.removeEventListener('seeked', tick)
      audio.volume = fade.base
    }
    fade.tick = tick
    state.fade = fade
    tick()
  }
  if (state.fade) state.fade.clock = clock
  if (command === 'volume') {
    if (enabled(volume)) setRange(volume, fraction)
    else if (state.fade) {
      state.fade.base = fraction
      state.fade.tick()
    }
  }
  const route = location.pathname + location.search
  if (state.route !== route || (signIn && state.wasConnected)) {
    state.route = route
    state.songs.clear()
    state.pending = null
    state.menu = null
    state.scan = playlist ? 'songs' : ''
    state.start = true
    state.quiet = state.waited = 0
  }
  state.wasConnected = !signIn
  if (signIn) state.lists.clear()
  // lyrics 2: the words are wanted when there is nothing else to do here
  if (
    command === 'dismiss' ||
    command === 'search' ||
    (command === 'lyrics' && amount !== 2)
  )
    state.pending = null
  if (command === 'sync') {
    state.scan = amount ? 'lists' : 'songs'
    state[state.scan].clear()
    state.pending = null
    state.start = true
    state.quiet = state.waited = 0
  }
  let notice = ''
  // what the page itself could not play, and what it wants to be answered
  const refusal = !spotify && find('dialog.error[open]')
  if (refusal) {
    notice = refusal.innerText.trim().split(/\n+/).slice(0, 2).join(' · ')
    refusal.querySelector('button:last-of-type')?.click()
  }
  const asking =
    !spotify &&
    [
      ...document.querySelectorAll(
        'iframe[src*="/includes/commerce/"],[data-testid=modal]',
      ),
    ].some((el) => {
      const { width, height } = el.getBoundingClientRect()
      return (
        width > 200 &&
        height > 200 &&
        getComputedStyle(el).visibility === 'visible'
      )
    })
  const actions = new Map()
  const entries = []
  const scrollers = {}
  function viewport(el) {
    for (let p = el.parentElement; p; p = p.parentElement) {
      if (
        p.scrollHeight > p.clientHeight + 2 &&
        p.clientHeight &&
        /scroll|auto/.test(getComputedStyle(p).overflowY)
      )
        return p
    }
    return document.scrollingElement
  }
  function add(title, artist, image, button, kind, key, more) {
    title = title?.trim().slice(0, 160)
    if (!title || !button) return
    const group =
      kind === 'library' ? 'lists' : playlist && kind === 'song' ? 'songs' : ''
    let id = 0
    const identity = key || [kind, title, artist].join('|')
    for (const c of identity)
      id = (Math.imul(id, 31) + c.charCodeAt(0)) & 0x7fffffff
    if (actions.has(id)) return
    const item = {
      id,
      title,
      disabled: !enabled(button),
      artist: artist?.trim().slice(0, 120),
      image: image?.startsWith('https://') ? image : undefined,
      kind,
      canEdit: !!more,
    }
    actions.set(id, { button, more })
    if (group) {
      const box = (scrollers[group] ||= viewport(button))
      state[group].set(id, { item, top: box?.scrollTop || 0 })
    } else if (entries.length < 90) entries.push(item)
  }
  if (!signIn)
    for (const a of document.querySelectorAll(
      '[data-testid=library-list] a[href*="/playlist/"],[data-testid=your-library] a[href*="/playlist/"],nav a[href*="/playlist/"],aside a[href*="/playlist/"],[data-testid="rootlist"] a[href*="/playlist/"],[data-testid="library-page"] a[href*="/playlist/"],a[href*="/library/playlist/"],a[href*="/library/playlists/"]',
    )) {
      add(
        a.textContent.trim() ||
          a.ariaLabel ||
          a.title ||
          a.closest('[role=listitem]')?.innerText?.split('\n')[0],
        '',
        cover(a.querySelector('img')),
        a,
        'library',
        a.pathname,
      )
    }
  const rows = spotify
    ? '[data-testid=tracklist-row]'
    : '[data-testid=track-lockup],.songs-list-row,[data-testid=song-cell]'
  let index = 0
  for (const row of document.querySelectorAll(rows)) {
    index++
    const get = (s) => row.querySelector(s)
    const name = get(
      'a[href*="/track/"],[data-testid=track-title],[data-testid=track-lockup-title],.songs-list-row__song-name,[data-testid=song-name]',
    )
    const by = get(
      'a[href*="/artist/"],[data-testid=track-lockup-subtitle],.songs-list-row__by-line',
    )
    const play = get(
      spotify
        ? 'button[aria-label]'
        : 'button[data-testid=play-button],button.play-button',
    )
    if (spotify && !/play|播放|pause|暂停|暫停/i.test(play?.ariaLabel)) continue
    const pos =
      row.dataset.row ??
      row.closest('[aria-rowindex]')?.getAttribute('aria-rowindex') ??
      index
    add(
      name?.textContent,
      by?.textContent,
      cover(get('img')),
      play,
      'song',
      [route, pos, name?.textContent, by?.textContent].join('|'),
      get('[data-testid=more-button]')?.closest('button'),
    )
  }
  if (!playlist)
    for (const card of document.querySelectorAll(
      '[data-encore-id=card],.editorial-card,.artwork-lockup,[data-testid=artwork-lockup]',
    )) {
      const link = card.querySelector('a[href]')
      const name =
        link?.textContent?.trim() ||
        card.querySelector('[data-encore-id=text]')?.textContent ||
        card.querySelector('img')?.alt
      const artist = card.querySelector('a[href*="/artist/"]')?.textContent
      const play = card.querySelector('button[data-testid=play-button]')
      const path = link?.pathname || ''
      const kind = path.includes('/playlist/')
        ? 'playlist'
        : path.includes('/artist/')
          ? 'artist'
          : path.includes('/album/')
            ? 'album'
            : 'song'
      if (!play && !link) continue
      add(
        name,
        artist === name ? '' : artist,
        cover(card.querySelector('img')),
        kind === 'playlist' && link ? link : play || link,
        play ? kind : 'open',
        link?.pathname && link.pathname + link.search,
      )
    }
  if (state.scan && command === 'read') {
    const group = state.scan
    const box = scrollers[group]
    // Apple hands out a long list by the hundred: the next ones are asked for when
    // this sign comes into view, and they may take longer than a list that is over
    const rest =
      !spotify && box?.querySelector('[data-testid=infinite-scroll-spinner]')
    if (state.known !== state[group].size) {
      state.known = state[group].size
      state.waited = 0
    }
    if (box && state.start) {
      state.quiet = 0
      if (box.scrollTop > 0) state[group].clear()
      box.scrollTop = 0
      state.start = false
    } else if (rest) {
      state.quiet = 0
      // what did not come is asked for again when the sign has been out of view;
      // after a minute without a song more there is nothing to wait for
      if (++state.waited > 90) state.scan = ''
      else if (state.waited % 15) rest.scrollIntoView({ block: 'center' })
      else box.scrollTop = 0
    } else if (box && box.scrollTop + box.clientHeight < box.scrollHeight - 3) {
      const before = box.scrollTop
      box.scrollTop += Math.max(1, Math.floor(box.clientHeight * 0.75))
      state.quiet = box.scrollTop === before ? state.quiet + 1 : 0
    } else state.quiet++
    if (state.quiet >= (box ? 4 : 12)) state.scan = ''
  }
  for (const { item } of state.lists.values()) entries.push(item)
  if (playlist) for (const { item } of state.songs.values()) entries.push(item)
  if (command === 'pick' || command === 'more') {
    const more = command === 'more'
    // the rest of the list is read on after a song has been chosen from it; a menu
    // would close when the page moves
    const scan = more ? '' : state.scan || state.pending?.scan || ''
    state.scan = ''
    state.pending = { id: amount, more, scan, tries: 0 }
  }
  let menuButton
  if (state.pending) {
    const request = state.pending
    const action = actions.get(request.id)
    const group = state.lists.has(request.id) ? 'lists' : 'songs'
    const record = state[group].get(request.id)
    if (action) {
      state.pending = null
      state.scan = request.scan
      if (request.more) menuButton = action.more
      else if (enabled(action.button)) action.button.click()
      else notice = '该曲目暂不可用'
    } else if (record && scrollers[group] && ++request.tries < 8)
      scrollers[group].scrollTop = record.top
    else {
      state.pending = null
      state.scan = request.scan
      notice = '列表已更新，请重新同步'
    }
  }
  if (command === 'login') signIn?.click()
  if (command === 'recommend') {
    state.scan = ''
    state.pending = null
    state.searching = null
    if (spotify) {
      if (!home) (test('home-button') || find('a[href="/"]'))?.click()
    } else {
      const link = (signIn ? test('new') : test('home')) || test('new')
      if (link && link.pathname !== location.pathname) link.click()
    }
  }
  if (command === 'search') {
    const term = new TextDecoder().decode(
      Uint8Array.from(atob(query), (c) => c.charCodeAt(0)),
    )
    if (!spotify && !find('#search-input-form'))
      find('a[href*="/search"]')?.click()
    let retries = 0
    function search() {
      if (state.searching !== search) return
      const box = find(
        spotify
          ? 'input[data-testid=search-input]'
          : '#search-input-form input[type=search]',
      )
      if (!box) {
        if (
          !spotify &&
          retries === 10 &&
          !location.pathname.endsWith('/search')
        )
          find('a[href*="/search"]')?.click()
        if (++retries < 55) setTimeout(search, 150)
        return
      }
      box.focus()
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      ).set.call(box, term)
      box.dispatchEvent(new Event('input', { bubbles: true }))
      if (!spotify)
        setTimeout(() => {
          if (
            state.searching === search &&
            box.isConnected &&
            box.value === term
          )
            box.form?.requestSubmit()
        }, 550)
    }
    state.searching = search
    search()
  }
  const title =
    meta?.title || test('context-item-link')?.textContent || audio?.title || ''
  const artist =
    meta?.artist || test('context-item-info-artist')?.textContent || ''
  const identity = JSON.stringify([title, artist, meta?.album])
  if (state.identity !== identity) {
    state.identity = identity
    state.currentId = ++state.sequence
  }
  // Only target the now-playing widget, never a similarly named search result.
  const widget = spotify
    ? test('now-playing-widget')
    : test('player-lcd') || find('.web-chrome-playback-lcd')
  let liked, currentMore
  if (title && account && !signIn) {
    for (const button of widget?.querySelectorAll('button') || []) {
      if (!enabled(button)) continue
      const label = (button.ariaLabel || button.title || '').trim()
      if (
        button.dataset.testid === 'more-button' ||
        /^(更多|更多选项|more|more options)$/i.test(label)
      )
        currentMore = button
      const pressed = button.getAttribute('aria-pressed')
      let saved
      if (
        /^(add to liked songs|save to your library|add to favorites|favorite|添加到喜欢的歌曲|添加到音乐库|保存到音乐库|加入喜好項目|加入喜爱|加入喜好|喜欢|加入最愛|添加到喜爱)$/i.test(
          label,
        )
      )
        saved = false
      if (
        /^(remove from (liked songs|your library|favorites)|unfavorite|从喜欢的歌曲中移除|从音乐库中移除|从喜爱中移除|取消喜欢|從喜好項目移除)$/i.test(
          label,
        )
      )
        saved = true
      if (
        /^(control-button-heart|favorite-button|add-to-library-button)$/.test(
          button.dataset.testid,
        ) &&
        ['true', 'false'].includes(pressed)
      )
        saved = pressed === 'true'
      else if (button.dataset.testid === 'favorite-button')
        saved = button.classList.contains('is-favorited')
      if (saved === undefined || liked !== undefined) continue
      liked = saved
      if (amount === state.currentId && command === (saved ? 'unlike' : 'like'))
        button.click()
    }
    // Some players expose the playlist menu only on the active row.
    if (!currentMore && artist) {
      const matches = entries.filter(
        (e) =>
          e.kind === 'song' &&
          e.title === title &&
          e.artist === artist &&
          actions.get(e.id)?.more &&
          /pause|暂停|暫停/i.test(actions.get(e.id).button.ariaLabel || ''),
      )
      if (matches.length === 1) currentMore = actions.get(matches[0].id).more
    }
    if (command === 'currentMore' && amount === state.currentId)
      menuButton = currentMore
  }
  const artwork =
    meta?.artwork?.at(-1)?.src ||
    find('[data-testid=now-playing-widget] img, [data-testid=player-lcd] img')
      ?.src
  return {
    ...panels({
      command,
      amount,
      query,
      state,
      menuButton,
      playlist,
      title,
      signIn,
    }),
    playlist,
    playlistName: playlist
      ? (
          find('main h1') ||
          find('[data-testid=entityTitle] h1') ||
          find('[role=main] h1') ||
          (!spotify && find('h1'))
        )?.textContent
          ?.trim()
          .slice(0, 130)
      : undefined,
    home,
    currentId: state.currentId,
    liked,
    canAddCurrent: !!currentMore,
    editorial: !spotify && /\/(new|browse)\/?$/.test(location.pathname),
    scanning: state.scan,
    entries,
    notice,
    guest: !!signIn,
    signedIn: !signIn && !!account,
    asking,
    away,
    // 1: Apple's word for half a minute of a song
    sample: kit?.nowPlayingItem?.playbackType === 1,
    result: location.pathname.includes('/search')
      ? spotify
        ? decodeURIComponent(location.pathname.split('/')[2] || '')
        : new URLSearchParams(location.search).get('term') || ''
      : '',
    artwork: artwork?.startsWith('https://') ? artwork : undefined,
    title: title.slice(0, 240),
    artist: artist.slice(0, 200),
    playing: armed && !!playing,
    muted,
    position: at,
    duration,
    previous: enabled(buttons.previous),
    next: enabled(buttons.next),
    toggle: enabled(buttons.toggle),
    repeat,
    canRepeat: enabled(loop),
    // Spotify's own mix of the two is a kind of random too
    shuffle: mix
      ? /^(true|mixed)$/.test(
          mix.getAttribute('aria-checked') || mix.getAttribute('aria-pressed'),
        ) || /mode--1/.test(mix.className)
      : undefined,
    canShuffle: enabled(mix),
    volume: enabled(volume) ? Number(volume.value) : (state.fade?.base ?? null),
  }
}
