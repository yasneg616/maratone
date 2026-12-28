/* What the ring (rings.tsx) and the page (beat.tsx) feel of the music: the drum hits, found while it
   plays. The sound is only overheard, so playing never depends on any of this;
   where nothing can be heard, the ring keeps its own time. */

import type { Groove } from './scratch'

export type Beat = {
  /** strength of a hit since the last look, 0 to 1: the bass drum */
  low: number
  /** the snare and whatever else cracks */
  high: number
}
export type Source = {
  start(): void
  stop(): void
  /** undefined while there is nothing to hear */
  read(now: number): Beat | undefined
}

let source: Source | undefined
/** who listens at the moment */
const ears = new Set<string>()

/** Says whose sound it is. Returns the way to take that back. */
export function overhear(next: Source) {
  rest()
  source = next
  return () => {
    if (source !== next) return
    rest()
    source = undefined
  }
}
/** how the last look went */
let felt = 'not asked'
/** Asked on every frame, by one of them at a time. */
export function feel(now: number, who = 'ring') {
  if (source && !ears.size) source.start()
  if (source) ears.add(who)
  const beat = source?.read(now)
  felt = beat ? 'heard' : 'not heard'
  return beat
}
/** For a report: whether the ring can hear the music, or only keeps its own time. */
export const hearing = () => 'music ' + felt
/** This one does not listen any more; the sound is let go when nobody does. */
export function rest(who?: string) {
  if (!ears.size) return
  if (who) ears.delete(who)
  else ears.clear()
  if (!ears.size) source?.stop()
}

/** How steeply a band gets louder, where only what is nearly as loud as it ever
    gets counts: quiet notes move nothing. */
export class Band {
  private top = -90
  private then = 0
  private past: number[] = []
  /** `range`: how far below the loudest still counts, in decibels */
  constructor(private range: number) {}
  rise(level: number, now: number) {
    this.top = Math.max(level, this.top - Math.min(100, now - this.then) / 1000)
    this.then = now
    const near = Math.max(0, 1 - (this.top - level) / this.range)
    const rise = this.past.length ? near - Math.min(...this.past) : 0
    this.past = [...this.past.slice(-3), near]
    return Math.max(0, rise)
  }
}

/** Picks the hits out of these rises. */
export class Drum {
  private mean = 0
  private dev = 0
  private top = 0
  private last = -1e9
  private hold = 0
  private since = 0
  private then = 0
  constructor(
    /** the shortest time between two hits, in ms */
    private gap: number,
    /** how strong a hit must be next to the strongest */
    private part: number,
    /** how long what is usual is remembered, in ms */
    private memory: number,
  ) {}
  push(rise: number, now: number) {
    const dt = Math.min(100, now - this.then)
    this.then = now
    let hit = 0
    if (this.hold) {
      // over the line: wait for the top of it, but not for long
      if (rise >= this.hold && now - this.since < 30) this.hold = rise
      else {
        this.top = Math.max(this.top, this.hold)
        hit = (this.hold / this.top) ** 2
        this.last = now
        this.hold = 0
      }
    } else if (
      now - this.last > this.gap &&
      rise > 0.12 &&
      rise > this.mean + this.dev * 3 &&
      rise > this.top * this.part
    ) {
      this.hold = rise
      this.since = now
    }
    const k = 1 - Math.exp(-dt / this.memory)
    this.mean += (rise - this.mean) * k
    this.dev += (Math.abs(rise - this.mean) - this.dev) * k
    this.top *= Math.exp(-dt / 9000)
    return hit
  }
}

const SIZE = 1024
/** after so much silence, in ms, there is nothing to be heard */
const DEAF = 4000
/** Finds the hits in a run of spectra. The numbers were tuned on real songs,
    against a beat tracker that had the whole song to look at. */
