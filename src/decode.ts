/* The sound of a whole file at a low rate, for align.ts. The browser would unpack a
   song or a video at one go: at full rate, in both channels and more than once, which
   for the two together was a gigabyte for a second or two. A phone has not got that.
   So the frames of the sound are looked up here, and unpacked twenty seconds at a
   time. Every frame of MP3 and AAC is equally long, which tells where a part belongs. */

type Frames = {
  count: number
  /** seconds in each */
  long: number
  /** seconds in front that belong to the packing and are never heard: the player
      leaves them out, and they differ from one file to the next */
  lead: number
  /** these frames as a small file of their own */
  part: (from: number, to: number) => Uint8Array<ArrayBuffer>
}

/** seconds unpacked at a time */
const PART = 20
/** Frames unpacked before and after, and thrown away: the first ones lean on what came
    before them, and the change of rate is not right at the edges. */
const SPARE = 12

/** The numbers in a file, and an end that is not run over. */
const view = (file: Uint8Array) =>
  new DataView(file.buffer, file.byteOffset, file.byteLength)

const RATES = [44100, 48000, 32000]
/** kbit/s of layer III: MPEG-1, and the two of half the rate and less */
const KBITS = [
  [32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
  [8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
]
/** What the head of an MP3 frame says. */
function mp3Head(file: Uint8Array, at: number) {
  if (file[at] !== 0xff || (file[at + 1] & 0xe6) !== 0xe2) return
  const version = (file[at + 1] >> 3) & 3
  const bits = file[at + 2] >> 4
  const pace = (file[at + 2] >> 2) & 3
  if (version === 1 || !bits || bits > 14 || pace > 2) return
  const one = version === 3
  const rate = RATES[pace] / (one ? 1 : version === 2 ? 2 : 4)
  const kbits = KBITS[one ? 0 : 1][bits - 1]
  const pad = (file[at + 2] >> 1) & 1
  return {
    rate,
    samples: one ? 1152 : 576,
    size: Math.floor(((one ? 144000 : 72000) * kbits) / rate) + pad,
  }
}
function mp3(file: Uint8Array): Frames | undefined {
  let at = 0
  // the tags in front, with their pictures
  while (file[at] === 0x49 && file[at + 1] === 0x44 && file[at + 2] === 0x33)
    at +=
      10 +
      ((file[at + 6] << 21) |
        (file[at + 7] << 14) |
        (file[at + 8] << 7) |
        file[at + 9])
  const starts: number[] = []
  let first: ReturnType<typeof mp3Head>
  let lost = 0
  while (at < file.length - 4) {
    const head = mp3Head(file, at)
    // one that stands alone is only a pair of bytes that looks like it
    const next = head && at + head.size
    if (
      !head ||
      (first && head.rate !== first.rate) ||
      (next! < file.length - 4 && !mp3Head(file, next!))
    ) {
      at++
      if (++lost > 65536) return
      continue
    }
    if (next! > file.length) break
    first ??= head
    lost = 0
    starts.push(at)
    at = next!
  }
  if (!first || starts.length < 50) return
  starts.push(at)
  // the first one may hold no sound but a list of places, and what packed it
  let lead = 0
  const list = String.fromCharCode(...file.subarray(starts[0], starts[0] + 200))
  const mark = list.search(/Xing|Info/)
  if (mark >= 0) {
    const data = view(file)
    const tells = data.getUint32(starts[0] + mark + 4)
    const tail =
      starts[0] +
      mark +
      8 +
      (tells & 1 ? 4 : 0) +
      (tells & 2 ? 4 : 0) +
      (tells & 4 ? 100 : 0) +
      (tells & 8 ? 4 : 0)
    if (
      /^(LAME|Lav[fc])/.test(
        String.fromCharCode(...file.subarray(tail, tail + 4)),
      )
    )
      // and what every unpacker of MP3 is late
      lead = ((data.getUint32(tail + 20) & 0xffffff) >> 12) + 529
  }
  if (mark >= 0 || list.includes('VBRI')) starts.shift()
  return {
    count: starts.length - 1,
    long: first.samples / first.rate,
    lead: lead / first.rate,
    part: (from, to) => file.slice(starts[from], starts[to]),
  }
}

/** The boxes that lie side by side in this stretch of an MP4. */
function* boxes(file: Uint8Array, from: number, to: number) {
  const data = view(file)
  while (from + 8 <= to) {
    let size = data.getUint32(from)
    const name = String.fromCharCode(...file.subarray(from + 4, from + 8))
    let body = from + 8
    if (size === 1 && body + 8 <= to) {
      size = Number(data.getBigUint64(body))
      body += 8
    } else if (!size) size = to - from
    if (size < 8) return
    yield { name, body, end: from + size }
    from += size
  }
}
function mp4(file: Uint8Array): Frames | undefined {
  const data = view(file)
  type Box = { body: number; end: number }
  const within = (box: Box, name: string): Box | undefined => {
    for (const b of boxes(file, box.body, Math.min(box.end, file.length)))
      if (b.name === name) return b
  }
  const inside = (box: Box | undefined, ...names: string[]) =>
    names.reduce((b, name) => b && within(b, name), box)
  const moov = within({ body: 0, end: file.length }, 'moov')
  // it stands at the end of some files, and may not be here yet
  if (!moov || moov.end > file.length) return
  let table: Box | undefined
  let lead = 0
  for (const track of boxes(file, moov.body, moov.end)) {
    if (track.name !== 'trak') continue
    const kind = inside(track, 'mdia', 'hdlr')
    if (!kind || data.getUint32(kind.body + 8) !== 0x736f756e /* soun */)
      continue
    table = inside(track, 'mdia', 'minf', 'stbl')
    const edit = inside(track, 'edts', 'elst')
    const clock = inside(track, 'mdia', 'mdhd')
    // from where on it is heard, counted by the clock of this track
    if (edit && clock && !file[edit.body] && data.getUint32(edit.body + 4))
      lead =
        Math.max(0, data.getInt32(edit.body + 12)) /
        data.getUint32(clock.body + (file[clock.body] ? 20 : 12))
    break
  }
  const says = within(table ?? moov, 'stsd')
  if (!table || !says) return
  const entry = boxes(file, says.body + 8, says.end).next().value
  if (entry?.name !== 'mp4a') return
  const esds = within({ body: entry.body + 28, end: entry.end }, 'esds')
  if (!esds) return
  // a chain of tags, each with its length in sevens of bits
  let at = esds.body + 4
  let setup = 0
  while (at < esds.end && !setup) {
    const tag = file[at++]
    while (file[at++] & 0x80);
    if (tag === 3) {
      const flags = file[at + 2]
      at += 3 + (flags & 0x80 ? 2 : 0) + (flags & 0x20 ? 2 : 0)
      if (flags & 0x40) at += 1 + file[at]
    } else if (tag === 4) {
      // 0x40 and 0x66 to 0x68 are AAC, others can be in there too
      if (file[at] !== 0x40 && (file[at] < 0x66 || file[at] > 0x68)) return
      at += 13
    } else if (tag === 5) setup = at
    else return
  }
  if (!setup) return
  const bits = (file[setup] << 16) | (file[setup + 1] << 8) | file[setup + 2]
  const kind = bits >> 19
  const pace = (bits >> 15) & 15
  const channels = (bits >> 11) & 15
  const rate = [
    96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025,
    8000,
  ][pace]
  // plain AAC, or that with its upper half told apart (5 and 29)
  if (![2, 5, 29].includes(kind) || !rate || !channels || channels > 7) return

  const sizes = within(table, 'stsz')
  const groups = within(table, 'stsc')
  const short = within(table, 'stco')
  const chunks = short ?? within(table, 'co64')
  if (!sizes || !groups || !chunks) return
  const same = data.getUint32(sizes.body + 4)
  const all = data.getUint32(sizes.body + 8)
  const starts: number[] = []
  const lengths: number[] = []
  const many = data.getUint32(chunks.body + 4)
  const runs = data.getUint32(groups.body + 4)
  for (let c = 0, run = 0; c < many && starts.length < all; c++) {
    while (
      run + 1 < runs &&
      data.getUint32(groups.body + 8 + (run + 1) * 12) <= c + 1
    )
      run++
    let place = short
      ? data.getUint32(chunks.body + 8 + c * 4)
      : Number(data.getBigUint64(chunks.body + 8 + c * 8))
    const each = data.getUint32(groups.body + 12 + run * 12)
    for (let k = 0; k < each && starts.length < all; k++) {
      const size = same || data.getUint32(sizes.body + 12 + starts.length * 4)
      starts.push(place)
      lengths.push(size)
      place += size
    }
  }
  // of a file that has only come in part
  const there = starts.findIndex((s, i) => s + lengths[i] > file.length)
  const count = there < 0 ? starts.length : there
  if (count < 50) return
  return {
    count,
    long: 1024 / rate,
    lead,
    // the frames one after the other, each with a head of its own (ADTS)
    part(from, to) {
      let size = 0
      for (let i = from; i < to; i++) size += lengths[i] + 7
      const out = new Uint8Array(size)
      let put = 0
      for (let i = from; i < to; i++) {
        const n = lengths[i] + 7
        out.set(
          [
            0xff,
            0xf1,
            0x40 | (pace << 2) | (channels >> 2),
            ((channels & 3) << 6) | (n >> 11),
            (n >> 3) & 255,
            ((n & 7) << 5) | 31,
            0xfc,
          ],
          put,
        )
        out.set(file.subarray(starts[i], starts[i] + lengths[i]), put + 7)
        put += n
      }
      return out
    },
  }
}

const unpack = async (data: ArrayBuffer, rate: number) =>
  (
    await new OfflineAudioContext(1, 1, rate).decodeAudioData(data)
  ).getChannelData(0)

/** The left channel of this file, `rate` times a second. */
export async function decode(file: Uint8Array, rate: number) {
  const box = String.fromCharCode(...file.subarray(4, 8))
  const frames = box === 'ftyp' ? mp4(file) : mp3(file)
  // what is neither has to go the old way
  if (!frames) return unpack(file.slice().buffer as ArrayBuffer, rate)
  const { count, long, lead, part } = frames
  const at = (frame: number) => Math.round(frame * long * rate)
  const out = new Float32Array(at(count))
  const step = Math.ceil(PART / long)
  for (let from = 0; from < count; from += step) {
    const to = Math.min(count, from + step)
    const begin = Math.max(0, from - SPARE)
    const pcm = await unpack(
      part(begin, Math.min(count, to + SPARE)).buffer,
      rate,
    )
    const skip = at(from) - at(begin)
    out.set(pcm.subarray(skip, skip + at(to) - at(from)), at(from))
  }
  return out.subarray(Math.round(lead * rate))
}
