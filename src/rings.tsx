import { useEffect, useLayoutEffect, useRef } from 'react'
import { hash, motionOn, rng } from './frame'
import { f1, surface } from './gl'
import { LANE, place, setLine, type Line, type Room, type Spot } from './words'

/* The glitch ring of 环盘视图. One heavy disc of colour around the cover, not
   a set of thin hoops: it is a damaged picture wrapped round a centre. The
   picture is a grid of 720 half-degree columns by 72 rows; each cell holds a
   tone, and a small shader bends the grid round the cover and fills in the
   fine textures. The scene is cut from the track's seed:
     sectors   slabs of blue and yellow that share stepped borders
     damage    slots, cracks, slashes and bites in those slabs
     strays    loose arcs beyond the rim
     bursts    short faults while playing: rows slip, blocks swap colour
   The disc drifts smoothly; only the faults jump, on a clock of 24 ticks a
   second. The picture is printed on a very shallow funnel that is seen as if
   through a long lens: the cover lies at its far end, the rim comes only a
   little nearer, and what is off the plane of focus goes soft. Four wider
   shells behind the wall show as outlines through its holes. The marks and the
   tag (DOM) stand in the same space. The ring closes up as the track plays. Its
   two colours are fixed (sampled from the reference footage), whatever the
   platform.
   Two things are printed over it: the line being sung, bent along the wall at a
   new place every time (words.ts), and the track's position, a green line in the gap
   between the cover and the ring.
   Rules: design/RELAY.md § 5. */

const A = 720
const R = 72
const BODY = 48
const CLEAR = 0
const FAC = 1
const ACID = 2
const DOTS = 3
const SCAN = 4
const WEAVE = 5
const TICK = 1000 / 24
/** columns a second: one turn in about two and a half minutes */
const DRIFT = 5
const BLUE = '#1233c4'
const YELLOW = '#aec40f'
const GREEN = '#c4ef1c'
/** how long a new line of the lyric breaks in, in ticks */
const FLIP = 13

type Lane = { to: number; tone: number }
type Sector = {
  a: number
  w: number
  lanes: Lane[]
  /** per lane border: rows of offset for each run of columns */
  steps: number[][]
  /** per row: columns the two radial edges are pushed out by */
  lead: number[]
  tail: number[]
  creep: number
  /** track position at which it joins, and at which colour claims it */
  from: number
  claim: number
  show: number
  claimed: number
  wait: number
}
type Bit = { a: number; r: number; w: number; h: number; tone: number }
type Damage = { bits: Bit[]; over: number }
type Burst = {
  kind: 'slip' | 'swap' | 'tear' | 'noise'
  a: number
  w: number
  r0: number
  r1: number
  shift: number
  tone: number
  life: number
}

/** Slabs by how far out each tone reaches; the rim is row 48. */
const CUTS: Record<string, Lane[]> = {
  solid: [{ to: 48, tone: FAC }],
  short: [{ to: 40, tone: FAC }],
  inlay: [
    { to: 17, tone: ACID },
    { to: 24, tone: SCAN },
    { to: 27, tone: DOTS },
    { to: 48, tone: FAC },
  ],
  outer: [
    { to: 21, tone: FAC },
    { to: 23, tone: SCAN },
    { to: 51, tone: ACID },
  ],
  strip: [
    { to: 11, tone: ACID },
    { to: 48, tone: FAC },
  ],
  bare: [
    { to: 4, tone: CLEAR },
    { to: 29, tone: ACID },
    { to: 40, tone: SCAN },
  ],
  thin: [{ to: 12, tone: FAC }],
}
const DECK = ['solid', 'outer', 'solid', 'bare', 'strip', 'solid', 'outer']

const wrap = (a: number) => ((a % A) + A) % A

class Scene {
  private r: () => number
  private sectors: Sector[] = []
  private damage: Damage[] = []
  private strays: ReturnType<Scene['stray']>[] = []
  private bursts: Burst[] = []
  private calm = 14
  private storm = 0

