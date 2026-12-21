import { tr } from './language'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent,
} from 'react'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { clock, motionOn } from './frame'
import { Disc, type Hand } from './rings'
import type { Platter } from './scratch'

/** What the ring can do with the track that is on. */
export type Transport = {
  can: { prev: boolean; toggle: boolean; next: boolean }
  prev: () => void
  toggle: () => void
  next: () => void
  /** absent while the track has no known length */
  seek?: (ratio: number) => void
  /** what the hand on the ring does to the sound, where that is ours */
  platter?: Platter
}

/** how far the cover must be pulled, as a part of its width */
const PULL = 0.24
const OUT = 190
const IN = 380

/**
 * The cover in the ring is the player's one big control: a press plays or
 * pauses, a slide to the left brings the next track, one to the right the
 * previous. The round window stays where it is and the picture slides in it,
 * under the pointer; let go too early and it glides back. ← and → do the same.
 */
export function Dial({
  seed,
  playing,
  can,
  prev,
  toggle,
  next,
}: Transport & { seed: number; playing: boolean }) {
  const box = useRef<HTMLButtonElement>(null)
  /** 1 while the picture leaves to the right (previous), -1 to the left (next) */
  const gone = useRef(0)
  const was = useRef(seed)
  const timer = useRef(0)
  const ended = useRef(0)
  /** a slide ends in a click on the button; that one is not a press */
  const slid = useRef(false)

  function place(x: number, ms = 0, ease = 'cubic-bezier(.2,.8,.2,1)') {
    const disc = box.current?.querySelector<HTMLElement>('.orbit-disc')
    if (!disc) return
    disc.style.transition = ms && motionOn() ? `translate ${ms}ms ${ease}` : ''
    disc.style.translate = x ? x + 'px 0' : ''
  }
  /** Marks which way the pull goes, and whether letting go now would do it. */
  function way(dir: number, armed: boolean) {
    const el = box.current
    if (!el) return
    if (dir) el.dataset.way = dir > 0 ? 'prev' : 'next'
    else delete el.dataset.way
    el.toggleAttribute('data-armed', armed)
  }
  const size = () => box.current?.clientWidth || 400

  /** The new cover glides in from the side the old one did not leave by. */
  function enter() {
    const dir = gone.current
    if (!dir) return
    clearTimeout(timer.current)
    const wait = ended.current - performance.now()
    if (wait > 0) {
      timer.current = window.setTimeout(enter, wait)
      return
    }
    gone.current = 0
    // nothing changed (the platform refused): the old cover comes back
    const from = was.current === latest.current ? dir : -dir
    place(from * size())
    void box.current?.offsetWidth
    way(0, false)
    place(0, IN)
  }
  /** The pause mark shows while the pointer moves over the cover, not while it
      just lies there. */
  const awake = useRef(0)
  function wake() {
    box.current?.setAttribute('data-awake', '')
    clearTimeout(awake.current)
    awake.current = window.setTimeout(sleep, 1300)
  }
  function sleep() {
    clearTimeout(awake.current)
    box.current?.removeAttribute('data-awake')
  }
  const latest = useRef(seed)
  useLayoutEffect(() => {
    latest.current = seed
  }, [seed])
  function skip(dir: number) {
    if (dir > 0 ? !can.prev : !can.next) return
    was.current = seed
    gone.current = dir
    way(dir, true)
    place(dir * size(), OUT, 'cubic-bezier(.4,0,.8,.6)')
    ended.current = performance.now() + (motionOn() ? OUT : 0)
    clearTimeout(timer.current)
    timer.current = window.setTimeout(enter, 1800)
    if (dir > 0) prev()
    else next()
  }
  const act = useRef(skip)
  useLayoutEffect(() => {
    act.current = skip
  })
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const dir = e.code === 'ArrowLeft' ? 1 : e.code === 'ArrowRight' ? -1 : 0
      const at = e.target as HTMLElement | null
      if (
        !dir ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        !document.documentElement.classList.contains('ring-view') ||
        at?.closest('input, textarea, select, [role="slider"]') ||
        document.querySelector('dialog[open]')
      )
        return
      e.preventDefault()
      act.current(dir)
    }
    window.addEventListener('keydown', key)
    return () => {
      window.removeEventListener('keydown', key)
      clearTimeout(timer.current)
      clearTimeout(awake.current)
    }
  }, [])

  function grab(e: PointerEvent) {
    slid.current = false
    if (e.button !== 0) return
    const from = e.clientX
    let dx = 0
    let last = { x: from, t: e.timeStamp }
    let speed = 0
    const move = (ev: globalThis.PointerEvent) => {
      const d = ev.clientX - from
      if (!slid.current) {
        if (Math.abs(d) < 6) return
        slid.current = true
        clearTimeout(timer.current)
        gone.current = 0
        box.current?.setAttribute('data-held', '')
      }
      const dt = ev.timeStamp - last.t
      if (dt > 0) speed = speed * 0.6 + ((ev.clientX - last.x) / dt) * 0.4
      last = { x: ev.clientX, t: ev.timeStamp }
      const open = d > 0 ? can.prev : can.next
      // no track that way: the picture gives a little and no more
      dx = open ? d : d * 0.18
      place(dx)
      way(Math.sign(d), open && Math.abs(d) > size() * PULL)
    }
    const still = (ev: Event) => ev.preventDefault()
    const end = (ev: globalThis.PointerEvent) => {
      window.removeEventListener('dragstart', still)
      window.removeEventListener('pointermove', move)
      window.removeEventListener('pointerup', end)
      window.removeEventListener('pointercancel', end)
      if (!slid.current) return
      box.current?.removeAttribute('data-held')
      const dir = Math.sign(dx)
      const open = dir > 0 ? can.prev : can.next
      const flick = ev.timeStamp - last.t < 80 && speed * dir > 0.5
      if (
        ev.type === 'pointerup' &&
        open &&
        (Math.abs(dx) > size() * PULL || (flick && Math.abs(dx) > 24))
      )
        act.current(dir)
      else {
        way(0, false)
        place(0, IN)
      }
    }
    window.addEventListener('dragstart', still)
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', end)
    window.addEventListener('pointercancel', end)
  }

  return (
    <button
      ref={box}
      className="orbit-press"
      aria-label={playing ? tr('暂停') : tr('播放')}
      aria-disabled={!can.toggle}
      title={tr('点按播放 / 暂停，左右滑动切歌')}
      onPointerDown={grab}
      onPointerMove={wake}
      onPointerLeave={sleep}
      onClick={() => {
        if (!slid.current && can.toggle) toggle()
        slid.current = false
      }}
    >
      <span className="press-way prev" aria-hidden="true">
        <SkipBack />
      </span>
      <span className="press-way next" aria-hidden="true">
        <SkipForward />
      </span>
      <span className="orbit-turn" aria-hidden="true">
        <Disc
          seed={seed}
          hold={() => (gone.current ? ended.current - performance.now() : 0)}
          onPrint={enter}
        />
      </span>
      <span className="press-cue" aria-hidden="true">
        {playing ? <Pause /> : <Play />}
      </span>
    </button>
  )
}

