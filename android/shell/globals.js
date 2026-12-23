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
