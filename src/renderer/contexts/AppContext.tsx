import React, { createContext, useContext, useEffect, useState, useCallback, useRef } from 'react';
import type {
  AuthStatus, AppSettings, DashboardData, ServiceName, SyncStatus, AiInsight
} from '../types';

interface SyncProgress {
  service: ServiceName;
  status: SyncStatus;
  message: string;
}

interface InAppNotification {
  id: string;
  title: string;
  body: string;
  timestamp: number;
}

interface AppContextValue {
  authStatus: AuthStatus;
  settings: AppSettings;
  syncProgress: Record<ServiceName, SyncProgress>;
  notifications: InAppNotification[];
  isSyncing: boolean;
  dashboardData: DashboardData | null;
  isLoadingDashboard: boolean;

  refreshAuth: () => Promise<void>;
  refreshDashboard: () => Promise<void>;
  triggerSync: (service?: ServiceName) => Promise<void>;
  dismissNotification: (id: string) => void;
  saveSettings: (s: AppSettings) => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

const DEFAULT_AUTH: AuthStatus = { claude: false, gmail: false, slack: false, calendar: false };
const DEFAULT_SETTINGS: AppSettings = {
  syncIntervalMinutes: 15,
  notificationsEnabled: true,
  autoProcessAi: true,
  reminderLeadMinutes: 30,
};
const DEFAULT_DASHBOARD: DashboardData = {
  emails: [], slackMessages: [], tasks: [], calendarEvents: [],
  insights: [], syncStates: { gmail: null, slack: null, calendar: null },
};

export function AppProvider({ children }: { children: React.ReactNode }) {
  const [authStatus, setAuthStatus] = useState<AuthStatus>(DEFAULT_AUTH);
  const [settings, setSettings] = useState<AppSettings>(DEFAULT_SETTINGS);
  const [syncProgress, setSyncProgress] = useState<Record<ServiceName, SyncProgress>>({
    gmail: { service: 'gmail', status: 'idle', message: '' },
    slack: { service: 'slack', status: 'idle', message: '' },
    calendar: { service: 'calendar', status: 'idle', message: '' },
  });
  const [notifications, setNotifications] = useState<InAppNotification[]>([]);
  const [dashboardData, setDashboardData] = useState<DashboardData | null>(null);
  const [isLoadingDashboard, setIsLoadingDashboard] = useState(true);
  const cleanupFns = useRef<Array<() => void>>([]);

  const isSyncing = Object.values(syncProgress).some(p => p.status === 'syncing');

  const refreshAuth = useCallback(async () => {
    const status = await window.electronAPI.getAuthStatus();
    setAuthStatus(status);
  }, []);

  const refreshDashboard = useCallback(async () => {
    setIsLoadingDashboard(true);
    try {
      const data = await window.electronAPI.getDashboardData();
      setDashboardData(data);
    } catch (err) {
      console.error('Dashboard refresh failed:', err);
    } finally {
      setIsLoadingDashboard(false);
    }
  }, []);

  const triggerSync = useCallback(async (service?: ServiceName) => {
    await window.electronAPI.triggerSync(service);
    await refreshDashboard();
  }, [refreshDashboard]);

  const dismissNotification = useCallback((id: string) => {
    setNotifications(prev => prev.filter(n => n.id !== id));
  }, []);

  const saveSettings = useCallback(async (s: AppSettings) => {
    await window.electronAPI.saveSettings(s);
    setSettings(s);
  }, []);

  // Initialize on mount
  useEffect(() => {
    refreshAuth();
    refreshDashboard();
    window.electronAPI.getSettings().then(setSettings).catch(console.error);

    // Subscribe to events
    const unsubSyncProgress = window.electronAPI.onSyncProgress((data) => {
      setSyncProgress(prev => ({
        ...prev,
        [data.service]: { service: data.service, status: data.status, message: data.message },
      }));
    });

    const unsubInsight = window.electronAPI.onNewInsight((insight: AiInsight) => {
      setNotifications(prev => [
        { id: `insight_${Date.now()}`, title: insight.title, body: insight.content.substring(0, 120) + '…', timestamp: Date.now() },
        ...prev.slice(0, 9),
      ]);
    });

    const unsubNotification = window.electronAPI.onNotification((data) => {
      setNotifications(prev => [
        { id: `notif_${Date.now()}`, title: data.title, body: data.body, timestamp: Date.now() },
        ...prev.slice(0, 9),
      ]);
    });

    const unsubDataUpdated = window.electronAPI.onDataUpdated(() => {
      refreshDashboard();
    });

    cleanupFns.current = [unsubSyncProgress, unsubInsight, unsubNotification, unsubDataUpdated];
    return () => { cleanupFns.current.forEach(fn => fn()); };
  }, []);  // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <AppContext.Provider value={{
      authStatus, settings, syncProgress, notifications, isSyncing,
      dashboardData, isLoadingDashboard,
      refreshAuth, refreshDashboard, triggerSync,
      dismissNotification, saveSettings,
    }}>
      {children}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used within AppProvider');
  return ctx;
}
