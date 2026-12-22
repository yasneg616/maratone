import type { CSSProperties } from 'react'
import { RotateCcw } from 'lucide-react'
import { tr } from './language'
import {
  colourOf,
  pickScheme,
  sample,
  schemeNames,
  setZone,
  useTint,
  zoneNames,
  type Scheme,
  type Zone,
} from './tint'
import './tint.css'

/** One part of the player: its colour, a press on it to choose another, and the
    way back to the one of the set. */
function Well({ zone }: { zone: Zone }) {
  const now = useTint()
  const colour = colourOf(zone, now)
  const name = tr(zoneNames[zone])
  return (
    <div className="setting">
      <span>
        <b>{name}</b>
      </span>
      <span className="well">
        <label style={{ '--w': colour } as CSSProperties}>
          <i aria-hidden="true" />
          <span aria-hidden="true">{colour.toUpperCase()}</span>
          <input
            type="color"
            aria-label={name}
            value={colour}
            onChange={(e) => setZone(zone, e.target.value)}
          />
        </label>
        <button
          type="button"
          className="size-back"
          aria-label={tr('恢复原来颜色') + ' · ' + name}
          title={tr('恢复原来颜色')}
          disabled={!now.own[zone]}
          onClick={() => setZone(zone)}
        >
          <RotateCcw />
        </button>
      </span>
    </div>
  )
}

/** 配色 in the settings: a ready set, or each part by hand. */
export function Colours({ phone }: { phone: boolean }) {
  const now = useTint()
  const mine = Object.keys(now.own).length > 0
  return (
    <>
      <div className="swatches" role="radiogroup" aria-label={tr('整体配色')}>
        {(Object.keys(schemeNames) as Scheme[]).map((id) => (
          <button
            key={id}
            type="button"
            role="radio"
            aria-checked={!mine && now.scheme === id}
            onClick={() => pickScheme(id)}
          >
            <i aria-hidden="true">
              {sample(id).map((c) => (
                <b key={c} style={{ background: c }} />
              ))}
            </i>
            {tr(schemeNames[id])}
          </button>
        ))}
      </div>
      <p className="swatch-note">
        {tr('也可以逐项选颜色，文字会自动换成看得清的深浅。')}
      </p>
      {(Object.keys(zoneNames) as Zone[])
        .filter((zone) => !(phone && zone === 'desk'))
        .map((zone) => (
          <Well key={zone} zone={zone} />
        ))}
    </>
  )
}
