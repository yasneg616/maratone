import { unroll } from './unroll'
import { tr } from './language'
import { useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { Play, X } from 'lucide-react'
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

export function useHistory(source: Platform) {
  const [history] = useState(() => {
    const key = source + '-recent'
    let rows: RecentTrack[] = []
    let cleared: string | number | undefined
    try {
      const data = JSON.parse(localStorage.getItem(key) || '[]')
      if (Array.isArray(data))
        rows = data.filter((r) => r?.title && Number.isFinite(r.position))
    } catch {}
    return {
      initial: (setting('history') ? rows[0] : undefined) as
        | RecentTrack
        | undefined,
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
      clear() {
        cleared = identity(rows[0])
        rows = []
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
          unroll(dialog.current!)
        }}
      >
        {tr('最近播放')}
      </button>
      {createPortal(
        <dialog ref={dialog} aria-label={tr('最近播放')} data-form="RELAY / HISTORY">
          <h2>
            {tr('最近播放 ·')} {label}
            <button
              aria-label={tr('关闭最近播放')}
              onClick={() => dialog.current!.close()}
            >
              <X />
            </button>
          </h2>
          {!rows.length ? (
            <p>{tr('这个平台还没有播放记录。')}</p>
          ) : (
            <>
              <div className="tools">
                <span>{tr('本机 ·')} {rows.length} {tr('首')}</span>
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
                        {!row.song && row.demo === undefined && row.artist && (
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
        </dialog>,
        document.body,
      )}
    </>
  )
}
