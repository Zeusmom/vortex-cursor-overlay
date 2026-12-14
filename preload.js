'use strict';
const {contextBridge, ipcRenderer} = require('electron');

contextBridge.exposeInMainWorld('overlay', {
  // 主进程轮询系统光标位置后推送到渲染层
  onCursor: cb => ipcRenderer.on('cursor', (_e, p) => cb(p)),
  // 全局左键按下事件
  onPress: cb => ipcRenderer.on('press', (_e, p) => cb(p)),
  // 配置变更（开关 / 强度 / 大小）
  onConfig: cb => ipcRenderer.on('config', (_e, cfg) => cb(cfg)),
  ready: () => ipcRenderer.send('renderer-ready')
});
