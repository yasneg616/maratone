import { useEffect } from 'react'
import { motionOn } from './frame'
import { IN, OUT, spring } from './moves'

/* The ground under the row that the pointer is on. There is one for a whole list, and it
   goes along: its front edge is there at once, its back edge comes after. It enters and
   leaves on the side where the pointer does. It is painted as the background of the list,
   so it lies under the rows and scrolls with them. Fingers never see it. */

const ROWS =
  '.list > button, .web-row > button, .rail:not(.act-copy) > button, .cloud > nav > div:not(.railhead) > button, .library > .songrow'
const HOSTS = '.list, .rail, .library, .cloud > nav > div'

type Box = [x: number, y: number, w: number, h: number]
const px = (n: number) => n.toFixed(2) + 'px'
const look = ([x, y, w, h]: Box) => ({
  backgroundPosition: `${px(x)} ${px(y)}`,
  backgroundSize: `${px(Math.max(0, w))} ${px(Math.max(0, h))}`,
})
const back = spring(0.2)

let host: HTMLElement | undefined
let row: HTMLElement | undefined
let run: Animation | undefined
let flash = 0

/** Where the row lies on the ground of its list. */
function place(el: HTMLElement, on: HTMLElement): Box {
  const a = el.getBoundingClientRect()
  const b = on.getBoundingClientRect()
  const z = (on as Element & { currentCSSZoom?: number }).currentCSSZoom ?? 1
  return [
    (a.x - b.x) / z - on.clientLeft + on.scrollLeft,
    (a.y - b.y) / z - on.clientTop + on.scrollTop,
    a.width / z,
    a.height / z,
  ]
}
function current(on: HTMLElement): Box {
  const { backgroundPosition, backgroundSize } = getComputedStyle(on)
  const [x, y, w, h] = (backgroundPosition + ' ' + backgroundSize)
    .split(' ')
    .map((n) => parseFloat(n) || 0)
  return [x, y, w, h]
}
function go(steps: [look: Box, ms: number, easing: string][], end: Box) {
  const on = host!
  let at = 0
  const all = steps.reduce((sum, [, ms]) => sum + ms, 0)
  const frames = steps.map(([box, ms, easing]) => {
    const frame = { ...look(box), easing, offset: at / all }
    at += ms
    return frame
  })
  run?.cancel()
  Object.assign(on.style, look(end))
  run = on.animate([...frames, { ...look(end), offset: 1 }], all)
  return run
}
/** A line at the edge that the pointer is nearer to. */
function edge(box: Box, el: HTMLElement, y: number): Box {
  const r = el.getBoundingClientRect()
  const low = y > r.y + r.height / 2
  return [box[0], low ? box[1] + box[3] : box[1], box[2], 0]
}
function drop(on = host) {
  if (!on) return
  delete on.dataset.slab
  on.style.backgroundPosition = on.style.backgroundSize = ''
  if (on !== host) return
  run?.cancel()
  host = row = run = undefined
}
function leave(y: number) {
  if (!host || !row) return drop()
  if (!host.isConnected || !row.isConnected) return drop()
  const on = host
  const from = current(on)
  const to = edge(from, row, y)
  row = undefined
  const last = go([[from, 120, IN]], to)
  last.onfinish = () => last === run && drop(on)
}
function enter(next: HTMLElement, y: number) {
  const on = next.closest<HTMLElement>(HOSTS)
  if (!on) return
  if (host && host !== on) drop()
  const to = place(next, on)
  const from = host && on.dataset.slab !== undefined ? current(on) : undefined
  host = on
  row = next
  on.dataset.slab = ''
  if (!from || !from[3] || !from[2])
    return go([[edge(to, next, y), 150, OUT]], to)
  // the front edge first
  const mid = [0, 1].flatMap((k) => {
    const [a, b] = [from[k], to[k]]
    const [c, d] = [a + from[k + 2], b + to[k + 2]]
    const start = b < a ? b : a + (b - a) * 0.25
    const end = d > c ? d : c + (d - c) * 0.25
    return [[start, end - start]]
  })
  go(
    [
      [from, 80, OUT],
      [[mid[0][0], mid[1][0], mid[0][1], mid[1][1]], 150, OUT],
    ],
    to,
  )
}

export function Slab() {
  useEffect(() => {
    const at = (e: PointerEvent) =>
      e.target instanceof Element && e.pointerType === 'mouse' && motionOn()
        ? e.target.closest<HTMLElement>(ROWS)
        : null
    const over = (e: PointerEvent) => {
      // the key at the end of a row belongs to it
      if ((e.target as Element).closest?.('.row-keys') && row) return
      const next = at(e)
      if (next && next === row && host?.isConnected) return
      if (next && !next.matches(':disabled')) enter(next, e.clientY)
      else if (row) leave(e.clientY)
    }
    const out = (e: PointerEvent) => {
      // out of the window
      if (!e.relatedTarget && row) leave(e.clientY)
    }
    const down = (e: PointerEvent) => {
      if (e.button || !row || at(e) !== row || !host) return
      const on = host
      const [x, y, w, h] = place(row, on)
      go([[current(on), 50, OUT]], [x + 4, y + 4, w - 8, h - 8])
      on.dataset.slab = 'hit'
      clearTimeout(flash)
      flash = window.setTimeout(() => {
        if (on.dataset.slab === 'hit') on.dataset.slab = ''
      }, 80)
    }
    const up = () => {
      if (row?.isConnected && host)
        go([[current(host), 210, back]], place(row, host))
    }
    const all = { over, out, down, up }
    const names = Object.keys(all) as (keyof typeof all)[]
    for (const name of names)
      document.addEventListener(`pointer${name}`, all[name], { passive: true })
    return () => {
      for (const name of names)
        document.removeEventListener(`pointer${name}`, all[name])
      drop()
    }
  }, [])
  return null
}
