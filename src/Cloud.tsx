import { tr } from './language'
import { fault } from './faults'
import { Said } from './report'
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
  type RefObject,
} from 'react'
import {
  AudioLines,
  Play,
  Plus,
  RefreshCw,
  X,
  Shuffle,
  ArrowRight,
  ListFilter,
} from 'lucide-react'
import {
  addFolder,
  dropFolder,
  EVERY,
  hasFolders,
  meant,
  openFolder,
  searchFolders,
  useFolders,
  useReading,
} from './folders'
import { Tall, tallWidth } from './frame'
import { linkOf } from './links'
import { queued } from './queued'
import { Shelf, zoom } from './shelf'
import { Drawer } from './drawer'
import { pullOut, pushIn } from './pull'
import { clock, HAND, Key, TALL, useMedia } from './frame'
import { held } from './hold'
import { typing } from './space'
import { Panel, type Act, type Seen } from './panel'

type Named = { id: number; name: string }
/** a number of 19 digits is a text */
type User = { id: number | string; name: string }
type Entity = { id: number | string; name: string }
export type Source = 'cloud' | 'qq' | 'kugou'
export const names = { cloud: '网易云音乐', qq: 'QQ 音乐', kugou: '酷狗音乐' }
export const charts = { cloud: 3778678, qq: 26, kugou: 8888 }
const signs = {
  cloud: '网易云官网登录',
  qq: 'QQ 音乐官网登录',
  kugou: '酷狗音乐官网登录',
}
export type List = Named & {
  count: number
  own: boolean
  special?: boolean
  dirId?: number
  cover?: string
  songs?: Song[]
}
export type Song = {
  id: number
  title: string
  artist: string
  mid?: string
  mediaMid?: string
  artists: Entity[]
  album?: Entity
  cover?: string
  duration: number
  vip: boolean
  /** the platform's music video for this song, if there is one */
  mv?: number | string
  /** where it lies on this computer (desktop/library.cjs): then its number is
      below zero, and no platform knows anything of it */
  file?: string
}
export type Folder = { id: number; name: string; path: string; count: number }
export type LibraryApi = {
  (action: 'folders' | 'add'): Promise<Folder[]>
  (action: 'remove', id: number): Promise<Folder[]>
  (
    action: 'scan',
    id: number,
  ): Promise<{ songs: Song[]; refused: number; missing: boolean }>
  (
    action: 'lyrics',
    id: number,
  ): Promise<{ original: string; translated: string }>
}
const categories = {
  song: '歌曲',
  artist: '歌手',
  album: '专辑',
  playlist: '歌单',
}
type Search = {
  type: 'search'
  keyword: string
  kind: keyof typeof categories
  offset: number
}
export type Hit = Entity & {
  cover?: string
  subtitle?: string
  count?: number
}
type Detail = {
  note?: string
  items?: Hit[]
  total?: number
  name: string
  description?: string
  cover?: string
  songs: Song[]
  /** of a search: so many were asked for, page by page */
  asked?: number
  /** of an artist, the newest first; `wide`: all of them are shown */
  albums?: Hit[]
  wide?: boolean
}
type Edit = {
  op: 'create' | 'rename' | 'delete' | 'add' | 'del'
  track?: number | number[]
  name?: string
}
export type Page =
  | Search
  | { type: 'artist' | 'album'; id: number | string }
  | { type: 'list'; list: List }
  | { type: 'folder'; folder: Folder }
/** What somebody had before them on a page when they left it. */
type Left = {
  detail?: Detail
  mine: Song[]
  query: string
} & Place
/** The first row that was seen, and how far below the upper edge it began. `n`: which
    song of the list it is; of all of them only a part is there (shelf.tsx). */
type Place = { row: number; at: number; n?: number }
/** The way through the library. It closes for every song that is picked, and opens
    again at the same place. */
type Chosen =
  | { kind: 'song'; song: Song }
  | { kind: 'list'; list: List; songs?: Song[] }
  | { kind: 'album' | 'artist'; album: Hit; songs?: Song[] }
  | { kind: 'folder'; folder: Folder; songs?: Song[] }
  | { kind: 'me' }
export type Trail = {
  pages: Page[]
  left: WeakMap<object, Left>
  user: User | null
  lists: List[]
  /** the albums that the account has collected */
  shelf: Hit[]
  /** the account has been asked for */
  asked?: boolean
  /** to the first page of all, while the library is open */
  home?: () => void
  /** one page back */
  back?: () => void
}
export const trail = (): Trail => ({
  pages: [],
  left: new WeakMap(),
  user: null,
  lists: [],
  shelf: [],
})
/** stands for the first page, which is none of the others */
const FIRST = {}
/** What is scrolled: the page beside the playlists, or upright all of it. */
const scroller = (inside: Element) =>
  ['.cloud > article', '.cloud']
    .map((q) => inside.closest(q)!)
    .find((box) => getComputedStyle(box).overflowY !== 'visible')!
const ROWS = ':is(.songrow, .tiles > button):not([data-n])'
/** By its row, and not by how far it was scrolled: while the page comes in it is
    narrower, and what stands over the rows is higher. */
