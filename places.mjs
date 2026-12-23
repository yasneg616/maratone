import path from 'node:path'
import { fileURLToPath } from 'node:url'

/* The built page is one file whose lines are thousands of letters long. This puts a
   small table beside it that tells for every piece of it which file and line it was
   written in (src/faults.ts reads it, and only once something has gone wrong). */

const home = path.dirname(fileURLToPath(import.meta.url))
const DIGITS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'

function* pieces(line) {
  // column here; file, line and column there: each counted on from the last one
  let shift = 0
  let value = 0
  let numbers = []
  for (const letter of line + ',') {
    if (letter === ',') {
      if (numbers.length) yield numbers
      numbers = []
      continue
    }
    const digit = DIGITS.indexOf(letter)
    value += (digit & 31) << shift
    shift += 5
    if (digit & 32) continue
    numbers.push(value & 1 ? -(value >> 1) : value >> 1)
    shift = value = 0
  }
}
export function table(map, from) {
  const files = []
  const known = new Map()
  const index = map.sources.map((source) => {
    const file = path.relative(home, path.resolve(from, source))
    if (/^\.\.|node_modules/.test(file) || !/\.[cm]?[jt]sx?$/.test(file))
      return -1
    if (!known.has(file)) {
      known.set(file, files.length)
      files.push(file.replaceAll('\\', '/'))
    }
    return known.get(file)
  })
  let source = 0
  let row = 0
  const lines = map.mappings.split(';').map((line) => {
    const out = []
    let column = 0
    let before = 0
    let last = ''
    for (const [over, file, down] of pieces(line)) {
      column += over
      source += file ?? 0
      row += down ?? 0
      const at = file === undefined ? -1 : index[source]
      const place = at < 0 ? '-1' : at + ':' + row
      if (place === last) continue
      out.push(column - before, at, at < 0 ? 0 : row + 1)
      before = column
      last = place
    }
    return out
  })
  return { files, lines }
}

export default function places() {
  let out
  return {
    name: 'places',
    config: () => ({ build: { sourcemap: 'hidden' } }),
    configResolved(config) {
      out = path.resolve(config.root, config.build.outDir)
    },
    generateBundle(_, bundle) {
      for (const [name, file] of Object.entries(bundle)) {
        if (name.endsWith('.map')) delete bundle[name]
        if (file.type !== 'chunk' || !file.isEntry || !file.map) continue
        const from = path.dirname(path.join(out, name))
        this.emitFile({
          type: 'asset',
          fileName: path.posix.join(path.posix.dirname(name), 'places.js'),
          source: 'export default ' + JSON.stringify(table(file.map, from)),
        })
      }
    },
  }
}
