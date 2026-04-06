/**
 * Preload script — runs in a privileged context before the renderer.
 * Exposes a safe, narrow API via contextBridge so the renderer never
 * touches Node.js or Electron directly.
 */
import { contextBridge, ipcRenderer } from 'electron';
import type { ElectronAPI, ServiceName, TaskStatus, AppSettings } from '../renderer/types';

const api: ElectronAPI = {
  // ── Auth ─────────────────────────────────────────────────────────────────
  startGmailAuth: () => ipcRenderer.invoke('auth:start-gmail'),
  startSlackAuth: () => ipcRenderer.invoke('auth:start-slack'),
  saveClaudeApiKey: (key) => ipcRenderer.invoke('auth:save-claude-key', key),
  getAuthStatus: () => ipcRenderer.invoke('auth:get-status'),
  revokeAuth: (service) => ipcRenderer.invoke('auth:revoke', service),

  // ── Data ─────────────────────────────────────────────────────────────────
  getDashboardData: () => ipcRenderer.invoke('data:get-dashboard'),
  getEmails: (opts) => ipcRenderer.invoke('data:get-emails', opts),
  getSlackMessages: (opts) => ipcRenderer.invoke('data:get-slack', opts),
  getTasks: (opts) => ipcRenderer.invoke('data:get-tasks', opts),
  getCalendarEvents: () => ipcRenderer.invoke('data:get-events'),
  getInsights: () => ipcRenderer.invoke('data:get-insights'),
  getLogs: (opts) => ipcRenderer.invoke('data:get-logs', opts),
  updateTaskStatus: (id, status) => ipcRenderer.invoke('data:update-task-status', id, status),

  // ── Sync ─────────────────────────────────────────────────────────────────
  triggerSync: (service) => ipcRenderer.invoke('sync:trigger', service),
  getSyncStates: () => ipcRenderer.invoke('sync:get-states'),

  // ── Settings ─────────────────────────────────────────────────────────────
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings) => ipcRenderer.invoke('settings:save', settings),

  // ── Event subscriptions ───────────────────────────────────────────────────
  onSyncProgress: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, data: Parameters<typeof cb>[0]) => cb(data);
    ipcRenderer.on('sync-progress', handler);
    return () => ipcRenderer.removeListener('sync-progress', handler);
  },

  onNewInsight: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, data: Parameters<typeof cb>[0]) => cb(data);
    ipcRenderer.on('new-insight', handler);
    return () => ipcRenderer.removeListener('new-insight', handler);
  },

  onNotification: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, data: Parameters<typeof cb>[0]) => cb(data);
    ipcRenderer.on('notification', handler);
    return () => ipcRenderer.removeListener('notification', handler);
  },

  onDataUpdated: (cb) => {
    const handler = (_event: Electron.IpcRendererEvent, data: Parameters<typeof cb>[0]) => cb(data);
    ipcRenderer.on('data-updated', handler);
    return () => ipcRenderer.removeListener('data-updated', handler);
  },
};

contextBridge.exposeInMainWorld('electronAPI', api);
