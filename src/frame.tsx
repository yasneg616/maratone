import { lessMotion } from './still'
import {
  burstHold,
  burstIn,
  burstLet,
  burstOff,
  burstOut,
  burstPull,
  burstReady,
  coverLook,
} from './burst'
import { tr } from './language'
import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { Dial, Track, useAim, type Transport } from './dial'
import { Rings, type Hand } from './rings'
import { Halves } from './halves'
import type { Line } from './words'
import { FindIcon, Logo, PlatformMark, SwapIcon } from './marks'
import { Arm, Name, useArm } from './name'
import { tailShut } from './tail'
import { typing } from './space'

/* RELAY chrome. Each platform is a relay node; MARATONE is the terminal
   that links to it. Rules live in design/RELAY.md. */

export type Channel = 'cloud' | 'qq' | 'kugou' | 'spotify' | 'apple'
export const channels: Record<
  Channel,
  {
    node: string
    code: string
    mhz: number
    name: string
    short: string
    color: string
    on: string
  }
> = {
  cloud: {
    node: 'N-01',
    code: 'NE',
    mhz: 88.1,
    name: '网易云音乐',
    short: '网易云',
    color: '#FF5A1F',
    on: '#151517',
  },
  qq: {
    node: 'N-02',
    code: 'QQ',
    mhz: 93.7,
    name: 'QQ 音乐',
    short: 'QQ',
    color: '#4B3BFF',
    on: '#F2F3F5',
  },
  kugou: {
    node: 'N-05',
    code: 'KG',
    mhz: 97.4,
    name: '酷狗音乐',
    short: '酷狗',
    color: '#1E9BFF',
    on: '#151517',
  },
  spotify: {
    node: 'N-03',
    code: 'SP',
    mhz: 101.3,
    name: 'Spotify',
    short: 'Spotify',
    color: '#2EEBD3',
    on: '#151517',
  },
  apple: {
    node: 'N-04',
    code: 'AM',
    mhz: 106.9,
    name: 'Apple Music',
    short: 'Apple',
    color: '#FF2F6E',
    on: '#151517',
  },
}

export const pad = (n: number, size = 2) => String(n).padStart(size, '0')
export const clock = (s: number) =>
  Number.isFinite(s)
    ? pad(Math.floor(s / 60)) + ':' + pad(Math.floor(s % 60))
    : 'LIVE'

/** FNV-1a: stable codes, barcodes and mosaics per track. */
export function hash(text: string) {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}
export const hex = (n: number, size = 4) =>
  (n >>> 0).toString(16).toUpperCase().padStart(size, '0').slice(-size)
const next = (s: number) => (Math.imul(s, 1103515245) + 12345) >>> 0
/** Seeded 0..1 generator, so every track gets its own but repeatable layout. */
export function rng(seed: number) {
  let s = seed || 1
  return () => (s = next(s)) / 4294967296
}

const HAN = /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]/
/** How wide a title is in Relay Tall, and its longest word, in type sizes. */
export function tallWidth(title: string) {
  let all = 0
  let word = 0
  let longest = 0
  for (const ch of title) {
    const han = HAN.test(ch)
    const w = han
      ? 0.78
      : /[MWmw@%]/.test(ch)
        ? 0.56
        : /[A-Za-z0-9]/.test(ch)
          ? 0.4
          : 0.2
    all += w
    word = han || /[\s-]/.test(ch) ? w : word + w
    longest = Math.max(longest, word)
  }
  return { all, longest }
}

/**
 * Title size for Relay Tall, as CSS variables: --em is how many times the type
 * size its line is wide, --cap the size's limit in window heights. A short
 * title gets one line, a longer one two or three; the longest word always fits.
 */
export function fitTitle(title: string) {
  const { all, longest } = tallWidth(title)
  const lines = all > 11 ? 3 : all > 4.4 ? 2 : 1
  const em = Math.max(longest, lines === 1 ? all : (all / lines) * 1.16, 1)
  return {
    style: {
      '--em': Math.round(em * 100) / 100,
      '--cap': [24, 17.5, 13][lines - 1],
      '--rows': lines,
      // and the longest word of it, that no line may break
      '--word': Math.max(1, Math.round(longest * 104) / 100),
      textWrap: lines > 1 ? 'balance' : undefined,
    } as CSSProperties,
    // small type: the real bitrate stands beside the quality, not over it
    fine: em > 10,
  }
}

