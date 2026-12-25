import { useEffect, useRef, useState } from 'react'
import { channels, hash, motionOn, pad, rng, type Channel } from './frame'
import { LOGO, marks } from './marks'
import { useChoice } from './store'

/* The start of the player: our mark in torn slices, the card of the node, its
   map pushing in under nested frames, the screen filled with one colour, a snake
   of dot matrix over it, and a wipe in the platform's colour with the player
   right behind. It was made for our own skin of DeepSeek Harness (zone-intro.js,
   MIT); the marks, names, map markers, colours and the upright layout are for
   here. Every picture is drawn from the time alone, so it can be stopped and
   looked at: `openingAt` below. */

/** Seconds. The timing was taken picture by picture from footage at 60 fps. */
const AT = {
  logo: 0.12,
  signature: 0.78,
  title: 2.65,
  map: 3.08,
  push: 3.54,
  marks: 3.72,
  jump: 5.2,
  solid: 5.55,
  hide: 7.5,
  snake: 8.1,
  dissolve: 8.83,
  wipe: 9.03,
  reveal: 9.07,
  clear: 10.85,
  end: 11,
}
/** how long the snake, the wipe and the player behind it are on their way */
const SNAKE = 0.63
const WIPE = 0.5
const SWEEP = 0.6
/** a slow push, then three hard cuts nearer: seconds after `jump`, and how near */
const JUMPS = [
  [0, 1.9],
  [0.18, 2.65],
  [0.28, 3.8],
]
const FIELD = '#1b22d8'
const INK = '#c4ef1c'
const LINE = '#8be35c'
const TIME = '#ff3b30'
const WHITE = '#e8ecff'
/** the player before it is there: the console in green, the cover in grey */
const CONSOLE = '#43e06b'
const SERIF = "'Times New Roman', 'Noto Serif', 'Liberation Serif', serif"
const MONO = "'Relay Mono', Consolas, monospace"
const TALL = "'Relay Tall', 'Bahnschrift Condensed', sans-serif"
const NAMES: Record<Channel, string> = {
  cloud: 'NETEASE',
  qq: 'QQ MUSIC',
  kugou: 'KUGOU',
  spotify: 'SPOTIFY',
  apple: 'APPLE MUSIC',
}
/** M A R A T O N E, 85 by 84 units each and 105 apart */
const LETTERS = [
  'M0 5h26l17 30 17-30h26v84H59V52L48 70H38L27 52v37H0V5Z',
  'M18 5h49l18 17v67H57V66H28v23H0V22L18 5Zm10 18v25h29V23H28Z',
  'M0 5h68l17 17v26L73 58l13 31H56L45 61H28v28H0V5Zm28 18v20h29V23H28Z',
  'M18 5h49l18 17v67H57V66H28v23H0V22L18 5Zm10 18v25h29V23H28Z',
  'M0 5h85v18H57v66H28V23H0V5Z',
  'M18 5h49l18 17v50L67 89H18L0 72V22L18 5Zm10 18v48h29V23H28Z',
  'M0 5h28l29 42V5h28v84H57L28 47v42H0V5Z',
  'M0 5h85v18H28v14h46v18H28v17h57v17H0V5Z',
]
const SECOND = 'TERMINAL'

type Rect = { x: number; y: number; w: number; h: number }
type Map = {
  key: string
  cols: number
  rows: number
  cell: number
  on: Uint8Array
  order: Float32Array
  x: number
  y: number
  picture: HTMLCanvasElement
}
type Path = Rect & {
  k: number
  row: number
  on: number
  white: number
  wipe: number
  reveal: number
}
type Break = {
  key: string
  path: Path[]
  bits: (Rect & { clear: number })[]
  left: (Rect & { black: boolean; from: number; until: number })[]
}
type Scene = {
  source: Channel
  seed: number
  now: Date
  dpr: number
  /** what the platform is painted with, also when somebody chose it */
  colour: string
  /** where the cover is, in parts of the window */
  cover: [number, number, number, number]
  glow: boolean
  map?: Map
  broken?: Break
  mosaic?: { key: string; dark: HTMLCanvasElement; flash: HTMLCanvasElement }
  tiles: Record<string, CanvasPattern>
  small?: HTMLCanvasElement
  halo?: HTMLCanvasElement
}

const clamp = (x: number) => Math.min(1, Math.max(0, x))
const part = (t: number, from: number, to: number) =>
  clamp((t - from) / (to - from))
const slow = (p: number) => 1 - (1 - p) ** 3
/** 0..1 for a place, always the same one */
function chance(a: number, b = 0) {
  let h =
    Math.imul(a ^ 0x9e3779b9, 0x85ebca6b) ^
    Math.imul(b + 0x632be5ab, 0xc2b2ae35)
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d)
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39)
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296
}
function noise(seed: number, x: number, y: number) {
  const i = Math.floor(x)
  const j = Math.floor(y)
  const ease = (v: number) => v * v * (3 - 2 * v)
  const at = (a: number, b: number) =>
    chance(seed + Math.imul(a, 374761393), Math.imul(b, 668265263))
  const a = at(i, j)
  const b = at(i + 1, j)
  const c = at(i, j + 1)
  const u = ease(x - i)
  const v = ease(y - j)
  return a + (b - a) * u + (c - a) * v + (a - b - c + at(i + 1, j + 1)) * u * v
}
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
function mix(a: string, b: string, k: number) {
  const to = rgb(b)
  return `rgb(${rgb(a).map((v, i) => Math.round(v + (to[i] - v) * k))})`
}
/** The side that lengths are measured by: the height, or less of it upright. */
const side = (W: number, H: number) => Math.min(H, W * 1.4)
/** One pixel of the 1280 x 720 this was drawn for. */
const unit = (W: number, H: number) =>
  Math.min(W / (H > W ? 560 : 1280), H / 720)
