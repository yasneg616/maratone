import { rect } from './acts'
import { motionOn } from './frame'
import { BOTH, IN, Moves, OUT, spring } from './moves'

/* A dialog comes out of the key that was pressed: a line runs down from it and along the
   dialog's nearer edge, and from there the sheet unrolls behind a bright bar. It goes the
   same way back. The dialog itself is open or closed at once; what still moves after that
   is only a picture of it. */

type Sheet = { from?: HTMLElement; moves?: Moves; gone?: boolean }
const sheets = new WeakMap<HTMLDialogElement, Sheet>()
/** takes away the picture of the last one that was closed */
let clear: (() => void) | undefined

const VEIL = 'rgba(8, 8, 12, 0.76)'
const CORNER = 'calc(100% - 18px)'
/** all of the sheet, but for the corner that is cut off */
const OPEN: Keyframe = {
  clipPath: `polygon(0 0%, ${CORNER} 0%, 100% 18px, 100% 100%, 0 100%)`,
}
/** nothing of it yet, at its upper or its lower edge */
const shut = (up: boolean): Keyframe => ({
  clipPath: up
    ? `polygon(0 100%, ${CORNER} 100%, 100% 100%, 100% 100%, 0 100%)`
    : `polygon(0 0%, ${CORNER} 0%, 100% 0px, 100% 0%, 0 0%)`,
})
const px = (n: number) => n.toFixed(2) + 'px'
const moving = () => motionOn() && !document.hidden

/** Where the lines run: from the key to the edge of the sheet that is nearer. A key that
    is not on the page, or beside the sheet, has none. */
function way(from: HTMLElement | undefined, box: ReturnType<typeof rect>) {
  const none = {
    x: box.x + box.w / 2,
    y: box.y,
    h: 0,
    edge: box.y - 3,
    up: false,
  }
  if (!from?.isConnected) return none
  const r = rect(from)
  if (!r.w || getComputedStyle(from).visibility === 'hidden') return none
  const x = r.x + r.w / 2
  const end = box.y + box.h
  if (r.y >= end) return { x, y: end, h: r.y - end, edge: end, up: true }
  const y = r.y + r.h - 4
  return y > box.y ? none : { x, y, h: box.y - y, edge: box.y - 3, up: false }
}
/** Only the key of the settings turns: it stays turned while they are open. */
const icon = (from?: HTMLElement) =>
  from?.classList.contains('tune') ? from.querySelector('svg') : null

/** What prints itself, column by column. */
const columns = (d: HTMLElement) =>
  d.classList.contains('settings')
    ? [
        '.setup > nav > *',
        '.setup-body section > :not(section), .setup-body > :not(section)',
      ]
    : [':scope > :not(h2, form), :scope > form > :not(h2)']
function rows(d: HTMLElement, column: string) {
  const box = rect(d)
  return [...d.querySelectorAll<HTMLElement>(column)].filter((el) => {
    const r = rect(el)
    return r.h && r.y < box.y + box.h && r.y + r.h > box.y
  })
}

/** Opens the dialog; `from`: what was pressed, if that has not the focus. */
export function unroll(d: HTMLDialogElement, from?: HTMLElement | null) {
  const active = document.activeElement
  const key =
    from ??
    (active instanceof HTMLElement && active.matches('button, a')
      ? active
      : undefined)
  const known = sheets.has(d)
  const sheet: Sheet = { from: key }
  sheets.set(d, sheet)
  clear?.()
  d.showModal()
  if (!known) {
    // Escape does not call close()
    d.addEventListener('cancel', () => rollUp(d))
    const close = d.close.bind(d)
    d.close = (value) => {
      rollUp(d)
      close(value)
    }
  }
  if (!moving()) return
  const m = (sheet.moves = new Moves())
  const box = rect(d)
  const { x, y, h, edge, up } = way(key, box)
  const turn = icon(key)
  if (turn) {
    m.to(turn, { rotate: '0deg' }, { rotate: '90deg' }, 0, 200, OUT)
    turn.style.rotate = '90deg'
  }
  const accent = getComputedStyle(d).getPropertyValue('--a') || '#c4ef1c'
  const line = `linear-gradient(${accent} 0 0)`
  // both lines lie on the backdrop, the only place over the page and outside the sheet
  const lines = (down: number, along: number, dim: string): Keyframe => ({
    backgroundColor: dim,
    backgroundImage: `${line}, ${line}`,
    backgroundRepeat: 'no-repeat',
    backgroundPosition: `${px(x - 1.5)} ${px(up ? y + h * (1 - down) : y)}, ${px(x + (box.x - x) * along)} ${px(edge)}`,
    backgroundSize: `3px ${px(h * down)}, ${px(box.w * along)} 3px`,
  })
  const none = 'rgba(8, 8, 12, 0)'
  m.key(
    d,
    [
      [0, lines(0, 0, none), OUT],
      [90, lines(1, 0, 'rgba(8, 8, 12, 0.5)'), BOTH],
      [230, lines(1, 1, VEIL), 'steps(1)'],
      [262, lines(0, 0, VEIL)],
    ],
    { part: '::backdrop' },
  )
  m.to(d, shut(up), OPEN, 200, 340, OUT)
  d.classList.add('unroll')
  const ends = ['0%', 'calc(100% - 5px)']
  if (up) ends.reverse()
  m.key(
    d,
    [
      [200, { top: ends[0], clipPath: 'inset(0 0 0 0%)' }, OUT],
      [540, { top: ends[1], clipPath: 'inset(0 0 0 0%)' }, IN],
      [680, { top: ends[1], clipPath: 'inset(0 0 0 100%)' }],
    ],
    { part: '::after' },
  )
  for (const column of columns(d)) {
    const all = rows(d, column)
    if (up) all.reverse()
    all.forEach((el, k) => {
      const t = 250 + Math.min(k, 16) * 26
      m.print(el, t, 170, 6)
      if (el.getAttribute('aria-checked') === 'true')
        m.to(
          el.querySelector(':scope > i'),
          { transform: 'scaleX(0)', transformOrigin: '100% 0' },
          { transform: 'none', transformOrigin: '100% 0' },
          t + 120,
          240,
          spring(0.16),
        )
    })
  }
  m.play(() => still(d))
}
function still(d: HTMLDialogElement) {
  const sheet = sheets.get(d)
  sheet?.moves?.stop()
  if (sheet) sheet.moves = undefined
  d.classList.remove('unroll')
}

