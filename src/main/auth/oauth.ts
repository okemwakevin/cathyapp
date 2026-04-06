/**
 * OAuth2 flow manager.
 * Opens the system browser, starts a temporary localhost HTTP server to capture
 * the authorization code, then exchanges it for tokens.
 */
import http from 'http';
import url from 'url';
import net from 'net';
import { shell } from 'electron';
import { google } from 'googleapis';
import { storeTokens, getTokens, isTokenExpired } from './token-store';
import { getApiKey } from './token-store';
import type { AuthTokens } from '../../renderer/types';
import { appendLog } from '../database/db';

const REDIRECT_HOST = '127.0.0.1';

// ─── Utilities ────────────────────────────────────────────────────────────────

async function findFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, REDIRECT_HOST, () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') { srv.close(); return reject(new Error('No address')); }
      const port = addr.port;
      srv.close(() => resolve(port));
    });
  });
}

function waitForAuthCode(port: number, state: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const parsed = url.parse(req.url ?? '', true);
      const { code, state: returnedState, error } = parsed.query;

      res.writeHead(200, { 'Content-Type': 'text/html' });
      res.end(`
        <html><body style="font-family:sans-serif;text-align:center;padding:40px">
          <h2>✅ Authorization Complete</h2>
          <p>You can close this tab and return to CathyApp.</p>
          <script>window.close();</script>
        </body></html>
      `);
      server.close();

      if (error) return reject(new Error(`OAuth error: ${error}`));
      if (returnedState !== state) return reject(new Error('OAuth state mismatch — possible CSRF'));
      if (!code || typeof code !== 'string') return reject(new Error('No authorization code received'));
      resolve(code);
    });

    server.on('error', reject);
    server.listen(port, REDIRECT_HOST);

    // Timeout after 5 minutes
    setTimeout(() => {
      server.close();
      reject(new Error('OAuth timeout: user did not complete authorization within 5 minutes'));
    }, 5 * 60 * 1000);
  });
}

function generateState(): string {
  const chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  return Array.from({ length: 32 }, () => chars[Math.floor(Math.random() * chars.length)]).join('');
}

// ─── Google OAuth ──────────────────────────────────────────────────────────────

const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/gmail.readonly',
  'https://www.googleapis.com/auth/gmail.labels',
  'https://www.googleapis.com/auth/gmail.modify',
  'https://www.googleapis.com/auth/calendar',
  'https://www.googleapis.com/auth/calendar.events',
  'openid',
  'email',
  'profile',
];

export async function startGoogleOAuth(): Promise<{ success: boolean; error?: string }> {
  const clientId = getApiKey('GOOGLE_CLIENT_ID') ?? process.env.GOOGLE_CLIENT_ID;
  const clientSecret = getApiKey('GOOGLE_CLIENT_SECRET') ?? process.env.GOOGLE_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return { success: false, error: 'Google OAuth credentials not configured. Please set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET.' };
  }

  try {
    const port = await findFreePort();
    const redirectUri = `http://${REDIRECT_HOST}:${port}/callback`;
    const state = generateState();

    const oAuth2Client = new google.auth.OAuth2(clientId, clientSecret, redirectUri);
    const authUrl = oAuth2Client.generateAuthUrl({
      access_type: 'offline',
      scope: GOOGLE_SCOPES,
      state,
      prompt: 'consent', // force refresh_token return
    });

    await shell.openExternal(authUrl);
    const code = await waitForAuthCode(port, state);
    const { tokens } = await oAuth2Client.getToken(code);

    if (!tokens.access_token) throw new Error('No access token in response');

    const authTokens: AuthTokens = {
      accessToken: tokens.access_token,
      refreshToken: tokens.refresh_token ?? undefined,
      expiresAt: tokens.expiry_date ?? undefined,
      scope: tokens.scope ?? undefined,
    };

    storeTokens('google', authTokens);
    appendLog({ level: 'info', category: 'auth', message: 'Google OAuth completed successfully' });
    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appendLog({ level: 'error', category: 'auth', message: `Google OAuth failed: ${message}` });
    return { success: false, error: message };
  }
}

export async function getGoogleOAuthClient() {
  const clientId = getApiKey('GOOGLE_CLIENT_ID') ?? process.env.GOOGLE_CLIENT_ID;
  const clientSecret = getApiKey('GOOGLE_CLIENT_SECRET') ?? process.env.GOOGLE_CLIENT_SECRET;
  const tokens = getTokens('google');

  if (!clientId || !clientSecret || !tokens) return null;

  const oAuth2Client = new google.auth.OAuth2(clientId, clientSecret);
  oAuth2Client.setCredentials({
    access_token: tokens.accessToken,
    refresh_token: tokens.refreshToken,
    expiry_date: tokens.expiresAt,
  });

  // Auto-refresh if needed
  if (isTokenExpired(tokens) && tokens.refreshToken) {
    const { credentials } = await oAuth2Client.refreshAccessToken();
    storeTokens('google', {
      accessToken: credentials.access_token!,
      refreshToken: credentials.refresh_token ?? tokens.refreshToken,
      expiresAt: credentials.expiry_date ?? undefined,
      scope: credentials.scope ?? tokens.scope,
    });
    oAuth2Client.setCredentials(credentials);
  }

  return oAuth2Client;
}

// ─── Slack OAuth ───────────────────────────────────────────────────────────────

const SLACK_SCOPES = [
  'channels:read', 'channels:history',
  'groups:read', 'groups:history',
  'im:read', 'im:history',
  'mpim:read', 'mpim:history',
  'users:read', 'team:read',
].join(',');

export async function startSlackOAuth(): Promise<{ success: boolean; error?: string }> {
  const clientId = getApiKey('SLACK_CLIENT_ID') ?? process.env.SLACK_CLIENT_ID;
  const clientSecret = getApiKey('SLACK_CLIENT_SECRET') ?? process.env.SLACK_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    return { success: false, error: 'Slack OAuth credentials not configured. Please set SLACK_CLIENT_ID and SLACK_CLIENT_SECRET.' };
  }

  try {
    const port = await findFreePort();
    const redirectUri = `http://${REDIRECT_HOST}:${port}/callback`;
    const state = generateState();

    const authUrl = `https://slack.com/oauth/v2/authorize?` +
      `client_id=${encodeURIComponent(clientId)}` +
      `&scope=${encodeURIComponent(SLACK_SCOPES)}` +
      `&redirect_uri=${encodeURIComponent(redirectUri)}` +
      `&state=${state}`;

    await shell.openExternal(authUrl);
    const code = await waitForAuthCode(port, state);

    // Exchange code for token
    const resp = await fetch('https://slack.com/api/oauth.v2.access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
    });
    const data = await resp.json() as { ok: boolean; access_token?: string; error?: string };

    if (!data.ok || !data.access_token) {
      throw new Error(`Slack token exchange failed: ${data.error ?? 'unknown'}`);
    }

    storeTokens('slack', { accessToken: data.access_token });
    appendLog({ level: 'info', category: 'auth', message: 'Slack OAuth completed successfully' });
    return { success: true };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    appendLog({ level: 'error', category: 'auth', message: `Slack OAuth failed: ${message}` });
    return { success: false, error: message };
  }
}
