import { LanguageSelect, tr } from './language'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { X } from 'lucide-react'
import { Key } from './frame'
import { TuneIcon } from './marks'

/* The switches that are set once and then left alone. Each is one word in
   localStorage, "on" or "off", so that any part of the player can read it. */

/** `true`: on until it is switched off. */
const usual = {
  /** three seconds of fade at both ends of a song */
  fade: false,
  /** the close button leaves the player in the notification area */
  tray: false,
  fx: true,
  'arc-mv': true,
}
export type Setting = keyof typeof usual
const CHANGED = 'maratone-setting'

export const setting = (name: Setting) => {
  const saved = localStorage.getItem(name)
  return saved === 'on' || saved === 'off' ? saved === 'on' : usual[name]
}
function put(name: Setting, on: boolean) {
  localStorage.setItem(name, on ? 'on' : 'off')
  if (name === 'fx') document.documentElement.dataset.fx = on ? 'on' : 'off'
  window.dispatchEvent(new Event(CHANGED))
}
export function useSetting(name: Setting) {
  return useSyncExternalStore(
    (f) => {
      window.addEventListener(CHANGED, f)
      return () => window.removeEventListener(CHANGED, f)
    },
    () => setting(name),
  )
}

export type TrayCommand = 'prev' | 'toggle' | 'next'
export type TrayBridge = (state: {
  on: boolean
  labels: Record<'show' | TrayCommand | 'quit', string>
}) => void
const tray = () => (window.media as unknown as { tray?: TrayBridge }).tray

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
  useEffect(() => tray()?.({ on, labels }), [on, words])
}

function Switch({
  name,
  label,
  hint,
}: {
  name: Setting
  label: string
  hint: string
}) {
  const on = useSetting(name)
  return (
    <button
      className="setting"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => put(name, !on)}
    >
      <span>
        <b>{label}</b>
        <small>{hint}</small>
      </span>
      <i aria-hidden="true">{on ? 'ON' : 'OFF'}</i>
    </button>
  )
}

/** The key in the top strip (,) and the sheet behind it. */
export function Settings() {
  const [open, setOpen] = useState(false)
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    if (open) dialog.current!.showModal()
  }, [open])
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (
        e.key !== ',' ||
        e.repeat ||
        e.altKey ||
        (e.target as HTMLElement | null)?.closest('input, textarea, select') ||
        document.querySelector('dialog[open]')
      )
        return
      e.preventDefault()
      setOpen(true)
    }
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
  }, [])
  return (
    <>
      <button
        className="tune"
        aria-label={tr('设置')}
        title={tr('设置') + ' (,)'}
        onClick={() => setOpen(true)}
      >
        <TuneIcon />
      </button>
      {open && (
        <dialog
          ref={dialog}
          className="settings"
          data-form="REQ-05 · SETUP"
          onClose={() => setOpen(false)}
        >
          <h2>
            {tr('设置')}
            <button
              aria-label={tr('关闭')}
              onClick={() => dialog.current!.close()}
            >
              <Key>ESC</Key>
              <X />
            </button>
          </h2>
          <div className="setting">
            <span>
              <b>{tr('语言')}</b>
              <small>{tr('切换界面文字，播放不会中断。')}</small>
            </span>
            <LanguageSelect />
          </div>
          <Switch
            name="fade"
            label={tr('淡入淡出')}
            hint={tr('歌曲开头和结尾各 3 秒。关闭后从第一拍就是完整音量。')}
          />
          <Switch
            name="arc-mv"
            label={tr('沉浸模式播放 MV')}
            hint={tr('歌曲有 MV 时投在拱形屏幕上。')}
          />
          <Switch
            name="fx"
            label={tr('界面动效')}
            hint={tr('故障、马赛克和换行动画。')}
          />
          {tray() && (
            <Switch
              name="tray"
              label={tr('关闭时留在托盘')}
              hint={tr('点关闭按钮只隐藏窗口，音乐继续播放。从托盘图标退出。')}
            />
          )}
        </dialog>
      )}
    </>
  )
}