/** A picture of the dialog as it stands. */
function ghost(d: HTMLDialogElement) {
  const box = rect(d)
  const z = (d as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1
  const twin = d.cloneNode(true) as HTMLDialogElement
  twin.removeAttribute('open')
  twin.removeAttribute('aria-label')
  twin.classList.add('unroll-ghost')
  twin.inert = true
  twin.ariaHidden = 'true'
  const { display, flexDirection } = getComputedStyle(d)
  twin.style.cssText = `display:${display}!important;flex-direction:${flexDirection};left:${px(box.x / z)};top:${px(box.y / z)};width:${px(box.w / z)};height:${px(box.h / z)}`
  const old = d.querySelectorAll<HTMLElement>('*')
  const all = twin.querySelectorAll<HTMLElement>('*')
  const scrolled: [HTMLElement, number][] = [[twin, d.scrollTop]]
  all.forEach((el, i) => {
    el.removeAttribute('id')
    // two choices of one name would put each other out
    el.removeAttribute('name')
    el.removeAttribute('autofocus')
    const was = old[i]
    if (was.scrollTop) scrolled.push([el, was.scrollTop])
    if (was instanceof HTMLInputElement && was.type !== 'file')
      (el as HTMLInputElement).value = was.value
    if (was instanceof HTMLSelectElement)
      (el as HTMLSelectElement).selectedIndex = was.selectedIndex
  })
  return { twin, box, scrolled }
}
/** Shows how it goes. Whoever closes the dialog does that right after this. */
export function rollUp(d: HTMLDialogElement) {
  const sheet = sheets.get(d)
  if (!sheet || !d.open || sheet.gone) return
  sheet.gone = true
  // asked whether it may close, it can also stay
  setTimeout(() => (sheet.gone = false))
  const turn = icon(sheet.from)
  if (turn) turn.style.rotate = ''
  // closed before it was all out
  const { clipPath } = getComputedStyle(d)
  still(d)
  if (!moving()) return
  const { twin, box, scrolled } = ghost(d)
  const layer = document.createElement('div')
  layer.className = 'unroll-layer'
  layer.ariaHidden = 'true'
  const part = (css: string) => {
    const el = document.createElement('i')
    el.style.cssText = css
    layer.append(el)
    return el
  }
  const veil = part(`inset:0;background:${VEIL}`)
  layer.append(twin)
  const { x, y, h, edge, up } = way(sheet.from, box)
  const along = part(
    `left:${px(box.x)};top:${px(edge)};width:${px(box.w)};height:3px;transform-origin:${px(x - box.x)} 0`,
  )
  const down = part(
    `left:${px(x - 1.5)};top:${px(y)};width:3px;height:${px(h)};transform-origin:0 ${up ? '100%' : 0}`,
  )
  document.body.append(layer)
  for (const [el, top] of scrolled) el.scrollTop = top
  const m = new Moves()
  m.to(twin, { clipPath }, shut(up), 0, 170, IN)
  m.to(veil, { opacity: 1 }, { opacity: 0 }, 60, 140, 'steps(4)')
  m.key(along, [
    [0, { visibility: 'hidden', transform: 'none' }, 'steps(1)'],
    [130, { visibility: 'visible', transform: 'none' }, BOTH],
    [250, { visibility: 'visible', transform: 'scaleX(0)' }],
  ])
  m.key(down, [
    [0, { visibility: 'hidden', transform: 'none' }, 'steps(1)'],
    [220, { visibility: 'visible', transform: 'none' }, IN],
    [310, { visibility: 'visible', transform: 'scaleY(0)' }],
  ])
  if (turn)
    m.to(turn, { rotate: '90deg' }, { rotate: '0deg' }, 160, 220, spring(0.2))
  clear?.()
  const end = (clear = () => {
    m.stop()
    layer.remove()
    if (clear === end) clear = undefined
  })
  m.play(end)
}
