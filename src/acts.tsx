import { Component } from 'react'
import { hash, motionOn } from './frame'
import { both, BOTH, F, IN, Moves, OUT, random, SLIDE, spring } from './moves'
import { apartness } from './halves'
import { playingRow } from './queue'
import { setting } from './store'
import './acts.css'

/* How the player goes from one state to the next: another song, the sheet under the
   title, the library. Right before React changes the page it is looked at, and right
   after that what was there and what is there now are moved past each other, on a layer
   of its own. All of it comes out of the block on the seam or goes back into it.
   The page itself is already in its last state all the time, so whoever is faster than
   this can press everything. */

/* ── places ── */
type Rect = { x: number; y: number; w: number; h: number }
const root = () => document.getElementById('root')!
export const find = <T extends HTMLElement = HTMLElement>(
  q: string,
  at: ParentNode = root(),
) => at.querySelector<T>(q)
export function rect(el: Element | Range): Rect {
  const { x, y, width: w, height: h } = el.getBoundingClientRect()
  return { x, y, w, h }
}
const px = (n: number) => n.toFixed(2) + 'px'
const move = (x: number, y: number, more = '') => ({
  transform: `translate(${px(x)},${px(y)}) ${more}`,
})
const still: Keyframe = { transform: 'none' }
/** The zoom that somebody chose for this part (sizes.ts). */
const zoom = (el: Element) =>
  (el as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1
/** A part from its left to its right end, or from the top, in per cent. */
const cut = (t: number, r = 0, b = 0, l = 0): Keyframe => ({
  clipPath: `inset(${t}% ${r}% ${b}% ${l}%)`,
})
/** Something else fills the window, or nobody looks: nothing of this can be seen. */
export const away = () =>
  !motionOn() ||
  document.hidden ||
  /ring-/.test(document.documentElement.className) ||
  !!document.querySelector('dialog.arc[open]')

/* ── which way ── */
let way: { to: 1 | -1; at: number } | undefined
/** Said by whoever changes the song: on (1) or back (−1). The key for it answers. */
export function head(to: 1 | -1, pressed = true) {
  way = { to, at: performance.now() }
  if (pressed && motionOn()) press(to)
}
function heading() {
  const to = way && performance.now() - way.at < 4000 ? way.to : 1
  way = undefined
  return to
}
function press(to: 1 | -1) {
  const key = find('.controls > button' + (to > 0 ? ':last-child' : ''))
  const icon = key?.querySelector('svg')
  if (!key || !icon) return
  const dark = getComputedStyle(key).getPropertyValue('--chalk')
  const light = getComputedStyle(key).getPropertyValue('--ink')
  const on = { backgroundColor: dark, color: light }
  key.animate([on, on], F * 2.6)
  icon.animate(
    [
      { transform: 'none', easing: OUT },
      {
        transform: `translateX(${7 * to}px)`,
        offset: 0.3,
        easing: spring(0.2),
      },
      { transform: 'none' },
    ],
    330,
  )
}

/* ── copies ── */
const crop = (a: Rect, b: Rect): Rect => {
  const x = Math.max(a.x, b.x)
  const y = Math.max(a.y, b.y)
  return {
    x,
    y,
    w: Math.min(a.x + a.w, b.x + b.w) - x,
    h: Math.min(a.y + a.h, b.y + b.h) - y,
  }
}
type Copy = { el: HTMLElement; box: Rect; zoom: number; settle: () => void }
/** What is about to go, as it stands. Of a long list only what can be seen. */
function copy(from: HTMLElement): Copy {
  const scrolled: [HTMLElement, number, number][] = []
  const take = (el: HTMLElement, seen: Rect) => {
    const twin = el.cloneNode(false) as HTMLElement
    twin.removeAttribute('id')
    if (twin instanceof HTMLImageElement) {
      twin.loading = 'eager'
      twin.decoding = 'sync'
    }
    let top = el.scrollTop
    const long = el.childElementCount > 24
    if (el.scrollHeight > el.clientHeight + 1) seen = crop(seen, rect(el))
    let first = true
    for (const node of el.childNodes) {
      if (!(node instanceof HTMLElement)) {
        twin.append(node.cloneNode(true))
        continue
      }
      if (long) {
        const r = rect(node)
        if (r.y + r.h < seen.y || r.y > seen.y + seen.h) continue
        // The room of what is left out over it. What of that was scrolled away is
        // scrolled that much less: as room it would make the box itself taller.
        if (first) {
          const room = (r.y - rect(el.firstElementChild!).y) / zoom(el)
          const gone = Math.min(room, top)
          const { paddingTop } = getComputedStyle(el)
          twin.style.paddingTop = `calc(${paddingTop} + ${px(room - gone)})`
          top -= gone
          first = false
        }
      }
      twin.append(take(node, seen))
    }
    if (top || el.scrollLeft) scrolled.push([twin, top, el.scrollLeft])
    return twin
  }
  const box = rect(from)
  const el = take(
    from,
    crop(box, { x: 0, y: 0, w: innerWidth, h: innerHeight }),
  )
  el.inert = true
  el.ariaHidden = 'true'
  el.classList.add('act-copy')
  return {
    el,
    box,
    zoom: zoom(from),
    settle() {
      for (const [twin, top, left] of scrolled) {
        twin.scrollTop = top
        twin.scrollLeft = left
      }
    },
  }
}

/* ── the words of a title, one box for every letter ── */
type Letter = Rect & { text: string; han: boolean }
type Word = { size: number; all: Letter[] }
const cutter = new Intl.Segmenter()
function read(h1: HTMLElement): Word {
  const all: Letter[] = []
  const range = document.createRange()
  for (const node of h1.childNodes) {
    if (node instanceof HTMLElement) {
      all.push({ ...rect(node), text: node.textContent!, han: true })
      continue
    }
    for (const { segment, index } of cutter.segment(node.nodeValue || '')) {
      if (!segment.trim()) continue
      range.setStart(node, index)
      range.setEnd(node, index + segment.length)
      all.push({ ...rect(range), text: segment, han: false })
    }
  }
  return { size: parseFloat(getComputedStyle(h1).fontSize), all }
}
function write({ size, all }: Word, layer: HTMLElement) {
  const word = document.createElement('div')
  word.className = 'act-word'
  word.style.fontSize = px(size)
  for (const { x, y, w, h, text, han } of all) {
    const box = document.createElement('i')
    box.style.cssText = `left:${px(x)};top:${px(y)};width:${px(w)};height:${px(h)};line-height:${px(h)}`
    const b = document.createElement('b')
    if (han) {
      const i = document.createElement('i')
      i.className = 'han'
      i.textContent = text
      b.append(i)
    } else b.textContent = text
    const ink = document.createElement('u')
    // as high as the type, not as the box that the font asks for
    ink.style.inset = `${px(Math.max(0, (h - size) / 2))} 0`
    box.append(b, ink)
    word.append(box)
  }
  layer.append(word)
  return [...word.children] as HTMLElement[]
}
const beat = (n: number) => Math.min(F * 0.8, 260 / n)
/** A block of ink runs over every letter and leaves it behind. */
function lettersIn(m: Moves, all: HTMLElement[], at: number, dir: 1 | -1) {
  all.forEach((box, k) => {
    const t = at + k * beat(all.length)
    const far = box.offsetHeight
    m.key(box.lastElementChild, [
      [t, move(0, far * dir), 'cubic-bezier(.4,.1,.5,.95)'],
      [t + 135, move(0, 0), 'cubic-bezier(.4,.1,.5,.95)'],
      [t + 270, move(0, -far * dir)],
    ])
    m.to(
      box.firstElementChild,
      dir > 0 ? cut(100) : cut(0, 0, 100),
      cut(0),
      t + 135,
      135,
      'cubic-bezier(.3,.4,.6,1)',
    )
  })
}
function lettersOut(m: Moves, all: HTMLElement[], at: number, dir: 1 | -1) {
  all.forEach((box, k) => {
    box.lastElementChild!.remove()
    m.to(
      box,
      cut(0),
      dir > 0 ? cut(0, 0, 100) : cut(100),
      at + k * beat(all.length),
      130,
      'cubic-bezier(.4,.1,.6,1)',
    )
  })
}

/* ── the cover, in strips ── */
/** Uneven, like a printed bar code: where each begins and how high it is, of 1. */
function strips(seed: number, n = 9) {
  const r = random(seed)
  const parts = Array.from({ length: n }, () => 0.5 + r() * 2)
  const sum = parts.reduce((a, b) => a + b)
  let y = 0
  return parts.map((p) => {
    const strip = { y, h: p / sum }
    y += strip.h
    return strip
  })
}
const GAPS = [0.03, 0.16, 0.07, 0.26, 0.05, 0.11, 0.02, 0.2, 0.09]
const sheet = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
export const cover = (plate: ParentNode) =>
  find<HTMLImageElement>('.art img', plate) ?? undefined
/** The picture as it lies in its half, `scale` times as large. */
export function lay(
  x: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  scale = 1,
) {
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight) * scale
  const a = img.naturalWidth * k
  const b = img.naturalHeight * k
  x.imageSmoothingQuality = 'high'
  x.drawImage(img, (w - a) / 2, (h - b) / 2, a, b)
}
export const sizeOf = (el: Element) =>
  new DOMMatrix(getComputedStyle(el).transform).a || 1
