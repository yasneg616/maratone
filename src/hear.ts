import { FINE, hits, judge, locate, swells, type Cut } from './align'
import { Drum, Band, Listener, type Beat, type Source } from './pulse'

/* The web players play in a process of their own, and their songs cannot be
   read: they can only be listened to. Windows hands their sound over in pieces
   (native/MusicView.cs), and from it come the drum hits for the ring and the
   place of a music video. Each piece is measured and dropped. */

const RATE = 24000
const SIZE = 512
/** samples in a hundredth of a second */
const HOP = RATE / FINE
/** how much of the past is kept, as one number for each hundredth */
const PAST = 60 * FINE
/** how long a sound is on its way from the player to here, in ms (measured) */
const LATE = 85

type Ask = (on: boolean) => void

/** A low-pass for a third of the rate, where the videos' sound is judged too. */
const TAPS = 33
const LOW = Float32Array.from({ length: TAPS }, (_, i) => {
  const x = i - (TAPS - 1) / 2
  const wave = x ? Math.sin(Math.PI * 0.3 * x) / (Math.PI * x) : 0.3
  return wave * (0.54 + 0.46 * Math.cos((2 * Math.PI * x) / (TAPS - 1)))
})

const WINDOW = Float32Array.from({ length: SIZE }, (_, i) => {
  const a = (2 * Math.PI * i) / SIZE
  return 0.42 - 0.5 * Math.cos(a) + 0.08 * Math.cos(2 * a)
})
/** Decibels per bin of the newest SIZE samples, as an AnalyserNode gives them. */
function spectrum(pcm: Float32Array, out: Float32Array) {
  const re = new Float32Array(SIZE)
  const im = new Float32Array(SIZE)
  for (let i = 0, j = 0; i < SIZE; i++) {
    re[j] = pcm[i] * WINDOW[i]
    let bit = SIZE >> 1
    for (; j & bit; bit >>= 1) j ^= bit
    j |= bit
  }
  for (let size = 2; size <= SIZE; size *= 2) {
    const half = size / 2
    for (let k = 0; k < half; k++) {
      const a = (-2 * Math.PI * k) / size
      const c = Math.cos(a)
      const s = Math.sin(a)
      for (let i = k; i < SIZE; i += size) {
        const x = re[i + half] * c - im[i + half] * s
        const y = re[i + half] * s + im[i + half] * c
        re[i + half] = re[i] - x
        im[i + half] = im[i] - y
        re[i] += x
        im[i] += y
      }
    }
  }
  for (let i = 0; i < out.length; i++)
    out[i] = 20 * Math.log10(Math.hypot(re[i], im[i]) / SIZE + 1e-9)
}

/** The ears: one pair, shared by the ring and the video, on while one of them
    wants to hear. */
