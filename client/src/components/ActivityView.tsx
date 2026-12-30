import React from 'react';
import { Bell, PhoneMissed, AtSign, Calendar, FileText, UserPlus, CheckCheck } from 'lucide-react';
import { api } from '../services/api';
import type { AppNotification, NavSection } from '../types';

interface Props {
  notifications: AppNotification[];
  onRefresh: () => void;
  onNavigate: (sec: NavSection) => void;
  onSelectConv?: (convId: string) => void;
}

export const ActivityView: React.FC<Props> = ({ notifications, onRefresh, onNavigate, onSelectConv }) => {
  const iconFor = (type: string) => {
    switch (type) {
      case 'missed_call':
        return <PhoneMissed size={17} color="var(--danger)" />;
      case 'mention':
        return <AtSign size={17} color="var(--brand-primary)" />;
      case 'meeting':
        return <Calendar size={17} color="var(--brand-secondary)" />;
      case 'file':
        return <FileText size={17} color="var(--success)" />;
      case 'contact_request':
        return <UserPlus size={17} color="var(--warning)" />;
      default:
        return <Bell size={17} color="var(--brand-primary)" />;
    }
  };

  const targetSection = (link: string): NavSection => {
    if (link.startsWith('/calls')) return 'calls';
    if (link.startsWith('/meetings')) return 'meetings';
    if (link.startsWith('/files')) return 'files';
    if (link.startsWith('/contacts')) return 'contacts';
    if (link.startsWith('/teams')) return 'teams';
    return 'chat';
  };

  return (
    <div className="main-pane" style={{ padding: 24, overflowY: 'auto', gap: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 style={{ fontSize: 22 }}>Activity & Notifications</h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Mentions, missed calls, meeting reminders, and workspace alerts
          </p>
        </div>
        <button
          className="btn btn-secondary btn-sm"
          onClick={async () => {
            await api.markAllNotificationsRead();
            onRefresh();
          }}
        >
          <CheckCheck size={15} /> Mark all as read
        </button>
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, maxWidth: 760 }}>
        {notifications.length === 0 ? (
          <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--text-muted)' }}>
            You’re all caught up!
          </div>
        ) : (
          notifications.map((n) => (
            <button
              key={n.id}
              className="card"
              onClick={async () => {
                if (!n.is_read) {
                  await api.markNotificationRead(n.id);
                  onRefresh();
                }
                const meta = typeof n.metadata === 'string' ? (() => { try { return JSON.parse(n.metadata); } catch { return {}; } })() : (n.metadata || {});
                const linkConvMatch = n.link?.match(/\/chat\/([^/?]+)|[?&]conv=([^&]+)/);
                const convId = meta?.conversationId || linkConvMatch?.[1] || linkConvMatch?.[2];
                if (convId && onSelectConv) {
                  onSelectConv(convId);
                  onNavigate('chat');
                  return;
                }
                onNavigate(targetSection(n.link));
              }}
              style={{
                padding: 14,
                display: 'flex',
                alignItems: 'center',
                gap: 14,
                textAlign: 'left',
                cursor: 'pointer',
                borderLeft: !n.is_read ? '4px solid var(--brand-primary)' : undefined,
                background: !n.is_read ? 'var(--brand-soft)' : 'var(--bg-surface)',
              }}
            >
              <div
                style={{
                  width: 38,
                  height: 38,
                  borderRadius: 10,
                  background: 'var(--bg-surface)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  flexShrink: 0,
                }}
              >
                {iconFor(n.type)}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{n.title}</div>
                <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>{n.body}</div>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>
                {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
              </div>
            </button>
          ))
        )}
      </div>
    </div>
  );
};
