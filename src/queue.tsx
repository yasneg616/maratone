import { memo, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { AudioLines } from 'lucide-react'
import { clock, MvMark, pad } from './frame'
import { Cover, type Song } from './Cloud'

/* The rows of the queue. It can have thousands of songs, and every row costs time to
   set and to print: all of them at once held the page up for seconds, on a phone for
   half a minute. So only the rows that can be seen are there, and some to spare; what
   is left out above and below them is room. Without scrolling nothing of it shows. */

type Row = {
  uid: number
  song?: Song
  title: string
  artist: string
  cover: number
  duration: number
}
type View = {
  /** the rows that are there */
  from: number
  to: number
  /** how high one is, with its line, in px */
  high: number
  /** those that come while somebody scrolls are not printed: they were always there */
  still: boolean
  /** where the list is scrolled to with these rows */
  top?: number
}
/** a queue as short as this is there as a whole */
const SHORT = 40
/** what a row measures, until one has been measured */
const HIGH = 47
/** so few rows left above or below what can be seen, and more are set */
const NEAR = 4
/** what is set beyond them as it is opened: enough not to need more at once */
const SPARE = 6

/** The rows around the song that is on, with it in the middle. */
function around(index: number, count: number, high: number, height: number) {
  const seen = height / high
  const first = Math.max(0, Math.min(index - (seen - 1) / 2, count - seen))
  return {
    from: Math.max(0, Math.floor(first) - SPARE),
    to: Math.min(count, Math.ceil(first + seen) + SPARE),
    high,
    top: first * high,
  }
}
const zoom = (el: Element) =>
  (el as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1
/** Rows are as high as each other, but not always whole px. */
function measure(list: HTMLElement) {
  const rows = list.querySelectorAll(':scope > button')
  if (!rows.length) return HIGH
  const { top } = rows[0].getBoundingClientRect()
  const { bottom } = rows[rows.length - 1].getBoundingClientRect()
  return (bottom - top) / rows.length / zoom(list) || HIGH
}

/** Where the song that is on stands in the list, though its row may not be there. */
export function playingRow(list: HTMLElement) {
  const row = list.querySelector(':scope > .active, .web-row > .active')
  if (row) {
    const { x, y, width: w, height: h } = row.getBoundingClientRect()
    return { x, y, w, h }
  }
  const any = list.querySelector(':scope > button')?.getBoundingClientRect()
  const { at, high } = list.dataset
  if (!any || !at || !high) return
  const z = zoom(list)
  const y = list.getBoundingClientRect().y + (+at * +high - list.scrollTop) * z
  return { x: any.x, y, w: any.width, h: +high * z }
}

export const Queue = memo(function Queue({
  tracks,
  index,
  pick,
}: {
  tracks: Row[]
  index: number
  pick: (i: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const count = tracks.length
  const [view, show] = useState<View>(() => ({
    ...around(index, count, HIGH, innerHeight),
    still: false,
  }))
  const short = count <= SHORT
  const from = short ? 0 : Math.min(view.from, Math.max(0, count - SHORT))
  const to = short ? count : Math.min(count, Math.max(view.to, from + 1))

  /** somebody has had a hand on it: it is not taken back to the song that is on */
  const loose = useRef(false)
  const hand = () => {
    loose.current = true
  }
  // opened, it shows where it is, and its rows are printed from the first one seen
  function arrive() {
    const list = box.current!
    const next = around(index, count, measure(list), list.clientHeight)
    list.style.setProperty('--first', String(Math.floor(next.top / next.high)))
    show({ ...next, still: false })
  }
  useLayoutEffect(arrive, [])
  useLayoutEffect(() => {
    if (view.top !== undefined) box.current!.scrollTop = view.top
  }, [view])

  /** Sees to it that there are rows wherever it has been scrolled to. */
  function follow() {
    const list = box.current
    if (!list || short || !list.clientHeight) return
    const { scrollTop, clientHeight } = list
    const now = measure(list)
    // the window or the size of the type has changed: the same row stays on top
    const other = Math.abs(now - view.high) > 0.5
    const first = scrollTop / view.high
    const high = other ? now : view.high
    const last = first + clientHeight / high
    if (
      !other &&
      (!from || first - from >= NEAR) &&
      (to >= count || to - last >= NEAR)
    )
      return
    const spare = Math.max(12, Math.ceil(last - first))
    show({
      from: Math.max(0, Math.floor(first) - spare),
      to: Math.min(count, Math.ceil(last) + spare),
      high,
      still: true,
      top: other ? first * high : undefined,
    })
  }
  /** It gets the size it keeps only after it is there, and that can take a while. */
  function fit(first: boolean) {
    const list = box.current!
    if (first) arrive()
    else if (!loose.current && list.clientHeight) {
      list.scrollTop = around(index, count, view.high, list.clientHeight).top
      follow()
    } else follow()
  }
  const latest = useRef({ follow, fit })
  latest.current = { follow, fit }
  const known = useRef(count)
  useLayoutEffect(() => {
    if (known.current !== count) latest.current.follow()
    known.current = count
  }, [count])
  useLayoutEffect(() => {
    let first = true
    const watch = new ResizeObserver(() => {
      flushSync(() => latest.current.fit(first))
      first = false
    })
    watch.observe(box.current!)
    return () => watch.disconnect()
  }, [])

  const rest = (rows: number) =>
    rows > 0 && <i className="rest" style={{ height: rows * view.high }} />
  return (
    <div
      className="list"
      ref={box}
      style={{ '--digits': String(count).length } as React.CSSProperties}
      data-at={index}
      data-high={view.high}
      data-still={view.still ? '' : undefined}
      onPointerDown={hand}
      onWheel={hand}
      onKeyDown={hand}
      // before the next picture, or there would be nothing where it is scrolled to
      onScroll={() => flushSync(follow)}
    >
      {rest(from)}
      {tracks.slice(from, to).map((t, k) => {
        const i = from + k
        return (
          <button
            key={t.uid}
            className={index === i ? 'active' : ''}
            style={{ '--n': i } as React.CSSProperties}
            onClick={() => pick(i)}
          >
            {pad(i + 1)}
            {t.song ? (
              <Cover url={t.song.cover} />
            ) : (
              <img src={'./' + t.cover + '.jpg'} alt="" />
            )}
            <div>
              <b>{t.title}</b>
              {t.song?.mv && <MvMark />}
              <small>{t.artist}</small>
            </div>
            {t.duration ? clock(t.duration) : '--:--'}
            {i === index && (
              <span className="now" aria-hidden="true">
                <AudioLines />
              </span>
            )}
          </button>
        )
      })}
      {rest(count - to)}
    </div>
  )
})
