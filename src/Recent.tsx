import { Drawer, Head } from './drawer'
import { pullOut } from './pull'
import { tr } from './language'
import { useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { Play } from 'lucide-react'
import type { Song } from './Cloud'
import type { Platform } from './WebPlayer'
import { clock, MvMark } from './frame'
import { TwinMark } from './twin'
import { setting } from './store'

export type RecentTrack = {
  title: string
  artist: string
  position: number
  duration: number
  song?: Song
  demo?: number
  query?: string
  artwork?: string
}

function identity(row: RecentTrack) {
  return row.song?.id ?? JSON.stringify([row.title, row.artist])
}

/** how many songs of the queue are kept for the next start: all of nearly every
    list, and fewer when the storage has no room for them */
const KEPT = [3000, 300]

export function useHistory(source: Platform) {
  const [history] = useState(() => {
    const key = source + '-recent'
    let rows: RecentTrack[] = []
    let cleared: string | number | undefined
    /** what of the queue lies in the storage already */
    let kept: { list: unknown; from: number; most: number } | undefined
    try {
      const data = JSON.parse(localStorage.getItem(key) || '[]')
      if (Array.isArray(data))
        rows = data.filter((r) => r?.title && Number.isFinite(r.position))
    } catch {}
    return {
      initial: (setting('history') ? rows[0] : undefined) as
        RecentTrack | undefined,
      list: () => rows,
      started() {
        cleared = undefined
      },
      record(row: RecentTrack, force = false) {
        if (!setting('history')) return
        const first = rows[0]
        const id = identity(row)
        if (id === cleared) return
        cleared = undefined
        if (first && id === identity(first)) {
          if (
            first.position === row.position &&
            first.duration === row.duration
          )
            return
          if (!force && Math.floor(first.position) === Math.floor(row.position))
            return
          rows[0] = row
        } else {
          rows = [row, ...rows.filter((r) => identity(r) !== id)].slice(0, 50)
        }
        try {
          localStorage.setItem(key, JSON.stringify(rows))
        } catch {
          // Keep the session list available even when local storage is full.
        }
      },
      /** The queue for the next start, once a song of it has been played. */
      keep(list: { song?: Song }[], at: number) {
        if (!setting('history') || !rows.length) return
        for (const most of KEPT) {
          const spare = Math.max(0, list.length - most)
          const from = Math.min(spare, Math.max(0, at - (most >> 1)))
          if (kept?.list === list && kept.from === from && kept.most === most)
            return
          const songs = list
            .slice(from, from + most)
            .flatMap((t) => t.song || [])
          try {
            localStorage.setItem(source + '-queue', JSON.stringify(songs))
            kept = { list, from, most }
            return
          } catch {
            // no room for that many
          }
        }
      },
      clear() {
        cleared = identity(rows[0])
        rows = []
        kept = undefined
        localStorage.removeItem(key)
        localStorage.removeItem(source + '-queue')
      },
    }
  })
  return history
}

export function Recent({
  history,
  label,
  play,
}: {
  history: ReturnType<typeof useHistory>
  label: string
  play: (row: RecentTrack) => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [rows, setRows] = useState<RecentTrack[]>([])
  return (
    <>
      <button
        className="tally-lyrics"
        aria-haspopup="dialog"
        onClick={() => {
          flushSync(() => setRows(history.list().slice()))
          pullOut(dialog.current!)
        }}
      >
        {tr('最近播放')}
      </button>
      {createPortal(
        <Drawer
          ref={dialog}
          word="HISTORY"
          title={tr('最近播放')}
          shut={tr('关闭最近播放')}
        >
          <div className="drawer-body">
            <Head text={label} />
            {!rows.length ? (
              <p>{tr('这个平台还没有播放记录。')}</p>
            ) : (
              <>
                <div className="tools">
                  <span>
                    {tr('本机 ·')} {rows.length} {tr('首')}
                  </span>
                  <button
                    onClick={() => {
                      history.clear()
                      setRows([])
                    }}
                  >
                    {tr('清空此平台记录')}
                  </button>
                </div>
                <div className="recent-tracks">
                  {rows.map((row) => (
                    <button
                      key={identity(row)}
                      onClick={() => {
                        dialog.current!.close()
                        play(row)
                      }}
                    >
                      <Play size={16} />
                      <span>
                        <b>{row.title}</b>
                        <small>
                          {row.song?.mv && <MvMark />}
                          {!row.song &&
                            row.demo === undefined &&
                            row.artist && (
                              <TwinMark title={row.title} artist={row.artist} />
                            )}
                          {row.artist}
                        </small>
                      </span>
                      <time>
                        {row.position ? clock(row.position) : tr('从头播放')}
                      </time>
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>
        </Drawer>,
        document.body,
      )}
    </>
  )
}
