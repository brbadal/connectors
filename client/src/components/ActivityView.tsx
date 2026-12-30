import React, { useMemo, useState } from 'react';
import { Bell, PhoneMissed, AtSign, Calendar, FileText, UserPlus, CheckCheck, ChevronRight } from 'lucide-react';
import { api } from '../services/api';
import type { AppNotification, NavSection } from '../types';

interface Props {
  notifications: AppNotification[];
  onRefresh: () => void;
  onNavigate: (sec: NavSection) => void;
  onSelectConv?: (convId: string) => void;
}

type ActivityFilter = 'all' | 'unread' | 'chat' | 'meetings' | 'requests';

export const ActivityView: React.FC<Props> = ({ notifications, onRefresh, onNavigate, onSelectConv }) => {
  const [filter, setFilter] = useState<ActivityFilter>('all');

  const iconMeta = (type: string) => {
    switch (type) {
      case 'missed_call':
        return { icon: <PhoneMissed size={17} color="#EF4444" />, bg: 'rgba(239, 68, 68, 0.12)', label: 'Call' };
      case 'mention':
        return { icon: <AtSign size={17} color="#2B6CB0" />, bg: 'rgba(43, 108, 176, 0.12)', label: 'Mention' };
      case 'meeting':
        return { icon: <Calendar size={17} color="#6366F1" />, bg: 'rgba(99, 102, 241, 0.12)', label: 'Meeting' };
      case 'file':
        return { icon: <FileText size={17} color="#10B981" />, bg: 'rgba(16, 185, 129, 0.12)', label: 'File' };
      case 'contact_request':
        return { icon: <UserPlus size={17} color="#F59E0B" />, bg: 'rgba(245, 158, 11, 0.12)', label: 'Request' };
      default:
        return { icon: <Bell size={17} color="#2B6CB0" />, bg: 'rgba(43, 108, 176, 0.1)', label: 'Activity' };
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

  const unreadCount = useMemo(() => notifications.filter((n) => !n.is_read).length, [notifications]);

  const filtered = useMemo(() => {
    return notifications.filter((n) => {
      if (filter === 'unread') return !n.is_read;
      if (filter === 'chat') return n.type === 'mention' || n.type === 'message' || n.type === 'system' || n.link?.includes('/chat');
      if (filter === 'meetings') return n.type === 'meeting' || n.type === 'missed_call';
      if (filter === 'requests') return n.type === 'contact_request';
      return true;
    });
  }, [notifications, filter]);

  const grouped = useMemo(() => {
    const groups: Array<{ label: string; items: AppNotification[] }> = [];
    const today = new Date();
    const startToday = new Date(today.getFullYear(), today.getMonth(), today.getDate()).getTime();
    for (const item of filtered) {
      const d = new Date(item.created_at);
      const startItem = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
      const diff = Math.round((startToday - startItem) / 86400000);
      const label =
        diff === 0
          ? 'Today'
          : diff === 1
            ? 'Yesterday'
            : d.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' });
      const last = groups[groups.length - 1];
      if (last && last.label === label) last.items.push(item);
      else groups.push({ label, items: [item] });
    }
    return groups;
  }, [filtered]);

  return (
    <div className="main-pane" style={{ padding: '24px 28px', overflowY: 'auto' }}>
      <div style={{ width: '100%', maxWidth: 960, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 18 }}>
        {/* Header */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: 12,
            paddingBottom: 14,
            borderBottom: '1px solid var(--border-subtle)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div
              style={{
                width: 42,
                height: 42,
                borderRadius: 12,
                background: 'var(--brand-soft)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <Bell size={20} color="var(--brand-primary)" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h2 style={{ fontSize: 21, margin: 0 }}>Activity &amp; Notifications</h2>
                {unreadCount > 0 && (
                  <span className="badge" style={{ background: 'var(--brand-primary)', color: '#fff', fontSize: 11 }}>
                    {unreadCount} unread
                  </span>
                )}
              </div>
              <p style={{ fontSize: 13, color: 'var(--text-secondary)', margin: '2px 0 0' }}>
                Mentions, missed calls, meeting summaries, and workspace updates
              </p>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={unreadCount === 0}
            onClick={async () => {
              await api.markAllNotificationsRead();
              onRefresh();
            }}
          >
            <CheckCheck size={15} /> Mark all as read
          </button>
        </div>

        {/* Filter Tabs */}
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          {(
            [
              ['all', `All (${notifications.length})`],
              ['unread', `Unread (${unreadCount})`],
              ['chat', 'Chats & Mentions'],
              ['meetings', 'Calls & Meetings'],
              ['requests', 'Requests'],
            ] as Array<[ActivityFilter, string]>
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              className={`btn btn-sm ${filter === key ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => setFilter(key)}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Notification List */}
        {grouped.length === 0 ? (
          <div className="card" style={{ padding: 40, textAlign: 'center', color: 'var(--text-muted)', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8 }}>
            <Bell size={28} color="var(--text-muted)" />
            <div style={{ fontWeight: 600, color: 'var(--text-primary)' }}>You’re all caught up!</div>
            <div style={{ fontSize: 13 }}>No notifications match the current filter.</div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
            {grouped.map((g) => (
              <div key={g.label} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: 0.5, paddingLeft: 4 }}>
                  {g.label}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {g.items.map((n) => {
                    const metaUi = iconMeta(n.type);
                    return (
                      <button
                        key={n.id}
                        type="button"
                        className="card"
                        onClick={async () => {
                          if (!n.is_read) {
                            await api.markNotificationRead(n.id);
                            onRefresh();
                          }
                          const meta =
                            typeof n.metadata === 'string'
                              ? (() => {
                                  try {
                                    return JSON.parse(n.metadata);
                                  } catch {
                                    return {};
                                  }
                                })()
                              : n.metadata || {};
                          const linkConvMatch = n.link?.match(/\/chat\/([^/?]+)|[?&]conv=([^&]+)/);
                          const convId = meta?.conversationId || linkConvMatch?.[1] || linkConvMatch?.[2];
                          if (meta?.meetingRecordId) {
                            onNavigate('meetings');
                            window.dispatchEvent(
                              new CustomEvent('connectors:open-meeting-record', {
                                detail: { recordId: meta.meetingRecordId },
                              })
                            );
                            return;
                          }
                          if (convId && onSelectConv) {
                            onSelectConv(convId);
                            onNavigate('chat');
                            return;
                          }
                          onNavigate(targetSection(n.link));
                        }}
                        style={{
                          padding: '13px 16px',
                          display: 'flex',
                          alignItems: 'center',
                          gap: 14,
                          textAlign: 'left',
                          cursor: 'pointer',
                          width: '100%',
                          borderLeft: !n.is_read ? '4px solid var(--brand-primary)' : undefined,
                          background: !n.is_read ? 'var(--brand-soft)' : 'var(--bg-surface)',
                        }}
                      >
                        <div
                          style={{
                            width: 40,
                            height: 40,
                            borderRadius: 10,
                            background: metaUi.bg,
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            flexShrink: 0,
                          }}
                        >
                          {metaUi.icon}
                        </div>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                            <span style={{ fontWeight: 700, fontSize: 14 }}>{n.title}</span>
                            <span className="badge" style={{ fontSize: 10.5 }}>{metaUi.label}</span>
                            {!n.is_read && (
                              <span style={{ width: 7, height: 7, borderRadius: '50%', background: 'var(--brand-primary)', display: 'inline-block' }} />
                            )}
                          </div>
                          <div style={{ fontSize: 13, color: 'var(--text-secondary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            {n.body}
                          </div>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontVariantNumeric: 'tabular-nums' }}>
                            {new Date(n.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true })}
                          </span>
                          <ChevronRight size={15} color="var(--text-muted)" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
