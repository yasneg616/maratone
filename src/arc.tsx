import { tr } from './language'
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent,
} from 'react'
import { Minimize2, Pause, Play, SkipBack, SkipForward } from 'lucide-react'
import {
  Key,
  Mosaic,
  Sprite,
  Tall,
  channels,
  clock,
  hash,
  hex,
  motionOn,
  pad,
  rng,
  sprites,
  type Channel,
} from './frame'
import { align, type Cut } from './align'
import { fault } from './faults'
import { useAim } from './dial'
import { arch, createFilm, HALF } from './film'
import { f1, surface } from './gl'
import { Load } from './load'
import { Logo } from './marks'
import { useStep } from './steps'
import { choice, metered, put, setting } from './store'

/* 沉浸模式 (immersive mode). The track plays on a curved wall: the cover is
   posterised into six bands and cut into scenes (sky with a flock, block
   wall, target zoom, code rain), then bent onto an arch column by column.
   The link HUD sits in front. Everything changes at 12 fps, in steps; only what
   flies, falls and streams is drawn at 31. A song
   that has a music video plays it on the arch instead (film.ts), at the video's
   own rate and full sharpness, in step with the song and tinted violet.
   Rules: design/RELAY.md § 沉浸模式. */

export type ArcTrack = {
  seed: string
  cover: string
  title: string
  artist: string
  source: Channel
  grade: string
  playing: boolean
  /** for the network, to go on by itself */
  waiting?: boolean
  position: number
  duration: number
  line?: string
  sub?: string
  can: { prev: boolean; toggle: boolean; next: boolean }
  /** the platform's music video, and both soundtracks to line it up with */
  film?: {
    key: string
    load: () => Promise<{ url?: string; spare?: string; height?: number }>
    /** the first part of each, or with `rest` all of both */
    sound?: (
      rest: boolean,
    ) => Promise<{ song: Uint8Array; film: Uint8Array } | null>
    /** for a song that can only be listened to: finds the place while it plays
        and stays with it. Returns the way to stop. */
    follow?: (known: Cut[], tune: (cuts: Cut[]) => void) => () => void
  }
}

/** Where each video's song starts, once worked out. null: another recording. */
function recall(key: string, value?: Cut[] | null): Cut[] | null | undefined {
  let all: Record<string, Cut[] | null> = {}
  try {
    all = JSON.parse(localStorage.getItem('mv-cuts') || '{}')
  } catch {
    /* A damaged list is only a lost shortcut. */
  }
  if (value === undefined) return all[key]
  delete all[key]
  const list = Object.entries({ ...all, [key]: value }).slice(-400)
  localStorage.setItem('mv-cuts', JSON.stringify(Object.fromEntries(list)))
  return value
}

/* Wall palette, darkest to lightest. The SVG filter below maps luminance onto it. */
const PAL = ['#07051a', '#170d5e', '#3720c9', '#7b37ea', '#27c3dd', '#86f0ee']
/** #050409, as it lies in memory: what is around the wall */
const AROUND = 0xff090405
const FRAME = 1000 / 12
/** what flies, falls and streams is drawn more often than it changes */
const FINE = 1000 / 31
const FADE = 8
const SCENE = 7.5

/* 3×5 pixel font for the readouts painted onto the wall. */
const GLYPH: Record<string, string> = {
  '0': '111101101101111',
  '1': '010110010010111',
  '2': '111001111100111',
  '3': '111001011001111',
  '4': '101101111001001',
  '5': '111100111001111',
  '6': '111100111101111',
  '7': '111001010010010',
  '8': '111101111101111',
  '9': '111101111001111',
  A: '010101111101101',
  B: '110101110101110',
  C: '011100100100011',
  D: '110101101101110',
  E: '111100110100111',
  F: '111100110100100',
  G: '011100101101011',
  H: '101101111101101',
  I: '111010010010111',
  K: '101110100110101',
  L: '100100100100111',
  M: '101111111101101',
  N: '110101101101101',
  O: '010101101101010',
  P: '110101110100100',
  R: '110101110101101',
  S: '011100010001110',
  T: '111010010010010',
  U: '101101101101111',
  V: '101101101101010',
  X: '101101010101101',
  Y: '101101010010010',
  Z: '111001010100111',
  ':': '000010000010000',
  '-': '000000111000000',
  '.': '000000000000010',
  '/': '001001010100100',
  '#': '101111101111101',
  '+': '000010111010000',
  '>': '100010001010100',
}
const RAIN = '0123456789ABCDEF#+:/'

type Ctx = CanvasRenderingContext2D
/** The flat wall is drawn in memory, not on the graphics chip. There a phone took 5 ms
    for every piece that went from one of these canvases into another, however small, and
    stood still for a minute over the thousands of them in one change of picture (#11).
    So whole pictures go across, and only a few for each frame. */
const pen = (canvas: HTMLCanvasElement) =>
  canvas.getContext('2d', { willReadFrequently: true })!

/** Bends the flat wall onto the arch, all of it at once: the columns, two pixels wide,
    grow taller and denser toward the sides. */