function sheet(w: number, h: number) {
  const c = document.createElement('canvas')
  c.width = Math.max(1, Math.round(w))
  c.height = Math.max(1, Math.round(h))
  return c
}

function scene(source: Channel, dpr: number): Scene {
  const n = channels[source]
  return {
    source,
    seed: hash('MARATONE ' + n.node),
    now: new Date(),
    dpr,
    colour: n.color,
    cover: [0.5, 0, 0.5, 1],
    glow: true,
    tiles: {},
  }
}

/** The node's own island, and the cell of it that the camera ends on. */
function mapOf(S: Scene, W: number, H: number) {
  const key = W + 'x' + H
  if (S.map?.key === key) return S.map
  const cell = Math.max(W, H) / 46
  const cols = Math.ceil(W / cell)
  const rows = Math.ceil(H / cell) + 1
  const on = new Uint8Array(cols * rows)
  const order = new Float32Array(cols * rows)
  const px = 12
  const picture = sheet(cols * px, rows * px)
  const g = picture.getContext('2d')!
  const dark = mix(FIELD, '#000000', 0.38)
  let best = Infinity
  let x = cols / 2
  let y = rows / 2
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const at = j * cols + i
      const r = Math.hypot(
        ((i + 0.5) / cols - 0.5) / 0.37,
        ((j + 0.5) / rows - 0.5) / 0.49,
      )
      order[at] =
        chance(S.seed + (i >> 2) * 31, (j >> 2) * 17) * 0.7 +
        chance(i, j + S.seed) * 0.3
      if (
        0.62 * noise(S.seed, i / 6, j / 6) +
          0.38 * noise(S.seed ^ 0x5bd1e995, i / 2.6, j / 2.6) -
          r * 0.55 +
          (r < 0.22 ? 0.3 : 0) <=
        -0.02
      )
        continue
      on[at] = 1
      g.fillStyle = FIELD
      g.fillRect(i * px, j * px, px, px)
      g.fillStyle = dark
      for (let b = 1; b < px; b += 4)
        for (let a = 1; a < px; a += 4) g.fillRect(i * px + a, j * px + b, 2, 2)
      const far = Math.hypot(i + 0.5 - cols / 2, j + 0.5 - rows * 0.47)
      if (far < best) {
        best = far
        x = i + 0.5
        y = j + 0.5
      }
    }
  return (S.map = {
    key,
    cols,
    rows,
    cell,
    on,
    order,
    x: x * cell,
    y: y * cell,
    picture,
  })
}

/** Row by row, there and back again: which piece of the screen turns when. */
function breakOf(S: Scene, W: number, H: number) {
  const key = W + 'x' + H
  if (S.broken?.key === key) return S.broken
  const seed = S.seed ^ 0x27d4eb2f
  const rows = H > W ? 5 : 3
  const u = H / rows / 2
  const units = W / u
  const path: Path[] = []
  for (let row = 0; row < rows; row++) {
    const y = Math.round((row * H) / rows)
    const h = Math.round(((row + 1) * H) / rows) - y
    for (let a = 0, n = 0; units - a > 1e-6; n++) {
      const pick = chance(seed + row * 31, n * 7 + 1)
      const size = pick < 0.35 ? 1 : pick < 0.65 ? 2 : pick < 0.9 ? 3 : 5
      const left = units - a
      const long = n >= 3 || left < size + 1 ? left : size
      const x = Math.round(a * u)
      const to = left - long < 1e-6 ? W : Math.round((a + long) * u)
      const rect = { x: row % 2 ? W - to : x, y, w: to - x, h }
      path.push({ ...rect, k: 0, row, on: 0, white: 0, wipe: 0, reveal: 0 })
      a += long
    }
  }
  const N = path.length
  const step = SNAKE / N
  path.forEach((c, k) => {
    c.k = k
    c.on = AT.snake + k * step
    c.white = c.on + step * (k === N - 1 ? 1.1 : 0.75)
    c.wipe = AT.wipe + (k / N) * WIPE
    c.reveal = AT.reveal + (k / N) * SWEEP
  })
  const owner = (x: number, y: number) =>
    path.find((c) => x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h) ??
    path[N - 1]
  // it crumbles from below, in short runs
  const bit = u / 2
  const lines = rows * 4
  const cols = Math.ceil(W / bit)
  const bits: Break['bits'] = []
  const left: Break['left'] = []
  for (let j = 0; j < lines; j++) {
    const y = Math.round(j * bit)
    const h = Math.round((j + 1) * bit) - y
    for (let i = 0; i < cols;) {
      const run = 1 + Math.floor(chance(seed + j * 53, i) * 4)
      const x = Math.round(i * bit)
      bits.push({
        x,
        y,
        w: Math.min(W, Math.round((i + run) * bit)) - x,
        h,
        clear:
          AT.dissolve +
          (1 - (y + h / 2) / H) * 0.13 +
          chance(seed + i, j * 11) * 0.06,
      })
      i += run
    }
    // and the wipe leaves crosses behind, in clumps
    for (let i = 0; i < cols; i++) {
      if (
        noise(seed ^ 0x51ed, i / 2.2, j / 2.2) * 0.75 +
          chance(seed + i * 131, j * 17 + 5) * 0.25 <
        0.56
      )
        continue
      const x = Math.round(i * bit)
      const w = Math.min(W, Math.round((i + 1) * bit)) - x
      const from = Math.max(
        owner(x, y + h / 2).reveal,
        owner(x + w - 1, y + h / 2).reveal,
      )
      const q = chance(seed + j * 7, i * 29)
      left.push({
        x,
        y,
        w,
        h,
        black: chance(seed + i, j * 3 + 1) < 0.22,
        from,
        until:
          q < 0.2
            ? Math.min(AT.clear, from + 0.3 + q * 3)
            : AT.clear - 0.06 + chance(seed + i * 3, j) * 0.12,
      })
    }
  }
  return (S.broken = { key, path, bits, left })
}