/**
 * Text in Relay Tall. The face has no Chinese, Japanese or Korean, so those
 * characters are the system's bold squeezed to the same narrow build, one box
 * each so lines still break. `ghost` prints through ::after, for text that is
 * already on the page.
 */
export function Tall({ text, ghost }: { text: string; ghost?: boolean }) {
  const parts = text.match(
    /[\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]|[^\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uffef]+/g,
  )
  return parts?.map((part, i) => {
    const han = HAN.test(part)
    const name = han ? (i === parts.length - 1 ? 'han end' : 'han') : ''
    if (ghost) return <i key={i} className={name} data-t={part} />
    return han ? (
      <i key={i} className={name}>
        {part}
      </i>
    ) : (
      part
    )
  })
}

/** The song title, set like a wordmark. What is passed in stands after its last
    word, on the same line. */
export function Title({
  text,
  children,
}: {
  text: string
  children?: ReactNode
}) {
  const { style, fine } = fitTitle(text)
  return (
    <div className={fine ? 'title fine' : 'title'} style={style}>
      <h1 title={text}>
        <Tall text={text} />
      </h1>
      {children}
    </div>
  )
}

/** Queue, lyrics or neither, under the title. The choice is kept. */
export type Sheet = '' | 'queue' | 'lyrics' | 'recommend'
export function useSheet() {
  const [sheet, set] = useState<Sheet>(() => {
    const saved = localStorage.getItem('sheet')
    return saved === 'queue' || saved === 'lyrics' ? saved : ''
  })
  return [
    sheet,
    (next: Sheet) => {
      if (next !== 'recommend') localStorage.setItem('sheet', next)
      set(next)
    },
  ] as const
}

/** Every sign in a box of its own, so that one of them can roll (acts.tsx). */
const Digits = ({ text }: { text: string }) =>
  [...text].map((sign, i) => (
    <i key={i} className="digit">
      <span>{sign}</span>
    </i>
  ))

/** One printed line of machine marks: barcode, sprites, number, state. The
    number unfolds the queue, the word next to it the lyrics. */
export function Tally({
  seed,
  no,
  total,
  playing,
  queue,
  recommend,
  recent,
  lyrics,
  pulse,
}: {
  seed: string
  no: string
  total: number
  playing: boolean
  queue: { open: boolean; toggle: () => void }
  recommend: { open: boolean; toggle: () => void }
  recent: ReactNode
  lyrics?: { open: boolean; toggle: () => void; disabled?: boolean }
  /** 心动模式, where the platform's songs are ours to choose */
  pulse?: { on: boolean; busy: boolean; toggle: () => void }
}) {
  const count = no + '/' + pad(total)
  return (
    <div className="tally">
      <Barcode seed={seed} bars={22} />
      <Sprite name="cut" />
      <Sprite name="dial" />
      <button
        className="tally-queue"
        data-sheet="queue"
        aria-label={tr('播放队列')}
        aria-expanded={queue.open}
        title={queue.open ? tr('收起播放队列') : tr('展开播放队列')}
        onClick={queue.toggle}
      >
        <b
          aria-hidden="true"
          style={{ '--queue-chars': count.length } as CSSProperties}
        >
          <Digits text={count} />
        </b>
        <Sprite name="drop" />
      </button>
      {lyrics && (
        <button
          className="tally-lyrics"
          data-sheet="lyrics"
          aria-expanded={lyrics.open}
          disabled={lyrics.disabled}
          title={lyrics.open ? tr('收起歌词') : tr('展开歌词')}
          onClick={lyrics.toggle}
        >
          {tr('歌词')}
        </button>
      )}
      <button
        className="tally-lyrics"
        aria-expanded={recommend.open}
        onClick={recommend.toggle}
      >
        {tr('推荐')}
      </button>
      {pulse && (
        <button
          className="tally-lyrics tally-pulse"
          aria-label={tr('心动模式')}
          aria-pressed={pulse.on}
          disabled={pulse.busy}
          title={tr('一直播放相似的歌')}
          onClick={pulse.toggle}
        >
          {tr('心动')}
        </button>
      )}
      {recent}
      <span className={'status' + (playing ? ' on' : '')} aria-hidden="true">
        <Decode text={playing ? 'ON AIR' : 'STANDBY'} />
      </span>
    </div>
  )
}

