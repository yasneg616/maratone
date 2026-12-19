/* Relay Tall — the display face of MARATONE, drawn from scratch as code.
   One weight, capitals only (small letters share them), no curves: 900 units
   high on a 1000 unit body, stems of 126, corners cut at 45 degrees.
   Run `node design/font/tall.cjs` to rebuild src/fonts/relay-tall.ttf. */
const fs = require('node:fs')
const path = require('node:path')

const H = 900 // cap height
const S = 126 // stem
const B = 96 // bar
const W = 344 // common width
const C = 62 // corner cut
const GAP = 38 // space between letters
const M = 452 // middle of the waist

/* A glyph is { w, c: [contour] }. Contours run clockwise (y up); a hole is
   the same list wound the other way. */
const area = (p) =>
  p.reduce((s, [x, y], i) => {
    const [a, b] = p[(i + 1) % p.length]
    return s + x * b - a * y
  }, 0)
const solid = (...p) => (area(p) > 0 ? p.reverse() : p)
const hole = (...p) => (area(p) < 0 ? p.reverse() : p)
const box = (x0, y0, x1, y1) => solid([x0, y0], [x0, y1], [x1, y1], [x1, y0])
const cut = (x0, y0, x1, y1) => hole([x0, y0], [x0, y1], [x1, y1], [x1, y0])
/** Outline with chosen corners cut: tl tr br bl. */
const slab = (x0, y0, x1, y1, tl, tr, br, bl) =>
  solid(
    ...(bl ? [[x0 + bl, y0], [x0, y0 + bl]] : [[x0, y0]]),
    ...(tl ? [[x0, y1 - tl], [x0 + tl, y1]] : [[x0, y1]]),
    ...(tr ? [[x1 - tr, y1], [x1, y1 - tr]] : [[x1, y1]]),
    ...(br ? [[x1, y0 + br], [x1 - br, y0]] : [[x1, y0]]),
  )
const flip = (g) => ({
  w: g.w,
  c: g.c.map((p) => p.map(([x, y]) => [g.w - x, H - y])),
})

