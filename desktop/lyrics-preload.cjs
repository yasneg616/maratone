// The lyrics window gets six things only: incoming lines, where the mouse is
// while clicks fall through, a way to say whether it is over its controls, a way
// to be dragged, the transport keys (previous / play-pause / next) and close.
const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('lyricsBridge', {
  onLine: (callback) => {
    const listener = (_, line) => callback(line)
    ipcRenderer.on('lyrics:line', listener)
    ipcRenderer.send('lyrics:ready')
    return () => ipcRenderer.removeListener('lyrics:line', listener)
  },
  // elsewhere the page hears of it like of any other mouse
  onMouse:
    process.platform === 'win32'
      ? (callback) => {
          const listener = (_, at) => callback(at)
          ipcRenderer.on('lyrics:mouse', listener)
          return () => ipcRenderer.removeListener('lyrics:mouse', listener)
        }
      : undefined,
  hit: (on) => ipcRenderer.send('lyrics:hit', on === true),
  // Linux may not let a window place itself: there the system drags it
  drag:
    process.platform === 'linux'
      ? undefined
      : (on) => ipcRenderer.send('lyrics:drag', on === true),
  command: (command) => ipcRenderer.send('lyrics:command', command),
  close: () => ipcRenderer.send('lyrics:open', false),
})
