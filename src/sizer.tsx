import { tr } from './language'
import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as Press,
  type WheelEvent,
} from 'react'
import { RotateCcw, X } from 'lucide-react'
import { Spine } from './drawer'
import { Key, useRingView, Tall } from './frame'
import {
  ALL,
  partOf,
  resetSizes,
  setSize,
  sizeOf,
  useSize,
  useSized,
  views,
  type Part,
} from './sizes'

/* 界面大小: one slider for every part, and the parts themselves with a frame
   round each: pulled at the corner, or with the wheel over it, it grows. */

const OPEN = 'maratone-sizer'
export const openSizer = () => window.dispatchEvent(new Event(OPEN))

export function SizeSlider({ id }: { id: string }) {
  const { name, min, max } = partOf(id)
  const value = useSize(id)
  const at = (n: number) => (n - min) / (max - min)
  return (
    <span className="size">
      <span
        className="size-bar"
        style={{ '--v': at(value), '--own': at(100) } as CSSProperties}
      >
        <i aria-hidden="true" />
        <input
          type="range"
          aria-label={tr(name)}
          aria-valuetext={value + '%'}
          min={min}
          max={max}
          step={5}
          value={value}
          onChange={(e) => setSize(id, +e.target.value)}
        />
      </span>
      <b className="size-read">{value}%</b>
      <button
        type="button"
        className="size-back"
        aria-label={tr('恢复原来大小') + ' · ' + tr(name)}
        title={tr('恢复原来大小')}
        disabled={value === 100}
        onClick={() => setSize(id, 100)}
      >
        <RotateCcw />
      </button>
    </span>
  )
}

const presets = [
  [85, '紧凑'],
  [100, '标准'],
  [120, '大'],
  [145, '特大'],
] as const

type Frame = { id: string; x: number; y: number; w: number; h: number }
/** Where the parts are on the screen, looked up again and again: everything
    that changes the page moves them. */
function useFrames(parts: Part[]) {
  const [frames, set] = useState<Frame[]>([])
  useEffect(() => {
    let last = ''
    let id = 0
    const look = () => {
      const next: Frame[] = []
      for (const { id, at } of parts) {
        const el = at && document.querySelector(at)
        if (!el || !el.checkVisibility({ visibilityProperty: true })) continue
        const b = el.getBoundingClientRect()
        const x = Math.max(2, b.left)
        const y = Math.max(2, b.top)
        const w = Math.min(innerWidth - 2, b.right) - x
        const h = Math.min(innerHeight - 2, b.bottom) - y
        if (w > 8 && h > 4) next.push({ id, x, y, w, h })
      }
      const now = JSON.stringify(next)
      if (now !== last) set(next)
      last = now
      id = requestAnimationFrame(look)
    }
    look()
    return () => cancelAnimationFrame(id)
  }, [parts])
  return frames
}

function Frames({
  parts,
  picked,
  pick,
}: {
  parts: Part[]
  picked: string
  pick: (id: string) => void
}) {
  const frames = useFrames(parts)
  const hold = (id: string) => (e: Press<HTMLElement>) => {
    if (e.button) return
    e.preventDefault()
    pick(id)
    const from = { x: e.clientX, y: e.clientY, size: sizeOf(id) }
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) => {
      const off = ev.clientX - from.x + ev.clientY - from.y
      // a hand that only wants to pick it moves a little too
      if (Math.abs(off) > 5 || sizeOf(id) !== from.size)
        setSize(id, Math.round((from.size + off * 0.4) / 5) * 5)
    }
    const end = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('lostpointercapture', end)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('lostpointercapture', end)
  }
  const turn = (id: string) => (e: WheelEvent) => {
    pick(id)
    setSize(id, sizeOf(id) + (e.deltaY < 0 ? 5 : -5))
  }
  return (
    <div className="sizer-frames" aria-hidden="true">
      {frames.map(({ id, x, y, w, h }) => (
        <div
          key={id}
          className="sizer-frame"
          data-part={id}
          data-on={picked === id || undefined}
          // small ones lie over the large ones they stand in
          style={{
            translate: `${x}px ${y}px`,
            width: w,
            height: h,
            zIndex: Math.round(1e6 / Math.sqrt(w * h)),
          }}
          onPointerDown={hold(id)}
          onDoubleClick={() => setSize(id, 100)}
          onWheel={turn(id)}
        >
          <b>
            {tr(partOf(id).name)} {sizeOf(id)}%
          </b>
          <i />
        </div>
      ))}
    </div>
  )
}