const BEND = `precision highp float;
uniform sampler2D flat_;
uniform vec2 size;
uniform vec4 arch;
uniform vec4 around;
float at(float u) {
  return ((asin(clamp(u, -1., 1.) * ${f1(Math.sin(HALF))}) / ${f1(HALF)} + 1.) * .5) * size.x;
}
void main() {
  float x = floor(gl_FragCoord.x);
  float y = size.y - 1. - floor(gl_FragCoord.y);
  float first = floor(x * .5) * 2.;
  float u = first / size.x * 2. - 1.;
  float next = (first + 2.) / size.x * 2. - 1.;
  float mid = (u + next) * .5;
  float from = at(u);
  float top = floor(size.y * (arch.x - arch.z * mid * mid) + .5);
  float foot = floor(size.y * (arch.y + arch.w * mid * mid) + .5);
  gl_FragColor = around;
  if (y < top || y >= foot) return;
  vec2 p = vec2(from + (x - first + .5) * .5 * max(.5, at(next) - from), (y - top + .5) / (foot - top) * size.y);
  gl_FragColor = texture2D(flat_, (floor(p) + .5) / size);
}`

function write(c: Ctx, s: string, x: number, y: number, k = 1) {
  for (const ch of s.toUpperCase()) {
    const g = GLYPH[ch]
    if (g)
      for (let i = 0; i < 15; i++)
        if (g[i] === '1')
          c.fillRect(x + (i % 3) * k, y + ((i / 3) | 0) * k, k, k)
    x += 4 * k
  }
}
/** Pixel-sprite rows as squares of side k. */
function stamp(
  c: CanvasRenderingContext2D,
  rows: string[],
  x: number,
  y: number,
  k: number,
) {
  rows.forEach((row, j) => {
    for (let i = 0; i < row.length; i++)
      if (row[i] !== '.') c.fillRect(x + i * k, y + j * k, k, k)
  })
}
const mix = (a: number, b: number, c = 0) =>
  (Math.imul(a ^ (b << 7) ^ (c << 15), 2654435761) >>> 0) % 1000

type Bird = {
  a: number
  d: number
  w: number
  ph: number
  z: number
  c: number
  j: number
}