/**
 * Search, folded into its icon. A press (or the / key) unfolds the field from
 * it; Esc, a press on the empty field's icon or leaving the field folds it.
 */
const FIND = 'maratone-find'
/** Unfolds the field of the search, from wherever its key stands. */
export const openFinder = () => window.dispatchEvent(new Event(FIND))
/** The numbers on the keycaps of the navigation. */
export function useNumbers(go: (n: number) => void) {
  const latest = useRef(go)
  latest.current = go
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const n = Number(/^Digit([1-4])$/.exec(e.code)?.[1])
      if (
        !n ||
        e.repeat ||
        e.ctrlKey ||
        e.altKey ||
        e.metaKey ||
        e.shiftKey ||
        typing(e.target) ||
        document.querySelector('dialog[open]') ||
        html().classList.contains('ring-view')
      )
        return
      e.preventDefault()
      latest.current(n)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
}
export function Finder({
  value,
  change,
  submit,
  hint,
  action,
  disabled,
  most = 100,
}: {
  value: string
  change: (text: string) => void
  submit: () => void
  hint: string
  action: string
  disabled?: boolean
  /** how long it may get */
  most?: number
}) {
  const [open, setOpen] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  useEffect(() => {
    if (open) input.current!.select()
  }, [open])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.key !== '/' ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        typing(e.target) ||
        document.querySelector('dialog[open]') ||
        html().classList.contains('ring-view')
      )
        return
      e.preventDefault()
      setOpen(true)
    }
    const unfold = () => setOpen(true)
    window.addEventListener('keydown', key)
    window.addEventListener(FIND, unfold)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener(FIND, unfold)
    }
  }, [])
  return (
    <form
      className={'global' + (open ? ' open' : '')}
      role="search"
      onSubmit={(e) => {
        e.preventDefault()
        if (!open) setOpen(true)
        else if (value.trim()) submit()
        else setOpen(false)
      }}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        // a hidden field keeps the focus until the next frame, and with it the
        // key that would open it again
        input.current!.blur()
        setOpen(false)
      }}
      onBlur={(e) => {
        // another window taking the focus is not leaving the field
        if (document.hasFocus() && !e.currentTarget.contains(e.relatedTarget))
          setOpen(false)
      }}
    >
      <input
        ref={input}
        type="search"
        value={value}
        maxLength={most}
        aria-label={tr('全局搜索')}
        placeholder={hint}
        onChange={(e) => change(e.target.value)}
      />
      <button
        aria-label={open ? action : tr('打开搜索')}
        aria-expanded={open}
        title={open ? action : tr('搜索（/）')}
        disabled={open && disabled}
      >
        <FindIcon />
      </button>
    </form>
  )
}

/** The platform switch at the end of the rail: the real <select> lies on top of
    the icon, invisible. */
export function Swap({ children }: { children: ReactNode }) {
  return (
    <span className="swap">
      <SwapIcon />
      {children}
    </span>
  )
}

export function paintChannel(key: Channel) {
  const html = document.documentElement
  html.style.setProperty('--fac', channels[key].color)
  html.dataset.channel = key
}

/** The system asks for less movement. */
export { lessMotion }
export function motionOn() {
  return (
    document.documentElement.dataset.fx !== 'off' &&
    localStorage.getItem('fx') !== 'off' &&
    !lessMotion()
  )
}

