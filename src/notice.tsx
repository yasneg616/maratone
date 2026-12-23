import { tr } from './language'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react'
import { Heart, Plus, X } from 'lucide-react'
import { Cover } from './Cloud'
import { hash, motionOn, TALL } from './frame'
import { BOTH, F, IN, Moves, OUT, random, SLIDE, spring } from './moves'
import './notice.css'

/* What a song was put into, told from below: a bright square comes up, a black bar
   shoots out of it, and rows push both of them up. Like the notice of a level reached
   in Marathon, with pictures of our own made of square blocks. The same rows ask which
   playlist a song is to go on. */

/** What became of it. Nothing at all: nobody will ever say. */
export type Answer = { ok: boolean; why?: string } | undefined
export type Note = {
  /** a like, or a song for a playlist */
  kind: 'heart' | 'crate'
  /** put in, or taken out */
  on: boolean
  song: string
  list?: string
  /** how many there were before, where that is known */
  count?: number
  /** where it went, in small letters */
  where?: string
  sure: Promise<Answer>
  undo?: () => void
  /** the picker this comes out of */
  from?: From
}
type Kept = Note & { id: number; again: boolean }

/* ── the one that is up ── */
let now: Kept | undefined
let count = 0
const listeners = new Set<() => void>()
const set = (next: Kept | undefined) => {
  now = next
  for (const tell of listeners) tell()
}
const listen = (tell: () => void) => {
  listeners.add(tell)
  return () => void listeners.delete(tell)
}
export function notice(note: Note) {
  set({ ...note, id: ++count, again: !!now && !note.from })
  return count
}
/** Whoever could take it back is gone. */
export const settled = (id: number) =>
  now?.id === id && now.undo && set({ ...now, undo: undefined })
const gone = (id: number) => now?.id === id && set(undefined)

export function Notices() {
  const note = useSyncExternalStore(listen, () => now)
  return note && <Board key={note.id} note={note} />
}

/* ── pictures of square blocks ── */
const HEART = [
  '..###...###..',
  '.#####.#####.',
  '#############',
  '#############',
  '#############',
  '.###########.',
  '..#########..',
  '...#######...',
  '....#####....',
  '.....###.....',
  '......#......',
]
const inHeart = (i: number, j: number) => HEART[j]?.[i] === '#'
/** column, row, colour: lit at the upper left, dark along the right */
const heartCells = HEART.flatMap((row, j) =>
  [...row].flatMap((c, i): [number, number, string][] => {
    if (c !== '#') return []
    const lit = ((i === 2 || i === 3) && j === 2) || (i === 2 && j === 3)
    const edge = !inHeart(i + 1, j) || !inHeart(i, j + 1)
    return [[i, j, lit ? '#ffd3db' : edge ? '#b3123a' : '#ff2f55']]
  }),
)
const CRATE = [
  '##...........##',
  '###############',
  '###############',
  '####.......####',
  '###############',
  '###############',
  '###############',
]
const SIDE = 11
const PLUS = [
  [0, 1],
  [1, 0],
  [1, 1],
  [1, 2],
  [2, 1],
]
const MINUS = [
  [0, 1],
  [1, 1],
  [2, 1],
]
const ONE = [
  [5, -1],
  [4, 0],
  [5, 0],
  [5, 1],
  [5, 2],
  [4, 3],
  [5, 3],
  [6, 3],
]

/** A picture as eleven by eleven blocks. One that is not there is grey. */
function blocks(img?: HTMLImageElement | null) {
  const c = document.createElement('canvas')
  c.width = c.height = SIDE
  const x = c.getContext('2d')!
  x.fillStyle = '#80838c'
  x.fillRect(0, 0, SIDE, SIDE)
  if (img?.complete && img.naturalWidth) {
    const { naturalWidth: w, naturalHeight: h } = img
    const s = Math.min(w, h)
    x.imageSmoothingQuality = 'high'
    x.drawImage(img, (w - s) / 2, (h - s) / 2, s, s, 0, 0, SIDE, SIDE)
  }
  return c
}

