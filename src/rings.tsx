import { useEffect, useLayoutEffect, useRef } from 'react'
import { hash, lessMotion, motionOn, rng } from './frame'
import { onSize, scaleOf } from './sizes'
import { choice, onSetting, setting } from './store'
import { colourOf, contrast, glow, legible, tint } from './tint'
import { bySoftware, f1, surface } from './gl'
import {
  A,
  ACID,
  BODY,
  DOTS,
  FAC,
  CLEAR,
  Land,
  R,
  SCAN,
  WEAVE,
  wrap,
  type Place,
} from './land'
import { feel, rest } from './pulse'
import { LANE, place, setLine, type Line, type Room, type Spot } from './words'
import { fitName, nameBoxes } from './name'
import { onTail, pushedBy, tailRoom } from './tail'

/* The glitch ring of 环盘视图. One heavy disc of colour around the cover, not
   a set of thin hoops: it is a damaged picture wrapped round a centre. The
   picture is a grid of 720 half-degree columns by 72 rows; each cell holds a
   tone, and a small shader bends the grid round the cover and fills in the
   fine textures. What is on it is `Land` (land.ts), cut from the track's seed: slabs
   of blue and yellow with black between them, splinters in them, and loose arcs
   beyond the rim. The disc drifts smoothly, and nothing on it moves: on a clock of 24
   ticks a second things are there, or gone, or of another colour. On the bass drum the
   next piece comes, on the snare splinters, and a heavy hit now and then damages the
   picture for a moment. Where the music cannot be heard the ring
   keeps a time of its own.
   The picture is printed on a very shallow funnel that is seen as if through a
   long lens: the cover lies at its far end, the rim comes only a little nearer,
   and what is off the plane of focus goes soft. Four wider shells behind the wall
   show as outlines through its holes. The marks (DOM) stand in the same space.
   Its two colours are fixed (sampled from the reference footage), whatever the
   platform.
   The line being sung is printed on the wall itself, at a new place every time
   (words.ts). It has no effects of its own: when its time is over, faults of the
   ring fall on it and it is gone from under them; the next line is there when others
   leave its place (`Wear`).
   The track's position is a green line in the gap between the cover and the ring.
   Rules: design/RELAY.md § 5. */

const TICK = 1000 / 24
/** columns a second: one turn in about two and a half minutes */
const DRIFT = 5

/** A fault of the ring that falls on the words: it waits, lands, and stays a few
    ticks. */
type Bite = {
  kind: 'swap' | 'tear' | 'noise' | 'copy'
  a: number
  w: number
  r0: number
  r1: number
  /** from how far round a copy is taken */
  shift: number
  tone: number
  life: number
  wait: number
}

/** The picture, one byte per cell in each layer. */
const sheets = () => {
  const layer = () => new Uint8Array(A * R)
  return {
    tone: layer(),
    /** the tone before any damage: what the words are printed on */
    bare: layer(),
    /** 1: a fault lies over the words here */
    over: layer(),
  }
}
type Sheets = ReturnType<typeof sheets>

/** The picture; `bites` are the faults that lie on the words. */
function print(land: Land, { tone: out, bare, over }: Sheets, bites: Bite[]) {
  land.paint(out, bare)
  over.fill(0)
  for (const b of bites)
    for (let r = Math.max(0, b.r0); r < Math.min(BODY + 4, b.r1); r++)
      for (let k = 0; k < b.w; k++) {
        const i = r * A + wrap(b.a + k)
        const was = out[i] || bare[i]
        if (!was) continue
        if (b.kind === 'swap') out[i] = was === FAC ? b.tone : FAC
        else if (b.kind === 'noise') out[i] = was === FAC ? WEAVE : DOTS
        else if (b.kind === 'copy')
          // the wall from somewhere else
          out[i] = out[r * A + wrap(b.a + k + b.shift + b.life * 9)]
        else out[i] = CLEAR
        over[i] = 1
      }
}

function under(spot: Spot, part: number): Place {
  const turn = A / (2 * Math.PI)
  const w = Math.ceil(spot.arc * part * turn)
  return {
    a: Math.round(spot.angle * turn - w / 2),
    w,
    r0: Math.floor(row(spot.from)),
    r1: Math.ceil(row(spot.to)),
  }
}

/**
 * How much of the two lanes of words is there, cell by cell. They are printed on
 * the wall but do not turn with it, so this is kept in columns of the window.
 * When a line gives way to the next, faults of the ring fall on both places:
 * under each one the old words are gone and the new ones are there, and that is
 * seen once it leaves.
 */