export function Sizer() {
  const [open, setOpen] = useState(false)
  const [view, setView] = useState<keyof typeof views>('deck')
  const [picked, pick] = useState('')
  const [spot, setSpot] = useState<{ x: number; y: number }>()
  const box = useRef<HTMLElement>(null)
  const ring = useRingView()
  const sized = useSized()
  const all = useSize('all')
  useEffect(() => {
    const show = () => {
      document.querySelector<HTMLDialogElement>('dialog.settings')?.close()
      setView(document.querySelector('.ring-view') ? 'ring' : 'deck')
      setOpen(true)
    }
    window.addEventListener(OPEN, show)
    return () => window.removeEventListener(OPEN, show)
  }, [])
  useEffect(() => {
    if (!open) return
    box.current!.focus()
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || document.querySelector('dialog[open]')) return
      e.stopPropagation()
      setOpen(false)
    }
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [open])
  // the row of a part that was picked on the page
  useEffect(() => {
    box.current
      ?.querySelector(`[data-part="${picked}"]`)
      ?.scrollIntoView({ block: 'nearest' })
  }, [picked])
  if (!open) return null
  const turn = (to: keyof typeof views) => {
    setView(to)
    pick('')
    if (to !== 'more' && ring.open !== (to === 'ring')) ring.toggle()
  }
  /** Brings a part on the page that is folded away. */
  const show = ({ id, sheet }: Part) => {
    pick(id)
    if (sheet)
      document
        .querySelector<HTMLElement>(
          `[data-sheet="${sheet}"][aria-expanded="false"]:not(:disabled)`,
        )
        ?.click()
  }
  const drag = (e: Press<HTMLElement>) => {
    if (e.button || (e.target as HTMLElement).closest('button')) return
    const b = box.current!.getBoundingClientRect()
    const off = { x: e.clientX - b.left, y: e.clientY - b.top }
    const el = e.currentTarget
    el.setPointerCapture(e.pointerId)
    const move = (ev: PointerEvent) =>
      setSpot({
        x: Math.min(
          innerWidth - 120,
          Math.max(120 - b.width, ev.clientX - off.x),
        ),
        y: Math.min(innerHeight - 60, Math.max(0, ev.clientY - off.y)),
      })
    const end = () => {
      el.removeEventListener('pointermove', move)
      el.removeEventListener('lostpointercapture', end)
    }
    el.addEventListener('pointermove', move)
    el.addEventListener('lostpointercapture', end)
  }
  const tabs = { deck: tr('播放台'), ring: tr('环盘'), more: tr('其他') }
  return (
    <>
      <Frames parts={views[view]} picked={picked} pick={pick} />
      <section
        ref={box}
        className="sizer"
        role="region"
        aria-label={tr('界面大小')}
        tabIndex={-1}
        style={
          spot && { left: spot.x, top: spot.y, right: 'auto', bottom: 'auto' }
        }
      >
        <Spine word="SIZE" push={drag} />
        <header onPointerDown={drag}>
          <h2>
            <Tall text={tr('界面大小')} />
          </h2>
          <button
            className="drawer-shut"
            aria-label={tr('完成')}
            onClick={() => setOpen(false)}
          >
            <Key>ESC</Key>
            <X />
          </button>
        </header>
        <div className="sizer-all">
          <b>{tr(ALL.name)}</b>
          <SizeSlider id="all" />
          <div className="sizer-presets">
            {presets.map(([n, name]) => (
              <button
                key={n}
                aria-pressed={all === n}
                onClick={() => setSize('all', n)}
              >
                {tr(name)}
              </button>
            ))}
          </div>
        </div>
        <nav aria-label={tr('选择画面')}>
          {(Object.keys(tabs) as (keyof typeof views)[]).map((id) => (
            <button
              key={id}
              aria-current={view === id || undefined}
              onClick={() => turn(id)}
            >
              {tabs[id]}
            </button>
          ))}
        </nav>
        <div className="sizer-rows">
          {views[view].map((p) => (
            <div
              key={p.id}
              data-part={p.id}
              data-on={picked === p.id || undefined}
              onPointerDown={() => show(p)}
              onFocus={() => pick(p.id)}
            >
              <b>{tr(p.name)}</b>
              <SizeSlider id={p.id} />
            </div>
          ))}
        </div>
        <footer>
          <small>
            {view === 'more'
              ? tr('打开对应画面就能看到变化。')
              : tr('也可以直接拖动画面上的框，或在框上滚动滚轮；双击恢复。')}
          </small>
          <button className="act" disabled={!sized} onClick={resetSizes}>
            {tr('全部恢复')}
          </button>
        </footer>
      </section>
    </>
  )
}
