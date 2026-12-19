// The lyrics window gets four things only: incoming lines, a way to say
// whether the mouse is over its controls (click-through otherwise), the
// transport keys (previous / play-pause / next) and close.
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('lyricsBridge', {
  onLine: (callback) => {
    const listener = (_, line) => callback(line)
    ipcRenderer.on('lyrics:line', listener)
    ipcRenderer.send('lyrics:ready')
    return () => ipcRenderer.removeListener('lyrics:line', listener)
  },
  hit: (on) => ipcRenderer.send('lyrics:hit', on === true),
  command: (command) => ipcRenderer.send('lyrics:command', command),
  close: () => ipcRenderer.send('lyrics:open', false),
})
