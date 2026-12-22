/* Which song comes next while they come at random. The queue on the page keeps its
   order; this deals it out like a pack of cards: every song once before any comes
   twice, and back the way it came. Songs are known by the number each place in
   the queue has (`uid`), so the same song may lie in it twice. */

export type Mode = 'all' | 'one' | 'shuffle' | 'heart'

export function mix<T>(list: T[]) {
  const out = list.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export class Order {
  private past: number[] = []
  private ahead: number[] = []
  /** what has had its turn in this round, or will have */
  private dealt = new Set<number>()

  /** Comes next, whatever else would have. */
  first(uid: number) {
    this.ahead = [uid, ...this.ahead.filter((u) => u !== uid)]
    this.dealt.add(uid)
  }
  /** A song was left for one that somebody picked. */
  leave(uid: number) {
    this.past = [...this.past.slice(-199), uid]
    this.dealt.add(uid)
  }
  next(all: number[], now: number) {
    this.leave(now)
    const here = new Set(all)
    this.ahead = this.ahead.filter((u) => here.has(u) && u !== now)
    // what has come into the queue since goes somewhere in between
    for (const uid of mix(all))
      if (!this.dealt.has(uid)) {
        this.dealt.add(uid)
        const at = Math.floor(Math.random() * (this.ahead.length + 1))
        this.ahead.splice(at, 0, uid)
      }
    if (!this.ahead.length) {
      // the last song of a round has its turn in the next one too, only not first
      this.dealt = new Set(all)
      this.ahead = mix(all.filter((u) => u !== now))
      const at = 1 + Math.floor(Math.random() * this.ahead.length)
      if (this.ahead.length) this.ahead.splice(at, 0, now)
    }
    return this.ahead.shift() ?? now
  }
  /** undefined: nothing was on before this */
  back(all: number[], now: number) {
    const here = new Set(all)
    for (let uid = this.past.pop(); uid !== undefined; uid = this.past.pop())
      if (here.has(uid) && uid !== now) {
        this.ahead.unshift(now)
        return uid
      }
  }
}
