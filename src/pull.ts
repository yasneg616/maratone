import { rect } from './acts'
import { motionOn } from './frame'
import { step } from './steps'
import { BOTH, IN, Moves, OUT, SLIDE, spring } from './moves'

/* How a drawer (drawer.tsx) comes and goes. A cord runs from the key that was pressed
   to the window's right edge and brings the drawer out from there; it goes back the
   same way. The dialog itself is open or closed at once; what still moves after that
   is only a picture of it. */

type Way = { from?: HTMLElement; moves?: Moves; gone?: boolean }
const ways = new WeakMap<HTMLDialogElement, Way>()
/** takes away the picture of the last one that was closed */
let clear: (() => void) | undefined

const VEIL = 'rgba(8, 8, 12, 0.7)'
const OPEN: Keyframe = { translate: '0 0' }
const SHUT: Keyframe = { translate: '100% 0' }
const px = (n: number) => n.toFixed(2) + 'px'
const moving = () => motionOn() && !document.hidden

/** Where the cord runs: down or up from the key, as far as the drawer is not beside
    it, and on to the right. A key that is not on the page has none. */
function cord(from: HTMLElement | undefined, box: ReturnType<typeof rect>) {
  if (!from?.isConnected) return
  const r = rect(from)
  if (!r.w || getComputedStyle(from).visibility === 'hidden') return
  const y = r.y + r.h / 2
  const to = Math.min(box.y + box.h - 40, Math.max(box.y + 40, y))
  return to === y
    ? { x: r.x + r.w, y, to }
    : { x: r.x + r.w / 2, y: to > y ? r.y + r.h : r.y, to }
}
/** Only the key of the settings turns: it stays turned while they are open. */
const icon = (from?: HTMLElement) =>
  from?.classList.contains('tune') ? from.querySelector('svg') : null

