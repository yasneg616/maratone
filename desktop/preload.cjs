const { contextBridge, ipcRenderer } = require('electron')
// which of the window's own buttons the pointer is over; relay.css shows it
ipcRenderer.on('caption', (_, key) => {
  document.documentElement.dataset.caption = key
})
contextBridge.exposeInMainWorld('media', {
  os: process.platform,
  connection: (action, next) => ipcRenderer.invoke('connection', action, next),
  webControl: (key, command, ...values) =>
    ipcRenderer.send('web-control', key, command, values),
  onConnection: (callback) => {
    const listener = (_, state) => callback(state)
    ipcRenderer.on('connection-state', listener)
    return () => ipcRenderer.removeListener('connection-state', listener)
  },
  onSound: (callback) => {
    const listener = (_, at, bytes) =>
      callback(
        at,
        new Float32Array(bytes.buffer, bytes.byteOffset, bytes.length >> 2),
      )
    ipcRenderer.on('web-sound', listener)
    return () => ipcRenderer.removeListener('web-sound', listener)
  },
  onLevel: (callback) => {
    const listener = (_, level) => callback(level)
    ipcRenderer.on('web-level', listener)
    return () => ipcRenderer.removeListener('web-level', listener)
  },
  cloud: (action, id, options) =>
    ipcRenderer.invoke('netease', action, id, options),
  qq: (action, id, options, info) =>
    ipcRenderer.invoke('qq-music', action, id, options, info),
  kugou: (action, id, options, info) =>
    ipcRenderer.invoke('kugou-music', action, id, options, info),
  twin: (action, what) => ipcRenderer.invoke('twin', action, what),
  tray: (state) => ipcRenderer.send('tray', state),
  session: (action) => ipcRenderer.invoke('session', action),
  system: (action, value) => ipcRenderer.invoke('system', action, value),
  about: () => ipcRenderer.invoke('system', 'about'),
  report: (url) => ipcRenderer.invoke('system', 'report', url),
  library: (action, id) => ipcRenderer.invoke('library', action, id),
  onLibrary: (callback) => {
    const listener = (_, state) => callback(state)
    ipcRenderer.on('library-state', listener)
    return () => ipcRenderer.removeListener('library-state', listener)
  },
  update: (action) => ipcRenderer.invoke('update', action),
  onUpdate: (callback) => {
    const listener = (_, state) => callback(state)
    ipcRenderer.on('update-state', listener)
    return () => ipcRenderer.removeListener('update-state', listener)
  },
  lyrics: {
    open: (on) => ipcRenderer.send('lyrics:open', on === true),
    place: (spot) => ipcRenderer.send('lyrics:place', spot),
    state: () => ipcRenderer.invoke('lyrics:state'),
    line: (line) => ipcRenderer.send('lyrics:line', line),
    onState: (callback) => {
      const listener = (_, open) => callback(open)
      ipcRenderer.on('lyrics:state', listener)
      return () => ipcRenderer.removeListener('lyrics:state', listener)
    },
    onCommand: (callback) => {
      const listener = (_, command) => callback(command)
      ipcRenderer.on('lyrics:command', listener)
      return () => ipcRenderer.removeListener('lyrics:command', listener)
    },
  },
})
