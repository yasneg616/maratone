import { tr } from './language'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
} from 'react'
import { Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import { Key, motionOn } from './frame'
import { setSize, sizeOf, useScale } from './sizes'
import { choose, put, setting, useChoice, useSetting } from './store'
import './desk.css'

/**
 * 桌面歌词: a frameless, transparent, always-on-top window (desktop/lyrics.cjs)
 * that shows the line being sung. Each line enters the way the game's
 * //RUN_COMPLETE label does: crop marks first, then an acid bar that runs
 * out from the left while it brightens, then the black type inks in and
 * the bar settles a few percent wider.
 */
export type DeskLine = {
  /** Changes whenever a new line should play its entrance. */
  key: string
  text: string
  sub: string
  title: string
  artist: string
  node: string
  code: string
  color: string
  on: string
  playing: boolean
  /** Comes when it is sung, not a little earlier: shown at once. */
  quick?: boolean
  /** Which transport keys the player can act on right now. */
  can: { prev: boolean; toggle: boolean; next: boolean }
}
export type DeskCommand = 'prev' | 'toggle' | 'next'
/** What a phone can ask for besides, in its notification (phone.ts). */
type Actions = Record<DeskCommand, () => void> & {
  seek?: (to: number) => void
  like?: () => void
}

type MainBridge = {
  open: (on: boolean) => void
  /** a phone has none of this: there a finger puts them where they are wanted */
  place?: (spot: string) => void
  state: () => Promise<boolean>
  line: (line: DeskLine) => void
  onState: (fn: (open: boolean) => void) => () => void
  onCommand: (fn: (command: string, value: number) => void) => () => void
}
type PaneBridge = {
  onLine: (fn: (line: DeskLine) => void) => () => void
  /** where the mouse is while clicks fall through, null once it is gone; absent
      where the page sees it by itself */
  onMouse?: (fn: (at: [number, number] | null) => void) => () => void
  hit: (on: boolean) => void
  /** follows the mouse for as long as this is called with true; absent where the
      system drags the window */
  drag?: (on: boolean) => void
  command: (command: DeskCommand) => void
  close: () => void
}
declare global {
  interface Window {
    lyricsBridge?: PaneBridge
  }
}
const main = () =>
  (window.media as unknown as { lyrics?: MainBridge } | undefined)?.lyrics

/** How long the old line takes to go, in ms (run-off in desk.css). */
const LEAVE = 90
/** Seconds that a line has to be sent early, to be read when it is sung: the old
    one goes, the bar comes in, and half of the ink is there. */
export const LEAD = 0.23

/** it opens by itself once, and not again with every platform */
let opened = false
/** Main window: whether the lyrics window is open, and a way to flip it.
 *  The lyrics window's transport keys arrive here as prev / toggle / next. */
export function useDesk(actions: Actions) {
  const [open, setOpen] = useState(false)
  const act = useRef<Record<string, ((value: number) => void) | undefined>>({})
  useLayoutEffect(() => {
    const size = (by: number) => () => setSize('desk', sizeOf('desk') + by)
    act.current = {
      ...actions,
      // a phone has these on the words themselves, and in its notification one that
      // lets them loose first
      words: () =>
        open && setting('desk-lock')
          ? put('desk-lock', false)
          : main()?.open(!open),
      lock: () => put('desk-lock', true),
      close: () => main()?.open(false),
      smaller: size(-10),
      larger: size(10),
    }
  })
  useEffect(() => {
    const bridge = main()
    if (!bridge) return
    let live = true
    bridge.state().then(
      (v) => live && setOpen(v),
      () => {},
    )
    if (!opened && setting('desk-start')) bridge.open(true)
    opened = true
    const off = bridge.onState(setOpen)
    const offCommand = bridge.onCommand((c, value) => act.current[c]?.(value))
    return () => {
      live = false
      off()
      offCommand()
    }
  }, [])
  return {
    open,
    available: !!main(),
    set: (on: boolean) => main()?.open(on),
  }
}

/** Puts them at an edge or a corner of the screen, or in its middle. */
export function placeDesk(spot: string) {
  choose('desk-spot', spot)
  choose('desk-align', { l: 'left', c: 'center', r: 'right' }[spot[1]]!)
  main()?.place?.(spot)
}

/** The 桌面歌词 key in the command row (L). */
export function DeskSwitch({
  desk,
  opening,
}: {
  desk: ReturnType<typeof useDesk>
  /** Runs just before the window opens (web players open their lyrics). */
  opening?: () => void
}) {
  return (
    <button
      className="arc-switch desk-switch"
      aria-label={tr('桌面歌词')}
      aria-pressed={desk.open}
      disabled={!desk.available}
      onClick={() => {
        if (!desk.open) opening?.()
        desk.set(!desk.open)
      }}
    >
      <Key>L</Key>
      <span aria-hidden="true">{document.documentElement.lang.startsWith('zh') ? tr('桌面歌词') : tr('歌词')}</span>
    </button>
  )
}

/** Main window: send the current line while the lyrics window is open. */
export function useDeskFeed(open: boolean, line: DeskLine) {
  const sent = useRef('')
  useEffect(() => {
    if (!open) {
      sent.current = ''
      return
    }
    const id = [
      line.key,
      line.playing,
      line.sub,
      line.can.prev,
      line.can.toggle,
      line.can.next,
    ].join('|')
    if (id === sent.current) return
    sent.current = id
    main()?.line(line)
  })
}

/** Without Electron (the browser preview) the page cycles sample lines. */
function demo(set: (line: DeskLine) => void) {
  const lines = [
    ['信号穿过午夜的城市', 'The signal runs through the midnight city'],
    ['We keep the channel open', '我们让频道一直开着'],
    ['把这一段旋律留在天线上', ''],
  ]
  let n = 0
  const tick = () => {
    const [text, sub] = lines[n++ % lines.length]
    set({
      key: 'demo' + n,
      text,
      sub,
      title: 'Low Orbit',
      artist: 'Signal Research',
      node: 'N-01',
      code: 'NE',
      color: '#FF5A1F',
      on: '#151517',
      playing: true,
      can: { prev: true, toggle: true, next: true },
    })
  }
  tick()
  const timer = setInterval(tick, 2600)
  return () => clearInterval(timer)
}

/** The size of a line: `most`, or as large as fits the width of the window. */
function fit(text: string, most: number, least: number) {
  let em = 1.2
  for (const ch of text)
    em += /[⺀-￿]/.test(ch) ? 1.02 : /\s/.test(ch) ? 0.3 : 0.64
  return Math.max(least, Math.min(most, Math.floor(900 / em)))
}

function Run({ line, out }: { line: DeskLine; out: boolean }) {
  const size = fit(line.text, 32 * useScale('desk'), 16)
  // about half of what is sung, unless somebody wants it otherwise
  const sub = size * 0.48 * useScale('desk-sub')
  return (
    <div
      className={'run' + (out ? ' out' : '')}
      style={
        {
          '--size': size + 'px',
          '--sub': fit(line.sub, sub, Math.min(sub, 12)) + 'px',
        } as CSSProperties
      }
    >
      <div className="run-frame">
        <i className="run-crop" aria-hidden="true" />
        <b className="run-bar">
          <span className="run-text">//{line.text}</span>
          {line.sub && <span className="run-sub">{line.sub}</span>}
        </b>
      </div>
    </div>
  )
}

/** The lyrics window's page (index.html#lyrics). */
export function DeskLyrics() {
  const [line, setLine] = useState<DeskLine>()
  // A new line waits while the old one leaves: its type clears, then the
  // empty bar wipes away (skipped with FX off or reduced motion).
  const [shown, setShown] = useState<DeskLine>()
  const [out, setOut] = useState(false)
  useEffect(() => {
    if (!line) return
    if (
      !shown ||
      shown.key === line.key ||
      line.quick ||
      !motionOn()
    ) {
      setShown(line)
      setOut(false)
      return
    }
    setOut(true)
    const timer = setTimeout(() => {
      setShown(line)
      setOut(false)
    }, LEAVE)
    return () => clearTimeout(timer)
  }, [line])
  const locked = useSetting('desk-lock')
  const align = useChoice('desk-align')
  const spot = useChoice('desk-spot')
  const [high, side] = spot === 'free' ? [] : spot
  const [hover, setHover] = useState(false)
  useEffect(() => {
    const fx = () =>
      (document.documentElement.dataset.fx =
        localStorage.getItem('fx') === 'off' ? 'off' : 'on')
    fx()
    window.addEventListener('storage', fx)
    const off = window.lyricsBridge
      ? window.lyricsBridge.onLine(setLine)
      : demo(setLine)
    return () => {
      window.removeEventListener('storage', fx)
      off?.()
    }
  }, [])
  // The window ignores the mouse except over its own controls, so the
  // desktop underneath stays usable. Unlocked, the whole block can be
  // grabbed and dragged; locked, only the small unlock key answers.
  useEffect(() => {
    let hit = false
    let held = false
    function want(on: boolean) {
      if (on === hit) return
      hit = on
      window.lyricsBridge?.hit(on)
    }
    function over(x: number, y: number) {
      // it can be ahead of the window for a moment
      if (held) return
      const el = document.elementFromPoint(x, y)
      setHover(!!el?.closest('.desk-zone'))
      want(!!el?.closest(locked ? '.desk-unlock' : '.desk-zone'))
    }
    function out() {
      if (held) return
      setHover(false)
      want(false)
    }
    const move = (e: MouseEvent) => over(e.clientX, e.clientY)
    const offMouse = window.lyricsBridge?.onMouse?.((at) =>
      at ? over(...at) : out(),
    )
    // the page loses the mouse as well when clicks begin to fall through
    const leave = () => (hit || !offMouse) && out()
    const drag = window.lyricsBridge?.drag
    function take(e: PointerEvent) {
      const el = e.target as Element
      const zone = el.closest('.desk-zone')
      if (!drag || locked || e.button || !zone || el.closest('button')) return
      zone.setPointerCapture(e.pointerId)
      held = true
      drag(true)
    }
    const pull = () => held && drag!(true)
    function drop() {
      if (!held) return
      held = false
      drag!(false)
    }
    document.addEventListener('pointerdown', take)
    document.addEventListener('pointermove', pull)
    document.addEventListener('lostpointercapture', drop)
    document.addEventListener('mousemove', move)
    document.documentElement.addEventListener('mouseleave', leave)
    return () => {
      drop()
      document.removeEventListener('pointerdown', take)
      document.removeEventListener('pointermove', pull)
      document.removeEventListener('lostpointercapture', drop)
      document.removeEventListener('mousemove', move)
      document.documentElement.removeEventListener('mouseleave', leave)
      offMouse?.()
      want(false)
    }
  }, [locked])
  const lock = (on: boolean) => put('desk-lock', on)
  return (
    <div
      className={
        'desk' +
        (hover ? ' hover' : '') +
        (locked ? ' locked' : '') +
        (window.lyricsBridge?.drag ? '' : ' native')
      }
      data-align={align}
      data-v={high}
      data-h={side}
      style={
        line
          ? ({ '--c': line.color, '--on': line.on } as CSSProperties)
          : undefined
      }
    >
      <div className="desk-zone">
        <div className="desk-bar">
          <span className="desk-grip">
            <em>{line?.code || '//'}</em>
            {line ? line.node + ' · ' + (line.playing ? 'LIVE' : 'HOLD') : ''}
            <span>{line ? line.title + ' — ' + line.artist : 'MARATONE'}</span>
          </span>
          <span className="desk-keys">
            <button
              aria-label={tr('上一首')}
              disabled={!line?.can.prev}
              onClick={() => window.lyricsBridge?.command('prev')}
            >
              <SkipBack />
            </button>
            <button
              className="desk-play"
              aria-label={line?.playing ? tr('暂停') : tr('播放')}
              disabled={!line?.can.toggle}
              onClick={() => window.lyricsBridge?.command('toggle')}
            >
              {line?.playing ? <Pause /> : <Play />}
            </button>
            <button
              aria-label={tr('下一首')}
              disabled={!line?.can.next}
              onClick={() => window.lyricsBridge?.command('next')}
            >
              <SkipForward />
            </button>
          </span>
          <button onClick={() => lock(true)}>{tr('锁定')}</button>
          <button onClick={() => window.lyricsBridge?.close()}>{tr('关闭')}</button>
        </div>
        {shown && <Run key={shown.key} line={shown} out={out} />}
        {locked && (
          <button className="desk-unlock" onClick={() => lock(false)}>
            {tr('解锁')}
          </button>
        )}
      </div>
    </div>
  )
}
