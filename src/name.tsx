import {
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type RefObject,
} from 'react'
import { fitTitle, motionOn, TALL, Tall, tallWidth, type Singer } from './frame'
import { OUT } from './moves'
import { useScale } from './sizes'
import { useChoice } from './store'

/** another song is typed in; the one that the ring was opened with stands there */
function useTyped(box: RefObject<HTMLElement | null>, key: string) {
  const was = useRef(key)
  useLayoutEffect(() => {
    if (was.current === key) return
    was.current = key
    if (!motionOn() || !box.current!.offsetWidth) return
    ;[...box.current!.children].forEach((row, i) =>
      row.animate(
        [
          { clipPath: 'inset(-10% 100% -10% -2%)' },
          { clipPath: 'inset(-10% -2% -10% -2%)' },
        ],
        {
          duration: i ? 260 : 380,
          delay: 120 + i * 200,
          easing: i ? OUT : 'steps(8)',
          fill: 'backwards',
        },
      ),
    )
  }, [key])
}

/** Whether the title is an arm on the ring (below), and not in the corner. */
export function useArm() {
  const tall = useSyncExternalStore(
    (f) => {
      const query = matchMedia(TALL)
      query.addEventListener('change', f)
      return () => query.removeEventListener('change', f)
    },
    () => matchMedia(TALL).matches,
  )
  return useChoice('ring-name') === 'arm' && !tall
}
/**
 * The song like the arm of a record player: the title with the artist under it,
 * printed on the funnel's wall at three o'clock in the slot that the shader cuts for
 * them (rings.tsx). A title that would come out small on one line takes two.
 */
export function Arm({
  title,
  artist,
  artists,
}: {
  title: string
  artist: string
  artists?: Singer[]
}) {
  const box = useRef<HTMLDivElement>(null)
  const { all, longest } = tallWidth(title)
  const size = useScale('ring-title')
  // drawn larger, it runs out of wall sooner
  const two = all > 7.4 / Math.max(1, size) && longest < all * 0.8
  const em = Math.max(two ? Math.max(longest, all * 0.58) : all, 1)
  useTyped(box, title + '|' + artist)
  return (
    <div className="orbit-arm">
      <div
        ref={box}
        className={two ? 'arm two' : 'arm'}
        style={{ '--em': em.toFixed(2) } as CSSProperties}
      >
        <b aria-hidden="true">
          <Tall text={title} ghost />
        </b>
        {artists?.some((a) => a.visit) ? (
          <small>
            {artists.map((a, i) => (
              <button
                key={i}
                aria-label={a.name}
                data-t={(i ? '/ ' : '') + a.name}
                disabled={!a.visit}
                onClick={a.visit}
              />
            ))}
          </small>
        ) : (
          <small data-t={artist} aria-hidden="true" />
        )}
      </div>
    </div>
  )
}

/**
 * The song in the 环盘视图: the title and the artist of the console, in the very
 * same place and type, in green on the ring's black. The plate that is drawn over
 * the console wipes the one into the other, so they never leave: they change
 * colour along its edge. The ring is seen right behind them; where it passes there
 * it is of the colour that they stand out from (rings.tsx).
 */
export function Name({
  title,
  artist,
  artists,
}: {
  title: string
  artist: string
  artists?: Singer[]
}) {
  const box = useRef<HTMLDivElement>(null)
  const { style, fine } = fitTitle(title)
  useTyped(box, title + '|' + artist)
  return (
    <div className="ring-name">
      <div className="ring-name-in" ref={box}>
        <b
          className={fine ? 'ring-title fine' : 'ring-title'}
          style={style}
          aria-hidden="true"
        >
          <Tall text={title} ghost />
        </b>
        {artists?.some((a) => a.visit) ? (
          <small className="ring-by">
            {artists.map((a, i) => (
              <button
                key={i}
                aria-label={a.name}
                data-t={a.name}
                disabled={!a.visit}
                onClick={a.visit}
              />
            ))}
          </small>
        ) : (
          <small className="ring-by" aria-hidden="true">
            <i data-t={artist} />
          </small>
        )}
      </div>
    </div>
  )
}

export type Box = { left: number; top: number; right: number; bottom: number }
const inner = (plate: Element) =>
  plate.querySelector<HTMLElement>('.ring-name-in')
/** The title and the artist, each from the corner that they hang in and at their
    full size. */
function rows(box: HTMLElement): Box[] {
  const from = box.getBoundingClientRect()
  // it may still be on its way to another size
  const now = from.width / box.offsetWidth || 1
  return [...box.children].map((row) => {
    const all = [...row.children].flatMap((el) => [...el.getClientRects()])
    const at = (n: number, start: number) => (n - start) / now
    return {
      left: at(Math.min(...all.map((r) => r.left)), from.left),
      top: at(Math.min(...all.map((r) => r.top)), from.top),
      right: at(Math.max(...all.map((r) => r.right)), from.left),
      bottom: at(Math.max(...all.map((r) => r.bottom)), from.top),
    }
  })
}
/** What they cover on the screen, once they have come to rest. */
export function nameBoxes(plate: Element): Box[] {
  const box = inner(plate)
  if (!box?.offsetWidth) return []
  const { left, top } = box.getBoundingClientRect()
  const s = Number(box.style.getPropertyValue('--fit')) || 1
  return rows(box).map((row) => ({
    left: left + row.left * s,
    top: top + row.top * s,
    right: left + row.right * s,
    bottom: top + row.bottom * s,
  }))
}
/**
 * It keeps the console's size while it stays off the cover, off the logo at the
 * left edge and off what is uncovered at the right. If not, it is drawn as much
 * smaller as that takes.
 */
export function fitName(
  plate: Element,
  disc: { x: number; y: number; r: number },
  logo: Box,
  right: number,
) {
  const box = inner(plate)
  if (!box?.offsetWidth) return
  const from = box.getBoundingClientRect()
  const all = rows(box)
  // the artist's line is printed larger again than all of it gets smaller (--print)
  const type = parseFloat(getComputedStyle(box.children[1]).fontSize)
  const clear = (s: number) =>
    all.every((row, i) => {
      const more = i ? Math.max(16, 13 / s) / type : 1
      const l = from.left + row.left * s
      const t = from.top + row.top * s
      const r = l + (row.right - row.left) * s * more
      const b = t + (row.bottom - row.top) * s * more
      const dx = Math.max(l - disc.x, 0, disc.x - r)
      const dy = Math.max(t - disc.y, 0, disc.y - b)
      return (
        Math.hypot(dx, dy) > disc.r &&
        r < right - 14 &&
        !(b > logo.top - 6 && t < logo.bottom && l < logo.right)
      )
    })
  let s = 1
  while (s > 0.36 && !clear(s)) s -= 0.02
  box.style.setProperty('--fit', s.toFixed(2))
}