const loaded = (img?: HTMLImageElement) => !!img?.complete && !!img.naturalWidth

type Look = { canvas: HTMLCanvasElement; d: number }
/** What can be seen of the cover's half, in one picture: whole, or in the two halves of
    a paused song, or in strips on their way. */
export function look(
  plate: HTMLElement,
  d = Math.min(2, devicePixelRatio || 1),
): Look | undefined {
  const w = Math.round(plate.clientWidth * d)
  const h = Math.round(plate.clientHeight * d)
  if (!w || !h) return
  const canvas = sheet(w, h)
  const x = canvas.getContext('2d')!
  const running = find<HTMLCanvasElement>('.slices.on', plate)
  if (running) {
    const scale = d / Math.min(2, devicePixelRatio || 1)
    const width = running.width * scale
    x.drawImage(running, (w - width) / 2, 0, width, running.height * scale)
    return { canvas, d }
  }
  const img = cover(plate)
  if (!loaded(img)) return
  const scale = sizeOf(img!)
  const halves = find('.halves-apart', plate)
  if (!halves) lay(x, img!, w, h, scale)
  else {
    x.fillStyle = getComputedStyle(halves).backgroundColor
    x.fillRect(0, 0, w, h)
    const { gap, over, under, side } = apartness(halves)
    for (const k of [-1, 1]) {
      x.save()
      x.translate(k * gap * d, 0)
      x.beginPath()
      x.rect(
        k < 0 ? side * d : w / 2,
        over * d,
        w / 2 - side * d,
        h - (over + under) * d,
      )
      x.clip()
      lay(x, img!, w, h, scale)
      x.restore()
    }
  }
  return { canvas, d }
}

