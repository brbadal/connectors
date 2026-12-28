import React, { useEffect, useState } from 'react';
import { Phone, Video, PhoneMissed, PhoneOutgoing, Search } from 'lucide-react';
import { Avatar } from './Avatar';
import { api } from '../services/api';
import type { CallRecord, User } from '../types';

interface Props {
  currentUser: User;
  allUsers: User[];
  onStartCall: (targetUserIds: string[], type: 'audio' | 'video', isGroup: boolean) => void;
}

export const CallsView: React.FC<Props> = ({ currentUser, allUsers, onStartCall }) => {
  const [calls, setCalls] = useState<CallRecord[]>([]);
  const [selectedGroupIds, setSelectedGroupIds] = useState<string[]>([]);
  const [search, setSearch] = useState('');

  useEffect(() => {
    api.getCalls().then((r) => setCalls(r.calls));
  }, []);

  const others = allUsers.filter(
    (u) =>
      u.id !== currentUser.id &&
      (u.name.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase()) ||
        u.department.toLowerCase().includes(search.toLowerCase()))
  );

  const toggleGroupUser = (id: string) => {
    setSelectedGroupIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <div className="workspace-body">
      <div className="middle-pane">
        <div className="pane-header">
          <h2>Call History</h2>
        </div>
        <div className="pane-list">
          {calls.length === 0 ? (
            <div style={{ padding: 20, fontSize: 13, color: 'var(--text-muted)' }}>No recent calls.</div>
          ) : (
            calls.map((c) => {
              const title = c.is_group
                ? `Group Call (${c.participantUsers.length})`
                : c.participantUsers.find((u) => u.id !== currentUser.id)?.name || c.caller?.name || 'Call';
              return (
                <div key={c.id} className="list-item" style={{ cursor: 'default' }}>
                  <div
                    style={{
                      width: 36,
                      height: 36,
                      borderRadius: '50%',
                      background: c.status === 'missed' ? 'var(--danger-soft)' : 'var(--brand-soft)',
                      color: c.status === 'missed' ? 'var(--danger)' : 'var(--brand-primary)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {c.status === 'missed' ? <PhoneMissed size={16} /> : <PhoneOutgoing size={16} />}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{title}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {c.type.toUpperCase()} • {c.status} • {Math.floor(c.duration_seconds / 60)}m {c.duration_seconds % 60}s
                    </div>
                  </div>
                  <button
                    className="btn-icon"
                    onClick={() =>
                      onStartCall(
                        c.participantUsers.filter((u) => u.id !== currentUser.id).map((u) => u.id),
                        c.type,
                        c.is_group
                      )
                    }
                    title="Call again"
                  >
                    {c.type === 'video' ? <Video size={16} /> : <Phone size={16} />}
                  </button>
                </div>
              );
            })
          )}
        </div>
      </div>

      <div className="main-pane" style={{ padding: 24, overflowY: 'auto', gap: 20 }}>
        <div>
          <h2 style={{ fontSize: 20, marginBottom: 4 }}>Start a WebRTC Call</h2>
          <p style={{ fontSize: 13.5, color: 'var(--text-secondary)' }}>
            Place an instant 1-on-1 or group audio/video call with HD screen sharing and recording.
          </p>
        </div>

        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, gap: 10, flexWrap: 'wrap' }}>
            <h3 style={{ fontSize: 15 }}>Quick Dial & Group Call Builder</h3>
            <div style={{ position: 'relative', flex: '0 1 240px' }}>
              <Search size={14} style={{ position: 'absolute', left: 10, top: 10, color: 'var(--text-muted)' }} />
              <input
                className="input"
                placeholder="Search people..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                style={{ paddingLeft: 30, paddingTop: 6, paddingBottom: 6, fontSize: 13 }}
              />
            </div>
            {selectedGroupIds.length > 0 && (
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  className="btn btn-secondary btn-sm"
                  onClick={() => onStartCall(selectedGroupIds, 'audio', selectedGroupIds.length > 1)}
                >
                  <Phone size={14} /> Audio ({selectedGroupIds.length})
                </button>
                <button
                  className="btn btn-primary btn-sm"
                  onClick={() => onStartCall(selectedGroupIds, 'video', selectedGroupIds.length > 1)}
                >
                  <Video size={14} /> Video ({selectedGroupIds.length})
                </button>
              </div>
            )}
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(250px, 1fr))', gap: 12 }}>
            {others.map((u) => {
              const selected = selectedGroupIds.includes(u.id);
              return (
                <div
                  key={u.id}
                  className="card"
                  style={{
                    padding: 14,
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    borderColor: selected ? 'var(--brand-primary)' : 'var(--border-subtle)',
                  }}
                >
                  <input type="checkbox" checked={selected} onChange={() => toggleGroupUser(u.id)} />
                  <Avatar name={u.name} color={u.avatar_color} size={38} status={u.status} showPresence />
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 600, fontSize: 13.5 }}>{u.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{u.title}</div>
                  </div>
                  <button className="btn-icon" onClick={() => onStartCall([u.id], 'audio', false)} title="Audio Call">
                    <Phone size={16} />
                  </button>
                  <button className="btn-icon" onClick={() => onStartCall([u.id], 'video', false)} title="Video Call">
                    <Video size={16} color="var(--brand-primary)" />
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
