import { tr } from './language'
import { useEffect, useRef } from 'react'
import { channels, hex, rng, type Channel } from './frame'
import { glow } from './tint'
import { f1, surface } from './gl'
import { LOGO } from './marks'

/* The way into 沉浸模式. The viewer stands inside a drum: everything is printed
   on the wall that goes round them, so it comes closer, grows and loses focus
   towards both sides. A board of module slots is drawn as outlines, then each
   slot fills in solid in a sweep from the top left, while the link log types
   out under our mark. Four more drums behind the wall carry the same outlines
   and show through the holes. At the end the wall breaks into a checkerboard,
   curls round the viewer and burns away. One flat sheet is drawn once per
   track; a small shader bends and times it. Rules: design/RELAY.md § 5a. */

/** how long it takes, and when the wall starts to break up */
const SPAN = 2300
const LEAVE = 1860
/* Lengths are in units of the short side. The sheet is wrapped round a drum of
   radius RHO; the eye stands BACK behind its axis, so the wall ahead is RHO +
   BACK away and the sides are nearer. */
const RHO = 0.84
const BACK = 0.5
/** half of the sheet's length along the wall (its height is 1) */
const HALF = 0.95
/** the board: left edge, top edge, side */
const BX = -0.185
const BY = -0.425
const BW = 0.66
const PITCH = BW / 8
const GAP = 0.011
/** the log: centre on the wall, first line, line height */
const LX = -0.475
const LY = 0.15
const LH = 0.027

type Slot = { x: number; y: number; s: number; t: number; d: number }
const BIG = [
  [0, 0],
  [6, 0],
  [2, 2],
  [2, 4],
]
function board(seed: number) {
  const r = rng(seed ^ 0x5107)
  const taken = new Set<string>()
  const out: (Slot & { fill: boolean })[] = []
  const add = (x: number, y: number, s: number) =>
    out.push({
      x,
      y,
      s,
      t: Math.floor(r() * 5),
      d: Math.round((260 + (x + y) * 70 + r() * 420) / 40) * 40,
      fill: s > 1 || r() < 0.86,
    })
  for (const [x, y] of BIG) {
    for (const [i, j] of [
      [0, 0],
      [1, 0],
      [0, 1],
      [1, 1],
    ])
      taken.add(x + i + ',' + (y + j))
    add(x, y, 2)
  }
  for (let y = 0; y < 8; y++)
    for (let x = 0; x < 8; x++) if (!taken.has(x + ',' + y)) add(x, y, 1)
  return out
}
/**
 * A module in a box of side n: its silhouette, then its openings. Filled
 * even-odd, so the copies behind show through the holes.
 */
