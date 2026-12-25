/* Space is the play key, and the line at the foot of the console says so. A button
   that was pressed with the pointer keeps the focus, though, and Space would press
   it once more: "next" again and again. So Space belongs to a button only while it
   was reached with Tab, by somebody who has no other way to press it. */

let tabbed = false
window.addEventListener('pointerdown', () => (tabbed = false), true)
window.addEventListener(
  'keydown',
  (e) => {
    if (e.code === 'Tab') tabbed = true
  },
  true,
)

const TYPED =
  'textarea, [contenteditable], input:not([type="range"], [type="checkbox"], [type="radio"], [type="file"])'

/** Whether letters are written there. The line of the song and the volume keep the
    focus after a press, but nobody writes on them. */
export const typing = (target: EventTarget | null) =>
  target instanceof Element && !!target.closest(TYPED + ', select')

/** Whether Space means something to what has the focus, and is not ours. */
export function spaceTaken({ target }: KeyboardEvent) {
  if (!(target instanceof Element)) return false
  return (
    !!target.closest(TYPED) ||
    (tabbed && !!target.closest('button, input, select, summary, a'))
  )
}
