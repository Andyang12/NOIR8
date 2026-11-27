# 下载文件

这个目录只放可以提交进 Git 的小体积产物。

| 文件 | 平台 | 说明 |
| --- | --- | --- |
| `NOIR8-Android.apk` | Android 7.0+ | 1.2.2，自签名，内置局域网房间服务器 |
| `NOIR8-PWA.zip` | iPhone / iPad / 桌面浏览器 | 解压后部署到 HTTPS 静态站点 |
| `SHA256SUMS.txt` | 校验 | APK、PWA 和 Windows 包的 SHA-256 |

Windows 便携版 `NOIR8-Windows.zip` 约 152 MB，超过 GitHub 普通仓库 100 MB 单文件限制，因此**不在 Git 里**。请到仓库的 **Releases** 页面下载，或使用本地 `release-assets/NOIR8-Windows.zip` 上传 Release。

```text
release-assets/NOIR8-Windows.zip
release-assets/NOIR8-Windows/NOIR8.exe
```

Windows 包解压后必须保留整个文件夹；`NOIR8.exe` 不能单独复制，因为它需要旁边的 `resources/` 和 Electron 运行时。
