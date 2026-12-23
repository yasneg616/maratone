// The playlist that a link leads to, as the apps and websites of a platform hand
// it out: alone or in the middle of a text, whole or shortened.
const { net } = require('electron')

/** Where an address leads on to, if it does. What lies there is not opened. */
const next = (url, session, signal) =>
  new Promise((found, failed) => {
    const asked = net.request({
      url,
      session,
      redirect: 'manual',
      credentials: 'omit',
    })
    const end = (to) => {
      found(to)
      asked.abort()
    }
    asked.on('redirect', (_, __, to) => end(to))
    asked.on('response', () => end())
    asked.on('error', failed)
    signal.addEventListener('abort', () => {
      failed(signal.reason)
      asked.abort()
    })
    asked.end()
  })

/**
 * `site` is the platform's own part of an address, up to the first slash, and
 * `id` finds the number of a playlist in one. The answer is nothing for a text
 * without a link to that platform, and { id } for one with it: `id` is missing
 * if no playlist lies there.
 */
function links(session, gate, site, id) {
  const link = RegExp(
    String.raw`(?<![\w.-])(?:[\w-]+\.)*(?:${site})\/[\w./?=&%#:~+!$,;*-]*`,
    'i',
  )
  const read = (text) => {
    const [url] = link.exec(text) || []
    return url && { url: 'https://' + url, id: Number(id.exec(url)?.[1]) }
  }
  return async (text) => {
    let at = read(text)
    // a short one leads to the page itself, sometimes by way of another
    for (let hops = 0; at && !at.id && hops < 3; hops++) {
      const to = await next(at.url, session, gate.signal())
      const there = to && read(to)
      if (!there) break
      at = there
    }
    return at && { id: at.id || undefined }
  }
}
links.NONE = '这个链接里没有找到歌单，它可能已删除或没有公开。'
module.exports = links