let sliding: { m: Moves; end(): void } | undefined
export const isSliding = () => !!sliding
const PATIENCE = 700
const FAR = 330
const LONG = 430
/** The old cover leaves in strips, with gaps in the platform's colour between it and the
    new one. The strip next to the block goes first. */
function slide(plate: HTMLElement, old: Look, seed: number, dir: 1 | -1) {
  sliding?.end()
  const shown = find<HTMLCanvasElement>('.slices', plate)!
  const { d } = old
  const w = Math.round(plate.clientWidth * d)
  const h = Math.round(plate.clientHeight * d)
  const block = rect(find('.seam')!)
  const box = rect(plate)
  const by = (block.y + block.h / 2 - box.y) / box.h
  shown.width = w
  shown.height = h
  shown.style.width = w / d + 'px'
  shown.classList.add('on')
  const x = shown.getContext('2d')!
  const css = getComputedStyle(plate)
  const colours = [
    css.getPropertyValue('--fac'),
    css.getPropertyValue('--chalk'),
  ]
  const blank = css.getPropertyValue('--void')
  const r = random(seed + 5)
  const all = strips(seed + 9).map(({ y, h: high }, k) => ({
    y: Math.round(y * h),
    h: Math.round((y + high) * h) - Math.round(y * h),
    gap: Math.round(GAPS[(k * 4 + (seed % 9)) % 9] * w),
    colour: colours[r() < 0.7 ? 0 : 1],
    at: 40 + Math.min(1, Math.abs(y + high / 2 - by)) * FAR,
  }))
  const img = cover(plate)
  const fresh = sheet(w, h)
  let there = false
  const ready = () => {
    if (!there && loaded(img)) {
      there = true
      lay(fresh.getContext('2d')!, img!, w, h)
    }
    return there
  }
  const m = new Moves()
  const me = {
    m,
    end() {
      me.m.stop()
      if (sliding !== me) return
      sliding = undefined
      shown.classList.remove('on')
      x.clearRect(0, 0, w, h)
    },
  }
  sliding = me
  const began = performance.now()
  const GONE = 40 + FAR + LONG
  m.gate(40, () => ready() || performance.now() - began > PATIENCE)
  // it is still under way: its place is there, and it is printed when it comes
  m.gate(GONE, () => ready() || performance.now() - began > 12000)
  /** it was not there when its strips were */
  let late = false
  m.paint((t) => {
    if (t < GONE && t > 40) late = !there
    x.clearRect(0, 0, w, h)
    for (const { y, h: high, gap, colour, at } of all) {
      const go = Math.round(both((t - at) / LONG) * (w + gap)) * dir
      const next = go + (w + gap) * -dir
      if (Math.abs(go) < w)
        x.drawImage(old.canvas, 0, y, w, high, -go, y, w, high)
      x.fillStyle = colour
      x.fillRect(dir > 0 ? w - go : -gap - go, y, gap, high)
      if (Math.abs(next) >= w) continue
      if (there && !late) x.drawImage(fresh, 0, y, w, high, -next, y, w, high)
      else {
        x.fillStyle = blank
        x.fillRect(-next, y, w, high)
      }
    }
  }, GONE + 1)
  m.play(() => {
    if (!late || !there) return me.end()
    // from here on it is only the late print
    const p = new Moves()
    me.m = p
    p.paint((t) => {
      const high = Math.round((h * Math.ceil((t / 240) * 6)) / 6)
      if (high) x.drawImage(fresh, 0, 0, w, high, 0, 0, w, high)
    }, 240)
    p.play(() => me.end())
  })
}

