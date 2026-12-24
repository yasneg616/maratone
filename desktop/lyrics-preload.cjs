// The lyrics window gets five things only: incoming lines, a way to say
// whether the mouse is over its controls (click-through otherwise), a way to
// be dragged, the transport keys (previous / play-pause / next) and close.
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('lyricsBridge', {
  onLine: (callback) => {
    const listener = (_, line) => callback(line)
    ipcRenderer.on('lyrics:line', listener)
    ipcRenderer.send('lyrics:ready')
    return () => ipcRenderer.removeListener('lyrics:line', listener)
  },
  hit: (on) => ipcRenderer.send('lyrics:hit', on === true),
  // Linux may not let a window place itself: there the system drags it
  drag:
    process.platform === 'linux'
      ? undefined
      : (on) => ipcRenderer.send('lyrics:drag', on === true),
  command: (command) => ipcRenderer.send('lyrics:command', command),
  close: () => ipcRenderer.send('lyrics:open', false),
})
