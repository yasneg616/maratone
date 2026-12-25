// The sound of a song and of its music video, so that the window can find where
// the song starts in the video (src/align.ts). The first part of both files is
// usually enough for that; the rest is read only when it is asked for. Both come
// from links that the platform has just given out.
const LIMIT = 48 * 1024 * 1024
const PART = 0.36

function open(get, [url, spare], signal) {
  let chunks = []
  let size = 0
  const ask = async (url) => {
    const res = await get(url, { credentials: 'omit', signal })
    const total = Number(res.headers.get('content-length')) || 0
    if (!res.ok || total > LIMIT) throw Error('Sound unavailable')
    return { total, reader: res.body.getReader() }
  }
  const answer = ask(url).catch((error) => {
    if (!spare || signal.aborted) throw error
    return ask(spare)
  })
  return async (whole) => {
    const { total, reader } = await answer
    while (whole || !total || size < total * PART) {
      const { done, value } = await reader.read()
      if (done) break
      chunks.push(value)
      size += value.length
      if (size > LIMIT) throw Error('Sound too long')
    }
    // in one piece, and not kept twice: a phone has little room for these
    const all = new Uint8Array(size)
    let at = 0
    for (const chunk of chunks) {
      all.set(chunk, at)
      at += chunk.length
    }
    if (whole) chunks = []
    return all
  }
}

module.exports = sounds
module.exports.open = open
function sounds(get, life) {
  let job
  /** `links` finds the two addresses, each with a spare if there is one; null
      when there is nothing to compare. */
  return async function sound(key, rest, links) {
    if (!rest || job?.key !== key) {
      job?.stop.abort()
      const stop = new AbortController()
      const mine = (job = { key, stop })
      const urls = await links()
      if (!urls) return null
      const signal = AbortSignal.any([life(), stop.signal])
      mine.files = urls.map((url) => open(get, url, signal))
    }
    const mine = job
    clearTimeout(mine.timer)
    try {
      const [song, film] = await Promise.all(
        mine.files.map((read) => read(rest)),
      )
      return { song, film }
    } finally {
      // nobody came back for the rest
      mine.timer = setTimeout(() => mine.stop.abort(), rest ? 0 : 20000)
    }
  }
}
