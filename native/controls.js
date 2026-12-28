function readPlayer(
  command,
  amount,
  muted,
  query,
  panels,
  armed = true,
  fading = true,
  places = '',
  repairs = '',
) {
  const spotify = location.origin === 'https://open.spotify.com'
  if (!spotify && location.origin !== 'https://music.apple.com') return null
  const state = (window.__signalMusic ||= {
    sequence: 0,
    shift: 0,
    lists: new Map(),
    songs: new Map(),
  })
  // Where things stand on the page (places.json): as this version came with it, and
  // name by name as it has been repaired since. That is only ever a selector: what is
  // unknown here, or means nothing to the page, is not taken.
  if (state.from !== places + '|' + repairs) {
    state.from = places + '|' + repairs
    const read = (text) => {
      try {
        const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
        const all = JSON.parse(new TextDecoder().decode(bytes))
        return all[spotify ? 'spotify' : 'apple'] || {}
      } catch {
        return {}
      }
    }
    const fits = (s) => {
      if (typeof s !== 'string' || !s || s.length > 400) return false
      try {
        document.createDocumentFragment().querySelector(s)
        return true
      } catch {
        return false
      }
    }
    state.at = read(places)
    const better = read(repairs)
    for (const name of Object.keys(state.at)) {
      const all = Object.hasOwn(better, name) && better[name]
      if (
        Array.isArray(all) &&
        all.length &&
        all.length < 20 &&
        all.every(fits)
      )
        state.at[name] = all
    }
  }
  const at = (name) => state.at[name] || []
  /** the first of them that is there, in the order of the list */
  const find = (name, root = document) => {
    for (const s of at(name)) {
      const el = root.querySelector(s)
      if (el) return el
    }
    return null
  }
  const every = (name, root = document) =>
    at(name).length ? [...root.querySelectorAll(at(name).join())] : []
  const one = (s) => document.querySelector(s)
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
    one('audio')
  state.sound = audio
  const bar = find('bar')
  const volume = find('volume')
  const skips = every('skip')
  const buttons = {
    previous: spotify ? find('previous') : skips[0],
    next: spotify ? find('next') : skips[1],
    toggle: find('toggle'),
  }
  // Apple's stand in a part of their own
  const inner = (el) => (spotify ? el : el?.shadowRoot?.querySelector('button'))
  const loop = inner(find('repeat'))
  const mix = inner(find('shuffle'))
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
  const [time, duration] =
    enabled(bar) && bar.max > 0
      ? [Number(bar.value) / 1000, Number(bar.max) / 1000]
      : clock()
  // what the key of a song that plays is called, on Spotify's pages
  const pauses = /pause|暂停|暫停|一時停止|일시/i
  const playing = spotify
    ? session?.playbackState === 'playing' ||
      (pauses.test(buttons.toggle?.ariaLabel) && duration > 0)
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
  const signIn = find('login')
  const account = find('account')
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
  const refusal = !spotify && one('dialog.error[open]')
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
  /** what stands on a link, or beside it */
  const nameOf = (el) =>
    el.textContent.trim() ||
    el.ariaLabel ||
    el.title ||
    el.closest('[role=listitem]')?.innerText?.split('\n')[0]
  if (!signIn && !spotify)
    for (const a of every('list'))
      add(
        nameOf(a),
        '',
        cover(a.querySelector('img')),
        a,
        'library',
        a.pathname,
      )
  // Spotify's playlists go by their number, wherever on a row that stands: only the
  // view with the covers has links, in the lists a row is a button.
  if (!signIn && spotify) {
    const number = (el) =>
      /[:/]playlist[:/](\w+)/.exec(
        [
          el.id,
          el.getAttribute('aria-labelledby'),
          el.getAttribute('href'),
        ].join(' '),
      )?.[1]
    const found = new Map()
    for (const shelf of every('shelf'))
      for (const el of every('list', shelf)) {
        const n = number(el)
        if (n) found.set(n, (found.get(n) || new Set()).add(el))
      }
    for (const [n, marks] of found) {
      const [first] = marks
      const own = (el) => !number(el) || number(el) === n
      let row = at('listRow').length && first.closest(at('listRow').join())
      // a frame round several of them is no row
      if (!row || !every('list', row).every(own)) row = first
      const keys = [row, ...every('listOpen', row)].filter((el) =>
        at('listOpen').some((s) => el.matches(s)),
      )
      const open =
        keys.find((el) => number(el) === n) || keys.find(own) || first
      // of a narrow sidebar only the covers are left
      const name = [row, ...marks, find('listName', row)].find(
        (el) => el && at('listName').some((s) => el.matches(s)),
      )
      const image = row.querySelector('img')
      add(
        name?.textContent.trim() || nameOf(open) || nameOf(row) || image?.alt,
        '',
        cover(image),
        open,
        'library',
        '/playlist/' + n,
      )
    }
  }
  let index = 0
  for (const row of every('song')) {
    index++
    const name = find('songName', row)
    const by = find('songArtist', row)
    const play = find('songPlay', row)
    // a row that cannot be played has only the keys for liking and for its menu; their
    // names are of no use, the page speaks the listener's language
    if (spotify && play?.matches('[aria-checked],[aria-haspopup]')) continue
    const pos =
      row.dataset.row ??
      row.closest('[aria-rowindex]')?.getAttribute('aria-rowindex') ??
      index
    add(
      name?.textContent,
      by?.textContent,
      cover(row.querySelector('img')),
      play,
      'song',
      [route, pos, name?.textContent, by?.textContent].join('|'),
      find('songMore', row)?.closest('button'),
    )
  }
  if (!playlist)
    for (const card of every('card')) {
      const link = card.querySelector('a[href]')
      const name =
        link?.textContent?.trim() ||
        find('cardName', card)?.textContent ||
        card.querySelector('img')?.alt
      const artist = card.querySelector('a[href*="/artist/"]')?.textContent
      const play = find('cardPlay', card)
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
      if (!home) find('home')?.click()
    } else {
      const fresh = one('[data-testid=new]')
      const link = (!signIn && find('home')) || fresh
      if (link && link.pathname !== location.pathname) link.click()
    }
  }
  /** what Spotify's page has searched for; it leaves a % as it is */
  function sought() {
    const [, words = ''] =
      /^(?:\/intl-[^/]+)?\/search\/([^/]*)/.exec(location.pathname) || []
    return decodeURIComponent(words.replace(/%(?![0-9a-f]{2})/gi, '%25'))
  }
  if (command === 'search') {
    const term = new TextDecoder().decode(
      Uint8Array.from(atob(query), (c) => c.charCodeAt(0)),
    )
    if (!spotify && !one('#search-input-form'))
      one('a[href*="/search"]')?.click()
    let retries = 0
    function search() {
      if (state.searching !== search) return
      const box = find('search')
      if (!box) {
        if (
          !spotify &&
          retries === 10 &&
          !location.pathname.endsWith('/search')
        )
          one('a[href*="/search"]')?.click()
        if (++retries < 55) setTimeout(search, 150)
        return
      }
      box.focus()
      Object.getOwnPropertyDescriptor(
        HTMLInputElement.prototype,
        'value',
      ).set.call(box, term)
      box.dispatchEvent(new Event('input', { bubbles: true }))
      // Spotify used to search while one types. For some accounts it only shows
      // suggestions now, and searches once the form is sent (issue 26).
      setTimeout(() => {
        if (
          state.searching === search &&
          box.isConnected &&
          box.value === term &&
          !(spotify && sought() === term)
        )
          box.form?.requestSubmit()
      }, 550)
    }
    state.searching = search
    search()
  }
  const title = meta?.title || find('title')?.textContent || audio?.title || ''
  const artist = meta?.artist || find('artist')?.textContent || ''
  const identity = JSON.stringify([title, artist, meta?.album])
  if (state.identity !== identity) {
    state.identity = identity
    state.currentId = ++state.sequence
  }
  // Only target the now-playing widget, never a similarly named search result.
  const widget = find('now')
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
          pauses.test(actions.get(e.id).button.ariaLabel || ''),
      )
      if (matches.length === 1) currentMore = actions.get(matches[0].id).more
    }
    if (command === 'currentMore' && amount === state.currentId)
      menuButton = currentMore
  }
  const artwork = meta?.artwork?.at(-1)?.src || find('artwork')?.src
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
      find,
      every,
    }),
    playlist,
    playlistName: playlist
      ? find('listTitle')?.textContent?.trim().slice(0, 130)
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
        ? sought()
        : new URLSearchParams(location.search).get('term') || ''
      : '',
    artwork: artwork?.startsWith('https://') ? artwork : undefined,
    title: title.slice(0, 240),
    artist: artist.slice(0, 200),
    playing: armed && !!playing,
    muted,
    position: time,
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