export class Listener {
  private low = new Drum(170, 0.5, 1000)
  private high = new Drum(200, 0.3, 1800)
  // the skin of a bass drum, its body and its click; a snare, from low to high
  private bass = this.bands(9, [47, 188], [375, 940], [1880, 7030])
  private snare = this.bands(20, [470, 1170], [1170, 2810], [2810, 7030])
  /** `size`: how many samples a spectrum is made of, about 21 ms */
  constructor(
    private rate: number,
    private size = SIZE,
  ) {}
  private bands(range: number, ...spans: [number, number][]) {
    return spans.map(([from, to]) => ({ from, to, band: new Band(range) }))
  }
  /** `levels`: decibels per bin, a look every 12 to 17 ms. */
  feed(levels: Float32Array, now: number): Beat {
    const [a, b, c] = this.bass.map((x) => this.rise(levels, x, now))
    const [d, e, f] = this.snare.map((x) => this.rise(levels, x, now))
    return {
      low: this.low.push(a + (b + c) * 0.4, now),
      high: this.high.push(d + e + f, now),
    }
  }
  private rise(
    levels: Float32Array,
    { from, to, band }: { from: number; to: number; band: Band },
    now: number,
  ) {
    const bin = (hz: number) => Math.round((hz * this.size) / this.rate)
    let power = 1e-12
    for (let i = bin(from); i < bin(to); i++) power += 10 ** (levels[i] / 10)
    return band.rise(10 * Math.log10(power), now)
  }
}

/** Overhears an <audio>: a copy of its sound, taken before the volume. `last`
    is the most recent of it, for the scratching (scratch.ts). */
export function ear(
  audio: HTMLAudioElement,
): Source & { last(): Groove | undefined } {
  const player = audio as HTMLAudioElement & { captureStream(): MediaStream }
  let context: AudioContext | undefined
  let analyser: AnalyserNode
  let memory: AnalyserNode
  let listener: Listener
  let track: MediaStreamTrack | undefined
  let node: AudioNode | undefined
  let tried = -1e9
  let looked = 0
  /** when there was last something other than silence */
  let loud = 0
  /** when the listening was last asked to go on */
  let woken = -1e9
  /** the song that `memory` holds */
  let whose = ''
  const levels = new Float32Array(SIZE / 2)
  function leave() {
    node?.disconnect()
    // a copy that nobody stops goes on being made
    track?.stop()
    node = track = undefined
  }
  // Every song brings a new track. The old one does not always end: put straight in
  // the place of another, as files of one's own are, a song leaves a track behind that
  // calls itself live and stays silent.
  audio.addEventListener('emptied', () => {
    leave()
    tried = -1e9
  })
  function attach(now: number) {
    if (now - tried < 300) return
    tried = now
    leave()
    try {
      const heard = player.captureStream().getAudioTracks()[0]
      if (!heard) return
      node = context!.createMediaStreamSource(new MediaStream([heard]))
      node.connect(analyser)
      node.connect(memory)
      listener = new Listener(context!.sampleRate)
      track = heard
      whose = audio.currentSrc
      loud = now
    } catch {
      /* Not for us to hear: the ring keeps its own time. */
    }
  }
  return {
    start() {
      if (!context) {
        // it makes no sound of its own, so it needs no loudspeaker either
        context = new AudioContext({
          sinkId: { type: 'none' },
        } as AudioContextOptions)
        analyser = context.createAnalyser()
        analyser.fftSize = SIZE
        analyser.smoothingTimeConstant = 0
        memory = context.createAnalyser()
        memory.fftSize = 32768
      }
      context.resume().catch(() => {})
    },
    stop() {
      leave()
      tried = -1e9
      context?.suspend().catch(() => {})
    },
    read(now) {
      // The listening can stop while the song goes on: after the computer has slept,
      // or when its sound went to other loudspeakers. Whoever waits for a hit then
      // waits for ever (issue 24).
      if (context!.state !== 'running') {
        if (now - woken > 1000) {
          woken = now
          context!.resume().catch(() => {})
        }
        loud = now
        return
      }
      if (!track || track.readyState === 'ended') attach(now)
      if (!track) return
      const deaf = now - loud > DEAF
      if (now - looked < 12) return deaf ? undefined : { low: 0, high: 0 }
      looked = now
      analyser.getFloatFrequencyData(levels)
      if (levels.some((level) => level > -120)) loud = now
      // Nothing at all for so long is no music: another try, and until then nobody
      // is told that there is something to hear.
      else if (deaf) {
        if (now - tried > DEAF) {
          attach(now)
          loud = now - DEAF - 1
        }
        return
      }
      return listener.feed(levels, now)
    },
    last() {
      if (!context || whose !== audio.currentSrc) return
      const pcm = new Float32Array(memory.fftSize)
      memory.getFloatTimeDomainData(pcm)
      // without the silence before and after it
      const from = pcm.findIndex((v) => Math.abs(v) > 0.004)
      let to = pcm.length
      while (to > 0 && Math.abs(pcm[to - 1]) <= 0.004) to--
      if (from < 0 || to - from < context.sampleRate / 4) return
      return { pcm: pcm.slice(from, to), rate: context.sampleRate }
    },
  }
}
