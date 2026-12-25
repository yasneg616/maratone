import { useEffect, useRef, type RefObject } from 'react'
import type { Song, Source } from './Cloud'
import { tr } from './language'
import { useLines, type Place } from './Lyrics'
import { motionOn } from './frame'
import { useScale } from './sizes'
import { useChoice, useSetting, useText } from './store'
import { colourOf, inkOn, useTint } from './tint'

/* What an Android phone shows of the player while something else is in front: the
   notification with its line of progress, and the lyrics over other apps. Both are
   drawn by the app (PlayService.java, Words.java) and not by this page, which the
   system lets doze as soon as nobody sees it. So the page hands over all that they
   need beforehand: the song, where it is, all of its lines, and how it is to look. */

/** The song as the phone is told of it. Seconds, and `liked` only where there is a
    list that it can go on. */
export type Told = {
  seed: string
  title: string
  artist: string
  album: string
  cover: string
  /** a phone lets go of a player that says it is paused: not so between two songs */
  playing: boolean
  liked?: boolean
  position: number
  duration: number
  /** the sound itself goes on */
  moving: boolean
}
export type PhoneApi = {
  words: (sheet: string) => void
  look: (look: string) => void
}

/** so far the phone may be wrong about where the song is, in seconds */
const SLACK = 0.4
/** and for so long it is not put right, in ms: a finger may be winding it */
const WAIT = 150
const EVENTS = [
  'playing',
  'pause',
  'ended',
  'waiting',
  'seeked',
  'emptied',
  'durationchange',
  'timeupdate',
]

export function usePhone(
  audio: RefObject<HTMLAudioElement | null>,
  now: Omit<Told, 'position' | 'duration' | 'moving'> | undefined,
  place: Place,
  { source, song, open }: { source: Source; song?: Song; open: boolean },
) {
  const phone = window.media.phone
  const noted = useSetting('note-words')
  const lines = useLines(phone && (open || noted) ? source : undefined, song)
  const shift = Number(useText('lyric-shift')) || 0
  const lock = useSetting('desk-lock')
  const align = useChoice('desk-align')
  const size = useScale('desk')
  const sub = useScale('desk-sub')
  useSetting('fx')
  const bar = colourOf('desk', useTint())

  const said = useRef({ position: 0, duration: 0, moving: false, when: 0 })
  const where = () => {
    const player = audio.current
    const length = player?.duration
    return {
      position: place.clock(),
      duration: length && Number.isFinite(length) ? length : 0,
      moving:
        !!player && !player.paused && !player.ended && player.readyState > 2,
    }
  }
  const tell = useRef(() => {})
  const check = useRef((): boolean => false)
  tell.current = () => {
    if (!now) return
    const at = where()
    said.current = { ...at, when: performance.now() }
    window.media.now?.({ ...now, ...at })
  }
  /** whether the phone thinks something else than what is so */
  check.current = () => {
    const at = where()
    const { position, duration, moving, when } = said.current
    const thought = position + (moving ? (performance.now() - when) / 1000 : 0)
    return (
      at.moving !== moving ||
      at.duration !== duration ||
      Math.abs(at.position - thought) > SLACK
    )
  }
  useEffect(() => {
    if (phone) tell.current()
  }, [JSON.stringify(now)])
  useEffect(() => {
    const player = audio.current
    if (!phone || !player) return
    let timer = 0
    const look = () => {
      if (timer || !check.current()) return
      timer = window.setTimeout(() => {
        timer = 0
        if (check.current()) tell.current()
      }, WAIT)
    }
    EVENTS.forEach((event) => player.addEventListener(event, look))
    return () => {
      clearTimeout(timer)
      EVENTS.forEach((event) => player.removeEventListener(event, look))
    }
  }, [])

  const sheet = JSON.stringify({
    seed: now?.seed,
    lines: phone
      ? lines.map(({ at, text, translation }) => ({
          at: at - shift,
          text,
          sub: translation,
        }))
      : [],
  })
  useEffect(() => {
    phone?.words(sheet)
  }, [sheet])

  const look =
    phone &&
    JSON.stringify({
      on: open,
      note: noted,
      lock,
      align,
      size,
      sub,
      bar,
      ink: inkOn(bar),
      fx: motionOn(),
      names: {
        prev: tr('上一首'),
        play: tr('播放'),
        pause: tr('暂停'),
        next: tr('下一首'),
        like: tr('喜欢'),
        unlike: tr('取消喜欢'),
        words: tr('打开桌面歌词'),
        hide: tr('关闭桌面歌词'),
        unlock: tr('解锁桌面歌词'),
        smaller: tr('缩小歌词'),
        larger: tr('放大歌词'),
        lock: tr('锁定'),
        close: tr('关闭'),
        locked: tr('歌词已锁定，点按会穿过去。在通知栏点歌词按钮可以解锁。'),
      },
    })
  useEffect(() => {
    if (look) phone!.look(look)
  }, [look])
}