/** A sheet of cells, with dots where nothing is. */
function cells(body: HTMLElement) {
  const c = body.querySelector('canvas')!
  const x = c.getContext('2d')!
  const W = body.clientWidth
  const H = body.clientHeight
  const d = Math.min(2, devicePixelRatio || 1)
  const u = H < 120 ? 7 : 9
  c.width = W * d
  c.height = H * d
  const cols = Math.ceil(W / u)
  const rows = Math.floor(H / u)
  const dot = (i: number, j: number, colour: string, k = 1) => {
    const w = (u - 1) * k
    const o = (u - 1 - w) / 2
    x.fillStyle = colour
    x.fillRect(i * u + o, j * u + o, w, w)
  }
  /** one block of a cover */
  const bit = (
    img: HTMLCanvasElement,
    a: number,
    b: number,
    i: number,
    j: number,
  ) => x.drawImage(img, a, b, 1, 1, i * u, j * u, u - 1, u - 1)
  return {
    u,
    rows,
    dot,
    bit,
    clear() {
      x.setTransform(d, 0, 0, d, 0, 0)
      x.imageSmoothingEnabled = false
      x.clearRect(0, 0, W, H)
      x.fillStyle = '#2b2d33'
      for (let i = 0; i < cols; i++)
        for (let j = 1; j < rows; j++)
          x.fillRect(i * u + u / 2 - 1, j * u + u / 2 - 1, 2, 2)
    },
    /** the rows of a cover that stand above `floor` */
    cover(img: HTMLCanvasElement, i: number, j: number, floor: number) {
      for (let b = 0; b < SIDE; b++)
        if (j + b < floor && j + b > -1)
          for (let a = 0; a < SIDE; a++) bit(img, a, b, i + a, j + b)
    },
    /** a square ring that runs out over the dots */
    ring(ci: number, cj: number, far: number, colour: string) {
      if (far < 0 || far > 72) return
      for (let i = 0; i < cols; i++)
        for (let j = 1; j < rows; j++) {
          const r = Math.max(Math.abs(i - ci), Math.abs(j - cj))
          if (r > far && r <= far + 2.4) dot(i, j, colour, 0.55)
        }
    },
  }
}
type Sheet = ReturnType<typeof cells>

/* ── how the board comes and goes ── */
const part = (el: Element, name: string) =>
  el.querySelector<HTMLElement>('.notice-' + name)
const parts = (el: Element, name: string) => [
  ...el.querySelectorAll<HTMLElement>('.notice-' + name),
]
const y = (n: number): Keyframe => ({ transform: `translateY(${n}px)` })
const still: Keyframe = { transform: 'none' }

/** With the console below, the play key must stay free: there it hangs from the top. */
const hangs = () => matchMedia(TALL).matches
/** All of its height `h` further up, with its edge: only what is below its place can
    be seen. */
const tucked = (h: number): Keyframe => ({
  transform: `translateY(${-h - 6}px)`,
  clipPath: `inset(${h + 6}px -5px -5px -5px)`,
})
const out: Keyframe = {
  transform: 'none',
  clipPath: 'inset(-5px -5px -5px -5px)',
}
/** How far up the head is out of sight. */
const above = (el: HTMLElement) =>
  -(el.getBoundingClientRect().y + part(el, 'head')!.offsetHeight + 10)
/** The head drops in from above, and one row after the other drops out from under what
    is over it. */
function drop(m: Moves, el: HTMLElement, rows: HTMLElement[], at = 40) {
  const free = { free: true }
  m.to(part(el, 'head'), y(above(el)), still, at, 210, spring(0.1), free)
  rows.forEach((row, k) =>
    m.to(
      row,
      tucked(row.offsetHeight),
      out,
      at + 190 + k * F * 0.8,
      rows.length > 1 ? 150 : 240,
      OUT,
      free,
    ),
  )
}

/** The head comes up from below on its own, the bar shoots out of the square, and the
    rows push both up to where they stay. */
