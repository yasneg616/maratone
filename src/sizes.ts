/* How large each part of the page is, in per cent. What is not at its own size
   is written down as one word in localStorage, like every other setting, and
   stands on the page as --z-<part>; sizes.css and the ring take it from there.
   While nothing has been changed, sizes.css is not in force at all. */
import { useSyncExternalStore } from 'react'

export type Part = {
  id: string
  /** a key of language.tsx */
  name: string
  min: number
  max: number
  /** what stands on the page for it, where one element does */
  at?: string
  /** the part under the title that has to be open to see it */
  sheet?: 'lyrics' | 'queue'
  /** grows with 整体大小; the big shapes do not */
  free?: true
}
const part = (
  id: string,
  name: string,
  at?: string,
  more: Partial<Part> = {},
): Part => ({ id, name, at, min: 60, max: 200, ...more })

/** what the panel shows, by the view it stands in */
export const views: Record<'deck' | 'ring' | 'more', Part[]> = {
  deck: [
    part('title', '歌名', '.stage > .title', { min: 40 }),
    part('meta', '歌手与喜欢', '.stage > .meta'),
    part('tally', '队列、歌词、心动按钮', '.stage > .tally'),
    part('lyrics', '歌词', '.manifest > .lyrics', {
      max: 260,
      sheet: 'lyrics',
    }),
    part('list', '播放队列与推荐', '.manifest > .list', { sheet: 'queue' }),
    part('nav', '导航按钮', '.rail'),
    part('seek', '进度条', '.deck > .seek', { max: 260 }),
    part('time', '播放时间', '.deck > .readout'),
    part('play', '播放按钮', '.deck > .controls'),
    part('mode', '循环与音量', '.deck > .aux'),
    part('keys', '底部工具栏', '.deck > .cmd'),
    part('top', '设置与搜索图标', '.topbar .tune'),
    part('seam', '中间的标志方块', '.seam', { min: 50, max: 150, free: true }),
    part('cover', '封面', '.plate', { min: 60, max: 140, free: true }),
  ],
  ring: [
    part('ring', '圆环', '.orbit-press', { max: 150, free: true }),
    part('ring-title', '环盘里的歌名', ':is(.ring-name-in, .arm)', {
      max: 170,
      // it is as large as the one in the console, times this
      free: true,
    }),
    part('ring-lyrics', '圆环上的歌词', undefined, { max: 170 }),
    part('ring-top', '圆环顶部按钮', '.plate-tools', { max: 160 }),
  ],
  more: [
    part('library', '音乐库', '.cloud > article', { max: 160 }),
    part('dialog', '设置与弹窗', undefined, { min: 80, max: 140 }),
    part('arc-text', '沉浸模式文字', undefined, { max: 180 }),
    part('arc-keys', '沉浸模式按钮', undefined, { max: 180 }),
    part('desk', '桌面歌词', undefined, { min: 50, max: 160, free: true }),
    part('desk-sub', '桌面歌词的译文', undefined, { free: true }),
  ],
}
export const ALL = part('all', '整体大小', undefined, { min: 70, max: 180 })
const parts = new Map(
  [ALL, ...Object.values(views).flat()].map((p) => [p.id, p]),
)
export const partOf = (id: string) => parts.get(id)!

const NAME = 'sizes'
const CHANGED = 'maratone-size'
type Sizes = Record<string, number>
let sizes: Sizes = read()
function read(): Sizes {
  let saved: Sizes = {}
  try {
    saved = JSON.parse(localStorage.getItem(NAME) || '{}') || {}
  } catch {}
  // up to v0.4.0 the lyrics came in three sizes
  const old = (name: string, id: string, values: Record<string, number>) => {
    const was = localStorage.getItem(name)
    if (was && values[was] && !(id in saved)) saved[id] = values[was]
  }
  old('lyric-size', 'lyrics', { m: 135, l: 180 })
  old('desk-size', 'desk', { s: 75, l: 135 })
  const out: Sizes = {}
  for (const [id, { min, max }] of parts) {
    const n = Number(saved[id])
    if (n && n !== 100) out[id] = Math.min(max, Math.max(min, Math.round(n)))
  }
  return out
}
/** Puts them on the page. */
export function applySizes() {
  const { style, dataset } = document.documentElement
  let any = false
  const big: string[] = []
  for (const { id } of parts.values()) {
    const z = scaleOf(id)
    if (z === 1) style.removeProperty('--z-' + id)
    else {
      any = true
      style.setProperty('--z-' + id, String(z))
      if (z > 1.1) big.push(id)
    }
  }
  if (any) dataset.sized = ''
  else delete dataset.sized
  dataset.big = big.join(' ')
}
function change(next: Sizes) {
  sizes = next
  applySizes()
  window.dispatchEvent(new Event(CHANGED))
}
function keep(next: Sizes) {
  for (const old of ['lyric-size', 'desk-size']) localStorage.removeItem(old)
  if (Object.keys(next).length) localStorage.setItem(NAME, JSON.stringify(next))
  else localStorage.removeItem(NAME)
  change(next)
}
// the desktop lyrics are another window
window.addEventListener('storage', () => change(read()))

export const sizeOf = (id: string) => sizes[id] ?? 100
export function setSize(id: string, value: number) {
  const { min, max } = partOf(id)
  const n = Math.min(max, Math.max(min, Math.round(value)))
  if (n === sizeOf(id)) return
  const { [id]: _, ...rest } = sizes
  keep(n === 100 ? rest : { ...rest, [id]: n })
}
export const resetSizes = () => keep({})
/** What a part is drawn at: its own size, times that of everything. */
export function scaleOf(id: string) {
  const { min, max, free } = partOf(id)
  const n = sizeOf(id) * (free || id === 'all' ? 1 : sizeOf('all') / 100)
  return Math.round(Math.min(max, Math.max(min, n))) / 100
}
export function onSize(f: () => void) {
  window.addEventListener(CHANGED, f)
  return () => window.removeEventListener(CHANGED, f)
}
export const useSize = (id: string) =>
  useSyncExternalStore(onSize, () => sizeOf(id))
export const useScale = (id: string) =>
  useSyncExternalStore(onSize, () => scaleOf(id))
/** Whether anything is not at its own size. */
export const useSized = () =>
  useSyncExternalStore(onSize, () => Object.keys(sizes).length > 0)
