import { useEffect, useLayoutEffect, useRef, useSyncExternalStore } from 'react'
import { away, find, rect } from './acts'
import { TALL } from './frame'
import { tr } from './language'
import { BOTH, IN, Moves, OUT, spring } from './moves'

/* A song for the queue: its small cover goes over to the block on the seam, which opens,
   swallows it and says how many there were. Only then a line tells what became of it. */

type Put = {
  id: number
  text: string
  /** the cover of the row it was pressed in */
  from?: HTMLImageElement
  /** so many, one right after another */
  n: number
  undo?: () => void
}
let now: Put | undefined
let count = 0
const listeners = new Set<() => void>()
const set = (next: Put | undefined) => {
  now = next
  for (const tell of listeners) tell()
}
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
export function queued(key: HTMLElement, text: string, undo?: () => void) {
  const row = key.closest<HTMLElement>('.songrow')
  if (row && !away()) {
    delete row.dataset.put
    void row.offsetWidth
    row.dataset.put = ''
    setTimeout(() => delete row.dataset.put, 420)
  }
  const from = row?.querySelector('img') ?? undefined
  set({ id: ++count, text, from, undo, n: swallowing ? (now?.n ?? 0) + 1 : 1 })
}

/** the block has not yet turned back */
let swallowing = false
const SAY = 640
const STAY = 2600
const TURNED = 1290

const px = (n: number) => n.toFixed(2) + 'px'
function box(layer: HTMLElement, name: string, r: ReturnType<typeof rect>) {
  const el = document.createElement('i')
  el.className = name
  el.style.cssText = `left:${px(r.x)};top:${px(r.y)};width:${px(r.w)};height:${px(r.h)}`
  layer.append(el)
  return el
}
const shown = (m: Moves, el: Element, from: number, till: number) =>
  m.key(el, [
    [from, { visibility: 'hidden' }, 'steps(1)'],
    [from + 1, { visibility: 'visible' }],
    [till, { visibility: 'visible' }, 'steps(1)'],
    [till + 1, { visibility: 'hidden' }],
  ])

/** The cover goes round one corner: first level with where it goes, then straight in. */
function fly(m: Moves, fx: HTMLElement, img: HTMLImageElement, to: DOMPoint) {
  const a = rect(img)
  if (!a.w || !img.complete) return
  const dx = to.x - a.x - a.w / 2
  const dy = to.y - a.y - a.h / 2
  const tall = matchMedia(TALL).matches
  const corner = tall ? `translate(${px(dx)},0)` : `translate(0,${px(dy)})`
  // what follows it is only its frame
  for (const n of [4, 3, 2, 1, 0]) {
    const late = n * 30
    const el = box(fx, n ? 'queued-frame' : 'queued-cover', a)
    if (!n) {
      const twin = img.cloneNode() as HTMLImageElement
      twin.loading = 'eager'
      twin.decoding = 'sync'
      el.append(twin)
    }
    m.key(el, [
      [60, { transform: 'none' }, OUT],
      [140, { transform: 'scale(1.35)' }, BOTH],
      [330 + late, { transform: `${corner} scale(1.35)` }, IN],
      [
        540 + late,
        {
          transform: `translate(${px(dx)},${px(dy)}) scale(${tall ? 0.5 : 1})`,
        },
      ],
    ])
    el.style.opacity = String(1 - n * 0.18)
    shown(m, el, n ? 150 : 60, 541 + late)
  }
}