/** The wall: draws flat scenes into S, then bends S onto the arch in the visible canvas. */
function createWall(
  canvas: HTMLCanvasElement,
  report: (state: 'none' | 'wait' | 'sync' | 'free') => void,
) {
  const live = motionOn()
  const film = createFilm()
  // The film has a canvas of its own in screen pixels. The wall lies over it,
  // empty but for stamps and the blocks of a change.
  film.canvas.className = 'arc-film'
  film.canvas.hidden = true
  canvas.before(film.canvas)
  // The graphics chip bends the wall. Without it, or once it lets go of the picture, that
  // is worked out here, onto the canvas that waits below.
  const glass = document.createElement('canvas')
  let bender = surface(glass, BEND)
  if (bender) {
    const { gl } = bender
    glass.className = 'arc-wall'
    canvas.before(glass)
    canvas.hidden = true
    bender.texture(0, gl.NEAREST)
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true)
    glass.addEventListener('webglcontextlost', () => {
      if (!bender) return
      bender = null
      glass.remove()
      canvas.hidden = false
      curve()
      draw()
    })
  }
  const v = pen(canvas)
  const S = document.createElement('canvas')
  const s = pen(S)
  const prev = document.createElement('canvas')
  const p = pen(prev)
  const big = document.createElement('canvas')
  const block = document.createElement('canvas')
  const tiny = document.createElement('canvas')
  let W = 0
  let H = 0
  /** how wide one cover is on the flat wall */
  let span = 0
  let img: HTMLImageElement | undefined
  let seed = ''
  let cover = ''
  let num = 1
  let birds: Bird[] = []
  /** the blocks of a change, in the order in which they go */
  let order: Int32Array = new Int32Array(0)
  /** how many of them have gone */
  let gone = 0
  /** for each pixel of the arch the one of the flat wall that is seen there */
  let bent: Int32Array = new Int32Array(0)
  let flat: Uint32Array = new Uint32Array(0)
  let shape: ImageData
  let arched: Uint32Array
  let t = 0
  let frame = 0
  let fade = 0
  let scene = 0
  let sceneAt = 0
  let playing = false
  let last = 0
  let beat = 0
  let seen = 0
  let late = 0
  let raf = 0
  let checks: CanvasPattern[] = []
  /** the film is on the wall, not the scenes */
  let filming = false
  /** something lies over it */
  let covered = false
  let said = ''
  let clock: () => number = () => 0
  let aim: number | undefined

  function patterns() {
    checks = [
      [PAL[3], PAL[0]],
      [PAL[4], PAL[2]],
      [PAL[5], PAL[3]],
    ].map(([a, b]) => {
      const c = document.createElement('canvas')
      c.width = c.height = 4
      const x = pen(c)
      x.fillStyle = b
      x.fillRect(0, 0, 4, 4)
      x.fillStyle = a
      x.fillRect(0, 0, 2, 2)
      x.fillRect(2, 2, 2, 2)
      return s.createPattern(c, 'repeat')!
    })
  }
  function size() {
    const dpr = devicePixelRatio || 1
    W = Math.max(160, Math.ceil((innerWidth * dpr) / 3))
    H = Math.max(90, Math.ceil((innerHeight * dpr) / 3))
    for (const c of [canvas, glass, S, prev]) {
      c.width = W
      c.height = H
    }
    film.size(Math.ceil(innerWidth * dpr), Math.ceil(innerHeight * dpr))
    for (const c of [v, s, p]) c.imageSmoothingEnabled = false
    patterns()
    reorder()
    layers()
    curve()
  }
  function reorder() {
    const n = Math.ceil(W / 12) * Math.ceil(H / 12)
    const r = rng(num ^ 0x5bd1)
    order = Int32Array.from({ length: n }, (_, i) => i)
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(r() * (i + 1))
      ;[order[i], order[j]] = [order[j], order[i]]
    }
    gone = 0
  }
  function layers() {
    const scale =
      img && img.naturalWidth
        ? Math.max(W / img.naturalWidth, H / img.naturalHeight)
        : 0
    span = Math.max(W, Math.floor((img?.naturalWidth || 0) * scale))
    big.width = 2 * span
    big.height = H
    block.width = W
    block.height = H
    const b = pen(big)
    const k = pen(block)
    b.fillStyle = k.fillStyle = PAL[1]
    b.fillRect(0, 0, 2 * span, H)
    k.fillRect(0, 0, W, H)
    if (!img || !img.naturalWidth) return
    const dw = img.naturalWidth * scale
    const dh = img.naturalHeight * scale
    b.filter = 'url(#arc-duo)'
    b.drawImage(img, (span - dw) / 2, (H - dh) / 2, dw, dh)
    b.save()
    b.translate(2 * span, 0)
    b.scale(-1, 1)
    b.drawImage(img, (span - dw) / 2, (H - dh) / 2, dw, dh)
    b.restore()
    tiny.width = Math.ceil(W / 8)
    tiny.height = Math.ceil(H / 8)
    const q = pen(tiny)
    q.imageSmoothingEnabled = true
    q.drawImage(
      img,
      (tiny.width - dw / 8) / 2,
      (tiny.height - dh / 8) / 2,
      dw / 8,
      dh / 8,
    )
    k.imageSmoothingEnabled = false
    k.filter = 'url(#arc-duo)'
    k.drawImage(tiny, 0, 0, tiny.width * 8, tiny.height * 8)
  }
  function flock(r: () => number) {
    const n = Math.round(W * 1.1)
    birds = Array.from({ length: n }, () => ({
      a: r() * Math.PI * 2,
      d: Math.pow(r(), 0.5),
      w: 0.12 + r() * 0.3,
      ph: r() * 6.28,
      z: r() < 0.16 ? 2 : 1,
      c: r() < 0.62 ? 1 : 3,
      j: 2 + r() * 9,
    }))
  }
  function cut() {
    p.clearRect(0, 0, W, H)
    gone = 0
    if (filming) {
      const now = performance.now()
      film.paint(now, false)
      p.drawImage(film.canvas, 0, 0, W, H)
      film.paint(now)
    }
    p.drawImage(S, 0, 0)
    fade = live ? FADE : 0
  }

  /* ── scenes: flat, W×H, palette colours only ── */
  function sky() {
    // from the middle of the cover on
    const o = (Math.floor(t * 9) + ((span - W) >> 1)) % (2 * span)
    s.drawImage(big, -o, 0)
    s.drawImage(big, 2 * span - o, 0)
    // A murmuration: one swirling body that stretches and folds, each bird
    // on its own small orbit, wings beating every other frame.
    const cx = W * (0.5 + 0.26 * Math.sin(t * 0.09 + (num % 7)))
    const cy = H * (0.34 + 0.08 * Math.sin(t * 0.15 + 1))
    const stretch = 1 + 0.45 * Math.sin(t * 0.21)
    for (const tone of [1, 3]) {
      s.fillStyle = PAL[tone]
      birds.forEach((b, i) => {
        if (b.c !== tone) return
        const ang = b.a + b.w * t * (i % 3 ? 1 : -0.6)
        const x = Math.round(
          cx +
            Math.cos(ang) * b.d * W * 0.36 * stretch +
            Math.cos(t * 1.3 + b.ph) * b.j,
        )
        const y = Math.round(
          cy +
            (Math.sin(ang * 1.4 + b.ph * 0.15) * b.d * H * 0.24) / stretch +
            Math.sin(t * 1.7 + b.ph) * b.j * 0.6 +
            Math.sin(x * 0.03 + t) * 6,
        )
        const k = b.z
        const up = ((frame >> 1) + i) & 1 ? -k : k
        s.fillRect(x - 2 * k, y + up, k, k)
        s.fillRect(x - k, y, k, k)
        s.fillRect(x, y - up * 0.5, k, k)
        s.fillRect(x + k, y, k, k)
        s.fillRect(x + 2 * k, y + up, k, k)
      })
    }
  }
  function wall() {
    s.drawImage(block, 0, 0)
    const B = 8
    const cols = Math.ceil(W / B)
    const rows = Math.ceil(H / B)
    const tick = Math.floor(t * 3)
    for (let x = 0; x < cols; x++) {
      const yc = rows * (0.52 + 0.26 * Math.sin(x * 0.11 + tick * 0.09 + num))
      for (let y = 0; y < rows; y++) {
        const h = mix(x, y, (tick >> 1) + num)
        if (Math.abs(y - yc) > 2 + (h % 4)) continue
        if (h % 5 === 0) s.fillStyle = PAL[1]
        else s.fillStyle = checks[h % 3]
        s.fillRect(x * B, y * B, B, B)
      }
    }
    s.fillStyle = PAL[0]
    const rib = Math.max(18, Math.round(W / 14))
    for (let x = (tick * 2) % rib; x < W; x += rib) s.fillRect(x, 0, 1, H)
  }
  function zoom(local: number) {
    const z = Math.min(1.9, 1.12 + 0.07 * Math.floor(local * 1.5))
    const fx = 0.3 + ((num >>> 3) % 100) / 250
    const fy = 0.35 + ((num >>> 9) % 100) / 330
    const sw = W / z
    const sh = H / z
    const sx = Math.min(span - sw, Math.max(0, fx * span - sw / 2))
    const sy = Math.min(H - sh, Math.max(0, fy * H - sh / 2))
    s.drawImage(big, sx, sy, sw, sh, 0, 0, W, H)
    const bw = Math.round(W * 0.15)
    const bh = Math.round(H * 0.4)
    const bx = Math.round(W * 0.5 - bw / 2)
    const by = Math.round(H * 0.24)
    s.fillStyle = PAL[5]
    s.fillRect(bx, by, bw, 1)
    s.fillRect(bx, by + bh, bw + 1, 1)
    s.fillRect(bx, by, 1, bh)
    s.fillRect(bx + bw, by, 1, bh)
    s.fillRect(bx + 2, by + 2, 4, 1)
    s.fillRect(bx + 2, by + 2, 1, 4)
    write(s, 'TRK ' + hex(num, 4), bx + bw + 4, by)
    const sec = Math.floor(t)
    for (let i = 0; i < 3; i++)
      write(
        s,
        pad(mix(num, sec, i), 3) + ' ' + pad(mix(sec, num, i), 3),
        bx + bw + 4,
        by + 8 + i * 7,
      )
    for (const [px, py] of [
      [bx - 26, by + 6],
      [bx + bw + 22, by + bh - 6],
      [bx - 30, by + bh + 8],
    ]) {
      s.fillRect(px - 2, py, 5, 1)
      s.fillRect(px, py - 2, 1, 5)
    }
  }
  function code() {
    s.fillStyle = PAL[1]
    s.fillRect(0, 0, W, H)
    s.fillStyle = PAL[0]
    for (let y = 0; y < H; y += 6) s.fillRect(0, y, W, 2)
    const step = Math.floor(t * 4)
    for (let c = 0; c * 5 < W; c++) {
      const h = mix(c, num)
      if (h % 3 === 0) continue
      const speed = 8 + (h % 16)
      const len = 5 + (h % 9)
      const head = Math.floor((t * speed + h * 1.7) % (H + len * 6)) - 6
      for (let k = 0; k < len; k++) {
        const y = head - k * 6
        if (y < -6 || y > H) continue
        s.fillStyle = k === 0 ? PAL[5] : k < 3 ? PAL[4] : PAL[2]
        write(s, RAIN[(h + k * 7 + step) % RAIN.length], c * 5, y)
      }
    }
    const x = Math.round(W * 0.1)
    const y = Math.round(H * 0.24)
    s.fillStyle = PAL[0]
    s.fillRect(x - 3, y - 3, 92, 44)
    s.fillStyle = PAL[4]
    stamp(s, sprites.logo, x + 1, y + 1, 3)
    write(s, 'RLY', x + 44, y, 2)
    write(s, 'TX-' + hex(num >>> 4, 4), x + 44, y + 14)
    write(s, '0X' + hex(num, 6), x + 44, y + 22)
    s.fillStyle = PAL[5]
    stamp(s, sprites.chev, x + 44, y + 31, 1)
  }
  /* Stamps that come and go over the picture scenes. */
  function marks() {
    const slot = Math.floor(t / 3.5)
    const h = mix(slot, num)
    const age = t - slot * 3.5
    if (age > 2.8) return
    const x = Math.round(W * (0.08 + (h % 60) / 100))
    const y = Math.round(H * (0.2 + ((h >> 3) % 40) / 100))
    const reveal = Math.min(1, age * 5)
    s.save()
    s.beginPath()
    s.rect(x - 4, y - 4, 120, 60 * reveal)
    s.clip()
    if (slot % 3 === 0) {
      s.fillStyle = PAL[5]
      stamp(s, sprites.chev, x, y, 3)
      s.fillRect(x, y + 19, 27, 1)
      s.fillRect(x, y + 29, 27, 1)
      s.fillRect(x, y + 19, 1, 10)
      s.fillRect(x + 26, y + 19, 1, 10)
      write(s, 'RLY', x + 3, y + 22, 1)
      write(s, hex(h, 3), x + 30, y + 22)
    } else if (slot % 3 === 1) {
      s.fillStyle = PAL[4]
      for (let i = 0; i < 3; i++)
        write(
          s,
          pad(mix(h, i), 3) + ' ' + pad(mix(i, h, slot), 3),
          x,
          y + i * 7,
        )
      s.fillStyle = PAL[5]
      s.fillRect(x - 3, y, 1, 19)
    } else {
      s.fillStyle = PAL[0]
      let bx = x
      for (let i = 0; i < 18; i++) {
        const w = 1 + (mix(h, i) % 3)
        if (i % 2 === 0) s.fillRect(bx, y, w, 14)
        bx += w
      }
      s.fillStyle = PAL[5]
      write(s, 'N' + hex(h, 2), x, y + 17)
    }
    s.restore()
  }

  function draw() {
    if (!W) return
    if (filming) {
      s.clearRect(0, 0, W, H)
      // a film has enough to look at: one stamp in three
      const stamped = Math.floor(t / 3.5) % 3 === 0
      if (stamped) marks()
      covered = fade > 0 || stamped
    } else {
      // Every track opens on its own cover (sky); the other scenes rotate by track.
      const rest = [wall, zoom, code]
      const local = t - sceneAt
      const kind = scene % 4 === 0 ? sky : rest[(scene - 1 + num) % 3]
      kind(local)
      if (kind !== code) marks()
    }
    if (fade > 0) {
      const B = 12
      const cols = Math.ceil(W / B)
      const n = order.length
      const at = (rank: number) =>
        [(order[rank] % cols) * B, Math.floor(order[rank] / cols) * B] as const
      // the blocks that are over go from the old picture, and the rest of it lies on top
      const shown = Math.ceil(((FADE - fade + 1) / (FADE + 1)) * n)
      for (; gone < shown; gone++) p.clearRect(...at(gone), B, B)
      s.drawImage(prev, 0, 0)
      for (let rank = shown; rank < Math.min(n, shown + n * 0.06); rank++) {
        s.fillStyle = rank % 2 ? PAL[4] : PAL[3]
        s.fillRect(...at(rank), B, B)
      }
    }
    if (!filming) film.canvas.hidden = true
    if (!filming || covered) bend()
    else if (bender) bender.gl.clear(bender.gl.COLOR_BUFFER_BIT)
    else v.clearRect(0, 0, W, H)
  }
  function show(now: number) {
    film.canvas.hidden = false
    film.paint(now)
  }
  /** Where each pixel of the arch comes from: the columns grow taller and denser toward
      the sides. */
  function curve() {
    const wall = arch(W, H)
    if (bender) {
      const { gl, at } = bender
      gl.uniform2f(at('size'), W, H)
      gl.uniform4f(at('arch'), wall.top, wall.foot, wall.rise, wall.drop)
      return
    }
    const cw = 2
    const theta = HALF
    const sinT = Math.sin(theta)
    const y0 = wall.top * H
    const y1 = wall.foot * H
    const at = (u: number) =>
      ((Math.asin(Math.max(-1, Math.min(1, u)) * sinT) / theta + 1) / 2) * W
    // one more than there are: what is above and below the wall
    flat = new Uint32Array(W * H + 1)
    bent = new Int32Array(W * H).fill(W * H)
    shape = v.createImageData(W, H)
    arched = new Uint32Array(shape.data.buffer)
    for (let x = 0; x < W; x += cw) {
      const u0 = (x / W) * 2 - 1
      const u1 = ((x + cw) / W) * 2 - 1
      const um = (u0 + u1) / 2
      const sx = at(u0)
      const wide = Math.max(0.5, at(u1) - sx)
      const top = Math.round(y0 - wall.rise * H * um * um)
      const bot = Math.round(y1 + wall.drop * H * um * um)
      for (let i = 0; i < cw && x + i < W; i++) {
        const from = Math.min(W - 1, Math.floor(sx + ((i + 0.5) / cw) * wide))
        for (let y = Math.max(0, top); y < Math.min(H, bot); y++)
          bent[y * W + x + i] =
            Math.floor(((y - top + 0.5) / (bot - top)) * H) * W + from
      }
    }
  }
  /** Bends the flat frame onto the arch. */
  function bend() {
    // over a film there is nothing around it
    if (bender) {
      const { gl, at, paint } = bender
      const [r, g, b, a] = filming ? [0, 0, 0, 0] : [5, 4, 9, 255]
      gl.uniform4f(at('around'), r / 255, g / 255, b / 255, a / 255)
      // its points, not the canvas: an old web view may hand over nothing for that
      const all = s.getImageData(0, 0, W, H)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, all)
      return paint()
    }
    flat.set(new Uint32Array(s.getImageData(0, 0, W, H).data.buffer))
    flat[W * H] = filming ? 0 : AROUND
    for (let i = 0; i < bent.length; i++) arched[i] = flat[bent[i]]
    v.putImageData(shape, 0, 0)
  }
  function loop(now: number) {
    raf = requestAnimationFrame(loop)
    film.follow(now, aim ?? clock(), playing, aim != null)
    if (film.on !== filming) {
      // the one breaks up into the other
      cut()
      filming = film.on
      sceneAt = t
      last = 0
    }
    if (film.state !== said) report((said = film.state) as typeof film.state)
    // a computer that cannot keep up is left at twelve
    if (seen && now - seen > 45) late += 1
    else late = Math.max(0, late - 0.05)
    seen = now
    const due = now - last >= (filming || late > 12 ? FRAME : FINE) - 2
    if (filming && !due && film.fresh) show(now)
    if (!due) return
    const dt = last ? Math.min(0.25, (now - last) / 1000) : 0
    last = now
    if (!playing && fade === 0) {
      if (filming && film.fresh) show(now)
      return
    }
    if (playing) t += dt
    const step = now - beat >= FRAME - 2
    if (step) {
      beat = now
      frame++
    }
    if (!filming && t - sceneAt > SCENE) {
      cut()
      scene++
      sceneAt = t
    }
    draw()
    if (filming && (film.fresh || film.canvas.hidden)) show(now)
    if (step && fade > 0) fade--
  }
  function resize() {
    size()
    draw()
    if (filming) show(performance.now())
  }

  size()
  addEventListener('resize', resize)
  if (live) raf = requestAnimationFrame(loop)
  return {
    feed(next: { seed: string; cover: string; playing: boolean }) {
      playing = next.playing
      if (next.seed === seed && next.cover === cover) return
      const first = !seed
      seed = next.seed
      cover = next.cover
      num = hash(seed) || 1
      flock(rng(num ^ 0x9e37))
      reorder()
      const im = new Image()
      im.referrerPolicy = 'no-referrer'
      im.onload = () => {
        if (cover !== next.cover) return
        if (!first) cut()
        img = im
        scene = 0
        sceneAt = t
        layers()
        draw()
      }
      im.onerror = () => {
        if (!im.src.endsWith('/0.jpg')) im.src = './0.jpg'
      }
      im.src = cover
      draw()
    },
    /** Brings a music video in, or takes it away. */
    reel(urls?: (string | undefined)[], cuts?: Cut[] | null, wait?: number) {
      if (filming) cut()
      filming = false
      if (urls) film.load(urls, cuts, wait)
      else film.unload()
    },
    tune(cuts: Cut[] | null) {
      // a picture that is already up jumps to its place behind falling blocks
      if (film.tune(cuts, clock()) && filming) cut()
    },
    /** The song's clock, and the place the user is dragging to, in seconds. */
    time(read: () => number, held?: number) {
      clock = read
      aim = held
    },
    stop() {
      film.stop()
      film.canvas.remove()
      const gone = bender?.gl
      bender = null
      gone?.getExtension('WEBGL_lose_context')?.loseContext()
      glass.remove()
      cancelAnimationFrame(raf)
      removeEventListener('resize', resize)
    },
  }
}

