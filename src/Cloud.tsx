import { tr } from './language'
import { fault } from './faults'
import { Said } from './report'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
} from 'react'
import {
  ChevronLeft,
  Play,
  Plus,
  RefreshCw,
  X,
  Minus,
  ListPlus,
  ListStart,
  Folder as FolderIcon,
  FolderPlus,
  Shuffle,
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
import { MvMark, Tall } from './frame'
import { linkOf } from './links'
import { queued } from './queued'
import { Drawer } from './drawer'
import { pullOut, pushIn } from './pull'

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
type Hit = Entity & { cover?: string; subtitle?: string; count?: number }
type Detail = {
  note?: string
  items?: Hit[]
  total?: number
  name: string
  description?: string
  cover?: string
  songs: Song[]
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
export const qualities: Record<string, string> = {
  standard: '标准',
  higher: '较高',
  exhigh: '极高',
  lossless: '无损',
  hires: 'Hi-Res',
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
  ): Promise<{ url?: string; level?: string; br?: number; error?: string }>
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
  artistsOnly,
}: {
  song: Song
  visit: (page: Page) => void
  artistsOnly?: boolean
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
      {!artistsOnly && song.album && !!song.album.id && (
        <button
          title={song.album.name}
          onClick={() => visit({ type: 'album', id: song.album!.id })}
        >
          {song.album.name}
        </button>
      )}
      {!artistsOnly && song.file && song.album && (
        <small title={song.album.name}>{song.album.name}</small>
      )}
    </div>
  )
}
type Task =
  | { kind: 'create' | 'rename' | 'delete' | 'copy' }
  | { kind: 'del'; song: Song }
  | { kind: 'add'; songs: Song[]; label: string }
/** The library closes under the pointer once a song is picked. For whoever is
    used to double clicks, the second one must not press what stands there now. */
function single(first: MouseEvent) {
  if (!first.detail) return
  const again = (e: globalThis.MouseEvent) => {
    if (Math.hypot(e.clientX - first.clientX, e.clientY - first.clientY) > 6)
      return
    e.stopPropagation()
    e.preventDefault()
  }
  window.addEventListener('click', again, true)
  setTimeout(() => window.removeEventListener('click', again, true), 500)
}

