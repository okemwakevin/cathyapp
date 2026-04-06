# CathyApp — Build & Deployment Guide

## Prerequisites

- Node.js 18+ (with npm 9+)
- Windows 10/11 x64 (for .exe packaging)
- Python 3.x (required by node-gyp for native modules)
- Visual Studio Build Tools 2019+ (for better-sqlite3 native build)

## Quick Start (Development)

```bash
# Install dependencies (rebuilds native modules for Electron)
npm install

# Copy environment config
cp .env.example .env
# Edit .env and add your API keys

# Start development (hot-reload renderer + watch main process)
npm run dev
```

## Build for Production

```bash
# Compile TypeScript + bundle renderer
npm run build

# Package as Windows .exe installer
npm run package

# Output: release/CathyApp-1.0.0-Setup.exe
```

## Environment Setup

Create a `.env` file (or set environment variables) with:

| Variable | Description | Where to get |
|---|---|---|
| `ANTHROPIC_API_KEY` | Claude AI API key | https://console.anthropic.com |
| `GOOGLE_CLIENT_ID` | Google OAuth Client ID | https://console.cloud.google.com |
| `GOOGLE_CLIENT_SECRET` | Google OAuth Client Secret | https://console.cloud.google.com |
| `SLACK_CLIENT_ID` | Slack App Client ID | https://api.slack.com/apps |
| `SLACK_CLIENT_SECRET` | Slack App Client Secret | https://api.slack.com/apps |

> **Note:** These can also be entered directly in the app's setup UI — you don't need a `.env` file for end users.

## Google OAuth Setup

1. Go to [Google Cloud Console](https://console.cloud.google.com)
2. Create a new project (or use existing)
3. Enable APIs: **Gmail API**, **Google Calendar API**
4. Create **OAuth 2.0 Credentials** (Desktop app type)
5. Add redirect URI: `http://127.0.0.1` (any port — the app uses dynamic ports)
6. Copy Client ID and Secret into the app's Settings > Connections

## Slack OAuth Setup

1. Go to [Slack API](https://api.slack.com/apps)
2. Create a new app → **From scratch**
3. Under **OAuth & Permissions**, add Bot Token Scopes:
   - `channels:read`, `channels:history`
   - `groups:read`, `groups:history`
   - `im:read`, `im:history`
   - `mpim:read`, `mpim:history`
   - `users:read`, `team:read`
4. Add Redirect URL: `http://127.0.0.1` (any port)
5. Install to workspace, copy credentials into app

## Architecture

```
cathyapp/
├── src/
│   ├── main/               # Electron main process (Node.js)
│   │   ├── index.ts        # App entry, lifecycle, tray
│   │   ├── window.ts       # BrowserWindow management
│   │   ├── preload.ts      # Context bridge (security layer)
│   │   ├── auth/           # OAuth + secure token storage
│   │   ├── database/       # SQLite schema + queries
│   │   ├── ipc/            # IPC handler registration
│   │   ├── scheduler/      # Background sync scheduler
│   │   └── services/       # Gmail, Slack, Claude, Calendar
│   └── renderer/           # React frontend (browser-like context)
│       ├── App.tsx          # Root component + routing
│       ├── contexts/        # React contexts (AppContext)
│       ├── hooks/           # Data hooks
│       ├── components/      # UI components
│       │   ├── auth/        # Auth setup wizard
│       │   ├── layout/      # Sidebar, Header
│       │   └── panels/      # Dashboard panels
│       └── types/           # Shared TypeScript types
├── assets/                  # Icons for installer/tray
├── package.json
├── electron-builder.yml     # Packaging config
├── webpack.renderer.config.js
└── tsconfig.main.json
```

## Security Model

- **Token Storage**: All OAuth tokens and API keys are encrypted using `electron.safeStorage` (DPAPI on Windows, Keychain on macOS). Never stored in plaintext.
- **Context Isolation**: Renderer process runs in a sandboxed context. Node.js APIs are never exposed to renderer — only a narrow, typed API via `contextBridge`.
- **No key exposure**: API keys never appear in renderer code or DevTools.
- **HTTPS only**: All API calls go over HTTPS.
- **Input validation**: All external data (email content, Slack messages) is treated as untrusted.

## Database

- **Location**: `%APPDATA%\cathyapp\cathyapp.db` (Windows)
- **Engine**: SQLite via `better-sqlite3` (synchronous, zero-dependency)
- **Tables**: `emails`, `slack_messages`, `tasks`, `calendar_events`, `ai_insights`, `sync_state`, `app_config`, `operation_logs`

## Packaging Notes

The `electron-builder` config in `electron-builder.yml` handles:
- Native module rebuilding (`better-sqlite3`) for the correct Electron ABI
- NSIS installer with Start Menu + Desktop shortcuts
- ASAR packaging for faster startup
- Auto-updater integration (GitHub Releases)

## Troubleshooting

**SQLite native module error:**
```bash
npm run postinstall  # Rebuilds native modules
```

**White screen on startup:**
- Check DevTools for errors: add `--dev` flag or set `NODE_ENV=development`
- Ensure renderer webpack build ran: `npm run build:renderer`

**OAuth "redirect_uri_mismatch":**
- For Google: set redirect URI to `http://127.0.0.1` in Cloud Console (without port)
- The app uses dynamic ports for the local callback server

**"Not authenticated" after restart:**
- On Linux without a keyring daemon (libsecret), safeStorage may fail. Install `gnome-keyring` or `kwallet`.
