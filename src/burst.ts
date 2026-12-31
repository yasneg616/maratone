import { apartness } from './halves'
import { cover, lay, look, sizeOf } from './acts'
import { curve, random } from './moves'
import { glow } from './tint'
import { bySoftware } from './gl'

/* Between the cover and the ring. On the way in the cover is drawn together, where it
   stands, into the disc that is the ring's middle, and leaves the ring behind that has
   been there under it; the block takes both along to the middle of the window (the
   style sheet does that: ring-open, ring-glide). On the way back the disc bursts: its
   edge runs out over the cover's half, and slabs are thrown out before it.
   Edges go in steps and time does not: this is half a window. The page is in its last
   state already, or goes there when `done` is called; what is painted here lies over
   it and ends as the same picture. */

/** how long the way in takes, as in relay.css (--glide) */
export const IN = 460
const OUT = 620
/** the block and the plate begin at once, and land softly */
const glide = curve(0.45, 0, 0.12, 1)
/** gives way slowly, then all at once, and lands */
const swell = curve(0.5, 0.02, 0.42, 1)
/** a paused cover is shut again first: the part of the way that takes */
const SHUT = 0.14

const clamp = (n: number) => Math.max(0, Math.min(1, n))
const html = document.documentElement
let turn = 0
/** The cover in somebody's hand, who pulls at the block: how far it is wanted, and
    what comes once it is there after they have let go. */
let hand: { goal: number; done?: () => void } | undefined
/** Whatever is under way ends here. */
export function burstOff() {
  ++turn
  hand = undefined
  document.querySelectorAll('.ring-paint').forEach((c) => c.remove())
  html.classList.remove('ring-coming')
}
const parts = () => {
  const plate = document.querySelector<HTMLElement>('#root .plate')
  const img = plate && cover(plate)
  const disc = plate?.querySelector<HTMLCanvasElement>('.orbit-disc')
  return plate && img?.complete && img.naturalWidth && disc
    ? { plate, img, disc }
    : null
}
const sheet = (w: number, h: number) => {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  return c
}
const mix = (a: number, b: number, k: number) => a + (b - a) * k
/** A named software renderer or a card whose measured ring performance has
    already required less work. Both need bounded transition canvases. */
const reduced = () =>
  bySoftware() || !!document.querySelector('.plate-ring[data-reduced]')
function pixelScale(w: number, h: number) {
  const d = Math.min(2, devicePixelRatio || 1)
  return reduced() ? Math.min(d, Math.sqrt(160000 / Math.max(1, w * h))) : d
}
/** The colours of the slabs, and two prints: crosses, and points. */
function inks(plate: HTMLElement, d: number) {
  const css = getComputedStyle(plate)
  const rgb = (zone: 'ring' | 'ring2') =>
    `rgb(${glow(zone).map((n) => Math.round(n * 255))})`
  const [blue, acid] = [rgb('ring'), rgb('ring2')]
  const dark = css.getPropertyValue('--void')
  const pattern = (n: number, ground: string, ink: string, draw: Path2D) => {
    const c = sheet(n, n)
    const x = c.getContext('2d')!
    x.fillStyle = ground
    x.fillRect(0, 0, n, n)
    x.fillStyle = ink
    x.scale(n / 10, n / 10)
    x.fill(draw)
    return x.createPattern(c, 'repeat')!
  }
  const plus = pattern(
    Math.max(1, Math.round(10 * d)),
    dark,
    acid,
    new Path2D('M4 2h2v2h2v2H6v2H4V6H2V4h2z'),
  )
  const dots = pattern(
    Math.max(1, Math.round(4 * d)),
    blue,
    css.getPropertyValue('--chalk'),
    new Path2D('M0 0h5v5H0z'),
  )
  return { blue, acid, dark, plus, dots }
}
/** Shares of a circle, uneven: which one a direction belongs to. */
function shares<T>(n: number, r: () => number, each: (i: number) => T) {
  let sum = 0
  const list = Array.from({ length: n }, (_, i) => {
    sum += 0.5 + r()
    return { to: sum, ...each(i) }
  })
  const spin = r()
  return (x: number, y: number) => {
    const a = (Math.atan2(y, x) / (2 * Math.PI) + 1 + spin) % 1
    return list.find((q) => a < q.to / sum) ?? list[0]
  }
}
/** The cells of a box, with how far each is from a point. */
function grid(w: number, h: number) {
  const s = Math.max(6, Math.round(h / 58))
  const cols = Math.ceil(w / s)
  const rows = Math.ceil(h / s)
  const small = sheet(cols, rows)
  const pen = small.getContext('2d')!
  const bits = pen.createImageData(cols, rows)
  return {
    s,
    cols,
    rows,
    /** Keeps of a picture the cells that are wanted. */
    only(x: CanvasRenderingContext2D, wanted: (i: number) => boolean) {
      for (let i = 0; i < cols * rows; i++)
        bits.data[i * 4 + 3] = wanted(i) ? 255 : 0
      pen.putImageData(bits, 0, 0)
      x.globalCompositeOperation = 'destination-in'
      x.imageSmoothingEnabled = false
      x.drawImage(small, 0, 0, cols * s, rows * s)
      x.imageSmoothingEnabled = true
      x.globalCompositeOperation = 'source-over'
    },
  }
}
type Paint = (t: number) => void
/** Shows it from the first picture on, until `end`. */
function play(mine: number, paint: Paint, end: number, done: () => void) {
  let began = 0
  let drew = -Infinity
  const interval = reduced() ? 1000 / 24 : 0
  const run = () => {
    if (mine !== turn) return
    // the plate waits for the ring's first picture (frame.tsx), and so does this
    if (!began && !html.classList.contains('ring-hold'))
      began = performance.now()
    const t = began ? Math.min(performance.now() - began, end) : 0
    // A held picture is still the same picture; on software renderers leave
    // time between frames for input and compositing, but always draw the end.
    if (t !== drew && (t === end || t - drew >= interval)) {
      paint(t)
      drew = t
    }
    if (t < end) requestAnimationFrame(run)
    else done()
  }
  run()
}

