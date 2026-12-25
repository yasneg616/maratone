// The sound of a file is unpacked in parts (src/decode.ts): each has to come back at its
// own place. The files are made up, and so is what unpacks them: every frame carries its
// number, and "sounds" like it.
const assert = require('node:assert/strict')
const fs = require('node:fs')
const ts = require('typescript')

const code = ts.transpileModule(fs.readFileSync('src/decode.ts', 'utf8'), {
  compilerOptions: { module: 'CommonJS', target: 'ES2022' },
}).outputText
const own = { exports: {} }
new Function('module', 'exports', code)(own, own.exports)
const { decode } = own.exports

const RATE = 8000

const text = (word) => Buffer.from(word, 'latin1')
const u32 = (...all) => {
  const out = Buffer.alloc(all.length * 4)
  all.forEach((n, i) => out.writeInt32BE(n | 0, i * 4))
  return out
}
const box = (name, ...inside) => {
  const body = Buffer.concat(inside)
  return Buffer.concat([u32(body.length + 8), text(name), body])
}

/** 128 kbit/s at 44.1 kHz: a tag with a picture, the list of places, the frames. */
function mp3(count, { packed = true, cut = 0 } = {}) {
  const frame = (fill) => {
    const out = Buffer.alloc(417)
    out.set([0xff, 0xfb, 0x90, 0x00])
    fill(out)
    return out
  }
  const picture = Buffer.alloc(500, 0xff)
  const tag = [text('ID3'), Buffer.from([3, 0, 0, 0, 0, 3, 116]), picture]
  const list = frame((out) => {
    out.write('Info', 36, 'latin1')
    out.writeUInt32BE(15, 40)
    if (packed) out.write('LAME3.100', 156, 'latin1')
    // 576 in front and 1000 behind
    out.writeUIntBE((576 << 12) | 1000, 156 + 21, 3)
  })
  const frames = Array.from({ length: count }, (_, n) =>
    frame((out) => out.writeUInt32BE(n, 100)),
  )
  const file = Buffer.concat([...tag, list, ...frames])
  return file.subarray(0, file.length - cut)
}

/** A video track that is not wanted, and AAC in pieces between its pictures. */
function mp4(count, { late = 2112, cut = 0, wide = false } = {}) {
  const sizes = Array.from({ length: count }, (_, n) => 40 + (n % 7) * 9)
  // the first 10 pieces hold 3 frames each, the others 5
  const pieces = []
  for (let n = 0; n < count;) {
    const each = pieces.length < 10 ? 3 : 5
    pieces.push(sizes.slice(n, n + each).map((size, i) => [n + i, size]))
    n += each
  }
  const make = (places) => {
    const at = wide
      ? box('co64', u32(0, places.length, ...places.flatMap((p) => [0, p])))
      : box('stco', u32(0, places.length, ...places))
    const setup = [0x12, 0x10] // plain AAC, 44.1 kHz, two channels
    const esds = Buffer.from([
      ...[0, 0, 0, 0, 3, 0x80, 0x80, 0x80, 34, 0, 1, 0, 4, 17, 0x40, 0x15],
      ...[0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 2, ...setup, 6, 1, 2],
    ])
    const sound = box(
      'trak',
      box('edts', box('elst', u32(0, 1, 9999, late, 0x10000))),
      box(
        'mdia',
        box('mdhd', u32(0, 0, 0, 44100, count * 1024, 0)),
        box('hdlr', u32(0, 0), text('soun'), u32(0, 0, 0)),
        box(
          'minf',
          box(
            'stbl',
            box(
              'stsd',
              u32(0, 1),
              box('mp4a', Buffer.alloc(28), box('esds', esds)),
            ),
            box('stsz', u32(0, 0, count, ...sizes)),
            box('stsc', u32(0, 2, 1, 3, 1, 11, 5, 1)),
            at,
          ),
        ),
      ),
    )
    const pictures = box(
      'trak',
      box('mdia', box('hdlr', u32(0, 0), text('vide'), u32(0, 0, 0))),
    )
    return Buffer.concat([
      box('ftyp', text('isomiso2')),
      box('moov', box('mvhd', Buffer.alloc(100)), pictures, sound),
    ])
  }
  const head = make(pieces.map(() => 0)).length + 8
  const places = []
  const data = []
  let at = head
  for (const piece of pieces) {
    data.push(Buffer.alloc(300, 0xee))
    at += 300
    places.push(at)
    for (const [n, size] of piece) {
      const frame = Buffer.alloc(size)
      frame.writeUInt32BE(n)
      data.push(frame)
      at += size
    }
  }
  const file = Buffer.concat([make(places), box('mdat', ...data)])
  return file.subarray(0, file.length - cut)
}