  constructor(seed: number, instant: boolean) {
    this.r = rng((seed ^ 0x9e37) >>> 0)
    this.cut(instant)
  }
  private int(a: number, b: number) {
    return a + Math.floor(this.r() * (b - a + 1))
  }
  private pick<T>(list: T[]) {
    return list[Math.floor(this.r() * list.length)]
  }
  /** Runs of rows that share one offset: the stairs in a radial edge. */
  private stairs(max: number) {
    const out: number[] = []
    while (out.length < R) {
      const run = this.int(3, 13)
      const v = this.r() < 0.35 ? 0 : this.int(0, max)
      for (let i = 0; i < run; i++) out.push(v)
    }
    return out
  }
  /** Runs of columns that share one offset: the stairs in a round border. */
  private ledge(w: number, max: number, flat: number) {
    const out: number[] = []
    while (out.length < w + 80) {
      const run = this.int(8, 46)
      const v = this.r() < flat ? 0 : this.int(-max, max)
      for (let i = 0; i < run; i++) out.push(v)
    }
    return out
  }
  private cut(instant: boolean) {
    const deck = [...DECK]
    for (let i = deck.length - 1; i > 0; i--) {
      const j = this.int(0, i)
      ;[deck[i], deck[j]] = [deck[j], deck[i]]
    }
    // the tag's slot (3 o'clock) always starts out in the richest slab
    deck.unshift('inlay')
    const weights = deck.map((k) =>
      k === 'solid' ? 1.1 + this.r() * 0.9 : 0.6 + this.r() * 0.6,
    )
    const sum = weights.reduce((x, y) => x + y, 0)
    // two of the smaller slabs are missing at first; they close the ring in turn
    const late = deck
      .map((_, i) => i)
      .filter((i) => i > 0)
      .sort((x, y) => weights[x] - weights[y])
      .slice(0, 2)
    let a = -Math.round((weights[0] / sum) * A * (0.4 + this.r() * 0.25))
    this.sectors = deck.map((kind, i) => {
      const w = Math.round((weights[i] / sum) * A)
      const turn = late.indexOf(i)
      const lanes = CUTS[kind].map((l) => ({ ...l }))
      const s: Sector = {
        a: wrap(a),
        w,
        lanes,
        steps: lanes.map((l, k) =>
          k === lanes.length - 1
            ? this.ledge(w, 5, 0.72).map((v) =>
                l.to >= BODY ? -Math.abs(v) : v,
              )
            : this.ledge(w, 3, 0.4),
        ),
        lead: this.stairs(9),
        tail: this.stairs(15),
        creep: 0,
        from: turn < 0 ? 0 : 0.2 + turn * 0.35 + this.r() * 0.15,
        claim: kind === 'bare' || kind === 'strip' ? 0.45 + this.r() * 0.5 : 2,
        show: instant ? 1 : 0,
        claimed: 0,
        wait: this.int(0, 16),
      }
      a += w
      return s
    })
    this.damage = Array.from({ length: 30 }, () => this.wound())
    // the window only has room beyond the rim toward its corners
    const spots = [24, 156, 204, 336].sort(() => this.r() - 0.5)
    this.strays = [ACID, FAC, ACID].map((tone, i) =>
      this.stray(spots[i], tone, i * 3),
    )
  }
  private stray(deg: number, tone: number, wait: number) {
    const w = this.int(44, 84)
    const r0 = this.int(53, 58)
    return {
      deg,
      a: deg * 2 - (w >> 1) + this.int(-10, 10),
      w,
      r0,
      r1: r0 + this.int(6, 11),
      ends: this.stairs(9),
      tone,
      wait,
    }
  }
  /** One piece of damage: a slot, a slash, a crack along a radius, a bite. */
  private wound(): Damage {
    const a = this.int(0, A - 1)
    const kind = this.r()
    const bits: Bit[] = []
    if (kind < 0.3) {
      // slash: a hairline that steps sideways as it goes out
      const tone = this.r() < 0.65 ? ACID : CLEAR
      let x = a
      let r = this.int(4, 36)
      for (let i = this.int(1, 4); i > 0; i--) {
        const h = this.int(2, 5)
        bits.push({ a: x, r, w: 1, h, tone })
        r += h
        x += 1
      }
      return { bits, over: FAC }
    }
    if (kind < 0.55) {
      // slot: a flat or an upright cut, with a smaller one hanging off it
      const flat = this.r() < 0.6
      const r = this.int(6, 40)
      const w = flat ? this.int(9, 26) : this.int(2, 5)
      const h = flat ? this.int(1, 3) : this.int(6, 14)
      bits.push({ a, r, w, h, tone: CLEAR })
      if (this.r() < 0.6)
        bits.push({
          a: a + w - 2,
          r: r + h,
          w: this.int(3, 7),
          h: this.int(1, 3),
          tone: CLEAR,
        })
      return { bits, over: FAC }
    }
    if (kind < 0.7) {
      // crack: bites wandering out along a radius
      let x = a
      for (let r = this.int(2, 20); r < BODY + 2;) {
        const h = this.int(1, 3)
        if (this.r() < 0.78)
          bits.push({ a: x, r, w: this.int(3, 11), h, tone: CLEAR })
        r += h
        x += this.int(-4, 5)
      }
      return { bits, over: FAC }
    }
    if (kind < 0.85) {
      // drip: acid blocks stacked unevenly out of the hole
      let r = this.int(0, 10)
      for (let i = this.int(2, 4); i > 0; i--) {
        const h = this.int(2, 7)
        bits.push({
          a: a + this.int(-5, 5),
          r,
          w: this.int(4, 13),
          h,
          tone: ACID,
        })
        r += h
      }
      if (this.r() < 0.5)
        bits.push({ a: a - 4, r, w: 16, h: this.int(3, 6), tone: DOTS })
      return { bits, over: FAC }
    }
    // checker: a few loose cells knocked out, or a speck of acid
    const tone = this.r() < 0.7 ? CLEAR : ACID
    const r = this.int(5, 42)
    for (let i = 0; i < 6; i++)
      if (this.r() < 0.6)
        bits.push({
          a: a + (i % 3) * 6 + (i > 2 ? 3 : 0),
          r: r + (i > 2 ? 2 : 0),
          w: 6,
          h: 2,
          tone,
        })
    return { bits, over: FAC }
  }

  /** True while slabs are still arriving or leaving. */
  settling = true

  step(ratio: number, playing: boolean) {
    this.settling = false
    for (const s of this.sectors) {
      if (s.wait > 0) {
        s.wait--
        this.settling = true
        continue
      }
      const show = ratio >= s.from ? 1 : 0
      const claimed = ratio >= s.claim ? 1 : 0
      if (s.show !== show || s.claimed !== claimed) this.settling = true
      const near = (v: number, to: number, by: number) =>
        Math.abs(to - v) <= by ? to : v + Math.sign(to - v) * by
      s.show = near(s.show, show, 0.1 + this.r() * 0.14)
      s.claimed = near(s.claimed, claimed, 0.03 + this.r() * 0.06)
    }
    for (const s of this.strays)
      if (s.wait > 0) {
        s.wait--
        this.settling = true
      }
    for (const b of this.bursts) b.life--
    this.bursts = this.bursts.filter((b) => b.life > 0)
    if (!playing) {
      if (this.bursts.length) this.settling = true
      return
    }

    // borders shift: a slab takes or loses a few columns, a stair moves
    if (this.r() < 0.3) {
      const s = this.pick(this.sectors)
      s.creep = Math.max(
        -26,
        Math.min(26, s.creep + this.pick([-6, -4, -2, 2, 3, 5])),
      )
    }
    if (this.r() < 0.4) {
      const edge = this.pick([
        this.pick(this.sectors).lead,
        this.pick(this.sectors).tail,
      ])
      const from = this.int(0, BODY)
      const v = this.int(0, 15)
      for (let k = from; k < Math.min(R, from + this.int(3, 11)); k++)
        edge[k] = v
    }
    if (this.r() < 0.3) {
      const s = this.pick(this.sectors)
      const line = this.pick(s.steps)
      const from = this.int(0, s.w)
      const v =
        line === s.steps[s.steps.length - 1] ? -this.int(0, 4) : this.int(-4, 4)
      for (let k = from; k < from + this.int(8, 40); k++) line[k] = v
    }
    if (this.r() < 0.3)
      this.damage[this.int(0, this.damage.length - 1)] = this.wound()
    if (this.r() < 0.02) {
      const i = this.int(0, this.strays.length - 1)
      this.strays[i] = this.stray(this.strays[i].deg, this.strays[i].tone, 0)
    }
    // long calm, then a short run of faults
    if (this.storm > 0) {
      this.storm--
      for (let i = this.int(1, 3); i > 0; i--) this.fault()
    } else if (--this.calm <= 0) {
      this.storm = this.int(5, 12)
      this.calm = this.int(12, 42)
    }
  }
  private fault() {
    const kind = this.pick<Burst['kind']>([
      'slip',
      'slip',
      'swap',
      'swap',
      'tear',
      'noise',
    ])
    const r0 = this.int(0, BODY - 6)
    this.bursts.push({
      kind,
      a: this.int(0, A - 1),
      w: kind === 'slip' ? this.int(80, 260) : this.int(18, 76),
      r0,
      r1: r0 + (kind === 'slip' ? this.int(2, 12) : this.int(4, 22)),
      shift: this.pick([-1, 1]) * this.int(6, 34),
      tone: this.pick([ACID, ACID, SCAN, DOTS]),
      life: this.int(1, 6),
    })
  }