function seenIn(article: Element): Place {
  const box = scroller(article)
  const edge = box.getBoundingClientRect().top
  if (!box.scrollTop) return { row: -1, at: 0 }
  const at = (el?: Element) => el!.getBoundingClientRect().top - edge
  const find = (which: string) => {
    const all = [...article.querySelectorAll<HTMLElement>(which)]
    return [
      all,
      all.findIndex((r) => r.getBoundingClientRect().bottom > edge),
    ] as const
  }
  const [rows, row] = find(ROWS)
  if (row >= 0) return { row, at: at(rows[row]) }
  const [songs, i] = find('[data-n]')
  if (i < 0) return { row: -1, at: 0 }
  return { row: -1, at: at(songs[i]), n: +songs[i].dataset.n! }
}
function bringBack(article: Element, { row, at, n }: Place) {
  const box = scroller(article)
  const el =
    n === undefined
      ? article.querySelectorAll(ROWS)[row]
      : article.querySelector(`[data-n="${n}"]`)
  box.scrollTop = 0
  if (!el) return
  const now = el.getBoundingClientRect().top - box.getBoundingClientRect().top
  box.scrollTop = (now - at) / zoom(box)
}
export const qualities: Record<string, string> = {
  standard: '标准',
  higher: '较高',
  exhigh: '极高',
  lossless: '无损',
  hires: 'Hi-Res',
}
/** Where a song can be heard, or why it cannot. */
export type Stream = {
  url?: string
  level?: string
  br?: number
  error?: string
}
export type CloudApi = {
  (action: 'account'): Promise<User | null>
  (action: 'recommend'): Promise<{ songs: Song[]; lists: Named[] }>
  (action: 'recommendSongs', id: number): Promise<Song[]>
  /** more songs like this one, as long as somebody listens */
  (
    action: 'radio',
    id: number,
    options: { list?: number; artist?: string },
  ): Promise<{ songs: Song[]; kind: 'heart' | 'radio' | 'similar' | 'chart' }>
  (action: 'lists'): Promise<List[] | null>
  (action: 'songs', id: number): Promise<Song[]>
  (
    action: 'stream',
    id: number,
    quality: string,
    info?: { mid?: string; mediaMid?: string },
  ): Promise<Stream>
  (
    action: 'mv',
    id: number | string,
    /** at most so many lines */
    height?: number,
  ): Promise<{ url?: string; spare?: string; height?: number; error?: string }>
  (
    action: 'sound',
    id: number,
    options: {
      mv: number | string
      /** all of both files, not only the first part */
      rest?: boolean
      mid?: string
      mediaMid?: string
    },
  ): Promise<{ song: Uint8Array; film: Uint8Array } | null>
  (
    action: 'lyrics',
    id: number,
    info: { mid?: string },
  ): Promise<{ original: string; translated: string }>
  (action: 'search', keyword: string, options: Search): Promise<Detail>
  (action: 'album' | 'artist', id: number | string): Promise<Detail>
  (action: 'albums', id: number | string): Promise<Hit[]>
  /** the account's own; only NetEase's website tells them */
  (action: 'shelf'): Promise<Hit[]>
  (
    action: 'edit',
    id: number,
    edit: Edit,
  ): Promise<{ id: number; error?: string }>
  (action: 'login' | 'logout' | 'manage'): Promise<void>
}
export function Cover({ url, size = 96 }: { url?: string; size?: number }) {
  const src = url
    ? url.includes('.music.126.net/')
      ? url.split('?')[0] + '?param=' + size + 'y' + size
      : /\.(kugou|kgimg)\.com\//.test(url) && size < 400
        ? url.replace('/480/', size > 150 ? '/400/' : '/150/')
        : url
    : './1.jpg'
  return (
    <img
      loading="lazy"
      src={src}
      alt=""
      onError={(e) => {
        if (e.currentTarget.getAttribute('src') !== './1.jpg')
          e.currentTarget.src = './1.jpg'
      }}
    />
  )
}
export function Credits({
  song,
  visit,
}: {
  song: Song
  visit: (page: Page) => void
}) {
  return (
    <div className="credits">
      <div>
        {song.artists.map((a, i) =>
          a.id ? (
            <button
              key={i}
              title={a.name}
              onClick={() => visit({ type: 'artist', id: a.id })}
            >
              {a.name}
            </button>
          ) : (
            <small key={i}>{a.name}</small>
          ),
        )}
      </div>
      {song.album && !!song.album.id && (
        <button
          title={song.album.name}
          onClick={() => visit({ type: 'album', id: song.album!.id })}
        >
          {song.album.name}
        </button>
      )}
      {song.file && song.album && (
        <small title={song.album.name}>{song.album.name}</small>
      )}
    </div>
  )
}
type Acts = {
  play: (song: Song) => void
  look: (song: Song) => void
}
/** A picture, a name and who it is by; and one key joined to it, that brings all the rest. */
const SongRow = memo(function SongRow({
  s,
  n,
  on,
  pin,
  still,
  acts,
}: {
  s: Song
  n?: number
  on: boolean
  pin: boolean
  still: boolean
  /** its words are in this language */
  lang: string
  acts: RefObject<Acts>
}) {
  return (
    <div
      className={'songrow board' + (on ? ' on' : '') + (pin ? ' pin' : '')}
      aria-current={on || undefined}
      data-n={n}
      data-id={s.id}
      data-still={still || undefined}
      {...held(() => acts.current.look(s))}
      // the arrow is not there before the pointer is, and a quick hand is
      onClick={(e) => e.target === e.currentTarget && acts.current.look(s)}
    >
      {pin && (
        <span className="updn" aria-hidden="true">
          <Key>↑</Key>
          <Key>↓</Key>
        </span>
      )}
      <button className="plank" onClick={() => acts.current.play(s)}>
        <Cover url={s.cover} />
        {on && (
          <i className="on-air" aria-hidden="true">
            <AudioLines />
          </i>
        )}
        <b>{s.title}</b>
        <span>{s.artist}</span>
        <small>
          {!!s.mv && <em>MV</em>}
          {s.vip && <em>VIP</em>}
          {clock(s.duration)}
        </small>
      </button>
      <button
        className="tab"
        aria-label={tr('查看') + ' ' + s.title}
        aria-pressed={pin}
        onClick={() => acts.current.look(s)}
      >
        <ArrowRight />
      </button>
    </div>
  )
})
type Task =
  | { kind: 'create' }
  /** of a list that need not be open */
  | { kind: 'rename' | 'delete'; list?: List }
  | { kind: 'copy'; songs: Song[]; label: string }
  | { kind: 'del'; song: Song }
  | { kind: 'add'; songs: Song[]; label: string }
