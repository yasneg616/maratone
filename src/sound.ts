import { choice, note, onSetting, text } from './store'

/* Where the player's own <audio> is heard, and with how much of what: the
   loudspeaker and the equaliser of the settings. Spotify and Apple Music play in
   a program of their own and know nothing of either. */

export const bands = [31, 62, 125, 250, 500, 1000, 2000, 4000, 8000, 16000]
/** the furthest a band goes, in decibels */
export const MOST = 12
export const shapes: Record<string, number[]> = {
  flat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  bass: [8, 6, 6, 4, 2, 0, 0, 0, 0, 0],
  pop: [-2, 0, 2, 4, 4, 2, 0, 0, 2, 2],
  rock: [6, 4, 2, 0, -2, -2, 0, 2, 4, 4],
  electronic: [6, 6, 2, 0, -2, 2, 0, 2, 4, 6],
  classical: [4, 2, 2, 0, 0, 0, -2, 0, 2, 4],
  vocal: [-4, -4, -2, 0, 4, 4, 4, 2, 0, -2],
  treble: [0, 0, 0, 0, 0, 2, 4, 6, 6, 8],
}
export function own() {
  const saved = text('eq-own').split(',').map(Number)
  return bands.map((_, i) =>
    Math.max(-MOST, Math.min(MOST, Math.round(saved[i]) || 0)),
  )
}
export const curve = () => {
  const name = choice('eq')
  return name === 'own' ? own() : shapes[name]
}
/** A phone plays the platforms' songs without letting the page at their sound:
    sent through a filter they would fall silent. */
export const canFilter = () => window.media.os !== 'android'

export async function speakers() {
  const all = await navigator.mediaDevices?.enumerateDevices()
  return (all || []).filter(
    (d) =>
      d.kind === 'audiooutput' &&
      d.label &&
      !['', 'default', 'communications'].includes(d.deviceId),
  )
}
/** What the scratching (scratch.ts) is to be heard from, too. */
let sink = ''
export const heardFrom = () => sink
export const canRoute = () =>
  window.media.os !== 'android' && 'setSinkId' in HTMLMediaElement.prototype

/** Keeps an <audio> to the settings. Returns the way to let go of it. */
export function wire(audio: HTMLAudioElement) {
  let context: AudioContext | undefined
  let pre: GainNode
  let filters: BiquadFilterNode[] = []
  let shape = ''

  /** Once it goes through here it stays: an <audio> cannot be taken out again.
      So that is only done when somebody wants to hear a difference. */
  function build() {
    context = new AudioContext({ latencyHint: 'interactive' })
    pre = context.createGain()
    filters = bands.map((frequency, i) => {
      const f = context!.createBiquadFilter()
      f.type =
        i === 0 ? 'lowshelf' : i === bands.length - 1 ? 'highshelf' : 'peaking'
      f.frequency.value = frequency
      f.Q.value = 1.1
      return f
    })
    const chain: AudioNode[] = [
      context.createMediaElementSource(audio),
      pre,
      ...filters,
      context.destination,
    ]
    chain.reduce((from, to) => from.connect(to))
    wake()
  }
  function wake() {
    if (context?.state === 'suspended') context.resume().catch(() => {})
  }
  function tune() {
    const gains = curve()
    if (gains.join() === shape) return
    shape = gains.join()
    if (!context) {
      if (!canFilter() || gains.every((g) => !g)) return
      build()
    }
    const now = context!.currentTime
    // room for what is raised, or it would crackle
    const top = Math.max(0, ...gains)
    pre.gain.setTargetAtTime(10 ** (-top / 20), now, 0.03)
    filters.forEach((f, i) => f.gain.setTargetAtTime(gains[i], now, 0.03))
  }
  let turn = 0
  async function route() {
    if (!canRoute()) return
    const mine = ++turn
    const id = text('output')
    const name = text('output-name')
    let to = ''
    if (id) {
      const all = await speakers()
      // unplugged, it is waited for, and the system's own does meanwhile
      const found =
        all.find((d) => d.deviceId === id) || all.find((d) => d.label === name)
      to = found?.deviceId || ''
      if (mine !== turn) return
      if (found && found.deviceId !== id) note('output', found.deviceId)
    }
    sink = to
    const out = context as unknown as
      { sinkId: string; setSinkId(id: string): Promise<void> } | undefined
    try {
      // through the filters the element has no way out of its own any more, and
      // refuses to be given one
      if (out) {
        if (out.sinkId !== to) await out.setSinkId(to)
      } else if (audio.sinkId !== to) await audio.setSinkId(to)
    } catch {
      // it was gone before it could be used
    }
  }
  function all() {
    tune()
    void route()
  }
  all()
  const off = onSetting(all)
  audio.addEventListener('play', wake)
  navigator.mediaDevices?.addEventListener('devicechange', route)
  return () => {
    off()
    audio.removeEventListener('play', wake)
    navigator.mediaDevices?.removeEventListener('devicechange', route)
    context?.close().catch(() => {})
  }
}
