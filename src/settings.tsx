import { placeDesk } from './desk'
import { moveFor, systemStill } from './still'
import { Drawer, Head } from './drawer'
import { pullOut, reprint } from './pull'
import { LanguageSelect, tr } from './language'
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type CSSProperties,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { qualities } from './Cloud'
import {
  addFolder,
  dropFolder,
  hasFolders,
  openFolder,
  useFolders,
} from './folders'
import { openSizer, SizeSlider } from './sizer'
import { applySizes } from './sizes'
import { typing } from './space'
import { TuneIcon } from './marks'
import { canReport, REPORT, Report } from './report'
import { Colours } from './swatches'
import { bands, canFilter, canRoute, curve, MOST, own, speakers } from './sound'
import {
  choices,
  choose,
  note,
  onSetting,
  put,
  reset,
  setting,
  useChoice,
  useSetting,
  useText,
  type Choice,
  type Setting,
} from './store'
import { allow, useAllowed } from './twin'
import { canUpdate, useWaiting, Version } from './update'

export type TrayCommand = 'prev' | 'toggle' | 'next'
export type TrayBridge = (state: {
  on: boolean
  labels: Record<'show' | TrayCommand | 'quit', string>
}) => void
/** Where the temporary files are, and where they will be (desktop/cache.cjs). */
type Place = { at: string; own: boolean; next: string; lost: boolean }
/** How the desktop program reaches the network (desktop/proxy.cjs). */
type ProxyMode = 'direct' | 'system' | 'manual'
type ProxyProtocol = 'http' | 'https' | 'socks5'
type ProxySettings = {
  mode: ProxyMode
  protocol: ProxyProtocol
  host: string
  port: string
}
/** What only the desktop shell can do (desktop/system.cjs). */
type System = {
  (action: 'login', on?: boolean): Promise<boolean | null>
  (action: 'top', on: boolean): Promise<boolean>
  (action: 'keys', on: boolean): Promise<number>
  (action: 'cache' | 'clear'): Promise<number>
  (action: 'where' | 'move' | 'back'): Promise<Place>
  (action: 'page', name: 'home'): Promise<void>
  (action: 'proxy', value?: ProxySettings): Promise<ProxySettings>
}
const shell = () =>
  window.media as unknown as { tray?: TrayBridge; system?: System }

/** Tells the desktop shell whether closing only hides, and in which language
    its small menu is written. Mounted once. */
export function useTray() {
  const on = useSetting('tray')
  const labels = {
    show: tr('打开 MARATONE'),
    toggle: tr('播放 / 暂停'),
    prev: tr('上一首'),
    next: tr('下一首'),
    quit: tr('退出'),
  }
  const words = Object.values(labels).join('|')
  useEffect(() => shell().tray?.({ on, labels }), [on, words])
}
/** how many of the keys that work everywhere another program has */
let taken = 0
/** The rest of what the page and the shell have to be told. Mounted once. */
export function useSettings() {
  const top = useSetting('top')
  const keys = useSetting('keys')
  const fx = useSetting('fx')
  useEffect(() => void shell().system?.('top', top), [top])
  useEffect(() => {
    void shell()
      .system?.('keys', keys)
      .then((n) => {
        taken = n
        tell()
      })
  }, [keys])
  useEffect(() => {
    const { dataset } = document.documentElement
    dataset.fx = fx ? 'on' : 'off'
  }, [fx])
  useLayoutEffect(applySizes, [])
}
const eyes = new Set<() => void>()
const tell = () => eyes.forEach((f) => f())

