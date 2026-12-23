const { ipcMain } = require('electron')
const path = require('node:path')

/* What fails out here reaches the page as one line of text, and nobody can tell from
   it where that was. So the place goes along at its end: "HTTP 403 @
   desktop/netease.cjs:21 < desktop/netease.cjs:296". src/faults.ts takes it off. */

const home = path.join(__dirname, '..') + path.sep
function where(error, channel, action) {
  const places = String(error?.stack)
    .split('\n')
    .flatMap((line) => {
      const at = line.indexOf(home)
      const own = at < 0 ? '' : line.slice(at + home.length)
      const [, file, row] = /^(desktop[\\/][\w-]+\.cjs):(\d+)/.exec(own) || []
      return file && !file.endsWith('where.cjs')
        ? file.replaceAll('\\', '/') + ':' + row
        : []
    })
  // the network's own errors come from nowhere: then what was asked for has to do
  if (!places.length)
    return /^\w+$/.test(action) ? `${channel}/${action}` : channel
  return [...new Set(places)].slice(0, 2).join(' < ')
}

const handle = ipcMain.handle.bind(ipcMain)
ipcMain.handle = (channel, answer) =>
  handle(channel, async (event, ...args) => {
    try {
      return await answer(event, ...args)
    } catch (error) {
      const told = Error(
        `${error?.message ?? error} @ ${where(error, channel, args[0])}`,
      )
      told.name = error?.name || 'Error'
      throw told
    }
  })
