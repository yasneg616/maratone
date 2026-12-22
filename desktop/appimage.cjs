// Packs the AppImage of electron-builder once more, with AppImage's own tool.
// electron-builder puts an old starter in front, which needs libfuse2 on the
// computer, a start script that makes some starts crash, and says neither what the
// program is nor where a newer one is found.
// Runs after it on Linux (npm run dist:linux). Beside the AppImage it leaves the
// .zsync file: both have to be in every release, or updating stops working.
const { execFileSync } = require('node:child_process')
const { createHash } = require('node:crypto')
const fs = require('node:fs')
const path = require('node:path')

const ROOT = path.join(__dirname, '..')
const REPO = 'yasneg616/maratone'
const ID = 'io.github.yasneg616.maratone'
const NAME = 'MARATONE-x86_64.AppImage'
/** Where AppImageUpdate and app stores look for the next version. */
const UPDATES = `gh-releases-zsync|${REPO.replace('/', '|')}|latest|${NAME}.zsync`
const PARTS = {
  tool: [
    'https://github.com/AppImage/appimagetool/releases/download/1.9.1/appimagetool-x86_64.AppImage',
    'ed4ce84f0d9caff66f50bcca6ff6f35aae54ce8135408b3fa33abfc3cb384eb0',
  ],
  runtime: [
    'https://github.com/AppImage/type2-runtime/releases/download/20251108/runtime-x86_64',
    '2fca8b443c92510f1483a883f60061ad09b46b978b2631c807cd873a47ec260d',
  ],
}

/** Downloads one of the parts, and takes nothing but exactly that file. */
async function part(name, dir) {
  const [url, sum] = PARTS[name]
  const res = await fetch(url, { signal: AbortSignal.timeout(120000) })
  if (!res.ok) throw Error(`${url}: HTTP ${res.status}`)
  const bytes = Buffer.from(await res.arrayBuffer())
  const got = createHash('sha256').update(bytes).digest('hex')
  if (got !== sum) throw Error(`${url}: not the expected file (${got})`)
  const file = path.join(dir, name)
  fs.writeFileSync(file, bytes, { mode: 0o755 })
  return file
}

/** The description for app stores. */
const about = (version, date) =>
  fs
    .readFileSync(path.join(__dirname, 'appdata.xml'), 'utf8')
    .replaceAll('@ID@', ID)
    .replaceAll('@VERSION@', version)
    .replaceAll('@DATE@', date.toISOString().slice(0, 10))

async function pack() {
  if (process.platform !== 'linux') throw Error('An AppImage is made on Linux')
  const release = path.join(ROOT, 'release')
  const file = path.join(release, NAME)
  const { version } = require('../package.json')
  const work = fs.mkdtempSync(path.join(release, 'appimage-'))
  try {
    const [tool, runtime] = await Promise.all([
      part('tool', work),
      part('runtime', work),
    ])
    execFileSync(file, ['--appimage-extract'], { cwd: work, stdio: 'ignore' })
    const dir = path.join(work, 'squashfs-root')
    // the desktop file, the description and the ID in it carry the same name
    const entry = path.join(dir, ID + '.desktop')
    fs.renameSync(path.join(dir, 'maratone.desktop'), entry)
    // the AppImage is known by the one on top, app stores look for the other one
    const apps = path.join(dir, 'usr/share/applications')
    fs.mkdirSync(apps, { recursive: true })
    fs.copyFileSync(entry, path.join(apps, ID + '.desktop'))
    const info = path.join(dir, 'usr/share/metainfo')
    fs.mkdirSync(info, { recursive: true })
    fs.writeFileSync(
      path.join(info, ID + '.appdata.xml'),
      about(version, new Date()),
    )
    // and its start script (see there); Windows may have given it other line ends
    fs.writeFileSync(
      path.join(dir, 'AppRun'),
      fs
        .readFileSync(path.join(__dirname, 'AppRun'), 'utf8')
        .replaceAll('\r', ''),
      { mode: 0o755 },
    )
    // taking it apart leaves folders that only their owner may enter, and in the
    // AppImage that is root: whoever has the system mount it (the catalog does,
    // in a sandbox) could not start it any more
    execFileSync('chmod', ['-R', 'u+w,a+rX', dir])
    fs.rmSync(file)
    execFileSync(
      tool,
      ['--runtime-file', runtime, '--updateinformation', UPDATES, dir, file],
      {
        // the .zsync file is left in the folder it is run in
        cwd: release,
        env: {
          ...process.env,
          ARCH: 'x86_64',
          VERSION: version,
          // works without FUSE as well
          APPIMAGE_EXTRACT_AND_RUN: '1',
        },
        stdio: 'inherit',
      },
    )
    if (!fs.existsSync(file + '.zsync')) throw Error('No .zsync file')
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
}

module.exports = { ID, NAME, UPDATES, PARTS, about }
if (require.main === module)
  pack().catch((error) => {
    console.error(error)
    process.exit(1)
  })
