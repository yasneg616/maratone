/* 配色. The player is printed in two inks on two papers: the console half is a
   sheet of one colour, the cover half and every dialog are charcoal with an accent.
   What somebody chooses is one word in localStorage like every other setting; from
   it the inks are mixed here, always so that they can be read, and handed to
   relay.css as --c-* (the console) and --a-* (the accent). While nothing is
   chosen none of them is there, and the style sheets show their own. */
import { useSyncExternalStore } from 'react'
import { note, onSetting, text } from './store'

export type Zone =
  'main' | 'library' | 'queue' | 'lyrics' | 'accent' | 'ring' | 'ring2' | 'desk'
type Colours = { [zone in Zone]?: string }

const ACID = '#c4ef1c'
const INK = '#151517'
const CHALK = '#f2f3f5'
const PINK = '#ff2f6e'
/** the paper of the cover half */
const COAL = '#1c1d21'

/** The ready ones. A page of the console that is not named has the colour of the
    whole; so have the desktop lyrics. */
const schemes = {
  acid: { main: ACID, accent: ACID, ring: '#1233c4', ring2: '#aec40f' },
  orange: {
    main: '#ff6a2a',
    accent: '#ff6a2a',
    ring: '#1233c4',
    ring2: '#e0521a',
  },
  pink: {
    main: '#ff4f86',
    accent: '#ff4f86',
    ring: '#3a1fd0',
    ring2: '#dc2f68',
  },
  blue: {
    main: '#4b3bff',
    accent: '#8b80ff',
    ring: '#1a1f9c',
    ring2: '#7466ff',
  },
  cyan: {
    main: '#2eebd3',
    accent: '#2eebd3',
    ring: '#0f3fb8',
    ring2: '#1fb8a5',
  },
  bone: {
    main: '#d7d9dd',
    accent: '#e4e5e8',
    ring: '#44464e',
    ring2: '#b9bcc4',
  },
  coal: {
    main: COAL,
    accent: ACID,
    ring: '#1233c4',
    ring2: '#aec40f',
    desk: ACID,
  },
  /** every page of the console in a colour of its own */
  zones: {
    main: ACID,
    library: '#4b3bff',
    queue: '#ff6a2a',
    lyrics: COAL,
    accent: ACID,
    ring: '#1233c4',
    ring2: '#aec40f',
  },
} satisfies Record<string, Colours>
export type Scheme = keyof typeof schemes
export const schemeNames: Record<Scheme, string> = {
  acid: '酸绿',
  orange: '信号橙',
  pink: '品红',
  blue: '群青',
  cyan: '冷青',
  bone: '骨白',
  coal: '炭黑',
  zones: '按功能分色',
}
export const zoneNames: Record<Zone, string> = {
  main: '主界面',
  library: '音乐库',
  queue: '播放队列',
  lyrics: '歌词',
  accent: '封面侧与弹窗的强调色',
  ring: '圆环主色',
  ring2: '圆环副色',
  desk: '桌面歌词',
}

/* ── what is chosen ── */
type Tint = { scheme: Scheme; own: Colours }
const isColour = (v: unknown): v is string =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)
let was: string | undefined
let now: Tint = { scheme: 'acid', own: {} }
/** The same object for as long as nothing changes. */
export function tint(): Tint {
  const saved = text('tint')
  if (saved === was) return now
  was = saved
  let read: Partial<Tint> | null = null
  try {
    read = JSON.parse(saved || '{}')
  } catch {}
  const own: Colours = {}
  for (const zone of Object.keys(zoneNames) as Zone[]) {
    const v = read?.own?.[zone]
    if (isColour(v)) own[zone] = v.toLowerCase()
  }
  const scheme = read?.scheme
  now = {
    scheme: scheme && Object.hasOwn(schemes, scheme) ? scheme : 'acid',
    own,
  }
  return now
}
/** A ready one replaces everything that was chosen by hand. */
export const pickScheme = (scheme: Scheme) =>
  note('tint', scheme === 'acid' ? '' : JSON.stringify({ scheme, own: {} }))
export function setZone(zone: Zone, colour?: string) {
  const { scheme, own } = tint()
  const { [zone]: _, ...rest } = own
  const next = colour ? { ...rest, [zone]: colour } : rest
  note(
    'tint',
    scheme === 'acid' && !Object.keys(next).length
      ? ''
      : JSON.stringify({ scheme, own: next }),
  )
}
export const useTint = () => useSyncExternalStore(onSetting, tint)

/** What a zone is drawn in. */
export function colourOf(zone: Zone, { scheme, own }: Tint = tint()): string {
  const ready: Colours = schemes[scheme]
  const direct = own[zone] ?? ready[zone]
  // the whole console in a colour of one's own takes its pages with it
  if (zone === 'library' || zone === 'queue' || zone === 'lyrics')
    return (
      own[zone] ??
      (own.main || ready[zone]) ??
      colourOf('main', { scheme, own })
    )
  if (zone === 'desk')
    return (
      own.desk ?? (own.main || ready.desk) ?? colourOf('main', { scheme, own })
    )
  return direct!
}
/** The colours of a ready one, for its sample. */
export const sample = (scheme: Scheme) => {
  const at = (zone: Zone) => colourOf(zone, { scheme, own: {} })
  return [...new Set([at('main'), at('library'), at('queue'), at('lyrics')])]
    .concat(at('accent') === at('main') ? [] : at('accent'))
    .slice(0, 4)
}