/** how far out the green line is, in hundredths of the box, and how far off it a
    press still counts: a finger is wider than a pointer */
const LINE = 39.34
const NEAR = { mouse: 3.2, touch: 7 }
/** how far the hand moves before it turns the ring, in pixels */
const SLACK = { mouse: 3, touch: 7 }

/**
 * Everything round the cover is the record: take it anywhere and turn it, and
 * the song goes along, once round for the whole of it. While it is held the
 * music is scratched (scratch.ts). A press on the green line in the gap
 * (rings.tsx draws it) goes straight to that place.
 */
export function Track({
  ratio,
  duration,
  aim,
  setAim,
  seek,
  hand,
  platter,
}: {
  ratio: number
  duration: number
  aim?: number
  setAim: (ratio?: number) => void
  seek?: (ratio: number) => void
  hand: Hand
  platter?: Platter
}) {
  const ref = useRef<SVGSVGElement>(null)
  const shown = aim ?? ratio
  const now = useRef(ratio)
  now.current = ratio
  const grip = useRef<{
    x: number
    y: number
    /** when and at what angle the hand was seen last */
    t: number
    last: number
    /** where it has taken the song */
    at: number
    line: boolean
    moved: boolean
  }>(undefined)
  const disc = () =>
    ref.current?.parentElement?.querySelector<HTMLElement>('.orbit-turn')
  const from = useRef(0)

  /** Where the pointer is: how far round from twelve o'clock, and how far out. */
  const spot = (e: { clientX: number; clientY: number }) => {
    const b = ref.current!.getBoundingClientRect()
    const x = e.clientX - b.left - b.width / 2
    const y = e.clientY - b.top - b.height / 2
    return {
      at: (Math.atan2(y, x) / (2 * Math.PI) + 1.25) % 1,
      far: (Math.hypot(x, y) / b.width) * 200,
    }
  }
  function letGo() {
    const g = grip.current
    grip.current = undefined
    if (!g?.moved) return
    hand.held = false
    platter?.drop()
    // the cover turns upright again, the shorter way
    const el = disc()
    if (!el) return
    const off = (hand.turn - from.current) % 1
    const back = off - Math.round(off)
    el.style.rotate = back + 'turn'
    void el.offsetWidth
    if (motionOn())
      el.style.transition = 'rotate 420ms cubic-bezier(.2,.8,.2,1)'
    el.style.rotate = '0turn'
  }
  const leave = useRef(letGo)
  leave.current = letGo
  useEffect(() => {
    // To a phone a quick turn or slide is a page set rolling, and the next press
    // only what stops it. Nothing rolls here, so every press is a press.
    const box = ref.current!.parentElement!
    const still = (e: TouchEvent) => e.preventDefault()
    box.addEventListener('touchmove', still, { passive: false })
    return () => {
      box.removeEventListener('touchmove', still)
      leave.current()
    }
  }, [])

  return (
    <svg ref={ref} className="orbit-track" viewBox="-100 -100 200 200">
      <circle
        r="68.4"
        role="slider"
        tabIndex={seek ? 0 : -1}
        aria-label={tr('进度')}
        aria-disabled={!seek}
        aria-valuemin={0}
        aria-valuemax={Math.round(duration) || 0}
        aria-valuenow={Math.round(shown * duration) || 0}
        aria-valuetext={clock(shown * duration)}
        onPointerDown={(e) => {
          if (!seek || e.button !== 0 || grip.current) return
          e.currentTarget.setPointerCapture(e.pointerId)
          const { at, far } = spot(e)
          const mouse = e.pointerType === 'mouse'
          const line = Math.abs(far - LINE) < NEAR[mouse ? 'mouse' : 'touch']
          grip.current = {
            x: e.clientX,
            y: e.clientY,
            t: e.timeStamp,
            last: at,
            at: line && mouse ? at : -1,
            line,
            moved: false,
          }
          // a pointer means the place it presses; a finger only covers it
          if (line && mouse) setAim(at)
        }}
        onPointerMove={(e) => {
          const g = grip.current
          if (!g) return
          const { at, far } = spot(e)
          if (!g.moved) {
            const slack = SLACK[e.pointerType === 'mouse' ? 'mouse' : 'touch']
            if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < slack) return
            g.moved = true
            if (g.at < 0) g.at = now.current
            hand.held = true
            hand.wake?.()
            platter?.hold()
            from.current = hand.turn
            const el = disc()
            if (el) el.style.transition = ''
          }
          const way = at - g.last
          const by = way - Math.round(way)
          const ms = e.timeStamp - g.t
          g.last = at
          g.t = e.timeStamp
          // over the middle of the cover there is no telling which way round
          if (far < 14) return
          hand.turn += by
          disc()!.style.rotate = hand.turn - from.current + 'turn'
          platter?.turn(by, ms)
          // twelve o'clock is a wall: the end does not run over into the start
          g.at = Math.min(0.999, Math.max(0, g.at + by))
          setAim(g.at)
        }}
        onPointerUp={(e) => {
          const g = grip.current
          if (!g) return
          if (g.moved) seek?.(g.at)
          else if (g.line) seek?.(Math.min(0.999, spot(e).at))
          letGo()
          setAim()
        }}
        onPointerCancel={() => {
          letGo()
          setAim()
        }}
        onKeyDown={(e) => {
          const step =
            e.code === 'ArrowRight' || e.code === 'ArrowUp'
              ? 5
              : e.code === 'ArrowLeft' || e.code === 'ArrowDown'
                ? -5
                : 0
          if (!step || !seek || !duration) return
          e.preventDefault()
          seek(Math.min(0.999, Math.max(0, ratio + step / duration)))
        }}
      />
    </svg>
  )
}

/** Where a drag round the track points to, kept until the player reports it. */
export function useAim(ratio: number) {
  const [aim, set] = useState<number>()
  const [goal, setGoal] = useState<number>()
  const timer = useRef(0)
  useEffect(() => () => clearTimeout(timer.current), [])
  useEffect(() => {
    if (goal != null && Math.abs(ratio - goal) < 0.02) setGoal(undefined)
  }, [ratio, goal])
  return {
    aim: aim ?? goal,
    held: aim,
    setAim(next?: number) {
      if (next == null && aim != null) {
        setGoal(aim)
        clearTimeout(timer.current)
        timer.current = window.setTimeout(() => setGoal(undefined), 1500)
      }
      set(next)
    },
  }
}