/** Looks at the page as it is with the ring shut, before anybody can see it so. */
function split<T>(look: () => T) {
  const was = html.className
  html.classList.add('ring-look')
  html.classList.remove(
    'ring-view',
    'ring-opening',
    'ring-closing',
    'ring-hold',
    'ring-drag',
    'ring-snap',
  )
  const seen = look()
  html.className = was
  return seen
}
/** What the cover looks like, before the page goes over to the ring. */
export const coverLook = () =>
  /ring-/.test(html.className) ? split(standing) : standing()
function standing() {
  const p = parts()
  if (!p) return
  const { plate, img } = p
  const halves = plate.querySelector('.halves-apart')
  return {
    w: plate.clientWidth,
    h: plate.clientHeight,
    zoom: sizeOf(img),
    apart: halves && {
      ...apartness(halves),
      paper: getComputedStyle(halves).backgroundColor,
    },
  }
}
export type CoverLook = NonNullable<ReturnType<typeof coverLook>>

/** The cover becomes the disc. It is painted on a sheet as large as the cover, which
    has its middle where the ring has its own, wherever that is just now. What comes
    back paints it at a part of the way, 0 to 1. */
function gathering(from: CoverLook) {
  const p = parts()
  if (!p) return
  const { plate, img, disc } = p
  const d = pixelScale(from.w, from.h)
  const w = Math.round(from.w * d)
  const h = Math.round(from.h * d)
  const top = parseFloat(getComputedStyle(plate).getPropertyValue('--top')) || 0
  const c = sheet(w, h)
  c.className = 'ring-paint ring-in'
  c.ariaHidden = 'true'
  c.style.width = from.w + 'px'
  c.style.height = from.h + 'px'
  // the strip at the top is there in both views and stays free
  c.style.clipPath = `inset(${top}px 0 0 0)`
  const x = c.getContext('2d')!
  const layer = sheet(w, h)
  const l = layer.getContext('2d')!
  const { blue, acid, dark } = inks(plate, d)
  const r = random(Math.floor(performance.now()))
  const colours = [blue, dark, blue, acid]
  const share = shares(16, r, (i) => ({
    ink: colours[i % 4],
    lead: 0.05 + r() * 0.26,
    deep: r() * 0.1,
  }))
  const g = grid(w, h)
  const cx = w / 2
  // the cover lies under the strip as well, the ring does not
  const y0 = h / 2
  const y1 = h / 2 + (top / 2) * d
  c.style.top = `calc(var(--top) + (100cqh - var(--top)) / 2 - ${top / 2}px)`
  const r0 = (disc.getBoundingClientRect().width / 2) * d
  const r1 = Math.hypot(w, h) / 2 + g.s * 2
  const cells = Array.from({ length: g.cols * g.rows }, (_, i) => {
    const X = ((i % g.cols) + 0.5) * g.s - cx
    const Y = (Math.floor(i / g.cols) + 0.5) * g.s
    return { X, Y, ...share(X, Y - y1), luck: r() }
  })
  const [nw, nh] = [img.naturalWidth, img.naturalHeight]
  const picture = print?.of === img.currentSrc ? print.map : img
  const k0 = Math.max(w / nw, h / nh) * from.zoom
  const k1 = (2 * r0) / Math.min(nw, nh)
  plate.append(c)
  html.classList.add('ring-coming')
  return (way: number) => {
    x.clearRect(0, 0, w, h)
    const shut = from.apart ? SHUT : 0
    if (way < shut) return halved(x, img, w, h, d, from, 1 - way / shut)
    const k = (way - shut) / (1 - shut)
    const cy = mix(y0, y1, k)
    const at = r1 * (r0 / r1) ** k
    const far = (i: number) => Math.hypot(cells[i].X, cells[i].Y - cy)
    // what it has left stays for a few pictures, as flat colour
    if (k < 1)
      cells.forEach(({ ink, lead }, i) => {
        const f = far(i)
        if (f < at || f > at * (1 + lead * Math.sin(k * Math.PI))) return
        x.fillStyle = ink
        x.fillRect((i % g.cols) * g.s, Math.floor(i / g.cols) * g.s, g.s, g.s)
      })
    const size = k0 * (k1 / k0) ** k
    const [W, H] = [nw * size, nh * size]
    l.clearRect(0, 0, w, h)
    // no better quality than this one: a card that is asked for more stops for it the
    // first time, and in these pictures nobody sees the difference
    l.drawImage(picture, cx - W / 2, cy - H / 2, W, H)
    // the violet print of the disc comes through before it has arrived
    const violet = clamp((k - 0.55) / 0.42)
    const near = at < r0 * 1.03
    if (near) {
      l.globalCompositeOperation = 'destination-in'
      l.beginPath()
      l.arc(cx, cy, at, 0, 7)
      l.fill()
      l.globalCompositeOperation = 'source-over'
    } else g.only(l, (i) => far(i) < at * (1 - cells[i].deep * (1 - k)))
    x.drawImage(layer, 0, 0)
    if (!violet) return
    const side = Math.min(W, H)
    l.clearRect(0, 0, w, h)
    l.imageSmoothingEnabled = false
    l.drawImage(disc, cx - side / 2, cy - side / 2, side, side)
    l.imageSmoothingEnabled = true
    g.only(l, (i) => cells[i].luck < violet && far(i) < at)
    x.save()
    x.beginPath()
    x.arc(cx, cy, Math.min(at, side / 2), 0, 7)
    x.clip()
    x.drawImage(layer, 0, 0)
    x.restore()
  }
}
/** The whole way in, by itself. */
export function burstIn(from: CoverLook) {
  burstOff()
  const paint = gathering(from)
  if (paint) play(turn, (t) => paint(glide(t / IN)), IN, burstOff)
}
/** The cover, ready to be painted. A large one takes a while to unpack, and that would
    be in the middle of the way in; so it is done as soon as there is a new one, while
    nobody waits for it. */