class Wear {
  /** 255 where the words of lane 0 and of lane 1 are there */
  left = new Uint8Array(A * R * 2)
  fresh = true
  private waiting: Bite[] = []
  /** the ones that have landed, in columns of the wall */
  bites: Bite[] = []
  private lane = 0
  constructor(private r: () => number) {}
  private int(a: number, b: number) {
    return a + Math.floor(this.r() * (b - a + 1))
  }
  get busy() {
    return this.waiting.length + this.bites.length > 0
  }
  /** Only the line on this lane, and all of it. */
  settle(lane: number) {
    this.lane = lane
    this.waiting = []
    this.bites = []
    for (let i = 0; i < this.left.length; i++)
      this.left[i] = i % 2 === lane ? 255 : 0
    this.fresh = true
  }
  /** The line on `lane` comes, the one on the other lane goes. */
  change(lane: number, spots: Spot[], span: number[]) {
    this.lane = lane
    for (let i = lane; i < this.left.length; i += 2) this.left[i] = 0
    this.fresh = true
    this.waiting = [
      ...(span[lane] ? this.fall(spots[lane], span[lane], 7) : []),
      ...(span[1 - lane] ? this.fall(spots[1 - lane], span[1 - lane], 16) : []),
    ]
  }
  /** Faults that cover a line between them, all down within `time` ticks. They
      are the ring's, so they reach past the words, some from hole to rim. */
  private fall(spot: Spot, part: number, time: number) {
    const on = under(spot, part)
    const half = Math.ceil(on.w / 2) + 5
    const mid = on.a + (on.w >> 1)
    const top = on.r0 - 1
    const foot = on.r1 + 1
    const out: Bite[] = []
    const first = (this.r() * 2 - 1) * half
    const drop = (a: number, w: number, r0: number, r1: number) => {
      const far = Math.abs(a + w / 2 - first) / (2 * half)
      const kind = this.r()
      out.push({
        kind:
          kind < 0.45
            ? 'copy'
            : kind < 0.75
              ? 'swap'
              : kind < 0.9
                ? 'noise'
                : 'tear',
        a: mid + a - this.int(0, 5),
        w: w + this.int(5, 10),
        r0,
        r1,
        shift: this.int(60, 300),
        tone: [ACID, ACID, SCAN, DOTS][this.int(0, 3)],
        wait: Math.round(time * (0.55 * far + 0.45 * this.r())),
        life: this.int(2, 5),
      })
    }
    for (let x = -half; x < half;) {
      const w = this.int(7, 26)
      if (this.r() < 0.22)
        drop(x, w, Math.max(0, top - this.int(2, 16)), foot + this.int(2, 16))
      else
        for (let y = top; y < foot;) {
          const h = this.int(3, 9)
          const end = y + h >= foot ? foot + this.int(0, 4) : y + h
          drop(x, w, y === top ? Math.max(0, y - this.int(0, 4)) : y, end)
          y += h
        }
      x += w
    }
    return out
  }
  /** A beat brings down what was about to fall. */
  shake() {
    for (const b of this.waiting) if (b.wait < 5) b.wait = 0
  }
  /** One tick; `turn` is how far the wall has turned, in columns. */
  step(turn: number) {
    const was = this.busy
    for (const b of this.bites) b.life--
    this.bites = this.bites.filter((b) => b.life > 0)
    for (const b of this.waiting) {
      if (b.wait-- > 0) continue
      for (let r = Math.max(0, b.r0); r < Math.min(R, b.r1); r++)
        for (let k = 0; k < b.w; k++) {
          const i = (r * A + wrap(b.a + k)) * 2
          this.left[i + this.lane] = 255
          this.left[i + 1 - this.lane] = 0
        }
      this.fresh = true
      this.bites.push({ ...b, a: b.a - Math.round(turn) })
    }
    this.waiting = this.waiting.filter((b) => b.wait >= 0)
    if (was && !this.busy) this.settle(this.lane)
  }
}

/* The funnel, in short sides of the plate. Its far end is the plane of the
   cover, RHO wide, where one unit is one unit on screen; the eye is one unit in
   front of it, and the wall opens by FLARE on the way there. FLARE sets how deep
   it looks: at 0 it is a straight tube, and the wider it opens (with ROWS raised
   to match) the longer the lens and the nearer it comes to a flat disc. The rim
   stays at about 0.72: there the wall is now 1.24 times as near as the cover.
   The disc and the green line in relay.css (.orbit) go with RHO, and the title that
   lies on the wall (.orbit-arm) with all three. */
