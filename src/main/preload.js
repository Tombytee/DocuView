const { contextBridge, ipcRenderer, webUtils } = require('electron');

const on = (channel, cb) => ipcRenderer.on(channel, (_e, ...args) => cb(...args));

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,
  lowEnd: process.argv.includes('--docuview-low-end=1'),
  appVersion: (process.argv.find((a) => a.startsWith('--docuview-version=')) || '').split('=')[1] || '',
  update: {
    check: () => ipcRenderer.invoke('update:check'),
    state: () => ipcRenderer.invoke('update:state'),
    install: () => ipcRenderer.invoke('update:install'),
    onStatus: (cb) => on('update:status', cb),
    onInstalled: (cb) => on('update:installed', cb),
  },
  openDialog: () => ipcRenderer.invoke('file:dialog'),
  readFile: (p) => ipcRenderer.invoke('file:read', p),
  readDocText: (p) => ipcRenderer.invoke('file:readdoc', p),
  getInitialFile: () => ipcRenderer.invoke('file:initial'),
  pathForFile: (f) => webUtils.getPathForFile(f),
  recent: {
    get: () => ipcRenderer.invoke('recent:get'),
    add: (e) => ipcRenderer.invoke('recent:add', e),
    remove: (p) => ipcRenderer.invoke('recent:remove', p),
    clear: () => ipcRenderer.invoke('recent:clear'),
  },
  setDocOpen: (v) => ipcRenderer.send('ctx:doc', !!v),
  onMenuCommand: (cb) => on('menu:cmd', cb),
  setFullscreen: (on) => ipcRenderer.send('win:fullscreen', on),
  setTheme: (mode) => ipcRenderer.send('theme:set', mode),
  find: (text, opts) => ipcRenderer.send('find:start', text, opts || {}),
  stopFind: () => ipcRenderer.send('find:stop'),
  feedback: {
    diag: () => ipcRenderer.invoke('feedback:diag'),
    open: (url) => ipcRenderer.invoke('feedback:open', url),
    mail: (url) => ipcRenderer.invoke('feedback:mail', String(url)),
    copy: (text) => ipcRenderer.invoke('feedback:copy', String(text)),
  },
  openExternal: (url) => ipcRenderer.send('open-external', url),
  copyText: (t) => ipcRenderer.invoke('clipboard:write', String(t)),
  onOpenPath: (cb) => on('open-path', cb),
  onFullscreen: (cb) => on('fullscreen-changed', cb),
  onFindResult: (cb) => on('find:result', cb),
});