function Row({
  label,
  hint,
  children,
}: {
  label: string
  hint?: ReactNode
  children: ReactNode
}) {
  return (
    <div className="setting">
      <span>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </span>
      {children}
    </div>
  )
}
function Toggle({
  on,
  turn,
  label,
  hint,
}: {
  on: boolean
  turn: (on: boolean) => void
  label: string
  hint?: string
}) {
  return (
    <button
      type="button"
      className="setting"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => turn(!on)}
    >
      <span>
        <b>{label}</b>
        {hint && <small>{hint}</small>}
      </span>
      <i aria-hidden="true">{on ? 'ON' : 'OFF'}</i>
    </button>
  )
}
function Switch({
  name,
  ...rest
}: {
  name: Setting
  label: string
  hint?: string
}) {
  return (
    <Toggle
      on={useSetting(name)}
      turn={(on) => {
        put(name, on)
        if (on) moveFor(name)
      }}
      {...rest}
    />
  )
}
function Select({
  value,
  change,
  options,
  ...rest
}: {
  value: string
  change: (value: string) => void
  options: [string, string][]
  label: string
  hint?: string
}) {
  return (
    <Row {...rest}>
      <label className="pick">
        <span>{options.find(([v]) => v === value)?.[1]}</span>
        <select
          aria-label={rest.label}
          value={value}
          onChange={(e) => change(e.target.value)}
        >
          {options.map(([v, name]) => (
            <option key={v} value={v}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </Row>
  )
}
function Pick({
  name,
  names,
  ...rest
}: {
  name: Choice
  names: Record<string, string>
  label: string
  hint?: string
}) {
  return (
    <Select
      value={useChoice(name)}
      change={(value) => choose(name, value)}
      options={choices[name].map((v) => [v, tr(names[v])])}
      {...rest}
    />
  )
}

/** The loudspeakers of this computer. */
function Output() {
  const id = useText('output')
  const name = useText('output-name')
  const [all, setAll] = useState<MediaDeviceInfo[]>([])
  useEffect(() => {
    let here = true
    const look = () => void speakers().then((d) => here && setAll(d))
    look()
    navigator.mediaDevices.addEventListener('devicechange', look)
    return () => {
      here = false
      navigator.mediaDevices.removeEventListener('devicechange', look)
    }
  }, [])
  const options: [string, string][] = [
    ['', tr('跟随系统')],
    ...all.map((d): [string, string] => [d.deviceId, d.label]),
  ]
  if (id && !all.some((d) => d.deviceId === id))
    options.push([id, name + ' · ' + tr('未连接')])
  return (
    <Select
      label={tr('输出设备')}
      hint={tr(
        '网易云、QQ 音乐、酷狗和本地音乐从这里播放。拔掉后暂时用系统默认的。',
      )}
      value={id}
      options={options}
      change={(next) => {
        note('output-name', all.find((d) => d.deviceId === next)?.label || '')
        note('output', next)
      }}
    />
  )
}

const presets = {
  flat: '不使用',
  bass: '低音增强',
  pop: '流行',
  rock: '摇滚',
  electronic: '电子',
  classical: '古典',
  vocal: '人声',
  treble: '高音增强',
  own: '自定义',
}
/** Ten columns of blocks around a middle line. */
function Equaliser() {
  const name = useChoice('eq')
  useText('eq-own')
  const gains = curve()
  return (
    <>
      <Pick
        name="eq"
        names={presets}
        label={tr('均衡器')}
        hint={tr(
          '对网易云、QQ 音乐、酷狗和本地音乐有效。拖动下面任何一格就是自定义。',
        )}
      />
      <div className="eq" data-flat={gains.every((g) => !g) || undefined}>
        {bands.map((hz, i) => {
          const short = hz < 1000 ? String(hz) : hz / 1000 + 'K'
          return (
            <label key={hz}>
              <span className="read">
                {(gains[i] > 0 ? '+' : '') + gains[i]}
              </span>
              <i
                aria-hidden="true"
                style={{ '--v': gains[i] / MOST } as CSSProperties}
              />
              <input
                type="range"
                min={-MOST}
                max={MOST}
                step="2"
                aria-label={short + ' Hz'}
                aria-valuetext={gains[i] + ' dB'}
                value={gains[i]}
                onChange={(e) => {
                  // from the shape that is there, not from an older one
                  const next = name === 'own' ? own() : [...gains]
                  next[i] = +e.target.value
                  note('eq-own', next.join())
                  if (name !== 'own') choose('eq', 'own')
                }}
              />
              <small>{short}</small>
            </label>
          )
        })}
      </div>
    </>
  )
}

/** The words earlier or later, in tenths of a second. */
function Shift() {
  const shift = Number(useText('lyric-shift')) || 0
  const by = (n: number) =>
    note(
      'lyric-shift',
      String(Math.max(-5, Math.min(5, Math.round((shift + n) * 10) / 10))),
    )
  return (
    <Row
      label={tr('歌词时间')}
      hint={tr('歌词比声音慢就往“提前”调，每次 0.1 秒。')}
    >
      <em className="acts">
        <button
          type="button"
          className="act"
          aria-label={tr('歌词延后')}
          onClick={() => by(-0.1)}
        >
          −
        </button>
        <span className="read">
          {shift
            ? (shift > 0 ? tr('提前') : tr('延后')) +
              ' ' +
              Math.abs(shift).toFixed(1) +
              ' s'
            : '0.0 s'}
        </span>
        <button
          type="button"
          className="act"
          aria-label={tr('歌词提前')}
          onClick={() => by(0.1)}
        >
          +
        </button>
      </em>
    </Row>
  )
}

function StartWithSystem({ system }: { system: System }) {
  const [on, setOn] = useState<boolean | null>(null)
  useEffect(() => void system('login').then(setOn), [])
  return on === null ? null : (
    <Toggle
      on={on}
      turn={(next) => void system('login', next).then(setOn)}
      label={tr('开机时启动')}
      hint={tr('程序换了位置后，请关掉再打开一次。')}
    />
  )
}
function GlobalKeys() {
  const lost = useSyncExternalStore(
    (f) => {
      eyes.add(f)
      return () => eyes.delete(f)
    },
    () => taken,
  )
  const on = useSetting('keys')
  return (
    <Switch
      name="keys"
      label={tr('全局快捷键')}
      hint={
        (window.media.os === 'darwin' ? '⌘ ⌥ ' : 'Ctrl + Alt + ') +
        'P / ← / → · ' +
        (on && lost
          ? tr('有组合键被其他程序占用，那几个不会生效。')
          : tr('在其他程序里也能播放、暂停和切歌。'))
      }
    />
  )
}
const proxyModes = {
  direct: '不使用代理服务器',
  system: '使用系统代理',
  manual: '手动配置代理',
}
const proxyProtocols = {
  http: 'HTTP',
  https: 'HTTPS',
  socks5: 'SOCKS5',
}
/** The network proxy of the desktop program, for all of its requests. */
function Proxy({ system }: { system: System }) {
  const [saved, setSaved] = useState<ProxySettings>()
  const [form, setForm] = useState<ProxySettings>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(false)
  useEffect(() => {
    let here = true
    void system('proxy').then(
      (now) => {
        if (!here) return
        setSaved(now)
        setForm(now)
      },
      () => here && setError(true),
    )
    return () => {
      here = false
    }
  }, [])
  function apply(next: ProxySettings, keepOnError = false) {
    if (!saved) return
    setForm(next)
    setError(false)
    setBusy(true)
    void system('proxy', next).then(
      (now) => {
        setSaved(now)
        setForm(now)
        setBusy(false)
      },
      () => {
        setError(true)
        if (!keepOnError) setForm(saved)
        setBusy(false)
      },
    )
  }
  if (!saved || !form)
    return (
      <Row
        label={tr('代理')}
        hint={tr(
          error
            ? '读取代理设置失败，请重试。'
            : '播放、登录、歌词、封面和更新使用的网络代理。',
        )}
      >
        {null}
      </Row>
    )
  const mode = form.mode
  const changed = (Object.keys(saved) as (keyof ProxySettings)[]).some(
    (key) => saved[key] !== form[key],
  )
  const filled = !!form.host.trim() && !!form.port.trim()
  const edit = (patch: Partial<ProxySettings>) => {
    setForm({ ...form, ...patch })
    setError(false)
  }
  return (
    <>
      <Row label={tr('代理')} hint={tr('播放、登录、歌词、封面和更新使用的网络代理。')}>
        <label className="pick proxy-pick">
          <span>{tr(proxyModes[mode])}</span>
          <select
            aria-label={tr('代理')}
            value={mode}
            disabled={busy}
            onChange={(e) => {
              const next = { ...form, mode: e.target.value as ProxyMode }
              if (next.mode === 'manual') {
                setForm(next)
                setError(false)
              } else apply(next)
            }}
          >
            {(Object.keys(proxyModes) as ProxyMode[]).map((id) => (
              <option key={id} value={id}>
                {tr(proxyModes[id])}
              </option>
            ))}
          </select>
        </label>
      </Row>
      {mode === 'manual' && (
        <form
          className="proxy"
          aria-busy={busy || undefined}
          onSubmit={(e) => {
            e.preventDefault()
            if (filled) apply(form, true)
          }}
        >
          <label>
            <span>{tr('代理协议')}</span>
            <select
              aria-label={tr('代理协议')}
              value={form.protocol}
              disabled={busy}
              onChange={(e) => edit({ protocol: e.target.value as ProxyProtocol })}
            >
              {(Object.keys(proxyProtocols) as ProxyProtocol[]).map((id) => (
                <option key={id} value={id}>
                  {proxyProtocols[id]}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span>{tr('代理服务器地址')}</span>
            <input
              type="text"
              inputMode="url"
              aria-label={tr('代理服务器地址')}
              placeholder="127.0.0.1"
              value={form.host}
              disabled={busy}
              spellCheck={false}
              autoComplete="off"
              onChange={(e) => edit({ host: e.target.value })}
            />
          </label>
          <label>
            <span>{tr('代理服务器端口')}</span>
            <input
              type="text"
              inputMode="numeric"
              aria-label={tr('代理服务器端口')}
              placeholder="7890"
              value={form.port}
              disabled={busy}
              autoComplete="off"
              onChange={(e) => edit({ port: e.target.value })}
            />
          </label>
          <button
            type="submit"
            className="act main"
            disabled={busy || !filled}
          >
            {busy ? tr('正在保存…') : tr('保存')}
          </button>
        </form>
      )}
      {error && (
        <small className="proxy-note proxy-error" role="alert">
          {tr('代理设置没有保存，请检查地址和端口后重试。')}
        </small>
      )}
      {!error && busy && (
        <small className="proxy-note" role="status">
          {tr('正在应用代理设置…')}
        </small>
      )}
      {!error && !busy && changed && (
        <small className="proxy-note">{tr('有未保存的更改。')}</small>
      )}
      {!error && !busy && !changed && (
        <small className="proxy-note">{tr('已保存。')}</small>
      )}
    </>
  )
}
function Cache({ system }: { system: System }) {
  const [size, setSize] = useState<number>()
  useEffect(() => void system('cache').then(setSize), [])
  return (
    <Row
      label={tr('临时文件')}
      hint={tr('封面和音频的缓存。清除不影响登录、歌单和设置。')}
    >
      <em className="acts">
        <span className="read">
          {size === undefined ? '…' : Math.round(size / 1048576) + ' MB'}
        </span>
        <button
          type="button"
          className="act"
          disabled={!size}
          onClick={() => void system('clear').then(setSize)}
        >
          {tr('清除')}
        </button>
      </em>
    </Row>
  )
}
/** The folder that they are kept in. It is opened when the player starts, so another
    one counts from the next time. Not on a Mac: see desktop/cache.cjs. */
function CacheFolder({ system }: { system: System }) {
  const [place, setPlace] = useState<Place>()
  const [bad, setBad] = useState(false)
  const ask = (action: 'where' | 'move' | 'back') =>
    void system(action).then(
      (now) => {
        setPlace(now)
        setBad(false)
      },
      () => setBad(true),
    )
  useEffect(() => ask('where'), [])
  const said = bad
    ? tr('这个文件夹不能写入，换一个试试。')
    : place?.next
      ? tr('退出后重新打开 MARATONE 生效。旧的缓存会自动删除。')
      : place?.lost
        ? tr('选好的文件夹现在用不了，先存在默认位置。')
        : tr('只移动缓存，登录和歌单留在原处。')
  return (
    <Row
      label={tr('缓存目录')}
      hint={
        <>
          <span className="path" title={place?.next || place?.at}>
            {place ? place.next || place.at : '…'}
          </span>
          <span role="status">{said}</span>
        </>
      }
    >
      <em className="acts">
        {place?.own && (
          <button type="button" className="act" onClick={() => ask('back')}>
            {tr('恢复默认')}
          </button>
        )}
        <button
          type="button"
          className="act"
          disabled={!place}
          onClick={() => ask('move')}
        >
          {tr('更改')}
        </button>
      </em>
    </Row>
  )
}
/** Names of songs go to two other platforms, so it is not simply a switch: see
    twin.tsx, which asks the same question where it comes up. */
function FindVideos() {
  const said = useAllowed()
  return (
    <Toggle
      on={said === 'on'}
      turn={allow}
      label={tr('为 Spotify 和 Apple Music 找 MV')}
      hint={tr('会把歌名和歌手发送到网易云音乐和 QQ 音乐查找。')}
    />
  )
}
/** Two presses, so that one slip does not undo everything. */
function Reset() {
  const [sure, setSure] = useState(false)
  useEffect(() => {
    if (!sure) return
    const timer = setTimeout(() => setSure(false), 4000)
    return () => clearTimeout(timer)
  }, [sure])
  return (
    <Row
      label={tr('恢复默认设置')}
      hint={tr('语言、登录、歌单和播放记录不变。')}
    >
      <em className="acts">
        <button
          type="button"
          className={sure ? 'act main' : 'act'}
          onClick={() => {
            if (sure) reset()
            setSure(!sure)
          }}
        >
          {sure ? tr('再点一次确认') : tr('恢复')}
        </button>
      </em>
    </Row>
  )
}

const hits = { s: '小', m: '标准', l: '大' }
const names = { corner: '左上角', arm: '圆环上的唱针' }
const sides = { left: '靠左', center: '居中', right: '靠右' }
const spots = {
  tl: '左上',
  tc: '上方居中',
  tr: '右上',
  ml: '左侧居中',
  mc: '正中间',
  mr: '右侧居中',
  bl: '左下',
  bc: '下方居中',
  br: '右下',
}
/** Nine places on the screen for the desktop lyrics, as they lie there. */
function Spots() {
  const at = useChoice('desk-spot')
  return (
    <Row
      label={tr('桌面歌词位置')}
      hint={tr('点一格就放到屏幕的那个位置，之后歌词贴着那一边变长变短。')}
    >
      <span className="spots" role="group" aria-label={tr('桌面歌词位置')}>
        {Object.entries(spots).map(([spot, name]) => (
          <button
            key={spot}
            type="button"
            aria-label={tr(name)}
            title={tr(name)}
            aria-pressed={at === spot}
            onClick={() => placeDesk(spot)}
          />
        ))}
      </span>
    </Row>
  )
}
const openings = { full: '完整 · 11 秒', short: '精简 · 3 秒', off: '不播放' }
/** Where the music of this computer lies. */
function Folders() {
  const folders = useFolders()
  return (
    <>
      {folders.map((f) => (
        <Row key={f.id} label={f.name} hint={f.path}>
          <em className="acts">
            <span className="read">
              {f.count} {tr('首')}
            </span>
            <button
              type="button"
              className="act"
              aria-label={tr('移除文件夹') + ' ' + f.name}
              onClick={() => void dropFolder(f.id)}
            >
              {tr('移除')}
            </button>
          </em>
        </Row>
      ))}
      <Row
        label={tr('音乐文件夹')}
        hint={tr(
          '选好的文件夹会出现在音乐库里。支持 MP3、FLAC、WAV、OGG、OPUS、M4A，只读取，不改动文件。',
        )}
      >
        <em className="acts">
          <button
            type="button"
            className="act main"
            onClick={() =>
              void addFolder().then((fresh) =>
                // reads them right away, so that the count is there
                fresh.forEach((f) => void openFolder(f)),
              )
            }
          >
            {tr('添加文件夹')}
          </button>
        </em>
      </Row>
    </>
  )
}

const videos = { '1080': '1080P', '720': '720P', '480': '480P' }
const inData = { ask: '每次询问', never: '不播放', always: '直接播放' }

function Sheet({ report }: { report: () => void }) {
  const { system, tray } = shell()
  const phone = window.media.os === 'android'
  // Spotify and Apple Music are only there on Windows
  const web = (window.media.os ?? 'win32') === 'win32'
  const sections: [string, string, ReactNode][] = [
    [
      'play',
      tr('播放'),
      <>
        <Pick
          name="quality"
          names={qualities}
          label={tr('网易云音质')}
          hint={tr('歌曲没有这个音质时，自动改用能播放的最高音质。')}
        />
        <Pick
          name="qq-quality"
          names={qualities}
          label={tr('QQ 音乐音质')}
          hint={tr('歌曲没有这个音质时，自动改用能播放的最高音质。')}
        />
        {phone && (
          <Pick
            name="data-quality"
            names={{ standard: '标准', same: '与上面相同' }}
            label={tr('使用流量时的音质')}
          />
        )}
        <Switch
          name="fade"
          label={tr('淡入淡出')}
          hint={tr('歌曲开头和结尾各 3 秒。关闭后从第一拍就是完整音量。')}
        />
        <Switch
          name="autoplay"
          label={tr('启动后接着播放')}
          hint={tr('从上次停下的地方继续。对网易云、QQ 音乐和酷狗有效。')}
        />
        <Switch
          name="keep"
          label={tr('记住音量和循环方式')}
          hint={tr('关闭后，每次启动都是 65% 和列表循环。')}
        />
      </>,
    ],
    ...((hasFolders() ? [['files', tr('本机音乐'), <Folders />]] : []) as [
      string,
      string,
      ReactNode,
    ][]),
    ...((canRoute() || canFilter()
      ? [
          [
            'sound',
            tr('声音'),
            <>
              {canRoute() && <Output />}
              {canFilter() && <Equaliser />}
            </>,
          ],
        ]
      : []) as [string, string, ReactNode][]),
    [
      'words',
      tr('歌词'),
      <>
        <Switch name="translate" label={tr('显示翻译')} />
        <Row label={tr('歌词字号')}>
          <SizeSlider id="lyrics" />
        </Row>
        <Shift />
        {phone ? (
          <Switch
            name="note-words"
            label={tr('通知栏显示歌词')}
            hint={tr(
              '正在唱的那一句代替歌手名。连着蓝牙时，车机或音箱上也可能看到。',
            )}
          />
        ) : (
          <Switch
            name="desk-start"
            label={tr('启动时打开桌面歌词')}
            hint={tr('平时按 L 开关。')}
          />
        )}
        <Row
          label={tr('桌面歌词字号')}
          hint={
            phone
              ? tr('在播放台底部打开，离开播放器后才会显示。')
              : tr('歌词条的高度跟着字号变。')
          }
        >
          <SizeSlider id="desk" />
        </Row>
        <Row
          label={tr('桌面歌词译文字号')}
          hint={
            phone
              ? undefined
              : tr('100% 约为原文的一半，调到 165% 就只比原文小一号。')
          }
        >
          <SizeSlider id="desk-sub" />
        </Row>
        {!phone && <Spots />}
        <Pick name="desk-align" names={sides} label={tr('桌面歌词对齐')} />
        <Switch
          name="desk-lock"
          label={tr('锁定桌面歌词')}
          hint={
            phone
              ? tr('锁定后不能拖动，点按会穿过去。通知栏的歌词按钮也能解锁。')
              : tr('锁定后不能拖动，鼠标点击会穿过去。')
          }
        />
      </>,
    ],
    [
      'look',
      tr('外观'),
      <>
        <Row label={tr('语言')} hint={tr('切换界面文字，播放不会中断。')}>
          <LanguageSelect />
        </Row>
        <Row label={tr('整体大小')} hint={tr('文字和按钮一起放大或缩小。')}>
          <SizeSlider id="all" />
        </Row>
        <Row
          label={tr('逐个调整大小')}
          hint={tr('歌名、歌词、按钮、封面、圆环，每一块都能单独调。')}
        >
          <em className="acts">
            <button type="button" className="act main" onClick={openSizer}>
              {tr('打开调整面板')}
            </button>
          </em>
        </Row>
        {systemStill() && (
          <Switch
            name="fx-anyway"
            label={tr('系统关掉了动画，这里仍然播放')}
            hint={tr(
              '系统设置里的动画关着，所以播放器也是静止的。打开后，只有播放器会动，系统不受影响。',
            )}
          />
        )}
        <Switch
          name="beat"
          label={tr('圆环跟着鼓点跳')}
          hint={tr(
            '方块和封面也会跟着。关闭后，圆环按自己的节奏变化；界面动效也关闭时，圆环静止。',
          )}
        />
        <Switch
          name="cover"
          label={tr('封面动效')}
          hint={tr(
            '暂停时分成两半、切歌时变成条带、跟着鼓点错位。关闭后，封面始终是完整的一张。',
          )}
        />
        <Pick
          name="beat-size"
          names={hits}
          label={tr('圆环律动幅度')}
          hint={tr('每一下鼓点放上多少色块和碎片。选「小」时圆环不闪。')}
        />
        <Pick
          name="ring-name"
          names={names}
          label={tr('环盘里歌名的样式')}
          hint={tr(
            '唱针：歌名带透视，贴着圆环内壁从封面伸出来。竖屏太窄，仍在左上角。',
          )}
        />
        <Switch
          name="fx"
          label={tr('界面动效')}
          hint={tr(
            '故障、马赛克和换行动画，方块和封面的跳动也算。圆环照样跟着鼓点拼起来，只是没有故障。',
          )}
        />
        <Pick
          name="opening"
          names={openings}
          label={tr('开场动画')}
          hint={tr(
            '打开播放器时的动画，点击或按任意键跳过。界面动效关闭时不播放。',
          )}
        />
      </>,
    ],
    ['tint', tr('配色'), <Colours />],
    [
      'film',
      tr('沉浸模式'),
      <>
        <Switch
          name="arc-mv"
          label={tr('沉浸模式播放 MV')}
          hint={tr('歌曲有 MV 时投在拱形屏幕上。')}
        />
        <Pick
          name="mv-size"
          names={videos}
          label={tr('MV 最高清晰度')}
          hint={tr('网速慢或想省流量时调低。下次打开 MV 时生效。')}
        />
        {phone && (
          <Pick
            name="mv-data"
            names={inData}
            label={tr('使用流量时播放 MV')}
            hint={tr('一首约 80–330 MB。')}
          />
        )}
        {web && <FindVideos />}
      </>,
    ],
    ...((system
      ? [
          [
            'system',
            tr('系统'),
            <>
              {tray && (
                <Switch
                  name="tray"
                  label={tr('关闭时留在托盘')}
                  hint={tr(
                    '点关闭按钮只隐藏窗口，音乐继续播放。从托盘图标退出。',
                  )}
                />
              )}
              <StartWithSystem system={system} />
              <Switch
                name="top"
                label={tr('窗口置顶')}
                hint={tr('始终在其他窗口上面。')}
              />
              <GlobalKeys />
              <Proxy system={system} />
            </>,
          ],
        ]
      : []) as [string, string, ReactNode][]),
    [
      'data',
      tr('隐私与存储'),
      <>
        <Switch
          name="history"
          label={tr('记录最近播放')}
          hint={tr('只存在本机。关闭后不再记录，也不会接着上次的歌。')}
        />
        {system && <Cache system={system} />}
        {system && window.media.os !== 'darwin' && (
          <CacheFolder system={system} />
        )}
        <Reset />
      </>,
    ],
    [
      'about',
      tr('关于与更新'),
      <>
        <Version />
        {canUpdate() && (
          <Switch
            name="updates"
            label={tr('自动检查更新')}
            hint={tr('每天向 GitHub 查询一次。只提醒，不会自己下载。')}
          />
        )}
        {canReport() && (
          <Row
            label={tr('反馈问题')}
            hint={tr('写下来发到 GitHub，会附上版本和最近的错误。')}
          >
            <em className="acts">
              <button type="button" className="act main" onClick={report}>
                {tr('写反馈')}
              </button>
            </em>
          </Row>
        )}
        {system && (
          <>
            <Row label={tr('开源项目')} hint={tr('与各音乐平台无官方关联。')}>
              <em className="acts">
                <button
                  type="button"
                  className="act"
                  onClick={() => void system('page', 'home')}
                >
                  GitHub
                </button>
              </em>
            </Row>
          </>
        )}
      </>,
    ],
  ]
  const body = useRef<HTMLDivElement>(null)
  const [here, setHere] = useState(sections[0][0])
  function look() {
    const box = body.current!
    const all = [...box.children] as HTMLElement[]
    const end = box.scrollTop + box.clientHeight >= box.scrollHeight - 4
    const at = end
      ? all.at(-1)
      : all.filter((s) => s.offsetTop <= box.scrollTop + 60).at(-1)
    setHere((at || all[0]).dataset.part!)
  }
  const strip = useRef<HTMLElement>(null)
  useEffect(() => {
    const nav = strip.current!
    const key = nav.querySelector<HTMLElement>('[aria-current]')
    if (key) nav.scrollLeft = key.offsetLeft - nav.offsetLeft - 40
  }, [here])
  return (
    <div className="setup">
      <nav
        aria-label={tr('设置')}
        ref={strip}
        style={
          {
            '--at': sections.findIndex(([id]) => id === here),
          } as CSSProperties
        }
      >
        {sections.map(([id, name], i) => (
          <button
            key={id}
            type="button"
            aria-current={here === id || undefined}
            onClick={() => {
              const box = body.current!
              const part = box.children[i] as HTMLElement
              box.scrollTop = part.offsetTop
              setHere(id)
              reprint(part)
            }}
          >
            <small aria-hidden="true">{String(i + 1).padStart(2, '0')}</small>
            {name}
          </button>
        ))}
      </nav>
      <div className="setup-body" ref={body} onScroll={look}>
        {sections.map(([id, name, rows]) => (
          <section key={id} data-part={id} aria-label={name}>
            <Head text={name} />
            {rows}
          </section>
        ))}
      </div>
    </div>
  )
}

/** The key in the top strip (,) and the sheet behind it. */
const OPEN = 'maratone-settings'
export const openSettings = () => window.dispatchEvent(new Event(OPEN))
export function Settings() {
  const [open, setOpen] = useState(false)
  const [fault, setFault] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  const waiting = useWaiting()
  useEffect(() => {
    // the key , opens it as well
    if (open)
      pullOut(dialog.current!, document.querySelector<HTMLElement>('.tune'))
  }, [open])
  // the code under a message was pressed
  useEffect(() => {
    const show = () => setFault(true)
    window.addEventListener(REPORT, show)
    return () => window.removeEventListener(REPORT, show)
  }, [])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.key !== ',' ||
        e.repeat ||
        e.altKey ||
        typing(e.target) ||
        document.querySelector('dialog[open]')
      )
        return
      e.preventDefault()
      setOpen(true)
    }
    const show = () => setOpen(true)
    window.addEventListener('keydown', key)
    window.addEventListener(OPEN, show)
    return () => {
      window.removeEventListener('keydown', key)
      window.removeEventListener(OPEN, show)
    }
  }, [])
  return (
    <>
      <button
        className="tune"
        aria-label={tr('设置')}
        title={waiting ? tr('新版本') + ' v' + waiting : tr('设置') + ' (,)'}
        data-new={waiting ? '' : undefined}
        onClick={() => setOpen(true)}
      >
        <TuneIcon />
      </button>
      {/* not in the strip: it would take the drawer's focus for its own */}
      {createPortal(
        <>
          {open && (
            <Drawer
              ref={dialog}
              className="settings"
              word="SETUP"
              title={tr('设置')}
              onClose={() => setOpen(false)}
            >
              <Sheet report={() => setFault(true)} />
            </Drawer>
          )}
          {fault && <Report close={() => setFault(false)} />}
        </>,
        document.body,
      )}
    </>
  )
}