type Phase = 'boot' | 'load' | 'on' | 'out'

/**
 * The line between the listener and the mast is the song: the square on it is
 * the position, and it can be dragged. The time stands over the square.
 */
function Wire({
  ratio,
  duration,
  aim,
  setAim,
  seek,
}: {
  ratio: number
  duration: number
  aim?: number
  setAim: (ratio?: number) => void
  seek?: (ratio: number) => void
}) {
  const ref = useRef<HTMLSpanElement>(null)
  const held = useRef<number>(undefined)
  const shown = aim ?? Math.floor(ratio * 400) / 400
  function point(e: PointerEvent) {
    const b = ref.current!.getBoundingClientRect()
    held.current = Math.min(0.999, Math.max(0, (e.clientX - b.left) / b.width))
    setAim(held.current)
  }
  function drop() {
    held.current = undefined
    setAim()
  }
  return (
    <span
      ref={ref}
      className="arc-wire"
      role="slider"
      tabIndex={seek ? 0 : -1}
      aria-label={tr('进度')}
      aria-disabled={!seek}
      aria-valuemin={0}
      aria-valuemax={Math.round(duration) || 0}
      aria-valuenow={Math.round(shown * duration) || 0}
      aria-valuetext={clock(shown * duration)}
      data-held={held.current == null ? undefined : ''}
      style={{ '--p': shown } as CSSProperties}
      // a drag must not take the focus: ← and → are for the tracks
      onMouseDown={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (!seek || e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        point(e)
      }}
      onPointerMove={(e) => held.current != null && point(e)}
      onPointerUp={() => {
        if (held.current == null) return
        seek?.(held.current)
        drop()
      }}
      onPointerCancel={drop}
      onKeyDown={(e) => {
        const step =
          e.code === 'ArrowRight' ? 5 : e.code === 'ArrowLeft' ? -5 : 0
        if (!step || !seek || !duration) return
        e.preventDefault()
        e.stopPropagation()
        seek(Math.min(0.999, Math.max(0, ratio + step / duration)))
      }}
    >
      <i className="arc-done" />
      <i className="arc-run" />
      <i className="arc-at">
        <em data-t={clock(shown * duration)} />
      </i>
    </span>
  )
}