/* Dot-matrix sprites. X = lit dot, O = lit core dot (blinks while live). */
export const sprites = {
  /* the logo in dots, for the pixel wall */
  logo: [
    '...XX.XX...',
    '..XXX.XXX..',
    '.XXX...XXX.',
    'XXX.....XXX',
    'XX.......XX',
    '...........',
    'XXXXX.XXXXX',
    'XXXXX.XXXXX',
    '.XXXX.XXXX.',
    '..XXX.XXX..',
    '...XX.XX...',
  ],
  phones: [
    '..XXXXX..',
    '.X.....X.',
    'X.......X',
    'X.......X',
    'X.......X',
    'XXX...XXX',
    'XXX...XXX',
    'XXX...XXX',
    '.X.....X.',
  ],
  cut: [
    'X.....X',
    '.X...X.',
    '..XXX..',
    '..XXX..',
    '..XXX..',
    '.X...X.',
    'X.....X',
  ],
  dial: [
    'XXXXXXX',
    'XX...XX',
    'X.....X',
    'X..O..X',
    'X.....X',
    'XX...XX',
    'XXXXXXX',
  ],
  drop: [
    'XXXXXXX',
    '.......',
    'XX.X.XX',
    '.XX.XX.',
    '..X.X..',
    '...X...',
    '.......',
  ],
  chev: [
    'XX...XX...XX',
    '.XX...XX...X',
    '..XX...XX...',
    '.XX...XX...X',
    'XX...XX...XX',
  ],
  tower: [
    'X...X...X',
    '.X..X..X.',
    '..X.X.X..',
    '....O....',
    '...XXX...',
    '...X.X...',
    '..X...X..',
    '..XXXXX..',
    '.X.....X.',
  ],
}
export function Sprite({
  name,
  field = 0,
}: {
  name: keyof typeof sprites
  field?: number
}) {
  const rows = sprites[name]
  const w = rows[0].length + field * 2
  const h = rows.length + field * 2
  const cells: ReactNode[] = []
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const c = rows[y - field]?.[x - field]
      if (c === 'X' || c === 'O' || field)
        cells.push(
          <rect
            key={x + '.' + y}
            className={c === 'O' ? 'core' : c === 'X' ? 'on' : 'off'}
            x={x + 0.14}
            y={y + 0.14}
            width={0.72}
            height={0.72}
          />,
        )
    }
  return (
    <svg
      className={'sprite ' + name}
      viewBox={`0 0 ${w} ${h}`}
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {cells}
    </svg>
  )
}

/** Rail button content. Only the label enters the accessible name. */
export function Item({
  n,
  icon,
  tab,
  children,
}: {
  n: string
  icon: ReactNode
  tab?: ReactNode
  children: ReactNode
}) {
  return (
    <>
      <span className="item-icon" aria-hidden="true">
        {icon}
      </span>
      <span className="item-label">{children}</span>
      <span className="item-no" aria-hidden="true">
        {n}
      </span>
      {tab && (
        <span className="item-tab" aria-hidden="true">
          {tab}
        </span>
      )}
    </>
  )
}

/**
 * 环盘视图. Closed, the window is the split: console │ seam │ cover. The block
 * on the seam is a pull: drag it left (or click it, or press O) and the cover
 * half slides over the console and turns into the ring plate; drag it right
 * to slide it back. The state lives on <html> as classes:
 *   ring-view    open layout (the plate spans the window above the deck)
 *   ring-drag    a pull in progress; --pull is how far, in px
 *   ring-snap    a short pull springing back
 *   ring-opening / ring-closing   the slide, from --from px
 *   ring-hold    with one of those: it has not begun yet
 * On the way the cover turns into the ring's middle, and back (burst.ts).
 */
const RING_KEY = 'ring-view'
/** The halves lie one over the other (tall.css): the block is only pressed. */
/** Follows a question to the window. */
export function useMedia(query: string) {
  return useSyncExternalStore(
    (tell) => {
      const list = matchMedia(query)
      list.addEventListener('change', tell)
      return () => list.removeEventListener('change', tell)
    },
    () => matchMedia(query).matches,
  )
}
/** as narrow as a hand: one page at a time (calm.css) */
export const HAND = '(max-width: 699px) and (max-aspect-ratio: 1/1)'
export const TALL =
  '(max-aspect-ratio: 1/1), (max-width: 899px) and (min-height: 560px)'
let ringOpen = localStorage.getItem(RING_KEY) === '1'
/** where it is on its way to; the page changes over when it is there */
let ringGoal = ringOpen
const ringSubs = new Set<() => void>()
const html = () => document.documentElement
function ringSet(open: boolean) {
  ringOpen = open
  ringSubs.forEach((f) => f())
}
/** Kept at once: the program may be closed before it is there. */
function ringAim(open: boolean) {
  ringGoal = open
  localStorage.setItem(RING_KEY, open ? '1' : '0')
}
let ringTimer = 0
let ringTurn = 0
/** Whatever is under way ends here. */
function ringStop() {
  ++ringTurn
  clearTimeout(ringTimer)
  html().classList.remove(
    'ring-snap',
    'ring-opening',
    'ring-closing',
    'ring-hold',
  )
}
/** The plate slides, and `done` comes when it is there. It is held until the first
    picture of what it uncovers has been drawn: a weak graphics card can need longer
    for that than the whole way takes, and nobody would see it move. */
