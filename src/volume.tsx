import { Volume2, VolumeX } from 'lucide-react'
import type { WheelEvent } from 'react'
import { tr } from './language'
import { Meter, pad } from './frame'

/** The volume in the console and in the ring's strip. There is little room for its line
    there, so a long one comes out over it for as long as the pointer is on it. */
export function Volume({
  level,
  muted,
  still,
  step = 0.01,
  set,
  mute,
  wheel,
}: {
  /** from 0 to 1; nothing while the platform does not say */
  level?: number | null
  muted: boolean
  /** there is nothing to mute yet */
  still?: boolean
  step?: number
  set: (level: number) => void
  mute: () => void
  wheel: (e: WheelEvent) => void
}) {
  const known = level != null
  const read = known ? pad(Math.round(level * 100), 3) : '---'
  const line = (more?: true) => (
    <Meter level={level ?? 0} fine={more}>
      <input
        // one of the two is enough for the keyboard and for a screen reader
        {...(more
          ? { tabIndex: -1, 'aria-hidden': true }
          : { 'aria-label': tr('音量') })}
        type="range"
        disabled={!known}
        max={1}
        step={step}
        value={level ?? 0}
        onChange={(e) => set(+e.target.value)}
      />
    </Meter>
  )
  return (
    <div
      className="volume"
      title={tr('滚轮或 ↑ ↓ 键也能调音量')}
      onWheel={wheel}
    >
      <button aria-label={tr('静音切换')} disabled={still} onClick={mute}>
        {muted ? <VolumeX /> : <Volume2 />}
      </button>
      {line()}
      <b className="level">{read}</b>
      {known && (
        <div className="volume-more">
          {line(true)}
          <b aria-hidden="true">{read}</b>
        </div>
      )}
    </div>
  )
}
