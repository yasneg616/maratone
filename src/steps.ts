import { useEffect } from 'react'

/* The last things that were done here. A page that stands still leaves no fault behind
   to go by, only this: it is kept as it goes along, and the page after it reads it for
   a report (report.tsx). What was opened and how large it is, never what is heard. */

const KEY = 'steps'
const MOST = 14
/** so many stops are written down one by one */
const STOPS = 9
/** a stop as long as this one can be felt, in ms */
const FELT = 700
/** whoever starts the player again may only write about it later, in ms */
const LATER = 2 * 24 * 3600000
type Kept = {
  steps: string[]
  alive?: string
  /** what led up to the last end that was no usual one, and when that was found */
  before?: string[]
  found?: number
}

const clock = () => new Date().toTimeString().slice(0, 8)
const over = ['closed', 'in the background']
let mine: Kept = { steps: [] }

function keep() {
  try {
    localStorage.setItem(KEY, JSON.stringify(mine))
  } catch {
    // no room for it
  }
}
const still = /^stood still (.+) s$/
export function step(what: string) {
  const { steps } = mine
  const last = steps.at(-1)?.slice(9)
  // two stops may be equally long
  if (last === what && !still.test(what)) return
  // On a slow computer one stop follows the other. They share a line, or nothing else
  // would be left; how long each was can tell what it was.
  const [before, now] = [last, what].map((s) => s?.match(still)?.[1])
  const all =
    before && now
      ? [
          ...steps.slice(0, -1),
          `${steps.at(-1)!.slice(0, 9)}stood still ${[...before.split(' '), now].slice(-STOPS).join(' ')} s`,
        ]
      : [...steps, clock() + ' ' + what]
  mine.steps = all.slice(-MOST)
  // how large it is, is always wanted
  const size = all.filter((s) => s.slice(9).startsWith('window ')).at(-1)
  if (size && !mine.steps.some((s) => s.slice(9).startsWith('window ')))
    mine.steps = [size, ...mine.steps.slice(1)]
  keep()
}
export const useStep = (what: string) => useEffect(() => step(what), [what])

/** What led up to the end of the page before this one, if that was no usual end, and
    the steps since. */
export const steps = () => [...(mine.before || []), '- steps', ...mine.steps]

/** `gone`: the page before this one has been ended from outside. */
export function noteSteps(gone: boolean) {
  try {
    const last = JSON.parse(localStorage.getItem(KEY)!) as Kept
    const { steps, alive } = last
    if (gone || !over.includes(steps.at(-1)!.slice(9)))
      mine = {
        steps: [],
        found: Date.now(),
        before: [
          '- before the restart of ' + new Date().toISOString().slice(0, 10),
          ...steps.slice(-MOST),
          ...(alive ? [alive + ' still going'] : []),
        ],
      }
    else if (Date.now() - last.found! < LATER)
      mine = { steps: [], found: last.found, before: last.before }
  } catch {
    // the first time
  }
  const size = () => step(`window ${innerWidth}x${innerHeight}`)
  size()
  let timer = 0
  window.addEventListener('resize', () => {
    clearTimeout(timer)
    timer = window.setTimeout(size, 400)
  })
  document.addEventListener('visibilitychange', () =>
    step(document.hidden ? over[1] : 'in front'),
  )
  window.addEventListener('pagehide', () => step(over[0]))
  for (const name of ['online', 'offline'])
    window.addEventListener(name, () => step(name))
  new PerformanceObserver((all) => {
    for (const { duration } of all.getEntries())
      if (duration > FELT) step(`stood still ${(duration / 1000).toFixed(1)} s`)
  }).observe({ type: 'longtask' })
  // only there is a page ended from outside
  if (window.media.os === 'android')
    setInterval(() => {
      if (document.hidden) return
      mine.alive = clock()
      keep()
    }, 3000)
}
