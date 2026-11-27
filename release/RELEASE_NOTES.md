# NOIR 8 v1.2.2

午夜台球，一局开始。

## 这次更新

- **AI 陪练**：入门 / 进阶 / 职业三档，会自己找目标球、选择袋口、计算切角与力度，并处理自由球。
- **更真实的袋口**：角袋半径收紧到 `0.053`，中袋收紧到 `0.049`；3D 台呢开孔和 2D 袋口同步缩小。
- **Android 局域网联机**：APK 内置 Java WebSocket 房间服务器，两台手机在同一个 Wi-Fi 下只输入 4 位房间码即可，不需要电脑或手动 IP。
- **UDP 自动发现**：客户端广播房间码，房主 App 回应地址；支持手机热点，失败时可回退到手动服务器。
- **观战模式**：最多 8 名只读观众，可在开局前或比赛中加入，自动同步 3D / 2D 画面。
- **2D 流畅模式**：Canvas 2D 俯视渲染，关闭 WebGL 帧；手机竖屏时自动旋转球桌并压缩比分栏。
- **Windows 便携版**：Electron 窗口 + 本地房间服务器，保留完整 3D 球房、触控 / 鼠标输入和微信赞赏入口。
- **PWA**：可添加到 iPhone / iPad 主屏幕，首次 HTTPS 加载后可离线单机。

## 下载

| 平台 | 文件 | 大小 |
| --- | --- | --- |
| Android | `NOIR8-Android.apk` | 约 452 KB |
| Windows | `NOIR8-Windows.zip` | 约 152 MB |
| iPhone / 静态站 | `NOIR8-PWA.zip` | 约 519 KB |

Windows 包解压后运行 `启动 NOIR8.cmd` 或 `NOIR8.exe`，不要只复制 EXE。

## 安装提示

- Android 需要允许「安装未知来源应用」；这是自签名包，不上架 Google Play。
- Windows 未购买代码签名证书，SmartScreen 可能提示「更多信息 → 仍要运行」。
- 局域网联机要求设备在同一网段；路由器开启 AP 隔离时无法自动发现。
- 房主手机 / 电脑需要保持游戏运行；联机服务器是房主权威模式。
- PWA 必须从 HTTPS 地址首次打开，Service Worker 才能缓存离线资源。

## 校验

`SHA256SUMS.txt` 包含三个产物的 SHA-256。Windows 可用：

```powershell
Get-FileHash .\NOIR8-Windows.zip -Algorithm SHA256
```

## 已知限制

- 没有账号、排行榜、匹配大厅或反作弊。
- 公网联机需要自行部署 `server.mjs` 或配置端口转发。
- Windows EXE 与 APK 均未使用商业证书签名。
- APK 的局域网发现未在所有路由器和企业 Wi-Fi 上验证。

## 许可

MIT License。第三方组件许可见仓库根目录 `THIRD_PARTY_NOTICES.md`。