  /** Fills `out`, and `bare` with the same picture before any damage. */
  paint(out: Uint8Array, bare: Uint8Array) {
    out.fill(CLEAR)
    const put = (a: number, r: number, tone: number) => {
      if (r >= 0 && r < R) out[r * A + wrap(a)] = tone
    }
    for (const s of this.sectors) {
      const w = Math.round(s.w * s.show)
      if (s.from > 0 && s.show < 1 && s.wait <= 0)
        // before a late slab arrives, only a strip of it hugs the hole
        for (let r = 0; r < 13; r++)
          for (let k = -s.lead[r]; k < s.w * 0.62 + s.tail[r + 20]; k++)
            if (r < 11 + Math.min(1, s.steps[0][Math.max(0, k)] || 0))
              put(s.a + k, r, FAC)
      if (w < 1) continue
      const reach = Math.round(s.w * s.claimed)
      for (let r = 0; r < BODY + 4; r++) {
        const from = -s.lead[r] - Math.max(0, s.creep)
        const to =
          w +
          (s.show < 1 ? s.tail[r] : Math.min(s.tail[r], 15)) +
          Math.min(0, s.creep)
        for (let k = from; k < to; k++) {
          const col = Math.max(0, k)
          let tone = -1
          for (let l = 0; l < s.lanes.length; l++)
            if (r < s.lanes[l].to + (s.steps[l][col] || 0)) {
              tone = s.lanes[l].tone
              break
            }
          if (
            s.claimed > 0 &&
            k < reach &&
            r < BODY + (s.steps[s.steps.length - 1][col] || 0)
          )
            tone = FAC
          if (tone > 0) put(s.a + k, r, tone)
        }
      }
    }
    bare.set(out)
    for (const d of this.damage)
      for (const b of d.bits)
        for (let r = b.r; r < b.r + b.h; r++)
          for (let k = 0; k < b.w; k++) {
            const i = r * A + wrap(b.a + k)
            if (
              r < R &&
              (out[i] === d.over ||
                (b.tone === CLEAR && out[i] === ACID && b.w > 2))
            )
              out[i] = b.tone
          }
    for (const s of this.strays) {
      if (s.wait > 0) continue
      for (let r = s.r0; r < s.r1; r++)
        for (let k = s.ends[r]; k < s.w - s.ends[r - s.r0]; k++)
          put(s.a + k, r, s.tone)
    }
    for (const b of this.bursts) {
      if (b.kind === 'slip') {
        for (let r = b.r0; r < Math.min(R, b.r1); r++) {
          const row = out.slice(r * A, r * A + A)
          for (let k = 0; k < b.w; k++)
            put(b.a + k, r, row[wrap(b.a + k - b.shift)])
        }
        continue
      }
      for (let r = b.r0; r < Math.min(BODY, b.r1); r++)
        for (let k = 0; k < b.w; k++) {
          const i = r * A + wrap(b.a + k)
          const was = out[i]
          if (b.kind === 'swap') {
            if (was === FAC) out[i] = b.tone
            else if (was === ACID) out[i] = FAC
          } else if (b.kind === 'noise') {
            if (was) out[i] = was === FAC ? WEAVE : DOTS
          } else if (was) out[i] = CLEAR
        }
    }
    return out
  }
}

/* The funnel, in short sides of the plate. Its far end is the plane of the
   cover, RHO wide, where one unit is one unit on screen; the eye is one unit in
   front of it, and the wall opens by FLARE on the way there. FLARE sets how deep
   it looks: at 0 it is a straight tube, and the wider it opens (with ROWS raised
   to match) the longer the lens and the nearer it comes to a flat disc. The rim
   stays at about 0.72: there the wall is now 1.24 times as near as the cover.
   relay.css holds RHO, FLARE and SLOT too (.orbit, .orbit-tag). */
const RHO = 0.285
const FLARE = 1.5
/** how wide the slot for the title is, as wide at the cover as at the rim */
const SLOT = 0.124
/** wall rows from the far end to the eye */
const ROWS = 245
/** the shells behind the wall: how many, and how much wider each one is */
const SHELLS = 4
const STEP = 0.0075