/** The dot matrix that the snake is made of, and the same one lit up. */
function mosaicOf(S: Scene, W: number, H: number) {
  const key = W + 'x' + H + '@' + S.dpr
  if (S.mosaic?.key === key) return S.mosaic
  const seed = S.seed ^ 0x6a09e667
  const p = Math.max(5, side(W, H) / 80)
  const cols = Math.ceil(W / p)
  const rows = Math.ceil(H / p)
  // 1: crosses on navy, 2: nearly black
  const kind = new Uint8Array(cols * rows)
  for (let n = 0; n < Math.round((cols * rows) / 200); n++) {
    const w = 4 + Math.floor(chance(seed + n, 1) * 11)
    const h = 3 + Math.floor(chance(seed + n, 2) * 9)
    const x = Math.floor(chance(seed + n, 3) * cols) - 2
    const y = Math.floor(chance(seed + n, 4) * rows) - 2
    const k = chance(seed + n, 5) < 0.74 ? 1 : 2
    for (let j = Math.max(0, y); j < Math.min(rows, y + h); j++)
      kind.fill(k, j * cols + Math.max(0, x), j * cols + Math.min(cols, x + w))
  }
  const draw = (
    [base, navy, empty, cross, blot]: string[],
    [mixed, shades]: [string, number[]],
  ) => {
    const c = sheet(W * S.dpr, H * S.dpr)
    const g = c.getContext('2d')!
    g.scale(S.dpr, S.dpr)
    g.fillStyle = base
    g.fillRect(0, 0, W, H)
    const dots = shades.map(() => new Path2D())
    const xs = new Path2D()
    const few = new Path2D()
    const r = p * 0.4
    const a = p * 0.23
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const x = i * p + p / 2
        const y = j * p + p / 2
        const k = kind[j * cols + i]
        if (!k) {
          const shade =
            noise(seed, i / 7, j / 7) * 0.75 + chance(i + seed, j) * 0.25 - 0.3
          const d = dots[Math.min(3, Math.floor(Math.max(0, shade) * 7))]
          d.moveTo(x + r, y)
          d.arc(x, y, r, 0, Math.PI * 2)
          continue
        }
        g.fillStyle = k === 1 ? navy : empty
        g.fillRect(i * p, j * p, p + 0.5, p + 0.5)
        if (k === 1) {
          xs.moveTo(x - a, y - a)
          xs.lineTo(x + a, y + a)
          xs.moveTo(x + a, y - a)
          xs.lineTo(x - a, y + a)
        } else if (i % 3 === 1 && j % 3 === 1) {
          few.moveTo(x + p * 0.15, y)
          few.arc(x, y, p * 0.15, 0, Math.PI * 2)
        }
      }
    dots.forEach((d, k) => {
      g.fillStyle = mix(FIELD, mixed, shades[k])
      g.fill(d)
    })
    g.strokeStyle = g.fillStyle = cross
    g.lineWidth = Math.max(1, p * 0.13)
    g.stroke(xs)
    g.fill(few)
    for (let n = 0; n < 9; n++) {
      const x = chance(seed + n, 11) * W
      const y = chance(seed + n, 12) * H
      const far = p * (4 + chance(seed + n, 13) * 8)
      const soft = g.createRadialGradient(x, y, 0, x, y, far)
      soft.addColorStop(0, blot)
      soft.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = soft
      g.fillRect(x - far, y - far, far * 2, far * 2)
    }
    return c
  }
  const to = (c: string, k: number) => mix(FIELD, c, k)
  return (S.mosaic = {
    key,
    dark: draw(
      [
        ...[0.32, 0.68, 0.9, 0.04].map((k) => to('#000000', k)),
        'rgba(0,0,20,.32)',
      ],
      ['#000000', [0, 0.14, 0.28, 0.44]],
    ),
    flash: draw(
      [
        to('#ffffff', 0.42),
        to('#ffffff', 0.16),
        to('#000000', 0.35),
        to('#ffffff', 0.7),
        'rgba(40,30,160,.28)',
      ],
      ['#ffffff', [0.9, 0.8, 0.68, 0.55]],
    ),
  })
}

