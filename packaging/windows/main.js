const { app, BrowserWindow, Menu, dialog, shell } = require('electron');
const { spawn } = require('node:child_process');
const path = require('node:path');
const http = require('node:http');

const PORT = 4173;
const BASE_URL = `http://127.0.0.1:${PORT}/`;
let serverProcess = null;
let mainWindow = null;
let quitting = false;
let serverReady = false;

app.setName('NOIR 8');
app.setAppUserModelId('com.noir8.pool');

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return;
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.focus();
  });
}

function stopServer() {
  if (!serverProcess) return;
  serverProcess.kill();
  serverProcess = null;
}

function showFatal(message) {
  dialog.showErrorBox('NOIR 8 无法启动', message);
  quitting = true;
  stopServer();
  app.quit();
}

function startServer() {
  const serverPath = path.join(__dirname, 'runtime', 'server.mjs');
  serverProcess = spawn(process.execPath, [serverPath], {
    cwd: path.join(__dirname, 'runtime'),
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      PORT: String(PORT),
      HOST: '0.0.0.0',
    },
    stdio: 'ignore',
    windowsHide: true,
  });
  serverProcess.on('exit', (code) => {
    if (quitting) return;
    if (!serverReady) {
      showFatal(`本地服务器启动失败（端口 ${PORT} 可能被占用）。\n请关闭其他 NOIR 8 服务窗口后重试。`);
      return;
    }
    showFatal('本地服务器意外退出，请重新启动游戏。');
  });
  serverProcess.on('error', (error) => {
    if (quitting) return;
    showFatal(`无法启动本地服务器：${error.message}`);
  });
}

function waitForServer(timeoutMs = 15000) {
  const started = Date.now();
  return new Promise((resolve) => {
    const probe = () => {
      if (quitting) return resolve(false);
      const request = http.get(BASE_URL, (response) => {
        response.resume();
        if (response.statusCode === 200) {
          serverReady = true;
          resolve(true);
          return;
        }
        retry();
      });
      request.on('error', retry);
      request.setTimeout(1000, () => {
        request.destroy();
        retry();
      });
    };
    const retry = () => {
      if (Date.now() - started > timeoutMs) {
        resolve(false);
        return;
      }
      setTimeout(probe, 180);
    };
    probe();
  });
}

async function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1480,
    height: 940,
    minWidth: 1050,
    minHeight: 680,
    show: false,
    backgroundColor: '#050606',
    autoHideMenuBar: true,
    title: 'NOIR 8 · 午夜台球',
    icon: path.join(__dirname, 'icon.png'),
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      backgroundThrottling: false,
    },
  });

  Menu.setApplicationMenu(null);
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url) && !url.startsWith(BASE_URL)) {
      shell.openExternal(url);
    }
    return { action: 'deny' };
  });
  mainWindow.webContents.on('did-fail-load', () => {
    showFatal('游戏页面加载失败，请重新启动。');
  });
  mainWindow.once('ready-to-show', () => {
    mainWindow.show();
    mainWindow.focus();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });

  try {
    await mainWindow.loadURL(BASE_URL);
  } catch {
    showFatal('无法打开本地游戏页面。');
  }
}

if (gotLock) {
  app.whenReady().then(async () => {
    startServer();
    const ready = await waitForServer();
    if (!ready) {
      showFatal(`本地服务器没有在 15 秒内就绪。\n端口 ${PORT} 可能被占用，或 Windows 防火墙阻止了启动。`);
      return;
    }
    await createWindow();
  });

  app.on('window-all-closed', () => {
    quitting = true;
    stopServer();
    app.quit();
  });

  app.on('before-quit', () => {
    quitting = true;
    stopServer();
  });
}