/* ── mixing ── */
const rgb = (hex: string) =>
  [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const hex = (c: number[]) =>
  '#' + c.map((v) => Math.round(v).toString(16).padStart(2, '0')).join('')
/** `part` of b in a */
const mix = (a: string, b: string, part: number) => {
  const to = rgb(b)
  return hex(rgb(a).map((v, i) => v + (to[i] - v) * part))
}
const light = (c: string) => {
  const [r, g, b] = rgb(c).map((v) => {
    const s = v / 255
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG: 4.5 is needed to read small type */
export const contrast = (a: string, b: string) => {
  const [x, y] = [light(a), light(b)].sort((p, q) => q - p)
  return (x + 0.05) / (y + 0.05)
}
/** Our black or white, whichever is read better on this colour. On one that is
    neither dark nor bright both are too soft; there the pure ones are taken. */
export const inkOn = (paper: string) => {
  const best = (a: string, b: string) =>
    contrast(paper, a) >= contrast(paper, b) ? a : b
  const ink = best(INK, CHALK)
  return contrast(paper, ink) >= 4.5 ? ink : best('#000000', '#ffffff')
}
/** `colour`, moved towards `to` until it can be read on `ground`. */
function until(colour: string, to: string, ground: string, least: number) {
  for (let part = 0; part < 1; part += 0.04) {
    const c = mix(colour, to, part)
    if (contrast(c, ground) >= least) return c
  }
  return to
}
/** The accent as it can be read on charcoal, and charcoal on it. */
export const legible = (accent: string) => until(accent, '#ffffff', COAL, 4.5)

const cells = (blocks: string, cell: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 8' preserveAspectRatio='none'><g fill='${blocks}'><rect x='0' y='0' width='4' height='3' opacity='.55'/><rect x='6' y='5' width='6' height='3' opacity='.4'/><rect x='14' y='1' width='3' height='4' opacity='.6'/><rect x='19' y='4' width='5' height='2' opacity='.45'/></g><rect x='10' y='1' width='2' height='2' fill='${cell}'/></svg>`,
  ).replaceAll("'", '%27')}")`
const chevron = (fill: string) =>
  `url("data:image/svg+xml,${encodeURIComponent(
    `<svg xmlns='http://www.w3.org/2000/svg' width='9' height='5'><path d='M0 0h9L4.5 5z' fill='${fill}'/></svg>`,
  ).replaceAll("'", '%27')}")`

/** The console's inks on this paper. */
function paper(main: string, accent: string) {
  const ink = inkOn(main)
  const dark = light(ink) > 0.5
  const see = (part: number) =>
    `rgba(${rgb(ink).join(', ')}, ${dark ? part * 1.3 : part})`
  return {
    '--c-ink': main,
    '--c-void': mix(main, dark ? '#ffffff' : INK, 0.05),
    '--c-slab': see(0.07),
    '--c-slab-hi': see(0.16),
    '--c-text': ink,
    '--c-dim': until(mix(main, ink, 0.62), ink, main, 4.5),
    '--c-chalk-dim': mix(main, ink, 0.14),
    // on a dark paper what is on may glow
    '--c-acid': dark && contrast(accent, main) >= 4.5 ? accent : ink,
    '--c-acid-hi': mix(ink, dark ? INK : '#ffffff', 0.13),
    '--c-rule': see(0.24),
    '--c-glitch': cells(ink, dark ? accent : CHALK),
    '--c-chev': chevron(main),
    // the colour of messages, unless that is what they would stand on
    '--c-alert': contrast(main, PINK) < 1.6 ? CHALK : PINK,
    '--c-scheme': dark ? 'dark' : 'light',
  }
}
const rule = (at: string, vars: Record<string, string>) =>
  `${at}{${Object.entries(vars)
    .map(([k, v]) => k + ':' + v)
    .join(';')}}`

/** All of it as a style sheet; empty for the player's own colours. */
export function sheet(t: Tint = tint()) {
  const at = (zone: Zone) => colourOf(zone, t)
  const accent = legible(at('accent'))
  const out: string[] = []
  const same = accent === ACID
  if (!same)
    out.push(
      rule(':root', {
        '--a': accent,
        '--a-hi': mix(accent, '#ffffff', 0.22),
        '--a-glitch': cells('#d7d9dd', accent),
      }),
    )
  const main = at('main')
  if (main !== ACID) out.push(rule(':root', paper(main, accent)))
  for (const [zone, where] of [
    ['library', '#root:has(> .cloud)'],
    ['queue', '#root:has(.bay.open)'],
    ['lyrics', '#root:has(.bay.open .lyrics)'],
  ] as const)
    if (at(zone) !== main) out.push(rule(where, paper(at(zone), accent)))
  // the queue behind the ring (tail.tsx), whatever is open in the console
  if (out.some((css) => css.includes('--c-ink')))
    out.push(rule('.tail,.tail-grip', paper(at('queue'), accent)))
  const desk = at('desk')
  if (desk !== ACID)
    out.push(rule(':root', { '--bar': desk, '--bar-ink': inkOn(desk) }))
  return out.join('\n')
}
/** `accent` and the two of the ring, from 0 to 1, for WebGL. */
export const glow = (zone: 'accent' | 'ring' | 'ring2') =>
  rgb(zone === 'accent' ? legible(colourOf(zone)) : colourOf(zone)).map(
    (v) => v / 255,
  )

const own = new CSSStyleSheet()
/** Puts them on the page, now and whenever another one is chosen. The desktop
    lyrics are a page of their own and do the same. */
export function followTint() {
  let last = ''
  const put = () => {
    const css = sheet()
    if (css === last) return
    last = css
    own.replaceSync(css)
    document.adoptedStyleSheets = css ? [own] : []
  }
  put()
  return onSetting(put)
}
