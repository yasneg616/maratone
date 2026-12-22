function panels({
  command,
  amount,
  query,
  state,
  menuButton,
  playlist,
  title,
  signIn,
}) {
  const all = (selector, root = document) =>
    Array.from(root.querySelectorAll(selector))
  const label = (b) =>
    (b.innerText?.trim() || b.ariaLabel || b.title || '').trim()
  const usable = (b) =>
    b && !b.disabled && b.getAttribute('aria-disabled') !== 'true'
  const buttons = all(
    'button[aria-label],button[title],button[data-testid],nav button,aside button',
  )
  const more =
    playlist &&
    all('[data-testid=more-button]')
      .find(
        (b) =>
          !b.closest(
            '[role=row],[data-testid=tracklist-row],[data-testid=track-lockup],nav,aside,[data-encore-id=card]',
          ),
      )
      ?.closest('button')
  const create = buttons.find((b) =>
    /^(创建歌单|新建歌单|新建播放列表|新增播放列表|create playlist|new playlist|创建播放列表|创建歌单或文件夹|create playlist or folder)$/i.test(
      label(b),
    ),
  )
  const words = document.querySelector('amp-lyrics')?.shadowRoot
  const lyricButton = buttons.find(
    (b) =>
      b.dataset.testid === 'lyrics-button' ||
      // the second one of Apple's fills the screen
      (b.dataset.testid !== 'lyrics-fullscreen-button' &&
        /^(显示|隱藏|顯示|隐藏|查看|打开|show |hide )?(歌词|歌詞|lyrics)$/i.test(
          label(b),
        )),
  )
  if (command === 'lyrics') {
    state.lyrics = !!amount
    if (usable(lyricButton)) {
      const open =
        lyricButton.getAttribute('aria-pressed') === 'true' ||
        lyricButton.getAttribute('aria-expanded') === 'true' ||
        !!document.querySelector(
          '[data-testid=lyrics-container],.lyrics__content,[data-testid=lyrics-line]',
        )
      if (open !== state.lyrics) lyricButton.click()
    }
  }
  const out = {
    canManage: !!more,
    canCreate: !!create,
    lines: [],
    translation: false,
  }
  state.sung = undefined
  if (state.lyrics && title) {
    const translate = buttons.find(
      (b) =>
        /^(显示|隱藏|顯示|隐藏|查看|show |hide )?(歌词|歌詞|lyrics )?(翻译|翻譯|translations?|translated lyrics)$/i.test(
          label(b),
        ) || b.dataset.testid === 'lyrics-translate-button',
    )
    out.translation = !!usable(translate)
    if (command === 'translate' && out.translation) translate.click()
    const rows = all(
      '[data-testid=lyrics-line],[data-testid=lyrics-line-container],.lyrics__line,.lyrics-line,[data-lyrics-line],[data-testid=lyrics-container] [data-testid=lyrics-line-text]',
    ).filter(
      (b) =>
        !b.parentElement.closest(
          '[data-testid=lyrics-line],[data-testid=lyrics-line-container],.lyrics__line,.lyrics-line,[data-lyrics-line]',
        ),
    )
    const sung = (b) =>
      b.getAttribute('aria-current') === 'true' ||
      b.dataset.active === 'true' ||
      b.dataset.isActive === 'true' ||
      /(?:^|[ _-])(active|current|highlighted)(?:$| )/.test(b.className)
    out.lines = rows.map((b) => ({
      text: b.innerText.trim().slice(0, 700),
      active: sung(b),
      seek:
        usable(b) &&
        (b.matches('button,[role=button]') ||
          getComputedStyle(b).cursor === 'pointer'),
    }))
    if (command === 'line' && out.lines[amount]?.seek) rows[amount].click()
    // asked for ten times a second by MusicView.cs, which reads all of it again
    // when another line is the one
    if (rows.length) state.sung = () => rows.findIndex(sung)
    // Apple's lines are parts within parts, closed to a search from outside
    const parts = words?.querySelector(
      'amp-lyrics-display-time-synced,amp-lyrics-display-static',
    )?.shadowRoot
    if (parts) {
      const now = (el) => el.hasAttribute('is-current')
      const lit = all('amp-lyrics-display-synced-line', parts)
        .map((el) => ({
          el,
          button: (el.shadowRoot || el).querySelector('button.line'),
          active: now(el),
        }))
        // a line is there before its words are
        .filter(({ button }) => button?.textContent.trim())
      out.lines = lit.map(({ button, active }) => ({
        text: (button.querySelector('.primary-vocals') || button).textContent
          .replace(/\s+/g, ' ')
          .trim()
          .slice(0, 700),
        active,
        seek: true,
      }))
      if (command === 'line') lit[amount]?.button.click()
      if (lit.length) state.sung = () => lit.findIndex(({ el }) => now(el))
      if (!lit.length)
        out.lines = [...parts.children]
          .filter((el) => el.tagName !== 'STYLE')
          .flatMap((el) => el.innerText.trim().split(/\n+/))
          .filter(Boolean)
          .map((text) => ({ text: text.slice(0, 700) }))
    } else if (!rows.length) {
      const block = document.querySelector(
        '[data-testid=lyrics-container],.lyrics__content,[data-testid=lyrics-content]',
      )
      if (block)
        out.lines = block.innerText
          .trim()
          .split('\n')
          .map((text) => ({ text }))
    }
  }
  if (signIn) {
    state.menu = null
    return out
  }
  if (command === 'dismiss') {
    document.activeElement?.dispatchEvent(
      new KeyboardEvent('keydown', {
        key: 'Escape',
        code: 'Escape',
        bubbles: true,
      }),
    )
    document
      .querySelector('amp-contextual-menu-scrim')
      ?.shadowRoot?.querySelector('button')
      ?.click()
    state.menu = null
  }
  const trigger =
    menuButton ||
    (command === 'manage' ? more : command === 'create' ? create : null)
  if (usable(trigger)) {
    state.scan = ''
    state.menu = {
      choices: new Map(),
      phase: 'root',
      managing: command === 'manage',
    }
    trigger.click()
  }
  const menu = state.menu
  if (!menu) return out
  const dialog = all('[role=dialog],dialog[open],.modal__content').find((d) =>
    /歌单|播放列表|播放清單|playlist/i.test(d.innerText),
  )
  const input = dialog?.querySelector(
    'input[type=text],input:not([type]),textarea[name=name]',
  )
  if (command === 'name' && input) {
    const term = new TextDecoder().decode(
      Uint8Array.from(atob(query), (c) => c.charCodeAt(0)),
    )
    Object.getOwnPropertyDescriptor(
      Object.getPrototypeOf(input),
      'value',
    ).set.call(input, term)
    input.dispatchEvent(new Event('input', { bubbles: true }))
    input.dispatchEvent(new Event('change', { bubbles: true }))
  }
  const choices = []
  const roots = all(
    '[role=menu],amp-contextual-menu,[data-testid=context-menu]',
  )
  const root = dialog || roots.at(-1)
  if (root) {
    const items = all('button,[role=menuitem],amp-contextual-menu-item', root)
    const allowed =
      /歌单|播放列表|播放清單|playlist|^重命名|^更名|^編輯詳細資料|^编辑详细信息|^edit details|^rename/i
    const remove = /^(移除|删除|刪除|remove|delete)$/i
    const save =
      /^(保存|儲存|创建|建立|完成|确定|确认|移除|删除|刪除|取消|save|create|done|delete|remove|cancel|confirm)$/i
    for (const item of items) {
      const text = label(item)
      if (
        !text ||
        !usable(item) ||
        !item.getClientRects().length ||
        text.length > 180
      )
        continue
      if (
        dialog
          ? !save.test(text)
          : !(menu.managing && remove.test(text)) &&
            !allowed.test(text) &&
            !(menu.phase === 'add' && root !== menu.parent)
      )
        continue
      if (choices.some((c) => c.text === text)) continue
      let id = menu.choices.get(item)?.id
      if (!id || menu.choices.get(item).text !== text) {
        id = ++state.sequence
        menu.choices.set(item, { id, text })
      }
      choices.push({ id, text })
      if (command === 'choose' && amount === id) {
        menu.choices.clear()
        const add =
          /加入歌单|添加到歌单|添加至播放列表|加入播放列表|加入播放清單|add to playlist/i.test(
            text,
          )
        if (add) {
          menu.phase = 'add'
          menu.parent = root
        }
        item.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }))
        item.click()
        menu.sent = true
        break
      }
    }
  }
  out.editor = {
    choices,
    field: input?.value,
    detail: dialog?.innerText.slice(0, 350),
    sent: !!menu.sent,
  }
  return out
}
