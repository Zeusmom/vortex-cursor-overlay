'use strict';
const {app, BrowserWindow, screen, Tray, Menu, nativeImage, globalShortcut, ipcMain, shell} = require('electron');
const path = require('path');
const fs = require('fs');
const {spawn} = require('child_process');

// 单实例：重复双击只保留一个覆盖层，并把设置页叫到前台
if (!app.requestSingleInstanceLock()) {
  app.quit();
  process.exit(0);
}

app.commandLine.appendSwitch('disable-backgrounding-occluded-windows');
app.commandLine.appendSwitch('disable-renderer-backgrounding');

const DEFAULTS = {enabled: true, clickwave: true, gain: 0.9, scale: 1.3, autostart: false};
const configFile = () => path.join(app.getPath('userData'), 'config.json');

let config = {...DEFAULTS};
let firstRun = false;
try {
  Object.assign(config, JSON.parse(fs.readFileSync(configFile(), 'utf8')));
} catch (_) {
  firstRun = true;
}

function saveConfig() {
  try {
    fs.mkdirSync(path.dirname(configFile()), {recursive: true});
    fs.writeFileSync(configFile(), JSON.stringify(config, null, 2));
  } catch (_) {}
}

/** @type {Map<string, BrowserWindow>} 每个显示器一个覆盖窗口 */
const layers = new Map();
let settingsWin = null;
let tray = null;
let cursorTimer = null;
let clickProc = null;

const displayKey = d => `${d.id}:${d.bounds.x},${d.bounds.y},${d.bounds.width},${d.bounds.height}`;
const overlayPayload = () => ({enabled: config.enabled, clickwave: config.clickwave, gain: config.gain, scale: config.scale});

function broadcast() {
  const payload = overlayPayload();
  for (const [, win] of layers) {
    if (!win.isDestroyed()) win.webContents.send('config', payload);
  }
}

function createLayer(display) {
  const b = display.bounds;
  const win = new BrowserWindow({
    x: b.x, y: b.y, width: b.width, height: b.height,
    transparent: true,
    frame: false,
    hasShadow: false,
    resizable: false,
    movable: false,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    focusable: false,
    type: 'toolbar',
    show: false,
    backgroundColor: '#00000000',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false
    }
  });

  win.loadFile(path.join(__dirname, 'index.html'));

  win.webContents.once('did-finish-load', () => {
    if (win.isDestroyed()) return;
    // 点击穿透：鼠标事件交给下层窗口，覆盖层只负责画
    win.setIgnoreMouseEvents(true, {forward: true});
    // resizable:false 的窗口会被系统夹到工作区，这里再按显示器整块铺一次
    win.setBounds({x: b.x, y: b.y, width: b.width, height: b.height});
    win.setAlwaysOnTop(true, 'screen-saver');
    win.setVisibleOnAllWorkspaces(true, {visibleOnFullScreen: true});
    win.webContents.send('config', overlayPayload());
    if (config.enabled) win.showInactive();
  });

  win.on('closed', () => layers.delete(displayKey(display)));
  return win;
}

function rebuildLayers() {
  const displays = screen.getAllDisplays();
  const wanted = new Set(displays.map(displayKey));
  for (const [key, win] of layers) {
    if (!wanted.has(key) || win.isDestroyed()) {
      if (!win.isDestroyed()) win.destroy();
      layers.delete(key);
    }
  }
  for (const d of displays) {
    const key = displayKey(d);
    if (!layers.has(key)) layers.set(key, createLayer(d));
  }
}

// 找到光标所在显示器对应的覆盖窗口，并把坐标换算成该窗口内的局部坐标
function route(p) {
  const d = screen.getDisplayNearestPoint(p);
  if (!d) return null;
  const win = layers.get(displayKey(d));
  if (!win || win.isDestroyed()) return null;
  return {
    win,
    point: {x: p.x - d.bounds.x, y: p.y - d.bounds.y, t: Date.now()}
  };
}

function startCursorPolling() {
  stopCursorPolling();
  // 覆盖层点击穿透，收不到 DOM mousemove，只能由主进程读取全局光标再推给渲染层
  cursorTimer = setInterval(() => {
    if (!config.enabled) return;
    const hit = route(screen.getCursorScreenPoint());
    if (hit) hit.win.webContents.send('cursor', hit.point);
  }, 8);
}

function stopCursorPolling() {
  if (cursorTimer) clearInterval(cursorTimer);
  cursorTimer = null;
}

// 全局左键检测：穿透窗口拿不到按下事件，用常驻 PowerShell 轮询 GetAsyncKeyState
function startClickHook() {
  if (clickProc) return;
  clickProc = spawn('powershell.exe', [
    '-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass',
    '-File', path.join(__dirname, 'click-hook.ps1')
  ], {windowsHide: true, stdio: ['ignore', 'pipe', 'ignore']});

  clickProc.stdout.setEncoding('utf8');
  clickProc.stdout.on('data', chunk => {
    if (!config.enabled || !config.clickwave) return;
    for (const line of chunk.split(/\r?\n/)) {
      if (line.trim() !== 'down') continue;
      const hit = route(screen.getCursorScreenPoint());
      if (hit) hit.win.webContents.send('press', hit.point);
    }
  });

  clickProc.on('error', () => { clickProc = null; });
  clickProc.on('exit', () => { clickProc = null; });
}

