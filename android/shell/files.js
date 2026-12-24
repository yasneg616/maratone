// The part of node:fs/promises that desktop/library.cjs and tags.cjs use. Files.java
// stands behind it: /storage/… are the folders that somebody has chosen, /home/… is
// what the player itself keeps. Reading goes over addresses, which hold nothing up.
const under = (kind, path) =>
  '/' + kind + path.split('/').map(encodeURIComponent).join('/')
/** For the page: where a song or a picture can be played or shown from. */
export const pathToFileURL = (path) => ({
  href: location.origin + under('file', path),
})
async function get(kind, path) {
  const res = await fetch(under(kind, path), { cache: 'no-store' })
  if (!res.ok) throw Error('No such file')
  return res
}
const bytes = async (res) => Buffer.from(await res.arrayBuffer())

/** what the folders have said of their files: to ask for each would take long */
const seen = new Map()

export async function readdir(folder, { withFileTypes } = {}) {
  const rows = await (await get('list', folder)).json()
  if (!withFileTypes) return rows.map(([name]) => name)
  return rows.map(([name, inner, size, mtimeMs]) => {
    if (!inner) seen.set(folder + '/' + name, { size, mtimeMs })
    return { name, isDirectory: () => inner, isFile: () => !inner }
  })
}
export async function stat(path) {
  if (seen.has(path)) return seen.get(path)
  const at = path.lastIndexOf('/')
  await readdir(path.slice(0, at), { withFileTypes: true })
  if (!seen.has(path)) throw Error('No such file')
  return seen.get(path)
}
export async function open(path) {
  return {
    stat: () => stat(path),
    async read(into, offset, length, from) {
      const part = await bytes(await get(`part/${from}-${length}`, path))
      into.set(part.subarray(0, length), offset)
      return { bytesRead: Math.min(length, part.length) }
    },
    async close() {},
  }
}
export async function readFile(path, coding) {
  const all = await bytes(await get('file', path))
  return coding ? all.toString(coding) : all
}

const coded = (data) =>
  new Promise((done, failed) => {
    const reader = new FileReader()
    reader.onload = () => done(reader.result.split(',')[1] ?? '')
    reader.onerror = () => failed(reader.error)
    reader.readAsDataURL(new Blob([data]))
  })
export async function writeFile(path, data) {
  const text = typeof data === 'string'
  await Native.write(path, text ? data : await coded(data), !text)
}
export async function access(path) {
  if (!(await Native.has(path))) throw Error('No such file')
}
export const rename = async (from, to) => Native.rename(from, to)
export const rm = async (path) => Native.remove(path)
/** a folder of ours comes with the first file in it */
export async function mkdir() {}