/* ── one look at the page, and what follows from it ── */
type Place = {
  /** the song */
  track: string
  /** what stands in the console: the song, the library, or nothing yet */
  page: 'deck' | 'library' | 'wait'
  /** what is unfolded under the title */
  sheet: string
}
type Before = {
  bay: Rect
  word?: Word
  meta?: Copy
  metaAt?: Rect
  tally?: Rect
  quality?: Rect
  number: string
  sheet?: Copy
  page?: Copy
  look?: Look
  progress: number
  /** the dark row of the queue */
  row?: Rect
  mark?: Element
  tab: number
  grid: { gridTemplateColumns: string; gridTemplateRows: string }
  block: { left: string; top: string }
  hidden: boolean
}
const tabs = () => [
  ...root().querySelectorAll<HTMLElement>('.rail:not(.act-copy) > button'),
]
const active = () => tabs().findIndex((b) => b.classList.contains('active'))
/** The song that is on, where it stands in the list. */
function row() {
  const list = find('.manifest > .list')
  return list ? playingRow(list) : undefined
}
function frame() {
  const { gridTemplateColumns, gridTemplateRows } = getComputedStyle(root())
  const { left, top, visibility } = getComputedStyle(find('.seam')!)
  return {
    grid: { gridTemplateColumns, gridTemplateRows },
    block: { left, top },
    hidden: visibility === 'hidden',
  }
}
/** The page goes to its last state at once: it is moved by us, not by the style sheet. */
function settle() {
  for (const el of [root(), find('.seam')!])
    for (const a of el.getAnimations())
      if (
        a instanceof CSSTransition &&
        /grid|left|top/.test(a.transitionProperty)
      )
        a.finish()
}

export class Acts extends Component<Place> {
  private layer: HTMLDivElement | null = null
  private running?: Moves
  private undo: (() => void)[] = []

  private finish = () => {
    this.running?.stop()
    this.running = undefined
    for (const back of this.undo.splice(0).reverse()) back()
    this.layer?.replaceChildren()
  }
  componentWillUnmount() {
    this.finish()
    sliding?.end()
  }

