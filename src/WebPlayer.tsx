import { tr } from './language'
import { fault } from './faults'
import { Said } from './report'
import { openSettings, Settings } from './settings'
import { More, type Row } from './more'
import { SwapIcon, TuneIcon } from './marks'
import { choice, put, useSetting } from './store'
import { useEffect, useMemo, useState, useRef } from 'react'
import {
  Captions,
  Check,
  ChevronLeft,
  ChevronRight,
  Ellipsis,
  Library,
  LogIn,
  Radio,
  SkipBack,
  SkipForward,
  Play,
  Plus,
  Repeat,
  Repeat1,
  Search,
  Shuffle,
} from 'lucide-react'
import { names, type Source } from './Cloud'
import { PlaySign } from './halves'
import { Like, SleepTimer, useStoredLists } from './Listening'
import { notice, Picker, shutPicker, type From } from './notice'
import { Recent, useHistory, type RecentTrack } from './Recent'
import { Arc } from './arc'
import { chase, ears, pace } from './hear'
import { Beat } from './beat'
import { overhear } from './pulse'
import { spaceTaken, typing } from './space'
import { louder, turned, useWheel } from './loud'
import { Volume } from './volume'
import type { Wish } from './welcome'
import { Tail } from './tail'
import { Acts, head } from './acts'
import { TwinMark, TwinQuestion, TwinSwitch, useTwin } from './twin'
import { DeskSwitch, useDesk, useDeskFeed } from './desk'
import {
  Decode,
  Finder,
  Item,
  Key,
  Plate,
  Seek,
  Tally,
  Title,
  channels,
  clock,
  hash,
  hex,
  openFinder,
  pad,
  Seam,
  Swap,
  useNumbers,
  useSheet,
  useRingView,
} from './frame'

export const platforms = { ...names, spotify: 'Spotify', apple: 'Apple Music' }
export type Platform = keyof typeof platforms
export type Connection = { active: Platform; opened: boolean }
type Switch = (key: Platform, library?: boolean) => void

/** What can be played here: the official web players need Windows. */
export const offered = () =>
  (Object.keys(platforms) as Platform[]).filter(
    (id) =>
      !(id === 'spotify' || id === 'apple') ||
      (window.media.os ?? 'win32') === 'win32',
  )

export function PlatformSelect({
  value,
  change,
}: {
  value: Platform
  change: Switch
}) {
  return (
    <select
      aria-label={tr('音乐平台')}
      title={tr('切换前会停止当前平台播放')}
      value={value}
      onChange={(e) => change(e.target.value as Platform)}
    >
      {offered().map((id) => (
        <option key={id} value={id}>
          {id === 'cloud' ? tr('网易云') : tr(platforms[id])}
        </option>
      ))}
    </select>
  )
}

const kinds = {
  song: '歌曲',
  album: '专辑',
  artist: '歌手',
  playlist: '歌单',
  library: '打开',
  open: '查看',
}
type WebLine = { text: string; active?: boolean; seek?: boolean }
type Choice = { id: number; text: string }
type Editor = {
  choices: Choice[]
  detail?: string
  field?: string
  sent?: boolean
}
/** 桌面歌词 for a web player: the line its lyrics view marks, else the title. */
function WebDesk({
  source,
  media,
  title,
}: {
  source: Platform
  media?: Playback
  title: string
}) {
  const lines = media?.lines || []
  const active = lines.findIndex((line) => line.active)
  const station = channels[source]
  const artist = media?.artist || platforms[source]
  useDeskFeed(true, {
    key: title + '|' + artist + '|' + (active >= 0 ? active : 'title'),
    text: active >= 0 ? lines[active].text : title,
    sub: active >= 0 ? '' : artist,
    title,
    artist,
    node: station.node,
    code: station.code,
    color: station.color,
    on: station.on,
    playing: !!media?.playing,
    // nobody can tell when the next one comes, so it must not wait for the old one
    quick: true,
    can: {
      prev: !!media?.previous,
      toggle: !!media?.toggle,
      next: !!media?.next,
    },
  })
  return null
}

function WebLyrics({
  media,
  command,
}: {
  media?: Playback
  command: (action: string, value?: number) => void
}) {
  const box = useRef<HTMLDivElement>(null)
  const lines = media?.lines || []
  const active = lines.findIndex((line) => line.active)
  useEffect(() => {
    if (active >= 0)
      box.current?.children[active]?.scrollIntoView({ block: 'center' })
  }, [active])
  return (
    <>
      <div className="caption">
        {tr('平台歌词')}
        {media?.translation ? (
          <button className="active" onClick={() => command('translate')}>
            {tr('切换译文')}
          </button>
        ) : (
          <small>{tr('暂无平台译文')}</small>
        )}
      </div>
      <div className="lyrics web-lyrics" ref={box}>
        {!lines.length ? (
          <p>
            {media?.guest
              ? tr('请登录后查看平台提供的歌词。')
              : tr('平台暂未提供可读取的歌词。')}
          </p>
        ) : (
          lines.map((line, i) => (
            <button
              key={i}
              disabled={!line.seek}
              className={line.active ? 'active' : ''}
              onClick={() => command('line', i)}
            >
              {line.text}
            </button>
          ))
        )}
      </div>
    </>
  )
}
function WebEditor({
  local,
  editor,
  send,
  close,
  target,
}: {
  editor?: Editor
  local?: () => void
  target: string
  send: (action: string, value: number | string) => void
  close: () => void
}) {
  const [confirm, setConfirm] = useState<Choice>()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (busy) {
      const timer = setTimeout(() => setBusy(false), 1000)
      return () => clearTimeout(timer)
    }
  }, [busy])
  return (
    <>
      <div className="caption">
        {tr('账号歌单 ·')} {target}
        {local && <button onClick={local}>{tr('另存到本机')}</button>}
        <button onClick={close}>{tr('返回并同步')}</button>
      </div>
      <div className="web-options">
        {confirm ? (
          <>
            <p>
              {tr('确认在当前账号执行「')}{confirm.text}」？
              {editor?.field && <strong>{editor.field}</strong>}
            </p>
            <button onClick={() => setConfirm(undefined)}>{tr('取消')}</button>
            <button
              className="acid"
              onClick={() => {
                if (
                  editor?.choices.some(
                    (c) => c.id === confirm.id && c.text === confirm.text,
                  )
                ) {
                  send('choose', confirm.id)
                  setBusy(true)
                }
                setConfirm(undefined)
              }}
            >
              {tr('确认执行')}
            </button>
          </>
        ) : (
          <>
            {editor?.detail && <p>{editor.detail}</p>}
            {editor?.field !== undefined && (
              <form
                onSubmit={(e) => {
                  e.preventDefault()
                  if (name.trim()) {
                    send('name', name.trim())
                    setName('')
                  }
                }}
              >
                <input
                  aria-label={tr('歌单名称')}
                  placeholder={editor.field || tr('歌单名称')}
                  value={name}
                  maxLength={100}
                  onChange={(e) => setName(e.target.value)}
                />
                <button disabled={!name.trim()}>{tr('填入名称')}</button>
              </form>
            )}
            {editor?.choices.map((c) => (
              <button
                key={c.id}
                disabled={busy || !!name.trim()}
                onClick={() => setConfirm(c)}
              >
                {c.text}
              </button>
            ))}
            {!editor?.choices.length && (
              <p>
                {editor?.sent
                  ? tr('已选择平台操作，请返回同步核对结果。')
                  : tr('等待平台菜单。如果没有选项，请检查登录状态和歌单编辑权限。')}
              </p>
            )}
          </>
        )}
      </div>
    </>
  )
}

