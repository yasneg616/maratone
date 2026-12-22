/* The lyric that is projected on the ring: one line, drawn flat on a lane that
   the ring's shader then bends along the wall (rings.tsx). Every line gets a
   place of its own somewhere round the ring. Lengths are in short sides of the
   plate, from the middle of the ring, y downwards; angles in radians, clockwise
   from three o'clock. */

export const LANE = { w: 1900, h: 224 }
/** how far a lane reaches along the wall's radius, and its pixels per short side */
const TALL = 0.148
const SCALE = LANE.h / TALL
/** the wall, as far as words may go: from the hole nearly to the rim */
const INNER = 0.327
const OUTER = 0.7

export type Line = { key: string; text: string; sub?: string }

/** Two rows of about the same length, broken at a space where there is one. */
function halve(text: string) {
  const mid = text.length / 2
  let at = -1
  for (let i = 1; i < text.length - 1; i++)
    if (text[i] === ' ' && Math.abs(i - mid) < Math.abs(at - mid)) at = i
  if (at < text.length * 0.25 || at > text.length * 0.75) at = Math.ceil(mid)
  return [text.slice(0, at).trim(), text.slice(at).trim()]
}

export type Spot = {
  /** the middle of the line */
  angle: number
  /** how much of a circle the whole lane covers, in radians */
  arc: number
  /** the radii the lane lies between */
  from: number
  to: number
  /** 1: the letters stand away from the middle; -1: towards it, below */
  up: 1 | -1
}
/** What is in sight, and what has to stay clear, round the middle of the ring. */
export type Room = {
  x: number
  y: number
  keep: { left: number; right: number; top: number; bottom: number }[]
  /** small things that a line had better not cover, if it can be helped */
  marks: { x: number; y: number }[]
}

/**
 * A free place for a line that takes `part` of its lane: anywhere round the ring
 * where all of it is in sight, not over our logo or the title's slot, and away
 * from the line before it.
 */
export function place(
  random: () => number,
  part: number,
  room: Room,
  size = 1,
  last?: Spot,
): Spot {
  const tall = TALL * size
  const at = (angle: number, from: number): Spot => ({
    angle,
    arc: (LANE.w / SCALE / (from + tall / 2)) * size,
    from,
    to: from + tall,
    up: Math.sin(angle) > 0.05 ? -1 : 1,
  })
  const turn = (a: number) => Math.abs(Math.atan2(Math.sin(a), Math.cos(a)))
  const fits = (s: Spot) => {
    const half = (s.arc * part) / 2 + 0.03
    const n = Math.ceil(half / 0.07)
    for (let i = -n; i <= n; i++) {
      const a = s.angle + (half * i) / n
      for (const r of [s.from, (s.from + s.to) / 2, s.to]) {
        const x = Math.cos(a) * r
        const y = Math.sin(a) * r
        if (Math.abs(x) > room.x - 0.02 || Math.abs(y) > room.y - 0.018)
          return false
        for (const k of room.keep)
          if (
            x > k.left - 0.02 &&
            x < k.right + 0.02 &&
            y > k.top - 0.02 &&
            y < k.bottom + 0.02
          )
            return false
      }
    }
    return true
  }
  const covers = (s: Spot) =>
    room.marks.some(({ x, y }) => {
      const r = Math.hypot(x, y)
      return (
        r > s.from - 0.005 &&
        r < s.to + 0.005 &&
        turn(Math.atan2(y, x) - s.angle) < (s.arc * part) / 2 + 0.08
      )
    })
  // every direction has the same chance, however much room it has further out
  const open: Spot[] = []
  const first = random()
  for (let i = 0; i < 60; i++) {
    const tries = Array.from({ length: 6 }, (_, k) =>
      at(
        ((first + i) / 60) * Math.PI * 2,
        INNER + (k < 5 ? random() : 0) * Math.max(0, OUTER - tall - INNER),
      ),
    ).filter(fits)
    const s = tries.find((s) => !covers(s)) || tries[0]
    if (s) open.push(s)
  }
  // a line too large for all of them comes smaller, rather than cut
  if (!open.length)
    return size > 0.7
      ? place(
          random,
          part,
          room,
          Math.min(1, size) * 0.86 + Math.max(0, size - 1) * 0.6,
          last,
        )
      : at(-Math.PI / 2, INNER)
  // not where the eye has just been, if there is a choice
  const away = (s: Spot) => (last ? turn(s.angle - last.angle) : Math.PI)
  const far = Math.min(1, Math.max(...open.map(away)) * 0.8)
  const list = open.filter((s) => away(s) >= far)
  return list[Math.floor(random() * list.length)]
}

/** Draws the line, white on black. Returns how much of the lane's width it takes. */
export function setLine(canvas: HTMLCanvasElement, line?: Line) {
  const { w, h } = LANE
  canvas.width = w
  canvas.height = h
  const pen = canvas.getContext('2d')!
  pen.fillRect(0, 0, w, h)
  const text = line?.text.trim() || ''
  if (!text) return 0
  const sub = line?.sub?.trim() || ''
  const face = getComputedStyle(document.documentElement)
  const tall = face.getPropertyValue('--tall')
  const ui = face.getPropertyValue('--ui')
  const wide = (row: string, size: number, font: string) => {
    pen.font = font.replace('%', size.toFixed(1))
    return pen.measureText(row).width
  }
  /** the largest size up to `top` at which every row fits into `room` */
  const fit = (rows: string[], top: number, font: string, room: number) =>
    Math.min(top, ...rows.map((r) => (top * room) / wide(r, top, font)))
  const big = `700 %px ${tall}`
  let rows = [text]
  let size = 0
  // short arcs find more places round the ring: one row, then two, then longer
  for (const room of [760, 1100, w - 40]) {
    rows = [text]
    size = fit(rows, sub ? 112 : 128, big, room)
    if (size > 88 || text.length < 6) break
    rows = halve(text)
    size = fit(rows, sub ? 78 : 94, big, room)
    if (size > 62) break
  }
  pen.fillStyle = '#fff'
  pen.textAlign = 'center'
  pen.textBaseline = 'alphabetic'
  const step = size * 1.06
  let y = sub ? 8 : (h - step * rows.length) / 2
  let most = 0
  for (const row of rows) {
    most = Math.max(most, wide(row, size, big))
    pen.fillText(row, w / 2, y + size * 0.87)
    y += step
  }
  if (sub) {
    const small = `600 %px ${ui}`
    const s = fit([sub], 42, small, Math.max(most, 760))
    most = Math.max(most, wide(sub, s, small))
    pen.fillText(sub, w / 2, h - 12 - 42 * 0.12)
  }
  return most / w
}
