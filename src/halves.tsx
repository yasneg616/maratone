import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { motionOn, TALL } from './frame'
import { BOTH, IN, Moves, OUT, spring } from './moves'
import './halves.css'

/* Paused, the cover is the sign for it: a line leaves the block on the seam and cuts
   the picture down its middle, and the two halves step aside, in their own colours, on
   the console's paper. Playing shuts them. */

type State = 'whole' | 'apart' | 'joining'

/** How the two halves stand apart, in the numbers of halves.css. */
export function apartness(el: Element) {
  const css = getComputedStyle(el)
  const n = (name: string) => parseFloat(css.getPropertyValue('--' + name))
  return {
    gap: n('gap'),
    over: n('top') + n('over'),
    under: n('under'),
    side: n('side'),
  }
}

/** A song that was not heard yet is not paused either: its cover stays whole. Key it
    with the song. */
export function Halves({ playing }: { playing: boolean }) {
  const heard = useRef(false)
  const [state, set] = useState<State>('whole')
  useEffect(() => {
    if (playing) {
      heard.current = true
      set((s) => (s === 'whole' || !motionOn() ? 'whole' : 'joining'))
      return
    }
    if (!heard.current) return
    // a player that only takes a breath between two songs is not paused
    const id = setTimeout(() => set('apart'), 70)
    return () => clearTimeout(id)
  }, [playing])
  return state === 'whole' ? null : (
    <Cut state={state} done={() => set('whole')} />
  )
}

function Cut({ state, done }: { state: State; done: () => void }) {
  const root = useRef<HTMLDivElement>(null)
  // the picture as it stands: the camera on it has stopped where it was
  useLayoutEffect(() => {
    const img = root
      .current!.closest('.plate')!
      .querySelector<HTMLImageElement>('.art img')
    if (!img?.complete || !img.naturalWidth) return done()
    const { naturalWidth: w, naturalHeight: h } = img
    const k = Math.min(1, 1400 / Math.max(w, h))
    for (const c of root.current!.querySelectorAll('canvas')) {
      c.width = Math.round(w * k)
      c.height = Math.round(h * k)
      const x = c.getContext('2d')!
      x.imageSmoothingQuality = 'high'
      x.drawImage(img, 0, 0, c.width, c.height)
      c.style.transform = getComputedStyle(img).transform
    }
  }, [])
  useLayoutEffect(() => {
    if (!motionOn()) return
    const el = root.current!
    const m = new Moves()
    const all = [...el.querySelectorAll<HTMLElement>('.half')]
    const [across, down] = el.querySelectorAll<HTMLElement>('.halves-line')
    const css = getComputedStyle(el)
    const v = (name: string) => css.getPropertyValue(name)
    // below the cover there is only the way up
    const tall = matchMedia(TALL).matches
    const { gap, over, under, side } = apartness(el)
    const away = all.map((_, k) => ({
      transform: `translateX(${k ? gap : -gap}px)`,
      clipPath: k
        ? `inset(${over}px ${side}px ${under}px 0px)`
        : `inset(${over}px 0px ${under}px ${side}px)`,
    }))
    const whole = { transform: 'translateX(0px)', clipPath: 'inset(0px)' }
    const hidden = { visibility: 'hidden' }
    const line = (on: number, shape: string) => ({
      opacity: on,
      transform: shape,
    })
    const paper = { background: v('--paper') }
    const none = { background: 'transparent' }
    if (state === 'apart') {
      m.key(across, [
        [0, line(tall ? 0 : 1, 'scaleX(0)'), OUT],
        [100, line(tall ? 0 : 1, 'none')],
        [190, line(tall ? 0 : 1, 'none'), 'steps(1)'],
        [191, line(0, 'none')],
      ])
      m.key(down, [
        [tall ? 20 : 80, line(1, 'scaleY(0)'), OUT],
        [190, line(1, 'none'), 'steps(1)'],
        [191, line(0, 'none')],
      ])
      m.key(el, [
        [0, none],
        [189, none, 'steps(1)'],
        [190, paper],
      ])
      all.forEach((half, k) => {
        m.to(half, hidden, { visibility: 'visible' }, 188, 2, 'steps(1)')
        m.to(half, whole, away[k], 190, 360, spring(0.16))
      })
      // from here on the style sheet keeps it, in whatever window
      m.play(() => m.stop())
    } else {
      all.forEach((half, k) => {
        m.to(half, away[k], whole, 30, 170, IN)
        m.to(half, { visibility: 'visible' }, hidden, 200, 2, 'steps(1)', {
          fill: 'forwards',
        })
      })
      m.key(el, [
        [0, paper],
        [199, paper, 'steps(1)'],
        [200, none],
      ])
      // they meet, the picture gives a little, and the seam runs back into the block
      m.key(
        el.closest('.plate')!.querySelector('.art'),
        [
          // never below its size: the black under it would show at the edges
          [200, { scale: '1.04' }, OUT],
          [520, { scale: '1' }],
        ],
        { fill: 'none' },
      )
      m.key(down, [
        [190, line(0, 'none'), 'steps(1)'],
        [200, line(1, 'none'), BOTH],
        [350, line(1, 'scaleY(0)')],
      ])
      m.key(across, [
        [190, line(0, 'none'), 'steps(1)'],
        [200, line(tall ? 0 : 1, 'none')],
        [310, line(tall ? 0 : 1, 'none'), BOTH],
        [450, line(tall ? 0 : 1, 'scaleX(0)')],
      ])
      m.play(done)
    }
    return () => m.stop()
  }, [state])
  return (
    <div ref={root} className={'halves halves-' + state} aria-hidden="true">
      <div className="half">
        <canvas />
      </div>
      <div className="half">
        <canvas />
      </div>
      <i className="halves-line" />
      <i className="halves-line" />
    </div>
  )
}

/** The sign and the word on the play key: the bars fold into the triangle, the word
    turns over. */
export function PlaySign({ playing }: { playing: boolean }) {
  return (
    <>
      <span className={'play-sign' + (playing ? ' on' : '')} aria-hidden="true">
        <i />
        <i />
      </span>
      <span
        className={'play-label' + (playing ? ' on' : '')}
        aria-hidden="true"
      >
        <b data-t="PLAY" />
        <b data-t="PAUSE" />
      </span>
    </>
  )
}
