import { f1, surface } from './gl'
import type { Cut } from './align'

/* The song's music video on the arch of the 沉浸模式: a hidden, silent <video>
   that follows the song, and a shader that tints its frames violet and bends
   them onto the wall (arc.tsx). As in the game only the colour changes: the
   picture keeps all of its detail, one screen pixel to one. */

/** The half angle the arch bends through. */
export const HALF = 1
/** The arch on a screen of this shape, in parts of its height: where it starts
    and ends in the middle, and how much taller it gets towards the sides. That
    follows the width: an upright screen has the same curve as a wide one, only
    less of it, and a wall that fills more of the height. */
export function arch(width: number, height: number) {
  const shape = width / height
  const bend = Math.min(1, shape / 1.5)
  const upright = Math.min(1, Math.max(0, (1.1 - shape) / 0.4))
  return {
    top: 0.16 - 0.06 * upright,
    foot: 0.9 + 0.01 * upright,
    rise: 0.25 * bend,
    drop: 0.13 * bend,
    bend,
  }
}

/** The tint, from black to white: the violets of the ring's cover without its
    steps, and cyan in what is nearly white only. */
const TINT: [number, string][] = [
  [0, '#050409'],
  [0.16, '#170b52'],
  [0.4, '#4420b8'],
  [0.64, '#7b37ea'],
  [0.86, '#ab7cff'],
  [1, '#a5f1f5'],
]
/** The wall never has more pixels than this, however large the screen is. */
const MOST = 2560 * 1440
const VOID = [5, 4, 9]
const vec = (c: number[]) => `vec3(${c.map((n) => f1(n / 255)).join(', ')})`
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))

const FRAG = `precision highp float;
uniform sampler2D film;
uniform vec2 size;
uniform float flat_;
uniform vec4 crop;
uniform vec2 fit;
uniform vec3 tone;
uniform vec2 texel;
uniform float gap;
uniform vec4 arch;
float luma(vec2 p) { return dot(texture2D(film, p).rgb, vec3(.299, .587, .114)); }
void main() {
  vec2 f = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 q = f / size;
  float edge = 1.;
  gl_FragColor = vec4(${vec(VOID)}, 1.);
  if (flat_ < .5) {
    float u = q.x * 2. - 1.;
    float head = arch.x - arch.z * u * u;
    float foot = arch.y + arch.w * u * u;
    // the rim runs smoothly from one pixel row to the next
    edge = clamp(min(q.y - head, foot - q.y) * size.y + .5, 0., 1.);
    if (edge <= 0.) return;
    q.y = clamp((q.y - head) / (foot - head), 0., 1.);
    q.x = (asin(u * ${f1(Math.sin(HALF))}) / ${f1(HALF)} + 1.) * .5;
  }
  // the whole picture in the middle of the wall; what is left at the sides, or
  // above and below on an upright screen, carries it on, mirrored and darker,
  // behind a thin gap
  vec2 p = vec2((q.x - .5) / fit.x + .5, (q.y - .5) * fit.y + .5);
  // a picture that fills the height has no edge there to round over
  if (fit.y <= 1.) p.y = clamp(p.y, 0., .99999);
  vec2 n = floor(p);
  vec2 side = p - n;
  vec2 near = min(side, 1. - side) * vec2(fit.x * size.x, (arch.y - arch.x) * size.y / fit.y);
  if ((n.x != 0. && near.x < gap) || (n.y != 0. && near.y < gap)) return;
  vec2 uv = crop.xy + (crop.zw - crop.xy) * mix(side, 1. - side, step(.5, mod(n, 2.)));
  // in a small window a pixel covers several of the film
  float l = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(mod(float(i), 2.), floor(float(i) * .5)) - .5;
    l += luma(uv + o * texel * .5) * .25;
  }
  float k = pow(clamp((l - tone.x) / tone.y, 0., 1.), tone.z);
  if (n.x != 0. || n.y != 0.) k *= .5;
  vec3 c = ${vec(rgb(TINT[0][1]))};
${TINT.slice(1)
  .map(
    ([to, hex], i) =>
      `  c = mix(c, ${vec(rgb(hex))}, clamp((k - ${f1(TINT[i][0])}) / ${f1(to - TINT[i][0])}, 0., 1.));`,
  )
  .join('\n')}
  gl_FragColor = vec4(mix(${vec(VOID)}, c, edge), 1.);
}`