type Playback = {
  currentId: number
  liked?: boolean
  canAddCurrent: boolean
  home: boolean
  editorial: boolean
  canManage: boolean
  canCreate: boolean
  playlist: boolean
  playlistName?: string
  scanning: string
  lines: WebLine[]
  translation: boolean
  editor?: Editor

  guest: boolean
  signedIn: boolean
  /** the page has opened something of its own that waits for an answer */
  asking?: boolean
  /** the country of the account, when the page is kept on another one */
  away?: string
  /** half a minute of the song is all the platform gives */
  sample?: boolean
  result: string
  notice: string
  entries: {
    id: number
    disabled: boolean
    title: string
    artist?: string
    image?: string
    canEdit: boolean
    kind: keyof typeof kinds
  }[]
  title: string
  artist: string
  artwork?: string
  position: number
  duration: number
  volume: number | null
  playing: boolean
  muted: boolean
  previous: boolean
  next: boolean
  toggle: boolean
  /** undefined: the page has no such button */
  repeat?: 'off' | 'all' | 'one'
  canRepeat: boolean
  /** undefined: the same */
  shuffle?: boolean
  canShuffle?: boolean
}
export type WebEvent = {
  active: Platform
  event?: string
  auth?: string
  media?: Playback
}
type SavedTrack = { title: string; artist: string }
type SavedList = { name: string; songs: SavedTrack[] }
const favorites = '本机喜欢'
const sameTrack = (a: SavedTrack, b: SavedTrack) =>
  a.title === b.title && a.artist === b.artist

