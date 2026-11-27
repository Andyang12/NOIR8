# NOIR 8 · 午夜台球

一个可以直接开局的 **3D / 2D 台球游戏**。支持本地同屏双人、单人练习、三档 AI 陪练、房间码联机与只读观战。桌面端提供 Windows 便携 EXE，手机端提供 Android APK 和 PWA 主屏幕版本。

![NOIR 8 游戏界面](shots/final-game.png)

## 下载

| 版本 | 文件 | 说明 |
| --- | --- | --- |
| Android APK | [`release/NOIR8-Android.apk`](release/NOIR8-Android.apk) | 1.2.2，约 452 KB，原生 WebView 壳，离线可玩，支持局域网房间 |
| Windows 便携版 | `NOIR8-Windows.zip` | 约 152 MB，放在 **GitHub Releases**；解压后运行 `NOIR8.exe` |
| PWA 静态包 | [`release/NOIR8-PWA.zip`](release/NOIR8-PWA.zip) | 可直接部署到 GitHub Pages / Netlify / Cloudflare Pages |
| 单文件网页版 | [`NOIR8.html`](NOIR8.html) | 双击即玩，仅本地对战 / 练习 / AI，不含联机服务器 |

> **为什么 Windows 包不在仓库里？** GitHub 普通仓库单文件上限 100 MB，而 `NOIR8.exe` 约 250 MB、压缩包约 152 MB。正确做法是上传到 **Releases**，不要 `git add` 到源码仓库；本项目的 `.gitignore` 已排除这些大文件。具体步骤见 [docs/GITHUB_RELEASE.md](docs/GITHUB_RELEASE.md)。

### Windows

1. 从本仓库的 **Releases** 下载 `NOIR8-Windows.zip`。
2. 解压到任意英文或中文路径，**保留整个文件夹**，不要只复制 `NOIR8.exe`。
3. 双击 `启动 NOIR8.cmd` 或 `NOIR8.exe`。
4. 首次运行若遇到 SmartScreen，点「更多信息」→「仍要运行」。这是未购买代码签名证书的本地构建。

EXE 会启动一个本地房间服务器（端口 `4173`），同时打开游戏窗口。同一局域网的朋友可以访问 `http://你的电脑IP:4173/`，用房间码加入；也可以两个人都用 Windows 版，由房主建房间。

### Android

1. 下载 [`release/NOIR8-Android.apk`](release/NOIR8-Android.apk)。
2. 在手机上允许「安装未知来源应用」，然后安装。
3. 打开 App，单机、练习、AI 陪练、2D 模式都可以完全离线使用。
4. 局域网联机：两台手机连接同一个 Wi-Fi（或一台开热点、另一台连接），房主创建房间，另一台只输入 4 位房间码即可。APK 内置 Java 房间服务器和 UDP 自动发现，不需要电脑，也不需要手动填写 IP。

注意：

- 路由器开启 **AP 隔离** 时，设备之间不能互相发现；关闭 AP 隔离，或改用手动服务器地址。
- 房主 App 需要保持在前台，屏幕可以常亮，但不要锁屏或杀掉进程。
- 这是自签名 APK，不是 Google Play 版本；安装时系统可能提示风险。
- 如果之前在设置里保存过服务器地址，自动发现会被手动地址覆盖；在「安装包 / 自定义联机服务器」里清空即可。

### iPhone / iPad（PWA）

1. 把 `release/NOIR8-PWA.zip` 解压后部署到任意 **HTTPS** 静态站点（GitHub Pages、Netlify、Cloudflare Pages 均可）。
2. 用 Safari 打开该网址，点「分享」→「添加到主屏幕」。
3. 从主屏幕图标启动，首次联网加载完成后即可离线使用单机、练习、AI 和 2D。

联机时，房间服务器也必须能被手机访问；HTTPS 页面需要对应的 `wss://` 服务，局域网 HTTP 页面可以直接连 `http://电脑IP:4173`。

## 玩法

| 操作 | 方式 |
| --- | --- |
| 瞄准 | 移动鼠标；`A` / `D` 或 `←` / `→` 微调 |
| 力度 | 按住鼠标左键或 `Space` 蓄力，松开击球 |
| 击球点 | 拖动右下角白球上的红点，选择高杆、低杆、左塞、右塞 |
| 旋转视角 | 按住鼠标右键拖动；滚轮缩放 |
| 切换视角 | 右上角视角按钮，或按 `R` |
| 辅助线 | 右上角辅助线按钮，或按 `G` |
| 声音 | 右上角声音按钮，或按 `M` |
| 规则 | 右上角问号，或按 `H` |
| 画面设置 | 右上角滑杆按钮，或菜单中的「画面设置」 |

手机和触控屏会自动切换触控 UI：单指在台面拖动瞄准，按住左下角按钮蓄力，右下角拖动白球选择击球点；双指旋转 / 缩放视角。

### 模式

- **双人对战**：本地同屏，两位玩家轮流击球。
- **自由练习**：无回合压力，自由摆球和击球。
- **AI 陪练**：入门、进阶、职业三档；AI 会找目标球、选袋口、处理自由球，并遵守完整 8 球规则。
- **联机房间**：4 位房间码，房主权威同步；挑战者实时插值回放。
- **观战**：输入同一房间码后点「仅观战」，最多 8 名只读观众；不能击球或放置白球。
- **2D 流畅模式**：Canvas 2D 俯视渲染，关闭 WebGL 帧，适合手机和低配设备。

