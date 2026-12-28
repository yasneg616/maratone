import { memo, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { AudioLines, X } from 'lucide-react'
import { clock, motionOn, MvMark, pad } from './frame'
import { Cover, type Song } from './Cloud'
import { placeOf, rowsOf, useCarry } from './carry'
import { tr } from './language'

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
  const rows = rowsOf(list)
  if (!rows.length) return HIGH
  // not where they are seen: they may be making room for one that is carried
  const last = rows[rows.length - 1]
  const { height } = last.getBoundingClientRect()
  if (rows.length < 2) return height / zoom(list) || HIGH
  return (last.offsetTop - rows[0].offsetTop) / (rows.length - 1) || HIGH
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
  move,
  drop,
  eyed,
  look,
}: {
  tracks: Row[]
  index: number
  pick: (i: number) => void
  /** One of its songs goes to another place. */
  move: (from: number, to: number) => void
  /** One is taken out. Returns the way to put it back. */
  drop: (i: number) => (() => void) | undefined
  /** the one that somebody looks at, and how a mouse asks for that */
  eyed?: number
  look?: (i: number) => void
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

  /** the line at the foot: what was taken out, or what can be done here */
  const [said, say] = useState<{ text: string; undo?: () => void }>()
  const { lift, start, press, out } = useCarry(box, {
    count,
    index,
    high: view.high,
    move: (a, b) => {
      hand()
      move(a, b)
    },
    drop: (i) => {
      hand()
      const undo = drop(i)
      say({ text: tr('已移除：') + tracks[i].title, undo })
    },
  })
  useEffect(() => {
    if (!said) return
    const line = foot.current!
    let wait = setTimeout(
      function end() {
        // not from under somebody's hand
        if (line.matches(':hover, :focus-within')) wait = setTimeout(end, 600)
        else say(undefined)
      },
      said.undo ? 4200 : 5600,
    )
    return () => clearTimeout(wait)
  }, [said])
  // it is said once how, as nothing on the page shows it
  useEffect(() => {
    if (count < 2 || localStorage.getItem('queue-hint')) return
    const wait = setTimeout(() => {
      localStorage.setItem('queue-hint', '1')
      say({
        text: matchMedia('(pointer: coarse)').matches
          ? tr('按住一首歌可以拖动，往左滑可以移除')
          : tr('按住一首歌可以拖到别的位置'),
      })
    }, 900)
    return () => clearTimeout(wait)
  }, [])
  const foot = useRef<HTMLDivElement>(null)
  /** the key at the end of the row that the mouse is on */
  const keys = useRef<HTMLDivElement>(null)
  function point(target: EventTarget | null) {
    const el = keys.current!
    if ((target as Element | null)?.closest?.('.row-keys')) return
    const row = (target as Element | null)?.closest?.('.list > button')
    const i = row && !row.matches('.row-ghost') ? placeOf(row) : -1
    el.hidden = i < 0 || i === index
    if (el.hidden) return
    el.dataset.on = String(i)
    el.style.top = i * view.high + 'px'
    el.style.height = view.high + 'px'
  }
  // another row can have come under it
  useLayoutEffect(() => {
    const el = keys.current!
    if (+el.dataset.on! >= count || +el.dataset.on! === index) el.hidden = true
  }, [count, index])
  function away(i: number): React.CSSProperties | undefined {
    if (!lift) return
    if (i === lift.from) return { visibility: 'hidden' }
    const up = i > lift.from && i <= lift.to
    const down = i < lift.from && i >= lift.to
    return up || down
      ? { transform: `translateY(${up ? -view.high : view.high}px)` }
      : undefined
  }

  const rest = (rows: number) =>
    rows > 0 && <i className="rest" style={{ height: rows * view.high }} />
  return (
    <div
      className="list"
      ref={box}
      style={{ '--digits': String(count).length } as React.CSSProperties}
      data-at={index}
      data-high={view.high}
      data-still={view.still || lift || loose.current ? '' : undefined}
      data-carry={lift ? '' : undefined}
      data-out={tr('移除')}
      onPointerDown={(e) => {
        hand()
        start(e)
      }}
      onPointerOver={(e) => e.pointerType === 'mouse' && point(e.target)}
      onPointerLeave={() => (keys.current!.hidden = true)}
      onWheel={hand}
      onKeyDown={(e) => {
        hand()
        press(e)
      }}
      // before the next picture, or there would be nothing where it is scrolled to
      onScroll={() => flushSync(follow)}
    >
      {rest(from)}
      {tracks.slice(from, to).map((t, k) => {
        const i = from + k
        return (
          <button
            key={t.uid}
            className={index === i ? 'active' : eyed === i ? 'eyed' : ''}
            style={{ '--n': i, ...away(i) } as React.CSSProperties}
            aria-keyshortcuts="Delete Alt+ArrowUp Alt+ArrowDown"
            onClick={() => pick(i)}
            onContextMenu={(e) => {
              // a finger that stays takes hold of the row (carry.ts)
              const { pointerType } = e.nativeEvent as PointerEvent
              if (!look || pointerType === 'touch') return
              e.preventDefault()
              look(i)
            }}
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
      <div className="row-keys" ref={keys} hidden>
        <button
          tabIndex={-1}
          aria-label={tr('从队列移除')}
          title={tr('从队列移除')}
          onClick={(e) => out(+e.currentTarget.parentElement!.dataset.on!)}
        >
          <X />
        </button>
      </div>
      <div
        className="row-said"
        role="status"
        ref={foot}
        data-fx={motionOn() ? '' : undefined}
      >
        {said && (
          <p key={said.text}>
            <span>{said.text}</span>
            {said.undo && (
              <button
                onClick={() => {
                  said.undo!()
                  say(undefined)
                }}
              >
                {tr('撤销')}
              </button>
            )}
          </p>
        )}
      </div>
    </div>
  )
})