/** Green crosses, grey squares, and the crosses of the platform's colour. */
function tile(
  g: CanvasRenderingContext2D,
  S: Scene,
  kind: 'console' | 'cover' | 'cross',
  size: number,
) {
  const q = Math.max(
    6,
    Math.round((size / (kind === 'cross' ? 49 : 69)) * S.dpr),
  )
  const key = kind + q + S.colour
  if (S.tiles[key]) return S.tiles[key]
  const c = sheet(q, q)
  const x = c.getContext('2d')!
  const m = q / 2
  const cross = (arm: number, wide: number) => {
    x.fillRect(m - arm, m - wide / 2, arm * 2, wide)
    x.fillRect(m - wide / 2, m - arm, wide, arm * 2)
  }
  if (kind === 'console') {
    x.fillStyle = mix('#000000', CONSOLE, 0.1)
    x.fillRect(0, 0, q, q)
    x.fillStyle = mix('#000000', CONSOLE, 0.8)
    cross(Math.round(q * 0.3), Math.max(1, Math.round(q * 0.13)))
  } else if (kind === 'cover') {
    x.fillStyle = '#08090b'
    x.fillRect(0, 0, q, q)
    const s = Math.round(q * 0.56)
    const w = Math.max(1, Math.round(q * 0.1))
    x.strokeStyle = '#767983'
    x.lineWidth = w
    x.strokeRect(m - s / 2 + w / 2, m - s / 2 + w / 2, s - w, s - w)
  } else {
    x.fillStyle = S.colour
    const arm = Math.round(q * 0.33)
    const w = Math.max(1.5, q * 0.19)
    x.globalAlpha = 0.28
    cross(arm + 1, w + 2)
    x.globalAlpha = 1
    cross(arm, w)
  }
  const pattern = g.createPattern(c, 'repeat')!
  pattern.setTransform(new DOMMatrix().scale(1 / S.dpr))
  return (S.tiles[key] = pattern)
}

function write(
  g: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  font: string,
  color: string,
  spacing = 0,
  align: CanvasTextAlign = 'center',
) {
  g.font = font
  g.fillStyle = color
  g.textAlign = align
  g.letterSpacing = spacing + 'px'
  g.fillText(text, x, y)
  g.letterSpacing = '0px'
}

/** The mark of the platform, its name coming out of noise, two typed lines. */
function card(
  g: CanvasRenderingContext2D,
  S: Scene,
  W: number,
  H: number,
  t: number,
) {
  const u = unit(W, H)
  const n = channels[S.source]
  const x = W / 2
  const y = (at: number) => H / 2 + (at - 0.5) * 720 * u
  const shown = Math.floor(slow(part(t, AT.title, AT.title + 0.35)) * 8 + 1e-6)
  const size = 58 * u
  const frame = Math.floor(t * 30)
  const jitter =
    t < AT.title + 0.4 && frame % 5 === 0
      ? Math.round((chance(frame, S.seed) - 0.5) * 14 * u)
      : 0
  g.save()
  g.beginPath()
  g.rect(x - size, y(0.392) - size / 2, size * 2, (size * shown) / 8)
  g.clip()
  g.translate(x + jitter - size / 2, y(0.392) - size / 2)
  g.scale(size / 24, size / 24)
  g.fillStyle = INK
  g.fill(new Path2D(marks[S.source]), 'evenodd')
  g.restore()
  if (t < AT.title + 0.12) return
  const name = NAMES[S.source]
  const noisy = 'ABCDEFGHJKLMNPRSTUVWXYZ0123456789'
  const tick = Math.floor(t / 0.045)
  const title = [...name]
    .map((ch, i) =>
      t >= AT.title + 0.25 + i * 0.045 || ch === ' '
        ? ch
        : noisy[Math.floor(chance(tick, i + S.seed) * noisy.length)],
    )
    .join('')
  const wide = Math.min(56 * u, ((W * 0.8) / Math.max(6, name.length)) * 1.25)
  write(g, title, x, y(0.505), Math.round(wide) + 'px ' + SERIF, INK, 1.5 * u)
  const small = Math.max(9, Math.round(13.5 * u)) + 'px ' + MONO
  let typed = Math.max(0, Math.floor((t - AT.title - 0.3) * 95))
  const lines = [
    `MARATONE | NODE ${n.node} | ${n.mhz.toFixed(1)} MHZ`,
    'AUTHORIZED LISTENING SITE',
  ]
  lines.forEach((line, i) => {
    write(g, line.slice(0, typed), x, y(0.548 + i * 0.025), small, INK, 1.2 * u)
    typed = Math.max(0, typed - line.length)
  })
  if (t <= AT.title + 0.9) return
  const tiny = Math.max(7, Math.round(7.5 * u))
  const roll = rng(S.seed)
  for (let i = 0; i < 2; i++)
    write(
      g,
      (100 + roll() * 300).toFixed(6),
      x,
      y(0.6) + tiny * 1.3 * i,
      tiny + 'px ' + MONO,
      INK,
      0.5 * u,
    )
}

