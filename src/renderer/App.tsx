import React, { useState } from 'react';
import { AppProvider, useApp } from './contexts/AppContext';
import { Sidebar } from './components/layout/Sidebar';
import { Header } from './components/layout/Header';
import { AuthSetup } from './components/auth/AuthSetup';
import { SummaryPanel } from './components/panels/SummaryPanel';
import { TasksPanel } from './components/panels/TasksPanel';
import { EmailsPanel } from './components/panels/EmailsPanel';
import { SlackPanel } from './components/panels/SlackPanel';
import { CalendarPanel } from './components/panels/CalendarPanel';
import { InsightsPanel } from './components/panels/InsightsPanel';
import { SettingsPanel } from './components/panels/SettingsPanel';

type Panel = 'summary' | 'tasks' | 'emails' | 'slack' | 'calendar' | 'insights' | 'settings';

const PANEL_TITLES: Record<Panel, string> = {
  summary: 'Dashboard',
  tasks: 'Priority Tasks',
  emails: 'Email Inbox',
  slack: 'Slack Messages',
  calendar: 'Calendar & Meetings',
  insights: 'AI Insights',
  settings: 'Settings',
};

function MainApp() {
  const { authStatus } = useApp();
  const [activePanel, setActivePanel] = useState<Panel>('summary');

  const isSetupComplete = authStatus.claude;
  if (!isSetupComplete) {
    return (
      <div className="app-setup">
        <AuthSetup />
      </div>
    );
  }

  const renderPanel = () => {
    switch (activePanel) {
      case 'summary':   return <SummaryPanel />;
      case 'tasks':     return <TasksPanel />;
      case 'emails':    return <EmailsPanel />;
      case 'slack':     return <SlackPanel />;
      case 'calendar':  return <CalendarPanel />;
      case 'insights':  return <InsightsPanel />;
      case 'settings':  return <SettingsPanel />;
    }
  };

  return (
    <div className="app">
      <Sidebar active={activePanel} onNavigate={setActivePanel} />
      <div className="app-main">
        <Header title={PANEL_TITLES[activePanel]} />
        <main className="app-content">
          {renderPanel()}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <AppProvider>
      <MainApp />
    </AppProvider>
  );
}
