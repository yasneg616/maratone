import { tr } from './language'
import { fault } from './faults'
import { Said } from './report'
import { useState, useEffect, useMemo, useRef } from 'react'
import type { Song, Source } from './Cloud'
import { motionOn } from './frame'
import { useSetting, useText } from './store'

type Sung = Pick<Song, 'id' | 'mid'>

/** The words of a song: a file of this computer has its own, beside it or in it. */
const words = (source: Source, { id, mid }: Sung) =>
  id < 0
    ? window.media.library!('lyrics', id)
    : window.media[source]('lyrics', id, { mid })

function parse(raw: string) {
  const offset = Number(raw.match(/\[offset:([+-]?\d+)\]/i)?.[1] || 0) / 1000
  return raw
    .split('\n')
    .flatMap((line) => {
      const text = line.replace(/\[[^\]]+\]/g, '').trim()
      if (!text) return []
      return Array.from(line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g), (m) => ({
        text,
        at: Math.max(0, Number(m[1]) * 60 + Number(m[2]) - offset),
      }))
    })
    .sort((a, b) => a.at - b.at)
}
function align(original: string, translated: string) {
  const translations = parse(translated)
  let next = 0
  return parse(original).map((line) => {
    while (next < translations.length && translations[next].at < line.at - 0.25)
      next++
    const match = translations[next]
    if (match && Math.abs(match.at - line.at) <= 0.25) {
      next++
      if (match.text !== line.text) return { ...line, translation: match.text }
    }
    return { ...line, translation: '' }
  })
}
/** Where the player is. It says so four times a second (`time`); in between,
    and to the millisecond, `clock` has to be asked. */
export type Place = { time: number; clock: () => number; playing: boolean }
/** Which line is sung. The next one gets a timer of its own: to wait until the
    player says where it is would be up to a quarter of a second too late.
    `lead`: seconds earlier, for a view whose animation takes that long until the
    line can be read. */
function useSung(
  lines: { at: number }[],
  { time, clock, playing }: Place,
  lead = 0,
) {
  useSetting('fx')
  const shift = (Number(useText('lyric-shift')) || 0) + (motionOn() ? lead : 0)
  const find = (now: number) => {
    const next = lines.findIndex((l) => l.at > now)
    return (next < 0 ? lines.length : next) - 1
  }
  const [, turn] = useState(0)
  const active = find(clock() + shift)
  useEffect(() => {
    const next = lines[active + 1]
    if (!playing || !next) return
    let timer = 0
    const look = () => {
      const left = next.at - shift - clock()
      if (left <= 0) turn((n) => n + 1)
      else timer = window.setTimeout(look, Math.max(8, left * 1000))
    }
    look()
    return () => clearTimeout(timer)
  }, [lines, active, time, playing, shift])
  return active
}
/** All lines of a song with their times, for as long as there is a `source`. */
export function useLines(source: Source | undefined, song: Sung | undefined) {
  const [lines, setLines] = useState<ReturnType<typeof align>>([])
  useEffect(() => {
    setLines([])
    if (!source || !song) return
    let stale = false
    words(source, song)
      .then(({ original, translated }) => {
        if (!stale) setLines(align(original, translated))
      })
      .catch((e) => void fault('LYRIC', e))
    return () => {
      stale = true
    }
  }, [song?.id, source])
  const both = useSetting('translate')
  return useMemo(
    () => (both ? lines : lines.map((line) => ({ ...line, translation: '' }))),
    [lines, both],
  )
}
/** The line being sung now, for views that show one line instead of the sheet. */
export function useLyricLine(
  source: Source | undefined,
  song: Sung | undefined,
  place: Place,
  lead = 0,
) {
  const lines = useLines(source, song)
  return lines[useSung(lines, place, lead)]
}
export function Lyrics({
  source,
  song,
  place,
  seek,
}: {
  source: Source
  song: Sung
  place: Place
  seek: (n: number) => void
}) {
  const [raw, setRaw] = useState<string>()
  const [lines, setLines] = useState<ReturnType<typeof align>>([])
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    let stale = false
    words(source, song)
      .then(({ original, translated }) => {
        if (!stale) {
          setRaw(original)
          setLines(align(original, translated))
        }
      })
      .catch((e) => {
        if (!stale) setRaw(tr('歌词加载失败') + fault('LYRIC', e))
      })
    return () => {
      stale = true
    }
  }, [song.id, source])
  const both = useSetting('translate')
  const shift = Number(useText('lyric-shift')) || 0
  const active = useSung(lines, place)
  useEffect(() => {
    const el = box.current?.children[active] as HTMLElement
    if (el && box.current)
      box.current.scrollTop =
        el.offsetTop - (box.current.clientHeight - el.offsetHeight) / 2
  }, [active])
  return (
    <div className="lyrics" ref={box}>
      {lines.length ? (
        lines.map((l, i) => (
          <button
            key={i}
            className={i === active ? 'active' : ''}
            onClick={() => seek(Math.max(0, l.at - shift))}
          >
            <div>
              {l.text}
              {both && l.translation && <small>{l.translation}</small>}
            </div>
          </button>
        ))
      ) : (
        <p>
          <Said
            text={raw === undefined ? '正在读取歌词…' : raw || '暂无歌词'}
            report
          />
        </p>
      )}
    </div>
  )
}