  getSnapshotBeforeUpdate(last: Readonly<Place>): Before | null {
    const now = this.props
    const other = last.track !== now.track
    const turned = last.page !== now.page
    const folded = last.sheet !== now.sheet
    if (!other && !turned && !folded) return null
    // what is still moving has arrived
    this.finish()
    const seam = find('.seam')
    if (!seam) return null
    const plate = find('.plate')
    const bay = find('.bay')
    const old = turned
      ? find(':scope > :is(.bay, .cloud, .waiting), .web-slot > .bay')
      : null
    const gone = away()
    const h1 = bay && find('h1', bay)
    const meta = bay && find('.meta', bay)
    const tally = bay && find('.tally', bay)
    const quality = bay && find('.quality', bay)
    const manifest = bay && find('.manifest', bay)
    return {
      ...frame(),
      bay: rect(bay ?? seam),
      word: h1 && !gone ? read(h1) : undefined,
      meta: meta && other && !gone ? copy(meta) : undefined,
      metaAt: meta ? rect(meta) : undefined,
      tally: tally ? rect(tally) : undefined,
      quality: quality ? rect(quality) : undefined,
      number: (bay && find('.tally-queue b', bay)?.textContent) || '',
      sheet:
        manifest && folded && !turned && !gone ? copy(manifest) : undefined,
      page: old && !gone ? copy(old) : undefined,
      look:
        plate && other && !gone && setting('cover') ? look(plate) : undefined,
      progress: parseFloat(find('.seek')?.style.getPropertyValue('--p') || '0'),
      row: now.sheet === last.sheet ? row() : undefined,
      mark: find('.seam-mark > svg')?.cloneNode(true) as Element | undefined,
      tab: active(),
    }
  }

  componentDidUpdate(
    last: Readonly<Place>,
    _: unknown,
    was: Before | null | undefined,
  ) {
    if (!was || !motionOn() || document.hidden) return
    const now = this.props
    const other = last.track !== now.track
    const turned = last.page !== now.page
    const dir = other ? heading() : 1
    const m = new Moves()
    if (other) this.mark(m, was, dir)
    if (!away()) {
      if (other) {
        this.progress(m, was)
        const plate = find('.plate')
        if (plate && was.look) slide(plate, was.look, hash(now.track), dir)
      }
      if (turned) this.page(m, was, last.page)
      else if (now.page === 'deck' && find('.bay h1')) {
        if (last.sheet !== now.sheet) this.sheet(m, was, last, other)
        if (other) this.song(m, was, dir)
      }
    }
    this.running = m
    m.play(this.finish)
  }

  /** Hidden to the eye, not to the hand, until everything has arrived. */
  private hide(el: HTMLElement | null) {
    if (!el) return
    const { opacity } = el.style
    el.style.opacity = '0'
    this.undo.push(() => (el.style.opacity = opacity))
  }
  /** A copy stands where the thing itself stood. */
  private put({ el, box, zoom, settle }: Copy, inside?: Rect) {
    const host = document.createElement('div')
    // what a part does with little room, its copy does too
    host.className = 'act-box'
    const at = inside ?? box
    host.style.cssText = `left:${px(at.x)};top:${px(at.y)};width:${px(at.w)};height:${px(at.h)}`
    Object.assign(el.style, {
      left: px((box.x - at.x) / zoom),
      top: px((box.y - at.y) / zoom),
      width: px(box.w / zoom),
      height: px(box.h / zoom),
    })
    host.append(el)
    this.layer!.append(host)
    settle()
    return el
  }

  /** The block gives way against the direction, and its mark leaves with the song. */
  private mark(m: Moves, was: Before, dir: 1 | -1) {
    const seam = find('.seam')!
    const now = find('.seam-mark > svg')
    if (!away())
      m.key(seam, [
        [0, still, OUT],
        [
          110,
          { transform: `translateX(${-9 * dir}px) scaleX(1.16)` },
          spring(0.3),
        ],
        [560, still],
      ])
    if (!now || !was.mark) return
    was.mark.classList.add('act-gone')
    now.after(was.mark)
    this.undo.push(() => was.mark!.remove())
    m.to(
      was.mark,
      still,
      { transform: `translateX(${-125 * dir}%)` },
      60,
      260,
      BOTH,
    )
    m.to(now, { transform: `translateX(${125 * dir}%)` }, still, 140, 300, BOTH)
  }
  /** The tail of the line runs after its head, and the head starts again. */
  private progress(m: Moves, { progress }: Before) {
    const seek = find('.seek')
    const head = seek && find('.seek-head', seek)
    if (!seek || !head || !progress) return
    const lit = document.createElement('i')
    const end = document.createElement('i')
    lit.className = 'seek-lit act-lit'
    end.className = 'seek-head act-lit'
    for (const el of [lit, end]) el.style.setProperty('--p', String(progress))
    head.after(lit, end)
    this.undo.push(() => {
      lit.remove()
      end.remove()
    })
    m.to(lit, cut(0), cut(0, 0, 0, 100), 60, 320, BOTH)
    m.to(end, still, { transform: 'scaleY(0)' }, 380, 50, IN)
    m.to(head, { transform: 'scaleY(0)' }, still, 440, 240, spring(0.3))
  }

