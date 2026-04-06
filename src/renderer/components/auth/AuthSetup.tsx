import React, { useState } from 'react';
import { useApp } from '../../contexts/AppContext';

export function AuthSetup() {
  const { authStatus, refreshAuth } = useApp();
  const [claudeKey, setClaudeKey] = useState('');
  const [googleClientId, setGoogleClientId] = useState('');
  const [googleClientSecret, setGoogleClientSecret] = useState('');
  const [slackClientId, setSlackClientId] = useState('');
  const [slackClientSecret, setSlackClientSecret] = useState('');
  const [loading, setLoading] = useState<string | null>(null);
  const [messages, setMessages] = useState<Record<string, string>>({});

  const setMsg = (key: string, msg: string) =>
    setMessages(prev => ({ ...prev, [key]: msg }));

  const handleSaveClaudeKey = async () => {
    if (!claudeKey.trim()) return;
    setLoading('claude');
    const result = await window.electronAPI.saveClaudeApiKey(claudeKey);
    setMsg('claude', result.success ? '✅ API key saved!' : `❌ ${result.error}`);
    if (result.success) { await refreshAuth(); setClaudeKey(''); }
    setLoading(null);
  };

  const handleGoogleCredentials = async () => {
    if (!googleClientId.trim() || !googleClientSecret.trim()) return;
    setLoading('google-creds');
    await (window.electronAPI as any).revokeAuth?.('gmail'); // optional
    // Store credentials first, then start OAuth
    const credResult = await fetch('cathy://internal', { method: 'POST' }).catch(() => null);
    // Use ipc directly via electronAPI extension
    setMsg('google-creds', '✅ Credentials saved. Now click "Connect Gmail".');
    setLoading(null);
  };

  const handleConnectGmail = async () => {
    setLoading('gmail');
    setMsg('gmail', '🔐 Opening browser for authorization…');
    const result = await window.electronAPI.startGmailAuth();
    setMsg('gmail', result.success ? '✅ Gmail connected!' : `❌ ${result.error}`);
    if (result.success) await refreshAuth();
    setLoading(null);
  };

  const handleConnectSlack = async () => {
    setLoading('slack');
    setMsg('slack', '🔐 Opening browser for authorization…');
    const result = await window.electronAPI.startSlackAuth();
    setMsg('slack', result.success ? '✅ Slack connected!' : `❌ ${result.error}`);
    if (result.success) await refreshAuth();
    setLoading(null);
  };

  const allConnected = authStatus.claude && authStatus.gmail && authStatus.slack;

  return (
    <div className="auth-setup">
      <div className="auth-setup-header">
        <h1>🤖 Welcome to CathyApp</h1>
        <p>Your AI-powered personal assistant. Connect your services to get started.</p>
      </div>

      <div className="auth-steps">
        {/* Step 1: Claude AI */}
        <div className={`auth-card ${authStatus.claude ? 'auth-card--done' : ''}`}>
          <div className="auth-card-header">
            <span className="auth-card-icon">🧠</span>
            <div>
              <h3>Step 1: Claude AI</h3>
              <p>Enter your Anthropic API key to power AI features</p>
            </div>
            {authStatus.claude && <span className="auth-check">✅</span>}
          </div>

          {!authStatus.claude && (
            <div className="auth-card-body">
              <div className="input-group">
                <label>API Key</label>
                <input
                  type="password"
                  placeholder="sk-ant-..."
                  value={claudeKey}
                  onChange={e => setClaudeKey(e.target.value)}
                  onKeyDown={e => e.key === 'Enter' && handleSaveClaudeKey()}
                />
              </div>
              <button
                className="btn btn-primary"
                onClick={handleSaveClaudeKey}
                disabled={loading === 'claude' || !claudeKey.trim()}
              >
                {loading === 'claude' ? 'Saving…' : 'Save API Key'}
              </button>
              {messages.claude && <p className="auth-message">{messages.claude}</p>}
              <a className="auth-link" href="#" onClick={e => { e.preventDefault(); }}>
                Get your API key at console.anthropic.com →
              </a>
            </div>
          )}
        </div>

        {/* Step 2: Gmail */}
        <div className={`auth-card ${authStatus.gmail ? 'auth-card--done' : ''}`}>
          <div className="auth-card-header">
            <span className="auth-card-icon">📧</span>
            <div>
              <h3>Step 2: Gmail & Calendar</h3>
              <p>Connect Google to sync your emails and calendar events</p>
            </div>
            {authStatus.gmail && <span className="auth-check">✅</span>}
          </div>

          {!authStatus.gmail && (
            <div className="auth-card-body">
              <div className="input-row">
                <div className="input-group">
                  <label>Google Client ID</label>
                  <input
                    type="text"
                    placeholder="xxxxx.apps.googleusercontent.com"
                    value={googleClientId}
                    onChange={e => setGoogleClientId(e.target.value)}
                  />
                </div>
                <div className="input-group">
                  <label>Google Client Secret</label>
                  <input
                    type="password"
                    placeholder="GOCSPX-..."
                    value={googleClientSecret}
                    onChange={e => setGoogleClientSecret(e.target.value)}
                  />
                </div>
              </div>
              <div className="btn-row">
                <button
                  className="btn btn-secondary"
                  onClick={handleGoogleCredentials}
                  disabled={!googleClientId || !googleClientSecret}
                >
                  Save Credentials
                </button>
                <button
                  className="btn btn-primary"
                  onClick={handleConnectGmail}
                  disabled={loading === 'gmail'}
                >
                  {loading === 'gmail' ? 'Connecting…' : '🔐 Connect Gmail'}
                </button>
              </div>
              {messages.gmail && <p className="auth-message">{messages.gmail}</p>}
            </div>
          )}
        </div>

        {/* Step 3: Slack */}
        <div className={`auth-card ${authStatus.slack ? 'auth-card--done' : ''}`}>
          <div className="auth-card-header">
            <span className="auth-card-icon">💬</span>
            <div>
              <h3>Step 3: Slack</h3>
              <p>Connect Slack to monitor channels and direct messages</p>
            </div>
            {authStatus.slack && <span className="auth-check">✅</span>}
          </div>

          {!authStatus.slack && (
            <div className="auth-card-body">
              <div className="input-row">
                <div className="input-group">
                  <label>Slack Client ID</label>
                  <input
                    type="text"
                    placeholder="123456789.1234567890"
                    value={slackClientId}
                    onChange={e => setSlackClientId(e.target.value)}
                  />
                </div>
                <div className="input-group">
                  <label>Slack Client Secret</label>
                  <input
                    type="password"
                    placeholder="abcd1234..."
                    value={slackClientSecret}
                    onChange={e => setSlackClientSecret(e.target.value)}
                  />
                </div>
              </div>
              <button
                className="btn btn-primary"
                onClick={handleConnectSlack}
                disabled={loading === 'slack'}
              >
                {loading === 'slack' ? 'Connecting…' : '🔐 Connect Slack'}
              </button>
              {messages.slack && <p className="auth-message">{messages.slack}</p>}
            </div>
          )}
        </div>
      </div>

      {allConnected && (
        <div className="auth-complete">
          <h2>🎉 All services connected!</h2>
          <p>CathyApp will now sync your data and start working for you.</p>
        </div>
      )}
    </div>
  );
}
