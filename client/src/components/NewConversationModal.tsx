import React, { useState } from 'react';
import { X, Check, Users, Search } from 'lucide-react';
import { Avatar } from './Avatar';
import { api } from '../services/api';
import type { User } from '../types';

interface Props {
  users: User[];
  currentUserId: string;
  onClose: () => void;
  onCreated: (conversationId: string) => void;
}

export const NewConversationModal: React.FC<Props> = ({ users, currentUserId, onClose, onCreated }) => {
  const [selected, setSelected] = useState<string[]>([]);
  const [groupName, setGroupName] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);

  const others = users.filter(
    (u) =>
      u.id !== currentUserId &&
      (u.name.toLowerCase().includes(search.toLowerCase()) ||
        u.email.toLowerCase().includes(search.toLowerCase()) ||
        u.department.toLowerCase().includes(search.toLowerCase()))
  );

  const toggle = (id: string) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleCreate = async () => {
    if (selected.length === 0) return;
    setLoading(true);
    try {
      const isGroup = selected.length > 1;
      const defaultGroupName = users
        .filter((u) => selected.includes(u.id))
        .map((u) => u.name.split(' ')[0])
        .join(', ');

      const res = await api.createConversation({
        type: isGroup ? 'group' : 'dm',
        name: isGroup ? groupName.trim() || defaultGroupName : undefined,
        memberIds: selected,
      });
      onCreated(res.conversationId);
      onClose();
    } finally {
      setLoading(false);
    }
  };

  const selectedUsers = users.filter((u) => selected.includes(u.id));

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{selected.length > 1 ? 'New Group Chat' : 'New Chat or Group'}</h3>
          <button className="btn-icon" onClick={onClose}>
            <X size={18} />
          </button>
        </div>

        <div className="modal-body">
          {/* Search People */}
          <div style={{ position: 'relative' }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: 12, color: 'var(--text-muted)' }} />
            <input
              autoFocus
              className="input"
              placeholder="Search people by name or department..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              style={{ paddingLeft: 32 }}
            />
          </div>

          {/* Selected Member Chips */}
          {selectedUsers.length > 0 && (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {selectedUsers.map((u) => (
                <span
                  key={u.id}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 10px',
                    borderRadius: 999,
                    background: 'var(--brand-soft)',
                    color: 'var(--brand-primary)',
                    fontSize: 12.5,
                    fontWeight: 600,
                  }}
                >
                  {u.name}
                  <button type="button" onClick={() => toggle(u.id)} style={{ display: 'flex', alignItems: 'center' }}>
                    <X size={13} />
                  </button>
                </span>
              ))}
            </div>
          )}

          {selected.length > 1 && (
            <div>
              <label style={{ fontSize: 12.5, fontWeight: 600, display: 'block', marginBottom: 6 }}>
                Group Name (optional)
              </label>
              <input
                className="input"
                placeholder="e.g. Project Alpha, Design & Dev..."
                value={groupName}
                onChange={(e) => setGroupName(e.target.value)}
              />
            </div>
          )}

          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--text-secondary)' }}>
            Pick 1 person for Direct Chat, or 2+ people for a Group ({selected.length} selected)
          </div>

          <div style={{ maxHeight: 250, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
            {others.map((u) => {
              const isSel = selected.includes(u.id);
              return (
                <button
                  key={u.id}
                  className={`list-item ${isSel ? 'list-item--active' : ''}`}
                  onClick={() => toggle(u.id)}
                >
                  <Avatar name={u.name} color={u.avatar_color} size={34} status={u.status} showPresence />
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 13.5, fontWeight: 600 }}>{u.name}</div>
                    <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
                      {u.title} • {u.department}
                    </div>
                  </div>
                  <div
                    style={{
                      width: 20,
                      height: 20,
                      borderRadius: 6,
                      border: isSel ? 'none' : '1.5px solid var(--border-strong)',
                      background: isSel ? 'var(--brand-primary)' : 'transparent',
                      color: '#fff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    {isSel && <Check size={13} />}
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn btn-secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" disabled={selected.length === 0 || loading} onClick={handleCreate}>
            <Users size={15} />
            {selected.length > 1 ? `Create Group (${selected.length})` : 'Start Chat'}
          </button>
        </div>
      </div>
    </div>
  );
};
