import { onSetting, put, setting } from './store'

/* The system can ask for less movement: on Windows that is the switch 动画效果, which
   many have off to make the computer faster and have forgotten about. Then everything
   here stands still as well. So the player says so once, and it can be told to move all
   the same (`fx-anyway`). The style sheets go by `data-still` on <html>. */

const QUERY = '(prefers-reduced-motion: reduce)'
const asks = matchMedia(QUERY)
/** Only for hearing of a change. The other one is read for every picture of the ring, and
    Chromium says nothing of a change to a list that has been read since. */
const tells = matchMedia(QUERY)
/** the system wants it, whatever was chosen here */
export const systemStill = () => asks.matches
export const lessMotion = () => systemStill() && !setting('fx-anyway')

export function followStill() {
  const look = () =>
    document.documentElement.toggleAttribute('data-still', lessMotion())
  look()
  tells.addEventListener('change', look)
  onSetting(look)
}

const TOLD = 'still-told'
/** Somebody switches one of these on, and the system has it all standing still: then
    that is what they want, or the switch would do nothing. */
export function moveFor(name: string) {
  if (['fx', 'beat', 'cover'].includes(name) && lessMotion())
    put('fx-anyway', true)
}
/** For a report: whether anything moves, and who decided that. */
export const motionFacts = () =>
  [
    'motion',
    ...(['fx', 'beat', 'cover'] as const).map(
      (name) => name + (setting(name) ? ' on' : ' off'),
    ),
    'system ' +
      (systemStill()
        ? setting('fx-anyway')
          ? 'off, not followed'
          : 'off'
        : 'on'),
  ].join(' / ')

/** Nobody was told yet why nothing moves, and nobody has switched it off here. */
export const untold = () =>
  lessMotion() &&
  // the ring has a switch of its own: whoever has the other one off still waits for it
  (setting('fx') || setting('beat')) &&
  !localStorage.getItem(TOLD)
/** Whoever was asked is not asked again. */
export function told(move: boolean) {
  localStorage.setItem(TOLD, '1')
  if (move) put('fx-anyway', true)
}
