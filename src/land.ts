/* What is on the ring (rings.tsx draws it): land that is taken, piece by piece. No slab
   ever moves. From one picture to the next it is there, another colour has it, or it is
   gone. That is how the loading screen in the reference footage does it, picture by
   picture: one of solid blue, two in which every line is lit, a hard cut to a few lone
   slabs, and then one after the other until the ring is full.
   Here the bass drum says when: each hit puts in the next piece. When nothing is left to
   do the ring lights up once, and the next one begins with other borders. The snare
   chips splinters off.
   A heavy hit now and then damages the picture for four pictures or so: blocks have the
   other colour, strips show the ring from somewhere else, or a slab loses its picture.
   Then all is as before. The damage is only on what is seen (`out`): where a line is sung
   the ring shows what is under it (`bare`), so the words stay whole. */

/** columns round, and rows from the cover outwards; the slabs end at BODY */
export const A = 720
export const R = 72
export const BODY = 48
export const CLEAR = 0
export const FAC = 1
export const ACID = 2
export const DOTS = 3
export const SCAN = 4
export const WEAVE = 5
/** the lines of the picture in which all of it is lit */
export const PALE = 6
export const DIM = 7

/** A piece of the wall: columns and rows. */
export type Place = { a: number; w: number; r0: number; r1: number }
type Lane = [to: number, tone: number]
export const wrap = (a: number) => ((a % A) + A) % A

/** What a slab can look like, from the cover outwards. Some leave their inner part
    free. */
const SKINS = {
  blue: [[48, FAC]],
  low: [[39, FAC]],
  thin: [[13, FAC]],
  rim: [
    [23, CLEAR],
    [51, FAC],
  ],
  inner: [
    [19, ACID],
    [23, DOTS],
    [26, SCAN],
  ],
  outer: [
    [25, CLEAR],
    [51, ACID],
  ],
  core: [
    [16, ACID],
    [20, DOTS],
    [48, FAC],
  ],
  crown: [
    [22, FAC],
    [24, SCAN],
    [51, ACID],
  ],
} satisfies Record<string, Lane[]>
type Skin = keyof typeof SKINS
/** What becomes of each of them: mostly blue takes it in the end. */
const LIVES: Skin[][] = [
  ['thin', 'blue'],
  ['rim', 'blue'],
  ['blue'],
  ['outer', 'crown'],
  ['inner', 'core', 'blue'],
  ['low', 'blue'],
  ['inner', 'core'],
  ['outer', 'crown', 'blue'],
  ['thin', 'core'],
  ['rim', 'low'],
  ['blue'],
]
/** so many are there from the start */
const FIRST = 4
/** what a ring that has just come builds by itself, of all there is to do */
const SELF = 0.5
/** pictures from one piece to the next while it does that */
const EVERY = 2
/** how many pictures it is lit for: one solid, the others all lines */
const FLASH = 3
/** hits for which a full ring stays as it is */
const STAY = 2

/** Of the heavy hits every fourth does damage, or the first after so many pictures: about
    every two seconds. */
const HEAVY = 0.55
const FOURTH = 4
const LONG = 24 * 2.2

type Slab = {
  a: number
  w: number
  life: Skin[]
  /** how far it is in that; −1: not there yet */
  at: number
  /** columns that its two sides leave free, row by row */
  lead: number[]
  tail: number[]
  /** rows by which the borders of its lanes differ, column by column */
  steps: number[][]
}
type Mark = { a: number; r: number; w: number; h: number; tone: number }
/** a loose arc beyond the rim */
type Stray = {
  a: number
  w: number
  r0: number
  r1: number
  ends: number[]
  tone: number
}
/** Damage: after `wait` pictures it is there for `life` of them. `n`: which one it is. */
type Fault = {
  wait: number
  life: number
  n: number
  draw(out: Uint8Array, was: Uint8Array, n: number): void
}
type Kind = 'swap' | 'tear' | 'cut'
/** How much is seen of a hit (settings): pieces for each hit, and splinters. */
const FORCE: Record<string, [pieces: number, splinters: number]> = {
  s: [0.5, 0.5],
  m: [1, 1],
  l: [2, 1.8],
}

export class Land {
  /** the picture is not the one that was painted last */
  changed = true
  /** pictures for which it is still lit as a whole */
  private flash = FLASH
  private slabs: Slab[] = []
  private strays: Stray[] = []
  private marks: Mark[] = []
  /** the slabs that something happens to next, in this order */
  private todo: Slab[] = []
  /** all there was to do */
  private all = 1
  private opening = true
  private wait = 0
  private stay = STAY
  /** parts of a piece that weak hits have saved up */
  private saved = 0
  private next = 0
  private rounds = 0
  /** heavy hits do damage (界面动效) */
  faulty = false
  private faults: Fault[] = []
  /** heavy hits, and pictures, since the last damage */
  private hits = 0
  private since = 0
  private kind?: Kind
  private kinds: Kind[] = []

