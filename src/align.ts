/* Where a song sits in its music video. Videos open with a title or a scene,
   and some stop the song half-way for a bit of story, so the picture cannot
   simply run along. Both soundtracks are reduced to how hard they hit, a
   hundred times a second, and the one is slid along the other until the hits
   fall together. */

/** From `from` seconds of the song on, the video is `lead` seconds ahead of it. */
export type Cut = { from: number; lead: number }

/** hits per second: fine for the last step, coarse for the search */
const FINE = 100
const STEP = 5
const COARSE = FINE / STEP
/** seconds that are judged together when the video may have left the song */
const SPAN = 5

/** How suddenly the sound swells, FINE times a second, around zero. */
export function hits(pcm: Float32Array, rate: number) {
  const hop = rate / FINE
  const n = Math.floor(pcm.length / hop)
  const loud = new Float32Array(n)
  let top = 0
  for (let i = 0; i < n; i++) {
    let sum = 0
    const end = Math.floor((i + 1) * hop)
    // the difference between samples favours attacks over a steady bass
    for (let k = Math.max(1, Math.floor(i * hop)); k < end; k++)
      sum += (pcm[k] - pcm[k - 1]) ** 2
    loud[i] = sum
    top = Math.max(top, sum)
  }
  const out = new Float32Array(n)
  const floor = top * 1e-4 + 1e-12
  for (let i = 1; i < n; i++)
    out[i] = Math.max(0, Math.log((loud[i] + floor) / (loud[i - 1] + floor)))
  return level(out, FINE * 2)
}
/** Takes the running mean away, so that loud and quiet parts count alike. */
function level(data: Float32Array, reach: number) {
  const sums = new Float64Array(data.length + 1)
  data.forEach((x, i) => (sums[i + 1] = sums[i] + x))
  return data.map((x, i) => {
    const a = Math.max(0, i - reach)
    const b = Math.min(data.length, i + reach)
    return x - (sums[b] - sums[a]) / (b - a)
  })
}
function thin(data: Float32Array) {
  const out = new Float32Array(Math.floor(data.length / STEP))
  for (let i = 0; i < out.length; i++)
    for (let k = 0; k < STEP; k++) out[i] += data[i * STEP + k]
  return out
}
/** How alike a[from..to] and the same stretch of b, `lag` further on, are: −1 to 1. */
function alike(
  a: Float32Array,
  b: Float32Array,
  lag: number,
  from: number,
  to: number,
) {
  let ab = 0
  let aa = 0
  let bb = 0
  const end = Math.min(to, b.length - lag, a.length)
  for (let i = Math.max(from, -lag, 0); i < end; i++) {
    const x = a[i]
    const y = b[i + lag]
    ab += x * y
    aa += x * x
    bb += y * y
  }
  return aa && bb ? ab / Math.sqrt(aa * bb) : 0
}

/**
 * Finds the cuts between a song and its video from their hits, or null when the
 * video carries another recording. `rest` is awaited now and then, so that the
 * search never holds up a frame.
 */
