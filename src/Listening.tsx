import { tr } from './language'
import { fault } from './faults'
import { useEffect, useRef, useState } from 'react'
import { Heart, Timer } from 'lucide-react'
import { notice, pop, settled, type Answer } from './notice'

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
  song,
  platform,
  liked,
  count,
  change,
  local,
  localCount,
  save,
}: {
  song: string
  platform: string
  liked?: boolean
  /** how many the account has; not every platform says it */
  count?: number
  change: () => Promise<void> | void
  local: boolean
  localCount: number
  /** false when there was no room for it */
  save: () => boolean
}) {
  const [pending, setPending] = useState<boolean>()
  const [failed, fail] = useState(false)
  const key = useRef<HTMLButtonElement>(null)
  // whoever says at last what became of it
  const tell = useRef<(answer: Answer) => void>(undefined)
  const told = useRef(0)
  const again = useRef(() => {})
  useEffect(
    () => () => {
      // the song has changed: nobody hears the platform's answer any more
      tell.current?.(undefined)
      settled(told.current)
    },
    [],
  )
  const localOnly = liked === undefined
  const active = localOnly ? local : liked
  const label =
    (active ? tr('取消喜欢') : tr('喜欢')) +
    ' · ' +
    (localOnly ? tr('本机') : platform)
  useEffect(() => {
    if (pending === undefined) return
    if (pending === liked) {
      tell.current?.({ ok: true })
      setPending(undefined)
      fail(false)
      return
    }
    const timer = setTimeout(() => {
      tell.current?.({ ok: false })
      setPending(undefined)
      fail(true)
    }, 12000)
    return () => clearTimeout(timer)
  }, [pending, liked])
  function show(on: boolean, sure: Promise<Answer>, here: boolean) {
    pop(key.current, on)
    told.current = notice({
      kind: 'heart',
      on,
      song,
      count: here ? localCount : count,
      where: here
        ? on
          ? tr('放进了本机的喜欢')
          : tr('从本机的喜欢拿掉了')
        : on
          ? tr('放进了喜欢的音乐')
          : tr('从喜欢的音乐拿掉了'),
      sure,
      undo: on ? () => again.current() : undefined,
    })
  }
  function keep() {
    const on = !local
    show(on, Promise.resolve({ ok: save() }), true)
  }
  async function press() {
    if (pending !== undefined) return
    if (localOnly) return keep()
    fail(false)
    setPending(!liked)
    show(!liked, new Promise((done) => (tell.current = done)), false)
    const { current: said } = tell
    try {
      const sent = change()
      if (!sent) return
      // this one answers by itself, whatever is on by then
      tell.current = undefined
      await sent
      said?.({ ok: true })
    } catch (e) {
      fault('CHORUS', e)
      said?.({ ok: false })
      setPending(undefined)
      fail(true)
    }
  }
  // what was kept here although the account did not take it is taken back here
  again.current = () => (!localOnly && !liked && local ? keep() : void press())
  return (
    <span className="heart">
      <button
        ref={key}
        className="keep"
        title={label}
        aria-label={label}
        aria-pressed={active}
        disabled={pending !== undefined}
        onClick={press}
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
                keep()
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
      {!!until && (
        <b>
          {minutes} {tr('分')}
        </b>
      )}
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
          {until
            ? tr('剩余') + ' ' + minutes + ' ' + tr('分钟')
            : tr('定时暂停')}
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