const asked = []
/** Unpacks both kinds, the first two frames of each part badly, as they lean on what
    is not there. */
class Context {
  constructor(channels, length, rate) {
    assert.deepEqual([channels, rate], [1, RATE])
  }
  async decodeAudioData(data) {
    const file = Buffer.from(data)
    asked.push(file.length)
    if (file.toString('latin1', 0, 4) === 'RIFF')
      return { getChannelData: () => new Float32Array(1234) }
    const numbers = []
    let long = 1152 / 44100
    for (let at = 0; at < file.length;) {
      assert.equal(file[at], 0xff, 'a frame begins here')
      if (file[at + 1] === 0xf1) {
        long = 1024 / 44100
        assert.deepEqual([file[at + 2], file[at + 3] & 0xfc], [0x50, 0x80])
        numbers.push(file.readUInt32BE(at + 7))
        at += (file.readUIntBE(at + 3, 3) >> 5) & 0x1fff
      } else {
        numbers.push(file.readUInt32BE(at + 100))
        at += 417
      }
    }
    const out = new Float32Array(Math.round(numbers.length * long * RATE))
    for (let i = 0; i < out.length; i++) {
      const n = Math.min(numbers.length - 1, Math.floor(i / RATE / long))
      out[i] = n < 2 && numbers[0] ? -1 : numbers[n]
    }
    return { getChannelData: () => out }
  }
}

async function test() {
  globalThis.OfflineAudioContext = Context
  /** `lead`: samples in front that are not heard. */
  async function check(what, file, long, count, lead) {
    asked.length = 0
    const out = await decode(new Uint8Array(file), RATE)
    const seconds = count * long - lead / 44100
    assert.ok(
      Math.abs(out.length - seconds * RATE) < 2,
      `${what}: ${out.length / RATE} s and not ${seconds}`,
    )
    for (let i = 0; i < out.length; i += 7) {
      const at = i / RATE + lead / 44100
      // one sample more or less where two frames meet
      const near = [at - 2 / RATE, at + 2 / RATE].map((t) =>
        Math.min(count - 1, Math.max(0, Math.floor(t / long))),
      )
      assert.ok(
        near.includes(out[i]),
        `${what}: ${out[i]} at ${at}, not ${near}`,
      )
    }
    // and never much at a time
    const most = Math.max(...asked)
    assert.ok(asked.length > 3 && most < 22 * 16000, `${what}: ${asked}`)
  }
  await check('mp3', mp3(4000), 1152 / 44100, 4000, 576 + 529)
  await check(
    'mp3 of others',
    mp3(4000, { packed: false }),
    1152 / 44100,
    4000,
    0,
  )
  await check(
    'part of an mp3',
    mp3(4000, { cut: 100 }),
    1152 / 44100,
    3999,
    1105,
  )
  await check('mp4', mp4(4000), 1024 / 44100, 4000, 2112)
  await check(
    'large mp4',
    mp4(4001, { wide: true, late: 0 }),
    1024 / 44100,
    4001,
    0,
  )
  const half = mp4(4000)
  const less = mp4(4000, { cut: half.length >> 1 })
  const got = (await decode(new Uint8Array(less), RATE)).length / RATE
  assert.ok(got > 40 && got < 60, 'half of an mp4: ' + got)

  // anything else as before, and in one go
  asked.length = 0
  const wave = Buffer.concat([text('RIFF'), Buffer.alloc(3000)])
  assert.equal((await decode(new Uint8Array(wave), RATE)).length, 1234)
  assert.deepEqual(asked, [wave.length])
  console.log('PASS: sound in parts')
}
test().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
