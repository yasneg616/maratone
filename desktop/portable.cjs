// The packager knows only one way for a portable exe to start: to unpack everything
// anew each time. desktop/portable.nsi does it once. There is no setting for a script
// of one's own, so it is handed over where the packager puts its own together.
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')
const {
  NsisTarget,
} = require('app-builder-lib/out/targets/nsis/NsisTarget')

/** Every file of the program: a line with its size and one with its name. And what tells
    this build from others of the same version. */
function listOf(folder) {
  const files = fs
    .readdirSync(folder, { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => path.join(entry.parentPath, entry.name))
    .sort()
  const hash = createHash('sha256')
  const lines = files.map((file) => {
    const name = path.relative(folder, file)
    // the script reads it byte by byte, and takes 1023 of them at most
    if (!/^[\x20-\x7e]{1,900}$/.test(name)) throw Error('Not for NSIS: ' + name)
    const data = fs.readFileSync(file)
    hash.update(name + '\n' + data.length + '\n').update(data)
    return data.length + '\n' + name + '\n'
  })
  return { text: lines.join(''), build: hash.digest('hex').slice(0, 8) }
}

const theirs = NsisTarget.prototype.computeFinalScript
if (typeof theirs !== 'function') throw Error('Another packager: portable.cjs')
NsisTarget.prototype.computeFinalScript = async function (script, last, archs) {
  if (this.isPortable) {
    if (!script.includes('PORTABLE_EXECUTABLE_FILE') || archs?.size !== 1)
      throw Error('Another packager: portable.cjs')
    // as it is now, with its icon and its version
    const [folder] = archs.values()
    const { text, build } = listOf(folder)
    const list = await this.packager.getTempFile('files.txt')
    fs.writeFileSync(list, text)
    script =
      `!define FILES "${list}"\n!define BUILD "${build}"\n` +
      fs.readFileSync(path.join(__dirname, 'portable.nsi'), 'utf8')
  }
  return theirs.call(this, script, last, archs)
}

/** Loaded before anything is packed, which is all that is needed. */
exports.default = () => {}