### 8 球规则

- 开球后首个合法落袋的球决定双方花色：全色 1–7 / 花色 9–15。
- 必须先碰己方花色的球；清完己方球后目标为黑 8。
- 合法进球可以继续击球；未进己方球则交换球权。
- 白球落袋、空杆、先碰错球均为犯规，对手获得自由球。
- 提前打进黑 8，或在击打黑 8 时犯规，本局判负；开球时黑 8 意外落袋会重新摆回。

## 截图

| 3D 球房 | 2D 手机模式 |
| --- | --- |
| ![3D 球房](shots/final-menu.png) | ![2D 手机模式](shots/2d-mobile.png) |

| AI 难度 | 观战 |
| --- | --- |
| ![AI 难度](shots/ai-levels.png) | ![观战](shots/spectator-game.png) |

## 源码结构

```text
index.html                    页面结构与 HUD
src/main.js                   入口与依赖装配
src/ui.js                     HUD、旋转控件、弹窗与联机大厅
src/game/PoolGame.js          游戏循环、输入、回合、规则与联机同步
src/game/physics.js           台球物理内核
src/game/ai.js                AI 选球、选袋与击球
src/game/table.js             球桌、球房、灯光、吊灯与粒子
src/game/render2d.js          2D 流畅模式 Canvas 渲染器
src/net/OnlineClient.js       WebSocket 客户端
src/net/OnlineController.js   房间流程与主客机同步
server/roomServer.js          零依赖 WebSocket 房间服务
server.mjs                    生产静态服务 + 房间服务
packaging/android/            Android WebView 壳与内置 Java 房间服务器
packaging/windows/            Electron 桌面壳
tests/                        物理、AI、联机与观战回归脚本
docs/                         构建与发布说明
release/                      可直接下载的小体积产物
```

## 本地运行

需要 Node.js 20 或更新版本。

```bash
npm install
npm run dev
```

开发服务器会同时提供页面和房间服务。构建生产版本：

```bash
npm run build
node server.mjs
```

打开 `http://localhost:4173/`。房间服务只使用 Node.js 内置模块，生产环境不需要 `node_modules`。

也可以直接双击 `start-online.cmd` 启动构建后的版本；只玩单机则双击 `play-offline.cmd` 或 `NOIR8.html`。

## 构建 Windows / Android

完整步骤见 [docs/BUILD.md](docs/BUILD.md)。简要说明：

- **Windows**：`packaging/windows/main.js` 是 Electron 主进程；它启动 `runtime/server.mjs` 并打开本地页面。先把 `dist/`、`server/`、`server.mjs` 放进 `packaging/windows/runtime/`，再用 Electron 打包。仓库不包含 Electron 二进制。
- **Android**：`packaging/android/` 是原生 WebView 壳，内置 `LanRoomServer.java`。参考 `packaging/android/build-apk.ps1`，需要 JDK 17、Android SDK build-tools 35.0.1 和 platform 35。
- **PWA**：`npm run build` 后把 `dist/` 整个目录部署到 HTTPS 静态站点即可。

## 联机说明

### Windows 版

- 房主启动 EXE 后，本地服务器监听 `0.0.0.0:4173`。
- 其他设备打开 `http://房主IP:4173/`，网页版和 Windows 版可以互相加入。
- 公网联机需要对 `4173` 做端口转发，或把 `server.mjs` 部署到有公网地址的服务器。

### Android 版

- 房主 App 在 `8766` 端口提供 WebSocket 房间服务。
- 客户端通过 UDP `8767` 广播查询房间码，收到房主回应后自动连接。
- 只输入 4 位房间码，不需要知道 IP；手动地址只作为自动发现失败时的回退。
- 手机热点也可以使用：一台开热点，另一台连接热点后加入同一个房间码。

### 观战

观战者只接收房主快照，不参与物理和规则判定。房主开始对局后，观战席会自动同步球位、旋转、比分、犯规和结算；观战者也可以在比赛进行中加入。

## 已知限制

- Windows EXE 和 APK 均未使用商业代码签名证书，系统可能显示未知发布者提示。
- Android 局域网发现依赖广播；AP 隔离、部分企业 Wi-Fi 或访客网络会阻止发现。
- 公网联机需要自己部署服务器或配置端口转发；项目不依赖第三方联机平台。
- PWA 的 Service Worker 需要 HTTPS（或 localhost）才能注册；首次离线前必须完整加载一次。
- 这是游戏项目，不包含账号系统、排行榜、匹配大厅或反作弊。

## 发布到 GitHub

大文件不要提交到 Git 历史。仓库只提交源码和小体积 APK / PWA 包；`NOIR8-Windows.zip` 作为 **Release asset** 上传。步骤、命令和大小限制见 [docs/GITHUB_RELEASE.md](docs/GITHUB_RELEASE.md)。

## 许可

代码以 [MIT License](LICENSE) 发布。Three.js、Electron 及其他第三方组件的许可见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。游戏内的微信赞赏码仅用于支持作者，不构成任何付费服务。

---

NOIR 8 · BILLIARD CLUB · 2026
