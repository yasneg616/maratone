import { useEffect, useRef, useState, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { motionOn } from './frame'
import { IN, OUT, spring } from './moves'

/* The hand on the rows of the queue. With a mouse a row is taken and carried to
   another place, and the key at its end takes it out. A finger scrolls the list, so it
   has to rest on a row for a moment to take it, and pushes it out to the left. What is
   carried is a copy that lies on the list; the rows make room for it. */

/** a finger rests for so long, in ms */
const REST = 380
/** so far a hand may slip on a press, in px */
const SLIP = { mouse: 6, touch: 10 }
/** close to an end of the list it scrolls on */
const EDGE = 44

let held = false
/** One of the rows is in the hand: the strip beside the ring is not pushed then. */
export const rowHeld = () => held

export type Lift = { from: number; to: number }
type Rows = {
  count: number
  /** the song that is on: it cannot be taken out */
  index: number
  /** how high one is, in the list's own px */
  high: number
  move: (from: number, to: number) => void
  drop: (i: number) => void
}

export const placeOf = (row: Element | null) =>
  row instanceof HTMLElement ? +row.style.getPropertyValue('--n') : -1
const px = (n: number) => n.toFixed(2) + 'px'
const zoom = (el: Element) =>
  (el as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1
export const rowsOf = (list: HTMLElement) => [
  ...list.querySelectorAll<HTMLElement>(':scope > button:not(.row-ghost)'),
]
const rowOf = (target: EventTarget | null, list: HTMLElement) => {
  const row = (target as Element | null)?.closest?.('button')
  return row?.parentElement === list ? row : undefined
}
/** The click that ends it is not a press. */
function eat() {
  const stop = (e: Event) => {
    e.stopPropagation()
    e.preventDefault()
  }
  window.addEventListener('click', stop, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', stop, true), 0)
}
function copy(row: HTMLElement, list: HTMLElement) {
  const ghost = row.cloneNode(true) as HTMLElement
  ghost.classList.remove('active')
  ghost.classList.add('row-ghost')
  ghost.setAttribute('aria-hidden', 'true')
  ghost.tabIndex = -1
  Object.assign(ghost.style, {
    top: px(row.offsetTop),
    left: px(row.offsetLeft),
    width: px(row.offsetWidth),
    height: px(row.offsetHeight),
  })
  list.append(ghost)
  return ghost
}

export function useCarry(box: RefObject<HTMLElement | null>, rows: Rows) {
  const [lift, setLift] = useState<Lift>()
  const now = useRef(rows)
  now.current = rows
  /** ends what the hand is doing, wherever it is */
  const off = useRef<() => void>(undefined)
  useEffect(() => () => off.current?.(), [])

  /** Takes it out, and the rows below close the gap. */
  function out(i: number, ghost?: HTMLElement) {
    const list = box.current
    const { index, high, drop, count } = now.current
    if (!list || i === index || i < 0 || i >= count) return
    const row = rowsOf(list).find((el) => placeOf(el) === i)
    const moving = motionOn()
    const last = ghost ?? (moving && row ? copy(row, list) : undefined)
    flushSync(() => drop(i))
    if (!moving) return last?.remove()
    for (const el of rowsOf(list))
      if (placeOf(el) >= i)
        el.animate(
          [{ transform: `translateY(${px(high)})` }, { transform: 'none' }],
          { duration: 170, delay: 60, easing: OUT, fill: 'backwards' },
        )
    if (!last) return
    const gone = last.animate(
      { clipPath: ['inset(0)', 'inset(0 100% 0 0)'] },
      { duration: 110, easing: IN, fill: 'forwards' },
    )
    gone.onfinish = gone.oncancel = () => last.remove()
  }

  function start(e: React.PointerEvent) {
    const list = box.current!
    const row = rowOf(e.target, list)
    if (e.button || !row || off.current) return
    const from = placeOf(row)
    const mouse = e.pointerType === 'mouse'
    const [x0, y0] = [e.clientX, e.clientY]
    let y = y0
    let state: 'wait' | 'lift' | 'swipe' | 'end' = 'wait'
    let ghost: HTMLElement | undefined
    let under: HTMLElement | undefined
    let grip = 0
    let to = from
    let raf = 0
    let last = { x: x0, t: e.timeStamp }
    let speed = 0

    /** Puts the copy under the hand, and tells the rows where it would lie. */
    function carry() {
      if (state !== 'lift' || !ghost) return
      const { count, high } = now.current
      const r = list.getBoundingClientRect()
      const z = zoom(list)
      const near = Math.min(EDGE * z, r.height / 4)
      const push =
        y < r.top + near
          ? (y - r.top - near) / near
          : y > r.bottom - near
            ? (y - r.bottom + near) / near
            : 0
      if (push) list.scrollTop += Math.max(-1.6, Math.min(1.6, push)) * 9
      const top = Math.max(
        0,
        Math.min(
          (count - 1) * high,
          (y - grip - r.top) / z - list.clientTop + list.scrollTop,
        ),
      )
      ghost.style.top = px(top)
      const next = Math.round(top / high)
      if (next !== to) {
        to = next
        flushSync(() => setLift({ from, to }))
      }
      raf = requestAnimationFrame(carry)
    }
    function take() {
      if (now.current.count < 2) return stop()
      state = 'lift'
      held = true
      if (!mouse) navigator.vibrate?.(12)
      grip = y - row!.getBoundingClientRect().top
      ghost = copy(row!, list)
      if (motionOn())
        ghost.animate(
          { clipPath: ['inset(0 100% 0 0)', 'inset(0)'] },
          { duration: 120, easing: 'steps(6)' },
        )
      document.documentElement.style.cursor = 'grabbing'
      flushSync(() => setLift({ from, to }))
      carry()
    }
    const timer = mouse ? 0 : window.setTimeout(take, REST)

    /** As much of what lies under the row as it leaves free. */
    function bare(wide: number) {
      const { offsetLeft: x, offsetWidth: w } = row!
      const free = Math.min(w, wide)
      Object.assign(under!.style, { left: px(x + w - free), width: px(free) })
    }
    function push(x: number) {
      const own = from === now.current.index
      const d = Math.min(0, x - x0) * (own ? 0.2 : 1)
      row!.style.transform = `translateX(${px(d / zoom(list))})`
      if (own) return false
      if (!under) {
        under = document.createElement('div')
        under.className = 'row-out'
        under.textContent = list.dataset.out ?? ''
        Object.assign(under.style, {
          top: px(row!.offsetTop),
          height: px(row!.offsetHeight),
        })
        list.append(under)
      }
      bare(-d / zoom(list))
      const far = -d > Math.min(110, list.clientWidth * zoom(list) * 0.3)
      under.toggleAttribute('data-far', far)
      return far
    }

    function move(ev: PointerEvent) {
      y = ev.clientY
      const [dx, dy] = [ev.clientX - x0, y - y0]
      if (state === 'wait') {
        const slip = mouse ? SLIP.mouse : SLIP.touch
        if (Math.hypot(dx, dy) < slip) return
        if (mouse) {
          if (Math.abs(dy) > Math.abs(dx)) take()
          else if (Math.abs(dx) > slip * 2) stop()
          return
        }
        if (dx > 0 || Math.abs(dx) < Math.abs(dy)) return stop()
        clearTimeout(timer)
        state = 'swipe'
        held = true
      }
      if (state !== 'swipe') return
      const dt = ev.timeStamp - last.t
      if (dt > 0) speed = speed * 0.6 + ((ev.clientX - last.x) / dt) * 0.4
      last = { x: ev.clientX, t: ev.timeStamp }
      push(ev.clientX)
    }
    function clean() {
      clearTimeout(timer)
      cancelAnimationFrame(raf)
      document.documentElement.style.cursor = ''
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', stop)
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('dragstart', still)
      list.removeEventListener('touchmove', still)
      list.removeEventListener('contextmenu', still)
      // whoever asks in this very event still hears that it was in the hand
      setTimeout(() => (held = false), 0)
    }
    /** `there`: whether it stays where it was carried. */
    function settle(there: boolean) {
      const was = state
      state = 'end'
      clean()
      const over = () => {
        if (off.current !== quit) return
        off.current = undefined
        flushSync(() => {
          if (was === 'lift' && there && to !== from) now.current.move(from, to)
          setLift(undefined)
        })
        ghost?.remove()
      }
      const quit = () => {
        off.current = undefined
        ghost?.remove()
      }
      off.current = quit
      if (was !== 'lift' || !ghost) return over()
      if (!there) {
        to = from
        setLift({ from, to })
      }
      if (!motionOn()) return over()
      const goal = to * now.current.high - parseFloat(ghost.style.top)
      const way = ghost.animate(
        { transform: ['none', `translateY(${px(goal)})`] },
        { duration: 130, easing: OUT, fill: 'forwards' },
      )
      way.onfinish = over
    }
    function end(ev: PointerEvent) {
      if (state === 'wait') return stop()
      eat()
      if (state === 'lift') return settle(true)
      const far = push(ev.clientX)
      const flick = ev.timeStamp - last.t < 80 && speed < -0.5
      state = 'end'
      clean()
      off.current = undefined
      const cover = under
      if ((far || flick) && from !== now.current.index) {
        row!.style.transform = ''
        if (cover) bare(row!.offsetWidth)
        out(from, cover)
        return
      }
      const back = row!.animate(
        [{ transform: row!.style.transform }, { transform: 'none' }],
        { duration: motionOn() ? 220 : 0, easing: spring(0.12) },
      )
      row!.style.transform = ''
      back.onfinish = () => cover?.remove()
    }
    /** Nothing comes of it. */
    function stop() {
      if (state === 'lift') return settle(false)
      const cover = under
      state = 'end'
      clean()
      off.current = undefined
      row!.style.transform = ''
      cover?.remove()
    }
    function key(ev: KeyboardEvent) {
      if (ev.code !== 'Escape' || state === 'wait') return
      ev.preventDefault()
      ev.stopPropagation()
      eat()
      stop()
    }
    /** A list does not scroll, and no menu opens, while a finger has one of its rows. */
    function still(ev: Event) {
      if ((ev.type !== 'touchmove' || state !== 'wait') && ev.cancelable)
        ev.preventDefault()
    }
    off.current = stop
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', stop)
    window.addEventListener('keydown', key, true)
    window.addEventListener('dragstart', still)
    if (mouse) return
    list.addEventListener('touchmove', still, { passive: false })
    list.addEventListener('contextmenu', still)
  }

  /** Delete takes the row out that has the focus, Alt and an arrow moves it. */
  function press(e: React.KeyboardEvent) {
    const list = box.current!
    const row = rowOf(e.target, list)
    if (!row || off.current) return
    const { count, index } = now.current
    const i = placeOf(row)
    const focus = (at: number) => {
      const el = rowsOf(list).find((el) => placeOf(el) === at)
      el?.focus()
      el?.scrollIntoView({ block: 'nearest' })
    }
    if (e.code === 'Delete' && i !== index) {
      e.preventDefault()
      out(i)
      focus(Math.min(i, count - 2))
    }
    const by = { ArrowUp: -1, ArrowDown: 1 }[e.code] ?? 0
    if (!by || !e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    if (i + by < 0 || i + by >= count) return
    flushSync(() => now.current.move(i, i + by))
    focus(i + by)
  }
  return { lift, start, press, out }
}
