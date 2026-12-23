/* A movement of several parts on one line of time. Every animation on it is paused and
   set to the moment that is being shown, so the line can wait at a gate until a
   platform has answered, or for as long as somebody points at what moves. */

/** One picture of 24 a second: the step of everything small. */
export const F = 1000 / 24
export const OUT = 'cubic-bezier(.16,.84,.2,1)'
export const IN = 'cubic-bezier(.7,0,.95,.5)'
export const BOTH = 'cubic-bezier(.76,0,.14,1)'
export const SLIDE = 'cubic-bezier(.22,.72,.18,1)'

const canSpring = CSS.supports('transition-timing-function', 'linear(0, 1)')
/** Goes past its end by `over` and comes back. */
export function spring(over: number) {
  // the web view of an old phone does not know linear()
  if (!canSpring) return 'cubic-bezier(.2,1.4,.4,1)'
  const ln = -Math.log(over)
  const z = ln / Math.hypot(Math.PI, ln)
  const w = 5.2 / z
  const d = w * Math.sqrt(1 - z * z)
  const at = (t: number) =>
    1 -
    Math.exp(-z * w * t) * (Math.cos(d * t) + ((z * w) / d) * Math.sin(d * t))
  return `linear(${Array.from({ length: 41 }, (_, i) =>
    i === 40 ? 1 : at(i / 40).toFixed(4),
  ).join()})`
}

/** An easing for what is painted by hand. */
export function curve(x1: number, y1: number, x2: number, y2: number) {
  const at = (p: number, q: number, t: number) =>
    3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + t ** 3
  return (x: number) => {
    if (x <= 0 || x >= 1) return x <= 0 ? 0 : 1
    let low = 0
    let high = 1
    for (let i = 0; i < 16; i++) {
      const mid = (low + high) / 2
      if (at(x1, x2, mid) < x) low = mid
      else high = mid
    }
    return at(y1, y2, low)
  }
}
export const both = curve(0.76, 0, 0.14, 1)

/** The same numbers for the same seed. */
export const random = (s: number) => () => {
  s = (s + 0x6d2b79f5) | 0
  let t = Math.imul(s ^ (s >>> 15), 1 | s)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}

/** when, how it looks then, and how it goes on from there */
type Step = [at: number, look: Keyframe, easing?: string]
type Way = {
  /** does not wait at a gate */
  free?: boolean
  fill?: FillMode
  /** the backdrop of a dialog, for one */
  part?: string
}

export class Moves {
  private parts: { a: Animation; free?: boolean }[] = []
  private paints: ((t: number, waited: number) => void)[] = []
  private gates: { at: number; open: () => boolean }[] = []
  private frame = 0
  private t = 0
  private real = 0
  private end = 0

  private rests?: number[]

  /** Without motion: only these moments are shown, at which nothing moves. */
  only(rests: number[]) {
    this.rests = rests
  }

  key(el: Element | null | undefined, steps: Step[], way: Way = {}) {
    if (!el) return
    const from = steps[0][0]
    const till = steps.at(-1)![0]
    const a = el.animate(
      steps.map(([at, look, easing = 'linear']) => ({
        ...look,
        offset: (at - from) / (till - from),
        easing,
      })),
      {
        delay: from,
        duration: till - from,
        fill: way.fill ?? 'both',
        pseudoElement: way.part,
      },
    )
    a.pause()
    this.parts.push({ a, free: way.free })
    this.end = Math.max(this.end, till)
  }
  to(
    el: Element | null | undefined,
    from: Keyframe,
    to: Keyframe,
    at: number,
    ms: number,
    easing?: string,
    way?: Way,
  ) {
    this.key(
      el,
      [
        [at, from, easing],
        [at + ms, to],
      ],
      way,
    )
  }
  /** Shows itself from the left, in so many steps. */
  print(
    el: Element | null | undefined,
    at: number,
    ms: number,
    steps: number,
    way?: Way,
  ) {
    this.to(
      el,
      { clipPath: 'inset(0 100% 0 0)' },
      { clipPath: 'inset(0)' },
      at,
      ms,
      `steps(${steps})`,
      way,
    )
  }
  /** Draws every moment, the last one at `till`; `waited` is how long the line has
      stood at gates. */
  paint(draw: (t: number, waited: number) => void, till = 0) {
    this.paints.push(draw)
    this.end = Math.max(this.end, till)
  }
  /** The line stands at this moment until it is open. */
  gate(at: number, open: () => boolean) {
    this.gates.push({ at, open })
  }

  private show() {
    let { t, real } = this
    if (this.rests) {
      const next = this.rests.find((at) => at >= t)
      t = next ?? this.end
      real = t
    }
    for (const { a, free } of this.parts)
      a.currentTime = free ? Math.max(real, t) : t
    for (const draw of this.paints) draw(t, real - t)
  }
  /** From `from` to its end. */
  play(done?: () => void, from = 0) {
    this.t = this.real = from
    this.show()
    let last = performance.now()
    const tick = (now: number) => {
      // a window that was hidden goes on where it was
      const ms = Math.min(100, Math.max(0, now - last))
      last = now
      this.real += ms
      let next = this.t + ms
      for (const { at, open } of this.gates)
        if (this.t <= at && next >= at && !open()) next = Math.min(next, at)
      this.t = next
      this.show()
      if (this.t < this.end) this.frame = requestAnimationFrame(tick)
      else done?.()
    }
    this.frame = requestAnimationFrame(tick)
  }
  /** Straight on to this moment, past every gate before it. */
  skip(to: number) {
    if (this.t >= to) return
    this.t = to
    this.real = Math.max(this.real, to)
    this.gates = this.gates.filter(({ at }) => at > to)
  }
  /** Everything looks as the style sheet says. */
  stop() {
    cancelAnimationFrame(this.frame)
    for (const { a } of this.parts) a.cancel()
    this.parts = []
    this.paints = []
  }
}