/** What prints itself, column by column. */
const columns = [
  '.setup > nav > *',
  '.setup-body section > :not(section), .setup-body > :not(section), .drawer-body > :not(form), .drawer-body > form > *',
]
function print(m: Moves, all: HTMLElement[], at: number) {
  all.forEach((el, k) => {
    const t = at + Math.min(k, 16) * 26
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
const seen = (box: ReturnType<typeof rect>) => (el: HTMLElement) => {
  const r = rect(el)
  return r.h && r.y < box.y + box.h && r.y + r.h > box.y
}

let chapter: Moves | undefined
/** A chapter that was turned to prints itself anew. */
export function reprint(part: HTMLElement) {
  chapter?.stop()
  chapter = undefined
  if (!moving()) return
  const m = (chapter = new Moves())
  const box = rect(part.parentElement!)
  print(m, ([...part.children] as HTMLElement[]).filter(seen(box)), 0)
  m.play(() => m.stop())
}

/** Opens the dialog; `from`: what was pressed, if that has not the focus. */
export function pullOut(d: HTMLDialogElement, from?: HTMLElement | null) {
  const active = document.activeElement
  const key =
    from ??
    (active instanceof HTMLElement && active.matches('button, a')
      ? active
      : undefined)
  const known = ways.has(d)
  const way: Way = { from: key }
  ways.set(d, way)
  clear?.()
  d.style.translate = ''
  step('drawer')
  d.showModal()
  if (!known) {
    // Escape does not call close()
    d.addEventListener('cancel', () => pushIn(d))
    const close = d.close.bind(d)
    d.close = (value) => {
      pushIn(d)
      close(value)
    }
  }
  if (!moving()) return
  const m = (way.moves = new Moves())
  const box = rect(d)
  const turn = icon(key)
  if (turn) {
    m.to(turn, { rotate: '0deg' }, { rotate: '90deg' }, 0, 200, OUT)
    turn.style.rotate = '90deg'
  }
  const c = cord(key, box)
  const at = c ? 150 : 30
  const out = at + 360
  const none = 'rgba(8, 8, 12, 0)'
  if (c) {
    const accent = getComputedStyle(d).getPropertyValue('--a') || '#c4ef1c'
    const line = `linear-gradient(${accent} 0 0)`
    const { x, y, to } = c
    const h = to - y
    // it lies on the backdrop, the only place over the page and under the drawer;
    // `down` and `along`: from where to where of its two ways it can be seen
    const look = (
      [a, b]: number[],
      [p, q]: number[],
      dim: string,
    ): Keyframe => ({
      backgroundColor: dim,
      backgroundImage: `${line}, ${line}`,
      backgroundRepeat: 'no-repeat',
      backgroundPosition: `${px(x - 1.5)} ${px(Math.min(y + h * a, y + h * b))}, ${px(p)} ${px(to - 1.5)}`,
      backgroundSize: `3px ${px(Math.abs(h * (b - a)))}, ${px(q - p)} 3px`,
    })
    const edge = Math.max(x, box.x)
    const bend = h ? 60 : 0
    m.key(
      d,
      [
        [0, look([0, 0], [x, x], none), OUT],
        ...(bend
          ? ([[bend, look([0, 1], [x, x], 'rgba(8, 8, 12, 0.3)'), BOTH]] as [
              number,
              Keyframe,
              string,
            ][])
          : []),
        [at + 20, look([0, 1], [x, innerWidth], VEIL), 'linear'],
        [out - 40, look([0, 1], [x, innerWidth], VEIL), IN],
        [out + 30, look([1, 1], [x, innerWidth], VEIL), OUT],
        [out + 150, look([1, 1], [edge, innerWidth], VEIL)],
      ],
      { part: '::backdrop' },
    )
  } else
    m.to(d, { backgroundColor: none }, { backgroundColor: VEIL }, 0, 180, OUT, {
      part: '::backdrop',
    })
  m.to(d, SHUT, OPEN, at, out - at, SLIDE)
  d.classList.add('pulled')
  d.querySelectorAll('.drawer-spine > *').forEach((mark, i) =>
    m.to(mark, { scale: 0 }, { scale: 1 }, out - 60 + i * 60, 150, 'steps(4)'),
  )
  for (const column of columns)
    print(
      m,
      [...d.querySelectorAll<HTMLElement>(column)].filter(seen(box)),
      at + 130,
    )
  m.play(() => still(d))
}
function still(d: HTMLDialogElement) {
  const way = ways.get(d)
  way?.moves?.stop()
  if (way) way.moves = undefined
  chapter?.stop()
  chapter = undefined
  d.classList.remove('pulled')
}

/** A picture of the dialog as it stands. */
function ghost(d: HTMLDialogElement) {
  const box = rect(d)
  const z = (d as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1
  const twin = d.cloneNode(true) as HTMLDialogElement
  twin.removeAttribute('open')
  twin.removeAttribute('aria-label')
  twin.classList.add('pulled-ghost')
  twin.inert = true
  twin.ariaHidden = 'true'
  twin.style.cssText = `display:block!important;left:${px(box.x / z)};top:${px(box.y / z)};width:${px(box.w / z)};height:${px(box.h / z)}`
  const old = d.querySelectorAll<HTMLElement>('*')
  const all = twin.querySelectorAll<HTMLElement>('*')
  const scrolled: [HTMLElement, number][] = []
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
export function pushIn(d: HTMLDialogElement) {
  const way = ways.get(d)
  if (!way || !d.open || way.gone) return
  way.gone = true
  // asked whether it may close, it can also stay
  setTimeout(() => (way.gone = false))
  const turn = icon(way.from)
  if (turn) turn.style.rotate = ''
  // closed before it was all out, or pushed by hand
  const begin = getComputedStyle(d).translate
  still(d)
  d.style.translate = ''
  if (!moving()) return
  const { twin, box, scrolled } = ghost(d)
  const layer = document.createElement('div')
  layer.className = 'pulled-layer'
  layer.ariaHidden = 'true'
  const part = (css: string) => {
    const el = document.createElement('i')
    el.style.cssText = css
    layer.append(el)
    return el
  }
  const veil = part(`inset:0;background:${VEIL}`)
  const m = new Moves()
  const c = cord(way.from, box)
  if (c && c.x < box.x) {
    const { x, y, to } = c
    const along = part(
      `left:${px(x)};top:${px(to - 1.5)};width:${px(innerWidth - x)};height:3px`,
    )
    const down = part(
      `left:${px(x - 1.5)};top:${px(Math.min(y, to))};width:3px;height:${px(Math.abs(to - y))};transform-origin:0 ${to > y ? 0 : '100%'}`,
    )
    // from the drawer to the key, and at the end back into it
    const free = ((box.x - x) / (innerWidth - x)) * 100
    m.key(along, [
      [0, { clipPath: `inset(0 0 0 ${free}%)` }, OUT],
      [100, { clipPath: 'inset(0)' }, 'linear'],
      [240, { clipPath: 'inset(0)' }, BOTH],
      [370, { clipPath: 'inset(0 100% 0 0)' }],
    ])
    m.key(down, [
      [90, { transform: 'scaleY(0)' }, 'steps(1)'],
      [100, { transform: 'none' }, 'linear'],
      [350, { transform: 'none' }, IN],
      [410, { transform: 'scaleY(0)' }],
    ])
  }
  layer.append(twin)
  document.body.append(layer)
  for (const [el, top] of scrolled) el.scrollTop = top
  const from = begin === 'none' ? '0 0' : begin
  m.to(twin, { translate: from }, SHUT, 40, 250, 'cubic-bezier(.5,0,.85,.55)')
  m.to(veil, { opacity: 1 }, { opacity: 0 }, 70, 200, 'steps(5)')
  if (turn)
    m.to(turn, { rotate: '90deg' }, { rotate: '0deg' }, 200, 220, spring(0.2))
  clear?.()
  const end = (clear = () => {
    m.stop()
    layer.remove()
    if (clear === end) clear = undefined
  })
  m.play(end)
}