export async function match(
  song: Float32Array,
  film: Float32Array,
  rest: () => Promise<void> = async () => {},
): Promise<Cut[] | null> {
  const a = thin(song)
  const b = thin(film)
  // how much the two have to share: 40 s, of something short the half
  const least = Math.min(40 * COARSE, Math.min(a.length, b.length) >> 1)
  if (least < 10 * COARSE) return null
  // every place the video could start, judged over all that overlaps
  const first = least - a.length
  const scores = new Float32Array(b.length - least - first + 1)
  let since = performance.now()
  for (let i = 0; i < scores.length; i++) {
    const lag = first + i
    const shared = Math.min(a.length, b.length - lag) - Math.max(0, -lag)
    scores[i] =
      alike(a, b, lag, 0, a.length) * Math.sqrt(Math.min(1, shared / a.length))
    if (i % 32 === 0 && performance.now() - since > 6) {
      await rest()
      since = performance.now()
    }
  }
  const picks: number[] = []
  const left = scores.slice()
  for (let n = 0; n < 8; n++) {
    let top = 0
    for (let i = 1; i < left.length; i++) if (left[i] > left[top]) top = i
    if (left[top] < 0.06) break
    picks.push(first + top)
    left.fill(0, Math.max(0, top - COARSE / 2), top + COARSE / 2)
  }
  if (!picks.length) return null
  // the best road through the song: each span goes to one of those places, and
  // changing over has its price
  const span = SPAN * COARSE
  const spans = Math.ceil(a.length / span)
  const PRICE = 1.1
  const SURE = 0.36
  let best = picks.map(() => 0)
  const back: number[][] = []
  // Each 5 s of the song at each place, in full detail: songs repeat by the bar,
  // and only the detail tells the right bar from the next one. −1 where the
  // video has ended, or not begun: nothing to judge there.
  const heard = picks.map((lag) =>
    Array.from({ length: spans }, (_, k) => {
      const from = k * span
      if (from + lag < 0 || from + span + lag > b.length) return -1
      let top = 0
      for (let d = -STEP; d <= STEP; d++)
        top = Math.max(
          top,
          alike(song, film, lag * STEP + d, from * STEP, (from + span) * STEP),
        )
      return top
    }),
  )
  const fit = heard.map((row) => {
    const known = row.filter((x) => x >= 0)
    const usual =
      known.length > 2 ? known.reduce((sum, x) => sum + x) / known.length : 0
    return row.map((x) => (x < 0 ? usual : x))
  })
  for (let k = 0; k < spans; k++) {
    const from = best.indexOf(Math.max(...best))
    back.push(best.map((x, j) => (x >= best[from] - PRICE ? j : from)))
    best = best.map((x, j) => Math.max(x, best[from] - PRICE) + fit[j][k])
  }
  let at = best.indexOf(Math.max(...best))
  const road = Array<number>(spans)
  for (let k = spans - 1; k >= 0; k--) {
    road[k] = at
    at = back[k][at]
  }
  // The best 25 s in one go tell: of 18 songs with their videos none stayed
  // under 0.46 there, and none of 612 wrong pairs came over 0.27. The whole would
  // not do, many videos leave the song half-way. What lies between two changes
  // has to prove itself too, or the film runs on.
  let sure = 0
  let held = -1
  for (let k = 0, end = 0; k < spans; k = end) {
    while (end < spans && road[end] === road[k]) end++
    const own = heard[road[k]].slice(k, end).filter((x) => x >= 0)
    const long = Math.min(5, own.length)
    let top = 0
    for (let i = 0; i + long <= own.length; i++)
      top = Math.max(
        top,
        own.slice(i, i + long).reduce((sum, x) => sum + x, 0) / long,
      )
    if (long === 5) sure = Math.max(sure, top)
    if (long > 2 && top > SURE) {
      if (held < 0) road.fill(road[k], 0, k)
      held = road[k]
    } else if (held >= 0) road.fill(held, k, end)
  }
  if (sure < SURE) return null
  await rest()

  const cuts: Cut[] = []
  for (let k = 0; k < spans;) {
    let end = k
    while (end < spans && road[end] === road[k]) end++
    const coarse = picks[road[k]] * STEP
    let lag = coarse
    let top = -1
    for (let d = -STEP * 2; d <= STEP * 2; d++) {
      const s = alike(
        song,
        film,
        coarse + d,
        k * span * STEP,
        Math.min(end * span, k * span + 60 * COARSE) * STEP,
      )
      if (s > top) {
        top = s
        lag = coarse + d
      }
    }
    let from = (k * span) / COARSE
    const last = cuts.at(-1)
    if (last) {
      // the change-over, to a tenth of a second: what comes before it belongs
      // to the one place, what comes after to the other
      const old = Math.round(last.lead * FINE)
      let sum = 0
      let high = 0
      let turn = from * FINE
      for (
        let i = Math.max(0, (from - SPAN) * FINE);
        i < Math.min(song.length, (from + SPAN) * FINE);
        i++
      ) {
        sum += song[i] * ((film[i + old] || 0) - (film[i + lag] || 0))
        if (sum > high) {
          high = sum
          turn = i
        }
      }
      from = turn / FINE
    }
    cuts.push({ from, lead: lag / FINE })
    k = end
  }
  cuts[0].from = 0
  return cuts
}

const pause = () => new Promise<void>((done) => setTimeout(done))

/** The same, from the two files. */
export async function align(song: Uint8Array, film: Uint8Array) {
  const rate = 8000
  const [a, b] = await Promise.all(
    [song, film].map(async (file) => {
      const data = file.slice().buffer as ArrayBuffer
      const sound = await new OfflineAudioContext(1, 1, rate).decodeAudioData(
        data,
      )
      return sound.getChannelData(0)
    }),
  )
  const one = hits(a, rate)
  await pause()
  const two = hits(b, rate)
  await pause()
  return match(one, two, pause)
}
