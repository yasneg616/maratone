/* A finger that stays on something for a while asks for what the right key of a mouse
   asks for. Android says so as well (contextmenu), but a little later: once is enough. */
import type { MouseEvent, PointerEvent } from 'react'

const LONG = 420
let timer = 0
/** the finger that is still down has been answered already */
let answered = false

export const held = (ask: () => void) => ({
  onPointerDown(e: PointerEvent) {
    clearTimeout(timer)
    answered = false
    if (e.pointerType === 'mouse') return
    timer = window.setTimeout(() => {
      answered = true
      ask()
    }, LONG)
  },
  onPointerUp: () => clearTimeout(timer),
  onPointerCancel: () => clearTimeout(timer),
  onPointerMove(e: PointerEvent) {
    if (Math.hypot(e.movementX, e.movementY) > 5) clearTimeout(timer)
  },
  onContextMenu(e: MouseEvent) {
    e.preventDefault()
    if ((e.nativeEvent as globalThis.PointerEvent).pointerType !== 'touch')
      ask()
  },
  /** letting go is not a press on what lies under the finger */
  onClickCapture(e: MouseEvent) {
    if (!answered) return
    answered = false
    e.preventDefault()
    e.stopPropagation()
  },
})
