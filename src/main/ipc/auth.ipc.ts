import { ipcMain } from 'electron';
import { startGoogleOAuth, startSlackOAuth } from '../auth/oauth';
import {
  storeApiKey, getApiKey, deleteApiKey, deleteTokens, hasTokens
} from '../auth/token-store';
import { resetClient } from '../services/claude.service';
import type { AuthStatus } from '../../renderer/types';

export function registerAuthHandlers(): void {
  // ── Gmail / Google OAuth ───────────────────────────────────────────────
  ipcMain.handle('auth:start-gmail', async () => {
    return startGoogleOAuth();
  });

  // ── Slack OAuth ────────────────────────────────────────────────────────
  ipcMain.handle('auth:start-slack', async () => {
    return startSlackOAuth();
  });

  // ── Claude API Key ─────────────────────────────────────────────────────
  ipcMain.handle('auth:save-claude-key', async (_event, key: string) => {
    try {
      if (!key || typeof key !== 'string' || key.trim().length < 10) {
        return { success: false, error: 'Invalid API key format' };
      }
      storeApiKey('anthropic', key.trim());
      resetClient(); // Force new client with new key
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  // ── Save OAuth credentials for Google/Slack (entered manually) ─────────
  ipcMain.handle('auth:save-google-credentials', async (_event, clientId: string, clientSecret: string) => {
    try {
      storeApiKey('GOOGLE_CLIENT_ID', clientId.trim());
      storeApiKey('GOOGLE_CLIENT_SECRET', clientSecret.trim());
      return { success: true };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  });

  ipcMain.handle('auth:save-slack-credentials', async (_event, clientId: string, clientSecret: string) => {
    try {
      storeApiKey('SLACK_CLIENT_ID', clientId.trim());
      storeApiKey('SLACK_CLIENT_SECRET', clientSecret.trim());
      return { success: true };
    } catch (err) {
      return { success: false, error: String(err) };
    }
  });

  // ── Auth status ────────────────────────────────────────────────────────
  ipcMain.handle('auth:get-status', async (): Promise<AuthStatus> => {
    const hasGoogle = hasTokens('google');
    return {
      claude: !!(getApiKey('anthropic') ?? process.env.ANTHROPIC_API_KEY),
      gmail: hasGoogle,
      slack: hasTokens('slack'),
      calendar: hasGoogle,
    };
  });

  // ── Revoke auth ────────────────────────────────────────────────────────
  ipcMain.handle('auth:revoke', async (_event, service: 'gmail' | 'slack' | 'claude') => {
    switch (service) {
      case 'gmail':
        deleteTokens('google');
        break;
      case 'slack':
        deleteTokens('slack');
        break;
      case 'claude':
        deleteApiKey('anthropic');
        resetClient();
        break;
    }
  });
}
