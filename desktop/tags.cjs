// What a music file says about itself: title, artist, album, number, length, cover
// and words. Only the parts that hold these are read, never the whole file.
const fs = require('node:fs/promises')
const path = require('node:path')

/** no tag that somebody made on purpose is larger */
const MOST = 48 * 1024 * 1024
const latin = new TextDecoder('latin1')
const wide = new TextDecoder('utf-16le')

/** Text of an unknown kind. Many Chinese files say "Latin" and mean GBK: there
    the high bytes stand in pairs, in a European word they stand alone. */
function guess(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return wide.decode(bytes)
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return new TextDecoder('utf-16be').decode(bytes)
  if (!bytes.some((b) => b > 127)) return latin.decode(bytes)
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {}
  let run = 0
  let pairs = true
  for (const b of [...bytes, 0]) {
    if (b > 127) run++
    else {
      if (run % 2) pairs = false
      run = 0
    }
  }
  if (pairs)
    try {
      return new TextDecoder('gb18030', { fatal: true }).decode(bytes)
    } catch {}
  return latin.decode(bytes)
}
const clean = (text) =>
  text?.replace(/\0+$/, '').replace(/\0+/g, ' / ').trim() || undefined
const number = (text) => parseInt(text, 10) || undefined

/** The tags at the front of an MP3; `raw` starts with its ten bytes of head. */
function id3(raw) {
  const major = raw[3]
  if (major < 2 || major > 4) return {}
  let body = raw.subarray(10)
  const plain = (b) => {
    // a zero that was put after every FF, for players that know nothing of tags
    const out = Buffer.alloc(b.length)
    let n = 0
    for (let i = 0; i < b.length; i++) {
      out[n++] = b[i]
      if (b[i] === 0xff && b[i + 1] === 0) i++
    }
    return out.subarray(0, n)
  }
  if (raw[5] & 0x80 && major < 4) body = plain(body)
  let at = 0
  if (raw[5] & 0x40 && major > 2)
    at = major === 4 ? safe(body, 0) : body.readUInt32BE(0) + 4
  const head = major === 2 ? 6 : 10
  const out = {}
  const text = (b) => {
    const rest = b.subarray(1)
    if (b[0] === 3) return rest.toString('utf8')
    if (b[0] === 2) return new TextDecoder('utf-16be').decode(rest)
    return guess(rest)
  }
  /** where a text of this kind ends, and the next thing starts */
  const past = (b, from) => {
    if (b[0] === 1 || b[0] === 2) {
      let i = from
      while (i + 1 < b.length && (b[i] || b[i + 1])) i += 2
      return i + 2
    }
    const i = b.indexOf(0, from)
    return i < 0 ? b.length : i + 1
  }
  while (at + head < body.length && body[at]) {
    const id = latin.decode(body.subarray(at, at + (major === 2 ? 3 : 4)))
    const size =
      major === 2
        ? body.readUIntBE(at + 3, 3)
        : major === 3
          ? body.readUInt32BE(at + 4)
          : safe(body, at + 4)
    let data = body.subarray(at + head, at + head + size)
    if (major === 4) {
      const how = body[at + 9]
      if (how & 1) data = data.subarray(4)
      if (how & 2) data = plain(data)
    }
    at += head + size
    if (!data.length) continue
    if (id === 'TIT2' || id === 'TT2') out.title = clean(text(data))
    else if (id === 'TPE1' || id === 'TP1') out.artist = clean(text(data))
    else if (id === 'TPE2' || id === 'TP2') out.band = clean(text(data))
    else if (id === 'TALB' || id === 'TAL') out.album = clean(text(data))
    else if (id === 'TRCK' || id === 'TRK') out.track = number(text(data))
    else if (id === 'TPOS' || id === 'TPA') out.disc = number(text(data))
    else if (id === 'USLT' || id === 'ULT') {
      const from = past(data, 4)
      out.lyrics ||= text(
        Buffer.concat([data.subarray(0, 1), data.subarray(from)]),
      )
    } else if (id === 'APIC' || id === 'PIC') {
      const type = id === 'PIC' ? 4 : data.indexOf(0, 1) + 1
      const from = past(data, type + 1)
      if (!out.picture || data[type] === 3) out.picture = data.subarray(from)
    }
  }
  return out
}
/** four bytes that hold seven bits each */
const safe = (b, i) =>
  ((b[i] & 127) << 21) |
  ((b[i + 1] & 127) << 14) |
  ((b[i + 2] & 127) << 7) |
  (b[i + 3] & 127)

