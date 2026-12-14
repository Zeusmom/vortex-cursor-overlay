# 涡量鼠标流线 · Vortex Cursor Overlay

把动态壁纸里那套「鼠标流线 + 点击涟漪」效果，抽出来做成了 Windows 桌面全局版本。

鼠标划过任意窗口都会拖出发光的涡量流线，左键点击散开椭圆涟漪。覆盖层完全透明、鼠标可穿透，不影响桌面和其他程序的任何操作。

> 效果与算法源自 Wallpaper Engine 壁纸《龙娘 · 有限时间奇点 | 涡量》，详见文末[素材声明](#素材声明)。

## 特性

- **全局生效**：不是网页插件，是覆盖整个桌面的透明窗口，任何应用上方都能看到
- **点击穿透**：不抢焦点、不拦截点击，桌面和程序照常使用
- **多显示器**：每个显示器独立一层，混合 DPI 缩放也能正确对齐
- **实时设置**：自带的设置面板可调大小、强度、开关，改完立即生效并自动保存
- **托盘常驻**：托盘图标 + 全局热键，随时开关或退出

## 快速开始

### 方式一：下载可执行文件

到 [Releases](../../releases) 下载 `VortexCursor-win-vX.X.zip`，解压后双击 `Vortex Cursor.exe`。

> 整个文件夹要一起保留，exe 依赖同目录的 dll 与 resources。

### 方式二：从源码运行

```bash
npm install
npm start
```

## 使用

首次启动会自动弹出设置面板。

| 操作 | 说明 |
| --- | --- |
| 托盘图标单击 | 暂停 / 恢复效果 |
| 托盘图标双击 | 打开设置面板 |
| 托盘右键 | 设置、快速切换大小与强度、退出 |
| `Ctrl + Alt + M` | 暂停 / 恢复效果 |
| `Ctrl + Alt + S` | 打开设置面板 |
| `Ctrl + Alt + Q` | 退出程序 |

### 设置项

| 项目 | 范围 | 说明 |
| --- | --- | --- |
| 流线大小 | 60% – 250% | 同时缩放尾迹长度、摆动幅度、线宽与涟漪半径 |
| 流线强度 | 30% – 150% | 亮度与明显程度 |
| 启用效果 | 开 / 关 | 关闭后覆盖层完全隐藏 |
| 左键涟漪 | 开 / 关 | 是否响应鼠标左键 |
| 开机自动启动 | 开 / 关 | 写入登录启动项，登录后静默运行 |

配置保存在 `%APPDATA%\vortex-cursor-overlay\config.json`。

## 实现要点

| 文件 | 作用 |
| --- | --- |
| `main.js` | 主进程：多显示器覆盖窗口、全局光标轮询、全局左键钩子、托盘、热键、配置持久化 |
| `effect.js` | 渲染层：尾迹与涟漪的绘制算法 |
| `preload.js` | 覆盖层与主进程之间的安全 IPC 桥 |
| `settings.html` / `settings.js` | 设置面板界面 |
| `settings-preload.js` | 设置面板的 IPC 桥 |
| `click-hook.ps1` | 轮询 `GetAsyncKeyState` 获取全局左键按下 |
| `icon.ico` / `tray.png` | 程序图标与托盘图标 |

两个技术细节：

- **透明穿透窗口**：`WS_EX_LAYERED | WS_EX_TRANSPARENT | WS_EX_TOPMOST`，配合 `setIgnoreMouseEvents(true)`，鼠标事件全部下放给下层窗口。
- **拿不到鼠标事件**：穿透窗口收不到 DOM `mousemove`，所以主进程按 8ms 轮询 `screen.getCursorScreenPoint()` 推给渲染层；左键由常驻 PowerShell 钩子补齐。

## 从源码打包

```bash
npm run package
```

产物在 `release/Vortex Cursor-win32-x64/`。使用 `--no-asar` 是为了让 `click-hook.ps1` 能被外部进程执行。

## 素材声明

本项目的**流线 / 涟漪算法、参数与配色**均提取自下列作品，本项目只做了桌面全局化的工程封装，未用于任何商业用途：

- **原始壁纸**：《龙娘 · 有限时间奇点 | 涡量》
  <https://steamcommunity.com/sharedfiles/filedetails/?id=3856050059>
- **原画作者**：sleepy rabbit（@RabiaRabbitt），原画名《Millennium》
  <https://www.pixiv.net/artworks/152595199#2>
- 算法来源为上述壁纸脚本 `main.js` 中的 `makeProbe` 函数

原壁纸的一切权利归原作者所有。若作者认为本项目不妥，请联系删除。使用 / 分发本项目时请一并保留本段声明。

## License

代码部分基于 MIT 协议开源；其中源自原壁纸的算法与视觉表现不包含在授权范围内，权利归原作者所有。
