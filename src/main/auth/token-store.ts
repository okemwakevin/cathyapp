/**
 * Secure token storage using Electron's safeStorage API (DPAPI on Windows,
 * Keychain on macOS, libsecret on Linux). Falls back to a local encrypted
 * file when safeStorage is unavailable.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { app, safeStorage } from 'electron';
import type { AuthTokens } from '../../renderer/types';

const STORE_FILE = () => path.join(app.getPath('userData'), 'secure-tokens.enc');

// In-memory cache to avoid repeated disk I/O
const cache = new Map<string, AuthTokens>();

function encrypt(data: string): Buffer {
  if (safeStorage.isEncryptionAvailable()) {
    return safeStorage.encryptString(data);
  }
  // Fallback: AES-256-GCM with a machine-derived key
  const key = deriveFallbackKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(data, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return Buffer.concat([iv, tag, encrypted]);
}

function decrypt(data: Buffer): string {
  if (safeStorage.isEncryptionAvailable()) {
    return safeStorage.decryptString(data);
  }
  const key = deriveFallbackKey();
  const iv = data.subarray(0, 12);
  const tag = data.subarray(12, 28);
  const encrypted = data.subarray(28);
  const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  return decipher.update(encrypted) + decipher.final('utf8');
}

function deriveFallbackKey(): Buffer {
  // Derive from machine-unique info — not perfect but better than plaintext
  const seed = `${app.getPath('userData')}-cathyapp-2024`;
  return crypto.createHash('sha256').update(seed).digest();
}

function loadStore(): Record<string, string> {
  const file = STORE_FILE();
  if (!fs.existsSync(file)) return {};
  try {
    const raw = fs.readFileSync(file);
    const decrypted = decrypt(raw);
    return JSON.parse(decrypted) as Record<string, string>;
  } catch {
    return {};
  }
}

function saveStore(store: Record<string, string>): void {
  const json = JSON.stringify(store);
  const encrypted = encrypt(json);
  fs.writeFileSync(STORE_FILE(), encrypted, { mode: 0o600 });
}

export function storeTokens(service: string, tokens: AuthTokens): void {
  cache.set(service, tokens);
  const store = loadStore();
  store[service] = JSON.stringify(tokens);
  saveStore(store);
}

export function getTokens(service: string): AuthTokens | null {
  if (cache.has(service)) return cache.get(service)!;
  const store = loadStore();
  if (!store[service]) return null;
  try {
    const tokens = JSON.parse(store[service]) as AuthTokens;
    cache.set(service, tokens);
    return tokens;
  } catch {
    return null;
  }
}

export function deleteTokens(service: string): void {
  cache.delete(service);
  const store = loadStore();
  delete store[service];
  saveStore(store);
}

export function hasTokens(service: string): boolean {
  return getTokens(service) !== null;
}

export function storeApiKey(service: string, key: string): void {
  storeTokens(`apikey:${service}`, { accessToken: key });
}

export function getApiKey(service: string): string | null {
  return getTokens(`apikey:${service}`)?.accessToken ?? null;
}

export function deleteApiKey(service: string): void {
  deleteTokens(`apikey:${service}`);
}

// Check whether a token needs refresh (within 5-minute buffer)
export function isTokenExpired(tokens: AuthTokens): boolean {
  if (!tokens.expiresAt) return false;
  return Date.now() >= tokens.expiresAt - 5 * 60 * 1000;
}
