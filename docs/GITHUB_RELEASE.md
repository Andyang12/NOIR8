# 发布到 GitHub

这个目录已经按「源码进 Git，超大二进制进 Releases」的方式整理好，可以直接建仓库并推送。

## 先理解大小限制

GitHub 普通 Git 仓库：

- **单文件超过 100 MB 会被拒绝**；`NOIR8.exe` 约 250 MB，`NOIR8-Windows.zip` 约 152 MB，都不能直接提交。
- 仓库建议控制在 1 GB 以内；本项目源码、截图、APK、PWA 包合计约 14 MB。
- Git LFS 可以存大文件，但会占用 LFS 配额，而且克隆时必须安装 LFS，不如 Release 直接。

GitHub Releases：

- 单个 release asset 最大 **2 GB**，足够放 `NOIR8-Windows.zip`。
- Release 资产不进入 Git 历史，下载链接稳定，适合 EXE / ZIP / APK。

因此本仓库的结构是：

```text
release/NOIR8-Android.apk      约 452 KB，提交进 Git
release/NOIR8-PWA.zip          约 519 KB，提交进 Git
release/NOIR8-Windows.zip      约 152 MB，只在本地 release-assets/，上传 Release，不提交
release-assets/NOIR8-Windows/  完整便携目录，含 NOIR8.exe，不提交
```

`.gitignore` 已排除 `release-assets/`、`NOIR8.exe`、`NOIR8-Windows/` 和 `NOIR8-Windows.zip`。

## 1. 建本地仓库

在 `NOIR8-GitHub` 目录中：

```bash
git init
git add .
git commit -m "NOIR 8 v1.2.2: 3D/2D pool, AI, online rooms and spectators"
git branch -M main
```

确认没有大文件：

```bash
git ls-files -z | xargs -0 ls -lh | sort -k5 -h | tail -10
```

如果你在 Windows PowerShell 中没有 `xargs`，用：

```powershell
git ls-files | ForEach-Object { Get-Item $_ } |
  Sort-Object Length -Descending |
  Select-Object -First 10 FullName, Length
```

如果看到 `NOIR8-Windows.zip` 或 250 MB 的 `NOIR8.exe`，说明 `.gitignore` 没有生效；执行 `git rm --cached <文件>` 后再提交。不要用 `git add -f` 强行加入。

## 2. 创建 GitHub 仓库并推送

在 GitHub 网页新建空仓库（不要勾选 README / .gitignore / license），然后：

```bash
git remote add origin https://github.com/<你的用户名>/NOIR8.git
git push -u origin main
```

如果使用 SSH，把地址换成 `git@github.com:<你的用户名>/NOIR8.git`。

## 3. 创建 Release 并上传 Windows 包

先确认本地的 `release-assets/NOIR8-Windows.zip` 存在：

```powershell
Get-Item release-assets\NOIR8-Windows.zip | Select-Object FullName, Length
```

### 使用 GitHub CLI（推荐）

```bash
gh release create v1.2.2 \
  release/NOIR8-Android.apk \
  release/NOIR8-PWA.zip \
  release-assets/NOIR8-Windows.zip \
  --repo <你的用户名>/NOIR8 \
  --title "NOIR 8 v1.2.2" \
  --notes-file release/RELEASE_NOTES.md
```

### 使用网页

1. 打开仓库的 **Releases** → **Draft a new release**。
2. Tag 填 `v1.2.2`，标题填 `NOIR 8 v1.2.2`。
3. 上传三个文件：
   - `release/NOIR8-Android.apk`
   - `release/NOIR8-PWA.zip`
   - `release-assets/NOIR8-Windows.zip`
4. 描述复制 `release/RELEASE_NOTES.md`。
5. 发布。

发布后，README 里的「Releases」下载入口就能拿到 Windows 包；APK 同时也在仓库里，方便直接下载。

## 4. 校验文件

生成 SHA-256：

```powershell
Get-FileHash release\NOIR8-Android.apk -Algorithm SHA256
Get-FileHash release\NOIR8-PWA.zip -Algorithm SHA256
Get-FileHash release-assets\NOIR8-Windows.zip -Algorithm SHA256
```

把输出写进 `release/SHA256SUMS.txt`，并附在 Release 描述里。下载者可以核对：

```powershell
Get-FileHash .\NOIR8-Windows.zip -Algorithm SHA256
```

## 5. 可选：GitHub Pages 部署 PWA

仓库的 `dist/` 是完整静态站点，可以直接部署：

1. 仓库 **Settings → Pages**。
2. Source 选择 **GitHub Actions** 或 **Deploy from a branch**。
3. 如果使用分支部署，把 `dist/` 作为站点根目录（或把 `dist` 内容推到 `gh-pages` 分支）。
4. 用手机 Safari 打开 Pages 的 HTTPS 地址，添加到主屏幕。

注意：PWA 联机需要 `wss://` 房间服务器；GitHub Pages 只托管静态文件，不提供 WebSocket 房间服务。

## 6. 如果已经误提交了大文件

GitHub 拒绝 push 后，历史里仍然留着大对象。最省事的修复：

```bash
git rm --cached NOIR8-Windows.zip
git commit -m "Remove large release asset from Git"
```

如果大文件已经进入历史，需要 `git filter-repo` 或 BFG 清理，再强制推送；这属于破坏性操作，先备份 `.git` 和源码目录。

## 发布检查清单

- [ ] `git ls-files` 中没有 `release-assets/`、`NOIR8-Windows/`、`NOIR8.exe`、`NOIR8-Windows.zip`
- [ ] `release/NOIR8-Android.apk` 可以安装，版本为 `1.2.2`
- [ ] Release 中已上传 `NOIR8-Windows.zip`
- [ ] `README.md` 的下载说明与实际 Release 文件名一致
- [ ] `release/SHA256SUMS.txt` 已更新
- [ ] 没有把 `noir8-release.keystore`、`node_modules/` 或 Android SDK 提交
