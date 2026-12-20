import { useRef, useState, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import {
  Decode,
  Finder,
  FxSwitch,
  Handshake,
  Item,
  Key,
  Link,
  Meter,
  MvMark,
  Plate,
  Relink,
  Seek,
  Tally,
  Title,
  channels,
  clock,
  hash,
  hex,
  pad,
  paintChannel,
  Seam,
  useRingView,
  Swap,
  useSheet,
} from './frame'
import {
  AudioLines,
  FileAudio,
  Library,
  Link2,
  Pause,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
  Waypoints,
  X,
} from 'lucide-react'
import './relay.css'
import { Like, SleepTimer, useStoredLists } from './Listening'
import type { Video, Wanted } from './twin'
import { Recent, useHistory, type RecentTrack } from './Recent'
import {
  WebPlayer,
  PlatformSelect,
  platforms,
  type Connection,
  type WebEvent,
  type Platform,
} from './WebPlayer'
import { Lyrics, useLyricLine } from './Lyrics'
import { Arc, type ArcTrack } from './arc'
import { ear, overhear } from './pulse'
import { DeskLyrics, DeskSwitch, useDesk, useDeskFeed } from './desk'
import {
  Cloud,
  names,
  charts,
  type Source,
  Cover,
  Credits,
  qualities,
  type List,
  type Page,
  type CloudApi,
  type Song,
} from './Cloud'

type Track = {
  cloudId?: number
  song?: Song
  title: string
  artist: string
  src: string
  cover: number
  duration: number
  source: string
}
type Session = { source: string; title: string; artist: string }
declare global {
  interface Window {
    media: {
      connection: (
        action: 'select' | 'status',
        next?: Platform,
      ) => Promise<Connection>
      webControl: (
        key: Platform,
        command: string,
        ...values: (number | string)[]
      ) => void
      onConnection: (fn: (state: WebEvent) => void) => () => void
      /** how loud the web player is, about 60 times a second while asked for */
      onLevel: (fn: (level: number) => void) => () => void
      /** the sound of a web player: the number of its first sample, and these */
      onSound: (fn: (at: number, pcm: Float32Array) => void) => () => void
      twin: {
        (action: 'find', song: Wanted): Promise<Video | null>
        (
          action: 'mv',
          video: Video,
        ): Promise<{ url?: string; spare?: string; height?: number }>
        (action: 'sound', video: Video): Promise<Uint8Array | null>
      }
      qq: CloudApi
      cloud: CloudApi
      session: (action: string) => Promise<Session | null>
    }
  }
}

const demos = ['Drift', 'Afterburn', 'Low Orbit'].map((title, i) => ({
  title,
  artist: 'Signal Research',
  src: './' + i + '.wav',
  cover: i,
  duration: [38.4, 32, 42.67][i],
  source: '内置试听',
}))
const codes: Record<string, string> = {
  standard: 'STD',
  higher: 'HQ',
  exhigh: 'EXH',
  lossless: 'SQ',
  hires: 'HR',
}
const kinds: Record<string, string> = {
  内置试听: 'DEMO',
  本地音乐: 'FILE',
  网络直链: 'URL',
}
const time = clock

/** 沉浸模式 for the local player: adds the line being sung to the wall. */
function LocalArc({
  track,
  source,
  ...rest
}: {
  track: ArcTrack
  source: Source
  id?: number
  time: () => number
  seek?: (ratio: number) => void
  prev: () => void
  toggle: () => void
  next: () => void
  exit: () => void
}) {
  const line = useLyricLine(
    rest.id ? source : undefined,
    rest.id,
    track.position,
  )
  return (
    <Arc
      track={{ ...track, line: line?.text, sub: line?.translation }}
      {...rest}
    />
  )
}

/** 桌面歌词 for the local player: feeds the line being sung, else the title. */
function LocalDesk({
  source,
  id,
  seed,
  title,
  artist,
  position,
  playing,
  ready,
}: {
  source: Source
  id?: number
  seed: string
  title: string
  artist: string
  position: number
  playing: boolean
  ready: boolean
}) {
  const line = useLyricLine(id ? source : undefined, id, position)
  const station = channels[source]
  useDeskFeed(true, {
    key: seed + '|' + (line ? line.at : 'title'),
    text: line?.text || title,
    sub: line ? line.translation || '' : artist,
    title,
    artist,
    node: station.node,
    code: station.code,
    color: station.color,
    on: station.on,
    playing,
    can: { prev: ready, toggle: ready, next: ready },
  })
  return null
}

function SystemPanel({ connect }: { connect: (next: Platform) => void }) {
  const [info, setInfo] = useState('读取中…')
  const [busy, setBusy] = useState(false)
  async function run(action: string) {
    setBusy(true)
    try {
      const data = await window.media.session(action)
      setInfo(
        data
          ? [data.source, data.title, data.artist].filter(Boolean).join(' · ')
          : '未检测到媒体会话',
      )
    } catch {
      setInfo('无法读取会话或播放器不支持此操作')
    } finally {
      setBusy(false)
    }
  }
  useEffect(() => {
    void run('read')
  }, [])
  return (
    <>
      <h3>Windows 当前媒体会话</h3>
      <p>{info}</p>
      <div className="remote">
        {['previous', 'toggle', 'next', 'read'].map((action, i) => (
          <button key={action} disabled={busy} onClick={() => run(action)}>
            {[<SkipBack />, <Play />, <SkipForward />, <RefreshCw />][i]}
            {['上一首', '播放 / 暂停', '下一首', '刷新'][i]}
          </button>
        ))}
      </div>
      <p>指令发送到 Windows 当前选中的播放器，切换应用后请先刷新。</p>
      <h3>账号通道</h3>
      <p>切换平台将停止当前播放并载入该平台的队列。</p>
      {(Object.keys(platforms) as Platform[]).map((key) => (
        <button key={key} className="platform" onClick={() => connect(key)}>
          {platforms[key]}{' '}
          <span>
            {key === 'apple' || key === 'spotify'
              ? '官方播放器'
              : '登录 / 歌单'}{' '}
            →
          </span>
        </button>
      ))}
    </>
  )
}

function App() {
  const [connection, setConnection] = useState<Connection>()
  const [openLibrary, setOpenLibrary] = useState(false)
  const [problem, setProblem] = useState('')
  const pending = useRef(false)
  const [start] = useState<Platform>(() => {
    const saved = localStorage.getItem('source') || 'cloud'
    return Object.hasOwn(platforms, saved) ? (saved as Platform) : 'cloud'
  })
  async function switchTo(key: Platform, library = false) {
    if (pending.current) return
    pending.current = true
    setProblem('')
    try {
      const state = await window.media.connection('select', key)
      localStorage.setItem('source', key)
      setOpenLibrary(library)
      setConnection(state)
    } catch {
      setProblem('切换未完成，请重试。')
    } finally {
      pending.current = false
    }
  }
  useEffect(() => {
    paintChannel(start)
    void switchTo(start, false)
  }, [])
  // A node change repaints the faction colour and breaks the window into cells of it.
  const first = useRef<Platform | undefined>(undefined)
  const active = connection?.active
  useEffect(() => {
    if (active) paintChannel(active)
    if (active && !first.current) first.current = active
  }, [active])
  const handshake = <Handshake source={start} />
  if (!connection)
    return (
      <>
        {handshake}
        <div className="waiting boot-wait">
          {problem ? (
            <button onClick={() => switchTo('cloud')}>
              {problem} 点击重试
            </button>
          ) : (
            <span className="linking">
              <Link />
              正在载入音乐平台…
            </span>
          )}
        </div>
      </>
    )
  const source = connection.active
  return (
    <>
      {handshake}
      {first.current && first.current !== source && (
        <Relink key={source} seed={hash(source)} />
      )}
      {problem && (
        <button
          className="connection-error"
          role="alert"
          onClick={() => setProblem('')}
        >
          {problem} ×
        </button>
      )}
      {source === 'spotify' || source === 'apple' ? (
        <WebPlayer
          key={source}
          source={source}
          change={switchTo}
          retry={() => switchTo(source)}
        />
      ) : (
        <Player
          key={source}
          source={source}
          switchTo={switchTo}
          openLibrary={openLibrary}
        />
      )}
    </>
  )
}
function Recommendations({
  source,
  linked,
  play,
}: {
  source: Source
  linked: boolean
  play: (songs: Song[], index: number) => void
}) {
  const [lists, setLists] = useState<{ id: number; name: string }[]>([])
  const [selected, choose] = useState<number>()
  const [revision, refresh] = useState(0)
  const [songs, setSongs] = useState<Song[]>([])
  const [status, setStatus] = useState('正在读取推荐…')
  useEffect(() => {
    let stale = false
    const api = window.media[source]
    async function load() {
      if (selected) return api('recommendSongs', selected)
      const feed = await api('recommend')
      if (stale) return []
      setLists(feed.lists)
      return feed.lists.length
        ? api('recommendSongs', feed.lists[0].id)
        : feed.songs
    }
    setSongs([])
    setStatus('正在读取推荐…')
    load()
      .then((rows) => {
        if (stale) return
        setSongs(rows)
        setStatus(rows.length ? '' : '平台暂未提供推荐，请稍后刷新。')
      })
      .catch(() => {
        if (!stale) setStatus('读取推荐失败，请刷新或检查登录状态。')
      })
    return () => {
      stale = true
    }
  }, [source, selected, revision])
  return (
    <>
      <div className="caption">
        <span>
          {channels[source].short} · {source === 'qq' ? '推荐歌单' : '每日推荐'}
          {!linked && ' · 公开'}
        </span>
        {lists.length > 0 && (
          <select
            aria-label="推荐歌单"
            value={selected ?? lists[0].id}
            onChange={(e) => choose(+e.target.value)}
          >
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        )}
        <small>{pad(songs.length)} 首</small>
        <button
          onClick={() => {
            choose(undefined)
            refresh((n) => n + 1)
          }}
        >
          刷新
        </button>
      </div>
      <div className="list" key={selected ?? revision}>
        {status && <p role="status">{status}</p>}
        {songs.map((song, i) => (
          <button
            key={i}
            style={{ '--i': Math.min(i, 24) } as React.CSSProperties}
            onClick={() => play(songs, i)}
          >
            {pad(i + 1)}
            <div>
              <b>{song.title}</b>
              {song.mv && <MvMark />}
              <small>{song.artist}</small>
            </div>
            {song.vip ? 'VIP' : time(song.duration)}
          </button>
        ))}
      </div>
    </>
  )
}
function fade(player: HTMLAudioElement, volume: number) {
  const length = player.duration || Infinity
  const edge = Math.min(player.currentTime, length - player.currentTime)
  const gain = Math.min(1, Math.max(0, edge) / Math.min(3, length / 2))
  player.volume = volume * gain
}

function Player({
  source,
  switchTo,
  openLibrary,
}: {
  source: Source
  switchTo: (s: Platform, library?: boolean) => void
  openLibrary: boolean
}) {
  const api = window.media[source]
  const qq = source === 'qq'
  const qualityKey = qq ? 'qq-quality' : 'quality'
  const label = names[source]
  const audio = useRef<HTMLAudioElement>(null)
  const dialog = useRef<HTMLDialogElement>(null)
  const [panel, setPanel] = useState('添加音频')
  const history = useHistory(source)
  const last = history.initial
  const queueKey = source + '-queue'
  const [tracks, setTracks] = useState<Track[]>(() => {
    if (!last?.song) return demos
    const current = { ...last.song, duration: last.duration }
    try {
      const queue: Song[] = JSON.parse(localStorage.getItem(queueKey) || '[]')
      const i = queue.findIndex((s) => s.id === current.id)
      if (i >= 0) {
        queue[i] = current
        return cloudTracks(queue)
      }
    } catch {}
    return cloudTracks([current])
  })
  const [index, setIndex] = useState(() =>
    last?.song
      ? tracks.findIndex((t) => t.cloudId === last.song!.id)
      : (last?.demo ?? 0),
  )
  const active = useRef<Track | undefined>(undefined)
  const [playing, setPlaying] = useState(false)
  const [position, setPosition] = useState(last?.position ?? 0)
  const previousVolume = useRef(0.65)
  const [volume, setVolume] = useState(0.65)
  const [repeat, setRepeat] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState(false)
  const track = tracks[index]
  const [library, browse] = useState<{ page?: Page; save?: Song } | undefined>(
    openLibrary ? {} : undefined,
  )
  const [sheet, setSheet] = useSheet()
  const [linked, setLinked] = useState(false)
  const [local, persist] = useStoredLists<List>(
    qq ? 'qq-playlists' : 'playlists',
  )
  const [likes, setLikes] = useState<{ id: number; ids: Set<number> }>()
  const hearts = local.find((l) => l.id === 0)?.songs || []
  const saved = hearts.some((s) => s.id === track.cloudId)
  function localHeart(song: Song) {
    const songs = saved
      ? hearts.filter((s) => s.id !== song.id)
      : [song, ...hearts]
    const list = {
      id: 0,
      name: '本机喜欢',
      special: true,
      own: true,
      songs,
      count: songs.length,
      cover: songs[0]?.cover,
    }
    persist([...local.filter((l) => l.id !== 0), list])
  }
  async function refreshLikes(
    lists: List[],
    loadedId?: number,
    loaded?: Song[],
  ) {
    const list = lists.find(
      (l) => l.special && l.own && (!qq || l.dirId === 201),
    )
    if (!list) return setLikes(undefined)
    const songs =
      loadedId === list.id && loaded
        ? loaded
        : list.count
          ? await api('songs', list.id)
          : []
    setLikes({ id: list.id, ids: new Set(songs.map((s) => s.id)) })
  }
  async function changeHeart(song: Song) {
    if (!likes) return
    const liked = likes.ids.has(song.id)
    const result = await api('edit', likes.id, {
      op: liked ? 'del' : 'add',
      track: song.id,
    })
    if (result.error) throw Error(result.error)
    const ids = new Set((await api('songs', likes.id)).map((s) => s.id))
    if (ids.has(song.id) === liked) throw Error('Unconfirmed')
    setLikes((old) => (old?.id === likes.id ? { id: likes.id, ids } : old))
  }
  const [quality, setQuality] = useState(
    localStorage.getItem(qualityKey) || 'standard',
  )
  const [actual, setActual] = useState('')
  const request = useRef(0)
  const [searchId, nextSearch] = useState(0)
  const [keyword, setKeyword] = useState('')
  const [loadingHome, setLoadingHome] = useState(!last)
  const [arc, setArc] = useState(false)
  const desk = useDesk({
    prev: () => !loadingHome && select(index - 1),
    toggle: () => toggle(),
    next: () => !loadingHome && select(index + 1),
  })
  function remember(player: HTMLAudioElement, force = false) {
    const item = active.current
    if (!item || !Number.isFinite(player.duration)) return
    const demo = demos.findIndex((d) => d.src === item.src)
    if (!item.song && demo < 0) return
    history.record(
      {
        title: item.title,
        artist: item.artist,
        song: item.song,
        demo: demo >= 0 ? demo : undefined,
        duration: player.duration,
        position: player.ended ? 0 : player.currentTime,
      },
      force,
    )
  }
  function detach(player: HTMLAudioElement) {
    remember(player, true)
    active.current = undefined
  }
  useEffect(() => {
    const token = request.current
    const player = audio.current!
    const save = () => remember(player, true)
    window.addEventListener('pagehide', save)
    api('lists')
      .catch((error) => {
        if (!qq) throw error
        return []
      })
      .then((lists) => {
        if (last) return refreshLikes(lists || [])
        if ((lists || qq) && request.current === token)
          return loadHome(lists || [], false)
      })
      .catch(() => {
        if (request.current === token)
          setError('无法加载' + label + '首页，请检查网络或重新登录')
      })
      .finally(() => setLoadingHome(false))
    return () => {
      ++request.current
      window.removeEventListener('pagehide', save)
      detach(player)
      player.pause()
      player.removeAttribute('src')
      player.load()
    }
  }, [])
  // the ring moves to what is playing
  useEffect(() => overhear(ear(audio.current!)), [])
  // whose account is connected: its mark stands on the seam
  useEffect(() => {
    let here = true
    api('account')
      .then((user) => here && setLinked(!!user))
      .catch(() => {})
    return () => {
      here = false
    }
  }, [])
  useEffect(() => {
    const player = audio.current!
    if (volume) previousVolume.current = volume
    fade(player, volume)
    if (!playing) return
    const timer = setInterval(() => fade(player, volume), 40)
    return () => clearInterval(timer)
  }, [volume, playing])
  useEffect(() => {
    if (
      !track.song ||
      active.current?.cloudId !== track.cloudId ||
      !history.list().length
    )
      return
    const start = Math.max(0, index - 49)
    const songs = tracks
      .slice(start, start + 100)
      .map((t) => t.song)
      .filter(Boolean)
    try {
      localStorage.setItem(queueKey, JSON.stringify(songs))
    } catch {}
  }, [tracks, playing, index])
  function play() {
    history.started()
    ++request.current
    setError('')
    fade(audio.current!, volume)
    audio.current!.play().catch((e) => {
      if (e.name !== 'AbortError') setError('播放失败，请检查音频格式或链接')
    })
  }
  function toggle() {
    if (loadingHome) return
    if (!audio.current!.hasAttribute('src') || audio.current!.error) {
      void select(index, tracks, quality, false, position)
      return
    }
    if (audio.current!.paused) play()
    else audio.current!.pause()
  }
  async function select(
    i: number,
    list = tracks,
    level = quality,
    changing = false,
    start = 0,
  ) {
    setLoadingHome(false)
    const token = ++request.current
    const next = (i + list.length) % list.length
    setIndex(next)
    if (!changing) {
      setPosition(start)
      setActual('')
    }
    const item = list[next]
    const player = audio.current!
    if (!changing) detach(player)
    if (item.cloudId) {
      if (!changing) {
        player.removeAttribute('src')
        player.load()
        setPlaying(false)
      }
      setError('正在获取' + label + '音源…')
      try {
        const result = await api('stream', item.cloudId, level, {
          mid: item.song?.mid,
          mediaMid: item.song?.mediaMid,
        })
        if (token !== request.current) return
        if (!result.url) {
          setError(result.error || '歌曲不可用')
          return
        }
        const resume = changing && player.hasAttribute('src')
        const paused = resume && player.paused
        const at = resume ? player.currentTime : start
        player.src = result.url
        if (at) player.currentTime = at
        setActual(
          [
            result.level && qualities[result.level],
            result.br && Math.round(result.br / 1000) + ' kbps',
          ]
            .filter(Boolean)
            .join(' · '),
        )
        setError('')
        if (paused) return
      } catch {
        if (token === request.current)
          setError('获取' + label + '音源失败，请重试')
        return
      }
    } else {
      player.src = item.src
      if (start) player.currentTime = start
    }
    play()
  }
  function playRecent(row: RecentTrack) {
    let list = tracks
    let i = list.findIndex((t) =>
      row.song ? t.cloudId === row.song.id : t.src === demos[row.demo!].src,
    )
    if (i < 0) {
      list = row.song
        ? cloudTracks(history.list().flatMap((r) => r.song || []))
        : demos
      i = row.song
        ? list.findIndex((t) => t.cloudId === row.song!.id)
        : row.demo!
      setTracks(list)
    }
    void select(i, list, quality, false, row.position)
  }
  function logout() {
    ++request.current
    setLinked(false)
    setLikes(undefined)
    const local = tracks.filter((t) => !t.cloudId)
    const remaining = local.length ? local : demos
    setTracks(remaining)
    if (track.cloudId) {
      detach(audio.current!)
      audio.current!.src = remaining[0].src
      setIndex(0)
      setPlaying(false)
      setPosition(0)
      setError('')
    } else setIndex(remaining.indexOf(track))
    if (qq)
      void loadHome([], false).catch(() =>
        setError('暂时无法加载 QQ 音乐热歌榜'),
      )
  }
  function cloudTracks(songs: Song[]): Track[] {
    return songs.map((song) => ({
      title: song.title,
      artist: song.artist,
      cloudId: song.id,
      song,
      cover: 1,
      source: label,
      duration: song.duration,
      src: '',
    }))
  }
  async function loadHome(lists: List[], afterLogin = true) {
    if (!audio.current) return
    const token = afterLogin ? ++request.current : request.current
    const list =
      lists.find((l) => l.special && l.own && l.count > 0) ||
      lists.find((l) => l.own && l.count > 0) ||
      lists.find((l) => l.count > 0)
    const songs = await api('songs', list?.id || charts[source])
    if (token !== request.current) return
    await refreshLikes(lists, list?.id, songs)
    if (token !== request.current) return
    if (!songs.length) throw Error('Empty playlist')
    const player = audio.current!
    detach(player)
    player.removeAttribute('src')
    player.load()
    setPlaying(false)
    setPosition(0)
    setActual('')
    setError('')
    setTracks(cloudTracks(songs))
    setIndex(0)
    if (afterLogin) {
      setLinked(true)
      browse(undefined)
    }
  }
  function playCloud(songs: Song[], start = 0) {
    if (!audio.current) return
    const list = cloudTracks(songs)
    if (!list.length) return
    browse(undefined)
    setTracks(list)
    void select(start, list)
  }
  function enqueue(song: Song, next: boolean) {
    if (loadingHome) ++request.current
    setLoadingHome(false)
    const list = tracks.slice()
    list.splice(next ? index + 1 : list.length, 0, ...cloudTracks([song]))
    setTracks(list)
    if (next) setRepeat(false)
  }
  function shuffle() {
    const list = tracks.filter((_, i) => i !== index)
    const original = list.slice()
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[list[i], list[j]] = [list[j], list[i]]
    }
    if (list.every((t, i) => t === original[i])) list.reverse()
    list.splice(index, 0, track)
    setTracks(list)
    setRepeat(false)
  }
  function add(items: Track[]) {
    if (!items.length) return
    browse(undefined)
    const list = tracks.concat(items)
    setTracks(list)
    if (dialog.current?.open) dialog.current.close()
    select(tracks.length, list)
  }
  function open(name: string) {
    setInvalid(false)
    setPanel(name)
    dialog.current!.showModal()
  }
  const trackKey =
    index + ':' + (track.cloudId ?? track.src) + ':' + track.title
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.code === 'Space' &&
        !dialog.current?.open &&
        !document.querySelector('dialog[open]:not(.arc)') &&
        !(
          e.target instanceof HTMLElement &&
          e.target.closest('button,input,select')
        )
      ) {
        e.preventDefault()
        if (!e.repeat) toggle()
      }
      if (
        e.code === 'KeyF' &&
        !e.repeat &&
        !e.ctrlKey &&
        !e.altKey &&
        !e.metaKey &&
        !arc &&
        !loadingHome &&
        !document.querySelector('dialog[open]') &&
        !(
          e.target instanceof HTMLElement &&
          e.target.closest('input,select,textarea')
        )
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
        !(
          e.target instanceof HTMLElement &&
          e.target.closest('input,select,textarea')
        )
      ) {
        e.preventDefault()
        desk.set(!desk.open)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const ring = useRingView()
  const sung = useLyricLine(
    ring.open && track.song ? source : undefined,
    track.song?.id,
    position,
  )
  const station = channels[source]
  const cover = track.song
    ? track.song.cover
      ? track.song.cover.includes('.music.126.net/')
        ? track.song.cover.split('?')[0] + '?param=480y480'
        : track.song.cover
      : './1.jpg'
    : './' + track.cover + '.jpg'
  const grade = track.song
    ? codes[quality] || 'STD'
    : kinds[track.source] || 'LOCAL'
  // two controls that stand in the deck, and in the ring's strip while that is
  // open (the deck is gone then)
  const loop = (
    <button className="mode" onClick={() => setRepeat(!repeat)}>
      {repeat ? <Repeat1 /> : <Repeat />}
      {repeat ? '单曲循环' : '列表循环'}
    </button>
  )
  const loud = (
    <div className="volume">
      <button
        aria-label="静音切换"
        onClick={() => setVolume(volume ? 0 : previousVolume.current)}
      >
        {volume ? <Volume2 /> : <VolumeX />}
      </button>
      <Meter level={volume}>
        <input
          aria-label="音量"
          type="range"
          value={volume}
          max="1"
          step=".01"
          onChange={(e) => setVolume(+e.target.value)}
        />
      </Meter>
      <b className="level">{pad(Math.round(volume * 100), 3)}</b>
    </div>
  )
  const ready = !loadingHome
  const still = !!(track.song && !actual) || !Number.isFinite(track.duration)
  const jump = (to: number) =>
    setPosition((audio.current!.currentTime = to * track.duration))
  const video = track.song?.mv ? track.song : undefined
  // a track without lyrics shows the queue in their place
  const shown = sheet === 'lyrics' && !track.song ? 'queue' : sheet
  return (
    <>
      <audio
        ref={audio}
        src={last ? undefined : demos[0].src}
        loop={repeat}
        onPlaying={(e) => {
          active.current = track
          setPlaying(true)
          fade(e.currentTarget, volume)
          remember(e.currentTarget, true)
        }}
        onPause={(e) => {
          remember(e.currentTarget, true)
          setPlaying(false)
        }}
        onSeeked={(e) => {
          fade(e.currentTarget, volume)
          remember(e.currentTarget, true)
        }}
        onError={() => setError('无法加载音频，请检查格式或链接')}
        onTimeUpdate={(e) => {
          if (!e.currentTarget.readyState) return
          setPosition(e.currentTarget.currentTime)
          remember(e.currentTarget)
        }}
        onDurationChange={(e) => {
          const duration = e.currentTarget.duration
          if (!Number.isNaN(duration))
            setTracks((old) =>
              old.map((t, i) => (i === index ? { ...t, duration } : t)),
            )
        }}
        onEnded={() => select(index + 1)}
      />
      <header className={'topbar' + (playing ? ' live' : '')}>
        <Finder
          value={keyword}
          change={setKeyword}
          hint="歌曲、歌手、专辑、歌单"
          action={qq ? '搜索QQ音乐' : '搜索网易云'}
          submit={() => {
            nextSearch((n) => n + 1)
            browse({
              page: {
                type: 'search',
                keyword: keyword.trim(),
                kind: 'song',
                offset: 0,
              },
            })
          }}
        />
      </header>
      <aside className="rail">
        <div className="rail-head" aria-hidden="true">
          中继<small>RELAY</small>
        </div>
        <button
          className={!library ? 'active' : ''}
          onClick={() => (library ? browse(undefined) : setSheet(''))}
        >
          <Item n="01" icon={<Radio />}>
            播放台
          </Item>
        </button>
        <button
          className={library ? 'active' : ''}
          aria-label={label}
          onClick={() => browse({})}
        >
          <Item n="02" icon={<Library />}>
            音乐库
          </Item>
        </button>
        <button onClick={() => open('音源通道')}>
          <Item n="03" icon={<Waypoints />}>
            音源通道
          </Item>
        </button>
        <button className="add" onClick={() => open('添加音频')}>
          <Item n="04" icon={<FileAudio />} tab={<Plus />}>
            添加音频
          </Item>
        </button>
        <Swap>
          <PlatformSelect value={source} change={switchTo} />
        </Swap>
      </aside>
      <Seam seed={trackKey} linked={linked ? source : undefined} />
      {library ? (
        <Cloud
          key={library.page?.type === 'search' ? searchId : 'library'}
          source={source}
          connected={loadHome}
          local={local}
          persist={persist}
          refreshLikes={refreshLikes}
          enqueue={enqueue}
          initial={library.page}
          save={library.save}
          play={playCloud}
          logout={logout}
          close={() => browse(undefined)}
        />
      ) : loadingHome ? (
        <div className="waiting">
          <span className="linking">
            <Link />
            正在连接{label}…
          </span>
        </div>
      ) : (
        <main className={'bay' + (shown ? ' open' : '')}>
          <section className="stage">
            <Title key={'h' + trackKey} text={track.title}>
              {track.song && (
                <span className="quality">
                  <select
                    aria-label="音质"
                    value={quality}
                    onChange={(e) => {
                      const value = e.target.value
                      setQuality(value)
                      localStorage.setItem(qualityKey, value)
                      if (audio.current?.hasAttribute('src'))
                        void select(index, tracks, value, true)
                    }}
                  >
                    {Object.entries(qualities)
                      .filter(([v]) => !qq || !['hires', 'higher'].includes(v))
                      .map(([v, label]) => (
                        <option key={v} value={v}>
                          {label}
                        </option>
                      ))}
                  </select>
                  <small>{actual && '实际 ' + actual}</small>
                </span>
              )}
            </Title>
            <div className="meta">
              {track.song ? (
                <>
                  <Credits
                    song={track.song}
                    visit={(page) => browse({ page })}
                    artistsOnly
                  />
                  <Like
                    key={track.song.id}
                    platform={label}
                    liked={likes?.ids.has(track.song.id)}
                    change={() => changeHeart(track.song!)}
                    local={saved}
                    save={() => localHeart(track.song!)}
                  />
                  <button
                    className="keep"
                    aria-label="加入歌单"
                    title="加入歌单"
                    onClick={() => browse({ save: track.song })}
                  >
                    <Plus />
                  </button>
                </>
              ) : (
                <div className="artist">{track.artist}</div>
              )}
            </div>
            <Tally
              recent={
                <Recent history={history} label={label} play={playRecent} />
              }
              seed={trackKey}
              no={pad(index + 1)}
              total={tracks.length}
              playing={playing}
              queue={{
                open: shown === 'queue',
                toggle: () => setSheet(shown === 'queue' ? '' : 'queue'),
              }}
              recommend={{
                open: shown === 'recommend',
                toggle: () =>
                  setSheet(shown === 'recommend' ? '' : 'recommend'),
              }}
              lyrics={
                track.song && {
                  open: shown === 'lyrics',
                  toggle: () => setSheet(shown === 'lyrics' ? '' : 'lyrics'),
                }
              }
            />
          </section>
          {shown && (
            <section className="manifest" key={shown}>
              {shown === 'recommend' ? (
                <Recommendations
                  source={source}
                  linked={linked}
                  play={(songs, i) => {
                    playCloud(songs, i)
                    setSheet('queue')
                  }}
                />
              ) : track.song && shown === 'lyrics' ? (
                <Lyrics
                  source={source}
                  key={track.song.id}
                  id={track.song.id}
                  time={position}
                  seek={(n) => {
                    if (audio.current!.readyState)
                      setPosition((audio.current!.currentTime = n))
                  }}
                />
              ) : (
                <>
                  <div className="caption">
                    <span>播放队列</span>
                    <small>{tracks.length} 首</small>
                    <button disabled={tracks.length < 3} onClick={shuffle}>
                      <Shuffle size={13} /> 打乱队列
                    </button>
                  </div>
                  <div className="list">
                    {tracks.map((t, i) => (
                      <button
                        key={i}
                        className={index === i ? 'active' : ''}
                        style={
                          { '--i': Math.min(i, 24) } as React.CSSProperties
                        }
                        onClick={() => (i === index ? toggle() : select(i))}
                      >
                        {pad(i + 1)}
                        {t.song ? (
                          <Cover url={t.song.cover} />
                        ) : (
                          <img src={'./' + t.cover + '.jpg'} alt="" />
                        )}
                        <div>
                          <b>{t.title}</b>
                          {t.song?.mv && <MvMark />}
                          <small>{t.artist}</small>
                        </div>
                        {t.duration ? time(t.duration) : '--:--'}
                        {i === index && (
                          <span className="now" aria-hidden="true">
                            <AudioLines />
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </>
              )}
            </section>
          )}
        </main>
      )}
      <Plate
        seed={trackKey}
        playing={playing}
        position={position}
        duration={track.duration}
        title={track.title}
        artist={track.artist}
        line={
          sung && {
            key: trackKey + '|' + sung.at,
            text: sung.text,
            sub: sung.translation,
          }
        }
        dial={{
          can: { prev: ready, toggle: ready, next: ready },
          prev: () => select(index - 1),
          toggle,
          next: () => select(index + 1),
          seek: still ? undefined : jump,
        }}
        mark={
          video && (
            <button
              className="mv"
              aria-label="看 MV"
              title="这首歌有 MV，点开观看"
              disabled={loadingHome}
              onClick={() => {
                localStorage.setItem('arc-mv', 'on')
                setArc(true)
              }}
            >
              MV
            </button>
          )
        }
        tools={
          <>
            {loop}
            {loud}
          </>
        }
        codes={
          <>
            <Decode text={'TX-' + hex(hash(trackKey))} />
            <i />
            <span>
              {station.node} · {station.mhz.toFixed(1)} MHZ
            </span>
            <i />
            <Decode text={pad(index + 1) + ' / ' + pad(tracks.length)} />
          </>
        }
      >
        <section className="art" key={'a' + trackKey}>
          {track.song ? (
            <Cover url={track.song.cover} size={1000} />
          ) : (
            <img src={'./' + track.cover + '.jpg'} alt="" />
          )}
        </section>
      </Plate>
      <footer className={'deck' + (playing ? ' live' : '')}>
        {error && <output>{error}</output>}
        <Seek ratio={position / track.duration}>
          <input
            aria-label="进度"
            type="range"
            min="0"
            step=".01"
            disabled={still || !track.duration}
            max={Number.isFinite(track.duration) ? track.duration : 0}
            value={position}
            onChange={(e) =>
              setPosition((audio.current!.currentTime = +e.target.value))
            }
          />
        </Seek>
        <div className="readout" aria-hidden="true">
          <b>{time(position)}</b>
          <small>/ {track.duration ? time(track.duration) : '--:--'}</small>
        </div>
        <div className="controls">
          <button
            disabled={loadingHome}
            aria-label="上一首"
            onClick={() => select(index - 1)}
          >
            <SkipBack />
          </button>
          <button
            disabled={loadingHome}
            className="acid play"
            aria-label={playing ? '暂停' : '播放'}
            onClick={toggle}
          >
            {playing ? <Pause /> : <Play />}
            <span className="play-label" aria-hidden="true">
              {playing ? 'PAUSE' : 'PLAY'}
            </span>
            <Key>SPACE</Key>
          </button>
          <button
            disabled={loadingHome}
            aria-label="下一首"
            onClick={() => select(index + 1)}
          >
            <SkipForward />
          </button>
        </div>
        <div className="aux">
          {loop}
          {loud}
        </div>
        <div className="cmd">
          <span className="cmd-keys" aria-hidden="true">
            <Key>SPACE</Key>
            播放 / 暂停
            <Key>/</Key>
            搜索
            <Key>O</Key>
            环盘
          </span>
          <span className="cmd-end">
            <SleepTimer
              pause={() => {
                ++request.current
                audio.current?.pause()
                setError('已定时暂停')
              }}
            />
            <DeskSwitch desk={desk} />
            <button
              className="arc-switch"
              aria-label="沉浸模式"
              disabled={loadingHome}
              onClick={() => setArc(true)}
            >
              <Key>F</Key>
              <span aria-hidden="true">沉浸</span>
            </button>
            <FxSwitch />
          </span>
        </div>
      </footer>
      {desk.open && (
        <LocalDesk
          source={source}
          id={track.song?.id}
          seed={trackKey}
          title={track.title}
          artist={track.artist}
          position={position}
          playing={playing}
          ready={!loadingHome}
        />
      )}
      {arc && (
        <LocalArc
          source={source}
          id={track.song?.id}
          track={{
            seed: trackKey,
            cover,
            title: track.title,
            artist: track.artist,
            source,
            grade,
            playing,
            position,
            duration: track.duration,
            can: {
              prev: !loadingHome,
              toggle: !loadingHome,
              next: !loadingHome,
            },
            film: video && {
              key: source + ':' + video.mv,
              load: () => api('mv', video.mv!),
              sound: (rest) =>
                api('sound', video.id, {
                  mv: video.mv!,
                  rest,
                  mid: video.mid,
                  mediaMid: video.mediaMid,
                }),
            },
          }}
          time={() =>
            audio.current?.hasAttribute('src')
              ? audio.current.currentTime
              : position
          }
          seek={still ? undefined : jump}
          prev={() => select(index - 1)}
          toggle={toggle}
          next={() => select(index + 1)}
          exit={() => setArc(false)}
        />
      )}
      <dialog
        ref={dialog}
        data-form={panel === '音源通道' ? 'REQ-03 · SOURCE' : 'REQ-04 · INGEST'}
        onClose={() => setPanel('')}
      >
        <h2>
          {panel}
          <button aria-label="关闭" onClick={() => dialog.current!.close()}>
            <Key>ESC</Key>
            <X />
          </button>
        </h2>
        {panel === '音源通道' ? (
          <SystemPanel
            connect={(next) => {
              dialog.current!.close()
              if (next === source) browse({})
              else switchTo(next, true)
            }}
          />
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault()
              try {
                const url = new URL(
                  String(new FormData(e.currentTarget).get('url')),
                )
                if (url.protocol !== 'https:' || url.username || url.password)
                  throw Error()
                add([
                  {
                    title: url.pathname.split('/').pop() || url.hostname,
                    artist: url.hostname,
                    source: '网络直链',
                    src: url.href,
                    cover: 2,
                    duration: 0,
                  },
                ])
                e.currentTarget.reset()
              } catch {
                setInvalid(true)
              }
            }}
          >
            <label>
              <FileAudio />
              选择本地音乐
              <input
                type="file"
                accept="audio/*"
                multiple
                onChange={(e) => {
                  add(
                    Array.from(e.target.files || [], (f) => ({
                      title: f.name.replace(/\.[^.]+$/, ''),
                      artist: '本地文件',
                      src: URL.createObjectURL(f),
                      cover: 1,
                      source: '本地音乐',
                      duration: 0,
                    })),
                  )
                  e.target.value = ''
                }}
              />
            </label>
            <h3>
              <Link2 />
              HTTPS 音频直链
            </h3>
            <input name="url" required placeholder="https://…/audio.mp3" />
            <p>
              {invalid
                ? '请输入不含账号密码的 HTTPS 地址'
                : '支持浏览器可解码的音频直链，分享页或歌单链接无法直接播放。'}
            </p>
            <button className="acid">加入并播放</button>
          </form>
        )}
      </dialog>
    </>
  )
}
const lyricsPage = location.hash === '#lyrics'
if (lyricsPage) {
  document.title = 'MARATONE · 桌面歌词'
  document.documentElement.classList.add('desk-page')
  document.body.style.background = 'transparent'
}
createRoot(document.getElementById('root')!).render(
  lyricsPage ? <DeskLyrics /> : <App />,
)
