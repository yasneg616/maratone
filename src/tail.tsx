import {
  useEffect,
  useLayoutEffect,
  useRef,
  useSyncExternalStore,
  type CSSProperties,
  type PointerEvent as Press,
  type ReactNode,
} from 'react'
import { tr } from './language'
import { motionOn, Sprite } from './frame'
import { Logo } from './marks'
import { rowHeld } from './carry'
import { curve } from './moves'
import './tail.css'

/* 播放序列, beside the 环盘视图. The first pull to the left draws the ring over the
   console; a second one, on the bar at the right edge, draws a green strip out of
   that edge and pushes the ring aside, like a drawer. What is printed on it is the
   player's name, upright and over its whole height; it is drawn out with the strip,
   its feet first, and never changes its shape. When it is out the letters go as the
   title of a song does when the next one comes, one by one, and the queue is what
   comes. Taken anywhere and pushed back, it is the name again. */

const slideCurve = curve(0.22, 0.72, 0.18, 1)
const SLIDE = 320
/** the name stands there for a moment before it goes */
const HOLD = 160
/** the size of its type, of the strip's height, and what its capitals are of that */
const TYPE = 0.262
const CAPS = 0.9
/** how much of the strip's width the capitals take, once it is out */
const FILL = 0.86

/** 0: not there; 1: the name, on its way or under the hand; 2: out, the queue */
type Stage = 0 | 1 | 2
let stage: Stage = 0
/** how much of it is out, in px, and whether that is to be all of it */
let bare = 0
let open = false
let frame = 0
/** the plate it lies in, while the ring is there */
let host: HTMLElement | null = null
const stages = new Set<() => void>()
const ends = new Set<() => void>()
const ways = new Set<() => void>()

const part = (q: string) => host?.querySelector<HTMLElement>(q)
const width = () => part('.tail')?.offsetWidth ?? 0
/** What the ring has to leave free at its right, once everything has come to rest. */
export const tailRoom = () => (open ? width() : 0)
/** How far to the left it has pushed the ring by now. */
export const pushedBy = () => bare / 2
/** `f` is told as soon as it is known where the ring will come to rest, `way` at
    every step there. */
export function onTail(f: () => void, way: () => void) {
  ends.add(f)
  ways.add(way)
  return () => {
    ends.delete(f)
    ways.delete(way)
  }
}
function say(next: Stage) {
  if (stage === next) return
  stage = next
  stages.forEach((f) => f())
}
/** The ring stands in the middle of what is left of the window. */
function put(px: number) {
  bare = px
  const aside = px / -2
  const [ring, orbit, band, grip] = [
    '.plate-ring',
    '.orbit',
    '.tail-band',
    '.tail-grip',
  ].map(part)
  if (ring) ring.style.translate = px ? aside + 'px 0' : ''
  if (orbit) orbit.style.translate = px ? `calc(-50% + ${aside}px) -50%` : ''
  if (band) {
    const full = width()
    const caps = band.offsetHeight * TYPE * CAPS
    band.style.translate = full - px + 'px 0'
    band.style.setProperty('--wide', ((full * FILL) / caps).toFixed(4))
  }
  if (grip) grip.style.right = px + 'px'
  ways.forEach((f) => f())
}
/** Lets go of it: it glides the rest of its way, to one end or the other. */
function settle(next: boolean) {
  cancelAnimationFrame(frame)
  if (!host) return
  open = next
  say(open || bare ? 1 : 0)
  ends.forEach((f) => f())
  const from = bare
  const to = tailRoom()
  const start = performance.now()
  // let go of close to its end, it has not far to go
  const slide = SLIDE * Math.min(1, 0.3 + Math.abs(to - from) / (width() || 1))
  const step = (t: number) => {
    const at = motionOn() ? Math.max(0, t - start) : Infinity
    put(from + (to - from) * slideCurve(Math.min(1, at / slide)))
    if (at < slide + (open ? HOLD : 0)) frame = requestAnimationFrame(step)
    else say(open ? 2 : 0)
  }
  step(start)
}
/** Whoever closes the ring closes this with it. */
export const tailShut = () => stage && settle(false)

const useStage = () =>
  useSyncExternalStore(
    (f) => {
      stages.add(f)
      return () => stages.delete(f)
    },
    () => stage,
  )