const FRAG = `precision highp float;
uniform sampler2D cells;
uniform vec2 size;
uniform float top;
uniform float dpr;
uniform float rot;
uniform vec2 eye;
uniform float slide;
uniform vec3 fac;
uniform vec3 acid;
uniform vec3 green;
uniform float done;
uniform sampler2D words;
uniform float lane;
uniform float flip;
uniform vec2 span;
uniform vec4 spot;
uniform vec4 gone;
uniform vec2 up;
uniform float focus;
uniform vec2 logo;
uniform float seed;
const float TAU = 6.28318531;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// the cell's tone, and its tone before any damage was done to it
vec2 cell(float u, float v) {
  return floor(texture2D(cells, (vec2(floor(fract(u) * ${A}.), floor(v)) + .5) / vec2(${A}., ${R}.)).ra * 255. + .5);
}
float tone(float u, float v) { return cell(u, v).x; }
vec4 ink(float t, float u, float v) {
  u = fract(u);
  if (t < .5) return vec4(0.);
  if (t < 1.5) return vec4(fac, 1.);
  if (t < 2.5) return vec4(acid, 1.);
  if (t < 3.5) {
    // a printed screen of small bricks, thinned out block by block
    float row = floor(v * 2.1);
    vec2 g = vec2(fract(u * 400. + mod(row, 2.) * .5), fract(v * 2.1));
    float keep = hash(vec2(floor(u * 60.), floor(v / 3.)));
    return g.x > .3 && g.y > .34 && keep > .12 ? vec4(acid * .86, 1.) : vec4(acid * .1, 1.);
  }
  vec3 c = t < 4.5 ? acid : fac;
  // smeared lines that follow the curve, broken into dashes
  float line = floor(v * 3.2);
  float lit = hash(vec2(line, 3.));
  float dash = hash(vec2(line, floor(u * (24. + 70. * hash(vec2(line, 9.))))));
  float on = lit > .42 && dash > .3 ? .3 + .6 * lit : .07;
  return vec4(c * on, 1.);
}
// Where (u, v) lies on a lane: across 0 to 1, down 0 to 1. The spot holds the
// middle column, the part of a turn the lane covers, and its first and last row.
vec2 lie(float u, float v, vec4 at, float up) {
  float x = (fract(u - at.x + .5) - .5) / at.y * up + .5;
  float y = (v - at.z) / (at.w - at.z);
  return vec2(x, up > 0. ? 1. - y : y);
}
bool onlane(vec2 p, float wide) {
  return wide > 0. && p.y > -.06 && p.y < 1.06 && abs(p.x - .5) < wide * .5 + .04;
}
// A line of the lyric, 0 to 1, at p on its lane. While the line changes (flip
// runs from 0 to 1 in steps) the old one (fresh 0) goes to pieces where it
// stands and the new one comes together in its own place: slices slip sideways,
// blocks come and go, a few flash solid.
float word(vec2 p, float l, float fresh, float wide) {
  if (p.y < 0. || p.y > 1.) return 0.;
  if (flip < 1.) {
    float beat = floor(flip * ${FLIP}. + .5) + seed;
    float row = floor(p.y * 15.);
    float slip = hash(vec2(row, beat));
    float q = fresh > .5 ? 1. - flip : min(1., flip * 1.7);
    p.x += (slip - .5) * step(.4, hash(vec2(beat, row + 5.))) * q * .16;
    float col = floor(p.x * 34.);
    float when = hash(vec2(col, floor(p.y * 6.) + seed)) * .6;
    if (hash(vec2(col + beat, row * 3.)) > .9 + .1 * (1. - q) && abs(p.x - .5) < .5 * wide) return 1.;
    if (fresh > .5 ? flip < .2 + when : flip > when) return 0.;
  }
  if (p.x < 0. || p.x > 1.) return 0.;
  return smoothstep(.3, .7, texture2D(words, vec2(p.x, (clamp(p.y, .004, .996) + l) * .5)).r);
}
vec4 lay(vec4 c, vec2 p, float l, float fresh, float wide, vec3 light) {
  if (flip < 1.) {
    vec2 split = vec2((1. - flip) * .012 + .002, 0.);
    c = mix(c, vec4(1., .18, .45, 1.), word(p + split, l, fresh, wide) * .9);
    c = mix(c, vec4(.15, .77, .87, 1.), word(p - split, l, fresh, wide) * .9);
  }
  return mix(c, vec4(light, 1.), word(p, l, fresh, wide));
}
// the wall at (u, v) with the lyric on it: light on blue, dark on yellow. The
// wall is lit from the rim; the words are thrown on it and keep their own light
vec4 print(float u, float v, float spin, float lit) {
  vec2 both = cell(u - spin, v);
  float t = both.x;
  vec4 dim = vec4(vec3(lit), 1.);
  vec2 p = lie(u, v, spot, up.x);
  vec2 q = lie(u, v, gone, up.y);
  bool here = onlane(p, span.x);
  bool left = flip < 1. && onlane(q, span.y);
  if (!here && !left) return ink(t, u - spin, v) * dim;
  // under the words the slabs are whole, and their fine textures lie flat
  t = both.y;
  vec4 c = (t < 2.5 ? ink(t, u - spin, v) : vec4((t < 4.5 ? acid : fac) * .2, 1.)) * dim;
  vec3 light = t > 1.5 && t < 2.5 ? vec3(.02, .02, .05) : vec3(.95, .96, .97);
  if (left) c = lay(c, q, 1. - lane, 0., span.y, light);
  if (here) c = lay(c, p, lane, 1., span.x, light);
  return c;
}
// where the eye's ray meets a shell that is rho wide at the far end: z = 1 there
// and 0 at the eye; the wall row v, the column u, and how both change per unit
// of screen (for the taps)
float z, rad, u, v, vr;
vec2 e, across;
void wall(vec2 s, float rho) {
  vec2 p = s - eye;
  float wide = rho + ${f1(FLARE)};
  float a = dot(p, p) - ${f1(FLARE * FLARE)};
  float b = dot(p, eye) + wide * ${f1(FLARE)};
  float c = wide * wide - dot(eye, eye);
  z = c / (b + sqrt(b * b + a * c));
  vec2 w = p * z + eye;
  rad = wide - ${f1(FLARE)} * z;
  e = w / rad;
  vec2 t = vec2(-e.y, e.x);
  float face = dot(e, p) + ${f1(FLARE)};
  v = ${f1(ROWS)} * (1. - z) - slide;
  vr = ${f1(ROWS)} * z / face;
  // a step o on screen moves u by dot(across, o)
  across = z * (t - e * dot(t, p) / face) / (TAU * rad);
  u = atan(w.y, w.x) / TAU + 1.;
}
// the title's slot is cut along the wall, all the way to the eye
bool slot(vec2 o) {
  vec2 d = e * rad + o * z;
  return d.x > 0. && abs(d.y) < ${f1(SLOT / 2)};
}
// opposite, our logo stands on black at the window's edge: the cells round it
// are missing, whole ones, so the hole has the ring's own broken outline
bool hole(float u, float v) {
  float a = (floor(u * 180.) + .5) / 180. * TAU;
  float q = (floor(v / 3.) + .5) * 3. / ${f1(ROWS)};
  float r = (${f1(RHO)} + ${f1(FLARE)} * q) / (1. - q);
  return cos(a) * r < logo.x && abs(sin(a)) * r < logo.y;
}
void main() {
  vec2 f = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 room = vec2(size.x, size.y - top);
  float m = min(room.x, room.y);
  vec2 s = (f - vec2(size.x * .5, top + room.y * .5)) / m;
  vec4 c = vec4(0.);
  float px = 1. / m;
  float spin = rot / ${A}.;
  if (length(s) > .2) {
    wall(s, ${f1(RHO)});
    // out of focus towards both ends; the blur is a disc of ten taps, turned
    // from pixel to pixel, which leaves a fine grain
    float soft = abs(1. / z - focus) * .0115;
    float wide = max(soft, px * .62);
    float turn = soft > px * 1.2 ? fract(52.9829189 * fract(dot(f, vec2(.06711056, .00583715)))) * TAU : .4;
    // the wall is made of panels running towards the eye; light falls off
    // towards the cover in hard steps that differ from panel to panel
    float at = fract(u - spin) * 30.;
    float panel = hash(vec2(floor(at), 7.));
    float near = clamp((1. - z) * ${f1(ROWS / BODY)}, 0., 1.);
    float lit = .7 + .3 * floor(near * 3. + panel) / 3.;
    float seam = fract(at) < .045 && panel > .45 ? .6 : 1.;
    lit = min(lit, 1.) * (v < 52. ? seam : 1.);
    bool by = s.x < logo.x + .08;
    if (z < 1.1 && v < ${R}. + wide * vr) {
      for (int i = 0; i < 10; i++) {
        float a = turn + float(i) * 2.39996;
        vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 10.) * wide;
        float w = v + dot(e, o) * vr;
        if (w < 0. || w >= ${R}. || w + slide < 0. || slot(o)) continue;
        float col = u + dot(across, o);
        if (by && hole(col, w)) continue;
        // the strays beyond the rim keep their place while the wall drifts
        c += print(col, w, w < 52. ? spin : 0., lit);
      }
      c *= .1;
    }
    // behind the wall: the same shapes as outlines, each shell dimmer
    if (c.a < .99) {
      for (int k = 1; k <= ${SHELLS}; k++) {
        float rho = ${f1(RHO)} + float(k) * ${f1(STEP)};
        wall(s, rho);
        if (z > 1. || v < -1. || v >= 53.) continue;
        float n = 0.;
        float y = 0.;
        for (int i = 0; i < 4; i++) {
          float a = .4 + float(i) * 1.5708;
          vec2 o = vec2(cos(a), sin(a)) * px * 1.1;
          float w = v + dot(e, o) * vr;
          float col = u + dot(across, o);
          if (w < 0. || w >= 52. || slot(o) || (by && hole(col, w))) continue;
          float t = tone(col - spin, w);
          if (t > .5) n += .25;
          if (t > 1.5 && t < 4.5) y += .25;
        }
        if (n == 0.) continue;
        float edge = 4. * n * (1. - n);
        float dim = (1. - float(k) * .17) * (.5 + .5 * clamp((1. - z) * ${f1(ROWS / BODY)}, 0., 1.));
        vec3 hue = mix(fac, acid, y / n);
        float a = max(n * .92, edge);
        c += vec4(min(hue * (edge * 1.25 + (1. - edge) * .1), 1.) * dim * a, a) * (1. - c.a);
      }
    }
  }
  c.rgb *= mod(floor(f.y / dpr), 3.) < 1. ? .9 : 1.;
  // the track's position, in the gap: a hairline all the way round, the played
  // part a solid band from twelve o'clock, and a short bar across at its head
  float far = length(s);
  if (far > .248 && far < .288) {
    float gap = abs(far - .2675);
    float turn = fract(atan(s.y, s.x) / TAU + .25);
    float here = (turn - done) * TAU * far;
    float rail = clamp((.0008 - gap) / px + .5, 0., 1.) * .42;
    float band = clamp((.0038 - gap) / px + .5, 0., 1.) * clamp(-here / px + .5, 0., 1.);
    float head = clamp((.0022 - abs(here)) / px + .5, 0., 1.) * clamp((.0115 - gap) / px + .5, 0., 1.);
    float on = done < 0. ? rail * .6 : max(max(rail, band), head);
    c = mix(c, vec4(green, 1.), on);
  }
  gl_FragColor = c;
}`