export function Cloud({
  source,
  trail,
  now,
  albums,
  collect,
  play,
  mixed,
  playOne,
  enqueue,
  keep,
  liked,
  heart,
  film,
  playing,
  deep,
  local,
  persist,
  refreshLikes,
  logout,
  close,
  initial,
  enter,
  connected,
  elsewhere,
}: {
  source: Source
  trail: Trail
  /** the song that is on */
  now?: number
  /** the albums that were collected here, on this device */
  albums: Hit[]
  collect: (albums: Hit[]) => boolean
  play: (songs: Song[], start?: number) => void
  /** all of them, at random */
  mixed: (songs: Song[]) => void
  playOne: (song: Song) => void
  /** what is given back takes it out again */
  enqueue: (song: Song, next: boolean) => () => void
  /** asks for the playlist that it is to go on */
  keep: (song: Song) => void
  liked: (song: Song) => boolean
  heart: (song: Song) => void
  /** plays its video */
  film: (song: Song) => void
  /** what is on, for as long as nothing is chosen */
  playing: Seen
  /** there is a page to go back to */
  deep: (on: boolean) => void
  local: List[]
  persist: (lists: List[]) => boolean
  refreshLikes: (lists: List[]) => Promise<void>
  logout: () => void
  close: () => void
  connected: (lists: List[]) => Promise<void>
  /** opens a page of another platform there */
  elsewhere: (platform: Source, page: Page) => void
  initial?: Page
  /** straight to the platform's own page to sign in, unless somebody is */
  enter?: boolean
}) {
  const cloud = window.media[source]
  // what NetEase's website lets this window do, the others do on their own page
  const outside = source !== 'cloud'
  const hot: List = {
    id: charts[source],
    name: tr('热歌榜'),
    count: outside ? 100 : 200,
    own: false,
  }
  const [user, setUser] = useState(trail.user)
  const [lists, setLists] = useState(trail.lists)
  const [shelf, setShelf] = useState(trail.shelf)
  const collected = [
    ...albums,
    ...shelf.filter((a) => !albums.some((b) => b.id === a.id)),
  ]
  const [newTarget, setNewTarget] = useState(false)
  const [history, turn] = useState<Page[]>(initial ? [initial] : trail.pages)
  const page = history.at(-1)
  /** as it was left, or nothing if nobody has been here yet */
  const [left] = useState(() => trail.left.get(page || FIRST))
  const search = page?.type === 'search' ? page : undefined
  const link = search && linkOf(search.keyword)
  const other = link === source ? undefined : link
  // songs may have been put on it since this page was opened
  const selected =
    page?.type === 'list'
      ? [...local, ...lists].find((l) => l.id === page.list.id) || page.list
      : undefined
  const folder = page?.type === 'folder' ? page.folder : undefined
  const folders = useFolders()
  const reading = useReading()
  const [detail, setDetail] = useState(left?.detail)
  /** what the search finds in the folders of this device */
  const [mine, setMine] = useState(left?.mine || [])
  /** what the next page is filtered by from the start */
  const preset = useRef('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [query, filter] = useState(left?.query || '')
  const [task, setTask] = useState<Task>()
  const [revision, refresh] = useState(0)
  /** the next part of a search did not come */
  const [stuck, setStuck] = useState(false)
  /** from this row on nothing is printed anew: it was here before, or it comes in
      under what is there */
  const [still, setStill] = useState(left ? 0 : Infinity)
  const article = useRef<HTMLElement>(null)
  const here = useRef<() => void>(() => {})
  here.current = () => {
    trail.pages = history
    trail.left.set(page || FIRST, {
      detail,
      mine,
      query,
      ...seenIn(article.current!),
    })
  }
  useLayoutEffect(() => () => here.current(), [])
  useLayoutEffect(() => {
    bringBack(
      article.current!,
      trail.left.get(page || FIRST) || { row: -1, at: 0 },
    )
  }, [page])
  /** To another page: a new one, or one from before as it was left. */
  function go(pages: Page[]) {
    choose(undefined)
    setSifting(false)
    here.current()
    const left = trail.left.get(pages.at(-1) || FIRST)
    turn(pages)
    setDetail(left?.detail)
    setMine(left?.mine || [])
    filter(left?.query ?? preset.current)
    setStill(left ? 0 : Infinity)
    setStuck(false)
    preset.current = ''
  }
  const all = [...lists, ...local]
  /** what somebody has chosen: it stands on the other half */
  const [chosen, choose] = useState<Chosen>()
  const [sifting, setSifting] = useState(false)
  /** the word that the column is searched for, once somebody has asked for that */
  const [sought, seek] = useState<string>()
  const narrow = useMedia(HAND)
  // a file of this computer can only go on a list of this computer
  const files = task?.kind === 'add' && task.songs.some((s) => s.file)
  const owned = all.filter(
    (l) => l.own && (l.songs || (!files && (!outside || l.dirId))),
  )
  const editable =
    selected?.own && (!outside || !!selected.songs || !!selected.dirId)
  async function run(fn: () => Promise<void>) {
    setBusy(true)
    setMessage('')
    try {
      await fn()
    } catch (e) {
      setMessage(
        (task?.kind === 'add'
          ? tr('平台未确认添加，请核对账号或选择本机歌单。')
          : tr('请求失败，请刷新核对结果后再操作。')) + fault('CHORUS', e),
      )
    } finally {
      setBusy(false)
    }
  }
  async function sync() {
    const account = await cloud('account')
    know(account, trail.lists)
    const items = (account && (await cloud('lists'))) || []
    know(account, items)
    trail.asked = true
    // the lists do not wait for these, and are there without them
    if (account && !outside)
      void cloud('shelf').then(
        (found) => setShelf((trail.shelf = found)),
        (e) => fault('CHORUS', e),
      )
    return items
  }
  async function signIn() {
    await cloud('login')
    const fresh = await sync()
    if (await cloud('account')) await connected(fresh)
    else setMessage(tr('尚未检测到登录，请在官网完成确认。'))
  }
  function know(user: User | null, lists: List[]) {
    setUser((trail.user = user))
    setLists((trail.lists = lists))
    if (!user) setShelf((trail.shelf = []))
  }
  useEffect(() => {
    // what is known already stands there, and nothing has to be waited for
    if (trail.asked && !enter) void sync().catch((e) => fault('CHORUS', e))
    else
      void run(async () => {
        await sync()
        if (enter && !trail.user) await signIn()
      })
  }, [])
  useEffect(() => {
    deep(!!page)
    trail.back = () => {
      go(history.slice(0, -1))
      setMessage('')
    }
    trail.home = () => {
      if (page) go([])
      else scroller(article.current!).scrollTop = 0
      setMessage('')
    }
    return () => (trail.home = trail.back = undefined)
  })
  const loaded = useRef(revision)
  useEffect(() => {
    let stale = false
    const anew = loaded.current !== revision
    loaded.current = revision
    if (anew) setDetail(undefined)
    const known = !anew && !!detail
    if (!page) return
    // a list or a folder may have got other songs since
    if (known && page.type !== 'list' && page.type !== 'folder') return
    // with the network or without it, and before the platform has answered
    if (page.type === 'search' && page.kind === 'song' && !page.offset && !link)
      searchFolders(page.keyword).then(
        (songs) => !stale && setMine(songs),
        (e) => fault('CHORUS', e),
      )
    const load = async () => {
      if (other) return { name: '', songs: [], total: 0 }
      if (page.type === 'search') return cloud('search', page.keyword, page)
      if (page.type === 'folder') return openFolder(page.folder)
      if (page.type !== 'list') return cloud(page.type, page.id)
      const list = selected!
      return {
        name: list.name,
        cover: list.cover,
        songs: list.songs || (await cloud('songs', list.id)),
      }
    }
    load()
      .then((d) => {
        if (stale) return
        setDetail(d)
        if (page.type === 'artist')
          cloud('albums', page.id).then(
            (albums) => !stale && setDetail((d) => d && { ...d, albums }),
            (e) => fault('CHORUS', e),
          )
      })
      .catch((e) => {
        const code = fault('CHORUS', e)
        if (!stale && !known) setMessage(tr('详情加载失败，请重试') + code)
      })
    return () => {
      stale = true
    }
  }, [page, revision])
  /** The next part of what a search finds, under what is there already. */
  function find() {
    if (!search || !detail) return
    const { asked = 30 } = detail
    const from = page
    setStuck(false)
    cloud('search', search.keyword, { ...search, offset: asked }).then(
      (more) => {
        if (at.current !== from) return
        const some = more.songs.length || more.items?.length
        const add = <T extends { id: number | string }>(old: T[], all: T[]) => {
          const have = new Set(old.map((x) => x.id))
          return [...old, ...all.filter((x) => !have.has(x.id))]
        }
        setStill((n) => Math.min(n, (detail.items || detail.songs).length))
        setDetail((old) => {
          if (!old) return old
          return {
            ...old,
            songs: add(old.songs, more.songs),
            items: old.items && add(old.items, more.items || []),
            // some platforms count more than they give
            asked: some ? asked + 30 : Infinity,
          }
        })
      },
      (e) => {
        fault('CHORUS', e)
        if (at.current === from) setStuck(true)
      },
    )
  }
  const at = useRef<Page>(undefined)
  at.current = page
  function visit(p: Page) {
    setMessage('')
    go([...history, p])
  }
  function newFolder() {
    void run(async () => {
      const [first] = await addFolder()
      if (first) go([{ type: 'folder', folder: first }])
    })
  }
  function resultPage(hit: Hit): Exclude<Page, Search | { type: 'folder' }> {
    if (search?.kind === 'artist' || search?.kind === 'album')
      return { type: search.kind, id: hit.id }
    return {
      type: 'list',
      list: lists.find((l) => l.id === hit.id) || {
        ...hit,
        id: Number(hit.id),
        count: hit.count || 0,
        own: false,
      },
    }
  }
  function openResult(hit: Hit, action: 'play' | 'add') {
    const p = resultPage(hit)
    void run(async () => {
      const songs =
        p.type === 'list'
          ? await cloud('songs', p.list.id)
          : (await cloud(p.type, p.id)).songs
      if (!songs.length) setMessage(tr('没有可播放的歌曲'))
      else if (action === 'play') play(songs)
      else setTask({ kind: 'add', songs, label: hit.name })
    })
  }
  function changeSearch(next: Search) {
    setMessage('')
    go([...history.slice(0, -1), next])
  }
  function show(list: List) {
    setMessage('')
    go([{ type: 'list', list }])
  }
  async function apply(form: FormData) {
    if (!task) return
    const name = String(form.get('name') || '').trim()
    const kind = task.kind
    const target =
      kind === 'add'
        ? owned.find((l) => l.id === Number(form.get('target')))
        : ('list' in task && task.list) || selected
    const createTarget = task.kind === 'add' && form.get('target') === 'new'
    if (
      (createTarget || ['create', 'copy', 'rename'].includes(kind)) &&
      !name
    ) {
      setMessage(tr('请输入歌单名'))
      return
    }
    if (
      createTarget ||
      kind === 'copy' ||
      (kind === 'create' && form.get('where') === 'local')
    ) {
      const songs =
        task.kind === 'add'
          ? task.songs
          : task.kind === 'copy'
            ? task.songs
            : []
      const list = {
        id: -Date.now(),
        name,
        own: true,
        count: songs.length,
        songs,
        cover: songs[0]?.cover,
      }
      if (!persist([list, ...local])) return
      if (!createTarget) show(list)
    } else if (kind !== 'create' && target?.songs) {
      if (kind === 'delete') {
        if (!persist(local.filter((l) => l.id !== target.id))) return
        go([])
      } else {
        let songs = target.songs
        if (task.kind === 'add') {
          const ids = new Set(songs.map((s) => s.id))
          const additions = task.songs.filter((s) => !ids.has(s.id))
          if (!additions.length) {
            setMessage(tr('歌曲已在该歌单中'))
            return
          }
          songs = [...songs, ...additions]
        }
        if (task.kind === 'del')
          songs = songs.filter((s) => s.id !== task.song.id)
        const list = {
          ...target,
          name: name || target.name,
          songs,
          count: songs.length,
          cover: songs[0]?.cover,
        }
        if (!persist(local.map((l) => (l.id === target.id ? list : l)))) return
        if (
          kind !== 'add'
            ? !page || selected?.id === list.id
            : selected?.id === list.id
        )
          show(list)
      }
    } else {
      if (kind !== 'create' && !target) return
      const result = await cloud('edit', target?.id || 0, {
        op: kind,
        name,
        track:
          task.kind === 'add'
            ? task.songs.map((s) => s.id)
            : task.kind === 'del'
              ? task.song.id
              : undefined,
      })
      if (result.error) {
        setMessage(result.error)
        return
      }
      setTask(undefined)
      const updated = await sync()
      if (target?.special) await refreshLikes(updated)
      const item = updated.find((l) => l.id === result.id)
      if (kind === 'delete') go([])
      else if (item && (kind !== 'add' || selected?.id === item.id)) show(item)
    }
    setTask(undefined)
    setNewTarget(false)
    if (kind === 'add')
      setMessage(tr('已添加至「') + (createTarget ? name : target?.name) + '」')
  }
  const matches = (s: string) =>
    s.toLowerCase().includes(query.trim().toLowerCase())
  const rows = useMemo(
    () => detail?.songs.filter((s) => meant(s, query.trim())) || [],
    [detail, query],
  )
  const album =
    page?.type === 'album' && detail
      ? {
          id: page.id,
          name: detail.name,
          cover: detail.cover || detail.songs[0]?.cover,
          subtitle: detail.songs[0]?.artist,
          count: detail.songs.length,
        }
      : undefined
  const kept = !!album && albums.some((a) => a.id === album.id)
  const openAlbum = (id: number | string) => () => visit({ type: 'album', id })
  const acts = useRef<Acts>(null!)
  const same = (a: Chosen, b?: Chosen) => !!b && keyOf(a) === keyOf(b)
  /** Once more on the same: it goes back. */
  const pin = (next: Chosen) => {
    setMessage('')
    choose((old) => (same(next, old) ? undefined : next))
  }
  acts.current = {
    // the filter only finds the song: the whole list plays on
    play: (s) => {
      choose(undefined)
      if (search) playOne(s)
      else if (detail) play(detail.songs, detail.songs.indexOf(s))
    },
    look: (song) => pin({ kind: 'song', song }),
  }
  const aim = (task && 'list' in task && task.list) || selected
  /** the songs of a list that is not open */
  async function songsOf(c: Chosen): Promise<Song[]> {
    if (c.kind === 'list')
      return c.list.songs || c.songs || cloud('songs', c.list.id)
    if (c.kind === 'album' || c.kind === 'artist')
      return c.songs || (await cloud(c.kind, c.album.id)).songs
    if (c.kind === 'folder')
      return c.songs || (await openFolder(c.folder)).songs
    return c.kind === 'song' ? [c.song] : []
  }
  // how many there are, and how long that takes, comes after the picture
  const wanted =
    chosen && chosen.kind !== 'song' && chosen.kind !== 'me' && !chosen.songs
      ? chosen
      : undefined
  useEffect(() => {
    if (!wanted) return
    let stale = false
    songsOf(wanted).then(
      (songs) =>
        !stale &&
        choose((old) => (old === wanted ? { ...wanted, songs } : old)),
      (e) => fault('CHORUS', e),
    )
    return () => {
      stale = true
    }
  }, [wanted])
  const every = (c: Chosen, f: (songs: Song[]) => void) => () =>
    void run(async () => {
      const songs = await songsOf(c)
      if (songs.length) f(songs)
      else setMessage(tr('没有可播放的歌曲'))
    })
  const keyOfRow = (id: number) =>
    article.current?.querySelector<HTMLElement>(
      `.songrow[data-id="${id}"] > .tab`,
    )
  const put = (songs: Song[], next: boolean) => (key: HTMLElement) => {
    const undo = (next ? [...songs].reverse() : songs).map((s) =>
      enqueue(s, next),
    )
    const name =
      songs.length > 1
        ? songs.length + ' ' + tr('首')
        : '「' + songs[0].title + '」'
    queued(
      keyOfRow(songs[0].id) || key,
      name + (next ? tr('将在下一首播放') : tr('已加入队尾')),
      songs.length > 1 ? undefined : undo[0],
    )
    // what became of it is told under the panel
    if (matchMedia(TALL).matches) choose(undefined)
  }
  async function refreshAll() {
    const fresh = await sync()
    await refreshLikes(fresh)
    refresh(revision + 1)
  }
  function songActs(s: Song): Act[] {
    const list: (Act | false)[] = [
      {
        key: 'ENTER',
        code: 'Enter',
        label: tr('播放'),
        main: true,
        run: () => acts.current.play(s),
      },
      { key: 'N', code: 'KeyN', label: tr('下一首播放'), run: put([s], true) },
      { key: 'Q', code: 'KeyQ', label: tr('加入队尾'), run: put([s], false) },
      { key: 'A', code: 'KeyA', label: tr('加入歌单'), run: () => keep(s) },
      {
        key: 'H',
        code: 'KeyH',
        label: tr('喜欢'),
        on: liked(s),
        run: () => heart(s),
      },
      !!s.mv && {
        key: 'M',
        code: 'KeyM',
        label: tr('看 MV'),
        run: () => film(s),
      },
      !!editable && {
        key: 'DEL',
        code: 'Delete',
        label: tr('从歌单移除'),
        bad: true,
        run: () => setTask({ kind: 'del', song: s }),
      },
    ]
    return list.filter((a): a is Act => !!a)
  }
  function listActs(c: Chosen): Act[] {
    const list = c.kind === 'list' ? c.list : undefined
    const own = list?.own && !list.special && (!outside || !!list.songs)
    const mine = c.kind === 'album' && !shelf.some((a) => a.id === c.album.id)
    const have = c.kind === 'album' && albums.some((a) => a.id === c.album.id)
    const all: (Act | false | undefined)[] = [
      {
        key: 'ENTER',
        code: 'Enter',
        label: tr('播放全部'),
        main: true,
        run: every(c, (songs) => play(songs)),
      },
      { key: 'R', code: 'KeyR', label: tr('随机播放'), run: every(c, mixed) },
      {
        key: 'Q',
        code: 'KeyQ',
        label: tr('加入队尾'),
        run: (key) => every(c, (songs) => put(songs, false)(key))(),
      },
      {
        key: 'A',
        code: 'KeyA',
        label: tr('加入歌单'),
        run: every(c, (songs) =>
          setTask({ kind: 'add', songs, label: nameOf(c) }),
        ),
      },
      // what is on this device already needs no copy
      c.kind !== 'folder' &&
        !list?.songs && {
          key: 'C',
          code: 'KeyC',
          label: tr('另存到本机'),
          run: every(c, (songs) =>
            setTask({ kind: 'copy', songs, label: nameOf(c) }),
          ),
        },
      own && {
        key: 'E',
        code: 'KeyE',
        label: tr('重命名'),
        run: () => setTask({ kind: 'rename', list }),
      },
      own && {
        key: 'DEL',
        code: 'Delete',
        label: tr('删除歌单'),
        bad: true,
        run: () => setTask({ kind: 'delete', list }),
      },
      c.kind === 'folder' && {
        key: 'U',
        code: 'KeyU',
        label: tr('重新扫描'),
        run: () => (
          choose({ kind: 'folder', folder: c.folder }),
          refresh(revision + 1)
        ),
      },
      c.kind === 'folder' && {
        key: 'I',
        code: 'KeyI',
        label: tr('添加音乐文件夹'),
        run: newFolder,
      },
      c.kind === 'folder' &&
        !!c.folder.id && {
          key: 'DEL',
          code: 'Delete',
          label: tr('移除文件夹'),
          hint: tr('只从列表移除，文件本身不会改动。'),
          bad: true,
          run: () => run(async () => (await dropFolder(c.folder.id), go([]))),
        },
      c.kind === 'album' &&
        mine && {
          key: 'H',
          code: 'KeyH',
          label: have ? tr('取消收藏') : tr('收藏专辑'),
          on: have,
          run: () =>
            collect(
              have
                ? albums.filter((a) => a.id !== c.album.id)
                : [c.album, ...albums],
            ),
        },
    ]
    return all.filter((a): a is Act => !!a)
  }
  const me: Act[] = user
    ? [
        {
          key: 'U',
          code: 'KeyU',
          label: tr('同步歌单'),
          main: true,
          run: () => run(refreshAll),
        },
        ...(outside
          ? [
              {
                key: 'E',
                code: 'KeyE',
                label: tr('官网管理'),
                run: () =>
                  void run(
                    async () => (await cloud('manage'), await sync(), go([])),
                  ),
              },
            ]
          : []),
        {
          key: 'DEL',
          code: 'Delete',
          label: tr('退出登录'),
          bad: true,
          run: () =>
            run(
              async () => (
                await cloud('logout'),
                logout(),
                know(null, []),
                go([])
              ),
            ),
        },
      ]
    : []
  const nameOf = (c: Chosen) =>
    c.kind === 'song'
      ? c.song.title
      : c.kind === 'list'
        ? c.list.id === 0 && c.list.songs
          ? tr(c.list.name)
          : c.list.name
        : c.kind === 'album' || c.kind === 'artist'
          ? c.album.name
          : c.kind === 'folder'
            ? c.folder.id
              ? c.folder.name
              : tr(c.folder.name)
            : user?.name || tr(names[source])
  const long = (songs?: Song[]) => {
    const all = (songs || []).reduce((n, s) => n + s.duration, 0)
    return Math.max(1, Math.round(all / 60)) + ' ' + tr('分钟')
  }
  const many = (n?: number) => (n === undefined ? '…' : n + ' ' + tr('首'))
  const kindOf = (c: Chosen) =>
    c.kind === 'me'
      ? tr(names[source])
      : c.kind === 'folder'
        ? tr('本机音乐')
        : c.kind === 'album' || c.kind === 'artist'
          ? tr(c.kind === 'album' ? '专辑' : '歌手')
          : c.kind === 'list' && c.list.songs
            ? tr('本机歌单')
            : tr(names[source])
  const spot = rows.findIndex(
    (s) => chosen?.kind === 'song' && s.id === chosen.song.id,
  )
  /** what is open, as something that can be chosen */
  const whole: Chosen | undefined = !detail
    ? undefined
    : folder
      ? { kind: 'folder', folder, songs: detail.songs }
      : selected
        ? {
            kind: 'list',
            list: { ...selected, cover: detail.cover || selected.cover },
            songs: detail.songs,
          }
        : album
          ? { kind: 'album', album, songs: detail.songs }
          : page?.type === 'artist'
            ? {
                kind: 'artist',
                album: { id: page.id, name: detail.name, cover: detail.cover },
                songs: detail.songs,
              }
            : undefined
  /** what its maker has written about it, once it is open */
  const about = !!whole && same(whole, chosen) && detail?.description
  const seen: Seen = !chosen
    ? playing
    : {
        busy,
        foot: about && (
          <p className="look-about" title={about}>
            {about}
          </p>
        ),
        id: keyOf(chosen),
        title: nameOf(chosen),
        cover:
          chosen.kind === 'song'
            ? chosen.song.cover
            : chosen.kind === 'list'
              ? chosen.list.cover || chosen.songs?.[0]?.cover
              : chosen.kind === 'album' || chosen.kind === 'artist'
                ? chosen.album.cover
                : chosen.kind === 'folder'
                  ? chosen.songs?.[0]?.cover
                  : lists.find((l) => l.special)?.cover,
        place:
          spot >= 0
            ? String(spot + 1).padStart(2, '0') +
              ' / ' +
              String(rows.length).padStart(2, '0')
            : undefined,
        acts:
          chosen.kind === 'song'
            ? songActs(chosen.song)
            : chosen.kind === 'me'
              ? me
              : listActs(chosen),
        facts:
          chosen.kind === 'song' ? (
            <>
              {chosen.song.artists.map((a, i) =>
                a.id ? (
                  <button
                    key={i}
                    onClick={() => visit({ type: 'artist', id: a.id })}
                  >
                    {a.name}
                  </button>
                ) : (
                  <span key={i}>{a.name}</span>
                ),
              )}
              {chosen.song.album &&
                (chosen.song.album.id ? (
                  <button
                    onClick={() =>
                      visit({ type: 'album', id: chosen.song.album!.id })
                    }
                  >
                    {chosen.song.album.name}
                  </button>
                ) : (
                  <span>{chosen.song.album.name}</span>
                ))}
              <span>{clock(chosen.song.duration)}</span>
              {chosen.song.vip && <span>VIP</span>}
            </>
          ) : chosen.kind === 'me' ? (
            <>
              <span>{kindOf(chosen)}</span>
              {user && (
                <span>
                  {lists.length} {tr('张歌单')}
                </span>
              )}
            </>
          ) : (
            <>
              <span>{kindOf(chosen)}</span>
              <span>{many(chosen.songs?.length)}</span>
              {!!chosen.songs?.length && <span>{long(chosen.songs)}</span>}
            </>
          ),
      }
  /** The next one of what can be chosen, in the list or in the column beside it. */
  function step(by: 1 | -1) {
    if (chosen && chosen.kind !== 'song') {
      const all = [
        ...document.querySelectorAll<HTMLElement>(
          '.cloud > nav .board[data-key]',
        ),
      ]
      const i = all.findIndex((el) => el.dataset.key === keyOf(chosen))
      const next = all[i + by]
      next?.querySelector<HTMLElement>('.tab')?.click()
      next?.scrollIntoView({ block: 'nearest' })
      return
    }
    if (!rows.length) return
    const from =
      spot >= 0 ? spot : rows.findIndex((s) => s.id === now) - (by > 0 ? 1 : -1)
    const song = rows[Math.min(rows.length - 1, Math.max(0, from + by))]
    if (!song || (chosen && song === rows[spot])) return
    choose({ kind: 'song', song })
    // the row that the mouse happens to be on is not meant
    document.documentElement.classList.remove('mouse')
    requestAnimationFrame(() =>
      keyOfRow(song.id)?.parentElement!.scrollIntoView({ block: 'nearest' }),
    )
  }
  const hand = useRef<(e: KeyboardEvent) => void>(() => {})
  hand.current = (e) => {
    if (e.ctrlKey || e.altKey || e.metaKey || typing(e.target)) return
    if (document.querySelector('dialog[open], .notice-pick')) return
    if (/ring-(view|drag|snap)/.test(document.documentElement.className)) return
    const done = () => {
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    if (e.code === 'ArrowDown' || e.code === 'ArrowUp') {
      done()
      return step(e.code === 'ArrowDown' ? 1 : -1)
    }
    if (e.code === 'Escape') {
      // the panel of the sizes takes it for itself
      if (document.querySelector('.sizer')) return
      done()
      if (chosen) choose(undefined)
      else if (page) trail.back?.()
      else close()
      return
    }
    if (!chosen || e.repeat) return
    // a key that has the focus is pressed by itself
    if (
      e.code === 'Enter' &&
      (e.target as Element).closest?.('.look, .cmd, .rail, .deck')
    )
      return
    const act = seen.acts.find((a) => a.code === e.code)
    if (!act) return
    done()
    act.run(
      document.querySelector<HTMLElement>(`.look [data-code="${act.code}"]`)!,
    )
  }
  useEffect(() => {
    const key = (e: KeyboardEvent) => hand.current(e)
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])
  /** One slab of the column: a name, and how many. */
  const slab = (
    c: Chosen,
    count: ReactNode,
    open: () => void,
    active: boolean,
    cover?: string,
  ) => (
    <div
      className={
        'board' + (active ? ' at' : '') + (same(c, chosen) ? ' pin' : '')
      }
      key={keyOf(c)}
      data-key={keyOf(c)}
      {...held(() => pin(c))}
    >
      <button className="plank" onClick={open}>
        {cover !== undefined && <Cover url={cover || undefined} />}
        <b>{nameOf(c)}</b>
      </button>
      <button
        className="tab"
        aria-label={tr('查看') + ' ' + nameOf(c)}
        onClick={() => pin(c)}
      >
        <span style={{ '--d': String(count).length } as React.CSSProperties}>
          {count}
        </span>
        <ArrowRight />
      </button>
    </div>
  )
  const listSlab = (l: List) =>
    slab(
      { kind: 'list', list: l },
      l.count,
      () => show(l),
      selected?.id === l.id,
      l.cover || '',
    )
  const tile = (a: Hit) => (
    <button className="tile" key={a.id} onClick={openAlbum(a.id)}>
      <Cover url={a.cover} size={320} />
      <span>
        <b>{a.name}</b>
        <small>{a.count || ''}</small>
      </span>
    </button>
  )
  const row = (s: Song, i: number, n?: number, quiet = i >= still) => (
    <SongRow
      key={i}
      s={s}
      n={n}
      on={s.id === now}
      pin={chosen?.kind === 'song' && chosen.song.id === s.id}
      still={quiet}
      lang={document.documentElement.lang}
      acts={acts}
    />
  )
  /** what the platform asks for, and what went wrong: where somebody is looking */
  const notes = (
    <>
      {outside && !user && !search && (
        <small>{tr('请在官网点击登录并确认，完成后窗口会自动关闭。')}</small>
      )}
      {source === 'kugou' && !page && (
        <small>
          {tr(
            '酷狗网页看不到个人歌单。在酷狗里分享歌单，把链接粘贴到搜索框就能打开。',
          )}
        </small>
      )}
    </>
  )
  const status = !task && (message || (busy && !page)) && (
    <p role="status">
      <Said text={message || '正在同步…'} report />
    </p>
  )
  const fits = (name: string) =>
    !sought || name.toLowerCase().includes(sought.trim().toLowerCase())
  const found = (l: List) => fits(nameOf({ kind: 'list', list: l }))
  const plenty = all.length + collected.length > 9
  const labels = {
    create: tr('新建歌单'),
    rename: tr('重命名'),
    copy: tr('另存到本机'),
    delete: tr('删除歌单'),
    add: tr('加入歌单'),
    del: tr('移除歌曲'),
  }
  return (
    <>
      <section className="cloud" data-page={page ? page.type : 'home'}>
        <nav>
          {narrow && !page && notes}
          {narrow && !page && status}
          {!user && (
            <div>
              <button
                className="plate-key main sign"
                disabled={busy}
                onClick={() => run(signIn)}
              >
                <b>{tr(signs[source])}</b>
              </button>
            </div>
          )}
          {sought !== undefined ? (
            <div className="big sift">
              <input
                autoFocus
                aria-label={tr('筛选歌单')}
                placeholder={tr('筛选歌单')}
                value={sought}
                onChange={(e) => seek(e.target.value)}
                onKeyDown={(e) => e.key === 'Escape' && seek(undefined)}
              />
              <button aria-label={tr('关闭')} onClick={() => seek(undefined)}>
                <X />
              </button>
            </div>
          ) : (
            plenty && (
              <div className="sift-at">
                <button
                  className="sift-key"
                  aria-label={tr('筛选歌单')}
                  title={tr('筛选歌单')}
                  onClick={() => seek('')}
                >
                  <ListFilter />
                </button>
              </div>
            )
          )}
          {hasFolders() && !sought && (
            <div>
              <h4>{tr('本机音乐')}</h4>
              {[...(folders.length > 1 ? [EVERY] : []), ...folders].map((f) =>
                slab(
                  { kind: 'folder', folder: f },
                  f.id ? f.count : folders.reduce((n, x) => n + x.count, 0),
                  () => {
                    setMessage('')
                    go([{ type: 'folder', folder: f }])
                  },
                  folder?.id === f.id,
                ),
              )}
              <button className="gap-row" disabled={busy} onClick={newFolder}>
                {tr('添加音乐文件夹')}
              </button>
            </div>
          )}
          {[
            { label: tr('本机歌单'), some: local.filter(found) },
            {
              label: tr('我创建的'),
              some: lists.filter((l) => l.own && found(l)),
              more: !sought,
            },
            {
              label: tr('我收藏的'),
              some: [...lists.filter((l) => !l.own), hot].filter(found),
            },
          ].map(
            ({ label, some, more }) =>
              (some.length > 0 || more) && (
                <div key={label}>
                  <h4>{label}</h4>
                  {some.map(listSlab)}
                  {more && (
                    <button
                      className="gap-row"
                      onClick={() => setTask({ kind: 'create' })}
                    >
                      {tr('新建歌单')}
                    </button>
                  )}
                </div>
              ),
          )}
          {collected.some((a) => fits(a.name)) && (
            <div>
              <h4>{tr('收藏的专辑')}</h4>
              {collected
                .filter((a) => fits(a.name))
                .map((a) =>
                  slab(
                    { kind: 'album', album: a },
                    a.count || '',
                    () => {
                      setMessage('')
                      go([{ type: 'album', id: a.id }])
                    },
                    album?.id === a.id,
                    a.cover || '',
                  ),
                )}
            </div>
          )}
          {user && !sought && (
            <div>
              <h4>{tr('我的账号')}</h4>
              {slab({ kind: 'me' }, '', () => pin({ kind: 'me' }), false)}
            </div>
          )}
        </nav>
        <article ref={article}>
          {!(narrow && !page) && notes}
          {search && (
            <header className="head">
              <h2
                style={
                  {
                    '--em': tallWidth(search.keyword).all,
                  } as React.CSSProperties
                }
                title={search.keyword}
              >
                <Tall text={search.keyword} />
              </h2>
              <div className="kinds" role="tablist">
                {(Object.keys(categories) as Search['kind'][])
                  .filter((kind) => !link || kind === search.kind)
                  .map((kind) => (
                    <button
                      key={kind}
                      role="tab"
                      aria-selected={kind === search.kind}
                      onClick={() =>
                        changeSearch({ ...search, kind, offset: 0 })
                      }
                    >
                      <b>{tr(categories[kind])}</b>
                      {kind === search.kind && !link && (
                        <small>{detail?.total ?? '…'}</small>
                      )}
                    </button>
                  ))}
              </div>
            </header>
          )}
          {page && !search && (
            <header className="head">
              <Cover
                url={
                  whole
                    ? seenCover(whole) || detail?.songs[0]?.cover
                    : detail?.cover || detail?.songs[0]?.cover
                }
                size={320}
              />
              <h2
                style={
                  {
                    '--em': tallWidth(
                      detail?.name || selected?.name || folder?.name || '',
                    ).all,
                  } as React.CSSProperties
                }
                title={detail?.name}
              >
                <Tall
                  text={
                    selected?.id === 0 && selected.songs
                      ? tr(selected.name)
                      : detail?.name || selected?.name || folder?.name || ' '
                  }
                />
              </h2>
              <p>
                {[
                  whole && kindOf(whole),
                  many(detail?.songs.length),
                  !!detail?.songs.length && long(detail.songs),
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              {sifting ? (
                <div className="big sift">
                  <input
                    autoFocus
                    aria-label={tr('筛选')}
                    placeholder={tr('筛选歌曲、歌手或专辑')}
                    value={query}
                    onChange={(e) => (
                      choose(undefined),
                      filter(e.target.value)
                    )}
                    onKeyDown={(e) => {
                      if (e.key !== 'Escape') return
                      filter('')
                      setSifting(false)
                    }}
                  />
                  <small>{rows.length}</small>
                  <button
                    aria-label={tr('关闭')}
                    onClick={() => {
                      filter('')
                      setSifting(false)
                    }}
                  >
                    <X />
                  </button>
                </div>
              ) : (
                <div className="big">
                  <button disabled={!rows.length} onClick={() => play(rows)}>
                    <Play />
                    <b>{query ? tr('播放筛选结果') : tr('播放全部')}</b>
                  </button>
                  <button
                    aria-label={tr('随机播放')}
                    title={tr('随机播放')}
                    disabled={rows.length < 2}
                    onClick={() => mixed(rows)}
                  >
                    <Shuffle />
                  </button>
                  <button
                    aria-label={tr('筛选')}
                    title={tr('筛选歌曲、歌手或专辑')}
                    onClick={() => setSifting(true)}
                  >
                    <ListFilter />
                  </button>
                  {whole && (
                    <button
                      aria-label={tr('更多')}
                      title={tr('更多')}
                      aria-pressed={same(whole, chosen)}
                      onClick={() => pin(whole)}
                    >
                      <ArrowRight />
                    </button>
                  )}
                </div>
              )}
            </header>
          )}
          {detail?.note && <small role="note">{tr(detail.note)}</small>}
          {!(narrow && !page) && status}
          {search && mine.length > 0 && (
            <div className="library mine">
              <h4>
                {tr('本机音乐')} <small>{mine.length}</small>
                {mine.length > FEW && (
                  <button
                    onClick={() => {
                      preset.current = search.keyword
                      const [only] = folders
                      visit({
                        type: 'folder',
                        folder: folders.length > 1 ? EVERY : only,
                      })
                    }}
                  >
                    {tr('查看全部')}
                  </button>
                )}
              </h4>
              {mine.slice(0, FEW).map((s, i) => row(s, i))}
              <h4>{tr(names[source])}</h4>
            </div>
          )}
          {!page ? (
            <div className="overview">
              <h2>
                <Tall text={tr('全部歌单')} />
              </h2>
              <div className="tiles">
                {[...all, hot].filter(found).map((l) => (
                  <button className="tile" key={l.id} onClick={() => show(l)}>
                    <Cover
                      url={l.cover || (l === hot ? './2.jpg' : undefined)}
                      size={320}
                    />
                    <span>
                      <b>{l.id === 0 && l.songs ? tr(l.name) : l.name}</b>
                      <small>{l.count}</small>
                    </span>
                  </button>
                ))}
                {collected.filter((a) => fits(a.name)).map(tile)}
              </div>
            </div>
          ) : detail ? (
            <>
              {!!detail.albums?.length && !query && (
                <div className="albums" data-wide={detail.wide || undefined}>
                  <h4>
                    {tr('专辑')} <small>{detail.albums.length}</small>
                    {detail.albums.length > 4 && (
                      <button
                        onClick={() =>
                          setDetail({ ...detail, wide: !detail.wide })
                        }
                      >
                        {detail.wide ? tr('收起') : tr('查看全部')}
                      </button>
                    )}
                  </h4>
                  <div className="tiles">
                    {detail.albums
                      .slice(0, detail.wide ? undefined : 9)
                      .map(tile)}
                  </div>
                </div>
              )}
              {search && search.kind !== 'song' ? (
                <div className="library hits">
                  {other ? (
                    <div className="tools">
                      <p>{tr('这是另一个平台的链接，切换过去就能打开。')}</p>
                      <button
                        className="acid"
                        onClick={() => elsewhere(other, search)}
                      >
                        {tr('切换并打开')} · {tr(names[other])}
                      </button>
                    </div>
                  ) : (
                    !detail.items?.length && <p>{tr('没有匹配结果')}</p>
                  )}
                  {detail.items?.map((hit, i) => (
                    <div
                      className="songrow board"
                      key={hit.id}
                      data-still={i >= still || undefined}
                    >
                      <button
                        className="plank"
                        onClick={() => visit(resultPage(hit))}
                      >
                        <Cover url={hit.cover} />
                        <b>{hit.name}</b>
                        <span>{hit.subtitle}</span>
                        <small>{hit.count ? many(hit.count) : ''}</small>
                      </button>
                      <button
                        className="tab"
                        disabled={busy}
                        aria-label={tr('播放') + ' ' + hit.name}
                        title={
                          search.kind === 'artist'
                            ? tr('播放热门')
                            : tr('播放全部')
                        }
                        onClick={() => openResult(hit, 'play')}
                      >
                        <Play />
                      </button>
                    </div>
                  ))}
                </div>
              ) : rows.length ? (
                <Shelf
                  key={history.length + ' ' + detail.name}
                  count={rows.length}
                  first={trail.left.get(page || FIRST)?.n ?? -1}
                  port={scroller}
                >
                  {(n, quiet) => row(rows[n], n, n, quiet || n >= still)}
                </Shelf>
              ) : (
                <div className="library">
                  <p>
                    {folder && !detail.songs.length
                      ? tr('这个文件夹里没有能播放的音乐。')
                      : !detail.songs.length
                        ? editable
                          ? tr('歌单还是空的。选一首歌，再选「加入歌单」。')
                          : tr('没有可播放的歌曲')
                        : tr('没有匹配的歌曲')}
                  </p>
                </div>
              )}
              {search &&
                !link &&
                (detail.asked || 30) < (detail.total || 0) &&
                (stuck ? (
                  <button className="find-more" onClick={find}>
                    <RefreshCw />
                    {tr('重新加载')}
                  </button>
                ) : (
                  <More key={detail.asked} show={find} />
                ))}
            </>
          ) : (
            <p>
              {folder && reading && !message ? (
                tr('正在读取') +
                ' ' +
                reading.done +
                ' / ' +
                reading.total +
                '…'
              ) : message ? (
                <button
                  onClick={() => {
                    setMessage('')
                    refresh(revision + 1)
                  }}
                >
                  {tr('重新加载')}
                </button>
              ) : (
                tr('读取中…')
              )}
            </p>
          )}
        </article>
        {task && (
          <Editor
            title={labels[task.kind]}
            cancel={() => {
              setTask(undefined)
              setNewTarget(false)
              setMessage('')
            }}
          >
            <form
              onSubmit={(e) => {
                e.preventDefault()
                const form = new FormData(e.currentTarget)
                void run(() => apply(form))
              }}
            >
              {task.kind === 'create' && (
                <select name="where">
                  <option value="local">{tr('本机')}</option>
                  {user && !outside && (
                    <option value="cloud">{tr('网易云 · 新建私密歌单')}</option>
                  )}
                </select>
              )}
              {['create', 'copy', 'rename'].includes(task.kind) && (
                <input
                  name="name"
                  ref={(el) => {
                    setTimeout(() => el?.select(), 60)
                  }}
                  placeholder={tr('歌单名')}
                  required
                  maxLength={40}
                  defaultValue={
                    task.kind === 'create'
                      ? ''
                      : (task.kind === 'copy'
                          ? task.label
                          : ('list' in task && task.list?.name) ||
                            detail?.name ||
                            ''
                        ).slice(0, 40)
                  }
                />
              )}
              {task.kind === 'add' && (
                <>
                  <p>
                    {task.label} · {task.songs.length} {tr('首')}
                  </p>
                  <select
                    name="target"
                    aria-label={tr('目标歌单')}
                    key={owned.map((l) => l.id).join(',')}
                    disabled={busy}
                    onChange={(e) => setNewTarget(e.target.value === 'new')}
                  >
                    {owned.map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.songs ? tr('本机') : tr(names[source])} ·{' '}
                        {l.id === 0 && l.songs ? tr(l.name) : l.name}
                      </option>
                    ))}
                    <option value="new">{tr('＋ 新建本机歌单并加入')}</option>
                  </select>
                  {(newTarget || !owned.length) && (
                    <input
                      name="name"
                      required
                      placeholder={tr('歌单名')}
                      maxLength={40}
                    />
                  )}
                </>
              )}
              {['del', 'delete', 'rename'].includes(task.kind) && (
                <p>
                  {aim?.songs
                    ? tr('本机')
                    : tr('将直接修改') + tr(names[source]) + tr('账号')}{' '}
                  · {aim?.name} {task.kind === 'del' && ' / ' + task.song.title}
                </p>
              )}
              {message && (
                <p role="status">
                  <Said text={message} report />
                </p>
              )}
              <div className="tools">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => {
                    setTask(undefined)
                    setNewTarget(false)
                    setMessage('')
                  }}
                >
                  {tr('取消')}
                </button>
                <button className="acid" disabled={busy}>
                  {tr('确认')}
                  {labels[task.kind]}
                </button>
              </div>
            </form>
          </Editor>
        )}
      </section>
      <Panel seen={seen} move={step} close={() => choose(undefined)} />
    </>
  )
}
const keyOf = (c: Chosen) =>
  c.kind === 'song'
    ? 's' + c.song.id
    : c.kind === 'list'
      ? 'l' + c.list.id
      : c.kind === 'album' || c.kind === 'artist'
        ? (c.kind === 'album' ? 'a' : 'p') + c.album.id
        : c.kind === 'folder'
          ? 'f' + c.folder.id
          : 'me'