const G = {}
const R = W - S
G.A = { w: W, c: [solid([0, 0], [0, H - C * 1.5], [C * 1.5, H], [W - C * 1.5, H], [W, H - C * 1.5], [W, 0], [R, 0], [R, H - B], [S, H - B], [S, 0]), box(S - 20, 290, R + 20, 290 + B * 0.8)] }
const bowl = (y0, y1) => [slab(0, y0, W, y1, 0, C, C, 0), cut(S, y0 + B, R, y1 - B)]
G.B = { w: W, c: [solid([0, 0], [0, H], [W - C, H], [W, H - C], [W, M + 62], [W - 48, M], [W, M - 62], [W, C], [W - C, 0]), cut(S, M + B / 2, R, H - B), cut(S, B, R, M - B / 2)] }
G.C = { w: W, c: [solid([W, 590], [W, H - C], [W - C, H], [C, H], [0, H - C], [0, C], [C, 0], [W - C, 0], [W, C], [W, 310], [R, 310], [R, B], [S, B], [S, H - B], [R, H - B], [R, 590])] }
G.D = { w: W, c: [slab(0, 0, W, H, 0, C * 1.5, C * 1.5, 0), cut(S, B, R, H - B)] }
G.E = { w: 290, c: [box(0, 0, S, H), box(0, H - B, 290, H), box(0, 0, 290, B), box(0, M - B / 2, 262, M + B / 2)] }
G.F = { w: 284, c: [box(0, 0, S, H), box(0, H - B, 284, H), box(0, M - B, 256, M)] }
G.G = { w: W, c: [solid([W, 620], [W, H - C], [W - C, H], [C, H], [0, H - C], [0, C], [C, 0], [W, 0], [W, 480], [W / 2 + 6, 480], [W / 2 + 6, 480 - B], [R, 480 - B], [R, B], [S, B], [S, H - B], [R, H - B], [R, 620])] }
G.H = { w: W, c: [box(0, 0, S, H), box(R, 0, W, H), box(S - 20, M - B / 2, R + 20, M + B / 2)] }
G.I = { w: S, c: [box(0, 0, S, H)] }
G.J = { w: 300, c: [solid([300 - S, H], [300, H], [300, C], [300 - C, 0], [C, 0], [0, C], [0, 250], [S - 6, 250], [S - 6, B], [300 - S, B])] }
G.K = { w: W + 6, c: [box(0, 0, S, H), solid([S - 20, M - 50], [S - 20, M + 50], [R - 44, M + 50], [R + 6, M + 120], [R + 6, H], [W + 6, H], [W + 6, M + 96], [W - 62, M], [W + 6, M - 96], [W + 6, 0], [R + 6, 0], [R + 6, M - 120], [R - 44, M - 50])] }
G.L = { w: 282, c: [box(0, 0, S, H), box(0, 0, 282, B)] }
G.M = { w: 520, c: [solid([0, 0], [0, H], [136, H], [260, 560], [384, H], [520, H], [520, 0], [520 - S, 0], [520 - S, 560], [306, 250], [214, 250], [S, 560], [S, 0])] }
G.N = { w: 372, c: [solid([0, 0], [0, H], [128, H], [372 - S, 400], [372 - S, H], [372, H], [372, 0], [372 - 128, 0], [S, 500], [S, 0])] }
G.O = { w: W, c: [slab(0, 0, W, H, C, C, C, C), cut(S, B, R, H - B)] }
G.P = { w: W, c: [box(0, 0, S, H), slab(0, 350, W, H, 0, C, C, 0), cut(S, 350 + B, R, H - B)] }
G.Q = { w: W, c: [...G.O.c, solid([W / 2 - 6, 200], [W / 2 + 74, 200], [W + 34, -56], [W - 52, -56])] }
G.R = { w: W, c: [box(0, 0, S, H), solid([0, 384], [0, H], [W - C, H], [W, H - C], [W, M + 46], [W - 50, M - 16], [W, M - 78], [W, 0], [R, 0], [R, 384]), cut(S, 384 + B, R, H - B)] }
G.S = { w: W, c: [solid([0, M - B / 2 + C], [C, M - B / 2], [R, M - B / 2], [R, B], [S, B], [S, 270], [0, 270], [0, C], [C, 0], [W - C, 0], [W, C], [W, M + B / 2 - C], [W - C, M + B / 2], [S, M + B / 2], [S, H - B], [R, H - B], [R, 640], [W, 640], [W, H - C], [W - C, H], [C, H], [0, H - C])] }
G.T = { w: 318, c: [box(0, H - B, 318, H), box(159 - S / 2, 0, 159 + S / 2, H)] }
G.U = { w: W, c: [solid([0, H], [S, H], [S, B], [R, B], [R, H], [W, H], [W, C], [W - C, 0], [C, 0], [0, C])] }
G.V = { w: W, c: [solid([0, H], [S, H], [S, 300], [W / 2, 130], [R, 300], [R, H], [W, H], [W, 260], [W / 2 + 44, 0], [W / 2 - 44, 0], [0, 260])] }
G.W = { w: 520, c: [solid([0, H], [S, H], [S, 300], [214, 600], [306, 600], [520 - S, 300], [520 - S, H], [520, H], [520, 0], [384, 0], [260, 330], [136, 0], [0, 0])] }
G.X = { w: W, c: [solid([0, H], [S, H], [S, 610], [W / 2, 530], [R, 610], [R, H], [W, H], [W, 556], [W - 74, M], [W, 348], [W, 0], [R, 0], [R, 294], [W / 2, 374], [S, 294], [S, 0], [0, 0], [0, 348], [74, M], [0, 556])] }
G.Y = { w: W, c: [solid([0, H], [S, H], [S, 470], [R, 470], [R, H], [W, H], [W, 374 + C], [W - C, 374], [W / 2 + S / 2, 374], [W / 2 + S / 2, 0], [W / 2 - S / 2, 0], [W / 2 - S / 2, 374], [C, 374], [0, 374 + C])] }
G.Z = { w: 310, c: [solid([0, H], [310, H], [310, 670], [124, B], [310, B], [310, 0], [0, 0], [0, 230], [186, H - B], [0, H - B])] }

