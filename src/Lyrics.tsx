import { tr } from './language'
import { useState, useEffect, useRef } from 'react'
import type { Song, Source } from './Cloud'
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
/** The line being sung now, for views that show one line instead of the sheet. */
export function useLyricLine(
  source: Source | undefined,
  song: Sung | undefined,
  time: number,
) {
  const [lines, setLines] = useState<ReturnType<typeof align>>([])
  useEffect(() => {
    setLines([])
    if (!source || !song) return
    let stale = false
    words(source, song)
      .then(({ original, translated }) => {
        if (!stale) setLines(align(original, translated))
      })
      .catch(() => {})
    return () => {
      stale = true
    }
  }, [song?.id, source])
  const both = useSetting('translate')
  const shift = Number(useText('lyric-shift')) || 0
  const current = lines.findIndex((l) => l.at > time + shift)
  const line = lines[(current < 0 ? lines.length : current) - 1]
  return line && !both ? { ...line, translation: '' } : line
}
export function Lyrics({
  source,
  song,
  time,
  seek,
}: {
  source: Source
  song: Sung
  time: number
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
      .catch(() => {
        if (!stale) setRaw(tr('歌词加载失败'))
      })
    return () => {
      stale = true
    }
  }, [song.id, source])
  const both = useSetting('translate')
  const shift = Number(useText('lyric-shift')) || 0
  const current = lines.findIndex((l) => l.at > time + shift)
  const active = (current < 0 ? lines.length : current) - 1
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
        <p>{raw === undefined ? tr('正在读取歌词…') : raw || tr('暂无歌词')}</p>
      )}
    </div>
  )
}