/** What lies on the map: frames, the other nodes, stickers, the time of day. */
function markers(
  g: CanvasRenderingContext2D,
  S: Scene,
  W: number,
  H: number,
  t: number,
  z: number,
  map: Map,
) {
  const cut = t >= AT.jump + JUMPS[1][0]
  const u = unit(W, H)
  const s = (15 * u) / Math.sqrt(z)
  const at = (x: number, y: number) => [map.x + x * W, map.y + y * H]
  // each one flickers when it comes
  const show = (k: number) => {
    const from = AT.marks + k * 0.11
    return t >= from && !(t < from + 0.12 && Math.floor(t * 40) % 2)
  }
  g.lineWidth = Math.max(1, 1.6 * u) / z
  g.strokeStyle = LINE
  // upright, the innermost one still has to go around the card
  const frames =
    H > W
      ? [
          [0.94, 0.66],
          [0.88, 0.5],
          [0.83, 0.4],
          [0.79, 0.33],
          [0.76, 0.28],
        ]
      : [
          [0.82, 0.67],
          [0.6, 0.49],
          [0.48, 0.38],
          [0.39, 0.31],
          [0.34, 0.28],
        ]
  if (!cut)
    frames.forEach(([w, h], k) => {
      const p = slow(part(t, AT.push + k * 0.07, AT.push + 0.35 + k * 0.07))
      if (!p) return
      const a = (W * w) / 2
      const b = (H * h) / 2
      g.beginPath()
      for (const d of [-1, 1]) {
        g.moveTo(map.x - a * p, map.y + b * d)
        g.lineTo(map.x + a * p, map.y + b * d)
        g.moveTo(map.x + a * d, map.y - b * p)
        g.lineTo(map.x + a * d, map.y + b * p)
      }
      g.stroke()
    })
  const others = (Object.keys(channels) as Channel[]).filter(
    (c) => c !== S.source,
  )
  const places = [
    [-0.335, -0.19],
    [0.445, 0.005],
    [-0.375, 0.305],
    [0.12, -0.315],
  ]
  others.forEach((c, k) => {
    if (!show(k)) return
    const [x, y] = at(places[k][0], places[k][1])
    const n = channels[c]
    g.fillStyle = INK
    g.fillRect(x - s / 2, y - s / 2, s, s)
    g.strokeStyle = '#000000'
    g.lineWidth = Math.max(1, 1.5 * u) / Math.sqrt(z)
    g.beginPath()
    g.moveTo(x - s * 0.3, y - s * 0.3)
    g.lineTo(x + s * 0.3, y + s * 0.3)
    g.moveTo(x + s * 0.3, y - s * 0.3)
    g.lineTo(x - s * 0.3, y + s * 0.3)
    g.stroke()
    for (const o of [0.95, 1.6]) {
      g.beginPath()
      g.moveTo(x + s * 0.5, y + s * (o - 0.32))
      g.lineTo(x - s * 0.25, y + s * o)
      g.lineTo(x + s * 0.5, y + s * (o + 0.32))
      g.fill()
    }
    g.save()
    g.translate(x + s * 0.95, y - s * 0.5)
    g.rotate(Math.PI / 2)
    write(
      g,
      `${n.node} ${n.code} ${n.mhz.toFixed(1)}`,
      0,
      0,
      Math.max(5, (6.5 * u) / Math.sqrt(z)) + 'px ' + MONO,
      INK,
      0.6 * u,
      'left',
    )
    g.restore()
  })
  g.fillStyle = WHITE
  const dots = (x: number, y: number, rows: number, k: number) => {
    if (!show(k)) return
    const [a, b] = at(x, y)
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < 4; i++)
        g.fillRect(a + i * 9 * u, b + j * 9 * u, 3.2 * u, 3.2 * u)
  }
  dots(-0.075, -0.235, 3, 4)
  dots(0.115, 0.075, 4, 5)
  ;[
    [-0.395, -0.075],
    [0.115, -0.03],
    [-0.215, 0.29],
    [0.2, 0.33],
  ].forEach(([a, b], k) => {
    if (!show(6 + k)) return
    const [x, y] = at(a, b)
    ;[1, 0.55, 0.22].forEach((f, i) => {
      const r = ((6 * u) / Math.sqrt(z)) * f
      g.fillStyle = i % 2 ? '#000000' : WHITE
      g.fillRect(x - r, y - r, r * 2, r * 2)
    })
  })
  if (show(3)) {
    const [x, y] = at(0.155, -0.29)
    g.fillStyle = WHITE
    for (let i = 0; i < 5; i++) {
      const in_ = i % 2 ? 5 * u : 0
      g.fillRect(x + in_, y + i * 5.95 * u, 34 * u - in_, 3.4 * u)
    }
  }
  if (show(10)) {
    g.fillStyle = TIME
    for (let i = 0; i < 6; i++) {
      const [x, y] = at(0.17 + i * 0.009, 0.14 - i * 0.016)
      g.fillRect(x, y, 4 * u, 3 * u)
    }
    for (const [a, b] of [
      [-0.43, -0.12],
      [0.3, -0.07],
      [-0.2, 0.24],
    ]) {
      const [x, y] = at(a, b)
      g.fillRect(x, y, 6 * u, 2.5 * u)
    }
  }
  if (show(11)) {
    const [x, y] = at(-0.085, 0.27)
    g.strokeStyle = WHITE
    g.lineWidth = Math.max(1, 1.6 * u) / z
    g.strokeRect(x, y, 13 * u, 40 * u)
    g.save()
    g.translate(x + 9.4 * u, y + 3.2 * u)
    g.rotate(Math.PI / 2)
    const font = 8 * u + 'px ' + MONO
    write(g, channels[S.source].node, 0, 0, font, WHITE, 0, 'left')
    g.restore()
  }
  if (t >= AT.marks + 0.3 && !cut) {
    const [x, y] = at(-0.215, -0.255)
    const hour = S.now.getHours()
    const font = 62 * u + 'px ' + TALL
    write(g, hour < 12 ? 'AM' : 'PM', x, y, font, TIME)
    const time = pad(hour) + pad(S.now.getMinutes())
    write(g, time, x, y + 65 * u, font, TIME)
  }
}