  /** `calm`: without the flash */
  constructor(
    private r: () => number,
    calm = false,
  ) {
    if (calm) this.flash = 0
    this.lay()
    // the window only has room beyond the rim towards its corners
    const spots = this.mix([24, 156, 204, 336])
    this.strays = [ACID, FAC, ACID].map((tone, i) => {
      const w = this.int(44, 84)
      const r0 = this.int(53, 58)
      return {
        a: spots[i] * 2 - (w >> 1) + this.int(-10, 10),
        w,
        r0,
        r1: r0 + this.int(6, 11),
        ends: this.stairs(14, [2, 6], 9, 0.3),
        tone,
      }
    })
  }
  private int(a: number, b: number) {
    return a + Math.floor(this.r() * (b - a + 1))
  }
  private mix<T>(list: T[]) {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.int(0, i)
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }
  /** Runs that share one offset: the steps in every border. */
  private stairs(n: number, run: [number, number], most: number, flat: number) {
    const out: number[] = []
    while (out.length < n) {
      const v = this.r() < flat ? 0 : this.int(0, most)
      for (let i = this.int(...run); i > 0; i--) out.push(v)
    }
    return out
  }
  /** New borders for all of it, and only a few lone slabs. */
  private lay() {
    const lives = this.mix(LIVES)
    const first = this.mix(lives.map((_, i) => i)).slice(0, FIRST)
    // few are alike: some are very wide, some only a strip
    const wide = lives.map(() => 0.35 + this.r() ** 1.6 * 2.1)
    const sum = wide.reduce((x, y) => x + y)
    const start = this.int(0, A)
    let so = 0
    this.slabs = lives.map((life, i) => {
      const a = Math.round((so / sum) * A)
      so += wide[i]
      const w = Math.round((so / sum) * A) - a
      return {
        a: wrap(start + a),
        w,
        life,
        at: first.includes(i) ? 0 : -1,
        lead: this.stairs(R, [4, 14], 5, 0.4).map((v) => v + 1),
        tail: this.stairs(R, [4, 14], 9, 0.35).map((v) => v + 2),
        steps: Array.from({ length: 3 }, () => {
          const side = this.r() < 0.5 ? 1 : -1
          return this.stairs(w, [9, 44], 4, 0.55).map((v) => v * side)
        }),
      }
    })
    // those that are not there yet come before those that only change
    const none = this.slabs.filter((s) => s.at < 0)
    const later = this.slabs.flatMap((s) => s.life.slice(1).map(() => s))
    this.todo = [...this.mix(none), ...this.mix(later)]
    this.all = this.todo.length
    this.marks = []
    this.stay = STAY
    this.changed = true
  }
  private put(n = 1) {
    for (; n > 0 && this.todo.length; n--) {
      this.todo.shift()!.at++
      this.changed = true
    }
  }
  /** Everything there is: the one picture of a ring that stands still. */
  settle() {
    if (this.flash || this.faults.length) this.changed = true
    this.flash = 0
    this.faults = []
    this.opening = false
    this.put(this.todo.length)
  }