function glyph(t: number, n: number) {
  const shape = (...p: [number, number][]) =>
    'M' +
    p
      .map(
        ([x, y]) => Math.round(x * n) + 0.5 + ' ' + (Math.round(y * n) + 0.5),
      )
      .join('L') +
    'Z'
  const box = (a: number, b: number, c: number, d: number) =>
    shape([a, b], [c, b], [c, d], [a, d])
  switch (t) {
    case 0: // reader: a window, two split rails on the right, a nick above
      return (
        shape(
          [0, 0],
          [0.68, 0],
          [0.68, 0.08],
          [0.76, 0.08],
          [0.76, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ) +
        box(0.14, 0.2, 0.58, 0.74) +
        box(0.74, 0.2, 0.8, 0.5) +
        box(0.88, 0.2, 0.94, 0.5) +
        box(0.74, 0.58, 0.8, 0.88) +
        box(0.88, 0.58, 0.94, 0.88)
      )
    case 1: // cartridge: a low window over two rows of slots
      return (
        shape(
          [0, 0],
          [1, 0],
          [1, 0.62],
          [0.94, 0.62],
          [0.94, 0.7],
          [1, 0.7],
          [1, 1],
          [0, 1],
          [0, 0.7],
          [0.06, 0.7],
          [0.06, 0.62],
          [0, 0.62],
        ) +
        box(0.22, 0.14, 0.78, 0.48) +
        box(0.1, 0.76, 0.46, 0.81) +
        box(0.54, 0.76, 0.9, 0.81) +
        box(0.1, 0.88, 0.46, 0.93) +
        box(0.54, 0.88, 0.9, 0.93)
      )
    case 2: // yoke: bitten at the head and the foot
      return shape(
        [0, 0],
        [0.24, 0],
        [0.24, 0.12],
        [0.76, 0.12],
        [0.76, 0],
        [1, 0],
        [1, 1],
        [0.76, 1],
        [0.76, 0.88],
        [0.24, 0.88],
        [0.24, 1],
        [0, 1],
      )
    case 3: // frame: a square window and one cut corner
      return (
        shape([0, 0], [0.8, 0], [0.8, 0.12], [1, 0.12], [1, 1], [0, 1]) +
        box(0.28, 0.28, 0.72, 0.72)
      )
    default: // plate: closed, two slots at the foot
      return (
        shape([0, 0], [1, 0], [1, 0.9], [0.92, 0.9], [0.92, 1], [0, 1]) +
        box(0.12, 0.78, 0.44, 0.84) +
        box(0.52, 0.78, 0.84, 0.84)
      )
  }
}

/** The flat sheet: red = outlines, green = solid blue, blue = acid type. */
function sheet(
  cells: ReturnType<typeof board>,
  seed: number,
  node: Channel,
  k: number,
  css: CSSStyleDeclaration,
) {
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(HALF * 2 * k)
  canvas.height = Math.round(k)
  const c = canvas.getContext('2d')!
  c.fillStyle = '#000'
  c.fillRect(0, 0, canvas.width, canvas.height)
  c.globalCompositeOperation = 'lighter'
  const X = (s: number) => (s + HALF) * k
  const Y = (y: number) => (y + 0.5) * k
  const face = (name: string, size: number, weight = 400) =>
    (c.font = `${weight} ${size * k}px ${css.getPropertyValue(name)}`)
  const n = channels[node]

  // two rules right round the wall, ticked like a tape
  c.fillStyle = '#900'
  for (const y of [-0.462, 0.462]) {
    c.fillRect(0, Y(y), canvas.width, Math.max(1, 0.0013 * k))
    for (let i = -38; i <= 38; i++) {
      const long = i % 4 === 0
      const h = (long ? 0.016 : 0.007) * k
      c.fillRect(X(i * 0.025), y < 0 ? Y(y) : Y(y) - h, 0.0013 * k, h)
    }
  }
  face('--mono', 0.011)
  for (let i = -9; i <= 9; i++) {
    const mark = String((((i * 20 + (seed % 360)) % 360) + 360) % 360)
    c.fillText(mark.padStart(3, '0'), X(i * 0.1 + 0.005), Y(0.452))
  }

  // the modules: outline, then the solid with its holes
  c.lineWidth = Math.max(1.4, 0.0018 * k)
  c.strokeStyle = '#f00'
  c.fillStyle = '#0f0'
  for (const cell of cells) {
    const path = new Path2D()
    path.addPath(
      new Path2D(glyph(cell.t, (cell.s * PITCH - GAP) * k)),
      new DOMMatrix().translate(
        Math.round(X(BX + cell.x * PITCH + GAP / 2)),
        Math.round(Y(BY + cell.y * PITCH + GAP / 2)),
      ),
    )
    c.stroke(path)
    c.fill(path, 'evenodd')
  }

  // under the board: the words and a chequered block
  face('--grid', 0.056)
  c.fillText('LOADING', X(BX), Y(BY + BW + 0.066))
  c.fillText('SIGNAL', X(BX), Y(BY + BW + 0.12))
  const q = 0.026
  for (let y = 0; y < 4; y++)
    for (let x = 0; x < 4; x++)
      if ((x + y) % 2 === 0 && x + y < 6)
        c.fillRect(
          X(BX + BW - 4 * q + x * q),
          Y(BY + BW + 0.018 + y * q),
          q * k,
          q * k,
        )

  // left: our mark and name, and the log in acid
  const side = 0.15
  const logo = new Path2D()
  logo.addPath(
    new Path2D(LOGO),
    new DOMMatrix()
      .translate(X(LX - side / 2), Y(-0.235))
      .scale((side / 16) * k),
  )
  c.fill(logo)
  c.textAlign = 'center'
  face('--grid', 0.05)
  c.fillText('MARATONE', X(LX), Y(0.005))
  face('--ui', 0.018, 700)
  c.fillText(tr('中 继 终 端'), X(LX), Y(0.045))
  c.fillStyle = '#00f'
  face('--mono', 0.0145)
  const log = [
    'RELAY READY',
    '***DEEP LINK ' + n.node + ' / ' + n.mhz.toFixed(1) + ' MHZ OPEN***',
    '***WALL RISES WHEN SYNCED_',
  ].map((line, i) => {
    c.fillText(line, X(LX), Y(LY + i * LH))
    const w = c.measureText(line).width / k
    return [LX - w / 2, w / line.length, 0.3 + i * 0.42, line.length]
  })

  // right: the codes up the wall, and the words one under the other
  c.fillStyle = '#0f0'
  c.fillRect(X(0.535), Y(-0.4), 0.003 * k, 0.75 * k)
  c.save()
  c.translate(X(0.553), Y(-0.398))
  c.rotate(Math.PI / 2)
  c.textAlign = 'left'
  face('--mono', 0.021)
  c.fillText(`TX-${hex(seed)} · ${n.node} · ${n.mhz.toFixed(1)} MHZ`, 0, 0)
  c.restore()
  face('--ui', 0.062, 900)
  ;[...tr('信号载入中')].forEach((ch, i) =>
    c.fillText(ch, X(0.625), Y(0.07 + i * 0.07)),
  )
  return { canvas, log: log.flat() }
}

const FRAG = `precision highp float;
uniform sampler2D art;
uniform sampler2D slots;
uniform vec2 size;
uniform float unit;
uniform float t;
uniform float out_;
uniform vec3 eye;
uniform vec2 look;
uniform float lens;
uniform vec4 lines[3];
const vec3 BLUE = vec3(.184, .361, 1.);
const vec3 FACE = vec3(.141, .325, 1.);
uniform vec3 ACID;
float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec3 sheet(vec2 w) {
  if (abs(w.x) > ${f1(HALF)} || abs(w.y) > .5) return vec3(0.);
  return texture2D(art, vec2((w.x + ${f1(HALF)}) / ${f1(HALF * 2)}, w.y + .5)).rgb;
}
// where the ray through s meets a drum of radius rho: x = along the wall (as if
// on the inner drum), y = height, z = distance from the eye
vec3 wall(vec2 s, float rho) {
  vec3 d = vec3(s, -lens);
  d.yz = mat2(cos(look.y), sin(look.y), -sin(look.y), cos(look.y)) * d.yz;
  d.xz = mat2(cos(look.x), sin(look.x), -sin(look.x), cos(look.x)) * d.xz;
  float a = dot(d.xz, d.xz);
  float b = dot(eye.xz, d.xz);
  float c = dot(eye.xz, eye.xz) - rho * rho;
  float k = (sqrt(b * b - a * c) - b) / a;
  vec3 p = eye + d * k;
  return vec3(atan(p.x, -p.z) * ${f1(RHO)}, p.y, k * lens);
}
bool onBoard(vec2 w) {
  return w.x > ${f1(BX)} && w.x < ${f1(BX + BW)} && w.y > ${f1(BY)} && w.y < ${f1(BY + BW)};
}
// the wall unrolls from the board towards both sides
bool shown(float x, float late) {
  return abs(x - .14) < floor((t - late) / .03) * .075;
}
vec4 ink(vec2 w) {
  if (!shown(w.x, .0)) return vec4(0.);
  vec3 c = sheet(w);
  if (onBoard(w)) {
    vec2 cell = floor((w - vec2(${f1(BX)}, ${f1(BY)})) / ${f1(PITCH)});
    vec2 s = texture2D(slots, (cell + .5) / 8.).rg;
    if (s.g > .5 && t * 1000. > s.r * 2040.) {
      float n = max(c.g, c.r);
      return vec4(FACE * n, n);
    }
    return vec4(BLUE * c.r, c.r);
  }
  // the words come in late, and their block blinks
  if (w.x > ${f1(BX)} && w.x < ${f1(BX + BW)} && w.y > ${f1(BY + BW)} && w.y < .42) {
    if (w.x > ${f1(BX)} + floor((t - 1.35) / .04) * .12) return vec4(0.);
    if (w.x > .36 && mod(floor(t / .13), 2.) > .5) return vec4(0.);
  }
  // the log types itself out
  if (c.b > 0.) {
    float i = floor((w.y - ${f1(LY - LH * 0.72)}) / ${f1(LH)});
    vec4 l = i < .5 ? lines[0] : i < 1.5 ? lines[1] : lines[2];
    float typed = clamp(floor((t - l.z) / .016), 0., l.w);
    if (w.x > l.x + typed * l.y) return vec4(0.);
    return vec4(ACID * c.b, c.b);
  }
  float n = max(c.r, c.g);
  return vec4(BLUE * n, n);
}
// the end: cells that grow in jumps, a checkerboard, then only wedges of it
vec4 broken(vec3 w) {
  float g = out_ < .18 ? .011 : out_ < .4 ? .016 : .024;
  vec2 cell = floor(w.xy / g);
  vec2 mid = (cell + .5) * g;
  vec3 c = vec3(0.);
  for (int i = 0; i < 5; i++) {
    vec2 o = i == 0 ? vec2(0.) : i == 1 ? vec2(.4, .3) : i == 2 ? vec2(-.4, .3) : i == 3 ? vec2(.3, -.4) : vec2(-.3, -.4);
    c = max(c, sheet(mid + o * g * 1.6));
  }
  // the sides are covered all the way round behind the viewer
  float block = hash(floor(cell / 8.));
  bool lit = max(c.r, max(c.g, c.b)) > .62 || (abs(mid.x) > .68 && block > .22);
  if (!lit) return vec4(0.);
  vec2 f = fract(w.xy / g);
  if (out_ < .18) {
    if (f.x + f.y > 1.15) return vec4(0.);
  } else if (mod(cell.x + cell.y, 2.) > .5) return vec4(0.);
  vec2 q = mod(cell, 8.);
  float left = 15. - floor((out_ - .42) / .5 * 15.);
  if (q.x + (7. - q.y) > left + block * 3. - 1.) return vec4(0.);
  vec3 hue = c.b > .62 ? ACID : block > .93 ? vec3(.5, .62, 1.) : mix(FACE, vec3(.08, .55, .95), step(.18, out_));
  return vec4(hue, 1.);
}
void main() {
  vec2 f = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 s = (f - size * .5) / unit;
  float px = 1. / unit;
  vec3 w = wall(s, ${f1(RHO)});
  if (out_ > 0.) {
    gl_FragColor = broken(w);
    return;
  }
  // sharp on the board, softer the nearer the wall comes
  float soft = abs(${f1(RHO + BACK)} / w.z - 1.1) * .0034;
  float wide = max(soft - .0006, px * .5);
  float turn = wide > px ? fract(52.9829189 * fract(dot(f, vec2(.06711056, .00583715)))) * 6.2831853 : .4;
  vec4 c = vec4(0.);
  for (int i = 0; i < 8; i++) {
    float a = turn + float(i) * 2.39996;
    vec2 o = vec2(cos(a), sin(a)) * sqrt((float(i) + .5) / 8.) * wide;
    c += ink(wall(s + o, ${f1(RHO)}).xy);
  }
  c *= .125;
  for (int k = 1; k <= 4; k++) {
    if (c.a > .99) break;
    vec3 b = wall(s, ${f1(RHO)} + float(k) * .019);
    if (!onBoard(b.xy) || !shown(b.x, float(k) * .05)) continue;
    float n = sheet(b.xy).r * (1. - float(k) * .17);
    c += vec4(BLUE * n, n) * (1. - c.a);
  }
  // far behind, columns of data come and go
  vec3 r = wall(s, 1.06);
  float at = abs(r.x);
  if (c.a < .99 && at > .66 && at < .95) {
    vec2 g = floor(vec2(r.x / .0075, r.y / .0062));
    float run = hash(vec2(g.x, floor(g.y / 9. + t * 3. * (hash(vec2(g.x, 4.)) - .5))));
    vec2 q = fract(vec2(r.x / .0075, r.y / .0062));
    if (run > .6 && hash(g) > .2 && q.x < .62 && q.y < .5 && hash(vec2(floor(g.x / 5.), 2.)) > .3)
      c += vec4(BLUE, 1.) * .3 * (1. - c.a);
  }
  gl_FragColor = c;
}`

const glide = (a: number, b: number, x: number) =>
  a + (b - a) * (1 - (1 - x) ** 3)

export function Load({ seed, node }: { seed: number; node: Channel }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const canvas = ref.current!
    const w = (canvas.width = Math.round(canvas.clientWidth * devicePixelRatio))
    const h = (canvas.height = Math.round(
      canvas.clientHeight * devicePixelRatio,
    ))
    const face = surface(canvas, FRAG)
    if (!face) return
    const { gl, at } = face
    const unit = Math.min(h, w / 1.62)
    const cells = board(seed)
    const flat = sheet(
      cells,
      seed,
      node,
      Math.min(1600, unit),
      getComputedStyle(canvas),
    )
    face.texture(0, gl.LINEAR)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGB,
      gl.RGB,
      gl.UNSIGNED_BYTE,
      flat.canvas,
    )
    const times = new Uint8Array(64 * 4)
    for (const c of cells)
      for (let j = 0; j < c.s; j++)
        for (let i = 0; i < c.s; i++)
          times.set(
            [Math.round(c.d / 8), c.fill ? 255 : 0, 0, 255],
            ((c.y + j) * 8 + c.x + i) * 4,
          )
    face.texture(1, gl.NEAREST)
    gl.texImage2D(
      gl.TEXTURE_2D,
      0,
      gl.RGBA,
      8,
      8,
      0,
      gl.RGBA,
      gl.UNSIGNED_BYTE,
      times,
    )
    const u = {
      t: at('t'),
      out: at('out_'),
      eye: at('eye'),
      look: at('look'),
      lens: at('lens'),
    }
    gl.uniform1i(at('art'), 0)
    gl.uniform1i(at('slots'), 1)
    gl.uniform2f(at('size'), w, h)
    gl.uniform1f(at('unit'), unit)
    gl.uniform4fv(at('lines'), flat.log)
    gl.uniform3fv(at('ACID'), glow('accent'))

    // an empty animation is the clock, so it can be paused and sought like CSS
    const clock = canvas.animate(null, { duration: SPAN, fill: 'both' })
    let seen = -1
    let frame = 0
    const run = () => {
      frame = requestAnimationFrame(run)
      const ms = Number(clock.currentTime)
      if (ms === seen) return
      seen = ms
      // the viewer's head turns in from the left; then they step back while the
      // wall breaks up, and its sides close in
      const come = Math.min(1, ms / 1500)
      const go = Math.max(0, (ms - LEAVE) / (SPAN - LEAVE))
      gl.uniform1f(u.t, ms / 1000)
      gl.uniform1f(u.out, go)
      gl.uniform3f(
        u.eye,
        glide(-0.12, 0.012, come) + 0.01 * Math.sin(ms / 500),
        glide(0.12, 0.0, come),
        BACK - 0.02 * (ms / SPAN) + 0.28 * go * go,
      )
      gl.uniform2f(u.look, glide(-0.46, 0, come), glide(-0.07, 0, come))
      gl.uniform1f(u.lens, 1.17 - 0.36 * go * go)
      face.paint()
    }
    run()
    return () => {
      cancelAnimationFrame(frame)
      clock.cancel()
      // hand the context back at once; only a handful may exist
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    }
  }, [seed, node])
  return <canvas ref={ref} className="load-wall" aria-hidden="true" />
}