const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [
    number,
    number,
    number,
  ]

/** The shader side: takes the cell grid, draws the bent picture. */
function painter(canvas: HTMLCanvasElement) {
  const sheet = surface(canvas, FRAG)
  if (!sheet) return null
  const { gl, at } = sheet
  sheet.texture(1, gl.LINEAR)
  gl.texImage2D(
    gl.TEXTURE_2D,
    0,
    gl.LUMINANCE,
    LANE.w,
    LANE.h * 2,
    0,
    gl.LUMINANCE,
    gl.UNSIGNED_BYTE,
    new Uint8Array(LANE.w * LANE.h * 2),
  )
  sheet.texture(0, gl.NEAREST)
  const u = {
    size: at('size'),
    top: at('top'),
    dpr: at('dpr'),
    rot: at('rot'),
    eye: at('eye'),
    slide: at('slide'),
    fac: at('fac'),
    acid: at('acid'),
    green: at('green'),
    done: at('done'),
    lane: at('lane'),
    flip: at('flip'),
    span: at('span'),
    spot: at('spot'),
    gone: at('gone'),
    up: at('up'),
    focus: at('focus'),
    logo: at('logo'),
    seed: at('seed'),
  }
  gl.uniform1i(at('words'), 1)
  const pairs = new Uint8Array(A * R * 2)
  gl.uniform3fv(u.fac, rgb(BLUE))
  gl.uniform3fv(u.acid, rgb(YELLOW))
  gl.uniform3fv(u.green, rgb(GREEN))
  return {
    /** Puts a drawn line of the lyric on one of the two lanes. */
    words(lane: number, line: HTMLCanvasElement) {
      gl.activeTexture(gl.TEXTURE1)
      gl.texSubImage2D(
        gl.TEXTURE_2D,
        0,
        0,
        lane * LANE.h,
        gl.LUMINANCE,
        gl.UNSIGNED_BYTE,
        line,
      )
      gl.activeTexture(gl.TEXTURE0)
    },
    load(cells: Uint8Array, bare: Uint8Array) {
      for (let i = 0; i < cells.length; i++) {
        pairs[i * 2] = cells[i]
        pairs[i * 2 + 1] = bare[i]
      }
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.LUMINANCE_ALPHA,
        A,
        R,
        0,
        gl.LUMINANCE_ALPHA,
        gl.UNSIGNED_BYTE,
        pairs,
      )
    },
    draw(rot: number, top: number, view: View, over: Over) {
      gl.uniform2f(u.size, canvas.width, canvas.height)
      gl.uniform1f(u.top, top * devicePixelRatio)
      gl.uniform1f(u.dpr, devicePixelRatio)
      gl.uniform1f(u.rot, rot)
      gl.uniform2f(u.eye, view.x, view.y)
      gl.uniform1f(u.slide, view.slide)
      gl.uniform1f(u.done, over.done)
      gl.uniform1f(u.lane, over.lane)
      gl.uniform1f(u.flip, over.flip)
      const spots = [over.spots[over.lane], over.spots[1 - over.lane]]
      gl.uniform2f(u.span, over.span[over.lane], over.span[1 - over.lane])
      gl.uniform2f(u.up, spots[0].up, spots[1].up)
      for (const [i, at] of [u.spot, u.gone].entries()) {
        const { angle, arc, from, to } = spots[i]
        const turn = angle / (2 * Math.PI) + 1
        gl.uniform4f(at, turn, arc / (2 * Math.PI), row(from), row(to))
      }
      gl.uniform1f(u.focus, over.focus)
      gl.uniform2f(u.logo, ...over.logo)
      gl.uniform1f(u.seed, over.seed)
      sheet.paint()
    },
  }
}

