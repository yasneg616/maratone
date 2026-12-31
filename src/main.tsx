import { Drawer, Head } from './drawer'
import { pullOut } from './pull'
import { tr, watchLanguage } from './language'
import { openSettings, Settings, useSettings, useTray } from './settings'
import {
  choice,
  choices,
  choose,
  metered,
  put,
  setting,
  useChoice,
  useSetting,
} from './store'
import { Opening } from './opening'
import {
  isFirst,
  looks,
  Welcome,
  welcomed,
  type Way,
  type Wish,
} from './welcome'
import type { Look } from './takeover'
import { wire } from './sound'
import { spaceTaken, typing } from './space'
import { louder, turned, useWheel } from './loud'
import { Volume } from './volume'
import { Tail } from './tail'
import { useUpdates } from './update'
import {
  memo,
  useCallback,
  useRef,
  useState,
  useEffect,
  useLayoutEffect,
} from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import {
  Decode,
  Finder,
  openFinder,
  Item,
  Key,
  Link,
  MvMark,
  Plate,
  Seek,
  Tally,
  TALL,
  Title,
  channels,
  clock,
  hash,
  hex,
  motionOn,
  pad,
  paintChannel,
  Seam,
  ringShut,
  useRingView,
  Swap,
  useNumbers,
  useSheet,
} from './frame'
import {
  ArrowLeft,
  ArrowRight,
  AudioLines,
  Ellipsis,
  FileAudio,
  Search,
  FolderPlus,
  HeartPulse,
  Library,
  Play,
  Plus,
  Radio,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Captions,
  Waypoints,
  X,
} from 'lucide-react'
import { SwapIcon, TuneIcon } from './marks'
import './relay.css'
import './tall.css'
import './sizes.css'
import './blocks'
import './calm.css'
import { More, type Row } from './more'
import { Panel, type Seen } from './panel'
import { PlaySign } from './halves'
import { Like, SleepTimer, useStoredLists } from './Listening'
import {
  notice,
  Notices,
  Picker,
  shutPicker,
  type Answer,
  type From,
} from './notice'
import type { Video, Wanted } from './twin'
import { Recent, useHistory, type RecentTrack } from './Recent'
import {
  WebPlayer,
  PlatformSelect,
  offered,
  platforms,
  type Connection,
  type WebEvent,
  type Platform,
} from './WebPlayer'
import { Lyrics, useLyricLine, type Place } from './Lyrics'
import { Arc, type ArcTrack } from './arc'
import { ear, overhear } from './pulse'
import { Acts, head } from './acts'
import { Takeover } from './takeover'
import { Beat } from './beat'
import { Queue } from './queue'
import { Queued } from './queued'
import { platter, type Platter } from './scratch'
import { mix, Order, type Mode } from './order'
import { addFolder, hasFolders } from './folders'
import { Sizer } from './sizer'
import { again } from './again'
import { AHEAD, Soon } from './soon'
import { useBreaks } from './breaks'
import { useOverlay } from './overlay'
import { usePhone, type PhoneApi, type Told } from './phone'
import { fault, unplugged } from './faults'
import { Boundary, Said } from './report'
import { followTint } from './tint'
import { followDrawing } from './gl'
import { followStill, told, untold } from './still'
import { noteSteps, step as noteStep, useStep } from './steps'
import { DeskLyrics, DeskSwitch, LEAD, useDesk, useDeskFeed } from './desk'
import { asked, linkOf } from './links'
import {
  Cloud,
  trail,
  names,
  charts,
  type Source,
  Cover,
  Credits,
  qualities,
  type LibraryApi,
  type List,
  type Page,
  type CloudApi,
  type Song,
  type Hit,
} from './Cloud'

type Track = {
  /** its place in the queue, for as long as it is in there */
  uid: number
  /** what its platform knows it by; a file of this computer has none */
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
      /** 'win32', 'darwin', 'linux' or 'android' */
      os?: string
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
          video: Video & { height?: number },
        ): Promise<{ url?: string; spare?: string; height?: number }>
        (action: 'sound', video: Video): Promise<Uint8Array | null>
      }
      qq: CloudApi
      kugou: CloudApi
      cloud: CloudApi
      session: (action: string) => Promise<Session | null>
      /** the music folders of this computer or phone */
      library?: LibraryApi
      onLibrary?: (
        fn: (state: { id: number; done: number; total: number }) => void,
      ) => () => void
      /** Android: what its notification shows */
      now?: (song: Told) => void
      /** Android: the words in the notification and over other apps */
      phone?: PhoneApi
      /** Android: whether the network costs by what goes over it */
      metered?: () => boolean
      /** what became of the page before this one, when it stopped or crashed */
      gone?: string
    }
  }
}

let places = 0
const demos: Track[] = ['Drift', 'Afterburn', 'Low Orbit'].map((title, i) => ({
  uid: ++places,
  title,
  artist: 'Signal Research',
  src: './' + i + '.wav',
  cover: i,
  duration: [38.4, 32, 42.67][i],
  source: '内置试听',
}))
function coverOf({ song, cover }: Track) {
  if (!song) return './' + cover + '.jpg'
  if (!song.cover) return './1.jpg'
  return song.cover.includes('.music.126.net/')
    ? song.cover.split('?')[0] + '?param=480y480'
    : song.cover
}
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
  song,
  ...rest
}: {
  track: ArcTrack
  source: Source
  song?: Song
  time: () => number
  seek?: (ratio: number) => void
  prev: () => void
  toggle: () => void
  next: () => void
  wheel: (e: React.WheelEvent) => void
  exit: () => void
}) {
  const line = useLyricLine(
    source,
    song,
    { time: track.position, clock: rest.time, playing: track.playing },
    0.12,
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
  song,
  seed,
  title,
  artist,
  place,
  going,
  ready,
}: {
  source: Source
  song?: Song
  seed: string
  title: string
  artist: string
  place: Place
  /** what its key shows */
  going: boolean
  ready: boolean
}) {
  const line = useLyricLine(source, song, place, LEAD)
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
    playing: going,
    can: { prev: ready, toggle: ready, next: ready },
  })
  return null
}

function SystemPanel({ connect }: { connect: (next: Platform) => void }) {
  const [info, setInfo] = useState(tr('读取中…'))
  const [busy, setBusy] = useState(false)
  async function run(action: string) {
    setBusy(true)
    try {
      const data = await window.media.session(action)
      setInfo(
        data
          ? [data.source, data.title, data.artist].filter(Boolean).join(' · ')
          : tr('未检测到媒体会话'),
      )
    } catch {
      setInfo(tr('无法读取会话或播放器不支持此操作'))
    } finally {
      setBusy(false)
    }
  }
  // only Windows lets another program ask
  const known = (window.media.os ?? 'win32') === 'win32'
  useEffect(() => {
    if (known) void run('read')
  }, [])
  return (
    <>
      {known && (
        <>
          <Head text={tr('Windows 当前媒体会话')} />
          <p>{info}</p>
          <div className="remote">
            {['previous', 'toggle', 'next', 'read'].map((action, i) => (
              <button key={action} disabled={busy} onClick={() => run(action)}>
                {[<SkipBack />, <Play />, <SkipForward />, <RefreshCw />][i]}
                {[tr('上一首'), tr('播放 / 暂停'), tr('下一首'), tr('刷新')][i]}
              </button>
            ))}
          </div>
          <p>
            {tr('指令发送到 Windows 当前选中的播放器，切换应用后请先刷新。')}
          </p>
        </>
      )}
      <Head text={tr('账号通道')} />
      <p>{tr('切换平台将停止当前播放并载入该平台的队列。')}</p>
      {offered().map((key) => (
        <button key={key} className="platform" onClick={() => connect(key)}>
          {tr(platforms[key])}{' '}
          <span>
            {key === 'apple' || key === 'spotify'
              ? tr('官方播放器')
              : tr('登录 / 歌单')}{' '}
            →
          </span>
        </button>
      ))}
    </>
  )
}