const RHO = 0.285
const FLARE = 1.5
/** how wide the slot for that title is, as wide at the cover as at the rim */
const SLOT = 0.124
/** wall rows from the far end to the eye */
const ROWS = 245
/** how much wider each of the shells behind the wall is */
const STEP = 0.0075
/** How much work a picture may be. `taps`: looks at the wall for every point,
    which make it soft out of focus; `shells` behind it; `points`: how many a
    picture has at most; `rest`: milliseconds between two pictures.
    A graphics card does the first without noticing. Without one the processor
    needs a second or two for such a picture, and the whole window waits. */
const EFFORT = [
  { taps: 10, shells: 4, points: Infinity, rest: 11 },
  { taps: 4, shells: 2, points: 400e3, rest: 30 },
  { taps: 3, shells: 1, points: 90e3, rest: 90 },
]

const frag = (taps: number, shells: number) => `precision highp float;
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
uniform sampler2D wear;
uniform vec2 span;
uniform vec4 spot;
uniform vec4 twin;
uniform vec2 up;
uniform float focus;
uniform float grow;
uniform float gap;
uniform vec4 plain[3];
uniform float calm;
const float TAU = 6.28318531;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
// the cell's tone, its tone before any damage was done to it, and whether a fault
// lies over it
vec2 grid(float u, float v) { return (vec2(floor(fract(u) * ${A}.), floor(v)) + .5) / vec2(${A}., ${R}.); }
vec4 cell(float u, float v) { return floor(texture2D(cells, grid(u, v)) * 255. + .5); }
float tone(float u, float v) { return cell(u, v).x; }
vec4 ink(float t, float u, float v) {
  u = fract(u);
  if (t < .5) return vec4(0.);
  if (t < 1.5) return vec4(fac, 1.);
  if (t < 2.5) return vec4(acid, 1.);
  // the lines of the picture in which all of it is lit
  if (t > 6.5) return vec4(vec3(.2, .22, .24) * (fract(v * 1.5) > .5 ? 1. : .3), 1.);
  if (t > 5.5) return vec4(vec3(.74, .92, .92) * (fract(u * 360.) > .3 ? 1. : .5), 1.);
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
// Behind the title, the artist and the logo the wall is of one colour, the one that
// their green stands out from: whole blocks of the other one are swapped, so it
// looks like one more of the ring's faults. They are blocks of the window, not of
// the wall: what drifts in there changes, and changes back when it has passed
bool behind(float u, float v) {
  float a = (floor(u * 180.) + .5) / 180. * TAU;
  float q = (floor(v / 3.) + .5) * 3. / ${f1(ROWS)};
  vec2 at = vec2(cos(a), sin(a)) * (${f1(RHO)} + ${f1(FLARE)} * q) / (1. - q);
  for (int i = 0; i < 3; i++)
    if (all(greaterThan(at, plain[i].xy)) && all(lessThan(at, plain[i].zw))) return true;
  return false;
}
float quiet(float t) {
  if (calm < 1.5) return t > 1.5 && t < 4.5 ? (t < 2.5 ? 1. : 5.) : t;
  return t > .5 && t < 1.5 ? 2. : t > 4.5 && t < 5.5 ? 4. : t;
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
float word(vec2 p, float l) {
  if (p.x < 0. || p.x > 1. || p.y < 0. || p.y > 1.) return 0.;
  return smoothstep(.3, .7, texture2D(words, vec2(p.x, (clamp(p.y, .004, .996) + l) * .5)).r);
}
// the wall at (u, v) with the lyric on it: light on blue, dark on yellow. The
// wall is lit from the rim; the words are thrown on it and keep their own light
vec4 print(float u, float v, float spin, float lit, bool by) {
  vec4 dim = vec4(vec3(lit), 1.);
  by = by && behind(u, v);
  if (v >= 52.) {
    // the strays beyond the rim keep their place while the wall drifts
    float t = tone(u, v);
    if (t > .5) return ink(by ? quiet(t) : t, u, v) * dim;
  }
  vec4 q = v < 52. ? cell(u - spin, v) : vec4(0.);
  if (q.z < .5) {
    vec2 p = lie(u, v, spot, up.x);
    vec2 o = lie(u, v, twin, up.y);
    vec2 on = vec2(onlane(p, span.x), onlane(o, span.y));
    if (on.x > 0.) on.x = texture2D(wear, grid(u, v)).r;
    if (on.y > 0.) on.y = texture2D(wear, grid(u, v)).a;
    if (on.x + on.y > .5) {
      // under the words the slabs are whole, and their fine textures lie flat
      float t = q.y;
      vec4 c = (t < 2.5 ? ink(t, u - spin, v) : vec4((t < 4.5 ? acid : fac) * .2, 1.)) * dim;
      vec3 light = t > 1.5 && t < 2.5 ? vec3(.02, .02, .05) : vec3(.95, .96, .97);
      return mix(c, vec4(light, 1.), max(on.x * word(p, 0.), on.y * word(o, 1.)));
    }
  }
  return ink(by ? quiet(q.x) : q.x, u - spin, v) * dim;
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
// the slot of a title on the wall is cut along it, all the way to the eye
bool slot(vec2 o) {
  vec2 d = e * rad + o * z;
  return d.x > 0. && abs(d.y) < gap;
}
void main() {
  vec2 f = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 room = vec2(size.x, size.y - top);
  float m = min(room.x, room.y) * grow;
  vec2 s = (f - vec2(size.x * .5, top + room.y * .5)) / m;
  vec4 c = vec4(0.);
  float px = 1. / m;
  float spin = rot / ${A}.;
  bool by = false;
  for (int i = 0; i < 3; i++)
    if (all(greaterThan(s, plain[i].xy - .1)) && all(lessThan(s, plain[i].zw + .1))) by = true;
  if (length(s) > .2) {
    wall(s, ${f1(RHO)});
    // out of focus towards both ends; the blur is a disc of taps, turned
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
    if (z < 1.1 && v < ${R}. + wide * vr) {
      for (int i = 0; i < ${taps}; i++) {
        float a = turn + float(i) * 2.39996;
        vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / ${taps}.) * wide;
        float w = v + dot(e, o) * vr;
        if (w < 0. || w >= ${R}. || w + slide < 0. || slot(o)) continue;
        float col = u + dot(across, o);
        c += print(col, w, spin, lit, by);
      }
      c /= ${taps}.;
    }
    // behind the wall: the same shapes as outlines, each shell dimmer
    if (c.a < .99) {
      for (int k = 1; k <= ${shells}; k++) {
        float rho = ${f1(RHO)} + float(k) * ${f1(STEP)};
        wall(s, rho);
        if (z > 1. || v < -1. || v >= ${R}.) continue;
        float n = 0.;
        float y = 0.;
        for (int i = 0; i < 4; i++) {
          float a = .4 + float(i) * 1.5708;
          vec2 o = vec2(cos(a), sin(a)) * px * 1.1;
          float w = v + dot(e, o) * vr;
          float col = u + dot(across, o);
          if (w < 0. || slot(o)) continue;
          if (w >= 52.) continue;
          float t = tone(col - spin, w);
          if (t > .5) n += .25;
          if (t > 1.5 && t < 4.5) y += .25;
        }
        if (n == 0.) continue;
        float edge = 4. * n * (1. - n);
        float dim = (1. - float(k) * .17) * (.5 + .5 * clamp((1. - z) * ${f1(ROWS / BODY)}, 0., 1.));
        vec3 hue = by && behind(u, v) ? (calm < 1.5 ? fac : acid) : mix(fac, acid, y / n);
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

type Effort = (typeof EFFORT)[number]
/** The shader side: takes the cell grid, draws the bent picture. */
function painter(canvas: HTMLCanvasElement, { taps, shells }: Effort) {
  const sheet = surface(canvas, frag(taps, shells))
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
  sheet.texture(2, gl.NEAREST)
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
    span: at('span'),
    spot: at('spot'),
    twin: at('twin'),
    up: at('up'),
    focus: at('focus'),
    grow: at('grow'),
    gap: at('gap'),
    plain: at('plain'),
    calm: at('calm'),
  }
  gl.uniform1i(at('words'), 1)
  gl.uniform1i(at('wear'), 2)
  const four = new Uint8Array(A * R * 4)
  /** the two of the ring, and the one of the track's position */
  const dye = () => {
    gl.uniform3fv(u.fac, glow('ring'))
    gl.uniform3fv(u.acid, glow('ring2'))
    gl.uniform3fv(u.green, glow('accent'))
    const far = (zone: 'ring' | 'ring2') =>
      contrast(colourOf(zone), legible(colourOf('accent')))
    gl.uniform1f(u.calm, far('ring') < far('ring2') ? ACID : FAC)
  }
  dye()
  return {
    dye,
    drop: sheet.drop,
    /** until the graphics card has drawn what it was given */
    wait: () =>
      gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4)),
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
    /** Puts in how much of the words is there. */
    wear(left: Uint8Array) {
      gl.activeTexture(gl.TEXTURE2)
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.LUMINANCE_ALPHA,
        A,
        R,
        0,
        gl.LUMINANCE_ALPHA,
        gl.UNSIGNED_BYTE,
        left,
      )
      gl.activeTexture(gl.TEXTURE0)
    },
    load({ tone, bare, over }: Sheets) {
      for (let i = 0, k = 0; i < tone.length; i++) {
        four[k++] = tone[i]
        four[k++] = bare[i]
        four[k++] = over[i]
        k++
      }
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        A,
        R,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        four,
      )
    },
    draw(rot: number, top: number, view: View, over: Over) {
      const scale = canvas.width / canvas.clientWidth
      gl.uniform2f(u.size, canvas.width, canvas.height)
      gl.uniform1f(u.top, top * scale)
      gl.uniform1f(u.dpr, scale)
      gl.uniform1f(u.rot, rot)
      gl.uniform2f(u.eye, view.x, view.y)
      gl.uniform1f(u.slide, view.slide)
      gl.uniform1f(u.done, over.done)
      gl.uniform2f(u.span, ...over.span)
      gl.uniform2f(u.up, over.spots[0].up, over.spots[1].up)
      for (const [i, at] of [u.spot, u.twin].entries()) {
        const { angle, arc, from, to } = over.spots[i]
        const turn = angle / (2 * Math.PI) + 1
        gl.uniform4f(at, turn, arc / (2 * Math.PI), row(from), row(to))
      }
      gl.uniform1f(u.focus, over.focus)
      gl.uniform1f(u.grow, scaleOf('ring'))
      gl.uniform1f(u.gap, over.gap)
      gl.uniform4fv(u.plain, over.plain)
      sheet.paint()
    },
  }
}

/** the wall's row at a distance from the middle, seen from straight ahead */
const row = (r: number) => (ROWS * (r - RHO)) / (FLARE + r)
/** What is printed over the wall: the position (below 0: none is known), and the
    lyric: which of the two lanes holds the line being sung, how wide each line is
    and where it stands. The lens is focused on the line. */
type Over = {
  done: number
  lane: 0 | 1
  span: [number, number]
  spots: [Spot, Spot]
  focus: number
  /** three boxes, left, top, right and bottom: the title, the artist and the logo */
  plain: Float32Array
  /** half as wide as the slot for a title on the wall, or 0 */
  gap: number
}
/** Where the eye stands off the funnel's axis, and how far the wall has come. */
type View = { x: number; y: number; slide: number }
/**
 * The eye. It keeps looking at the cover, so the far end never moves; stepping
 * aside swings the rim round it. While the track plays it
 * sways on long sines and the wall breathes in and out. The pointer moves the eye a
 * little, also while paused.
 */
class Camera {
  private t = 0
  private x = 0
  private y = 0
  private slide = -2
  private lean = { x: 0, y: 0 }
  aim = (e: PointerEvent) => {
    this.lean.x = (e.clientX / innerWidth) * 2 - 1
    this.lean.y = (e.clientY / innerHeight) * 2 - 1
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

/** The hand on the ring: how many turns it has made in all, clockwise above 0. */
export type Hand = {
  turn: number
  held: boolean
  /** the ring may be asleep when it is taken */
  wake?: () => void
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
  hand: Hand
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const now = useRef(props)
  useLayoutEffect(() => {
    now.current = props
  })
  useEffect(() => {
    const canvas = ref.current!
    const cells = sheets()
    const wear = new Wear(rng(now.current.seed))
    const top = parseFloat(getComputedStyle(canvas).getPropertyValue('--top'))
    const plate = canvas.parentElement!
    const orbit = plate.querySelector<HTMLElement>('.orbit')!
    const seam = () => document.querySelector<HTMLElement>('.seam')
    /** the title that lies on the wall, if it is not in the corner */
    const arm = orbit.querySelector<HTMLElement>('.orbit-arm')
    const camera = new Camera()
    const { hand } = now.current
    let turned = hand.turn
    let level = bySoftware() ? EFFORT.length - 1 : 0
    let gl = painter(canvas, EFFORT[level])
    /** The canvas has the window's own points, or as many as are allowed. */
    const fit = () => {
      // Let the cover transition share the quality chosen by measured strain,
      // not just the renderer's advertised name.
      canvas.toggleAttribute('data-reduced', level > 0)
      const { clientWidth: w, clientHeight: h } = canvas
      const most = Math.sqrt(EFFORT[level].points / (w * h || 1))
      const scale = Math.min(devicePixelRatio, most)
      canvas.width = Math.round(w * scale)
      canvas.height = Math.round(h * scale)
    }
    /** Draws with less effort from now on, or with more again. */
    const effort = (next: number) => {
      gl?.drop()
      level = next
      gl = painter(canvas, EFFORT[level])
      gl?.load(cells)
      wear.fresh = true
      lanes.forEach((c, i) => c.width === LANE.w && gl?.words(i, c))
    }
    /** pictures since the last look at how it goes, and how many of them kept the
        window waiting (a very long wait counts for three); when that led to less
        effort */
    let count = 0
    let late = 0
    let eased = 0
    /** A picture came this much later than it should have. Again and again: a weak
        or a very busy graphics card. */
    const strain = (wait: number) => {
      if (wait > 50) late += wait > 400 ? 3 : 1
      if (++count < 12 && late < 9) return
      if (late > 8 && level < EFFORT.length - 1) {
        effort(level + 1)
        fit()
        owed = true
        eased = performance.now()
      }
      count = late = 0
    }
    /** there has been something to draw ever since the last picture */
    let steady = false
    /** something has changed that no picture shows yet */
    let owed = false
    let land: Land | null = null
    let cut = -1
    /** something on it goes on by itself */
    let busy = false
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
      span: [0, 0],
      spots: [top0, top0],
      focus: 1.07,
      plain: new Float32Array(12),
      gap: 0,
    }
    /** the boxes for `over.plain`, for a ring in the middle of the plate */
    let plain: number[] = []
    let sung = ''
    /** the music can be heard, and gives the time */
    let kept = false

    /** What it is pushed aside by. On an upright screen it is covered: then all
        on it stays as it is. */
    const aside = () => (tailRoom() < plate.clientWidth * 0.8 ? tailRoom() : 0)
    /** Where the middle of the ring is on screen, and how long a unit is there.
        `rest`: once what lies at the right (tail.tsx) has come to rest. */
    const centre = (rest = false) => {
      const b = canvas.getBoundingClientRect()
      const p = plate.getBoundingClientRect()
      return {
        plate: p,
        unit: Math.min(b.width, b.height - top) * scaleOf('ring'),
        x: rest ? p.left + (p.width - aside()) / 2 : b.left + b.width / 2,
        y: p.top + top + (p.height - top) / 2,
      }
    }
    /** The title keeps off the cover, the logo and the queue, and the wall is told
        where they are. */
    const name = () => {
      const { plate: p, unit, x, y } = centre(true)
      const side = seam()?.offsetWidth || 0
      const logo = {
        left: p.left,
        right: p.left + side,
        top: y - side / 2,
        bottom: y + side / 2,
      }
      fitName(plate, { x, y, r: unit * 0.302 }, logo, p.right - aside())
      // from the middle of the plate, which stays while the ring is pushed aside
      const middle = p.left + p.width / 2
      plain = [logo, ...nameBoxes(plate)].flatMap((b) => [
        (b.left - middle) / unit - 0.03,
        (b.top - y) / unit - 0.03,
        (b.right - middle) / unit + 0.03,
        (b.bottom - y) / unit + 0.03,
      ])
      if (arm) {
        over.gap = (SLOT / 2) * scaleOf('ring-title')
        // it has the wall as far as the rim, or the grip at the window's edge
        const grip = aside() ? 0 : 46
        const far = Math.min(0.76, (p.right - aside() - grip - x) / unit - 0.03)
        const q = ((far - RHO) / (FLARE + far)) * Math.hypot(1, FLARE)
        arm.style.setProperty('--reach', (q - 0.03).toFixed(4))
      }
      owed = true
    }
    /** What the words must stay inside of and clear of, at rest. */
    const room = (): Room => {
      const { plate: p, unit, x, y } = centre(true)
      const side = (seam()?.offsetWidth || 0) / unit
      const wide = (p.width - aside()) / 2 / unit
      const keep = [
        { left: -wide, right: side - wide, top: -side / 2, bottom: side / 2 },
        {
          left: wide - side / 2,
          right: wide,
          top: -side / 2,
          bottom: side / 2,
        },
        // the slot on the screen grows a little towards the rim
        ...(arm
          ? [
              {
                left: 0,
                right: 2,
                top: -1.24 * over.gap,
                bottom: 1.24 * over.gap,
              },
            ]
          : []),
        ...nameBoxes(plate).map((b) => ({
          left: -wide,
          top: -9,
          right: (b.right - x) / unit,
          bottom: (b.bottom - y) / unit,
        })),
      ]
      const now = centre().x
      const marks = [...orbit.querySelectorAll('.orbit-marks path')].map(
        (m) => {
          const r = m.getBoundingClientRect()
          return {
            x: (r.left + r.width / 2 - now) / unit,
            y: (r.top + r.height / 2 - y) / unit,
          }
        },
      )
      return { x: wide, y: (p.height - top) / 2 / unit, keep, marks }
    }
    /** Finds the line on this lane a place; the same line always looks in the
        same order, so each song has its own way round the ring. */
    const settle = (last?: Spot) => {
      const { lane, span } = over
      if (span[lane])
        over.spots[lane] = place(
          rng(hash(sung)),
          span[lane],
          room(),
          scaleOf('ring-lyrics'),
          last,
        )
    }
    /** A new line goes on the free lane and to a place of its own; the ring's
        faults take the old one away and leave the new one. */
    const sing = () => {
      const { line } = now.current
      const key = line?.text ? line.key : ''
      if (key === sung) return false
      sung = key
      over.lane = over.lane ? 0 : 1
      over.span[over.lane] = setLine(lanes[over.lane], key ? line : undefined)
      const last = over.spots[1 - over.lane]
      settle(over.span[1 - over.lane] ? last : undefined)
      gl?.words(over.lane, lanes[over.lane])
      if (motionOn()) wear.change(over.lane, over.spots, over.span)
      else wear.settle(over.lane)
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
      if (hand.held) {
        const off = goal !== over.done
        over.done = goal
        return off
      }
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

    /** The ring, then the marks, all from the same place. */
    const show = () => {
      const view = camera.view()
      if (wear.fresh) gl?.wear(wear.left)
      wear.fresh = false
      const unit =
        Math.min(canvas.clientWidth, canvas.clientHeight - top) *
        scaleOf('ring')
      plain.forEach((n, i) => {
        over.plain[i] = i % 2 ? n : n + pushedBy() / unit
      })
      gl?.draw(rot, top, view, over)
      const at = (n: number) => `calc(50% + ${(n * unit).toFixed(2)}px)`
      orbit.style.perspectiveOrigin = at(view.x) + ' ' + at(view.y)
    }
    /** One tick of the scene. False when the picture did not change. */
    const tick = () => {
      const { seed, playing, ratio } = now.current
      // The ring's movement is its own: 界面动效 only takes the faults from it, those of a
      // new line and those of the heavy drums. It stands still where 圆环跟着鼓点跳 is off
      // as well.
      moving = motionOn() || (setting('beat') && !lessMotion())
      if (!land || cut !== seed) {
        // a card that is slow would show the light for far too long
        land = new Land(rng((seed ^ 0x9e37) >>> 0), level > 0)
        cut = seed
        name()
      }
      busy = false
      const faults = wear.busy
      if (!moving) {
        // one finished picture per track
        land.settle()
        camera.rest(ratio)
      } else {
        const size = choice('beat-size')
        // a card that is slow would show them for far too long
        land.faulty = motionOn() && !level
        busy = land.step(playing, !kept, TICK / 1000, size)
        wear.step(rot)
      }
      if (!land.changed && !faults && !wear.busy) return false
      print(land, cells, wear.bites)
      gl?.load(cells)
      return true
    }
    /** Runs on every frame; true when there is nothing to do for a while. */
    const turn = (t: number) => {
      if (!canvas.width) {
        rest('ring')
        return true
      }
      let fresh = false
      let idle = false
      // a hit does not wait for the next tick
      const on = moving && now.current.playing
      if (!on) rest('ring')
      // listened to all the same: the scratching needs what was heard last
      const heard = on ? feel(t) : undefined
      const beat = setting('beat') ? heard : undefined
      kept = !!beat
      const size = choice('beat-size')
      if (beat?.low) {
        land?.kick(beat.low, size)
        wear.shake()
      }
      if (beat?.high) land?.chip(beat.high, size)
      if (beat?.low || beat?.high) due = t
      if (t >= due) {
        due = t - due > 200 ? t + TICK : due + TICK
        fresh = tick()
        idle = !fresh
      }
      const drift = moving && now.current.playing && !hand.held
      const dt = Math.min(100, t - last) / 1000
      if (drift) rot = (rot + dt * DRIFT) % A
      if (hand.turn !== turned) {
        rot = (((rot + (hand.turn - turned) * A) % A) + A) % A
        turned = hand.turn
        fresh = true
      }
      const going =
        moving && (camera.step(dt, drift, now.current.ratio) || drift)
      last = t
      if (sing()) fresh = true
      // the last picture of a change is drawn before the ring goes to rest
      const off = [reach(dt), refocus(dt)].includes(true)
      if (off && (!going || !moving)) {
        if (!moving || t - drawn > 11) fresh = true
        idle = false
      }
      // the camera is slow: 60–80 pictures a second are smooth on any screen
      owed ||= fresh
      const { rest: pause } = EFFORT[level]
      if (!owed && !going) steady = false
      // while the plate slides, a weak card has enough to do with that
      const slides =
        level > 0 &&
        /ring-(opening|closing)/.test(document.documentElement.className)
      if (slides) steady = false
      else if ((owed && !level) || ((owed || going) && t - drawn > pause)) {
        if (steady) strain(t - drawn - pause)
        show()
        drawn = t
        owed = false
        steady = true
      }
      return idle && !going && !owed && !busy && !wear.busy && !hand.held
    }
    const run = () => {
      if (turn(performance.now())) nap = window.setTimeout(run, 100)
      else frame = requestAnimationFrame(run)
    }
    run()
    hand.wake = () => {
      clearTimeout(nap)
      cancelAnimationFrame(frame)
      run()
    }
    // other colours: the picture that stands is drawn again in them
    let dyed = tint()
    const repaint = onSetting(() => {
      if (tint() === dyed) return
      dyed = tint()
      gl?.dye()
      if (canvas.width) show()
    })
    const size = new ResizeObserver(() => {
      const shown = canvas.width > 0
      // opened again after a while: whatever kept the card busy may be over
      if (!shown && eased && performance.now() - eased > 300000) {
        effort(0)
        eased = 0
      }
      fit()
      if (!canvas.width) return
      // a ring that has just come on screen builds itself up again
      if (!shown) {
        land = null
        tick()
      }
      reset()
      show()
      // the plate slides when this is there, and not only sent off (frame.tsx)
      if (!shown) gl?.wait()
    })
    /** The words keep off the title and the edges of the new shape. */
    const reset = () => {
      name()
      settle()
      wear.settle(over.lane)
    }
    canvas.width = 0
    size.observe(canvas)
    // The card makes its program for the ring when it first draws one, which takes as
    // long as half of the way in. So it has drawn one before anybody asks for it.
    const warm = window.setInterval(() => {
      if (document.querySelector('.opening')) return
      clearInterval(warm)
      if (canvas.width || !gl) return
      canvas.width = canvas.height = 1
      land = new Land(rng(1), true)
      print(land, cells, [])
      gl.load(cells)
      gl.wear(wear.left)
      gl.draw(0, top, camera.view(), over)
      gl.wait()
      land = null
      canvas.width = 0
    }, 1200)
    // the quality comes later than the song, and takes its room from the title
    const longer = new ResizeObserver(() => canvas.width && name())
    const title = plate.querySelector('.ring-title')
    if (title) longer.observe(title)
    // what lies behind it is uncovered or covered again: faults bring the line to a
    // place that will still be in sight
    const wake = () => {
      owed = true
      hand.wake?.()
    }
    const pushed = onTail(() => {
      if (!canvas.width) return
      const sings = over.span[over.lane]
      reset()
      if (sings) sung = '\0'
      wake()
    }, wake)
    // somebody is trying out how large it should be
    const resized = onSize(() => {
      if (!canvas.width) return
      reset()
      show()
    })
    const lost = (e: Event) => e.preventDefault()
    const back = () => {
      effort(level)
      show()
    }
    // held, the ring moves with the hand and with nothing else
    const lean = (e: PointerEvent) => hand.held || camera.aim(e)
    window.addEventListener('pointermove', lean, { passive: true })
    canvas.addEventListener('webglcontextlost', lost)
    canvas.addEventListener('webglcontextrestored', back)
    return () => {
      cancelAnimationFrame(frame)
      clearTimeout(nap)
      clearInterval(warm)
      rest('ring')
      size.disconnect()
      longer.disconnect()
      resized()
      pushed()
      window.removeEventListener('pointermove', lean)
      hand.wake = undefined
      repaint()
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
      // printed now, and not when the ring opens and it is first seen
      createImageBitmap(canvas).then(
        (map) => map.close(),
        () => {},
      )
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