/** the wall's row at a distance from the middle, seen from straight ahead */
const row = (r: number) => (ROWS * (r - RHO)) / (FLARE + r)

/** What is printed over the wall: the position (below 0: none is known), and the
    lyric: which of the two lanes holds the new line, how far it has broken in,
    how wide each line is and where it stands. The lens is focused on the line. */
type Over = {
  done: number
  lane: 0 | 1
  flip: number
  span: [number, number]
  spots: [Spot, Spot]
  focus: number
  /** right edge and half height of the place kept free for our logo */
  logo: [number, number]
  seed: number
}
/** Where the eye stands off the funnel's axis, and how far the wall has come. */
type View = { x: number; y: number; slide: number }
/**
 * The eye. It keeps looking at the cover, so the far end never moves; stepping
 * aside swings the rim round it. While the track plays it
 * sways on long sines and the wall breathes in and out; a new track sends the
 * wall out from behind the cover. The pointer moves the eye a little, also
 * while paused.
 */
class Camera {
  private t = 0
  private x = 0
  private y = 0
  private slide = -46
  private lean = { x: 0, y: 0 }
  aim = (e: PointerEvent) => {
    this.lean.x = (e.clientX / innerWidth) * 2 - 1
    this.lean.y = (e.clientY / innerHeight) * 2 - 1
  }
  /** Back behind the cover, to come out again. */
  pull() {
    this.slide = -46
  }
  /** Moves on by `dt` seconds. True while something is still on its way. */
  step(dt: number, playing: boolean, ratio: number) {
    if (playing) this.t += dt
    const ease = 1 - Math.exp(-dt * 3.2)
    const dx = this.lean.x - this.x
    const dy = this.lean.y - this.y
    const ds = -2 * (1 - ratio) - this.slide
    this.x += dx * ease
    this.y += dy * ease
    this.slide += ds * ease
    return Math.abs(dx) + Math.abs(dy) + Math.abs(ds) / 8 > 0.004
  }
  /** The end state, for a still picture. */
  rest(ratio: number) {
    this.t = this.x = this.y = 0
    this.slide = -2 * (1 - ratio)
  }
  view(): View {
    const { t } = this
    return {
      x: -0.04 + 0.06 * Math.sin(t * 0.31) + this.x * 0.075,
      y: 0.03 + 0.045 * Math.sin(t * 0.23 + 0.6) + this.y * 0.06,
      slide: this.slide + 0.9 * Math.sin(t * 0.42),
    }
  }
}

/**
 * The ring canvas, filling the plate behind the cover disc. It only runs
 * while it is on screen (the split hides it), holds its last picture when
 * the track is paused, and is one still picture with motion off.
 */
