import { useEffect, useLayoutEffect, useRef } from 'react'
import { rect } from './acts'
import { channels, hash, Tall, TALL, type Channel } from './frame'
import { tr } from './language'
import { marks } from './marks'
import { BOTH, F, IN, Moves, random, spring } from './moves'

/* Another platform: its colour spreads out of the block on the seam in square cells, over
   everything. Its mark stands there while the player under it is taken down and built
   anew, however long that takes; then the cells go back into the block, and the mark
   stays behind on it. */

/** What runs over the window, where it is not a platform (welcome.tsx). */
export type Look = {
  color: string
  on: string
  /** a key of language.tsx */
  name: string
  /** a drawing on a square of so many units */
  mark: string
  box: number
}
type Cell = [x: number, y: number, far: number, luck: number]
const SPREAD = 330
/** all cells are solid */
const FULL = 340 + 3 * F
const HOLD = 190
const LEAVE = 360 + 4 * F

/** Where it comes from: the block, or the middle of the window while there is none. */
function origin(from?: DOMRect) {
  if (from) return { x: from.x + from.width / 2, y: from.y + from.height / 2 }
  const seam = document.querySelector('#root .seam')
  const r = seam && getComputedStyle(seam).visibility !== 'hidden' && rect(seam)
  if (!r || !r.w) return { x: innerWidth / 2, y: innerHeight / 2 }
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}
/** A grid of cells, one of them in the middle of the block, in square rings round it. */
function grid({ x, y }: { x: number; y: number }, u: number, seed: number) {
  const r = random(seed)
  const all: Cell[] = []
  let most = 0
  for (let i = Math.floor(-x / u - 0.5); (i - 0.5) * u + x < innerWidth; i++)
    for (
      let j = Math.floor(-y / u - 0.5);
      (j - 0.5) * u + y < innerHeight;
      j++
    ) {
      const far = Math.max(Math.abs(i), Math.abs(j)) + r() * 2.2
      most = Math.max(most, far)
      all.push([(i - 0.5) * u + x, (j - 0.5) * u + y, far, r()])
    }
  return { all, most }
}