/** The names and values that FLAC, Vorbis and Opus share. */
function comments(b) {
  const out = {}
  let at = 4 + b.readUInt32LE(0)
  let left = b.readUInt32LE(at)
  at += 4
  while (left-- > 0 && at + 4 <= b.length) {
    const size = b.readUInt32LE(at)
    const line = b.toString('utf8', at + 4, at + 4 + size)
    at += 4 + size
    const cut = line.indexOf('=')
    const key = line.slice(0, cut).toUpperCase()
    const value = line.slice(cut + 1)
    if (key === 'TITLE') out.title ||= clean(value)
    else if (key === 'ARTIST')
      // one line for every artist
      out.artist = out.artist ? out.artist + ' / ' + value : clean(value)
    else if (key === 'ALBUMARTIST') out.band ||= clean(value)
    else if (key === 'ALBUM') out.album ||= clean(value)
    else if (key === 'TRACKNUMBER') out.track = number(value)
    else if (key === 'DISCNUMBER') out.disc = number(value)
    else if (['LYRICS', 'UNSYNCEDLYRICS', 'SYNCEDLYRICS'].includes(key))
      out.lyrics ||= value
    else if (key === 'METADATA_BLOCK_PICTURE')
      picture(Buffer.from(value, 'base64'), out)
  }
  return out
}
function picture(b, out) {
  let at = 4
  at += 4 + b.readUInt32BE(at)
  at += 4 + b.readUInt32BE(at) + 16
  const size = b.readUInt32BE(at)
  if (!out.picture || b.readUInt32BE(0) === 3)
    out.picture = b.subarray(at + 4, at + 4 + size)
}

/** How long an MP3 is, from its first frame. */
function frames(b, size) {
  const rates = {
    3: [44100, 48000, 32000],
    2: [22050, 24000, 16000],
    0: [11025, 12000, 8000],
  }
  const kbps = {
    1: [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320],
    2: [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160],
  }
  for (let i = 0; i + 4 < b.length; i++) {
    // layer three only: that is what the three in MP3 is
    if (b[i] !== 0xff || (b[i + 1] & 0xe6) !== 0xe2) continue
    const version = (b[i + 1] >> 3) & 3
    const rate = rates[version]?.[(b[i + 2] >> 2) & 3]
    const speed = kbps[version === 3 ? 1 : 2][b[i + 2] >> 4]
    if (!rate || !speed) continue
    const each = version === 3 ? 1152 : 576
    for (const [name, off] of [
      ['Xing', 8],
      ['Info', 8],
      ['VBRI', 14],
    ]) {
      const at = b.indexOf(name, i, 'latin1')
      if (at > 0 && at < i + 200 && at + off + 4 <= b.length)
        if (name === 'VBRI' || b[at + 7] & 1)
          return (b.readUInt32BE(at + off) * each) / rate
    }
    return ((size - i) * 8) / (speed * 1000)
  }
}