export function Rings(props: {
  seed: number
  playing: boolean
  /** how far the track is, and its length in seconds (0: not known) */
  ratio: number
  duration: number
  /** where the position is being dragged to */
  aim?: number
  line?: Line
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const now = useRef(props)
  useLayoutEffect(() => {
    now.current = props
  })
  useEffect(() => {
    const canvas = ref.current!
    const cells = new Uint8Array(A * R)
    const bare = new Uint8Array(A * R)
    const top = parseFloat(getComputedStyle(canvas).getPropertyValue('--top'))
    const orbit = canvas.parentElement!.querySelector<HTMLElement>('.orbit')!
    const camera = new Camera()
    let gl = painter(canvas)
    let scene: Scene | null = null
    let cut = -1
    let still = ''
    let ran = false
    let moving = true
    let rot = 0
    let due = 0
    let last = 0
    let drawn = 0
    let frame = 0
    let nap = 0
    const lanes = [0, 1].map(() => document.createElement('canvas'))
    const top0: Spot = { angle: -1.57, arc: 3, from: 0.33, to: 0.47, up: 1 }
    const over: Over = {
      done: 0,
      lane: 0,
      flip: 1,
      span: [0, 0],
      spots: [top0, top0],
      focus: 1.07,
      logo: [-9, 0],
      seed: 0,
    }
    let sung = ''
    let since = 0

    /** What the words must stay inside of and clear of, as it is now. */
    const room = (): Room => {
      const b = canvas.getBoundingClientRect()
      const unit = Math.min(b.width, b.height - top)
      const x = b.left + b.width / 2
      const y = b.top + top + (b.height - top) / 2
      // the block's own place at the window's edge, wherever it is right now
      const block = document.querySelector<HTMLElement>('.seam')
      const side = (block?.offsetWidth || 0) / unit
      const edge = -b.width / 2 / unit
      over.logo = [edge + side * 0.92, side * 0.46]
      const keep = [
        { left: edge, right: edge + side, top: -side / 2, bottom: side / 2 },
        // the title's slot grows a little towards the rim
        { left: 0, right: 2, top: -SLOT * 0.62, bottom: SLOT * 0.62 },
      ]
      const marks = [...orbit.querySelectorAll('.orbit-marks path')].map(
        (m) => {
          const r = m.getBoundingClientRect()
          return {
            x: (r.left + r.width / 2 - x) / unit,
            y: (r.top + r.height / 2 - y) / unit,
          }
        },
      )
      return {
        x: b.width / 2 / unit,
        y: (b.height - top) / 2 / unit,
        keep,
        marks,
      }
    }
    /** Finds the line on this lane a place; the same line always looks in the
        same order, so each song has its own way round the ring. */
    const settle = (last?: Spot) => {
      const { lane, span } = over
      if (span[lane])
        over.spots[lane] = place(rng(hash(sung)), span[lane], room(), last)
    }
    /** A new line goes on the free lane and to a place of its own, while the old
        one goes to pieces where it stands. */
    const sing = (t: number) => {
      const { line } = now.current
      const key = line?.text ? line.key : ''
      if (key === sung) return false
      sung = key
      since = t
      over.lane = over.lane ? 0 : 1
      over.seed = (over.seed + 17) % 97
      over.span[over.lane] = setLine(lanes[over.lane], key ? line : undefined)
      const last = over.spots[1 - over.lane]
      settle(over.span[1 - over.lane] ? last : undefined)
      gl?.words(over.lane, lanes[over.lane])
      over.flip = moving ? 0 : 1
      return true
    }
    /** The lens follows the line in and out. True while it is still turning. */
    const refocus = (dt: number) => {
      const { from, to } = over.spots[over.lane]
      const off = 1 / (1 - row((from + to) / 2) / ROWS) - over.focus
      over.focus += moving ? off * (1 - Math.exp(-dt * 7)) : off
      return Math.abs(off) > 0.002
    }
    /** The green line runs with the track between two reports of its position,
        and glides when the track jumps. True while it is off its place. */
    const reach = (dt: number) => {
      const { ratio, duration, playing, aim } = now.current
      if (!duration) {
        const was = over.done
        over.done = -1
        return was !== -1
      }
      if (over.done < 0) over.done = 0
      const goal = aim ?? ratio
      if (!moving) {
        const off = Math.abs(goal - over.done) > 0.0005
        if (off) over.done = goal
        return off
      }
      if (playing && aim == null) over.done += dt / duration
      const off = goal - over.done
      const near = playing && aim == null && Math.abs(off) * duration < 1.5
      over.done += off * (1 - Math.exp(-dt * (near ? 1.5 : 13)))
      return Math.abs(off) > 0.0003
    }

    /** The ring, then the marks and the tag, all from the same place. */
    const show = () => {
      const view = camera.view()
      gl?.draw(rot, top, view, over)
      const unit = Math.min(canvas.clientWidth, canvas.clientHeight - top)
      const at = (n: number) => `calc(50% + ${(n * unit).toFixed(2)}px)`
      orbit.style.perspectiveOrigin = at(view.x) + ' ' + at(view.y)
    }
    /** One tick of the scene. False when the picture did not change. */
    const tick = () => {
      const { seed, playing, ratio } = now.current
      moving = motionOn()
      if (!scene || cut !== seed) {
        scene = new Scene(seed, !moving)
        cut = seed
        camera.pull()
        still = ''
      }
      if (!moving) {
        // one finished picture per track, redrawn only when its slabs change
        const key = seed + ':' + Math.floor(ratio * 50)
        if (key === still) return false
        still = key
        for (let i = 0; i < 60; i++) scene.step(ratio, false)
        camera.rest(ratio)
      } else {
        still = ''
        // paused and at rest: keep the picture, but follow a seek
        const rest = !playing && !ran && !scene.settling
        scene.step(ratio, playing)
        ran = playing
        if (rest && !scene.settling) return false
      }
      gl?.load(scene.paint(cells, bare), bare)
      return true
    }
    /** Runs on every frame; true when there is nothing to do for a while. */
    const turn = (t: number) => {
      if (!canvas.width) return true
      let fresh = false
      let idle = false
      if (t >= due) {
        due = t - due > 200 ? t + TICK : due + TICK
        fresh = tick()
        idle = !fresh
      }
      const drift = moving && now.current.playing
      const dt = Math.min(100, t - last) / 1000
      if (drift) rot = (rot + dt * DRIFT) % A
      const going =
        moving && (camera.step(dt, drift, now.current.ratio) || drift)
      last = t
      if (sing(t)) fresh = true
      if (over.flip < 1) {
        const step = Math.min(1, Math.floor((t - since) / TICK) / FLIP)
        if (step !== over.flip) fresh = true
        over.flip = step
      }
      // the last picture of a change is drawn before the ring goes to rest
      const off = [reach(dt), refocus(dt)].includes(true)
      if (off && (!going || !moving)) {
        if (!moving || t - drawn > 11) fresh = true
        idle = false
      }
      // the camera is slow: 60–80 pictures a second are smooth on any screen
      if (fresh || (going && t - drawn > 11)) {
        show()
        drawn = t
      }
      return idle && !going && !fresh && over.flip === 1
    }
    const run = () => {
      if (turn(performance.now())) nap = window.setTimeout(run, 100)
      else frame = requestAnimationFrame(run)
    }
    run()
    const size = new ResizeObserver(() => {
      const { clientWidth: w, clientHeight: h } = canvas
      const shown = canvas.width > 0
      canvas.width = Math.round(w * devicePixelRatio)
      canvas.height = Math.round(h * devicePixelRatio)
      if (!w) return
      // a ring that has just come on screen builds itself up again
      if (!shown) {
        scene = null
        tick()
      }
      // the words keep clear of the edges of the new shape; the title may run
      // along the wall as far as the rim, or the window's edge
      const free = room()
      settle()
      const q = (far: number) =>
        ((far - RHO) / (FLARE + far)) * Math.hypot(1, FLARE)
      const far = Math.min(0.76, free.x - 0.03)
      orbit.style.setProperty('--reach', (q(far) - 0.03).toFixed(4))
      show()
    })
    canvas.width = 0
    size.observe(canvas)
    const lost = (e: Event) => e.preventDefault()
    const back = () => {
      gl = painter(canvas)
      gl?.load(cells, bare)
      lanes.forEach((c, i) => c.width === LANE.w && gl?.words(i, c))
      show()
    }
    window.addEventListener('pointermove', camera.aim, { passive: true })
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', back)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(nap)
      size.disconnect()
      window.removeEventListener('pointermove', camera.aim)
      canvas.removeEventListener('webglcontextlost', lost)
      canvas.removeEventListener('webglcontextrestored', back)
    }
  }, [])
  return (
    <canvas
      ref={ref}
      className="plate-ring"
      data-line={props.line?.text}
      aria-hidden="true"
    />
  )
}

