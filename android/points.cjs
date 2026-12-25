// What can really be seen on a screen, out of a picture of it.
const { inflateSync } = require('node:zlib')

/** The points of a picture of the screen, as the phone hands it over (PNG, 8 bits). */
function points(png) {
  const wide = png.readUInt32BE(16)
  const high = png.readUInt32BE(20)
  const size = png[25] === 6 ? 4 : 3
  const parts = []
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at))
    if (png.toString('latin1', at + 4, at + 8) === 'IDAT')
      parts.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)))
  const raw = inflateSync(Buffer.concat(parts))
  const row = wide * size
  const out = Buffer.alloc(row * high)
  for (let y = 0; y < high; y++) {
    const way = raw[y * (row + 1)]
    for (let i = 0; i < row; i++) {
      const left = i < size ? 0 : out[y * row + i - size]
      const up = y ? out[(y - 1) * row + i] : 0
      const both = y && i >= size ? out[(y - 1) * row + i - size] : 0
      const p = left + up - both
      const [a, b, c] = [left, up, both].map((n) => Math.abs(p - n))
      const near = a <= b && a <= c ? left : b <= c ? up : both
      out[y * row + i] =
        raw[y * (row + 1) + 1 + i] + [0, left, up, (left + up) >> 1, near][way]
    }
  }
  return {
    wide,
    high,
    at: (x, y) => [...out.subarray(y * row + x * size, y * row + x * size + 3)],
  }
}

/** On how many of 4000 points there is light, between the head of the immersive wall and
    the song's name, where there is nothing but the wall. */
function lit(png) {
  const { wide, high, at } = points(png)
  let count = 0
  for (let i = 0; i < 4000; i++) {
    const x = Math.floor(((i % 50) / 50) * wide)
    const y = Math.floor((0.12 + (Math.floor(i / 50) / 80) * 0.45) * high)
    if (Math.max(...at(x, y)) > 40) count++
  }
  return count
}

module.exports = { lit }