function rise(m: Moves, el: HTMLElement, rows: HTMLElement[], at = 40) {
  const free = { free: true }
  m.to(
    part(el, 'bar'),
    { clipPath: 'inset(-5px 100% -5px 0px)' },
    { clipPath: 'inset(-5px -5px -5px 0px)' },
    at + 90,
    150,
    OUT,
    free,
  )
  m.print(part(el, 'said'), at + 170, 190, 8, free)
  if (hangs()) return drop(m, el, rows, at)
  const head = part(el, 'head')!
  const low = el.offsetHeight - head.offsetHeight
  m.key(
    head,
    [
      [at, y(el.offsetHeight + 60), OUT],
      [at + 130, y(low)],
      [at + 250, y(low), spring(0.1)],
      [at + 530, still],
    ],
    free,
  )
  rows.forEach((row, k) => {
    const t = at + 250 + k * F * 0.6
    m.to(row, y(low + 30), still, t, 290, spring(0.07), free)
  })
}
/** The rows go first, from the lowest, and the head goes last. */
function sink(m: Moves, el: HTMLElement, rows: HTMLElement[], at: number) {
  const fill = { fill: 'forwards' as const }
  if (hangs()) {
    // back behind the head, and up with it
    const all = rows.length > 1 ? part(el, 'shelves')! : rows[0]
    m.to(all, out, tucked(all.offsetHeight), at, 170, IN, fill)
    m.to(part(el, 'head'), still, y(above(el)), at + 130, 150, IN, fill)
    return
  }
  const away = el.offsetHeight + 60
  rows.forEach((row, k) =>
    m.to(row, still, y(away), at + (rows.length - 1 - k) * 22, 180, IN, fill),
  )
  m.to(part(el, 'head'), still, y(away), at + 110, 180, IN, fill)
}
/** The moment it counts: the square is white for two pictures and the number moves on. */
function tally(m: Moves, el: HTMLElement, at: number) {
  const [was, is] = el.querySelectorAll('.notice-number > *')
  const key = part(el, 'key')!
  m.to(was, still, { transform: 'translateY(-110%)' }, at, 170, 'steps(4)')
  m.to(is, { transform: 'translateY(110%)' }, still, at, 170, 'steps(4)')
  const white = { backgroundColor: '#ffffff' }
  m.to(key, white, white, at, F * 2, undefined, { fill: 'none' })
  m.key(key.querySelector('svg'), [
    [at, still, OUT],
    [at + F * 2, { transform: 'scale(1.35)' }, spring(0.3)],
    [at + 380, still],
  ])
}
function words(m: Moves, el: HTMLElement, undo: number) {
  const free = { free: true }
  m.print(el.querySelector('.notice-words b'), 520, 200, 8, free)
  m.print(el.querySelector('.notice-words span'), 640, 200, 8, free)
  m.print(part(el, 'undo'), undo, 150, 4)
}