  /** The song's name, letter by letter, then who sings it, then its number. */
  private song(m: Moves, was: Before, dir: 1 | -1) {
    const h1 = find('.bay h1')!
    const layer = this.layer!
    if (was.word) lettersOut(m, write(was.word, layer), 60, dir)
    lettersIn(m, write(read(h1), layer), 170, dir)
    this.hide(h1)
    if (was.meta)
      m.to(this.put(was.meta), cut(0), cut(0, 0, 0, 100), 90, 150, 'steps(5)')
    m.print(find('.meta'), 380, 200, 7)
    m.print(find('.title > .quality'), 420, 160, 5)
    this.digits(m, was.number, dir)
    const now = row()
    if (!was.row || !now) return
    const list = find('.manifest > .list')!
    const box = rect(list)
    const seen = (r: Rect) => r.y + r.h > box.y && r.y < box.y + box.h
    if (!seen(was.row) && !seen(now)) return
    const twin = copy(list)
    for (const b of twin.el.querySelectorAll(
      ':scope > button, :scope > .web-row > button:first-child',
    ))
      b.classList.add('active')
    this.put(twin)
    this.crawl(m, twin.el, list, box, was.row, now, 90)
  }
  private digits(m: Moves, was: string, dir: 1 | -1) {
    const all = [...root().querySelectorAll('.tally-queue .digit')]
    if (all.length !== was.length) return
    all.forEach((digit, k) => {
      if (digit.textContent === was[k]) return
      const old = document.createElement('i')
      old.textContent = was[k]
      m.to(
        digit.firstElementChild,
        { transform: `translateY(${105 * dir}%)` },
        still,
        200,
        220,
        BOTH,
      )
      digit.append(old)
      this.undo.push(() => old.remove())
      m.to(
        old,
        still,
        { transform: `translateY(${-105 * dir}%)` },
        200,
        220,
        BOTH,
      )
    })
  }