G[0] = { w: W, c: [...G.O.c, box(W / 2 - 20, 360, W / 2 + 20, 540)] }
G[1] = { w: 214, c: [box(214 - S, 0, 214, H), solid([0, 690], [0, 800], [214 - S, H], [214 - S + 10, H], [214 - S + 10, 690])] }
G[2] = { w: W, c: [solid([0, 640], [0, H - C], [C, H], [W - C, H], [W, H - C], [W, M + 8], [S + 22, 170], [S + 22, B], [W, B], [W, 0], [0, 0], [0, 190], [R, M + 60], [R, H - B], [S, H - B], [S, 640])] }
G[3] = { w: W, c: [solid([0, 660], [0, H - C], [C, H], [W - C, H], [W, H - C], [W, M + 62], [W - 48, M], [W, M - 62], [W, C], [W - C, 0], [C, 0], [0, C], [0, 240], [S, 240], [S, B], [R, B], [R, M - B / 2], [92, M - B / 2], [92, M + B / 2], [R, M + B / 2], [R, H - B], [S, H - B], [S, 660])] }
G[4] = { w: W + 14, c: [box(R, 0, W, H), solid([0, 190], [0, 360], [104, H], [S + 100, H], [S + 4, 190 + B], [W + 14, 190 + B], [W + 14, 190])] }
G[5] = { w: W, c: [solid([0, M - 20], [0, H], [W - 16, H], [W - 16, H - B], [S, H - B], [S, M + 64], [W - C, M + 64], [W, M + 64 - C], [W, C], [W - C, 0], [C, 0], [0, C], [0, 240], [S, 240], [S, B], [R, B], [R, M + 64 - B], [S, M + 64 - B], [S, M - 20])] }
G[6] = { w: W, c: [slab(0, 0, W, 540, 0, C, C, C), cut(S, B, R, 540 - B), solid([0, 300], [0, H - C], [C, H], [W - C, H], [W, H - C], [W, 660], [R, 660], [R, H - B], [S, H - B], [S, 300])] }
G[7] = { w: 310, c: [solid([0, H], [310, H], [310, 640], [196, 0], [78, 0], [192, 640], [192, H - B], [0, H - B])] }
G[8] = { w: W, c: [solid([C, 0], [0, C], [0, M - 62], [44, M], [0, M + 62], [0, H - C], [C, H], [W - C, H], [W, H - C], [W, M + 62], [W - 44, M], [W, M - 62], [W, C], [W - C, 0]), cut(S, M + B / 2, R, H - B), cut(S, B, R, M - B / 2)] }
G[9] = flip(G[6])
for (const k of [9]) G[k].c = G[k].c.map((p) => p)

