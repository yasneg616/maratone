import {
  useImperativeHandle,
  useRef,
  type CSSProperties,
  type PointerEvent as Press,
  type ReactNode,
  type Ref,
} from 'react'
import { X } from 'lucide-react'
import { Key, motionOn, Tall, tallWidth } from './frame'
import { tr } from './language'
import { Logo } from './marks'
import { SLIDE } from './moves'
import './drawer.css'

/* Every menu that lies over the page is a drawer, pulled out of the window's right
   edge like the strip beside the ring (tail.tsx): over the whole height, its spine
   first, in the accent's colour, with what it is upon it in our own letters. The
   spine can be taken and pushed back in. How it moves: pull.ts. */

/** The spine: the word stands on it as it is cut, never drawn wider or narrower.
    `push`: what takes it, where that is not the drawer. */
export function Spine({
  word,
  push,
}: {
  word: string
  push?: (e: Press<HTMLElement>) => void
}) {
  return (
    <>
      <div className="drawer-spine" aria-hidden="true" onPointerDown={push}>
        <i />
        <Logo />
      </div>
      <div className="drawer-name" aria-hidden="true">
        <b
          data-t={word}
          style={{ '--em': tallWidth(word).all } as CSSProperties}
        />
      </div>
    </>
  )
}

/** The head of a part, with its number. */
export const Head = ({ text }: { text: string }) => (
  <h3>
    <span>
      <Tall text={text} />
    </span>
  </h3>
)

/** `close`: what closes it, if that is not the dialog itself. */
export function Drawer({
  ref,
  word,
  title,
  className = '',
  shut = tr('关闭'),
  close: leave,
  onClose,
  onCancel,
  children,
}: {
  ref: Ref<HTMLDialogElement>
  word: string
  title: string
  className?: string
  /** the name of the key that closes it */
  shut?: string
  close?: () => void
  onClose?: () => void
  onCancel?: () => void
  children: ReactNode
}) {
  const own = useRef<HTMLDialogElement>(null)
  useImperativeHandle(ref, () => own.current!)
  const close = leave ?? (() => own.current!.close())
  /** Taken by its spine and pushed back to where it came from. */
  function push(e: Press<HTMLElement>) {
    const on = (e.target as HTMLElement).closest('.drawer-spine, .setup > nav')
    // chapters in one line are pushed along by the same movement
    if (e.button || !on || on.scrollWidth > on.clientWidth) return
    const d = own.current!
    const from = e.clientX
    const z = (d as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1
    let last = { x: from, t: e.timeStamp }
    let speed = 0
    let by = 0
    let moved = false
    const move = (ev: PointerEvent) => {
      moved ||= Math.abs(ev.clientX - from) > 6
      if (!moved) return
      const dt = ev.timeStamp - last.t
      if (dt > 0) speed = speed * 0.6 + ((ev.clientX - last.x) / dt) * 0.4
      last = { x: ev.clientX, t: ev.timeStamp }
      by = Math.max(0, ev.clientX - from)
      d.style.translate = by ? by / z + 'px 0' : ''
    }
    const end = (ev: PointerEvent) => {
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      if (!moved) return
      // the click that ends a push does not turn to a chapter
      const eat = (c: Event) => {
        c.stopPropagation()
        c.preventDefault()
      }
      window.addEventListener('click', eat, { capture: true, once: true })
      setTimeout(() => window.removeEventListener('click', eat, true))
      if (!d.open) return
      const flick = ev.timeStamp - last.t < 80 && speed > 0.5
      if (
        ev.type === 'pointerup' &&
        (flick || by > Math.min(160, d.offsetWidth * 0.25))
      )
        return close()
      const back = d.style.translate
      d.style.translate = ''
      if (back && motionOn())
        d.animate(
          { translate: [back, '0 0'] },
          { duration: 200, easing: SLIDE },
        )
    }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }
  return (
    <dialog
      ref={own}
      className={('drawer ' + className).trim()}
      aria-label={title}
      // the system says so a moment after it has closed: opened again meanwhile, by a
      // key pressed at once, it is no longer closed, and what was put in stays
      onClose={(e) => e.currentTarget.open || onClose?.()}
      onCancel={onCancel}
      // beside the drawer: on its backdrop
      onPointerDown={(e) => e.target === e.currentTarget && close()}
    >
      <div className="drawer-in" onPointerDown={push}>
        <Spine word={word} />
        <header>
          <h2>
            <Tall text={title} />
          </h2>
          <button
            type="button"
            className="drawer-shut"
            aria-label={shut}
            onClick={() => close()}
          >
            <Key>ESC</Key>
            <X />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
