import type { Stream } from './Cloud'

/* The song after this one is got ready while this one plays its last part: its
   address is asked for, and its beginning loaded by an <audio> that is never heard.
   Chromium keeps what it has loaded of an address for all players of the page, so the
   real one begins with it at once. A phone whose screen is off, or a network that
   dawdles, would otherwise have to do all that in the silence between two songs. */

/** so long before its end, in seconds, the next one is thought of */
export const AHEAD = 40
/** The addresses of the platforms are good for a while only, and whoever pauses may
    stay away for long. */
const GOOD = 8 * 60000
/** what a platform refuses it may allow in a moment, to somebody who signs in */
const REFUSED = 60000
/** an answer that did not come is not asked for again at once */
const REST = 10000

type Kept = { uid: number; level: string; at: number; answer?: Stream }

export class Soon {
  private kept: Kept[] = []
  private asked?: Kept
  private player?: HTMLAudioElement

  private known(uid: number, level: string) {
    const age = (k: Kept) => performance.now() - k.at
    this.kept = this.kept.filter(
      (k) => age(k) < (!k.answer ? REST : k.answer.url ? GOOD : REFUSED),
    )
    return this.kept.find((k) => k.uid === uid && k.level === level)
  }
  /** What the platform has said to this song. Whoever has not asked yet does so
      with `ask`, and looks again later. */
  look(uid: number, level: string, ask: () => Promise<Stream>) {
    const known = this.known(uid, level)
    if (known) return known.answer
    if (this.asked?.uid === uid && this.asked.level === level) return
    const mine: Kept = (this.asked = { uid, level, at: performance.now() })
    ask()
      .then((answer) => (mine.answer = answer))
      .catch(() => {})
      .finally(() => {
        if (this.asked !== mine) return
        this.asked = undefined
        mine.at = performance.now()
        this.kept.push(mine)
      })
  }
  /** It is needed now. An address is given away once: if it is of no use after all,
      the next one is a new one. */
  take(uid: number, level: string) {
    const known = this.known(uid, level)
    if (!known?.answer) return
    if (known.answer.url) this.kept = this.kept.filter((k) => k !== known)
    return known.answer
  }
  load(url: string) {
    if (this.player?.src === url) return
    this.player ??= new Audio()
    this.player.muted = true
    this.player.preload = 'auto'
    this.player.src = url
  }
  /** The real one has begun, or nothing of it is wanted any more. */
  rest() {
    if (!this.player?.hasAttribute('src')) return
    this.player.removeAttribute('src')
    this.player.load()
  }
  clear() {
    this.kept = []
    this.asked = undefined
    this.rest()
  }
}