function ringSlide(way: 'ring-opening' | 'ring-closing', done: () => void) {
  const turn = ++ringTurn
  const plate = document.querySelector('.plate')
  const end = () => {
    if (turn !== ringTurn) return
    ringStop()
    done()
  }
  html().classList.add(way, 'ring-hold')
  // Start the fallback before drawing the cover: on software rendering the
  // synchronous first picture can itself take a while. Do not keep painting
  // an abandoned transition if the window has already reached its end.
  ringTimer = window.setTimeout(() => {
    if (turn !== ringTurn) return
    burstOff()
    end()
  }, 1500)
  // back, it is over when the cover is there again
  if (way === 'ring-opening' || !burstOut(end))
    plate?.addEventListener('animationend', function over(e) {
      if (e.target !== plate) return
      plate.removeEventListener('animationend', over)
      end()
    })
  requestAnimationFrame(() =>
    requestAnimationFrame(() => {
      if (turn === ringTurn) html().classList.remove('ring-hold')
    }),
  )
}
function ringMove(open: boolean, from = 0) {
  const el = html()
  ringAim(open)
  ringStop()
  const moving = motionOn()
  // pulled at, it is on its way already
  const cover = open && moving && !from ? coverLook() : undefined
  el.classList.remove('ring-drag')
  el.style.setProperty('--pull', '0px')
  el.style.setProperty('--from', from + 'px')
  if (!moving) burstOff()
  if (!open) tailShut()
  if (open) {
    el.classList.add('ring-view')
    if (moving) ringSlide('ring-opening', () => {})
    ringSet(true)
    if (cover) burstIn(cover)
    else burstLet(true, () => {})
  } else if (moving) {
    ringSlide('ring-closing', () => {
      el.classList.remove('ring-view')
      ringSet(false)
    })
  } else {
    el.classList.remove('ring-view')
    ringSet(false)
  }
}
function ringSnap() {
  const el = html()
  ringAim(ringOpen)
  el.classList.remove('ring-drag')
  el.style.setProperty('--pull', '0px')
  if (!motionOn()) return burstOff()
  el.classList.add('ring-snap')
  clearTimeout(ringTimer)
  const end = () => el.classList.remove('ring-snap')
  if (!burstLet(false, end)) ringTimer = window.setTimeout(end, 180)
}
export function useRingView() {
  const open = useSyncExternalStore(
    (f) => {
      ringSubs.add(f)
      return () => ringSubs.delete(f)
    },
    () => ringOpen,
  )
  return { open, toggle: () => ringMove(!ringGoal) }
}
/** Back to the split, for whoever opens something that stands in it. */
export const ringShut = () => {
  // what is opened has to be there first: the cover comes back beside it
  if (ringGoal) setTimeout(() => ringGoal && ringMove(false))
}

/**
 * The block on the seam: our logo, or the mark of the platform whose account is
 * connected, and the handle of the 环盘视图.
 */