let shapes: { logo: Path2D; letters: Path2D[] } | undefined
/** Our mark: it comes torn, sits, and goes letter by letter. */
function signature(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
) {
  const age = t - AT.logo
  const tail = Math.floor((t - (AT.title - 0.66)) * 30)
  if (age < 0 || tail >= 17) return
  if (!shapes) {
    const logo = new Path2D()
    // 158 units high instead of 16
    logo.addPath(new Path2D(LOGO), new DOMMatrix().scale(9.875))
    shapes = { logo, letters: LETTERS.map((d) => new Path2D(d)) }
  }
  const { logo, letters } = shapes
  const k = Math.min((W * (H > W ? 0.72 : 0.41)) / 1030, (H * 0.23) / 162)
  // which letters are lit, thirty times a second; some light up again
  const mask = [
    0xdb, 0x76, 0xdb, 0x5b, 0x24, 0xdb, 0x5b, 0x24, 0xdb, 0x1b, 0x5b, 0x1b,
    0x12, 4, 0, 0, 0,
  ][tail]
  const lit = (i: number) => tail < 0 || !!(mask & (128 >> i))
  g.save()
  g.translate(W / 2, H / 2)
  g.scale(k, k)
  g.translate(-515, -76)
  g.globalAlpha =
    0.94 -
    0.54 * part(t, 1.43, AT.title - 0.66) -
    0.36 * part(t, AT.title - 0.66, AT.title - 0.08)
  const stamp = (color = INK) => {
    g.save()
    g.fillStyle = g.strokeStyle = color
    if (tail < 0) g.fill(logo)
    else {
      if (tail === 15) g.globalAlpha *= 0.15
      g.lineWidth = 3
      g.stroke(logo)
      g.fillRect(72, 1, 14, 25)
    }
    g.restore()
    if (mask === 0) return
    g.save()
    g.translate(202, 4)
    g.fillStyle = color
    letters.forEach((letter, i) => {
      if (!lit(i)) return
      g.save()
      g.translate(i * 105, 0)
      g.fill(letter, 'evenodd')
      g.restore()
    })
    g.fillStyle = '#000000'
    g.fillRect(-2, 37, 832, 5)
    g.fillRect(-2, 75, 832, 3)
    for (let i = 0; i < SECOND.length; i++)
      if (tail < 9 && lit(i))
        write(g, SECOND[i], 14 + i * 114.5, 141, '700 38px ' + MONO, color)
    g.restore()
  }
  /** a band of it, somewhere else */
  const strip = (y: number, h: number, down: number, color?: string) => {
    g.save()
    g.translate(0, down)
    g.beginPath()
    g.rect(-10, y, 1060, h)
    g.clip()
    stamp(color)
    g.restore()
  }
  if (age < 0.3) {
    if (age < 0.05) {
      strip(56, 36, -12)
      strip(0, 32, 80)
    } else if (age < 0.13) {
      strip(65, 92, -87)
      strip(0, 65, 83)
    } else if (age < 0.23) {
      strip(0, 66, -16)
      strip(74, 86, 16)
    } else {
      stamp()
      strip(60, 32, 104)
    }
    g.globalAlpha = 0.48
    g.fillStyle = INK
    for (const x of [8, 1018])
      for (const y of [-52, 238]) {
        g.fillRect(x - 12, y, 24, 2)
        g.fillRect(x, y - 10, 2, 22)
      }
    for (let i = 0; i < 44; i++) {
      g.fillStyle = i % 8 ? INK : '#315aff'
      g.fillRect(
        360 + i * 8,
        i % 8 ? 204 : -23,
        1 + chance(i) * 5,
        i % 8 ? 12 : 3,
      )
    }
    const frame = 'RLY / 05     0' + Math.floor(age * 60)
    write(g, frame, 890, -24, '18px ' + MONO, INK)
  } else {
    stamp()
    // it is signed in three beats: the mark, the name, the second line
    ;[
      [0, 165, 0, 162, 0],
      [200, 850, 0, 96, 0.6],
      [200, 850, 98, 64, 0.9],
    ].forEach(([x, w, y, h, beat]) => {
      const since = t - AT.signature - beat
      if (since < 0 || since >= 0.16) return
      g.save()
      g.globalAlpha = 0.37 * (1 - since / 0.16)
      g.beginPath()
      g.rect(x, y, w, h)
      g.clip()
      stamp('#fcffbc')
      g.restore()
    })
  }
  g.restore()
}