/* ── the two pictures ── */
/** Blocks fall into a heart. Its lower half waits for the platform. */
function heartIn(m: Moves, g: Sheet, seed: number, gate: number) {
  const r = random(seed)
  const ox = 2
  const oy = Math.floor((g.rows - 11) / 2) + 1
  const ci = ox + 6
  const cj = oy + 5
  const beats = [1000, 1380]
  const [full] = beats
  const fall = heartCells.map(([i, j, colour]) => {
    // what is let go before the gate goes on falling while the rest waits
    const at =
      j > 4 ? 480 + (10 - j) * 22 + r() * 40 : gate + (4 - j) * 27 + r() * 80
    return { i, j, colour, at, till: at + 60 + (j + oy) * 8, free: j > 4 }
  })
  m.paint((held, waited) => {
    g.clear()
    const beat = beats
      .map((b) => Math.floor((held - b) / F))
      .find((f) => f >= 0 && f < 4)
    for (const b of beats)
      if (held >= b) g.ring(ci, cj, ((held - b) / F) * 3 + 4, '#6d2236')
    // full: for four pictures everything about it is the other way round
    if (held >= full && held < full + F * 4) {
      for (let i = 0; i < ox + 15; i++)
        for (let j = 0; j <= g.rows; j++)
          g.dot(i, j, inHeart(i - ox, j - oy) ? '#ffffff' : '#ff2f55')
      return
    }
    if (beat === 1 || beat === 2)
      for (const [i, j] of heartCells)
        for (const [a, b] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          if (!inHeart(i + a, j + b)) g.dot(ox + i + a, oy + j + b, '#ff2f55')
    // while it waits, a line runs up through the half that is missing
    if (waited > 250 && held <= gate) {
      const row = 4 - (Math.floor(waited / F / 2) % 7)
      for (const [i, j] of heartCells)
        if (j === row) g.dot(ox + i, oy + j, '#8a2540')
    }
    for (const { i, j, colour, at, till, free } of fall) {
      const t = free ? held + waited : held
      if (t < at) continue
      const k = Math.min(1, (t - at) / (till - at))
      const row = Math.floor(-2 + (j + oy + 2) * k * k + 0.001)
      const edge =
        !inHeart(i - 1, j) ||
        !inHeart(i + 1, j) ||
        !inHeart(i, j - 1) ||
        !inHeart(i, j + 1)
      if (row > 0 && !(beat === 0 && edge))
        g.dot(ox + i, row, t < till + F * 1.3 ? '#ffffff' : colour)
    }
    for (const b of beats) {
      const n = Math.floor((held - b) / F) - 1
      if (n < 0 || n > 8) continue
      for (let k = 0; k < 12; k++) {
        const a = ((k + 0.5) * Math.PI) / 6
        const d = 7 + n * (0.75 + (k % 3) * 0.3)
        const row = Math.round(cj + Math.sin(a) * d)
        if (row > 0)
          g.dot(
            Math.round(ci + Math.cos(a) * d * 1.15),
            row,
            n < 3 ? '#ffffff' : '#ff2f55',
            1 - n * 0.09,
          )
      }
    }
  })
  return beats[0]
}
/** The heart comes apart down its middle; `half`: what was there of it falls. */
function heartOut(
  m: Moves,
  g: Sheet,
  seed: number,
  crack: number,
  half = false,
) {
  const r = random(seed)
  const ox = 2
  const oy = Math.floor((g.rows - 11) / 2) + 1
  const zig = [0, 1, 0, -1, 0, 1, 1, 0, 0, 1, 0]
  const all = heartCells
    .filter(([, j]) => !half || j > 4)
    .map(([i, j, colour]) => ({
      i,
      j,
      colour,
      side: i < 6 + zig[j] ? -1 : 1,
      at: crack + 80 + (10 - j) * 14 + r() * 170,
    }))
  m.paint((t) => {
    g.clear()
    const apart = t < crack ? 0 : 1
    for (const { i, j, colour, side, at } of all) {
      const k = Math.max(0, Math.floor((t - at) / F))
      const row = oy + j + Math.floor(0.3 * k * k)
      if (row > g.rows) continue
      g.dot(
        ox + i + side * (apart + (k > 3 ? 1 : 0)),
        row,
        k ? '#8a2540' : apart && t < crack + 40 ? '#ffffff' : colour,
      )
    }
  })
}
type Pictures = {
  song: HTMLCanvasElement
  list?: HTMLCanvasElement
  acid: string
}
/** A crate of records, and the cover dropping into it. It hangs in the air until the
    platform has it. */
function crateIn(
  m: Moves,
  g: Sheet,
  seed: number,
  gate: number,
  { song, list, acid }: Pictures,
) {
  const start = 370
  const land = 900
  const r = random(seed)
  const dust = Array.from({ length: 10 }, (_, n) => [n % 2 ? 1 : -1, r(), r()])
  const floor = g.rows - 1
  const top = floor - 7
  m.paint((t, waited) => {
    g.clear()
    if (t < start) return
    const f = Math.floor((t - land) / F)
    const push = f < 0 ? 0 : f < 2 ? 1 : f === 2 ? -1 : 0
    const shown = Math.floor(((t - start) / F) * 1.6)
    if (f >= 0) g.ring(9, top + 3, f * 3 + 7, '#4d4f57')
    if (list && shown > 6)
      g.cover(
        list,
        4,
        top - Math.min(3, shown - 7) + (f >= 0 && f < 3 ? -1 : 0),
        top + push + 1,
      )
    const from = start + 160
    const q = Math.min(1, Math.max(0, (t - from) / (land - from)))
    const bob =
      waited > 250 && t <= gate ? Math.round(Math.sin(waited / 230)) : 0
    if (q > 0)
      g.cover(
        song,
        4,
        f >= 0 ? top - 5 + push : Math.floor(-12 + (top + 7) * q * q) + bob,
        top + push + 1,
      )
    crate(g, top, push, shown, t < start + F * 2 || f === 0)
    if (f >= 0 && f < 8)
      for (const [side, a, b] of dust)
        g.dot(
          Math.round(9 + side * (8.5 + f * (0.4 + a))),
          Math.round(floor - f * b * 0.9),
          '#e4e5e8',
          0.9 - f * 0.1,
        )
    const p = Math.floor((t - land - 40) / F)
    if (p >= 0)
      for (const [i, j] of [...PLUS, ...ONE])
        g.dot(18 + i, top + 1 - Math.min(5, p) + j, p < 2 ? '#ffffff' : acid)
  })
  return land
}
function crate(
  g: Sheet,
  top: number,
  push: number,
  shown: number,
  white: boolean,
) {
  CRATE.forEach((row, j) => {
    if (6 - j > shown || top + j + push > g.rows) return
    ;[...row].forEach((c, i) => {
      if (c === '#')
        g.dot(
          2 + i,
          top + j + push,
          white ? '#ffffff' : j === 6 ? '#8d909a' : '#e4e5e8',
        )
    })
  })
}
/** The cover leaves the crate the way it came, or falls to pieces above it. */
function crateOut(
  m: Moves,
  g: Sheet,
  seed: number,
  lift: number,
  { song, list }: Pictures,
  broken = false,
) {
  const floor = g.rows - 1
  const top = floor - 7
  const r = random(seed)
  const pieces = Array.from({ length: SIDE * SIDE }, (_, n) => ({
    i: n % SIDE,
    j: Math.floor(n / SIDE),
    at: lift + r() * 260,
  }))
  m.paint((t) => {
    g.clear()
    const f = Math.floor((t - lift) / F)
    const push = f === 0 || f === 1 ? 1 : 0
    if (list) g.cover(list, 4, top - 3, top + push + 1)
    if (broken)
      for (const { i, j, at } of pieces) {
        const k = Math.max(0, Math.floor((t - at) / F))
        const row = top - 8 + j + Math.floor(0.3 * k * k)
        if (row > 0 && row <= g.rows) g.bit(song, i, j, 4 + i, row)
      }
    else
      g.cover(
        song,
        4,
        f < 0 ? top - 5 : top - 5 - Math.floor(0.35 * f * f),
        top + push + 1,
      )
    crate(g, top, push, 9, f === 0)
    const p = Math.floor((t - lift - 40) / F)
    if (!broken && p >= 0)
      for (const [i, j] of [...MINUS, ...ONE])
        g.dot(
          18 + i,
          top - 4 + Math.min(5, p) + j,
          p < 2 ? '#ffffff' : '#80838c',
        )
  })
}

/* ── the board ── */
const heads = {
  heart: {
    in: ['红心达到 {n} 首！', '已加入红心！', '红心没有加上'],
    out: ['红心剩下 {n} 首', '已取消红心', '红心没有取消'],
  },
  crate: {
    in: ['「{name}」达到 {n} 首！', '已加入「{name}」！', '没有加进「{name}」'],
    out: [
      '「{name}」剩下 {n} 首',
      '已从「{name}」拿掉',
      '没有从「{name}」拿掉',
    ],
  },
}
/** The name gives way when there is no room for all of it, the number never does. */
function Said({ note, failed }: { note: Note; failed: boolean }) {
  const { count, on } = note
  const texts = heads[note.kind][on ? 'in' : 'out']
  const text = tr(texts[failed ? 2 : count === undefined ? 1 : 0])
  return (
    <b className="notice-said">
      {text.split(/(\{name\}|\{n\})/).map((t, i) =>
        t === '{name}' ? (
          <span className="notice-name" key={i}>
            {note.list}
          </span>
        ) : t === '{n}' ? (
          <span className="notice-number" key={i}>
            <i aria-hidden="true" data-t={count} />
            <span>{Math.max(0, count! + (on ? 1 : -1))}</span>
          </span>
        ) : (
          t && <span key={i}>{t}</span>
        ),
      )}
    </b>
  )
}

const STAY = 2100
function Board({ note }: { note: Kept }) {
  const { kind, on, id } = note
  const root = useRef<HTMLDivElement>(null)
  const moves = useRef<Moves>(undefined)
  const pointed = useRef(false)
  /** when it goes, once that can be said */
  const out = useRef(0)
  const [answer, setAnswer] = useState<{ ok: boolean; why?: string }>()
  const failed = answer?.ok === false
  /** put away while the platform is still thinking: only a refusal brings it back */
  const [aside, setAside] = useState(false)
  const seed = hash(note.song + (note.list || ''))
  const done = () => gone(id)

  function begin(
    build: (m: Moves, el: HTMLElement, body: HTMLElement) => number[],
  ) {
    const el = root.current!
    moves.current?.stop()
    clear(el)
    const m = (moves.current = new Moves())
    const rests = build(m, el, part(el, 'body')!)
    if (!motionOn()) m.only(rests)
    return m
  }
  function pictures(el: HTMLElement): Pictures {
    return {
      song: blocks(document.querySelector<HTMLImageElement>('.art img')),
      list: note.from?.cover ? blocks(note.from.cover) : undefined,
      acid: getComputedStyle(el).getPropertyValue('--acid'),
    }
  }
  const shots = useRef<Pictures>(undefined)

  useLayoutEffect(() => {
    let said: { is: Answer } | undefined
    let left = false
    note.sure
      .catch((): Answer => ({ ok: false }))
      .then((is) => {
        said = { is }
        if (!left && is?.ok) setAnswer(is)
      })
    // a refusal is shown when the picture has come to where it would be decided
    let refused = false
    const sure = () => {
      if (!said) return false
      if (said.is?.ok) return true
      if (!refused) {
        refused = true
        const { is } = said
        queueMicrotask(() => {
          if (left) return
          if (is) return setAnswer(is)
          begin((m, el, body) => {
            sink(m, el, [body], 0)
            return []
          }).play(done)
        })
      }
      return false
    }
    const GATE = kind === 'crate' && on ? 690 : 600
    begin((m, el, body) => {
      const g = cells(body)
      const pic = (shots.current = pictures(el))
      let count = 640
      if (kind === 'heart') {
        if (on) count = heartIn(m, g, seed, GATE)
        else heartOut(m, g, seed, count)
      } else if (on) count = crateIn(m, g, seed, GATE, pic)
      else crateOut(m, g, seed, count, pic)
      if (note.from) turn(m, el, body, note.from, g)
      else rise(m, el, [body])
      tally(m, el, count)
      words(m, el, count + 100)
      const leave = (out.current = count + STAY)
      sink(m, el, [body], leave)
      m.gate(GATE, sure)
      m.gate(leave, () => !pointed.current)
      return [GATE, leave]
    }).play(done, note.again ? 470 : 0)
    return () => {
      left = true
      moves.current?.stop()
    }
  }, [])

  useEffect(() => {
    if (aside && answer?.ok) done()
  }, [aside, answer])
  // it was not taken: the picture falls to pieces, and there is time to read why
  useLayoutEffect(() => {
    if (!failed) return
    setAside(false)
    out.current = 4200
    begin((m, el, body) => {
      const g = cells(body)
      if (kind === 'heart') heartOut(m, g, seed, on ? 0 : 1e9, on)
      else crateOut(m, g, seed, on ? 0 : 1e9, shots.current!, on)
      m.print(part(el, 'said'), 0, 200, 8)
      m.print(el.querySelector('.notice-words span'), 90, 240, 10)
      sink(m, el, [body], out.current)
      m.gate(out.current, () => !pointed.current)
      return [out.current]
    }).play(done)
  }, [failed])

  return (
    <div className="notice-layer">
      <div
        ref={root}
        className={
          'notice notice-' +
          kind +
          (kind === 'heart' ? ' notice-red' : '') +
          (failed || !on ? ' notice-off' : '') +
          (aside ? ' notice-aside' : '')
        }
        // moved over it, not left lying where it came up
        onPointerMove={(e) => {
          if (e.pointerType === 'mouse') pointed.current = true
        }}
        onPointerLeave={() => (pointed.current = false)}
        onFocus={() => (pointed.current = true)}
        onBlur={() => (pointed.current = false)}
        // a press on it sends it away
        onClick={() => {
          if (!answer) return setAside(true)
          pointed.current = false
          moves.current?.skip(out.current)
        }}
      >
        <div className="notice-head" role="status" aria-busy={!answer}>
          <i className="notice-key" aria-hidden="true">
            {kind === 'heart' ? <Heart fill="currentColor" /> : <Plus />}
          </i>
          <div className="notice-bar">
            <Said note={note} failed={failed} />
          </div>
        </div>
        <div className="notice-body">
          <canvas aria-hidden="true" />
          <div className="notice-words">
            <b>{note.song}</b>
            <span>
              {failed
                ? answer.why || tr('平台没有确认，请稍后再试')
                : note.where}
            </span>
          </div>
          {note.undo && !failed && (
            <button
              className="notice-undo"
              disabled={!answer}
              onClick={(e) => {
                e.stopPropagation()
                note.undo!()
              }}
            >
              {tr('撤销')}
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

/* ── which playlist ── */
export type Shelf = {
  id: string | number
  name: string
  count: number
  cover?: string
  /** kept by the player, not by a platform */
  local?: boolean
  /** the song is on it already */
  has?: boolean
}
/** What the picker leaves behind for the notice that comes out of it. */
export type From = {
  board: HTMLElement
  scroll: number
  index: number
  row: DOMRect
  head: DOMRect
  cover?: HTMLImageElement | null
}

/** What the picker left has played its part. */
const clear = (el: HTMLElement) => {
  for (const old of el.parentElement!.querySelectorAll('.notice-left'))
    old.remove()
}
/** The row that was pressed grows into the picture, the others are cut off, and the
    head comes down to it. */
function turn(
  m: Moves,
  el: HTMLElement,
  body: HTMLElement,
  from: From,
  g: Sheet,
) {
  const old = from.board
  old.classList.add('notice-left')
  el.before(old)
  const list = part(old, 'rows')
  if (list) list.scrollTop = from.scroll
  const to = body.getBoundingClientRect()
  const { row } = from
  const rows = parts(old, 'row')
  const pressed = rows[from.index]
  rows.forEach((r, k) => {
    if (k !== from.index)
      m.to(
        r,
        { clipPath: 'inset(0)' },
        { clipPath: 'inset(0 0 0 100%)' },
        30 + Math.min(6, Math.abs(k - from.index)) * 28,
        130,
        'steps(4)',
      )
  })
  const up = row.y - to.y
  const cut = to.height - row.height
  const small = {
    transform: `translateY(${up}px)`,
    clipPath: `inset(0 0 ${cut}px 0)`,
  }
  m.key(body, [
    [0, small],
    [90, small, SLIDE],
    [350, { transform: 'none', clipPath: 'inset(0 0 0px 0)' }],
  ])
  // its thumbnail shrinks into the crate, its words are wiped away
  if (pressed) {
    const ghost = pressed.cloneNode(true) as HTMLElement
    ghost.classList.add('notice-ghost', 'notice-left')
    ghost.style.height = row.height + 'px'
    body.append(ghost)
    pressed.style.visibility = 'hidden'
    const h = row.height
    m.to(
      part(ghost, 'text') || ghost.querySelector('input'),
      { clipPath: 'inset(0)' },
      { clipPath: 'inset(0 0 0 100%)' },
      40,
      110,
      'steps(4)',
      { fill: 'both' },
    )
    const top = g.rows - 8
    const x = 9.5 * g.u - h / 2
    const down = (top + 3.5) * g.u - h / 2
    m.key(part(ghost, 'thumb'), [
      [0, still, OUT],
      [60, { transform: 'scale(.88)' }, BOTH],
      [
        370,
        {
          transform: `translate(${x}px,${down}px) scale(${(15 * g.u) / h},${(7 * g.u) / h})`,
          opacity: 1,
        },
        'steps(1)',
      ],
      [380, { opacity: 0 }],
    ])
    m.to(ghost, { visibility: 'visible' }, { visibility: 'hidden' }, 379, 1)
  }
  const head = part(el, 'head')!
  const over = from.head.y - head.getBoundingClientRect().y
  part(old, 'head')!.style.visibility = 'hidden'
  m.key(head, [
    [0, y(over)],
    [90, y(over), SLIDE],
    [350, still],
  ])
  const asked = part(old, 'said')!.cloneNode(true) as HTMLElement
  asked.classList.add('notice-asked', 'notice-left')
  part(el, 'bar')!.append(asked)
  m.to(
    asked,
    { clipPath: 'inset(0)' },
    { clipPath: 'inset(0 0 0 100%)' },
    40,
    130,
    'steps(5)',
  )
  m.print(part(el, 'said'), 260, 220, 9)
  m.to(old, { visibility: 'visible' }, { visibility: 'hidden' }, 259, 1)
  m.paint((t) => t > 380 && clear(el))
}

let shut: (() => void) | undefined
/** What the ＋ does while the picker is open. */
export const shutPicker = () => shut?.()

export function Picker({
  shelves,
  reading,
  pick,
  create,
  close,
}: {
  shelves: Shelf[]
  /** more may come */
  reading?: boolean
  pick: (shelf: Shelf, from: From) => void
  create: (name: string, from: From) => void
  close: () => void
}) {
  const root = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const [naming, setNaming] = useState(!shelves.length && !reading)
  const [moving, setMoving] = useState(motionOn)

  /** The rows that can be seen, and the one that stays at the foot. */
  const seen = () => {
    const box = list.current!.getBoundingClientRect()
    return parts(root.current!, 'row').filter((row) => {
      const r = row.getBoundingClientRect()
      return (
        !list.current!.contains(row) || (r.bottom > box.y && r.y < box.bottom)
      )
    })
  }
  useLayoutEffect(() => {
    const el = root.current!
    const back = document.activeElement as HTMLElement | null
    // it stands where the last notice may still be
    if (now) gone(now.id)
    el.focus({ preventScroll: true })
    const m = new Moves()
    if (motionOn()) {
      const rows = seen()
      for (const row of parts(el, 'row'))
        if (!rows.includes(row)) row.style.visibility = 'hidden'
      rise(m, el, rows)
      m.play(() => {
        m.stop()
        for (const row of parts(el, 'row')) row.style.visibility = ''
        setMoving(false)
      })
    }
    let leaving = false
    const leave = () => {
      if (leaving) return
      leaving = true
      if (!motionOn()) return close()
      m.stop()
      el.inert = true
      // the list goes as one, scrolled as it is
      sink(m, el, [list.current!, part(el, 'new')!], 0)
      m.play(close)
    }
    shut = leave
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      e.preventDefault()
      e.stopPropagation()
      leave()
    }
    const press = (e: PointerEvent) => {
      const at = e.target as Element
      // the ＋ that opened it closes it by itself
      if (!el.contains(at) && !at.closest('.keep[aria-expanded="true"]'))
        leave()
    }
    window.addEventListener('keydown', key, true)
    window.addEventListener('pointerdown', press, true)
    return () => {
      shut = undefined
      m.stop()
      if (el.contains(document.activeElement))
        back?.focus({ preventScroll: true })
      window.removeEventListener('keydown', key, true)
      window.removeEventListener('pointerdown', press, true)
    }
  }, [])
  // all of them were read, and there are none
  useEffect(() => {
    if (!shelves.length && !reading) setNaming(true)
  }, [shelves.length, reading])

  function from(row: Element): From {
    const el = root.current!
    const board = el.cloneNode(true) as HTMLElement
    board.inert = true
    board.removeAttribute('role')
    board.setAttribute('aria-hidden', 'true')
    return {
      board,
      scroll: list.current!.scrollTop,
      index: parts(el, 'row').indexOf(row as HTMLElement),
      row: row.getBoundingClientRect(),
      head: part(el, 'head')!.getBoundingClientRect(),
      cover: row.querySelector('img'),
    }
  }
  return (
    <div
      ref={root}
      className={'notice notice-pick' + (moving ? ' notice-moving' : '')}
      role="dialog"
      aria-label={tr('加到哪张歌单？')}
      tabIndex={-1}
    >
      <div className="notice-head">
        <i className="notice-key" aria-hidden="true">
          <Plus />
        </i>
        <div className="notice-bar">
          <b className="notice-said">
            <span className="notice-name">{tr('加到哪张歌单？')}</span>
          </b>
          <button
            data-back=""
            className="notice-shut"
            aria-label={tr('关闭歌单选择')}
            onClick={shutPicker}
          >
            <X />
          </button>
        </div>
      </div>
      <div className="notice-shelves">
        <div className="notice-rows" ref={list}>
          {shelves.map((s) => (
            <button
              key={(s.local ? 'l' : 'p') + s.id}
              className={'notice-row' + (s.local ? '' : ' notice-far')}
              disabled={s.has}
              onClick={(e) => pick(s, from(e.currentTarget))}
            >
              <span className="notice-thumb">
                <Cover url={s.cover} />
              </span>
              <span className="notice-text">
                <b>{s.name}</b>
                <small>
                  {s.has
                    ? tr('这首歌已经在里面了')
                    : s.count +
                      ' ' +
                      tr('首') +
                      (s.local ? ' · ' + tr('本机') : '')}
                </small>
              </span>
            </button>
          ))}
          {reading && !shelves.length && (
            <p className="notice-row notice-reading">{tr('正在读取歌单…')}</p>
          )}
        </div>
        {naming ? (
          <form
            className="notice-row notice-new"
            onSubmit={(e) => {
              e.preventDefault()
              const name = String(
                new FormData(e.currentTarget).get('name') || '',
              ).trim()
              if (name) create(name, from(e.currentTarget))
            }}
          >
            <span className="notice-thumb">
              <Plus />
            </span>
            <input
              name="name"
              required
              autoFocus
              maxLength={40}
              placeholder={tr('歌单名')}
              aria-label={tr('歌单名')}
            />
            <button>{tr('新建并加入')}</button>
          </form>
        ) : (
          <button
            className="notice-row notice-new"
            onClick={() => setNaming(true)}
          >
            <span className="notice-thumb">
              <Plus />
            </span>
            <span className="notice-text">
              <b>{tr('新建歌单')}</b>
              <small>{tr('建在本机，放进这首歌')}</small>
            </span>
          </button>
        )}
      </div>
    </div>
  )
}

/** The heart in the row of the artist, as it is pressed: it gives, and eight sparks
    leave it when it is set. */
export function pop(button: HTMLElement | null, on: boolean) {
  const icon = button?.querySelector('svg')
  if (!icon || !motionOn()) return
  icon.animate(
    [
      { transform: 'none', easing: OUT },
      {
        transform: `scale(${on ? 0.65 : 1.2})`,
        offset: 1 / 7,
        easing: spring(0.35),
      },
      { transform: 'none' },
    ],
    420,
  )
  if (!on) return
  // for four pictures the other way round, as the big one will be
  const red = { backgroundColor: '#ff2f55' }
  const white = { color: '#ffffff' }
  button!.animate([red, red], F * 4)
  icon.animate([white, white], F * 4)
  const { x, y, width, height } = icon.getBoundingClientRect()
  for (let k = 0; k < 8; k++) {
    const dx = [0, 1, 1, 1, 0, -1, -1, -1][k]
    const dy = [-1, -1, 0, 1, 1, 1, 0, -1][k]
    const spark = document.createElement('i')
    spark.className = 'notice-spark'
    spark.style.left = x + width / 2 - 3 + 'px'
    spark.style.top = y + height / 2 - 3 + 'px'
    document.body.append(spark)
    spark
      .animate(
        [
          {
            transform: `translate(${dx * 12}px,${dy * 12}px)`,
            easing: 'steps(4)',
          },
          { transform: `translate(${dx * 30}px,${dy * 30}px)` },
        ],
        { delay: 60, duration: 230 },
      )
      .finished.finally(() => spark.remove())
  }
}
