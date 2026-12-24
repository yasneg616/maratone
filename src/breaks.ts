import { useEffect, useRef, type RefObject } from 'react'
import { step } from './steps'

/* Sound that plays for a while, stops for a while and plays on: nothing is broken, and
   no error comes. What a platform sends arrives more slowly than the song is played,
   however fast the listener's own line is: a file in 无损 needs about eight times what
   the plain one does. A connection that is cut off is not heard, the player asks for the
   rest in time. */

/** so many stops within this time, in ms, are no accident */
const MANY = 3
const WITHIN = 120000
/** a stop that can be heard, in ms */
const HEARD = 250
/** for so long the sound has to have run before a stop is one of these, in s: at first
    and after a jump it is only on its way */
const RUNS = 1.5

/** `tell`: it keeps breaking off. `what`: what is played, for a report. */
export function useBreaks(
  audio: RefObject<HTMLAudioElement | null>,
  what: string,
  tell: () => void,
) {
  const now = useRef({ what, tell })
  now.current = { what, tell }
  useEffect(() => {
    const player = audio.current!
    let since = 0
    let stops: { at: number; long: number }[] = []
    let start = NaN
    const anew = () => {
      since = 0
      start = NaN
    }
    const runs = () => {
      if (Number.isNaN(start)) start = player.currentTime
    }
    const waits = () => {
      if (player.paused || player.seeking || !navigator.onLine) return
      if (!/^https?:/.test(player.currentSrc)) return
      if (player.currentTime - start > RUNS) since = performance.now()
    }
    const plays = () => {
      if (!since) return
      const at = performance.now()
      const long = at - since
      since = 0
      if (long < HEARD) return
      stops = [...stops.filter((s) => at - s.at < WITHIN), { at, long }]
      if (stops.length < MANY) return
      const all = stops.reduce((sum, s) => sum + s.long, 0) / 1000
      step(
        `sound broke off ${stops.length} times, ${all.toFixed(1)} s, ${now.current.what}`,
      )
      stops = []
      now.current.tell()
    }
    const told = {
      loadstart: anew,
      seeking: anew,
      pause: anew,
      timeupdate: runs,
      waiting: waits,
      playing: plays,
    }
    for (const [name, f] of Object.entries(told))
      player.addEventListener(name, f)
    return () => {
      for (const [name, f] of Object.entries(told))
        player.removeEventListener(name, f)
    }
  }, [audio])
}
