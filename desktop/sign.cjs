// macOS runs nothing on Apple silicon that has no signature at all. There is no
// developer certificate, so the finished bundle signs itself ("ad hoc").
const { execFileSync } = require('node:child_process')
const path = require('node:path')

exports.default = function sign({ electronPlatformName, appOutDir, packager }) {
  if (electronPlatformName !== 'darwin') return
  const bundle = path.join(appOutDir, packager.appInfo.productFilename + '.app')
  execFileSync('codesign', ['--force', '--deep', '--sign', '-', bundle], {
    stdio: 'inherit',
  })
}