export function Seam({
  seed,
  linked,
  disabled,
}: {
  seed: string
  linked?: Channel
  disabled?: boolean
}) {
  const ring = useRingView()
  // the saved view is in place before the first paint (no slide on launch)
  useLayoutEffect(() => {
    html().classList.toggle('ring-view', ringOpen)
  }, [])
  useEffect(() => {
    // load does not bubble, so it is caught on the way down
    let timer = 0
    const soon = (img: HTMLImageElement) => {
      clearTimeout(timer)
      timer = window.setTimeout(() => {
        // without it, it is only less smooth
        if (motionOn()) burstReady(img).catch(() => {})
      }, 900)
    }
    const loaded = ({ target }: Event) => {
      if (target instanceof HTMLImageElement && target.closest('.art'))
        soon(target)
    }
    const there = document.querySelector<HTMLImageElement>('.art img')
    if (there?.complete) soon(there)
    window.addEventListener('load', loaded, true)
    return () => {
      clearTimeout(timer)
      window.removeEventListener('load', loaded, true)
    }
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (
        e.code !== 'KeyO' ||
        e.repeat ||
        e.ctrlKey ||
        e.metaKey ||
        e.altKey ||
        disabled ||
        typing(t) ||
        document.querySelector('dialog[open]')
      )
        return
      e.preventDefault()
      ringMove(!ringGoal)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [disabled])
  const seam = () => {
    const root = document.getElementById('root')
    return root
      ? parseFloat(getComputedStyle(root).gridTemplateColumns) || 640
      : 640
  }
  return (
    <button
      className="seam"
      aria-label={tr('环盘视图')}
      aria-pressed={ring.open}
      data-back={ring.open ? '' : undefined}
      disabled={disabled}
      title={
        ring.open
          ? tr('向右拖动或按 O 收起环盘')
          : tr('向左拖动或按 O 打开环盘')
      }
      onClick={ring.toggle}
      onPointerDown={(e) => {
        if (e.button !== 0 || disabled || matchMedia(TALL).matches) return
        // follow the pointer on the window: a quick flick leaves the block
        // before the first move arrives
        const p = { x: e.clientX, seam: seam(), d: 0, moved: false }
        const move = (ev: PointerEvent) => {
          const dx = ev.clientX - p.x
          if (!p.moved) {
            if (Math.abs(dx) < 6) return
            p.moved = true
            ringStop()
            const cover = !ringOpen && motionOn() ? coverLook() : undefined
            if (ringOpen) burstOff()
            html().classList.add('ring-drag')
            if (cover) burstHold(cover)
          }
          p.d = Math.min(p.seam, Math.max(0, ringOpen ? dx : -dx))
          html().style.setProperty('--pull', p.d + 'px')
          burstPull(p.d / (p.seam * 0.4))
        }
        // a pull must not turn into a native drag
        const still = (ev: Event) => ev.preventDefault()
        const end = (ev: PointerEvent) => {
          window.removeEventListener('dragstart', still)
          window.removeEventListener('pointermove', move)
          window.removeEventListener('pointerup', end)
          window.removeEventListener('pointercancel', end)
          if (!p.moved) return
          if (ev.type === 'pointercancel') return ringSnap()
          // the click that ends a pull is not a press
          const eat = (c: Event) => {
            c.stopPropagation()
            c.preventDefault()
          }
          window.addEventListener('click', eat, { capture: true, once: true })
          setTimeout(() => window.removeEventListener('click', eat, true), 0)
          if (p.d > Math.min(140, p.seam * 0.25)) ringMove(!ringOpen, p.d)
          else ringSnap()
        }
        window.addEventListener('dragstart', still)
        window.addEventListener('pointermove', move)
        window.addEventListener('pointerup', end)
        window.addEventListener('pointercancel', end)
      }}
    >
      <span className="seam-mark">
        {linked ? (
          <PlatformMark key={linked + seed} of={linked} />
        ) : (
          <Logo key={seed} />
        )}
      </span>
    </button>
  )
}

export function Key({ children }: { children: ReactNode }) {
  return (
    <kbd className="key" aria-hidden="true">
      {children}
    </kbd>
  )
}

/** Seek strip of dot cells. Progress is quantised to 1/120, so it lights cell by cell. */
export function Seek({
  ratio,
  children,
}: {
  ratio: number
  children: ReactNode
}) {
  const p = Math.max(0, Math.min(1, Math.floor((ratio || 0) * 120) / 120))
  return (
    <span className="seek" style={{ '--p': p } as CSSProperties}>
      <i className="seek-lit" aria-hidden="true" />
      <i className="seek-head" aria-hidden="true" />
      {children}
    </span>
  )
}

/** Volume as 16 cells. */
export function Meter({
  level,
  fine,
  children,
}: {
  level: number
  /** not in sixteen steps */
  fine?: boolean
  children: ReactNode
}) {
  const all = fine ? 100 : 16
  const v = Math.max(0, Math.min(1, Math.round((level || 0) * all) / all))
  return (
    <span className="meter" style={{ '--v': v } as CSSProperties}>
      <i aria-hidden="true" />
      {children}
    </span>
  )
}

/** Hairline "+" registration marks in the four corners of the parent. */
export function Crosshairs() {
  return (
    <>
      {['tl', 'tr', 'bl', 'br'].map((c) => (
        <i key={c} className={'cross ' + c} aria-hidden="true" />
      ))}
    </>
  )
}

/** Pink registration marks on a layer of their own; the corner has none while the
    title is there. */
function Marks(at: { x: number; y: number; k: number; four: boolean }) {
  const { x, y, k, four } = at
  return (
    <svg viewBox="-100 -100 200 200" className="orbit-marks">
      {[-1, 1].map((v) =>
        [-1, 1]
          .slice(v < 0 && !four ? 1 : 0)
          .map((h) => (
            <path
              key={h + ',' + v}
              transform={`translate(${h * x} ${v * y}) scale(${k})`}
              d="M-4.4 -.2H-.7V.2H-4.4ZM.7 -.2H4.4V.2H.7ZM-.5 -1.1H.5V-.4H-.5ZM-.5 .4H.5V1.1H-.5Z"
            />
          )),
      )}
    </svg>
  )
}

/** Whoever has a page of their own can be pressed. */
export type Singer = { name: string; visit?: () => void }

/**
 * The cover half. In the split it is the real cover, edge to edge, with a
 * thin acid crosshair on its centre. In the 环盘视图 (see `ringMove`) it is the
 * whole window and the whole player: the cover, reprinted in violet, is a disc
 * that plays, pauses and changes tracks (dial.tsx); round it runs the position
 * in green, and round that the glitch ring (rings.tsx) with the line being sung
 * on its wall. The title and the artist hang in the corner where the console has
 * them, or lie on the wall like a record player's arm (name.tsx), and the queue lies behind the ring's right edge (tail.tsx). A
 * black strip runs along the top: the codes, then `tools` (loop, volume), then
 * the window's caption buttons. `children` is the `.art` section with the real
 * cover image.
 */
export function Plate({
  seed,
  codes,
  mark,
  tools,
  playing,
  position,
  duration,
  title,
  artist,
  artists,
  line,
  dial,
  tail,
  children,
}: {
  seed: string
  codes: ReactNode
  /** stands in the strip beside the codes */
  mark?: ReactNode
  tools: ReactNode
  playing: boolean
  position: number
  duration: number
  title: string
  artist: string
  artists?: Singer[]
  line?: Line
  dial: Transport
  /** what lies behind the ring (tail.tsx) */
  tail?: ReactNode
  children: ReactNode
}) {
  const ring = useRingView()
  const length = Number.isFinite(duration) && duration > 0 ? duration : 0
  const ratio = length ? Math.min(1, Math.max(0, position / length)) : 0
  const { aim, held, setAim } = useAim(ratio)
  const hand = useRef<Hand>({ turn: 0, held: false }).current
  const arm = useArm()
  return (
    <div className={'plate' + (playing ? ' live' : '')}>
      <Rings
        key={String(arm)}
        seed={hash(seed)}
        playing={playing}
        ratio={ratio}
        duration={length}
        aim={aim}
        line={line}
        hand={hand}
      />
      <div className="orbit">
        {children}
        {/* these stand in the ring's space; rings.tsx moves the eye */}
        {arm && <Arm title={title} artist={artist} artists={artists} />}
        <div
          className="orbit-plane"
          style={{ '--z': 0.1 } as CSSProperties}
          aria-hidden="true"
        >
          <Marks x={60} y={42} k={0.95} four={arm} />
        </div>
        <div
          className="orbit-plane far"
          style={{ '--z': 0.2 } as CSSProperties}
          aria-hidden="true"
        >
          <Marks x={94} y={28} k={1.25} four={arm} />
        </div>
        <Track
          ratio={aim ?? ratio}
          duration={length}
          aim={held}
          setAim={setAim}
          seek={length ? dial.seek : undefined}
          hand={hand}
          platter={dial.platter}
        />
        <Dial seed={hash(seed)} playing={playing} {...dial} />
        {held != null && (
          <b
            className="orbit-time"
            aria-hidden="true"
            data-t={clock(held * length)}
          />
        )}
      </div>
      {!arm && <Name title={title} artist={artist} artists={artists} />}
      {ring.open && tail}
      {/* the cover while it changes, or while the drums shake it */}
      <canvas className="slices" aria-hidden="true" />
      <i className="plate-x" aria-hidden="true" />
      {['tl', 'tr', 'bl', 'br'].map((c) => (
        <i key={c} className={'plate-pin ' + c} aria-hidden="true" />
      ))}
      <i className="plate-grain" aria-hidden="true" />
      <Halves key={'h' + seed} playing={playing} />
      <div className="plate-head">
        <div className="codes" aria-hidden="true">
          {codes}
        </div>
        <div className="plate-tools">
          {mark}
          <span className="plate-time" aria-hidden="true">
            <b data-t={clock((aim ?? ratio) * length)} />
            <small data-t={'/ ' + (length ? clock(length) : '--:--')} />
          </span>
          {ring.open && tools}
        </div>
      </div>
    </div>
  )
}

/** Stands after the title of a song that has a music video. */
export function MvMark() {
  return (
    <span className="mv" title={tr('有 MV')}>
      MV
    </span>
  )
}

/** A grid of cells that drop out one by one. Key it to replay. Absent when motion is off. */
export function Mosaic({
  seed,
  cols = 16,
  rows = 9,
  spread = 9,
  className,
}: {
  seed: number
  cols?: number
  rows?: number
  spread?: number
  className: string
}) {
  const [on] = useState(motionOn)
  const cells = useMemo(() => {
    let s = seed || 1
    return Array.from({ length: cols * rows }, () => {
      s = next(s)
      return { d: (s >>> 9) % spread, k: (s >>> 4) % 6 }
    })
  }, [seed, cols, rows, spread])
  if (!on) return null
  return (
    <div
      className={className}
      aria-hidden="true"
      style={{ '--cols': cols, '--rows': rows } as CSSProperties}
    >
      {cells.map((c, i) => (
        <i
          key={i}
          className={'m' + c.k}
          style={{ '--d': c.d } as CSSProperties}
        />
      ))}
    </div>
  )
}

export function Barcode({ seed, bars = 36 }: { seed: string; bars?: number }) {
  const { rects, width } = useMemo(() => {
    let s = hash(seed) || 1
    let x = 0
    const rects: ReactNode[] = []
    for (let i = 0; i < bars; i++) {
      s = next(s)
      const w = 1 + ((s >>> 11) % 3)
      if (i % 2 === 0)
        rects.push(<rect key={i} x={x} y={0} width={w} height={10} />)
      x += w
    }
    return { rects, width: x }
  }, [seed, bars])
  return (
    <svg
      className="barcode"
      viewBox={`0 0 ${width} 10`}
      preserveAspectRatio="none"
      shapeRendering="crispEdges"
      aria-hidden="true"
    >
      {/* twice, to go on for ever (beat.tsx) */}
      <g data-width={width}>
        {rects}
        <g transform={`translate(${width})`}>{rects}</g>
      </g>
    </svg>
  )
}

/** Telemetry column: hex lines derived from the track, scrolling a line at a time. */
export function DataRain({ seed }: { seed: string }) {
  const lines = useMemo(() => {
    let s = hash(seed) || 1
    return Array.from({ length: 12 }, (_, i) => {
      s = next(s)
      const a = hex(s >>> 3)
      const b = hex(next(s) >>> 7)
      return i % 3 === 0
        ? '0x' + a + b + ' >> ' + a.slice(0, 2)
        : i % 3 === 1
          ? b + '.' + a + ' :: ' + pad((s >>> 5) % 997, 3)
          : 'RX ' + a + ' ' + b.slice(0, 2) + '##'
    })
  }, [seed])
  return (
    <div className="rain" aria-hidden="true">
      <span>
        {[...lines, ...lines].map((t, i) => (
          <em key={i} data-t={t} />
        ))}
      </span>
    </div>
  )
}

/** Receiver and node joined by a line; dots run along it. */
export function Link() {
  return (
    <span className="link" aria-hidden="true">
      <Sprite name="phones" />
      <span className="link-line">
        <i />
        <i />
      </span>
      <Sprite name="tower" />
    </span>
  )
}

const GLYPHS = '#%&*<>/=+01ABCDEFXZ'
/** A code string that resolves left to right through random glyphs whenever it changes. */
export function useDecode(text: string) {
  const [shown, setShown] = useState(text)
  useEffect(() => {
    if (!motionOn()) {
      setShown(text)
      return
    }
    let step = 0
    const steps = 8
    const id = setInterval(() => {
      step++
      const done = Math.floor((text.length * step) / steps)
      setShown(
        step >= steps
          ? text
          : text
              .split('')
              .map((ch, i) =>
                i < done || ch === ' ' || ch === '·'
                  ? ch
                  : GLYPHS[(i * 7 + step * 13) % GLYPHS.length],
              )
              .join(''),
      )
      if (step >= steps) clearInterval(id)
    }, 40)
    return () => clearInterval(id)
  }, [text])
  return shown
}
/** Decoding text for aria-hidden chrome. It lives in data-t, so it never doubles real text. */
export function Decode({ text }: { text: string }) {
  return <em className="decode" data-t={useDecode(text)} />
}