  /** The bass drum: the next thing happens. */
  kick(power: number, size = 'm') {
    if (this.flash) return
    if (this.todo.length) {
      this.saved += FORCE[size][0] * (power > 0.6 ? 1.6 : 1)
      const n = Math.floor(this.saved)
      this.saved -= n
      if (n) this.put(n)
    } else if (this.stay-- <= 0) {
      this.lay()
      this.opening = false
      // whoever wants to see little of it is spared the light
      this.flash = size === 's' ? 0 : FLASH
      this.faults = []
    }
    if (this.flash || !this.faulty || size === 's' || power < HEAVY) return
    if (++this.hits < FOURTH && this.since < LONG) return
    this.damage(power)
  }
  /** The three kinds in turn, in another order each round, and none twice in a row. */
  private damage(power: number) {
    this.hits = this.since = 0
    const there = this.mix(this.slabs.filter((s) => s.at >= 0))
    const some = there.slice(0, power > 0.85 ? 2 : 1)
    if (!this.kinds.length) {
      this.kinds = this.mix<Kind>(['swap', 'tear', 'cut'])
      if (this.kinds[0] === this.kind) this.kinds.reverse()
    }
    this.kind = this.kinds.shift()
    if (this.kind === 'swap') some.forEach((s) => this.swap(s))
    else if (this.kind === 'tear') this.tear(there[0], power)
    else some.forEach((s) => this.cut(s))
    this.changed = true
  }
  private fault(life: number, draw: Fault['draw'], wait = 0) {
    this.faults.push({ wait, life, n: -1, draw })
  }
  /** Blocks side by side, further and further out, have the other colour. */
  private swap(s: Slab) {
    let a = s.a + this.int(0, s.w)
    let r = this.int(0, 10)
    for (let i = 0; r < BODY - 2; i++) {
      const w = this.int(14, 58)
      const h = this.int(3, 10)
      const [x, y] = [a - (w >> 1), r]
      const other = [ACID, ACID, ACID, SCAN, DOTS][this.int(0, 4)]
      this.fault(
        this.int(2, 4),
        (out, was) => {
          for (let q = y; q < Math.min(BODY, y + h); q++)
            for (let k = 0; k < w; k++) {
              const c = q * A + wrap(x + k)
              if (was[c]) out[c] = was[c] === FAC ? other : FAC
            }
        },
        i >> 2,
      )
      a += this.int(-(w >> 1), w >> 1) + this.int(-12, 12)
      if (this.r() < 0.72) r += h
    }
  }
  /** Strips show the ring from somewhere else, from another place in every picture. */
  private tear(s: Slab, power: number) {
    const mid = s.a + (s.w >> 1) + this.int(-30, 30)
    for (let r = this.int(1, 7); r < BODY;) {
      const h = this.int(2, 6)
      const w = this.int(110, power > 0.85 ? 330 : 230)
      const [x, y] = [mid - (w >> 1) + this.int(-50, 50), r]
      const life = this.int(2, 4)
      const from = Array.from(
        { length: life },
        () => this.int(18, 90) * (this.r() < 0.5 ? 1 : -1),
      )
      this.fault(life, (out, was, n) => {
        for (let q = y; q < Math.min(BODY, y + h); q++)
          for (let k = 0; k < w; k++)
            out[q * A + wrap(x + k)] =
              // the edge that it was cut out along
              q === y ? CLEAR : was[q * A + wrap(x + k + from[n])]
      })
      r += h + this.int(1, 8)
    }
  }
  /** A slab is of one colour, then only its lines are left: the light of a new ring, on
      one piece of it. */
  private cut(s: Slab) {
    const inner = this.int(4, 20)
    const outer = this.int(26, 38)
    this.fault(4, (out, was, n) => {
      for (let r = 0; r < BODY + 3; r++)
        for (let k = s.lead[r]; k < s.w - s.tail[r]; k++) {
          const c = r * A + wrap(s.a + k)
          if (!n) out[c] = was[c] === ACID ? FAC : ACID
          else if (r >= inner && r < inner + 6) out[c] = WEAVE
          else if (r >= outer && r < outer + (n > 1 ? 2 : 5))
            out[c] = n > 1 ? PALE : SCAN
          else
            out[c] =
              ((r + n * 2) * 7) % 5 < 2 && ((k >> 4) * 13 + r + n) % 7 < 5
                ? DIM
                : CLEAR
        }
    })
  }
  /** The snare: splinters in the other colour, and notches. */
  chip(power: number, size = 'm') {
    if (this.flash) return
    for (let i = (2 + power * 3) * FORCE[size][1]; i > 0; i--) {
      let a = this.int(0, A)
      let r = this.int(2, 38)
      const tone = this.r() < 0.6 ? ACID : CLEAR
      if (this.r() < 0.5) {
        // blocks that climb outwards
        for (let k = this.int(2, 4); k > 0; k--) {
          const w = this.int(3, 15)
          const h = this.int(2, 5)
          this.marks.push({ a, r, w, h, tone })
          a += this.int(-4, w)
          r += h
        }
      } else if (this.r() < 0.5)
        this.marks.push({ a, r, w: this.int(12, 34), h: this.int(1, 3), tone })
      else this.marks.push({ a, r, w: 1, h: this.int(5, 12), tone })
    }
    this.marks = this.marks.slice(-34)
    this.changed = true
  }

