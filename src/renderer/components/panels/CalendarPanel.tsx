import React, { useState } from 'react';
import { useApp } from '../../contexts/AppContext';

export function CalendarPanel() {
  const { dashboardData } = useApp();
  const events = dashboardData?.calendarEvents ?? [];
  const [view, setView] = useState<'list' | 'today'>('list');

  const now = Date.now();
  const todayStart = new Date(); todayStart.setHours(0, 0, 0, 0);
  const todayEnd = new Date(todayStart.getTime() + 86400000);

  const todayEvents = events.filter(e => e.start_time >= todayStart.getTime() && e.start_time < todayEnd.getTime());
  const upcomingEvents = events.filter(e => e.start_time > now);

  const groupByDate = (evts: typeof events) => {
    const groups: Record<string, typeof events> = {};
    for (const e of evts) {
      const key = new Date(e.start_time).toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
      if (!groups[key]) groups[key] = [];
      groups[key].push(e);
    }
    return groups;
  };

  const grouped = groupByDate(view === 'today' ? todayEvents : upcomingEvents);

  const formatDuration = (start: number, end: number) => {
    const mins = Math.round((end - start) / 60000);
    if (mins < 60) return `${mins}m`;
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  };

  return (
    <div className="panel calendar-panel">
      <div className="panel-stats">
        <div className="panel-stat">
          <span className="panel-stat-value">{todayEvents.length}</span>
          <span className="panel-stat-label">Today</span>
        </div>
        <div className="panel-stat">
          <span className="panel-stat-value">{upcomingEvents.length}</span>
          <span className="panel-stat-label">Upcoming</span>
        </div>
      </div>

      <div className="filter-tabs">
        <button
          className={`filter-tab ${view === 'list' ? 'filter-tab--active' : ''}`}
          onClick={() => setView('list')}
        >All Upcoming</button>
        <button
          className={`filter-tab ${view === 'today' ? 'filter-tab--active' : ''}`}
          onClick={() => setView('today')}
        >Today</button>
      </div>

      <div className="calendar-events">
        {Object.keys(grouped).length === 0 ? (
          <div className="empty-state">
            {view === 'today' ? 'No meetings today 🎉' : 'No upcoming events'}
          </div>
        ) : (
          Object.entries(grouped).map(([date, evts]) => (
            <div key={date} className="calendar-day-group">
              <div className="calendar-day-header">{date}</div>
              {evts.map(event => {
                const startDate = new Date(event.start_time);
                const isSoon = event.start_time - now < 30 * 60 * 1000 && event.start_time > now;
                const isNow = event.start_time <= now && event.end_time > now;
                return (
                  <div
                    key={event.id}
                    className={`event-card ${isSoon ? 'event-card--soon' : ''} ${isNow ? 'event-card--now' : ''}`}
                  >
                    <div className="event-card-time">
                      <div className="event-start">
                        {startDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </div>
                      <div className="event-duration">
                        {formatDuration(event.start_time, event.end_time)}
                      </div>
                    </div>
                    <div className="event-card-body">
                      <div className="event-card-title">
                        {event.title}
                        {isNow && <span className="now-badge">Now</span>}
                        {isSoon && !isNow && <span className="soon-badge">Soon</span>}
                      </div>
                      {event.description && (
                        <div className="event-card-desc">{event.description.substring(0, 100)}</div>
                      )}
                      <div className="event-card-meta">
                        {event.location && <span>📍 {event.location}</span>}
                        {event.participants.length > 0 && (
                          <span>👥 {event.participants.slice(0, 3).join(', ')}</span>
                        )}
                        {event.meeting_link && (
                          <span className="meeting-link">🔗 Meeting link available</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>
    </div>
  );
}
