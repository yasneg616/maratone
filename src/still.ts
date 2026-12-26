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
/** Nobody was told yet why nothing moves, and nobody has switched it off here. */
export const untold = () =>
  lessMotion() && setting('fx') && !localStorage.getItem(TOLD)
/** Whoever was asked is not asked again. */
export function told(move: boolean) {
  localStorage.setItem(TOLD, '1')
  if (move) put('fx-anyway', true)
}
