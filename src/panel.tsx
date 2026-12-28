/* What somebody has chosen, with all that can be done with it: its whole cover and its
   keys. Beside the library it fills the other half of the window; on an upright screen it
   is pushed up from below, and a finger sends it away again or goes on to the next. */
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Key, Tall, TALL, motionOn, tallWidth } from './frame'
import { Cover } from './Cloud'
import { tr } from './language'

export type Act = {
  /** what the key is called, and what the keyboard calls it */
  key: string
  code: string
  label: string
  /** said when the mouse stays on it */
  hint?: string
  run: (key: HTMLElement) => void
  /** the large one */
  main?: boolean
  /** takes something away */
  bad?: boolean
  on?: boolean
}
export type Seen = {
  id: string
  title: string
  cover?: string
  facts: ReactNode
  /** which one of how many */
  place?: string
  acts: Act[]
  /** nobody has chosen anything: it is what plays */
  now?: boolean
  foot?: ReactNode
  /** it is still being asked for what one of its keys needs */
  busy?: boolean
}

export function Panel({
  seen,
  move,
  close,
}: {
  seen?: Seen
  move: (by: 1 | -1) => void
  close: () => void
}) {
  /** the cover that was there before lies under the new one until that is whole */
  const [covers, setCovers] = useState<{ id: number; url?: string }[]>([])
  const url = seen?.cover
  const last = useRef(0)
  if (seen && covers.at(-1)?.url !== url)
    setCovers([...covers.slice(-1), { id: ++last.current, url }])
  const box = useRef<HTMLElement>(null)
  const pull = useRef<{ x: number; y: number; at: number; way?: 'x' | 'y' }>(
    undefined,
  )
  const [going, leave] = useState(false)
  const shown = useRef(seen)
  if (seen) shown.current = seen
  // on a phone it goes the way it came
  const [open, setOpen] = useState(!!seen)
  if (seen && !open) setOpen(true)
  useLayoutEffect(() => {
    if (seen || !open) return leave(false)
    if (!matchMedia(TALL).matches || !motionOn()) return setOpen(false)
    leave(true)
    const timer = setTimeout(() => (setOpen(false), leave(false)), 190)
    return () => clearTimeout(timer)
  }, [!!seen, open])
  const it = seen || shown.current
  if (!open || !it) return null
  const put = (y: number, x = 0) => {
    const el = box.current!
    el.style.setProperty('--dy', y + 'px')
    el.style.setProperty('--dx', x + 'px')
  }
  const em = tallWidth(it.title).all
  return (
    <>
      {!it.now && (
        <div
          className="look-dim"
          data-going={going || undefined}
          onClick={close}
        />
      )}
      <aside
        className={'look' + (it.now ? ' idle' : '')}
        data-going={going || undefined}
        ref={box}
        aria-label={it.title}
        onPointerDown={(e) => {
          if (it.now || e.pointerType === 'mouse' || !matchMedia(TALL).matches)
            return
          pull.current = { x: e.clientX, y: e.clientY, at: performance.now() }
        }}
        onPointerMove={(e) => {
          const p = pull.current
          if (!p) return
          const [dx, dy] = [e.clientX - p.x, e.clientY - p.y]
          if (!p.way) {
            if (Math.hypot(dx, dy) < 9) return
            p.way = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
            e.currentTarget.setPointerCapture(e.pointerId)
            e.currentTarget.dataset.held = ''
          }
          if (p.way === 'y') put(Math.max(0, dy))
          else put(0, dx * 0.5)
        }}
        onPointerUp={(e) => {
          const p = pull.current
          pull.current = undefined
          if (!p?.way) return
          delete e.currentTarget.dataset.held
          const [dx, dy] = [e.clientX - p.x, e.clientY - p.y]
          const fast = performance.now() - p.at < 260
          if (p.way === 'y' && dy > (fast ? 40 : 130)) return close()
          put(0)
          if (p.way === 'x' && Math.abs(dx) > (fast ? 30 : 80))
            move(dx < 0 ? 1 : -1)
        }}
        onPointerCancel={() => {
          pull.current = undefined
          delete box.current!.dataset.held
          put(0)
        }}
      >
        <div className="look-cover">
          {covers.map(({ id, url }) => (
            <div
              key={id}
              data-new={
                covers.length > 1 && id === covers.at(-1)!.id ? '' : undefined
              }
            >
              <Cover url={url} size={1000} />
            </div>
          ))}
          {it.place && <small className="look-place">{it.place}</small>}
          {!it.now && (
            <button
              className="look-x"
              aria-label={tr('放回去')}
              data-back={going ? undefined : ''}
              onClick={close}
            >
              <Key>ESC</Key>
              <X />
            </button>
          )}
        </div>
        <div className="look-body" key={it.id}>
          <h2
            style={
              { '--em': em, '--lines': em > 9 ? 2 : 1 } as React.CSSProperties
            }
            title={it.title}
          >
            <Tall text={it.title} />
          </h2>
          <p className="look-facts">{it.facts}</p>
          {it.acts.length > 0 && (
            <div className="look-acts" aria-busy={it.busy || undefined}>
              {it.acts.map((a) => (
                <button
                  key={a.code}
                  className={
                    'plate-key' +
                    (a.main ? ' main' : '') +
                    (a.bad ? ' bad' : '')
                  }
                  aria-pressed={a.on}
                  data-code={a.code}
                  title={a.hint}
                  onClick={(e) => a.run(e.currentTarget)}
                >
                  <Key>{a.key}</Key>
                  <b>{a.label}</b>
                </button>
              ))}
            </div>
          )}
          {it.foot}
        </div>
      </aside>
    </>
  )
}
