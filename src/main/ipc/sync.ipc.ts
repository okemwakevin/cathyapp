import { ipcMain } from 'electron';
import { runFullSync } from '../scheduler/sync-scheduler';
import { getSyncState } from '../database/db';
import type { ServiceName } from '../../renderer/types';

export function registerSyncHandlers(): void {
  ipcMain.handle('sync:trigger', async (_event, service?: ServiceName) => {
    const services = service ? [service] : undefined;
    return runFullSync(services);
  });

  ipcMain.handle('sync:get-states', async () => {
    const services: ServiceName[] = ['gmail', 'slack', 'calendar'];
    return Object.fromEntries(services.map(s => [s, getSyncState(s)]));
  });
}