const P = {
  '.': { w: S, c: [box(0, 0, S, S)] },
  ',': { w: S, c: [solid([0, 0], [0, S], [S, S], [S, 0], [40, -110], [0, -110], [30, 0])] },
  ':': { w: S, c: [box(0, 130, S, 130 + S), box(0, 560, S, 560 + S)] },
  ';': { w: S, c: [box(0, 560, S, 560 + S), solid([0, 130], [0, 130 + S], [S, 130 + S], [S, 130], [40, 20], [0, 20], [30, 130])] },
  '!': { w: S, c: [box(0, 0, S, S), solid([0, H], [S, H], [S - 18, 220], [18, 220])] },
  '?': { w: W, c: [box(100, 0, 100 + S, S), solid([0, 640], [0, H - C], [C, H], [W - C, H], [W, H - C], [W, 470], [100 + S, 340], [100 + S, 210], [100, 210], [100, 400], [R, 520], [R, H - B], [S, H - B], [S, 640])] },
  "'": { w: 84, c: [solid([0, H], [84, H], [66, 620], [18, 620])] },
  '"': { w: 220, c: [solid([0, H], [84, H], [66, 620], [18, 620]), solid([136, H], [220, H], [202, 620], [154, 620])] },
  '-': { w: 210, c: [box(0, M - B / 2, 210, M + B / 2)] },
  '–': { w: 320, c: [box(0, M - B / 2, 320, M + B / 2)] },
  '—': { w: 460, c: [box(0, M - B / 2, 460, M + B / 2)] },
  _: { w: 340, c: [box(0, -90, 340, 0)] },
  '/': { w: 290, c: [solid([0, 0], [184, H], [290, H], [106, 0])] },
  '\\': { w: 290, c: [solid([184, 0], [0, H], [106, H], [290, 0])] },
  '|': { w: 84, c: [box(0, -60, 84, H + 40)] },
  '(': { w: 190, c: [solid([190, H], [190, H - 70], [S, H - 150], [S, 150], [190, 70], [190, 0], [90, 0], [0, 110], [0, H - 110], [90, H])] },
  '[': { w: 196, c: [solid([0, 0], [0, H], [196, H], [196, H - B], [S, H - B], [S, B], [196, B], [196, 0])] },
  '+': { w: 300, c: [box(0, M - 46, 300, M + 46), box(104, M - 150, 196, M + 150)] },
  '=': { w: 300, c: [box(0, M + 36, 300, M + 126), box(0, M - 126, 300, M - 36)] },
  '*': { w: 230, c: [box(70, 600, 160, H), box(0, 705, 230, 795)] },
  '&': { w: 372, c: [solid([0, C], [0, 400], [52, M], [0, 510], [0, H - C], [C, H], [W - 40 - C, H], [W - 40, H - C], [W - 40, 640], [W - 40 - S, 640], [W - 40 - S, H - B], [S, H - B], [S, M + 46], [372, M + 46], [372, M - 46], [W, M - 46], [W, C], [W - C, 0], [C, 0]), cut(S, B, R, M - 46)] },
  '#': { w: 400, c: [box(70, 0, 160, H), box(240, 0, 330, H), box(0, 560, 400, 650), box(0, 250, 400, 340)] },
  '%': { w: 520, c: [slab(0, 480, 200, H, 40, 40, 40, 40), cut(72, 560, 128, H - 80), slab(320, 0, 520, 420, 40, 40, 40, 40), cut(392, 80, 448, 340), solid([120, 0], [310, H], [400, H], [210, 0])] },
  '@': { w: 460, c: [solid([460, 260], [460, H - C], [460 - C, H], [C, H], [0, H - C], [0, C], [C, 0], [440, 0], [440, 84], [90, 84], [90, H - 84], [370, H - 84], [370, 344], [320, 344], [320, 660], [160, 660], [140, 640], [140, 280], [160, 260]), cut(220, 344, 240, 576)] },
  '·': { w: S, c: [box(0, M - S / 2, S, M + S / 2)] },
  '…': { w: S * 3 + 100, c: [0, 1, 2].map((i) => box(i * (S + 50), 0, i * (S + 50) + S, S)) },
  '<': { w: 250, c: [solid([250, 760], [250, 620], [130, M], [250, 284], [250, 144], [0, 410], [0, 494])] },
  '$': null,
}
delete P.$
P[')'] = flip(P['('])
P[']'] = flip(P['['])
P['>'] = { w: 250, c: P['<'].c.map((p) => solid(...p.map(([x, y]) => [250 - x, y]))) }
P['’'] = P['‘'] = P["'"]
P['“'] = P['”'] = P['"']
P['~'] = { w: 300, c: [solid([0, M - 60], [0, M + 60], [60, M + 100], [200, M + 10], [300, M + 70], [300, M - 50], [240, M - 100], [100, M - 10])] }

