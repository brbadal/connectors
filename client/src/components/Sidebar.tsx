import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  MessageSquare,
  Users,
  Video,
  Phone,
  Contact,
  Calendar,
  FolderOpen,
  Settings,
  Search,
  Plus,
  PanelLeftClose,
  PanelLeftOpen,
  LogOut,
  Sun,
  Moon,
} from 'lucide-react';
import { ConnectorsLogo } from './ConnectorsLogo';
import { Avatar } from './Avatar';
import type { NavSection, PresenceStatus, User } from '../types';

interface Props {
  user: User;
  activeSection: NavSection;
  onSelectSection: (s: NavSection) => void;
  unreadNotifications: number;
  unreadChats: number;
  onOpenGlobalSearch: () => void;
  onOpenNewChat: () => void;
  onUpdateStatus: (status: PresenceStatus, customStatus?: string) => void;
  onToggleTheme: () => void;
  onLogout: () => void;
}

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: React.FC<{ size?: number }> }> = [
  { id: 'activity', label: 'Activity', icon: Bell },
  { id: 'chat', label: 'Chat', icon: MessageSquare },
  { id: 'teams', label: 'Teams', icon: Users },
  { id: 'meetings', label: 'Meetings', icon: Video },
  { id: 'calls', label: 'Calls', icon: Phone },
  { id: 'contacts', label: 'Contacts', icon: Contact },
  { id: 'calendar', label: 'Calendar', icon: Calendar },
  { id: 'files', label: 'Files', icon: FolderOpen },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export const Sidebar: React.FC<Props> = ({
  user,
  activeSection,
  onSelectSection,
  unreadNotifications,
  unreadChats,
  onOpenGlobalSearch,
  onOpenNewChat,
  onUpdateStatus,
  onToggleTheme,
  onLogout,
}) => {
  const [collapsed, setCollapsed] = useState(true);
  const [statusMenuOpen, setStatusMenuOpen] = useState(false);
  const [customInput, setCustomInput] = useState(user.custom_status || '');
  const statusContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!statusMenuOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (statusContainerRef.current && !statusContainerRef.current.contains(e.target as Node)) {
        setStatusMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setStatusMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    window.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      window.removeEventListener('keydown', onKey);
    };
  }, [statusMenuOpen]);

  return (
    <aside className={`nav-sidebar ${collapsed ? 'nav-sidebar--collapsed' : ''}`}>
      <div className="sidebar-top">
        <ConnectorsLogo size={32} showWordmark={!collapsed} lightText={user.theme === 'dark'} />
        <button
          className="sidebar-collapse-btn"
          onClick={() => setCollapsed((c) => !c)}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {collapsed ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
        </button>
      </div>

      <div className="sidebar-actions">
        <button className="sidebar-search-btn" onClick={onOpenGlobalSearch} title="Global Search (Ctrl+K)">
          <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <Search size={15} />
            <span className="nav-label">Search...</span>
          </span>
          <span className="search-shortcut">⌘K</span>
        </button>

        <button
          className="btn btn-primary"
          onClick={onOpenNewChat}
          style={{ width: '100%', padding: collapsed ? '9px' : '9px 12px', justifyContent: 'center' }}
          title="New Conversation"
        >
          <Plus size={16} />
          {!collapsed && <span>New Chat</span>}
        </button>
      </div>

      <nav className="sidebar-nav">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const badgeCount =
            item.id === 'activity' ? unreadNotifications : item.id === 'chat' ? unreadChats : 0;

          return (
            <button
              key={item.id}
              className={`nav-item ${activeSection === item.id ? 'nav-item--active' : ''}`}
              onClick={() => onSelectSection(item.id)}
              title={item.label}
            >
              <Icon size={18} />
              <span className="nav-label">{item.label}</span>
              {badgeCount > 0 && !collapsed && <span className="nav-badge">{badgeCount}</span>}
            </button>
          );
        })}
      </nav>

      <div ref={statusContainerRef} className="sidebar-footer" style={{ position: 'relative' }}>
        <div
          style={{
            display: 'flex',
            flexDirection: collapsed ? 'column' : 'row',
            alignItems: 'center',
            gap: 6,
            justifyContent: collapsed ? 'center' : 'space-between',
            padding: '0 4px',
          }}
        >
          <button
            className="sidebar-collapse-btn"
            onClick={onToggleTheme}
            title={`Switch to ${user.theme === 'dark' ? 'Light' : 'Dark'} Mode`}
          >
            {user.theme === 'dark' ? <Sun size={16} /> : <Moon size={16} />}
          </button>
          <button className="sidebar-collapse-btn" onClick={onLogout} title="Sign Out" style={{ color: 'var(--danger)' }}>
            <LogOut size={16} />
          </button>
        </div>

        <button className="profile-pill" onClick={() => setStatusMenuOpen((o) => !o)} title={user.name}>
          <Avatar name={user.name} color={user.avatar_color} avatarUrl={user.avatar_url} size={34} status={user.status} showPresence />
          <div className="profile-meta">
            <div className="name">{user.name}</div>
            <div className="status-text">{user.custom_status || user.status}</div>
          </div>
        </button>

        {statusMenuOpen && (
          <div
            className="card"
            style={{
              position: 'absolute',
              bottom: 58,
              left: 6,
              width: 230,
              padding: 12,
              zIndex: 50,
              boxShadow: 'var(--shadow-lg)',
              color: 'var(--text-primary)',
            }}
          >
            <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8, color: 'var(--text-secondary)' }}>
              Set Presence
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
              {(['online', 'away', 'busy', 'offline'] as PresenceStatus[]).map((st) => (
                <button
                  key={st}
                  className={`btn btn-sm ${user.status === st ? 'btn-primary' : 'btn-secondary'}`}
                  onClick={() => {
                    onUpdateStatus(st);
                    setStatusMenuOpen(false);
                  }}
                  style={{ textTransform: 'capitalize', justifyContent: 'flex-start' }}
                >
                  <span className={`presence-dot presence-dot--${st}`} style={{ position: 'static' }} />
                  {st}
                </button>
              ))}
            </div>
            <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>
              <input
                className="input"
                placeholder="Custom status..."
                value={customInput}
                onChange={(e) => setCustomInput(e.target.value)}
                style={{ padding: '6px 9px', fontSize: 12.5 }}
              />
              <button
                className="btn btn-primary btn-sm"
                onClick={() => {
                  onUpdateStatus(user.status, customInput);
                  setStatusMenuOpen(false);
                }}
              >
                Save
              </button>
            </div>
            <button
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setStatusMenuOpen(false);
                onLogout();
              }}
              style={{ width: '100%', color: 'var(--danger)' }}
            >
              <LogOut size={14} /> Sign Out
            </button>
          </div>
        )}
      </div>
    </aside>
  );
};
