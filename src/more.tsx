/* On a phone: what is needed now and then, on a sheet that comes up from the foot. */
import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { motionOn } from './frame'

export type Row = {
  label: string
  icon: ReactNode
  run?: () => void
  /** what it stands at */
  tab?: string
  on?: boolean
  /** a choice of the system's own, that lies over it */
  over?: ReactNode
}
export function More({
  open,
  rows,
  close,
}: {
  open: boolean
  rows: Row[]
  close: () => void
}) {
  const [there, stay] = useState(open)
  if (open && !there) stay(true)
  useEffect(() => {
    if (open || !there) return
    const timer = setTimeout(() => stay(false), motionOn() ? 190 : 0)
    return () => clearTimeout(timer)
  }, [open, there])
  if (!there) return null
  return (
    <>
      <div
        className="look-dim"
        data-going={!open || undefined}
        data-back={open ? '' : undefined}
        onClick={close}
      />
      <aside className="more-sheet" data-going={!open || undefined}>
        {rows.map((r) => (
          <div className={'board' + (r.on ? ' on' : '')} key={r.label}>
            <button
              className="plank"
              aria-pressed={r.on}
              onClick={() => {
                close()
                r.run?.()
              }}
            >
              <i>{r.icon}</i>
              <b>{r.label}</b>
            </button>
            <span className="tab">{r.tab || <ArrowRight />}</span>
            {r.over}
          </div>
        ))}
      </aside>
    </>
  )
}