export function Arc({
  track,
  time,
  seek,
  prev,
  toggle,
  next,
  exit,
}: {
  track: ArcTrack
  /** the song's own clock, for what must keep step with it */
  time?: () => number
  /** absent while the track has no known length */
  seek?: (ratio: number) => void
  prev: () => void
  toggle: () => void
  next: () => void
  exit: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const engine = useRef<ReturnType<typeof createWall>>(undefined)
  const relift = useRef(false)
  const [phase, setPhase] = useState<Phase>(() => (motionOn() ? 'boot' : 'on'))
  const [intro, setIntro] = useState(false)
  const [hud, setHud] = useState(true)
  const [idle, setIdle] = useState(false)
  const [film, setFilm] = useState<'none' | 'wait' | 'sync' | 'free'>('none')
  const [lines, setLines] = useState(0)
  const [wanted, setWanted] = useState(() => setting('arc-mv'))
  const now = useRef(phase)
  now.current = phase
  const still = useRef(0)
  /** The HUD is there while the pointer moves, and a little longer. */
  function wake() {
    setIdle(false)
    clearTimeout(still.current)
    still.current = window.setTimeout(() => setIdle(true), 2600)
  }
  function want(on: boolean) {
    put('arc-mv', on)
    setWanted(on)
  }
  const n = channels[track.source]
  const num = hash(track.seed)

  function leave() {
    if (now.current === 'out') return
    if (!motionOn()) return exit()
    setPhase('out')
    setTimeout(exit, 380)
  }
  function skip() {
    if (now.current === 'boot' || now.current === 'load') {
      setPhase('on')
      setIntro(true)
    }
  }

  useEffect(() => {
    const d = dialog.current!
    engine.current = createWall(canvas.current!, setFilm)
    wake()
    let full = false
    let alive = true
    const timers: ReturnType<typeof setTimeout>[] = []
    // The fullscreen root joins the top layer too, so the dialog opens only
    // after it, or the root would cover it. The veil hides the gap. A request
    // that never settles must not leave the veil up: open anyway after 600ms,
    // and if fullscreen lands later, lift the dialog back above the root.
    function open() {
      if (!alive || d.open) return
      d.showModal()
      d.focus()
      if (motionOn())
        timers.push(
          setTimeout(() => now.current === 'boot' && setPhase('load'), 220),
          setTimeout(() => {
            if (now.current === 'load') {
              setPhase('on')
              setIntro(true)
            }
          }, 2500),
        )
    }
    function change() {
      if (document.fullscreenElement) {
        full = true
        if (d.open) {
          relift.current = true
          d.close()
          d.showModal()
          d.focus()
        }
      } else if (full) leave()
    }
    document.addEventListener('fullscreenchange', change)
    const entering = document.fullscreenElement
      ? undefined
      : document.documentElement.requestFullscreen?.()
    if (entering) {
      entering.then(open, open)
      timers.push(setTimeout(open, 600))
    } else open()
    return () => {
      alive = false
      timers.forEach(clearTimeout)
      clearTimeout(still.current)
      engine.current?.stop()
      document.removeEventListener('fullscreenchange', change)
      if (document.fullscreenElement) document.exitFullscreen().catch(() => {})
    }
  }, [])
  useEffect(() => {
    engine.current?.feed({
      seed: track.seed,
      cover: track.cover,
      playing: track.playing && phase !== 'out',
    })
  }, [track.seed, track.cover, track.playing, phase])
  useEffect(() => {
    if (!intro) return
    const id = setTimeout(() => setIntro(false), 1500)
    return () => clearTimeout(id)
  }, [intro])
  // The video comes in by itself while the scenes are up. Its place in the song
  // is worked out once and remembered.
  const own = wanted && motionOn() ? track.film?.key : undefined
  // a video over the phone's own line costs money: nothing of it is fetched
  // until that was agreed to, here or for good in the settings. An answer here
  // holds until the wall is left; the network is looked at again for every song.
  const [spend, setSpend] = useState(
    () =>
      ({ always: true, never: false })[choice('mv-data')] as
        boolean | undefined,
  )
  const costly = useMemo(() => !!own && metered(), [own])
  const asking = costly && spend === undefined
  const reel = costly && !spend ? undefined : own
  useEffect(() => {
    if (!reel || !track.film) return
    const { load, sound, follow } = track.film
    let here = true
    let stop: (() => void) | undefined
    async function roll() {
      const { url, spare, height } = await load()
      if (!here || !url) return
      const known = recall(reel!)
      setLines(height || 0)
      // listening takes about ten seconds; until then the scenes go on
      engine.current?.reel([url, spare], known, follow && 16000)
      stop = follow?.(known || [], (cuts) => {
        recall(reel!, cuts)
        engine.current?.tune(cuts)
      })
      if (known !== undefined || !sound) return
      // the first part is quick to get and usually settles it; the whole also
      // tells where the video leaves the song half-way
      for (const rest of [false, true]) {
        const both = await sound(rest)
        if (!here) return
        // nothing to compare: it plays from the start, without waiting
        const cuts = both && (await align(both.song, both.film))
        if (!both) return engine.current?.tune(null)
        if (rest) recall(reel!, cuts)
        if (here && (cuts || rest)) engine.current?.tune(cuts)
      }
    }
    roll().catch((e) => {
      fault('REEL', e)
      if (here) engine.current?.tune(null)
    })
    return () => {
      here = false
      stop?.()
      engine.current?.reel()
    }
  }, [reel])

  const length = track.duration > 0 ? track.duration : 0
  const ratio = length ? Math.min(1, track.position / length) : 0
  const { aim, held, setAim } = useAim(ratio)
  useEffect(() => {
    engine.current?.time(
      time || (() => track.position),
      held == null ? undefined : held * length,
    )
  })
  const showing = film === 'sync' || film === 'free'
  useStep('mv ' + film)
  const calm = idle && held == null && (track.playing || !showing)
  const remain =
    track.duration > 0 ? Math.max(0, track.duration - track.position) : NaN
  const sec = Math.floor(track.position)
  const rows = [0, 1, 2].map(
    (i) => pad(mix(num, sec, i), 3) + ' ' + pad(mix(sec, num, i + 3), 3),
  )
  const hold = (e: MouseEvent) => e.preventDefault()

  return (
    <>
      <i className="arc-veil" aria-hidden="true" />
      <dialog
        ref={dialog}
        className={
          'arc' +
          (intro ? ' intro' : '') +
          (calm || !hud ? ' idle' : '') +
          (showing ? ' film' : '')
        }
        data-phase={phase}
        tabIndex={-1}
        aria-label={tr('沉浸模式')}
        onCancel={(e) => {
          e.preventDefault()
          leave()
        }}
        onClose={() => {
          if (relift.current) relift.current = false
          else exit()
        }}
        onMouseMove={wake}
        onClick={skip}
        onKeyDown={(e) => {
          if (e.ctrlKey || e.metaKey || e.altKey) return
          if (now.current === 'boot' || now.current === 'load') skip()
          wake()
          if (e.code === 'KeyH') setHud((h) => !h)
          else if (e.code === 'KeyV' && track.film) want(!wanted)
          else if (e.code === 'KeyF') leave()
          else if (e.code === 'ArrowLeft' && track.can.prev) prev()
          else if (e.code === 'ArrowRight' && track.can.next) next()
          else return
          e.preventDefault()
        }}
      >
        <svg className="defs" width="0" height="0" aria-hidden="true">
          <filter id="arc-duo" colorInterpolationFilters="sRGB">
            <feColorMatrix type="saturate" values="0" />
            <feComponentTransfer>
              <feFuncR type="linear" slope="1.25" intercept="-0.06" />
              <feFuncG type="linear" slope="1.25" intercept="-0.06" />
              <feFuncB type="linear" slope="1.25" intercept="-0.06" />
            </feComponentTransfer>
            <feComponentTransfer>
              <feFuncR
                type="discrete"
                tableValues="0.027 0.090 0.216 0.482 0.153 0.525"
              />
              <feFuncG
                type="discrete"
                tableValues="0.020 0.051 0.125 0.216 0.765 0.941"
              />
              <feFuncB
                type="discrete"
                tableValues="0.102 0.369 0.788 0.918 0.867 0.933"
              />
            </feComponentTransfer>
          </filter>
        </svg>
        <canvas className="arc-wall" ref={canvas} aria-hidden="true" />
        <i className="arc-screen" aria-hidden="true" />
        {intro && (
          <Mosaic
            seed={num}
            cols={24}
            rows={14}
            spread={12}
            className="arc-drop"
          />
        )}
        {(phase === 'boot' || phase === 'load') && (
          <div className={'arc-intro ' + phase} aria-hidden="true">
            {phase === 'load' && <Load seed={num} node={track.source} />}
          </div>
        )}
        {(phase === 'on' || phase === 'out') && (
          <div className={'arc-hud' + (hud ? '' : ' off')}>
            <div className="arc-top" aria-hidden="true">
              <span>TX-{hex(num)}</span>
              <i />
              <span>
                {n.node} · {n.mhz.toFixed(1)} MHZ
              </span>
              <i />
              <span>GRD {track.grade}</span>
              <i />
              <span className={track.playing ? 'on' : ''}>
                LNK {track.playing ? 'LIVE' : 'HOLD'}
              </span>
              <i />
              <span className={showing ? 'on' : ''}>
                {showing
                  ? 'MV ' + lines + 'P · ' + film.toUpperCase()
                  : film === 'wait'
                    ? 'MV LOAD'
                    : 'MV ---'}
              </span>
            </div>
            {['a', 'b', 'c', 'd'].map((c) => (
              <i key={c} className={'cross arc-x ' + c} aria-hidden="true" />
            ))}
            <div className="arc-read l" aria-hidden="true">
              <b>RX {hex(num >>> 8, 4)}</b>
              {rows.map((r, i) => (
                <span key={i}>{r}</span>
              ))}
            </div>
            <div className="arc-read r" aria-hidden="true">
              <Logo />
              <span>
                {rows.slice(1).map((r, i) => (
                  <em key={i} data-t={r.split(' ').reverse().join(' ')} />
                ))}
                <em data-t={'Q ' + clock(track.position)} />
              </span>
            </div>
            <div className="arc-core">
              <span className={'arc-link' + (track.playing ? ' live' : '')}>
                <Sprite name="phones" />
                <Wire
                  ratio={ratio}
                  duration={length}
                  aim={aim}
                  setAim={setAim}
                  seek={length ? seek : undefined}
                />
                <Sprite name="tower" />
              </span>
              <b className="arc-state">
                {track.playing
                  ? tr('正在播放…')
                  : track.waiting
                    ? tr('网络不通，恢复后会自动接着播放。')
                    : tr('已暂停')}
              </b>
              <strong className="arc-title" key={'t' + track.seed}>
                <span>
                  <Tall text={track.title} />
                </span>
              </strong>
              <span className="arc-sub">
                <span>
                  {track.artist} · {tr(n.name)}
                </span>
              </span>
              {track.line && (
                <em className="arc-line" key={'l' + track.line}>
                  <span>{track.line}</span>
                  {track.sub && <small>{track.sub}</small>}
                </em>
              )}
            </div>
            <div className="arc-pads">
              <button
                disabled={!track.can.prev}
                onMouseDown={hold}
                onClick={prev}
              >
                <SkipBack />
                {tr('上一首')}
              </button>
              <button
                disabled={!track.can.toggle}
                onMouseDown={hold}
                onClick={toggle}
              >
                {track.playing || track.waiting ? <Pause /> : <Play />}
                {track.playing || track.waiting ? tr('暂停') : tr('播放')}
              </button>
              <button
                disabled={!track.can.next}
                onMouseDown={hold}
                onClick={next}
              >
                <SkipForward />
                {tr('下一首')}
              </button>
              <button onMouseDown={hold} onClick={leave}>
                <Minimize2 />
                {tr('退出沉浸')}
              </button>
            </div>
            <div className="arc-bar" aria-hidden="true">
              <span className="arc-keys">
                <Key>ESC</Key>
                {tr('退出沉浸')}
                <Key>H</Key>
                {tr('隐藏界面')}
                <Key>SPACE</Key>
                {tr('播放 / 暂停')}
                <Key>← →</Key>
                {tr('切歌')}
                {track.film && (
                  <>
                    <Key>V</Key>
                    {wanted ? tr('关闭 MV') : tr('播放 MV')}
                  </>
                )}
              </span>
              <span className="arc-pill">
                <b>{n.node}</b>
                <i />
                {tr(n.name)}
              </span>
              <span
                className={
                  'arc-count' + (track.playing && remain <= 10 ? ' hot' : '')
                }
              >
                {Number.isFinite(remain) ? '−' + clock(remain) : 'LIVE'}
              </span>
            </div>
          </div>
        )}
        {asking && phase === 'on' && (
          <div
            className="arc-ask"
            role="alertdialog"
            aria-label={tr('正在使用流量')}
          >
            <b>{tr('正在使用流量')}</b>
            <p>
              {tr('播放 MV 一首约用 80–330 MB。不播放时，沉浸模式照常显示。')}
            </p>
            <span>
              <button onMouseDown={hold} onClick={() => setSpend(false)}>
                {tr('不播放 MV')}
              </button>
              <button
                className="acid"
                onMouseDown={hold}
                onClick={() => setSpend(true)}
              >
                {tr('播放 MV')}
              </button>
            </span>
          </div>
        )}
        {!hud && phase === 'on' && (
          <span className="arc-ghost" aria-hidden="true">
            <Key>H</Key>
            {tr('显示界面')}
          </span>
        )}
      </dialog>
    </>
  )
}
