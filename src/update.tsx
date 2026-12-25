import { tr } from './language'
import { useEffect, useSyncExternalStore } from 'react'
import { version } from '../package.json'
import { useSetting } from './store'

/* What desktop/update.cjs says about new versions, and the row of the settings
   that shows it. */

type State = {
  version: string
  /** whether the player can put the new one in its own place, or only show the way to
      it: to the file (Android, which does the rest) or to the page with all of them */
  can: 'replace' | 'file' | 'page'
  phase:
    'idle' | 'checking' | 'latest' | 'found' | 'loading' | 'ready' | 'failed'
  next?: string
  notes?: string
  got?: number
  size?: number
  error?: 'offline' | 'folder' | 'space' | 'damaged'
}
type Action = 'state' | 'check' | 'load' | 'stop' | 'restart' | 'page'
type Bridge = {
  update?: (action: Action) => Promise<State>
  onUpdate?: (f: (state: State) => void) => () => void
}
const bridge = () => window.media as unknown as Bridge

let state: State = { version, can: 'page', phase: 'idle' }
const eyes = new Set<() => void>()
function set(next: State) {
  state = next
  eyes.forEach((f) => f())
}
const act = (action: Action) => void bridge().update?.(action).then(set)
const useUpdate = () =>
  useSyncExternalStore(
    (f) => {
      eyes.add(f)
      return () => eyes.delete(f)
    },
    () => state,
  )

const SEEN = 'update-asked'
const DAY = 864e5
/** Listens to the shell, and asks once a day by itself. Mounted once. */
export function useUpdates() {
  const on = useSetting('updates')
  useEffect(() => {
    act('state')
    return bridge().onUpdate?.(set)
  }, [])
  useEffect(() => {
    if (!on || !bridge().update) return
    const ask = () => {
      const last = Number(localStorage.getItem(SEEN)) || 0
      const since = Date.now() - last
      if (since >= 0 && since < DAY) return
      // whoever is at it already is not interrupted
      if (!['idle', 'latest'].includes(state.phase)) return
      localStorage.setItem(SEEN, String(Date.now()))
      act('check')
    }
    // the first song comes first
    const soon = setTimeout(ask, 9000)
    const later = setInterval(ask, DAY / 24)
    return () => {
      clearTimeout(soon)
      clearInterval(later)
    }
  }, [on])
}
export const canUpdate = () => !!bridge().update
/** The version that waits, for the sign on the settings key. */
export function useWaiting() {
  const { phase, next } = useUpdate()
  return ['found', 'loading', 'ready'].includes(phase) ? next : undefined
}

const mb = (n = 0) => (n / 1048576).toFixed(1)
const errors = {
  offline: '连不上 GitHub，请检查网络后重试。',
  folder: '没有权限修改程序所在的文件夹，请把程序移到别处，或手动下载。',
  space: '磁盘空间不足。',
  damaged: '下载的文件不完整，已删除，请重试。',
}
/** Release notes are Markdown; here they are plain lines. */
const plain = (notes: string) =>
  notes
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#+ */gm, '')
    .replace(/^[-*] /gm, '· ')
    .replace(/[*`]/g, '')
    .trim()

export function Version() {
  const { phase, next, can, notes, got, size, error } = useUpdate()
  const part = phase === 'loading' && size ? got! / size : 0
  const said = {
    idle: tr('点右边查看有没有新版本。'),
    checking: tr('正在查询…'),
    latest: tr('已经是最新版本。'),
    found:
      tr('新版本') +
      ' v' +
      next +
      (can === 'file' ? ' · ' + tr('下载后点开安装，数据会保留') : ''),
    loading: size ? mb(got) + ' / ' + mb(size) + ' MB' : tr('正在查询…'),
    ready: tr('已下载并核对。现在重启，或在退出时自动换成新版。'),
    failed: tr(errors[error || 'offline']),
  }[phase]
  const button = (label: string, action: Action, main = false) => (
    <button
      type="button"
      className={main ? 'act main' : 'act'}
      onClick={() => act(action)}
    >
      {label}
    </button>
  )
  return (
    <>
      <div className="setting version">
        <span>
          <b>MARATONE v{version}</b>
          {bridge().update ? (
            <small role="status">{said}</small>
          ) : (
            <small>{tr('测试版。新版本请到 GitHub 下载。')}</small>
          )}
        </span>
        {bridge().update && (
          <em className="acts">
            {['idle', 'latest'].includes(phase) &&
              button(tr('检查更新'), 'check')}
            {phase === 'failed' && (
              <>
                {button(tr('下载页'), 'page')}
                {button(
                  tr('重试'),
                  next && can === 'replace' ? 'load' : 'check',
                  true,
                )}
              </>
            )}
            {phase === 'found' &&
              (can === 'page' ? (
                button(tr('下载页'), 'page', true)
              ) : (
                <>
                  {button(tr('版本说明'), 'page')}
                  {button(tr(can === 'file' ? '下载' : '更新'), 'load', true)}
                </>
              ))}
            {phase === 'loading' && button(tr('取消'), 'stop')}
            {phase === 'ready' && button(tr('重启并更新'), 'restart', true)}
          </em>
        )}
        {phase === 'loading' && (
          <i
            className="load-line"
            role="progressbar"
            aria-label={tr('下载进度')}
            aria-valuenow={Math.round(part * 100)}
            style={{ '--part': part } as React.CSSProperties}
          />
        )}
      </div>
      {notes && ['found', 'loading', 'ready'].includes(phase) && (
        <pre className="notes">{plain(notes)}</pre>
      )}
    </>
  )
}
