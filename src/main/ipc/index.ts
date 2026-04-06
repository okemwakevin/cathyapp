import { ipcMain } from 'electron';
import { registerAuthHandlers } from './auth.ipc';
import { registerDataHandlers } from './data.ipc';
import { registerSyncHandlers } from './sync.ipc';

export function registerAllIpcHandlers(): void {
  registerAuthHandlers();
  registerDataHandlers();
  registerSyncHandlers();
}