  /** The title makes room for the queue or takes it back: every letter goes from its old
      place to its new one, and with them the line of marks. */
  private sheet(m: Moves, was: Before, last: Readonly<Place>, other: boolean) {
    const { sheet } = this.props
    settle()
    const bay = find('.bay')!
    const stage = find('.stage', bay)!
    const h1 = find('h1', bay)!
    const opens = !!sheet && !last.sheet
    const shuts = !sheet
    const [at, ms, how] = opens ? [60, 380, SLIDE] : [130, 340, spring(0.03)]
    const fit = (was: Rect, now: Rect, k = 1) =>
      move(was.x - now.x, was.y - now.y, k === 1 ? '' : `scale(${k})`)
    // in a part that somebody has made larger, a step is larger as well
    const back = (was: Rect, { box, zoom }: Copy) =>
      move((was.x - box.x) / zoom, (was.y - box.y) / zoom)
    if (opens || shuts) {
      const word = read(h1)
      const old = was.word
      if (!other && old?.all.length === word.all.length) {
        const letters = write(word, this.layer!)
        const k = old.size / word.size
        letters.forEach((el, i) => {
          el.lastElementChild!.remove()
          el.className = 'act-loose'
          m.to(el, fit(old.all[i], word.all[i], k), still, at, ms, how)
        })
        this.hide(h1)
      }
      const place = rect(stage)
      stage.style.borderColor = 'transparent'
      this.undo.push(() => (stage.style.borderColor = ''))
      for (const [q, old] of [
        ['.meta', was.metaAt],
        ['.tally', was.tally],
        ['.title > .quality', was.quality],
      ] as const) {
        const el = find(q, bay)
        if (!el || !old || (other && q !== '.tally')) continue
        const twin = copy(el)
        this.put(twin, { ...place, h: Math.max(place.h, was.bay.h) })
        m.to(twin.el, back(old, twin), still, at, ms, how)
        this.hide(el)
        if (q === '.tally') this.number(m, twin.el, opens)
      }
    }
    const foot = rect(stage).y + stage.offsetHeight
    const { x, w } = rect(bay)
    if (opens) {
      this.rule(m, { x, y: foot - 1, w, h: 1 }, 170, 260)
      const edge = rect(find('.meta', bay) ?? stage).x
      const spine = document.createElement('i')
      spine.className = 'act-rule'
      spine.style.cssText = `left:${px(edge - 14)};top:${px(foot)};width:4px;height:${px(rect(bay).y + rect(bay).h - foot)}`
      this.layer!.append(spine)
      const line = (k: number, from: string) => ({
        transform: `scaleY(${k})`,
        transformOrigin: '0 ' + from,
      })
      m.key(spine, [
        [200, line(0, '0%'), OUT],
        [440, line(1, '0%'), 'steps(1)'],
        [441, line(1, '100%'), BOTH],
        [720, line(0, '100%')],
      ])
    }
    // what lay there is cut off from the foot up
    if (was.sheet) {
      const old = this.put(was.sheet)
      const seen = was.sheet.box
      const rows = [...old.querySelectorAll<HTMLElement>('.list > *')].filter(
        (row) => {
          const { y, h } = rect(row)
          return h > 2 && y + h > seen.y && y < seen.y + seen.h
        },
      )
      if (rows.length)
        rows.forEach((row, k) =>
          m.to(
            row,
            cut(0),
            cut(0, 100),
            Math.min(rows.length - 1 - k, 14) * 10,
            100,
            IN,
          ),
        )
      else m.to(old, cut(0), cut(0, 0, 100), 0, 200, IN)
      m.to(find('.caption', old), cut(0), cut(0, 100), 90, 110, 'steps(4)')
      m.to(old, { opacity: 1 }, { opacity: 0 }, 330, 1)
      if (shuts) this.rule(m, { ...seen, y: seen.y - 1, h: 1 }, 60, 170, true)
    }
    if (opens || shuts) this.shift(m, was, at, ms, how)
  }
  /** The key with the number is dark for as long as the queue is open. */
  private number(m: Moves, tally: HTMLElement, opens: boolean) {
    const on = this.props.sheet === 'queue'
    const key = find('.tally-queue', tally)
    if (!key || (opens && !on)) return
    const css = getComputedStyle(key)
    const dark = css.getPropertyValue('--chalk')
    const paper = css.getPropertyValue('--ink')
    const ground = (w: number) => ({
      background: `linear-gradient(${dark} 0 0) ${opens ? '0' : '100%'} 0 / ${w}% 100% no-repeat`,
    })
    const [from, to] = opens ? [0, 100] : [100, 0]
    m.to(key, ground(from), ground(to), opens ? 0 : 60, 130, 'steps(4)')
    m.to(
      key,
      { color: opens ? dark : paper },
      { color: opens ? paper : dark },
      opens ? 0 : 60,
      70,
      'steps(1)',
    )
  }
  private rule(m: Moves, r: Rect, at: number, ms: number, shut = false) {
    const el = document.createElement('i')
    el.className = 'act-rule'
    el.style.cssText = `left:${px(r.x)};top:${px(r.y)};width:${px(r.w)};height:${px(r.h)}`
    this.layer!.append(el)
    const none = { transform: 'scaleX(0)' }
    if (shut) m.to(el, still, none, at, ms, IN)
    else m.to(el, none, still, at, ms, OUT)
  }
  /** The halves, and the block between them, go where they belong. From here on the page
      stands as it was, so this comes when everything has been measured. */
  private shift(m: Moves, was: Before, at: number, ms: number, how: string) {
    const now = frame()
    if (JSON.stringify(now.grid) !== JSON.stringify(was.grid))
      m.to(root(), was.grid, now.grid, at, ms, how)
    if (JSON.stringify(now.block) !== JSON.stringify(was.block))
      m.to(find('.seam'), was.block, now.block, at, ms, how)
  }