const seenCover = (c: Chosen) =>
  c.kind === 'list'
    ? c.list.cover
    : c.kind === 'album' || c.kind === 'artist'
      ? c.album.cover
      : undefined
/** so many songs of this device stand over what the platform has */
const FEW = 6
/** The end of what is there: seen, or nearly, it brings some more. */
function More({ show }: { show: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const el = ref.current!
    const watch = new IntersectionObserver(
      // a busy computer tells several looks at once, the oldest first
      (looks) => looks.some((look) => look.isIntersecting) && show(),
      // ahead of what is seen, which the part that is scrolled would cut off
      { root: scroller(el), rootMargin: '900px' },
    )
    watch.observe(el)
    return () => watch.disconnect()
  }, [])
  return (
    <p ref={ref} className="more">
      …
    </p>
  )
}
function Editor({
  title,
  children,
  cancel,
}: {
  title: string
  children: React.ReactNode
  cancel: () => void
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useLayoutEffect(() => {
    const el = dialog.current!
    pullOut(el)
    // it goes without being closed
    return () => pushIn(el)
  }, [])
  return (
    <Drawer
      ref={dialog}
      word="PLAYLIST"
      title={title}
      close={cancel}
      onCancel={cancel}
    >
      <div className="drawer-body">{children}</div>
    </Drawer>
  )
}
