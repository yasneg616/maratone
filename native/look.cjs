// Looks whether Spotify's website still has the marks that places.json goes by. It
// reads the public page and its programs, without an account and without running
// anything, so it cannot tell how things look after signing in. Run once a day by
// .github/workflows/websites.yml: a failed run is what tells the owner.
const fs = require('node:fs')
const path = require('node:path')

const PAGE = 'https://open.spotify.com/'
const HOME = 'https://open.spotifycdn.com/cdn/build/web-player/'
const AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/148.0.0.0 Safari/537.36'

/** What has to be there somewhere in the programs, by the name in places.json: of
    each place one is enough, as the others are older or newer than today's. */
function marks(places) {
  const out = {}
  for (const [name, all] of Object.entries(places)) {
    const words = all.map((s) =>
      [
        ...s.matchAll(
          /\[(?:data-testid|data-encore-id)=([\w-]+)\]|#([\w-]+)|\[id\^="(listrow-title-)/g,
        ),
      ].map((m) => m[1] || m[2] || m[3]),
    )
    // a link or a heading is nothing that could be looked for: where the player goes
    // by one first, the rest is only there for older pages
    const known = words.filter((w) => w.length)
    if (words[0].length) out[name] = known
  }
  return out
}
/** The names of all programs that the page can load. */
function programs(page, main) {
  const maps = [...main.matchAll(/\{(?:\d+:"[^"]*",?){20,}\}/g)].map((m) =>
    Object.fromEntries(
      [...m[0].matchAll(/(\d+):"([^"]*)"/g)].map(([, k, v]) => [k, v]),
    ),
  )
  const at = maps.findIndex((m) =>
    Object.values(m).every((v) => /^[0-9a-f]{8}$/.test(v)),
  )
  const parts =
    at < 1
      ? []
      : Object.entries(maps[at]).map(
          ([k, hash]) => (maps[at - 1][k] || k) + '.' + hash + '.js',
        )
  const first = [...page.matchAll(/web-player\/([\w~-]+\.\w+\.js)/g)].map(
    (m) => m[1],
  )
  return [...new Set([...first, ...parts])]
}
/** The names of the places of which nothing is left. */
const gone = (places, texts) =>
  Object.entries(marks(places))
    .filter(
      ([, all]) =>
        !all.some((words) =>
          words.every((w) => texts.some((t) => t.includes(w))),
        ),
    )
    .map(([name, all]) => name + ': ' + all.flat().join(', '))

async function get(url) {
  for (let i = 0; ; i++) {
    try {
      const res = await fetch(url, {
        headers: { 'user-agent': AGENT },
        signal: AbortSignal.timeout(30000),
      })
      if (res.ok) return await res.text()
      if (res.status === 404 || i > 1) return ''
    } catch {
      if (i > 1) return ''
    }
    await new Promise((done) => setTimeout(done, 3000 * (i + 1)))
  }
}
async function look() {
  const { spotify } = JSON.parse(
    fs.readFileSync(path.join(__dirname, 'places.json'), 'utf8'),
  )
  const page = await get(PAGE)
  const name = page.match(/web-player\/(web-player\.\w+\.js)/)?.[1]
  const main = name && (await get(HOME + name))
  // a bad line, or a page for somebody else: that says nothing about the marks
  if (!main)
    return console.log('The website did not answer. Nothing was looked at.')
  const files = programs(page, main)
  if (files.length < 40)
    throw Error(
      'The programs are named in another way now: look.cjs has to be repaired',
    )
  const texts = [main]
  const rest = files.filter((f) => f !== name)
  let missed = 0
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      for (let f; (f = rest.shift());) {
        const text = await get(HOME + f)
        if (text) texts.push(text)
        else missed++
      }
    }),
  )
  console.log(`${name}: ${texts.length} programs read, ${missed} not`)
  const lost = gone(spotify, texts)
  if (lost.length && missed > 5)
    return console.log(
      'Too many did not come to say anything about: ' + lost.join(' | '),
    )
  if (lost.length) {
    // shown on the page of the run
    for (const line of lost) console.log('::error::Spotify has no more ' + line)
    throw Error(
      'Repair native/places.json. Once it is on main, everybody has it within a day.',
    )
  }
  console.log(
    'All places are still there:',
    Object.keys(marks(spotify)).join(', '),
  )
}
module.exports = { marks, programs, gone }
if (require.main === module)
  look().catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
