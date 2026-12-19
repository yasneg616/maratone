import { f1, surface } from './gl'
import type { Cut } from './align'

/* The song's music video, as a print for the arch of the 沉浸模式: a hidden,
   silent <video> that follows the song, and a shader that turns its frames
   violet and bends them onto the wall (arc.tsx). */

/** The arch: where it starts and ends in the middle, how much taller it gets
    towards the sides, and the half angle it bends through. */
export const ARCH = { top: 0.16, foot: 0.9, rise: 0.25, drop: 0.13, half: 1 }

/** flat bands from deep indigo to violet, the print of the ring's cover */
const BANDS = ['#07051a', '#1a0d5e', '#3a1cae', '#5b2cdc', '#7b37ea', '#9d62ff']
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
float luma(vec2 p) { return dot(texture2D(film, p).rgb, vec3(.299, .587, .114)); }
float bayer(vec2 p) {
  p = floor(mod(p, 4.));
  vec2 a = mod(p, 2.);
  vec2 b = floor(p * .5);
  float lo = a.x * 2. + a.y * 3. - a.x * a.y * 4.;
  float hi = b.x * 2. + b.y * 3. - b.x * b.y * 4.;
  return (lo * 4. + hi + .5) / 16.;
}
void main() {
  vec2 f = vec2(gl_FragCoord.x, size.y - gl_FragCoord.y);
  vec2 q = f / size;
  gl_FragColor = vec4(${vec(VOID)}, 1.);
  if (flat_ < .5) {
    float u = q.x * 2. - 1.;
    float head = ${f1(ARCH.top)} - ${f1(ARCH.rise)} * u * u;
    float foot = ${f1(ARCH.foot)} + ${f1(ARCH.drop)} * u * u;
    q.y = (q.y - head) / (foot - head);
    if (q.y < 0. || q.y > 1.) return;
    q.x = (asin(u * ${f1(Math.sin(ARCH.half))}) / ${f1(ARCH.half)} + 1.) * .5;
  }
  // the whole picture in the middle of the wall; what is left at the sides
  // carries it on, mirrored and darker, behind a thin gap
  float x = (q.x - .5) / fit.x + .5;
  float n = floor(x);
  float side = x - n;
  float odd = step(.5, mod(n, 2.));
  if (n != 0. && min(side, 1. - side) * fit.x * size.x < 1.5) return;
  vec2 uv = crop.xy + (crop.zw - crop.xy) * vec2(mix(side, 1. - side, odd), (q.y - .5) * fit.y + .5);
  // a wall pixel covers several of the film
  float l = 0.;
  for (int i = 0; i < 4; i++) {
    vec2 o = vec2(mod(float(i), 2.), floor(float(i) * .5)) - .5;
    l += luma(uv + o * texel * .5) * .25;
  }
  float around = 0.;
  for (int i = 0; i < 8; i++) {
    float a = float(i) * .7854;
    around += luma(uv + vec2(cos(a), sin(a)) * texel * 7.) * .125;
  }
  float k = pow(clamp((l - tone.x) / tone.y, 0., 1.), tone.z);
  if (n != 0.) k *= .55;
  float grain = bayer(f);
  float i = floor(k * ${f1(BANDS.length)} + (grain - .5) * .8);
  vec3 c = ${BANDS.map((h, i) => (i < BANDS.length - 1 ? `i < ${f1(i + 0.5)} ? ${vec(rgb(h))} : ` : vec(rgb(h)))).join('')};
  // cyan only where something is brighter than all that is round it
  if (n == 0. && k > .5 && (l - around) / tone.y > .13 + grain * .12) c = ${vec(rgb('#27c3dd'))};
  gl_FragColor = vec4(c, 1.);
}`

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
  }
  sheet?.texture(0, sheet.gl.LINEAR)
  const probe = document.createElement('canvas')
  probe.width = 64
  probe.height = 36
  const eye = probe.getContext('2d', { willReadFrequently: true })!

  let video: HTMLVideoElement | undefined
  /** undefined: not known yet; the picture waits for it until `patience` */
  let cuts: Cut[] | undefined
  let patience = 0
  let fresh = false
  let seen = false
  let looked = 0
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

  /** Looks at a thumbnail: how dark and light it is, and whether it has bars. */
  function look(now: number) {
    if (!video || now - looked < 240) return
    const dt = Math.min(1, (now - looked) / 1000)
    looked = now
    const { width: w, height: h } = probe
    eye.drawImage(video, 0, 0, w, h)
    const { data } = eye.getImageData(0, 0, w, h)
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
    // the print uses all of its bands whatever the light, but a black screen
    // stays black
    const low = part(0.06)
    const high = Math.max(part(0.97), low + 0.28)
    const mid = Math.min(0.9, Math.max(0.12, (part(0.55) - low) / (high - low)))
    const goal = [
      low,
      high - low,
      Math.min(1.7, Math.max(0.75, Math.log(0.4) / Math.log(mid))),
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
    load([url, spare]: (string | undefined)[], known?: Cut[] | null) {
      this.unload()
      if (!sheet || !url) return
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
      patience = performance.now() + 7000
      wait(el)
    },
    unload() {
      const el = video
      video = undefined
      cuts = undefined
      fresh = seen = jumped = inside = false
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
    size(w: number, h: number) {
      canvas.width = w
      canvas.height = h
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
      const [bx, by] = bars.map((b) => (b > 0 ? b + 0.004 : 0))
      const w = video.videoWidth * (1 - 2 * bx)
      const h = video.videoHeight * (1 - 2 * by)
      // the middle of the arch is wider and lower than the flat wall; the
      // sides are narrower and taller, so the picture starts a little wide
      const high = ARCH.foot - ARCH.top
      const broad = ARCH.half / Math.sin(ARCH.half)
      const full = (canvas.width * broad) / (canvas.height * high)
      const ratio = (w / h) * 1.14
      let tall = 0.84
      let wide = ratio / (full * tall)
      // nearly all the way across: fill it
      if (wide > 0.9) {
        tall = Math.min(1, ratio / full)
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
      sheet.paint()
    },
    stop() {
      this.unload()
      sheet?.gl.getExtension('WEBGL_lose_context')?.loseContext()
    },
  }
}
