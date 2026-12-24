// The part of node:path that desktop/library.cjs and tags.cjs use. All paths are whole
// ones and come from files.js, so there is nothing to put in order in them.
export const join = (...parts) => parts.join('/')
export const dirname = (path) => path.slice(0, path.lastIndexOf('/'))
export const extname = (path) => /[^/](\.[^./]*)$/.exec(path)?.[1] ?? ''
export const basename = (path, ending = '') => {
  const name = path.slice(path.lastIndexOf('/') + 1)
  return ending && name.endsWith(ending) ? name.slice(0, -ending.length) : name
}
export const parse = (path) => ({
  dir: dirname(path),
  name: basename(path, extname(path)),
})
/** Only as far as it says whether something lies in the folder. */
export const relative = (from, to) =>
  to === from
    ? ''
    : to.startsWith(from + '/')
      ? to.slice(from.length + 1)
      : '..'
export const isAbsolute = (path) => path.startsWith('/')
