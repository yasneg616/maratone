// The part of Node's Buffer that the desktop's code uses.
globalThis.Buffer = class Buffer extends Uint8Array {
  static alloc = (size) => new Buffer(size)
  static from(data, coding) {
    if (typeof data !== 'string') return new Buffer(data)
    if (coding !== 'base64') return new Buffer(new TextEncoder().encode(data))
    return Uint8Array.from.call(Buffer, atob(data), (c) => c.charCodeAt(0))
  }
  static concat(parts) {
    const whole = new Buffer(parts.reduce((n, p) => n + p.length, 0))
    let at = 0
    for (const part of parts) {
      whole.set(part, at)
      at += part.length
    }
    return whole
  }
  get #view() {
    return new DataView(this.buffer, this.byteOffset, this.byteLength)
  }
  toString(coding = 'utf8', from = 0, to = this.length) {
    const part = this.subarray(from, to)
    if (coding !== 'latin1')
      return new TextDecoder(coding, { ignoreBOM: true }).decode(part)
    let text = ''
    for (const byte of part) text += String.fromCharCode(byte)
    return text
  }
  indexOf(what, from) {
    if (typeof what === 'number') return super.indexOf(what, from)
    for (let at = from || 0; at <= this.length - what.length; at++)
      if (this.#says(what, at)) return at
    return -1
  }
  lastIndexOf(what) {
    for (let at = this.length - what.length; at >= 0; at--)
      if (this.#says(what, at)) return at
    return -1
  }
  #says(text, at) {
    for (let i = 0; i < text.length; i++)
      if (this[at + i] !== text.charCodeAt(i)) return false
    return true
  }
  readUIntBE(at, size) {
    if (at + size > this.length) throw RangeError('Out of the file')
    let sum = 0
    for (let i = 0; i < size; i++) sum = sum * 256 + this[at + i]
    return sum
  }
  readUInt16BE(at) {
    return this.#view.getUint16(at)
  }
  readUInt16LE(at) {
    return this.#view.getUint16(at, true)
  }
  readUInt32BE(at) {
    return this.#view.getUint32(at)
  }
  readUInt32LE(at) {
    return this.#view.getUint32(at, true)
  }
  readBigUInt64BE(at) {
    return this.#view.getBigUint64(at)
  }
  readBigInt64LE(at) {
    return this.#view.getBigInt64(at, true)
  }
}

// Web views before version 116 cannot listen to several signals at once.
AbortSignal.any ||= (signals) => {
  const any = new AbortController()
  for (const signal of signals) {
    const end = () => any.abort(signal.reason)
    if (signal.aborted) end()
    else signal.addEventListener('abort', end, { signal: any.signal })
  }
  return any.signal
}