  /** The library pushes the seam over; back, the seam comes home and the song's name is
      printed anew. */
  private page(m: Moves, was: Before, from: Place['page']) {
    const { page } = this.props
    settle()
    this.tabs(m, was.tab)
    if (page === 'library') this.shelves(m)
    if (page === 'deck' && find('.bay h1')) this.print(m)
    if (from !== 'wait' && page !== 'wait') {
      const go = page === 'library' ? 1 : -1
      const seam = find('.seam')!
      const hides = getComputedStyle(seam).visibility === 'hidden'
      if (hides || was.hidden) {
        // upright, there is no room for the block over the library
        const seen = { visibility: 'visible' }
        if (hides)
          m.to(
            seam,
            { ...seen, scale: '1' },
            { ...seen, scale: '0' },
            40,
            200,
            IN,
          )
        else
          m.to(
            seam,
            { ...seen, scale: '0' },
            { ...seen, scale: '1' },
            300,
            300,
            spring(0.16),
          )
      } else
        m.key(seam, [
          [0, still, OUT],
          [90, { transform: 'scaleX(.86)' }, OUT],
          [
            210,
            { transform: `translateX(${-14 * go}px) scaleX(1.45)` },
            spring(0.25),
          ],
          [640, still],
        ])
      // the picture hangs back behind its frame
      m.key(cover(root()), [
        [90, { objectPosition: '50% 50%' }, OUT],
        [300, { objectPosition: `${50 + 34 * go}% 50%` }, BOTH],
        [720, { objectPosition: '50% 50%' }],
      ])
      if (was.page)
        m.to(
          this.put(was.page),
          cut(0),
          go > 0 ? cut(0, 0, 0, 100) : cut(0, 100),
          40,
          230,
          BOTH,
        )
      this.shift(m, was, 90, 460, spring(0.05))
    }
  }
  /** A line runs down beside the playlists; the style sheet prints them. */
  private shelves(m: Moves) {
    const nav = find('.cloud > nav')
    if (!nav) return
    const { x, y, w, h } = rect(nav)
    if (w > innerWidth * 0.9) return
    const edge = document.createElement('i')
    edge.className = 'act-rule'
    edge.style.cssText = `left:${px(x + w - 1)};top:${px(y)};width:1px;height:${px(h)}`
    this.layer!.append(edge)
    nav.style.borderColor = 'transparent'
    this.undo.push(() => (nav.style.borderColor = ''))
    m.to(edge, { transform: 'scaleY(0)' }, still, 140, 320, OUT)
  }
  private print(m: Moves) {
    const h1 = find('.bay h1')!
    lettersIn(m, write(read(h1), this.layer!), 210, 1)
    this.hide(h1)
    m.print(find('.title > .quality'), 400, 150, 5)
    m.print(find('.bay .meta'), 360, 170, 6)
    m.print(find('.bay .tally'), 430, 170, 6)
  }
  private tabs(m: Moves, was: number) {
    const now = active()
    const rail = find('.rail')
    if (!rail || was < 0 || now < 0 || was === now) return
    const all = tabs().map(rect)
    const { el } = copy(rail)
    // it lies in the bar itself, whose tabs grow and shrink with the console
    el.classList.add('act-tabs')
    for (const b of el.querySelectorAll(':scope > button'))
      b.classList.add('active')
    this.crawl(m, el, rail, rect(rail), all[was], all[now], 0)
    rail.append(el)
    this.undo.push(() => el.remove())
  }
  /** The dark slab leaves with its front edge first, its back edge comes after. `dark`:
      a copy of what it lies under, dark all over, of which only the slab is seen. */
  private crawl(
    m: Moves,
    dark: HTMLElement,
    host: HTMLElement,
    box: Rect,
    a: Rect,
    b: Rect,
    at: number,
  ) {
    host.dataset.moving = ''
    this.undo.push(() => delete host.dataset.moving)
    const of = (n: number, all: number) =>
      Math.min(100, Math.max(0, (n / all) * 100)).toFixed(3) + '%'
    const span = (l: number, t: number, r: number, f: number) => ({
      clipPath: `inset(${of(t - box.y, box.h)} ${of(box.x + box.w - r, box.w)} ${of(box.y + box.h - f, box.h)} ${of(l - box.x, box.w)})`,
    })
    const ends = (r: Rect) => [r.x, r.y, r.x + r.w, r.y + r.h] as const
    const [from, to] = [ends(a), ends(b)]
    const mid = from.map((n, k) => {
      const ahead = k < 2 ? to[k] < n : to[k] > n
      return ahead ? to[k] : n + (to[k] - n) * 0.2
    }) as [number, number, number, number]
    m.key(dark, [
      [at, span(...from), OUT],
      [at + 150, span(...mid), BOTH],
      [at + 360, span(...to)],
    ])
  }

  render() {
    return (
      <div
        className="act-layer"
        ref={(el) => {
          this.layer = el
        }}
        aria-hidden="true"
      />
    )
  }
}