export function Cloud({
  source,
  play,
  mixed,
  playOne,
  enqueue,
  local,
  persist,
  refreshLikes,
  logout,
  close,
  initial,
  connected,
  elsewhere,
}: {
  source: Source
  play: (songs: Song[], start?: number) => void
  /** all of them, at random */
  mixed: (songs: Song[]) => void
  playOne: (song: Song) => void
  /** what is given back takes it out again */
  enqueue: (song: Song, next: boolean) => () => void
  local: List[]
  persist: (lists: List[]) => boolean
  refreshLikes: (lists: List[]) => Promise<void>
  logout: () => void
  close: () => void
  connected: (lists: List[]) => Promise<void>
  /** opens a page of another platform there */
  elsewhere: (platform: Source, page: Page) => void
  initial?: Page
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
  const [user, setUser] = useState<User | null>(null)
  const [lists, setLists] = useState<List[]>([])
  const [newTarget, setNewTarget] = useState(false)
  const [history, setHistory] = useState<Page[]>(initial ? [initial] : [])
  const page = history.at(-1)
  const search = page?.type === 'search' ? page : undefined
  const link = search && linkOf(search.keyword)
  const other = link === source ? undefined : link
  const selected = page?.type === 'list' ? page.list : undefined
  const folder = page?.type === 'folder' ? page.folder : undefined
  const folders = useFolders()
  const reading = useReading()
  const [detail, setDetail] = useState<Detail>()
  /** what the search finds in the folders of this device */
  const [mine, setMine] = useState<Song[]>([])
  /** what the next page is filtered by from the start */
  const preset = useRef('')
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [query, filter] = useState('')
  const [task, setTask] = useState<Task>()
  const [revision, refresh] = useState(0)
  /** a folder can hold ten thousand songs: they are set as somebody gets there */
  const [most, setMost] = useState(PART)
  useEffect(() => setMost(PART), [page, query])
  const all = [...lists, ...local]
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
    setUser(account)
    const items = account ? await cloud('lists') : []
    setLists(items || [])
    return items || []
  }
  useEffect(() => {
    void run(async () => {
      await sync()
    })
  }, [])
  useEffect(() => {
    let stale = false
    setDetail(undefined)
    filter(preset.current)
    preset.current = ''
    setMine([])
    if (!page) return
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
      const list = page.list
      return {
        name: list.name,
        cover: list.cover,
        songs: list.songs || (await cloud('songs', list.id)),
      }
    }
    load()
      .then((d) => {
        if (!stale) setDetail(d)
      })
      .catch((e) => {
        if (!stale) setMessage(tr('详情加载失败，请重试') + fault('CHORUS', e))
      })
    return () => {
      stale = true
    }
  }, [page, revision])
  function visit(p: Page) {
    setMessage('')
    setHistory((h) => [...h, p])
  }
  function newFolder() {
    void run(async () => {
      const [first] = await addFolder()
      if (first) setHistory([{ type: 'folder', folder: first }])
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
    setHistory([...history.slice(0, -1), next])
  }
  function show(list: List) {
    setMessage('')
    setHistory([{ type: 'list', list }])
  }
  async function apply(form: FormData) {
    if (!task) return
    const name = String(form.get('name') || '').trim()
    const kind = task.kind
    const target =
      kind === 'add'
        ? owned.find((l) => l.id === Number(form.get('target')))
        : selected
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
        task.kind === 'add' ? task.songs : kind === 'copy' ? detail!.songs : []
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
        setHistory([])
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
        if (kind !== 'add' || selected?.id === list.id) show(list)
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
      if (kind === 'delete') setHistory([])
      else if (item && (kind !== 'add' || selected?.id === item.id)) show(item)
    }
    setTask(undefined)
    setNewTarget(false)
    if (kind === 'add')
      setMessage(tr('已添加至「') + (createTarget ? name : target?.name) + '」')
  }
  const matches = (s: string) =>
    s.toLowerCase().includes(query.trim().toLowerCase())
  const rows = detail?.songs.filter((s) => meant(s, query.trim())) || []
  const row = (s: Song, i: number) => (
    <div className="songrow with-queue" key={i}>
      <button
        onClick={(e) => {
          single(e)
          // the filter only finds the song: the whole list plays on
          if (search) playOne(s)
          else if (detail) play(detail.songs, detail.songs.indexOf(s))
        }}
      >
        <Cover url={s.cover} />
        <b>{s.title}</b>
        {s.mv && <MvMark />}
        {s.vip && <span>VIP</span>}
      </button>
      <Credits song={s} visit={visit} />
      <small>
        {Math.floor(s.duration / 60)}:
        {String(Math.floor(s.duration % 60)).padStart(2, '0')}
      </small>
      <div className="queue-actions">
        {[tr('下一首播放'), tr('加入队尾')].map((action, i) => (
          <button
            key={action}
            title={action}
            aria-label={action + ' ' + s.title}
            onClick={(e) =>
              queued(
                e.currentTarget,
                '「' +
                  s.title +
                  '」' +
                  (i ? tr('已加入队尾') : tr('将在下一首播放')),
                enqueue(s, i === 0),
              )
            }
          >
            {i ? <ListPlus /> : <ListStart />}
          </button>
        ))}
      </div>
      <button
        aria-label={tr('添加') + ' ' + s.title}
        onClick={() => setTask({ kind: 'add', songs: [s], label: s.title })}
      >
        <Plus />
      </button>
      {editable && (
        <button
          aria-label={tr('移除') + ' ' + s.title}
          onClick={() => setTask({ kind: 'del', song: s })}
        >
          <Minus />
        </button>
      )}
    </div>
  )
  const labels = {
    create: tr('新建歌单'),
    rename: tr('重命名'),
    copy: tr('另存到本机'),
    delete: tr('删除歌单'),
    add: tr('加入歌单'),
    del: tr('移除歌曲'),
  }
  return (
    <section className="cloud">
      <nav>
        <div className="railhead">
          {tr('音乐库')}
          <button
            title={tr('新建歌单')}
            onClick={() => setTask({ kind: 'create' })}
          >
            <Plus />
            {tr('新建歌单')}
          </button>
        </div>
        <button onClick={() => show(hot)}>{tr('浏览公开歌单 · 热歌榜')}</button>
        {hasFolders() && (
          <div className="folders">
            <h4>{tr('本机音乐')}</h4>
            {[...(folders.length > 1 ? [EVERY] : []), ...folders].map((f) => (
              <button
                key={f.id}
                className={folder?.id === f.id ? 'active' : ''}
                title={f.path}
                onClick={() => {
                  setMessage('')
                  setHistory([{ type: 'folder', folder: f }])
                }}
              >
                <FolderIcon />
                <b>{f.id ? f.name : tr(f.name)}</b>
                <small>
                  {f.id ? f.count : folders.reduce((n, x) => n + x.count, 0)}
                </small>
              </button>
            ))}
            <button disabled={busy} onClick={newFolder}>
              <FolderPlus />
              <b>{tr('添加音乐文件夹')}</b>
            </button>
          </div>
        )}
        {[
          { label: tr('本机歌单'), some: local },
          { label: tr('我创建的'), some: lists.filter((l) => l.own) },
          { label: tr('我收藏的'), some: lists.filter((l) => !l.own) },
        ].map(
          ({ label, some }) =>
            // a head with nothing under it only takes the room of the songs
            some.length > 0 && (
              <div key={label}>
                <h4>{label}</h4>
                {some.map((l) => (
                  <button
                    key={l.id}
                    className={selected?.id === l.id ? 'active' : ''}
                    onClick={() => show(l)}
                  >
                    <Cover url={l.cover} />
                    <b>{l.id === 0 && l.songs ? tr(l.name) : l.name}</b>
                    <small>{l.count}</small>
                  </button>
                ))}
              </div>
            ),
        )}
      </nav>
      <article>
        <div className="tools">
          {page && (
            <button
              aria-label={tr('返回')}
              onClick={() => {
                setHistory(history.slice(0, -1))
                setMessage('')
              }}
            >
              <ChevronLeft />
            </button>
          )}
          {user ? (
            <>
              <b>{user.name}</b>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    const fresh = await sync()
                    await refreshLikes(fresh)
                    setHistory([])
                    if (selected) {
                      const item = [...local, ...fresh, hot].find(
                        (l) => l.id === selected.id,
                      )
                      if (item) show(item)
                    }
                    refresh(revision + 1)
                  })
                }
              >
                <RefreshCw />
                {tr('同步歌单')}
              </button>
              <button
                disabled={busy}
                onClick={() =>
                  run(async () => {
                    await cloud('logout')
                    logout()
                    setUser(null)
                    setLists([])
                    setHistory([])
                  })
                }
              >
                {tr('退出登录')}
              </button>
            </>
          ) : (
            <button
              disabled={busy}
              className="acid"
              onClick={() =>
                run(async () => {
                  await cloud('login')
                  const fresh = await sync()
                  if (await cloud('account')) await connected(fresh)
                  else setMessage(tr('尚未检测到登录，请在官网完成确认。'))
                })
              }
            >
              {tr(signs[source])}
            </button>
          )}
          {outside && user && (
            <button
              disabled={busy}
              onClick={() =>
                run(async () => {
                  await cloud('manage')
                  await sync()
                  setHistory([])
                })
              }
            >
              {tr('官网管理')}
            </button>
          )}
          {!search && (
            <input
              aria-label={tr('筛选')}
              placeholder={page ? tr('筛选歌曲、歌手或专辑') : tr('筛选歌单')}
              value={query}
              onChange={(e) => filter(e.target.value)}
            />
          )}
          <button
            style={{ marginLeft: search ? 'auto' : 0 }}
            aria-label={tr('关闭')}
            onClick={close}
          >
            <X />
          </button>
        </div>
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
        {detail?.note && <small role="note">{tr(detail.note)}</small>}
        {!task && (message || busy) && (
          <p role="status">
            <Said text={message || '正在同步…'} report />
          </p>
        )}
        {search && (
          <div className="tools results">
            <b title={search.keyword}>{search.keyword}</b>
            {(Object.keys(categories) as Search['kind'][])
              .filter((kind) => !link || kind === search.kind)
              .map((kind) => (
                <button
                  key={kind}
                  className={kind === search.kind ? 'active' : ''}
                  onClick={() => changeSearch({ ...search, kind, offset: 0 })}
                >
                  {tr(categories[kind])}
                </button>
              ))}
            {/* a link leads to one playlist, or to none */}
            {!link && (
              <>
                <small>
                  {detail?.total ?? '…'} {tr('条')}
                </small>
                <button
                  disabled={!search.offset}
                  onClick={() =>
                    changeSearch({ ...search, offset: search.offset - 30 })
                  }
                >
                  {tr('上一页')}
                </button>
                {1 + search.offset / 30}
                <button
                  disabled={
                    !detail || search.offset + 30 >= (detail.total || 0)
                  }
                  onClick={() =>
                    changeSearch({ ...search, offset: search.offset + 30 })
                  }
                >
                  {tr('下一页')}
                </button>
              </>
            )}
          </div>
        )}
        {search && mine.length > 0 && (
          <div className="library mine">
            <h4>
              {tr('本机音乐')}
              <span>{mine.length}</span>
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
            {mine.slice(0, FEW).map(row)}
            <h4>{tr(names[source])}</h4>
          </div>
        )}
        {!page ? (
          <div className="overview">
            <h2>
              {tr('全部歌单')} <span>{all.length + 1}</span>
            </h2>
            <div className="tiles">
              {[...all, hot]
                .filter((l) => matches(l.name))
                .map((l) => (
                  <button key={l.id} onClick={() => show(l)}>
                    <Cover url={l.cover} size={320} />
                    <b>{l.id === 0 && l.songs ? tr(l.name) : l.name}</b>
                    <small>
                      {l.songs
                        ? tr('本机')
                        : l === hot
                          ? tr('公开榜单')
                          : l.own
                            ? tr(names[source]) + ' ' + tr('· 创建')
                            : tr(names[source]) + ' ' + tr('· 收藏')}
                      　/　{l.count} {tr('首')}
                    </small>
                  </button>
                ))}
            </div>
          </div>
        ) : detail ? (
          <>
            {!search && (
              <div className="summary">
                <Cover
                  url={detail.cover || detail.songs[0]?.cover}
                  size={320}
                />
                <div>
                  <span>
                    {page.type === 'album'
                      ? tr('专辑 / ALBUM')
                      : page.type === 'artist'
                        ? tr('歌手 / ARTIST')
                        : folder
                          ? tr('本机音乐')
                          : selected?.songs
                            ? tr('本机歌单')
                            : tr(names[source])}
                    　·　{detail.songs.length} {tr('首')}
                  </span>
                  <h2>
                    <Tall
                      text={selected?.id === 0 ? tr(detail.name) : detail.name}
                    />
                  </h2>
                  {detail.description && <p>{detail.description}</p>}
                  <div className="tools">
                    <button
                      className="acid"
                      disabled={!rows.length}
                      onClick={() => play(rows)}
                    >
                      <Play />
                      {query ? tr('播放筛选结果') : tr('播放全部')}
                    </button>
                    <button
                      disabled={rows.length < 2}
                      onClick={() => mixed(rows)}
                    >
                      <Shuffle />
                      {tr('随机播放')}
                    </button>
                    {folder && (
                      <button
                        onClick={() => {
                          setMessage('')
                          refresh(revision + 1)
                        }}
                      >
                        <RefreshCw />
                        {tr('重新扫描')}
                      </button>
                    )}
                    {!!folder?.id && (
                      <button
                        title={tr('只从列表移除，文件本身不会改动。')}
                        onClick={() =>
                          run(async () => {
                            await dropFolder(folder.id)
                            setHistory([])
                          })
                        }
                      >
                        {tr('移除文件夹')}
                      </button>
                    )}
                    {!selected?.songs && !folder && (
                      <button onClick={() => setTask({ kind: 'copy' })}>
                        {tr('另存到本机')}
                      </button>
                    )}
                    {editable &&
                      (!outside || selected.songs) &&
                      !selected.special && (
                        <>
                          <button onClick={() => setTask({ kind: 'rename' })}>
                            {tr('重命名')}
                          </button>
                          <button onClick={() => setTask({ kind: 'delete' })}>
                            {tr('删除歌单')}
                          </button>
                        </>
                      )}
                  </div>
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
                {detail.items?.map((hit) => (
                  <div className="songrow" key={hit.id}>
                    <button onClick={() => visit(resultPage(hit))}>
                      <Cover url={hit.cover} />
                      <b>{hit.name}</b>
                    </button>
                    <small>{hit.subtitle}</small>
                    <button
                      disabled={busy}
                      aria-label={tr('播放') + ' ' + hit.name}
                      onClick={() => openResult(hit, 'play')}
                    >
                      <Play />
                      {search.kind === 'artist'
                        ? tr('播放热门')
                        : tr('播放全部')}
                    </button>
                    <button
                      aria-label={tr('添加') + ' ' + hit.name}
                      disabled={busy}
                      onClick={() => openResult(hit, 'add')}
                    >
                      <Plus />
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <div className="library" key={detail.name}>
                {!rows.length && (
                  <p>
                    {folder && !detail.songs.length
                      ? tr('这个文件夹里没有能播放的音乐。')
                      : tr('没有匹配的歌曲')}
                  </p>
                )}
                {rows.slice(0, most).map(row)}
                {rows.length > most && (
                  <More key={most} show={() => setMost(most + PART)} />
                )}
              </div>
            )}
          </>
        ) : (
          <p>
            {folder && reading && !message ? (
              tr('正在读取') + ' ' + reading.done + ' / ' + reading.total + '…'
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
                placeholder={tr('歌单名')}
                required
                maxLength={40}
                defaultValue={
                  task.kind === 'create' ? '' : detail?.name.slice(0, 40)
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
                {selected?.songs
                  ? tr('本机')
                  : tr('将直接修改') + tr(names[source]) + tr('账号')}{' '}
                · {selected?.name}{' '}
                {task.kind === 'del' && ' / ' + task.song.title}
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
  )
}
/** so many songs of this device stand over what the platform has */
const FEW = 6
const PART = 400
/** The end of what is there: seen, or nearly, it brings some more. */
function More({ show }: { show: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null)
  useEffect(() => {
    const watch = new IntersectionObserver(
      ([entry]) => entry.isIntersecting && show(),
      { rootMargin: '900px' },
    )
    watch.observe(ref.current!)
    return () => watch.disconnect()
  }, [])
  return <p ref={ref}>…</p>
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