function paint(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
  S: Scene,
) {
  g.setTransform(S.dpr, 0, 0, S.dpr, 0, 0)
  g.clearRect(0, 0, W, H)
  g.imageSmoothingEnabled = false
  if (t >= AT.end) return
  if (t < AT.solid) {
    g.fillStyle = '#000000'
    g.fillRect(0, 0, W, H)
    if (t < AT.title) return signature(g, W, H, t)
    if (t >= AT.map) {
      const map = mapOf(S, W, H)
      let z = 1 + 0.32 * part(t, AT.push, AT.jump) ** 1.4
      for (const [at, near] of JUMPS)
        if (t >= AT.jump + at) z = near * (1 + 0.35 * (t - AT.jump - at))
      const { cols, rows, cell, picture } = map
      const px = picture.width / cols
      const grown = part(t, AT.map, AT.map + 1)
      g.save()
      g.translate(W / 2, H / 2)
      g.scale(z, z)
      g.translate(-map.x, -map.y)
      if (grown >= 1) g.drawImage(picture, 0, 0, cols * cell, rows * cell)
      else
        map.on.forEach((on, k) => {
          if (!on || map.order[k] >= grown) return
          const i = k % cols
          const j = Math.floor(k / cols)
          const wide = cell + 0.5
          g.drawImage(
            picture,
            i * px,
            j * px,
            px,
            px,
            i * cell,
            j * cell,
            wide,
            wide,
          )
        })
      if (t >= AT.push) markers(g, S, W, H, t, z, map)
      g.restore()
    }
    return card(g, S, W, H, t)
  }
  if (t < AT.dissolve) {
    g.fillStyle = FIELD
    g.fillRect(0, 0, W, H)
  }
  if (t < AT.snake) {
    // drawn while the screen stands still, where nobody sees it stop
    if (t >= AT.solid + 0.2) mosaicOf(S, W, H)
    if (t >= AT.hide) return
    g.globalAlpha = 1 - part(t, AT.hide - 0.25, AT.hide)
    card(g, S, W, H, 99)
    g.globalAlpha = 1
    return
  }
  const { path, bits, left } = breakOf(S, W, H)
  const { dark, flash } = mosaicOf(S, W, H)
  const d = S.dpr
  const piece = (from: HTMLCanvasElement, { x, y, w, h }: Rect) => {
    const a = Math.min(w * d, from.width - x * d)
    const b = Math.min(h * d, from.height - y * d)
    if (a > 0 && b > 0)
      g.drawImage(from, x * d, y * d, a, b, x, y, a / d, b / d)
  }
  if (t < AT.dissolve) {
    for (const c of path) if (t >= c.on) piece(t < c.white ? flash : dark, c)
    return
  }
  const size = side(W, H)
  const under = path.filter((c) => t < c.wipe)
  if (under.length) {
    g.save()
    g.beginPath()
    for (const c of under) g.rect(c.x, c.y, c.w, c.h)
    g.clip()
    g.fillStyle = tile(g, S, 'console', size)
    g.fillRect(0, 0, W, H)
    // on the grid of the pattern, or its first crosses would be cut
    const q = Math.max(6, Math.round((size / 69) * d)) / d
    const [x, y, w, h] = S.cover
    const snap = (v: number) => Math.round(v / q) * q
    g.fillStyle = tile(g, S, 'cover', size)
    g.fillRect(
      snap(x * W),
      snap(y * H),
      x + w > 0.999 ? W : snap((x + w) * W) - snap(x * W),
      y + h > 0.999 ? H : snap((y + h) * H) - snap(y * H),
    )
    g.restore()
  }
  for (const b of bits) if (t < b.clear) piece(dark, b)
  g.fillStyle = S.colour
  for (const c of path)
    if (t >= c.wipe && t < c.reveal) g.fillRect(c.x, c.y, c.w, c.h)
  const cross = tile(g, S, 'cross', size)
  for (const m of left) {
    if (t < m.from || t >= m.until) continue
    if (m.black) {
      g.fillStyle = 'rgba(0,0,0,.82)'
      g.fillRect(m.x, m.y, m.w, m.h)
    }
    g.fillStyle = cross
    g.fillRect(m.x, m.y, m.w, m.h)
  }
}

/** The light of a lit panel: a small soft copy less the picture itself, so that
    flat colour stays what it is and only edges and dots shine. */
function shine(g: CanvasRenderingContext2D, S: Scene, strength: number) {
  const from = g.canvas
  const w = Math.max(1, Math.round(from.width / 8))
  const h = Math.max(1, Math.round(from.height / 8))
  if (S.small?.width !== w || S.small.height !== h) S.small = sheet(w, h)
  if (S.halo?.width !== from.width || S.halo.height !== from.height)
    S.halo = sheet(from.width, from.height)
  const x = S.small.getContext('2d')!
  x.clearRect(0, 0, w, h)
  x.filter = 'blur(1.6px)'
  x.drawImage(from, 0, 0, w, h)
  x.filter = 'none'
  const y = S.halo.getContext('2d')!
  y.globalCompositeOperation = 'source-over'
  y.clearRect(0, 0, from.width, from.height)
  y.drawImage(S.small, 0, 0, from.width, from.height)
  y.globalCompositeOperation = 'difference'
  y.drawImage(from, 0, 0)
  g.save()
  g.setTransform(1, 0, 0, 1, 0, 0)
  g.globalCompositeOperation = 'lighter'
  g.globalAlpha = strength
  g.drawImage(S.halo, 0, 0)
  g.restore()
}

