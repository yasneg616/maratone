import { Drawer } from './drawer'
import { pullOut } from './pull'
import { tr } from './language'
import { useEffect, useRef, useSyncExternalStore } from 'react'
import { MvMark } from './frame'
import { fault } from './faults'

/* Spotify and Apple Music say nothing about music videos. Their songs are looked
   up on NetEase and QQ Music, by a visitor without an account (desktop/twin.cjs):
   the one that plays at once, and those in a list when they are on screen. That
   sends the names of songs there, so it waits until the listener has agreed.
   What was found is kept on this computer and never asked for twice. */

export type Video = { source: 'cloud' | 'qq'; mv: number | string }
export type Wanted = { title: string; artist: string; duration?: number }
/** v: the video, if any; d: whether the length was compared; t: the day */
type Entry = { v?: Video; d?: 1; t: number }

const KEY = 'twin-videos'
const ASKED = 'twin-allowed'
const DAY = 864e5
const MOST = 4000
const today = () => Math.floor(Date.now() / DAY)

let found: Record<string, Entry> = {}
try {
  found = JSON.parse(localStorage.getItem(KEY) || '{}')
} catch {
  /* A damaged list is only asked for again. */
}
const line: Wanted[] = []
const eyes = new Set<() => void>()
let turn = 0
let busy = false
let pause = 0
/** whether the question stands there; undefined: not asked yet */
let asking: boolean | undefined

const key = (s: Wanted) => s.title + '|' + s.artist
function tell() {
  turn++
  eyes.forEach((f) => f())
}
/** undefined: not known yet, or long enough ago that there may be one by now */
function known(song: Wanted): Entry | undefined {
  const entry = found[key(song)]
  if (!entry || (!entry.v && today() - entry.t > 30)) return
  return song.duration && !entry.d ? undefined : entry
}
export const allowed = () => localStorage.getItem(ASKED)
export function allow(on: boolean) {
  localStorage.setItem(ASKED, on ? 'on' : 'off')
  if (!on) line.length = 0
  asking = false
  tell()
}

async function work() {
  if (busy) return
  busy = true
  while (line.length && allowed() === 'on') {
    const wait = pause - Date.now()
    if (wait > 0) await new Promise((done) => setTimeout(done, wait))
    const song = line.shift()
    if (!song || known(song)) continue
    try {
      const video = await window.media.twin('find', song)
      const all = Object.entries(found).filter(([k]) => k !== key(song))
      const entry: Entry = { t: today() }
      if (video) entry.v = video as Video
      if (song.duration) entry.d = 1
      found = Object.fromEntries([...all.slice(-MOST), [key(song), entry]])
      localStorage.setItem(KEY, JSON.stringify(found))
      pause = Date.now() + 450
    } catch (e) {
      // no network, or too many questions: let it rest
      fault('REEL', e)
      line.length = 0
      pause = Date.now() + 30000
    }
    tell()
  }
  busy = false
}
function want(song: Wanted, first = false) {
  if (allowed() !== 'on' || known(song)) return
  const at = line.findIndex(
    (s) => key(s) === key(song) && s.duration === song.duration,
  )
  if (at >= 0 && !first) return
  if (at >= 0) line.splice(at, 1)
  if (first) line.unshift(song)
  else line.push(song)
  work()
}
function forget(song: Wanted) {
  const at = line.indexOf(song)
  if (at >= 0) line.splice(at, 1)
}
const useTurn = () =>
  useSyncExternalStore(
    (f) => {
      eyes.add(f)
      return () => eyes.delete(f)
    },
    () => turn,
  )
export function useAllowed() {
  useTurn()
  return allowed()
}

/** The music video of the song that plays. `ready`: as much as will be known of
    it is known; the length comes a moment after the title, and without it
    another recording could pass. */
export function useTwin(song: Wanted | undefined, ready: boolean) {
  const n = useTurn()
  const id = song && key(song) + '|' + !!song.duration
  useEffect(() => {
    if (song && ready) want(song, true)
  }, [id, ready, n])
  return song && allowed() === 'on' ? known(song)?.v : undefined
}

/** The mark of a song in a list. It asks once its row has been in view. */
export function TwinMark({ title, artist }: Wanted) {
  useTurn()
  const ref = useRef<HTMLSpanElement>(null)
  const song = { title, artist }
  const video = allowed() === 'on' && known(song)?.v
  const open = allowed() === 'on' && !known(song)
  useEffect(() => {
    const row = ref.current?.closest('button')
    if (!row || !open) return
    let timer = 0
    const watch = new IntersectionObserver((looks) => {
      clearTimeout(timer)
      // several can come at once: the last one is how it is
      const { isIntersecting } = looks[looks.length - 1]
      if (isIntersecting) timer = window.setTimeout(() => want(song), 500)
      else forget(song)
    })
    watch.observe(row)
    return () => {
      clearTimeout(timer)
      watch.disconnect()
      forget(song)
    }
  }, [title, artist, open])
  return video ? <MvMark /> : <i ref={ref} hidden />
}

/** Over the list: whether songs are looked up, and the way to change that. */
export function TwinSwitch() {
  const on = useAllowed() === 'on'
  return (
    <button
      aria-pressed={on}
      title={
        on
          ? tr('正在用歌名和歌手名到网易云和 QQ 音乐查找 MV，点击关闭')
          : tr('到网易云和 QQ 音乐查找这些歌的 MV')
      }
      onClick={() => {
        if (on) return allow(false)
        asking = true
        tell()
      }}
    >
      {tr('查找 MV ·')} {on ? tr('开') : tr('关')}
    </button>
  )
}

/** Asked once, when the first song plays on Spotify or Apple Music. */
export function TwinQuestion({ ready }: { ready: boolean }) {
  const ref = useRef<HTMLDialogElement>(null)
  const answer = useAllowed()
  const show = !!asking
  useEffect(() => {
    // it stays until it is answered, also when the song ends
    if (!ready || answer || asking !== undefined) return
    asking = true
    tell()
  }, [ready, answer])
  // not on top of something else: it comes when that is closed
  useEffect(() => {
    const dialog = ref.current
    if (
      show &&
      dialog &&
      !dialog.open &&
      !document.querySelector('dialog[open], .over')
    )
      pullOut(dialog)
  })
  if (!show) return null
  return (
    <Drawer
      ref={ref}
      word="VIDEO"
      title={tr('帮这里的歌找 MV？')}
      onClose={() => {
        asking = false
        tell()
      }}
    >
      <div className="drawer-body">
        <p>
          {tr(
            'Spotify 和 Apple Music 不提供 MV。允许后，会用歌名和歌手名到网易云和 QQ 音乐查找同一首歌的 MV：正在播放的歌，以及列表里看得到的歌。',
          )}
        </p>
        <p>
          {tr(
            '查找时不登录任何账号，结果只保存在本机。之后可以在歌曲列表上方关闭。',
          )}
        </p>
        <div className="tools">
          <button type="button" onClick={() => allow(false)}>
            {tr('不用')}
          </button>
          <button type="button" className="acid" onClick={() => allow(true)}>
            {tr('允许查找')}
          </button>
        </div>
      </div>
    </Drawer>
  )
}
