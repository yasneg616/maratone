/* The slabs of the ring as things that move (rings.tsx draws what is on them).
   Each is a fan of the wall with black on both sides, and stands at a radius of
   its own. A hit on the bass drum throws some of them out from the middle and
   round to one side, the others give way; they are out in two or three pictures
   of the screen and take a quarter of a second back. One of them is always
   missing: now and then, on a strong hit, the next one flies out over the rim and
   the one that was away comes back from behind the cover.
   The slabs under the line being sung move as one piece, and the line with them,
   so that it can be read; none of them ever flies off. */

/** columns round, as in rings.tsx */
const A = 720
/** places round the ring at which the shader looks a slab up */
export const TURN = 4096
/** a slab that is this many rows out is out of sight */
const AWAY = 74
/** the way in from behind the cover */
const BEHIND = -54

export type Place = { a: number; w: number; r0: number; r1: number }
/** What a hit does to a thing: where it is, and where it is being thrown to. */
type Throw = { out: number; goal: number; turn: number; aim: number }
type Fan = Throw & {
  a: number
  w: number
  /** the radius it stands at, in rows, and the one it is on its way to */
  rest: number
  stand: number
  /** the same for the shells behind the wall, which come after */
  late: { out: number; turn: number }
  /** 0: in its place, 1: away */
  gone: number
  way: -1 | 0 | 1
  side: 1 | -1
}
const wrap = (a: number) => ((a % A) + A) % A
const still = (): Throw => ({ out: 0, goal: 0, turn: 0, aim: 0 })
const ease = (dt: number, time: number) => 1 - Math.exp(-dt / time)

export class Fans {
  /** du and dv for every place, two bytes each; below it the same for the shells */
  private map = new Uint8Array(TURN * 8)
  /** how far the hits have moved the two lines of words */
  readonly lift = [still(), still()]
  /** the hole in the ring */
  private hole = -1
  private wait = 6
  private next = 0
  private rounds = 0
  private list: Fan[] = []
  constructor(private r: () => number) {}
  private span(from: number, to: number) {
    return from + this.r() * (to - from)
  }

  /** New slabs for a new track: one of them is not there from the start. */
  cut(slabs: { a: number; w: number; from: number }[]) {
    this.list = slabs.map(({ a, w }, i) => ({
      ...still(),
      a,
      w,
      rest: 0,
      stand: i ? Math.floor(this.span(0, 8)) : 0,
      late: { out: 0, turn: 0 },
      gone: 0,
      way: 0,
      side: i % 2 ? 1 : -1,
    }))
    for (const f of this.list) f.late.out = f.rest = f.stand
    const free = this.list.filter((_, i) => i && !slabs[i].from)
    const first = free[Math.floor(this.r() * free.length)]
    this.hole = this.list.indexOf(first)
    if (first) first.gone = 1
    this.wait = this.span(5, 8)
    Object.assign(this.lift[0], still())
    Object.assign(this.lift[1], still())
  }

  private on(f: Fan, words?: Place) {
    return (
      !!words && (wrap(f.a - words.a) < words.w || wrap(words.a - f.a) < f.w)
    )
  }
  /**
   * The bass drum. `size` is how much of it somebody wants to see; `lane` holds
   * the line being sung, which lies at `words` and has `room` rows before it would
   * leave the window.
   */
  kick(power: number, size: number, lane: number, words?: Place, room = 0) {
    const here = this.list.filter((f) => !f.gone)
    const held = here.filter((f) => this.on(f, words))
    // the ones that are furthest in are the next to go
    const free = here
      .filter((f) => !held.includes(f))
      .map((f) => ({ f, at: f.out + this.r() * 9 }))
      .sort((x, y) => x.at - y.at)
      .map(({ f }) => f)
    const count = Math.round(free.length * (0.38 + 0.34 * power))
    free.forEach((f, i) => {
      if (i < count) {
        f.goal = (5 + 13 * power * this.span(0.7, 1.15)) * size
        f.side = f.side > 0 ? -1 : 1
        f.aim = f.side * this.span(5, 9 + 14 * power) * size
      } else {
        // the others are pushed in a little
        f.goal = Math.min(f.goal, -4 * power * size)
        f.aim *= 0.5
      }
    })
    if (held.length) {
      const goal = Math.min(room, (3 + 6 * power) * size)
      const aim = (this.r() < 0.5 ? -1 : 1) * Math.min(5, 4 * power * size)
      for (const t of [...held, this.lift[lane]]) {
        t.goal = goal
        t.aim = aim
      }
    }
    if (power > 0.55 && this.wait <= 0) this.swap(words)
  }
  /** The snare: one or two slabs are struck from the side. */
  crack(power: number, size: number, words?: Place) {
    const free = this.list.filter((f) => !f.gone && !this.on(f, words))
    for (let i = power > 0.6 ? 2 : 1; i > 0 && free.length; i--) {
      const [f] = free.splice(Math.floor(this.r() * free.length), 1)
      f.side = f.side > 0 ? -1 : 1
      f.aim = f.side * (8 + 12 * power) * size
      f.goal = Math.max(f.goal, 4 * power * size)
    }
  }
  /** One slab leaves, and the one that was away comes back. */
  private swap(words?: Place) {
    const free = this.list.filter(
      (f, i) => !f.gone && i !== this.hole && !this.on(f, words),
    )
    this.wait = this.span(5, 9)
    if (!free.length) return
    const back = this.list[this.hole]
    const next = free[Math.floor(this.r() * free.length)]
    if (back) back.way = -1
    next.way = 1
    this.hole = this.list.indexOf(next)
  }
  /** Where the music cannot be heard: a few hits in a row, then a pause. */
  private own(dt: number, size: number, lane: number, words?: Place, room = 0) {
    this.next -= dt
    if (this.next > 0) return
    if (this.rounds-- > 0) {
      this.kick(this.span(0.3, 0.85), size, lane, words, room)
      this.next = 0.52
    } else {
      this.rounds = Math.floor(this.span(3, 8))
      this.next = this.span(0.8, 2.6)
    }
  }

