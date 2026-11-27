# Windows 桌面壳

这是 NOIR 8 的 Electron 主进程源码，不是完整的 Electron 运行时。

- `main.js`：启动本地 `runtime/server.mjs`，等待端口 `4173` 就绪，再打开 `http://127.0.0.1:4173/`。
- `app-package.json`：打包时复制成 `app/package.json`，版本与发布版本保持一致。
- `icon.png` / `icon.ico`：窗口和 EXE 图标。
- `runtime/`：构建时生成，包含 `server.mjs`、`server/`、`dist/`、`NOIR8.html`，不提交。

构建步骤见仓库根目录的 [docs/BUILD.md](../../docs/BUILD.md#windows-便携版)。

发布包中必须保留整个 `NOIR8-Windows` 文件夹；`NOIR8.exe` 不能单独复制，因为它依赖旁边的 `resources/` 和 Electron 运行时。