function App() {
  const [connection, setConnection] = useState<Connection>()
  const [openLibrary, setOpenLibrary] = useState<boolean | Page>(false)
  const [problem, setProblem] = useState('')
  const pending = useRef(false)
  /** the colour of the next platform, over everything while it takes over */
  const [over, setOver] = useState<{
    to: Platform
    look?: Look
    from?: DOMRect
    ready: boolean
    covered: () => void
  }>()
  /** nobody has said yet where to begin (welcome.tsx), and then what they said */
  const [first, setFirst] = useState(isFirst)
  const [awake, wake] = useState(false)
  const [wish, setWish] = useState<Wish>()
  const [start] = useState<Platform>(() => {
    const saved = localStorage.getItem('source') || 'cloud'
    return offered().find((id) => id === saved) || 'cloud'
  })
  async function switchTo(
    key: Platform,
    library: boolean | Page = false,
    way?: Way,
    from?: DOMRect,
  ) {
    if (pending.current) return
    pending.current = true
    setProblem('')
    // nothing under the colour changes before it covers everything
    const covered =
      connection &&
      (way || connection.active !== key) &&
      motionOn() &&
      !document.hidden
        ? new Promise<void>((covered) => {
            const look = way && way.to !== 'login' ? looks[way.to] : undefined
            setOver({ to: key, look, from, ready: false, covered })
            // a window that nobody sees draws nothing
            setTimeout(covered, 2500)
          })
        : undefined
    // it is on its way while the colour still runs
    const songs =
      way?.to === 'chart'
        ? window.media.cloud('songs', charts.cloud)
        : undefined
    songs?.catch(() => {})
    try {
      const [state] = await Promise.all([
        window.media.connection('select', key),
        covered,
      ])
      localStorage.setItem('source', key)
      setOpenLibrary(library)
      setConnection(state)
      if (!way) return
      welcomed()
      setFirst(false)
      await new Promise<void>((done) =>
        setWish(
          way.to === 'chart'
            ? { ...way, songs: songs!, done }
            : { ...way, done },
        ),
      )
      setWish(undefined)
    } catch (e) {
      setProblem(tr('切换未完成，请重试。') + fault('RELAY', e))
    } finally {
      pending.current = false
      setOver((o) => o && { ...o, ready: true })
    }
  }
  useTray()
  useSettings()
  useUpdates()
  useEffect(() => {
    document.documentElement.dataset.os = window.media.os
    paintChannel(start)
    void switchTo(start, false)
  }, [])
  useEffect(() => {
    if (connection) started = true
  }, [connection])
  const active = connection?.active
  useEffect(() => {
    if (active) paintChannel(active)
  }, [active])
  // another window, or a test, may have said that it is known
  useEffect(() => {
    if (!first) return
    const look = () => isFirst() || setFirst(false)
    window.addEventListener('storage', look)
    return () => window.removeEventListener('storage', look)
  }, [first])
  const opening = (
    <>
      {first && (
        <Welcome
          key="welcome"
          awake={awake}
          ready={!!connection && !over}
          choose={(way, from) =>
            void switchTo(
              way.to === 'login' ? way.platform : start,
              false,
              way,
              from,
            )
          }
          skip={() => {
            welcomed()
            setFirst(false)
          }}
        />
      )}
      <Opening key="opening" source={start} seen={() => wake(true)} />
    </>
  )
  if (!connection)
    return (
      <>
        {opening}
        <div className="waiting boot-wait">
          {problem ? (
            <button onClick={() => switchTo('cloud')}>
              <Said text={problem} /> {tr('点击重试')}
            </button>
          ) : (
            <span className="linking">
              <Link />
              {tr('正在载入音乐平台…')}
            </span>
          )}
        </div>
      </>
    )
  const source = connection.active
  return (
    <>
      {opening}
      {problem && (
        <button
          className="connection-error"
          role="alert"
          onClick={() => setProblem('')}
        >
          <Said text={problem} /> ×
        </button>
      )}
      {source === 'spotify' || source === 'apple' ? (
        <WebPlayer
          key={source}
          source={source}
          wish={wish}
          change={switchTo}
          retry={() => switchTo(source)}
        />
      ) : (
        <Player
          key={source}
          source={source}
          wish={wish}
          switchTo={switchTo}
          openLibrary={openLibrary}
        />
      )}
      <Sizer />
      {over && <Takeover {...over} done={() => setOver(undefined)} />}
    </>
  )
}
function Recommendations({
  source,
  linked,
  now,
  play,
}: {
  source: Source
  linked: boolean
  /** the song that is on */
  now?: number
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
      .catch((e) => {
        if (!stale)
          setStatus('读取推荐失败，请刷新或检查登录状态。' + fault('ENCORE', e))
      })
    return () => {
      stale = true
    }
  }, [source, selected, revision])
  return (
    <>
      <div className="caption">
        <span>
          {tr(channels[source].short)} ·{' '}
          {source === 'cloud' ? tr('每日推荐') : tr('推荐歌单')}
          {!linked && ' ' + tr('· 公开')}
        </span>
        {lists.length > 0 && (
          <select
            aria-label={tr('推荐歌单')}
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
        <small>
          {pad(songs.length)} {tr('首')}
        </small>
        <button
          onClick={() => {
            choose(undefined)
            refresh((n) => n + 1)
          }}
        >
          {tr('刷新')}
        </button>
      </div>
      <div className="list" key={selected ?? revision}>
        {status && (
          <p role="status">
            <Said text={status} report />
          </p>
        )}
        {songs.map((song, i) => (
          <button
            key={i}
            className={song.id === now ? 'active' : ''}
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
            {song.id === now && (
              <span className="now" aria-hidden="true">
                <AudioLines />
              </span>
            )}
          </button>
        ))}
      </div>
    </>
  )
}
/** A song whose length nobody has written into it: the browser guesses, and when the
    end it has guessed comes near, there is always a little more. */
const guessed = { src: '', length: 0 }
function measured({ currentSrc, currentTime, duration }: HTMLAudioElement) {
  const { length } = guessed
  if (length && duration > length && length - currentTime < 5)
    guessed.src = currentSrc
  guessed.length = duration || 0
}
function fade(player: HTMLAudioElement, volume: number) {
  if (!setting('fade')) {
    player.volume = volume
    return
  }
  const known = guessed.src !== player.currentSrc
  const length = (known && player.duration) || Infinity
  const edge = Math.min(player.currentTime, length - player.currentTime)
  const gain = Math.min(1, Math.max(0, edge) / Math.min(3, length / 2))
  player.volume = volume * gain
}
/** the volume and the repeat of last time, unless every start is to be alike */
const kept = (name: 'volume' | 'repeat') =>
  setting('keep') ? localStorage.getItem(name) : null
/** what 心动模式 plays from, by what the platform had to give */
const stations = {
  heart: '喜欢的歌和相似推荐',
  radio: '私人推荐',
  similar: '相似歌曲',
  chart: '热歌榜',
}
/** where the things of each platform are kept, and what its search is called */
const shelves = {
  cloud: {
    quality: 'quality',
    lists: 'playlists',
    albums: 'albums',
    find: '搜索网易云',
  },
  qq: {
    quality: 'qq-quality',
    lists: 'qq-playlists',
    albums: 'qq-albums',
    find: '搜索QQ音乐',
  },
  kugou: {
    quality: 'kugou-quality',
    lists: 'kugou-playlists',
    albums: 'kugou-albums',
    find: '搜索酷狗音乐',
  },
} as const
/** for so long a song waits for the network to go on by itself, in ms */
const PATIENCE = 15 * 60000
/** only the first player of a start goes on by itself, not every platform */
let started = false

function Player({
  source,
  wish,
  switchTo,
  openLibrary,
}: {
  source: Source
  /** what somebody said on the first page */
  wish?: Wish
  switchTo: (s: Platform, library?: boolean | Page) => void
  /** the library, or one page of it */
  openLibrary: boolean | Page
}) {
  const api = window.media[source]
  const shelf = shelves[source]
  const qualityKey = shelf.quality
  // a visitor hears the chart there; NetEase starts with the songs of the player
  const visitors = source !== 'cloud'
  const label = tr(names[source])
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
      ? tracks.findIndex((t) => t.song?.id === last.song!.id)
      : (last?.demo ?? 0),
  )
  const active = useRef<Track | undefined>(undefined)
  const latest = useRef({ tracks, index })
  latest.current = { tracks, index }
  const [playing, setPlaying] = useState(false)
  /** The network is gone, and the song goes on when it is back. Nothing moves, but it
      is no pause: that is what the key is for. */
  const [waiting, wait] = useState(false)
  /** The song that was chosen is on its way. That mostly takes a tenth of a second,
      so nothing stops for it and nothing is said, unless it takes its time. With
      `plays` it will be heard as soon as it is there. */
  const [coming, come] = useState<{ plays: boolean; late?: boolean }>()
  useEffect(() => {
    if (!coming || coming.late) return
    const timer = setTimeout(() => come((c) => c && { ...c, late: true }), 1000)
    return () => clearTimeout(timer)
  }, [!coming, coming?.late])
  /** what the key is for */
  const going = playing || waiting || !!coming?.plays
  /** what is seen to move */
  const live = playing || (!!coming?.plays && !coming.late)
  const [slept, sleep] = useState(false)
  const [position, setPosition] = useState(last?.position ?? 0)
  const [volume, setVolume] = useState(() => {
    const last = Number(kept('volume'))
    return last > 0 && last <= 1 ? last : 0.65
  })
  const previousVolume = useRef(volume)
  const turnUp = (by: number) => setVolume((now) => turned(now, by))
  const wheel = useWheel(turnUp)
  const fades = useSetting('fade')
  const [mode, setMode] = useState<Mode>(() => {
    const last = kept('repeat')
    return last === 'one' || last === 'shuffle' ? last : 'all'
  })
  useEffect(() => {
    // silence is for now, not for the next start
    if (volume) localStorage.setItem('volume', String(volume))
    localStorage.setItem('repeat', mode === 'heart' ? 'all' : mode)
  }, [volume, mode])
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState(false)
  const track = tracks[index]
  const [library, browse] = useState<
    | {
        page?: Page
        /** the platform's own page to sign in comes at once */
        login?: boolean
      }
    | undefined
  >(
    openLibrary
      ? { page: openLibrary === true ? undefined : openLibrary }
      : undefined,
  )
  const [sheet, setSheet] = useSheet()
  const [linked, setLinked] = useState(false)
  const [local, persist] = useStoredLists<List>(shelf.lists)
  const [albums, collect] = useStoredLists<Hit>(shelf.albums)
  const [likes, setLikes] = useState<{ id: number; ids: Set<number> }>()
  const hearts = local.find((l) => l.id === 0)?.songs || []
  const saved = hearts.some((s) => s.id === track.song?.id)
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
    return persist([...local.filter((l) => l.id !== 0), list])
  }
  /** the lists of the account, as they were read last */
  const [mine, setMine] = useState<List[]>([])
  const [reading, setReading] = useState(false)
  /** the song that is to go on a list */
  const [saving, setSaving] = useState<Song>()
  const stored = useRef(local)
  stored.current = local
  useEffect(() => {
    if (library) setSaving(undefined)
  }, [library])
  function askList(song: Song) {
    setSaving(song)
    setReading(true)
    api('lists')
      .then((lists) => setMine(lists || []))
      .catch((e) => void fault('CHORUS', e))
      .finally(() => setReading(false))
  }
  async function onAccount(
    list: List,
    song: Song,
    op: 'add' | 'del',
  ): Promise<Answer> {
    try {
      const { error } = await api('edit', list.id, { op, track: song.id })
      if (error) return { ok: false, why: tr(error) }
      const by = op === 'add' ? 1 : -1
      setMine((old) =>
        old.map((l) => (l.id === list.id ? { ...l, count: l.count + by } : l)),
      )
      // the heart beside the ＋ may stand for this very list
      if (list.special)
        api('lists')
          .then((lists) => refreshLikes(lists || []))
          .catch((e) => void fault('CHORUS', e))
      return { ok: true }
    } catch (e) {
      return {
        ok: false,
        why: tr('请求失败，请刷新核对结果后再操作。') + fault('CHORUS', e),
      }
    }
  }
  /** A list, or the name of one that is to be made. */
  function keepOn(to: List | string, from: From) {
    const song = saving!
    setSaving(undefined)
    const fresh = typeof to === 'string'
    const list: List = fresh
      ? { id: -Date.now(), name: to, own: true, count: 0, songs: [] }
      : to
    const others = () => stored.current.filter((l) => l.id !== list.id)
    const here = (on: boolean) => {
      const old = stored.current.find((l) => l.id === list.id) || list
      const rest = old.songs!.filter((s) => s.id !== song.id)
      const songs = on ? [...rest, song] : rest
      const next = {
        ...old,
        songs,
        count: songs.length,
        cover: songs[0]?.cover,
      }
      if (fresh) return persist(on ? [next, ...others()] : others())
      return persist(stored.current.map((l) => (l.id === list.id ? next : l)))
    }
    const say = (on: boolean, from?: From) =>
      notice({
        kind: 'crate',
        on,
        song: song.title,
        list: list.id === 0 ? tr(list.name) : list.name,
        count: list.count + (on ? 0 : 1),
        where: on
          ? tr('已放进歌单')
          : fresh
            ? tr('这张新歌单也删掉了')
            : tr('已从歌单拿掉'),
        sure: list.songs
          ? Promise.resolve({ ok: here(on) })
          : onAccount(list, song, on ? 'add' : 'del'),
        undo: on ? () => say(false) : undefined,
        from,
      })
    say(true, from)
  }
  async function refreshLikes(
    lists: List[],
    loadedId?: number,
    loaded?: Song[],
  ) {
    setMine(lists)
    const list = lists.find(
      (l) => l.special && l.own && (source !== 'qq' || l.dirId === 201),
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
  const quality = useChoice(qualityKey)
  // chosen under the title or in the settings: what plays changes over
  const heard = useRef(quality)
  useEffect(() => {
    if (heard.current === quality) return
    heard.current = quality
    if (track?.cloudId && audio.current?.hasAttribute('src'))
      void select(index, tracks, quality, !audio.current.error, position)
  }, [quality])
  /** what the platform has sent, which may be less than what was asked for */
  const [actual, setActual] = useState<{ level?: string; br?: number }>()
  /** this song arrives more slowly than it is played */
  const [slow, setSlow] = useState(false)
  const hushed = useRef(false)
  /** nothing moves, and somebody listens who may wonder why */
  const [wonder, setWonder] = useState(false)
  const anyway = useSetting('fx-anyway')
  useEffect(() => {
    if (playing && untold()) setWonder(true)
  }, [playing])
  useBreaks(
    audio,
    [actual?.level, actual?.br && Math.round(actual.br / 1000) + ' kbps']
      .filter(Boolean)
      .join(' '),
    () => setSlow(!hushed.current),
  )
  const request = useRef(0)
  const [searchId, nextSearch] = useState(0)
  /** where somebody was in the library */
  const [route] = useState(trail)
  const [keyword, setKeyword] = useState('')
  const [loadingHome, setLoadingHome] = useState(!last)
  const [arc, setArc] = useState(false)
  const desk = useDesk({
    prev: () => !loadingHome && step(-1),
    toggle: () => toggle(),
    next: () => !loadingHome && step(1),
    seek: (to) => {
      if (!still) setPosition((audio.current!.currentTime = to))
    },
    like: () => void heartHere(),
  })
  /** the heart of the phone's notification turns at once, and back if it failed */
  const [turning, turnHeart] = useState<{ id: number; on: boolean }>()
  const hearted =
    track?.song &&
    (turning?.id === track.song.id
      ? turning.on
      : likes
        ? likes.ids.has(track.song.id)
        : saved)
  async function heartHere() {
    const { song } = track
    if (!song || turning) return
    if (!likes) return void localHeart(song)
    turnHeart({ id: song.id, on: !hearted })
    try {
      await changeHeart(song)
    } catch (e) {
      fault('CHORUS', e)
    }
    turnHeart(undefined)
  }
  const now = track && {
    title: track.title,
    artist: track.artist,
    cover: new URL(coverOf(track), location.href).href,
    album: track.song?.album?.name || '',
    playing: going,
  }
  useOverlay(now, {
    prev: () => !loadingHome && step(-1),
    toggle: () => toggle(),
    next: () => !loadingHome && step(1),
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
    keepQueue()
  }
  /** The queue goes with the song that is kept, and never without it: the next
      start looks for the one in the other. */
  function keepQueue() {
    const { tracks, index } = latest.current
    const song = tracks[index]?.song
    if (song && active.current?.song?.id === song.id)
      history.keep(tracks, index)
  }
  function detach(player: HTMLAudioElement) {
    remember(player, true)
    active.current = undefined
  }
  // what became of the page before this one is not talked over by a home page that
  // cannot be fetched
  const came = useRef(false)
  useEffect(() => {
    if (!window.media.gone) return
    came.current = true
    setError(
      tr('页面停住了，已经重新载入，可以接着播放。') +
        fault('BLACKOUT', 'The page ' + window.media.gone, ' '),
    )
    window.media.gone = ''
  }, [])
  useEffect(() => {
    const token = request.current
    const player = audio.current!
    const save = () => remember(player, true)
    window.addEventListener('pagehide', save)
    const count = tracks.length
    let here = true
    let tries = 0
    let said = ''
    let callOff = () => {}
    /** The start page. Without a network it comes by itself when there is one,
        unless something else has been put on since. */
    function home() {
      api('lists')
        .catch((error) => {
          if (!visitors || unplugged(error)) throw error
          return []
        })
        .then((lists) => {
          if (last) return refreshLikes(lists || [])
          const free =
            request.current === token && latest.current.tracks.length === count
          if ((lists || visitors) && free) return loadHome(lists || [], false)
        })
        .then(() => {
          if (!here || !tries) return
          setError((now) => (now === said ? '' : now))
          who()
        })
        .catch((error) => {
          const offline =
            !navigator.onLine || /INTERNET_DISCONNECTED/.test(String(error))
          const code = fault('ENCORE', error)
          if (!here) return
          if (!tries && request.current === token && !came.current) {
            said = offline
              ? tr('现在没有网络，只能播放本机的音乐。')
              : tr('无法加载') + label + tr('首页，请检查网络或重新登录') + code
            setError(said)
          }
          if (unplugged(error)) callOff = again(home, tries++)
        })
        .finally(() => setLoadingHome(false))
    }
    home()
    return () => {
      here = false
      callOff()
      cut.off()
      soon.clear()
      ++request.current
      window.removeEventListener('pagehide', save)
      detach(player)
      player.pause()
      player.removeAttribute('src')
      player.load()
    }
  }, [])
  // the ring moves to what is playing
  const [record, setRecord] = useState<Platter>()
  useEffect(() => {
    const free = wire(audio.current!)
    const near = ear(audio.current!)
    setRecord(platter(audio.current!, near.last))
    const deaf = overhear(near)
    return () => {
      deaf()
      free()
    }
  }, [])
  useEffect(() => {
    if (!started && last && setting('autoplay')) toggle()
  }, [])
  // whose account is connected: its mark stands on the seam
  function who() {
    api('account')
      .then((user) => audio.current && setLinked(!!user))
      .catch(() => {})
  }
  useEffect(who, [])
  useEffect(() => {
    const player = audio.current!
    if (volume) previousVolume.current = volume
    fade(player, volume)
    if (!playing || !fades) return
    const timer = setInterval(() => fade(player, volume), 40)
    return () => clearInterval(timer)
  }, [volume, playing, fades])
  useEffect(keepQueue, [tracks, playing, index])
  function play() {
    history.started()
    const mine = ++request.current
    setError('')
    sleep(false)
    fade(audio.current!, volume)
    audio.current!.play().catch((e) => {
      if (e.name === 'AbortError' || cut.token === request.current) return
      // its address is asked for once more (see onError)
      if (mine !== request.current) return
      if (e.name === 'NotSupportedError' && early.current) return
      wait(false)
      come(undefined)
      setError(tr('播放失败，请检查音频格式或链接') + fault('MUTE', e))
    })
  }
  /** What is known of a song that the network took away. */
  const cut = useRef({
    uid: 0,
    at: 0,
    tries: 0,
    since: 0,
    /** what `request` was: whatever somebody does since then comes first */
    token: -1,
    off: () => {},
  }).current
  /** It goes on where it was as soon as it can be fetched; hours later nobody
      expects to hear it any more, and it waits for the key. */
  function broke(code: string, item: Track, at: number) {
    if (cut.uid !== item.uid || Math.abs(at - cut.at) > 5)
      Object.assign(cut, { uid: item.uid, tries: 0, since: Date.now() })
    cut.at = at
    const token = (cut.token = request.current)
    const late = () => Date.now() - cut.since > PATIENCE
    const rest = () => {
      wait(false)
      setError(tr('网络不通，请按播放键接着播放。') + code)
    }
    setPlaying(false)
    come(undefined)
    cut.off()
    if (late()) return rest()
    wait(true)
    setError(tr('网络不通，恢复后会自动接着播放。') + code)
    cut.off = again(() => {
      const { tracks, index } = latest.current
      if (token !== request.current || tracks[index]?.uid !== item.uid) return
      if (late()) rest()
      else goOn.current()
    }, cut.tries++)
  }
  const goOn = useRef(() => {})
  goOn.current = () =>
    void select(index, tracks, quality, false, position, undefined, true)
  function toggle() {
    if (loadingHome) return
    if (waiting || coming?.plays) {
      ++request.current
      wait(false)
      come(undefined)
      setError('')
      audio.current!.pause()
      return
    }
    if (!audio.current!.hasAttribute('src') || audio.current!.error) {
      void select(index, tracks, quality, false, position)
      return
    }
    if (audio.current!.paused) play()
    else audio.current!.pause()
  }
  const order = useRef(new Order()).current
  /** Where it goes on from a place in the queue. */
  function beside(at: number, way: 1 | -1, list: Track[]) {
    if (mode !== 'shuffle' || list.length < 2) return at + way
    const all = list.map((t) => t.uid)
    const uid = way > 0 ? order.next(all, all[at]) : order.back(all, all[at])
    const to = uid === undefined ? -1 : all.indexOf(uid)
    return to < 0 ? at + way : to
  }
  const soon = useRef(new Soon()).current
  /** This song plays, or is about to, from an address that was asked for early, and
      nothing of it has been heard yet. The address may be dead by now: that is no
      reason to say anything, only to ask again. */
  const early = useRef(false)
  /** What is asked for: a phone that pays for the network is thrifty by itself. */
  const wanted = (level: string) =>
    metered() && choice('data-quality') === 'standard' ? 'standard' : level
  const ask = (item: Track, level: string) =>
    api('stream', item.cloudId!, level, {
      mid: item.song?.mid,
      mediaMid: item.song?.mediaMid,
    })
  /** Near its end the song after this one is got ready, or the one after that if
      the platform refuses it. */
  function prepare(player: HTMLAudioElement) {
    const { duration, buffered } = player
    const left = duration - player.currentTime
    if (mode === 'one' || player.paused || !(left < AHEAD)) return
    const all = tracks.map((t) => t.uid)
    let at = index
    let deck = order
    for (let n = 0; n < 4; n++) {
      if (mode === 'shuffle' && all.length > 1) {
        const told = deck.foretell(all, all[at])
        at = all.indexOf(told.uid)
        deck = told.then
      } else at = (at + 1) % all.length
      const item = tracks[at]
      if (!item?.cloudId || at === index) return
      const level = wanted(quality)
      const known = soon.look(item.uid, level, () => ask(item, level))
      if (!known) return
      if (!known.url) continue
      // what is on comes first: nothing is loaded beside it that it may still need
      const end = buffered.length && buffered.end(buffered.length - 1)
      if (end > duration - 1) soon.load(known.url)
      return
    }
  }
  /** Next (1) or previous (−1). Songs that the platform does not let us play
      are passed over, but not for ever: a guest may be refused every one. */
  function step(way: 1 | -1) {
    head(way)
    void select(beside(index, way, tracks), tracks, quality, false, 0, {
      way,
      left: Math.min(12, tracks.length - 1),
    })
  }
  async function select(
    i: number,
    list = tracks,
    level = quality,
    changing = false,
    start = 0,
    pass?: { way: 1 | -1; left: number },
    /** by itself, after the network was gone */
    back = false,
  ) {
    const next = (i + list.length) % list.length
    const item = list[next]
    const known = item.cloudId ? soon.take(item.uid, wanted(level)) : undefined
    // Refusals already known before the song ended need no intermediate player
    // reset, render or media load. Only the first playable song is selected.
    if (pass?.left && known && !known.url) {
      const { tracks } = latest.current
      const here = tracks.findIndex((t) => t.uid === item.uid)
      const [all, at] = here < 0 ? [list, next] : [tracks, here]
      return select(beside(at, pass.way, all), all, level, false, 0, {
        ...pass,
        left: pass.left - 1,
      })
    }
    setLoadingHome(false)
    if (!back) {
      wait(false)
      cut.uid = 0
      setError('')
      sleep(false)
      come((c) => ({ plays: !changing, late: c?.late }))
    }
    const token = ++request.current
    early.current = false
    if (mode === 'shuffle' && !pass && !changing && next !== index)
      order.leave(track.uid)
    setIndex(next)
    if (!changing) {
      setPosition(start)
      setActual(undefined)
    }
    const player = audio.current!
    if (!changing) {
      detach(player)
      setPlaying(false)
    }
    if (item.cloudId) {
      if (!changing) {
        player.removeAttribute('src')
        player.load()
      }
      try {
        // a refusal counts for passing over, not for somebody who wants this one
        const had = known?.url || pass ? known : undefined
        const result = had || (await ask(item, wanted(level)))
        if (token !== request.current) return
        if (!result.url) {
          if (pass?.left) {
            // the queue may have been put in another order meanwhile
            const { tracks } = latest.current
            const here = tracks.findIndex((t) => t.uid === item.uid)
            const [all, at] = here < 0 ? [list, next] : [tracks, here]
            return select(beside(at, pass.way, all), all, level, false, 0, {
              ...pass,
              left: pass.left - 1,
            })
          }
          fault('TEMPO', Error('Refused: ' + result.error))
          wait(false)
          come(undefined)
          setError(tr(result.error || '歌曲不可用'))
          return
        }
        const resume = changing && player.hasAttribute('src')
        const paused = resume && player.paused
        const at = resume ? player.currentTime : start
        player.src = result.url
        early.current = !!had
        if (at) player.currentTime = at
        setActual({ level: result.level, br: result.br })
        setError('')
        if (paused) return come(undefined)
      } catch (e) {
        if (token !== request.current) return
        const code = fault('TEMPO', e)
        if (!changing && unplugged(e)) return broke(code, item, start)
        wait(false)
        come(undefined)
        setError(tr('获取') + label + tr('音源失败，请重试') + code)
        return
      }
    } else {
      player.src = item.src
      if (start) player.currentTime = start
    }
    play()
  }
  /** 心动模式: the song that is on, and then whatever the platform finds for it.
      The queue from before waits, and comes back when it is over. */
  const heart = useRef<{
    turn: number
    busy: boolean
    before?: { list: Track[]; uid: number }
  }>({ turn: 0, busy: false }).current
  const [found, setFound] = useState<keyof typeof stations>()
  const [searching, setSearching] = useState(false)
  /** Songs that are not in the queue yet. */
  async function alike() {
    const turn = heart.turn
    heart.busy = true
    try {
      const { tracks, index } = latest.current
      // the last song of the platform's own: a file here means nothing to it
      const known = [...tracks.slice(0, index + 1).reverse(), ...tracks].find(
        (t) => t.cloudId,
      )?.cloudId
      const liked = [...(likes?.ids || [])]
      const seed =
        !liked.length || (known && likes!.ids.has(known))
          ? known
          : liked[Math.floor(Math.random() * liked.length)]
      const from = tracks.find((t) => t.cloudId === seed)?.song
      const { songs, kind } = await api('radio', seed || 0, {
        list: likes?.id,
        artist: from?.artists[0]?.name,
      })
      if (turn !== heart.turn || !audio.current) return
      setFound(kind)
      const have = new Set(latest.current.tracks.map((t) => t.song?.id))
      return cloudTracks(songs.filter((s) => !have.has(s.id)))
    } finally {
      if (turn === heart.turn) heart.busy = false
    }
  }
  async function startHeart() {
    if (loadingHome || searching) return
    const turn = ++heart.turn
    setSearching(true)
    try {
      const more = await alike()
      if (turn !== heart.turn || !more) return
      if (!more.length) throw Error('Nothing new')
      const { tracks, index } = latest.current
      const now = tracks[index]
      heart.before = { list: tracks, uid: now.uid }
      setError('')
      setMode('heart')
      const player = audio.current!
      if (now.song) {
        const list = [now, ...more]
        setTracks(list)
        setIndex(0)
        if (player.paused) {
          if (player.hasAttribute('src') && !player.error) play()
          else void select(0, list, quality, false, position)
        }
      } else {
        setTracks(more)
        void select(0, more)
      }
    } catch (e) {
      if (turn === heart.turn)
        setError(tr('暂时没有找到推荐，请稍后再试') + fault('SOLO', e))
    } finally {
      setSearching(false)
    }
  }
  /** Off: the song that is on goes on, in the queue it was taken from. */
  function stopHeart() {
    ++heart.turn
    heart.busy = false
    setMode('all')
    const { before } = heart
    heart.before = undefined
    if (!before) return
    const same = (t: Track) =>
      t.uid === track.uid || (!!track.song && t.song?.id === track.song.id)
    let list = before.list
    let at = list.findIndex(same)
    if (at < 0) {
      at = list.findIndex((t) => t.uid === before.uid) + 1
      list = [...list.slice(0, at), track, ...list.slice(at)]
    }
    setTracks(list)
    setIndex(at)
  }
  /** Another list was put on: nothing of this is left. */
  function endHeart() {
    if (mode !== 'heart' && !searching) return
    ++heart.turn
    heart.busy = false
    heart.before = undefined
    setMode('all')
  }
  // some are always waiting
  useEffect(() => {
    if (mode !== 'heart' || heart.busy || tracks.length - index > 4) return
    void alike()
      .then((more) => more?.length && setTracks((old) => [...old, ...more]))
      .catch((e) => void fault('SOLO', e))
  }, [mode, index, tracks.length])
  /** One certain way to play, picked behind the ring. */
  function playBy(next: Mode) {
    if (next === 'heart') {
      if (mode !== 'heart') void startHeart()
      return
    }
    if (mode === 'heart' || searching) stopHeart()
    setMode(next)
  }
  function turnMode() {
    if (mode === 'heart') stopHeart()
    else setMode(mode === 'all' ? 'one' : mode === 'one' ? 'shuffle' : 'all')
  }
  function playRecent(row: RecentTrack) {
    let list = tracks
    let i = list.findIndex((t) =>
      row.song ? t.song?.id === row.song.id : t.src === demos[row.demo!].src,
    )
    if (i < 0) {
      list = row.song
        ? cloudTracks(history.list().flatMap((r) => r.song || []))
        : demos
      i = row.song
        ? list.findIndex((t) => t.song?.id === row.song!.id)
        : row.demo!
      endHeart()
      setTracks(list)
    }
    void select(i, list, quality, false, row.position)
  }
  function logout() {
    ++request.current
    soon.clear()
    endHeart()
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
      wait(false)
      come(undefined)
      setPosition(0)
      setError('')
    } else setIndex(remaining.indexOf(track))
    if (visitors)
      void loadHome([], false).catch((e) =>
        setError(
          tr('无法加载') +
            label +
            tr('首页，请检查网络或重新登录') +
            fault('ENCORE', e),
        ),
      )
  }
  function cloudTracks(songs: Song[]): Track[] {
    return songs.map((song) => ({
      uid: ++places,
      title: song.title,
      artist: song.artist || tr('本地文件'),
      cloudId: song.file ? undefined : song.id,
      song,
      cover: 1,
      source: song.file ? '本地音乐' : label,
      duration: song.duration,
      src: song.file || '',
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
    soon.clear()
    const player = audio.current!
    detach(player)
    player.removeAttribute('src')
    player.load()
    setPlaying(false)
    wait(false)
    come(undefined)
    setPosition(0)
    setActual(undefined)
    setError('')
    endHeart()
    setTracks(cloudTracks(songs))
    setIndex(0)
    if (afterLogin) {
      setLinked(true)
      browse(undefined)
    }
  }
  useEffect(() => {
    if (!wish) return
    if (wish.to === 'login') browse({ login: true })
    else if (wish.to === 'folder')
      browse({ page: { type: 'folder', folder: wish.folder } })
    else {
      wish.songs
        .then((songs) => {
          // visitors are not given all of them
          const free = songs.findIndex((s) => !s.vip)
          playCloud(songs, Math.max(0, free))
        })
        .catch((e) => {
          const code = fault('ENCORE', e)
          setError(
            unplugged(e)
              ? tr('现在没有网络，只能播放本机的音乐。')
              : tr('无法加载') +
                  label +
                  tr('首页，请检查网络或重新登录') +
                  code,
          )
        })
        .finally(wish.done)
      return
    }
    wish.done()
  }, [wish])
  function find(text: string) {
    // the arrows go on in what was found, and a phone needs the room of its keyboard
    ;(document.activeElement as HTMLElement | null)?.blur()
    nextSearch((n) => n + 1)
    browse({
      page: {
        type: 'search',
        keyword: asked(text),
        kind: linkOf(text) ? 'playlist' : 'song',
        offset: 0,
      },
    })
  }
  function playCloud(songs: Song[], start = 0, stay = false) {
    if (!audio.current) return
    const list = cloudTracks(songs)
    if (!list.length) return
    if (!stay) browse(undefined)
    endHeart()
    setTracks(list)
    void select(start, list)
  }
  /** A single song out of the search: it plays now, and what was in the queue
      goes on after it. */
  function playOne(song: Song, stay = false) {
    if (!audio.current) return
    const at = tracks.findIndex((t) => t.song?.id === song.id)
    if (at < 0 && !tracks.some((t) => t.song)) return playCloud([song], 0, stay)
    const list = tracks.slice()
    if (at < 0) list.splice(index + 1, 0, ...cloudTracks([song]))
    if (!stay) browse(undefined)
    setTracks(list)
    void select(at < 0 ? index + 1 : at, list)
  }
  function enqueue(song: Song, next: boolean) {
    if (loadingHome) ++request.current
    setLoadingHome(false)
    const list = tracks.slice()
    const [item] = cloudTracks([song])
    list.splice(next ? index + 1 : list.length, 0, item)
    setTracks(list)
    if (next) {
      order.first(item.uid)
      if (mode === 'one') setMode('all')
    }
    return () => takeOut.current(item.uid)
  }
  /** Out of the queue again, unless it has had its turn or has it now. */
  const takeOut = useRef((_: number) => {})
  takeOut.current = (uid) =>
    tracks.findIndex((t) => t.uid === uid) > index &&
    setTracks(tracks.filter((t) => t.uid !== uid))
  function shuffle() {
    const original = tracks.filter((_, i) => i !== index)
    const list = mix(original)
    if (list.every((t, i) => t === original[i])) list.reverse()
    list.splice(index, 0, track)
    setTracks(list)
    if (mode === 'one') setMode('all')
  }
  function add(items: Omit<Track, 'uid'>[]) {
    if (!items.length) return
    browse(undefined)
    const list = tracks.concat(items.map((t) => ({ uid: ++places, ...t })))
    setTracks(list)
    if (dialog.current?.open) dialog.current.close()
    select(tracks.length, list)
  }
  const picked = useRef((_: number) => {})
  picked.current = (i) => {
    // the second press of a double one does not take the first one back
    if (i === index) return coming ? undefined : toggle()
    head(i > index ? 1 : -1, false)
    void select(i)
  }
  const pick = useCallback((i: number) => picked.current(i), [])
  /** Another order of the queue. The song that is on goes on. */
  const reorder = (list: Track[]) => {
    setTracks(list)
    setIndex(list.findIndex((t) => t.uid === track.uid))
  }
  const carried = useRef({
    move: (_: number, __: number) => {},
    drop: (_: number): (() => void) | undefined => undefined,
    back: (_: Track, __?: number) => {},
  })
  carried.current = {
    move(from, to) {
      const list = tracks.slice()
      list.splice(to, 0, ...list.splice(from, 1))
      reorder(list)
    },
    drop(i) {
      const item = tracks[i]
      if (!item || i === index) return
      const before = tracks[i - 1]?.uid
      reorder(tracks.filter((t) => t !== item))
      return () => carried.current.back(item, before)
    },
    // behind the song it stood behind, wherever that is by now
    back(item, before) {
      if (tracks.some((t) => t.uid === item.uid)) return
      const at = tracks.findIndex((t) => t.uid === before) + 1
      reorder([...tracks.slice(0, at), item, ...tracks.slice(at)])
    },
  }
  const carry = useCallback(
    (from: number, to: number) => carried.current.move(from, to),
    [],
  )
  const takeAway = useCallback((i: number) => carried.current.drop(i), [])
  function open(name: string) {
    // it is measured before it is pulled out
    flushSync(() => {
      setInvalid(false)
      setPanel(name)
    })
    pullOut(dialog.current!)
  }
  // not its place in the queue: that changes while the song goes on
  const trackKey = (track.song?.id ?? track.src) + ':' + track.title
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (
        e.code === 'Space' &&
        !dialog.current?.open &&
        !document.querySelector('dialog[open]:not(.arc)') &&
        !spaceTaken(e)
      ) {
        e.preventDefault()
        if (!e.repeat) toggle()
      }
      const way = louder(e)
      if (way) {
        e.preventDefault()
        turnUp(way * 0.05)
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
        desk.set(!desk.open)
      }
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  })
  const place: Place = {
    time: position,
    clock: () =>
      audio.current?.readyState ? audio.current.currentTime : position,
    playing,
  }
  usePhone(audio, now && { ...now, seed: trackKey, liked: hearted }, place, {
    source,
    song: track.song,
    open: desk.open,
  })
  const ring = useRingView()
  const sung = useLyricLine(
    ring.open && track.song ? source : undefined,
    track.song,
    place,
    // the faults that bring a line take about that long
    0.25,
  )
  const station = channels[source]
  const cover = coverOf(track)
  const grade = track.cloudId
    ? codes[actual?.level || quality] || 'STD'
    : kinds[track.source] || 'LOCAL'
  // two controls that stand in the deck, and in the ring's strip while that is
  // open (the deck is gone then)
  const ways: Record<Mode, React.ReactNode> = {
    all: (
      <>
        <Repeat />
        {tr('列表循环')}
      </>
    ),
    one: (
      <>
        <Repeat1 />
        {tr('单曲循环')}
      </>
    ),
    shuffle: (
      <>
        <Shuffle />
        {tr('随机播放')}
      </>
    ),
    heart: (
      <>
        <HeartPulse />
        {tr('心动模式')}
      </>
    ),
  }
  /** there is a page of the library to go back to */
  const [deep, dive] = useState(false)
  const [more, unfold] = useState(false)
  useEffect(() => {
    if (!library) dive(false)
  }, [library])
  const inLocal = (song: Song) => hearts.some((s) => s.id === song.id)
  const isLiked = (song: Song) =>
    likes && song.id > 0 ? likes.ids.has(song.id) : inLocal(song)
  async function heartOn(song: Song) {
    const on = !isLiked(song)
    const there = likes && song.id > 0
    const say = (sure: Promise<Answer>) =>
      notice({
        kind: 'heart',
        on,
        song: song.title,
        count: there ? likes.ids.size : hearts.length,
        where: there
          ? on
            ? tr('放进了喜欢的音乐')
            : tr('从喜欢的音乐拿掉了')
          : on
            ? tr('放进了本机的喜欢')
            : tr('从本机的喜欢拿掉了'),
        sure,
      })
    if (there)
      return void say(
        changeHeart(song).then(
          () => ({ ok: true }),
          () => ({ ok: false }),
        ),
      )
    const songs = on
      ? [song, ...hearts]
      : hearts.filter((s) => s.id !== song.id)
    const list = {
      id: 0,
      name: '本机喜欢',
      special: true,
      own: true,
      songs,
      count: songs.length,
      cover: songs[0]?.cover,
    }
    say(
      Promise.resolve({
        ok: persist([...local.filter((l) => l.id !== 0), list]),
      }),
    )
  }
  /** a song of the queue that somebody looks at */
  const [eyed, eye] = useState<number>()
  const spot = tracks.findIndex((t) => t.uid === eyed)
  const looked =
    !library && (sheet === 'queue' || (sheet === 'lyrics' && !track.song))
      ? tracks[spot]
      : undefined
  const seen: Seen | undefined = looked && {
    id: 'q' + looked.uid,
    title: looked.title,
    cover: coverOf(looked),
    place: pad(spot + 1) + ' / ' + pad(tracks.length),
    facts: looked.song ? (
      <>
        {looked.song.artists.map((a, i) =>
          a.id ? (
            <button
              key={i}
              onClick={() => browse({ page: { type: 'artist', id: a.id } })}
            >
              {a.name}
            </button>
          ) : (
            <span key={i}>{a.name}</span>
          ),
        )}
        {!!looked.song.album?.id && (
          <button
            onClick={() =>
              browse({ page: { type: 'album', id: looked.song!.album!.id } })
            }
          >
            {looked.song.album.name}
          </button>
        )}
        <span>{time(looked.duration)}</span>
      </>
    ) : (
      <span>{looked.artist}</span>
    ),
    acts: [
      {
        key: 'ENTER',
        code: 'Enter',
        label: tr('播放'),
        main: true,
        run: () => (eye(undefined), pick(spot)),
      },
      ...(looked.song
        ? [
            {
              key: 'A',
              code: 'KeyA',
              label: tr('加入歌单'),
              run: () => askList(looked.song!),
            },
            {
              key: 'H',
              code: 'KeyH',
              label: tr('喜欢'),
              on: isLiked(looked.song),
              run: () => void heartOn(looked.song!),
            },
          ]
        : []),
      ...(spot !== index
        ? [
            {
              key: 'N',
              code: 'KeyN',
              label: tr('下一首播放'),
              run: () => carry(spot, spot > index ? index + 1 : index),
            },
            {
              key: 'DEL',
              code: 'Delete',
              label: tr('从队列移除'),
              bad: true,
              run: () => (eye(tracks[spot + 1]?.uid), void takeAway(spot)),
            },
          ]
        : []),
    ],
  }
  const glance = useRef<(e: KeyboardEvent) => void>(() => {})
  glance.current = (e) => {
    if (!seen || e.ctrlKey || e.altKey || e.metaKey || typing(e.target)) return
    if (
      document.querySelector('dialog[open], .notice-pick') ||
      /ring-(view|drag|snap)/.test(document.documentElement.className)
    )
      return
    const way = e.code === 'ArrowDown' ? 1 : e.code === 'ArrowUp' ? -1 : 0
    const act = seen.acts.find((a) => a.code === e.code)
    if (!way && !act && e.code !== 'Escape') return
    e.preventDefault()
    e.stopImmediatePropagation()
    ;(document.activeElement as HTMLElement | null)?.blur()
    if (way) eye(tracks[spot + way]?.uid ?? eyed)
    else if (act) act.run(document.body)
    else eye(undefined)
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => glance.current(e)
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])
  /** What the four keys of the navigation do. */
  function nav(n: number) {
    if (n === 1) library ? browse(undefined) : setSheet('')
    else if (n > 2) open(n === 3 ? '音源通道' : '添加音频')
    else if (!library) browse({})
    // on a phone it is the way back as well
    else if (deep && matchMedia(TALL).matches) route.back?.()
    else route.home?.()
  }
  useNumbers(nav)
  const sheetRows: Row[] = [
    { label: tr('音源通道'), icon: <Waypoints />, run: () => open('音源通道') },
    { label: tr('添加音频'), icon: <FileAudio />, run: () => open('添加音频') },
    { label: tr('设置'), icon: <TuneIcon />, run: openSettings },
    {
      label: tr('切换平台'),
      icon: <SwapIcon />,
      tab: label,
      over: <PlatformSelect value={source} change={switchTo} />,
    },
    {
      label: tr('桌面歌词'),
      icon: <Captions />,
      on: desk.open,
      run: () => desk.set(!desk.open),
    },
  ]
  const loop = (
    <button className="mode" title={tr('切换播放方式')} onClick={turnMode}>
      {ways[mode]}
    </button>
  )
  const pulse = {
    on: mode === 'heart',
    busy: searching,
    toggle: () => (mode === 'heart' ? stopHeart() : void startHeart()),
  }
  const loud = (
    <Volume
      level={volume}
      muted={!volume}
      set={setVolume}
      mute={() => setVolume(volume ? 0 : previousVolume.current)}
      wheel={wheel}
    />
  )
  /** nothing went wrong, but it is worth a word */
  const note = coming?.late
    ? track.cloudId
      ? tr('正在获取') + label + tr('音源…')
      : tr('正在读取') + '…'
    : slept && !going && tr('已定时暂停')
  const ready = !loadingHome
  const still = !!(track.cloudId && !actual) || !Number.isFinite(track.duration)
  const jump = (to: number) =>
    setPosition((audio.current!.currentTime = to * track.duration))
  const video = track.song?.mv ? track.song : undefined
  // the next lower one that takes much less: 无损 and Hi-Res are far above the others
  const lower = (choices[qualityKey] as string[]).slice(
    0,
    (choices[qualityKey] as string[]).indexOf(actual?.level || quality),
  )
  const less = lower.filter((level) => level !== 'lossless').at(-1)
  useEffect(() => setSlow(false), [trackKey, quality])
  useStep(
    `track ${index + 1}/${tracks.length}` +
      (track.song ? '' : ' own') +
      (video ? ' with mv' : ''),
  )
  const queued =
    mode === 'heart' && found
      ? tr('心动模式') + ' · ' + tr(stations[found])
      : tr('播放队列')
  // a track without lyrics shows the queue in their place
  const shown = sheet === 'lyrics' && !track.song ? 'queue' : sheet
  useStep(library ? 'library' : shown || 'title')
  useStep(ring.open ? 'ring' : 'split')
  useStep(arc ? 'immersive on' : 'immersive off')
  return (
    <>
      <audio
        ref={audio}
        src={last ? undefined : demos[0].src}
        loop={mode === 'one'}
        onPlaying={(e) => {
          active.current = track
          early.current = false
          soon.rest()
          setPlaying(true)
          wait(false)
          come(undefined)
          fade(e.currentTarget, volume)
          remember(e.currentTarget, true)
        }}
        onPause={(e) => {
          remember(e.currentTarget, true)
          // at its end the next one follows at once
          if (e.currentTarget.ended) return
          setPlaying(false)
          come(undefined)
        }}
        onSeeked={(e) => {
          fade(e.currentTarget, volume)
          remember(e.currentTarget, true)
        }}
        onError={({ currentTarget: player }) => {
          const { error, paused, currentSrc } = player
          if (early.current)
            return void select(index, tracks, quality, false, position)
          const code = fault('MUTE', error)
          if (/^https?:/.test(currentSrc) && unplugged(error)) {
            // the key fetches it anew, when it is wanted again
            if (paused) return come(undefined)
            return broke(code, track, player.currentTime || position)
          }
          wait(false)
          setPlaying(false)
          come(undefined)
          setError(tr('无法加载音频，请检查格式或链接') + code)
        }}
        onTimeUpdate={(e) => {
          if (!e.currentTarget.readyState) return
          setPosition(e.currentTarget.currentTime)
          remember(e.currentTarget)
          prepare(e.currentTarget)
        }}
        onDurationChange={(e) => {
          measured(e.currentTarget)
          const duration = e.currentTarget.duration
          if (!Number.isNaN(duration))
            setTracks((old) =>
              old.map((t, i) => (i === index ? { ...t, duration } : t)),
            )
        }}
        onEnded={() => step(1)}
      />
      <header className={'topbar' + (live ? ' live' : '')}>
        <Swap>
          <PlatformSelect value={source} change={switchTo} />
        </Swap>
        <Settings />
        <Finder
          value={keyword}
          change={setKeyword}
          hint={tr('歌曲、歌手、专辑、歌单或链接')}
          action={tr(shelf.find)}
          most={1000}
          submit={() => find(keyword)}
        />
      </header>
      <aside className="rail">
        <div className="rail-head" aria-hidden="true">
          {tr('中继')}
          <small>RELAY</small>
        </div>
        <button
          className={!library ? 'active' : ''}
          data-back={library && !deep ? '' : undefined}
          onClick={() => nav(1)}
        >
          <Item n="1" icon={<Radio />}>
            {tr('播放台')}
          </Item>
        </button>
        <button
          className={(library ? 'active' : '') + (deep ? ' deep' : '')}
          data-back={deep ? '' : undefined}
          aria-label={tr('音乐库')}
          onClick={() => nav(2)}
        >
          <Item n="2" icon={deep ? <ArrowLeft /> : <Library />}>
            {tr('音乐库')}
          </Item>
        </button>
        <button className="wide-only" onClick={() => nav(3)}>
          <Item n="3" icon={<Waypoints />}>
            {tr('音源通道')}
          </Item>
        </button>
        <button className="add wide-only" onClick={() => nav(4)}>
          <Item n="4" icon={<FileAudio />}>
            {tr('添加音频')}
          </Item>
        </button>
        <button className="tall-only" onClick={openFinder}>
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
        {library && deep && (
          <span className="rail-back">
            <button onClick={() => route.back?.()}>
              <Key>ESC</Key>
              <span>{tr('返回')}</span>
            </button>
          </span>
        )}
      </aside>
      <Seam seed={trackKey} linked={linked ? source : undefined} />
      {library ? (
        <Cloud
          key={library.page?.type === 'search' ? searchId : 'library'}
          source={source}
          trail={route}
          now={track.song?.id}
          albums={albums}
          collect={collect}
          connected={loadHome}
          local={local}
          persist={persist}
          refreshLikes={refreshLikes}
          enqueue={enqueue}
          initial={library.page}
          enter={library.login}
          elsewhere={switchTo}
          play={(songs, start) => playCloud(songs, start, true)}
          mixed={(songs) => {
            playCloud(songs, Math.floor(Math.random() * songs.length), true)
            setMode('shuffle')
          }}
          playOne={(song) => playOne(song, true)}
          keep={askList}
          liked={isLiked}
          heart={(song) => void heartOn(song)}
          film={(song) => {
            put('arc-mv', true)
            if (track.song?.id !== song.id) playOne(song, true)
            setArc(true)
          }}
          deep={dive}
          playing={{
            id: trackKey,
            now: true,
            title: track.title,
            cover,
            acts: [],
            facts: <span>{track.artist}</span>,
            foot: tracks.length > 1 && (
              <div className="look-next">
                <small>{tr('接下来')}</small>
                {tracks.slice(index + 1, index + 4).map((next, i) => (
                  <button
                    className="plate-key next"
                    key={next.uid}
                    onClick={() => pick(index + 1 + i)}
                  >
                    <b>{next.title}</b>
                    <span>{next.artist}</span>
                    <small>{time(next.duration)}</small>
                  </button>
                ))}
              </div>
            ),
          }}
          logout={logout}
          close={() => browse(undefined)}
        />
      ) : loadingHome ? (
        <div className="waiting">
          <span className="linking">
            <Link />
            {tr('正在连接')}
            {label}…
          </span>
        </div>
      ) : (
        <main className={'bay' + (shown ? ' open' : '')}>
          <section className="stage">
            <Title key={'h' + trackKey} text={track.title}>
              {track.cloudId && (
                <span className="quality">
                  <select
                    aria-label={tr('音质')}
                    value={quality}
                    onChange={(e) => choose(qualityKey, e.target.value)}
                  >
                    {Object.entries(qualities)
                      .filter(([v]) =>
                        (choices[qualityKey] as string[]).includes(v),
                      )
                      .map(([v, label]) => (
                        <option key={v} value={v}>
                          {tr(label)}
                        </option>
                      ))}
                  </select>
                  <small>
                    {actual &&
                      tr('实际') +
                        ' ' +
                        [
                          actual.level && tr(qualities[actual.level]),
                          actual.br && Math.round(actual.br / 1000) + ' kbps',
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                  </small>
                </span>
              )}
            </Title>
            <div className="meta">
              {track.song ? (
                <>
                  <Credits
                    song={track.song}
                    visit={(page) => browse({ page })}
                  />
                  <Like
                    key={track.song.id}
                    song={track.title}
                    platform={label}
                    liked={likes?.ids.has(track.song.id)}
                    count={likes?.ids.size}
                    change={() => changeHeart(track.song!)}
                    local={saved}
                    localCount={hearts.length}
                    save={() => localHeart(track.song!)}
                  />
                  <button
                    className="keep"
                    aria-label={tr('加入歌单')}
                    title={tr('加入歌单')}
                    aria-haspopup="dialog"
                    aria-expanded={!!saving}
                    onClick={() =>
                      saving ? shutPicker() : askList(track.song!)
                    }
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
                <>
                  <Recent history={history} label={label} play={playRecent} />
                  <button
                    className="tally-lyrics tall-only"
                    aria-label={tr('沉浸模式')}
                    disabled={loadingHome}
                    onClick={() => setArc(true)}
                  >
                    {tr('沉浸')}
                  </button>
                </>
              }
              seed={trackKey}
              no={pad(index + 1)}
              total={tracks.length}
              playing={live}
              queue={{
                open: shown === 'queue',
                toggle: () => setSheet(shown === 'queue' ? '' : 'queue'),
              }}
              pulse={pulse}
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
                  now={track.song?.id}
                  play={(songs, i) => {
                    playCloud(songs, i)
                    setSheet('queue')
                  }}
                />
              ) : track.song && shown === 'lyrics' ? (
                <Lyrics
                  source={source}
                  key={track.song.id}
                  song={track.song}
                  place={place}
                  seek={(n) => {
                    if (audio.current!.readyState)
                      setPosition((audio.current!.currentTime = n))
                  }}
                />
              ) : (
                <>
                  <div className="caption">
                    <span>{queued}</span>
                    <small>
                      {tracks.length} {tr('首')}
                    </small>
                    <button disabled={tracks.length < 3} onClick={shuffle}>
                      <Shuffle size={13} /> {tr('打乱队列')}
                    </button>
                  </div>
                  <Queue
                    {...{ tracks, index, pick }}
                    move={carry}
                    drop={takeAway}
                    eyed={spot}
                    look={(i) =>
                      eye(eyed === tracks[i].uid ? undefined : tracks[i].uid)
                    }
                  />
                </>
              )}
            </section>
          )}
        </main>
      )}
      <Plate
        seed={trackKey}
        playing={live}
        position={position}
        duration={track.duration}
        title={track.title}
        artist={track.artist}
        artists={track.song?.artists.map(({ id, name }) => ({
          name,
          visit: id
            ? () => {
                ringShut()
                browse({ page: { type: 'artist', id } })
              }
            : undefined,
        }))}
        line={
          sung && {
            key: trackKey + '|' + sung.at,
            text: sung.text,
            sub: sung.translation,
          }
        }
        dial={{
          can: { prev: ready, toggle: ready, next: ready },
          prev: () => step(-1),
          toggle,
          next: () => step(1),
          seek: still ? undefined : jump,
          platter: record,
        }}
        tail={
          <Tail
            label={queued}
            count={pad(index + 1) + '/' + pad(tracks.length)}
            action={
              <button disabled={tracks.length < 3} onClick={shuffle}>
                <Shuffle /> {tr('打乱队列')}
              </button>
            }
            modes={
              <div
                className="tail-modes"
                role="radiogroup"
                aria-label={tr('播放方式')}
              >
                {(Object.keys(ways) as Mode[]).map((way) => (
                  <button
                    key={way}
                    role="radio"
                    aria-checked={mode === way}
                    disabled={way === 'heart' && (!ready || searching)}
                    onClick={() => playBy(way)}
                  >
                    {ways[way]}
                  </button>
                ))}
              </div>
            }
          >
            <Queue {...{ tracks, index, pick }} move={carry} drop={takeAway} />
          </Tail>
        }
        mark={
          video && (
            <button
              className="mv"
              aria-label={tr('看 MV')}
              title={tr('这首歌有 MV，点开观看')}
              disabled={loadingHome}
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
            <button
              className="mode pulse"
              aria-label={tr('心动模式')}
              title={tr('一直播放相似的歌')}
              aria-pressed={pulse.on}
              disabled={!ready || pulse.busy}
              onClick={pulse.toggle}
            >
              <HeartPulse />
            </button>
            {loop}
            {loud}
          </>
        }
        codes={
          <>
            <Decode text={'TX-' + hex(hash(trackKey))} />
            <span>
              <i />
              {station.node} · {station.mhz.toFixed(1)} MHZ
            </span>
            <span>
              <i />
              <Decode text={pad(index + 1) + ' / ' + pad(tracks.length)} />
            </span>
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
      <footer className={'deck' + (live ? ' live' : '')}>
        {error && (
          <output>
            <Said text={error} report />
          </output>
        )}
        {!error && note && (
          <output className="note">
            {coming && <i aria-hidden="true" />}
            {note}
          </output>
        )}
        {slow && !error && !note && (
          <output className="slow">
            {tr('歌曲传得太慢，断断续续。')}
            {less && (
              <button
                onClick={() => {
                  setSlow(false)
                  choose(qualityKey, less)
                }}
              >
                {tr('改用：') + tr(qualities[less])}
              </button>
            )}
            <button
              aria-label={tr('关闭')}
              onClick={() => {
                hushed.current = true
                setSlow(false)
              }}
            >
              <X />
            </button>
          </output>
        )}
        {wonder && !anyway && !slow && !error && !note && (
          <output className="slow calm">
            {tr('系统关掉了动画，所以圆环和封面是静止的。')}
            <button
              onClick={() => {
                told(true)
                setWonder(false)
              }}
            >
              {tr('让播放器动起来')}
            </button>
            <button
              aria-label={tr('关闭')}
              onClick={() => {
                told(false)
                setWonder(false)
              }}
            >
              <X />
            </button>
          </output>
        )}
        <Seek ratio={position / track.duration}>
          <input
            aria-label={tr('进度')}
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
        <button className="deck-now" onClick={() => nav(1)}>
          <Cover url={track.song?.cover || cover} />
          <span>
            <b>{track.title}</b>
            <small>{track.artist}</small>
          </span>
        </button>
        <div className="controls">
          <button
            disabled={loadingHome}
            aria-label={tr('上一首')}
            onClick={() => step(-1)}
          >
            <SkipBack />
          </button>
          <button
            disabled={loadingHome}
            className="acid play"
            aria-label={going ? tr('暂停') : tr('播放')}
            onClick={toggle}
          >
            <PlaySign playing={going} />
            <Key>SPACE</Key>
          </button>
          <button
            disabled={loadingHome}
            aria-label={tr('下一首')}
            onClick={() => step(1)}
          >
            <SkipForward />
          </button>
        </div>
        <div className="aux">
          <SleepTimer
            pause={() => {
              ++request.current
              wait(false)
              come(undefined)
              audio.current?.pause()
              setError('')
              sleep(true)
            }}
          />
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
            <DeskSwitch desk={desk} />
            <button
              className="arc-switch arc-key"
              aria-label={tr('沉浸模式')}
              disabled={loadingHome}
              onClick={() => setArc(true)}
            >
              <Key>F</Key>
              <span aria-hidden="true">{tr('沉浸')}</span>
            </button>
          </span>
        </div>
      </footer>
      {saving && (
        <Picker
          shelves={[...mine, ...local]
            .filter(
              (l) =>
                l.own &&
                (l.songs || (!saving.file && (source === 'cloud' || l.dirId))),
            )
            .map((l) => ({
              id: l.id,
              name: l.id === 0 && l.songs ? tr(l.name) : l.name,
              count: l.count,
              cover: l.cover,
              local: !!l.songs,
              has: l.songs?.some((s) => s.id === saving.id),
            }))}
          reading={reading}
          pick={({ id, local: here }, from) =>
            keepOn((here ? local : mine).find((l) => l.id === id)!, from)
          }
          create={keepOn}
          close={() => setSaving(undefined)}
        />
      )}
      {!library && (
        <Panel
          seen={seen}
          move={(by) => eye(tracks[spot + by]?.uid ?? eyed)}
          close={() => eye(undefined)}
        />
      )}
      <More open={more} rows={sheetRows} close={() => unfold(false)} />
      <Acts
        track={trackKey}
        page={library ? 'library' : loadingHome ? 'wait' : 'deck'}
        sheet={shown}
      />
      <Beat playing={live} />
      <Queued />
      {desk.open && !window.media.phone && (
        <LocalDesk
          source={source}
          song={track.song}
          seed={trackKey}
          title={track.title}
          artist={track.artist}
          place={place}
          going={going}
          ready={!loadingHome}
        />
      )}
      {arc && (
        <LocalArc
          source={source}
          song={track.song}
          track={{
            seed: trackKey,
            cover,
            title: track.title,
            artist: track.artist,
            source,
            grade,
            playing: live,
            waiting,
            coming: (coming?.late && note) || undefined,
            volume,
            position,
            duration: track.duration,
            can: {
              prev: !loadingHome,
              toggle: !loadingHome,
              next: !loadingHome,
            },
            film: video && {
              key: source + ':' + video.mv,
              load: () => api('mv', video.mv!, Number(choice('mv-size'))),
              sound: (rest) =>
                api('sound', video.id, {
                  mv: video.mv!,
                  rest,
                  mid: video.mid,
                  mediaMid: video.mediaMid,
                }),
            },
          }}
          time={place.clock}
          seek={still ? undefined : jump}
          prev={() => step(-1)}
          toggle={toggle}
          next={() => step(1)}
          wheel={wheel}
          exit={() => setArc(false)}
        />
      )}
      <Drawer
        ref={dialog}
        word={panel === '音源通道' ? 'SOURCE' : 'INGEST'}
        title={tr(panel)}
        onClose={() => {
          // A close event can arrive after the same dialog has been reopened.
          if (!dialog.current?.open) setPanel('')
        }}
      >
        <div className="drawer-body">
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
                  const text = String(new FormData(e.currentTarget).get('url'))
                  // a playlist is nothing to play by itself: it is opened
                  if (linkOf(text)) {
                    dialog.current!.close()
                    find(text)
                    return
                  }
                  const url = new URL(text)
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
                {tr('选择本地音乐')}
                <input
                  type="file"
                  accept="audio/*"
                  multiple
                  onChange={(e) => {
                    add(
                      Array.from(e.target.files || [], (f) => ({
                        title: f.name.replace(/\.[^.]+$/, ''),
                        artist: tr('本地文件'),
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
              {hasFolders() && (
                <button
                  type="button"
                  className="from-folder"
                  onClick={async () => {
                    const [first] = await addFolder()
                    if (!first) return
                    dialog.current!.close()
                    browse({ page: { type: 'folder', folder: first } })
                  }}
                >
                  <FolderPlus />
                  <span>
                    {tr('添加音乐文件夹')}
                    <small>
                      {tr('会一直留在音乐库里，子文件夹也会读取。')}
                      {window.media.os === 'android' &&
                        ' ' +
                          tr(
                            '安卓系统不允许选择「下载」文件夹本身，可以选它里面的文件夹。',
                          )}
                    </small>
                  </span>
                </button>
              )}
              <Head text={tr('音频直链或歌单链接')} />
              <input name="url" required placeholder="https://…/audio.mp3" />
              <p>
                {invalid
                  ? tr('请输入不含账号密码的 HTTPS 地址')
                  : tr(
                      '可以填音频文件的直链，也可以粘贴网易云、QQ 音乐或酷狗的歌单分享链接。',
                    )}
              </p>
              <button className="acid">{tr('加入并播放')}</button>
            </form>
          )}
        </div>
      </Drawer>
    </>
  )
}
const lyricsPage = location.hash === '#lyrics'
if (lyricsPage) {
  document.documentElement.classList.add('desk-page')
  document.body.style.background = 'transparent'
}
followTint()
followStill()
if (!lyricsPage) {
  noteSteps(!!window.media.gone)
  followDrawing(() => noteStep('the graphics card gave up'))
}
const root = createRoot(document.getElementById('root')!)
watchLanguage(() => {
  if (lyricsPage) document.title = tr('MARATONE · 桌面歌词')
  root.render(
    lyricsPage ? (
      <DeskLyrics />
    ) : (
      <Boundary>
        <App />
        <Notices />
      </Boundary>
    ),
  )
})
