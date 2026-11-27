# 构建说明

本文说明如何从源码构建网页版、Windows 便携版和 Android APK。只想游玩的话不需要构建，直接下载 `release/` 里的 APK，或从 Releases 下载 Windows 包即可。

## 环境

- Node.js 20.19+ 或更新版本（本项目在 Node 24 上验证）
- npm 或 pnpm
- Windows 打包：Windows 10/11 x64，Electron 45
- Android 打包：JDK 17、Android SDK build-tools 35.0.1、platform 35
- Android 构建脚本额外使用 Python 3 把 `classes.dex` 写入 APK

## 网页版

```bash
npm install
npm run dev
```

开发服务器地址以终端输出为准，默认端口 `5173`，同时挂载 `/ws` 房间服务。

生产构建：

```bash
npm run build
```

产物：

```text
dist/                 静态站点（含 manifest、Service Worker、图标）
NOIR8.html            单文件离线版
```

运行生产服务器：

```bash
node server.mjs
```

打开 `http://localhost:4173/`。服务器是零运行时依赖的，只需要 Node.js。

只跑物理回归测试：

```bash
npm test
```

浏览器联机 / AI / PWA 测试需要本机安装 Microsoft Edge 和 Playwright，通常只在开发机上运行，不放进 GitHub Actions。

## Windows 便携版

`packaging/windows/` 是 Electron 主进程源码。它的目录约定：

```text
packaging/windows/
├─ main.js                 Electron 主进程
├─ app-package.json        复制为 app/package.json 使用
├─ icon.png / icon.ico
└─ runtime/                构建时生成，不提交
   ├─ server.mjs
   ├─ server/
   ├─ dist/
   └─ NOIR8.html
```

`main.js` 会启动 `runtime/server.mjs`（端口 `4173`），等待 `http://127.0.0.1:4173/` 可访问，然后打开窗口。

### 组装 app 目录

在仓库根目录执行：

```powershell
npm install
npm run build

$app = "build\windows\app"
Remove-Item $app -Recurse -Force -ErrorAction SilentlyContinue
New-Item -ItemType Directory -Path "$app\runtime" -Force | Out-Null

Copy-Item packaging\windows\main.js $app
Copy-Item packaging\windows\icon.png $app
Copy-Item packaging\windows\icon.ico $app
Copy-Item packaging\windows\app-package.json "$app\package.json"

Copy-Item dist "$app\runtime\dist" -Recurse
Copy-Item server "$app\runtime\server" -Recurse
Copy-Item server.mjs "$app\runtime\server.mjs"
Copy-Item NOIR8.html "$app\runtime\NOIR8.html"
```

### 用 Electron Packager 打包

```powershell
npx @electron/packager $app NOIR8-Windows `
  --platform=win32 `
  --arch=x64 `
  --electron-version=45.1.0 `
  --name=NOIR8 `
  --overwrite `
  --asar
```

产物在 `NOIR8-Windows\`，双击 `NOIR8.exe`。首次运行前需要把 `app-package.json` 的版本改成与发布版本一致；当前发布版为 `1.2.2`。

也可以使用 electron-builder 的 portable target，但本仓库没有把 Electron 二进制提交进 Git；构建机会自行下载约 100 MB 的 Electron。

### 运行注意事项

在普通资源管理器里双击即可。若从已经设置了 `ELECTRON_RUN_AS_NODE=1` 的终端启动，Electron 会把自己当成 Node，窗口不会出现；发布包里的 `启动 NOIR8.cmd` 会先清除该变量：

```bat
@echo off
set ELECTRON_RUN_AS_NODE=
start "" "%~dp0NOIR8.exe"
```

## Android APK

`packaging/android/` 是一个不使用 Gradle 的最小 WebView 工程：

```text
packaging/android/
├─ AndroidManifest.xml
├─ assets/NOIR8.html              打包进 APK 的游戏
├─ res/                           图标、字符串、主题
├─ src/com/noir8/pool/
│  ├─ MainActivity.java           WebView、JS Bridge、启动房间服务器
│  ├─ LocalAssetServer.java       本地静态资源 HTTP 服务（127.0.0.1:8765）
│  └─ LanRoomServer.java          APK 内置 WebSocket 房间服务 + UDP 发现
└─ build-apk.ps1                  参考构建脚本
```

### 准备

1. 安装 JDK 17，并确保 `javac`、`jar`、`keytool` 在 `PATH` 中。
2. 安装 Android SDK command-line tools。
3. 通过 `sdkmanager` 安装：

```bash
sdkmanager "platforms;android-35" "build-tools;35.0.1"
```

4. 设置环境变量：

```powershell
$env:ANDROID_SDK_ROOT = "C:\Android\Sdk"
```

### 构建

```powershell
# 先构建最新网页，并同步到 APK 的 assets
npm run build
Copy-Item NOIR8.html packaging\android\assets\NOIR8.html -Force

# 构建并签名（首次会生成自签名 keystore）
powershell -ExecutionPolicy Bypass -File packaging\android\build-apk.ps1 `
  -AndroidSdk $env:ANDROID_SDK_ROOT `
  -BuildToolsVersion 35.0.1 `
  -Platform android-35 `
  -VersionCode 5 `
  -VersionName 1.2.2
```

产物默认是 `packaging/android/NOIR8-Android.apk`。

`build-apk.ps1` 需要 Python 3；它用 Python 标准库把 `classes.dex` 写进由 `aapt2` 生成的 APK。脚本会在缺少 keystore 时生成一个仅供本地测试的自签名证书；正式发布请使用自己的 keystore，并妥善保管，不要提交到仓库。

### 手动验证

```powershell
# 查看包名、版本、权限
aapt2 dump badging packaging\android\NOIR8-Android.apk

# 校验签名
apksigner verify --verbose packaging\android\NOIR8-Android.apk
```

APK 内置服务器监听 `8766`，UDP 发现监听 `8767`；需要在同一局域网内测试，且路由器不能开启 AP 隔离。

## PWA

`npm run build` 后，把 `dist/` 整个目录上传到 HTTPS 静态站点即可。Service Worker 只在 HTTPS 或 localhost 下注册；不要只上传 `index.html`，`sw.js`、`manifest.webmanifest` 和 `icons/` 也必须存在。

## 发布前检查

```bash
npm test
npm run build
node tests/production-check.mjs
```

再确认：

- `dist/index.html` 与根目录 `NOIR8.html` 都存在；
- APK 的 `assets/NOIR8.html` 是最新构建；
- Windows `runtime/NOIR8.html` 是最新构建；
- 没有把 `node_modules/`、Android SDK、Electron 或 `release-assets/` 提交进 Git。