/* Accents sit on the cap height; the letters under them keep their size. */
const Y = H + 34
const mark = (w) => {
  const m = w / 2
  return {
    '\u0300': [solid([m - 110, Y + 130], [m, Y + 130], [m + 70, Y], [m - 20, Y])],
    '\u0301': [solid([m, Y + 130], [m + 110, Y + 130], [m + 20, Y], [m - 70, Y])],
    '\u0302': [solid([m - 120, Y], [m - 50, Y + 120], [m + 50, Y + 120], [m + 120, Y], [m + 40, Y], [m, Y + 56], [m - 40, Y])],
    '\u030c': [solid([m - 120, Y + 120], [m - 40, Y + 120], [m, Y + 64], [m + 40, Y + 120], [m + 120, Y + 120], [m + 50, Y], [m - 50, Y])],
    '\u0303': [solid([m - 130, Y + 20], [m - 130, Y + 90], [m - 70, Y + 120], [m + 40, Y + 66], [m + 130, Y + 106], [m + 130, Y + 36], [m + 70, Y], [m - 40, Y + 54])],
    '\u0308': [box(m - 120, Y, m - 30, Y + 90), box(m + 30, Y, m + 120, Y + 90)],
    '\u0304': [box(m - 120, Y, m + 120, Y + 72)],
    '\u0307': [box(m - 45, Y, m + 45, Y + 90)],
    '\u030a': [slab(m - 78, Y - 8, m + 78, Y + 130, 30, 30, 30, 30), cut(m - 22, Y + 44, m + 22, Y + 82)],
    '\u0327': [solid([m - 30, 10], [m + 50, 10], [m + 50, -120], [m - 60, -120], [m - 60, -66], [m - 30, -66])],
  }
}
const glyphs = [
  { w: 420, c: [slab(0, 0, 360, H, 0, 0, 0, 0), cut(50, 50, 310, H - 50)], raw: true },
  { w: 190, c: [], raw: true },
]
const map = new Map([[0x20, 1], [0xa0, 1]])
const add = (code, g) => (map.set(code, glyphs.length), glyphs.push(g))
for (const [k, g] of Object.entries(G)) {
  add(k.charCodeAt(0), g)
  if (/[A-Z]/.test(k)) map.set(k.charCodeAt(0) + 32, map.get(k.charCodeAt(0)))
}
for (const [k, g] of Object.entries(P)) add(k.codePointAt(0), g)
for (let code = 0xc0; code < 0x180; code++) {
  const d = String.fromCharCode(code).normalize('NFD').toUpperCase()
  const g = G[d[0]]
  const a = g && d.length === 2 && mark(g.w)[d[1]]
  if (!a) continue
  const big = String.fromCharCode(code).toUpperCase()
  if (big.length === 1 && map.has(big.charCodeAt(0))) map.set(code, map.get(big.charCodeAt(0)))
  else add(code, { w: g.w, c: [...g.c, ...a] })
}