export function WebPlayer({
  source,
  wish,
  change,
  retry,
}: {
  source: Exclude<Platform, Source>
  /** what somebody said on the first page: an account, as nothing else leads here */
  wish?: Wish
  change: Switch
  retry: () => void
}) {
  const slot = useRef<HTMLDivElement>(null)
  const history = useHistory(source)
  const [live, setMedia] = useState<Playback>()
  const [standby, setStandby] = useState(history.initial)
  const [resume, setResume] = useState<{
    row: RecentTrack
    phase: 'search' | 'start' | 'seek'
  }>()
  const media =
    standby && live
      ? {
          ...live,
          ...standby,
          playing: live.playing,
          toggle: !resume || live.playing,
          previous: false,
          next: false,
          artwork: standby.artwork,
          lines: [],
        }
      : live
  const [login, setLogin] = useState(false)
  const [keyword, setKeyword] = useState('')
  const [library, setLibrary] = useState(false)
  const [recommending, setRecommending] = useState(false)
  const [sheet, setSheet] = useSheet()
  const [wanted, setWanted] = useState<boolean | undefined>(
    sheet === 'queue' || undefined,
  )
  const [lyrics, setLyrics] = useState(false)
  const [editing, setEditing] = useState('')
  const [local, persist] = useStoredLists<SavedList>(source + '-playlists')
  const stored = useRef(local)
  stored.current = local
  const [saveTrack, setSaveTrack] = useState<SavedTrack>()
  const [menuTrack, setMenuTrack] = useState<SavedTrack>()
  function storeSong(name: string, track: SavedTrack, remove = false) {
    const list = stored.current.find((l) => l.name === name)
    const rest = (list?.songs || []).filter((s) => !sameTrack(s, track))
    const songs = remove ? rest : [track, ...rest]
    const others = stored.current.filter((l) => l !== list)
    return persist(songs.length ? [{ name, songs }, ...others] : others)
  }
  function keepOn(name: string, from: From) {
    const song = saveTrack!
    // a "new" list may bear the name of one that is there, with this song on it
    const songs = local.find((l) => l.name === name)?.songs || []
    const count = songs.filter((s) => !sameTrack(s, song)).length
    const had = count < songs.length
    setSaveTrack(undefined)
    if (editing) leavePanel()
    const say = (on: boolean, from?: From) =>
      notice({
        kind: 'crate',
        on,
        song: song.title,
        list: name === favorites ? tr(favorites) : name,
        count: count + (on ? 0 : 1),
        where: on ? tr('只存在这台设备') : tr('已从歌单拿掉'),
        sure: Promise.resolve({ ok: storeSong(name, song, !on) }),
        undo: on && !had ? () => say(false) : undefined,
        from,
      })
    say(true, from)
  }
  function search(term: string) {
    setLibrary(false)
    setMessage('')
    leavePanel()
    setChosen(false)
    setWanted(true)
    setRequested(term)
    window.media.webControl(source, 'search', term)
  }
  const [arc, setArc] = useState(false)
  const desk = useDesk({
    prev: () => media?.previous && command('previous'),
    toggle: () => media?.toggle && command('toggle'),
    next: () => media?.next && command('next'),
  })
  const fades = useSetting('fade')
  function send(action: string, value: number | string = 0) {
    if (action === 'pick' || (action === 'toggle' && !live?.playing))
      history.started()
    window.media.webControl(source, action, value)
  }
  // The platform only reports lyric lines while its lyrics view is open, so turning on
  // 桌面歌词 opens the 歌词 panel too. Later the words are asked for without it (below).
  const worded = useRef(false)
  /** a song was put on from the list that is open: nothing more is wanted of it */
  const [chosen, setChosen] = useState(false)
  function showLyrics() {
    if (lyrics || standby || !media?.title || login) return
    leavePanel()
    setLibrary(false)
    setLyrics(true)
    send('lyrics', 1)
  }
  function leavePanel() {
    setResume(undefined)
    setRecommending(false)
    if (lyrics || worded.current) send('lyrics', 0)
    worded.current = false
    setLyrics(false)
    if (editing) {
      send('dismiss')
      setEditing('')
      setMenuTrack(undefined)
    }
  }
  function sync(lists: boolean) {
    setChosen(false)
    setMessage('')
    setRequested('')
    send('sync', lists ? 1 : 0)
  }
  function edit(action: string, target: string, id = 0) {
    setEditing(target)
    send(action, id)
  }
  const [requested, setRequested] = useState('')
  const [message, setMessage] = useState('')
  const [trouble, setTrouble] = useState('')
  function authorize() {
    leavePanel()
    setRequested('')
    setLogin(true)
    command('login')
  }
  // asked for on the first page: as soon as the website is there, and nobody is
  // signed in there from before
  const entering = useRef(false)
  useEffect(() => {
    if (!wish) return
    entering.current = true
    wish.done()
  }, [wish])
  useEffect(() => {
    if (!entering.current || !(live?.guest || live?.signedIn)) return
    entering.current = false
    if (live.guest) authorize()
  }, [live])
  const [auth, setAuth] = useState('')
  const [status, setStatus] = useState('loading')
  const host = source === 'apple' ? 'music.apple.com' : 'open.spotify.com'
  function command(action: string, value = 0) {
    if (action === 'toggle' && standby && !live?.playing)
      return playRecent(standby)
    if (action === 'seek' && standby) {
      setStandby({ ...standby, position: value * standby.duration })
      return
    }
    if (['previous', 'next', 'toggle'].includes(action)) setResume(undefined)
    if (action === 'previous' || action === 'next')
      head(action === 'next' ? 1 : -1)
    send(action, Math.round(value * 10000))
  }
  function playRecent(row: RecentTrack) {
    if (source === 'spotify' && live?.guest) return authorize()
    setMessage('')
    setStandby(row)
    if (live?.toggle && sameTrack(live, row)) {
      if (!live.playing) send('toggle')
      setResume({ row, phase: 'start' })
    } else {
      if (live?.playing) send('pause')
      const term =
        row.query || (row.title + ' ' + row.artist).trim().slice(0, 100).trim()
      setKeyword(term)
      search(term)
      setResume({ row, phase: 'search' })
    }
  }
  useEffect(() => {
    if (!resume) return
    const timer = setTimeout(() => {
      setResume(undefined)
      setMessage(tr('未能恢复进度，请在平台结果中选择歌曲。'))
    }, 15000)
    return () => clearTimeout(timer)
  }, [resume])
  const heard = useRef<number | undefined>(undefined)
  const asked = useRef(false)
  const told = useRef('')
  const [song] = useState(() => pace())
  useEffect(() => {
    if (!live) return
    if (resume) {
      const { row, phase } = resume
      if (phase === 'search') {
        if (live.result !== keyword || requested) return
        let matches = live.entries.filter(
          (e) =>
            e.kind === 'song' &&
            !e.disabled &&
            e.title === row.title &&
            e.artist === row.artist,
        )
        if (matches.length > 1 && row.artwork) {
          const album = row.artwork.slice(0, row.artwork.lastIndexOf('/') + 1)
          matches = matches.filter((e) => e.image?.startsWith(album))
        }
        if (matches.length !== 1) {
          setMessage(tr('无法唯一匹配，请手动选择歌曲。'))
          setResume(undefined)
          return
        }
        send('pick', matches[0].id)
        setResume({ row, phase: 'start' })
        return
      }
      if (!live.playing || !sameTrack(live, row) || !live.duration) return
      if (
        row.position < live.duration &&
        Math.abs(live.position - row.position) > 1
      ) {
        if (phase === 'start') {
          send('seek', Math.round((row.position / live.duration) * 10000))
          setResume({ row, phase: 'seek' })
        }
        return
      }
      setResume(undefined)
      setWanted(false)
    }
    if (!live.title) return
    if (live.playing) {
      heard.current = live.currentId
      setStandby(undefined)
    } else if (heard.current !== live.currentId || standby) return
    // a station has no end
    if (!live.duration) return
    const last = history.list()[0]
    const previous = last && sameTrack(last, live) ? last : undefined
    const query =
      previous?.query ||
      (live.result &&
      live.entries.filter(
        (e) =>
          e.kind === 'song' &&
          e.title === live.title &&
          e.artist === live.artist,
      ).length === 1
        ? live.result
        : undefined)
    history.record(
      {
        title: live.title,
        artist: live.artist,
        query,
        artwork: live.artwork || previous?.artwork,
        duration: live.duration,
        position: live.position >= live.duration ? 0 : live.position,
      },
      !live.playing,
    )
  }, [live, resume, requested])
  useEffect(
    () =>
      window.media.onConnection((state) => {
        if (state.active !== source) return
        if (state.event) {
          setStatus(state.event)
          if (['stopped', 'failed'].includes(state.event)) {
            setTrouble(fault('SIGNAL', Error('Page ' + state.event)))
            setMedia(undefined)
            setLogin(false)
            setAuth('')
          }
        }
        if (state.auth) {
          setAuth(state.auth)
          setMedia(undefined)
        }
        if (state.media) {
          song.report(state.media.position, state.media.playing)
          setAuth('')
          setStatus('loaded')
          setMedia(state.media)
          const { signedIn, asking } = state.media
          if (signedIn && !asking) setLogin(false)
          // the terms after a first sign-in stand on the page, and nothing plays
          // until they are answered there
          if (signedIn && asking && !asked.current) {
            asked.current = true
            setLogin(true)
          }
          if (state.media.notice) setMessage(state.media.notice)
          if (
            state.media.result &&
            state.media.entries.some((row) => row.kind !== 'library')
          )
            setRequested((old) => (state.media?.result === old ? '' : old))
        }
      }),
    [source],
  )
  // a new page of the platform forgets it, so the native side keeps the switch
  useEffect(() => {
    if (status === 'ready' || status === 'loaded')
      window.media.webControl(source, 'fade', fades ? 1 : 0)
  }, [source, status, fades])
  // where things have moved to on the website since this version (desktop/places.cjs)
  const news = useSetting('updates')
  useEffect(() => {
    if (news && (status === 'ready' || status === 'loaded'))
      window.media.webControl(source, 'places')
  }, [source, status, news])
  // the ring moves to what is playing, and the music video stays with it
  const hearing = useMemo(
    () => ears((on) => window.media.webControl(source, 'listen', on ? 1 : 0)),
    [source],
  )
  useEffect(() => overhear(hearing.beat), [hearing])
  const tune = live?.title && live.artist ? live.title + '|' + live.artist : ''
  useEffect(() => song.reset(), [tune])
  // visitors hear half a minute of a song: its length says nothing then
  const sample = live?.sample || (!!live?.guest && live.duration < 100)
  const limit = !live?.signedIn
    ? ''
    : live.away
      ? tr(
          'Apple 按网络所在地打开网页，和这个账号的地区不同，所以只给 30 秒试听。账号地区：',
        ) + live.away.toUpperCase()
      : sample
        ? tr('这个账号现在只能试听 30 秒。完整歌曲需要有效的 Apple Music 订阅。')
        : ''
  useEffect(() => {
    if (!limit || told.current === limit) return
    told.current = limit
    setMessage(limit)
  }, [limit])
  const twin = useTwin(
    !standby && live?.title && live.artist
      ? {
          title: live.title,
          artist: live.artist,
          duration: sample ? undefined : live.duration,
        }
      : undefined,
    !!live?.duration,
  )
  // it takes some seconds of sound to find the place in a video: they are there
  // when it is opened
  const early = !!twin && !!live?.playing
  useEffect(() => {
    if (!early) return
    hearing.open()
    return hearing.close
  }, [early, hearing])
  useEffect(() => {
    const el = slot.current!
    function fit() {
      const { x, y, width, height } = el.getBoundingClientRect()
      const hide = !login || status === 'failed' || document.hidden
      window.media.webControl(
        source,
        'bounds',
        ...[x, y, hide ? 0 : width, hide ? 0 : height].map((n) =>
          Math.round(n * devicePixelRatio),
        ),
      )
    }
    const observer = new ResizeObserver(fit)
    observer.observe(el)
    window.addEventListener('resize', fit)
    document.addEventListener('visibilitychange', fit)
    fit()
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', fit)
      document.removeEventListener('visibilitychange', fit)
    }
  }, [login, status, source])
  const ready =
    !!media &&
    (media.guest ||
      media.signedIn ||
      !!media.entries.length ||
      !!media.result ||
      !!media.title)
  const waiting = !!requested || (recommending && !media?.home)
  useEffect(() => {
    if (!recommending || media?.home) return
    const timer = setTimeout(() => {
      setRecommending(false)
      setMessage(
        tr('未能返回平台首页，请重试。') +
          fault('SIGNAL', Error('TimeoutError: home')),
      )
    }, 15000)
    return () => clearTimeout(timer)
  }, [recommending, media?.home])
  useEffect(() => {
    if (!requested) return
    // Apple can replace the search form while its first page is hydrating.
    const retrySearch =
      source === 'apple'
        ? setTimeout(() => {
            window.media.webControl(source, 'search', requested)
          }, 4500)
        : undefined
    const id = setTimeout(() => {
      setRequested('')
      setMessage(
        tr('没有加载到搜索结果，请重试。') +
          fault('SIGNAL', Error('TimeoutError: search')),
      )
    }, 15000)
    return () => {
      clearTimeout(id)
      clearTimeout(retrySearch)
    }
  }, [requested, source])
  const list = (waiting && !library ? [] : media?.entries || []).filter(
    (e) => library === (e.kind === 'library'),
  )
  const duration = media?.duration || 0
  const at = media?.position || 0
  const volume = media?.volume ?? 0
  // Spotify's own control goes in steps of a tenth
  const notch = source === 'spotify' ? 0.1 : 0.05
  /** where it was sent last: the player says a little later that it is there */
  const sent = useRef({ at: 0, to: 0 })
  function turnUp(by: number) {
    if (media?.volume == null) return
    const { at, to } = sent.current
    const now = Date.now()
    const next = turned(now - at < 900 ? to : media.volume, by)
    sent.current = { at: now, to: next }
    command('volume', next)
  }
  const wheel = useWheel(turnUp, notch)
  const title = media?.title || standby?.title || platforms[source]
  const current = { title, artist: media?.artist || '' }
  const saved = !!local
    .find((l) => l.name === favorites)
    ?.songs.some((s) => sameTrack(s, current))
  // open when asked to be, and while there is nothing on to show instead
  const queue = wanted ?? !media?.title
  const panel =
    library || lyrics || recommending || !!editing || waiting || !!message
  const queueOpen = !recommending && !lyrics && !editing && (panel || queue)
  const heading = recommending
    ? platforms[source] +
      (media?.editorial || media?.guest ? ' ' + tr('· 公开推荐') : ' ' + tr('· 首页推荐'))
    : library
      ? tr('我的歌单')
      : media?.playlist
        ? media.playlistName || tr('歌单曲目')
        : media?.result
          ? tr('搜索结果 ·') + ' ' + media.result
          : tr('歌曲与推荐')
  /** Puts on a row of the platform's own list. */
  function choose(row: Playback['entries'][number]) {
    if (
      source === 'spotify' &&
      media?.guest &&
      row.kind !== 'open' &&
      row.kind !== 'playlist'
    ) {
      authorize()
      return
    }
    setMessage('')
    setLibrary(false)
    if (recommending) {
      setRecommending(false)
      setWanted(true)
    }
    setRequested('')
    // the page has to show its list for that
    if (worded.current) send('lyrics', 0)
    worded.current = false
    setChosen(row.kind === 'song')
    if (
      standby &&
      row.kind === 'song' &&
      row.title === standby.title &&
      row.artist === standby.artist
    ) {
      setResume({ row: standby, phase: 'start' })
    } else {
      setStandby(undefined)
      setResume(undefined)
    }
    send('pick', row.id)
  }
  const entry = (row: Playback['entries'][number]) => (
    <>
      <Play size={15} />
      <img
        referrerPolicy="no-referrer"
        src={row.image || './0.jpg'}
        onError={(e) => {
          if (e.currentTarget.getAttribute('src') !== './0.jpg')
            e.currentTarget.src = './0.jpg'
        }}
        alt=""
      />
      <span>
        <b>{row.title}</b>
        {row.kind === 'song' && row.artist && (
          <TwinMark title={row.title} artist={row.artist} />
        )}
        <small>{row.artist}</small>
      </span>
      <small>{row.disabled ? tr('暂不可播') : tr(kinds[row.kind])}</small>
    </>
  )
  function showQueue(open: boolean) {
    setChosen(false)
    setWanted(open)
    setSheet(open ? 'queue' : '')
  }
  const spot = list.findIndex((row) => row.title === media?.title)
  /** what lies behind the ring: never the playlists, but what is in them */
  const rows = (media?.entries || []).filter((e) => e.kind !== 'library')
  const here = rows.findIndex((row) => row.title === media?.title)
  const no = spot < 0 ? '--' : pad(spot + 1)
  const failed = status === 'failed' || status === 'stopped'
  const station = channels[source]
  const immersive = !login && !failed && ready
  // these stand in the deck, and in the ring's strip while that is open
  const turns = { off: tr('不循环'), all: tr('列表循环'), one: tr('单曲循环') }
  const loop = media?.repeat && (
    <button
      className="mode"
      disabled={!media.canRepeat || !!standby}
      title={
        media.canRepeat ? tr('切换循环方式') : tr('平台现在不允许切换，登录后再试')
      }
      onClick={() => command('repeat')}
    >
      {media.repeat === 'one' ? <Repeat1 /> : <Repeat />}
      {turns[media.repeat]}
    </button>
  )
  const mixed = media?.shuffle !== undefined && (
    <button
      className="mode mix"
      aria-label={tr('随机播放')}
      aria-pressed={media.shuffle}
      disabled={!media.canShuffle || !!standby}
      title={
        media.canShuffle ? tr('随机播放') : tr('平台现在不允许切换，登录后再试')
      }
      onClick={() => command('shuffle')}
    >
      <Shuffle />
    </button>
  )
  const loud = (
    <Volume
      level={media?.volume}
      muted={!!media?.muted}
      still={!media}
      step={source === 'spotify' ? 0.1 : 0.01}
      set={(to) => command('volume', to)}
      mute={() => command('mute')}
      wheel={wheel}
    />
  )
  // The ring shows the line being sung, which the platform only reports while
  // its lyrics view is open: the ring opens it, and shuts what it has opened.
  const ring = useRingView()
  const lent = useRef(false)
  const on = !standby && !!media?.title
  useEffect(() => {
    if (ring.open && on && !lyrics && !login && !editing) {
      lent.current = true
      showLyrics()
    } else if (!ring.open && lent.current) {
      lent.current = false
      if (lyrics && !desk.open) leavePanel()
    }
  }, [ring.open, on, login])
  // 桌面歌词 wants the words for as long as it is open, whenever the page is free to
  // show them: after the library, a search or a start with nothing on as well.
  useEffect(() => {
    const free =
      on &&
      !login &&
      !editing &&
      !lyrics &&
      !library &&
      !recommending &&
      (chosen || !queueOpen)
    if (desk.open && free && !worded.current) {
      worded.current = true
      send('lyrics', 2)
    } else if (!desk.open && worded.current) {
      worded.current = false
      if (!lyrics) send('lyrics', 0)
    }
  })
  const sung = (media?.lines || []).findIndex((line) => line.active)
  function goBack() {
    leavePanel()
    command('back')
    setRequested('')
    setLibrary(false)
    setMessage('')
  }
  /** What the keys of the navigation do, and the numbers on them. */
  function nav(n: number) {
    if (login || n > 3 || (n === 3 && (!ready || media?.signedIn))) return
    if (n === 3) return authorize()
    leavePanel()
    setLibrary(n === 2)
    if (n === 2) return void (media?.guest || sync(true))
    setMessage('')
    showQueue(library && queue)
  }
  useNumbers(nav)
  /** In a window that is as narrow as a phone, this is kept behind 更多. */
  const [more, unfold] = useState(false)
  const sheetRows: Row[] = [
    ...(ready
      ? [{ label: tr('上一页'), icon: <ChevronLeft />, run: goBack }]
      : []),
    ...(ready && !media?.signedIn
      ? [{ label: tr('登录'), icon: <LogIn />, run: () => nav(3) }]
      : []),
    { label: tr('设置'), icon: <TuneIcon />, run: openSettings },
    {
      label: tr('切换平台'),
      icon: <SwapIcon />,
      tab: platforms[source],
      over: <PlatformSelect value={source} change={change} />,
    },
    ...(desk.available
      ? [
          {
            label: tr('桌面歌词'),
            icon: <Captions />,
            on: desk.open,
            run: () => {
              if (!desk.open) showLyrics()
              desk.set(!desk.open)
            },
          },
        ]
      : []),
  ]
  // Same Space shortcut as the local player, shown on the play key.
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.code === 'Space' &&
        !login &&
        media?.toggle &&
        !document.querySelector('dialog[open]:not(.arc)') &&
        !spaceTaken(e)
      ) {
        e.preventDefault()
        if (!e.repeat) command('toggle')
      }
      if (
        e.code === 'Escape' &&
        !login &&
        ready &&
        !document.querySelector('dialog[open], .notice-pick, .sizer') &&
        !document.documentElement.classList.contains('ring-view') &&
        !typing(e.target)
      ) {
        e.preventDefault()
        goBack()
      }
      const way = login ? 0 : louder(e)
      if (way) {
        e.preventDefault()
        turnUp(way * notch)
      }
      if (
        e.code === 'KeyF' &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        !arc &&
        immersive &&
        !document.querySelector('dialog[open]') &&
        !typing(e.target)
      ) {
        e.preventDefault()
        setArc(true)
      }
      if (
        e.code === 'KeyL' &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        desk.available &&
        !document.querySelector('dialog[open]') &&
        !typing(e.target)
      ) {
        e.preventDefault()
        if (!desk.open) showLyrics()
        desk.set(!desk.open)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  return (
    <>
      <header className={'topbar web-header' + (media?.playing ? ' live' : '')}>
        <Swap>
          <PlatformSelect value={source} change={change} />
        </Swap>
        <Settings />
        {login ? (
          <small className="host">{auth || host}</small>
        ) : (
          <Finder
            value={keyword}
            change={setKeyword}
            hint={platforms[source]}
            action={tr('搜索') + platforms[source]}
            disabled={!ready}
            submit={() => {
              const term = keyword.trim()
              if (!ready) return
              search(term)
            }}
          />
        )}
      </header>
      <aside className="rail">
        <div className="rail-head" aria-hidden="true">
          {tr('中继')}<small>RELAY</small>
        </div>
        {login ? (
          <button
            className="add"
            onClick={() => {
              setLogin(false)
              setAuth('')
              command('home')
            }}
          >
            <Item n="←" icon={<Radio />} tab={<ChevronLeft />}>
              {tr('返回播放台')}
            </Item>
          </button>
        ) : (
          <>
            <button
              className="back wide-only"
              aria-label={tr('返回')}
              disabled={!ready}
              onClick={goBack}
            >
              <Item n="ESC" icon={<ChevronLeft />}>
                {tr('上一页')}
              </Item>
            </button>
            <button
              className={!library && !lyrics ? 'active' : ''}
              onClick={() => nav(1)}
            >
              <Item n="1" icon={<Radio />}>
                {tr('播放台')}
              </Item>
            </button>
            <button
              className={library ? 'active' : ''}
              onClick={() => nav(2)}
            >
              <Item n="2" icon={<Library />}>
                {tr('音乐库')}
              </Item>
            </button>
            {media?.signedIn ? (
              <span className="linked wide-only">
                <Item n="" icon={<Check />}>
                  {tr('已连接')}
                </Item>
              </span>
            ) : (
              <button
                className="add wide-only"
                disabled={!ready}
                onClick={() => nav(3)}
              >
                <Item n="3" icon={<LogIn />} tab={<ChevronRight />}>
                  {tr('登录')}
                </Item>
              </button>
            )}
            <button
              className="tall-only"
              disabled={!ready}
              onClick={openFinder}
            >
              <Item n="" icon={<Search />}>
                {tr('搜索')}
              </Item>
            </button>
            <button
              className="tall-only"
              aria-expanded={more}
              onClick={() => unfold(!more)}
            >
              <Item n="" icon={<Ellipsis />}>
                {tr('更多')}
              </Item>
            </button>
          </>
        )}
      </aside>
      <Seam
        seed={title}
        linked={media?.signedIn ? source : undefined}
        disabled={login}
      />
      <div className="web-slot" ref={slot}>
        {failed ? (
          <div className="waiting">
            <p>
              <Said
                text={
                  (status === 'failed'
                    ? tr('连接失败，请检查网络。')
                    : tr('播放器未启动，请检查 WebView2 运行时。')) + trouble
                }
                report
              />
            </p>
            <button
              className="acid"
              onClick={() => {
                setStatus('loading')
                status === 'failed' ? command('home') : retry()
              }}
            >
              {tr('重新连接')}
            </button>
          </div>
        ) : login ? (
          <p className="waiting">{tr('正在打开登录页…')}</p>
        ) : (
          <main className={'bay' + (panel || queue ? ' open' : '')}>
            <section className="stage">
              <Title key={'h' + title} text={title} />
              <div className="meta">
                <div className="artist">
                  {media?.artist ||
                    (media?.guest
                      ? source === 'spotify'
                        ? tr('登录后播放完整歌曲')
                        : tr('未登录 · 可试听部分歌曲')
                      : tr('选择歌曲开始播放'))}
                </div>
                {!standby && media?.title && (
                  <>
                    <Like
                      key={media.currentId}
                      song={title}
                      platform={platforms[source]}
                      liked={media.liked}
                      change={() =>
                        send(media.liked ? 'unlike' : 'like', media.currentId)
                      }
                      local={saved}
                      localCount={
                        local.find((l) => l.name === favorites)?.songs.length ||
                        0
                      }
                      save={() => storeSong(favorites, current, saved)}
                    />
                    <button
                      className="keep"
                      aria-label={tr('加入歌单')}
                      title={
                        media.canAddCurrent ? tr('加入账号歌单') : tr('加入本机歌单')
                      }
                      aria-haspopup="dialog"
                      aria-expanded={!!saveTrack}
                      onClick={() => {
                        if (saveTrack) return shutPicker()
                        if (!media.canAddCurrent) return setSaveTrack(current)
                        leavePanel()
                        setMenuTrack(current)
                        edit('currentMore', title, media.currentId)
                      }}
                    >
                      <Plus />
                    </button>
                  </>
                )}
              </div>
              <Tally
                recent={
                  <Recent
                    history={history}
                    label={platforms[source]}
                    play={playRecent}
                  />
                }
                seed={title}
                no={no}
                total={list.length}
                playing={!!media?.playing}
                queue={{
                  open: queueOpen,
                  toggle: () => {
                    leavePanel()
                    setLibrary(false)
                    setMessage('')
                    showQueue(!queueOpen)
                  },
                }}
                recommend={{
                  open: recommending,
                  toggle: () => {
                    leavePanel()
                    setLibrary(false)
                    setMessage('')
                    setRequested('')
                    setWanted(false)
                    if (recommending) return
                    setRecommending(true)
                    send('recommend')
                  },
                }}
                lyrics={{
                  open: lyrics,
                  disabled: !!standby || !media?.title,
                  toggle: () => {
                    leavePanel()
                    if (lyrics) return
                    setLibrary(false)
                    setLyrics(true)
                    send('lyrics', 1)
                  },
                }}
              />
            </section>
            {(panel || queue) && (
              <section className="manifest">
                {editing ? (
                  <WebEditor
                    target={editing}
                    editor={media?.editor}
                    send={send}
                    local={menuTrack && (() => setSaveTrack(menuTrack))}
                    close={() => {
                      leavePanel()
                      if (library || media?.playlist) sync(library)
                    }}
                  />
                ) : lyrics ? (
                  <WebLyrics media={media} command={send} />
                ) : (
                  <>
                    <div className="caption">
                      <span>{heading}</span>
                      <small>
                        {list.length + (library ? local.length : 0)} /{' '}
                        {recommending || library || media?.playlist
                          ? tr('已读取')
                          : tr('结果')}
                      </small>
                      {!recommending && (library || media?.playlist) && (
                        <button
                          disabled={
                            !!media?.scanning || (library && !!media?.guest)
                          }
                          onClick={() => sync(library)}
                        >
                          {media?.scanning ? tr('同步中…') : tr('重新同步')}
                        </button>
                      )}
                      {!library && <TwinSwitch />}
                      {library && media?.canCreate && !media.guest && (
                        <button
                          onClick={() => {
                            if (
                              window.confirm(tr('确认在当前平台账号中新建歌单？'))
                            )
                              edit('create', tr('新建歌单'))
                          }}
                        >
                          {tr('新建歌单')}
                        </button>
                      )}
                      {!recommending &&
                        !library &&
                        media?.canManage &&
                        !media.guest && (
                          <button
                            onClick={() =>
                              edit('manage', media.playlistName || tr('当前歌单'))
                            }
                          >
                            {tr('管理歌单')}
                          </button>
                        )}
                    </div>
                    <div className="list">
                      {library &&
                        local.map((list) => (
                          <details className="saved-list" key={list.name}>
                            <summary>
                              {tr('本机 ·')} {list.name === favorites ? tr(favorites) : list.name}　/　{list.songs.length} {tr('首')}
                            </summary>
                            {list.songs.map((s, i) => (
                              <div className="web-row" key={i}>
                                <button
                                  onClick={() => {
                                    const term = (s.title + ' ' + s.artist)
                                      .trim()
                                      .slice(0, 100)
                                    setKeyword(term)
                                    search(term)
                                  }}
                                >
                                  {pad(i + 1)}
                                  <span>
                                    <b>{s.title}</b>
                                    <small>{s.artist}</small>
                                  </span>
                                  <small>{tr('搜索播放')}</small>
                                </button>
                                <button
                                  className="web-more"
                                  aria-label={tr('从本机移除') + ' ' + s.title}
                                  onClick={() => storeSong(list.name, s, true)}
                                >
                                  −
                                </button>
                              </div>
                            ))}
                          </details>
                        ))}
                      {message && (
                        <p role="status">
                          <Said text={message} report />
                        </p>
                      )}
                      {!message && (!ready || waiting) ? (
                        <p>{tr('正在加载…')}</p>
                      ) : !list.length &&
                        !message &&
                        !(library && local.length) ? (
                        <p>
                          {recommending
                            ? tr('暂未读取到首页推荐，请稍后重试。')
                            : library
                              ? media?.guest
                                ? tr('登录后查看个人歌单')
                                : tr('未读取到歌单，当前只显示平台已加载的歌单。')
                              : tr('暂无可用结果，请换个关键词。')}
                        </p>
                      ) : null}
                      {list.map((row, i) => (
                        <div
                          className="web-row"
                          key={row.id}
                          style={
                            { '--i': Math.min(i, 24) } as React.CSSProperties
                          }
                        >
                          <button
                            disabled={row.disabled}
                            className={
                              row.title === media?.title ? 'active' : ''
                            }
                            onClick={() => choose(row)}
                          >
                            {entry(row)}
                          </button>
                          {row.canEdit && !media?.guest && (
                            <button
                              className="web-more"
                              aria-label={tr('管理') + ' ' + row.title}
                              onClick={() => {
                                if (row.kind === 'song')
                                  setMenuTrack({
                                    title: row.title,
                                    artist: row.artist || '',
                                  })
                                edit('more', row.title, row.id)
                              }}
                            >
                              •••
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </section>
            )}
          </main>
        )}
        {!login && !failed && (
          <Plate
            seed={title}
            playing={!!media?.playing}
            position={at}
            duration={duration}
            title={title}
            artist={media?.artist || platforms[source]}
            line={
              ring.open && sung >= 0
                ? {
                    key: title + '|' + sung + '|' + media!.lines[sung].text,
                    text: media!.lines[sung].text,
                  }
                : undefined
            }
            dial={{
              can: {
                prev: !!media?.previous,
                toggle: !!media?.toggle,
                next: !!media?.next,
              },
              prev: () => command('previous'),
              toggle: () => command('toggle'),
              next: () => command('next'),
              seek: (to) => command('seek', to),
            }}
            tail={
              <Tail
                label={library ? tr('歌曲与推荐') : heading}
                count={
                  (here < 0 ? '--' : pad(here + 1)) + '/' + pad(rows.length)
                }
                modes={
                  media &&
                  (media.repeat || media.shuffle !== undefined) && (
                    <div className="tail-modes">
                      {media.repeat && (
                        <button
                          disabled={!media.canRepeat || !!standby}
                          onClick={() => command('repeat')}
                        >
                          {media.repeat === 'one' ? <Repeat1 /> : <Repeat />}
                          {turns[media.repeat]}
                        </button>
                      )}
                      {media.shuffle !== undefined && (
                        <button
                          aria-pressed={media.shuffle}
                          disabled={!media.canShuffle || !!standby}
                          onClick={() => command('shuffle')}
                        >
                          <Shuffle />
                          {tr('随机播放')}
                        </button>
                      )}
                    </div>
                  )
                }
              >
                <div className="list">
                  {rows.map((row) => (
                    <div className="web-row" key={row.id}>
                      <button
                        disabled={row.disabled}
                        className={row.title === media?.title ? 'active' : ''}
                        onClick={() => choose(row)}
                      >
                        {entry(row)}
                      </button>
                    </div>
                  ))}
                  {!rows.length && <p>{tr('这里还没有可以选的歌曲')}</p>}
                </div>
              </Tail>
            }
            mark={
              twin && (
                <button
                  className="mv"
                  aria-label={tr('看 MV')}
                  title={tr('这首歌有 MV，点开观看')}
                  onClick={() => {
                    put('arc-mv', true)
                    setArc(true)
                  }}
                >
                  MV
                </button>
              )
            }
            tools={
              <>
                {mixed}
                {loop}
                {loud}
              </>
            }
            codes={
              <>
                <Decode text={'TX-' + hex(hash(title))} />
                <span>
                  <i />
                  {station.node} · {host}
                </span>
                <span>
                  <i />
                  <Decode text={media?.signedIn ? 'ACCOUNT LINKED' : 'GUEST'} />
                </span>
              </>
            }
          >
            <section className="art" key={'a' + title}>
              <img
                referrerPolicy="no-referrer"
                src={media?.artwork || './0.jpg'}
                alt=""
              />
            </section>
          </Plate>
        )}
      </div>
      <footer className={'deck' + (media?.playing ? ' live' : '')}>
        <Seek ratio={duration ? at / duration : 0}>
          <input
            aria-label={tr('进度')}
            type="range"
            min={0}
            step={0.001}
            max={1}
            disabled={!duration}
            value={duration ? at / duration : 0}
            onChange={(e) => command('seek', +e.target.value)}
          />
        </Seek>
        <div className="readout" aria-hidden="true">
          <b>{clock(at)}</b>
          <small>/ {clock(duration)}</small>
        </div>
        <div className="controls">
          <button
            aria-label={tr('上一首')}
            disabled={!media?.previous}
            onClick={() => command('previous')}
          >
            <SkipBack />
          </button>
          <button
            className="acid play"
            disabled={!media?.toggle}
            aria-label={media?.playing ? tr('暂停') : tr('播放')}
            onClick={() => command('toggle')}
          >
            <PlaySign playing={!!media?.playing} />
            <Key>SPACE</Key>
          </button>
          <button
            aria-label={tr('下一首')}
            disabled={!media?.next}
            onClick={() => command('next')}
          >
            <SkipForward />
          </button>
        </div>
        <div className="aux">
          <button
            className="mode web-track"
            disabled={login || failed}
            onClick={() => {
              leavePanel()
              setLibrary(false)
            }}
          >
            <b>{title}</b>
            <small>{media?.artist || tr('选择歌曲开始播放')}</small>
          </button>
            <SleepTimer pause={() => send('pause')} />
          {mixed}
          {loop}
          {loud}
        </div>
        <div className="cmd">
          <span className="cmd-keys" aria-hidden="true">
            <Key>SPACE</Key>
            {tr('播放 / 暂停')}
            <Key>/</Key>
            {tr('搜索')}
            <Key>O</Key>
            {tr('环盘')}
            <span className="cmd-more">
              <Key>↑ ↓</Key>
              {tr('音量')}
            </span>
          </span>
          <span className="cmd-end">
            <DeskSwitch desk={desk} opening={showLyrics} />
            <button
              className="arc-switch"
              aria-label={tr('沉浸模式')}
              disabled={!immersive}
              onClick={() => setArc(true)}
            >
              <Key>F</Key>
              <span aria-hidden="true">{tr('沉浸')}</span>
            </button>
          </span>
        </div>
      </footer>
      <Acts
        track={title}
        page={login || failed ? 'wait' : 'deck'}
        sheet={
          !panel && !queue
            ? ''
            : editing
              ? 'edit'
              : lyrics
                ? 'lyrics'
                : recommending
                  ? 'recommend'
                  : library
                    ? 'library'
                    : 'queue'
        }
      />
      <Beat playing={!!media?.playing} />
      {saveTrack && (
        <Picker
          shelves={local.map((l) => ({
            id: l.name,
            name: l.name === favorites ? tr(favorites) : l.name,
            count: l.songs.length,
            local: true,
            has: l.songs.some((s) => sameTrack(s, saveTrack)),
          }))}
          pick={({ id }, from) => keepOn(String(id), from)}
          create={keepOn}
          close={() => setSaveTrack(undefined)}
        />
      )}
      <TwinQuestion ready={!standby && !!live?.playing && !!tune} />
      {desk.open && <WebDesk source={source} media={media} title={title} />}
      <More open={more} rows={sheetRows} close={() => unfold(false)} />
      {arc && immersive && (
        <Arc
          track={{
            seed: source + ':' + title + ':' + (media?.artist || ''),
            cover: media?.artwork || './0.jpg',
            title,
            artist: media?.artist || host,
            source,
            grade: 'WEB',
            playing: !!media?.playing,
            position: at,
            duration,
            can: {
              prev: !!media?.previous,
              toggle: !!media?.toggle,
              next: !!media?.next,
            },
            film: twin && {
              // a sample begins somewhere in the song
              key:
                source + ':' + tune + ':' + twin.mv + (sample ? ':sample' : ''),
              load: () =>
                window.media.twin('mv', {
                  ...twin,
                  height: Number(choice('mv-size')),
                }),
              follow: (known, fit) =>
                chase(
                  hearing,
                  song,
                  {
                    key: twin.source + ':' + twin.mv,
                    sound: () => window.media.twin('sound', twin),
                  },
                  known,
                  fit,
                ),
            },
          }}
          time={() => (standby ? at : song.at())}
          seek={(to) => command('seek', to)}
          prev={() => command('previous')}
          toggle={() => command('toggle')}
          next={() => command('next')}
          wheel={wheel}
          exit={() => setArc(false)}
        />
      )}
    </>
  )
}
