import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import { flushSync } from 'react-dom'

/* The songs of a list in the library. There can be ten thousand of them, and a row is
   some forty elements: three thousand rows held the page up for two seconds whenever
   somebody came back to them, and took more than a gigabyte. So, as in the queue
   (queue.tsx), only those that can be seen are there, and some to spare. What is left
   out above and below them is room, and without scrolling nothing of it shows. Unlike
   the queue the list is not scrolled itself: the page around it is. */

/** a list as short as this is there as a whole */
const SHORT = 40
/** so few rows left above or below what can be seen, and more are set */
const NEAR = 4
/** what is set beyond them at first */
const SPARE = 6
/** what a row measures, with its line, in px: the last one that was measured, so that
    the next list begins with the right one */
let known = 49

type View = {
  from: number
  to: number
  high: number
  /** those that come while somebody scrolls are not printed: they were always there */
  still: boolean
}

/** how much larger it is shown than it is measured by itself (sizes.ts) */
export const zoom = (el: Element) =>
  (el as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1
const rowsOf = (list: Element) => [
  ...list.querySelectorAll<HTMLElement>(':scope > [data-n]'),
]
/** Rows are as high as each other, but not always whole px: over a thousand of them the
    rest would add up. Only while the page is drawn smaller as it comes in, whole ones
    have to do. */
function measure(list: Element) {
  const rows = rowsOf(list)
  if (rows.length < 2) return known
  const [first, last] = [rows[0], rows[rows.length - 1]]
  const n = rows.length - 1
  const whole = (last.offsetTop - first.offsetTop) / n
  const [a, b] = [first, last].map((row) => row.getBoundingClientRect().top)
  const fine = (b - a) / zoom(list) / n
  return (Math.abs(fine - whole) * n < 2 ? fine : whole) || known
}

export function Shelf({
  count,
  first,
  port,
  children,
}: {
  count: number
  /** the row that somebody comes back to */
  first: number
  /** What is scrolled around it; another one on an upright window. */
  port: (inside: Element) => Element
  /** A row. It carries its number as `data-n`. */
  children: (n: number, still: boolean) => ReactNode
}) {
  const box: RefObject<HTMLDivElement | null> = useRef(null)
  const [view, show] = useState<View>(() => {
    const from = Math.max(0, first - SPARE)
    const seen = Math.ceil(innerHeight / known)
    return { from, to: from + seen + 2 * SPARE, high: known, still: false }
  })
  const short = count <= SHORT
  const from = short ? 0 : Math.min(view.from, Math.max(0, count - SHORT))
  const to = short ? count : Math.min(count, Math.max(view.to, from + 1))
  const room = (high: number) => ({
    paddingTop: from * high,
    paddingBottom: (count - to) * high,
  })

  // The page is taken back to its row right after this, and goes by where it lies.
  useLayoutEffect(() => {
    const list = box.current!
    const high = (known = measure(list))
    const { paddingTop, paddingBottom } = room(high)
    list.style.paddingTop = paddingTop + 'px'
    list.style.paddingBottom = paddingBottom + 'px'
    show((view) => ({ ...view, high }))
  }, [])

  /** Sees to it that there are rows wherever the page has been scrolled to. */
  function follow(scrolled: boolean) {
    const list = box.current
    if (!list || short) return
    const frame = port(list)
    const z = zoom(list)
    const a = list.getBoundingClientRect()
    const b = frame.getBoundingClientRect()
    if (!b.height || !a.width) return
    const high = measure(list)
    // the window or the size of the type has changed
    const other = Math.abs(high - view.high) > 0.2
    // which row lies at this height: those that are there stand where they stand, and
    // above and below them the room was measured by what a row was taken to be
    const over = from * view.high
    const at = (y: number) =>
      y < over ? y / view.high : from + (y - over) / high
    const top = at((b.top - a.top) / z)
    const last = at((b.bottom - a.top) / z)
    if (
      !other &&
      (!from || top - from >= NEAR) &&
      (to >= count || to - last >= NEAR)
    )
      return
    known = high
    const spare = Math.max(12, Math.ceil(last - top))
    // the first row that is seen stays where it is
    const mark = rowsOf(list).find(
      (row) => row.getBoundingClientRect().bottom > b.top,
    )
    const was = mark?.getBoundingClientRect().top
    flushSync(() =>
      show((view) => ({
        from: Math.max(0, Math.min(Math.floor(top), count) - spare),
        to: Math.min(count, Math.max(0, Math.ceil(last)) + spare),
        high,
        still: view.still || scrolled,
      })),
    )
    if (!mark?.isConnected || !frame.scrollTop) return
    const off = mark.getBoundingClientRect().top - was!
    if (Math.abs(off) > 0.5) frame.scrollTop += off / zoom(frame)
  }
  const latest = useRef(follow)
  latest.current = follow
  useLayoutEffect(() => {
    const list = box.current!
    const scrolls = ({ target }: Event) =>
      target instanceof Node && target.contains(list) && latest.current(true)
    // not even a page that is scrolled tells more than those around it
    document.addEventListener('scroll', scrolls, {
      capture: true,
      passive: true,
    })
    const sized = new ResizeObserver(() => latest.current(false))
    sized.observe(port(list))
    sized.observe(list)
    return () => {
      document.removeEventListener('scroll', scrolls, { capture: true })
      sized.disconnect()
    }
  }, [])

  return (
    <div
      className="library"
      data-count={count}
      ref={box}
      style={room(view.high)}
    >
      {Array.from({ length: to - from }, (_, i) =>
        children(from + i, view.still),
      )}
    </div>
  )
}
