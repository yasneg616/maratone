const { contextBridge, ipcRenderer } = require('electron')
contextBridge.exposeInMainWorld('media', {
  connection: (action, next) => ipcRenderer.invoke('connection', action, next),
  webControl: (key, command, ...values) =>
    ipcRenderer.send('web-control', key, command, values),
  onConnection: (callback) => {
    const listener = (_, state) => callback(state)
    ipcRenderer.on('connection-state', listener)
    return () => ipcRenderer.removeListener('connection-state', listener)
  },
  cloud: (action, id, options) =>
    ipcRenderer.invoke('netease', action, id, options),
  qq: (action, id, options, info) =>
    ipcRenderer.invoke('qq-music', action, id, options, info),
  session: (action) => ipcRenderer.invoke('session', action),
  lyrics: {
    open: (on) => ipcRenderer.send('lyrics:open', on === true),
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