  /** Everything where it stands: the one picture of a ring that does not move. */
  settle() {
    for (const f of [...this.list, ...this.lift]) Object.assign(f, still())
    for (const [i, f] of this.list.entries()) {
      f.way = 0
      f.gone = i === this.hole ? 1 : 0
      f.rest = f.stand
      f.late = { out: f.rest, turn: 0 }
    }
  }

  /** Moves on by `dt` seconds. True while something is still on its way.
      `alone`: nothing can be heard, so the ring keeps its own time. */
  step(
    dt: number,
    playing: boolean,
    alone: boolean,
    size: number,
    lane: number,
    words?: Place,
    room = 0,
  ) {
    if (playing) {
      this.wait -= dt
      if (alone) this.own(dt, size, lane, words, room)
      if (this.wait < -4) this.swap(words)
      // now and then a slab finds another place to stand
      if (this.r() < dt * 0.7) {
        const f = this.list[Math.floor(this.r() * this.list.length)]
        if (f) f.stand = Math.floor(this.span(0, 8))
      }
    }
    let busy = false
    for (const t of [...this.list, ...this.lift]) {
      t.out += (t.goal - t.out) * ease(dt, 0.026)
      t.turn += (t.aim - t.turn) * ease(dt, 0.03)
      t.goal *= Math.exp(-dt / 0.17)
      t.aim *= Math.exp(-dt / 0.24)
      if (Math.abs(t.out) + Math.abs(t.turn) > 0.02) busy = true
    }
    for (const f of this.list) {
      if (f.way) {
        f.gone += (f.way * dt) / (f.way > 0 ? 0.42 : 0.5)
        if (f.gone >= 1 || f.gone <= 0) {
          f.gone = f.gone >= 1 ? 1 : 0
          f.way = 0
        }
        busy = true
      }
      f.rest += (f.stand - f.rest) * ease(dt, 0.07)
      if (Math.abs(f.stand - f.rest) > 0.02) busy = true
      const { out, turn } = this.at(f)
      // the shells are a little behind, but not where a slab starts from nothing
      if (f.way < 0 && f.gone > 0.9) f.late = { out, turn }
      f.late.out += (out - f.late.out) * ease(dt, 0.055)
      f.late.turn += (turn - f.late.turn) * ease(dt, 0.055)
    }
    return busy
  }
  private at(f: Fan) {
    const g = f.gone
    // away it goes faster and faster, back it comes slower and slower
    const far = f.way < 0 ? BEHIND * g ** 3 : AWAY * g ** 2.2
    return {
      out: f.rest + f.out + far,
      turn: f.turn + (f.way > 0 ? f.side * 18 * g : 0),
    }
  }

  /** Where every slab is now, for the shader. */
  write() {
    this.map.fill(255)
    // what is further out lies over the rest
    const list = this.list
      .filter((f) => f.gone < 1)
      .map((f) => ({ f, now: this.at(f) }))
      .sort((x, y) => x.now.out - y.now.out)
    for (const [row, late] of [false, true].entries())
      for (const { f, now } of list) {
        const { out, turn } = late ? f.late : now
        const du = Math.round((Math.max(-120, Math.min(120, turn)) + 128) * 256)
        const dv = Math.round((Math.max(-90, Math.min(150, out)) + 96) * 256)
        const from = Math.round(((f.a + turn) / A) * TURN)
        const to = Math.round(((f.a + f.w + turn) / A) * TURN)
        for (let k = from; k < to; k++) {
          const i = (row * TURN + (((k % TURN) + TURN) % TURN)) * 4
          this.map[i] = du >> 8
          this.map[i + 1] = du & 255
          this.map[i + 2] = dv >> 8
          this.map[i + 3] = dv & 255
        }
      }
    return this.map
  }
}
