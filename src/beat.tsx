import { useEffect } from 'react'
import { away, cover, find, isSliding, lay, sizeOf } from './acts'
import { F, OUT } from './moves'
import { feel, rest } from './pulse'
import { choice, setting } from './store'

/* While a song plays, its drums shake the page: the block jumps, the pins around the cover
   spring out, the bars of the code go one on, and now and then a few bands of the cover
   are out of place for three pictures. Where nothing can be heard, nothing moves. */

const WHO = 'page'
const force: Record<string, number> = { s: 0.45, m: 1, l: 1.6 }
const PINS = { tl: [-1, -1], tr: [1, -1], bl: [-1, 1], br: [1, 1] }
/** how far the bands are off, picture by picture */
const OFF = [1, -0.4, 0.15]

type Jump = [el: HTMLElement | null, look: string, back: number]
/** Each jumps, and goes back to how it lies there. What a longer movement holds stays
    put. All are looked at before the first one moves: the page is worked out anew for
    every look that comes after a change. */
function jump(all: Jump[], mine: Set<Animation>) {
  const free = all.filter(
    ([el]) => el && !el.getAnimations().some((a) => !mine.has(a)),
  )
  for (const [el, look, back] of free) {
    const a = el!.animate(
      [
        { transform: 'none', easing: OUT },
        {
          transform: look,
          offset: 50 / back,
          easing: 'cubic-bezier(.2,.6,.3,1)',
        },
        { transform: 'none' },
      ],
      back,
    )
    mine.add(a)
    a.onfinish = a.oncancel = () => mine.delete(a)
  }
}

export function Beat({ playing }: { playing: boolean }) {
  useEffect(() => {
    if (!playing) return
    const mine = new Set<Animation>()
    let frame = 0
    let hits = 0
    let torn = 0
    let bands: { y: number; h: number; way: number }[] = []
    let shown = -1

    const canvas = () => find<HTMLCanvasElement>('.plate > .slices')
    function mend() {
      if (shown < 0) return
      shown = -1
      if (!isSliding()) canvas()?.classList.remove('on')
    }
    /** Three pictures of 24 a second, then the cover is whole again. */
    function tear(now: number, size: number) {
      const n = Math.floor((now - torn) / F)
      if (!bands.length || n === shown) return
      const c = canvas()
      const plate = c?.parentElement
      const img = plate && cover(plate)
      if (!c || !img?.complete || !img.naturalWidth || n > 2 || isSliding()) {
        bands = []
        return mend()
      }
      const d = Math.min(2, devicePixelRatio || 1)
      const w = Math.round(plate!.clientWidth * d)
      const h = Math.round(plate!.clientHeight * d)
      if (shown < 0) {
        c.width = w
        c.height = h
        c.style.width = w / d + 'px'
        c.classList.add('on')
      }
      shown = n
      const x = c.getContext('2d')!
      x.clearRect(0, 0, w, h)
      const scale = sizeOf(img)
      for (const { y, h: high, way } of bands) {
        x.save()
        x.beginPath()
        x.rect(0, Math.round(y * h), w, Math.round(high * h))
        x.clip()
        x.translate(Math.round(way * OFF[n] * 26 * size * d), 0)
        lay(x, img, w, h, scale)
        x.restore()
      }
    }
    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (away() || !setting('beat')) {
        rest(WHO)
        bands = []
        return mend()
      }
      const beat = feel(now, WHO)
      const size = force[choice('beat-size')] ?? 1
      tear(now, size)
      if (!beat || (!beat.low && !beat.high)) return
      const hit = (0.06 + 0.1 * beat.low) * size
      const all: Jump[] = []
      if (beat.low) {
        hits++
        all.push(
          [find('.seam'), `scale(${1 + hit})`, 330],
          [find('.seam-mark'), `scale(${1 - hit * 0.7})`, 330],
        )
        const out = (4 + 6 * beat.low) * size
        for (const [name, [a, b]] of Object.entries(PINS))
          all.push([
            find('.plate-pin.' + name),
            `translate(${a * out}px,${b * out}px)`,
            400,
          ])
        const bars = find('.tally .barcode g')
        if (bars) {
          const { width } = bars.dataset
          bars.style.transform = `translateX(${-((hits * 4) % Number(width))}px)`
        }
      }
      all.push([
        find('.seek-head'),
        `scaleY(${1 + 0.6 * size * Math.max(beat.low, beat.high)})`,
        300,
      ])
      jump(all, mine)
      const strong = beat.low > 0.45 || beat.high > 0.45
      if (!strong || now - torn < 380 || !setting('cover')) return
      torn = now
      bands = Array.from({ length: Math.random() < 0.4 ? 2 : 1 }, () => ({
        y: 0.12 + Math.random() * 0.74,
        h: 0.04 + Math.random() * 0.08,
        way: Math.random() < 0.5 ? -1 : 1,
      }))
      shown = -1
    }
    frame = requestAnimationFrame(tick)
    return () => {
      cancelAnimationFrame(frame)
      for (const a of mine) a.cancel()
      mend()
      rest(WHO)
    }
  }, [playing])
  return null
}
