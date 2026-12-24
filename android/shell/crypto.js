/** For the guests' numbers; they have to differ, not to be a secret. */
export const randomInt = (from, to) =>
  from + Math.floor(Math.random() * (to - from))

const turns = [7, 12, 17, 22, 5, 9, 14, 20, 4, 11, 16, 23, 6, 10, 15, 21]
const steps = Array.from({ length: 64 }, (_, i) =>
  Math.floor(Math.abs(Math.sin(i + 1)) * 2 ** 32),
)
/** MD5, which a page has no function for: KuGou's addresses carry one. */
function md5(text) {
  const bytes = new TextEncoder().encode(text)
  const words = new Uint32Array((((bytes.length + 8) >> 6) + 1) * 16)
  bytes.forEach((byte, i) => (words[i >> 2] |= byte << ((i % 4) * 8)))
  words[bytes.length >> 2] |= 0x80 << ((bytes.length % 4) * 8)
  words[words.length - 2] = bytes.length * 8
  const sum = new Uint32Array([0x67452301, 0xefcdab89, 0x98badcfe, 0x10325476])
  for (let at = 0; at < words.length; at += 16) {
    let [a, b, c, d] = sum
    for (let i = 0; i < 64; i++) {
      const round = i >> 4
      const [mix, word] = [
        [(b & c) | (~b & d), i],
        [(d & b) | (~d & c), 5 * i + 1],
        [b ^ c ^ d, 3 * i + 5],
        [c ^ (b | ~d), 7 * i],
      ][round]
      const x = (a + mix + steps[i] + words[at + (word % 16)]) | 0
      const turn = turns[round * 4 + (i % 4)]
      ;[a, d, c, b] = [d, c, b, (b + ((x << turn) | (x >>> (32 - turn)))) | 0]
    }
    ;[a, b, c, d].forEach((part, i) => (sum[i] += part))
  }
  return hex(sum.buffer)
}
/** Whatever it is asked for by name, text gets an MD5: it is only told apart by it.
    Pictures are large, and for them the page has something fast that says it later. */
export function createHash() {
  let whole = ''
  const hash = {
    update(data) {
      whole = typeof data === 'string' ? whole + data : data
      return hash
    },
    digest: () => (typeof whole === 'string' ? md5(whole) : sha1(whole)),
  }
  return hash
}
const hex = (sum) =>
  [...new Uint8Array(sum)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
const sha1 = async (bytes) => hex(await crypto.subtle.digest('SHA-1', bytes))
