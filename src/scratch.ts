/* The record under the hand (dial.tsx): while the ring is held the song stands
   still, and what is heard is the last moment of it, drawn to and fro as fast as
   the hand turns. Let go, and the song comes up to speed again. */

import { heardFrom } from './sound'

/** The last sound that was heard, for as long as it was one piece. */
export type Groove = { pcm: Float32Array<ArrayBuffer>; rate: number }
export type Platter = {
  hold(): void
  /** `by`: a part of a turn, clockwise above 0, made in `ms` */
  turn(by: number, ms: number): void
  drop(): void
}

/** one turn of a record, in seconds */
const TURN = 1.8
const FASTEST = 6

/** Where the song cannot be overheard: a breath of noise over a falling tone,
    which is what a needle makes of nearly anything. */
function blank(): Groove {
  const rate = 24000
  const pcm = new Float32Array(rate * 0.7)
  let turn = 0
  let soft = 0
  for (let i = 0; i < pcm.length; i++) {
    const t = i / pcm.length
    turn += (430 - 210 * t) / rate
    soft += (Math.random() * 2 - 1 - soft) * 0.5
    const tone = 2 * (turn % 1) - 1
    pcm[i] = (tone * 0.22 + soft * 0.5) * Math.sin(Math.PI * t) ** 0.5
  }
  return { pcm, rate }
}

export function platter(
  audio: HTMLAudioElement,
  heard: () => Groove | undefined,
): Platter {
  let context: AudioContext | undefined
  let gain: GainNode
  let needle: AudioBufferSourceNode | undefined
  let groove: Groove | undefined
  let whose = ''
  let buffer: AudioBuffer | undefined
  /** seconds into the buffer, which always runs forwards */
  let at = 0
  let way = 0
  let speed = 0
  let then = 0
  let rest = 0
  let sleep = 0
  let rise = 0

  /** There and back again: played on from any point it is the same sound the
      other way round, so one buffer does for both ways, and it has no seam. */
  function press({ pcm, rate }: Groove) {
    const n = pcm.length
    const both = new Float32Array(n * 2)
    both.set(pcm)
    for (let i = 0; i < n; i++) both[2 * n - 1 - i] = pcm[i]
    buffer = context!.createBuffer(1, both.length, rate)
    buffer.copyToChannel(both, 0)
  }
  function set(next: number) {
    const now = context!.currentTime
    speed = next
    needle?.playbackRate.setTargetAtTime(next, now, 0.012)
    // a slow needle is a quiet one
    const loud = Math.min(1, next / 0.4) * audio.volume
    gain.gain.setTargetAtTime(loud, now, 0.014)
  }
  function lift() {
    clearTimeout(rest)
    if (context) set(0)
  }
  function normal() {
    clearInterval(rise)
    audio.playbackRate = 1
    audio.preservesPitch = true
  }
  return {
    hold() {
      normal()
      clearTimeout(sleep)
      if (!context) {
        context = new AudioContext({ latencyHint: 'interactive' })
        gain = context.createGain()
        gain.gain.value = 0
        gain.connect(context.destination)
      }
      // from the same loudspeaker as the song
      const out = context as unknown as {
        sinkId?: string
        setSinkId?(id: string): Promise<void>
      }
      if (out.sinkId !== heardFrom())
        out.setSinkId?.(heardFrom()).catch(() => {})
      context.resume().catch(() => {})
      if (whose !== audio.currentSrc) groove = undefined
      whose = audio.currentSrc
      groove = heard() || groove || blank()
      press(groove)
      way = 0
      // stopped, and still not paused: nobody has to be told
      if (!audio.paused) audio.playbackRate = 0
    },
    turn(by, ms) {
      if (!context || !buffer || !by) return
      const now = context.currentTime
      const next = Math.sign(by)
      if (next !== way) {
        const length = buffer.duration
        if (way) at = length - ((at + (now - then) * speed) % length)
        else at = next > 0 ? 0 : length / 2
        way = next
        needle?.stop()
        needle = context.createBufferSource()
        needle.buffer = buffer
        needle.loop = true
        needle.playbackRate.value = Math.max(0.05, speed)
        needle.connect(gain)
        needle.start(0, Math.min(Math.max(0, at), length - 0.001))
      } else at = (at + (now - then) * speed) % buffer.duration
      then = now
      set(Math.min(FASTEST, (Math.abs(by) * TURN * 1000) / Math.max(4, ms)))
      // a hand that holds still sends nothing
      clearTimeout(rest)
      rest = window.setTimeout(lift, 70)
    },
    drop() {
      lift()
      const old = needle
      needle = undefined
      sleep = window.setTimeout(() => {
        old?.stop()
        context?.suspend().catch(() => {})
      }, 120)
      if (audio.paused) return normal()
      // the motor takes a moment
      const from = performance.now()
      audio.preservesPitch = false
      audio.playbackRate = 0.35
      clearInterval(rise)
      rise = window.setInterval(() => {
        const k = (performance.now() - from) / 260
        if (k >= 1) normal()
        else audio.playbackRate = 0.35 + 0.65 * k
      }, 30)
    },
  }
}