/** The block opens like a mouth. It is drawn anew while it does. */
function swallow(m: Moves, fx: HTMLElement, seam: HTMLElement, n: number) {
  const r = rect(seam)
  const { color, backgroundImage } = getComputedStyle(seam)
  const wide = r.h * 0.17
  // behind the cover, which goes in between the two halves
  const slot = box(fx, 'queued-slot', {
    ...r,
    y: r.y - wide,
    h: r.h + wide * 2,
  })
  fx.prepend(slot)
  shown(m, slot, 361, 640)
  for (const up of [true, false]) {
    const half = box(fx, 'queued-half', {
      ...r,
      y: up ? r.y : r.y + r.h / 2,
      h: r.h / 2,
    })
    half.style.background = backgroundImage
    const open = { transform: `translateY(${px(up ? -wide : wide)})` }
    m.key(half, [
      [361, { transform: 'none' }, OUT],
      [470, open],
      [560, open, IN],
      [625, { transform: `translateY(${px(up ? 3 : -3)})` }, spring(0.25)],
      [840, { transform: 'none' }],
    ])
    shown(m, half, 360, TURNED)
  }
  const face = box(fx, 'queued-face', r)
  face.style.color = color
  shown(m, face, 360, TURNED)
  const own = seam.querySelector('.seam-mark > :last-child')
  if (own) {
    const mark = own.cloneNode(true) as SVGElement
    const { w, h } = rect(own)
    mark.style.cssText = `width:${px(w)};height:${px(h)}`
    face.append(mark)
    m.key(mark, [
      [361, { transform: 'none' }, OUT],
      [440, { transform: 'scaleY(0)' }, 'steps(1)'],
      [1080, { transform: `translateY(${px(-r.h)})` }, BOTH],
      [1280, { transform: 'none' }],
    ])
  }
  const plus = document.createElement('b')
  plus.textContent = '+' + n
  plus.style.fontSize = px(r.h * 0.4)
  face.append(plus)
  m.key(plus, [
    [600, { transform: `translateY(${px(r.h)})` }, spring(0.16)],
    [820, { transform: 'none' }],
    [1080, { transform: 'none' }, BOTH],
    [1280, { transform: `translateY(${px(r.h)})` }],
  ])
  m.key(seam, [
    [360, { opacity: 1 }, 'steps(1)'],
    [361, { opacity: 0 }],
    [TURNED, { opacity: 0 }, 'steps(1)'],
    [TURNED + 1, { opacity: 1 }],
  ])
}
/** Upright the library has no block: the tab of the deck takes the song. */
function drop(m: Moves, fx: HTMLElement, tab: HTMLElement, n: number) {
  const plate = box(fx, 'queued-tab', rect(tab))
  const plus = document.createElement('b')
  plus.textContent = '+' + n
  plate.append(plus)
  m.key(plate, [
    [500, { clipPath: 'inset(0 0 100% 0)' }, 'steps(4)'],
    [600, { clipPath: 'inset(0)' }],
    [1100, { clipPath: 'inset(0)' }, BOTH],
    [1280, { clipPath: 'inset(100% 0 0 0)' }],
  ])
  m.to(
    plus,
    { transform: 'translateY(110%)' },
    { transform: 'none' },
    600,
    220,
    spring(0.16),
  )
}

export function Queued() {
  const put = useSyncExternalStore(listen, () => now)
  const root = useRef<HTMLDivElement>(null)
  const id = put?.id
  useLayoutEffect(() => {
    if (!put) return
    const fx = root.current!.querySelector<HTMLElement>('.queued-fx')!
    const strip = root.current!.querySelector<HTMLElement>('.queued-strip')!
    const rail = find('.rail')
    const tab = find('.rail > button')
    if (rail && tab) {
      const { x, y, w } = rect(rail)
      const left = rect(tab).x
      strip.style.cssText = `left:${px(left)};width:${px(x + w - left)};bottom:${px(innerHeight - y + 8)}`
    }
    const busy = () => strip.matches(':hover, :focus-within')
    const gone = () => now?.id === put.id && set(undefined)
    if (away()) {
      let wait = setTimeout(function end() {
        if (busy()) wait = setTimeout(end, 500)
        else gone()
      }, STAY)
      return () => clearTimeout(wait)
    }
    const m = new Moves()
    const seam = find('.seam')
    const block =
      !!seam && getComputedStyle(seam).visibility !== 'hidden'
        ? seam
        : undefined
    const to = block ?? tab
    if (to) {
      const r = rect(to)
      if (put.from?.isConnected)
        fly(m, fx, put.from, new DOMPoint(r.x + r.w / 2, r.y + r.h / 2))
      if (block) swallow(m, fx, block, put.n)
      else drop(m, fx, to, put.n)
    }
    swallowing = true
    const turned = setTimeout(() => (swallowing = false), TURNED)
    const shut = {
      clipPath: block ? 'inset(0 0 0 100%)' : 'inset(0 100% 0 0)',
    }
    const open = { clipPath: 'inset(0 0 0 0)' }
    const end = SAY + STAY
    m.key(strip, [
      [SAY, shut, OUT],
      [SAY + 260, open],
      [end, open, IN],
      [end + 170, shut],
    ])
    m.print(strip.querySelector('span'), SAY + 120, 200, 8)
    m.print(strip.querySelector('button'), SAY + 260, 120, 4)
    m.gate(end - 1, () => !busy())
    m.play(gone)
    return () => {
      m.stop()
      clearTimeout(turned)
      swallowing = false
      fx.replaceChildren()
    }
  }, [id])
  useEffect(() => () => set(undefined), [])
  return (
    <div className="act-layer queued" ref={root}>
      <div className="queued-fx" aria-hidden="true" />
      <div className="queued-strip" role="status">
        {put && (
          <>
            <span>{put.text}</span>
            {put.undo && (
              <button
                onClick={() => {
                  put.undo!()
                  set(undefined)
                }}
              >
                {tr('撤销')}
              </button>
            )}
          </>
        )}
      </div>
    </div>
  )
}
