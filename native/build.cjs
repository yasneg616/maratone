// The web players' host is a Windows program; elsewhere there is nothing to build.
const { spawnSync } = require('node:child_process')
const path = require('node:path')

if (process.platform === 'win32') {
  const { status } = spawnSync(
    'powershell.exe',
    ['-NoProfile', '-File', path.join(__dirname, 'build.ps1')],
    { stdio: 'inherit' },
  )
  process.exitCode = status ?? 1
}
