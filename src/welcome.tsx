import { useEffect, useRef, useState, type CSSProperties } from 'react'
import type { Folder, Song } from './Cloud'
import { addFolder, hasFolders } from './folders'
import { channels, Key, motionOn, Tall, tallWidth } from './frame'
import { tr } from './language'
import { Logo, LOGO, marks } from './marks'
import type { Look } from './takeover'
import { offered, platforms, type Platform } from './WebPlayer'
import './welcome.css'

/* The first time the player is opened: three slabs instead of a song nobody knows. Each
   is a way to start: the chart, an account, or the music on this device. The one that is
   pressed runs over the window, and the player stands under it when it leaves. It is not
   seen again after that. */

const KEPT = 'welcome'
/** Nobody has chosen a way yet. Whoever knows the player from before is not asked. */
export function isFirst() {
  const was = localStorage.getItem(KEPT)
  if (was) return was !== 'done'
  const first = !localStorage.getItem('source')
  localStorage.setItem(KEPT, first ? 'open' : 'done')
  return first
}
export const welcomed = () => localStorage.setItem(KEPT, 'done')

export type Way =
  | { to: 'chart' }
  | { to: 'login'; platform: Platform }
  | { to: 'folder'; folder: Folder }
/** What the player is to do as soon as it stands under the colour. */
export type Wish =
  | { to: 'chart'; songs: Promise<Song[]>; done: () => void }
  | { to: 'login'; done: () => void }
  | { to: 'folder'; folder: Folder; done: () => void }

const FOLDER = 'M1 3h9l3 4h10v14H1z'
/** What runs over the window for each of them; an account has its platform's own. */
export const looks: Record<'chart' | 'folder', Look> = {
  chart: {
    color: 'var(--a, #c4ef1c)',
    on: '#151517',
    name: '热歌榜',
    box: 16,
    mark: LOGO,
  },
  folder: {
    color: '#d7d9dd',
    on: '#151517',
    name: '本机音乐',
    box: 24,
    mark: FOLDER,
  },
}

export function Welcome({
  awake,
  ready,
  choose,
  skip,
}: {
  /** it can be seen now: the opening has begun to leave */
  awake: boolean
  /** the player under it answers */
  ready: boolean
  choose: (way: Way, from: DOMRect) => void
  skip: () => void
}) {
  const root = useRef<HTMLDialogElement>(null)
  const [near, setNear] = useState<Platform>()
  const [leaving, leave] = useState(false)
  const busy = useRef(false)
  // nothing under it can be pressed or reached with Tab, once the opening is over
  useEffect(() => {
    const dialog = root.current!
    if (!awake) return
    dialog.close()
    dialog.showModal()
    dialog.focus()
  }, [awake])
  function out() {
    if (busy.current || leaving) return
    if (!motionOn()) return skip()
    leave(true)
    setTimeout(skip, 420)
  }
  function go(way: Way, slab: Element) {
    if (!ready || leaving) return
    const from = slab.getBoundingClientRect()
    // the colour runs over the page, and over a modal dialog nothing can
    const dialog = root.current!
    dialog.close()
    dialog.show()
    dialog.focus()
    choose(way, from)
  }
  async function folder(slab: Element) {
    if (busy.current || !ready) return
    busy.current = true
    try {
      const [first] = await addFolder()
      if (first) go({ to: 'folder', folder: first }, slab)
    } finally {
      busy.current = false
    }
  }
  /** Which of them needs one more press is shown by the marks themselves. */
  function point(slab: Element) {
    const all = slab.querySelectorAll<HTMLElement>('.slab-marks > button')
    all[0]?.focus()
    if (!motionOn()) return
    all.forEach((el, i) =>
      el.animate(
        [
          { transform: 'none' },
          { transform: 'translateY(-10px)', offset: 0.4 },
          { transform: 'none' },
        ],
        { duration: 260, delay: i * 45, easing: 'cubic-bezier(.2,.6,.3,1)' },
      ),
    )
  }
  const slabs = [
    {
      way: 'chart',
      sign: tr('听'),
      head: tr('先听热歌榜'),
      text: tr('不用账号，马上开始'),
      go: (el: Element) => go({ to: 'chart' }, el),
    },
    {
      way: 'login',
      sign: tr('登'),
      head: tr('登录我的平台'),
      text: near
        ? tr(platforms[near]) +
          ' · ' +
          (near === 'spotify' || near === 'apple'
            ? tr('登录后听整首')
            : tr('不登录也能听'))
        : tr('歌单和红心都会过来'),
      go: point,
    },
    ...(hasFolders()
      ? [
          {
            way: 'folder',
            sign: tr('存'),
            head: tr('自己的音乐文件夹'),
            text: tr('MP3、FLAC 都行，不用网络'),
            go: (el: Element) => void folder(el),
          },
        ]
      : []),
  ]
  const em = Math.max(...slabs.map((s) => tallWidth(s.sign).all))
  const press = (n: number) => {
    const slab = root.current!.querySelectorAll('.slab')[n]
    if (slab) slabs[n].go(slab)
  }
  return (
    <dialog
      ref={root}
      open
      className="welcome"
      aria-label={tr('从哪里开始听？')}
      tabIndex={-1}
      data-awake={awake || undefined}
      data-leaving={leaving || undefined}
      style={{ '--em': em, '--n': slabs.length } as CSSProperties}
      onCancel={(e) => {
        e.preventDefault()
        out()
      }}
      onKeyDown={(e) => {
        if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return
        const n = ['1', '2', '3'].indexOf(e.key)
        if (n >= 0) press(n)
      }}
    >
      <header>
        <Logo />
        <b>{tr('从哪里开始听？')}</b>
        <button onClick={out}>
          <Key>ESC</Key>
          {tr('跳过')}
        </button>
      </header>
      {slabs.map((slab, i) => (
        <section
          key={slab.way}
          className="slab"
          data-way={slab.way}
          style={
            {
              '--i': i,
              ...(slab.way === 'login' && {
                '--c': channels[near || 'cloud'].color,
                '--on': channels[near || 'cloud'].on,
              }),
            } as CSSProperties
          }
          onClick={(e) => slab.go(e.currentTarget)}
        >
          <span className="slab-sign" aria-hidden="true">
            <Tall text={slab.sign} />
          </span>
          <div className="slab-foot">
            {slab.way === 'login' ? (
              <h2>{slab.head}</h2>
            ) : (
              // the whole slab is pressed; this is what a keyboard comes to
              <h2>
                <button aria-disabled={!ready}>{slab.head}</button>
              </h2>
            )}
            <p>{slab.text}</p>
            {slab.way === 'login' && (
              <div className="slab-marks">
                {offered().map((id) => (
                  <button
                    key={id}
                    aria-label={tr('登录') + ' ' + tr(platforms[id])}
                    style={{ '--c': channels[id].color } as CSSProperties}
                    onPointerEnter={() => setNear(id)}
                    onPointerLeave={() => setNear(undefined)}
                    onFocus={() => setNear(id)}
                    onBlur={() => setNear(undefined)}
                    onClick={(e) => {
                      e.stopPropagation()
                      go(
                        { to: 'login', platform: id },
                        e.currentTarget.closest('.slab')!,
                      )
                    }}
                  >
                    <svg
                      viewBox="0 0 24 24"
                      fillRule="evenodd"
                      aria-hidden="true"
                    >
                      <path d={marks[id]} fill="currentColor" />
                    </svg>
                  </button>
                ))}
              </div>
            )}
          </div>
          <i className="slab-no" aria-hidden="true">
            {i + 1}
          </i>
        </section>
      ))}
    </dialog>
  )
}
