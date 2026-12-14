'use strict';
const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('settings', {
  get: () => ipcRenderer.invoke('settings:get'),
  patch: p => ipcRenderer.send('settings:patch', p),
  reset: () => ipcRenderer.send('settings:reset')
});
