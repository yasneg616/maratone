import { tr } from './language'
import { fault } from './faults'
import { useEffect, useRef, useState } from 'react'
import { Heart, Timer } from 'lucide-react'

export function useStoredLists<T>(key: string) {
  const [lists, setLists] = useState<T[]>(() =>
    JSON.parse(localStorage.getItem(key) || '[]'),
  )
  function save(next: T[]) {
    try {
      localStorage.setItem(key, JSON.stringify(next))
      setLists(next)
      return true
    } catch {
      window.alert(tr('本机存储空间不足，歌单未保存。'))
      return false
    }
  }
  return [lists, save] as const
}

// Only a read back from the platform may change the account heart.
export function Like({
  platform,
  liked,
  change,
  local,
  save,
}: {
  platform: string
  liked?: boolean
  change: () => Promise<void> | void
  local: boolean
  save: () => void
}) {
  const [pending, setPending] = useState<boolean>()
  const [failed, fail] = useState(false)
  const localOnly = liked === undefined
  const active = localOnly ? local : liked
  const label =
    (active ? tr('取消喜欢') : tr('喜欢')) + ' · ' + (localOnly ? tr('本机') : platform)
  useEffect(() => {
    if (pending === undefined) return
    if (pending === liked) {
      setPending(undefined)
      fail(false)
      return
    }
    const timer = setTimeout(() => {
      setPending(undefined)
      fail(true)
    }, 12000)
    return () => clearTimeout(timer)
  }, [pending, liked])
  return (
    <span className="heart">
      <button
        className="keep"
        title={label}
        aria-label={label}
        aria-pressed={active}
        disabled={pending !== undefined}
        onClick={async () => {
          if (localOnly) return save()
          fail(false)
          setPending(!liked)
          try {
            await change()
          } catch (e) {
            fault('CHORUS', e)
            setPending(undefined)
            fail(true)
          }
        }}
      >
        <Heart fill={active ? 'currentColor' : 'none'} />
        {localOnly && <small>{tr('本机')}</small>}
      </button>
      {pending !== undefined && <small role="status">{tr('同步中…')}</small>}
      {failed && (
        <small role="status">
          {tr('平台未确认')}
          {!localOnly && !local && (
            <button
              onClick={() => {
                save()
                fail(false)
              }}
            >
              {tr('收藏到本机')}
            </button>
          )}
        </small>
      )}
      {!localOnly && local && <small>{tr('本机已收藏')}</small>}
    </span>
  )
}

export function SleepTimer({ pause }: { pause: () => void }) {
  const [until, setUntil] = useState(0)
  const [minutes, setMinutes] = useState(0)
  const stop = useRef(pause)
  stop.current = pause
  useEffect(() => {
    if (!until) return
    const tick = setInterval(() => {
      const left = until - Date.now()
      if (left <= 0) {
        clearInterval(tick)
        setUntil(0)
        stop.current()
      } else setMinutes(Math.ceil(left / 60000))
    }, 1000)
    return () => clearInterval(tick)
  }, [until])
  return (
    <label className="sleep" title={tr('定时暂停')}>
      <Timer size={17} />
      {!!until && <b>{minutes} {tr('分')}</b>}
      <select
        aria-label={tr('定时暂停')}
        value=""
        onChange={(e) => {
          const n = Number(e.target.value)
          setMinutes(n)
          setUntil(n ? Date.now() + n * 60000 : 0)
        }}
      >
        <option value="" disabled>
          {until ? tr('剩余') + ' ' + minutes + ' ' + tr('分钟') : tr('定时暂停')}
        </option>
        {[15, 30, 45, 60, 90].map((n) => (
          <option value={n} key={n}>
            {n} {tr('分钟后暂停')}
          </option>
        ))}
        <option value="0">{tr('取消定时')}</option>
      </select>
    </label>
  )
}