/**
 * The violet print for the disc: the cover turned grey, then cut into flat
 * bands from deep indigo to violet. The wall of the 沉浸模式 gives every
 * bright area to cyan, which turns a light cover pale all over; here cyan is
 * only for specks that are brighter than what surrounds them, so the disc is
 * violet whatever the cover.
 */
function Violet() {
  return (
    <svg className="defs" width="0" height="0" aria-hidden="true">
      <filter id="disc-violet" colorInterpolationFilters="sRGB">
        <feColorMatrix type="saturate" values="0" result="grey" />
        <feComponentTransfer result="bands">
          <feFuncR
            type="discrete"
            tableValues="0.027 0.102 0.227 0.357 0.482 0.482 0.616"
          />
          <feFuncG
            type="discrete"
            tableValues="0.020 0.051 0.110 0.173 0.216 0.216 0.384"
          />
          <feFuncB
            type="discrete"
            tableValues="0.102 0.369 0.682 0.863 0.918 0.918 1.000"
          />
        </feComponentTransfer>
        {/* half of (surroundings − picture), kept in range at alpha .5 */}
        <feGaussianBlur in="grey" stdDeviation="5" result="around" />
        <feComposite
          in="around"
          in2="grey"
          operator="arithmetic"
          k1="0"
          k2="0.5"
          k3="-0.5"
          k4="0.5"
        />
        <feColorMatrix
          values="0 0 0 0 0.153
                  0 0 0 0 0.765
                  0 0 0 0 0.867
                  -24 0 0 0 19.6"
          result="specks"
        />
        <feMerge>
          <feMergeNode in="bands" />
          <feMergeNode in="specks" />
        </feMerge>
      </filter>
    </svg>
  )
}

/** picture cells across the disc, and how many canvas pixels each one gets */
const CELLS = 176
const CELL = 4

/**
 * The cover as the ring's centre: the violet print in square cells. It is
 * printed once per cover into a canvas and then holds still: the ring and the
 * camera move round it. It reads the plate's real cover (`.art img`), which stays
 * in place underneath for the split. `onPrint` runs when a cover has been printed; `hold` says how many
 * milliseconds the old print still needs to leave.
 */
export function Disc({
  seed,
  hold,
  onPrint,
}: {
  seed: number
  hold: () => number
  onPrint: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const host = canvas.closest('.orbit')!
    const pen = canvas.getContext('2d')!
    let timer = 0
    const wipe = () => pen.clearRect(0, 0, canvas.width, canvas.height)
    const print = () => {
      // the old print stays until there is a new one to take its place
      const img = host.querySelector<HTMLImageElement>('.art img')
      if (!img?.complete || !img.naturalWidth) return
      const wait = hold()
      if (wait > 0) {
        clearTimeout(timer)
        timer = window.setTimeout(print, wait)
        return
      }
      wipe()
      const small = document.createElement('canvas')
      small.width = small.height = CELLS
      const q = small.getContext('2d')!
      const side = Math.min(img.naturalWidth, img.naturalHeight)
      q.imageSmoothingQuality = 'high'
      q.drawImage(
        img,
        (img.naturalWidth - side) / 2,
        (img.naturalHeight - side) / 2,
        side,
        side,
        0,
        0,
        CELLS,
        CELLS,
      )
      const proof = document.createElement('canvas')
      proof.width = proof.height = CELLS
      const ink = proof.getContext('2d')!
      ink.filter = 'url(#disc-violet)'
      ink.drawImage(small, 0, 0)
      pen.imageSmoothingEnabled = false
      pen.drawImage(proof, 0, 0, canvas.width, canvas.height)
      onPrint()
    }
    print()
    // load does not bubble, so catch it on the way down
    host.addEventListener('load', print, true)
    host.addEventListener('error', wipe, true)
    return () => {
      clearTimeout(timer)
      host.removeEventListener('load', print, true)
      host.removeEventListener('error', wipe, true)
    }
  }, [seed])
  return (
    <>
      <Violet />
      <canvas
        ref={ref}
        className="orbit-disc"
        width={CELLS * CELL}
        height={CELLS * CELL}
        aria-hidden="true"
      />
    </>
  )
}
