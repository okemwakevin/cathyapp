/**
 * Electron main process entry point.
 * Sets up the app lifecycle, creates the main window, registers IPC handlers,
 * and starts the background scheduler.
 */
import { app, Menu, Tray, nativeImage, ipcMain } from 'electron';
import path from 'path';
import { createMainWindow, getMainWindow, showMainWindow } from './window';
import { registerAllIpcHandlers } from './ipc';
import { startScheduler, stopScheduler, runFullSync, setSchedulerWindow } from './scheduler/sync-scheduler';
import { setMainWindow as setNotificationWindow } from './services/notification.service';
import { getDb, closeDb, getConfig } from './database/db';
import { autoUpdater } from 'electron-updater';
import log from 'electron-log';

// ─── Logging setup ────────────────────────────────────────────────────────────

log.transports.file.level = 'info';
log.transports.console.level = 'debug';

// ─── Single instance lock ─────────────────────────────────────────────────────

const gotTheLock = app.requestSingleInstanceLock();
if (!gotTheLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    showMainWindow();
  });
}

// ─── System tray ─────────────────────────────────────────────────────────────

let tray: Tray | null = null;

function createTray(): void {
  // Use a small icon for the system tray
  const iconPath = path.join(
    app.isPackaged ? process.resourcesPath : path.join(__dirname, '../../assets'),
    'icon-tray.png'
  );

  try {
    const icon = nativeImage.createFromPath(iconPath);
    tray = new Tray(icon.isEmpty() ? nativeImage.createEmpty() : icon);
  } catch {
    tray = new Tray(nativeImage.createEmpty());
  }

  tray.setToolTip('CathyApp — AI Personal Assistant');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open CathyApp', click: () => showMainWindow() },
    { type: 'separator' },
    { label: 'Sync Now', click: () => runFullSync() },
    { type: 'separator' },
    { label: 'Quit', click: () => { app.isQuitting = true; app.quit(); } },
  ]));

  tray.on('double-click', () => showMainWindow());
}

// Extend app type for isQuitting
declare module 'electron' {
  interface App {
    isQuitting: boolean;
  }
}
app.isQuitting = false;

// ─── App lifecycle ────────────────────────────────────────────────────────────

app.whenReady().then(async () => {
  // Initialize database
  getDb();

  // Create main window
  const win = createMainWindow();

  // Set window reference for services
  setNotificationWindow(win);
  setSchedulerWindow(win);

  // Register all IPC handlers
  registerAllIpcHandlers();

  // Create system tray
  createTray();

  // Start background scheduler
  const syncInterval = parseInt(getConfig('sync_interval') ?? '15');
  startScheduler(syncInterval);

  // Run initial sync after a short delay to let the window load
  setTimeout(() => runFullSync(), 10_000);

  // Auto-updater (production only)
  if (app.isPackaged) {
    autoUpdater.checkForUpdatesAndNotify().catch(err => {
      log.error('Auto-update error:', err);
    });
  }

  app.on('activate', () => {
    if (!getMainWindow()) createMainWindow();
    else showMainWindow();
  });
});

app.on('window-all-closed', () => {
  // On macOS keep the app running in the tray
  if (process.platform !== 'darwin') {
    if (!app.isQuitting) {
      // Do not quit — stay in system tray on Windows/Linux
    } else {
      app.quit();
    }
  }
});

app.on('before-quit', () => {
  app.isQuitting = true;
  stopScheduler();
  closeDb();
});

// ─── Content Security Policy ──────────────────────────────────────────────────

app.on('web-contents-created', (_event, contents) => {
  contents.on('will-navigate', (event, navigationUrl) => {
    const parsedUrl = new URL(navigationUrl);
    // Only allow navigation to localhost in dev
    if (process.env.NODE_ENV !== 'production') {
      if (!['localhost', '127.0.0.1'].includes(parsedUrl.hostname)) {
        event.preventDefault();
      }
    } else {
      event.preventDefault();
    }
  });
});