/** Follows the hand from the bar, or from anywhere on the strip. */
function grab(e: Press) {
  if (e.button !== 0) return
  // the list's own scroll bar
  const on = e.target as HTMLElement
  if (
    on.scrollHeight > on.clientHeight &&
    e.nativeEvent.offsetX > on.clientWidth
  )
    return
  const from = e.clientX
  const top = e.clientY
  const base = bare
  const full = width()
  const was = open
  let last = { x: from, t: e.timeStamp }
  let speed = 0
  let moved = false
  const move = (ev: PointerEvent) => {
    const d = from - ev.clientX
    if (!moved) {
      // a row of the queue has been taken, and not the strip
      if (rowHeld()) return end(ev)
      // over the list a hand that wants to press a row may slip a little
      if (Math.abs(d) < (was ? 12 : 6)) return
      if (was && Math.abs(d) < Math.abs(ev.clientY - top)) return
      moved = true
      cancelAnimationFrame(frame)
      say(1)
      document.documentElement.style.cursor = 'ew-resize'
    }
    const dt = ev.timeStamp - last.t
    if (dt > 0) speed = speed * 0.6 + ((last.x - ev.clientX) / dt) * 0.4
    last = { x: ev.clientX, t: ev.timeStamp }
    put(Math.min(full, Math.max(0, base + d)))
  }
  const still = (ev: Event) => ev.preventDefault()
  const end = (ev: PointerEvent) => {
    window.removeEventListener('dragstart', still)
    window.removeEventListener('pointermove', move)
    window.removeEventListener('pointerup', end)
    window.removeEventListener('pointercancel', end)
    if (!moved) return
    document.documentElement.style.cursor = ''
    // the click that ends a pull is not a press
    const eat = (c: Event) => {
      c.stopPropagation()
      c.preventDefault()
    }
    window.addEventListener('click', eat, { capture: true, once: true })
    setTimeout(() => window.removeEventListener('click', eat, true), 0)
    if (ev.type === 'pointercancel') return settle(was)
    const enough = Math.min(120, full * 0.25)
    const flick = ev.timeStamp - last.t < 80 && Math.abs(speed) > 0.5
    settle(flick ? speed > 0 : was ? bare > full - enough : bare > enough)
  }
  window.addEventListener('dragstart', still)
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', end)
  window.addEventListener('pointercancel', end)
}

const NAME = [...'MARATONE']

/** The strip beside the ring. `children` is the list; it is there only while it can
    be seen. */
export function Tail({
  label,
  count,
  action,
  modes,
  children,
}: {
  label: string
  /** which one is on, of how many */
  count: string
  /** beside the label */
  action?: ReactNode
  /** in what order they are played */
  modes?: ReactNode
  children: ReactNode
}) {
  const at = useStage()
  const sheet = useRef<HTMLElement>(null)
  useLayoutEffect(() => {
    host = sheet.current!.closest<HTMLElement>('.plate')
    put(0)
    const size = new ResizeObserver(() => {
      if (stage !== 2) return
      cancelAnimationFrame(frame)
      put(tailRoom())
      ends.forEach((f) => f())
    })
    size.observe(sheet.current!)
    return () => {
      size.disconnect()
      cancelAnimationFrame(frame)
      open = false
      put(0)
      say(0)
      host = null
    }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const on = e.target as HTMLElement | null
      if (
        !(e.code === 'KeyQ' || (e.code === 'Escape' && open)) ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        e.defaultPrevented ||
        on?.closest('input, textarea, select, [contenteditable]') ||
        document.querySelector('dialog[open], .picker')
      )
        return
      e.preventDefault()
      settle(!open)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  // what has just been put into the page takes its place
  useLayoutEffect(() => put(bare), [at])
  /** it has been out since it was last shut: then the list stays, unseen, as the
      hand that pushes it back may still lie on one of its rows */
  const been = useRef(false)
  been.current = at === 2 || (at === 1 && been.current)
  return (
    <>
      <aside
        className="tail"
        ref={sheet}
        data-stage={at}
        onPointerDown={at === 2 ? grab : undefined}
      >
        {at > 0 && (
          <div className="tail-band" aria-hidden="true">
            <i className="tail-plus" />
            <b style={{ '--type': TYPE } as CSSProperties}>
              {NAME.map((letter, i) => (
                <i
                  key={i}
                  data-t={letter}
                  style={{ '--i': i } as CSSProperties}
                />
              ))}
            </b>
            <i className="tail-plus" />
            <Logo />
          </div>
        )}
        {been.current && (
          <section className="tail-sheet" aria-label={tr('播放序列')}>
            <header>
              <b aria-hidden="true" data-t={count} />
              <span>{label}</span>
              {action}
              <button
                className="tail-shut"
                aria-label={tr('收起播放序列')}
                title={tr('向右拖动或按 Q 收起播放序列')}
                data-back={at === 2 ? '' : undefined}
                onClick={() => settle(false)}
              >
                <Sprite name="chev" />
              </button>
            </header>
            {modes}
            {children}
          </section>
        )}
      </aside>
      <button
        className="tail-grip"
        aria-label={tr('播放序列')}
        aria-expanded={at === 2}
        title={tr('向左拖动或按 Q 打开播放序列')}
        onPointerDown={grab}
        onClick={() => settle(!open)}
      >
        <Sprite name="chev" />
      </button>
    </>
  )
}
