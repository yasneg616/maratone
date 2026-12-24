// Music files for the tests, made as they are needed: tags of every kind around a
// piece of sound that comes with the player.
const fs = require('node:fs')
const path = require('node:path')

const sound = fs.readFileSync(path.join(__dirname, 'public/1.wav'))
const cover = fs.readFileSync(path.join(__dirname, 'public/1.jpg'))
const u32 = (n, little) => {
  const b = Buffer.alloc(4)
  little ? b.writeUInt32LE(n) : b.writeUInt32BE(n)
  return b
}
const cat = (...parts) =>
  Buffer.concat(parts.map((p) => (typeof p === 'string' ? Buffer.from(p) : p)))

/** An ID3 tag, version 2.3: the text in UTF-16, as Windows writes it. */
function id3(rows, picture) {
  const frame = (id, data) => cat(id, u32(data.length), Buffer.alloc(2), data)
  const body = cat(
    ...Object.entries(rows).map(([id, text]) =>
      frame(
        id,
        cat(Buffer.from([1, 0xff, 0xfe]), Buffer.from(text, 'utf16le')),
      ),
    ),
    ...(picture
      ? [frame('APIC', cat('\0image/jpeg\0', Buffer.from([3, 0]), picture))]
      : []),
    Buffer.alloc(20),
  )
  const n = body.length
  return cat(
    'ID3',
    Buffer.from([
      3,
      0,
      0,
      (n >> 21) & 127,
      (n >> 14) & 127,
      (n >> 7) & 127,
      n & 127,
    ]),
    body,
  )
}
/** A WAV file with one more chunk at its end. */
const wav = (tag) => {
  const out = cat(sound, 'id3 ', u32(tag.length, true), tag)
  out.writeUInt32LE(out.length - 8, 4)
  return out
}
const comments = (...rows) =>
  cat(
    u32(4, true),
    'test',
    u32(rows.length, true),
    ...rows.flatMap((r) => [u32(Buffer.byteLength(r), true), r]),
  )
const atom = (name, ...parts) => {
  const body = cat(...parts)
  return cat(u32(body.length + 8), Buffer.from(name, 'latin1'), body)
}

/** A folder like somebody's: tags in two songs, a name that says it in the third, a
    cover beside it, words in an .lrc, and things that are none of ours. */
function songs(music) {
  fs.mkdirSync(path.join(music, 'CD 2'), { recursive: true })
  const put = (name, data) => fs.writeFileSync(path.join(music, name), data)
  put(
    'z.wav',
    wav(id3({ TIT2: '夜航', TPE1: '甲', TALB: '合集', TRCK: '1' }, cover)),
  )
  put(
    'a.wav',
    wav(id3({ TIT2: '晨光', TPE1: '乙', TALB: '合集', TRCK: '2' }, cover)),
  )
  put('CD 2/03 丙 - 深海 #1.wav', sound)
  put('CD 2/cover.jpg', cover)
  put('lossless.ape', 'x')
  put('notes.txt', 'x')
  // 夜航的歌词 and what it means, in GBK
  put(
    'z.lrc',
    cat(
      '[00:00.50]',
      Buffer.from([0xb5, 0xda, 0xd2, 0xbb, 0xbe, 0xe4]),
      '\r\n[00:00.50]the first line\r\n[00:09.00]',
      Buffer.from([0xb5, 0xda, 0xb6, 0xfe, 0xbe, 0xe4]),
    ),
  )
}

module.exports = { sound, cover, u32, cat, id3, comments, atom, wav, songs }