const readers = {
  async mp3(read, size) {
    const head = await read(0, 10)
    let out = {}
    let from = 0
    if (head.toString('latin1', 0, 3) === 'ID3') {
      from = 10 + safe(head, 6)
      out = id3(await read(0, Math.min(from, MOST)))
    }
    const start = await read(from, 65536)
    if (start.toString('latin1', 0, 4) === 'fLaC')
      return readers.flac((at, n) => read(from + at, n), size - from)
    out.duration = frames(start, size - from)
    if (!out.title && size > 128) {
      const old = await read(size - 128, 128)
      if (old.toString('latin1', 0, 3) === 'TAG') {
        const part = (a, b) => clean(guess(cutZero(old.subarray(a, b))))
        out.title = part(3, 33)
        out.artist ||= part(33, 63)
        out.album ||= part(63, 93)
      }
    }
    return out
  },
  async flac(read, size) {
    const mark = await read(0, 10)
    if (mark.toString('latin1', 0, 3) === 'ID3') {
      const from = 10 + safe(mark, 6)
      return readers.flac((at, n) => read(from + at, n), size - from)
    }
    let out = {}
    let duration
    const seen = {}
    for (let at = 4, last = false; !last && at < size;) {
      const head = await read(at, 4)
      if (head.length < 4) break
      last = head[0] > 127
      const type = head[0] & 127
      const length = head.readUIntBE(1, 3)
      at += 4
      if (type === 0) {
        const b = await read(at, 18)
        const rate = b.readUIntBE(10, 3) >> 4
        const count = (b[13] & 15) * 2 ** 32 + b.readUInt32BE(14)
        if (rate && count) duration = count / rate
      } else if (type === 4) out = comments(await read(at, length))
      else if (type === 6) picture(await read(at, length), seen)
      at += length
    }
    return { ...out, picture: seen.picture || out.picture, duration }
  },
  async ogg(read, size) {
    // the first two packets, however many pages they lie on
    let bytes = await read(0, 131072)
    const packets = []
    let open = []
    for (let at = 0; packets.length < 2;) {
      if (at + 27 > bytes.length || at + 27 + bytes[at + 26] > bytes.length) {
        if (bytes.length >= Math.min(size, MOST)) break
        bytes = await read(0, Math.min(size, bytes.length * 4, MOST))
        continue
      }
      if (bytes.toString('latin1', at, at + 4) !== 'OggS') break
      const sizes = bytes.subarray(at + 27, at + 27 + bytes[at + 26])
      let from = at + 27 + sizes.length
      const end = from + sizes.reduce((sum, n) => sum + n, 0)
      if (end > bytes.length && bytes.length < Math.min(size, MOST)) {
        bytes = await read(0, Math.min(size, bytes.length * 4, MOST))
        continue
      }
      for (const n of sizes) {
        open.push(bytes.subarray(from, from + n))
        from += n
        if (n < 255) {
          packets.push(Buffer.concat(open))
          open = []
        }
      }
      at = end
    }
    const [first, second] = packets
    if (!second) return {}
    const opus = first.toString('latin1', 0, 8) === 'OpusHead'
    const vorbis = first.toString('latin1', 1, 7) === 'vorbis'
    if (!opus && !vorbis) return {}
    const out = comments(second.subarray(opus ? 8 : 7))
    const foot = await read(Math.max(0, size - 65536), 65536)
    const page = foot.lastIndexOf('OggS', undefined, 'latin1')
    if (page >= 0 && page + 14 <= foot.length) {
      const count = Number(foot.readBigInt64LE(page + 6))
      const rate = opus ? 48000 : first.readUInt32LE(12)
      if (count > 0 && rate)
        out.duration = (count - (opus ? first.readUInt16LE(10) : 0)) / rate
    }
    return out
  },
  async mp4(read, size) {
    const out = {}
    /** The boxes in `b`, or in the file where there is no `b`. */
    function* boxes(b, at, end) {
      while (at + 8 <= end) {
        const n = b.readUInt32BE(at) || end - at
        if (n < 8) return
        yield [
          b.toString('latin1', at + 4, at + 8),
          at + 8,
          Math.min(end, at + n),
        ]
        at += n
      }
    }
    let moov
    for (let at = 0; at + 8 <= size && !moov;) {
      const head = await read(at, 16)
      if (head.length < 16) break
      let n = head.readUInt32BE(0)
      if (n === 1) n = Number(head.readBigUInt64BE(8))
      if (n < 8) break
      if (head.toString('latin1', 4, 8) === 'moov')
        moov = await read(at + 8, Math.min(n - 8, MOST))
      at += n
    }
    if (!moov) return out
    const names = {
      '\xa9nam': 'title',
      '\xa9ART': 'artist',
      '\xa9alb': 'album',
      aART: 'band',
      '\xa9lyr': 'lyrics',
    }
    const walk = (from, to) => {
      for (const [name, a, z] of boxes(moov, from, to)) {
        if (name === 'mvhd') {
          const long = moov[a] === 1
          const rate = moov.readUInt32BE(a + (long ? 20 : 12))
          const count = long
            ? Number(moov.readBigUInt64BE(a + 24))
            : moov.readUInt32BE(a + 16)
          if (rate) out.duration = count / rate
        } else if (name === 'udta' || name === 'ilst') walk(a, z)
        else if (name === 'meta') walk(a + 4, z)
        else if (names[name] || ['trkn', 'disk', 'covr'].includes(name)) {
          const data = [...boxes(moov, a, z)].find(([n]) => n === 'data')
          if (!data) continue
          const value = moov.subarray(data[1] + 8, data[2])
          if (names[name]) out[names[name]] ||= clean(value.toString('utf8'))
          else if (name === 'covr') out.picture ||= value
          else if (value.length >= 4)
            out[name === 'trkn' ? 'track' : 'disc'] =
              value.readUInt16BE(2) || undefined
        }
      }
    }
    walk(0, moov.length)
    return out
  },
  async wav(read, size) {
    let out = {}
    let speed
    for (let at = 12; at + 8 <= size;) {
      const head = await read(at, 8)
      if (head.length < 8) break
      const name = head.toString('latin1', 0, 4)
      const n = head.readUInt32LE(4)
      if (name === 'fmt ') speed = (await read(at + 8, 16)).readUInt32LE(8)
      else if (name === 'data' && speed)
        out.duration = Math.min(n, size - at - 8) / speed
      else if (/^id3 $/i.test(name))
        out = { ...out, ...id3(await read(at + 8, Math.min(n, MOST))) }
      else if (name === 'LIST') {
        const b = await read(at + 8, Math.min(n, 65536))
        if (b.toString('latin1', 0, 4) === 'INFO')
          for (let i = 4; i + 8 <= b.length;) {
            const key = b.toString('latin1', i, i + 4)
            const m = b.readUInt32LE(i + 4)
            const value = clean(guess(cutZero(b.subarray(i + 8, i + 8 + m))))
            if (key === 'INAM') out.title ||= value
            else if (key === 'IART') out.artist ||= value
            else if (key === 'IPRD') out.album ||= value
            i += 8 + m + (m % 2)
          }
      }
      at += 8 + n + (n % 2)
    }
    return out
  },
}
const cutZero = (b) => {
  const at = b.indexOf(0)
  return at < 0 ? b : b.subarray(0, at)
}

