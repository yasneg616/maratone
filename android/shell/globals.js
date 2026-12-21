// The little of Node's Buffer that the desktop modules use.
globalThis.Buffer = {
  from(text) {
    const bytes = Uint8Array.from(atob(text), (c) => c.charCodeAt(0))
    return { toString: () => new TextDecoder().decode(bytes) }
  },
  concat(parts) {
    const whole = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
    let at = 0
    for (const part of parts) {
      whole.set(part, at)
      at += part.length
    }
    return whole
  },
}