/** How large the thumbnail is that a frame is judged by. */
const EYE = { w: 64, h: 36 }
/** One look into the middle of each cell, as a canvas does it: the tint was tuned to
    that, and a mean of the cell would find less light in the same picture. */
const SMALL = `precision highp float;
uniform sampler2D film;
void main() {
  gl_FragColor = texture2D(film, gl_FragCoord.xy / vec2(${f1(EYE.w)}, ${f1(EYE.h)}));
}`
/** Makes thumbnails of a film without waiting for them. A canvas would fetch the whole
    frame back from the graphics card, and the page would stand still meanwhile, 20 to
    35 ms on a fast computer: here the card makes it small, and it is taken when it lies
    ready. Null where that cannot be had. */
function createEye() {
  const canvas = document.createElement('canvas')
  canvas.width = EYE.w
  canvas.height = EYE.h
  const sheet = surface(canvas, SMALL, 'webgl2')
  if (!sheet) return null
  const gl = sheet.gl as WebGL2RenderingContext
  sheet.texture(0, gl.LINEAR)
  const data = new Uint8Array(EYE.w * EYE.h * 4)
  gl.bindBuffer(gl.PIXEL_PACK_BUFFER, gl.createBuffer())
  gl.bufferData(gl.PIXEL_PACK_BUFFER, data.length, gl.STREAM_READ)
  let ready: WebGLSync | null = null
  return {
    get busy() {
      return !!ready
    },
    ask(video: HTMLVideoElement) {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video)
      sheet.paint()
      gl.readPixels(0, 0, EYE.w, EYE.h, gl.RGBA, gl.UNSIGNED_BYTE, 0)
      ready = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
      gl.flush()
    },
    /** The one that was asked for, from its first line to its last. */
    take() {
      if (!ready || gl.clientWaitSync(ready, 0, 0) === gl.TIMEOUT_EXPIRED)
        return
      this.forget()
      gl.getBufferSubData(gl.PIXEL_PACK_BUFFER, 0, data)
      return data
    },
    forget() {
      gl.deleteSync(ready)
      ready = null
    },
    stop() {
      gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}

export type Film = ReturnType<typeof createFilm>

export function createFilm() {
  const canvas = document.createElement('canvas')
  const sheet = surface(canvas, FRAG)
  const u = sheet && {
    size: sheet.at('size'),
    flat: sheet.at('flat_'),
    crop: sheet.at('crop'),
    fit: sheet.at('fit'),
    tone: sheet.at('tone'),
    texel: sheet.at('texel'),
    gap: sheet.at('gap'),
    arch: sheet.at('arch'),
  }
  sheet?.texture(0, sheet.gl.LINEAR)
  const probe = document.createElement('canvas')
  probe.width = EYE.w
  probe.height = EYE.h
  const slow = probe.getContext('2d', { willReadFrequently: true })!
  /** made for the first film: most songs have none */
  let eye: ReturnType<typeof createEye> | undefined

  let video: HTMLVideoElement | undefined
  /** undefined: not known yet; the picture waits for it until `patience` */
  let cuts: Cut[] | undefined
  let patience = 0
  let fresh = false
  let seen = false
  let looked = 0
  let judged = 0
  let checked = 0
  /** how long a jump takes to arrive, learnt from the last ones */
  let lag = 0.15
  let jumped = false
  let inside = false
  /** black bars round the film, as parts of its size; −1 until it was light */
  let bars = [-1, -1]
  let tone = [0, 1, 1]

  const lead = (at: number) =>
    cuts?.filter((c) => c.from <= at).at(-1)?.lead ?? 0

  /** Looks at the film now and then. Only the first time it waits for what it sees:
      the wall must not start in the wrong light. */
  function look(now: number) {
    if (!video) return
    const data = eye?.take()
    if (data) judge(data, now)
    if (now - looked < 240 || eye?.busy) return
    if (eye && seen) {
      looked = now
      return eye.ask(video)
    }
    slow.drawImage(video, 0, 0, EYE.w, EYE.h)
    judge(slow.getImageData(0, 0, EYE.w, EYE.h).data, now)
    looked = now
  }
  /** How dark and light a thumbnail is, and whether it has bars. */
  function judge(data: ArrayLike<number>, now: number) {
    const dt = Math.min(1, (now - judged) / 1000)
    judged = now
    const { w, h } = EYE
    const grey = new Float32Array(w * h)
    for (let i = 0; i < grey.length; i++)
      grey[i] =
        (data[i * 4] * 0.299 +
          data[i * 4 + 1] * 0.587 +
          data[i * 4 + 2] * 0.114) /
        255
    const sorted = grey.slice().sort()
    const part = (p: number) => sorted[Math.floor(p * (sorted.length - 1))]
    if (part(0.9) > 0.2) {
      // a bar is dark from end to end, on both sides alike
      const dark = (x: number, y: number) => grey[y * w + x] < 0.055
      const count = (
        n: number,
        across: number,
        at: (i: number, j: number) => boolean,
      ) => {
        let k = 0
        while (k < n * 0.3) {
          for (let j = 0; j < across; j++)
            if (!at(k, j) || !at(n - 1 - k, j)) return k / n
          k++
        }
        return 0
      }
      const found = [
        count(w, h, (i, j) => dark(i, j)),
        count(h, w, (i, j) => dark(j, i)),
      ]
      bars = bars.map((b, i) => (b < 0 ? found[i] : Math.min(b, found[i])))
    }
    // dim shots are lifted a little, so that the violet has light to work
    // with; more would dig up the noise of the recording
    const low = Math.min(0.12, part(0.03))
    const high = Math.max(part(0.99) + 0.04, low + 0.5)
    const mid = Math.min(0.9, Math.max(0.12, (part(0.55) - low) / (high - low)))
    const goal = [
      low,
      high - low,
      Math.min(1.25, Math.max(0.72, Math.log(0.4) / Math.log(mid))),
    ]
    const step = seen ? 1 - Math.exp(-dt * 3) : 1
    tone = tone.map((x, i) => x + (goal[i] - x) * step)
  }
  function wait(el: HTMLVideoElement) {
    el.requestVideoFrameCallback(() => {
      if (el !== video) return
      fresh = true
      wait(el)
    })
  }

  return {
    canvas,
    /** Brings a film in, from the second address when the first one fails.
        Without cuts it stays hidden until they come. */
    load(
      [url, spare]: (string | undefined)[],
      known?: Cut[] | null,
      hold = 7000,
    ) {
      this.unload()
      if (!sheet || !url) return
      eye ??= createEye()
      const el = document.createElement('video')
      el.crossOrigin = 'anonymous'
      el.muted = true
      el.playsInline = true
      el.preload = 'auto'
      el.src = url
      if (spare)
        el.addEventListener('error', () => (el.src = spare), { once: true })
      video = el
      cuts = known === undefined ? undefined : (known ?? [])
      patience = performance.now() + hold
      wait(el)
    },
    unload() {
      const el = video
      video = undefined
      cuts = undefined
      eye?.forget()
      fresh = seen = jumped = inside = false
      looked = 0
      lag = 0.15
      bars = [-1, -1]
      tone = [0, 1, 1]
      if (!el) return
      el.pause()
      el.removeAttribute('src')
      el.load()
    },
    /** Puts new cuts in. True when the film has to jump for them. */
    tune(next: Cut[] | null, at: number) {
      const was = lead(at)
      cuts = next ?? []
      return Math.abs(lead(at) - was) > 0.3
    },
    /** The wall in screen pixels. */
    size(w: number, h: number) {
      const k = Math.min(1, Math.sqrt(MOST / (w * h)))
      canvas.width = Math.round(w * k)
      canvas.height = Math.round(h * k)
      fresh = seen
    },
    /** Keeps the film at the song's place. `held`: the user drags the position. */
    follow(now: number, at: number, playing: boolean, held: boolean) {
      if (!video || now - checked < (held ? 60 : 120)) return
      checked = now
      if (!video.duration || video.error) return (inside = false)
      const goal = at + lead(at)
      inside = goal >= 0 && goal < video.duration - 0.15
      if (!inside) {
        video.pause()
        return
      }
      const run = playing && !held
      if (run && video.paused) video.play().catch(() => {})
      if (!run && !video.paused) video.pause()
      if (video.seeking) return
      const off = video.currentTime - goal
      if (jumped && run) lag = Math.min(1.2, Math.max(0, lag - off * 0.7))
      jumped = false
      if (Math.abs(off) > (run ? 0.35 : 0.06)) {
        video.currentTime = goal + (run ? lag : 0)
        video.playbackRate = 1
        jumped = true
      } else if (run)
        video.playbackRate =
          Math.abs(off) < 0.03 ? 1 : 1 - Math.max(-0.25, Math.min(0.25, off))
    },
    /** Whether the wall should show it now. */
    get on() {
      if (!video || !inside || video.error) return false
      // the graphics card gave up: the cover's wall does without it
      if (sheet?.gl.isContextLost()) return false
      if (cuts === undefined && performance.now() < patience) return false
      return seen || (fresh && !video.seeking)
    },
    /** A frame that has not been painted yet. */
    get fresh() {
      return fresh
    },
    get state(): 'none' | 'wait' | 'sync' | 'free' {
      if (!video || video.error) return 'none'
      if (!this.on) return 'wait'
      return cuts?.length ? 'sync' : 'free'
    },
    /** Prints the current frame, bent onto the arch or flat. */
    paint(now: number, bent = true) {
      if (!sheet || !u || !video || video.readyState < 2) return
      const { gl } = sheet
      look(now)
      if (fresh) {
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, video)
        fresh = false
      }
      seen = true
      const [bx, by] = // some recordings have a line of light along their rim
        bars.map((b) => (b > 0 ? b + 0.004 : 0.003))
      const w = video.videoWidth * (1 - 2 * bx)
      const h = video.videoHeight * (1 - 2 * by)
      // the middle of the arch is wider and lower than the flat wall; the
      // sides are narrower and taller, so the picture starts a little wide
      const wall = arch(canvas.width, canvas.height)
      const high = wall.foot - wall.top
      const broad = HALF / Math.sin(HALF)
      const full = (canvas.width * broad) / (canvas.height * high)
      const ratio = (w / h) * (1 + 0.14 * wall.bend)
      let tall = 0.84
      let wide = ratio / (full * tall)
      // nearly all the way across: fill it
      if (wide > 0.9) {
        tall = ratio / full
        // a sliver above and below is not worth it: it gives way at the sides
        if (tall > 1 && tall < 1.12) tall = 1
        wide = ratio / (full * tall)
      }
      gl.uniform2f(u.size, canvas.width, canvas.height)
      gl.uniform1f(u.flat, bent ? 0 : 1)
      gl.uniform4f(u.crop, bx, by, 1 - bx, 1 - by)
      gl.uniform2f(u.fit, wide, tall)
      gl.uniform3f(u.tone, tone[0], tone[1], tone[2])
      gl.uniform2f(
        u.texel,
        (1 - 2 * bx) / (wide * broad * canvas.width),
        ((1 - 2 * by) * tall) / (high * canvas.height),
      )
      gl.uniform1f(u.gap, Math.max(2, canvas.width / 900))
      gl.uniform4f(u.arch, wall.top, wall.foot, wall.rise, wall.drop)
      sheet.paint()
    },
    stop() {
      this.unload()
      eye?.stop()
      sheet?.gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