/** ending of the name → who reads it; the last ones only play */
const kinds = {
  '.mp3': 'mp3',
  '.flac': 'flac',
  '.wav': 'wav',
  '.ogg': 'ogg',
  '.oga': 'ogg',
  '.opus': 'ogg',
  '.m4a': 'mp4',
  '.aac': 'mp3',
  '.weba': '',
}

/** A file whose tags are broken still has a name, and may still play. */
async function tags(file) {
  const kind = kinds[path.extname(file).toLowerCase()]
  let handle
  let out = {}
  try {
    handle = await fs.open(file)
    const { size } = await handle.stat()
    const read = async (at, length) => {
      const n = Math.max(0, Math.min(length, size - at))
      const b = Buffer.alloc(n)
      const { bytesRead } = n
        ? await handle.read(b, 0, n, at)
        : { bytesRead: 0 }
      return b.subarray(0, bytesRead)
    }
    if (kind) out = await readers[kind](read, size)
  } catch {
    // as far as it could be read
  } finally {
    await handle?.close()
  }
  // some files only say whose album it is
  out.artist ||= out.band
  delete out.band
  if (!out.title) {
    // "01. Artist - Title", as the platforms' own programs name a download
    const name = path
      .basename(file, path.extname(file))
      .replace(/^(\d{1,3}(\.|\s+-)\s*|0\d\s+)(?=\S)/, '')
    const [who, ...what] = name.split(' - ')
    out.title = what.join(' - ').trim() || name
    if (what.length) out.artist ||= who.trim()
  }
  if (!Number.isFinite(out.duration) || out.duration <= 0) delete out.duration
  return out
}
module.exports = { tags, guess, kinds }
