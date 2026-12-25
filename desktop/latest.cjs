// Which version is the newest on GitHub: for the computer (update.cjs) and for Android
// (android/shell/update.js). `get` fetches an address without anybody's cookies.
const REPO = 'yasneg616/maratone'
const HOME = 'https://github.com/' + REPO

const parts = (v) => /^v?(\d+)\.(\d+)\.(\d+)$/.exec(v)?.slice(1).map(Number)
/** Whether version `a` came after `b`. */
function newer(a, b) {
  const [x, y] = [parts(a), parts(b)]
  if (!x || !y) return false
  const at = x.findIndex((n, i) => n !== y[i])
  return at >= 0 && x[at] > y[at]
}
async function ask(get) {
  const res = await get(
    'https://api.github.com/repos/' + REPO + '/releases/latest',
    { Accept: 'application/vnd.github+json' },
  )
  if (res.ok) {
    const { tag_name: tag, body } = await res.json()
    return { tag, notes: typeof body === 'string' ? body : '' }
  }
  // GitHub counts the questions per address, and behind a proxy many people
  // share one; the feed is not counted
  const feed = await get(HOME + '/releases.atom')
  if (!feed.ok) throw Error('offline')
  const tag = (await feed.text()).match(/\/releases\/tag\/(v[\d.]+)"/)?.[1]
  return { tag, notes: '' }
}
/** What that means for somebody who has `version`. */
async function look(get, version) {
  try {
    const { tag, notes } = await ask(get)
    if (!parts(tag)) throw Error('offline')
    if (!newer(tag, version))
      return { phase: 'latest', next: undefined, notes: undefined }
    return {
      phase: 'found',
      next: tag.replace(/^v/, ''),
      notes: notes.slice(0, 6000),
    }
  } catch {
    return { phase: 'failed', error: 'offline' }
  }
}
/** The page of a version, or of the newest one. */
const pageOf = (next) =>
  HOME + '/releases/' + (next ? 'tag/v' + next : 'latest')

module.exports = { HOME, parts, newer, look, pageOf }
