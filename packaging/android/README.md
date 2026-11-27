# Android WebView 壳

这不是 Gradle 工程，而是一个手工构建的最小 Android 工程：`aapt2` 编译资源，`javac` 编译 Java，`d8` 生成 dex，`apksigner` 签名。

- `MainActivity.java`：全屏 WebView、加载 `127.0.0.1:8765` 的本地页面；启动 `LanRoomServer`；通过 `NoirNative` JS Bridge 暴露 `getWsUrl()`、`getLanUrl()`、`findRoomHost(roomCode)`。
- `LocalAssetServer.java`：只绑定本机回环地址的静态资源服务器，避免 Android WebView 直接用 `file://` 时的跨域限制。
- `LanRoomServer.java`：零第三方依赖的 RFC6455 WebSocket 房间服务，包含房主/挑战者/最多 8 名观战者，以及 UDP `8767` 房间发现。
- `assets/NOIR8.html`：构建时从仓库根目录复制进来的单文件游戏。
- `res/`：图标、应用名和全屏主题。

## 构建

前置：JDK 17、Android SDK build-tools 35.0.1、platform 35、Python 3。

```powershell
# 仓库根目录
npm run build
Copy-Item NOIR8.html packaging\android\assets\NOIR8.html -Force

$env:ANDROID_SDK_ROOT = "C:\Android\Sdk"
powershell -ExecutionPolicy Bypass -File packaging\android\build-apk.ps1
```

脚本默认输出 `packaging/android/NOIR8-Android.apk`。首次构建会自动生成 `noir8-release.keystore`，密码仅用于本地自签名；**不要把 keystore 提交到 Git**，正式发布请换成自己的密钥。

## 版本

当前发布版 `versionName=1.2.2`、`versionCode=5`，包名 `com.noir8.pool`，minSdk 24、targetSdk 35。修改版本时同步 `AndroidManifest.xml` 和构建参数。

## 局域网说明

房主 App 监听 TCP `8766`（WebSocket）和 UDP `8767`（发现）。客户端只输入 4 位房间码；发现失败时，可以在「安装包 / 自定义联机服务器」里填写房主地址作为回退。两台设备必须在同一网段，且路由器不能开启 AP 隔离。