let print: { of: string; map: ImageBitmap } | undefined
const MOST = 1400
export async function burstReady(img: HTMLImageElement) {
  const { currentSrc: of, naturalWidth: w, naturalHeight: h } = img
  if (!w || print?.of === of) return
  const k = Math.min(1, MOST / Math.max(w, h))
  const map = await createImageBitmap(img, {
    resizeWidth: Math.round(w * k),
    resizeHeight: Math.round(h * k),
    resizeQuality: 'high',
  })
  if (img.currentSrc !== of) return map.close()
  print?.map.close()
  print = { of, map }
}
/** The block has been taken: the cover follows the hand. */
export function burstHold(from: CoverLook) {
  burstOff()
  const paint = gathering(from)
  if (!paint) return
  const mine = turn
  const me = (hand = { goal: 0 } as NonNullable<typeof hand>)
  let at = 0
  let last = performance.now()
  const run = () => {
    if (mine !== turn) return
    const now = performance.now()
    at += (me.goal - at) * (1 - Math.exp((last - now) / 55))
    last = now
    if (me.done && Math.abs(me.goal - at) < 0.004) {
      burstOff()
      return me.done()
    }
    paint(at)
    requestAnimationFrame(run)
  }
  run()
}
export function burstPull(goal: number) {
  if (hand) hand.goal = clamp(goal)
}
/** The hand lets go, and the cover goes one way or the other. False: there was none
    in it. */