/* ── TrueType ── */
const u16 = (...v) => Buffer.concat(v.map((n) => (n = Math.round(n) & 0xffff, Buffer.from([n >> 8, n & 255]))))
const u32 = (n) => { const b = Buffer.alloc(4); b.writeUInt32BE(n >>> 0); return b }
const even = (b) => (b.length % 4 ? Buffer.concat([b, Buffer.alloc(4 - (b.length % 4))]) : b)
let ends = 0, pts = 0, cons = 0
const box4 = [0, 0, 0, 0]
const metrics = []
const body = glyphs.map((g) => {
  const side = g.raw ? (g.c.length ? 30 : 0) : GAP / 2
  const c = g.c.map((p) => p.map(([x, y]) => [Math.round(x) + side, Math.round(y)]))
  if (!c.length) return metrics.push([g.w, 0]), Buffer.alloc(0)
  const all = c.flat()
  const xs = all.map((p) => p[0]), ys = all.map((p) => p[1])
  const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]
  box4[0] = Math.min(box4[0], b[0]); box4[1] = Math.min(box4[1], b[1]); box4[2] = Math.max(box4[2], b[2]); box4[3] = Math.max(box4[3], b[3])
  metrics.push([g.raw ? g.w : g.w + side * 2, b[0]])
  pts = Math.max(pts, all.length); cons = Math.max(cons, c.length)
  let end = -1, px = 0, py = 0
  const e = c.map((p) => (end += p.length))
  const dx = [], dy = []
  for (const [x, y] of all) { dx.push(x - px); dy.push(y - py); px = x; py = y }
  // flags: on curve, long deltas; the first also says contours may overlap
  const flags = Buffer.from(all.map((_, i) => (i ? 1 : 0x41)))
  return even(Buffer.concat([u16(c.length, ...b), u16(...e), u16(0), flags, u16(...dx), u16(...dy)]))
})
const loca = []
for (const b of body) loca.push(ends), (ends += b.length)
loca.push(ends)
const codes = [...map.keys()].sort((a, b) => a - b)
const segs = []
for (const c of codes) {
  const d = map.get(c) - c, s = segs[segs.length - 1]
  if (s && s[1] === c - 1 && s[2] === d) s[1] = c
  else segs.push([c, c, d])
}
segs.push([0xffff, 0xffff, 1])
const n2 = segs.length * 2, e = Math.floor(Math.log2(segs.length)), sr = 2 * 2 ** e
const sub = Buffer.concat([u16(...segs.map((s) => s[1])), u16(0), u16(...segs.map((s) => s[0])), u16(...segs.map((s) => s[2])), u16(...segs.map(() => 0))])
const cmap = Buffer.concat([u16(0, 1, 3, 1), u32(12), u16(4, 14 + sub.length, 0, n2, sr, e, n2 - sr), sub])
const names = [[1, 'Relay Tall'], [2, 'Regular'], [3, 'Relay Tall 1.0'], [4, 'Relay Tall'], [5, 'Version 1.000'], [6, 'RelayTall']]
const strs = names.map(([, s]) => u16(...[...s].map((c) => c.charCodeAt(0))))
let at = 0
const name = Buffer.concat([u16(0, names.length, 6 + names.length * 12), ...names.map(([id], i) => { const r = u16(3, 1, 0x409, id, strs[i].length, at); at += strs[i].length; return r }), ...strs])
const wide = Math.max(...metrics.map((m) => m[0]))
const tables = {
  'OS/2': Buffer.concat([u16(4, metrics.reduce((s, m) => s + m[0], 0) / metrics.length, 700, 3, 0, 650, 600, 0, 75, 650, 600, 0, 350, 50, 300, 0), Buffer.from([2, 0, 8, 6, 0, 0, 0, 0, 0, 0]), u32(0x7), u32(0), u32(0), u32(0), Buffer.from('RLAY'), u16(0x40, codes[0], Math.min(0xffff, codes[codes.length - 1]), 950, -150, 0, 1100, 150), u32(1), u32(0), u16(H, H, 0, 32, 1)]),
  cmap,
  glyf: Buffer.concat(body),
  head: Buffer.concat([u32(0x10000), u32(0x10000), u32(0), u32(0x5f0f3cf5), u16(3, 1000), Buffer.alloc(16), u16(...box4), u16(0, 8, 2, 1, 0)]),
  hhea: Buffer.concat([u32(0x10000), u16(950, -150, 0, wide, 0, 0, box4[2], 1, 0, 0, 0, 0, 0, 0, 0, metrics.length)]),
  hmtx: Buffer.concat(metrics.map((m) => u16(...m))),
  loca: Buffer.concat(loca.map(u32)),
  maxp: Buffer.concat([u32(0x10000), u16(glyphs.length, pts, cons, 0, 0, 2, 0, 0, 0, 0, 0, 0, 0, 0)]),
  name,
  post: Buffer.concat([u32(0x30000), u32(0), u16(-100, 50), u32(0), u32(0), u32(0), u32(0), u32(0)]),
}
const sum = (b) => { let s = 0; const p = even(b); for (let i = 0; i < p.length; i += 4) s = (s + p.readUInt32BE(i)) >>> 0; return s }
const tags = Object.keys(tables)
const te = Math.floor(Math.log2(tags.length)), tr = 16 * 2 ** te
let off = 12 + tags.length * 16
const dir = [u32(0x10000), u16(tags.length, tr, te, tags.length * 16 - tr)]
let headAt = 0
for (const t of tags) {
  const b = tables[t]
  if (t === 'head') headAt = off
  dir.push(Buffer.from(t), u32(sum(b)), u32(off), u32(b.length))
  off += even(b).length
}
const font = Buffer.concat([...dir, ...tags.map((t) => even(tables[t]))])
font.writeUInt32BE((0xb1b0afba - sum(font)) >>> 0, headAt + 8)
const file = path.join(__dirname, '../../src/fonts/relay-tall.ttf')
fs.writeFileSync(file, font)
console.log(glyphs.length + ' glyphs, ' + codes.length + ' characters, ' + font.length + ' bytes')
