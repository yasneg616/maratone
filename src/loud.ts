import { useRef, type WheelEvent } from 'react'

/* The volume by the wheel and by ↑ and ↓. */

/** Which way ↑ or ↓ turns the volume; 0 when they mean something to what is open or
    has the focus. */
export function louder(e: KeyboardEvent): 1 | 0 | -1 {
  const way = e.code === 'ArrowUp' ? 1 : e.code === 'ArrowDown' ? -1 : 0
  if (!way || e.defaultPrevented) return 0
  if (e.ctrlKey || e.altKey || e.metaKey || e.shiftKey) return 0
  if (document.querySelector('dialog[open]:not(.arc)')) return 0
  // the library is scrolled with them, unless something lies over it
  const over =
    document.querySelector('dialog.arc[open]') ||
    document.documentElement.classList.contains('ring-view')
  if (!over && document.querySelector('.cloud:not(.act-copy)')) return 0
  const { target } = e
  if (!(target instanceof Element)) return way
  // a press on the line of the song leaves the focus there
  if (target.closest('.seek, .volume')) return way
  return target.closest(
    'input, select, textarea, [contenteditable], [role=radiogroup], .list, .lyrics',
  )
    ? 0
    : way
}

/** A notch of the wheel turns it by `notch`, a touchpad by as much as it is pushed. */
export function useWheel(turn: (by: number) => void, notch = 0.05) {
  const rest = useRef(0)
  return (e: WheelEvent) => {
    if (e.ctrlKey || !e.deltaY) return
    const by = ((e.deltaMode ? e.deltaY * 33 : e.deltaY) / -100) * notch
    // what is left of the other way is forgotten
    rest.current = (rest.current * by > 0 ? rest.current : 0) + by
    const step = notch > 0.05 ? notch : 0.01
    const n = Math.trunc(rest.current / step + Math.sign(by) * 1e-6)
    if (!n) return
    rest.current -= n * step
    turn(n * step)
  }
}
/** Never past its ends, and in whole per cent. */
export const turned = (from: number, by: number) =>
  Math.min(1, Math.max(0, Math.round((from + by) * 100) / 100))