  /** One picture on. True while something goes on by itself. `alone`: nothing can be
      heard, so it keeps a time of its own. */
  step(playing: boolean, alone: boolean, dt: number, size = 'm') {
    this.since++
    const busy = this.build(playing, alone, dt, size)
    if (!this.faults.length) return busy
    for (const f of this.faults) f.wait > 0 ? f.wait-- : f.n++
    this.faults = this.faults.filter((f) => f.n < f.life)
    // also the picture in which the last of it is gone
    this.changed = true
    return true
  }
  private build(playing: boolean, alone: boolean, dt: number, size: string) {
    if (this.flash) {
      this.flash--
      this.changed = true
      return true
    }
    if (this.opening) {
      // for somebody who has paused it goes on until it is full
      const left = playing ? this.all * (1 - SELF) : 0
      if (this.todo.length > left) {
        if (++this.wait % EVERY === 0) this.put()
        return true
      }
      this.opening = !playing
    }
    if (!playing || !alone) return false
    // a few hits in a row, and a pause
    this.next -= dt
    if (this.next > 0) return true
    if (this.rounds-- > 0) {
      this.kick(0.3 + this.r() * 0.6, size)
      if (this.r() < 0.4) this.chip(this.r(), size)
      this.next = 0.52
    } else {
      this.rounds = this.int(3, 8)
      this.next = 0.8 + this.r() * 1.8
    }
    return true
  }

  /** The picture, a tone for each cell; `bare` is it without the splinters. */
  paint(out: Uint8Array, bare: Uint8Array) {
    this.changed = false
    out.fill(CLEAR)
    if (this.flash) {
      if (this.flash === FLASH) this.solid(out)
      else this.lines(out)
      bare.set(out)
      return
    }
    for (const s of this.slabs) {
      if (s.at < 0) continue
      const lanes: Lane[] = SKINS[s.life[s.at]]
      const last = lanes.length - 1
      for (let r = 0; r < BODY + 4; r++)
        for (let k = s.lead[r]; k < s.w - s.tail[r]; k++)
          for (let l = 0; l <= last; l++) {
            // the rim only steps inwards
            const step = l < last ? s.steps[l][k] : -Math.abs(s.steps[l][k])
            if (r >= lanes[l][0] + step) continue
            if (lanes[l][1]) out[r * A + wrap(s.a + k)] = lanes[l][1]
            break
          }
    }
    bare.set(out)
    for (const m of this.marks)
      for (let r = m.r; r < Math.min(R, m.r + m.h); r++)
        for (let k = 0; k < m.w; k++) {
          const i = r * A + wrap(m.a + k)
          if (out[i] === FAC || (out[i] === ACID && m.tone === CLEAR))
            out[i] = m.tone
        }
    for (const s of this.strays)
      for (let r = s.r0; r < s.r1; r++)
        for (let k = s.ends[r - s.r0]; k < s.w - s.ends[r - s.r0 + 1]; k++)
          out[r * A + wrap(s.a + k)] = s.tone
    if (!this.faults.length) return
    const was = out.slice()
    for (const f of this.faults) if (f.n >= 0) f.draw(out, was, f.n)
  }
  private solid(out: Uint8Array) {
    const gap = this.int(0, A)
    for (let r = 0; r < BODY + 4; r++)
      for (let a = 0; a < A; a++)
        if (r < 16 || r > 19 || wrap(a - gap) > 420) out[r * A + a] = FAC
    for (let i = 0; i < 26; i++) {
      const [a, r] = [this.int(0, A), this.int(4, BODY)]
      const [w, h] = [this.int(1, 12), this.int(1, 4)]
      for (let y = r; y < r + h; y++) this.row(out, y, a, w, CLEAR)
    }
  }
  private lines(out: Uint8Array) {
    for (let r = 0; r < BODY + 4; r++)
      if ((r * 7) % 5 < 2)
        for (let a = 0; a < A; a++)
          if (((a >> 4) * 13 + r) % 7 < 5) out[r * A + a] = DIM
    let a = this.int(0, A)
    const bands: [number, number, number, number][] = [
      [34, 44, ACID, 210],
      [38, 41, SCAN, 210],
      [8, 16, WEAVE, 420],
      [20, 27, WEAVE, 420],
      [18, 24, ACID, 210],
      [4, 11, PALE, 210],
      [28, 30, PALE, 210],
    ]
    for (const [from, to, tone, most] of bands) {
      a += this.int(60, 240)
      const w = this.int(70, most)
      for (let r = from; r < to; r++) this.row(out, r, a, w, tone)
    }
    this.row(out, BODY, 0, A, PALE)
    // the outer rim, in blocks
    for (let k = 0; k < A; k += 32) {
      const n = k >> 5
      if (n % 4 === 1) continue
      for (let r = 54; r < 57 + (n % 3) * 2; r++)
        this.row(out, r, k, 32, n % 3 ? PALE : DIM)
    }
  }
  private row(out: Uint8Array, r: number, a: number, w: number, tone: number) {
    for (let k = 0; k < w; k++) out[r * A + wrap(a + k)] = tone
  }
}
