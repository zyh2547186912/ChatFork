const { app, BrowserWindow } = require('electron');
const path = require('path');

let mainWindow = null;
const PORT = 3388;

// Resolve web static dir for the express server
// In dev: web/dist relative to project root
// Packaged: extraResources/web
const isPackaged = app.isPackaged;
const webDir = isPackaged
  ? path.join(process.resourcesPath, 'web')
  : path.join(__dirname, '..', 'web', 'dist');

// Tell the server where static files are
process.env.CHATFORK_STATIC_DIR = webDir;
process.env.CHATFORK_NO_OPEN = '1';

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    title: 'ChatFork',
    backgroundColor: '#0a0a1a',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  mainWindow.loadURL(`http://localhost:${PORT}`);

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.whenReady().then(async () => {
  // Start Express server in the same process
  require(path.join(__dirname, '..', 'dist', 'server.cjs'));

  // Give server a moment to bind
  await new Promise(r => setTimeout(r, 800));
  createWindow();
});

app.on('window-all-closed', () => {
  app.quit();
});

app.on('activate', () => {
  if (mainWindow === null) {
    createWindow();
  }
});
