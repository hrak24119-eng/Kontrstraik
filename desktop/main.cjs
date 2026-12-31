'use strict';

const { app, BrowserWindow, dialog } = require('electron');
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const path = require('path');

let mainWindow = null;
let serverProcess = null;

function findFreePort(preferred = 3000) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => {
      const fallback = net.createServer();
      fallback.listen(0, '127.0.0.1', () => {
        const { port } = fallback.address();
        fallback.close(() => resolve(port));
      });
    });
    probe.listen(preferred, '127.0.0.1', () => {
      probe.close(() => resolve(preferred));
    });
  });
}

function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const attempt = () => {
      const req = http.get(`${url}/api/health`, (res) => {
        res.resume();
        if (res.statusCode === 200) {
          resolve();
        } else {
          retry();
        }
      });
      req.on('error', retry);
      req.setTimeout(1000, () => {
        req.destroy();
        retry();
      });
    };

    const retry = () => {
      if (Date.now() - start >= timeoutMs) {
        reject(new Error('Таймаут запуска встроенного игрового сервера.'));
      } else {
        setTimeout(attempt, 200);
      }
    };

    attempt();
  });
}

function startEmbeddedServer(port) {
  const appRoot = app.isPackaged ? process.resourcesPath : path.resolve(__dirname, '..');
  const candidates = [
    path.join(appRoot, 'server.cjs'),
    path.join(appRoot, 'desktop', 'server.cjs'),
    path.join(appRoot, 'server.js'),
  ];
  const serverEntry = candidates.find((p) => fs.existsSync(p)) || candidates[0];
  const distPath = path.join(appRoot, 'dist');

  const env = {
    ...process.env,
    NODE_ENV: 'production',
    PORT: String(port),
    HOST: '127.0.0.1',
    DIST_PATH: distPath,
    ELECTRON_RUN_AS_NODE: '1',
  };

  serverProcess = spawn(process.execPath, [serverEntry], {
    cwd: appRoot,
    env,
    stdio: 'pipe',
  });

  serverProcess.stderr.on('data', (chunk) => {
    process.stderr.write(chunk);
  });
}

async function createWindow() {
  const port = await findFreePort(3000);
  const url = `http://127.0.0.1:${port}`;
  startEmbeddedServer(port);
  await waitForServer(url);

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    backgroundColor: '#0d1117',
    title: 'STRIKEPOINT',
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  mainWindow.setAspectRatio(16 / 9);
  await mainWindow.loadURL(url);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

function stopEmbeddedServer() {
  if (serverProcess && !serverProcess.killed) {
    serverProcess.kill();
    serverProcess = null;
  }
}

app.whenReady().then(() => {
  createWindow().catch((err) => {
    dialog.showErrorBox('STRIKEPOINT — ошибка запуска', String(err && err.message ? err.message : err));
    app.quit();
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow().catch((err) => {
        dialog.showErrorBox('STRIKEPOINT — ошибка запуска', String(err && err.message ? err.message : err));
      });
    }
  });
});

app.on('window-all-closed', () => {
  stopEmbeddedServer();
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

app.on('before-quit', stopEmbeddedServer);