export function ears(ask: Ask) {
  let users = 0
  let asked = 0
  let off: (() => void)[] = []
  /** the last samples: for the spectrum, and for the low-pass */
  let tail = new Float32Array(SIZE)
  let next = 0
  let before = 0
  let levels = new Float32Array(SIZE / 2)
  let listener = new Listener(RATE, SIZE)
  let band = new Band(9)
  let drum = new Drum(170, 0.3, 1800)
  let hit: Beat = { low: 0, high: 0 }
  let heard = -1e9
  /** how hard the sound moves in each hundredth, by its number modulo PAST */
  const loud = new Float32Array(PAST)
  /** the newest full hundredth, and what the clock said when it was heard */
  let last = -1
  let shift = -Infinity

  function sound(at: number, pcm: Float32Array) {
    const now = performance.now()
    heard = now
    // silence is left out of the stream: it stands as nothing
    if (at !== next) {
      if (at < next || at - next > PAST * HOP) {
        loud.fill(0)
        shift = -Infinity
      } else
        for (let h = last + 1; h <= Math.floor(at / HOP); h++)
          loud[h % PAST] = 0
      tail.fill(0)
      before = 0
    }
    const joined = new Float32Array(tail.length + pcm.length)
    joined.set(tail)
    joined.set(pcm, tail.length)
    for (let i = 0; i < pcm.length; i++) {
      const n = at + i
      if (n % 3) continue
      let x = 0
      const end = tail.length + i
      for (let k = 0; k < TAPS; k++) x += joined[end - k] * LOW[k]
      const h = Math.floor(n / HOP)
      if (n % HOP < 3) loud[h % PAST] = 0
      loud[h % PAST] += (x - before) ** 2
      before = x
    }
    next = at + pcm.length
    tail = joined.slice(-SIZE)
    last = Math.floor(next / HOP) - 1
    // The sound comes at an even pace, its messages do not: the quickest of
    // them tell the time. A little is given back, as clocks drift.
    shift = Math.max(shift - 0.02, (next / RATE) * 1000 + LATE - now)
    spectrum(tail, levels)
    const beat = listener.feed(levels, (next / RATE) * 1000)
    hit.low = Math.max(hit.low, beat.low)
    hit.high = Math.max(hit.high, beat.high)
  }
  /** An old Windows: only how loud it is, about 60 times a second. */
  function level(value: number) {
    const now = performance.now()
    const x = Math.max(-60, 20 * Math.log10(value || 1e-6))
    if (x > -60) heard = now
    hit.low = Math.max(hit.low, drum.push(band.rise(x, now), now))
  }
  function open() {
    if (users++) return
    asked = performance.now()
    next = 0
    last = -1
    shift = -Infinity
    loud.fill(0)
    listener = new Listener(RATE, SIZE)
    off = [window.media.onSound(sound), window.media.onLevel(level)]
    ask(true)
  }
  function close() {
    if (--users) return
    off.forEach((f) => f())
    ask(false)
  }
  /** The player may have been opened anew, and have forgotten. */
  function remind(now: number) {
    if (now - heard < 1500 || now - asked < 3000) return
    asked = now
    ask(true)
  }
  const beat: Source = {
    start: open,
    stop: close,
    read(now) {
      const now_ = hit
      hit = { low: 0, high: 0 }
      if (now - heard < 1500) return now_
      remind(now)
    },
  }
  return {
    beat,
    open,
    close,
    remind,
    /** The last `seconds` that were heard, no further back than `since` (a
        performance.now()), and when they began. */
    recent(seconds: number, since: number) {
      if (last < 0) return
      const first = Math.max(
        0,
        last - PAST + 2,
        last + 1 - Math.round(seconds * FINE),
        Math.ceil(((since + shift) / 1000) * FINE),
      )
      const out = new Float32Array(Math.max(0, last + 1 - first))
      for (let i = 0; i < out.length; i++) out[i] = loud[(first + i) % PAST]
      return { loud: out, from: (first / FINE) * 1000 - shift }
    },
  }
}
export type Ears = ReturnType<typeof ears>

/**
 * Where the song is, between the reports of a web player: they come twice in
 * three seconds, and what they say can be up to a second old. The least late of
 * the last ones is right.
 */
export function pace() {
  let reports: { at: number; lead: number }[] = []
  let lead = 0
  let still: number | undefined = 0
  /** since when the song has been running without a jump */
  let since = 0
  return {
    report(position: number, playing: boolean, now = performance.now()) {
      if (!playing) {
        still = position
        reports = []
        return
      }
      const one = { at: now, lead: position - now / 1000 }
      const off = one.lead - lead
      if (still !== undefined || off > 0.6 || off < -1.8) {
        still = undefined
        reports = [one]
        lead = one.lead
        since = now
        return
      }
      reports = [...reports.filter((r) => now - r.at < 9000), one]
      const goal = Math.max(...reports.map((r) => r.lead))
      lead += (goal - lead) * (goal > lead ? 0.5 : 0.1)
    },
    /** another song: nothing that was heard before counts */
    reset(now = performance.now()) {
      reports = []
      still = 0
      since = now
    },
    at: (now = performance.now()) => still ?? now / 1000 + lead,
    get playing() {
      return still === undefined
    },
    get since() {
      return since
    },
  }
}
export type Pace = ReturnType<typeof pace>