export function Takeover({
  to,
  look,
  from,
  ready,
  covered,
  done,
}: {
  to: Channel
  /** something else than the platform's own */
  look?: Look
  /** what has been pressed for it */
  from?: DOMRect
  /** the new player stands under it */
  ready: boolean
  covered: () => void
  done: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const moves = useRef<Moves>(undefined)
  /** it has stood there for long enough to be seen */
  const seen = useRef(false)
  const go = useRef(ready)
  go.current = ready
  const {
    on,
    name,
    mark: drawing,
    box,
  } = look || {
    ...channels[to],
    mark: marks[to],
    box: 24,
  }

  function pens() {
    const el = root.current!
    const canvas = el.querySelector('canvas')!
    const d = Math.min(2, devicePixelRatio || 1)
    canvas.width = innerWidth * d
    canvas.height = innerHeight * d
    const x = canvas.getContext('2d')!
    // a colour of the page's own is a name there
    const { color } = getComputedStyle(canvas)
    // wide windows get larger cells, not more of them
    const u = matchMedia('(max-width: 728px)').matches
      ? 26
      : Math.max(40, Math.round(innerWidth / 48))
    const c = u + 1
    return {
      el,
      u,
      wipe() {
        x.setTransform(d, 0, 0, d, 0, 0)
        x.clearRect(0, 0, innerWidth, innerHeight)
        x.fillStyle = color
      },
      plus(a: number, b: number) {
        const k = u * 0.18
        x.fillRect(a + u / 2 - k, b + u / 2 - k / 5, k * 2, k / 2.5)
        x.fillRect(a + u / 2 - k / 5, b + u / 2 - k, k / 2.5, k * 2)
      },
      square(a: number, b: number, k: number) {
        x.fillRect(a + (u * (1 - k)) / 2, b + (u * (1 - k)) / 2, u * k, u * k)
      },
      half(a: number, b: number) {
        x.fillRect(a, b, c / 2, c / 2)
        x.fillRect(a + c / 2, b + c / 2, c / 2, c / 2)
      },
      solid(a: number, b: number) {
        x.fillRect(Math.floor(a), Math.floor(b), c, c)
      },
    }
  }
  /** The mark stands beside the edge of the window, not over it. */
  const centre = (size: number, at: { x: number; y: number }) => {
    const room = size / 2 + 24
    return {
      x: Math.min(innerWidth - room, Math.max(room, at.x)),
      y: Math.min(innerHeight - room - 90, Math.max(room, at.y)),
    }
  }

  useLayoutEffect(() => {
    const p = pens()
    const at = origin(from)
    const { all, most } = grid(at, p.u, hash(to))
    const m = (moves.current = new Moves())
    const mark = p.el.querySelector<HTMLElement>('.over-mark')!
    const label = p.el.querySelector<HTMLElement>('.over-name')!
    const size = mark.offsetWidth
    const mid = centre(size, at)
    mark.style.left = mid.x - size / 2 + 'px'
    mark.style.top = mid.y - size / 2 + 'px'
    label.style.left = mid.x + 'px'
    label.style.top = mid.y + size / 2 + 14 + 'px'
    // a name beside the edge starts there
    const over = label.offsetWidth / 2 + 24 - mid.x
    if (over > 0) label.style.left = mid.x + over + 'px'
    let told = false
    m.to(
      document.querySelector('#root .seam-mark'),
      { transform: 'none' },
      { transform: 'scale(0)' },
      0,
      130,
      IN,
    )
    m.to(
      mark,
      {
        transform: `translate(${at.x - mid.x}px,${at.y - mid.y}px) scale(0)`,
      },
      { transform: 'none' },
      120,
      FULL + HOLD - 140,
      spring(0.14),
    )
    label
      .querySelectorAll('i.over-letter')
      .forEach((el, k) =>
        m.to(
          el,
          { clipPath: 'inset(100% 0 0 0)' },
          { clipPath: 'inset(0)' },
          230 + k * 18,
          120,
          'steps(4)',
        ),
      )
    m.paint((t) => {
      p.wipe()
      for (const [x, y, far] of all) {
        const n = Math.floor((t - (far * SPREAD) / most) / F)
        if (n < 0) continue
        if (n === 0) p.plus(x, y)
        else if (n === 1) p.square(x, y, 0.5)
        else p.solid(x, y)
      }
      if (t < FULL || told) return
      told = true
      covered()
    }, FULL + HOLD)
    m.play(() => {
      seen.current = true
      if (go.current) leave()
    })
    return () => moves.current?.stop()
  }, [])
  useEffect(() => {
    if (ready && seen.current) leave()
  }, [ready])
  // it takes longer: say so
  useEffect(() => {
    const id = setTimeout(
      () => root.current?.querySelector('.over-wait')?.classList.add('on'),
      1500,
    )
    return () => clearTimeout(id)
  }, [])

  function leave() {
    seen.current = false
    const before = moves.current
    const p = pens()
    const at = origin()
    const { all, most } = grid(at, p.u, hash(to) + 1)
    const m = new Moves()
    const mark = p.el.querySelector<HTMLElement>('.over-mark')!
    const seam = document.querySelector<HTMLElement>('#root .seam')
    const own = seam?.querySelector('.seam-mark > svg')
    const from = {
      x: mark.offsetLeft + mark.offsetWidth / 2,
      y: mark.offsetTop + mark.offsetHeight / 2,
    }
    const size = (own ? rect(own).w : 0) / mark.offsetWidth
    const ink = seam ? getComputedStyle(seam).color : on
    m.key(mark, [
      [0, { transform: 'none', color: on }, BOTH],
      [
        LEAVE - 60,
        {
          transform: `translate(${at.x - from.x}px,${at.y - from.y}px) scale(${size})`,
          color: on,
        },
      ],
    ])
    // the cells have left the block by then
    m.to(mark, { color: on }, { color: ink }, LEAVE - 190, 1)
    m.to(
      p.el.querySelector('.over-name'),
      { clipPath: 'inset(0 0)' },
      { clipPath: 'inset(0 50%)' },
      0,
      130,
      IN,
    )
    m.to(
      own?.parentElement,
      { visibility: 'hidden' },
      { visibility: 'visible' },
      LEAVE - 61,
      1,
    )
    m.to(mark, { opacity: 1 }, { opacity: 0 }, LEAVE - 60, 1)
    if (seam)
      m.to(
        seam,
        { transform: 'scale(1.12)' },
        { transform: 'none' },
        LEAVE - 60,
        260,
        spring(0.25),
      )
    m.paint((t) => {
      p.wipe()
      for (const [x, y, far, luck] of all) {
        const n = Math.floor((t - ((most - far) * SPREAD) / most) / F)
        if (n < 0) p.solid(x, y)
        else if (n === 0) p.half(x, y)
        else if (n === 1) p.square(x, y, 0.4)
        else if (n < 4 && luck < 0.3) p.plus(x, y)
      }
    }, LEAVE)
    moves.current = m
    m.play(done)
    before?.stop()
  }

  return (
    <div
      ref={root}
      className="over"
      style={{ color: on }}
      aria-hidden="true"
      data-tall={matchMedia(TALL).matches ? '' : undefined}
    >
      <canvas style={{ color: (look || channels[to]).color }} />
      <span className="over-mark">
        <svg viewBox={`0 0 ${box} ${box}`} fillRule="evenodd">
          <path d={drawing} fill="currentColor" />
        </svg>
      </span>
      <b className="over-name">
        {[...tr(name)].map((sign, i) => (
          <i key={i} className="over-letter">
            <Tall text={sign} />
          </i>
        ))}
        <small className="over-wait">{tr('正在连接')}…</small>
      </b>
    </div>
  )
}