function draw(
  g: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
  S: Scene,
) {
  paint(g, W, H, t, S)
  if (S.glow && t >= AT.logo && t < AT.end)
    shine(g, S, t < AT.title ? 0.58 : 0.85)
}

/** Fits the canvas to the window, with no more pixels than a graphics unit in a
    small computer paints sixty times a second. */
function fit(canvas: HTMLCanvasElement, S: Scene) {
  const W = innerWidth
  const H = innerHeight
  S.dpr = Math.min(2, devicePixelRatio || 1, Math.sqrt(5e6 / (W * H)))
  canvas.width = Math.round(W * S.dpr)
  canvas.height = Math.round(H * S.dpr)
  S.tiles = {}
}

/** Where the cover is, and the platform's colour, as they are now. */
function look(S: Scene) {
  const box = document.querySelector('.plate')?.getBoundingClientRect()
  if (box && box.width > 40 && box.height > 40)
    S.cover = [
      box.x / innerWidth,
      box.y / innerHeight,
      box.width / innerWidth,
      box.height / innerHeight,
    ]
  const fac = getComputedStyle(document.documentElement).getPropertyValue(
    '--fac',
  )
  if (fac.trim()) S.colour = fac.trim()
}

/** One picture of it, for looking at and for the tests. */
export function openingAt(
  canvas: HTMLCanvasElement,
  source: Channel,
  t: number,
) {
  const S = scene(source, 1)
  look(S)
  fit(canvas, S)
  draw(canvas.getContext('2d')!, innerWidth, innerHeight, t, S)
}

function play(
  canvas: HTMLCanvasElement,
  source: Channel,
  short: boolean,
  /** the player behind it can be seen from here on */
  seen: () => void,
  done: () => void,
) {
  const g = canvas.getContext('2d')
  if (!g) return done()
  const S = scene(source, 1)
  let base = short ? AT.hide - 0.55 : 0
  let speed = short ? 1.5 : 1
  let start = 0
  let raf = 0
  let looked = false
  let shown = false
  let over = false
  let last = 0
  let late = 0
  let steady = 0
  const first = performance.now()
  const now = () =>
    start ? base + ((performance.now() - start) / 1000) * speed : base
  const resize = () => fit(canvas, S)
  function stop() {
    if (over) return
    over = true
    cancelAnimationFrame(raf)
    clearTimeout(guard)
    removeEventListener('resize', resize)
    removeEventListener('keydown', key, true)
    done()
  }
  /** Once: on to the snake. Twice: be quick. */
  function skip() {
    const t = now()
    if (t < AT.snake - 0.1) {
      base = AT.snake - 0.1
      speed = 1.6
    } else {
      base = t
      speed = 2.6
    }
    start = performance.now()
  }
  function key(e: KeyboardEvent) {
    if (now() >= AT.reveal || e.ctrlKey || e.altKey || e.metaKey) return
    if (/^(Shift|Control|Alt|Meta|Tab|Media|Audio|F\d)/.test(e.key)) return
    // what it does in the player is not meant: that is not to be seen yet
    e.preventDefault()
    e.stopImmediatePropagation()
    if (!e.repeat) skip()
  }
  function frame(stamp: number) {
    if (!canvas.isConnected) return stop()
    raf = requestAnimationFrame(frame)
    const gap = stamp - last
    if (gap < 1000 / 60 - 0.5) return
    last = stamp
    if (!start) {
      // a cold computer stands still for longer than the mark is torn: wait for
      // some pictures in a row that came in time
      steady = gap < 40 ? steady + 1 : 0
      if (steady >= 4 || stamp - first > 1600) start = performance.now()
    } else if (gap > 34 && ++late > 12) S.glow = false
    const t = now()
    if (!looked && t >= AT.hide - 0.3) {
      looked = true
      look(S)
    }
    canvas.style.pointerEvents = t < AT.reveal ? 'auto' : 'none'
    canvas.dataset.t = t.toFixed(2)
    if (!shown && t >= AT.reveal + SWEEP / 2) {
      shown = true
      seen()
    }
    draw(g!, innerWidth, innerHeight, t, S)
    if (t >= AT.end) stop()
  }
  resize()
  look(S)
  addEventListener('resize', resize)
  addEventListener('keydown', key, true)
  canvas.addEventListener('pointerdown', skip)
  // a window that nobody sees gets no pictures
  const guard = setTimeout(stop, (AT.end + 4) * 1000)
  draw(g, innerWidth, innerHeight, base, S)
  raf = requestAnimationFrame(frame)
  return stop
}

/** Once each time the player is started. A click or a key goes on at once. */
export function Opening({
  source,
  seen,
}: {
  source: Channel
  seen: () => void
}) {
  const how = useChoice('opening')
  const canvas = useRef<HTMLCanvasElement>(null)
  const [on, setOn] = useState(
    () =>
      how !== 'off' &&
      !sessionStorage.getItem('opened') &&
      motionOn() &&
      !document.hidden,
  )
  useEffect(() => {
    if (!on) return
    sessionStorage.setItem('opened', '1')
    return play(canvas.current!, source, how === 'short', seen, () =>
      setOn(false),
    )
  }, [])
  useEffect(() => {
    if (!on) seen()
  }, [on])
  useEffect(() => {
    if (how === 'off') setOn(false)
  }, [how])
  if (!on) return null
  return <canvas ref={canvas} className="opening" aria-hidden="true" />
}
