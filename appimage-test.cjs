/** What the AppImage says about itself: node appimage-test.cjs [the AppImage]
    Without one only the description is looked at, which works everywhere. */
const assert = require('node:assert/strict')
const { execFileSync } = require('node:child_process')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { ID, NAME, UPDATES, about } = require('./desktop/appimage.cjs')
const { version, build } = require('./package.json')

const text = about(version, new Date('2026-01-02T03:04:05Z'))
assert.ok(!/@[A-Z]+@/.test(text))
assert.ok(text.includes(`<release version="${version}" date="2026-01-02"/>`))
assert.ok(text.includes(`<launchable type="desktop-id">${ID}.desktop<`))
// the pictures are taken from the repository, so they have to be in it
const pictures = [...text.matchAll(/<image>(.*?)<\/image>/g)].map((m) => m[1])
assert.equal(pictures.length, 3)
for (const url of pictures) {
  const file = url.split('/maratone/main/')[1]
  assert.ok(fs.existsSync(path.join(__dirname, file)), file)
}
// a file name that says Linux is one the catalog complains about
assert.equal(
  build.appImage.artifactName
    .replace('${arch}', 'x86_64')
    .replace('${ext}', 'AppImage'),
  NAME,
)
assert.ok(!/linux/i.test(NAME))
console.log('PASS: the description')

// the start script: a folder that is twice in the system's list makes Chromium
// crash now and then
if (process.platform !== 'win32') {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'apprun-'))
  try {
    fs.writeFileSync(
      path.join(dir, 'maratone'),
      '#!/bin/sh\nprintf "%s|" "${XDG_DATA_DIRS-none}" "$@"\n',
      { mode: 0o755 },
    )
    for (const [list, clean] of [
      [undefined, 'none'],
      ['', 'none'],
      [
        '/usr/share/ubuntu:/usr/share/:/usr/share:/a b//:/a b',
        '/usr/share/ubuntu:/usr/share:/a b',
      ],
      [':/usr/share::/usr/share/:', '/usr/share'],
    ])
      assert.equal(
        execFileSync('sh', ['desktop/AppRun', '--no-sandbox', 'two words'], {
          cwd: __dirname,
          encoding: 'utf8',
          env: { ...process.env, APPDIR: dir, XDG_DATA_DIRS: list },
        }),
        clean + '|--no-sandbox|two words|',
      )
  } finally {
    fs.rmSync(dir, { recursive: true, force: true })
  }
  console.log('PASS: the start script')
}

const file = process.argv[2] && path.resolve(process.argv[2])
if (file) {
  assert.equal(path.basename(file), NAME)
  const run = (command, ...args) =>
    execFileSync(command, args, { encoding: 'utf8' })
  assert.equal(run(file, '--appimage-updateinformation').trim(), UPDATES)
  // the starter brings everything along and asks nothing of the computer
  assert.match(run('file', '-b', file), /static/)
  const zsync = fs.readFileSync(file + '.zsync').toString('latin1')
  const head = zsync.slice(0, zsync.indexOf('\n\n'))
  assert.ok(head.includes('\nURL: ' + NAME + '\n'), head)
  assert.ok(head.includes('\nLength: ' + fs.statSync(file).size + '\n'), head)
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'appimage-'))
  try {
    execFileSync(file, ['--appimage-extract'], { cwd: work, stdio: 'ignore' })
    const dir = path.join(work, 'squashfs-root')
    // ends with an error where the description is not as it should be
    console.log(run('appstreamcli', 'validate-tree', '--no-net', dir))
    run('desktop-file-validate', path.join(dir, ID + '.desktop'))
    assert.equal(
      fs.readFileSync(path.join(dir, 'AppRun'), 'utf8'),
      fs.readFileSync(path.join(__dirname, 'desktop/AppRun'), 'utf8'),
    )
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }
  console.log('PASS: the AppImage')
}