export function burstLet(open: boolean, done: () => void) {
  if (!hand) return false
  hand.goal = open ? 1 : 0
  hand.done = done
  return true
}
/** A paused cover, its halves `gap` as far apart as they stand then (1 to 0). */
function halved(
  x: CanvasRenderingContext2D,
  img: HTMLImageElement,
  w: number,
  h: number,
  d: number,
  { apart, zoom }: CoverLook,
  gap: number,
) {
  if (!apart) return
  const { over, under, side, paper } = apart
  const q = gap * d
  x.fillStyle = paper
  x.fillRect(0, 0, w, h)
  for (const way of [-1, 1]) {
    x.save()
    x.translate(way * apart.gap * q, 0)
    x.beginPath()
    x.rect(
      way < 0 ? side * q : w / 2,
      over * q,
      w / 2 - side * q,
      h - (over + under) * q,
    )
    x.clip()
    lay(x, img, w, h, zoom)
    x.restore()
  }
}

/** The disc bursts, and the cover stands in its half. `done` puts the page into its
    last state. False: there is no cover to be shown. */
export function burstOut(done: () => void) {
  burstOff()
  const p = parts()
  if (!p) return false
  const { plate, disc } = p
  const mine = turn
  const hole = disc.getBoundingClientRect()

  // how it is going to stand, at the same resolution as the transition
  const [box, seen] = split(() => [
    plate.getBoundingClientRect(),
    look(plate, pixelScale(plate.clientWidth, plate.clientHeight)),
  ] as const)
  if (!seen) return false
  const { canvas: last, d } = seen

  const top = parseFloat(getComputedStyle(plate).getPropertyValue('--top')) || 0
  const [w, h] = [last.width, last.height]
  const c = sheet(w, h)
  c.className = 'ring-paint'
  c.ariaHidden = 'true'
  c.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.width}px;height:${box.height}px;clip-path:inset(${top}px 0 0 0)`
  document.getElementById('root')!.append(c)
  const x = c.getContext('2d')!
  const layer = sheet(w, h)
  const l = layer.getContext('2d')!
  const { blue, acid, dark, plus, dots } = inks(plate, d)
  const colours = [blue, acid, blue, dark, plus, blue, acid, dots]
  const r = random(Math.floor(performance.now()))
  const share = shares(13, r, () => ({
    ink: colours[Math.floor(r() * colours.length)],
    lead: r() * 0.16 - 0.04,
    deep: 0.14 + r() * 0.26,
    gap: r() < 0.24,
  }))
  const g = grid(w, h)
  const cx = (hole.x + hole.width / 2 - box.x) * d
  const cy = (hole.y + hole.height / 2 - box.y) * d
  const r0 = (hole.width / 2) * d
  const corners = [0, w].flatMap((a) =>
    [0, h].map((b) => Math.hypot(a - cx, b - cy)),
  )
  const r1 = (Math.max(...corners) + 20) * 1.3
  const cells = Array.from({ length: g.cols * g.rows }, (_, i) => {
    const X = ((i % g.cols) + 0.5) * g.s - cx
    const Y = (Math.floor(i / g.cols) + 0.5) * g.s - cy
    return { far: Math.hypot(X, Y), ...share(X, Y) }
  })
  const START = 60
  play(
    mine,
    (t) => {
      x.clearRect(0, 0, w, h)
      if (t < START) return
      const k = swell((t - START) / OUT)
      const at = mix(r0, r1, k)
      // the picture comes to rest as the edge runs over it
      const big = 1 + 0.4 * (1 - k)
      l.clearRect(0, 0, w, h)
      l.setTransform(big, 0, 0, big, cx * (1 - big), cy * (1 - big))
      l.drawImage(last, 0, 0)
      l.setTransform(1, 0, 0, 1, 0, 0)
      const edge = (i: number) => at * (1 - cells[i].deep * (1 - k * 0.4))
      g.only(l, (i) => cells[i].far < edge(i))
      x.drawImage(layer, 0, 0)
      cells.forEach(({ far, lead, gap, ink }, i) => {
        if (gap || far < edge(i) || far >= at * (1 + lead)) return
        x.fillStyle = ink
        x.fillRect((i % g.cols) * g.s, Math.floor(i / g.cols) * g.s, g.s, g.s)
      })
    },
    START + OUT,
    () => {
      x.drawImage(last, 0, 0)
      done()
      // until the page has been drawn once as it is now
      requestAnimationFrame(() =>
        requestAnimationFrame(() => mine === turn && burstOff()),
      )
    },
  )
  return true
}