/**
 * Keeps a video with a song that can only be listened to. `film`: the hits of
 * the video's sound (align.ts). Every now and then the last seconds are looked
 * for in it; `tune` gets the cuts whenever they change.
 */
function follow(
  { recent, remind }: Ears,
  song: Pace,
  film: Float32Array,
  known: Cut[],
  tune: (cuts: Cut[]) => void,
) {
  let cuts = known.map((c) => ({ ...c }))
  let sure = performance.now()
  let busy = false
  const jury = judge()
  let asked = 0
  const breath = () => new Promise<void>((done) => setTimeout(done))
  async function look() {
    const now = performance.now()
    remind(now)
    if (!song.playing) {
      sure = now
      return
    }
    const part = recent(20, song.since + 250)
    const long = (part?.loud.length || 0) / FINE
    if (!part || long < 6 || !part.loud.some((x) => x > 0)) return
    const heard = swells(part.loud)
    /** what the song's clock said when this part began */
    const start = song.at(now) - (now - part.from) / 1000
    const lead = cuts.filter((c) => c.from <= song.at(now)).at(-1)?.lead
    if (lead !== undefined) {
      // still in step? the last 7 s tell, and by how much it is off
      const cut = Math.max(0, heard.length - 7 * FINE)
      const own = heard.subarray(cut)
      const from = start + cut / FINE
      const spot = await locate(own, film, from + lead)
      if (spot.like > 0.35) {
        sure = now
        const off = spot.at - from - lead
        if (Math.abs(off) > 0.03) {
          // what is off is the clock, so it is off everywhere
          cuts = cuts.map((c) => ({ ...c, lead: c.lead + off * 0.6 }))
          tune(cuts)
        }
        return
      }
      // a quiet bar proves nothing
      if (now - sure < 9000) return
    }
    if (long < 9) return
    const own = heard.subarray(Math.max(0, heard.length - 12 * FINE))
    const tail = lead === undefined ? heard : own
    const from = start + (heard.length - tail.length) / FINE
    if (from < asked) jury.clear()
    asked = from
    const spot = await locate(tail, film, undefined, breath)
    const found = jury.weigh(spot, from, tail.length / FINE)
    if (found === undefined) return
    jury.clear()
    sure = now
    if (lead !== undefined && Math.abs(found - lead) < 0.3) return
    cuts =
      lead === undefined
        ? [{ from: 0, lead: found }]
        : // the video left the song for a while, or came back to it
          [
            ...cuts.filter((c) => c.from < from - 1),
            { from: Math.max(0, from), lead: found },
            ...cuts.filter((c) => c.from > song.at() + 1),
          ]
    tune(cuts)
  }
  const timer = setInterval(() => {
    if (busy) return
    busy = true
    look()
      .catch(() => {})
      .finally(() => (busy = false))
  }, 1500)
  return () => clearInterval(timer)
}

/** what has been worked out of the last videos, for coming back to one */
const films = new Map<string, Float32Array>()
/** Listens, gets the video's own sound, and follows. Returns the way to stop. */
export function chase(
  ears: Ears,
  song: Pace,
  film: { key: string; sound: () => Promise<Uint8Array | null> },
  known: Cut[],
  tune: (cuts: Cut[]) => void,
) {
  let gone = false
  let stop = () => {}
  async function start() {
    let sound = films.get(film.key)
    if (!sound) {
      const file = await film.sound()
      if (!file || gone) return
      const rate = 8000
      const pcm = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
        file.slice().buffer as ArrayBuffer,
      )
      sound = hits(pcm.getChannelData(0), rate)
      films.set(film.key, sound)
      for (const old of films.keys())
        if (films.size > 6) films.delete(old)
        else break
    }
    if (!gone) stop = follow(ears, song, sound, known, tune)
  }
  ears.open()
  start().catch(() => {})
  return () => {
    gone = true
    stop()
    ears.close()
  }
}