function stopClickHook() {
  if (!clickProc) return;
  const p = clickProc;
  clickProc = null;
  try { p.kill(); } catch (_) {}
}

function applyAutostart() {
  const args = app.isPackaged ? [] : [path.join(__dirname)];
  try {
    app.setLoginItemSettings({openAtLogin: config.autostart, path: process.execPath, args});
  } catch (_) {}
}

// 配置变更的统一入口：保存 → 广播 → 处理开关副作用 → 刷新托盘
function applyConfig(patch) {
  const before = config.enabled;
  Object.assign(config, patch);
  saveConfig();
  broadcast();

  if (before !== config.enabled) {
    for (const [, win] of layers) {
      if (win.isDestroyed()) continue;
      if (config.enabled) win.showInactive();
      else win.hide();
    }
  }
  if ('autostart' in patch) applyAutostart();
  updateTray();
}

function showSettings() {
  if (!settingsWin || settingsWin.isDestroyed()) return;
  if (settingsWin.isVisible()) { settingsWin.focus(); return; }
  settingsWin.center();
  settingsWin.setAlwaysOnTop(true, 'screen-saver');
  settingsWin.show();
  settingsWin.focus();
}

function openSettings() {
  if (settingsWin && !settingsWin.isDestroyed()) {
    showSettings();
    return;
  }
  settingsWin = new BrowserWindow({
    width: 424,
    height: 600,
    show: false,
    resizable: false,
    maximizable: false,
    fullscreenable: false,
    title: '涡量鼠标流线 · 设置',
    backgroundColor: '#0d0a17',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'settings-preload.js'),
      contextIsolation: true,
      nodeIntegration: false
    }
  });
  settingsWin.loadFile(path.join(__dirname, 'settings.html'));
  settingsWin.once('ready-to-show', () => {
    showSettings();
  });
  // ready-to-show 偶尔不触发，兜底保证设置页一定可见
  setTimeout(() => { if (settingsWin && !settingsWin.isDestroyed()) showSettings(); }, 1500);
  settingsWin.on('closed', () => { settingsWin = null; });
}

function updateTray() {
  if (!tray) return;
  tray.setContextMenu(Menu.buildFromTemplate([
    {label: config.enabled ? '暂停鼠标流线' : '启用鼠标流线', click: () => applyConfig({enabled: !config.enabled})},
    {label: '设置…', click: openSettings},
    {type: 'separator'},
    {
      label: '流线大小',
      submenu: [0.8, 1.3, 1.8, 2.4].map(v => ({
        label: Math.round(v * 100) + '%', type: 'radio',
        checked: Math.abs(config.scale - v) < 1e-6,
        click: () => applyConfig({scale: v})
      }))
    },
    {
      label: '流线强度',
      submenu: [0.6, 0.9, 1.3].map(v => ({
        label: Math.round(v * 100) + '%', type: 'radio',
        checked: Math.abs(config.gain - v) < 1e-6,
        click: () => applyConfig({gain: v})
      }))
    },
    {type: 'separator'},
    {label: '打开程序文件夹', click: () => shell.showItemInFolder(path.join(__dirname, 'main.js'))},
    {type: 'separator'},
    {label: '退出（Ctrl+Alt+Q）', click: () => app.quit()}
  ]));
  tray.setToolTip(config.enabled ? '涡量鼠标流线 · 运行中' : '涡量鼠标流线 · 已暂停');
}

function createTray() {
  const icon = nativeImage.createFromPath(path.join(__dirname, 'tray.png'));
  tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  tray.setToolTip('涡量鼠标流线');
  tray.on('click', () => applyConfig({enabled: !config.enabled}));
  tray.on('double-click', openSettings);
  updateTray();
}

app.on('second-instance', openSettings);
app.on('before-quit', () => {
  stopCursorPolling();
  stopClickHook();
});

app.whenReady().then(() => {
  rebuildLayers();
  createTray();
  startCursorPolling();
  startClickHook();
  applyAutostart();

  globalShortcut.register('Control+Alt+M', () => applyConfig({enabled: !config.enabled}));
  globalShortcut.register('Control+Alt+S', openSettings);
  globalShortcut.register('Control+Alt+Q', () => app.quit());

  for (const ev of ['display-added', 'display-removed', 'display-metrics-changed']) {
    screen.on(ev, rebuildLayers);
  }

  ipcMain.handle('settings:get', () => config);
  ipcMain.on('settings:patch', (_e, patch) => {
    const clean = {};
    for (const k of Object.keys(DEFAULTS)) {
      if (k in patch) clean[k] = patch[k];
    }
    applyConfig(clean);
  });
  ipcMain.on('settings:reset', () => applyConfig({...DEFAULTS}));

  ipcMain.on('renderer-ready', () => {});

  // 首次运行直接把设置页摆出来，让用户知道程序已经启动
  if (firstRun) openSettings();
});
